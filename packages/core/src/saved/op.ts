// D1156: 1Password's `op` command on this computer: which one Ducter runs, how it is run and stopped,
// and what its errors mean. The facts and their sources are in research/324-1password-cli.md.
//
//   - Which one: 1Password's own install places first, then PATH; never a relative folder, a place
//     another account can write to, or a folder tasks work in. The one found when the person connects
//     is kept; another one is run only after they say so.
//   - The token goes only into the environment of that one process, never its arguments. `op` with an
//     empty token reads as whoever is signed in on the computer, so a call without one is refused.
//   - It runs in its own process group, ended whole at its limit (SIGKILL a second after SIGTERM) or
//     past a few MB of output. Its words stay in this file and onepassword.ts: a caller gets a reason.
import { realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";
import type { OnePasswordProblem } from "@ducter/protocol/src/saved.ts";
import { inImage } from "@ducter/protocol/src/image.ts";
import { envGet } from "@ducter/protocol/src/os-env.ts";
import { killTree, spawnNow, whichNow } from "@ducter/protocol/src/which.ts";

/** The most `op` may print: thousands of sign-ins fit in it. */
export const OP_MAX_OUT = 8 * 1024 * 1024;
const KILL_AFTER_MS = 1000;
/** A helper `op` left behind may hold its output open: how long the rest is waited for once `op` itself has ended. */
const DRAIN_MS = 500;

export interface OpResult {
  code: number | null;
  out: string;
  err: string;
  /** Ducter stopped it: at its limit, for printing too much, or because nobody wants the answer any more. */
  stopped?: "late" | "big" | "gone";
}
export interface OpCall {
  token?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}
/** The command on this computer. A test's fake takes its place. */
export interface Op {
  /** The one that would be used now; undefined: none that is safe to run. */
  find(): string | undefined;
  /** With none safe to run: one that is there, but that another account on this computer can change. */
  unsafe?(): string | undefined;
  /** Whether this one is still there and safe to run. */
  safe(path: string): boolean;
  run(path: string, args: string[], o: OpCall): Promise<OpResult>;
}

/** What `op` may see of Ducter's environment: where things are and how to reach the network; none of the person's OP_*. */
const PASSED = /^(?:PATH|HOME|USER|LOGNAME|TMPDIR|TMP|TEMP|LANG|LC_ALL|XDG_[A-Z_]+|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_(?:FILE|DIR)|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|PATHEXT|APPDATA|LOCALAPPDATA|PROGRAMDATA|USERPROFILE)$/i;

export function opEnv(env: Record<string, string | undefined>, token?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined && PASSED.test(k)) out[k] = v;
  return { ...out, OP_CACHE: "false", OP_BIOMETRIC_UNLOCK_ENABLED: "false", ...(token ? { OP_SERVICE_ACCOUNT_TOKEN: token } : {}) };
}

/** Where 1Password's own instructions, Homebrew, the Linux packages and winget put it. A service's PATH often has none of them. */
export function usualPlaces(platform: string, env: Record<string, string | undefined>): string[] {
  if (platform === "darwin") return ["/opt/homebrew/bin/op", "/usr/local/bin/op"];
  if (platform === "win32") {
    const programs = envGet(env, "ProgramFiles", platform);
    const local = envGet(env, "LOCALAPPDATA", platform);
    return [...(programs ? [`${programs}\\1Password CLI\\op.exe`] : []), ...(local ? [`${local}\\Microsoft\\WinGet\\Links\\op.exe`] : [])];
  }
  return ["/usr/bin/op", "/usr/local/bin/op", "/run/current-system/sw/bin/op", "/home/linuxbrew/.linuxbrew/bin/op"];
}

interface Where {
  env?: Record<string, string | undefined>;
  platform?: string;
  places?: string[];
  /** Folders tasks work in, and Ducter's own. */
  avoid?: () => string[];
}

const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
};

/** A program only this account or the system could have put there. (Windows says nothing of this in a file's mode: there, only the folders are checked.) */
export const safeToRun = (path: string, o: Pick<Where, "platform" | "avoid"> = {}): boolean => judge(path, o) === "safe";

/** "open": a program, but one another account can change. "no": nothing to run there, or a place it is never run from. */
function judge(path: string, o: Pick<Where, "platform" | "avoid"> = {}): "safe" | "open" | "no" {
  const platform = o.platform ?? process.platform;
  if (!isAbsolute(path)) return "no";
  const at = real(path);
  if (!at) return "no";
  const avoid = (o.avoid?.() ?? []).filter(isAbsolute).flatMap((d) => [d, real(d) ?? d]);
  const inside = (p: string) => avoid.some((d) => p.startsWith(d.endsWith(sep) ? d : d + sep));
  if (inside(path) || inside(at)) return "no";
  try {
    const st = statSync(at);
    if (!st.isFile()) return "no";
    if (platform === "win32") return "safe";
    if (!(st.mode & 0o111)) return "no";
    const uid = process.getuid!();
    const gid = process.getgid!();
    const others = (s: { uid: number; gid: number; mode: number }) =>
      (s.uid !== 0 && s.uid !== uid) ||
      !!(s.mode & 0o002) ||
      // A group may write when it is the system's, the Mac's administrators (Homebrew's folders), or this account's own.
      (!!(s.mode & 0o020) && !(s.gid === 0 || (platform === "darwin" && s.gid === 80) || (s.gid === gid && gid === uid)));
    if (others(st)) return "open";
    for (const from of new Set([dirname(path), dirname(at)]))
      for (let d = from; ; d = dirname(d)) {
        const s = statSync(d);
        // A sticky folder above (/tmp) lets nobody replace what is another's; the program's own folder must be closed.
        if (others(s) && (d === from || !(s.mode & 0o1000))) return "open";
        if (dirname(d) === d) break;
      }
    return "safe";
  } catch {
    return "no";
  }
}

export function realOp(o: Where = {}): Op {
  const env = o.env ?? process.env;
  const platform = o.platform ?? process.platform;
  const how = (p: string) => judge(p, { platform, ...(o.avoid ? { avoid: o.avoid } : {}) });
  const all = () => {
    const win = platform === "win32";
    const onPath = (envGet(env, "PATH", platform) ?? "").split(win ? ";" : ":").filter(isAbsolute).map((d) => join(d, win ? "op.exe" : "op"));
    return [...(o.places ?? usualPlaces(platform, env)), ...onPath];
  };
  return {
    safe: (p) => how(p) === "safe",
    find: () => all().find((p) => how(p) === "safe"),
    unsafe: () => all().find((p) => how(p) === "open"),
    run(path, args, call) {
      return runOnce([path, ...args], opEnv(env, call.token), call, platform);
    },
  };
}

async function runOnce(argv: string[], env: Record<string, string>, call: OpCall, platform: string): Promise<OpResult> {
  if (call.signal?.aborted) return { code: null, out: "", err: "", stopped: "gone" };
  const posix = platform !== "win32";
  let p: Bun.Subprocess<"ignore", "pipe", "pipe">;
  try {
    p = spawnNow(argv, { env, stdin: "ignore", stdout: "pipe", stderr: "pipe", ...(posix ? { cwd: "/", detached: true } : {}) });
  } catch {
    return { code: null, out: "", err: "" }; // couldn't start: said as a failure, never with its text
  }
  const group = (sig: "SIGTERM" | "SIGKILL") => {
    if (!posix) return killTree(p);
    try {
      process.kill(-p.pid, sig);
    } catch {
      // all of it has ended
    }
  };
  let end!: (r: OpResult) => void;
  const ended = new Promise<OpResult>((r) => (end = r));
  let over = false;
  const stop = (stopped: OpResult["stopped"]) => {
    if (over) return;
    over = true;
    group("SIGTERM");
    if (posix) setTimeout(() => group("SIGKILL"), KILL_AFTER_MS);
    end({ code: null, out: "", err: "", stopped });
  };
  let size = 0;
  const readers: ReadableStreamDefaultReader<Uint8Array>[] = [];
  const read = async (s: ReadableStream<Uint8Array>) => {
    const reader = s.getReader() as ReadableStreamDefaultReader<Uint8Array>;
    readers.push(reader);
    const parts: Uint8Array[] = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((size += value.length) > OP_MAX_OUT) return stop("big"), "";
        parts.push(value);
      }
    } catch {
      // let go of: what came is what there is
    }
    return Buffer.concat(parts).toString("utf8");
  };
  const texts = Promise.all([read(p.stdout), read(p.stderr)]);
  const late = setTimeout(() => stop("late"), call.timeoutMs);
  const gone = () => stop("gone");
  call.signal?.addEventListener("abort", gone, { once: true });
  void p.exited.then(async (code) => {
    const drain = setTimeout(() => readers.forEach((r) => void r.cancel().catch(() => {})), DRAIN_MS);
    const [out, err] = await texts;
    clearTimeout(drain);
    if (over) return;
    over = true;
    group("SIGKILL"); // a helper it left behind has the token in its environment too
    end({ code, out, err });
  });
  try {
    return await ended;
  } finally {
    clearTimeout(late);
    call.signal?.removeEventListener("abort", gone);
    if (over && readers.length) for (const r of readers) void r.cancel().catch(() => {});
  }
}

/** The one line that installs `op` on this computer, from 1Password's own page; none when only the page fits. */
export function installLine(o: { platform?: string; arch?: string; which?: (cmd: string) => unknown; image?: boolean } = {}): string | undefined {
  if (o.image ?? inImage()) return undefined; // no apt or sudo in the container
  const platform = o.platform ?? process.platform;
  const which = o.which ?? ((c: string) => whichNow(c));
  if (platform === "darwin") return "brew install 1password-cli";
  if (platform === "win32") return "winget install 1password-cli";
  if (platform !== "linux") return undefined;
  const arch = o.arch ?? process.arch;
  if (which("apt") && (arch === "x64" || arch === "arm64")) {
    const a = arch === "x64" ? "amd64" : "arm64";
    return `curl -fsSLO https://downloads.1password.com/linux/debian/${a}/stable/1password-cli-${a}-latest.deb && sudo apt install ./1password-cli-${a}-latest.deb`;
  }
  if (which("dnf") && (arch === "x64" || arch === "arm64")) {
    const a = arch === "x64" ? "x86_64" : "aarch64";
    return `sudo dnf install https://downloads.1password.com/linux/rpm/stable/${a}/1password-cli-latest.${a}.rpm`;
  }
  return undefined;
}

/** What `op` said, as one of ours. rule: which of its known texts it was (the only word of it a report may carry). gone: that item or vault isn't there. */
export interface Said {
  rule: string;
  problem?: OnePasswordProblem;
  gone?: true;
}

// Its real texts (each quoted with its source in research/324 and in the tests' op-said.ts). First match wins.
const SAID: [rule: string, text: RegExp, means: Omit<Said, "rule">][] = [
  ["limit", /\(429\)|too many requests|rate.?limit/i, { problem: "limit" }],
  // A revoked token, or a service account that was deleted: `op` says the same.
  ["account_deleted", /service account deleted|user deleted/i, { problem: "token" }],
  // Cut short or mistyped. 2.18 crashed on one instead of saying so.
  ["not_a_token", /DecodeSACredentials|ServiceAccountInfoFromSAToken|invalid service account token/i, { problem: "token" }],
  ["refused_sign_in", /signin credentials are not compatible|\(401\)|unauthorized/i, { problem: "token" }],
  ["firewall", /firewall rule/i, { problem: "unreachable" }],
  ["forbidden", /\(403\)|\(101\)|forbidden|you do not have permission/i, { problem: "token" }],
  ["network", /dial tcp|proxyconnect|no such host|connection (?:refused|reset)|network is (?:unreachable|down)|no route to host|tls handshake|tls: |x509|i\/o timeout|deadline exceeded|temporary failure in name/i, { problem: "unreachable" }],
  ["no_item", /isn't an item/i, { gone: true }],
  ["no_vault", /isn't a vault/i, { gone: true }],
  ["not_signed_in", /not (?:currently )?signed in|no accounts configured|no accounts? found for filter|multiple accounts found/i, { problem: "old" }],
  ["unknown_flag", /unknown (?:flag|shorthand|command)/i, { problem: "old" }],
];

/** undefined: `op` answered. */
export function said(r: OpResult): Said | undefined {
  if (r.stopped === "big") return { rule: "too_much", problem: "failed" };
  if (r.stopped) return { rule: "no_answer", problem: "slow" };
  if (r.code === 0) return undefined;
  if (r.code === null) return { rule: "did_not_start", problem: "failed" };
  // What it quotes (a reference, a vault's or an item's name) could hold any of these words.
  const words = r.err.replace(/'op:\/\/[^']*'/g, "''").replace(/"[^"\n]*"/g, '""').replace(/\bitem '[^\n]*?' (?=does not have)/g, "item ");
  const hit = SAID.find(([, text]) => text.test(words));
  return hit ? { rule: hit[0], ...hit[2] } : { rule: "unknown", problem: "failed" };
}
