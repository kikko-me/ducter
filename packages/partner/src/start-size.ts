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
const RATIO_MAX = 3;
/** The least a start is given, whatever the limit: the window's last lines and what holds. */
export const START_MIN = 6_000;
/** A session cut within this many turns of being made gained nothing by it. */
export const SOON = 3;

/** What the harness said the context holds against what we thought went in. Undefined: nothing to learn. */
export function ratioOf(reported: number, estimated: number): number | undefined {
  if (!(reported > 0) || estimated < START_MIN) return undefined;
  return Math.min(RATIO_MAX, Math.max(RATIO_MIN, reported / estimated));
}

/**
 * The start's room, in our own estimate. Of what the limit leaves after the tools and the persona,
 * half is what the session begins with and half is for the turns to come.
 */
export function startRoom(o: { cutAt: number; window: number; base: number; ratio: number; shrink?: number }): number {
  const left = Math.min(o.cutAt, o.window) - o.base * o.ratio;
  return Math.max(START_MIN, Math.round((left / 2 / o.ratio) * (o.shrink ?? 1)));
}

export interface StartParts {
  window: number;
  /** After the window: the person's own words. */
  words: number;
  ledger: number;
  earlier: number;
}

/**
 * The parts' shares, in the order they give way: the oldest digests first (they take what is left),
 * then what was decided and may still be open, then the person's older words, last the newest lines.
 * What a part leaves goes to the next. `must`: what holds now and is shown whatever it takes.
 */
export function shares(room: number, o: { windowMax: number; wordsMax: number; earlierMax: number }) {
  const window = Math.min(o.windowMax, Math.round(room * 0.4));
  return {
    window,
    rest(windowUsed: number, must: number): Omit<StartParts, "window"> {
      let left = Math.max(0, room - windowUsed - must);
      const words = Math.min(o.wordsMax, Math.round(left * 0.45));
      left -= words;
      const ledger = Math.round(left * 0.4);
      left -= ledger;
      return { words, ledger: must + ledger, earlier: Math.min(o.earlierMax, left) };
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
 * ahead (the start's real size is known by then, so the next comes out right) and the second makes the
 * start half as large. After that it is left to its harness's own compaction until a turn ends under
 * the limit (`turnEnded`): cutting again would change nothing.
 */
export function mayCut(s: CutState): { cut: boolean; next: CutState; shrink: number; line?: string } {
  const after = `it was over its limit ${s.turns === 1 ? "one turn" : `${s.turns} turns`} after it began`;
  if (s.soon >= 2) return { cut: false, next: { ...s, soon: 3 }, shrink: 1, ...(s.soon === 2 ? { line: `the conversation's session is left as it is: ${after}, however small it was made; what it reads each turn is what is large` } : {}) };
  if (s.turns >= SOON) return { cut: true, next: { turns: 0, soon: 0 }, shrink: 1 };
  if (s.soon === 0) return { cut: true, next: { turns: 0, soon: 1 }, shrink: 1, line: `the conversation's session begins again, smaller: ${after}, and its real size is known now` };
  return { cut: true, next: { turns: 0, soon: 2 }, shrink: 0.5, line: `the conversation's session begins again with half as much: ${after}, twice in a row` };
}

/** A turn of the session ended: `over` its limit or not. One that lasts under it is no loop any more. */
export const turnEnded = (s: CutState, over: boolean): CutState => ({ turns: s.turns + 1, soon: !over && s.turns + 1 >= SOON ? 0 : s.soon });

export { estTokens };
