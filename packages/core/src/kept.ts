// D1279: what is worked out from the Log is kept, together with what it was read from, and worked out again only when one
// of those changed.
//
// Tasks is drawn again after every change, and drawing it went through every Auto's whole past each time: on the author's
// server 527 reads and 35,000 rows for a line about something else, a thousand times an hour (61% of what Ducter did there).
// Each function had a memory of its own, cleared by a rule of its own ("the Log's head moved", "this task's version moved"),
// and every rule had to know everything its function read. Here nobody writes such a rule: while a view is being made,
// whatever it reads is noted by the one who is read.
//
//   the Log       notes each read (log.ts), and a new event finds the views whose reads it would have been in
//   a source      something kept in memory and moved by its owner, who says so (`source`, `keptMap`)
//   a look        something outside that can't say when it moves: asked again each time and compared (`look`)
//   the clock     never "now", only "is it past this moment": the view is made again when that moment comes (`past`)
//
// A view that reads anything else has gone around the door. Whoever could be read that way is wrapped (`guarded`): a test
// fails on it, and a real home doesn't keep that view and says so. And what is kept is compared with the same view made
// anew: every time in the tests, now and then in a real home (`check`).
import type { EventKind, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { REVIEW } from "./log-lines.ts";
import { plainCopy } from "./plain-copy.ts";

type Query = Parameters<LogStore["read"]>[0];
type Dep =
  | { of: "log"; at: ReadLog; q: Query; saw: string }
  | { of: "source"; at: Source; key: string | undefined }
  | { of: "look"; name: string; ask: () => unknown; saw: unknown }
  | { of: "view"; cell: Cell; version: number };

/** One view being made: what it read so far. */
interface Making {
  deps: Dep[];
  /** So as long as it is after `from` and not after `due`. */
  from: number;
  due: number;
  around: string[];
  /** Made anew beside what is kept, to compare: the views it asks for are made anew too. */
  bare: boolean;
}
let making: Making | undefined;
/** Whether a view is being made now. */
export const viewing = (): boolean => !!making;

/** In the tests a read around the door throws, what is kept can't be changed by who gets it, and each sheet is compared each
 *  time with one made anew from the ground. On a home in use that takes up to 0.7 s, all on its one thread: there, for one
 *  sheet in two hundred asked for (one drawing in ten), one piece of it is made anew from the pieces under it as they are
 *  kept. Each piece has its turn, so what is wrong is found where it is wrong. */
export const strict = { on: process.env.NODE_ENV === "test", check: process.env.NODE_ENV === "test" ? 1 : 1 / 200, /** Every view asked for by itself, not only the sheets. */ every: false };

/** A read nobody would hear a change of. */
export function around(what: string): void {
  if (!making) return;
  if (strict.on) throw new Error(`a view read ${what}, which can't say when it changes: read it by look(), source() or past() (kept.ts)`);
  if (!making.around.includes(what)) making.around.push(what);
}

/** Something a view may be handed whole: each function of it that isn't one of `own` (they note their reads themselves) is a read around the door. */
export function guarded<T extends object>(name: string, it: T, own: readonly (keyof T)[] = []): T {
  const fns = new Map<PropertyKey, unknown>();
  return new Proxy(it, {
    get(t, k) {
      const v = Reflect.get(t, k, t) as unknown;
      if (typeof v !== "function" || own.includes(k as keyof T)) return v;
      let f = fns.get(k);
      if (!f) fns.set(k, (f = (...a: unknown[]) => (around(`${name}.${String(k)}`), (Reflect.get(t, k, t) as (...a: unknown[]) => unknown).apply(t, a))));
      return f;
    },
  });
}

/** Something moved: what was asked in this moment may be another answer now. A view only reads. */
function told(what: string): void {
  asked?.clear();
  around(what);
}

// ---------- the Log ----------

/** Which views read what of one Log. */
export interface ReadLog {
  /** A view read this. `got` left out: whoever answers from memory instead says what it would have read. */
  read(q: Query, got?: LogEvent[]): void;
  /** Before anybody hears of it: whoever asks because of it is told what is so now. */
  wrote(e: LogEvent, json: string): void;
  /** Something in it was changed or taken back. */
  redone(): void;
  link(q: Query, cell: Cell): void;
  unlink(q: Query, cell: Cell): void;
}
/** Of a task's events, only what `lines` reads (log-lines.ts, the same words). */
const isLine = (json: string) => json.includes('"role":"user"') || json.includes('"role":"system"') || json.includes(REVIEW);
const holdsText = (q: NonNullable<Query>, json: string) => (!q.has?.length || q.has.some((k) => json.includes(JSON.stringify(k)))) && (!q.text || json.includes(q.text));
export function createReadLog(): ReadLog {
  const by = new Map<string, Map<Cell, Query[]>>(); // stream ("" for every stream)
  const it: ReadLog = {
    read(q, got) {
      if (!making) return;
      making.deps.push({ of: "log", at: it, q, saw: got ? `${got.length}:${got[0]?.seq ?? 0}:${got.at(-1)?.seq ?? 0}` : "" });
    },
    wrote(e, json) {
      told(`a write (${e.kind})`);
      for (const cells of [by.get(e.stream), by.get("")]) {
        if (!cells) continue;
        for (const [cell, qs] of cells) {
          if (cell.stale) continue;
          if (qs.some((q) => (!q!.kinds?.length || q!.kinds.includes(e.kind as EventKind)) && (!q!.origin || q!.origin === e.origin) && (q!.beforeSeq == null || e.seq < q!.beforeSeq) && (!q!.lines || e.kind !== "task_event" || isLine(json)) && holdsText(q!, json))) moved(cell);
        }
      }
    },
    redone() {
      told("a change of the Log");
      for (const cells of by.values()) for (const cell of cells.keys()) moved(cell);
    },
    link(q, cell) {
      const s = q?.stream ?? "";
      const cells = by.get(s) ?? (by.set(s, new Map()), by.get(s)!);
      const qs = cells.get(cell);
      if (qs) qs.push(q);
      else cells.set(cell, [q]);
    },
    unlink(q, cell) {
      const s = q?.stream ?? "";
      const cells = by.get(s);
      cells?.delete(cell);
      if (cells && !cells.size) by.delete(s);
    },
  };
  return it;
}

// ---------- what somebody keeps in memory ----------

export interface Source {
  name: string;
  /** Read by its owner's getter. No key: all of it. */
  read(key?: string): void;
  /** Said by its owner after each change. No key: anything of it may have changed. */
  changed(key?: string): void;
  link(key: string | undefined, cell: Cell): void;
  unlink(key: string | undefined, cell: Cell): void;
}
export function source(name: string): Source {
  const by = new Map<string | undefined, Set<Cell>>();
  const it: Source = {
    name,
    read(key) {
      making?.deps.push({ of: "source", at: it, key });
    },
    changed(key) {
      told(`a change of ${name}`);
      for (const cells of key === undefined ? by.values() : [by.get(key), by.get(undefined)]) if (cells) for (const c of cells) moved(c);
    },
    link(key, cell) {
      (by.get(key) ?? (by.set(key, new Set()), by.get(key)!)).add(cell);
    },
    unlink(key, cell) {
      const cells = by.get(key);
      cells?.delete(cell);
      if (cells && !cells.size) by.delete(key);
    },
  };
  return it;
}

/** A Map that is its own source. A value is replaced, never changed in place. */
export function keptMap<V>(name: string, from?: Iterable<[string, V]>): Map<string, V> {
  const s = source(name);
  return new (class extends Map<string, V> {
    override get(k: string) {
      return s.read(k), super.get(k);
    }
    override has(k: string) {
      return s.read(k), super.has(k);
    }
    override get size() {
      return s.read(), super.size;
    }
    override set(k: string, v: V) {
      const was = super.get(k);
      super.set(k, v);
      if (was !== v || v === undefined) s.changed(k);
      return this;
    }
    override delete(k: string) {
      const had = super.delete(k);
      if (had) s.changed(k);
      return had;
    }
    override clear() {
      super.clear();
      s.changed();
    }
    override entries() {
      return s.read(), super.entries();
    }
    override keys() {
      return s.read(), super.keys();
    }
    override values() {
      return s.read(), super.values();
    }
    override forEach(fn: (v: V, k: string, m: Map<string, V>) => void) {
      s.read();
      super.forEach(fn);
    }
    override [Symbol.iterator]() {
      return this.entries();
    }
  })(from);
}

// ---------- what can't say when it moves ----------

/** What was asked in the moment under way (`moment`), so twenty views ask the same thing once. */
let asked: Map<string, unknown> | undefined;
const ask = (name: string, fn: () => unknown): unknown => {
  if (asked?.has(name)) return asked.get(name);
  const v = unnoted(fn); // asked again each time
  asked?.set(name, v);
  return v;
};
/** What is read in `fn` is nobody's input: its caller says by itself when the answer moves. */
export function unnoted<T>(fn: () => T): T {
  const was = making;
  making = undefined;
  try {
    return fn();
  } finally {
    making = was;
  }
}
/** One drawing: nothing outside is asked twice in it, until something is written. */
export function moment<T>(fn: () => T): T {
  if (asked) return fn();
  asked = new Map();
  try {
    return fn();
  } finally {
    asked = undefined;
  }
}
/** Something small from outside, asked again each time a view that read it is wanted. `name` says what and whose, and is written in Ducter's own log when it was missed: never a content. */
export function look<T>(name: string, fn: () => T): T {
  const v = ask(name, fn) as T;
  if (!making) return v;
  const saw = plainCopy(v); // its owner may go on writing in it
  making.deps.push({ of: "look", name, ask: fn, saw });
  return saw;
}
/** Whether that moment is over. A view never knows what time it is, only this: it is made again right after `at`, and when the computer's clock was set back before it. */
export function past(clock: { now(): number }, at: number): boolean {
  const over = nowOf(clock) > at;
  if (making && over && at > making.from) making.from = at;
  if (making && !over && at < making.due) making.due = at;
  return over;
}
const nowOf = (clock: { now(): number }): number => unnoted(() => clock.now());
/** In the tests, while a view is made: `Date` as it is, but it doesn't know what time it is. */
let blind: DateConstructor | undefined;
const noNow = (D: DateConstructor): DateConstructor =>
  (blind ??= new Proxy(D, {
    construct: (t, a) => (a.length || around("new Date()"), Reflect.construct(t, a) as Date),
    get: (t, k) => (k === "now" ? () => (around("Date.now()"), t.now()) : (Reflect.get(t, k, t) as unknown)),
  }));

// ---------- views ----------

interface Cell {
  view: string;
  key: string;
  make: () => unknown;
  has: boolean;
  value: unknown;
  /** Goes up when the value is another one. */
  version: number;
  /** Something it read changed; or something one of its views read. */
  stale: boolean;
  maybe: boolean;
  /** Going by what it read was wrong once: made anew each time. */
  anew: boolean;
  deps: Dep[];
  users: Set<Cell>;
  /** It has to be made again after `due`, or when it isn't after `from` any more (a clock set back): its own moments, and the nearest of it and the views it read. And whether anything outside has to be asked. */
  ownFrom: number;
  own: number;
  from: number;
  due: number;
  asks: boolean;
  bytes: number;
}
function moved(cell: Cell): void {
  if (cell.stale) return;
  cell.stale = true;
  perhaps(cell);
}
function perhaps(cell: Cell): void {
  for (const u of cell.users)
    if (!u.maybe) {
      u.maybe = true;
      if (!u.stale) perhaps(u);
    }
}
const same = (a: unknown, b: unknown) => a === b || Bun.deepEquals(a, b, true);
function freeze(v: unknown): void {
  if (!v || typeof v !== "object" || Object.isFrozen(v) || v instanceof Map || v instanceof Set) return;
  Object.freeze(v);
  for (const x of Object.values(v)) freeze(x);
}
/** About how much memory it takes. */
function sizeOf(v: unknown, depth = 0): number {
  if (typeof v === "string") return 24 + v.length * 2;
  if (!v || typeof v !== "object" || depth > 12) return 8;
  let n = 48;
  if (v instanceof Map) for (const [k, x] of v) n += sizeOf(k) + sizeOf(x, depth + 1);
  else for (const x of Array.isArray(v) || v instanceof Set ? v : Object.values(v)) n += 16 + sizeOf(x, depth + 1);
  return n;
}

/** A part of a view (`of`) and how it is worked out by itself (`now`): from memory, a read of the Log is too much for each time. */
export interface Part<V = never> {
  of(value: V): unknown;
  now(key: string): unknown;
}
export interface Kept {
  /** `make` for each key, kept. What it gives is shared: whoever wants to change it copies it first. `check`: compared with one made anew, now and then (a number: one time in how many, on a real home). `always`: that part of it, each time it is asked for. */
  view<V>(name: string, make: (key: string) => V, o?: { check?: boolean | number; always?: Part<V> }): (key: string) => V;
  stats(): { views: number; bytes: number; made: number; untrusted: string[] };
  stop(): void;
}

/** `bytes`: the most it holds; what was wanted longest ago goes first, and is made again when it is wanted. */
export function createKept(o: { clock: { now(): number }; bytes?: number; most?: number; say?: (line: string) => void; /** One that was kept wasn't as it is. */ wrong?: (w: { view: string; missed: string[] }) => void; random?: () => number }): Kept {
  const maxBytes = o.bytes ?? 48 * 1024 * 1024;
  const most = o.most ?? 5000;
  const say = o.say ?? ((l) => console.warn(l));
  const random = o.random ?? Math.random;
  const cells = new Map<string, Cell>(); // the one wanted longest ago first
  const untrusted = new Set<string>();
  const wrong = new Set<string>();
  let bytes = 0;
  let made = 0;

  const unlink = (cell: Cell) => {
    for (const d of cell.deps) {
      if (d.of === "log") d.at.unlink(d.q, cell);
      else if (d.of === "source") d.at.unlink(d.key, cell);
      else if (d.of === "view") d.cell.users.delete(cell);
    }
    cell.deps = [];
  };
  const idOf = (cell: Cell) => `${cell.view}\0${cell.key}`;
  const run = <T>(make: () => T, bare: boolean): { value: T; got: Making } => {
    const outer = making;
    const got: Making = { deps: [], from: Number.NEGATIVE_INFINITY, due: Number.POSITIVE_INFINITY, around: [], bare };
    making = got;
    const RealDate = globalThis.Date;
    if (strict.on && !outer) globalThis.Date = noNow(RealDate);
    try {
      return { value: make(), got };
    } finally {
      making = outer;
      if (strict.on && !outer) globalThis.Date = RealDate;
    }
  };
  const drop = (cell: Cell) => {
    if (!cell.has) return;
    cell.has = false;
    cell.value = undefined;
    bytes -= cell.bytes;
    cell.bytes = 0;
  };
  const remake = (cell: Cell) => {
    made++;
    unlink(cell);
    cell.stale = cell.maybe = false;
    let ran: ReturnType<typeof run>;
    try {
      ran = run(cell.make, wrong.has(idOf(cell))); // once wrong: from the ground, going by nothing kept
    } catch (err) {
      cell.stale = true;
      perhaps(cell);
      throw err;
    }
    const { value, got } = ran;
    cell.deps = got.deps;
    cell.own = cell.due = got.due;
    cell.ownFrom = cell.from = got.from;
    const asked = cell.asks;
    cell.asks = false;
    for (const d of got.deps) {
      if (d.of === "log") d.at.link(d.q, cell);
      else if (d.of === "source") d.at.link(d.key, cell);
      else if (d.of === "look") cell.asks = true;
      else {
        d.cell.users.add(cell);
        cell.due = Math.min(cell.due, d.cell.due);
        cell.from = Math.max(cell.from, d.cell.from);
        cell.asks ||= d.cell.asks;
      }
    }
    if (cell.anew) cell.asks = true;
    if (got.around.length) {
      const id = `${cell.view} read ${got.around.join(", ")}`;
      if (!untrusted.has(id)) untrusted.add(id), say(`[kept] ${id}, which can't say when it changes: it is made anew each time`);
      cell.anew = cell.asks = true;
    }
    // Its value may be what it was: what is made of it has to ask all the same.
    if (cell.asks && !asked) for (const u of cell.users) asksNow(u);
    if (cell.has && same(cell.value, value)) return;
    drop(cell);
    if (strict.on) freeze(value);
    cell.value = value;
    cell.has = true;
    cell.version++;
    cell.bytes = sizeOf(value);
    bytes += cell.bytes;
  };
  /** Right as of now, whether or not its value is still held. */
  const settle = (cell: Cell): void => {
    const now = nowOf(o.clock);
    if (!cell.stale && !cell.anew) {
      if (!cell.maybe && !cell.asks && now <= cell.due && now > cell.from) return;
      cell.maybe = false;
      if (now > cell.own || now <= cell.ownFrom) cell.stale = true;
      cell.due = cell.own;
      cell.from = cell.ownFrom;
      for (const d of cell.deps) {
        if (cell.stale) break;
        if (d.of === "look") cell.stale = !same(d.saw, ask(d.name, d.ask));
        else if (d.of === "view") {
          settle(d.cell);
          cell.stale = d.cell.version !== d.version;
          cell.due = Math.min(cell.due, d.cell.due);
          cell.from = Math.max(cell.from, d.cell.from);
        }
      }
    }
    if (cell.stale || cell.anew) remake(cell);
  };
  /** Every single thing a view was made of, its views' too. */
  const leaves = (deps: Dep[], into = new Map<string, string>()): Map<string, string> => {
    for (const d of deps) {
      if (d.of === "view") leaves(d.cell.deps, into);
      else if (d.of === "log") into.set(`the Log: ${d.q?.stream ?? "every stream"}, ${d.q?.kinds?.join(" ") ?? "every kind"}${d.q?.has ? `, with ${d.q.has.join(" ")}` : ""}${d.q?.text ? ", with a text" : ""}`, d.saw);
      else if (d.of === "source") into.set(`${d.at.name}${d.key === undefined ? "" : ` of ${d.key}`}`, "");
      else into.set(d.name, JSON.stringify(d.saw) ?? "");
    }
    return into;
  };
  const sources = (deps: Dep[]): string[] => deps.flatMap((d) => (d.of === "source" ? [d.at.name] : d.of === "view" ? sources(d.cell.deps) : []));
  /** Every piece a view is made of, itself too. */
  const pieces = (cell: Cell, into = new Set<Cell>()): Set<Cell> => {
    if (!into.has(cell)) for (const d of (into.add(cell), cell.deps)) if (d.of === "view") pieces(d.cell, into);
    return into;
  };
  /** Whoever keeps something made of it has to ask from now on. */
  const asksNow = (cell: Cell) => {
    if (cell.asks) return;
    cell.asks = true;
    for (const u of cell.users) asksNow(u);
  };
  /** Condition 2 of D1279: the same made anew beside what is kept. */
  const check = (top: Cell, oneIn: boolean | number | undefined) => {
    if (!strict.check || random() >= Math.max(strict.check, typeof oneIn === "number" ? 1 / oneIn : 0)) return;
    let cell = top;
    if (!strict.on) {
      const all = [...pieces(top)];
      cell = all[Math.floor(random() * all.length)]!;
      settle(cell);
    }
    if (cell.anew) return;
    if (!cell.has) return; // let go for room: nothing is kept to compare
    const { value, got } = run(cell.make, strict.on);
    if (same(value, cell.value)) return;
    settle(cell); // a moment may have come in between
    if (same(value, cell.value)) return;
    isWrong(cell, got);
  };
  /** Of a sheet, what needs the person: compared each time it is asked for, on a real home too. */
  const checkPart = (cell: Cell, part: Part): void => {
    if (cell.anew) return;
    const { value, got } = run(() => part.now(cell.key), false);
    if (same(value, part.of(cell.value as never))) return;
    settle(cell);
    if (!same(value, part.of(cell.value as never))) isWrong(cell, got);
  };
  const isWrong = (cell: Cell, got: Making) => {
    const had = leaves(cell.deps);
    const missed = [...leaves(got.deps)].filter(([name, saw]) => had.get(name) !== saw).map(([name]) => name);
    // Nothing it read reads otherwise now: then one that has to say when it moves (a source) didn't, or it is something nobody notes.
    const silent = () => [...new Set(sources(cell.deps))].join(", ");
    if (!missed.length) missed.push(`a change nobody said, of one of: ${silent() || "nothing it says it reads"}`);
    const line = `[kept] ${cell.view} of ${cell.key} wasn't as it is when made anew; missed: ${missed.join("; ")}`;
    if (strict.on) throw new Error(line);
    say(`${line}. It is made from the ground each time from now on`);
    o.wrong?.({ view: cell.view, missed });
    wrong.add(idOf(cell));
    cell.anew = true;
    cell.asks = false;
    asksNow(cell);
    perhaps(cell);
  };
  const trim = () => {
    if (bytes <= maxBytes && cells.size <= most) return;
    for (const [id, cell] of cells) {
      if (bytes <= maxBytes * 0.8 && cells.size <= most * 0.9) break;
      drop(cell);
      if (!cell.users.size) unlink(cell), cells.delete(id);
    }
  };
  return {
    view(name, make, how = {}) {
      return (key) => {
        if (making?.bare) return make(key);
        const id = `${name}\0${key}`;
        let cell = cells.get(id);
        if (cell) cells.delete(id);
        else cell = { view: name, key, make: () => make(key), has: false, value: undefined, version: 0, stale: true, maybe: false, anew: wrong.has(id), deps: [], users: new Set(), ownFrom: Number.NEGATIVE_INFINITY, own: Number.POSITIVE_INFINITY, from: Number.NEGATIVE_INFINITY, due: Number.POSITIVE_INFINITY, asks: false, bytes: 0 };
        cells.set(id, cell);
        settle(cell);
        if (!cell.has) remake(cell);
        if (making) making.deps.push({ of: "view", cell, version: cell.version });
        else {
          if (how.always) checkPart(cell, how.always as unknown as Part);
          if (how.check || strict.every) check(cell, how.check);
          if (how.always || how.check || strict.every) settle(cell);
          if (!cell.has) remake(cell);
        }
        const value = cell.value; // held here: making room may let go of it at once
        if (!making) trim();
        return value as never;
      };
    },
    stats: () => ({ views: cells.size, bytes, made, untrusted: [...untrusted, ...wrong] }),
    stop() {
      for (const c of cells.values()) unlink(c);
      cells.clear();
      bytes = 0;
    },
  };
}
