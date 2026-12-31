// D1288: how large the land is shown and how many columns it has, chosen from what stands on it: few things, few columns and
// large ones, each with its name under it. Chosen when Tasks opens; while somebody looks nothing already standing is moved to
// make things fit: a new one takes the first open spot, or stands beneath. Pure, as scene.ts is.
import type { LandPlace, LandSeat, LandView } from "@ducter/protocol";
import type { Geo } from "./pack.ts";

export const placeKey = (p: { kind: string; id: string }) => `${p.kind}:${p.id}`;
export const onGround = (p: LandPlace, s: LandSeat) => s.at[0] === p.at[0] && s.at[1] >= p.at[1] && s.at[1] < p.at[1] + p.rows;

/** Up to so many things every one has its name on the land, however long that makes it. */
export const NAMED = 20;
/** px of a unit: the least at which a name has room under its thing; from where its line has it too; the most. */
const LEAST = 38, LINED = 50, MOST = 62;
/** What the partner, its card and what is done today take at the lower edge, in px. */
export const ASK_H = 250, REST_H = 116;

export interface Plan {
  S: number;
  cols: 1 | 2;
  /** Spots in a row: with the landmark in a place's first. */
  per: 3 | 4;
  /** px: from a row to the next in a place; under a foot, for the words. */
  pitch: number;
  words: number;
  /** A thing's line stands under its name. */
  line: boolean;
  /** px of the first foot. */
  first: number;
  /** Who stands in which spot of a place, "" an open one; "~" is the meadow, three to a row. */
  slots: Record<string, string[]>;
  /** The places and "~0", "~1"… for the meadow's rows, from the top, and the column of each. */
  order: { k: string; c: 0 | 1 }[];
  /** The most rows a place has had while somebody looks. */
  rows: Record<string, number>;
}
export interface Block { k: string; c: 0 | 1; /** px of its first foot. */ y: number; rows: number; /** px where it ends. */ end: number }

export interface PlanIn {
  land: LandView;
  geo: Geo;
  w: number;
  h: number;
  narrow: boolean;
  /** px of a unit on a narrow page. */
  unit: number;
  text: number;
  asks: boolean;
  cause: boolean;
}
/** px of the largest unit what stands at the lower edge is drawn with. */
export const low = (S: number) => Math.min(S, 42);

/** Where each piece of ground begins and ends, and the end of each column. */
export function blocks(p: Plan, narrow: boolean): { list: Block[]; end: [number, number] } {
  const up = (k: string) => (k[0] === "~" ? 1.9 : 2.1) * p.S, down = (k: string) => (k[0] === "~" ? p.words + 0.15 * p.S + 6 : Math.max(1.4 * p.S, p.words + 0.2 * p.S + 6));
  const end: [number, number] = [0, 0], list: Block[] = [];
  const top = p.first - 2.1 * p.S;
  end[0] = end[1] = top;
  for (const { k, c } of p.order) {
    const rows = p.rows[k] ?? 1, y = end[c] + up(k);
    end[c] = y + (rows - 1) * p.pitch + down(k) + (narrow ? 4 : 0);
    list.push({ k, c, y, rows, end: end[c] });
  }
  return { list, end };
}
const rowsOf = (n: number, per: number) => Math.max(1, Math.ceil((n + 1) / per));

export function plan(i: PlanIn, was?: Plan): Plan | undefined {
  const { land, w, h, narrow, text } = i;
  const places = land.places.filter((p) => land.seats.some((s) => onGround(p, s)));
  // Under the landmark comes last, as the home fills a row.
  const turn = (s: LandSeat) => s.at[1] * 100 + (s.i || 50);
  const of = (l: LandSeat[]) => l.sort((a, b) => turn(a) - turn(b)).map((s) => s.id);
  const stand: Record<string, string[]> = { "~": of(land.seats.filter((s) => !places.some((p) => onGround(p, s))).sort((a, b) => a.at[0] - b.at[0])) };
  for (const p of places) stand[placeKey(p)] = of(land.seats.filter((s) => onGround(p, s)));
  const n = land.seats.length, lone = n === 1 && !places.length;

  const lay = (S: number, cols: 1 | 2, from?: Plan, line = from?.line ?? (!narrow && S >= LINED)): Plan => {
    const per = narrow ? 3 : 4, words = (line ? 56 : 40) * Math.max(1, text);
    const slots: Plan["slots"] = {}, rows: Plan["rows"] = {};
    for (const k in stand) {
      const here = new Set(stand[k]), kept = (from?.slots[k] ?? []).map((id) => (here.delete(id) ? id : ""));
      for (const id of here) ((at) => (at < 0 ? kept.push(id) : (kept[at] = id)))(kept.indexOf(""));
      while (!from && kept.length && !kept.at(-1)) kept.pop();
      slots[k] = kept;
      if (k !== "~") rows[k] = Math.max(rowsOf(kept.length, per), from?.rows[k] ?? 0);
    }
    // A place that emptied while somebody looks leaves its ground bare; nothing under it moves up.
    for (const { k } of from?.order ?? []) if (k[0] !== "~") rows[k] ??= from!.rows[k] ?? 1;
    const p: Plan = { S, cols, per, line, words, pitch: 2 * S + words + 4, first: from?.first ?? (narrow ? 158 + Math.max(0, text - 1) * 80 + S / 2 : 88 * Math.max(1, text) + 2.3 * S), slots, rows, order: [...(from?.order ?? [])] };
    const known = new Set(p.order.map((x) => x.k));
    const more = [...places.map(placeKey), ...Array.from({ length: Math.ceil(slots["~"]!.length / 3) }, (_, r) => `~${r}`)].filter((k) => !known.has(k));
    const lower = [(land.garden.length ? 3.7 * low(S) : 0) + (i.cause ? 4 * low(S) : 0), i.asks ? ASK_H : REST_H];
    for (const k of more) {
      const e = blocks(p, narrow).end;
      p.order.push({ k, c: cols === 2 && e[1] + lower[1]! < e[0] + lower[0]! ? 1 : 0 });
    }
    return p;
  };
  const tall = (p: Plan) => {
    const e = blocks(p, narrow).end, l = (land.garden.length ? 3.7 * low(p.S) : 0) + (i.cause ? 4 * low(p.S) : 0), r = i.asks ? ASK_H : REST_H;
    return p.cols === 2 ? Math.max(e[0] + l, e[1] + r) : e[0] + Math.max(l, r);
  };

  if (was) return lay(was.S, was.cols, was);
  if (narrow) {
    if (n > NAMED) return undefined;
    // One thing by itself stands in the middle of the page, large.
    const p = lone && !i.asks ? lay(Math.min(56, w / 7), 1, undefined, true) : lay(i.unit, 1);
    if (n <= 3) p.first = Math.max(p.first, (h - (i.asks ? ASK_H + 40 : 0) - (blocks(p, narrow).end[0] - p.first)) * (lone ? 0.55 : 0.4));
    return p;
  }
  const most = n <= 1 ? 84 : n <= 3 ? 72 : MOST;
  const wide = { 1: Math.min(most, (w - 24) / 12.6), 2: Math.min(most, w / 27.4) } as const;
  let best: Plan | undefined;
  for (const cols of [1, 2] as const)
    for (let S = wide[cols]; S >= LEAST && S > (best?.S ?? 0); S -= 1) {
      const p = lay(S, cols);
      if (tall(p) <= h && ((best = p), true)) break;
    }
  if (!best) {
    if (n > NAMED) return undefined;
    best = wide[2] >= LEAST ? lay(LEAST + Math.min(4, wide[2] - LEAST), 2) : lay(Math.min(LEAST + 6, wide[1]), 1);
  } else {
    if (!best.line) ((p) => tall(p) <= h && (best = p))(lay(best.S, best.cols, undefined, true)); // the lines have room too
    // Room to spare is shared: not everything along the top.
    const spare = h - tall(best);
    best.first += Math.min(spare * (n <= 3 ? 0.5 : 0.3), Math.max(0, 7 * best.S - best.first));
  }
  return best;
}
/** Whether what is there now still fits what was chosen before: then it is shown as it was. */
export const holds = (p: Plan, i: PlanIn): boolean => ((e) => (p.cols === 2 ? Math.max(...e) : e[0]) + (i.asks ? ASK_H : REST_H) <= i.h)(blocks(p, i.narrow).end);
