// D804: how long a session's opening readbacks may take. An agent that is loading a long
// session (resuming it) answers its first control requests late: 2026-12-02, task 8dnq589f's
// Claude Code on a worker Mac didn't answer get_settings within OAR's fixed 30 s, seven times, on
// a session whose transcript was 68 MB. The wait is a guard against an agent that is truly stuck,
// not a measure of how fast it should be, so an open that loads history waits longer.
import { slowStartWords } from "@ducter/protocol/src/start-again.ts";

/**
 * A fresh open keeps the runtime's own wait (OAR: 30 s per readback). A resume waits this long per
 * readback, and so does the new session that carries on after a resume that took too long.
 */
export const RESUME_OPEN_MS = 180_000;

/**
 * The open ran past its wait: OAR's own words ("claude did not answer get_settings within 30000 ms, so
 * effort high cannot be confirmed"), from the one table of them (D1247, protocol/src/start-again.ts), or a
 * computer that didn't answer the start. A machine message read by code, never the person's words.
 */
export function slowOpen(message: string): boolean {
  return slowStartWords(message) || /\bdidn't answer start in \d+ s\b/.test(message);
}

/** How long a worker's start may take before the home gives up on it: every readback at its wait, and room to launch. */
export function remoteStartMs(openWaitMs: number | undefined): number {
  return Math.max(5 * 60_000, 4 * (openWaitMs ?? 0) + 60_000);
}

/**
 * How long a start on a worker may take before that computer gives it up itself: the home's own
 * wait (remoteStartMs) less a margin, so the home hears "took too long" (a slow open, D804's new
 * session) rather than "didn't answer", and the worker isn't left opening a session no one awaits.
 * 2026-12-10/11 (hel's Log, task 732hkw6y): a Codex resume on the M3 Mac ran past the home's 5 min
 * three times, 15 min apart, each thrown away and started again (research/317).
 */
export function startDeadlineMs(spec: { openWaitMs?: number }): number {
  return remoteStartMs(spec.openWaitMs) - 20_000;
}

/**
 * The start, or a slow open past `ms`: its error reads as OAR's own slow readback (slowOpen), so
 * the runner's ladder treats it the same. A start that lands after is handed to `late`.
 */
export function startBefore<T>(start: Promise<T>, ms: number, who: string, late: (s: T) => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gaveUp = false;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      gaveUp = true;
      reject(new Error(`${who} did not answer open within ${ms} ms`));
    }, ms);
    (timer as { unref?: () => void }).unref?.();
  });
  start.then(
    (s) => {
      if (gaveUp) late(s);
    },
    () => {},
  );
  return Promise.race([start, deadline]).finally(() => clearTimeout(timer));
}
