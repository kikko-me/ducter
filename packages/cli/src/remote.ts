// Ducter on a server: `ducter pair`, `ducter devices`, `ducter service`, and the headless
// banner. Pairing state lives in <dataDir>/devices.db (core/src/auth.ts), shared with the
// running service, so these commands work whether or not it is up.
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { sameComputer } from "@ducter/protocol";
import { inImage } from "@ducter/protocol/src/image.ts";
import { thisComputer, thisHost } from "@ducter/core/src/this-computer.ts";
import { dirname, join, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import QR from "qrcode";
import { openDeviceAuth, CODE_TTL_MS, type Device } from "@ducter/core/src/auth.ts";
import { migrateKeys } from "@ducter/protocol/src/keys.ts";
import { ROOT_FIX, isCompiled, width, type Host, type Style } from "./doctor.ts";
import type { T } from "./i18n.ts";
import type { Tailnet } from "./tailscale.ts";
import { homeIdentity } from "@ducter/core/src/home-key.ts";
import { pairFragment } from "@ducter/protocol/src/reach.ts";
import { captureLoginPath, saveLoginPath } from "@ducter/core/src/agent-path.ts";
import { managedLines } from "@ducter/core/src/unit-refresh.ts";
import { readWorkerPid, winPidFile, WIN_RUN_KEY, WIN_RUN_VALUE, WIN_TASK_NAME } from "@ducter/core/src/update.ts";
import { envGet, joinPathDirs, pathDirs, type OsPlatform } from "@ducter/protocol/src/os-env.ts";

export const UNIT_NAME = "ducter.service";
export const unitPath = (home = homedir()) => join(home, ".config", "systemd", "user", UNIT_NAME);

/** The address the person set up: DUCTER_PUBLIC_URL, else <dataDir>/public-url (written by `ducter domain`). */
export function ownUrl(dataDir: string, env: Record<string, string | undefined> = process.env): string | undefined {
  const raw = env.DUCTER_PUBLIC_URL?.trim() || (existsSync(join(dataDir, "public-url")) ? readFileSync(join(dataDir, "public-url"), "utf8").trim() : "");
  return raw ? raw.replace(/\/+$/, "") : undefined;
}

/** An address on a Tailscale tailnet (`ducter tailscale`, D265): https://<machine>.<tailnet>.ts.net. */
export function isTailnetUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return /\.ts\.net$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Where remote clients reach this Ducter (D228: 从外面连 writes its tunnel's address there too). */
export function publicUrl(dataDir: string, env: Record<string, string | undefined> = process.env): string | undefined {
  return ownUrl(dataDir, env);
}

/**
 * How to type this ducter in the shell it was started from: `ducter` when that finds this very
 * binary on PATH, else its path (right after `curl … | sh`, ~/.local/bin may not be on PATH yet).
 */
export function ducterCommand(o: { execPath?: string; which?: (c: string) => string | null; compiled?: boolean; home?: string; image?: boolean } = {}): string {
  const exec = o.execPath ?? process.execPath;
  if (!(o.compiled ?? isCompiled()) || (o.image ?? inImage())) return "ducter";
  const found = (o.which ?? Bun.which)("ducter");
  try {
    if (found && realpathSync(found) === realpathSync(exec)) return "ducter";
  } catch {}
  const home = o.home ?? homedir();
  return exec.startsWith(home + "/") ? "~" + exec.slice(home.length) : exec;
}

/** The one string a client can paste: the address plus the code in the fragment (never sent to a server). */
/** D293: with the home's key fingerprint (k=), so a device can tell this home from any other at that address. */
export function pairLink(base: string, code: string, fp?: string): string {
  return `${base}/pair#${pairFragment(code, fp)}`;
}

export function isLoopback(host: string | undefined): boolean {
  return !host || /^(127\.\d+\.\d+\.\d+|localhost|::1)$/.test(host);
}

/** The SSH line to run on the user's computer. Inside an SSH session, SSH_CONNECTION names the
 *  address they used; else this machine's public address, else its name. */
export function tunnelCommand(port: number, env: Record<string, string | undefined> = process.env, publicIp?: string): string {
  const user = env.USER || userInfo().username;
  const server = env.SSH_CONNECTION?.trim().split(/\s+/)[2] || publicIp;
  const host = server ? (server.includes(":") ? `[${server}]` : server) : hostname();
  return `ssh -N -L ${port}:127.0.0.1:${port} ${user}@${host}`;
}

/** The one command that makes another computer do tasks for this Ducter, with a code (D83). */
export function workerCommand(address: string, code: string): string {
  return `ducter worker ${address} --code ${code}`;
}

export interface Pairing {
  code: string;
  expiresAt: string;
  /** Where a phone or the app opens: the public address, else 127.0.0.1 (through a tunnel). */
  address: string;
  link: string;
  /** Another computer's one command (D83). */
  command: string;
}

/** A fresh one-time code and the ways to use it (shared by `pair` and `domain`). */
export function newPairing(dataDir: string, port: number, worker?: boolean): Pairing {
  const auth = openDeviceAuth(dataDir);
  try {
    const { code, expiresAt } = auth.createCode(worker ? { kind: "worker" } : {});
    const base = publicUrl(dataDir);
    const address = base ?? `http://127.0.0.1:${port}`;
    return { code, expiresAt: new Date(expiresAt).toISOString(), address, link: pairLink(address, code, homeIdentity(dataDir).fp), command: workerCommand(base ?? "<address>", code) };
  } finally {
    auth.close();
  }
}

/** This machine's public IPv4 as the internet sees it, or undefined (offline, or no answer in 3 s). */
export async function fetchPublicIp(): Promise<string | undefined> {
  try {
    const r = await fetch("https://api.ipify.org", { signal: AbortSignal.timeout(3000) });
    const ip = (await r.text()).trim();
    return r.ok && /^[\d.]+$/.test(ip) ? ip : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `ducter pair`: a fresh one-time code, both ways to use it (a phone or app window; another
 * computer), and (on a TTY) a wait for the device. One code serves either (D83); the hidden
 * `--worker` keeps the old code fixed to a computer and prints only that way. A server with no
 * public address yet leads with `ducter tailscale` when it is in a tailnet (D265), else
 * `ducter anywhere`, `ducter domain` and Tailscale side by side, then the SSH tunnel for a Mac alone.
 */
export async function cmdPair(o: {
  t: T;
  style: Style;
  dataDir: string;
  port: number;
  json: boolean;
  running: boolean;
  wait: boolean;
  worker?: boolean;
  /** This machine's public IP; only asked when there is no public address yet. */
  publicIp?: () => Promise<string | undefined>;
  /** This machine's tailnet, when Tailscale is here; only asked when there is no public address yet. */
  tailnet?: () => Promise<Tailnet | undefined>;
  /** A server (Linux, or reached over SSH) rather than the Mac in front of you. */
  server?: boolean;
  /** How to type ducter here (see ducterCommand); default "ducter". */
  self?: string;
}): Promise<number> {
  const { t, style } = o;
  const auth = openDeviceAuth(o.dataDir);
  try {
    const before = new Set(auth.list().map((d) => d.id));
    const p = newPairing(o.dataDir, o.port, o.worker);
    const { code, address, link, command } = p;
    const expiresAt = Date.parse(p.expiresAt);
    const base = publicUrl(o.dataDir);
    const server = o.server ?? (process.platform === "linux" || Boolean(process.env.SSH_CONNECTION));
    const [ip, tn] = base ? [undefined, undefined] : await Promise.all([o.publicIp?.(), o.tailnet?.()]);
    // In a tailnet with HTTPS possible or not: `ducter tailscale` says what's missing.
    const inTailnet = tn?.state === "Running" && tn.dnsName ? tn.dnsName : undefined;
    const tunnel = tunnelCommand(o.port, process.env, ip);
    if (o.json) {
      const out: Record<string, unknown> = { ...p, reachable: Boolean(base) };
      if (!base) {
        out.publicIp = ip ?? null;
        out.tunnel = tunnel;
        out.tailnet = inTailnet ?? null;
        const tsStep = { id: "tailscale", text: t("pair.json.tailscale"), command: `${o.self ?? "ducter"} tailscale` };
        out.steps = [
          ...(inTailnet ? [tsStep] : []),
          { id: "anywhere", text: t("pair.json.anywhere"), command: `${o.self ?? "ducter"} anywhere on` },
          { id: "domain", text: t("pair.json.domain", { ip: ip ?? "<public IP>" }), command: "ducter domain <your domain>" },
          ...(inTailnet ? [] : [tsStep]),
          { id: "tunnel", text: t("pair.json.tunnel"), command: tunnel },
        ];
      }
      console.log(JSON.stringify(out));
      return 0;
    }
    const min = Math.round(CODE_TTL_MS / 60_000);
    const lines = [
      "",
      `  ${style.ok("●")} ${style.bold(t("pair.title"))}   ${style.bold(code)}   ${style.dim(t("pair.once", { min }))}`,
      "",
    ];
    const lw = Math.max(width(t("pair.address")), width(t("pair.code"))) + 2;
    const row = (k: string, v: string) => `    ${k}${" ".repeat(lw - width(k))}${style.bold(v)}`;
    // Another computer dials out to this Ducter: it needs a reachable address, never a tunnel to here.
    const computer = () => {
      const out = [`  ${t("pair.worker.how")}`, `    ${style.bold(command)}`, ""];
      if (!base) out.push(`  ${style.dim(t("pair.worker.noAddress"))}`, "");
      // D147: another computer's command line can follow this Ducter with the same code.
      else if (!o.worker) out.push(`  ${t("pair.cli.how")}`, `    ${style.bold(`ducter connect ${base} --code ${code}`)}`, "");
      return out;
    };
    if (o.worker) {
      lines.push(...computer());
      console.log(lines.join("\n"));
    } else if (base) {
      lines.push(`  ${t("pair.howApp")}`, row(t("pair.address"), address), row(t("pair.code"), code), "");
      lines.push(`  ${t("pair.orLink")}`, `    ${link}`, "");
      console.log(lines.join("\n"));
      const qr = await QR.toString(link, { type: "terminal", small: true, errorCorrectionLevel: "L" });
      console.log(qr.split("\n").map((l) => "  " + l).join("\n"));
      console.log(computer().join("\n"));
    } else if (server) {
      // D265: a server already in a tailnet leads with it (private, no public ports). Else D228:
      // your own domain through Cloudflare (set up by a task), the domain on this server's public
      // IP, Tailscale, then the SSH tunnel. None of them assumes a public IP.
      const tsCmd = `    ${style.bold(`${o.self ?? "ducter"} tailscale`)}`;
      if (inTailnet) lines.push(`  ${style.bold(t("pair.ts.lead", { name: inTailnet }))}`, tsCmd, `  ${style.dim(t("pair.ts.what"))}`, "");
      lines.push(`  ${style.bold(t("pair.anywhere.lead"))}`, `    ${style.bold(`${o.self ?? "ducter"} anywhere on`)}`, `  ${style.dim(t("pair.anywhere.what"))}`, "");
      lines.push(
        `  ${style.bold(t("pair.domain.lead"))}`,
        `  ${t(ip ? "pair.domain.record" : "pair.domain.recordNoIp", { ip: ip ?? "" })}`,
        `    ${style.bold(`${o.self ?? "ducter"} domain ducter.example.com`)}`,
        `  ${style.dim(t("pair.domain.what"))}`,
        "",
        // Installed but signed out or off: say so, rather than "install Tailscale".
        ...(inTailnet ? [] : [`  ${t(tn ? "pair.ts.signIn" : "pair.ts.other")}`, tsCmd, ""]),
        `  ${t("pair.tunnel")}`,
        `    ${tunnel}`,
        `  ${t("pair.tunnel.then")}`,
        row(t("pair.address"), address),
        row(t("pair.code"), code),
        "",
      );
      console.log(lines.join("\n"));
      console.log(computer().join("\n"));
    } else {
      // The Mac itself: your own domain through Cloudflare first (D228); else a tunnel from another computer.
      lines.push(`  ${style.bold(t("pair.anywhere.lead"))}`, `    ${style.bold(`${o.self ?? "ducter"} anywhere on`)}`, `  ${style.dim(t("pair.anywhere.what"))}`, "");
      lines.push(`  ${t("pair.tunnel.local")}`, "", `    ${tunnel}`, "", `  ${style.dim(t("pair.tunnelNote", { port: o.port }))}`, "");
      lines.push(`  ${t("pair.howApp")}`, row(t("pair.address"), address), row(t("pair.code"), code), "");
      lines.push(`  ${style.dim(t("pair.noPhone"))}`, "");
      console.log(lines.join("\n"));
      console.log(computer().join("\n"));
    }
    if (!o.running) console.log(style.dim(t("pair.notRunning")));
    // Nothing reaches a server without an address or a tunnel yet: don't hold the terminal.
    if (!o.wait || (!base && server && !o.worker)) return 0;

    console.log(style.dim(t("pair.waiting")));
    while (Date.now() < expiresAt) {
      await Bun.sleep(1000);
      const fresh = auth.list().find((d) => !before.has(d.id));
      if (fresh) {
        console.log(`\n  ${style.ok("✓")} ${t("pair.connected", { device: fresh.name })}\n`);
        return 0;
      }
    }
    console.log(t("pair.expired"));
    return 1;
  } finally {
    auth.close();
  }
}

function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return `${s}s`;
  if (s < 90 * 60) return `${Math.round(s / 60)}m`;
  if (s < 36 * 3600) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

export function formatDevices(list: Device[], t: T, style: Style, now = Date.now(), awake: Set<string> = new Set()): string {
  if (!list.length) return t("devices.none");
  const w = Math.max(...list.map((d) => d.name.length)) + 2;
  return [
    style.bold(t("devices.header")),
    "",
    ...list.map((d) => {
      const seen = awake.has(d.id) ? t("devices.awake") : d.lastSeenAt ? t("devices.seen", { when: ago(d.lastSeenAt, now) }) : t("devices.never");
      return `  ${style.ok("●")} ${d.name.padEnd(w)}${style.dim(`${d.kind}${d.platform ? " · " + d.platform : ""} · ${seen} · ${d.id}`)}`;
    }),
  ].join("\n");
}

/** Workers connected to the running Ducter right now (empty when it isn't running). */
async function awakeWorkers(port: number): Promise<Set<string>> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/devices/online`, { headers: localHeaders(), signal: AbortSignal.timeout(1500) });
    const j: any = await r.json();
    return new Set((j.workers ?? []).map((w: any) => w.deviceId));
  } catch {
    return new Set();
  }
}

/** `ducter devices`, `ducter devices disconnect <id|name>` and `ducter devices rename <id|name> <new name>`. */
export async function cmdDevices(o: { t: T; style: Style; dataDir: string; json: boolean; rest: string[]; port: number }): Promise<number> {
  const { t } = o;
  const auth = openDeviceAuth(o.dataDir);
  try {
    const [verb, what] = o.rest;
    if (!verb || verb === "list") {
      const list = auth.list();
      const awake = await awakeWorkers(o.port);
      console.log(o.json ? JSON.stringify(list.map((d) => ({ ...d, awake: awake.has(d.id) })), null, 2) : formatDevices(list, t, o.style, Date.now(), awake));
      return 0;
    }
    if (verb === "disconnect" || verb === "revoke" || verb === "rm") {
      if (!what) return console.log(t("devices.revokeUsage")), 2;
      const gone = auth.revoke(what);
      if (!gone.length) return console.log(t("devices.revokeNone", { what })), 1;
      for (const d of gone) console.log(t("devices.revoked", { device: `${d.name} (${d.id})` }));
      return 0;
    }
    if (verb === "rename") {
      const name = o.rest.slice(2).join(" ").trim();
      if (!what || !name) return console.log(t("devices.renameUsage")), 2;
      // The machine Ducter runs on answers to its own name and to "local" (tasks placed there).
      // D310: by its name as a person reads it, or its host name (what older pairings called it).
      const r = name.toLowerCase() === "local" || sameComputer(name, thisComputer()) || sameComputer(name, thisHost()) ? ({ error: "name_taken" } as const) : auth.rename(what, name);
      if ("error" in r) return console.log(t(r.error === "name_taken" ? "devices.renameTaken" : r.error === "empty" ? "devices.renameUsage" : "devices.revokeNone", { what, name })), 1;
      console.log(t("devices.renamed", { device: r.device.name }));
      return 0;
    }
    console.log(t("devices.revokeUsage"));
    return 2;
  } finally {
    auth.close();
  }
}

// ---------- systemd user service ----------

export interface UnitSpec {
  execStart: string[]; // argv; quoted for systemd
  dataDir: string;
  path: string;
  port: number;
  host?: string;
  /** A worker unit runs `ducter worker` (dials out to its main) instead of the main process. */
  worker?: boolean;
  /** D347: a system service (root's worker): started at boot by the system, not a user's login. */
  system?: boolean;
}

const sdQuote = (s: string) => (/[\s"\\]/.test(s) ? `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : s);

/**
 * The unit file: journald gets stdout/stderr. Its EnvironmentFile (<dataDir>/env) is for
 * non-secret settings only; keys for harness logins live in <dataDir>/keys.env (0600), which the
 * unit never loads: Ducter reads it and hands each key only to its harness (D102).
 */
export function systemdUnit(u: UnitSpec): string {
  const args = u.worker
    ? [...u.execStart, "worker"]
    : [...u.execStart, "up", "--headless", "--port", String(u.port), ...(u.host && !isLoopback(u.host) ? ["--host", u.host] : [])];
  return [
    "# Written by `ducter service install`. Remove with `ducter service uninstall`.",
    "[Unit]",
    `Description=Ducter (${u.worker ? "worker" : "main process"})`,
    "After=network-online.target",
    "Wants=network-online.target",
    "",
    "[Service]",
    "Type=simple",
    `ExecStart=${args.map(sdQuote).join(" ")}`,
    "Restart=on-failure",
    ...(u.worker ? ["# Exit 3: the main revoked this worker. Pair again; don't retry.", "RestartPreventExitStatus=3"] : []),
    "RestartSec=3",
    // D524: tasks' children (tsc, a dev server, a browser) run in this unit. When the kernel stops
    // one for memory, only it goes: the home keeps running (systemd's default stops the unit).
    // No MemoryHigh: without swap, throttling the unit stalls the home itself. A unit written
    // before these lines gets them on the next start (core unit-refresh.ts).
    ...managedLines(),
    "WorkingDirectory=%h",
    `Environment=${sdQuote(`DUCTER_DATA_DIR=${u.dataDir}`)}`,
    // D340: the home the service runs is the person's own: it connects to their Mem by itself.
    ...(u.worker ? [] : [`Environment=${sdQuote(`DUCTER_SERVICE_DATA_DIR=${u.dataDir}`)}`]),
    `Environment=${sdQuote(`PATH=${u.path}`)}`,
    "Environment=NO_COLOR=1",
    "# Settings only. Keys go in keys.env next to it, never here (Ducter moves any it finds).",
    `EnvironmentFile=-${join(u.dataDir, "env")}`,
    "",
    "[Install]",
    `WantedBy=${u.system ? "multi-user.target" : "default.target"}`,
    "",
  ].join("\n");
}

/** What starts this same `ducter`: the compiled binary itself, or bun + this source file. */
export function selfCommand(compiled: boolean): string[] {
  if (compiled) return [process.execPath];
  // fileURLToPath, not URL.pathname: on Windows the latter is /C:/Users/…/main.ts.
  return [process.execPath, resolve(dirname(fileURLToPath(import.meta.url)), "main.ts")];
}

export function servicePath(env: Record<string, string | undefined> = process.env, home = homedir(), login: string[] = [], platform: OsPlatform = process.platform): string {
  // D363: the login shell's PATH too (nvm, fnm, mise, a custom npm prefix live there), so a worker
  // finds the agents the person installed themselves; the worker widens it again on every probe.
  // D684 (#270): Windows' own places, in place of Homebrew and /usr/bin.
  if (platform === "win32") {
    const w = win32.join;
    const appData = envGet(env, "APPDATA", platform) || w(home, "AppData", "Roaming");
    const localAppData = envGet(env, "LOCALAPPDATA", platform) || w(home, "AppData", "Local");
    const programFiles = envGet(env, "ProgramFiles", platform) || "C:\\Program Files";
    return joinPathDirs([
      ...pathDirs(env, platform), ...login,
      w(home, ".local", "bin"), w(home, ".bun", "bin"), w(appData, "npm"),
      w(localAppData, "Programs", "Ducter"), w(programFiles, "Git", "cmd"), w(programFiles, "nodejs"),
    ], platform);
  }
  const parts = [...pathDirs(env, platform), ...login, join(home, ".local", "bin"), join(home, ".bun", "bin"), "/usr/local/bin", "/usr/bin", "/bin"];
  return joinPathDirs(parts, platform);
}

/** D363: the person's login shell's PATH, captured as the worker service is installed and kept for its starts. */
async function serviceLoginPath(host: Host, dataDir: string): Promise<string[]> {
  const login = (await captureLoginPath({ run: async (argv, ms) => ((r) => ({ code: r.code, out: r.stdout }))(await host.run(argv, ms)) })) ?? [];
  if (login.length) saveLoginPath(dataDir, login);
  return login;
}

async function sh(host: Host, cmd: string[], timeoutMs = 15_000) {
  return host.run(cmd, timeoutMs);
}

async function waitHealthy(port: number, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1000) });
      if (r.ok) return true;
    } catch {}
    await Bun.sleep(300);
  }
  return false;
}

export async function lingerOn(host: Host, user: string): Promise<boolean> {
  const r = await sh(host, ["loginctl", "show-user", user, "-p", "Linger"]);
  return /Linger=yes/.test(r.stdout);
}


// ---------- Windows: a per-user Scheduled Task (a PC doing tasks, D684 #270) ----------

// D690: the task and Run-key names, and the pid file its --keep parent writes, live in
// core/update.ts (the updater's helper restarts the same worker these install); re-exported here
// for the callers that already import them from this module.
export { readWorkerPid, winPidFile, WIN_RUN_KEY, WIN_RUN_VALUE, WIN_TASK_NAME };

const winQuote = (s: string) => `"${s.replace(/"/g, '\\"')}"`;

/** The worker's arguments under conhost: what the task and the Run key both run. */
export function windowsWorkerArgs(o: { exe: string; dataDir: string; entry?: string; keep?: boolean; log?: string }): string {
  const log = o.log ?? win32.join(o.dataDir, "worker.log");
  return [
    "--headless", winQuote(o.exe), ...(o.entry ? [winQuote(o.entry)] : []),
    "worker", "--data-dir", winQuote(o.dataDir), "--supervisor", "task", "--log", winQuote(log),
    ...(o.keep ? ["--keep"] : []),
  ].join(" ");
}

/** The HKCU Run fallback's whole command (no task: a parent loop keeps the worker up). */
export function windowsRunCommand(o: { exe: string; dataDir: string; entry?: string; systemRoot?: string }): string {
  const conhost = win32.join(o.systemRoot ?? "C:\\Windows", "System32", "conhost.exe");
  return `${winQuote(conhost)} ${windowsWorkerArgs({ ...o, keep: true })}`;
}

/**
 * D684: the account the logon task runs as. Task Scheduler accepts a SID, and on a PC without an
 * AD domain `USERDOMAIN` is `WORKGROUP`, which maps to no account ("No mapping between account
 * names and security IDs was done"). So read the SID with `whoami /user` first; fall back to
 * `COMPUTERNAME\USERNAME` (or `USERDOMAIN\USERNAME` when the domain is a real one), never
 * `WORKGROUP\USERNAME`. Tests inject `user` and the host's whoami.
 */
export async function windowsTaskUser(host: Host, o: { user?: string } = {}): Promise<string> {
  if (o.user) return o.user;
  try {
    const r = await host.run(["whoami", "/user", "/fo", "csv", "/nh"]);
    if (r.code === 0) {
      // "thinkpad-amd\weygu","S-1-5-21-…-1001"
      const m = /^"[^"]*"[ \t]*,[ \t]*"([^"]+)"/m.exec(r.stdout.replace(/^\uFEFF/, "").trim());
      if (m && /^S-1-/.test(m[1]!)) return m[1]!;
    }
  } catch {}
  const domain = process.env.USERDOMAIN ?? "";
  const name = process.env.USERNAME ?? userInfo().username;
  if (domain && domain.toLowerCase() !== "workgroup") return `${domain}\\${name}`;
  return `${process.env.COMPUTERNAME ?? hostname()}\\${name}`;
}

/** The pid file, its reader and the task and Run-key names live in core/update.ts (D690): the
 * updater's helper restarts the same worker these install. */

/** Is a pid alive on this Windows machine right now (tasklist's own CSV)? */
export async function pidAlive(host: Host, pid: string): Promise<boolean> {
  if (!/^\d+$/.test(pid)) return false;
  try {
    const r = await host.run(["tasklist", "/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]);
    return r.code === 0 && r.stdout.includes(`"${pid}"`);
  } catch {
    return false;
  }
}

/** Is the Run-key worker's recorded supervisor process alive now? */
export async function windowsWorkerRunning(host: Host, dataDir: string): Promise<boolean> {
  return pidAlive(host, readWorkerPid(dataDir));
}

/** Did the Run-key worker come up within `ms` of being started? (it writes worker.pid itself) */
async function windowsRunKeyStarted(host: Host, dataDir: string, ms = 4000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await windowsWorkerRunning(host, dataDir)) return true;
    await Bun.sleep(250);
  }
  return false;
}

/**
 * Proof a registered task's worker really came up: the --log first line appears and its pid is
 * alive (the task path has no worker.pid; the log's own first line is the proof, per D684's live
 * check where schtasks /Run answered 0 and the task never ran).
 */
async function taskWorkerUp(host: Host, dataDir: string, ms: number): Promise<boolean> {
  const log = win32.join(dataDir, "worker.log");
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await windowsWorkerRunning(host, dataDir)) return true;
    const text = host.read?.(log) ?? "";
    // The log accumulates runs; the newest process's first line is the last "pid N" in it.
    const pids = [...text.matchAll(/pid (\d+)/g)];
    const pid = pids.length ? pids[pids.length - 1]![1]! : undefined;
    if (pid && (await pidAlive(host, pid))) return true;
    await Bun.sleep(250);
  }
  return false;
}

/**
 * Task Scheduler 1.2 XML: at logon for this user, interactive token, least privilege, no console
 * window (conhost --headless), no execution time limit. Written as UTF-16LE with a BOM because
 * `schtasks /XML` expects that.
 *
 * #270 (research/256): RestartOnFailure covers only an action that fails to launch; Task
 * Scheduler never reads the program's exit code, so a worker that crashed would stay down until
 * the next sign-in. The worker runs under the same --keep parent as the Run key (it restarts a
 * non-zero exit after 10 s and records its pid for status, uninstall and the updater).
 * Priority 4, not the default 7: 7 is BELOW_NORMAL with low I/O and memory priority, and every
 * agent and build the worker starts would inherit it.
 */
export function taskXml(o: { exe: string; dataDir: string; user: string; entry?: string; systemRoot?: string }): string {
  const systemRoot = o.systemRoot ?? "C:\\Windows";
  const conhost = win32.join(systemRoot, "System32", "conhost.exe");
  const log = win32.join(o.dataDir, "worker.log");
  const esc = xmlEsc;
  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    "  <RegistrationInfo>",
    "    <Description>Ducter worker: runs tasks for your Ducter.</Description>",
    "  </RegistrationInfo>",
    "  <Triggers>",
    "    <LogonTrigger>",
    "      <Enabled>true</Enabled>",
    `      <UserId>${esc(o.user)}</UserId>`,
    "    </LogonTrigger>",
    "  </Triggers>",
    "  <Principals>",
    '    <Principal id="Author">',
    `      <UserId>${esc(o.user)}</UserId>`,
    "      <LogonType>InteractiveToken</LogonType>",
    "      <RunLevel>LeastPrivilege</RunLevel>",
    "    </Principal>",
    "  </Principals>",
    "  <Settings>",
    "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>",
    "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>",
    "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>",
    "    <AllowHardTerminate>true</AllowHardTerminate>",
    "    <StartWhenAvailable>true</StartWhenAvailable>",
    "    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>",
    "    <IdleSettings>",
    "      <StopOnIdleEnd>false</StopOnIdleEnd>",
    "      <RestartOnIdle>false</RestartOnIdle>",
    "    </IdleSettings>",
    "    <AllowStartOnDemand>true</AllowStartOnDemand>",
    "    <Enabled>true</Enabled>",
    "    <Hidden>true</Hidden>",
    "    <RunOnlyIfIdle>false</RunOnlyIfIdle>",
    "    <WakeToRun>false</WakeToRun>",
    "    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>",
    "    <Priority>4</Priority>",
    "    <RestartOnFailure>",
    "      <Interval>PT1M</Interval>",
    "      <Count>999</Count>",
    "    </RestartOnFailure>",
    "  </Settings>",
    '  <Actions Context="Author">',
    "    <Exec>",
    `      <Command>${esc(conhost)}</Command>`,
    `      <Arguments>${esc(windowsWorkerArgs({ exe: o.exe, dataDir: o.dataDir, ...(o.entry ? { entry: o.entry } : {}), log, keep: true }))}</Arguments>`,
    "    </Exec>",
    "  </Actions>",
    "</Task>",
    "",
  ].join("\n");
}

/** `ducter service install|status|uninstall --worker` on Windows: a Scheduled Task, else the Run key. */

/**
 * D684 live: right after `schtasks /Create /F`, `/Run` can answer 0 and still never run the task
 * (Last Result 267011, Last Run Time 11/30/1999) because registration has not settled. Wait until
 * the new task answers a query before telling it to run.
 */
async function taskQueryable(host: Host, task: string, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await host.run(["schtasks", "/Query", "/TN", task, "/FO", "LIST", "/V"]);
    if (r.code === 0) return true;
    await Bun.sleep(300);
  }
  return false;
}

export async function cmdTaskWorker(o: {
  t: T; style: Style; host: Host; dataDir: string; verb: string; user?: string; systemRoot?: string;
  /** Tests: how long install waits for the task's worker to come up (default 15 s). */
  upWaitMs?: number;
}): Promise<number> {
  const { t, style, host } = o;
  const log = join(o.dataDir, "worker.log");
  const task = WIN_TASK_NAME;
  if (o.verb === "status") {
    const r = await host.run(["schtasks", "/Query", "/TN", task, "/FO", "LIST", "/V"]);
    if (r.code === 0) {
      const state = /^(?:Status|状态):\s*(.+)$/im.exec(r.stdout)?.[1]?.trim() || "?";
      console.log(`  ${/running/i.test(state) ? style.ok("●") : "○"} ${t("service.win.state", { state })}`);
      console.log("  " + style.dim(t("service.win.logs", { log })));
      return /running|正在运行/i.test(state) ? 0 : 1;
    }
    const run = await host.run(["reg", "query", WIN_RUN_KEY, "/v", WIN_RUN_VALUE]);
    if (run.code === 0 && run.stdout.includes(WIN_RUN_VALUE)) {
      const up = await windowsWorkerRunning(host, o.dataDir);
      console.log(`  ${up ? style.ok("●") : "○"} ${t(up ? "service.win.runState.on" : "service.win.runState.off")}`);
      console.log("  " + style.dim(t("service.win.logs", { log })));
      return up ? 0 : 1;
    }
    return console.log(t("service.win.off")), 1;
  }
  if (o.verb === "uninstall") {
    await host.run(["schtasks", "/End", "/TN", task]);
    await host.run(["schtasks", "/Delete", "/TN", task, "/F"]);
    // The Run-key fallback's worker: taskkill /T the tree it recorded started.
    const pid = readWorkerPid(o.dataDir);
    if (/^\d+$/.test(pid)) await host.run(["taskkill", "/T", "/F", "/PID", pid]);
    rmSync(winPidFile(o.dataDir), { force: true });
    await host.run(["reg", "delete", WIN_RUN_KEY, "/v", WIN_RUN_VALUE, "/f"]);
    console.log(t("service.win.removed", { dir: o.dataDir }));
    return 0;
  }
  if (!existsSync(join(o.dataDir, "worker.json"))) return console.log(t("service.win.joinFirst")), 1;
  migrateKeys(o.dataDir);
  const user = await windowsTaskUser(host, o.user ? { user: o.user } : {});
  const exec = selfCommand(host.compiled);
  const exe = exec[0]!;
  const entry = exec[1];
  const systemRoot = o.systemRoot ?? process.env.SystemRoot ?? process.env.windir;
  const file = join(o.dataDir, "worker-task.xml");
  try {
    const xml = taskXml({ exe, dataDir: o.dataDir, user, ...(entry ? { entry } : {}), ...(systemRoot ? { systemRoot } : {}) });
    writeFileSync(file, Buffer.from("\ufeff" + xml, "utf16le"));
  } catch (e) {
    return console.log(`can't write ${file}: ${String((e as Error).message ?? e)}`), 1;
  }
  const made = await host.run(["schtasks", "/Create", "/TN", task, "/XML", file, "/F"]);
  if (made.code !== 0) {
    const why = (made.stdout || made.stderr || "").trim().split("\n")[0] || `exit ${made.code}`;
    console.log("  " + t("service.win.taskRefused", { reason: why }));
    const cmd = windowsRunCommand({ exe, dataDir: o.dataDir, ...(entry ? { entry } : {}), ...(systemRoot ? { systemRoot } : {}) });
    const reg = await host.run(["reg", "add", WIN_RUN_KEY, "/v", WIN_RUN_VALUE, "/t", "REG_SZ", "/d", cmd, "/f"]);
    if (reg.code !== 0) {
      console.log(`reg add: ${(reg.stdout || reg.stderr || "").trim() || `exit ${reg.code}`}`);
      return 1;
    }
    console.log(t("service.win.runFallback", { reason: why }));
    // Nothing starts at logon until the next sign-in, so start the same command now, detached
    // and hidden. The --keep supervisor writes its own pid; status and uninstall use it. A second
    // install while it runs must not start a second worker.
    if (await windowsWorkerRunning(host, o.dataDir)) {
      console.log("  " + t("service.win.runAlready"));
    } else {
      const launch = await host.run(["cmd", "/c", `start "" /b ${cmd}`]);
      const startedNow = launch.code === 0 && (await windowsRunKeyStarted(host, o.dataDir));
      if (!startedNow && launch.code !== 0) console.log(`cmd start: ${(launch.stdout || launch.stderr || "").trim() || `exit ${launch.code}`}`);
      console.log("  " + t(startedNow ? "service.win.runNow" : "service.win.runNextLogon"));
    }
    console.log("  " + style.dim(t("service.win.logs", { log })));
    return 0;
  }
  console.log(style.dim(t("service.win.installed", { name: task })));
  if (!(await taskQueryable(host, task, 5_000))) {
    console.log(t("service.win.notUp", { status: "?", lastResult: "?" }));
    console.log("  " + style.dim(t("service.win.logs", { log })));
    return 1;
  }
  const started = await host.run(["schtasks", "/Run", "/TN", task]);
  if (started.code !== 0) {
    console.log(`schtasks /Run: ${(started.stdout || started.stderr || "").trim() || `exit ${started.code}`}`);
    return 1;
  }
  // D684 live: schtasks /Run can answer 0 and the task still never runs (Last Result 267011,
  // Last Run Time 11/30/1999). Never claim it is up without checking: the worker must show its
  // --log first line and stay alive, and the task's own answer is read when it doesn't.
  const up = await taskWorkerUp(host, o.dataDir, o.upWaitMs ?? 15_000);
  const q = await host.run(["schtasks", "/Query", "/TN", task, "/FO", "LIST", "/V"]);
  const status = /^(?:Status|状态):\s*(.+)$/im.exec(q.stdout)?.[1]?.trim() ?? "?";
  const lastResult = /^(?:Last Result|上次结果):\s*(.+)$/im.exec(q.stdout)?.[1]?.trim() ?? "?";
  if (up) {
    console.log(`\n  ${style.ok("●")} ${t("service.win.started")}`);
    console.log("  " + style.dim(t("service.win.logs", { log })));
    return 0;
  }
  console.log(t("service.win.notUp", { status, lastResult }));
  console.log("  " + style.dim(t("service.win.logs", { log })));
  return 1;
}

// ---------- launchd (a Mac doing tasks for a Ducter elsewhere, D155) ----------

/** The worker's LaunchAgent label: the same one the Mac app's "Let this Mac do tasks" uses. */
export const WORKER_LABEL = "co.nowledge.ducter.worker";
export const launchAgentPath = (home = homedir(), label = WORKER_LABEL) => join(home, "Library", "LaunchAgents", `${label}.plist`);

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The worker's launchd property list: `ducter worker` (it reads <dataDir>/worker.json), started at
 * login, restarted when it stops uncleanly (KeepAlive), logs in <dataDir>/worker.log. A worker the
 * main refused exits 0 under launchd (DUCTER_SUPERVISOR) and so stays stopped.
 */
export function launchdWorkerPlist(u: { execStart: string[]; dataDir: string; path: string; home: string; label?: string }): string {
  const log = join(u.dataDir, "worker.log");
  const env: Record<string, string> = { DUCTER_DATA_DIR: u.dataDir, DUCTER_SUPERVISOR: "launchd", HOME: u.home, NO_COLOR: "1", PATH: u.path };
  const str = (k: string, v: string) => `\t<key>${xmlEsc(k)}</key>\n\t<string>${xmlEsc(v)}</string>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n` +
    str("Label", u.label ?? WORKER_LABEL) +
    `\t<key>ProgramArguments</key>\n\t<array>\n${[...u.execStart, "worker"].map((a) => `\t\t<string>${xmlEsc(a)}</string>\n`).join("")}\t</array>\n` +
    str("WorkingDirectory", u.home) +
    str("StandardOutPath", log) +
    str("StandardErrorPath", log) +
    `\t<key>RunAtLoad</key>\n\t<true/>\n` +
    `\t<key>KeepAlive</key>\n\t<dict>\n\t\t<key>SuccessfulExit</key>\n\t\t<false/>\n\t</dict>\n` +
    `\t<key>ThrottleInterval</key>\n\t<integer>10</integer>\n` +
    `\t<key>EnvironmentVariables</key>\n\t<dict>\n${Object.keys(env)
      .sort()
      .map((k) => `\t\t<key>${xmlEsc(k)}</key>\n\t\t<string>${xmlEsc(env[k]!)}</string>\n`)
      .join("")}\t</dict>\n</dict>\n</plist>\n`
  );
}

/** `ducter service install --worker | uninstall --worker | status --worker` on a Mac (launchd). */
export async function cmdLaunchdWorker(o: { t: T; style: Style; host: Host; dataDir: string; verb: string; home?: string; uid?: number }): Promise<number> {
  const { t, style, host } = o;
  const home = o.home ?? homedir();
  const plist = launchAgentPath(home);
  const domain = `gui/${o.uid ?? process.getuid?.() ?? 501}`;
  const service = `${domain}/${WORKER_LABEL}`;
  if (o.verb === "status") {
    const r = await sh(host, ["launchctl", "print", service]);
    if (r.code !== 0) return console.log(t("service.mac.off")), 1;
    const state = /state = (\w+)/.exec(r.stdout)?.[1] ?? "?";
    console.log(`  ${state === "running" ? style.ok("●") : "○"} ${t("service.mac.state", { state })}`);
    console.log("  " + style.dim(t("service.mac.logs", { log: join(o.dataDir, "worker.log") })));
    return state === "running" ? 0 : 1;
  }
  if (o.verb === "uninstall") {
    await sh(host, ["launchctl", "bootout", service]);
    rmSync(plist, { force: true });
    console.log(t("service.mac.removed", { dir: o.dataDir }));
    return 0;
  }
  // install: the worker must have joined first (worker.json), as on Linux.
  if (!existsSync(join(o.dataDir, "worker.json"))) return console.log(t("service.mac.joinFirst")), 1;
  migrateKeys(o.dataDir);
  mkdirSync(dirname(plist), { recursive: true });
  writeFileSync(plist, launchdWorkerPlist({ execStart: selfCommand(host.compiled), dataDir: o.dataDir, path: servicePath(process.env, home), home }));
  console.log(style.dim(t("service.installed", { unit: plist })));
  await sh(host, ["launchctl", "bootout", service]); // a previous one, if any
  const r = await sh(host, ["launchctl", "bootstrap", domain, plist]);
  if (r.code !== 0) return console.log(`launchctl bootstrap ${domain}: ${r.stdout.trim()}`), 1;
  console.log(`\n  ${style.ok("●")} ${t("service.mac.started")}`);
  console.log("  " + style.dim(t("service.mac.logs", { log: join(o.dataDir, "worker.log") })));
  return 0;
}

/** `ducter service install | uninstall | status` (Linux, systemd --user; a Mac worker, launchd). */
export async function cmdService(o: {
  t: T;
  style: Style;
  host: Host;
  dataDir: string;
  port: number;
  bindHost?: string;
  worker?: boolean;
  rest: string[];
  onInstalled?: () => Promise<void>;
  /** Tests: the platform, and the home folder a LaunchAgent goes under. */
  platform?: string;
  /** In Ducter's container image (default: inImage()): Docker keeps it running. */
  image?: boolean;
  home?: string;
  uid?: number;
  /** Tests: where a system unit goes (default /etc/systemd/system). */
  systemDir?: string;
  /** Tests: the Windows account the task runs as (default USERDOMAIN\USERNAME). */
  user?: string;
  /** Tests: how long install waits for the task's worker (default 15 s). */
  upWaitMs?: number;
}): Promise<number> {
  const { t, style, host } = o;
  const verb = o.rest[0] ?? "status";
  const platform = o.platform ?? process.platform;
  if (!["install", "uninstall", "status"].includes(verb)) return console.log(t("service.usage")), 2;
  if (platform === "darwin" && o.worker) return cmdLaunchdWorker({ t, style, host, dataDir: o.dataDir, verb, home: o.home, uid: o.uid });
  if (platform === "win32" && o.worker) return cmdTaskWorker({ t, style, host, dataDir: o.dataDir, verb, ...(o.user ? { user: o.user } : {}), ...(o.upWaitMs ? { upWaitMs: o.upWaitMs } : {}) });
  if (platform === "win32") return console.log(t("service.win.homeOnly")), 1;
  if (platform !== "linux") return console.log(t("service.linuxOnly")), 1;
  if (o.image ?? inImage()) return console.log(t("service.image")), 1;
  // D347: root's worker is a system service (root often has no user manager: sudo, a container).
  if (o.worker && (o.uid ?? process.getuid?.()) === 0) return cmdSystemWorker({ t, style, host, dataDir: o.dataDir, verb, dir: o.systemDir ?? "/etc/systemd/system" });
  const probe = await sh(host, ["systemctl", "--user", "show-environment"]);
  if (probe.code !== 0) return console.log(t("service.noSystemd", { reason: probe.stdout.trim().split("\n")[0] || `exit ${probe.code}` })), 1;
  const user = process.env.USER || userInfo().username;

  if (verb === "status") {
    const r = await sh(host, ["systemctl", "--user", "--no-pager", "status", UNIT_NAME]);
    console.log(r.stdout.trim());
    console.log("\n" + style.dim(t("service.logs")));
    return r.code === 0 ? 0 : 1;
  }
  if (verb === "uninstall") {
    await sh(host, ["systemctl", "--user", "disable", "--now", UNIT_NAME]);
    rmSync(unitPath(), { force: true });
    await sh(host, ["systemctl", "--user", "daemon-reload"]);
    console.log(t("service.removed", { dir: o.dataDir }));
    return 0;
  }

  // D549: a home or worker put in as root works, but said once: Claude Code won't take its tasks.
  if ((o.uid ?? process.getuid?.()) === 0) console.log("  " + t("headless.root", { fix: ROOT_FIX }));
  // D102: keys an older install left in the unit's EnvironmentFile move to keys.env first.
  migrateKeys(o.dataDir);
  const login = o.worker ? await serviceLoginPath(host, o.dataDir) : [];
  const unit = systemdUnit({ execStart: selfCommand(host.compiled), dataDir: o.dataDir, path: servicePath(process.env, homedir(), login), port: o.port, host: o.bindHost, worker: o.worker });
  mkdirSync(dirname(unitPath()), { recursive: true });
  writeFileSync(unitPath(), unit);
  console.log(style.dim(t("service.installed", { unit: unitPath() })));
  for (const cmd of [["daemon-reload"], ["enable", UNIT_NAME], ["restart", UNIT_NAME]]) {
    const r = await sh(host, ["systemctl", "--user", ...cmd]);
    if (r.code !== 0) {
      console.log(`systemctl --user ${cmd.join(" ")}: ${r.stdout.trim()}`);
      return 1;
    }
  }
  // Without linger, a user service stops at logout and doesn't start at boot. Try without sudo
  // first (polkit allows it for your own user on most distros).
  let linger = await lingerOn(host, user);
  if (!linger) {
    await sh(host, ["loginctl", "enable-linger", user]);
    linger = await lingerOn(host, user);
  }
  if (o.worker) {
    await Bun.sleep(2000);
    const r = await sh(host, ["systemctl", "--user", "is-active", UNIT_NAME]);
    console.log(`\n  ${style.ok("●")} ${r.stdout.trim()}`);
    if (!linger) console.log("  " + t("service.linger", { user }));
    console.log("  " + style.dim(t("service.logs")));
    return r.stdout.trim() === "active" ? 0 : 1;
  }
  if (!(await waitHealthy(o.port, 20_000))) {
    console.log(t("service.notUp", { s: 20 }));
    return 1;
  }
  console.log(`\n  ${style.ok("●")} ${style.bold(t("service.started", { name: process.env.DUCTER_PERSONA_NAME || "Ducter" }))}`);
  if (!linger) console.log("  " + t("service.linger", { user }));
  console.log("  " + style.dim(t("service.logs")));
  await o.onInstalled?.();
  return 0;
}

/**
 * D347: `ducter service install --worker` as root: /etc/systemd/system/ducter.service, enabled at
 * boot (multi-user.target), run by the system manager; no linger to ask for. Status and
 * uninstall act on the same unit.
 */
export async function cmdSystemWorker(o: { t: T; style: Style; host: Host; dataDir: string; verb: string; dir: string }): Promise<number> {
  const { t, style, host } = o;
  const file = join(o.dir, UNIT_NAME);
  const probe = await sh(host, ["systemctl", "show-environment"]);
  if (probe.code !== 0) return console.log(t("service.noSystemdSystem", { reason: probe.stdout.trim().split("\n")[0] || `exit ${probe.code}` })), 1;
  if (o.verb === "status") {
    const r = await sh(host, ["systemctl", "--no-pager", "status", UNIT_NAME]);
    console.log(r.stdout.trim());
    console.log("\n" + style.dim(t("service.logsSystem")));
    return r.code === 0 ? 0 : 1;
  }
  if (o.verb === "uninstall") {
    await sh(host, ["systemctl", "disable", "--now", UNIT_NAME]);
    rmSync(file, { force: true });
    await sh(host, ["systemctl", "daemon-reload"]);
    console.log(t("service.removed", { dir: o.dataDir }));
    return 0;
  }
  if (!existsSync(join(o.dataDir, "worker.json"))) return console.log(t("service.mac.joinFirst")), 1;
  // D549: a worker as root works, but Claude Code won't take its tasks: said once.
  console.log("  " + t("headless.root", { fix: ROOT_FIX }));
  migrateKeys(o.dataDir);
  const home = homedir();
  const login = await serviceLoginPath(host, o.dataDir);
  writeFileSync(file, systemdUnit({ execStart: selfCommand(host.compiled), dataDir: o.dataDir, path: servicePath(process.env, home, login), port: 0, worker: true, system: true }));
  console.log(style.dim(t("service.installed", { unit: file })));
  for (const cmd of [["daemon-reload"], ["enable", UNIT_NAME], ["restart", UNIT_NAME]]) {
    const r = await sh(host, ["systemctl", ...cmd]);
    if (r.code !== 0) return console.log(`systemctl ${cmd.join(" ")}: ${r.stdout.trim()}`), 1;
  }
  await Bun.sleep(host.compiled ? 2000 : 0);
  const r = await sh(host, ["systemctl", "is-active", UNIT_NAME]);
  console.log(`\n  ${style.ok("●")} ${r.stdout.trim()}`);
  console.log("  " + style.dim(t("service.logsSystem")));
  return r.stdout.trim() === "active" ? 0 : 1;
}
