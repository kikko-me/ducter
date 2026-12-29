// Ducter's own browser on a server (D151, research/39): Chrome for Testing, installed by Ducter
// into <dataDir>/browser, started headless (new headless: the real browser, no window) with a
// persistent profile per persona, reached over CDP on 127.0.0.1 only.
//
// Install, in one tap from Devices or `ducter ability add browser`:
//   1. the Stable `chrome` build for this platform from Chrome for Testing's JSON index;
//   2. unpacked with `unzip`, else Python's zipfile (Ubuntu ships python3, not always unzip);
//   3. Linux: the system libraries it needs (CHROME_PACKAGES, and any new one the zip's own deb.deps
//      names). As root Ducter installs the missing ones with apt-get (t64 names on Ubuntu 24.04); as
//      a normal user it says the one `sudo apt-get install` line to run. The container image
//      carries them, so there the way to more is a newer image;
//   4. one headless start that answers CDP, then installed.json records it.
import { containerYes, type YesTo } from "./container-yes.ts";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { IMAGE_UPDATE, inImage } from "@ducter/protocol/src/image.ts";
import { hasEnded, whichNow } from "@ducter/protocol/src/which.ts";
import { exitFlags, type ExitProxy } from "@ducter/protocol/src/browser-exit.ts";
import { chromeRun, chromeWall, downloadsOf } from "./run.ts";
import { BrowserTroubleError, freeOn, oomKills, troubleFrom, troubleOf, type BrowserTrouble } from "./trouble.ts";

type Env = Record<string, string | undefined>;
export type Exec = (argv: string[], opts?: { timeoutMs?: number; env?: Record<string, string>; signal?: AbortSignal }) => Promise<{ code: number; out: string }>;

export const CFT_INDEX = "https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json";

export interface Installed {
  version: string;
  path: string; // the chrome executable
  at: string;
}

export function browserDir(dataDir: string): string {
  return join(dataDir, "browser");
}

/** Chrome for Testing's name for this platform, or undefined where it has no build. */
export function cftPlatform(platform: string = process.platform, arch: string = process.arch): string | undefined {
  if (platform === "linux") return arch === "arm64" ? "linux-arm64" : arch === "x64" ? "linux64" : undefined;
  if (platform === "darwin") return arch === "arm64" ? "mac-arm64" : "mac-x64";
  return undefined;
}

/** Where the executable sits inside the unpacked zip. */
export function chromeInZip(plat: string): string {
  if (plat.startsWith("mac")) return join(`chrome-${plat}`, "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
  return join(`chrome-${plat}`, "chrome");
}

/** What Ducter installed. A folder that moved with its browser still names the old place: the same Chrome in this folder is the one. */
export function readInstalled(dataDir: string): Installed | undefined {
  try {
    const dir = browserDir(dataDir);
    const j = JSON.parse(readFileSync(join(dir, "installed.json"), "utf8"));
    if (typeof j?.path !== "string" || typeof j?.version !== "string") return undefined;
    const at = j.path.lastIndexOf(`/browser/${j.version}/`);
    const here = at < 0 ? undefined : join(dir, j.path.slice(at + "/browser/".length));
    if (here && here !== j.path && existsSync(here)) return { ...j, path: here };
    if (existsSync(j.path)) return j;
  } catch {
    /* none */
  }
  return undefined;
}

export interface FindOptions {
  env?: Env;
  which?: (cmd: string) => string | null;
  platform?: string;
}

/**
 * The Chrome Ducter's browser runs on: DUCTER_CHROME (a path), else the one Ducter installed,
 * else on Linux a system Chrome or Chromium on PATH (not a snap: its confinement keeps the
 * profile out of Ducter's data folder).
 */
export function findChrome(dataDir: string, o: FindOptions = {}): { path: string; version?: string; source: "env" | "ducter" | "system" } | undefined {
  const env = o.env ?? process.env;
  const pinned = env.DUCTER_CHROME?.trim();
  if (pinned) return existsSync(pinned) ? { path: pinned, source: "env" } : undefined;
  const mine = readInstalled(dataDir);
  if (mine) return { path: mine.path, version: mine.version, source: "ducter" };
  if ((o.platform ?? process.platform) !== "linux") return undefined;
  const which = o.which ?? ((c: string) => whichNow(c));
  for (const name of ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser"]) {
    const p = which(name);
    if (p && !p.startsWith("/snap/")) return { path: p, source: "system" };
  }
  return undefined;
}

const defaultExec: Exec = async (argv, opts = {}) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let kill: (() => void) | undefined;
  const onAbort = () => kill?.();
  try {
    const p = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: { ...process.env, ...opts.env } });
    kill = () => p.kill();
    timer = setTimeout(() => kill?.(), opts.timeoutMs ?? 120_000);
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.signal?.aborted) kill();
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    return { code, out: [out.trim(), err.trim()].filter(Boolean).join("\n") };
  } catch (e) {
    return { code: -1, out: (e as Error).message };
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
};

/**
 * What Chrome with no window needs of a Linux system, as Debian names it (docker/Dockerfile installs
 * the same list; scripts/image.test.ts holds the two together).
 */
export const CHROME_PACKAGES = [
  "libasound2", "libatk-bridge2.0-0", "libatk1.0-0", "libatspi2.0-0", "libcairo2", "libcups2", "libcurl3-gnutls", "libdbus-1-3", "libexpat1",
  "libgbm1", "libglib2.0-0", "libnspr4", "libnss3", "libpango-1.0-0", "libudev1", "libx11-6", "libxcb1", "libxcomposite1", "libxdamage1",
  "libxext6", "libxfixes3", "libxkbcommon0", "libxrandr2", "fonts-liberation", "fonts-noto-cjk",
];

/** deb.deps lines → package names: versions dropped, the first of alternatives; none that only a window or Chrome's own installer uses. */
export function debPackages(debDeps: string): string[] {
  const skip = new Set(["wget", "xdg-utils", "libc6", "ca-certificates", "libgtk-3-0", "libvulkan1"]);
  return debDeps
    .split("\n")
    .map((l) => l.split("|")[0]!.replace(/\(.*?\)/g, "").trim())
    .filter((n) => n && !skip.has(n));
}

/** Libraries `ldd` can't find for the executable (empty: it can start). */
export async function missingLibs(chrome: string, exec: Exec = defaultExec): Promise<string[]> {
  const r = await exec(["ldd", chrome], { timeoutMs: 20_000 });
  if (r.code !== 0 && !r.out) return [];
  return r.out
    .split("\n")
    .filter((l) => /not found/.test(l))
    .map((l) => l.trim().split(/\s/)[0]!)
    .filter(Boolean);
}

/** Ubuntu 24.04 renamed some libraries for 64-bit time (libasound2 → libasound2t64): pick what apt has. */
export async function aptNames(pkgs: string[], exec: Exec = defaultExec): Promise<string[]> {
  const out: string[] = [];
  for (const p of pkgs) {
    const t64 = `${p}t64`;
    const has = await exec(["apt-cache", "show", "--no-all-versions", t64], { timeoutMs: 20_000 });
    out.push(has.code === 0 && has.out.includes(`Package: ${t64}`) ? t64 : p);
  }
  return out;
}

export type InstallStep = "download" | "unpack" | "libraries" | "check";

/** The trouble a failed install names; undefined when it never got a Chrome here. */
export const installTrouble = (r: InstallResult): BrowserTrouble | undefined =>
  r.ok || r.reason === "failed" ? undefined : r.reason === "start" ? r.trouble : { why: r.reason === "deps" ? "libraries" : r.reason, command: r.command };

export type InstallResult =
  | { ok: true; version: string; path: string; installedLibs?: string[] }
  | { ok: false; reason: "deps"; command: string; missing: string[]; version: string; path: string }
  | { ok: false; reason: "sandbox"; command: string; version: string; path: string }
  /** In the container image: it lacks a library, and a newer image is the way to it. */
  | { ok: false; reason: "image"; command: string; missing: string[]; version: string; path: string }
  /** It is here and can't start, for a reason with no line to run. */
  | { ok: false; reason: "start"; trouble: BrowserTrouble; version: string; path: string }
  | { ok: false; reason: "failed"; message: string };

/** Where Ubuntu 23.10+ keeps the switch that stops unprivileged user namespaces (AppArmor). */
export const USERNS_SWITCH = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";
export const APPARMOR_PROFILE = "/etc/apparmor.d/ducter-chrome";
/** A path a quoted AppArmor name holds as it is: nothing of its patterns ([]{}*?^,), variables (@{) or escapes, no control character. */
const PLAIN_FOLDER = /^[^\[\]{}*?^,@"\\\p{Cc}]+$/u;

/**
 * Ubuntu 23.10+ (24.04: hel-like servers) stops unprivileged user namespaces with AppArmor, so a
 * normal user's Chrome dies at start ("No usable sandbox!"). The fix Chrome documents keeps the
 * sandbox: an AppArmor profile that allows user namespaces for this one binary, by a glob over the
 * versions Ducter installs, so the next Chrome needs no second line. Found by the E2E rig (D172).
 * AppArmor matches the real path, and one written for another data folder allows nothing here, so
 * the line always names the Chrome that failed (`chrome`; one Ducter didn't install, by itself).
 * undefined: the folder's name has a character AppArmor reads as a pattern or an end, so no line is right for it.
 */
export function sandboxCommand(dataDir: string, chrome?: string): string | undefined {
  const real = (p: string) => {
    try {
      return realpathSync(p);
    } catch {
      return p;
    }
  };
  const dir = real(browserDir(dataDir));
  const exe = chrome ? real(chrome) : undefined;
  const from = exe ? relative(dir, exe) : "";
  const mine = !exe || (!from.startsWith("..") && !isAbsolute(from));
  const base = mine ? dir : exe;
  if (!PLAIN_FOLDER.test(base)) return undefined;
  const glob = mine ? join(dir, "*", "chrome-linux*", "chrome") : exe;
  // Quoted for AppArmor, then for printf's format, the double quotes around it, and the single ones around all of it.
  const inside = (/^[\w./*-]+$/.test(glob) ? glob : `"${glob}"`).replaceAll("%", "%%").replace(/[\\"$`]/g, "\\$&").replaceAll("'", `'\\''`);
  const profile = `abi <abi/4.0>,\\ninclude <tunables/global>\\nprofile ducter-chrome ${inside} flags=(unconfined) {\\n  userns,\\n}\\n`;
  return `sudo sh -c 'printf "${profile}" > ${APPARMOR_PROFILE} && apparmor_parser -r ${APPARMOR_PROFILE}'`;
}

const readOr = (p: string): string | undefined => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
};
/** AppArmor is what stops Chrome's sandbox for a normal user here: the one case the line above mends. */
export const usernsRestricted = (read: (p: string) => string | undefined = readOr): boolean => (read(USERNS_SWITCH) ?? "").trim() === "1";

/** The one line for Chrome's missing libraries on this system. */
async function librariesCommand(chrome: string, exec: Exec): Promise<{ command: string; packages: string[] }> {
  const depsFile = join(dirname(chrome), "deb.deps");
  const pkgs = [...CHROME_PACKAGES, ...(existsSync(depsFile) ? debPackages(readFileSync(depsFile, "utf8")) : [])];
  const packages = await aptNames([...new Set(pkgs)], exec);
  return { command: `sudo apt-get install -y --no-install-recommends ${packages.join(" ")}`, packages };
}

/** The cause with the line that mends it, where Ducter knows one that does. */
async function withCommand(t: BrowserTrouble, { chrome, profileDir, restricted = usernsRestricted() }: LaunchOptions): Promise<BrowserTrouble> {
  if (t.why === "sandbox") {
    // <dataDir>/browser-profiles/<name>, or <dataDir>/browser/check-profile.
    if (!restricted) return { ...t, detail: "No usable sandbox!" };
    const command = sandboxCommand(dirname(dirname(profileDir)), chrome);
    return command ? { ...t, command } : { ...t, detail: `No usable sandbox! The line that would allow it can't be written safely for a folder named ${dirname(dirname(profileDir))}: Ducter's folder needs a name of plain letters and digits` };
  }
  if (t.why === "unknown" && /profile appears to be in use/i.test(t.detail ?? "")) {
    // Another computer's name on the lock (this one renamed, or the folder copied from there): Ducter can't know that
    // nobody there has it open, so it says how to take the lock off and never does it by itself.
    try {
      const lock = join(profileDir, "SingletonLock");
      const held = readlinkSync(lock);
      return held.slice(0, held.lastIndexOf("-")) === hostname() ? t : { ...t, command: `rm '${lock.replaceAll("'", `'\\''`)}'` };
    } catch {
      return t;
    }
  }
  if (t.why !== "libraries") return t;
  if (inImage()) return { ...t, why: "image", command: IMAGE_UPDATE };
  return whichNow("apt-get") ? { ...t, command: (await librariesCommand(chrome, defaultExec)).command } : t;
}

export interface InstallOptions {
  dataDir: string;
  platform?: string;
  arch?: string;
  fetch?: typeof fetch;
  exec?: Exec;
  /** Running as root (installs system libraries itself). */
  root?: boolean;
  /** In Ducter's container image (default: inImage()). */
  image?: boolean;
  /** The start check (default: launch headless once and ask CDP for its version). */
  check?: (chrome: string) => Promise<string | BrowserTrouble | undefined>;
  /** Stop an install in progress (the home stopping, a person leaving). Partial files are removed. */
  signal?: AbortSignal;
  onStep?: (s: InstallStep) => void;
}

/** Unpack a zip into dir: unzip, else python3's zipfile (then mark the files executable, which zipfile drops). */
async function unpack(zip: string, dir: string, exec: Exec, signal?: AbortSignal): Promise<boolean> {
  if ((await exec(["unzip", "-q", "-o", zip, "-d", dir], { timeoutMs: 300_000, signal })).code === 0) return true;
  if ((await exec(["python3", "-I", "-m", "zipfile", "-e", zip, dir], { timeoutMs: 300_000, signal })).code !== 0) return false;
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else chmodSync(p, 0o755);
    }
  };
  walk(dir);
  return true;
}

/** Install (or reinstall) Chrome for Testing for this machine. Never touches another Chrome. */
export async function installChrome(o: InstallOptions): Promise<InstallResult> {
  const plat = cftPlatform(o.platform, o.arch);
  if (!plat) return { ok: false, reason: "failed", message: `Chrome for Testing has no build for ${o.platform ?? process.platform}/${o.arch ?? process.arch}` };
  const cancelled = (): InstallResult | undefined => (o.signal?.aborted ? { ok: false, reason: "failed", message: "cancelled" } : undefined);
  const stopped = cancelled();
  if (stopped) return stopped;
  const exec = o.exec ?? defaultExec;
  const get = o.fetch ?? fetch;
  const dir = browserDir(o.dataDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let version: string;
  let url: string;
  o.onStep?.("download");
  try {
    const idx = (await (await get(CFT_INDEX, { signal: o.signal })).json()) as any;
    const stable = idx?.channels?.Stable;
    version = String(stable?.version ?? "");
    url = (stable?.downloads?.chrome as { platform: string; url: string }[] | undefined)?.find((d) => d.platform === plat)?.url ?? "";
    if (!version || !url) throw new Error(`no Stable chrome for ${plat} in the index`);
  } catch (e) {
    return { ok: false, reason: "failed", message: `couldn't read Chrome for Testing's index: ${(e as Error).message}` };
  }
  const stoppedAfterIndex = cancelled();
  if (stoppedAfterIndex) return stoppedAfterIndex;
  const target = join(dir, version);
  const chrome = join(target, chromeInZip(plat));
  if (!existsSync(chrome)) {
    const zip = join(dir, `chrome-${plat}-${version}.zip`);
    const part = `${target}.part`;
    try {
      const res = await get(url, { signal: o.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await Bun.write(zip, res);
      const stoppedAfterDownload = cancelled();
      if (stoppedAfterDownload) return stoppedAfterDownload;
      o.onStep?.("unpack");
      rmSync(part, { recursive: true, force: true });
      mkdirSync(part, { recursive: true });
      if (!(await unpack(zip, part, exec, o.signal))) {
        return { ok: false, reason: "failed", message: "couldn't unpack Chrome: install unzip or python3" };
      }
      const stoppedAfterUnpack = cancelled();
      if (stoppedAfterUnpack) return stoppedAfterUnpack;
      rmSync(target, { recursive: true, force: true });
      renameSync(part, target);
      rmSync(zip, { force: true });
      if (!existsSync(chrome)) return { ok: false, reason: "failed", message: `the Chrome ${version} zip has no ${chromeInZip(plat)}` };
    } catch (e) {
      return { ok: false, reason: "failed", message: o.signal?.aborted ? "cancelled" : `couldn't download Chrome ${version}: ${(e as Error).message}` };
    } finally {
      // An interrupted install leaves no zip and no half-unpacked folder (issue #308).
      if (cancelled() || !existsSync(chrome)) {
        rmSync(part, { recursive: true, force: true });
        if (!existsSync(target)) rmSync(zip, { force: true });
      }
    }
  }
  const stoppedBeforeCheck = cancelled();
  if (stoppedBeforeCheck) return stoppedBeforeCheck;
  // On the disk from here on, whether it can start or not: that is judged by starting it, again after each
  // change (can-start.ts), so the line run once is enough and nobody taps Add again.
  const keep = () => writeFileSync(join(dir, "installed.json"), JSON.stringify({ version, path: chrome, at: new Date().toISOString() } satisfies Installed, null, 2) + "\n", { mode: 0o600 });
  let installedLibs: string[] | undefined;
  if (plat.startsWith("linux")) {
    o.onStep?.("libraries");
    const missing = await missingLibs(chrome, exec);
    if (missing.length && (o.image ?? inImage())) {
      keep();
      return { ok: false, reason: "image", command: IMAGE_UPDATE, missing, version, path: chrome };
    }
    if (missing.length) {
      const { command, packages: all } = await librariesCommand(chrome, exec);
      if (!o.root) {
        keep();
        return { ok: false, reason: "deps", command, missing, version, path: chrome };
      }
      const env = { DEBIAN_FRONTEND: "noninteractive" };
      await exec(["apt-get", "update", "-q"], { timeoutMs: 300_000, env });
      const r = await exec(["apt-get", "install", "-y", "-q", "--no-install-recommends", ...all], { timeoutMs: 600_000, env });
      if (r.code !== 0) return { ok: false, reason: "failed", message: `apt-get couldn't install Chrome's libraries: ${r.out.split("\n").slice(-3).join(" ")}` };
      installedLibs = all;
      const still = await missingLibs(chrome, exec);
      if (still.length) return { ok: false, reason: "failed", message: `Chrome still lacks ${still.join(", ")}` };
    }
  }
  o.onStep?.("check");
  const answered = await (o.check ?? ((p: string) => checkChrome(p, o.dataDir)))(chrome);
  if (!answered) return { ok: false, reason: "failed", message: `Chrome ${version} didn't start headless here` };
  keep();
  if (typeof answered === "object") {
    if (answered.command && (answered.why === "sandbox" || answered.why === "image")) return answered.why === "sandbox" ? { ok: false, reason: "sandbox", command: answered.command, version, path: chrome } : { ok: false, reason: "image", command: answered.command, missing: [], version, path: chrome };
    if (answered.command && answered.why === "libraries") return { ok: false, reason: "deps", command: answered.command, missing: [], version, path: chrome };
    return { ok: false, reason: "start", trouble: answered, version, path: chrome };
  }
  // Older versions Ducter installed before: gone, once this one answers.
  for (const f of readdirSync(dir)) if (f !== version && /^\d+\.\d+\.\d+\.\d+$/.test(f)) rmSync(join(dir, f), { recursive: true, force: true });
  return { ok: true, version, path: chrome, ...(installedLibs ? { installedLibs } : {}) };
}

/** The user agent a normal Chrome of this major version sends here, without new headless's "HeadlessChrome". */
export function plainUserAgent(version: string, platform: string = process.platform, arch: string = process.arch): string {
  const major = version.split(".")[0] || "157";
  const os = platform === "darwin" ? "Macintosh; Intel Mac OS X 10_15_7" : platform === "win32" ? "Windows NT 10.0; Win64; x64" : arch === "arm64" ? "X11; Linux aarch64" : "X11; Linux x86_64";
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

export interface LaunchOptions {
  chrome: string;
  profileDir: string;
  version?: string;
  lang?: string;
  width?: number;
  height?: number;
  root?: boolean;
  platform?: string;
  /** Show a window (debugging on a Mac); default headless. */
  headed?: boolean;
  /** What the person said yes to in Ducter's container (container-yes.ts); none: Chrome doesn't start there. */
  yes?: YesTo | undefined;
  /**
   * D840: this computer's Exit, as stored on it: a proxy for every site (`--proxy-server`) or
   * only the listed ones (a `data:` PAC), plus the WebRTC policy. Never a password: a proxy
   * password is answered over CDP (proxy-auth.ts), never a flag.
   */
  exit?: ExitProxy;
  /** Ends the Chrome it started, at once. */
  signal?: AbortSignal;
  /** Its process, the moment it is there. */
  spawned?: (pid: number) => void;
  /** Test seam: AppArmor stops a normal user's sandbox here (default: read from the system). */
  restricted?: boolean;
  /** More flags (DUCTER_CHROME_FLAGS: demos and tests, e.g. --host-resolver-rules). */
  extra?: string[];
}

/** Chrome's flags for Ducter's browser. Everything on 127.0.0.1; nothing syncs or phones home. */
export function chromeArgs(o: LaunchOptions): string[] {
  const args = [
    o.headed ? "" : "--headless=new",
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    `--user-data-dir=${o.profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--password-store=basic",
    "--disable-sync",
    "--disable-features=Translate,MediaRouter,OptimizationHints,AutofillServerCommunication",
    "--disable-background-networking",
    "--metrics-recording-only",
    `--window-size=${o.width ?? 1280},${o.height ?? 800}`,
    `--lang=${o.lang ?? "en-US"}`,
    ...(o.version ? [`--user-agent=${plainUserAgent(o.version, o.platform)}`] : []),
    ...((o.platform ?? process.platform) === "darwin" ? ["--use-mock-keychain"] : []),
    // D840: the Exit, before the test hook, so DUCTER_CHROME_FLAGS still wins in a demo.
    ...(o.exit ? exitFlags(o.exit) : []),
    ...(o.extra ?? []),
    "about:blank",
  ];
  return args.filter(Boolean);
}

export interface Launched {
  proc: ReturnType<typeof Bun.spawn>;
  wsUrl: string;
  /** The one folder this Chrome may save to, when that isn't the task's (downloads.ts). */
  downloads?: string;
}

/**
 * A Ducter browser left running on this profile by a Ducter that didn't stop cleanly (a crash, a
 * kill -9) holds the profile, and a new Chrome on it exits at once. Chrome's SingletonLock names
 * its pid ("<host>-<pid>"); when that process is a Chrome on this very profile, quit it.
 * In a container the host is the container's: a lock of another one belongs to the container this
 * one replaced, and Chrome would refuse the profile as open on another computer. It goes.
 */
export async function quitStale(profileDir: string, exec: Exec = defaultExec, here: { image: boolean; host: string } = { image: inImage(), host: hostname() }): Promise<boolean> {
  let target: string;
  try {
    target = readlinkSync(join(profileDir, "SingletonLock"));
  } catch {
    return false;
  }
  if (here.image && target.slice(0, target.lastIndexOf("-")) !== here.host) {
    for (const f of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) rmSync(join(profileDir, f), { force: true });
    return false;
  }
  const pid = Number(target.split("-").pop());
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return false;
  const ps = await exec(["ps", "-o", "command=", "-p", String(pid)], { timeoutMs: 5_000 });
  if (ps.code !== 0 || !ps.out.includes(`--user-data-dir=${profileDir}`)) return false;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return false;
  }
  for (let i = 0; i < 50; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await Bun.sleep(100);
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    /* gone */
  }
  return true;
}

/** Whether a program that runs here has this profile open: its lock names one (quitStale has quit Ducter's own). */
function heldHere(profileDir: string): boolean {
  try {
    const lock = readlinkSync(join(profileDir, "SingletonLock"));
    const at = lock.lastIndexOf("-");
    const pid = Number(lock.slice(at + 1));
    if (lock.slice(0, at) !== hostname() || !(pid > 1)) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return (e as { code?: string }).code === "EPERM"; // another user's
    }
  } catch {
    return false;
  }
}

/** Start Chrome on a profile and wait for its DevTools endpoint. One that ended with no known cause, or for memory, is started once more. */
export async function launchChrome(o: LaunchOptions, timeoutMs = 20_000): Promise<Launched> {
  try {
    return await launchOnce(o, timeoutMs);
  } catch (e) {
    const why = troubleOf(e)?.why;
    if ((why !== "unknown" && why !== "memory") || o.signal?.aborted) throw e;
    await Bun.sleep(500);
    return launchOnce(o, timeoutMs);
  }
}

async function launchOnce(o: LaunchOptions, timeoutMs: number): Promise<Launched> {
  if (inImage() && !o.yes) throw new Error("Ducter's browser in its container is an experiment and nobody has turned it on: Browse the web (上网) on this computer's card in Devices asks");
  const logFile = `${o.profileDir}.log`;
  const portFile = join(o.profileDir, "DevToolsActivePort");
  // Chrome's own messages go beside the profile (a file, so a full pipe never stalls it).
  // In the image's fence it saves downloads to a folder of its own (downloads.ts).
  let downloads: string | undefined;
  let proc: ReturnType<typeof Bun.spawn>;
  const killed = oomKills();
  const stopped = () => new Error("Ducter stopped while its browser was starting");
  if (o.signal?.aborted) throw stopped();
  try {
    mkdirSync(o.profileDir, { recursive: true, mode: 0o700 });
    await quitStale(o.profileDir);
    rmSync(portFile, { force: true });
    downloads = inImage() && chromeWall({ root: o.root }) === "fence" ? downloadsOf(o.profileDir) : undefined;
    if (downloads) mkdirSync(downloads, { recursive: true, mode: 0o700 });
    const run = chromeRun(o.chrome, chromeArgs(o), { root: o.root, write: [o.profileDir, ...(downloads ? [downloads] : [])], bare: o.yes === "none" });
    writeFileSync(logFile, "", { mode: 0o600 }); // an earlier start's words are never read as this one's
    if (o.signal?.aborted) throw stopped();
    proc = Bun.spawn(run.argv, { ...(run.env ? { env: run.env } : {}), stdout: "ignore", stderr: Bun.file(logFile), stdin: "ignore" });
  } catch (e) {
    if ((e as { code?: string }).code === "ENOSPC") throw new BrowserTroubleError({ why: "disk" });
    throw e;
  }
  // At once, not at the next look: the process that stops may be gone by then.
  o.signal?.addEventListener("abort", () => proc.kill("SIGKILL"), { once: true });
  o.spawned?.(proc.pid);
  const until = Date.now() + timeoutMs;
  const { parseActivePort } = await import("./cdp.ts");
  while (Date.now() < until) {
    if (o.signal?.aborted) throw stopped();
    // A process ended by a signal has no exit code: a server's Chrome died in a quarter of a second, and was waited for.
    if (hasEnded(proc)) {
      const free = freeOn(o.profileDir);
      const trouble = troubleFrom({ code: proc.exitCode, signal: proc.signalCode === null ? null : String(proc.signalCode), log: readOr(logFile) ?? "", ...(free !== undefined ? { free } : {}), oom: killed !== undefined && (oomKills() ?? 0) > killed, held: heldHere(o.profileDir) });
      throw new BrowserTroubleError(await withCommand(trouble, o));
    }
    if (existsSync(portFile)) {
      const url = parseActivePort(readFileSync(portFile, "utf8"));
      if (url) return { proc, wsUrl: url, ...(downloads ? { downloads } : {}) };
    }
    await Bun.sleep(100);
  }
  proc.kill();
  throw new Error("Chrome didn't open its DevTools port in time");
}

const runs = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/**
 * The Chrome of a check whose Ducter was killed under it: ended by the pid it left ("<chrome> <ducter>"), when that
 * is still a Chrome on this folder. One another Ducter is running now (`ducter doctor` beside the app) is waited for.
 */
async function quitCheck(profileDir: string, pidFile: string): Promise<void> {
  const left = () => (readOr(pidFile) ?? "").split(" ").map(Number);
  for (let i = 0; i < 250; i++) {
    const [, by] = left();
    if (!by || by === process.pid || !runs(by)) break;
    await Bun.sleep(100);
  }
  const [pid = 0] = left();
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return;
  const ps = await defaultExec(["ps", "-o", "command=", "-p", String(pid)], { timeoutMs: 5_000 });
  if (ps.code !== 0 || !ps.out.includes(`--user-data-dir=${profileDir}`)) return;
  try {
    process.kill(pid, "SIGKILL"); // its profile is thrown away: nothing to save
  } catch {
    /* gone */
  }
}

function keepPid(pidFile: string, pid: number) {
  try {
    writeFileSync(pidFile, `${pid} ${process.pid}`, { mode: 0o600 });
  } catch {
    /* a full disk: the check itself says so */
  }
}

/** One headless start on a throwaway profile: the version CDP answers, why it can't start, or undefined (it said nothing). */
export async function checkChrome(chrome: string, dataDir: string, platform: string = process.platform, signal?: AbortSignal): Promise<string | BrowserTrouble | undefined> {
  const profileDir = join(browserDir(dataDir), "check-profile");
  const pidFile = `${profileDir}.pid`;
  await quitCheck(profileDir, pidFile);
  rmSync(profileDir, { recursive: true, force: true });
  let launched: Launched | undefined;
  try {
    launched = await launchChrome({ chrome, profileDir, platform, root: process.getuid?.() === 0, yes: containerYes(dataDir), ...(signal ? { signal } : {}), spawned: (pid) => keepPid(pidFile, pid) });
    const { connectCdp } = await import("./cdp.ts");
    const cdp = await connectCdp(launched.wsUrl);
    const v = await cdp?.send("Browser.getVersion").catch(() => undefined);
    await cdp?.send("Browser.close").catch(() => {});
    cdp?.close();
    return v?.product ? String(v.product) : undefined;
  } catch (e) {
    return troubleOf(e);
  } finally {
    launched?.proc.kill();
    await launched?.proc.exited;
    rmSync(profileDir, { recursive: true, force: true });
    rmSync(pidFile, { force: true });
  }
}
