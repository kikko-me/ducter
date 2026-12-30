// One small event after another, each on the disk before the next: what "on the disk" costs here, by how it is asked.
// On macOS `fsync` hands the bytes to the drive and F_FULLFSYNC makes the drive write them down.
//
//   bun mac.ts [n=200]        in a new folder under the system's temporary one, left there
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pkg = "@nowledge/hawdb-bun";
const { loadHawDB } = await import(pkg);
const n = Number(process.argv[2] ?? 200);
const dir = mkdtempSync(join(tmpdir(), "hawdb-mac-"));
const body = "the build passed on this branch ".repeat(22);
const run = (name: string, put: (i: number) => void) => {
  const x = Array.from({ length: n }, (_, i) => {
    const t = performance.now();
    put(i + 1);
    return performance.now() - t;
  }).sort((a, b) => a - b);
  const p = (q: number) => x[Math.floor(n * q)]!.toFixed(2);
  console.log(`${name}: p50 ${p(0.5)} ms, p95 ${p(0.95)}, p99 ${p(0.99)}`);
};
for (const [name, how] of [["sqlite, synchronous NORMAL (Ducter today)", "PRAGMA synchronous = NORMAL"], ["sqlite, FULL (fsync)", "PRAGMA synchronous = FULL"], ["sqlite, FULL and fullfsync", "PRAGMA synchronous = FULL; PRAGMA fullfsync = ON"]] as const) {
  const db = new Database(join(dir, `${name.length}.db`));
  db.exec(`PRAGMA journal_mode = WAL; ${how}; CREATE TABLE e (seq INTEGER PRIMARY KEY, stream TEXT, body TEXT); CREATE INDEX s ON e(stream, seq)`);
  const put = db.prepare("INSERT INTO e VALUES (?, 'a', ?)");
  run(name, (i) => void put.run(i, body));
  db.close();
}
const lib = loadHawDB(process.env.HAWDB_LIB || undefined);
for (const durability of ["sync_on_checkpoint", "sync_on_every_write"]) {
  const db = lib.open(join(dir, durability), { durability });
  db.querySQL("CREATE TABLE e (seq BIGINT PRIMARY KEY, stream TEXT NOT NULL, body TEXT NOT NULL)", []);
  db.querySQL("CREATE INDEX s ON e (stream, seq)", []);
  run(`hawdb, ${durability}`, (i) => db.querySQL("INSERT INTO e (seq, stream, body) VALUES ($1, 'a', $2)", [i, body]));
  db.close();
}
const { rss } = process.memoryUsage();
console.log(`in ${dir}; ${Math.round(rss / 1048576)} MB resident at the end`);
