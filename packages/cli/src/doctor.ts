// `ducter doctor`: what this Mac has, what's missing, and the one command that fixes it.
// Every probe goes through `Host`, so tests fake the machine (no real logins, no model calls).
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import { PI_INSTALL } from "@ducter/protocol/src/api-keys.ts";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { MsgKey, T } from "./i18n.ts";
import { probeHarnesses } from "@ducter/core/src/harness-probe.ts";
import type { BrowserTrouble } from "@ducter/core/src/browser/trouble.ts";
import { POPPLER_TOOLS, popplerCmd, timeCmd } from "@ducter/core/src/pkg-line.ts";
import { CLAUDE_TOKEN_ENV, HARNESS_KEYS, harnessName } from "@ducter/protocol";
import { HARNESS_FACTS, versionStanding } from "@ducter/protocol/src/harness-facts.ts";
import { readKeys } from "@ducter/protocol/src/keys.ts";
import { gitEnv, nmemEnv, toolEnv } from "@ducter/protocol/src/tool-env.ts";
import { childEnvironment } from "@ducter/runner/src/child-env.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";
import { RECORD_FILE, type MemRecord } from "@ducter/core/src/memory-watch.ts";
import { REFRESH_RECORD } from "@ducter/core/src/unit-refresh.ts";
import { homedir } from "node:os";
import { spawnNow } from "@ducter/protocol/src/which.ts";
import { inImage } from "@ducter/protocol/src/image.ts";

export const MIN_BUN = "1.3.0";

export interface RunResult {
  code: number;
  stdout: string;
  /** D523: stderr on its own (stdout falls back to it when stdout is empty). */
  stderr?: string;
  /** D1247: killed at its limit. */
  timedOut?: boolean;
}

export interface Host {
  /** Absolute path of a command on PATH, or null. */
  which(cmd: string): string | null;
  /** Runs a command with stdin closed; never throws (code -1 on spawn failure or timeout). */
  run(cmd: string[], timeoutMs?: number): Promise<RunResult>;
  /** "free" | "ducter" (a Ducter answers /health) | "busy". */
  port(port: number): Promise<"free" | "ducter" | "busy">;
  /** Creates the dir if needed and proves a file can be written there. */
  writable(dir: string): boolean;
  /** True inside the `bun build --compile` binary: Bun is built in. */
  compiled: boolean;
  bunVersion: string;
  /** process.platform; on "linux", doctor speaks to a server (headless logins, service, devices). */
  platform?: string;
  /** Devices paired with this Ducter (core/src/auth.ts). */
  pairedDevices?(): number;
  /** Whether Ducter's own browser starts here, judged by starting it when nothing proven stands; undefined: it has none here. */
  browser?(): Promise<{ trouble?: BrowserTrouble } | undefined>;
  /** Whether a file exists (CuaDriver.app in /Applications, off PATH). */
  exists?(path: string): boolean;
  /** D549: the user id Ducter runs as (0 is root); absent: not known (tests, Windows). */
  uid?(): number | undefined;
  /** Inside Ducter's container image (design/box.md): no service, no package manager, no desktop there. */
  image?: boolean;
  /** The environment and a file reader, for pi's and DeepSeek Harness's keys (presence only). Absent: none. */
  env?: Record<string, string | undefined>;
  read?(path: string): string | undefined;
}

const CUA_APP_BIN = "/Applications/CuaDriver.app/Contents/MacOS/cua-driver";
const CUA_TOOLS = ["browser_prepare", "get_browser_state", "browser_navigate"];

export type CheckId = "bun" | "git" | "claude" | "codex" | "pi" | "dsh" | "nmem" | "cua" | "port" | "data" | "service" | "devices" | "facts" | "home" | "cli" | "pdf" | "memory" | "user" | "clock" | "browser";
export type CheckStatus = "ok" | "missing" | "warn";

export interface Check {
  id: CheckId;
  label: string;
  status: CheckStatus;
  required: boolean;
  detail: string;
  fix?: string; // one shell command, or a URL
  /**
   * The app may run `fix` itself, in the background (Ducter.app's first run): "install" is an
   * official installer that needs no terminal; "signin" opens the browser and finishes by itself.
   * Absent: the fix needs a person at a terminal (or is a URL).
   */
  action?: "install" | "signin" | "update" | "grant";
  /** Fine because it is switched off (memory with DUCTER_MEMORY=off): never listed as ready. */
  off?: boolean;
  /** Nothing to say to a person (Bun built into the binary): left out of the printed report. */
  quiet?: boolean;
}

export interface DoctorReport {
  checks: Check[];
  ok: boolean; // every required check passed
  harnessReady: boolean;
}

export interface DoctorOptions {
  port: number;
  dataDir: string;
  memoryOff?: boolean; // default: DUCTER_MEMORY=off
  /** Tests: the systemd user unit's path (default ~/.config/systemd/user/ducter.service). */
  unitPath?: string;
}

/**
 * The official commands, each checked against its vendor's installer or `--help` (2026-11-09):
 * Claude Code's native installer (code.claude.com; installs under ~/.local, no sudo), Codex's
 * standalone installer (github.com/openai/codex README; ~/.local/bin, no sudo, no Homebrew),
 * cua-driver's canonical installer (the URL `cua-driver update --apply` itself runs; puts
 * CuaDriver.app in /Applications). `--no-connect` keeps it from wiring itself into the person's
 * other agents (Ducter runs its own), `--no-test` skips its self-test, `--no-modify-path` leaves
 * the shell profile alone (Ducter finds it in /Applications).
 */
export const FIX = {
  bun: "curl -fsSL https://bun.sh/install | bash",
  git: "xcode-select --install",
  claudeInstall: "curl -fsSL https://claude.ai/install.sh | bash",
  claudeLogin: "claude auth login",
  codexInstall: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  codexLogin: "codex login",
  nmemInstall: "https://mem.nowledge.co",
  nmemUp: "nmem status",
  cua: '/bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)" -- --no-connect --no-test --no-modify-path',
  cuaUpdate: "cua-driver update --apply",
  cuaGrant: "cua-driver permissions grant",
  // DeepSeek Harness: a key Ducter keeps (keys.env, 0600, D102), or (D371) its app's DeepSeek account.
  dshKey: "ducter key add < a file holding a DeepSeek API key, or sign in to your DeepSeek account in the DeepSeek Harness app",
  port: (p: number) => `DUCTER_PORT=${p + 1} ducter up`,
  data: (d: string) => `mkdir -p "${d}" && chmod u+w "${d}"`,
};

/** A Linux server has no browser and no Homebrew; research/29 has the evidence for each line. */
export const SERVER_FIX = {
  git: "sudo apt-get install -y git",
  codexInstall: "npm install -g @openai/codex",
  nmemInstall: "pipx install nmem-cli",
  claudeLogin: "claude auth login",
  codexLogin: "codex login --device-auth",
  service: "ducter service install",
  linger: (u: string) => `sudo loginctl enable-linger ${u}`,
  devices: "ducter pair",
  clock: "sudo timedatectl set-ntp true",
};

/** D684 (#270): Windows' own install lines. PowerShell runs the downloaded script as a string
 *  (a .ps1 file needs a signature there); Codex comes from npm; Git for Windows is the one
 *  prerequisite a Windows worker needs. Nothing here is a POSIX shell line. */
export const WINDOWS_FIX = {
  bun: 'powershell -c "irm bun.sh/install.ps1 | iex"',
  git: "winget install --id Git.Git -e",
  claudeInstall: 'powershell -c "irm https://claude.ai/install.ps1 | iex"',
  codexInstall: "npm install -g @openai/codex",
  nmemInstall: "https://mem.nowledge.co",
  service: "ducter service install --worker",
};

/** D549: the way off root: the install line run as root makes an ordinary user and installs there. */
export const ROOT_FIX = "https://ducter.ai/docs/install#signed-in-as-root";

/** D1223: a time service that runs and gets no answer has no one command. */
export const CLOCK_FIX = "https://ducter.ai/docs/install#keep-the-clock-right";
/** Seconds a clock may be off before it is said: a Date header is whole seconds, plus the way here. */
const CLOCK_OFF_S = 3;

/** Compares dotted versions numerically; non-numeric parts count as 0. */
export function versionAtLeast(have: string, min: string): boolean {
  const a = have.split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const b = min.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < b.length; i++) {
    if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i]!;
  }
  return true;
}

const firstVersion = (s: string) => s.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? s.trim().split("\n")[0] ?? "";

function parseJson(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

export async function runDoctor(host: Host, t: T, opts: DoctorOptions): Promise<DoctorReport> {
  const server = host.platform === "linux";
  const windows = host.platform === "win32";
  const c = (id: CheckId, labelKey: MsgKey, status: CheckStatus, required: boolean, detailKey: MsgKey, vars: Record<string, string | number> = {}, fix?: string, action?: Check["action"]): Check => ({
    id,
    label: t(labelKey, vars),
    status,
    required,
    detail: t(detailKey, vars),
    fix: status === "ok" ? undefined : fix,
    // A server has no app to run it: the person runs the command.
    ...(status !== "ok" && fix && action && !server ? { action } : {}),
  });

  const fix = host.image ? { ...FIX, ...SERVER_FIX, git: undefined, codexInstall: FIX.codexInstall } : server ? { ...FIX, ...SERVER_FIX } : windows ? { ...FIX, ...WINDOWS_FIX } : FIX;
  const loggedOut = (id: "claude" | "codex"): MsgKey => (server ? `check.${id}.loggedOut.headless` : `check.${id}.loggedOut`);
  // The slow probes (CLIs that may hit the network or keychain) run in parallel.
  const [git, claude, codex, nmem, cua, port] = await Promise.all([
    (async () => {
      if (!host.which("git")) return c("git", "check.git", "missing", true, "check.git.missing", {}, fix.git);
      const r = await host.run(["git", "--version"]);
      return c("git", "check.git", "ok", true, "check.git.ok", { version: firstVersion(r.stdout) });
    })(),
    (async () => {
      if (!host.which("claude")) return { installed: false, loggedIn: false, token: false, version: "" };
      const [v, auth] = await Promise.all([host.run(["claude", "--version"]), host.run(["claude", "auth", "status"], 15_000)]);
      const j = parseJson(auth.stdout);
      // A CLAUDE_CODE_OAUTH_TOKEN counts as logged in without being checked (research/29). Ducter
      // keeps it in keys.env and passes it to Claude Code only (D102), so this shell may not have it.
      const kept = readKeys(opts.dataDir, host.read ?? (() => undefined));
      const token = j?.authMethod === "oauth_token" || !!kept[CLAUDE_TOKEN_ENV];
      const keyed = HARNESS_KEYS["claude-code"].some((k) => !!kept[k]);
      return { installed: true, loggedIn: (auth.code === 0 && j?.loggedIn === true) || keyed, token, version: firstVersion(v.stdout) };
    })(),
    (async () => {
      if (!host.which("codex")) return { installed: false, loggedIn: false, version: "" };
      const [r, v] = await Promise.all([host.run(["codex", "login", "status"], 15_000), host.run(["codex", "--version"])]);
      return { installed: true, loggedIn: r.code === 0 && /logged in/i.test(r.stdout) && !/not logged in/i.test(r.stdout), version: firstVersion(v.stdout) };
    })(),
    (async () => {
      // Off means off: no identity read, no recall, no saves (review 2 #14), so say that, not "connected".
      if (opts.memoryOff ?? process.env.DUCTER_MEMORY === "off") return { ...c("nmem", "check.nmem", "ok", false, "check.nmem.off"), off: true };
      if (!host.which("nmem")) return c("nmem", "check.nmem", "missing", false, "check.nmem.missing", {}, fix.nmemInstall);
      const r = await host.run(["nmem", "--json", "status"], 8_000);
      const j = parseJson(r.stdout);
      // nmem says "healthy" against a remote server and "ok" against a local one (0.10.118, issue #2).
      if (r.code === 0 && (j?.status === "healthy" || j?.status === "ok")) {
        const mode = String(j.mode ?? j.backend ?? "local");
        return c("nmem", "check.nmem", "ok", false, "check.nmem.ok", { mode: mode === "remote" ? t("check.nmem.remote") : mode === "local" ? t("check.nmem.local") : mode });
      }
      return c("nmem", "check.nmem", "warn", false, "check.nmem.down", {}, FIX.nmemUp);
    })(),
    (async () => {
      // Ducter.app installs it in /Applications without touching PATH.
      const bin = host.which("cua-driver") ? "cua-driver" : host.exists?.(CUA_APP_BIN) ? CUA_APP_BIN : null;
      if (!bin) return c("cua", "check.cua", "missing", false, "check.cua.missing", {}, FIX.cua, "install");
      const [v, tools] = await Promise.all([host.run([bin, "--version"]), host.run([bin, "list-tools"], 10_000)]);
      const version = firstVersion(v.stdout);
      const names = new Set(tools.stdout.split("\n").map((l) => l.split(":")[0]!.trim()));
      // The typed browser tools arrived in cua-driver-rs 2026-07 (core/src/devices.ts).
      if (v.code !== 0 || CUA_TOOLS.some((x) => !names.has(x))) return c("cua", "check.cua", "warn", false, "check.cua.old", { version }, FIX.cuaUpdate, "update");
      if (host.platform === "darwin") {
        const p = parseJson((await host.run([bin, "permissions", "status", "--json"], 10_000)).stdout);
        if (p && (p.accessibility !== true || p.screen_recording !== true)) return c("cua", "check.cua", "warn", false, "check.cua.grants", { version }, FIX.cuaGrant, "grant");
      }
      return c("cua", "check.cua", "ok", false, "check.cua.ok", { version });
    })(),
    host.port(opts.port),
  ]);

  let bun: Check;
  if (host.compiled) bun = { ...c("bun", "check.bun", "ok", true, "check.bun.builtin", { version: `bun ${host.bunVersion}` }), quiet: true };
  else if (!versionAtLeast(host.bunVersion, MIN_BUN)) bun = c("bun", "check.bun", "missing", true, "check.bun.old", { version: host.bunVersion, min: MIN_BUN }, FIX.bun);
  else bun = c("bun", "check.bun", "ok", true, "check.bun.ok", { version: host.bunVersion });

  // D549 (research/225): Claude Code refuses to run as root with approvals off, as Ducter runs it.
  const root = host.uid?.() === 0;
  // At least one harness is required; whichever is logged in carries the requirement.
  const harnessReady = (claude.loggedIn && !root) || codex.loggedIn;
  const claudeCheck = claude.installed && root
    ? c("claude", "check.claude", "warn", false, "check.claude.root", {}, ROOT_FIX)
    : claude.loggedIn
    ? c("claude", "check.claude", "ok", true, claude.token ? "check.claude.token" : "check.claude.ok", { version: claude.version })
    : claude.installed
      ? c("claude", "check.claude", "missing", !harnessReady, loggedOut("claude"), {}, fix.claudeLogin, "signin")
      : c("claude", "check.claude", "missing", !harnessReady, "check.claude.missing", {}, fix.claudeInstall, "install");
  const codexCheck = codex.loggedIn
    ? c("codex", "check.codex", "ok", false, "check.codex.ok")
    : codex.installed
      ? c("codex", "check.codex", "missing", false, loggedOut("codex"), {}, fix.codexLogin, "signin")
      : c("codex", "check.codex", "missing", false, "check.codex.missing", {}, fix.codexInstall, "install");

  const portCheck =
    port === "free"
      ? c("port", "check.port", "ok", true, "check.port.ok", { port: opts.port })
      : port === "ducter"
        ? // Ducter on its own port is as it should be (ducter report listed it as a problem).
          c("port", "check.port", "ok", false, "check.port.ducter", { port: opts.port })
        : c("port", "check.port", "missing", true, "check.port.busy", { port: opts.port }, FIX.port(opts.port));

  const dataCheck = host.writable(opts.dataDir)
    ? c("data", "check.data", "ok", true, "check.data.ok", { dir: tildePath(opts.dataDir) })
    : c("data", "check.data", "missing", true, "check.data.bad", { dir: opts.dataDir }, FIX.data(opts.dataDir));

  // pi and DeepSeek Harness (D85): a line only when there is something to say, so a machine
  // without them reads as before. Either one signed in is a harness Ducter can work with.
  const more = await probeHarnesses({
    exec: async (argv, ms) => {
      const r = await host.run(argv, ms);
      return { code: r.code, out: r.stdout, ...(r.timedOut ? { timedOut: true } : {}) };
    },
    which: (x) => host.which(x),
    env: host.env ?? {},
    read: host.read ?? (() => undefined),
    dataDir: opts.dataDir,
    only: ["pi", "deepseek-harness"],
  }).catch(() => []);
  const pi = more.find((h) => h.harness === "pi");
  const ds = more.find((h) => h.harness === "deepseek-harness");
  const extra: Check[] = [];
  // D298: a key pi can use is only a way in once pi can run here (node, or pi itself).
  const piReady = !!pi?.loggedIn && !!pi?.installed;
  const dsReady = !!ds?.installed && !!ds?.loggedIn;
  const anyReady = harnessReady || piReady || dsReady;
  if (piReady) extra.push(c("pi", "check.pi", "ok", false, "check.pi.ok"));
  else if (pi?.loggedIn) extra.push(c("pi", "check.pi", "missing", !anyReady, "check.pi.notInstalled", {}, PI_INSTALL));
  if (ds?.installed) extra.push(ds.loggedIn ? c("dsh", "check.dsh", "ok", false, "check.dsh.ok") : c("dsh", "check.dsh", "missing", false, "check.dsh.nokey", {}, FIX.dshKey));
  if (anyReady && !harnessReady) {
    claudeCheck.required = false;
  }

  // D135: a harness version outside what protocol/harness-facts.ts was verified against gets one
  // quiet line; its window and compaction settings may have moved (bun scripts/probe-harnesses.ts).
  for (const [h, version] of [["claude-code", claude.version], ["codex", codex.version]] as const) {
    const standing = version ? versionStanding(h, version) : "unknown";
    if (standing !== "newer" && standing !== "older") continue;
    const f = HARNESS_FACTS[h].verified;
    extra.push(c("facts", "check.facts", "warn", false, "check.facts.unverified", { harness: harnessName(h), version, verified: f.from === f.to ? f.from : `${f.from}–${f.to}` }));
  }

  const checks = [bun, git, claudeCheck, codexCheck, ...extra, nmem, ...(windows || (host.image && cua.status === "missing") ? [] : [cua]), portCheck, dataCheck];
  if (server) checks.push(...(await serverChecks(host, c, opts)));
  if (windows) checks.push(...(await windowsChecks(host, c)));
  return { checks, ok: checks.every((k) => !k.required || k.status === "ok"), harnessReady: anyReady };
}

/** Windows-only rows: the worker's Scheduled Task (or its Run-key fallback) and the Git prerequisite. */
async function windowsChecks(host: Host, c: Mk): Promise<Check[]> {
  const task = await host.run(["schtasks", "/Query", "/TN", "Ducter\\Worker", "/FO", "LIST", "/V"]);
  let service: Check;
  if (task.code === 0) {
    const state = /^(?:Status|状态):\s*(.+)$/im.exec(task.stdout)?.[1]?.trim() || "?";
    service = c("service", "check.service", "ok", false, "check.service.winTaskOk", { state });
  } else {
    const run = await host.run(["reg", "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "DucterWorker"]);
    service = run.code === 0 && run.stdout.includes("DucterWorker")
      ? c("service", "check.service", "ok", false, "check.service.winRunOk")
      : c("service", "check.service", "missing", false, "check.service.off", {}, "ducter service install --worker");
  }
  return [service];
}

type Mk = (id: CheckId, labelKey: MsgKey, status: CheckStatus, required: boolean, detailKey: MsgKey, vars?: Record<string, string | number>, fix?: string, action?: Check["action"]) => Check;

/**
 * Server-only rows: does Ducter outlive this SSH session, is any device connected, and (D506) can
 * the document check read a PDF's pages (Poppler, from the system's own package manager). All optional.
 */
async function serverChecks(host: Host, c: Mk, opts: DoctorOptions): Promise<Check[]> {
  const user = process.env.USER || "$USER";
  let service: Check | undefined;
  if (host.image) service = undefined; // the container's own restart policy keeps it on
  else if (!host.which("systemctl")) service = c("service", "check.service", "missing", false, "check.service.off", {}, SERVER_FIX.service);
  else {
    const [active, linger] = await Promise.all([
      host.run(["systemctl", "--user", "is-active", "ducter.service"]),
      host.run(["loginctl", "show-user", user, "-p", "Linger"]),
    ]);
    if (active.stdout.trim() !== "active") service = c("service", "check.service", "missing", false, "check.service.off", {}, SERVER_FIX.service);
    else if (!/Linger=yes/.test(linger.stdout)) service = c("service", "check.service", "warn", false, "check.service.noLinger", {}, SERVER_FIX.linger(user));
    else service = c("service", "check.service", "ok", false, refreshedLately(host, opts.dataDir) ? "check.service.refreshed" : "check.service.ok");
  }
  const n = host.pairedDevices?.() ?? 0;
  const devices = n > 0 ? c("devices", "check.devices", "ok", false, "check.devices.ok", { n }) : c("devices", "check.devices", "missing", false, "check.devices.none", {}, SERVER_FIX.devices);
  const pdf = POPPLER_TOOLS.every((x) => host.which(x))
    ? c("pdf", "check.pdf", "ok", false, "check.pdf.ok")
    : c("pdf", "check.pdf", "missing", false, "check.pdf.missing", {}, host.image ? undefined : popplerCmd("linux", (x) => !!host.which(x)));
  // D549: who Ducter runs as. Root works, but Claude Code won't run there and a task can change the
  // whole computer: said once here, with the way to an ordinary user.
  const uid = host.uid?.();
  const who = process.env.USER || "";
  const runsAs = uid === undefined ? [] : [uid === 0 ? c("user", "check.user", "warn", false, "check.user.root", {}, ROOT_FIX) : c("user", "check.user", "ok", false, "check.user.ok", { user: who || String(uid) })];
  const clock = host.image ? undefined : await clockCheck(host, c); // a container has the clock of its computer
  const b = await host.browser?.().catch(() => undefined);
  const browser = b && browserCheckOf(b.trouble, c);
  return [...runsAs, ...(service ? [service] : []), devices, ...(browser ? [browser] : []), pdf, ...(clock ? [clock] : []), await memoryCheck(host, c, opts)];
}

/** D1230: Ducter's own browser here, and the one line that mends it. */
function browserCheckOf(t: BrowserTrouble | undefined, c: Mk): Check {
  if (!t) return c("browser", "check.browser", "ok", false, "check.browser.ok");
  const known = (t.why === "sandbox" && !!t.command) || t.why === "libraries" || t.why === "disk" || t.why === "memory";
  return c("browser", "check.browser", "missing", false, known ? (`check.browser.${t.why}` as MsgKey) : "check.browser.other", known ? {} : { said: t.detail ?? t.why }, t.command);
}

/**
 * D1223: does something keep this server's clock right, and is it. Asked of systemd first; only a clock it
 * calls unsynchronized is compared with the Date header of ducter.ai (GitHub answers from a cache, up to a minute old), over HTTPS, so it
 * works where the time service's own way out is blocked. An unsynchronized clock that is right and has a
 * service is one just started, or kept by the computer it runs on: nothing to say.
 */
async function clockCheck(host: Host, c: Mk): Promise<Check | undefined> {
  if (!host.which("timedatectl")) return undefined;
  const r = await host.run(["timedatectl", "show", "-p", "CanNTP", "-p", "NTP", "-p", "NTPSynchronized"], 5_000);
  const is = (k: string) => /^(yes|no)$/m.exec(r.stdout.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "")?.[1];
  const synced = is("NTPSynchronized");
  if (r.code !== 0 || !synced) return undefined;
  if (synced === "yes") return c("clock", "check.clock", "ok", false, "check.clock.ok");
  const web = host.which("curl") ? await host.run(["curl", "-sI", "-m", "5", "https://ducter.ai"], 6_000) : { code: 1, stdout: "" };
  const now = Date.now();
  const then = Date.parse(/^date:\s*(.+?)\s*$/im.exec(web.stdout)?.[1] ?? "");
  const off = Number.isFinite(then) ? Math.round((now - then) / 1000) : 0;
  const kept = is("NTP") === "yes";
  const far = Math.abs(off) >= CLOCK_OFF_S;
  const fix = kept ? CLOCK_FIX : is("CanNTP") === "no" ? timeCmd((x) => !!host.which(x)) : SERVER_FIX.clock;
  if (far) return c("clock", "check.clock", "warn", false, off > 0 ? (kept ? "check.clock.fastKept" : "check.clock.fast") : kept ? "check.clock.slowKept" : "check.clock.slow", { n: Math.abs(off) }, fix);
  return kept ? undefined : c("clock", "check.clock", "warn", false, "check.clock.unkept", {}, fix);
}

/** D524: the home brought an older unit's settings up to date in the last week (unit-refresh.ts). */
function refreshedLately(host: Host, dataDir: string): boolean {
  try {
    const at = Date.parse(JSON.parse(host.read?.(join(dataDir, REFRESH_RECORD)) ?? "{}").at);
    return Number.isFinite(at) && Date.now() - at < 7 * 86_400_000;
  } catch {
    return false;
  }
}

/** A command line as a person reads it: program names without their folders, at most 60 chars. */
export function whoRan(cmd: string): string {
  const words = cmd.split(" ").filter(Boolean).slice(0, 4).map((w) => (w.includes("/") && !w.startsWith("-") ? basename(w) : w));
  const s = words.join(" ");
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}

/**
 * D524: whether the kernel stopped something of Ducter's for lack of memory in the last day (the
 * unit's journal, and the home's own memory-watch.json for who was biggest), and whether the
 * service file is old enough that such a stop takes the whole home down with it.
 */
async function memoryCheck(host: Host, c: Mk, opts: DoctorOptions): Promise<Check> {
  const unit = host.image ? undefined : host.read?.(opts.unitPath ?? join(homedir(), ".config", "systemd", "user", "ducter.service"));
  const oldUnit = !!unit && !/^OOMPolicy=continue$/m.test(unit);
  const j = host.which("journalctl")
    ? await host.run(["journalctl", "--user", "-u", "ducter.service", "--since", "-24h", "--no-pager", "-o", "short-iso", "-g", "OOM killer"], 8_000)
    : { code: 1, stdout: "" };
  const kills = j.code === 0 ? j.stdout.split("\n").filter((l) => /OOM killer/.test(l)) : [];
  let records: MemRecord[] = [];
  try {
    const r = JSON.parse(host.read?.(join(opts.dataDir, RECORD_FILE)) ?? "[]");
    if (Array.isArray(r)) records = r;
  } catch {}
  const since = Date.now() - 86_400_000;
  const recent = records.filter((r) => Date.parse(r.at) >= since);
  const watched = recent.filter((r) => r.kind === "oom_kill").reduce((n, r) => n + (r.kills ?? 1), 0);
  const n = Math.max(kills.length, watched);
  const last = [...recent].reverse().find((r) => r.top?.some((p) => !p.home));
  const big = last?.top.find((p) => !p.home);
  const at = kills.length ? /\d{4}-\d\d-\d\dT(\d\d:\d\d)/.exec(kills[kills.length - 1]!)?.[1] : last?.at.slice(11, 16);
  const vars = { n, at: at ?? "", who: big ? whoRan(big.cmd) || big.name : "", mb: big?.rssMb ?? 0 };
  if (n > 0) {
    const key: MsgKey = big ? "check.memory.killedWho" : "check.memory.killed";
    return c("memory", "check.memory", "warn", false, key, vars, oldUnit ? SERVER_FIX.service : undefined);
  }
  if (oldUnit) return c("memory", "check.memory", "warn", false, "check.memory.oldUnit", vars, SERVER_FIX.service);
  return c("memory", "check.memory", "ok", false, "check.memory.ok");
}

export interface Style {
  ok(s: string): string;
  bad(s: string): string;
  dim(s: string): string;
  bold(s: string): string;
}

export const plainStyle: Style = { ok: (s) => s, bad: (s) => s, dim: (s) => s, bold: (s) => s };

export function ansiStyle(enabled: boolean): Style {
  if (!enabled) return plainStyle;
  const w = (a: number, b: number) => (s: string) => `\x1b[${a}m${s}\x1b[${b}m`;
  return { ok: w(32, 39), bad: w(33, 39), dim: w(2, 22), bold: w(1, 22) };
}

/** Display width: CJK and full-width characters take two columns. */
export function width(s: string): number {
  let n = 0;
  for (const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return n;
}
const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - width(s)));

/** The rows that are an AI agent: any one of them ready is enough, so none is "required" or "optional" on its own. */
const AGENT_ROWS = new Set<CheckId>(["claude", "codex", "pi", "dsh"]);
const agentRow = (k: Check) => AGENT_ROWS.has(k.id);

/**
 * The "(optional)" tag after a detail, said once: a detail that already ends in brackets takes it
 * inside them ("not installed (…, optional)"), and zh's full-width brackets sit flush, never after
 * a space (research/264 finding 6).
 */
export function withOptional(detail: string, t: T): string {
  const close = /[)）]$/.exec(detail)?.[0];
  return close ? `${detail.slice(0, -1)}${t("doctor.optional.in")}${close}` : `${detail}${t("doctor.optional")}`;
}

export function formatReport(r: DoctorReport, t: T, style: Style = plainStyle, opts: { closing?: boolean; verbose?: boolean } = {}): string {
  const shown = r.checks.filter((k) => !k.quiet);
  const labelW = Math.max(...shown.map((k) => width(k.label))) + 2;
  const server = r.checks.some((k) => k.id === "service" || k.id === "devices");
  const lines = [style.bold(t(server ? "doctor.title.server" : "doctor.title")), ""];
  for (const k of shown) {
    // An agent that isn't ready is one way among several (the line under the table says one is
    // enough): never a red mark of its own, never "(optional)" (research/264 finding 6).
    const agent = agentRow(k) && k.status !== "ok";
    const mark = k.status === "ok" ? style.ok("✓") : k.required && !agent ? style.bad("✗") : style.dim("·");
    const detail = k.status !== "ok" && !k.required && !agent ? withOptional(k.detail, t) : k.detail;
    lines.push(`  ${mark} ${pad(k.label, labelW)}${detail}`);
    if (k.fix) lines.push(`    ${" ".repeat(labelW)}${style.dim(t("doctor.fix"))}${k.fix}`);
  }
  lines.push("");
  if (!r.harnessReady) lines.push(t("check.harness.none"));
  // The builder's detail, only when asked: the other agents Ducter can think with.
  if (!r.harnessReady && opts.verbose) lines.push(style.dim(t("check.harness.more")));
  const missing = r.checks.filter((k) => k.required && k.status !== "ok" && !agentRow(k)).length;
  if (missing) lines.push(t(missing === 1 ? "doctor.needsFix.one" : "doctor.needsFix", { n: missing }));
  // D823: `ducter up` starts with no agent; its window installs one or takes a key.
  else if (!r.harnessReady) lines.push(t("doctor.agentStart"));
  else if (opts.closing !== false) lines.push(t("doctor.allGood"));
  if (r.checks.some((k) => !k.required && k.status !== "ok" && !agentRow(k))) lines.push(style.dim(t("doctor.optionalNote")));
  return lines.join("\n");
}

/**
 * The first `ducter up` on a Mac that's ready: one line of what was found, one dim line per
 * optional thing that's missing. The full table stays in `ducter doctor`.
 */
export function formatSummary(r: DoctorReport, t: T, style: Style = plainStyle): string {
  const found = r.checks.filter((k) => k.status === "ok" && !k.off && ["claude", "codex", "nmem", "cua"].includes(k.id)).map((k) => k.label);
  const lines = [`  ${style.ok("✓")} ${t("summary.ready", { found: found.join(t("summary.sep")) })}`];
  for (const k of r.checks) {
    if (k.required || k.status === "ok" || k.id === "port") continue;
    lines.push(style.dim(`    · ${t("summary.item", { label: k.label, detail: k.detail })}`));
  }
  if (lines.length > 1) lines.push(style.dim(`      ${t("summary.more")}`));
  return lines.join("\n");
}

/**
 * The first `ducter up` on a Mac that isn't ready: only what blocks, each with its one fix.
 * Optional things fold into one line; the caller adds the closing step.
 */
export function formatBlocked(r: DoctorReport, t: T, style: Style = plainStyle): string {
  // With no agent, the agents are one line (any one is enough, and the window adds one), never a
  // row each with an installer's command line.
  const blocking = r.checks.filter((k) => k.required && k.status !== "ok" && !(agentRow(k) && !r.harnessReady));
  const labelW = Math.max(0, ...blocking.map((k) => width(k.label))) + 2;
  const lines: string[] = [];
  for (const k of blocking) {
    lines.push(`  ${style.bad("✗")} ${pad(k.label, labelW)}${k.detail}`);
    if (k.fix) lines.push(`    ${" ".repeat(labelW)}${style.dim(t("doctor.fix"))}${style.bold(k.fix)}`);
  }
  if (!r.harnessReady) lines.push(...(lines.length ? [""] : []), `  ${t("check.harness.none")}`);
  const optional = r.checks.filter((k) => !k.required && k.status !== "ok" && k.id !== "port" && !agentRow(k));
  if (optional.length) lines.push("", style.dim(`  ${t("up.optionalLater", { n: optional.length, names: optional.map((k) => k.label).join(t("summary.sep")) })}`));
  return lines.join("\n");
}

/** ~/… for a path under the home folder: shorter, and it doesn't print the user's name. */
export function tildePath(p: string, home = process.env.HOME || ""): string {
  return home && (p === home || p.startsWith(home + "/")) ? "~" + p.slice(home.length) : p;
}

// ---------- The real machine ----------

/**
 * What a probe runs with (D102): a harness sees what its session would (the harness's own
 * allowlist and keys), nmem and git their own, anything else the basics. Never the whole of
 * Ducter's environment.
 */
export function probeEnv(cmd: string[], inherited: Record<string, string | undefined> = process.env): Record<string, string> {
  const name = basename(cmd[0] ?? "").replace(/\.exe$/i, "");
  const harness = ({ claude: "claude-code", codex: "codex", pi: "pi", dsh: "deepseek-harness", agy: "antigravity" } as const)[name as "claude"];
  if (harness) return childEnvironment(harness, { inherited });
  if (name === "nmem") return nmemEnv(inherited);
  if (name === "git") return gitEnv(inherited);
  // cua-driver and systemctl --user talk to the desktop session bus.
  return toolEnv({ inherited, extra: ["DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS", "XPC_FLAGS", "XPC_SERVICE_NAME"] });
}

export function realHost(): Host {
  return {
    which: (cmd) => whichNow(cmd),
    env: process.env,
    read: (p) => {
      try {
        return existsSync(p) ? readFileSync(p, "utf8") : undefined;
      } catch {
        return undefined;
      }
    },
    async run(cmd, timeoutMs = 5_000) {
      try {
        const proc = spawnNow(cmd, { env: probeEnv(cmd), stdout: "pipe", stderr: "pipe", stdin: "ignore" });
        let timedOut = false;
        const timer = setTimeout(() => ((timedOut = true), proc.kill()), timeoutMs);
        const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
        const code = await proc.exited;
        clearTimeout(timer);
        return { code: proc.signalCode ? -1 : code, stdout: stdout || stderr, stderr, ...(timedOut ? { timedOut } : {}) };
      } catch {
        return { code: -1, stdout: "" };
      }
    },
    async port(port) {
      try {
        const srv = Bun.listen({ hostname: "127.0.0.1", port, socket: { data() {} } });
        srv.stop(true);
        return "free";
      } catch {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/health`, { headers: localHeaders(), signal: AbortSignal.timeout(1500) });
          const j: any = await r.json();
          return j?.ok === true && typeof j.headSeq === "number" ? "ducter" : "busy";
        } catch {
          return "busy";
        }
      }
    },
    writable(dir) {
      try {
        mkdirSync(dir, { recursive: true });
        accessSync(dir, constants.W_OK);
        const probe = join(dir, `.doctor-${process.pid}`);
        writeFileSync(probe, "");
        rmSync(probe);
        return true;
      } catch {
        return false;
      }
    },
    exists: (p) => existsSync(p),
    compiled: isCompiled(),
    bunVersion: Bun.version,
    platform: process.platform,
    uid: () => process.getuid?.(),
    image: inImage(),
  };
}

/** Inside `bun build --compile` output, modules live under the virtual /$bunfs root. */
export function isCompiled(): boolean {
  return import.meta.url.includes("$bunfs") || import.meta.path.includes("$bunfs") || /^[A-Z]:\\~BUN\\/.test(import.meta.path);
}
