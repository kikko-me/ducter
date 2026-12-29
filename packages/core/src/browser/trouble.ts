// Why a Chrome of Ducter's didn't start (D-PENDING-BROWSER). A server, 2026-12: a home first run as root moved to
// a normal user, whose Chrome the system stopped at once ("No usable sandbox!"). It died by a signal, nobody
// read its log, and for five weeks every browser task heard "didn't open its DevTools port in time" and set
// itself another try. The cause is judged by how the process ended, what Chrome wrote and what the system
// says; what none of them names is "unknown", with Chrome's own last telling line, never a guess.
import { existsSync, readFileSync, statfsSync } from "node:fs";
import { dirname } from "node:path";
import type { AbilityReason } from "@ducter/protocol";

/**
 * sandbox: the system stops Chrome's sandbox for this user. libraries / image: a system library is missing.
 * disk: no room to start. memory: the system killed it for memory. profile: another program holds this
 * profile (this profile's trouble, not the computer's). unknown: Chrome ended by itself, `detail` its words.
 */
export type TroubleWhy = "sandbox" | "libraries" | "image" | "disk" | "memory" | "profile" | "unknown";

export interface BrowserTrouble {
  why: TroubleWhy;
  /** The one line that mends it, when Ducter knows it. */
  command?: string;
  /** Chrome's own words for it. */
  detail?: string;
}

const SAYS: Record<TroubleWhy, string> = {
  sandbox: "this system doesn't let it start its sandbox",
  libraries: "it needs system libraries this computer lacks",
  image: "this container's image lacks a library it needs",
  disk: "the disk on this computer is full",
  memory: "the system stopped it for lack of memory",
  profile: "another program has its profile open",
  unknown: "it ended by itself",
};

/** The cause in one sentence for a model or a log. */
export const troubleLine = (t: BrowserTrouble): string => `Ducter's browser can't start here: ${SAYS[t.why]}${t.detail ? ` (Chrome said: ${t.detail})` : ""}${t.command ? `. The person can mend it by running this once on this computer: ${t.command}` : ""}`;

const CODE = "browser:";
/** Chrome didn't start, and why. `code` crosses a worker's socket with the words (saidError). */
export class BrowserTroubleError extends Error {
  override name = "BrowserTroubleError";
  readonly code: string;
  constructor(readonly trouble: BrowserTrouble) {
    super(troubleLine(trouble));
    this.code = CODE + trouble.why;
  }
}

/** The cause an error carries, here or from a worker; a plain error (a real timeout, a dropped line) has none. */
export function troubleOf(err: unknown): BrowserTrouble | undefined {
  if (err instanceof BrowserTroubleError) return err.trouble;
  const code = (err as { code?: unknown } | undefined)?.code;
  const why = typeof code === "string" && code.startsWith(CODE) ? code.slice(CODE.length) : "";
  return Object.hasOwn(SAYS, why) ? { why: why as TroubleWhy } : undefined;
}

/** Trouble of the computer: nothing starts there until something on it changes. A held profile is only that profile's. */
export const lasting = (t: BrowserTrouble | undefined): t is BrowserTrouble => !!t && t.why !== "profile";

/** 上网's reason on the computer's card. */
export const reasonOf = (t: BrowserTrouble): AbilityReason =>
  t.why === "sandbox" && t.command ? "browser_sandbox" : t.why === "libraries" && t.command ? "browser_deps" : t.why === "image" ? "browser_image" : t.why === "disk" ? "browser_disk" : t.why === "memory" ? "browser_memory" : "browser_start";
const LASTING_REASONS: ReadonlySet<string> = new Set(["browser_sandbox", "browser_deps", "browser_image", "browser_disk", "browser_memory", "browser_start"] satisfies AbilityReason[]);
/** Whether 上网 is off because Chrome can't start there (not: never added, turned off, being installed). */
export const cantStart = (reason: string | undefined): boolean => !!reason && LASTING_REASONS.has(reason);

/** Chrome's last telling line: a FATAL, else its last ERROR (the message bus always complains), else its last words. */
export function tellingLine(log: string): string | undefined {
  const lines = log
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^#\d+ |^\[end of stack|^Received signal|^(?:[a-z0-9]{2,3}: [0-9a-f]{16}\s*)+$|^DevTools listening/i.test(l));
  const last = (re: RegExp) => lines.findLast((l) => re.test(l));
  const l = last(/:FATAL:/) ?? lines.findLast((x) => /:ERROR:/.test(x) && !/dbus/i.test(x)) ?? lines.findLast((x) => !/:(?:ERROR|WARNING|INFO):/.test(x));
  return l?.replace(/^\[[^\]]*\]\s*/, "").slice(0, 300) || undefined;
}

export const LOW_DISK = 64 * 1024 * 1024;
export function freeOn(path: string): number | undefined {
  try {
    let p = path;
    while (!existsSync(p) && dirname(p) !== p) p = dirname(p);
    const s = statfsSync(p);
    return s.bavail * s.bsize;
  } catch {
    return undefined;
  }
}
/** How often the kernel has killed something for memory since it started (Linux). */
export function oomKills(): number | undefined {
  try {
    const m = /^oom_kill (\d+)$/m.exec(readFileSync("/proc/vmstat", "utf8"));
    return m ? Number(m[1]) : undefined;
  } catch {
    return undefined;
  }
}

export interface Ended {
  code: number | null;
  signal: string | null;
  log: string;
  /** Room left where its profile is. */
  free?: number;
  /** The kernel killed something for memory while it was starting. */
  oom?: boolean;
}

/** The cause, without its command (chrome.ts knows the lines). */
export function troubleFrom(e: Ended): BrowserTrouble {
  const detail = tellingLine(e.log);
  const said = detail ? { detail } : {};
  if (/No usable sandbox!/.test(e.log)) return { why: "sandbox" };
  if (/error while loading shared libraries/.test(e.log)) return { why: "libraries", ...said };
  if (/No space left on device|ENOSPC/.test(e.log) || (e.free !== undefined && e.free < LOW_DISK)) return { why: "disk", ...said };
  if (/ProcessSingleton|profile appears to be in use/i.test(e.log)) return { why: "profile", ...said };
  if (e.signal === "SIGKILL" && e.oom) return { why: "memory" };
  return { why: "unknown", detail: detail ?? (e.signal ? `it was ended by ${e.signal}` : `it exited with ${e.code}`) };
}
