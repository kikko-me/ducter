// HawDB alone, one small case each, for its own issue tracker. Only the binding is needed.
//
//   bun repro.ts append-checkpoint [MB=50]   a strict-append table past some size: is it ever checkpointed? backup?
//   bun repro.ts append-grow [MB=20] [times=8]   the same table filled a part at a time, idle 80 s between
//   bun repro.ts autocommit [rows=20000]     the same small read in and out of a transaction (hawdb#1440)
//   bun repro.ts update-by-index [rows=120000]   one row changed or deleted by an indexed column that isn't the key
//   bun repro.ts search-index [rows=20000]   ordinary inserts into a table with a CREATE SEARCH INDEX
//   bun repro.ts first-read [rows=100000]    the first statement after an open, with and without a WAL to replay
//   bun repro.ts upkeep [rows=100000]        what one small insert a second makes the 60 s checkpoint write
//
// It works in a new folder under WORK (or the system's temporary folder), says which, and leaves it there.
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pkg = "@nowledge/hawdb-bun";
const { loadHawDB } = await import(pkg);
const lib = loadHawDB(process.env.HAWDB_LIB || undefined);
const dir = mkdtempSync(join(process.env.WORK ?? tmpdir(), "hawdb-repro-"));
console.log(`in ${dir}`);
let path = join(dir, "db");
const mb = (n: number) => Math.round(n / 1e5) / 10;
const ms = (t: number) => `${(performance.now() - t).toFixed(1)} ms`;
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : [join(d, f.name)]));
/** What the folder holds; a file under two names counts once. */
const all = () => mb([...new Map(files(path).map((f) => statSync(f)).map((s) => [s.ino, s.size])).values()].reduce((a, b) => a + b, 0));
const wal = () => mb(files(path).filter((f) => /wal\.\d+\.hawdb$/.test(f)).reduce((a, f) => a + statSync(f).size, 0));
const rss = () => `${Math.round(process.memoryUsage().rss / 1048576)} MB resident`;
/** Bytes this process sent to the disk (Linux). */
const io = () => (process.platform === "linux" ? Number(readFileSync("/proc/self/io", "utf8").match(/^write_bytes: (\d+)/m)![1]) : 0);
/** About `n` characters that compress some three times, no two alike. */
const body = (i: number, n = 700) => {
  let s = "";
  for (let k = 0; s.length < n; k++) s += createHash("md5").update(`${i}.${k}`).digest("hex").slice(0, 11) + " the build passed on this branch ";
  return s.slice(0, n);
};
const fill = (db: any, table: string, cols: string, row: (i: number) => unknown[], from: number, to: number) => {
  for (let i = from; i < to; i += 100) {
    const rows = Array.from({ length: Math.min(100, to - i) }, (_, j) => row(i + j));
    db.querySQL(`INSERT INTO ${table} (${cols}) VALUES ${rows.map((r, a) => `(${r.map((_, b) => `$${a * r.length + b + 1}`).join(", ")})`).join(", ")}`, rows.flat());
  }
};
/** LONG=1: one body in ten is 4 KB, as in a real log. */
const event = (i: number) => [i + 1, `s${i % 50}`, body(i, process.env.LONG && i % 10 === 0 ? 4000 : 700)];
const EVENTS = "CREATE TABLE events (seq BIGINT PRIMARY KEY, stream TEXT NOT NULL, body TEXT NOT NULL)";
const INDEX = "CREATE INDEX events_stream ON events (stream, seq)";

const [what, size, times] = process.argv.slice(2);
if (what === "append-checkpoint") {
  const n = Math.round((Number(size ?? 50) * 1e6) / 700);
  const db = lib.open(path);
  db.querySQL("CREATE TABLE log (part TEXT NOT NULL, seq BIGINT NOT NULL, body TEXT NOT NULL) WITH (storage_mode = 'strict_append', partition_key = 'part', order_key = 'seq')", []);
  fill(db, "log", "part, seq, body", (i) => ["a", i + 1, body(i)], 0, n);
  console.log(`${n} rows of 700 bytes; WAL ${wal()} MB, all ${all()} MB, ${rss()}`);
  await Bun.sleep(90_000);
  console.log(`90 s later, idle: WAL ${wal()} MB, all ${all()} MB`);
  try {
    console.log(`backup: ${mb(Number(db.backup(join(dir, "copy")).total_bytes))} MB`);
  } catch (e) {
    console.log(`backup refused: ${(e as Error).message}`);
  }
  db.close();
  const t = performance.now();
  const again = lib.open(path);
  again.querySQL("SELECT seq FROM log WHERE part = 'a' ORDER BY seq ASC LIMIT 1", []);
  console.log(`opened again, first read after ${ms(t)}`);
  again.close();
} else if (what === "append-grow") {
  const n = Math.round((Number(size ?? 20) * 1e6) / 700);
  const db = lib.open(path);
  db.querySQL("CREATE TABLE log (part TEXT NOT NULL, seq BIGINT NOT NULL, body TEXT NOT NULL) WITH (storage_mode = 'strict_append', partition_key = 'part', order_key = 'seq')", []);
  for (let k = 0; k < Number(times ?? 8); k++) {
    const w0 = io();
    fill(db, "log", "part, seq, body", (i) => [`p${i % 40}`, i + 1, body(i)], k * n, (k + 1) * n);
    const w1 = io();
    await Bun.sleep(80_000);
    console.log(`${Number(size ?? 20) * (k + 1)} MB in: this part wrote ${mb(w1 - w0)} MB, the checkpoint after it ${mb(io() - w1)} MB; WAL ${wal()} MB, all ${all()} MB, ${rss()}`);
  }
  db.close();
} else if (what === "autocommit") {
  let db = lib.open(path);
  db.querySQL(EVENTS, []);
  db.querySQL(INDEX, []);
  fill(db, "events", "seq, stream, body", event, 0, Number(size ?? 20_000));
  const sql = "SELECT seq, body FROM events WHERE stream = $1 ORDER BY seq DESC LIMIT 20";
  const p50 = (fn: () => void) => {
    const x = Array.from({ length: 60 }, () => {
      const t = performance.now();
      fn();
      return performance.now() - t;
    }).sort((a, b) => a - b);
    return `${x[30]!.toFixed(2)} ms (worst ${x[59]!.toFixed(1)})`;
  };
  const both = (l: string) => console.log(`${l}: autocommit ${p50(() => db.querySQL(sql, ["s7"]))}, in a transaction ${p50(() => db.transaction((t: any) => t.querySQL(sql, ["s7"])))}`);
  both("before a checkpoint");
  await Bun.sleep(80_000);
  both("after the automatic checkpoint");
  db.querySQL("INSERT INTO events (seq, stream, body) VALUES (10000001, 's7', 'x')", []);
  both("one insert later");
  db.close();
  db = lib.open(path);
  both("closed and opened again");
  db.querySQL("INSERT INTO events (seq, stream, body) VALUES (10000002, 's7', 'x')", []);
  both("one insert later");
  db.close();
} else if (what === "update-by-index") {
  const db = lib.open(path);
  db.querySQL("CREATE TABLE e (kind TEXT NOT NULL, seq BIGINT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (kind, seq))", []);
  db.querySQL("CREATE INDEX e_seq ON e (seq)", []);
  const n = Number(size ?? 120_000);
  fill(db, "e", "kind, seq, body", (i) => [`k${i % 9}`, i + 1, "x"], 0, n);
  const say = (l: string, sql: string, a: unknown[]) => {
    const t = performance.now();
    try {
      db.querySQL(sql, a);
      console.log(`${n} rows, ${l}: ok, ${ms(t)}`);
    } catch (e) {
      console.log(`${n} rows, ${l}: ${(e as Error).message}`);
    }
  };
  say("update by the whole key", "UPDATE e SET body = 'y' WHERE kind = $1 AND seq = $2", ["k0", 1]);
  say("update by the indexed column", "UPDATE e SET body = 'y' WHERE seq = $1", [1]);
  say("delete by the indexed column, no such row", "DELETE FROM e WHERE seq = $1", [n + 9]);
  db.close();
} else if (what === "search-index") {
  const n = Number(size ?? 20_000);
  for (const search of [false, true]) {
    path = join(dir, search ? "with" : "without");
    const db = lib.open(path);
    db.querySQL(EVENTS, []);
    if (search) db.querySQL("CREATE SEARCH INDEX events_words ON events (body) WITH (analyzer = 'cjk_ngram')", []);
    const t0 = performance.now();
    const w0 = io();
    for (let i = 0; i < n; i += n / 5) {
      const t = performance.now();
      fill(db, "events", "seq, stream, body", event, i, i + n / 5);
      console.log(`${search ? "with" : "no"} search index, rows ${i} to ${i + n / 5}: ${ms(t)}, all ${all()} MB, wrote ${mb(io() - w0)} MB, ${rss()}`);
    }
    console.log(`  ${ms(t0)} for ${mb(n * 700)} MB of text`);
    db.close();
  }
} else if (what === "first-read") {
  let db = lib.open(path);
  db.querySQL(EVENTS, []);
  db.querySQL(INDEX, []);
  fill(db, "events", "seq, stream, body", event, 0, Number(size ?? 100_000));
  const open = (l: string) => {
    const t = performance.now();
    db = lib.open(path);
    const o = ms(t);
    const t1 = performance.now();
    db.querySQL("SELECT seq FROM events ORDER BY seq DESC LIMIT 1", []);
    console.log(`${l}: open ${o}, first read ${ms(t1)}, ${rss()}`);
  };
  db.close();
  open(`WAL to replay ${wal()} MB`);
  await Bun.sleep(80_000);
  db.close();
  open(`checkpointed, WAL ${wal()} MB`);
  db.close();
} else if (what === "upkeep") {
  const n = Number(size ?? 100_000);
  const db = lib.open(path);
  db.querySQL(EVENTS, []);
  db.querySQL(INDEX, []);
  fill(db, "events", "seq, stream, body", event, 0, n);
  await Bun.sleep(100_000);
  const w0 = io();
  const before = all();
  for (let i = 0; i < 240; i++) {
    db.querySQL("INSERT INTO events (seq, stream, body) VALUES ($1, $2, $3)", event(n + i));
    await Bun.sleep(1000);
  }
  console.log(`240 inserts of 700 bytes in 240 s (0.17 MB): ${mb(io() - w0)} MB written to the disk; the folder ${before} MB before, ${all()} MB after`);
  db.close();
} else console.log(readFileSync(import.meta.path, "utf8").split("\n").slice(0, 11).join("\n"));
