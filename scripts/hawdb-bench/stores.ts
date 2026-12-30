// The same Log in five stores, behind one small interface, so each is asked the same questions.
//
//   sqlite-now     what Ducter runs today: `openLog`'s own schema, indexes, trigger and two search indexes
//   sqlite-tuned   SQLite as well as we would lay it out: facts and what was said to a task kept together by kind, an
//                  agent's own steps apart and compressed one by one with a shared dictionary, one search index (the one
//                  that ranks and knows Chinese) without a copy of its text, deleted bytes overwritten
//   hawdb          HawDB through its Bun binding, ordinary tables in the tuned layout (the engine compresses its pages)
//   hawdb-mobile   the same with the binding's small profile (`deploymentProfile: "mobile_embedded"`)
//   hawdb-append   the events in one HawDB strict-append table, SQLite keeping what a stream's newest events are
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { constants, zstdCompressSync, zstdDecompressSync } from "node:zlib";
import { bigramQuery, indexText } from "../../packages/protocol/src/search.ts";
import { openLog, textOf } from "../../packages/core/src/log.ts";
import { LINES } from "../../packages/core/src/log-lines.ts";

export interface Ev { seq: number; ts: string; persona: string; stream: string; origin: string; kind: string; body: string; supersedes: number | null }
export interface Store {
  /** One transaction, on disk by the store's setting when this returns. */
  append(events: Ev[]): void;
  /** Everything of one kind that isn't a task event, oldest first. */
  kind(kind: string): Ev[];
  /** What was said to every task, or noted about it. */
  lines(): Ev[];
  /** The newest `n` of a stream, oldest first. */
  last(stream: string, n: number): Ev[];
  /** The next `n` after a place (a client catching up). */
  since(seq: number, n: number): Ev[];
  /** One task's whole history. */
  stream(stream: string): Ev[];
  search(q: string, n: number): number[];
  /** Forget one event's words. */
  forget(seq: number): void;
  head(): number;
  copy(to: string): void;
  close(): void;
}
export interface Opts { dir: string; search: boolean; fsync: boolean; lib?: string }
export const NAMES = ["sqlite-now", "sqlite-tuned", "hawdb", "hawdb-mobile", "hawdb-append"] as const;
export type Name = (typeof NAMES)[number];

const isLine = (b: string) => b.includes('"role":"user"') || b.includes('"role":"system"') || b.includes("review_report");
const words = (e: Ev) => (e.kind === "subject_info" ? "" : textOf(JSON.parse(e.body)));

export function dirBytes(dir: string): number {
  const seen = new Set<number>(); // a file under two names is on the disk once
  const walk = (d: string): number =>
    readdirSync(d, { withFileTypes: true }).reduce((s, f) => {
      const p = join(d, f.name);
      if (f.isDirectory()) return s + walk(p);
      try {
        const st = statSync(p);
        if (seen.has(st.ino)) return s;
        seen.add(st.ino);
        return s + st.size;
      } catch {
        return s; // gone meanwhile
      }
    }, 0);
  return existsSync(dir) ? walk(dir) : 0;
}

export async function openStore(name: Name, o: Opts): Promise<Store> {
  mkdirSync(o.dir, { recursive: true });
  if (name === "sqlite-now") return sqliteNow(o);
  if (name === "sqlite-tuned") return sqliteTuned(o);
  // A name the bundler can't follow: the package is looked for beside the bench, not in Ducter.
  const pkg = "@nowledge/hawdb-bun";
  const { loadHawDB } = await import(pkg);
  return name === "hawdb-append" ? hawAppend(o, loadHawDB) : hawRows(o, loadHawDB, name === "hawdb-mobile");
}

function sqliteNow(o: Opts): Store {
  const path = join(o.dir, "ducter.db");
  if (!existsSync(path)) {
    const l = openLog({ path, persona: "default", starting: true });
    l.started(); // an empty Log's lines are whole at once
    l.close();
  }
  const db = new Database(path);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = ${o.fsync ? "FULL" : "NORMAL"}; PRAGMA busy_timeout = 5000;`);
  // NOW_SECURE=1: SQLite overwrites what is deleted, in its tables and in the search indexes' own.
  if (process.env.NOW_SECURE) db.exec("PRAGMA secure_delete = ON; INSERT INTO events_fts(events_fts, rank) VALUES ('secure-delete', 1); INSERT INTO events_bg(events_bg, rank) VALUES ('secure-delete', 1);");
  const max = db.query("SELECT COALESCE(MAX(seq), 0) AS h FROM events");
  const put = db.prepare("INSERT INTO events (seq, ts, persona, stream, origin, kind, body, supersedes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const fts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
  const bg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
  const write = db.transaction((es: Ev[]) => {
    max.get();
    for (const e of es) {
      put.run(e.seq, e.ts, e.persona, e.stream, e.origin, e.kind, e.body, e.supersedes);
      const t = o.search ? words(e) : "";
      if (t) (fts.run(e.seq, t), bg.run(e.seq, indexText(t)));
    }
  });
  const all = (sql: string, ...a: any[]) => db.query(sql).all(...a) as Ev[];
  return {
    append: (es) => void write.immediate(es),
    kind: (k) => all("SELECT * FROM events INDEXED BY events_facts WHERE kind <> 'task_event' AND kind = ? ORDER BY seq", k),
    lines: () => all("SELECT * FROM task_lines ORDER BY seq"),
    last: (s, n) => all("SELECT * FROM (SELECT * FROM events WHERE stream = ? ORDER BY seq DESC LIMIT ?) ORDER BY seq", s, n),
    since: (q, n) => all("SELECT * FROM events WHERE seq > ? ORDER BY seq LIMIT ?", q, n),
    stream: (s) => all("SELECT * FROM events WHERE stream = ? ORDER BY seq", s),
    search(q, n) {
      const exact = all("SELECT rowid AS seq FROM events_fts WHERE events_fts MATCH ? ORDER BY rowid DESC LIMIT 50", `"${q}"`);
      const ranked = all("SELECT rowid AS seq FROM events_bg WHERE events_bg MATCH ? ORDER BY bm25(events_bg) LIMIT ?", bigramQuery(q)!, n);
      return [...new Set([...ranked, ...exact].map((r) => r.seq))];
    },
    forget: (s) =>
      db.transaction(() => {
        db.query("UPDATE events SET body = '{}' WHERE seq = ?").run(s);
        db.query("DELETE FROM events_fts WHERE rowid = ?").run(s);
        db.query("DELETE FROM events_bg WHERE rowid = ?").run(s);
      })(),
    head: () => (max.get() as { h: number }).h,
    copy: (to) => void db.query("VACUUM INTO ?").run(to),
    close: () => db.close(),
  };
}

const DICT = 32 * 1024;
function sqliteTuned(o: Opts): Store {
  const db = new Database(join(o.dir, "tuned.db"));
  db.exec(`PRAGMA page_size = 4096; PRAGMA secure_delete = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = ${o.fsync ? "FULL" : "NORMAL"}; PRAGMA mmap_size = 1073741824; 
    CREATE TABLE IF NOT EXISTS names (id INTEGER PRIMARY KEY, name TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS facts (kind INTEGER, seq INTEGER, ts INTEGER, stream INTEGER, origin INTEGER, body TEXT, supersedes INTEGER, PRIMARY KEY (kind, seq)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS facts_stream ON facts(stream, seq);
    CREATE UNIQUE INDEX IF NOT EXISTS facts_seq ON facts(seq);
    CREATE TABLE IF NOT EXISTS steps (seq INTEGER PRIMARY KEY, ts INTEGER, stream INTEGER, origin INTEGER, dict INTEGER, body BLOB);
    CREATE INDEX IF NOT EXISTS steps_stream ON steps(stream, seq);
    CREATE TABLE IF NOT EXISTS dicts (id INTEGER PRIMARY KEY, bytes BLOB);
    CREATE VIRTUAL TABLE IF NOT EXISTS bi USING fts5(text, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 2');`);
  // HawDB's search has no substring inside a Latin word, so neither has this by default; TUNED_TRI=1 adds today's.
  const exactToo = !!process.env.TUNED_TRI;
  if (exactToo) db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS tri USING fts5(text, content = '', contentless_delete = 1, tokenize = 'trigram')");
  const ids = new Map<string, number>();
  const names = new Map<number, string>();
  for (const r of db.query("SELECT * FROM names").all() as { id: number; name: string }[]) (ids.set(r.name, r.id), names.set(r.id, r.name));
  const id = (n: string) => {
    let i = ids.get(n);
    if (i === undefined) (db.query("INSERT INTO names (id, name) VALUES (?, ?)").run((i = ids.size + 1), n), ids.set(n, i), names.set(i, n));
    return i;
  };
  const dicts = new Map<number, Buffer>();
  for (const r of db.query("SELECT * FROM dicts").all() as { id: number; bytes: Uint8Array }[]) dicts.set(r.id, Buffer.from(r.bytes));
  let samples: Buffer[] = [];
  let sampled = 0;
  const pack = (body: string): [number, Uint8Array] => {
    const b = Buffer.from(body);
    if (!dicts.size) {
      if ((samples.push(b), (sampled += b.length)) < DICT) return [0, zstdCompressSync(b)];
      const d = Buffer.concat(samples).subarray(0, DICT);
      (db.query("INSERT INTO dicts (id, bytes) VALUES (1, ?)").run(d), dicts.set(1, d), (samples = []));
    }
    return [1, zstdCompressSync(b, { dictionary: dicts.get(1)!, params: { [constants.ZSTD_c_compressionLevel]: 3 } } as never)];
  };
  const unpack = (d: number, b: Uint8Array) => zstdDecompressSync(b, d ? ({ dictionary: dicts.get(d) } as never) : {}).toString();
  const fact = db.prepare("INSERT INTO facts VALUES (?, ?, ?, ?, ?, ?, ?)");
  const step = db.prepare("INSERT INTO steps VALUES (?, ?, ?, ?, ?, ?)");
  const tri = exactToo ? db.prepare("INSERT INTO tri (rowid, text) VALUES (?, ?)") : undefined;
  const bi = db.prepare("INSERT INTO bi (rowid, text) VALUES (?, ?)");
  const head = db.query("SELECT MAX(COALESCE((SELECT MAX(seq) FROM facts), 0), COALESCE((SELECT MAX(seq) FROM steps), 0)) AS h");
  // TUNED_LATER=200: words wait and go into the search index that many events at a time. A real one would also look
  // through the few not indexed yet, and take them up again at a start.
  const later = Number(process.env.TUNED_LATER ?? 0);
  let waiting: Ev[] = [];
  const index = (es: Ev[]) => {
    for (const e of es) {
      const t = words(e);
      if (t) (tri?.run(e.seq, t), bi.run(e.seq, indexText(t)));
    }
  };
  const write = db.transaction((es: Ev[]) => {
    for (const e of es) {
      if (e.kind === "task_event" && !isLine(e.body)) step.run(e.seq, Date.parse(e.ts), id(e.stream), id(e.origin), ...pack(e.body));
      else fact.run(id(e.kind), e.seq, Date.parse(e.ts), id(e.stream), id(e.origin), e.body, e.supersedes);
    }
    if (!o.search) return;
    if (!later) return index(es);
    waiting.push(...es);
    if (waiting.length >= later) (index(waiting), (waiting = []));
  });
  const ev = (r: any): Ev => ({ seq: r.seq, ts: new Date(r.ts).toISOString(), persona: "default", stream: names.get(r.stream)!, origin: names.get(r.origin)!, kind: r.kind === undefined ? "task_event" : names.get(r.kind)!, body: r.kind === undefined ? unpack(r.dict, r.body) : r.body, supersedes: r.supersedes ?? null });
  const all = (sql: string, ...a: any[]) => (db.query(sql).all(...a) as any[]).map(ev);
  /** Both tables, newest or oldest `n` first, put in order. */
  const both = (cond: string, arg: number, n: number, newest: boolean) => {
    const by = newest ? "DESC" : "ASC";
    const rows = [...(db.query(`SELECT * FROM facts WHERE ${cond} ORDER BY seq ${by} LIMIT ?`).all(arg, n) as any[]), ...(db.query(`SELECT * FROM steps WHERE ${cond} ORDER BY seq ${by} LIMIT ?`).all(arg, n) as any[])].sort((a, b) => a.seq - b.seq);
    return (newest ? rows.slice(-n) : rows.slice(0, n)).map(ev);
  };
  return {
    append: (es) => void write.immediate(es),
    kind: (k) => all("SELECT * FROM facts WHERE kind = ? ORDER BY seq", id(k)),
    lines: () => all("SELECT * FROM facts WHERE kind = ? ORDER BY seq", id("task_event")),
    last: (s, n) => both("stream = ?", id(s), n, true),
    since: (q, n) => both("seq > ?", q, n, false),
    stream: (s) => both("stream = ?", id(s), 2 ** 31, false),
    search(q, n) {
      const get = (sql: string, ...a: any[]) => db.query(sql).all(...a) as { seq: number }[];
      const exact = !exactToo ? [] : get("SELECT rowid AS seq FROM tri WHERE tri MATCH ? ORDER BY rowid DESC LIMIT 50", `"${q}"`);
      const ranked = get("SELECT rowid AS seq FROM bi WHERE bi MATCH ? ORDER BY bm25(bi) LIMIT ?", bigramQuery(q)!, n);
      return [...new Set([...ranked, ...exact].map((r) => r.seq))];
    },
    forget: (s) =>
      db.transaction(() => {
        db.query("UPDATE facts SET body = '{}' WHERE seq = ?").run(s);
        db.query("UPDATE steps SET dict = 0, body = ? WHERE seq = ?").run(zstdCompressSync("{}"), s);
        if (exactToo) db.query("DELETE FROM tri WHERE rowid = ?").run(s);
        db.query("DELETE FROM bi WHERE rowid = ?").run(s);
      })(),
    head: () => (head.get() as { h: number }).h,
    copy: (to) => void db.query("VACUUM INTO ?").run(to),
    close: () => db.close(),
  };
}

const COLS = "seq, ts, stream, origin, kind, body, supersedes";
const back = (r: any): Ev => ({ ...r, persona: "default" });
/** `VALUES ($1, $2, …), (…)` for `rows` rows of `cols` columns. */
const values = (rows: number, cols: number) => Array.from({ length: rows }, (_, i) => `(${Array.from({ length: cols }, (_, j) => `$${i * cols + j + 1}`).join(", ")})`).join(", ");

function hawRows(o: Opts, loadHawDB: any, mobile: boolean): Store {
  const lib = loadHawDB(o.lib);
  const fresh = !existsSync(join(o.dir, "log.hawdb"));
  const db = lib.open(join(o.dir, "log.hawdb"), { durability: o.fsync ? "sync_on_every_write" : "sync_on_checkpoint", maxReadResultPayloadBytes: 2 ** 31, ...(mobile ? { deploymentProfile: "mobile_embedded", maxReadResultRows: 0 } : {}), ...(process.env.HAWDB_FASTPATH ? { relationalMonotonicAppendFastPath: true } : {}) });
  // Every read goes through a transaction of its own: outside one, HawDB 0.58 spends tens of ms on each (hawdb#1440).
  const direct = (sql: string, a: any[] = []) => db.querySQL(sql, a).dicts() as any[];
  const q = process.env.HAWDB_AUTOCOMMIT ? direct : (sql: string, a: any[] = []) => (sql.startsWith("SELECT") ? db.transaction((t: any) => t.querySQL(sql, a).dicts()) : direct(sql, a)) as any[];
  if (fresh) {
    q(`CREATE TABLE facts (kind TEXT NOT NULL, seq BIGINT NOT NULL, ts TEXT NOT NULL, stream TEXT NOT NULL, origin TEXT NOT NULL, body TEXT NOT NULL, supersedes BIGINT, PRIMARY KEY (kind, seq))`);
    q("CREATE INDEX facts_stream ON facts (stream, seq)");
    q("CREATE INDEX facts_seq ON facts (seq)");
    q(`CREATE TABLE steps (seq BIGINT PRIMARY KEY, ts TEXT NOT NULL, stream TEXT NOT NULL, origin TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, supersedes BIGINT)`);
    q("CREATE INDEX steps_stream ON steps (stream, seq)");
    if (o.search) {
      q("CREATE TABLE texts (seq BIGINT PRIMARY KEY, stream TEXT NOT NULL, body TEXT NOT NULL)");
      q("CREATE SEARCH INDEX texts_words ON texts (body) WITH (analyzer = 'cjk_ngram')");
    }
  }
  const insert = (run: (s: string, a: any[]) => void, table: string, cols: string, rows: any[][]) => {
    for (let i = 0; i < rows.length; i += 100) {
      const some = rows.slice(i, i + 100);
      run(`INSERT INTO ${table} (${cols}) VALUES ${values(some.length, some[0]!.length)}`, some.flat());
    }
  };
  const row = (e: Ev) => [e.seq, e.ts, e.stream, e.origin, e.kind, e.body, e.supersedes];
  const max = () => Math.max(0, ...["facts", "steps"].map((t) => q(`SELECT seq FROM ${t} ORDER BY seq DESC LIMIT 1`)[0]?.seq ?? 0));
  const both = (cond: string, arg: any, n: number | undefined, newest: boolean) => {
    const by = `ORDER BY seq ${newest ? "DESC" : "ASC"}${n ? ` LIMIT ${n}` : ""}`;
    const rows = [...q(`SELECT ${COLS} FROM facts WHERE ${cond} ${by}`, [arg]), ...q(`SELECT ${COLS} FROM steps WHERE ${cond} ${by}`, [arg])].sort((a, b) => a.seq - b.seq);
    return (n ? (newest ? rows.slice(-n) : rows.slice(0, n)) : rows).map(back);
  };
  return {
    append(es) {
      const parts: [string, string, any[][]][] = [
        ["facts", COLS, es.filter((e) => e.kind !== "task_event" || isLine(e.body)).map(row)],
        ["steps", COLS, es.filter((e) => e.kind === "task_event" && !isLine(e.body)).map(row)],
        ["texts", "seq, stream, body", o.search ? es.map((e) => [e.seq, e.stream, words(e)]).filter((x) => x[2]) : []],
      ];
      const work = parts.filter((p) => p[2].length);
      if (work.length === 1 && es.length <= 100) insert((s, a) => db.querySQL(s, a), ...work[0]!);
      else db.transaction((t: any) => work.forEach((p) => insert((s, a) => t.querySQL(s, a), ...p)));
    },
    kind: (k) => q(`SELECT ${COLS} FROM facts WHERE kind = $1 ORDER BY seq`, [k]).map(back),
    lines: () => q(`SELECT ${COLS} FROM facts WHERE kind = $1 ORDER BY seq`, ["task_event"]).map(back),
    last: (s, n) => both("stream = $1", s, n, true),
    since: (x, n) => both("seq > $1", x, n, false),
    stream: (s) => both("stream = $1", s, undefined, false),
    search: (w, n) => q(`SELECT e.seq, score FROM text_search('texts_words', $1, top_k => ${n}) AS e ORDER BY score DESC`, [w]).map((r) => r.seq),
    forget(s) {
      db.transaction((t: any) => {
        t.querySQL("UPDATE facts SET body = '{}' WHERE seq = $1", [s]);
        t.querySQL("UPDATE steps SET body = '{}' WHERE seq = $1", [s]);
        if (o.search) t.querySQL("DELETE FROM texts WHERE seq = $1", [s]);
      });
    },
    head: max,
    copy: (to) => void db.backup(to),
    close: () => (db.close(), lib.close()),
  };
}

function hawAppend(o: Opts, loadHawDB: any): Store {
  const lib = loadHawDB(o.lib);
  const fresh = !existsSync(join(o.dir, "log.hawdb"));
  const db = lib.open(join(o.dir, "log.hawdb"), { durability: o.fsync ? "sync_on_every_write" : "sync_on_checkpoint", maxReadResultPayloadBytes: 2 ** 31, ...(process.env.HAWDB_MOBILE ? { deploymentProfile: "mobile_embedded", maxReadResultRows: 0 } : {}) });
  // Every read goes through a transaction of its own: outside one, HawDB 0.58 spends tens of ms on each (hawdb#1440).
  const direct = (sql: string, a: any[] = []) => db.querySQL(sql, a).dicts() as any[];
  const q = process.env.HAWDB_AUTOCOMMIT ? direct : (sql: string, a: any[] = []) => (sql.startsWith("SELECT") ? db.transaction((t: any) => t.querySQL(sql, a).dicts()) : direct(sql, a)) as any[];
  // One partition a kind, and one a task for its agent's own steps: the two ways a whole history is read.
  if (fresh) q(`CREATE TABLE log (part TEXT NOT NULL, ${COLS.replace("seq,", "seq BIGINT NOT NULL,").replace(/ (ts|stream|origin|kind|body),/g, " $1 TEXT NOT NULL,").replace("supersedes", "supersedes BIGINT")}) WITH (storage_mode = 'strict_append', partition_key = 'part', order_key = 'seq')`);
  // It holds no words. Two stores share no commit, so it is written first, and what the log then never got is dropped
  // from its end at the next open (a kill between the two).
  const ix = new Database(join(o.dir, "index.db"));
  ix.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS at (seq INTEGER PRIMARY KEY, stream TEXT NOT NULL, part TEXT NOT NULL); CREATE INDEX IF NOT EXISTS at_stream ON at(stream, seq, part)");
  const put = ix.prepare("INSERT INTO at VALUES (?, ?, ?)");
  const note = ix.transaction((rows: [number, string, string][]) => rows.forEach((r) => put.run(...r)));
  const part = (e: Ev) => (e.kind === "task_event" && !isLine(e.body) ? `s:${e.stream}` : `k:${e.kind}`);
  const whole = (p: string) => q(`SELECT ${COLS} FROM log WHERE part = $1 ORDER BY seq ASC LIMIT 100000000`, [p]).map(back);
  /** Rows by their places: neighbours in one partition are read together. */
  const at = (rows: { seq: number; part: string }[]) => {
    const got: Ev[] = [];
    const by = Map.groupBy(rows, (r) => r.part);
    for (const [p, rs] of by) for (const r of rs) got.push(...q(`SELECT ${COLS} FROM log WHERE part = $1 AND seq > $2 ORDER BY seq ASC LIMIT 1`, [p, r.seq - 1]).map(back));
    return got.sort((a, b) => a.seq - b.seq);
  };
  const some = (sql: string, ...a: any[]) => ix.query(sql).all(...a) as { seq: number; part: string }[];
  for (;;) {
    const [end] = some("SELECT seq, part FROM at ORDER BY seq DESC LIMIT 1");
    if (!end || at([end])[0]?.seq === end.seq) break;
    ix.query("DELETE FROM at WHERE seq = ?").run(end.seq);
  }
  return {
    append(es) {
      const rows = es.map((e) => [part(e), e.seq, e.ts, e.stream, e.origin, e.kind, e.body, e.supersedes]);
      const run = (r: { querySQL(s: string, a: any[]): void }) => {
        for (let i = 0; i < rows.length; i += 100) r.querySQL(`INSERT INTO log (part, ${COLS}) VALUES ${values(Math.min(100, rows.length - i), 8)}`, rows.slice(i, i + 100).flat() as any[]);
      };
      note(rows.map((r) => [r[1], r[3], r[0]] as never));
      if (rows.length <= 100) run(db);
      else db.transaction(run);
    },
    kind: (k) => whole(`k:${k}`),
    lines: () => whole("k:task_event"),
    last: (s, n) => at(some("SELECT seq, part FROM at WHERE stream = ? ORDER BY seq DESC LIMIT ?", s, n)),
    since: (x, n) => at(some("SELECT seq, part FROM at WHERE seq > ? ORDER BY seq LIMIT ?", x, n)),
    stream: (s) => [...whole(`s:${s}`), ...at(some("SELECT seq, part FROM at WHERE stream = ? AND part <> ? ORDER BY seq", s, `s:${s}`))].sort((a, b) => a.seq - b.seq),
    search: () => [],
    forget() {
      throw new Error("a strict-append table refuses UPDATE and DELETE");
    },
    head: () => (ix.query("SELECT MAX(seq) AS h FROM at").get() as { h: number | null }).h ?? 0,
    copy: (to) => void db.backup(to),
    close: () => (db.close(), lib.close(), ix.close()),
  };
}

export { LINES };
