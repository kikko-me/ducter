// Updating Ducter in place (D148, design/system.md "Updating in place"). One code path for the
// home, a worker and `ducter update`:
//
//   stage:   download ducter-<v>-linux-<arch>.tar.gz (or, on Windows, ducter-<v>-windows-x64.zip)
//            + SHA256SUMS.txt from the official release (HTTPS, GitHub's hosts only) → the SHA-256
//            must match → unpack → self-check the new binary (--version names <v>; doctor --json
//            prints its checks)
//   swap:    keep the running binary as ducter.prev beside it, move the new one in by rename. On
//            Windows a running .exe is locked against write and delete but not against a rename:
//            the old one is renamed aside (ducter.prev.exe) and the new one lands (D690).
//   finish:  (a helper outside the service, so a restart doesn't kill it) restart the service,
//            wait ≤ 3 min for the new one to be healthy, else put ducter.prev back and restart
//            again; write updates/result.json. The restarted Ducter is already up by then, so
//            it reads the file again when it changes (updates.ts) and judges it against the
//            version it runs (judgeResult): never "didn't update" while it runs the target.
//
// In Ducter's own container (D1300, box-program.ts) the checked program goes into the person's folder instead, and this
// process ends with EXIT_UPDATE: docker/keep.py, which started it, chooses again, and goes back if it doesn't run.
//
// Every side effect goes through UpdateSys, so tests drive it with fakes (no network, no
// systemctl). A Linux end-to-end needs a real systemd box; a Windows one, a real Scheduled Task
// or Run-key worker (design/windows-worker.md).
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import { accessSync, chmodSync, constants, copyFileSync, createReadStream, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import type { UpdateHow, UpdatePhase, UpdateReason } from "@ducter/protocol";
import { compareVersions, isVersion } from "@ducter/protocol/src/version.ts";
import { proveHome } from "@ducter/protocol/src/reach-verify.ts";
import { askCan, isHere, nextProgram, programOf, putAside, putIn, type Box } from "./box-program.ts";
import { REPO, type Fetch } from "./release.ts";
import { downloadFile } from "./download.ts";
import { readAhead } from "./log.ts";
import { spawnNow } from "@ducter/protocol/src/which.ts";

export const UNIT = "ducter.service";
/** How long the helper waits for the restarted Ducter: a first start on a big Log or a cold disk can take a minute. */
export const HEALTH_WAIT_MS = 180_000;
/** D699: SHA256SUMS.txt is a few lines; its one request gets this long, never the archive's. */
export const SUM_TIMEOUT_MS = 30_000;
/** D699: no bytes for this long ends one archive attempt; a resume then asks for the rest. */
export const ARCHIVE_STALL_MS = 2 * 60_000;
/** D699: how many attempts one archive download may make (the first plus resumes). */
export const ARCHIVE_TRIES = 4;
/** Free space wanted in the staging folder: three times the download, and never under 300 MB. */
export const MIN_FREE_BYTES = 300 * 1024 * 1024;
/**
 * D690 (#280): the exit code a Windows worker leaves after its swap, and (D1300) a Ducter in its container's keep.py. The Scheduled Task's
 * RestartOnFailure and the Run key's --keep parent both start the new binary after a non-zero
 * exit; the helper starts it at once when it can. Distinct from EXIT_REFUSED (3), which the
 * supervisors turn into 0.
 */
export const EXIT_UPDATE = 75;

/** D684: what keeps a Windows worker up: the Scheduled Task, and the per-user Run key that stands in for it. */
export const WIN_TASK_NAME = "Ducter\\Worker";
export const WIN_RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
export const WIN_RUN_VALUE = "DucterWorker";

export interface RunResult {
  code: number;
  out: string;
  /** D362: killed at its time limit. */
  timedOut?: boolean;
  /** D362: killed because its signal was aborted (停止). */
  stopped?: boolean;
}

/** D362: how a download ended. stalled: no bytes for its stall limit; timeout: past its whole limit; stopped: its signal. */
export type DownloadResult = { ok: true; size: number } | { ok: false; why: "network" | "stalled" | "timeout" | "stopped"; detail?: string };

export interface DownloadOpts {
  signal?: AbortSignal;
  /** Bytes so far, and the whole size when the source says it. */
  onBytes?: (got: number, size?: number) => void;
  stallMs?: number;
  /**
   * The whole request's limit. Undefined: D362's 30 min (an agent's download); 0: no whole limit,
   * only a stall ends it (D699: a release archive).
   */
  timeoutMs?: number;
  /** D699: resume a stalled or dropped transfer from its last byte, up to `tries` attempts. */
  resume?: boolean;
  /** D699: total attempts when resuming (default 4). */
  tries?: number;
  /** D699: pause between attempts (default 1 s; tests use 0). */
  retryMs?: number;
  /** D699: every response's final URL (after redirects) must pass, or it is refused. */
  allowUrl?: (url: string) => boolean;
  /** Tests: a fake clock for the whole limit. */
  now?: () => number;
}

export interface UpdateSys {
  fetch: Fetch;
  run(argv: string[], o?: { timeoutMs?: number; env?: Record<string, string>; signal?: AbortSignal }): Promise<RunResult>;
  /** D362: fetch url into file with live byte counts (absent: no download Ducter can watch). */
  download?(url: string, file: string, o?: DownloadOpts): Promise<DownloadResult>;
  /** Free bytes on the volume holding dir; undefined when it can't tell. */
  freeBytes(dir: string): number | undefined;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export const realSys: UpdateSys = {
  fetch: (u, i) => fetch(u, i),
  async run(argv, o = {}) {
    try {
      if (o.signal?.aborted) return { code: -1, out: "stopped", stopped: true };
      const p = spawnNow(argv, { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: o.env ? { ...process.env, ...o.env } : process.env });
      let timedOut = false;
      let stopped = false;
      const timer = setTimeout(() => ((timedOut = true), p.kill()), o.timeoutMs ?? 30_000);
      const onAbort = () => ((stopped = true), p.kill());
      o.signal?.addEventListener("abort", onAbort, { once: true });
      const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
      return { code, out: [out.trim(), err.trim()].filter(Boolean).join("\n"), ...(timedOut ? { timedOut } : {}), ...(stopped ? { stopped } : {}) };
    } catch (err) {
      return { code: -1, out: (err as Error).message };
    }
  },
  download: (url, file, o) => downloadFile(url, file, o),
  freeBytes(dir) {
    try {
      const s = statfsSync(dir);
      return Number(s.bavail) * Number(s.bsize);
    } catch {
      return undefined;
    }
  },
  sleep: (ms) => Bun.sleep(ms),
  now: () => Date.now(),
};

/** How this ducter is updated (D148 (2); D690: a compiled Windows binary too, #280; `image`: inImage()). */
export function updateHow(o: { compiled: boolean; platform: string; execPath: string; image?: boolean; /** D1300: a container that is started again when it ends for a newer program. */ box?: Box }): UpdateHow {
  if (!o.compiled) return "source";
  if (o.image) return o.box?.kept ? "self" : "image";
  if (o.platform === "darwin") return /\.app\/Contents\//.test(o.execPath) ? "app" : "source";
  return o.platform === "linux" || o.platform === "win32" ? "self" : "source";
}

/** How a computer that does tasks said it updates, in its hello; anything else is one too old to say. */
export const saidHow = (how: unknown): UpdateHow => (how === "self" || how === "app" || how === "source" || how === "image" ? how : "manual");

export const linuxArch = (arch: string) => (arch === "arm64" || arch === "aarch64" ? "arm64" : "x64");
/**
 * The release's file for this machine. Must match .github/workflows/release.yml (install-sh.test.ts).
 * D690: Windows is the zip release.yml packs (x64 only: Ducter ships no Windows arm64 build).
 */
export const assetName = (version: string, arch: string, platform = "linux") =>
  platform === "win32" ? `ducter-${version}-windows-x64.zip` : `ducter-${version}-linux-${linuxArch(arch)}.tar.gz`;
export const downloadBase = (version: string) => `https://github.com/${REPO}/releases/download/v${version}`;

/**
 * Tests and the E2E rig only (scripts/e2e): DUCTER_UPDATE_MIRROR names a release mirror on this
 * machine (http://127.0.0.1 or localhost; anything else is ignored), laid out as GitHub's:
 * <mirror>/download/v<version>/SHA256SUMS.txt and the tarballs. The feed is DUCTER_UPDATE_FEED.
 */
export function mirrorBase(env: Record<string, string | undefined>, version: string): string | undefined {
  const m = (env.DUCTER_UPDATE_MIRROR ?? "").trim().replace(/\/+$/, "");
  return m && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(m) ? `${m}/download/v${version}` : undefined;
}

/** Only GitHub's own hosts, over HTTPS (a download is redirected to its storage host). */
export function officialUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  return h === "github.com" || h === "objects.githubusercontent.com" || h === "release-assets.githubusercontent.com" || h.endsWith(".githubusercontent.com");
}

/** The sum SHA256SUMS.txt lists for name (sha256sum's "<hex>  <name>" lines). */
export function sumFor(listing: string, name: string): string | undefined {
  for (const line of listing.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (m && m[2] === name) return m[1]!.toLowerCase();
  }
}

/** What an image has to provide for this release (IMAGE_LEVEL), as its SHA256SUMS.txt says in a comment; none said: nothing new. */
export function imageNeeds(listing: string): number {
  const m = /^# ducter-image (\d{1,6})\s*$/m.exec(listing);
  return m ? Number(m[1]) : 0;
}

export type Fail = { ok: false; reason: UpdateReason; detail?: string };
export type Phase = (phase: UpdatePhase, progress?: number) => void;

export interface StageInput {
  dataDir: string;
  current: string;
  to: string;
  arch: string;
  /** Which release file and unpacker: linux (default), win32. D690. */
  platform?: string;
  /** An explicit version (--to): going back is allowed. */
  explicit?: boolean;
  /** Tests and a local mirror: where the release's files are (http://127.0.0.1 only). */
  base?: string;
  onPhase?: Phase;
  /** D1300: Ducter's own container: the release may need a newer image than this one. */
  box?: Box;
}

const fail = (reason: UpdateReason, detail?: string): Fail => ({ ok: false, reason, ...(detail ? { detail } : {}) });

/** Refuses what must never happen before anything is downloaded. */
export function precheck(i: { current: string; to: string; explicit?: boolean }): Fail | undefined {
  if (!isVersion(i.to)) return fail("no_release", `${i.to} isn't a version`);
  const c = compareVersions(i.to, i.current);
  if (c === 0 && !i.explicit) return fail("no_release", `already on ${i.current}`);
  if (c < 0 && !i.explicit) return fail("downgrade", `${i.to} is older than ${i.current}; say --to ${i.to} to go back`);
}

/**
 * D699: only SHA256SUMS.txt goes through here. It is a few lines, so one short whole-request
 * timeout is right; the archive is not on a clock (a stall ends it, see stage).
 */
async function getChecked(sys: UpdateSys, url: string, base: string | undefined): Promise<Response> {
  const local = base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);
  if (!local && !officialUrl(url)) throw new Error(`refused ${url}: not an official GitHub release file`);
  const r = await sys.fetch(url, { headers: { "user-agent": "ducter-updater" }, signal: AbortSignal.timeout(SUM_TIMEOUT_MS) });
  if (!local && r.url && !officialUrl(r.url)) throw new Error(`refused a redirect to ${r.url}`);
  return r;
}

/**
 * Downloads, checks and unpacks a release, and self-checks the new binary. Nothing outside
 * <dataDir>/updates/<v>/ is touched; on any failure that folder is removed.
 */
export async function stage(sys: UpdateSys, i: StageInput): Promise<{ ok: true; binary: string; dir: string } | Fail> {
  const pre = precheck(i);
  if (pre) return pre;
  const dir = join(i.dataDir, "updates", i.to);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const bail = (f: Fail) => (rmSync(dir, { recursive: true, force: true }), f);
  const free = sys.freeBytes(dir);
  if (free !== undefined && free < MIN_FREE_BYTES) return bail(fail("disk", `${Math.round(free / 1e6)} MB free`));

  i.onPhase?.("downloading", 0);
  const platform = i.platform ?? process.platform;
  const name = assetName(i.to, i.arch, platform);
  const local = i.base ?? mirrorBase(process.env, i.to);
  const base = (local ?? downloadBase(i.to)).replace(/\/+$/, "");
  let want: string | undefined;
  try {
    const r = await getChecked(sys, `${base}/SHA256SUMS.txt`, local);
    if (r.status === 404) return bail(fail("no_asset", "the release has no SHA256SUMS.txt"));
    if (!r.ok) return bail(fail("network", `SHA256SUMS.txt: ${r.status}`));
    const listing = await r.text();
    want = sumFor(listing, name);
    const needs = imageNeeds(listing);
    if (i.box && needs > i.box.gives) return bail(fail("image", `${i.to} needs a newer image (${needs}, this one is ${i.box.gives})`));
  } catch (err) {
    return bail(fail(/refused/.test(String(err)) ? "failed" : "network", (err as Error).message));
  }
  if (!want) return bail(fail("no_asset", `SHA256SUMS.txt doesn't list ${name}`));

  const tarball = join(dir, name);
  // D699: the archive is not on a whole clock. Bytes keep the attempt alive; no bytes for
  // ARCHIVE_STALL_MS ends it, and a cut-off transfer resumes from its last byte. The same fetch
  // path as an agent's download (download.ts), with the whole limit switched off.
  const archiveUrl = `${base}/${name}`;
  if (!local && !officialUrl(archiveUrl)) return bail(fail("failed", `refused ${archiveUrl}: not an official GitHub release file`));
  let expected: number | undefined;
  let tooBig: string | undefined;
  let shown = 0;
  let shownAt = 0;
  const ctl = new AbortController();
  const download = sys.download ?? ((u: string, f: string, o?: DownloadOpts) => downloadFile(u, f, o, sys.fetch as unknown as typeof fetch));
  const r = await download(archiveUrl, tarball, {
    signal: ctl.signal,
    stallMs: ARCHIVE_STALL_MS,
    timeoutMs: 0,
    resume: true,
    tries: ARCHIVE_TRIES,
    ...(local ? {} : { allowUrl: officialUrl }),
    onBytes: (got, size) => {
      if (size !== undefined && expected === undefined) {
        expected = size;
        if (free !== undefined && free < size * 3) {
          tooBig = `${Math.round(free / 1e6)} MB free, ${Math.round((size * 3) / 1e6)} MB wanted`;
          ctl.abort();
          return;
        }
      }
      // D699: the fraction keeps moving across a resume (got is the whole file's bytes). A
      // heartbeat every 30 s also keeps the home's Update all step alive while a slow link works.
      const t = Date.now();
      if (size) {
        const fraction = got / size;
        if (fraction - shown >= 0.05 || t - shownAt >= 30_000) {
          shown = fraction;
          shownAt = t;
          i.onPhase?.("downloading", fraction);
        }
      }
    },
  }).catch((err): DownloadResult => ({ ok: false, why: "network", detail: (err as Error).message }));
  if (!r.ok) {
    if (tooBig) return bail(fail("disk", tooBig));
    const detail = r.detail ?? "";
    if (/refused/.test(detail)) return bail(fail("failed", detail));
    if (r.why === "network" && /HTTP 404/.test(detail)) return bail(fail("no_asset", `${name} isn't in the release`));
    if (r.why === "stalled") return bail(fail("network", `${name}: no bytes for ${Math.round(ARCHIVE_STALL_MS / 60_000)} min, after ${ARCHIVE_TRIES} tries`));
    if (r.why === "timeout") return bail(fail("network", `${name}: the download timed out`));
    return bail(fail("network", detail || `${name}: ${r.why}`));
  }
  if (expected !== undefined && r.size !== expected) return bail(fail("network", `${name}: got ${r.size} of ${expected} bytes`));

  i.onPhase?.("verifying");
  // D699: hash what is on disk after the download (never carry a partial hash across a
  // resume): the file is whole or the checksum refuses it.
  let sum: string;
  try {
    sum = await sha256File(tarball);
  } catch (err) {
    return bail(fail("network", (err as Error).message));
  }
  if (sum !== want) return bail(fail("checksum", `${name}: ${sum.slice(0, 12)}…, the release lists ${want.slice(0, 12)}…`));

  const unpacked = join(dir, "unpacked");
  mkdirSync(unpacked, { recursive: true });
  // D690 (#280): Windows' release is a zip; PowerShell 5.1 ships with it (Expand-Archive), and a
  // path is single-quoted so `$` and spaces in a data folder stay literal.
  const tar =
    platform === "win32"
      ? await sys.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", `Expand-Archive -LiteralPath '${psQuote(tarball)}' -DestinationPath '${psQuote(unpacked)}' -Force`], { timeoutMs: 120_000 })
      : await sys.run(["tar", "-xzf", tarball, "-C", unpacked], { timeoutMs: 120_000 });
  if (tar.code !== 0) return bail(fail("selfcheck", `${platform === "win32" ? "Expand-Archive" : "tar"}: ${tar.out.split("\n")[0]}`));
  const binary = findBinary(unpacked, platform);
  if (!binary) return bail(fail("selfcheck", "the download has no ducter in it"));
  try {
    chmodSync(binary, 0o755);
  } catch {}
  const v = await sys.run([binary, "--version"], { timeoutMs: 20_000 });
  // A folder mounted without leave to run programs: the tar was fine, and nothing in it can start.
  if (i.box && v.code !== 0 && /EACCES|permission denied/i.test(v.out)) return bail(fail("noexec"));
  if (v.code !== 0 || !v.out.includes(`ducter ${i.to}`)) return bail(fail("selfcheck", `--version: ${v.out.split("\n")[0] || `exit ${v.code}`}`));
  // doctor in a scratch folder: proves the new binary loads its core paths without touching ours.
  const scratch = join(dir, "doctor-data");
  mkdirSync(scratch, { recursive: true });
  const d = await sys.run([binary, "doctor", "--json"], { timeoutMs: 60_000, env: { DUCTER_DATA_DIR: scratch, DUCTER_PORT: "1", NO_COLOR: "1" } });
  try {
    const j = JSON.parse(d.out.slice(d.out.indexOf("{")));
    if (!Array.isArray(j?.checks)) throw new Error("no checks");
  } catch {
    return bail(fail("selfcheck", `doctor --json: ${d.out.split("\n")[0] || `exit ${d.code}`}`));
  }
  rmSync(tarball, { force: true });
  return { ok: true, binary, dir };
}

/** A path inside a PowerShell single-quoted string: only `'` needs doubling. */
const psQuote = (s: string) => s.replace(/'/g, "''");

/** D699: the archive's SHA-256, read from the file on disk after the download (or a resume). */
async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

function findBinary(root: string, platform = "linux"): string | undefined {
  const name = platform === "win32" ? "ducter.exe" : "ducter";
  const direct = join(root, name);
  if (existsSync(direct)) return direct;
  for (const e of readdirSync(root, { withFileTypes: true })) if (e.isDirectory() && existsSync(join(root, e.name, name))) return join(root, e.name, name);
}

/** What swapIn and rollBack touch on disk: the real fs, or a fake that stands in for Windows' locks (tests). */
export interface SwapFs {
  realpathSync(p: string): string;
  accessSync(p: string, mode?: number): void;
  copyFileSync(src: string, dst: string): void;
  chmodSync(p: string, mode: number): void;
  rmSync(p: string, o?: { force?: boolean; recursive?: boolean }): void;
  linkSync(a: string, b: string): void;
  renameSync(a: string, b: string): void;
  existsSync(p: string): boolean;
}

export const realSwapFs: SwapFs = { realpathSync, accessSync, copyFileSync, chmodSync, rmSync, linkSync, renameSync, existsSync };

export interface SwapOptions {
  /** win32: the running .exe is renamed aside instead of hard-linked and replaced. */
  platform?: string;
  /** Tests: a fake disk with Windows' lock rules. */
  fs?: SwapFs;
  /** The one that runs isn't known to be good: the one before it stays the way back (D1300). */
  keepPrev?: boolean;
}

/** The running binary's real path, and the previous one kept beside it. */
export function targetOf(execPath: string, o: SwapOptions = {}): { target: string; prev: string } {
  const platform = o.platform ?? (execPath.toLowerCase().endsWith(".exe") ? "win32" : process.platform);
  const fs = o.fs ?? realSwapFs;
  let target = execPath;
  try {
    target = fs.realpathSync(execPath);
  } catch {}
  const prev = join(dirname(target), platform === "win32" ? "ducter.prev.exe" : "ducter.prev");
  return { target, prev };
}

/**
 * Puts the staged binary in place: the running one is kept as ducter.prev (a hard link, so the
 * running process keeps its file), then the new one is renamed over it. Same folder, so the
 * rename is atomic: at every moment `ducter` is one whole binary.
 *
 * D690 (#280): Windows locks a running .exe against write and delete, but its name can be moved.
 * So the old one is renamed aside (ducter.prev.exe, which the running process keeps running from)
 * and the new one is placed at the same path; the supervisor starts the new one after this
 * process ends. If placing fails, the old one is put back, so the folder is never left without it.
 */
export function swapIn(staged: string, execPath: string, o: SwapOptions = {}): { ok: true; target: string; prev: string } | Fail {
  const platform = o.platform ?? (execPath.toLowerCase().endsWith(".exe") ? "win32" : process.platform);
  const fs = o.fs ?? realSwapFs;
  const { target, prev } = targetOf(execPath, { ...o, platform });
  const dir = dirname(target);
  try {
    fs.accessSync(dir, constants.W_OK);
  } catch {
    return fail("not_writable", `${dir} isn't writable by this user`);
  }
  const next = join(dir, platform === "win32" ? ".ducter.new.exe" : ".ducter.new");
  if (platform === "win32") {
    let aside = prev;
    try {
      fs.rmSync(next, { force: true });
      fs.copyFileSync(staged, next);
      aside = o.keepPrev && fs.existsSync(prev) ? join(dir, "ducter.aside.exe") : prev;
      fs.rmSync(aside, { force: true });
      fs.renameSync(target, aside); // rename-aside: the running image keeps its file by its new name
      try {
        fs.renameSync(next, target); // the new one lands where the supervisor starts it
      } catch (err) {
        try {
          fs.renameSync(aside, target); // never leave ducter.exe missing
        } catch {}
        throw err;
      }
    } catch (err) {
      fs.rmSync(next, { force: true });
      return fail("failed", (err as Error).message);
    }
    return { ok: true, target, prev };
  }
  const prevTmp = join(dir, ".ducter.prev.tmp");
  try {
    fs.rmSync(next, { force: true });
    fs.copyFileSync(staged, next);
    fs.chmodSync(next, 0o755);
    fs.rmSync(prevTmp, { force: true });
    if (!o.keepPrev || !fs.existsSync(prev)) {
      try {
        fs.linkSync(target, prevTmp);
      } catch {
        fs.copyFileSync(target, prevTmp);
      }
      fs.chmodSync(prevTmp, 0o755);
      fs.renameSync(prevTmp, prev);
    }
    fs.renameSync(next, target);
  } catch (err) {
    fs.rmSync(next, { force: true });
    fs.rmSync(prevTmp, { force: true });
    return fail("failed", (err as Error).message);
  }
  return { ok: true, target, prev };
}

/** Puts ducter.prev back as ducter; the one that failed is kept as ducter.failed for a report. */
export function rollBack(target: string): boolean {
  return rollBackWhy(target) === undefined;
}

/** rollBack, saying why it couldn't (undefined: the previous binary is back). */
export function rollBackWhy(target: string, o: SwapOptions = {}): string | undefined {
  const platform = o.platform ?? (target.toLowerCase().endsWith(".exe") ? "win32" : process.platform);
  const fs = o.fs ?? realSwapFs;
  const suffix = platform === "win32" ? ".exe" : "";
  const dir = dirname(target);
  const prev = join(dir, `ducter.prev${suffix}`);
  if (!fs.existsSync(prev)) return `no ${prev} to go back to`;
  try {
    fs.rmSync(join(dir, `ducter.failed${suffix}`), { force: true });
    try {
      if (platform === "win32") fs.copyFileSync(target, join(dir, "ducter.failed.exe"));
      else fs.linkSync(target, join(dir, "ducter.failed"));
    } catch {}
    fs.renameSync(prev, target);
    return undefined;
  } catch (err) {
    return `couldn't put ${prev} back: ${(err as Error).message}`;
  }
}

// ---------- the restart, from a helper outside the service ----------

/** What the helper needs; written to <dataDir>/updates/plan.json. */
export interface FinishPlan {
  dataDir: string;
  target: string;
  from: string;
  to: string;
  role: "home" | "worker";
  port: number;
  unit: string;
  /**
   * systemd: restart the unit. windows-task: the Scheduled Task runs the new binary; windows-run:
   * the Run key's --keep parent does (or the helper starts it). none: no service (the person
   * restarts it). D690 (#280).
   */
  restart: "systemd" | "windows-task" | "windows-run" | "none";
  /** windows-task: the task to run again (remote.ts's Ducter\Worker). */
  task?: string;
  /** windows-run: the Run-key command, started again when the update has to be forced. */
  command?: string;
  /** windows-*: the --keep supervisor's pid, so its tree can be stopped before the other binary is started. */
  pid?: string;
  /** windows-*: the caller isn't the worker (a command line), so the running one has to be stopped first. */
  stop?: boolean;
  startedAt: string;
  /** The new one runs already: a helper before this one waited for its home, and ended (D1300). */
  restarted?: boolean;
}

export interface UpdateResult {
  from: string;
  to: string;
  ok: boolean;
  rolledBack?: boolean;
  reason?: UpdateReason;
  detail?: string;
  at: string;
  /** The restarted Ducter logged it (home) or said it in its hello (worker). */
  reported?: boolean;
  /** Never on disk: nothing is decided yet (its home is away), or a later update took this one's place. */
  open?: "home_away" | "replaced";
}

export const updatesDir = (dataDir: string) => join(dataDir, "updates");
export const resultFile = (dataDir: string) => join(updatesDir(dataDir), "result.json");
export const planFile = (dataDir: string) => join(updatesDir(dataDir), "plan.json");
export const aliveFile = (dataDir: string) => join(updatesDir(dataDir), "alive.json");

function writeJson(path: string, v: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + ".tmp", JSON.stringify(v, null, 2));
  renameSync(path + ".tmp", path);
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

export const writeResult = (dataDir: string, r: UpdateResult) => writeJson(resultFile(dataDir), r);
export const readResult = (dataDir: string) => readJson<UpdateResult>(resultFile(dataDir));
export const writePlan = (p: FinishPlan) => writeJson(planFile(p.dataDir), p);
export const readPlan = (path: string) => readJson<FinishPlan>(path);
/** A worker that reached its main (worker.ts), or a home once it listens (core.ts), writes this; the helper waits on it. */
export const writeAlive = (dataDir: string, version: string, at = new Date().toISOString()) => writeJson(aliveFile(dataDir), { version, at, pid: process.pid });
export const readAlive = (dataDir: string) => readJson<{ version: string; at: string }>(aliveFile(dataDir));

/**
 * What a recorded outcome means for a Ducter that runs `version` now (D167):
 * - done: it runs the version the update went to, whatever the helper wrote (a slow start the
 *   helper gave up on still ended on the target once it came up);
 * - failed: the update didn't take and it still runs the version it started from;
 * - superseded: it has moved on since (a later update, the installer run again): say nothing;
 * - pending: "swapped, restart to run it", and this is still the old one.
 */
export type Judged = "done" | "failed" | "superseded" | "pending";
export function judgeResult(r: Pick<UpdateResult, "ok" | "from" | "to">, version: string): Judged {
  if (isVersion(r.to) && isVersion(version) && compareVersions(version, r.to) === 0) return "done";
  const onFrom = !isVersion(r.from) ? isVersion(r.to) && compareVersions(version, r.to) < 0 : compareVersions(version, r.from) === 0;
  if (!onFrom) return "superseded";
  return r.ok ? "pending" : "failed";
}

/** Why waitHealthy gave up: nothing answered as `version`; `answered` is another version that did. */
export type HealthWait = { ok: true } | { ok: false; answered?: string };

/**
 * Healthy = the restarted Ducter runs `version` (since `since`): the home's /health names it, or
 * it wrote alive.json once it was up (a worker, which has no port; a home whose /health doesn't
 * tell this caller its version, DUCTER_LOCAL_TRUST=off). Being up and being the new version are
 * told apart: an answer from another version is kept for the reason. onWait hears every 15 s.
 */
export async function waitHealthy(sys: UpdateSys, p: FinishPlan, version: string, since: number, ms = HEALTH_WAIT_MS, onWait?: (seconds: number) => void): Promise<HealthWait> {
  const end = sys.now() + ms;
  let answered: string | undefined;
  let said = sys.now();
  while (sys.now() < end) {
    const a = readAlive(p.dataDir);
    if (a?.version === version && Date.parse(a.at) >= since - 1000) return { ok: true };
    if (p.role === "home") {
      try {
        const r = await sys.fetch(`http://127.0.0.1:${p.port}/health`, { headers: localHeaders(), signal: AbortSignal.timeout(2000) });
        if (r.ok) {
          const j: any = await r.json().catch(() => ({}));
          if (j?.version === version) return { ok: true };
          if (typeof j?.version === "string") answered = j.version;
        }
      } catch {}
    }
    if (onWait && sys.now() - said >= 15_000) {
      said = sys.now();
      onWait(Math.round((said - since) / 1000));
    }
    await sys.sleep(1000);
  }
  return answered ? { ok: false, answered } : { ok: false };
}

// ---------- a worker that isn't welcomed: the new program, or a home that is away? (D1300) ----------

/** A home that is away for this long is no longer waited for by a helper; the worker has one started when it is back. */
export const AWAY_MS = 24 * 3600_000;
const ASK_MS = 15_000;
/** How often a worker that isn't welcomed looks whether its update still has to be decided. */
export const LOOK_AGAIN_MS = 5 * 60_000;
const waitsFile = (dataDir: string) => join(updatesDir(dataDir), "waits.json");

/**
 * Whether this worker's home answers, by any way it knows: its own /health, never a proxy's page or what stands in for
 * it while it moves, and with its key where that is known (its address may be another's by now). Undefined: it has no
 * home on file.
 */
export async function homeAnswers(sys: Pick<UpdateSys, "fetch">, dataDir: string): Promise<boolean | undefined> {
  const s = readJson<{ url?: unknown; ways?: unknown; fp?: unknown }>(join(dataDir, "worker.json"));
  if (typeof s?.url !== "string") return undefined;
  const ways = Array.isArray(s.ways) ? s.ways.map((w) => (w as { url?: unknown } | null)?.url) : [];
  const bases = [...new Set([s.url, ...ways].filter((u): u is string => typeof u === "string").map((u) => u.replace(/\/+$/, "")))];
  const prove = typeof s.fp === "string" ? proveHome(s.fp, { fetch: sys.fetch as typeof fetch }) : undefined;
  const asked = await Promise.all(
    bases.map(async (base) => {
      try {
        const r = await sys.fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) });
        const j: any = r.ok ? await r.json() : undefined;
        return j?.ok === true && !j.away && (!prove || (await prove(base)));
      } catch {
        return false;
      }
    }),
  );
  return asked.includes(true);
}

/** Nothing said yet how the update to `version` went, and it hasn't been welcomed: the one before is still needed. */
function undecided(dataDir: string, version: string): FinishPlan | undefined {
  const p = readPlan(planFile(dataDir));
  const waits = readJson<{ startedAt?: string }>(waitsFile(dataDir));
  if (!p || p.role !== "worker" || p.to !== version || !waits || waits.startedAt !== p.startedAt) return undefined;
  const from = Date.parse(p.startedAt);
  const [a, r] = [readAlive(dataDir), readResult(dataDir)];
  if ((a?.version === version && Date.parse(a.at) >= from) || (r && Date.parse(r.at) >= from)) return undefined;
  return p;
}

/** The worker's side: the helper that waited is gone (a day went by, the computer restarted) and the home is back. */
export async function decideLater(sys: UpdateSys, dataDir: string, version: string): Promise<boolean> {
  const p = undecided(dataDir, version);
  const seen = readJson<{ at?: number }>(waitsFile(dataDir))?.at ?? 0;
  if (!p || sys.now() - seen < LOOK_AGAIN_MS || !(await homeAnswers(sys, dataDir))) return false;
  const prev = join(dirname(p.target), p.restart.startsWith("windows") ? "ducter.prev.exe" : "ducter.prev");
  if (!existsSync(prev) || !undecided(dataDir, version)) return false;
  return !(await launchFinish(sys, { ...p, restarted: true }, prev));
}

/**
 * Waits for a worker of the new version to be welcomed. When it isn't, its home is asked: one that has answered for
 * `ms` and still didn't take it in makes the new version the one at fault. One that is away, or only just back, doesn't.
 */
async function waitWelcome(sys: UpdateSys, p: FinishPlan, since: number, ms: number, say: (line: string) => void): Promise<HealthWait | { ok: false; open: "home_away" | "replaced" }> {
  const start = sys.now();
  let there: number | undefined; // the home has answered since then
  let missed = 0;
  let asked = -Infinity;
  let said = start;
  let noted = -Infinity;
  for (;;) {
    const a = readAlive(p.dataDir);
    if (a?.version === p.to && Date.parse(a.at) >= since - 1000) return { ok: true };
    const plan = readPlan(planFile(p.dataDir));
    if (plan && plan.startedAt !== p.startedAt) return { ok: false, open: "replaced" };
    if (sys.now() - asked >= ASK_MS) {
      const h = await homeAnswers(sys, p.dataDir);
      asked = sys.now();
      if (h === undefined) there ??= start;
      else if (h) (there ??= asked), (missed = 0);
      else if (++missed > 1) there = undefined; // one lost answer isn't a home that went away
    }
    const now = sys.now();
    if (there !== undefined && now - Math.max(there, start) >= ms) return { ok: false };
    if (now - start >= AWAY_MS) return { ok: false, open: "home_away" };
    if (now - noted >= 60_000) {
      noted = now;
      try {
        writeJson(waitsFile(p.dataDir), { startedAt: p.startedAt, at: now });
      } catch {}
    }
    if (now - said >= (now - start < ms ? 15_000 : 3600_000)) {
      said = now;
      say(there === undefined ? `${p.to} runs, and its home doesn't answer: waiting for it` : `waiting for ${p.to} to answer (${Math.round((now - start) / 1000)} s)`);
    }
    await sys.sleep(1000);
  }
}

/**
 * The helper's whole job (`ducter update --finish <plan>`): restart, wait for health, roll back
 * if it never comes, and leave the outcome for the restarted Ducter to log. say: its progress
 * (the helper's journal).
 */
export async function finish(sys: UpdateSys, p: FinishPlan, healthMs = HEALTH_WAIT_MS, say: (line: string) => void = () => {}): Promise<UpdateResult> {
  // D690 (#280): the restart is the one platform piece. On Windows the helper asks the Scheduled
  // Task (or the Run key) to start the new binary — the worker itself exits, so a plan from a
  // command line says `stop` and the still-running worker is ended first. force: the new binary
  // didn't come up, so the old one has to be started again.
  const restart = async (force = false): Promise<string | undefined> => {
    switch (p.restart) {
      case "systemd": {
        const r = await sys.run(["systemctl", "--user", "restart", p.unit], { timeoutMs: 60_000 });
        return r.code === 0 ? undefined : r.out.split("\n")[0] || `exit ${r.code}`;
      }
      case "windows-task": {
        const task = p.task ?? WIN_TASK_NAME;
        // #270: a task registered with the --keep parent (research/256) keeps its instance
        // Running and would restart the old path itself, and MultipleInstancesPolicy IgnoreNew
        // would swallow /Run. Stop the parent's tree, end the instance, then run the task once.
        const kept = p.pid ?? readWorkerPid(p.dataDir);
        if (/^\d+$/.test(kept)) {
          await sys.run(["taskkill", "/T", "/F", "/PID", kept], { timeoutMs: 30_000 });
          await sys.run(["schtasks", "/End", "/TN", task], { timeoutMs: 60_000 });
        } else if (p.stop || force) await sys.run(["schtasks", "/End", "/TN", task], { timeoutMs: 60_000 });
        else {
          // The worker leaves the task's instance itself (EXIT_UPDATE). Give it a moment; a task
          // still running after 30 s is ended, so a wedged old process never blocks the new one.
          const end = sys.now() + 30_000;
          for (;;) {
            const q = await sys.run(["schtasks", "/Query", "/TN", task, "/FO", "LIST", "/V"], { timeoutMs: 30_000 });
            if (q.code !== 0 || !/running|正在运行/i.test(q.out) || sys.now() >= end) break;
            await sys.sleep(1000);
          }
          if (sys.now() >= end) await sys.run(["schtasks", "/End", "/TN", task], { timeoutMs: 60_000 });
        }
        const r = await sys.run(["schtasks", "/Run", "/TN", task], { timeoutMs: 60_000 });
        return r.code === 0 ? undefined : r.out.split("\n")[0] || `exit ${r.code}`;
      }
      case "windows-run": {
        // The Run key's --keep parent starts the new binary itself after the worker's non-zero
        // exit (10 s); only a forced restart (or a command line's update) needs to stop it first.
        if (!p.stop && !force) return undefined;
        const pid = p.pid ?? readWorkerPid(p.dataDir);
        if (/^\d+$/.test(pid)) await sys.run(["taskkill", "/T", "/F", "/PID", pid], { timeoutMs: 30_000 });
        if (!p.command) return "no Run-key command to start";
        const r = await sys.run(["cmd", "/c", `start "" /b ${p.command}`], { timeoutMs: 30_000 });
        return r.code === 0 ? undefined : r.out.split("\n")[0] || `exit ${r.code}`;
      }
      case "none":
        return undefined;
    }
  };
  const at = () => new Date(sys.now()).toISOString();
  // D1205: the old Ducter serves while the next start's reading is done for it.
  if (p.role === "home") {
    const from = sys.now();
    const r = readAhead(join(p.dataDir, "ducter.db"));
    if (r.steps) say(`read the Log ahead of the start in ${Math.round((sys.now() - from) / 100) / 10} s${r.all ? "" : " (not all of it)"}`);
  }
  const t0 = p.restarted ? Date.parse(p.startedAt) : sys.now();
  const err = p.restarted ? undefined : await restart();
  const first: Awaited<ReturnType<typeof waitWelcome>> = err ? { ok: false } : p.role === "worker" ? await waitWelcome(sys, p, t0, healthMs, say) : await waitHealthy(sys, p, p.to, t0, healthMs, (s) => say(`waiting for ${p.to} to answer (${s} s)`));
  if (first.ok) {
    const r: UpdateResult = { from: p.from, to: p.to, ok: true, at: at() };
    writeResult(p.dataDir, r);
    return r;
  }
  // Nothing is decided: the new one runs on, and the one before it stays beside it.
  if ("open" in first) return { from: p.from, to: p.to, ok: false, open: first.open, at: at() };
  const notBack = rollBackWhy(p.target);
  const back = notBack === undefined;
  const t1 = sys.now();
  if (back) await restart(true);
  const up = back && (await waitHealthy(sys, p, p.from, t1, healthMs)).ok;
  const secs = Math.round(healthMs / 1000);
  const why = err ? `restart failed: ${err}` : "answered" in first && first.answered ? `${first.answered} answered instead of ${p.to} for ${secs} s` : `${p.to} didn't answer within ${secs} s`;
  const r: UpdateResult = {
    from: p.from,
    to: p.to,
    ok: false,
    rolledBack: back,
    reason: "health",
    detail: why + (back ? (up ? "" : `; ${p.from} didn't answer either`) : `; ${notBack}`),
    at: at(),
  };
  writeResult(p.dataDir, r);
  return r;
}

/** Whether this process runs as the systemd user service (systemd sets INVOCATION_ID). */
export const underSystemd = (env: Record<string, string | undefined> = process.env) => Boolean(env.INVOCATION_ID);

/** Where a Windows worker's --keep supervisor records its own pid (D684). */
export const winPidFile = (dataDir: string) => join(dataDir, "worker.pid");
export function readWorkerPid(dataDir: string): string {
  try {
    return readFileSync(winPidFile(dataDir), "utf8").trim();
  } catch {
    return "";
  }
}

/** What keeps a Windows worker up: the Scheduled Task, the Run key, or nothing (a foreground worker). */
export type WindowsSupervisor = { kind: "task"; pid?: string } | { kind: "run"; command: string; pid?: string };

/**
 * D690 (#280): which supervisor starts a Windows worker again. The task answers `/Query`; else
 * the per-user Run key's value is the command to start (D684). Neither: a foreground worker, and
 * the swap only says to restart Ducter.
 */
export async function windowsSupervisor(sys: UpdateSys, dataDir: string): Promise<WindowsSupervisor | undefined> {
  try {
    const q = await sys.run(["schtasks", "/Query", "/TN", WIN_TASK_NAME, "/FO", "LIST", "/V"], { timeoutMs: 15_000 });
    if (q.code === 0) return { kind: "task", ...(readWorkerPid(dataDir) ? { pid: readWorkerPid(dataDir) } : {}) };
  } catch {}
  try {
    const r = await sys.run(["reg", "query", WIN_RUN_KEY, "/v", WIN_RUN_VALUE], { timeoutMs: 15_000 });
    if (r.code === 0) {
      // "    DucterWorker    REG_SZ    "conhost" --headless "…\ducter.exe" worker …"
      const m = /^\s*DucterWorker\s+REG_SZ\s+(.+)$/im.exec(r.out);
      const command = m?.[1]?.trim();
      if (command) return { kind: "run", command, ...(readWorkerPid(dataDir) ? { pid: readWorkerPid(dataDir) } : {}) };
    }
  } catch {}
  return undefined;
}

/**
 * Starts the helper in its own transient unit, so `systemctl restart ducter` (which kills the
 * whole cgroup of the service) doesn't take it along. It runs the previous binary: known to work.
 * D690: on Windows, PowerShell's Start-Process starts the previous .exe detached and hidden.
 */
export async function launchFinish(sys: UpdateSys, p: FinishPlan, prev: string): Promise<Fail | undefined> {
  writePlan(p);
  if (p.restart === "windows-task" || p.restart === "windows-run") {
    const ps = `Start-Process -FilePath '${psQuote(prev)}' -ArgumentList 'update','--finish','${psQuote(planFile(p.dataDir))}' -WindowStyle Hidden`;
    const r = await sys.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], { timeoutMs: 20_000 });
    if (r.code !== 0) return fail("failed", `Start-Process: ${r.out.split("\n")[0] || `exit ${r.code}`}`);
    return;
  }
  const unit = `ducter-update-${p.to.replace(/[^0-9A-Za-z]/g, "-")}-${Math.floor(sys.now() / 1000)}`;
  const r = await sys.run(["systemd-run", "--user", "--collect", "--quiet", `--unit=${unit}`, `--setenv=DUCTER_DATA_DIR=${p.dataDir}`, prev, "update", "--finish", planFile(p.dataDir)], { timeoutMs: 20_000 });
  if (r.code !== 0) return fail("failed", `systemd-run: ${r.out.split("\n")[0] || `exit ${r.code}`}`);
}

/** The whole update on this machine, after its safe point: stage, swap, then restart from the helper. */
export interface RunInput extends StageInput {
  execPath: string;
  role: "home" | "worker";
  port: number;
  env?: Record<string, string | undefined>;
  /** D690: the caller is a command line, not the worker: the running worker has to be stopped first. */
  stopWorker?: boolean;
  /** Called after staging and before the swap: the safe point (wait for merges, turns). */
  settle?: () => Promise<Fail | undefined>;
}

export type RunOutcome =
  | { ok: true; restarting: true } // the helper restarts it; the outcome comes after
  | { ok: true; restarting: false; target: string } // swapped; nothing to restart (no service)
  | Fail;

/**
 * D1300: the update of a Ducter in its container. Nothing is swapped: the program goes beside the image's, and what
 * starts next is asked of docker/keep.py itself before this one ends for it.
 */
async function runBox(sys: UpdateSys, i: RunInput, box: Box): Promise<RunOutcome> {
  const pre = precheck(i);
  if (pre) return pre;
  const back = compareVersions(i.to, box.image);
  if (back < 0) return fail("under_image", `the image is ${box.image}`);
  if (back > 0 && !(await askCan(box, sys))) return fail("noexec");
  let staged: { binary: string; dir: string } | undefined;
  // One that is here may be another processor's by now, or damaged: then it is fetched again, which says why it can't be.
  const runs = async () => ((r) => r.code === 0 && r.out.includes(`ducter ${i.to}`))(await sys.run([programOf(box, i.to), "--version"], { timeoutMs: 20_000 }));
  if (back > 0 && !(isHere(box, i.to) && (await runs()))) {
    const s = await stage(sys, i);
    if (!s.ok) return s;
    staged = s;
  }
  const done = <T>(r: T) => (staged && rmSync(staged.dir, { recursive: true, force: true }), r);
  if (i.role === "home") readAhead(join(i.dataDir, "ducter.db")); // D1205
  if (i.settle) {
    i.onPhase?.("waiting");
    const f = await i.settle();
    if (f) return done(f);
  }
  const was = readResult(i.dataDir);
  try {
    // Said first: whoever starts next knows what it was for. Cut off before the rename, it is settled at the next start.
    writeResult(i.dataDir, { from: i.current, to: i.to, ok: true, at: new Date(sys.now()).toISOString() });
    if (staged) putIn(box, staged.binary, i.to);
    putAside(box, i.to);
  } catch (err) {
    if (was) writeResult(i.dataDir, was);
    return done(fail(/ENOSPC|EDQUOT/.test(String(err)) ? "disk" : "failed", (err as Error).message));
  }
  done(undefined);
  const next = await nextProgram(box, sys);
  const want = back > 0 ? programOf(box, i.to) : box.pick.at(-1);
  if (next !== want) {
    if (staged) rmSync(dirname(programOf(box, i.to)), { recursive: true, force: true });
    if (was) writeResult(i.dataDir, was);
    else rmSync(resultFile(i.dataDir), { force: true });
    return fail("failed", `${i.to} is in the folder, and ${next ?? "nothing"} would start`);
  }
  if (!box.kept) return { ok: true, restarting: false, target: want! };
  i.onPhase?.("restarting");
  return { ok: true, restarting: true };
}

export async function runUpdate(sys: UpdateSys, i: RunInput): Promise<RunOutcome> {
  if (i.box) return runBox(sys, i, i.box);
  const staged = await stage(sys, i);
  if (!staged.ok) return staged;
  if (i.settle) {
    i.onPhase?.("waiting");
    const f = await i.settle();
    if (f) return rmSync(staged.dir, { recursive: true, force: true }), f;
  }
  const platform = i.platform ?? process.platform;
  // An update that isn't decided yet: what it came from is still the way back, and what this one comes from.
  const before = existsSync(targetOf(i.execPath, { platform }).prev) ? undecided(i.dataDir, i.current) : undefined;
  const from = before?.from ?? i.current;
  const swapped = swapIn(staged.binary, i.execPath, { platform, keepPrev: Boolean(before) });
  rmSync(staged.dir, { recursive: true, force: true });
  if (!swapped.ok) return swapped;
  // D690 (#280): a Windows worker is restarted by what keeps it up (the Scheduled Task or the
  // Run key's --keep parent), the same way a Linux service is by systemd.
  if (platform === "win32") {
    const sup = await windowsSupervisor(sys, i.dataDir);
    if (!sup) {
      writeResult(i.dataDir, { from: i.current, to: i.to, ok: true, at: new Date(sys.now()).toISOString(), detail: "swapped; restart Ducter to run it" });
      return { ok: true, restarting: false, target: swapped.target };
    }
    i.onPhase?.("restarting");
    const plan: FinishPlan = {
      dataDir: i.dataDir,
      target: swapped.target,
      from,
      to: i.to,
      role: i.role,
      port: i.port,
      unit: UNIT,
      restart: sup.kind === "task" ? "windows-task" : "windows-run",
      ...(sup.kind === "task" ? { task: WIN_TASK_NAME } : { command: sup.command }),
      ...(sup.pid ? { pid: sup.pid } : {}),
      ...(i.stopWorker ? { stop: true } : {}),
      startedAt: new Date(sys.now()).toISOString(),
    };
    const f = await launchFinish(sys, plan, swapped.prev);
    if (f) {
      rollBack(swapped.target);
      return f;
    }
    return { ok: true, restarting: true };
  }
  const systemd = underSystemd(i.env);
  if (!systemd) {
    writeResult(i.dataDir, { from: i.current, to: i.to, ok: true, at: new Date(sys.now()).toISOString(), detail: "swapped; restart Ducter to run it" });
    return { ok: true, restarting: false, target: swapped.target };
  }
  i.onPhase?.("restarting");
  const plan: FinishPlan = { dataDir: i.dataDir, target: swapped.target, from, to: i.to, role: i.role, port: i.port, unit: UNIT, restart: "systemd", startedAt: new Date(sys.now()).toISOString() };
  const f = await launchFinish(sys, plan, swapped.prev);
  if (f) {
    // No helper: nothing restarts the new binary. Put the old one back rather than leave a surprise.
    rollBack(swapped.target);
    return f;
  }
  return { ok: true, restarting: true };
}

