// What the check on a big piece of work would have done (design/work-engine.md §8a), next to what really happened.
//
//   bun scripts/pieces-shadow.ts <ducter.db> [taskId]
//
// Reads a Log and writes nothing. It prints numbers and the ids of things, never anybody's words, so the outcome can
// be shown. A line "too soon" is the one to look at first: it would have started work while the person's stop held.
import { Database } from "bun:sqlite";

export interface Row { seq: number; ts: string; stream: string; origin: string; kind: string; body: Record<string, any> }
export interface Compared {
  at: string;
  act: string;
  why?: string;
  piece?: string;
  /** Who really started it next, and how long after; none: nobody has. */
  by?: "person" | "partner" | "ducter" | "own timer" | "limit reset";
  afterMin?: number;
  /** The thing it was really on next is the one the check would have named. Left out: nobody said what it was on. */
  same?: boolean;
  /** Their stop held at that moment. */
  tooSoon?: true;
}

const MIN = 60_000;

export function compare(rows: Row[], taskId: string): Compared[] {
  const mine = rows.filter((r) => r.stream === `task:${taskId}`);
  const fired = rows.filter((r) => r.kind === "waiter" && r.body.taskId === taskId && r.body.state === "fired");
  // Whose stop stands: said by a button (the registry's own line) or by words (what the reading made of them).
  const stands = (seq: number, at: string) => {
    const marks = mine.filter((r) => r.seq < seq);
    const button = marks.findLast((r) => r.kind === "task_event" && typeof r.body.raw?.stands === "boolean");
    const words = marks.findLast((r) => r.kind === "pieces" && r.body.will)?.body.will as { go: boolean; until?: string } | undefined;
    return button?.body.raw.stands === true || (!!words && !words.go && !(words.until && words.until <= at));
  };
  return rows.filter((r) => r.kind === "piece_shadow" && r.body.taskId === taskId).map((r) => {
    const b = r.body;
    const out: Compared = { at: r.ts, act: b.act, ...(b.why ?? b.rest ? { why: b.why ?? b.rest } : {}), ...(b.piece ? { piece: b.piece } : {}) };
    const begins = ["told", "look", "opened"].includes(b.act);
    if (begins && stands(r.seq, r.ts)) out.tooSoon = true;
    const next = b.act === "told" ? mine.find((x) => x.seq > r.seq && x.kind === "task_event" && x.body.role === "user") : undefined;
    if (!next) return out;
    const timer = fired.findLast((x) => x.seq < next.seq && x.seq > r.seq && Date.parse(next.ts) - Date.parse(x.ts) < MIN);
    out.by = timer ? (timer.body.limit ? "limit reset" : "own timer") : next.body.from === "user" ? "person" : next.body.from === "ducter" ? "ducter" : "partner";
    out.afterMin = Math.round((Date.parse(next.ts) - Date.parse(r.ts)) / MIN);
    const on = mine.filter((x) => x.seq > next.seq && x.kind === "pieces").flatMap((x) => (x.body.on ?? []) as { by: string; id?: string }[]).find((x) => x.by === taskId && x.id);
    if (on && b.piece) out.same = on.id === b.piece;
    return out;
  });
}

export function sum(list: Compared[]) {
  const told = list.filter((x) => x.act === "told");
  const late = told.flatMap((x) => x.afterMin ?? []).sort((a, b) => a - b);
  const count = (of: (string | undefined)[]) => of.reduce<Record<string, number>>((n, k) => (k ? { ...n, [k]: (n[k] ?? 0) + 1 } : n), {});
  return {
    lines: list.length,
    acts: count(list.map((x) => x.act)),
    startedBy: count(told.map((x) => x.by)),
    nobodyStarted: told.filter((x) => !x.by).length,
    soonerMin: { median: late[Math.floor(late.length / 2)] ?? 0, most: late.at(-1) ?? 0, total: late.reduce((a, b) => a + b, 0) },
    sameThing: `${told.filter((x) => x.same).length} of ${told.filter((x) => x.same !== undefined).length}`,
    tooSoon: list.filter((x) => x.tooSoon).length,
  };
}

if (import.meta.main) {
  const [path, only] = process.argv.slice(2);
  if (!path) throw new Error("usage: bun scripts/pieces-shadow.ts <ducter.db> [taskId]");
  const db = new Database(path, { readonly: true });
  const ids = only ? [only] : (db.query("select distinct stream from events where kind = 'piece_shadow'").all() as { stream: string }[]).map((x) => x.stream.slice("shadow:".length));
  for (const id of ids) {
    const rows = (db.query("select seq, ts, stream, origin, kind, body from events where stream in (?, ?) or (kind = 'waiter' and body like ?) order by seq").all(`task:${id}`, `shadow:${id}`, `%${id}%`) as (Omit<Row, "body"> & { body: string })[]).map((r) => ({ ...r, body: JSON.parse(r.body) as Row["body"] }));
    const list = compare(rows, id);
    console.log(`\n${id}`);
    for (const x of list) console.log([x.at.slice(0, 16), x.act, x.why ?? "", x.piece ?? "", x.by ? `${x.by} after ${x.afterMin} min${x.same === undefined ? "" : x.same ? ", same thing" : ", another thing"}` : x.act === "told" ? "nobody" : "", x.tooSoon ? "TOO SOON" : ""].filter(Boolean).join("  "));
    console.log(JSON.stringify(sum(list), null, 1));
  }
}
