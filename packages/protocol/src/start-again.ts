// D1247 (#980): an agent that didn't start in time, as its own kind of failure, and what is done about
// it: the same start again, at once. Measured with the 0.1.350 image: DSH is 44,000 small files; at 30
// disk reads a second its first start was killed at OAR's 60 s, and an immediate second one was ready in
// 23 s, because the page cache keeps what the first one read. Another agent on the same disk is as slow.
//
// The one place that tells it apart. Never taken for it: a missing or wrong binary, a refused sign-in, a
// process that ended by itself, a computer that didn't answer (the start may be running there), and a
// turn that began and went silent.
import { isUnanswered } from "./internal.ts";

/** The error's `code`, which crosses a link as it is (saidError, heardError). */
export const SLOW_START = "slow_start";

/**
 * OAR (0.161.0) says most of these only as a sentence. `head` is the fixed start of its message (what follows
 * may be the agent's own stderr, which is never read); `from` is where it is written, and `text` the words as
 * they stand in that file: the test holds each to the installed OAR, so a bump that changes one fails.
 */
export const SLOW_START_HEADS: readonly { from: string; text: string; head: RegExp }[] = [
  { from: "runtimes/dsh/control.js", text: "`DSH did not load the OAR bridge within ${String(DSH_READY_TIMEOUT_MS)} ms: ", head: /^DSH did not load the OAR bridge within \d+ ms\b/ },
  { from: "runtimes/dsh/control.js", text: "`DSH did not answer ${method} within ${String(timeoutMs)} ms: ", head: /^DSH did not answer \S+ within \d+ ms\b/ },
  { from: "runtimes/claude/open-deadline.js", text: "`claude did not answer ${waiting.method} within ${String(this.limits.readbackMs)} ms`", head: /^claude did not answer \S+ within \d+ ms\b/ },
  { from: "runtimes/pi/rpc/control.js", text: "`Pi RPC ${waiter.command} did not reply within ${formatDuration(limits.requestMs)}: ", head: /^Pi RPC \S+ did not reply within \d/ },
  { from: "runtimes/cursor/subprocess/channel.js", text: "`cursor's SDK child process did not load ${sdkModule} within ${String(READY_TIMEOUT_MS / 1000)} s`", head: /^(?:cursor could not load \S+ in its child process: )?cursor's SDK child process did not load \S+ within [\d.]+ s\b/ },
  { from: "runtimes/kimi/kap-protocol.js", text: "`Kimi KAP server did not become ready within ${String(timeoutMs)} ms`", head: /^Kimi KAP server did not become ready within \d+ ms\b/ },
  { from: "runtimes/kimi/kap-socket.js", text: "`Kimi KAP WebSocket did not connect within ${String(timeoutMs)} ms`", head: /^Kimi KAP WebSocket did not connect within \d+ ms\b/ },
  { from: "runtimes/kimi/kap-socket.js", text: "`Kimi KAP WebSocket command timed out after ${String(commandTimeoutMs)} ms`", head: /^Kimi KAP WebSocket command timed out after \d+ ms\b/ },
  { from: "runtimes/kimi/kap-open.js", text: '"Timed out waiting for initial Kimi KAP agent snapshot"', head: /^Timed out waiting for initial Kimi KAP / },
  // These two carry structure as well (below); the words are for a computer whose Ducter is older than this.
  { from: "shared/acp/errors.js", text: "`ACP request ${method} timed out after ${timeoutMs}ms`", head: /^ACP request \S+ timed out after \d+ms\b/ },
  { from: "shared/executable/diagnostics.js", text: "`timeout after ${String(diagnostics.timeoutMs)} ms`", head: /^[^\n]*?: exit code (?:unavailable|-?\d+); signal \w+; timeout after \d+ ms\b/ },
];

/** Ducter's own limit on a whole start on another computer (runner/src/open-wait.ts startBefore). */
const OWN_HEAD = /^\S+ did not answer open within \d+ ms\b/;

/** A message alone: its head, whatever follows. */
export function slowStartWords(message: string): boolean {
  const m = message.replace(/^(?:Error: )+/, "");
  return OWN_HEAD.test(m) || SLOW_START_HEADS.some((h) => h.head.test(m));
}

/** The error of a start that ran out of time, by what it carries first: its code, OAR's AcpError kind, a command's own timeout; then OAR's fixed words. */
export function isSlowStart(err: unknown): boolean {
  if (isUnanswered(err)) return false;
  for (let e = err as any, i = 0; e && typeof e === "object" && i < 5; e = e.cause, i++) {
    if (e.code === SLOW_START) return true;
    if (e.name === "AcpError" && typeof e.kind === "string") {
      if (e.kind === "timeout") return true;
      return false; // it says itself that it was something else
    }
    if (typeof e.timeoutMs === "number") return true; // OAR's process diagnostics, there only when the wait ran out
    if (typeof e.message === "string" && slowStartWords(e.message)) return true;
  }
  return false;
}

/** The same failure, marked, with its words kept: what a start throws. Any other error as it is. */
export function markSlowStart(err: unknown): unknown {
  if (isMarkedSlow(err) || !isSlowStart(err)) return err;
  return Object.assign(new Error(String((err as Error).message ?? err), { cause: err }), { code: SLOW_START });
}
/** Marked as it opened. Asked of an error that may come from a turn, whose words can be the same ("Pi RPC prompt did not reply"). */
export const isMarkedSlow = (err: unknown): boolean => (err as { code?: unknown } | undefined)?.code === SLOW_START;

/** Three starts in all: the second was ready in 23 s where the first was killed at 60 s; the third is for a disk slower still. */
export const START_TRIES = 3;
/** The same start isn't begun again once this long went into it: an agent whose own wait is minutes (a long session read back, D804) isn't waited for twice. */
export const START_AGAIN_WITHIN_MS = 150_000;

/** The starts one opening has, whatever ways it takes: a resume, its record as a session, a new session. */
export interface Opening {
  left: number;
  /** How long the ones so far took, in ms. */
  spent: number;
  /** Somebody was told that it is started again. */
  said?: boolean;
  /** Not wanted any more as the last one failed: no other way of opening it is tried either. */
  over?: boolean;
}
export const anOpening = (): Opening => ({ left: START_TRIES, spent: 0 });

/** The wait a slow start's own words name, in ms: at least that long went by. */
export function namedWaitMs(message: string): number {
  const m = /\b(?:within|after) ([\d.]+) ?(ms|s|m|min|seconds?|minutes?)\b/.exec(message);
  if (!m) return 0;
  return Number(m[1]) * (m[2] === "ms" ? 1 : m[2]!.startsWith("s") ? 1000 : 60_000);
}

/** Nobody wants the start any more (closing, another agent chosen), and whoever waited was let go at once (`leave`). */
export class StartLeftError extends Error {
  readonly startLeft = true;
  constructor() {
    super("the start was given up: it is no longer wanted");
  }
}
export const isStartLeft = (err: unknown): boolean => (err as { startLeft?: unknown } | undefined)?.startLeft === true;

export interface SlowTry {
  try: number;
  /** The most there will be. */
  of: number;
  /** How long this one took. */
  ms: number;
  again: boolean;
}

/**
 * One start, begun again at once when it ran out of time. `start` opens and sends nothing, so nothing is said
 * twice; the one before has been killed by whoever ran it before its error came. The first is always begun; no
 * other is once it isn't `wanted`, and the one under way then ends as any start does. With `leave` whoever waits is
 * let go at once instead, and a session that opens after that goes there, to be closed.
 */
export async function startAgain<T>(
  start: () => Promise<T>,
  o: { opening?: Opening; /** Starts left for what follows it. */ keep?: number; now?: () => number; wanted: () => boolean; slow?: (t: SlowTry) => void; leave?: (late: T) => void; pollMs?: number },
): Promise<T> {
  const now = o.now ?? (() => performance.now());
  const b = o.opening ?? anOpening();
  for (let first = true; ; first = false) {
    const from = now();
    const n = START_TRIES - --b.left;
    try {
      return await (first || !o.leave ? start() : unlessLeft(start(), o.wanted, o.leave, o.pollMs));
    } catch (err) {
      const slow = isSlowStart(err);
      const ms = Math.max(now() - from, slow ? namedWaitMs(String((err as Error)?.message ?? "")) : 0);
      b.spent += ms;
      if (!slow) throw err;
      const wanted = o.wanted();
      const again = wanted && b.left > (o.keep ?? 0) && b.spent < START_AGAIN_WITHIN_MS;
      o.slow?.({ try: n, of: Math.max(n, START_TRIES), ms: Math.round(ms), again });
      if (again) continue;
      throw !wanted && o.leave ? new StartLeftError() : markSlowStart(err);
    }
  }
}

function unlessLeft<T>(opening: Promise<T>, wanted: () => boolean, leave: (late: T) => void, pollMs = 50): Promise<T> {
  let timer: ReturnType<typeof setInterval> | undefined;
  const left = new Promise<never>((_, no) => {
    timer = setInterval(() => {
      if (wanted()) return;
      clearInterval(timer);
      opening.then(leave).catch(() => {});
      no(new StartLeftError());
    }, pollMs);
  });
  return Promise.race([opening, left]).finally(() => clearInterval(timer));
}

/** One line for the home's log: which agent, which try, how long, and what the computer was short of. No path, no words of anyone's. */
export function slowStartLine(agent: string, t: SlowTry, pressure?: string): string {
  return `${agent} didn't start in time: ${Math.round(t.ms / 1000)} s, try ${t.try} of ${t.of}${t.again ? ", starting it again" : ", not started again"}${pressure ? ` (${pressure})` : ""}`;
}
