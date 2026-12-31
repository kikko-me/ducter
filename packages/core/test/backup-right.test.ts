// D1212 (design/backup.md "The key and its lock", "What didn't come back"): the passphrase the person was shown opens what
// is locked, whatever becomes of the key here; and a home that came back says of each thing whether it is here, here as
// it was at another time, or not here, until the very thing is. No night changes anything here: only Try again does. Found by the sixth outside check. The
// slow ones are many nights in a row, or real passphrases: what a place still opens with can only be tried.
import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { bringBack, lookBack, tryAgain } from "../src/backup-back.ts";
import { confirmLock, type EngineOpts, flawsOf, leftHere, newLock, openWhere, readConfig, readMaster, readStatus, runBackup, settlePlace, setUpBackup, stopBackups } from "../src/backup-home.ts";
import { keyFrom } from "../src/backup-keys.ts";
import { readPiece, Shelf } from "../src/backup-pieces.ts";
import { describe as whatIs } from "../src/backup-places.ts";
import { againOf, FROM, leftView, readLeft, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { arrive, settleMove } from "../src/move-state.ts";
import { openSaved } from "../src/saved/store.ts";

const DAY = 86_400_000;
const dir = mkdtempSync(join(tmpdir(), "ducter-right-"));
const was = process.env.DUCTER_SAVED_KEY;
const ROOT = process.getuid?.() === 0;
const clock = { now: Date.UTC(2026, 0, 1, 3) };
beforeAll(() => {
  process.env.DUCTER_SAVED_KEY = "file";
  // The person's drive, as its app says where it is.
  mkdirSync(join(dir, "person", "Dropbox"), { recursive: true });
});
afterAll(() => {
  if (was === undefined) delete process.env.DUCTER_SAVED_KEY;
  else process.env.DUCTER_SAVED_KEY = was;
  rmSync(dir, { recursive: true, force: true });
});
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: join(dir, "person"), platform: "linux", env: {}, mounts: "", running: ["dropbox"] }, now: () => clock.now };
const drive = (): PlacePick => ({ folder: join(dir, "person", "Dropbox") });
const disk = (n: string): PlacePick => (mkdirSync(join(dir, n), { recursive: true }), { folder: join(dir, n) });
const root = (n: string) => ((d) => join(d, readdirSync(d).find((x) => x.startsWith("Ducter Backup"))!))(join(dir, n));
const F = "media/thesis.md";
const [DRAFT, DONE] = ["first draft, one page", `finished, three hundred pages ${"x".repeat(1200)}`];
const put = (d: string, bytes: string | Buffer, path = F) => (mkdirSync(dirname(join(d, path)), { recursive: true }), writeFileSync(join(d, path), bytes));
const read = (d: string, path = F) => (existsSync(join(d, path)) ? readFileSync(join(d, path), "utf8") : undefined);
function home(n: string) {
  const d = join(dir, n);
  mkdirSync(join(d, "media"), { recursive: true });
  const log = openLog({ path: join(d, "ducter.db"), persona: "p" });
  for (let i = 0; i < 40; i++) log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `word ${i} of ${n}` } } as never);
  log.close();
  writeFileSync(join(d, "persona.json"), '{"name":"P"}');
  return d;
}
/** As the page does it: what is shown is written down. */
async function use(d: string, pick: PlacePick, o: EngineOpts & { fresh?: boolean } = {}) {
  const r = await setUpBackup(d, pick, { ...fast, ...o });
  if (r.ok && r.passphrase) confirmLock(d);
  return r;
}
const shown = async (d: string, pick: PlacePick) => ((r) => (r.ok ? r.passphrase! : r.why))(await use(d, pick));
const night = (d: string, o: EngineOpts = {}) => ((clock.now += DAY), runBackup(d, { ...fast, ...o }));
const nights = async (d: string, n: number, o: EngineOpts = {}) => {
  for (let i = 0; i < n; i++) expect((await night(d, o)).ok).toBe(true);
};
/** The person's own Try again, and the start after it. */
const again = async (d: string, o: EngineOpts = {}) => {
  const r = await tryAgain(d, { ...fast, ...o });
  settleAgain(d);
  return r;
};
const look = (pick: PlacePick, words: string) => lookBack(join(dir, "nobody"), pick, words, fast);
const opens = async (pick: PlacePick, words: string) => (await look(pick, words)).ok;
async function back(n: string, pick: PlacePick, words: string) {
  const d = join(dir, n);
  mkdirSync(d, { recursive: true });
  const l = await lookBack(d, pick, words, fast);
  if (!l.ok) throw new Error(l.why);
  const r = await bringBack({ ...fast, dataDir: d, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: `made-up ${n}` });
  if (!r.ok) throw new Error(r.why);
  arrive(d, clock.now), settleMove(d);
  return { d, offer: l.backups[0]!, r };
}
const lists = async (d: string) => (await new Shelf(openWhere(readConfig(d)!.on!.where, undefined, fast), keyFrom(readMaster(d)!)).open()).lists;
const pieceOf = async (d: string, path = F) => (await lists(d))[0]!.b.files.find((x) => x.path === path)!.pieces[0]!;
const all = (at: string) => (readdirSync(at, { recursive: true }) as string[]).sort().filter((x) => fs.statSync(join(at, x)).isFile()).map((x) => [x, fs.statSync(join(at, x)).mtimeMs]);
/** A draft backed up, then the finished one; and the computer is lost while the place hasn't the finished one ready. */
async function thesis(n: string) {
  const [d, p] = [home(n), disk(`${n}-disk`)];
  put(d, DRAFT);
  const words = await shown(d, p);
  await night(d);
  const drafted = readStatus(d).last!.at;
  put(d, DONE);
  await night(d);
  const [at, aside] = [join(root(`${n}-disk`), await pieceOf(d)), join(dir, `${n}-aside`)];
  const { name, b } = (await lists(d))[0]!;
  renameSync(at, aside);
  return { ...(await back(`${n}-new`, p, words)), p, words, drafted, made: b.at, list: join(root(`${n}-disk`), name), again: () => (mkdirSync(dirname(at), { recursive: true }), renameSync(aside, at)) };
}

// ---------- the key and its lock ----------

for (const how of ["gone", "empty", "another's", ...(ROOT ? [] : ["shut"])])
  for (const then of ["another place", "off and on again"])
    test(`the key here is ${how}, then ${then}: said as what it is, nothing there changes, and whatever is locked opens with a passphrase that was shown`, async () => {
      const n = `key ${how} ${then}`;
      const [d, p] = [home(n), disk(`${n} disk`)];
      const words = await shown(d, p);
      await nights(d, 1);
      const key = join(d, "backup.key");
      const [had, before] = [readFileSync(key), all(root(`${n} disk`))];
      if (how === "gone") rmSync(key);
      else if (how === "shut") chmodSync(key, 0);
      else writeFileSync(key, how === "empty" ? "" : Buffer.alloc(32, 7).toString("base64"));
      const why = how === "shut" ? "key_shut" : "key_gone";
      expect(await night(d)).toEqual({ ok: false, why });
      expect(readStatus(d).trouble?.why).toBe(why);
      expect(await newLock(d, fast)).toEqual({ ok: false, why });
      expect(all(root(`${n} disk`))).toEqual(before);
      if (then !== "another place") stopBackups(d);
      const to = then === "another place" ? disk(`${n} new`) : p;
      const r = await use(d, to);
      if (how === "shut") {
        expect(r).toEqual({ ok: false, why });
        expect(all(root(`${n} disk`))).toEqual(before);
        chmodSync(key, 0o600);
        expect(await use(d, to)).toMatchObject({ ok: true });
        expect(readFileSync(key)).toEqual(had);
        await nights(d, 1);
        expect(await opens(to, words)).toBe(true);
        return;
      }
      if (!r.ok || !r.passphrase) throw new Error("no passphrase was shown");
      await nights(d, 2);
      expect(await opens(to, r.passphrase)).toBe(true);
      expect(await opens(p, words)).toBe(true); // what was there before is as it was
      expect((await back(`${n} back`, to, r.passphrase)).r).toMatchObject({ whole: true, events: 40 });
    });

test("a passphrase that was replaced while the place was away: who comes back can't know that it was, so it stays; what they replace themselves goes", async () => {
  const [d, p] = [home("p"), disk("p-disk")];
  const one = await shown(d, p);
  await nights(d, 1);
  const two = await newLock(d, fast);
  if (!two.ok) throw new Error(two.why);
  renameSync(join(dir, "p-disk"), join(dir, "p-off"));
  confirmLock(d);
  await settlePlace(d, fast).catch(() => {});
  renameSync(join(dir, "p-off"), join(dir, "p-disk"));
  expect([await opens(p, one), await opens(p, two.passphrase)]).toEqual([true, true]);
  const { d: n } = await back("p-new", p, two.passphrase);
  await nights(n, 1);
  expect([await opens(p, one), await opens(p, two.passphrase)]).toEqual([true, true]);
  const three = await newLock(n, fast);
  if (!three.ok) throw new Error(three.why);
  confirmLock(n);
  await settlePlace(n, fast);
  expect([await opens(p, one), await opens(p, two.passphrase), await opens(p, three.passphrase)]).toEqual([true, false, true]);
});

test("one that can't be taken out is said after some days", async () => {
  const [d, p] = [home("o"), disk("o-disk")];
  await shown(d, p);
  await nights(d, 1);
  await newLock(d, fast);
  confirmLock(d);
  const over: EngineOpts["over"] = (s) => ({ ...s, del: async () => Promise.reject(new (await import("../src/backup-store.ts")).StoreError("locked", "made up")) });
  for (let i = 0; i < 7; i++) expect((await night(d, { over })).ok).toBe(true);
  expect(flawsOf(readStatus(d), clock.now)?.opens).toBeTruthy();
  await nights(d, 1);
  expect(flawsOf(readStatus(d), clock.now)).toBeUndefined();
});

test("with drives left out, a folder in one is refused and nothing changes; any other folder can be chosen", async () => {
  const d = home("nd");
  expect(await setUpBackup(d, drive(), { ...fast, drives: false })).toEqual({ ok: false, why: "in_drive" });
  expect(readConfig(d)).toBeUndefined();
  expect((await setUpBackup(d, disk("nd-disk"), { ...fast, drives: false })).ok).toBe(true);
});

test("in a drive's folder what was replaced stays for a week: its app sends each thing in its own time, and whoever comes back from half of it gets in", async () => {
  const [d, p] = [home("s"), drive()];
  const one = await shown(d, p);
  expect(readConfig(d)!.on!.place.kind).toBe("drive");
  await nights(d, 1);
  const at = root("person/Dropbox");
  // The cloud has all of this; from here on it hears of what goes at once, and of what is new only later.
  const cloud = join(dir, "s-cloud");
  cpSync(at, join(cloud, "Ducter Backup 1"), { recursive: true });
  const had = new Set(all(at).map(([x]) => x as string));
  const half = () => {
    for (const x of had) if (!existsSync(join(at, x))) rmSync(join(cloud, "Ducter Backup 1", x), { force: true });
    return look({ folder: cloud }, one);
  };
  const two = await newLock(d, fast);
  if (!two.ok) throw new Error(two.why);
  confirmLock(d);
  await settlePlace(d, fast);
  for (let i = 0; i < 7; i++) {
    const l = await half();
    expect(l).toMatchObject({ ok: true, backups: [{ entries: 40 }] });
    expect(l.ok && l.backups[0]!.missing).toBeUndefined();
    await nights(d, 1, { cloud: (p) => ({ synced: true, up: had.has(p.slice(realpathSync(at).length + 1)) }) });
    if (i === 6) expect(flawsOf(readStatus(d), clock.now)?.opens).toBeString(); // the old passphrase opens it still, and why is said: the new one was not seen up
  }
  // From the first night on by which all of it was seen up.
  await nights(d, 7, { cloud: () => ({ synced: true, up: true }) });
  expect(await opens(p, one)).toBe(true);
  await nights(d, 1, { cloud: () => ({ synced: true, up: true }) });
  expect([await opens(p, one), await opens(p, two.passphrase)]).toEqual([false, true]);
});

// ---------- what counts as back ----------

/** As it lies in the folder for what comes later, and is said. */
const LATE = `${FROM}/${F}`;
const came = (at: string, path = LATE) => ({ came: { n: 1, some: [{ path, at }] } });

test("the finished one is still on its way: said, no older one stands in for it, no night looks for it, and Try again brings it to its own place", async () => {
  const t = await thesis("a");
  expect(t.offer).toMatchObject({ without: 1 });
  expect(t.r).toMatchObject({ without: { n: 1, some: [F] } });
  await nights(t.d, 25); // its own backups have come and gone since, and all lists that name the finished one could
  expect([read(t.d), leftView(t.d)]).toEqual([undefined, { without: { n: 1, some: [F] } }]);
  // A backup made meanwhile says the same, before and after: whoever comes back from it can ask as well.
  const b = await back("a-two", t.p, t.words);
  expect(b.offer).toMatchObject({ without: 1 });
  expect(b.r).toMatchObject({ without: { n: 1, some: [F] } });
  expect(await again(b.d)).toEqual({ ok: true, files: 0, entries: 0 });
  expect(leftView(b.d)).toEqual({ without: { n: 1, some: [F] } });
  t.again();
  await nights(b.d, 2);
  expect(read(b.d)).toBeUndefined();
  expect(await again(b.d)).toEqual({ ok: true, files: 1, entries: 0 });
  expect([read(b.d), leftView(b.d), existsSync(againOf(b.d))]).toEqual([DONE, { whole: true }, false]);
}, 20_000);

test("the person has one of that name by then: theirs is left as it is, and the finished one is in the folder for that, and said", async () => {
  const t = await thesis("c");
  put(t.d, "from memory");
  t.again();
  await again(t.d);
  expect([read(t.d), read(t.d, LATE)]).toEqual(["from memory", DONE]);
  expect(leftView(t.d, undefined, clock.now)).toEqual(came(t.made));
  expect(await again(t.d)).toEqual({ ok: true, files: 0, entries: 0 });
  expect(readdirSync(join(t.d, FROM, "media"))).toEqual(["thesis.md"]);
  // Said for as long as it lies there, whatever becomes of the record.
  expect(leftView(t.d, undefined, clock.now + 400 * DAY)).toEqual(came(t.made));
  rmSync(join(t.d, FROM), { recursive: true });
  expect(leftView(t.d)).toEqual({ whole: true });
});

test("and that folder has one of that name too: nothing in it is written over either", async () => {
  const t = await thesis("w");
  put(t.d, "from memory");
  put(t.d, "there before", LATE);
  t.again();
  await again(t.d);
  const as = `${FROM}/media/thesis (${t.made.slice(0, 10)}).md`;
  expect([read(t.d), read(t.d, LATE), read(t.d, as)]).toEqual(["from memory", "there before", DONE]);
  expect(leftView(t.d).came?.some).toEqual([{ path: as, at: t.made }, { path: LATE }]);
});

test("a start that was cut off anywhere while it puts things in: the next one goes on, nothing comes twice, and what the person deletes stays deleted", async () => {
  const t = await thesis("x");
  t.again();
  // Read half and cut off: nothing counts, and the next start takes it away.
  mkdirSync(againOf(t.d, true), { recursive: true });
  put(againOf(t.d, true), "half", "f0");
  settleAgain(t.d);
  expect([existsSync(againOf(t.d, true)), read(t.d)]).toEqual([false, undefined]);
  expect(await tryAgain(t.d, fast)).toMatchObject({ files: 1 });
  expect([read(t.d), leftView(t.d)]).toMatchObject([undefined, { without: { n: 1 }, ready: { files: 1, entries: 0 } }]);
  for (const x of [againOf(t.d), join(t.d, "left-out.json")]) cpSync(x, `${x}-kept`, { recursive: true });
  settleAgain(t.d);
  expect([read(t.d), leftView(t.d)]).toEqual([DONE, { whole: true }]);
  // Cut off right after it lay there: the file is gone from what waits, and the record still has it.
  renameSync(`${againOf(t.d)}-kept`, againOf(t.d));
  renameSync(join(t.d, "left-out.json-kept"), join(t.d, "left-out.json"));
  rmSync(join(againOf(t.d), "f0"));
  settleAgain(t.d);
  expect([read(t.d), existsSync(join(t.d, FROM)), leftView(t.d)]).toEqual([DONE, false, { whole: true }]);
  rmSync(join(t.d, F));
  await nights(t.d, 2);
  await again(t.d);
  expect([read(t.d), leftView(t.d)]).toEqual([undefined, { whole: true }]);
});

test("a picture named by its own content that is here already is that one; a list of Ducter's own is put beside the one it has", async () => {
  const [d, p] = [home("own"), disk("own-disk")];
  const [name, other] = ["ab", "cd"].map((x) => `media/${x.repeat(32)}.jpg`) as [string, string];
  put(d, "a picture ".repeat(40), name);
  put(d, "another ".repeat(40), other);
  put(d, JSON.stringify({ rules: ["made up ".repeat(60)] }), "rules.json");
  const words = await shown(d, p);
  await nights(d, 1);
  const at = readStatus(d).last!.at;
  const some = await Promise.all([name, other, "rules.json"].map(async (x, i) => [join(root("own-disk"), await pieceOf(d, x)), join(dir, `own-${i}`)] as const));
  for (const [x, y] of some) renameSync(x, y);
  const b = await back("own-new", p, words);
  for (const [x, y] of some) renameSync(y, x);
  put(b.d, "a picture ".repeat(40), name); // sent once more meanwhile
  put(b.d, "{}", "rules.json");
  await again(b.d);
  expect([existsSync(join(b.d, other)), read(b.d, "rules.json")]).toEqual([true, "{}"]);
  expect(leftView(b.d)).toEqual({ came: { n: 1, some: [{ path: `${FROM}/rules.json`, at, what: "own" }] } });
});

test("its own record is damaged: as the copy beside it has it; with that damaged too nobody says that all is here, nor does whoever comes back from its backups", async () => {
  const t = await thesis("dam");
  const files = ["left-out.json", "backup-work/left-out.json"].map((x) => join(t.d, x));
  writeFileSync(files[0]!, "");
  expect(leftView(t.d)).toMatchObject({ without: { n: 1 } });
  for (const x of files) writeFileSync(x, "{");
  expect([leftView(t.d), leftHere(t.d, clock.now)]).toEqual([{ damaged: true }, { damaged: true }]);
  t.again();
  await nights(t.d, 1);
  await again(t.d);
  expect(leftView(t.d)).toEqual({ damaged: true });
  expect(leftView((await back("dam-two", t.p, t.words)).d)).toEqual({ damaged: true });
});

test("backups go elsewhere while something is still missing: it is said where it is, that place is left alone, and with it chosen again it comes from there", async () => {
  const [d, p, q] = [home("e"), disk("e-disk"), disk("e-new")];
  put(d, DONE);
  const words = await shown(d, p);
  await nights(d, 1);
  const some = [await pieceOf(d), (await lists(d))[0]!.b.log.parts[0]!.piece].map((x) => join(root("e-disk"), x));
  some.forEach((x, i) => renameSync(x, join(dir, `e-${i}`)));
  const b = await back("e-back", p, words);
  expect(b.r).toMatchObject({ without: { n: 1 }, missing: [{ entries: expect.any(Number) }] });
  some.forEach((x, i) => renameSync(join(dir, `e-${i}`), x));
  expect(await use(b.d, q)).toMatchObject({ ok: true });
  await nights(b.d, 2);
  const there = all(root("e-disk"));
  expect(await again(b.d)).toEqual({ ok: true, files: 0, entries: 0 });
  const mark = () => readConfig(b.d)!.on!.mark;
  expect(leftHere(b.d, clock.now)).toMatchObject({ without: { n: 1 }, missing: [{}], in: ["e-disk"] });
  expect(leftHere(b.d, clock.now).again).toBeUndefined();
  expect(all(root("e-disk"))).toEqual(there);
  // Chosen again.
  expect(await use(b.d, p)).toMatchObject({ ok: true });
  expect(leftHere(b.d, clock.now)).toMatchObject({ again: true });
  expect(leftHere(b.d, clock.now).in).toBeUndefined();
  expect(await again(b.d)).toMatchObject({ files: 1 });
  expect([read(b.d), leftHere(b.d, clock.now), leftView(b.d)]).toEqual([DONE, undefined, { whole: true }]);
  const db = new Database(join(b.d, "ducter.db"));
  expect(db.query("SELECT count(*) FROM events WHERE kind = 'missing'").values()).toEqual([[0]]);
  db.close();
});

test("the place is away, or somebody else's now: Try again says so, and nothing here changes", async () => {
  const t = await thesis("off");
  const had = leftView(t.d);
  renameSync(join(dir, "off-disk"), join(dir, "off-drawer"));
  expect(await tryAgain(t.d, fast)).toEqual({ ok: false, why: "not_there" });
  expect([leftView(t.d), existsSync(againOf(t.d, true))]).toEqual([had, false]);
  expect(await tryAgain(t.d, { ...fast, freeBytes: 10 })).toMatchObject({ ok: false });
});

test("a file that couldn't be read for weeks, and one written to all the while it was read: said in the offer and after", async () => {
  if (ROOT) return;
  const [d, p] = [home("t"), disk("t-disk")];
  put(d, DRAFT);
  const words = await shown(d, p);
  await nights(d, 1);
  const at = readStatus(d).last!.at;
  put(d, DONE);
  chmodSync(join(d, F), 0);
  let v = 0;
  const more = () => put(d, Buffer.alloc(9000, 65 + (v++ % 26)), "media/rec.bin");
  more();
  await nights(d, 9);
  await night(d, { over: (s) => ({ ...s, put: async (n, b) => (await s.put(n, b), n.startsWith("p/") && more()) }) });
  const b = await back("t-new", p, words);
  expect(b.offer.older).toBeGreaterThan(0);
  expect(b.offer.without).toBeUndefined();
  const { older } = b.r as unknown as { older?: { n: number; some: { path: string; at?: string; torn?: true }[] } };
  expect(older!.n).toBe(b.offer.older!);
  expect(older!.some).toContainEqual({ path: F, at });
  expect(read(b.d)).toBe(DRAFT);
  const rec = new Set(read(b.d, "media/rec.bin"));
  expect(rec.size > 1).toBe(Boolean(older!.some.find((x) => x.path === "media/rec.bin")?.torn));
});

test("what never comes stays in the list with its name; what nothing could bring is said for a month; neither is ever called whole", async () => {
  const t = await thesis("g");
  clock.now += 200 * DAY;
  await nights(t.d, 1);
  expect(leftView(t.d, undefined, clock.now)).toEqual({ without: { n: 1, some: [F] } });
  const l = readLeft(t.d)!;
  delete l.files[0]!.part;
  writeFileSync(join(t.d, "left-out.json"), JSON.stringify(l));
  expect([leftView(t.d, undefined, Date.parse(l.since!) + 9 * DAY), leftView(t.d, undefined, clock.now)]).toEqual([{ without: { n: 1, some: [F] } }, {}]);
});

test("a file of keys that comes when the person has one: theirs stays as it is, the other is in the folder, for them alone, and named as holding keys", async () => {
  const [d, p] = [home("k"), disk("k-disk")];
  put(d, "MADE_UP_ONE=not-real-1\n", "keys.env");
  const words = await shown(d, p);
  await nights(d, 1);
  const at = join(root("k-disk"), await pieceOf(d, "keys.env"));
  renameSync(at, join(dir, "k-aside"));
  const b = await back("k-new", p, words);
  expect(b.r).toMatchObject({ without: { some: ["keys.env"] } });
  put(b.d, "MADE_UP_TWO=not-real-new\n", "keys.env");
  renameSync(join(dir, "k-aside"), at);
  await again(b.d);
  const as = `${FROM}/keys.env`;
  expect([read(b.d, "keys.env"), read(b.d, as), fs.statSync(join(b.d, as)).mode & 0o777]).toEqual(["MADE_UP_TWO=not-real-new\n", "MADE_UP_ONE=not-real-1\n", 0o600]);
  expect(leftView(b.d, undefined, clock.now).came?.some).toMatchObject([{ path: as, what: "keys" }]);
});

test("saved sign-ins and the list of devices that come when this home has its own: neither is touched, and the sign-ins lie in the folder, locked", async () => {
  const [d, p] = [home("v"), disk("v-disk")];
  openSaved({ dataDir: d, persona: "p", platform: "linux" }).put({ kind: "detail", values: { name: "made-up-words-0000" } });
  const devices = (at: string) => {
    const db = new Database(join(at, "devices.db"));
    db.exec("CREATE TABLE t (x)");
    db.close();
  };
  devices(d);
  const words = await shown(d, p);
  await nights(d, 1);
  const at = [...new Set([await pieceOf(d, "saved/p.enc"), await pieceOf(d, "devices.db")])].map((x, i) => [join(root("v-disk"), x), join(dir, `v-aside${i}`)] as const);
  for (const [x, y] of at) renameSync(x, y);
  const b = await back("v-new", p, words);
  openSaved({ dataDir: b.d, persona: "p", platform: "linux" }).put({ kind: "detail", values: { name: "made-up-words-1111" } });
  devices(b.d);
  utimesSync(join(b.d, "devices.db"), 1_000_000_000, 1_000_000_000);
  const mine = readFileSync(join(b.d, "saved", "p.enc"));
  for (const [x, y] of at) renameSync(y, x);
  // Never open on the disk, also not where it waits for a start.
  expect(await tryAgain(b.d, fast)).toMatchObject({ files: 1 });
  expect(all(againOf(b.d)).some(([x]) => readFileSync(join(againOf(b.d), x as string)).includes("made-up-words"))).toBe(false);
  settleAgain(b.d);
  expect([readFileSync(join(b.d, "saved", "p.enc")), fs.statSync(join(b.d, "devices.db")).mtimeMs]).toEqual([mine, 1_000_000_000_000]);
  const late = `${FROM}/saved/p.enc`;
  expect(leftView(b.d, undefined, clock.now)).toEqual({ without: { n: 1, some: ["devices.db"] }, came: { n: 1, some: [{ path: late, at: expect.any(String), what: "saved" }] } });
  // Locked by this computer, and as good as any here once it is put in place.
  expect(readFileSync(join(b.d, late)).includes("made-up-words")).toBe(false);
  cpSync(join(b.d, late), join(b.d, "saved", "p.enc"));
  expect(JSON.stringify(openSaved({ dataDir: b.d, persona: "p", platform: "linux" }).view())).toContain("made-up-words-0000");
  // It goes along in the next backup too, opened by whoever comes back from that one.
  await nights(b.d, 1);
  const c = await back("v-next", p, words);
  cpSync(join(c.d, late), join(c.d, "saved", "p.enc"));
  expect(JSON.stringify(openSaved({ dataDir: c.d, persona: "p", platform: "linux" }).view())).toContain("made-up-words-0000");
});

test("a large file that Try again brings is written a piece at a time, and one that can't be written keeps no other away", async () => {
  const [d, p] = [home("y"), disk("y-disk")];
  put(d, Buffer.alloc(9000, "film "), "media/a-film.mp4");
  put(d, "a photo", "media/b-photo.jpg");
  const words = await shown(d, p);
  await nights(d, 1);
  const at = await Promise.all(["media/a-film.mp4", "media/b-photo.jpg"].map(async (x, i) => [join(root("y-disk"), await pieceOf(d, x)), join(dir, `y-aside${i}`)] as const));
  for (const [x, y] of at) renameSync(x, y);
  const b = await back("y-new", p, words);
  for (const [x, y] of at) renameSync(y, x);
  // What one of more than 4 GB does to a Ducter that puts it together first: no such length.
  const real = Buffer.concat;
  const whole = spyOn(Buffer, "concat").mockImplementation(((l: Uint8Array[], n?: number) => {
    if (l.length > 3 && l.every((x) => x.length <= 2000) && l[0]!.toString().startsWith("film")) throw new RangeError("too large");
    return real(l, n);
  }) as never);
  await again(b.d);
  whole.mockRestore();
  expect([fs.statSync(join(b.d, "media/a-film.mp4")).size, read(b.d, "media/b-photo.jpg"), leftView(b.d)]).toEqual([9000, "a photo", { whole: true }]);
});

test("when a file was changed and whether it can be run come back with it", async () => {
  const [d, p] = [home("x7"), disk("x7-disk")];
  put(d, "#!/bin/sh\n", "media/run.sh");
  chmodSync(join(d, "media/run.sh"), 0o755);
  utimesSync(join(d, "media/run.sh"), 1_000_000_000, 1_000_000_000);
  const words = await shown(d, p);
  await nights(d, 1);
  const st = fs.statSync(join((await back("x7-new", p, words)).d, "media/run.sh"));
  expect([st.mode & 0o777, st.mtimeMs]).toEqual([0o700, 1_000_000_000_000]);
});

// ---------- the rest ----------

test("turned on again where the files have a later time: the last one is said by its own", async () => {
  const [d, p] = [home("m"), disk("m-disk")];
  await shown(d, p);
  await nights(d, 1);
  const made = readStatus(d).last!.at;
  stopBackups(d);
  clock.now += 90 * DAY;
  const m = join(root("m-disk"), "m");
  for (const f of readdirSync(m)) utimesSync(join(m, f), clock.now / 1000, clock.now / 1000);
  await use(d, p);
  expect(readStatus(d).last!.at).toBe(made);
});

test("on the disk of the home itself, chosen by name or mounted there: said", () => {
  const d = home("h");
  mkdirSync(join(dir, "h-backup"));
  expect(whatIs(join(dir, "h-backup"), d, [])).toMatchObject({ here: true });
  expect(whatIs(join(dir, "h-backup"), d, [{ id: "x", kind: "disk", name: "backup", path: join(dir, "h-backup") }])).toMatchObject({ here: true });
  expect(whatIs(join(dir, "h-backup"), d, [{ id: "x", kind: "drive", name: "Dropbox", path: join(dir, "h-backup") }]).here).toBeUndefined(); // it is in the cloud as well
});

test("a read that gives less than there is isn't the end of the file", async () => {
  const [d, p] = [home("q"), disk("q-disk")];
  const whole = Buffer.from(Array.from({ length: 9000 }, (_, i) => (i * 7) % 251));
  put(d, whole, "media/film.bin");
  const words = await shown(d, p);
  const real = fs.readSync;
  let short = 0;
  const spy = spyOn(fs, "readSync").mockImplementation(((fd: number, b: Buffer, at: number, n: number, pos: number | null) => real(fd, b, at, n > 1000 ? (short++, 700) : n, pos)) as never);
  try {
    await nights(d, 1);
  } finally {
    spy.mockRestore();
  }
  expect(short).toBeGreaterThan(5);
  const b = await back("q-new", p, words);
  expect(b.r).toMatchObject({ whole: true });
  expect(readFileSync(join(b.d, "media/film.bin")).equals(whole)).toBe(true);
});

// ---------- what a night takes along ----------

test.if(process.platform === "darwin")("a file that is written to all the while is sent from a copy of one moment, once a night and no more", async () => {
  const [d, p] = [home("busy"), disk("busy-disk")];
  put(d, randomBytes(6000));
  const words = await shown(d, p);
  let was: Buffer;
  const sent: number[] = [];
  for (let i = 0; i < 4; i++) {
    let bytes = 0;
    const over: EngineOpts["over"] = (s) => ({ ...s, put: async (n, b) => ((bytes += b.length), put(d, (was = randomBytes(6000))), s.put(n, b)) });
    expect((await night(d, { over })).ok).toBe(true);
    sent.push(bytes);
  }
  expect(readStatus(d).flaws?.skipped).toBeUndefined();
  // The first time it is sent as it is read, and then from the copy; after that only the copy: 6000 bytes and what else is new.
  expect(Math.max(...sent.slice(1))).toBeLessThan(6000 + 4500);
  const b = await back("busy-new", p, words);
  expect([fs.statSync(join(b.d, F)).size, b.r]).toMatchObject([6000, { whole: true }]);
  expect(was!.length).toBe(6000);
});

test("folders with nothing in them, and a person's own files with names like a half written one: all of it comes back", async () => {
  const [d, p] = [home("odd"), disk("odd-disk")];
  mkdirSync(join(d, "media", "empty", "er"), { recursive: true });
  const own = ["apps/a/report.2026.tmp", "media/notes.12.tmp"];
  for (const x of own) put(d, "mine", x);
  const half = `media/${"cd".repeat(32)}.jpg.123.tmp`; // half a picture, by a Ducter that was cut off
  put(d, "half", half);
  const words = await shown(d, p);
  await nights(d, 1);
  const b = await back("odd-new", p, words);
  expect(b.r).toMatchObject({ whole: true });
  expect([fs.statSync(join(b.d, "media", "empty", "er")).isDirectory(), ...own.map((x) => read(b.d, x)), read(b.d, half)]).toEqual([true, "mine", "mine", undefined]);
});

test("a stretch of the conversation is bad at its full length, which only reading it all can tell: the offer doesn't know, and the restored home says the real number everywhere", async () => {
  const [d, p] = [home("full"), disk("full-disk")];
  put(d, DONE);
  const words = await shown(d, p);
  await night(d);
  const { b } = (await lists(d))[0]!;
  const part = b.log.parts.at(-1)!;
  const lost = part.to - part.from + 1;
  expect(lost).toBeLessThan(b.log.events);
  for (const x of [part.piece, await pieceOf(d)]) {
    const at = join(root("full-disk"), x);
    const bytes = readFileSync(at);
    bytes[bytes.length >> 1]! ^= 4;
    writeFileSync(at, bytes);
  }
  const { d: n, offer, r } = await back("full-new", p, words);
  expect([offer.missing, offer.without]).toEqual([undefined, undefined]); // by names and lengths all of it is there
  expect(r.missing?.reduce((sum, x) => sum + x.entries, 0)).toBe(lost);
  const left = leftView(n);
  expect(left.missing?.reduce((sum, x) => sum + x.entries, 0)).toBe(lost);
  expect(left.without).toMatchObject({ n: 1, some: [F] });
  expect(left.whole).toBeUndefined();
  const db = new Database(join(n, "ducter.db"), { readonly: true });
  const texts = (db.query("SELECT body FROM events WHERE kind = 'user_msg'").all() as { body: string }[]).length;
  db.close();
  expect(texts).toBe(b.log.events - lost); // and it is the real one
});
