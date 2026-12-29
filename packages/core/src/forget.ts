// What can be forgotten (D327, D1212): the one kind of entry whose words may leave the Log after they were written, and
// the digests from before that may tell of them. A backup keeps the words of these, and only these, apart from the
// Log's stretches (backup-pieces.ts), so what can be forgotten has to be known here before it is written.
import type { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { forgetFirstWordsIn } from "./first-words.ts";
import { writeDurable } from "./move-state.ts";
import { SPINE_FROZEN } from "./spine.ts";

/** The kind of an entry that couldn't be brought back: it holds its number, and nothing reads it. `line` in it: which one it was (`lineOf`), if its words can be forgotten. */
export const MISSING = "missing";
/** What the partner said with things read from the agents' records in it, or that could have them. Another kind joins here, with `without`. */
export const canForget = (kind: string, body: string): boolean => kind === "ai_msg" && body.includes('"first":') && Boolean((JSON.parse(body) as Bodies["ai_msg"]).first);
/**
 * One time the person had it forgotten: all of it, or what was read in one folder. A standing fact, never taken back: it is in
 * the Log's file and in every place, and holds for whatever turns up of before, whichever way of this home wrote it.
 */
export interface Forget {
  id: string;
  /** When it was said: by the clock, or by the newest entry there was when that is later. Only for entries that don't say whether they are after it (`Apart.done`). */
  until: string;
  /** Never by its name, as that is to be forgotten too: `folderMark`. */
  folder?: string;
  /** Where a "~" led then. */
  home?: string;
  /** What was missing there when it was said, each by its `lineOf`: before it, whatever time it turns out to be of. */
  also?: string[];
}
/** Words that can be forgotten, or a digest from before that may tell of them (`told`), as they lie by themselves in a backup. */
export interface Apart {
  /** The entry or the digest, by what never changes in it. */
  entry: string;
  /** When it was said. A digest: the first it may tell of, whenever it was made itself. */
  ts: string;
  /** What this is after already, by its id: only what isn't here is to be done to it still. */
  done: string[];
  told?: true;
  body: string;
}
/** What Try again found, until the next start puts it in (left-out.ts). `coming`: while it is being read; only a whole one gets the other name. */
export const againOf = (dir: string, coming?: true) => join(dir, "backup-work", coming ? "again.coming" : "again");
export const AGAIN_ROWS = "rows.json";
/** What it has of the Log: its rows, and what each of those with words is after. */
export interface AgainRows {
  rows: (string | number | null)[][];
  done: [seq: number, ids: string[]][];
}
/** What waits there for a start is forgotten in the same step as in the Log: `all` that is known by then is done to it. */
export function forgetAgain(dir: string, all: Forget[], now: string): void {
  const at = join(againOf(dir), AGAIN_ROWS);
  if (!existsSync(at)) return;
  try {
    const is = JSON.parse(readFileSync(at, "utf8")) as AgainRows;
    const done = new Map(is.done);
    const known = all.filter((f) => f.until !== UNREAD);
    const rows = is.rows.map((r) => ((d) => (d ? r.with(6, leftOf({ entry: lineOf(r[0] as number, r[1] as string, r[4] as string, r[5] as string), ts: r[1] as string, done: d, body: r[6] as string }, known, now)!.body) : r))(done.get(r[0] as number)));
    writeDurable(at, { rows, done: is.done } satisfies AgainRows);
  } catch {
    rmSync(at, { force: true }); // rather nothing than those words; the next Try again finds the rest
  }
}
/** One dated after now can't be told: it counts as before. */
export const covers = (f: Pick<Forget, "until" | "also">, { entry, ts }: Pick<Apart, "entry" | "ts">, now: string) => f.until === UNREAD || Boolean(f.also?.includes(entry)) || ts <= f.until || ts > now;
/** `until` of one that is in a place and that nobody could ever read, or that was never one: what it was about can't be told. Nothing at home goes for it, only what others left in the place and that isn't after it. */
export const UNREAD = "unread";
const folderMark = (id: string, path: string) => createHash("sha256").update(`${id} ${path}`).digest("hex").slice(0, 32);
/** What the person says now. `folder` absent: all of it. */
export function newForget(until: string, o: { folder?: string; home?: string; also?: string[] }, id = randomBytes(16).toString("hex")): Forget {
  const home = o.home ?? homedir();
  return { id, until, ...(o.also?.length ? { also: o.also } : {}), ...(o.folder ? { folder: folderMark(id, resolve(o.folder.replace(/^~(?=\/|$)/, home))), home } : {}) };
}
const isIn = (f: Forget) => (path: string) => {
  for (let p = path; ; p = dirname(p)) {
    if (folderMark(f.id, p) === f.folder) return true;
    if (p === dirname(p)) return false;
  }
};
function less(body: string, f: Forget): string {
  const b = JSON.parse(body) as Bodies["ai_msg"];
  // The everyday examples were read nowhere.
  if (!b.first?.look && !b.first?.starts.some((s) => s.from !== "everyday" && s.from !== "look")) return body;
  const next = forgetFirstWordsIn({ text: b.text, first: b.first, ...(b.inLang ? { inLang: b.inLang } : {}) }, { ...(f.folder ? { folder: isIn(f) } : {}), ...(f.home ? { home: f.home } : {}) });
  return next ? JSON.stringify({ ...b, ...next }) : body;
}
/** What may be left of it once all these are done to it. Undefined: nothing (which of a digest's lines are of what, nobody can tell). */
export function leftOf(a: Apart, all: Forget[], now: string): Apart | undefined {
  const more = all.filter((f) => !a.done.includes(f.id));
  if (!more.length) return a;
  const its = more.filter((f) => covers(f, a, now));
  return a.told && its.length ? undefined : { ...a, done: [...a.done, ...more.map((f) => f.id)].sort(), body: its.reduce(less, a.body) };
}
/** An entry by what never changes in it. */
export const lineOf = (seq: number, ts: string, origin: string, kind: string) => createHash("sha256").update(`${seq}\n${ts}\n${origin}\n${kind}`).digest("hex").slice(0, 32);

export interface Forgettable {
  now: (Apart & { seq: number })[];
  told: Apart[];
  /** Entries that a digest may tell too much of: also the ones that were lost, as they can be of any kind. */
  over: number[];
  forgets: Forget[];
}
const has = (db: Database, table: string) => Boolean(db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
const digest = (r: { id: string; created: string }) => `digest ${r.id} ${r.created}`;
/**
 * Digests of the conversation that were written before digests left out what can be forgotten (`clean`), over an entry that
 * can be: they may tell of it. Another partner's (`<id>/…`) are of another conversation.
 */
const DIGESTS = "SELECT id, created, from_seq, to_seq, body, (SELECT min(ts) FROM events WHERE seq IN (SELECT seq FROM can) AND seq BETWEEN from_seq AND to_seq) AS first FROM spine WHERE id NOT LIKE '%/%' AND json_extract(body, '$.clean') IS NULL AND EXISTS (SELECT 1 FROM can WHERE seq BETWEEN from_seq AND to_seq)";
const of = (seqs: number[]) => `WITH can(seq) AS (SELECT value FROM json_each('${JSON.stringify(seqs)}')) `;

export const forgetsIn = (db: Database): Forget[] => (has(db, "forgets") ? (db.query("SELECT id, until, folder, home, also FROM forgets ORDER BY id").all() as { id: string; until: string; folder: string | null; home: string | null; also: string | null }[]).map(({ id, until, folder, home, also }) => ({ id, until, ...(also ? { also: JSON.parse(also) as string[] } : {}), ...(folder ? { folder } : {}), ...(home ? { home } : {}) })) : []);
/** The ones that are missing here and had words that can be forgotten. */
export const goneIn = (db: Database): string[] => (db.query("SELECT json_extract(body, '$.line') FROM events WHERE kind = ? AND json_extract(body, '$.line') IS NOT NULL").values(MISSING) as [string][]).map(([x]) => x);
export function wordsIn(db: Database): Forgettable {
  const forgets = forgetsIn(db);
  const done = forgets.map((f) => f.id);
  const rows = (db.query(`SELECT seq, ts, origin, kind, body FROM events WHERE kind = 'ai_msg' AND body LIKE '%"first":%' ORDER BY seq`).all() as { seq: number; ts: string; origin: string; kind: string; body: string }[]).filter((r) => canForget(r.kind, r.body));
  const now = rows.map(({ seq, ts, origin, kind, body }) => ({ entry: lineOf(seq, ts, origin, kind), seq, ts, done, body }));
  const over = [...rows, ...(db.query("SELECT seq FROM events WHERE kind = ?").all(MISSING) as { seq: number }[])].map((r) => r.seq);
  const told = has(db, "spine") ? (db.query(of(over) + DIGESTS).all() as { id: string; created: string; first: string; body: string }[]).map((r): Apart => ({ entry: digest(r), ts: r.first, done, told: true, body: r.body })) : [];
  return { now, told, over, forgets };
}
/** In a copy of the small tables (backup-home.ts): those digests hold their place, and their words are apart. */
export function emptyDigests(db: Database, seqs: number[]): void {
  if (!has(db, "spine")) return;
  db.exec(`${of(seqs)}UPDATE spine SET body = '' WHERE id IN (SELECT id FROM (${DIGESTS}))`);
  noReasons(db, seqs);
}
/** Why a digest was turned down can quote it. */
const noReasons = (db: Database, seqs: number[]) => db.exec(`${of(seqs)}UPDATE spine_attempts SET reasons = '[]' WHERE EXISTS (SELECT 1 FROM can WHERE seq BETWEEN from_seq AND to_seq)`);
/** And what fills them again. Without its words one goes: it was forgotten, and what it told of is still in the Log. So does one past `upto`: it is of another Log, and this one makes its own. */
export async function fillDigests(db: Database, upto: number, words: (entry: string) => Promise<string | undefined>): Promise<void> {
  if (!has(db, "spine")) return;
  for (const t of ["spine", "spine_attempts"]) db.query(`DELETE FROM ${t} WHERE to_seq > ?`).run(upto);
  for (const r of db.query("SELECT id, created FROM spine WHERE body = ''").all() as { id: string; created: string }[]) {
    const body = await words(digest(r));
    if (body === undefined) db.query("DELETE FROM spine WHERE id = ?").run(r.id);
    else db.query("UPDATE spine SET body = ? WHERE id = ?").run(body, r.id);
  }
}
/** Written down, and the digests that may tell of it go. */
export function noteForgets(db: Database, some: Forget[], now?: string, had: string[] = []): void {
  db.exec("CREATE TABLE IF NOT EXISTS forgets (id TEXT PRIMARY KEY, until TEXT NOT NULL, folder TEXT, home TEXT, also TEXT)");
  for (const f of some) db.query("INSERT OR IGNORE INTO forgets (id, until, folder, home, also) VALUES (?, ?, ?, ?, ?)").run(f.id, f.until, f.folder ?? null, f.home ?? null, f.also ? JSON.stringify(f.also) : null);
  if (!now || !has(db, "spine")) return;
  const { told, over } = wordsIn(db);
  db.exec("DROP TRIGGER IF EXISTS spine_frozen_delete");
  for (const t of told) if (!leftOf({ ...t, done: had }, some.filter((f) => f.until !== UNREAD), now)) db.query("DELETE FROM spine WHERE 'digest ' || id || ' ' || created = ?").run(t.entry);
  db.exec(SPINE_FROZEN);
  noReasons(db, over);
}
