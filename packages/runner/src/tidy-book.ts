// D1303: what the tidy on this computer remembers between its passes (`<data>/tidy-book.json`), so that nothing stays
// without an end: since when each thing that stays has stayed and when it is tried again, what was only written down to go
// (it goes at a later pass, when nothing about it changed), and what went for good, until the home has it in its log.
import { chmod, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const HOUR = 3600_000;
/** What is new to go is written down by one pass and goes with a later one, this much after it at least. */
export const PLAN_MS = 50 * 60_000;
/** What went is kept here this long for a home that wasn't there to hear it. */
const GONE_KEEP_MS = 30 * 24 * HOUR;

export interface Went {
  /** Its own, so that the home writes it down once. */
  id: string;
  task: string;
  /** From the task's scratch folder; a container's name. */
  path: string;
  bytes: number;
  at: string;
  container?: true;
  /** Work saved out of a copy, and when it was saved. */
  saved?: string;
  /** Written down, and not finished yet. */
  halfway?: true;
  /** The very file it was to be. */
  sig?: string;
}
interface Stay {
  keep: string;
  since: number;
  tries?: number;
  next?: number;
  /** It took long and came to nothing: before `next` it isn't even looked at, and this is what it took then. */
  rest?: true;
  bytes?: number;
  /** What was found then, for a pass that doesn't look again yet. */
  why?: string;
  words?: string;
}
interface Book {
  stays: Record<string, Stay>;
  plans: Record<string, { at: number; seen: number; sig: string }>;
  gone: Went[];
  /** This computer's clock: when it was last read, and since when it went on without a jump. */
  clock?: { at: number; since: number };
  /** When a clock that was believed first saw each save. */
  saw?: Record<string, number>;
  /** Projects whose saved histories can't be cleared (object-pool.ts): when that was last tried, and last said. */
  stuck?: Record<string, { why: string; tried: number; said: number }>;
  /** What went left something in the shared repositories or the pools that wasn't cleared yet. */
  shed?: true;
}

const bookAt = (dataDir: string) => join(dataDir, "tidy-book.json");
/** One that can't be read is begun anew: what was written down to go is then written down again first. */
const parsed = (t: string): Partial<Book> => {
  try {
    return (JSON.parse(t) as Partial<Book> | null) ?? {};
  } catch {
    return {};
  }
};
const turns = new Map<string, Promise<unknown>>();
/** Reads the book, lets `f` change it, and writes it in one step: one at a time, since two passes may run side by side. */
export function withBook<T>(dataDir: string, f: (b: Book) => T): Promise<T> {
  const before = turns.get(dataDir) ?? Promise.resolve();
  const mine = before.catch(() => {}).then(async () => {
    const j = parsed(await readFile(bookAt(dataDir), "utf8").catch(() => ""));
    const b: Book = { stays: j.stays ?? {}, plans: j.plans ?? {}, gone: j.gone ?? [], ...(j.clock ? { clock: j.clock } : {}), ...(j.saw ? { saw: j.saw } : {}), ...(j.stuck ? { stuck: j.stuck } : {}), ...(j.shed ? { shed: true as const } : {}) };
    const was = JSON.stringify(b);
    const r = f(b);
    const now = JSON.stringify(b);
    if (now === was) return r;
    const tmp = `${bookAt(dataDir)}.tmp`;
    await writeFile(tmp, now, { mode: 0o600 });
    await chmod(tmp, 0o600).catch(() => {});
    await rename(tmp, bookAt(dataDir));
    return r;
  });
  turns.set(dataDir, mine.catch(() => {}));
  return mine;
}
/** The same where nothing can be written (a full disk): nothing is remembered, so nothing that has to be written down first goes. */
export const book = <T>(dataDir: string, f: (b: Book) => T): Promise<T> => withBook(dataDir, f).catch(() => f({ stays: {}, plans: {}, gone: [] }));

/** Whether what was written down to go may go now: an earlier pass wrote it, and it is the same. Writes it down when not. */
export function planned(b: Book, key: string, sig: string, now: number): boolean {
  const p = b.plans[key];
  if (p && p.sig === sig) return (p.seen = now), now - p.at >= PLAN_MS;
  b.plans[key] = { at: now, seen: now, sig };
  return false;
}
const JUMP_MS = 36 * HOUR;
export const BELIEVED_MS = 6 * HOUR;
/** Reads the clock. One that starts months off (no battery, no network yet) would make everything here old at once: after a jump it isn't believed for some hours. */
export function readClock(b: Book, now: number) {
  const c = b.clock;
  b.clock = c && now >= c.at - HOUR && now - c.at <= JUMP_MS ? { at: now, since: c.since } : { at: now, since: now };
  // Days that went by in one jump are no days kept: a computer that was off, or a clock put right, nobody can tell which.
  if (c && b.saw && now - c.at > JUMP_MS) for (const id in b.saw) b.saw[id]! += now - c.at;
}
/** The same as `planned`, for what goes for good: only by a clock that is believed. */
export const mayGo = (b: Book, key: string, sig: string, now: number): boolean => planned(b, key, sig, now) && !!b.clock && now - b.clock.since >= BELIEVED_MS;
/** Plans nobody came back to for a week. */
export function dropOldPlans(b: Book, now: number) {
  for (const [k, p] of Object.entries(b.plans)) if (now - p.seen > 7 * 24 * HOUR) delete b.plans[k];
  b.gone = b.gone.filter((g) => now - Date.parse(g.at) < GONE_KEEP_MS);
}

/** Since when this stays for this reason. One that couldn't go (`tried`) is tried again after an hour, then two, four, at most a day; one whose look took long (`slow`), after a day. */
export function stays(b: Book, key: string, keep: string, now: number, tried = false, slow = false): Stay {
  const was = b.stays[key];
  const s: Stay = was?.keep === keep ? was : { keep, since: now };
  if (tried) (s.tries = (s.tries ?? 0) + 1), (s.next = now + Math.min(24 * HOUR, HOUR * 2 ** (s.tries - 1))), delete s.rest;
  if (slow) (s.next = now + 24 * HOUR), (s.rest = true);
  return (b.stays[key] = s);
}
