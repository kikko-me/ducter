// bun minkill.ts <new dir> [kills=60]      HAWDB_LIB=<libhawdb_ffi.so>; needs @nowledge/hawdb-bun only. Deletes nothing.
// A writer appends as fast as it can and is killed at a random moment; a fresh process then reads the newest row.
const pkg = "@nowledge/hawdb-bun";
const { loadHawDB } = await import(pkg);
const [dir, arg, mode] = process.argv.slice(2);
const lib = () => loadHawDB(process.env.HAWDB_LIB || undefined);
const open = () => lib().open(dir!, { durability: "sync_on_checkpoint" });
const newest = (db: any, t: string) => Number(db.transaction((x: any) => x.querySQL(`SELECT seq FROM ${t} ORDER BY seq DESC LIMIT 1`, []).dicts())[0]?.seq ?? 0);
const busy = (e: unknown) => /busy/.test(String(e));

if (mode === "write") {
  const db = open();
  let seq = 0;
  for (;;) { try { seq = Math.max(newest(db, "a"), newest(db, "b")); break; } catch (e) { if (!busy(e)) throw e; await Bun.sleep(200); } }
  console.log("up");
  for (;;) {
    const table = Math.random() < 0.5 ? "a" : "b";
    const rows = Array.from({ length: 1 + Math.floor(Math.random() ** 3 * 60) }, () => [++seq, `s${seq % 5}`, "x".repeat(200 + ((seq * 37) % 900))]);
    const sql = `INSERT INTO ${table} (seq, stream, body) VALUES ${rows.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(", ")}`;
    for (;;) { try { db.querySQL(sql, rows.flat()); break; } catch (e) { if (!busy(e)) throw e; await Bun.sleep(200); } }
    console.log(String(seq));
  }
} else if (mode === "read") {
  const t0 = performance.now();
  const db = open();
  const out: Record<string, unknown> = {};
  for (;;) {
    try { out.head = Math.max(newest(db, "a"), newest(db, "b")); break; } catch (e) {
      out.refused ??= (e as Error).message;
      out.refusedAfterMs ??= Math.round(performance.now() - t0);
      if (performance.now() - t0 > 60_000) break;
      await Bun.sleep(500);
    }
  }
  out.okAfterMs = Math.round(performance.now() - t0);
  db.close();
  console.log(JSON.stringify(out));
} else {
  const first = open();
  for (const t of ["a", "b"]) {
    first.querySQL(`CREATE TABLE ${t} (seq BIGINT PRIMARY KEY, stream TEXT NOT NULL, body TEXT NOT NULL)`, []);
    first.querySQL(`CREATE INDEX ${t}_stream ON ${t} (stream, seq)`, []);
  }
  first.close();
  let acked = 0, refusals = 0;
  const times = Number(arg ?? 60);
  for (let i = 1; i <= times; i++) {
    const p = Bun.spawn([process.execPath, import.meta.path, dir!, "0", "write"], { stdout: "pipe", stderr: "inherit", env: process.env });
    let up = false, buf = "";
    for await (const chunk of p.stdout) {
      buf += new TextDecoder().decode(chunk);
      const lines = buf.split("\n");
      buf = lines.pop()!;
      for (const l of lines) if (l === "up") (up = true), setTimeout(() => p.kill(9), 60 + Math.random() ** 2 * 1800); else acked = Number(l);
    }
    await p.exited;
    if (!up) { console.log(JSON.stringify({ kill: i, writerFailed: true })); break; }
    const child = Bun.spawnSync([process.execPath, import.meta.path, dir!, "0", "read"], { env: process.env });
    const r = JSON.parse(child.stdout.toString() || "{}");
    const lost = r.head !== undefined && r.head < acked;
    if (r.refused) refusals++;
    if (r.refused || r.head === undefined || lost || i % 10 === 0) console.log(JSON.stringify({ kill: i, acked, lost, ...r, error: child.stderr.toString().slice(0, 200) || undefined }));
    if (r.head === undefined) break;
  }
  console.log(JSON.stringify({ done: true, refusals }));
}
process.exit(0);
