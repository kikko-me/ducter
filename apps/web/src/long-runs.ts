// D1285: a very long file among others shows its start. Where a long block was taken out and another put
// in its place, both starts show, so the new text is never behind a button after hundreds of old lines.
import type { PatchLine } from "@ducter/protocol";

/** A file longer than this shows its start only: this many rows, then the rest when asked for. */
export const LONG = 300, START = 120;
/** Of one block in such a file: so many removed lines, so many added ones. */
const DEL = 40, ADD = 80;

/** Rows left out of one block, from `from` up to `to`; `run` is where the block starts. */
export interface Cut { run: number; from: number; to: number; k: "add" | "del" }

/** What is left out of a file's long blocks; `more`: rows asked for since, by where their block starts. */
export function longRuns(rows: readonly PatchLine[], more: Readonly<Record<number, number>> = {}): Cut[] {
  // One side only: its lines go on from the start, there is nothing they would hide.
  if (rows.length <= LONG || !rows.some((r) => r.k === "add") || !rows.some((r) => r.k === "del")) return [];
  const out: Cut[] = [];
  for (let i = 0; i < rows.length; ) {
    const k = rows[i]!.k;
    let e = i + 1;
    while (e < rows.length && rows[e]!.k === k) e++;
    if (k === "add" || k === "del") {
      const from = i + (k === "add" ? ADD : DEL) + (more[i] ?? 0);
      if (e - from > 5) out.push({ run: i, from, to: e, k });
    }
    i = e;
  }
  return out;
}

/** The first `n` rows still shown end before this one; a cut right after them is counted in, with its words. */
export function endOf(rows: number, cuts: readonly Cut[], n: number): number {
  let at = 0;
  for (const c of cuts) {
    if (at + n < c.from) return at + n;
    n -= c.from - at;
    at = c.to;
  }
  return Math.min(rows, at + n);
}
