// Why a Chrome of Ducter's didn't start (D1230). A server, 2026-12: a home first run as root moved to
// a normal user, whose Chrome the system stopped at once ("No usable sandbox!"). It died by a signal, nobody
// read its log, and for five weeks every browser task heard "didn't open its DevTools port in time" and set
// itself another try. The cause is judged by how the process ended, what Chrome wrote and what the system
// says; what none of them names is "unknown", with Chrome's own last telling line, never a guess. A trouble
// belongs to the launch that met it; only one a bare start meets too is the computer's (can-start.ts).
import { existsSync, readFileSync, statfsSync } from "node:fs";
import { dirname } from "node:path";
import type { AbilityReason } from "@ducter/protocol";

/**
 * sandbox: the system stops Chrome's sandbox for this user. libraries / image: a system library is missing.
 * disk: the folder's own disk is out of room. memory: the system killed it for memory. profile: a program
 * that runs here holds this profile. unknown: Chrome ended by itself, `detail` its words.
 */
export type TroubleWhy = "sandbox" | "libraries" | "image" | "disk" | "memory" | "profile" | "unknown";

export interface BrowserTrouble {
  why: TroubleWhy;
  /** The one line that mends it, when Ducter knows it: the person's alone, never in an error or in what an agent hears. */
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

/** The cause in one sentence for a model or a log. A line to run is only said to be there. */
export const troubleLine = (t: BrowserTrouble): string => `Ducter's browser can't start here: ${SAYS[t.why]}${t.detail ? ` (Chrome said: ${t.detail})` : ""}${t.command ? ". The person can mend it with one line, which its card in Your devices shows them" : ""}`;
/** What a task's start is refused with when it met one (runner/browser.ts puts its own words before it). */
export const START_REFUSED = /Ducter's browser can't start here: /;

const CODE = "browser:";
/** Chrome didn't start, and why. `code` and `trouble` cross a worker's socket with the words (saidError). */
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
  if (!Object.hasOwn(SAYS, why)) return undefined;
  const t = (err as { trouble?: { detail?: unknown; command?: unknown } }).trouble;
  const said = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 2000) : undefined);
  const detail = said(t?.detail);
  const command = said(t?.command);
  return { why: why as TroubleWhy, ...(detail ? { detail } : {}), ...(command ? { command } : {}) };
}

/** 上网's reason on the computer's card. */
export const reasonOf = (t: BrowserTrouble): AbilityReason =>
  t.why === "sandbox" && t.command ? "browser_sandbox" : t.why === "libraries" && t.command ? "browser_deps" : t.why === "image" ? "browser_image" : t.why === "disk" ? "browser_disk" : t.why === "memory" ? "browser_memory" : "browser_start";
const LASTING_REASONS: ReadonlySet<string> = new Set(["browser_sandbox", "browser_deps", "browser_image", "browser_disk", "browser_memory", "browser_start"] satisfies AbilityReason[]);
/** The same as a card reads it: the line, or Chrome's own words (with a line of its own beside them, when one helps). */
export function saidOn(t: BrowserTrouble): { reason: AbilityReason; detail: string; line?: string } {
  const reason = reasonOf(t);
  if (t.command && LINES.has(reason)) return { reason, detail: t.command };
  return { reason, detail: t.detail ?? troubleLine(t), ...(t.command ? { line: t.command } : {}) };
}
/** The reasons whose detail is the line to run. */
export const LINES: ReadonlySet<string> = new Set(["browser_sandbox", "browser_deps", "browser_image"] satisfies AbilityReason[]);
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
/** Out of room, whatever Chrome said: it can't even write its own folder. */
const NO_ROOM = 4 * 1024 * 1024;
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
  /** A program that runs here has the profile open (chrome.ts heldHere). */
  held?: boolean;
}

/** The cause, without its command (chrome.ts knows the lines). */
export function troubleFrom(e: Ended): BrowserTrouble {
  const detail = tellingLine(e.log);
  const said = detail ? { detail } : {};
  if (/No usable sandbox!/.test(e.log)) return { why: "sandbox" };
  if (/error while loading shared libraries/.test(e.log)) return { why: "libraries", ...said };
  if (e.held && /ProcessSingleton|profile appears to be in use/i.test(e.log)) return { why: "profile", ...said };
  // "No space left" is also what a full inotify table or /dev/shm says: only the folder's own room names the disk.
  if (e.free !== undefined && (e.free < NO_ROOM || (e.free < LOW_DISK && /No space left on device|ENOSPC/.test(e.log)))) return { why: "disk", ...said };
  if (e.signal === "SIGKILL" && e.oom) return { why: "memory" };
  return { why: "unknown", detail: detail ?? (e.signal ? `it was ended by ${e.signal}` : `it exited with ${e.code}`) };
}
