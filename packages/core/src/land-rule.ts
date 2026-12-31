// D1288: which spot each thing has on the land. A small table, kept; it is never worked out again from what is on hand, so
// looking again, a restart or another device changes nothing. No clock, no chance, nothing of how it is drawn.
//
// Three columns of rows. A row is a strip of ground with room for a landmark and three things, or for four things.
// 1. A place is one piece: rows under each other in one column, its landmark in the first. It holds room for as many as it
//    has had at once in the last seven mornings, and two more.
// 2. During a day nothing that stands ever moves. A new thing takes its place's first free seat; a full place takes the row
//    beneath if that is open. No room at all: it stands in the meadow, as things without a place do, and a place's first
//    one, until the next morning.
// 3. Morning, the first opening of a new day: a place with two or more things in the meadow is founded; what stood away walks
//    home, from another place's ground too; at most two places without room are given some, by moving the place or what is beneath it, whichever is less.
// 4. Ground is only for what stands on it. A place with nothing left keeps its spot for 14 mornings, undrawn.
// 5. What is done goes, once, to the garden: nine spots, the first open one, else where the oldest stood. Cleared in the morning.
// 6. A group is a place from its first thing on: somebody made it. An Auto that holds nothing stands on the slope and takes no row. One that holds work is a place from its first piece on, eight to a row.
export const NOPLACE = "~";
/** The place an Auto on the slope has. */
export const SLOPE = "auto";
export const GARDEN = 9;
const KEEP = 14, WEEK = 7, SPARE = 2, MOVES = 2, COLS = 3, SCREEN = 7;
/** Ground that is something else: the river's bend, the garden, the question. */
const taken = (c: number, r: number) => (c === 0 && r > 3 && r < 7) || (c === 1 && r === 6) || (c === 2 && r > 4 && r < 8);
const isAuto = (p: string) => p.startsWith("auto:");
/** A place with one thing on it already: any other needs two. */
const atOnce = (p: string) => isAuto(p) || p.startsWith("group:");
/** A row's seats in the order they are filled: under the landmark comes last. */
const inRow = (p: string, n: number) => (isAuto(p) ? [0, 1, 2, 3, 4, 5, 6, 7] : n ? [1, 2, 3, 0] : [1, 2, 3]);
const room = (p: string, h: number) => (isAuto(p) ? 8 * h : 4 * h - 1);
const rowsFor = (p: string, n: number) => Math.max(1, Math.ceil(isAuto(p) ? n / 8 : (n + 1) / 4));

interface Place {
  c: number;
  r: number;
  /** Rows it holds. */
  h: number;
  /** When it was founded, among all of them. */
  n: number;
  /** The most at once on each of the last mornings, and today. */
  peaks: number[];
  top: number;
  /** The morning it was first found empty. */
  empty: number | null;
}
interface Seat {
  id: string;
  p: string;
}
export interface LandTable {
  day: number;
  n: number;
  place: Record<string, Place>;
  /** "c,r" of the rows that are meadow. */
  meadow: Record<string, 1>;
  /** "c,r,i"; "s,0,i" is on the slope. */
  seat: Record<string, Seat>;
  /** Where a place stood that is gone. */
  left: Record<string, [number, number]>;
  garden: (({ n: number } & Seat) | null)[];
}
/** found: a place got its ground. home: a thing walked to its place. move: a place moved. aside: a thing made way. closer: a thing closed a gap. */
export interface LandMove {
  why: "found" | "home" | "move" | "aside" | "closer";
  p: string;
  id?: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const whole = (...v: unknown[]) => v.every((x) => Number.isInteger(x) && (x as number) >= 0);
const isSeat = (v: unknown) => isRecord(v) && typeof v.id === "string" && typeof v.p === "string";
/** Whether what was read is such a table. */
export function isLandTable(t: unknown): t is LandTable {
  if (!isRecord(t) || !whole(t.day, t.n) || !isRecord(t.place) || !isRecord(t.meadow) || !isRecord(t.seat) || !isRecord(t.left) || !Array.isArray(t.garden)) return false;
  return (
    Object.values(t.place).every((p) => isRecord(p) && whole(p.c, p.r, p.h, p.n, p.top) && (p.c as number) < COLS && Array.isArray(p.peaks) && whole(...p.peaks) && (p.empty === null || whole(p.empty))) &&
    Object.keys(t.meadow).every((k) => /^[0-2],\d+$/.test(k)) &&
    Object.entries(t.seat).every(([k, s]) => /^([0-2],\d+|s,0),\d+$/.test(k) && isSeat(s)) &&
    new Set(Object.values(t.seat).map((s) => (s as Seat).id)).size === Object.keys(t.seat).length &&
    Object.values(t.left).every((at) => Array.isArray(at) && at.length === 2 && whole(...at)) &&
    t.garden.length === GARDEN &&
    t.garden.every((g) => g === null || (isSeat(g) && whole(g.n)))
  );
}

export class LandRule {
  readonly t: LandTable;
  constructor(t?: LandTable) {
    this.t = t ?? { day: 0, n: 0, place: {}, meadow: {}, seat: {}, left: {}, garden: Array<null>(GARDEN).fill(null) };
  }

  // ---------- asking
  where(id: string): string | undefined {
    for (const k in this.t.seat) if (this.t.seat[k]!.id === id) return k;
    return undefined;
  }
  seats(p: string): string[] {
    const P = this.t.place[p];
    return P ? Array.from({ length: P.h }, (_, n) => inRow(p, n).map((i) => `${P.c},${P.r + n},${i}`)).flat() : [];
  }
  /** Its seats somebody has. */
  on(p: string): string[] {
    return this.seats(p).filter((k) => this.t.seat[k]);
  }
  /** Where its things stand, on its ground or not. */
  of(p: string): string[] {
    return Object.keys(this.t.seat).filter((k) => this.t.seat[k]!.p === p);
  }
  away(p: string): string[] {
    const own = new Set(this.seats(p));
    return this.of(p).filter((k) => !own.has(k));
  }
  private holder(c: number, r: number): string | undefined {
    for (const p in this.t.place) {
      const P = this.t.place[p]!;
      if (P.c === c && r >= P.r && r < P.r + P.h) return p;
    }
    return undefined;
  }
  private open(c: number, r: number): boolean {
    return !taken(c, r) && !this.t.meadow[`${c},${r}`] && !this.holder(c, r);
  }
  /** Beneath everything there is. */
  private deep(): number {
    return Math.max(8, ...Object.values(this.t.place).map((P) => P.r + P.h), ...Object.keys(this.t.meadow).map((k) => +k.split(",")[1]! + 1));
  }

  // ---------- during a day
  arrive(id: string, p: string = NOPLACE): void {
    const { seat, place } = this.t;
    if (p === SLOPE) {
      let i = 0;
      while (seat[`s,0,${i}`]) i++;
      seat[`s,0,${i}`] = { id, p };
      return;
    }
    if (atOnce(p) && !place[p]) this.found(p, 1);
    const P = place[p];
    const free = () => this.seats(p).find((k) => !seat[k]);
    let at = free();
    if (P && !at && this.open(P.c, P.r + P.h)) P.h++, (at = free());
    seat[at ?? this.lone()] = { id, p };
    if (P) (P.empty = null), (P.top = Math.max(P.top, this.of(p).length));
  }
  /** A seat in the meadow; `not` is a row that is being cleared. */
  private lone(not?: string): string {
    const { meadow, seat } = this.t;
    for (const k of Object.keys(meadow)) if (k !== not) for (const i of [0, 1, 2]) if (!seat[`${k},${i}`]) return `${k},${i}`;
    let at = "", best = Infinity;
    for (let r = 0, end = this.deep() + 2; r < end; r++)
      for (let c = 0; c < COLS; c++) {
        if (`${c},${r}` === not || !this.open(c, r)) continue;
        // Not right under a place: it would look like one of its own.
        const s = r + (r && this.holder(c, r - 1) ? 2.5 : 0) + c * 0.01;
        if (s < best) (best = s), (at = `${c},${r}`);
      }
    meadow[at] = 1;
    return `${at},0`;
  }
  finish(id: string, p: string = NOPLACE): void {
    const k = this.where(id);
    const g = this.t.garden;
    const was = k ? this.t.seat[k]!.p : p;
    if (k) delete this.t.seat[k];
    let i = g.indexOf(null);
    if (i < 0) i = g.reduce((b, x, j) => (x!.n < g[b]!.n ? j : b), 0);
    g[i] = { id, p: was, n: this.t.n++ };
  }
  /** Its place became known only later, or another one: it walks over, once. */
  learn(id: string, p: string): void {
    this.gone(id);
    this.arrive(id, p);
  }
  /** It belongs to another place now, and walks there in the morning. */
  turn(id: string, p: string): void {
    const k = this.where(id);
    if (k) this.t.seat[k]!.p = p;
  }
  /** It is nowhere any more, and not because it was done. */
  gone(id: string): void {
    const k = this.where(id);
    if (k) delete this.t.seat[k];
    const g = this.t.garden.findIndex((x) => x?.id === id);
    if (g >= 0) this.t.garden[g] = null;
  }

  /**
   * What each place's ground is made of, by name. `had`: the last time's; `wish`: the one it would like. Two that touch or stand side by
   * side never have the same, and none is there twice while another is free. In a day (`all` false) nothing that stands changes its own.
   */
  grounds(names: readonly string[], had: Readonly<Record<string, string>>, wish: (p: string) => string | undefined, all: boolean): Record<string, string> {
    const { place } = this.t;
    const out: Record<string, string> = {};
    const near = (a: string, b: string) => ((A, B) => Math.abs(A.c - B.c) <= 1 && A.r <= B.r + B.h && B.r <= A.r + A.h)(place[a]!, place[b]!);
    const there = (s: string) => Object.values(out).filter((x) => x === s).length;
    const fits = (p: string, s: string) => !Object.keys(out).some((q) => out[q] === s && near(p, q));
    const list = Object.keys(place).sort((a, b) => place[a]!.n - place[b]!.n);
    for (const p of list) if (had[p] && (!all || (names.includes(had[p]) && fits(p, had[p])))) out[p] = had[p];
    for (const p of list) {
      if (out[p]) continue;
      const w = wish(p);
      out[p] = w && names.includes(w) && fits(p, w) && !there(w) ? w : (names.filter((s) => fits(p, s)).sort((a, b) => there(a) - there(b))[0] ?? names[0] ?? "");
    }
    return out;
  }

  // ---------- morning
  /** The highest open spot for so many rows. An empty place in the way costs, and `own` doesn't stand in its own way. */
  private spot(h: number, own?: string): [number, number] {
    let at: [number, number] = [0, 0], best = Infinity;
    const end = this.deep() + h + 1;
    for (let c = 0; c < COLS; c++)
      for (let r = 0; r < end; r++) {
        let cost = 0;
        const fits = Array.from({ length: h }, (_, n) => r + n).every((q) => {
          const o = this.holder(c, q);
          if (o !== undefined && o === own) return true;
          if (o !== undefined && !this.of(o).length) return (cost += 3), true;
          return this.open(c, q);
        });
        const s = r + h + cost + c * 0.01;
        if (fits && s < best) (best = s), (at = [c, r]);
      }
    return at;
  }
  private clear([c, r]: [number, number], h: number, own?: string): void {
    for (let n = 0; n < h; n++) {
      const o = this.holder(c, r + n);
      if (o !== undefined && o !== own) delete this.t.place[o];
    }
  }
  private found(p: string, h: number): void {
    const l = this.t.left[p];
    const at = l && Array.from({ length: h }, (_, n) => this.open(l[0], l[1] + n)).every(Boolean) ? l : this.spot(h);
    this.clear(at, h);
    this.t.place[p] = { c: at[0], r: at[1], h, n: this.t.n++, peaks: [], top: 0, empty: null };
    delete this.t.left[p];
  }
  private shift(p: string, [c, r]: [number, number]): void {
    const P = this.t.place[p]!;
    const moved = this.on(p).map((k) => {
      const [, q, i] = k.split(",").map(Number) as [number, number, number];
      const s = this.t.seat[k]!;
      delete this.t.seat[k];
      return [`${c},${r + q - P.r},${i}`, s] as const;
    });
    (P.c = c), (P.r = r);
    for (const [k, s] of moved) this.t.seat[k] = s;
  }
  private want(p: string): number {
    return rowsFor(p, Math.max(this.of(p).length + (isAuto(p) ? 0 : SPARE), ...this.t.place[p]!.peaks));
  }
  /** Rows beneath it, as long as they are open. Whether it has all it wants. */
  private grow(p: string): boolean {
    const P = this.t.place[p]!, w = this.want(p);
    while (P.h < w && this.open(P.c, P.r + P.h)) P.h++;
    return P.h >= w;
  }
  private home(p: string, out: LandMove[]): void {
    const { seat } = this.t;
    for (const k of this.away(p)) {
      const f = this.seats(p).find((x) => !seat[x]);
      if (!f) return;
      seat[f] = seat[k]!;
      delete seat[k];
      out.push({ why: "home", p, id: seat[f]!.id });
    }
  }
  private tidy(): void {
    for (const k in this.t.meadow) if (![0, 1, 2].some((i) => this.t.seat[`${k},${i}`])) delete this.t.meadow[k];
  }
  /** An empty land's first day: every place of two or more gets its ground, the largest first, and its own things on it at
   * once (ground with nothing on it is free for the next place); then the single ones. */
  fill(things: readonly { id: string; p: string }[]): void {
    const many = new Map<string, number>();
    for (const { p } of things) if (p !== NOPLACE && p !== SLOPE) many.set(p, (many.get(p) ?? 0) + 1);
    const placed = [...many].filter(([p, n]) => n > 1 || atOnce(p)).sort((a, b) => b[1] - a[1]);
    // Room to grow only as far as one screen allows: for two more each, else one, else none.
    let best = this.t, deep = Infinity;
    for (const spare of [SPARE, 1, 0]) {
      const l = new LandRule(structuredClone(this.t));
      for (const [p, n] of placed) {
        l.found(p, rowsFor(p, n + (isAuto(p) ? 0 : spare)));
        for (const t of things) if (t.p === p) l.arrive(t.id, p);
      }
      for (const { id, p } of things) if (!placed.some(([q]) => q === p)) l.arrive(id, p);
      const rows = 1 + Math.max(0, ...Object.keys(l.t.seat).flatMap((k) => (k[0] === "s" ? [] : [+k.split(",")[1]!])));
      if (rows < deep) (deep = rows), (best = l.t);
      if (deep <= SCREEN) break;
    }
    Object.assign(this.t, best);
  }
  /** Gives what moved. */
  morning(): LandMove[] {
    const { t } = this, { place, seat, meadow } = t;
    const out: LandMove[] = [];
    t.day++;
    t.garden.fill(null);
    this.tidy();
    for (const p of Object.keys(place)) {
      const P = place[p]!, n = this.of(p).length;
      P.peaks = [...P.peaks, Math.max(P.top, n)].slice(-WEEK);
      P.top = n;
      if (n) P.empty = null;
      else if (P.empty === null) P.empty = t.day;
      else if (t.day - P.empty >= KEEP) {
        t.left[p] = [P.c, P.r];
        delete place[p];
        continue;
      }
      // An empty row between two others is closed from below; room it no longer needs is meadow again.
      const used = () => Math.max(0, ...this.on(p).map((k) => +k.split(",")[1]! - P.r)) + 1;
      for (let q = 1, l = used(); q < l - 1; q++) {
        if (inRow(p, q).some((i) => seat[`${P.c},${P.r + q},${i}`])) continue;
        for (const i of inRow(p, l - 1)) {
          const from = `${P.c},${P.r + l - 1},${i}`;
          const s = seat[from];
          if (!s) continue;
          seat[`${P.c},${P.r + q},${i}`] = s;
          delete seat[from];
          out.push({ why: "closer", p, id: s.id });
        }
        l = used();
      }
      P.h = Math.max(used(), Math.min(P.h, this.want(p)));
    }
    for (const p in place) this.grow(p);

    // What stands on another place's ground makes room; those that find their own today walked, the others stand in the meadow.
    const strays = new Set<string>();
    for (const [k, s] of Object.entries(seat)) {
      const [c, r] = k.split(",").map(Number) as [number, number];
      const on = k[0] === "s" ? undefined : this.holder(c, r);
      if (on === undefined || on === s.p) continue;
      delete seat[k];
      seat[this.lone()] = s;
      strays.add(s.id);
    }

    const near: Record<string, number> = {};
    for (const k in seat) {
      const p = seat[k]!.p;
      if (k[0] !== "s" && p !== NOPLACE && !place[p]) near[p] = (near[p] ?? 0) + 1;
    }
    for (const p of Object.keys(near).filter((p) => near[p]! > 1 || atOnce(p)).sort((a, b) => near[b]! - near[a]!)) {
      this.found(p, rowsFor(p, near[p]! + SPARE));
      out.push({ why: "found", p });
      this.home(p, out);
      place[p]!.top = near[p]!;
      this.tidy();
    }

    let left = MOVES;
    for (const p of Object.keys(place).sort((a, b) => this.away(b).length - this.away(a).length || this.of(b).length - this.of(a).length)) {
      const P = place[p];
      const n = this.of(p).length;
      if (!P || !left || !n || room(p, P.h) > n || this.grow(p)) continue;
      const w = this.want(p);
      const under = this.holder(P.c, P.r + P.h), row = `${P.c},${P.r + P.h}`;
      const lone = [0, 1, 2].map((i) => `${row},${i}`).filter((k) => seat[k]);
      const beneath = under !== undefined ? this.of(under).length : meadow[row] ? lone.length : Infinity;
      if (under !== undefined && !beneath) {
        delete place[under];
        this.grow(p);
        continue;
      }
      if (beneath > n) {
        const at = this.spot(w, p);
        this.clear(at, w, p);
        this.shift(p, at);
        P.h = w;
        out.push({ why: "move", p });
      } else {
        if (under !== undefined) {
          const O = place[under]!, at = this.spot(O.h);
          this.clear(at, O.h, under);
          this.shift(under, at);
          out.push({ why: "move", p: under });
        } else {
          const them = lone.map((k) => ((s) => (delete seat[k], s))(seat[k]!));
          for (const s of them) {
            seat[this.lone(row)] = s;
            out.push({ why: "aside", p: s.p, id: s.id });
          }
          delete meadow[row];
        }
        this.grow(p);
      }
      left--;
    }
    for (const p in place) this.home(p, out);
    this.tidy();
    for (const id of strays) if (!out.some((m) => m.id === id)) out.push({ why: "aside", p: seat[this.where(id)!]!.p, id });
    return out;
  }
}
