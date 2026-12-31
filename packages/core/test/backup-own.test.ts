// D1212 (design/backup.md "What is deleted there"): a home deletes from a place only what its own record says it wrote there and
// what it has since proven unneeded by reading back. What it doesn't know, it never deletes (the fourteenth outside check).
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bringBack, lookBack } from "../src/backup-back.ts";
import { confirmLock, copyTables, type EngineOpts, handOver, newLock, readConfig, readNext, readStatus, runBackup, setUpBackup, writeConfig } from "../src/backup-home.ts";
import { anewWriter } from "../src/backup-writer.ts";
import { readLeft, writeLeft } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { readBundle, writeBundle } from "../src/move-bundle.ts";
import { arrive, settleMove } from "../src/move-state.ts";

const DAY = 86_400_000;
const T0 = Date.now() - 300 * DAY;
let dir: string;
beforeEach(() => ((dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-own-")))), void (process.env.DUCTER_SAVED_KEY = "file")));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const opts = (o: EngineOpts = {}): EngineOpts => ({ share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "", platform: "linux", env: {} }, ...o });
const say = (d: string, text: string, n = 1) => {
  const l = openLog({ path: join(d, "ducter.db"), persona: "p" });
  for (let i = 0; i < n; i++) l.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `${text} ${i}` } } as never);
  l.close();
};
const files = (root: string) => (existsSync(root) ? (readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(join(root, f)).isFile()) : []);
const only = (root: string, what: RegExp) => files(root).filter((f) => what.test(f)).sort();
const root = (d: string) => (readConfig(d)!.on!.where as { root: string }).root;
const photo = (seed: number) => Buffer.alloc(5000).map((_, i) => (i * 7919 + seed) % 251);
const put = (d: string, name: string, seed: number) => (mkdirSync(join(d, "media"), { recursive: true }), writeFileSync(join(d, "media", name), photo(seed)));
/** One night; what it wrote has that night's time, as it would. */
async function night(d: string, day: number, o: EngineOpts = {}) {
  const at = T0 + day * DAY;
  const had = new Set(files(root(d)));
  const r = await runBackup(d, opts({ now: () => at, ...o }));
  for (const f of files(root(d))) if (!had.has(f)) utimesSync(join(root(d), f), at / 1000, at / 1000);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}
/** What a drive's app does: the file, with the time it had. */
const bring = (from: string, to: string, what: RegExp) => {
  for (const f of only(from, what)) if (!existsSync(join(to, f))) mkdirSync(dirname(join(to, f)), { recursive: true }), cpSync(join(from, f), join(to, f), { preserveTimestamps: true });
};
const setUp = async (d: string, where: string, day: number) => {
  mkdirSync(join(dir, where), { recursive: true });
  const s = await setUpBackup(d, { folder: join(dir, where) }, opts({ now: () => T0 + day * DAY }));
  if (!s.ok) throw new Error(s.why);
  if (s.passphrase) confirmLock(d);
  return s.passphrase ?? "";
};
const look = async (where: string, words: string) => ((l) => (l.ok ? l.backups : Promise.reject(new Error(l.why))))(await lookBack(join(dir, "nobody"), { folder: join(dir, where) }, words, opts()));
/** Those offered there that have nothing missing, by when they were made: so many days on. */
const whole = async (where: string, words: string) => (await look(where, words)).filter((b) => !b.missing && !b.without && !b.older).map((b) => Math.round((Date.parse(b.at) - T0) / DAY)).sort((a, b) => a - b);
/** Nine nights, and a photo that was deleted before the eighth: only backups have it. */
async function nine(where = "a") {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, where, 0);
  put(d, "photo.jpg", 1);
  for (let day = 1; day <= 9; day++) {
    say(d, `day ${day}`, 5);
    if (day === 8) rmSync(join(d, "media", "photo.jpg"));
    await night(d, day);
  }
  return { d, words };
}
async function back(where: string, words: string, name: string, day: number) {
  const l = await lookBack(join(dir, "nobody"), { folder: join(dir, where) }, words, opts());
  if (!l.ok) throw new Error(l.why);
  const d = join(dir, name);
  const r = await bringBack({ ...opts({ now: () => T0 + day * DAY }), dataDir: d, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: "another" });
  if (!r.ok) throw new Error(r.why);
  arrive(d, T0 + day * DAY), settleMove(d);
  return d;
}
const NINE = [3, 4, 5, 6, 7, 8, 9];
const REST = /^(?![pf]\/)/;

for (const [order, first, rest] of [["pieces", /^[pf]\//, REST], ["lists", /^m\//, /./]] as const)
  test(`moved to a new computer whose drive brings the older backups later, ${order} first and with the times they had: they all come back whole`, async () => {
    const { d, words } = await nine();
    const had = await whole("a", words);
    expect(had).toEqual(expect.arrayContaining(NINE));
    const file = join(dir, "one.ducter");
    expect((await writeBundle({ dataDir: d, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false })).ok).toBe(true);
    const n = join(dir, "new");
    expect(await readBundle({ dataDir: n, file, passphrase: "made-up-passphrase", machine: "another" })).toMatchObject({ ok: true });
    arrive(n, T0 + 25 * DAY), settleMove(n);
    await setUp(n, "b", 26);
    await night(n, 26);
    bring(root(d), root(n), first);
    await night(n, 27);
    bring(root(d), root(n), rest);
    for (let day = 28; day < 34; day++) await night(n, day);
    expect(await whole("b", words)).toEqual(expect.arrayContaining(had));
    expect(readStatus(n).flaws?.lost).toBeUndefined();
  }, 60_000);

test("a drive that stood still for weeks brings what it never sent, long after somebody else came back from the rest: it all comes back whole", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  const there = join(dir, "b", root(d).slice(join(dir, "a").length + 1));
  for (let day = 1; day <= 9; day++) {
    say(d, `day ${day}`, 5);
    if (day === 6) put(d, "photo.jpg", 1);
    await night(d, day);
    if (day === 3) bring(root(d), there, /./); // the last its app sent
  }
  const had = await whole("a", words);
  const n = await back("b", words, "new", 10);
  for (let day = 11; day < 45; day++) say(n, `on ${day}`), await night(n, day);
  bring(root(d), there, /^[pf]\//);
  await night(n, 45);
  bring(root(d), there, /^m\//);
  for (let day = 46; day < 51; day++) await night(n, day);
  expect(await whole("b", words)).toEqual(expect.arrayContaining(had));
}, 60_000);

test("the same home, its folder made anew and brought again over two days: it goes on under another name, so no old backup and no new one is in the other's place", async () => {
  const { d, words } = await nine();
  const cloud = join(dir, "cloud");
  cpSync(root(d), cloud, { recursive: true, preserveTimestamps: true });
  const had = await whole("a", words);
  const was = only(cloud, /^m\//);
  rmSync(root(d), { recursive: true });
  await setUp(d, "a", 25);
  await night(d, 26);
  expect(only(root(d), /^m\//).filter((x) => was.includes(x))).toEqual([]);
  bring(cloud, root(d), /^[pf]\//);
  await night(d, 27);
  bring(cloud, root(d), /^m\//);
  for (let day = 28; day < 32; day++) await night(d, day);
  expect(await whole("a", words)).toEqual(expect.arrayContaining(had));
}, 60_000);

test("chosen again while only some of its backups are there: the next one doesn't take the name of one that is still on its way", async () => {
  const { d, words } = await nine();
  const cloud = join(dir, "cloud");
  cpSync(root(d), cloud, { recursive: true, preserveTimestamps: true });
  const last = only(root(d), /^m\//).slice(-3);
  for (const x of last) rmSync(join(root(d), x));
  const had = await whole("a", words);
  await setUp(d, "a", 10);
  for (let day = 10; day < 13; day++) say(d, `day ${day}`), await night(d, day);
  expect(only(root(d), /^m\//).filter((x) => last.includes(x))).toEqual([]);
  bring(cloud, root(d), /./);
  expect(await whole("a", words)).toEqual(expect.arrayContaining([...had, 7, 8, 9]));
}, 60_000);

test("its own that nobody needs goes, once what stands for it was read back; without its record nothing does, and how much stays behind is known", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  for (let day = 1; day <= 12; day++) say(d, `day ${day}`, 5), put(d, "photo.jpg", day), await night(d, day);
  const all = () => only(root(d), /^[pfm]\//);
  const half = all();
  for (let day = 13; day <= 40; day++) say(d, `day ${day}`, 5), put(d, "photo.jpg", day), await night(d, day);
  expect(only(root(d), /^m\//).length).toBeLessThan(20);
  expect(half.filter((x) => !all().includes(x)).length).toBeGreaterThan(5);
  expect((await whole("a", words)).length).toBe(only(root(d), /^m\//).length);
  expect(readStatus(d).aside ?? 0).toBe(0);
  for (const f of readdirSync(join(d, "backup-work"))) if (/^wrote-/.test(f)) rmSync(join(d, "backup-work", f));
  const then = all();
  for (let day = 41; day <= 80; day++) say(d, `day ${day}`, 5), put(d, "photo.jpg", day), await night(d, day);
  expect(then.filter((x) => !all().includes(x))).toEqual([]);
  expect(only(root(d), /^m\//).filter((x) => !then.includes(x)).length).toBeLessThan(18);
  expect((await whole("a", words)).length).toBe(only(root(d), /^m\//).length);
}, 90_000);

test("an older backup goes for newer ones only when those were read back and are right", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  await night(d, 1), await night(d, 2);
  // From here on the drive changes a byte of each piece of the Log it takes for the first time, and says nothing.
  const once = new Set<string>();
  const bad: EngineOpts["over"] = (s) => ({ ...s, put: (n, b) => s.put(n, n.startsWith("p/") && !once.has(n) && once.add(n) ? Buffer.from(b).map((x, i) => (i === 40 ? x ^ 1 : x)) : b) });
  for (let day = 3; day <= 20; day++) {
    say(d, `day ${day}`, 5);
    await night(d, day, { over: bad });
    // Seven nights and more that nobody has read, or that were read and are wrong, are no reason for it to go.
    const good = await whole("a", words);
    expect(good.filter((x) => x > 2).length >= 7 || good.includes(2)).toBe(true);
  }
}, 60_000);

test("a list there that nobody can read holds up nothing that was written after it, and all that was before stays", async () => {
  const { d } = await nine();
  const strange = join(root(d), "m", `00000005-${"ab".repeat(6)}`);
  writeFileSync(strange, "somebody's, and spoilt");
  const then = only(root(d), /^[pf]\//);
  let after: string[] = [];
  for (let day = 10; day <= 60; day++) {
    say(d, `day ${day}`, 5), put(d, "photo.jpg", day), await night(d, day);
    if (day === 20) after = only(root(d), /^[pf]\//).filter((x) => !then.includes(x));
  }
  expect(existsSync(strange)).toBe(true);
  expect(then.filter((x) => !existsSync(join(root(d), x)))).toEqual([]);
  expect(after.some((x) => !existsSync(join(root(d), x)))).toBe(true);
}, 90_000);

test("a backup of its own that somebody took away: what only that one needs stays, as it may come again", async () => {
  const { d, words } = await nine();
  const one = only(root(d), /^m\//)[3]!;
  renameSync(join(root(d), one), join(dir, "aside"));
  for (let day = 10; day <= 50; day++) say(d, `day ${day}`, 5), await night(d, day);
  renameSync(join(dir, "aside"), join(root(d), one));
  expect((await look("a", words)).find((b) => b.id === one)).toMatchObject({ entries: expect.any(Number) });
  expect((await look("a", words)).find((b) => b.id === one)).not.toHaveProperty("missing");
}, 90_000);

test("half-written files: one of its own that a kill left goes the next night, anybody else's stays however old it is", async () => {
  const { d } = await nine();
  const { writer } = readConfig(d)!;
  const [own, other] = [join(root(d), `.sending-${writer}-abc`), join(root(d), ".sending-0123456789ab")];
  for (const x of [own, other]) writeFileSync(x, "half"), utimesSync(x, 0, 0);
  await night(d, 11);
  expect([existsSync(own), existsSync(other)]).toEqual([false, true]);
}, 60_000);

test("a place from before whose folder isn't there now stays on record, and so does the passphrase that opens it; a disk that is there and was emptied doesn't", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "hi", 5);
  mkdirSync(join(dir, "disk1"));
  const words = await setUp(d, "disk1", 0);
  await night(d, 1);
  // As one that is plugged in: what a test has is a folder, and any folder can be one that an app is still filling.
  const c = readConfig(d)!;
  writeFileSync(join(d, "backup.json"), JSON.stringify({ ...c, on: { ...c.on!, place: { ...c.on!.place, kind: "disk" } } }));
  await setUp(d, "b", 1.5);
  const n = await (await night(d, 2), back("b", words, "new", 3));
  const at = readConfig(n)!.former![0]!.place.at;
  renameSync(at, join(dir, "cloud"));
  await night(n, 4);
  expect(readConfig(n)!.former?.map((x) => x.place.at)).toEqual([at]);
  renameSync(join(dir, "cloud"), at);
  const next = await newLock(n, opts({ now: () => T0 + 5 * DAY }));
  expect(next.ok).toBe(true);
  handOver(n), confirmLock(n);
  await night(n, 6);
  expect(readConfig(n)!.former?.map((x) => x.place.at)).toEqual([at]);
  for (const x of readdirSync(at)) rmSync(join(at, x), { recursive: true });
  await night(n, 7);
  expect(readConfig(n)!.former).toBeUndefined();
}, 60_000);

test("coming back again and again without some entries: the record says each once, whatever the generation, and one that had grown is read as that", async () => {
  const N = 20;
  const d = join(dir, "home");
  mkdirSync(d);
  const l = openLog({ path: join(d, "ducter.db"), persona: "p" });
  for (let i = 0; i < N; i++) {
    l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: `s${i}`, from: "claude-code", words: "go on", draft: "go on", path: `/h/s${i}` }], looked: ["claude-code"], look: true } } } as never);
    l.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `on ${i}` } } as never);
  }
  l.close();
  const big: EngineOpts = { pieceBytes: 1_000_000 };
  const words = await setUp(d, "a", 0);
  await night(d, 1, big);
  const at = root(d);
  for (const e of readdirSync(join(at, "f"))) if (!/^0+$/.test(e)) rmSync(join(at, "f", e), { recursive: true });
  const sizes: number[] = [];
  let home = d;
  for (let g = 1; g <= 6; g++) {
    home = await back("a", words, `gen${g}`, 2 * g);
    sizes.push(statSync(join(home, "left-out.json")).size);
    say(home, `gen ${g}`);
    await night(home, 2 * g + 1, big);
  }
  expect(Math.max(...sizes)).toBeLessThan(sizes[0]! * 1.5);
  const is = readLeft(home)!;
  expect(is.missing!.reduce((n, m) => n + m.entries, 0)).toBe(N);
  // As one was written before: every part and every word many times over.
  writeFileSync(join(home, "left-out.json"), JSON.stringify({ ...is, missing: is.missing!.map((m) => ({ ...m, parts: Array(400).fill(m.parts).flat(), words: Array(400).fill(m.words).flat() })) }));
  expect(readLeft(home)).toEqual(is);
  writeLeft(home, readLeft(home)!);
  expect(statSync(join(home, "left-out.json")).size).toBeLessThan(sizes[0]! * 1.5);
}, 120_000);

test("a new passphrase that nobody has written down yet doesn't keep the one before it in the place", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "hi", 5);
  const first = await setUp(d, "a", 0);
  await night(d, 1);
  // Away while it is taken out: only the next night could.
  const second = ((r) => (r.ok ? r.passphrase : ""))(await newLock(d, opts({ now: () => T0 + 1.5 * DAY })));
  handOver(d), confirmLock(d);
  const third = ((r) => (r.ok ? r.passphrase : ""))(await newLock(d, opts({ now: () => T0 + 1.6 * DAY })));
  handOver(d);
  await night(d, 2);
  const opens = async (w: string) => (await lookBack(join(dir, "nobody"), { folder: join(dir, "a") }, w, opts())).ok;
  expect([await opens(first), await opens(second), await opens(third)]).toEqual([false, true, true]);
}, 60_000);

test("what the Log keeps twice for a quick start isn't sent every night", () => {
  const d = join(dir, "home");
  mkdirSync(d);
  const l = openLog({ path: join(d, "ducter.db"), persona: "p", starting: true });
  l.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", item: { role: "user", text: "blue door" } } } as never);
  l.close();
  using was = new Database(join(d, "ducter.db"));
  expect(was.query("SELECT count(*) AS n FROM task_lines").get()).toEqual({ n: 1 });
  copyTables(join(d, "ducter.db"), join(dir, "tables.db"));
  using db = new Database(join(dir, "tables.db"));
  expect((db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((x) => x.name).filter((x) => /^(events|task_lines)/.test(x))).toEqual([]);
});

// ---------- the first night in a place with a key that was in use before (the fifteenth check) ----------

/** A home that moved to a computer whose drive shows none of the older backups for so many days; there a photo it brought is deleted on the second day. */
async function moved(shows: number, cut = 0) {
  const S = 30;
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  put(d, "photo.jpg", 1);
  for (let day = 1; day <= 9; day++) say(d, `day ${day}`, 5), await night(d, day);
  const had = await whole("a", words);
  const file = join(dir, "one.ducter");
  expect((await writeBundle({ dataDir: d, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false })).ok).toBe(true);
  const n = join(dir, "new");
  expect(await readBundle({ dataDir: n, file, passphrase: "made-up-passphrase", machine: "another" })).toMatchObject({ ok: true });
  arrive(n, T0 + (S - 1) * DAY), settleMove(n);
  await setUp(n, "b", S);
  if (cut) {
    let puts = 0;
    const r = await runBackup(n, opts({ now: () => T0 + (S - 0.5) * DAY, over: (s) => ({ ...s, put: (x, b) => (++puts > cut ? Promise.reject(new Error("cut")) : s.put(x, b)) }) }));
    expect(r.ok).toBe(false);
    expect(only(root(n), /^p\//).length).toBeGreaterThan(0);
    expect(only(root(n), /^m\//)).toEqual([]);
  }
  const ever = new Set<string>(); // what lay here once and was deleted here is deleted in the cloud too
  for (let day = S; day <= S + shows; day++) {
    if (day === S + 1) rmSync(join(n, "media", "photo.jpg"));
    say(n, `on ${day}`), await night(n, day);
    for (const f of files(root(n))) ever.add(f);
  }
  for (const f of ever) if (!existsSync(join(root(n), f))) rmSync(join(root(d), f), { force: true });
  bring(root(d), root(n), /./);
  for (let day = S + 1 + shows; day < S + 7 + shows; day++) say(n, `on ${day}`), await night(n, day);
  return { had, now: await whole("b", words) };
}
for (const [shows, cut] of [[3], [6], [8], [12], [30], [12, 3]] as [number, number?][])
  test(`moved to a drive that shows the older backups only after ${shows} days${cut ? ", its first night cut off" : ""}: what the first backup there was made of stays, so they are whole`, async () => {
    const { had, now } = await moved(shows, cut);
    expect(now).toEqual(expect.arrayContaining(had));
  }, 60_000);

const COPIES = {
  "in its place": (copy: string, d: string) => (rmSync(d, { recursive: true }), cpSync(copy, d, { recursive: true, preserveTimestamps: true }), d),
  "over the files that are there": (copy: string, d: string) => {
    for (const f of files(copy)) if (existsSync(join(d, f))) writeFileSync(join(d, f), readFileSync(join(copy, f)));
      else mkdirSync(dirname(join(d, f)), { recursive: true }), cpSync(join(copy, f), join(d, f));
    for (const f of files(d)) if (!existsSync(join(copy, f))) rmSync(join(d, f));
    return d;
  },
  elsewhere: (copy: string, d: string) => (rmSync(d, { recursive: true }), copy),
};
/** The home as it was on day 3 goes on from day 31, while its drive shows nothing of what came in between; a photo of day 3 is in all of it. */
async function putBack(how: keyof typeof COPIES, shows: number, cut = false) {
  const d = join(dir, "home"), S = 31;
  mkdirSync(d);
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  for (let day = 1; day <= 3; day++) say(d, `day ${day}`, 5), await night(d, day);
  put(d, "photo.jpg", 1);
  const copy = join(dir, "copy"), away = join(dir, "cloud"), at = root(d);
  cpSync(d, copy, { recursive: true, preserveTimestamps: true });
  const early = files(at);
  for (let day = 4; day <= 30; day++) say(d, `day ${day}`, 5), await night(d, day);
  cpSync(at, away, { recursive: true, preserveTimestamps: true });
  const had = await whole("a", words);
  const n = COPIES[how](copy, d);
  for (const f of files(at)) if (!early.includes(f)) rmSync(join(at, f));
  if (cut) expect((await runBackup(n, opts({ now: () => T0 + (S - 0.5) * DAY, over: (s) => ({ ...s, put: () => Promise.reject(new Error("cut")) }) }))).ok).toBe(false);
  const ever = new Set<string>(); // what lay here once and was deleted here is deleted in the cloud too
  for (let day = S; day <= S + shows; day++) {
    if (day === S + 1) rmSync(join(n, "media", "photo.jpg"));
    say(n, `on ${day}`), await night(n, day);
    for (const f of files(at)) ever.add(f);
  }
  for (const f of ever) if (!existsSync(join(at, f))) rmSync(join(away, f), { force: true });
  bring(away, at, /./);
  for (let day = S + 1 + shows; day < S + 7 + shows; day++) say(n, `on ${day}`), await night(n, day);
  return { had, now: await whole("a", words) };
}
for (const [how, shows, cut] of [["elsewhere", 5], ["elsewhere", 12], ["elsewhere", 30], ["in its place", 12], ["in its place", 30, true], ["over the files that are there", 12], ["over the files that are there", 30, true]] as [keyof typeof COPIES, number, boolean?][])
  test(`an older copy of the home put back ${how}${cut ? ", its first night cut off" : ""}, and the drive shows the newer backups only after ${shows} days: they all come back whole`, async () => {
    const { had, now } = await putBack(how, shows, cut);
    expect(had.length).toBeGreaterThan(8);
    expect(now).toEqual(expect.arrayContaining(had));
  }, 60_000);

const missing = async (where: string, words: string, had: number[]) => { const now = await whole(where, words); return had.filter((x) => !now.includes(x)); };
/** The same, and the first night after it may go to another place. */
for (const by of ["straight", "by another place"] as const)
  test(`an older copy put back goes on ${by}; the first place's drive shows the newer backups after 30 days`, async () => {
    const d = join(dir, "home"), n = join(dir, "again"), S = 7, shows = 30;
    mkdirSync(d);
    say(d, "blue door", 30);
    const words = await setUp(d, "a", 0);
    put(d, "photo.jpg", 1);
    for (let day = 1; day <= 3; day++) say(d, `day ${day}`, 5), await night(d, day);
    const at = root(d), away = join(dir, "cloud"), early = files(at);
    cpSync(d, n, { recursive: true, preserveTimestamps: true });
    for (let day = 4; day <= 6; day++) say(d, `day ${day}`, 5), await night(d, day);
    cpSync(at, away, { recursive: true, preserveTimestamps: true });
    const had = await whole("a", words);
    rmSync(d, { recursive: true });
    for (const f of files(at)) if (!early.includes(f)) rmSync(join(at, f));
    if (by !== "straight") {
      await setUp(n, "b", S);
      say(n, "b"), await night(n, S);
      await setUp(n, "a", S + 0.5);
      expect(root(n)).toBe(at);
    }
    const ever = new Set<string>(files(at));
    rmSync(join(n, "media", "photo.jpg"));
    for (let day = S + 1; day <= S + shows; day++) {
      say(n, `on ${day}`), await night(n, day);
      for (const f of files(at)) ever.add(f);
    }
    for (const f of ever) if (!existsSync(join(at, f))) rmSync(join(away, f), { force: true });
    bring(away, at, /./);
    for (let day = S + 1 + shows; day < S + 7 + shows; day++) say(n, `on ${day}`), await night(n, day);
    const lost = await missing("a", words, had);
    expect(lost).toEqual([]);
  }, 120_000);

const itsOwn = (d: string, mark: string) => { const p = join(d, "backup-work", `wrote-${mark}`), all = new Set<string>(); if (existsSync(p)) for (const x of readFileSync(p, "utf8").split("\n")) x[0] === "+" ? all.add(x.slice(1)) : all.delete(x.slice(1)); return all; };
const sums = (r: string) => Object.fromEntries(files(r).sort().map((f) => [f, Bun.hash(readFileSync(join(r, f))).toString(36)]));

test("the first night of an older copy is cut at every request: it is still known as one, or has begun anew with nothing from before as its own", async () => {
  const d = join(dir, "home"), n = join(dir, "again");
  mkdirSync(d), say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  put(d, "photo.jpg", 1);
  for (let day = 1; day <= 3; day++) say(d, `day ${day}`, 5), await night(d, day);
  cpSync(d, n, { recursive: true, preserveTimestamps: true });
  const at = root(d), mark = readConfig(d)!.on!.mark, who = readConfig(d)!.writer, early = files(at);
  cpSync(at, join(dir, "early"), { recursive: true, preserveTimestamps: true });
  let half = 0;
  for (let k = 0; ; k++) {
    // k = 0: killed inside the note itself, with the mark beside written and the settings not.
    const x = join(dir, `try${k}`);
    cpSync(n, x, { recursive: true, preserveTimestamps: true });
    rmSync(at, { recursive: true }), cpSync(join(dir, "early"), at, { recursive: true, preserveTimestamps: true });
    if (!k) writeFileSync(`${x}.backups.json`, JSON.stringify({ night: "0123456789ab" }));
    let i = 0;
    const r = k ? await runBackup(x, opts({ now: () => T0 + 7 * DAY, step: () => { if (++i >= k) throw Object.assign(new Error("cut"), { code: "EIO" }); } })) : undefined;
    if (k && i < k) break;
    if (readConfig(x)!.writer !== who) half++;
    for (let day = 8; day <= 9; day++) say(x, `on ${day}`), await night(x, day);
    expect([k, readConfig(x)!.writer === who]).toEqual([k, false]);
    const own = itsOwn(x, mark);
    expect([k, early.filter((f) => own.has(f))]).toEqual([k, []]);
    expect([k, await missing("a", words, [1, 2, 3])]).toEqual([k, []]);
    rmSync(x, { recursive: true });
  }
  expect(half).toBeGreaterThan(0);
}, 120_000);

for (const early of [false, true])
  test(`its twin goes on there: the copy writes nothing, and Start its own ${early ? "before any night" : "after two such nights"} leaves the twin's place alone`, async () => {
    const d = join(dir, "home"), n = join(dir, "again");
    mkdirSync(d), say(d, "blue door", 30);
    const words = await setUp(d, "a", 0);
    put(d, "photo.jpg", 1);
    for (let day = 1; day <= 3; day++) say(d, `day ${day}`, 5), await night(d, day);
    cpSync(d, n, { recursive: true, preserveTimestamps: true });
    // The twin has another name since, as after any copy put back.
    writeConfig(d, { ...anewWriter(readConfig(d)!, T0 + 3.5 * DAY), ran: readConfig(d)!.ran });
    for (let day = 4; day <= 6; day++) say(d, `day ${day}`, 5), await night(d, day);
    const was = sums(root(d)), who = readConfig(n)!.writer;
    rmSync(join(n, "media", "photo.jpg"));
    if (!early)
      for (let day = 7; day <= 8; day++) {
        say(n, "beside", 5);
        expect(await runBackup(n, opts({ now: () => T0 + day * DAY }))).toMatchObject({ ok: false, why: "another" });
        expect(sums(root(d))).toEqual(was);
        expect(readConfig(n)!.writer).toBe(who);
      }
    const s = await setUpBackup(n, { folder: join(dir, "a") }, { ...opts({ now: () => T0 + 9 * DAY }), fresh: true });
    if (!s.ok) throw new Error(s.why);
    // As the door does once the person has written it down.
    handOver(n), confirmLock(n), readNext(n);
    expect(root(n)).not.toBe(root(d));
    for (let day = 10; day <= 24; day++) say(n, `on ${day}`), await night(n, day);
    expect(sums(root(d))).toEqual(was);
    expect(await missing("a", words, [1, 2, 3, 4, 5, 6])).toEqual([]);
    // Chosen once more, by the folder both are in: its own, never the twin's.
    await setUp(n, "a", 25), await night(n, 25);
    expect(root(n)).not.toBe(root(d));
    expect(sums(root(d))).toEqual(was);
    // And the twin goes on undisturbed.
    say(d, "twin"), await night(d, 26);
    const own = s.passphrase!;
    expect((await look("a", own)).length).toBeGreaterThan(3);
    const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "a") }, words, opts());
    expect(l.ok && l.backups.some((b) => b.at > new Date(T0 + 25.5 * DAY).toISOString())).toBe(true);
  }, 120_000);

test("a home that is only itself goes on as itself: started again, its folder given another name, a night cut off, nothing to be written beside it", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  await setUp(d, "a", 0);
  const { writer } = readConfig(d)!;
  await night(d, 1), await night(d, 2);
  await runBackup(d, opts({ now: () => T0 + 2.5 * DAY, over: (s) => ({ ...s, put: () => Promise.reject(new Error("cut")) }) }));
  await night(d, 3);
  const now = join(dir, "renamed");
  renameSync(d, now);
  await night(now, 4), await night(now, 5);
  rmSync(`${now}.backups.json`), mkdirSync(`${now}.backups.json`); // nothing can have that name
  await night(now, 6), await night(now, 7);
  expect(readConfig(now)!.writer).toBe(writer);
  expect(only(root(now), /^m\//).every((x) => x.endsWith(writer))).toBe(true);
}, 60_000);

test("a home whose key was made for this place: what was deleted leaves its first backup's pieces too, in time", async () => {
  const d = join(dir, "home");
  mkdirSync(d);
  say(d, "blue door", 30);
  await setUp(d, "a", 0);
  mkdirSync(join(d, "media"), { recursive: true }), writeFileSync(join(d, "media", "photo.jpg"), randomBytes(4000)); // two pieces, the only ones that don't get smaller
  await night(d, 1);
  const first = only(root(d), /^p\//).filter((x) => statSync(join(root(d), x)).size >= 2000);
  expect(first.length).toBe(2);
  rmSync(join(d, "media", "photo.jpg"));
  for (let day = 2; day < 300; day += day < 12 ? 1 : 5) say(d, `day ${day}`), await night(d, day);
  expect(first.filter((x) => existsSync(join(root(d), x)))).toEqual([]);
  expect(readStatus(d).aside).toBeUndefined();
}, 60_000);

test("each day's own file arrives wrong: the older backups that have it right stay until newer ones are proven", async () => {
  const d = join(dir, "home");
  mkdirSync(join(d, "media"), { recursive: true });
  say(d, "blue door", 30);
  const words = await setUp(d, "a", 0);
  const daily = () => writeFileSync(join(d, "media", "daily.bin"), randomBytes(1990));
  daily(), await night(d, 1), daily(), await night(d, 2);
  const bad: EngineOpts["over"] = (s) => ({ ...s, put: (n, b) => s.put(n, n.startsWith("p/") && b.length > 1995 ? Buffer.from(b).map((x, i) => (i === 40 ? x ^ 1 : x)) : b) });
  for (let day = 3; day <= 20; day++) say(d, `day ${day}`, 1), daily(), await night(d, day, { over: bad });
  const left = (await look("a", words)).map((b) => Math.round((Date.parse(b.at) - T0) / DAY));
  expect(left).toContain(2);
}, 60_000);
