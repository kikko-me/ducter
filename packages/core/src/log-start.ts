// D1242: what a start reads of the Log, read once. Some forty parts of Ducter rebuild what they know from the
// Log when it starts, each with a read of its own, and the same kinds were fetched and parsed up to a dozen times over.
// While the start goes on, a kind that is read whole is held here, and every later read of it, by whoever, is answered
// from what is held: the same events in the same order as the Log gives, which is asked for anything not held.
// It is only ever the Log's own rows (nothing is kept on disk, so there is nothing to be out of date), it takes in
// what is written meanwhile, and it is let go once Ducter is up.
import type { EventKind, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

export interface Row {
  seq: number;
  ts: string;
  persona: string;
  stream: string;
  origin: string;
  kind: string;
  body: string;
  supersedes: number | null;
}

type Query = Parameters<LogStore["read"]>[0];
interface Held {
  row: Row;
  event?: LogEvent;
}
interface OfKind {
  all: Held[]; // by seq
  streams?: Map<string, Held[]>;
}

/** The first index whose seq is `seq` or later. */
function from(xs: Held[], seq: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid]!.row.seq < seq) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface StartReads {
  /** The answer to a read, or undefined: ask the Log. */
  read(q: Query): LogEvent[] | undefined;
  /** An event was written: what is held takes it in. */
  wrote(row: Row): void;
  /** Something held may no longer be what the Log says (a body rewritten, a write undone, another program's write). */
  forget(): void;
}

/** What is held is one event for every reader. In tests nobody can change one: a part that would, throws there.
 * Not outside tests: the throw would come in the middle of a start, where it ends Ducter, and at every start after it; changed in place,
 * the event is wrong in memory until the next start and right in the Log. */
const inTests = process.env.NODE_ENV === "test";
function still<T>(x: T): T {
  if (!inTests || typeof x !== "object" || x === null) return x;
  for (const v of Object.values(x)) still(v);
  return Object.freeze(x);
}

/** `load`: a kind's rows, whole, by seq. `version`: changes when another program wrote to the Log. */
export function createStartReads(o: { load(kind: string): Row[]; version(): number; toEvent(r: Row): LogEvent }): StartReads {
  const kinds = new Map<string, OfKind>();
  const looked = new Set<string>(); // kinds somebody looked far back in
  let at = o.version();
  const hold = (kind: string): OfKind => {
    let k = kinds.get(kind);
    if (!k) kinds.set(kind, (k = { all: o.load(kind).map((row) => ({ row })) }));
    return k;
  };
  const inStream = (k: OfKind, stream: string): Held[] => {
    if (!k.streams) {
      k.streams = new Map();
      for (const h of k.all) {
        const s = k.streams.get(h.row.stream);
        if (s) s.push(h);
        else k.streams.set(h.row.stream, [h]);
      }
    }
    return k.streams.get(stream) ?? [];
  };
  return {
    read(q) {
      const want = q.kinds;
      if (!want?.length || want.includes("task_event" as EventKind)) return undefined;
      const now = o.version();
      if (now !== at) (kinds.clear(), (at = now));
      const limit = q.limit ?? 1000;
      if (limit < 0) return undefined;
      const missing = want.filter((k) => !kinds.has(k));
      if (missing.length) {
        if (q.stream && q.stream !== "channel") return undefined; // one task's own: the Log finds it by its stream
        const whole = q.fromSeq === 0 && q.beforeSeq == null && limit === Number.MAX_SAFE_INTEGER;
        // A long look back that somebody else has made already: several parts want the same one.
        const again = q.fromSeq == null && limit >= 1000 && missing.every((k) => looked.has(k));
        if (q.fromSeq == null && limit >= 1000) for (const k of missing) looked.add(k);
        if (!whole && !again) return undefined;
      }
      const keys = q.has?.map((k) => JSON.stringify(k));
      const fits = (r: Row) => (!q.origin || r.origin === q.origin) && (!keys?.length || keys.some((k) => r.body.includes(k))) && (!q.text || r.body.includes(q.text));
      const plain = !q.origin && !keys?.length && !q.text;
      const lists: Held[][] = [];
      for (const kind of new Set(want)) {
        const k = hold(kind);
        const xs = q.stream ? inStream(k, q.stream) : k.all;
        const lo = q.fromSeq != null ? from(xs, q.fromSeq) : 0;
        const hi = q.beforeSeq != null ? from(xs, q.beforeSeq) : xs.length;
        if (hi <= lo) continue;
        if (plain) {
          lists.push(q.fromSeq != null ? xs.slice(lo, Math.min(hi, lo + limit)) : xs.slice(Math.max(lo, hi - limit), hi));
          continue;
        }
        const got: Held[] = [];
        if (q.fromSeq != null) for (let i = lo; i < hi && got.length < limit; i++) fits(xs[i]!.row) && got.push(xs[i]!);
        else {
          for (let i = hi - 1; i >= lo && got.length < limit; i--) fits(xs[i]!.row) && got.push(xs[i]!);
          got.reverse();
        }
        if (got.length) lists.push(got);
      }
      let out = lists.length === 1 ? lists[0]! : lists.flat().sort((a, b) => a.row.seq - b.row.seq);
      if (out.length > limit) out = q.fromSeq != null ? out.slice(0, limit) : out.slice(out.length - limit);
      return out.map((h) => (h.event ??= still(o.toEvent(h.row))));
    },
    wrote(row) {
      const k = kinds.get(row.kind);
      if (!k) return;
      const h: Held = { row };
      k.all.push(h);
      if (!k.streams) return;
      const s = k.streams.get(row.stream);
      if (s) s.push(h);
      else k.streams.set(row.stream, [h]);
    },
    forget: () => kinds.clear(),
  };
}
