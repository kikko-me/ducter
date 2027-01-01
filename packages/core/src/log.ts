// The Log: append-only SQLite event store with gapless seq and two FTS5 indexes: trigram (exact
// substrings, any language) and CJK bigrams (BM25 ranking that works for Chinese; search.ts).
// The same database holds the spine: the frozen digests of the channel (spine.ts).
//
// Migrations run on open, by PRAGMA user_version:
//   1: the bigram index (back-filled from every indexed event) and the spine tables.
//
// A new schema takes two releases (D1300). First one that can open it (OPENS_SCHEMA) and still writes the old one, then,
// once people have that, one that brings Logs to it (SCHEMA_VERSION). So the release before can always take over from
// one that doesn't run, in a container or on a server. A Log past OPENS_SCHEMA is refused before anything is written.
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { memoryHere } from "./memory-here.ts";
import { Database } from "bun:sqlite";
import { chmodSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import type { EventKind, LogEvent } from "@ducter/protocol";
import type { AppendInput, LogStore, SpineStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { createReadLog } from "./kept.ts";
import { bigramQuery, fuseRanks, indexText } from "@ducter/protocol/src/search.ts";
import { movedReader, readMoves } from "./home-moves.ts";
import { type Forget, forgetAgain, forgetsIn, goneIn, leftOf, newForget, noteForgets, wordsIn, UNREAD } from "./forget.ts";
import { FROM_LINES, FROM_TYPED, fromMarks, LINES, openTaskLines, schemaOf, TYPED_TEXT } from "./log-lines.ts";
import { createStartReads, type Row, type StartReads } from "./log-start.ts";
import { openSpine, SPINE_SCHEMA } from "./spine.ts";

export interface SqliteLog extends LogStore {
  /** Frozen digests of the channel, in this database. */
  spine: SpineStore;
  /** D1242: Ducter is up: what its start held of the Log (`log-start.ts`) is let go. */
  started(): void;
  close(): void;
}

export const SCHEMA_VERSION = 2;
/** The newest schema this Ducter can open and write: raised a release before SCHEMA_VERSION is. */
export const OPENS_SCHEMA = 2;
/** How a Ducter ends that is older than its Log: nobody should count it as one that crashed (docker/keep.py). */
export const EXIT_OLDER = 78;

export class NewerLog extends Error {
  constructor(zh = /^zh/i.test(process.env.DUCTER_LOCALE || process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "")) {
    super(
      zh
        ? `这个 Ducter（${DUCTER_VERSION}）比存下这些对话的那个旧，打不开，所以什么都没动。换上更新的版本再启动。`
        : `This Ducter (${DUCTER_VERSION}) is older than the one that kept this conversation and can't open it, so nothing was changed. Start it with a newer version.`,
    );
  }
}

/** Throws for a Log that a newer Ducter brought further than this one knows. Only reads. */
function refuseNewer(db: Database): void {
  if ((db.query("PRAGMA user_version").get() as { user_version: number }).user_version > OPENS_SCHEMA) throw new NewerLog();
}
/** The same for a folder, before a start touches anything in it. */
export function refuseNewerLog(path: string): void {
  if (!existsSync(path)) return;
  using db = new Database(path, { readwrite: true });
  refuseNewer(db);
}
/** The schema a Log is at; undefined where there is none. Only reads. */
export function schemaIn(path: string): number | undefined {
  if (!existsSync(path)) return undefined;
  using db = new Database(path, { readwrite: true });
  return (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
}
const CANDIDATES = 50; // per ranked list, before fusion

const MAX_INDEXED_CHARS = 16_000;

/** Views with no words of their own to search: a hit lands on the source (D667's info line has none). D838: a task card's title and line are searchable in the conversation. */
const DERIVED_KINDS = new Set(["subject_info", /* D1212: a number held for an entry that was lost */ "missing"]);

/** Collects searchable text from an event body (skips raw harness payloads). */
export function textOf(body: unknown): string {
  const out: string[] = [];
  let size = 0;
  const walk = (v: unknown, key?: string) => {
    if (size > MAX_INDEXED_CHARS || key === "raw") return;
    if (typeof v === "string") {
      out.push(v);
      size += v.length;
    } else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(body);
  return out.join("\n").slice(0, MAX_INDEXED_CHARS);
}

/** What the search indexes hold of one event; empty: nothing. */
const indexed = (kind: string, body: unknown) => (DERIVED_KINDS.has(kind) ? "" : textOf(body));

/** Rows in place of ones that only held their number (`held`: that kind), search too. Some at a time: Ducter may be writing. */
export function putRows(db: Database, rows: [number, ...(string | number | null)[]][], held: string): void {
  const put = db.prepare("UPDATE events SET ts = ?, persona = ?, stream = ?, origin = ?, kind = ?, body = ?, supersedes = ? WHERE seq = ? AND kind = ?");
  const fts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
  const bg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
  for (let i = 0; i < rows.length; i += 200)
    db.transaction(() => {
      for (const [seq, ...r] of rows.slice(i, i + 200)) {
        if (!put.run(...r, seq, held).changes) continue;
        const text = indexed(r[4] as string, JSON.parse(r[5] as string));
        if (text) fts.run(seq, text), bg.run(seq, indexText(text));
      }
    })();
}

/** Forgotten: written down for good (forget.ts), and gone from every entry here it holds for, search and digests too. `done`: what an entry is after already; `had`: what all that was here is. */
export function forgetIn(db: Database, some: Forget[], now = new Date().toISOString(), had: string[] = [], done = new Map<number, string[]>()): void {
  for (const { seq, ...w } of wordsIn(db).now) {
    const body = leftOf({ ...w, done: done.get(seq) ?? had }, some.filter((f) => f.until !== UNREAD), now)!.body;
    if (body === w.body) continue;
    db.query("UPDATE events SET body = ? WHERE seq = ?").run(body, seq);
    db.query("DELETE FROM events_fts WHERE rowid = ?").run(seq);
    db.query("DELETE FROM events_bg WHERE rowid = ?").run(seq);
    const text = textOf(JSON.parse(body));
    if (text) db.query("INSERT INTO events_fts (rowid, text) VALUES (?, ?)").run(seq, text), db.query("INSERT INTO events_bg (rowid, text) VALUES (?, ?)").run(seq, indexText(text));
  }
  noteForgets(db, some, now, had);
}

/**
 * The one way words from outside come into a Log (a backup that comes back, Try again): `put`, and in the same step everything that
 * was ever forgotten, as it is in this Log and as the place has it (`told`), is done to all that isn't after it. What is after a forget
 * is never judged by a clock: what was here is after all this Log knew (`had`), and what comes says for itself what it is after
 * (`Apart.done`; `put` returns it by number), and a forget what was missing when it was said (`Forget.also`). Only between two ways of one home, which have no order, does the time decide; by the
 * newest entry when the clock is behind it.
 */
export function bringWords(db: Database, put: () => Map<number, string[]>, told: Forget[], had = forgetsIn(db).map((f) => f.id)): void {
  db.transaction(() => {
    const done = put();
    const own = forgetsIn(db);
    const last = (db.query("SELECT max(ts) AS ts FROM events").get() as { ts: string | null }).ts ?? "";
    const now = new Date().toISOString();
    forgetIn(db, [...own, ...told.filter((f) => !own.some((x) => x.id === f.id))], last > now ? last : now, had, done);
  })();
}

/** Search made again for a Log whose events were put in by themselves (D1212, a backup). Nothing else has it open. */
export function indexEvents(db: Database, said?: (seq: number) => void): void {
  const fts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
  const bg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
  const next = db.query("SELECT seq, kind, body FROM events WHERE seq > ? ORDER BY seq LIMIT 2000");
  for (let at = 0; ; ) {
    const rows = next.all(at) as Pick<Row, "seq" | "kind" | "body">[];
    if (!rows.length) return;
    db.transaction(() => {
      for (const r of rows) {
        const text = indexed(r.kind, JSON.parse(r.body));
        if (text) fts.run(r.seq, text), bg.run(r.seq, indexText(text));
      }
    })();
    at = rows.at(-1)!.seq;
    said?.(at);
  }
}

/**
 * D1178: what a start looks for among the task events: the keys recovery reads (a session id, a switch, what a task
 * was owed) and the name of a review's report. A few thousand rows carry one; hel has 265,000 that don't, and walking
 * them all, once per reader, was half of its 42 s start. A partial index holds just the marked ones.
 * A reader asking for a key that isn't here still gets its answer, from the walk.
 */
export const MARKED_KEYS = ["sessionId", "accountMoved", "compaction_ended", "switched", "folder", "owed", "carried", "handedBack", "unsent", "open", "letGo", "settled", "heard", "waits", "goOn", "stands", "line", "stall"] as const;
export const MARKED_TEXT = "review_report";
// Literal, never bound: SQLite uses a partial index only when the query repeats its condition word for word.
const MARKED = `kind = 'task_event' AND (${[...MARKED_KEYS.map((k) => JSON.stringify(k)), MARKED_TEXT].map((x) => `instr(body, '${x}') > 0`).join(" OR ")})`;
const MARKED_INDEX = `CREATE INDEX events_marked ON events(seq) WHERE ${MARKED}`;
const markedKeys: ReadonlySet<string> = new Set(MARKED_KEYS);
/** Marks no Ducter wrote before a day: until the tasks' own lines are whole, nothing older is walked for one. */
const SINCE: Record<string, string> = { endedByPerson: "2026-12-26" }; // D1214, 2026-12-28

/**
 * D1190: everything that isn't a task event, whole, kept together by kind. A start rebuilds its state from these, and
 * in the file they lie scattered among the task events and the search text (hel: 100 MB in 2.7 GB): once the machine
 * had let the file go from memory, each row was its own trip to the disk (14.6 s of reads; 1.0 s from here).
 */
const FACTS = "kind <> 'task_event'";
const FACTS_INDEX = `CREATE INDEX events_facts ON events(kind, seq, ts, persona, stream, origin, body, supersedes) WHERE ${FACTS}`;

/**
 * D1214: the words said to a task. Every reading of where its work stands asks for them, and a task's stream holds
 * tens of thousands of steps (28,000 of them: 190 ms a read, below 1 ms from here).
 */
export const WORDS_TEXTS = ['"role":"user"', '"notHere"'] as const;
const WORDS = `kind = 'task_event' AND (${WORDS_TEXTS.map((x) => `instr(body, '${x}') > 0`).join(" OR ")})`;
const WORDS_INDEX = `CREATE INDEX events_words ON events(stream, seq) WHERE ${WORDS}`;
const wordsTexts: ReadonlySet<string> = new Set(WORDS_TEXTS);

/**
 * D1205: reads what a start reads, so the file's pages are in the machine's memory when the next process opens it. Run
 * by the update's helper while the old Ducter still serves, so its time is nobody's wait. Read only, in short steps
 * (none holds back the Log's own writing), and over after `ms`. Whatever goes wrong, the start only reads for itself.
 */
export function readAhead(path: string, ms = 40_000, now: () => number = Date.now): { steps: number; all: boolean } {
  let steps = 0;
  let db: Database | undefined;
  try {
    if (!existsSync(path)) return { steps, all: false };
    db = new Database(path, { readonly: true });
    const end = now() + ms;
    const step = (sql: string, ...args: (string | number)[]) => (db!.query(sql).get(...args), steps++, now() < end);
    const kinds = (db.query(`SELECT DISTINCT kind FROM events INDEXED BY events_facts WHERE ${FACTS}`).all() as { kind: string }[]).map((r) => r.kind);
    for (const k of kinds) if (!step(`SELECT sum(length(body)) FROM events INDEXED BY events_facts WHERE ${FACTS} AND kind = ?`, k)) return { steps, all: false };
    // D1242: the tasks' own lines, together; a Log that has none yet has only their marks.
    const lines = db.query("SELECT 1 FROM sqlite_master WHERE name = 'task_lines_fill'").get() && (db.query("SELECT left FROM task_lines_fill").get() as { left: number } | null)?.left === 0;
    if (!step(lines ? "SELECT sum(length(body)) FROM task_lines" : `SELECT sum(length(body)) FROM events INDEXED BY events_marked WHERE ${MARKED}`)) return { steps, all: false };
    // One task's own reads go row by row: the rows themselves, newest first.
    const by = 5000;
    for (let h = (db.query("SELECT COALESCE(MAX(seq), 0) AS h FROM events").get() as { h: number }).h; h > 0; h -= by)
      if (!step(`SELECT sum(length(body)) FROM events WHERE seq > ? AND seq <= ? AND ${FACTS}`, h - by, h)) return { steps, all: false };
    return { steps, all: true };
  } catch {
    return { steps, all: false };
  } finally {
    db?.close();
  }
}

/** Free pages are overwritten at a forget up to this much, so it never holds the home up; more than this is only what was freed before D1246. */
const WASH_MAX = 64 << 20;

/** The index as this version means it: made once, made again when the marks change. False: read without it. */
function ownIndex(db: Database, name: string, sql: string): boolean {
  try {
    const now = (db.query("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?").get(name) as { sql: string } | null)?.sql;
    if (now !== sql) db.transaction(() => db.exec(`DROP INDEX IF EXISTS ${name}; ${sql};`))();
    return true;
  } catch (err) {
    console.warn(`[log] the index ${name} couldn't be made, so a start reads slower: ${(err as Error).message}`);
    return false;
  }
}

/** For tests: every read of a Log in this process, its answer, and whether it came from what the start holds. */
export const watchReads: { fn?: (q: Parameters<LogStore["read"]>[0], got: LogEvent[], held: boolean, path: string) => void } = {};

/**
 * D1261: what the Log keeps of its own file in memory. SQLite's 2 MB held less than one turn reads (the last
 * lines of the conversation, one to a page, spread over the file), so every turn leaned on the system's file
 * cache. A backup on a NAS empties that, and each page then cost a seek with the whole home standing still.
 * A ceiling, filled as pages are read, not taken at the start: a sixty-fourth of the memory there is, at most 64 MB.
 */
export const logCacheKb = (memory: number) => Math.round(Math.min(64, Math.max(4, memory / 64 / 1024 / 1024)) * 1024);

export function openLog(opts: { path: string; persona: string; clock?: Clock; /** D1242: a start goes on: what it reads whole is read once, until `started()`. */ starting?: boolean }): SqliteLog {
  const clock = opts.clock ?? realClock;
  const db = new Database(opts.path, { create: true });
  try {
    refuseNewer(db);
  } catch (err) {
    db.close();
    throw err;
  }
  // The Log is every conversation: owner-only, like devices.db and mcp.secret. SQLite creates
  // -wal/-shm with the main file's mode, so it is set before WAL is on (and fixed on old installs).
  const ownerOnly = () => {
    for (const f of [opts.path, `${opts.path}-wal`, `${opts.path}-shm`])
      try {
        if (existsSync(f)) chmodSync(f, 0o600);
      } catch {
        /* not ours to change (e.g. a read-only copy) */
      }
  };
  if (opts.path !== ":memory:") ownerOnly();
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;");
  db.exec(`PRAGMA cache_size = -${logCacheKb(memoryHere())}`);
  const came = schemaOf(db); // D1273: as the last start left it, before this one adds anything
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY,
      ts TEXT NOT NULL,
      persona TEXT NOT NULL,
      stream TEXT NOT NULL,
      origin TEXT NOT NULL,
      kind TEXT NOT NULL,
      body TEXT NOT NULL,
      supersedes INTEGER
    );
    CREATE INDEX IF NOT EXISTS events_stream ON events(stream, seq);
    CREATE INDEX IF NOT EXISTS events_kind ON events(kind, seq);
    CREATE INDEX IF NOT EXISTS events_stream_kind ON events(stream, kind, seq);
    CREATE TABLE IF NOT EXISTS session_links (task TEXT PRIMARY KEY, device TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, state TEXT) WITHOUT ROWID;
    CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(text, tokenize = 'trigram');
  `);
  const version = (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (version < 1) {
    db.transaction(() => {
      db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS events_bg USING fts5(text, tokenize = 'unicode61 remove_diacritics 2');");
      db.exec(SPINE_SCHEMA);
      // Back-fill the bigram index from the text the trigram index already holds.
      const add = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
      for (const r of db.query("SELECT rowid, text FROM events_fts").all() as { rowid: number; text: string }[]) add.run(r.rowid, indexText(r.text));
      db.exec("PRAGMA user_version = 1");
    })();
  }
  if (version < 2) {
    // D838: the conversation's task cards became searchable (their title and line). A Log written
    // before this never indexed them: index every one now, so an older card is found too.
    db.transaction(() => {
      const rows = db.query("SELECT seq, body FROM events WHERE kind = 'subject_card'").all() as { seq: number; body: string }[];
      const addFts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
      const addBg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
      for (const r of rows) {
        const text = textOf(JSON.parse(r.body));
        if (!text) continue;
        if (!db.query("SELECT 1 AS one FROM events_fts WHERE rowid = ?").get(r.seq)) addFts.run(r.seq, text);
        if (!db.query("SELECT 1 AS one FROM events_bg WHERE rowid = ?").get(r.seq)) addBg.run(r.seq, indexText(text));
      }
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    })();
  }

  // D1246: what is forgotten is overwritten, in the search indexes too (they keep the words themselves).
  for (const t of ["events_fts", "events_bg"])
    try {
      if (!(db.query(`SELECT v FROM ${t}_config WHERE k = 'secure-delete'`).get() as { v: number } | null)?.v) db.exec(`INSERT INTO ${t}(${t}, rank) VALUES ('secure-delete', 1)`);
    } catch (err) {
      console.warn(`[log] ${t} can't overwrite what is forgotten here: ${(err as Error).message}`); // an SQLite before 3.42
    }
  /** Words were forgotten, and the write-ahead file may still hold them. */
  let toWash = false;
  /** The files forget too: the pages freed before secure_delete was on, then the write-ahead file. Never waits for another reader. */
  const wash = () => {
    try {
      db.exec("PRAGMA busy_timeout = 0");
      const free = (db.query("PRAGMA freelist_count").get() as { freelist_count: number }).freelist_count * (db.query("PRAGMA page_size").get() as { page_size: number }).page_size;
      if (free && free <= WASH_MAX) lines.through(() => db.exec(`CREATE TABLE forget_wash (b); INSERT INTO forget_wash VALUES (zeroblob(${free})); DROP TABLE forget_wash;`));
      toWash = !!(db.query("PRAGMA wal_checkpoint(TRUNCATE)").get() as { busy: number }).busy;
    } catch {
      /* somebody else is at the Log: tried again in a while, and at the close */
    } finally {
      db.exec("PRAGMA busy_timeout = 5000");
    }
  };

  let washing: ReturnType<typeof setTimeout> | undefined;
  /** Once for all that is forgotten together, then every 30 s while somebody is in the way. */
  const washLater = (ms: number) => {
    clearTimeout(washing);
    washing = setTimeout(() => {
      wash();
      if (toWash) washLater(30_000);
    }, ms);
    washing.unref?.();
  };

  const washSoon = () => ((toWash = true), washLater(0));

  const hasMarked = ownIndex(db, "events_marked", MARKED_INDEX);
  const hasFacts = ownIndex(db, "events_facts", FACTS_INDEX);
  const hasWords = ownIndex(db, "events_words", WORDS_INDEX);
  const spine = openSpine(db, clock);
  const lines = openTaskLines(db, !!opts.starting, came);
  let filling: ReturnType<typeof setTimeout> | undefined;
  /** A step at a time, with most of the time left to everything else. */
  const fillLines = () => {
    filling = undefined;
    const t = performance.now();
    try {
      if (!lines.fill()) return;
    } catch (err) {
      return console.warn(`[log] the tasks' own lines wait for the next start: ${(err as Error).message}`);
    }
    filling = setTimeout(fillLines, Math.min(2_000, Math.max(75, 3 * (performance.now() - t)))); // a slow disk is left to the others too
    filling.unref?.();
  };

  const insert = db.prepare(
    "INSERT INTO events (seq, ts, persona, stream, origin, kind, body, supersedes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertFts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
  const insertBg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
  const maxSeq = db.query("SELECT COALESCE(MAX(seq), 0) AS h FROM events");
  let headSeq = (maxSeq.get() as { h: number }).h;

  const listeners = new Set<(e: LogEvent) => void>();
  // Delivery is queued so every listener sees events in seq order, even when a listener appends.
  const pending: LogEvent[] = [];
  let dispatching = false;
  const dispatch = (e: LogEvent) => {
    pending.push(e);
    if (dispatching) return;
    dispatching = true;
    try {
      while (pending.length) {
        const next = pending.shift()!;
        for (const fn of [...listeners]) {
          try {
            fn(next);
          } catch (err) {
            console.error(`[log] listener failed on ${next.kind}#${next.seq}:`, err);
          }
        }
      }
    } finally {
      dispatching = false;
    }
  };

  // D1211: what happened on "local" before Ducter moved here happened on the computer it left.
  const moved = movedReader(readMoves(db));
  const toEvent = (r: Row): LogEvent => {
    const e: LogEvent = {
      seq: r.seq,
      ts: r.ts,
      persona: r.persona,
      stream: r.stream,
      origin: r.origin as LogEvent["origin"],
      kind: r.kind as EventKind,
      body: (moved ? moved(r.seq, r.kind, r.body) : JSON.parse(r.body)) as LogEvent["body"],
    };
    if (r.supersedes != null) e.supersedes = r.supersedes;
    return e;
  };

  /** The first event of a day or later, by its place. */
  const firstOn = (day: string): number => {
    const tsAt = db.query("SELECT ts FROM events WHERE seq >= ? ORDER BY seq LIMIT 1");
    let lo = 1;
    let hi = headSeq + 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((tsAt.get(mid) as { ts: string } | null)?.ts! < day) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const dataVersion = db.query("PRAGMA data_version");
  let start: StartReads | undefined = opts.starting
    ? createStartReads({
        load: (kind) => db.query(`SELECT * FROM ${hasFacts ? "events INDEXED BY events_facts" : "events"} WHERE ${FACTS} AND kind = ? ORDER BY seq`).all(kind) as Row[],
        version: () => (dataVersion.get() as { data_version: number }).data_version,
        toEvent: (r) => toEvent(r),
      })
    : undefined;

  const write = db.transaction((e: LogEvent, json: string) => {
    // Seq is taken inside the write transaction, so it stays gapless and unique.
    e.seq = (maxSeq.get() as { h: number }).h + 1;
    insert.run(e.seq, e.ts, e.persona, e.stream, e.origin, e.kind, json, e.supersedes ?? null);
    const text = indexed(e.kind, e.body);
    if (text) {
      insertFts.run(e.seq, text);
      insertBg.run(e.seq, indexText(text));
    }
  });

  // D1279: which views read what, so an event makes only those again that would have read it.
  const reads = createReadLog();

  const read: LogStore["read"] = (q = {}) => {
    const held = start?.read(q);
    if (held) return watchReads.fn?.(q, held, true, opts.path), reads.read(q, held), held;
    // The one start that comes before the lines are whole: its marks by their index, its newest mark where it can be.
    const late = q.lines && !q.stream && q.has?.length && q.fromSeq === 0 && q.limit === Number.MAX_SAFE_INTEGER && !lines.whole() ? q.has.filter((k) => SINCE[k]) : [];
    if (late?.length && hasMarked) {
      const rest = q.has!.filter((k) => !SINCE[k]);
      const found = new Map<number, LogEvent>();
      if (rest.length) for (const e of read({ ...q, has: rest })) found.set(e.seq, e);
      for (const k of late) for (const e of read({ ...q, has: [k], fromSeq: Math.max(1, firstOn(SINCE[k]!)) })) found.set(e.seq, e);
      return [...found.values()].sort((a, b) => a.seq - b.seq);
    }
    const { stream, fromSeq, beforeSeq, limit = 1000, kinds, origin, has, text, lines: own } = q;
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (stream) (where.push("stream = ?"), args.push(stream));
    if (fromSeq != null) (where.push("seq >= ?"), args.push(fromSeq));
    if (beforeSeq != null) (where.push("seq < ?"), args.push(beforeSeq));
    if (origin) (where.push("origin = ?"), args.push(origin));
    // D1079 (after D1060): a stream with kinds seeks events_stream_kind, so neither every event of
    // the kind (hel: 132k task events walked per task) nor every event of a huge stream (hel: 71k in
    // "channel" for its 587 questions, 64-88 ms a read) is walked.
    if (kinds?.length) (where.push(`kind IN (${kinds.map(() => "?").join(",")})`), args.push(...kinds));
    // D1055: a key the caller needs, matched in SQLite so the rows without it are never parsed.
    if (has?.length) (where.push(`(${has.map(() => "instr(body, ?) > 0").join(" OR ")})`), args.push(...has.map((k) => JSON.stringify(k))));
    if (text) (where.push("instr(body, ?) > 0"), args.push(text));
    // D1242: only what was said to a task or noted about it, never its agent's own steps.
    const ofLines = !!own && kinds?.length === 1 && kinds[0] === "task_event";
    // D1178: every task's events at once, for marks the index holds (fewer still than the lines). One task's own go by its stream.
    const marked = hasMarked && !stream && kinds?.length === 1 && kinds[0] === "task_event" && (has?.length ? has.every((k) => markedKeys.has(k)) : text === MARKED_TEXT);
    if (marked) where.push(MARKED);
    // D1205: the channel's whole history of a kind too (a start's reads): nearly all of such a kind is the channel's,
    // and by the stream's own index each row is its own trip to the disk.
    const whole = stream === "channel" && fromSeq === 0 && limit === Number.MAX_SAFE_INTEGER;
    const facts = hasFacts && (!stream || whole) && !!kinds?.length && !kinds.includes("task_event");
    if (facts) where.push(FACTS);
    const ask = (from: string, more: string[]): Row[] => {
      const all = [...where, ...more];
      const cond = all.length ? `WHERE ${all.join(" AND ")}` : "";
      // With a start point read forward; otherwise return the latest `limit` events, oldest first.
      const sql =
        fromSeq != null
          ? `SELECT * FROM ${from} ${cond} ORDER BY seq ASC LIMIT ?`
          : `SELECT * FROM (SELECT * FROM ${from} ${cond} ORDER BY seq DESC LIMIT ?) ORDER BY seq ASC`;
      return db.query(sql).all(...args, limit) as Row[];
    };
    // D1273: a mark few lines carry, in every task: only the lines that have it are gone through.
    const few = ofLines && !stream ? (has?.length ? has.map((k) => JSON.stringify(k)) : text ? [text] : []) : [];
    const said = hasWords && !!stream && kinds?.length === 1 && kinds[0] === "task_event" && !!text && wordsTexts.has(text);
    const rows =
      (few.length ? lines.read(() => (lines.marked(few) ? ask(fromMarks(few), []) : undefined)) : undefined) ??
      (ofLines && !marked ? lines.read(() => ask(text === TYPED_TEXT && lines.typed() ? FROM_TYPED : FROM_LINES, [])) : undefined) ??
      ask(said ? "events INDEXED BY events_words" : marked ? "events INDEXED BY events_marked" : facts ? "events INDEXED BY events_facts" : "events", [...(ofLines ? [LINES] : []), ...(said ? [WORDS] : [])]);
    const got = rows.map(toEvent);
    watchReads.fn?.(q, got, false, opts.path);
    reads.read(q, got);
    return got;
  };

  return {
    append<K extends EventKind>(input: AppendInput<K>): LogEvent<K> {
      const e: LogEvent<K> = {
        seq: 0, // assigned in write()
        ts: new Date(clock.now()).toISOString(),
        persona: input.persona ?? opts.persona,
        stream: input.stream,
        origin: input.origin,
        kind: input.kind,
        body: input.body,
      };
      if (input.supersedes != null) e.supersedes = input.supersedes;
      const json = JSON.stringify(e.body);
      write.immediate(e as LogEvent, json); // another program writing just now is waited for, never an error
      headSeq = e.seq;
      start?.wrote({ seq: e.seq, ts: e.ts, persona: e.persona, stream: e.stream, origin: e.origin, kind: e.kind, body: json, supersedes: e.supersedes ?? null });
      reads.wrote(e as LogEvent, json);
      dispatch(e as LogEvent);
      return e;
    },

    read,
    wouldRead: (q) => reads.read(q),

    words(fromSeq, beforeSeq, steps) {
      const step = `(kind = 'task_event' AND instr(body, '"role":"tool"') > 0)`;
      return (db.query(`SELECT seq, stream, kind, body AS text, ${step} AS step FROM events WHERE seq >= ? AND seq < ? AND (NOT ${step}${steps ? " OR instr(body, 'scratch/') > 0" : ""})`).all(fromSeq, beforeSeq) as { seq: number; stream: string; kind: string; step: number; text: string }[]).map((x) => ({ ...x, step: !!x.step }));
    },

    search(query, { stream, limit = 20, beforeSeq } = {}) {
      const terms = query.trim().split(/\s+/).filter(Boolean);
      if (!terms.length) return [];
      const scope: string[] = [];
      const scopeArgs: (string | number)[] = [];
      if (stream) (scope.push("AND e.stream = ?"), scopeArgs.push(stream));
      if (beforeSeq != null) (scope.push("AND e.seq < ?"), scopeArgs.push(beforeSeq));
      const where = scope.join(" ");

      // 1. Exact: every term as a substring, newest first. Trigram MATCH; terms shorter than 3
      //    chars (common in Chinese) cannot use it, so those fall back to LIKE.
      const args: (string | number)[] = [];
      let match: string;
      if (terms.every((t) => [...t].length >= 3)) {
        match = "events_fts MATCH ?";
        args.push(terms.map((t) => `"${t.replaceAll('"', '""')}"`).join(" AND "));
      } else {
        match = terms.map(() => "events_fts.text LIKE ? ESCAPE '\\'").join(" AND ");
        for (const t of terms) args.push(`%${t.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
      }
      const exact = db
        .query(`SELECT e.seq, e.kind FROM events_fts JOIN events e ON e.seq = events_fts.rowid WHERE ${match} ${where} ORDER BY e.seq DESC LIMIT ?`)
        .all(...args, ...scopeArgs, CANDIDATES) as { seq: number; kind: string }[];

      // 2. Ranked: BM25 over CJK bigrams and words, any term matching.
      const q = bigramQuery(query);
      let ranked: { seq: number; kind: string }[] = [];
      if (q) {
        try {
          ranked = db
            .query(`SELECT e.seq, e.kind FROM events_bg JOIN events e ON e.seq = events_bg.rowid WHERE events_bg MATCH ? ${where} ORDER BY bm25(events_bg) LIMIT ?`)
            .all(q, ...scopeArgs, CANDIDATES) as { seq: number; kind: string }[];
        } catch {
          ranked = []; // a query FTS5 can't parse: the exact list still answers
        }
      }
      if (!exact.length && !ranked.length) return [];

      // 3. Fuse by reciprocal rank, with recency as a light third list; the user's words get a boost.
      const kinds = new Map<number, string>([...exact, ...ranked].map((r) => [r.seq, r.kind]));
      const order = fuseRanks(
        [
          { seqs: exact.map((r) => r.seq), weight: 1 },
          { seqs: ranked.map((r) => r.seq), weight: 1 },
          { seqs: [...kinds.keys()].sort((a, b) => b - a), weight: 0.3 },
        ],
        (seq) => (kinds.get(seq) === "user_msg" ? 1.15 : 1),
      ).slice(0, limit);
      const rows = db.query(`SELECT * FROM events WHERE seq IN (${order.map(() => "?").join(",")})`).all(...order) as Row[];
      const bySeq = new Map(rows.map((r) => [r.seq, r]));
      return order.map((s) => bySeq.get(s)).filter((r): r is Row => !!r).map(toEvent);
    },

    head: () => headSeq,

    // D1100 (design/link.md): beside the events, so a session's number moves with the event it stands for.
    sessionLinks: {
      get(taskId) {
        const r = db.query("SELECT device, key, n, state FROM session_links WHERE task = ?").get(taskId) as { device: string; key: string; n: number; state: string | null } | null;
        return r ? { taskId, device: r.device, key: r.key, n: r.n, ...(r.state ? { state: JSON.parse(r.state) } : {}) } : undefined;
      },
      put: (r) => void db.prepare("INSERT OR REPLACE INTO session_links (task, device, key, n, state) VALUES (?, ?, ?, ?, ?)").run(r.taskId, r.device, r.key, r.n, r.state === undefined ? null : JSON.stringify(r.state)),
      advance(taskId, key, n, state, fn) {
        try {
          db.transaction(() => {
            fn?.();
            const s = state();
            db.prepare("UPDATE session_links SET n = ?, state = ? WHERE task = ? AND key = ?").run(n, s === undefined ? null : JSON.stringify(s), taskId, key);
          }).immediate();
        } catch (err) {
          start?.forget(); // its events are undone with the number: what was held of them goes too
          reads.redone();
          throw err;
        } finally {
          headSeq = (maxSeq.get() as { h: number }).h;
        }
      },
      drop: (taskId, key) => void db.prepare("DELETE FROM session_links WHERE task = ? AND key = ?").run(taskId, key),
    },

    forget(o) {
      // D327: the one exception to append-only. The person told Ducter to forget what it read from
      // outside the conversation (their agents' records) and showed them; their words and the
      // partner's are never rewritten. D651 (private research, 2026-11-28): content brought in from another
      // app is the one further case — it is the person's own words said elsewhere, read from
      // outside, so removing that source forgets them too (phase 2's removal). The search
      // indexes forget it too.
      const now = new Date(clock.now()).toISOString();
      // What Try again found and waits for a start has words of before.
      const lies = () => void (opts.path !== ":memory:" && forgetAgain(dirname(opts.path), forgetsIn(db), now));
      if ("again" in o) return lines.through(() => bringWords(db, () => new Map(), o.again)), start?.forget(), reads.redone(), lies(), washSoon();
      const until = wordsIn(db).now.reduce((t, w) => (w.ts > t ? w.ts : t), now);
      lines.through(() => db.transaction(() => forgetIn(db, [newForget(until, { ...o, also: goneIn(db) })], now))());
      start?.forget();
      reads.redone(), lies(), washSoon();
    },

    spine,

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    started() {
      start = undefined;
      if (!filling) fillLines();
    },

    close() {
      clearTimeout(filling);
      clearTimeout(washing);
      if (toWash) wash();
      db.close();
    },
  };
}
