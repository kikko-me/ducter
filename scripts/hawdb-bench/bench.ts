// One phase of one store, in a process of its own, as one line of JSON. `run.sh` runs them all.
//
//   bun bench.ts load   <store> <dir> <src.db> [--search]          all but the last 20,000 events, 1,000 a transaction
//   bun bench.ts open   <store> <dir> <src.db>                     open, the first small read, what it rests at
//   bun bench.ts start  <store> <dir> <src.db>                     what a start reads: every kind whole, the lines
//   bun bench.ts reads  <store> <dir> <src.db>                     newest 50, one task, catching up, search
//   bun bench.ts append <store> <dir> <src.db> [--search] [--fsync] [--burst]
//   bun bench.ts steady <store> <dir> <src.db> [--search] [--fsync]    a few events a second for some minutes
//   bun bench.ts forget <store> <dir> <src.db> [--search]          is a forgotten word still in a file?
//   bun bench.ts copy   <store> <dir> <src.db>                     a consistent copy while open
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { zstdDecompressSync } from "node:zlib";
import { dirBytes, openStore, type Ev, type Name } from "./stores.ts";

const [phase, name, dir, src, ...flags] = process.argv.slice(2) as [string, Name, string, string, ...string[]];
const on = (f: string) => flags.includes(`--${f}`);
const from = new Database(src, { readonly: true });
const total = (from.query("SELECT MAX(seq) AS n FROM src").get() as { n: number }).n;
const KEEP = Math.min(20_000, Math.floor(total / 10)); // left for `append`
const linux = process.platform === "linux";
const proc = (f: string, k: string) => (linux ? Number(readFileSync(`/proc/self/${f}`, "utf8").match(new RegExp(`^${k}:\\s+(\\d+)`, "m"))?.[1] ?? 0) : 0);
const wrote = () => proc("io", "write_bytes");
const mem = () => (linux ? { peakMb: Math.round(proc("status", "VmHWM") / 1024), rssMb: Math.round(proc("status", "VmRSS") / 1024), anonMb: Math.round(proc("status", "RssAnon") / 1024) } : { rssMb: Math.round(process.memoryUsage().rss / 1048576), peakMb: Math.round(process.resourceUsage().maxRSS / 1048576) });
const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const p = (q: number) => r2(s[Math.min(s.length - 1, Math.floor(s.length * q))]!);
  return { p50: p(0.5), p95: p(0.95), p99: p(0.99), max: r2(s.at(-1)!) };
};
const time = <T>(fn: () => T): [number, T] => {
  const t = performance.now();
  const x = fn();
  return [performance.now() - t, x];
};
const sum = (es: Ev[]) => es.reduce((s, e) => s + e.body.length + e.seq, 0);

const settle = async (seen: (bytes: number) => void = () => {}): Promise<number> => {
  const t = performance.now();
  if (name.startsWith("hawdb"))
    for (let last = -1, same = 0; performance.now() - t < 600_000 && (performance.now() - t < 75_000 || same < 8); ) {
      await Bun.sleep(1000);
      const now = dirBytes(dir);
      (same = now === last ? same + 1 : 0), (last = now), seen(now);
    }
  return r2((performance.now() - t) / 1000);
};

const out: Record<string, unknown> = { phase, store: name + (process.env.HAWDB_MOBILE ? "-mobile" : "") + (process.env.TUNED_TRI && name === "sqlite-tuned" ? "+substrings" : "") + (process.env.HAWDB_FASTPATH ? "+fastpath" : ""), ...Object.fromEntries(flags.map((f) => [f.slice(2), true])) };
const bare = mem();
const before = wrote();
const [openMs, store] = await (async () => {
  const t = performance.now();
  const s = await openStore(name, { dir, search: on("search"), fsync: on("fsync"), lib: process.env.HAWDB_LIB || undefined });
  return [performance.now() - t, s] as const;
})();
out.openMs = r2(openMs);

if (phase === "load") {
  let raw = 0, most = 0;
  // PART=20: a strict-append table is only checkpointed while what is new in it is small (repro.ts append-checkpoint), so
  // it is filled 20 MB at a time with a checkpoint between, as weeks of use would.
  const part = Number(process.env.PART ?? 0) * 1e6;
  let ms = 0, next = part, refused = 0;
  {
    for (let at = 0; at < total - KEEP; at += 1000) {
      const t = performance.now();
      const es = from.query("SELECT * FROM src WHERE seq > ? AND seq <= ? ORDER BY seq").all(at, Math.min(at + 1000, total - KEEP)) as Ev[];
      raw += es.reduce((s, e) => s + Buffer.byteLength(e.body), 0);
      // HawDB refuses a write when its checkpoint is still at work after 5 s; the group is one transaction, so it is asked
      // again whole, and the times it was refused are part of the result.
      for (;;) {
        try {
          store.append(es);
          break;
        } catch (e) {
          if (!/busy/.test(String(e)) || ++refused > 500) throw e;
          await Bun.sleep(200);
        }
      }
      ms += performance.now() - t;
      if (at % 50_000 === 0) most = Math.max(most, dirBytes(dir));
      if (part && raw > next) (await settle((now) => (most = Math.max(most, now))), (next += part));
    }
  }
  const loadedMb = dirBytes(dir);
  // HawDB makes its checkpoint by itself once something is 60 s old, and there is no call for it through Bun: a home that
  // has been up a while is measured, not one just filled. NOSETTLE=1 leaves it as a crash right after would.
  const settleS = process.env.NOSETTLE ? 0 : await settle((now) => (most = Math.max(most, now)));
  const m = mem();
  const [closeMs] = time(() => store.close());
  Object.assign(out, { loadedMb: r2(loadedMb / 1e6), settleS, refused, events: total - KEEP, rawMb: r2(raw / 1e6), s: r2(ms / 1000), closeMs: r2(closeMs), wroteMb: r2((wrote() - before) / 1e6), timesRaw: r2((wrote() - before) / raw), diskMb: r2(dirBytes(dir) / 1e6), mostDiskMb: r2(Math.max(most, dirBytes(dir)) / 1e6), ...m });
} else if (phase === "open") {
  const [first] = time(() => store.last("channel", 1));
  const [second] = time(() => store.last("channel", 1));
  Bun.gc(true);
  Object.assign(out, { firstReadMs: r2(first), secondReadMs: r2(second), overBareMb: mem().rssMb - bare.rssMb, ...mem() });
  store.close();
} else if (phase === "start") {
  const kinds = (from.query("SELECT DISTINCT kind AS k FROM src WHERE kind <> 'task_event' ORDER BY 1").all() as { k: string }[]).map((r) => r.k);
  let rows = 0, check = 0;
  const each: Record<string, number> = {};
  const [ms] = time(() => {
    for (const k of kinds) {
      const [t, es] = time(() => store.kind(k));
      (each[k] = r2(t)), (rows += es.length), (check += sum(es));
    }
  });
  const [linesMs, lines] = time(() => store.lines());
  const slow = Object.entries(each).sort((a, b) => b[1] - a[1]).slice(0, 3);
  Object.assign(out, { kindsMs: r2(ms), linesMs: r2(linesMs), rows, lines: lines.length, check: check + sum(lines), slowest: slow, ...mem() });
  store.close();
} else if (phase === "reads") {
  const head = store.head();
  const tasks = (from.query("SELECT stream AS s, COUNT(*) AS n FROM src WHERE stream LIKE 'task:%' AND seq < ? GROUP BY 1 ORDER BY 2 DESC").all(head) as { s: string; n: number }[]);
  let check = 0;
  const many = (n: number, fn: (i: number) => Ev[]) => pct(Array.from({ length: n }, (_, i) => { const [t, es] = time(() => fn(i)); check += sum(es); return t; }));
  out.last50 = many(300, () => store.last("channel", 50));
  out.taskLast20 = many(300, (i) => store.last(tasks[(i * 7) % tasks.length]!.s, 20));
  out.since500 = many(100, (i) => store.since(head - 500 - i * 37, 500));
  out.biggestTask = { rows: tasks[0]!.n, ...many(5, () => store.stream(tasks[0]!.s)) };
  if (on("search")) {
    // Words that are there: a common one, a rare one, two together, two Chinese ones.
    const sample = (from.query("SELECT body FROM src WHERE kind = 'user_msg' AND seq < ? ORDER BY seq DESC LIMIT 60").all(head) as { body: string }[]).map((r) => JSON.parse(r.body).text as string);
    const latin = [...new Set(sample.flatMap((t) => t.match(/\b[a-z]{5,12}\b/g) ?? []))].slice(0, 40);
    const han = [...new Set(sample.flatMap((t) => t.match(/[一-鿿]{3,4}/g) ?? []))].slice(0, 40);
    const ask = (qs: string[]) => pct(qs.map((w) => { const [t, got] = time(() => store.search(w, 50)); found += got.length; return t; }));
    let found = 0;
    out.searchLatin = { asked: latin.length, ...ask(latin) };
    out.searchHan = { asked: han.length, ...ask(han) };
    out.found = found;
  }
  Object.assign(out, { check, ...mem() });
  store.close();
} else if (phase === "append") {
  const head = store.head();
  const N = Number(process.env.N ?? 2000);
  const es = from.query("SELECT * FROM src WHERE seq > ? ORDER BY seq LIMIT ?").all(total - KEEP, N) as Ev[];
  es.forEach((e, i) => (e.seq = head + i + 1));
  const raw = es.reduce((s, e) => s + Buffer.byteLength(e.body), 0);
  const w0 = wrote(), d0 = dirBytes(dir);
  const ts: number[] = [], rs: number[] = [];
  const [ms] = time(() => {
    es.forEach((e, i) => {
      ts.push(time(() => store.append([e]))[0]);
      if (on("burst") && i % 10 === 9) (rs.push(time(() => store.last("channel", 50))[0]), rs.push(time(() => store.last(e.stream, 20))[0]));
    });
  });
  const w1 = wrote();
  const m = mem();
  const [closeMs] = time(() => store.close());
  Object.assign(out, { n: N, rawMb: r2(raw / 1e6), appendMs: pct(ts), ...(rs.length ? { readMs: pct(rs) } : {}), perSecond: Math.round((N / ms) * 1000), wroteMb: r2((w1 - w0) / 1e6), timesRaw: r2((w1 - w0) / raw), closeMs: r2(closeMs), withCloseTimesRaw: r2((wrote() - w0) / raw), grewMb: r2((dirBytes(dir) - d0) / 1e6), ...m });
} else if (phase === "steady") {
  // As a home really writes: a few events a second for some minutes, so a store's own upkeep (HawDB checkpoints what is
  // 60 s old) comes in too. SECS (200), RATE a second (5).
  const secs = Number(process.env.SECS ?? 200), rate = Number(process.env.RATE ?? 5);
  const head = store.head();
  const es = from.query("SELECT * FROM src WHERE seq > ? ORDER BY seq LIMIT ?").all(total - KEEP, secs * rate) as Ev[];
  const raw = es.reduce((s, e) => s + Buffer.byteLength(e.body), 0);
  const w0 = wrote(), d0 = dirBytes(dir), cpu0 = process.cpuUsage();
  const ts: number[] = [], rs: number[] = [];
  let most = d0, held = 0, peak = 0;
  const t0 = performance.now();
  for (const [i, e] of es.entries()) {
    e.seq = head + i + 1;
    const wait = t0 + (i * 1000) / rate - performance.now();
    if (wait > 0) await Bun.sleep(wait);
    ts.push(time(() => store.append([e]))[0]);
    rs.push(time(() => store.last("channel", 50))[0]);
    held = Math.max(held, ts.at(-1)!, rs.at(-1)!);
    if (i % (rate * 2) === 0) (most = Math.max(most, dirBytes(dir))), (peak = Math.max(peak, mem().rssMb));
  }
  const cpu = process.cpuUsage(cpu0);
  const w1 = wrote();
  const m = mem();
  store.close();
  Object.assign(out, { secs, rate, n: es.length, rawMb: r2(raw / 1e6), appendMs: pct(ts), readMs: pct(rs), wroteMb: r2((w1 - w0) / 1e6), timesRaw: r2((w1 - w0) / raw), withCloseTimesRaw: r2((wrote() - w0) / raw), cpuS: r2((cpu.user + cpu.system) / 1e6), diskBeforeMb: r2(d0 / 1e6), mostDiskMb: r2(most / 1e6), afterCloseMb: r2(dirBytes(dir) / 1e6), ...m });
} else if (phase === "forget") {
  const secret = "qzxsecretqzx";
  const head = store.head();
  const e: Ev = { seq: head + 1, ts: new Date().toISOString(), persona: "default", stream: "channel", origin: "user", kind: "user_msg", body: JSON.stringify({ text: `keep this ${secret} between us` }), supersedes: null };
  /** The files that still say it, looked for in the plain bytes and in every zstd frame that opens without a dictionary. */
  const holds = () => {
    const hit: string[] = [];
    let frames = 0, shut = 0;
    const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
    const walk = (d: string) => {
      for (const f of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, f.name);
        if (f.isDirectory()) { walk(p); continue; }
        const b = readFileSync(p);
        let found = b.includes(secret) ? "plain" : "";
        if (name.startsWith("hawdb")) for (let i = b.indexOf(MAGIC); i >= 0 && !found; i = b.indexOf(MAGIC, i + 4)) {
          const next = b.indexOf(MAGIC, i + 4);
          frames++;
          try {
            if (zstdDecompressSync(b.subarray(i, next < 0 ? undefined : next)).includes(secret)) found = "in a zstd frame";
          } catch {
            shut++;
          }
        }
        if (found) hit.push(`${p.slice(dir.length + 1)} (${found})`);
      }
    };
    walk(dir);
    return { hit, ...(frames ? { frames, shut } : {}) };
  };
  store.append([e]);
  out.afterWrite = holds();
  try {
    const [t] = time(() => store.forget(e.seq));
    out.forgetMs = r2(t);
    out.afterForget = holds();
  } catch (err) {
    out.refused = (err as Error).message;
  }
  store.close();
  out.afterClose = holds();
  // Life goes on: does later work push it out? 3,000 more events, then opened and closed again.
  const more = await openStore(name, { dir, search: on("search"), fsync: false, lib: process.env.HAWDB_LIB || undefined });
  const es = from.query("SELECT * FROM src WHERE seq > ? ORDER BY seq LIMIT 3000").all(total - KEEP) as Ev[];
  const h2 = more.head();
  es.forEach((x, i) => (x.seq = h2 + i + 1));
  // Three times, each with HawDB's own checkpoint after it: it keeps the generation before the newest.
  for (let i = 0; i < es.length; i += 10) {
    more.append(es.slice(i, i + 10));
    if (i % 1000 === 990) await settle();
  }
  more.close();
  if (name.startsWith("sqlite")) {
    const f = join(dir, name === "sqlite-now" ? "ducter.db" : "tuned.db");
    const d = new Database(f);
    d.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    d.close();
  }
  out.afterMore = holds();
} else if (phase === "copy") {
  const to = `${dir}.copy`;
  rmSync(to, { recursive: true, force: true });
  const [ms] = time(() => store.copy(to));
  out.copyMs = Math.round(ms);
  out.copyMb = r2((existsSync(to) && statSync(to).isDirectory() ? dirBytes(to) : statSync(to).size) / 1e6);
  rmSync(to, { recursive: true, force: true });
  Object.assign(out, mem());
  store.close();
} else throw new Error(`no phase ${phase}`);
console.log(JSON.stringify(out));
process.exit(0);
