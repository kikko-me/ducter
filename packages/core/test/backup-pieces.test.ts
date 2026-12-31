// D1212 (design/backup.md): backups as pieces, over a store in memory.
import { expect, test } from "bun:test";
import { type About, type Backup, type BackupSource, check, clear, kept, lineOf, type LogRow, logRows, newSeen, ownOf, type PieceStore, pieceName, readBackup, readPiece, seal, Shelf, writeBackup, type Work } from "../src/backup-pieces.ts";
import { keyFrom, newMaster } from "../src/backup-keys.ts";

const DAY = 86_400_000;
const key = keyFrom(newMaster());
function memory(clock = { at: 0 }) {
  const all = new Map<string, { bytes: Uint8Array; at: number }>();
  const puts: string[] = [];
  const store: PieceStore = {
    put: async (n, bytes) => void (puts.push(n), all.set(n, { bytes, at: clock.at })),
    get: async (n) => all.get(n)?.bytes,
    list: async (p) => [...all].filter(([n]) => n.startsWith(p)).map(([name, x]) => ({ name, at: x.at, size: x.bytes.length })),
    del: async (n) => void all.delete(n),
  };
  return { store, all, puts, clock, seen: newSeen(), own: ownOf() };
}
const about: About = { computer: "made up", os: "linux", partner: "P", left: { dir: "/x" }, redo: [], version: "0", schema: 2 };
const row = (seq: number, body = `{"text":"made up 中文 ${seq} ${"x".repeat(100)}\\n"}`, ts = "2026-12-28T00:00:00Z"): LogRow => [seq, ts,  "p", "channel", "user", "user_msg", body, seq === 3 ? 2 : null];
function home(events: number) {
  const rows = Array.from({ length: events }, (_, i) => row(i + 1));
  const files = new Map<string, { bytes: Buffer; mtime: number }>([["media/a.jpg", { bytes: Buffer.alloc(2500, 7), mtime: 1 }], ["empty.json", { bytes: Buffer.alloc(0), mtime: 1 }]]);
  const reads: string[] = [];
  const tables = Buffer.from("small tables");
  const source: BackupSource = {
    about,
    size: 2500,
    log: {
      head: () => ({ seq: rows.length, tables: { path: "tables.db", size: tables.length, read: async (o, l) => tables.subarray(o, o + l) } }),
      line: (s) => (rows[s - 1] ? lineOf(s, rows[s - 1]![1], rows[s - 1]![4], rows[s - 1]![5]) : undefined),
      rows: (from, limit) => rows.slice(from - 1, from - 1 + limit),
      size: 1000,
    },
    *files() {
      for (const [path, f] of files) yield { path, size: f.bytes.length, stamp: `${f.mtime}`, read: async (o: number, l: number) => (reads.push(path), f.bytes.subarray(o, o + l)) };
    },
  };
  return { rows, files, reads, source };
}
const back = async (m: ReturnType<typeof memory>, name: string) => {
  const b = await readBackup(m.store, key, name);
  const rows: LogRow[] = [];
  for await (const r of logRows(m.store, key, b)) {
    if (!r.rows) throw new Error("missing");
    rows.push(...r.rows);
  }
  const files = new Map<string, Buffer>();
  for (const f of b.files) files.set(f.path, Buffer.concat(await Promise.all(f.pieces.map((p) => readPiece(m.store, key, p)))));
  return { rows, files };
};
/** Writers by a name a test can read. */
const W = (s: string) => Buffer.from(s.padEnd(6).slice(0, 6)).toString("hex");
type M = ReturnType<typeof memory>;
const shelfOf = (m: M) => new Shelf(m.store, key, () => m.clock.at, undefined, m.own).open();
const work = async (m: M, h: ReturnType<typeof home>, now = m.clock.at): Promise<Work> => ({ shelf: await shelfOf(m), source: h.source, now, seen: m.seen, pieceBytes: 1000 });
const writeRaw = async (m: M, h: ReturnType<typeof home>, o: { now?: number; writer?: string; over?: number; last?: string } = {}) => writeBackup({ ...(await work(m, h, o.now)), writer: W(o.writer ?? "a"), began: o.over ? { n: o.over, at: 0 } : { n: 0, at: Infinity, by: W(o.writer ?? "a") }, ...(o.last ? { last: o.last } : {}) });
const write = async (m: M, h: ReturnType<typeof home>, o: Parameters<typeof writeRaw>[2] = {}) => {
  const r = await writeRaw(m, h, o);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const sweep = async (m: M, h: ReturnType<typeof home>, now: number, later?: (e: unknown) => boolean, o: { writer?: string; waits?: boolean } = {}) => {
  const w = await work(m, h, now);
  await check(w);
  return clear({ ...w, ...(o.waits ? { waits: true } : {}), ...(later ? { later } : {}) });
};

test("what comes back is what went, and only what is new is sent again", async () => {
  const [m, h] = [memory(), home(40)];
  const first = await write(m, h);
  expect(await back(m, first.name)).toEqual({ rows: h.rows, files: new Map([...h.files].map(([p, f]) => [p, f.bytes])) });
  h.reads.length = 0;
  expect((await write(m, h)).pieces).toBe(0);
  expect(h.reads).toEqual([]);
  h.rows.push(row(41));
  const third = await write(m, h);
  expect(third.pieces).toBe(1);
  expect((await back(m, third.name)).rows).toEqual(h.rows);
  expect((await back(m, first.name)).rows).toHaveLength(40);
});

test("killed anywhere, the next one goes on from the pieces there", async () => {
  const h = home(40);
  const whole = memory();
  await write(whole, h);
  for (let after = 0; after < whole.puts.length; after++) {
    const m = memory();
    const put = m.store.put;
    m.store.put = async (n, b) => (m.puts.length >= after ? Promise.reject(new Error("killed")) : put(n, b));
    await expect(write(m, h)).rejects.toThrow("killed");
    expect(await m.store.list("m/")).toEqual([]);
    m.store.put = put;
    const r = await write(m, h);
    expect(new Set(m.puts).size).toBe(m.puts.length);
    expect((await back(m, r.name)).rows).toEqual(h.rows);
  }
});

test("a newest list that can't be read any more is passed over, and a newer Ducter's is left alone", async () => {
  const [m, h] = [memory(), home(12)];
  await write(m, h);
  const second = await write(m, h);
  m.all.set(second.name, { bytes: new Uint8Array(60), at: 0 });
  const third = await write(m, h);
  expect([third.backup.n, third.pieces]).toEqual([3, 0]);
  const name = `m/00000009-${W("b")}`;
  await m.store.put(name, seal(key, name, Buffer.from(JSON.stringify({ ...third.backup, v: 2 }))));
  await expect(write(m, h)).rejects.toThrow("newer");
  await expect(sweep(m, h, 99 * DAY)).rejects.toThrow("newer");
});

test("a bucket that keeps for ninety days: clearing leaves for later what may not go yet", async () => {
  const [m, h] = [memory(), home(5)];
  for (let d = 0; d < 12; d++) (m.clock.at = d * DAY), h.rows.push(row(h.rows.length + 1)), await write(m, h, { now: d * DAY });
  m.store.del = () => Promise.reject(new Error("locked"));
  expect(await sweep(m, h, 40 * DAY, (e) => (e as Error).message === "locked")).toEqual({ backups: 0, pieces: 0, aside: 0, gone: [], out: [], lost: [], again: { files: [], backups: [] } });
});

test("a store that changes, swaps, loses or shortens something is noticed", async () => {
  const [m, h] = [memory(), home(40)];
  const r = await write(m, h);
  const [one, two] = r.backup.log.parts.map((p) => p.piece) as [string, string];
  const was = m.all.get(one)!;
  const flipped = Uint8Array.from(was.bytes);
  flipped[40]! ^= 1;
  for (const bytes of [flipped, m.all.get(two)!.bytes, was.bytes.subarray(0, 20), was.bytes.subarray(0, -1)]) {
    m.all.set(one, { ...was, bytes });
    await expect(back(m, r.name)).rejects.toThrow();
  }
  m.all.delete(one);
  await expect(back(m, r.name)).rejects.toThrow("missing");
  // The next backup sends it again.
  expect((await write(m, h)).pieces).toBe(1);
  expect((await back(m, r.name)).rows).toEqual(h.rows);
});

test("names say nothing without the key, and bytes hold no words", async () => {
  const plain = Buffer.from("a file somebody knows");
  expect(pieceName(key, plain)).not.toBe(pieceName(keyFrom(newMaster()), plain));
  expect(seal(key, "p/x", plain).includes("somebody")).toBe(false);
});

test("a list the place shows only later: nothing it needs goes for a month", async () => {
  const [m, h] = [memory({ at: 30 * DAY }), home(20)]; // the last of its month, so it is one to keep
  Object.assign(m, { seen: newSeen() }); // a place that was there before this Ducter
  const photo = () => h.files.set("media/a.jpg", { bytes: Buffer.alloc(2500, m.clock.at / DAY + 9), mtime: m.clock.at });
  photo();
  const old = await write(m, h);
  const { list } = m.store;
  m.store.list = async (p) => (await list(p)).filter((x) => x.name !== old.name);
  m.clock.at = 31 * DAY;
  photo();
  for (let d = 40; d < 55; d++) (m.clock.at = d * DAY), await write(m, h), await sweep(m, h, d * DAY);
  m.store.list = list;
  m.clock.at = 56 * DAY;
  await write(m, h);
  await sweep(m, h, 56 * DAY);
  const was = await back(m, old.name);
  expect(was.files.get("media/a.jpg")).toEqual(Buffer.alloc(2500, 39));
  expect(was.rows.length).toBe(20);
});

test("a stretch that is gone there: made again from this Log, and only from the very same one", async () => {
  const [m, h] = [memory(), home(20)];
  const old = await write(m, h);
  m.all.delete(old.backup.log.parts[0]!.piece);
  await check(await work(m, h));
  expect((await back(m, old.name)).rows).toEqual(h.rows);
  // Of another way than this Log's, nothing is made up: it stays bad.
  const two = await write(m, h);
  h.rows.splice(0, 20, ...h.rows.map((x) => row(x[0], "{}", "2026-12-29T00:00:00Z")));
  for (const p of two.backup.log.parts) m.all.delete(p.piece);
  const w = await work(m, h);
  await check(w);
  expect(Object.keys(m.seen.bad)).toEqual(expect.arrayContaining(two.backup.log.parts.map((p) => p.piece)));
});

test("pieces that aren't there yet cost no backup: said after three days, whole again when they come", async () => {
  const [m, h] = [memory({ at: 30 * DAY }), home(20)];
  const first = await write(m, h);
  const [piece, photo] = [first.backup.log.parts[0]!.piece, first.backup.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!];
  h.files.clear();
  h.rows.splice(0, 20, ...h.rows.map((x) => row(x[0], "{}", "2026-12-29T00:00:00Z"))); // another way since: neither can be made again from here
  const away = [piece, photo].map((n) => [n, m.all.get(n)!] as const);
  for (const [n] of away) m.all.delete(n);
  let r;
  for (let d = 31; d < 55; d++) {
    m.clock.at = d * DAY;
    await write(m, h);
    r = await sweep(m, h, d * DAY);
    // From the first night on it says that it looks again; on the third it is no longer that.
    const before = d < 33;
    expect(r).toMatchObject({ again: { files: before ? ["media/a.jpg"] : [], backups: before ? [first.backup.at] : [] }, out: before ? [] : [first.backup.at], lost: before ? [] : ["media/a.jpg"] });
  }
  expect(r).toMatchObject({ gone: [], out: [first.backup.at] });
  expect(m.all.has(first.name)).toBe(true);
  for (const [n, x] of away) m.all.set(n, x);
  expect(await sweep(m, h, 55 * DAY)).toMatchObject({ gone: [], out: [], lost: [], again: { files: [], backups: [] } });
  await back(m, first.name);
});

test("two Ducters never go on from each other's backup; one that moved does", async () => {
  const [m, h] = [memory(), home(20)];
  const first = await write(m, h);
  const [mine, other] = [home(22), home(22)];
  other.rows[21] = row(22, undefined, "2026-12-28T00:00:01Z");
  await write(m, mine, { writer: "moved" });
  const before = m.all.size;
  expect(await writeRaw(m, other, { writer: "old" })).toMatchObject({ ok: false, error: "another" });
  expect(m.all.size).toBe(before);
  // Started from the first backup on the person's word: it goes on from there, and the newer one stays.
  const again = await write(m, other, { writer: "again", over: 2 });
  expect((await back(m, again.name)).rows).toEqual(other.rows);
  other.rows.push(row(23));
  expect((await write(m, other, { writer: "again", over: 2 })).backup.n).toBe(4);
});

test("old backups go once what is left was read back, and only the pieces nobody needs, never one it didn't write", async () => {
  const [m, h] = [memory(), home(10)];
  for (let d = 0; d < 60; d++) {
    m.clock.at = d * DAY;
    h.rows.push(row(h.rows.length + 1));
    await write(m, h, { now: d * DAY });
  }
  const killed = `p/00/${"0".repeat(64)}`;
  await m.store.put(killed, new Uint8Array(40));
  const gone = { backups: 0, pieces: 0 };
  // One look proves nothing of sixty that were only sent: each night reads its share, and until then the older ones stay beside.
  for (let i = 0; i < 40; i++) {
    const x = await sweep(m, h, (59 + i) * DAY);
    (gone.backups += x.backups), (gone.pieces += x.pieces);
    if (!i) expect(x.backups).toBeLessThan(30);
  }
  const left = await m.store.list("m/");
  expect(gone.backups + left.length).toBe(60);
  expect(left.length).toBeLessThanOrEqual(17);
  expect(gone.pieces).toBeGreaterThan(20);
  expect(m.all.has(killed)).toBe(true);
  for (const b of left) await back(m, b.name);
  // One of its own that is spoilt, and nobody here ever read it: what it needs nobody knows, so all that was there by then stays, for good.
  const bad = left[0]!.name;
  const { at } = await readBackup(m.store, key, bad);
  m.all.set(bad, { bytes: new Uint8Array(50), at: 1 });
  const then = [...m.all.keys()].filter((n) => n.startsWith("p/"));
  const night = (day: number) => sweep(m, h, (day + 40) * DAY);
  for (const day of [60, 60.5, 61]) expect(await night(day)).toEqual({ backups: 0, pieces: 0, aside: 40, gone: [], out: [], lost: [], again: { files: [], backups: [at] } }); // by its own night, not by when somebody spoilt it
  for (let day = 62; day < 62 + 180; day++) expect(await night(day)).toMatchObject({ backups: 0, pieces: 0, out: [at], again: { backups: [] } });
  // And what comes after that is its own again, and goes when its time comes.
  for (let day = 242; day < 300; day++) (m.clock.at = (day + 40) * DAY), h.rows.push(row(h.rows.length + 1)), await write(m, h, { now: (day + 40) * DAY }), await night(day);
  expect([m.all.has(bad), then.filter((n) => !m.all.has(n))]).toEqual([true, []]);
  expect((await m.store.list("m/")).length).toBeLessThan(25);
  for (const b of await m.store.list("m/")) if (b.name !== bad) await back(m, b.name);
}, 20_000);

test("what another one wrote stays for good, and how much of it is of no use here is counted", async () => {
  const [m, h] = [memory(), home(10)];
  h.files.set("media/b.jpg", { bytes: Buffer.alloc(3000, 9), mtime: 1 });
  for (let d = 0; d < 20; d++) (m.clock.at = d * DAY), h.rows.push(row(h.rows.length + 1)), await write(m, h, { writer: "old" });
  const old = [...m.all.keys()];
  h.files.delete("media/b.jpg");
  Object.assign(m, { own: ownOf(), seen: newSeen() });
  let aside = 0;
  for (let d = 20; d < 260; d++) {
    m.clock.at = d * DAY;
    if (d % 5 === 0) h.rows.push(row(h.rows.length + 1)), await write(m, h, { over: 20 });
    ({ aside } = await sweep(m, h, d * DAY));
  }
  expect(old.filter((n) => !m.all.has(n))).toEqual([]);
  expect(m.all.size - old.length).toBeLessThan(60);
  const ours = new Set((await shelfOf(m)).lists.filter((x) => !old.includes(x.name)).flatMap(({ b }) => [...b.log.parts.map((p) => p.piece), ...[b.tables, ...b.files].flatMap((f) => f.pieces)]));
  // Theirs, and what is left of the first one it made here itself: that one is never cleared.
  const first = [...m.all.keys()].filter((n) => n.startsWith("p/") && !ours.has(n) && !old.includes(n));
  expect(first.length).toBe(1);
  expect(aside).toBe([...old.filter((n) => n.startsWith("p/") && !ours.has(n)), ...first].reduce((n, x) => n + m.all.get(x)!.bytes.length, 0));
  expect(aside).toBeGreaterThan(0);
}, 20_000);

test("seven days, four weeks, six months", () => {
  const all = Array.from({ length: 400 }, (_, i) => ({ name: `${i}`, at: i * DAY }));
  const stay = kept(all);
  for (let i = 393; i < 400; i++) expect(stay.has(`${i}`)).toBe(true);
  expect(stay.size).toBeGreaterThanOrEqual(13);
  expect(stay.size).toBeLessThanOrEqual(17);
  expect(kept([{ name: "only", at: 5 }]).has("only")).toBe(true);
  // A clock that was a year ahead for ten days takes no day from the true ones; nor does one that is behind now lose them.
  const odd = [...all, ...Array.from({ length: 10 }, (_, i) => ({ name: `ahead${i}`, at: (765 + i) * DAY }))];
  const both = kept(odd, undefined, 399 * DAY);
  for (const x of stay) expect(both.has(x)).toBe(true);
  expect([...both].filter((x) => x.startsWith("ahead")).length).toBeLessThan(10);
  expect([...kept(all, undefined, 0)].sort()).toEqual([...stay, "0"].sort());
});
