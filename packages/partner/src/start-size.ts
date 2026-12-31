// D1262: how much a rebuilt session of the partner's begins with, and when it may be cut again.
//
// Principle 4 re-cuts a session past a limit onto a start made from the Log. Every part of that start
// had a limit of its own (D733, D1024) or none (the ledger), and nobody added them up: on a home of
// seven weeks the start itself came out over the limit, so each turn threw the session away and sent
// 167,000 new tokens (414 of 419 re-cuts came after one turn). One room for all of it, and a session
// that would be cut again at once is never cut the same way twice.
import { estTokens } from "./spine/digest.ts";

/**
 * How many of a model's own tokens one of `estTokens`' is, before that model has said. Measured on
 * whole starts: about 1.2 on Codex, 1.5 to 1.6 on Opus and Haiku of 2026 (D1262).
 */
export const RATIO_FIRST = 1.5;
const RATIO_MIN = 0.8;
const RATIO_MAX = 2.5;
/** The least a start is given, whatever the limit: the window's last lines and what holds. */
export const START_MIN = 6_000;
/** A session cut within this many turns of being made gained nothing by it. */
export const SOON = 6;
/** And one left as it is after two such cuts is tried again this many turns on. */
export const LEFT_ALONE = 12;

/** Tool output longer than this may have been cut by the agent before its model read it: nothing is learned from that turn. */
export const CLIPPED_CHARS = 10_000;

/**
 * What a model has said lately, newest last, with one more. Only from a turn whose every part we know the
 * size of: nothing cut by the agent, nothing summed up by it.
 */
export function learned(had: readonly number[] | undefined, reported: number, estimated: number): number[] {
  if (!(reported > 0) || estimated < START_MIN) return [...(had ?? [])];
  return [...(had ?? []), Math.min(RATIO_MAX, Math.max(RATIO_MIN, reported / estimated))].slice(-5);
}
/** The middle of what it said, with our first guess counted twice at the start: one odd turn moves nothing. */
export function ratioNow(had: readonly number[] | undefined): number {
  const all = [...(had ?? [])];
  if (all.length < 5) all.push(...[RATIO_FIRST, RATIO_FIRST].slice(0, 5 - all.length));
  all.sort((x, y) => x - y);
  return all.length % 2 ? all[(all.length - 1) / 2]! : (all[all.length / 2 - 1]! + all[all.length / 2]!) / 2;
}

/**
 * The start's room, in our own estimate. Of what the limit leaves after the tools and the persona,
 * half is what the session begins with and half is for the turns to come.
 */
export function startRoom(o: { cutAt: number; window: number; base: number; ratio: number; shrink?: number }): number {
  const left = Math.min(o.cutAt, o.window) - o.base * o.ratio;
  return Math.max(START_MIN, Math.round((left / 2 / o.ratio) * (o.shrink ?? 1)));
}

/** What the turns after a start are given before the next cut: about fifteen ordinary ones (3,600 tokens each on a busy home). */
export const TURNS_ROOM = 55_000;
/** Never past this much of the window: what is left is for the turn that goes over, before the agent sums the session up itself. */
export const WINDOW_SHARE = 0.8;
/** Nor past this many, the most at which their rules were seen to be kept (D1269; what lifting it needs is in todo.md). */
export const MEASURED_TO = 140_000;
/**
 * D1269: when a session is cut. Principle 2's budget (`floor`) is for a home whose start is small; one whose
 * start is most of that got four turns out of each. So the turns have room of their own after the start,
 * within the window and what was measured: those win over both. What the person set themselves is always what holds.
 */
export function cutLimit(o: { set?: number; floor: number; window: number; start: number }): number {
  return o.set ?? Math.round(Math.min(o.window * WINDOW_SHARE, MEASURED_TO, Math.max(o.floor, o.start + TURNS_ROOM)));
}

/**
 * The parts' shares. `always` and `fixed` are never left out, whatever they take: the person's own words, what holds
 * now, the tasks under way. Of what they leave, the window comes first (never under `WINDOW_MIN`), then items
 * nothing shows to be over, and the digests of older parts take the rest: they are the first to give way.
 */
export const WINDOW_MIN = 6_000;
export function shares(room: number, o: { earlierMax: number; always: number }) {
  return {
    window: Math.max(WINDOW_MIN, Math.round((room - o.always) * 0.4)),
    rest(windowUsed: number, fixed: number): { ledger: number; earlier: number } {
      const left = Math.max(0, room - windowUsed - fixed);
      const ledger = Math.round(left * 0.5);
      return { ledger, earlier: Math.min(o.earlierMax, left - ledger) };
    },
  };
}

/** The guard's own state, kept with the session's. */
export interface CutState {
  /** Turns since this session was made from the Log. */
  turns: number;
  /** Re-cuts in a row that came too soon. */
  soon: number;
}

/**
 * A session over its limit: cut it, or leave it. Within `SOON` turns of being made, the first cut goes
 * ahead with a quarter less, and the second makes the start half as large. After that it is left to its harness's own compaction until a turn ends under
 * the limit (`turnEnded`), or for a dozen turns: cutting again at once would change nothing.
 */
export function mayCut(s: CutState): { cut: boolean; next: CutState; shrink: number; line?: string } {
  const after = `it was over its limit ${s.turns === 1 ? "one turn" : `${s.turns} turns`} after it began`;
  // Left alone, but not for good: its agent may never sum it up (a window far over the limit).
  if (s.soon >= 2 && s.turns >= LEFT_ALONE) return { cut: true, next: { turns: 0, soon: 1 }, shrink: 0.5 };
  if (s.soon >= 2) return { cut: false, next: { ...s, soon: 3 }, shrink: 1, ...(s.soon === 2 ? { line: `the conversation's session is left as it is: ${after}, however small it was made; what it reads each turn is what is large` } : {}) };
  if (s.turns >= SOON) return { cut: true, next: { turns: 0, soon: 0 }, shrink: 1 };
  if (s.soon === 0) return { cut: true, next: { turns: 0, soon: 1 }, shrink: 0.75, line: `the conversation's session begins again, smaller: ${after}` };
  return { cut: true, next: { turns: 0, soon: 2 }, shrink: 0.5, line: `the conversation's session begins again with half as much: ${after}, twice in a row` };
}

/** A turn of the session ended: `over` its limit or not. One that lasts under it is no loop any more. */
export const turnEnded = (s: CutState, over: boolean): CutState => ({ turns: s.turns + 1, soon: !over && s.turns + 1 >= SOON ? 0 : s.soon });

export { estTokens };
