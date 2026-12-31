// D1212 (design/backup.md "Rules"): what a backup and a restore hold to, whatever happens, each tried where it once broke
// (the tenth outside check). A night only reads the home; what is forgotten stays so; a clock that can't be right does nothing;
// whole is worked out; whoever has the passphrase gets in. The slow ones say it at every single step of a restore.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { bringBack, lookBack, openBackup, tryAgain } from "../src/backup-back.ts";
import { BUILT, isClockRight, saneNow } from "../src/backup-clock.ts";
import { confirmLock, type EngineOpts, flawsOf, forgetHere, handOver, leftHere, newLock, openWhere, readConfig, readMaster, readStatus, runBackup, setUpBackup, settlePlace, stopBackups } from "../src/backup-home.ts";
import { idOf, keyFrom, keyName, makeLock, newMaster, packKey } from "../src/backup-keys.ts";
import { readPiece, Shelf } from "../src/backup-pieces.ts";
import { StoreError } from "../src/backup-store.ts";
import { againOf, FROM, leftView, readyAgain, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { arrive, sameFile, settleMove } from "../src/move-state.ts";
import { fakeS3, type FakeS3 } from "./fake-s3.ts";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 1, 2);
const KEY = { id: "made-up-id", secret: "made-up-secret" };
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "" }, store: { timeoutMs: 2000, tries: 2, waitMs: 5 } };
let dir: string;
let bucket: FakeS3 | undefined;
beforeEach(() => (mkdirSync(join((dir = mkdtempSync(join(tmpdir(), "ducter-rules-"))), "disk")), undefined));
afterEach(() => (bucket?.stop(), (bucket = undefined), rmSync(dir, { recursive: true, force: true })));

const log = <T>(d: string, f: (l: ReturnType<typeof openLog>) => T): T => ((l) => { try { return f(l); } finally { l.close(); } })(openLog({ path: join(d, "ducter.db"), persona: "p" }));
const add = (d: string, kind: string, body: object, origin = "user") => log(d, (l) => l.append({ stream: "channel", origin, kind, body } as never).seq);
const say = (d: string, n = 1) => { for (let i = 0; i < n; i++) add(d, "user_msg", { text: `word ${i}` }); };
/** What the partner said of a folder it had read: the kind of thing that can be forgotten. */
const tell = (d: string, n: string) => add(d, "ai_msg", { text: "Hi", first: { starts: [{ id: n, from: "claude-code", words: `go on with ${n}`, draft: n, path: `/h/${n}` }], looked: ["claude-code"], look: true } }, "partner");
const told = (d: string) => log(d, (l) => l.read({ kinds: ["ai_msg"], limit: 99 }).flatMap((e) => (e.body as unknown as { first: { starts: { id: string }[] } }).first.starts.map((s) => s.id)));
const forget = (d: string) => log(d, (l) => l.forget!({ home: "/h" }));
const home = (n = "home") => ((d) => (mkdirSync(d), say(d, 5), tell(d, "alpha"), say(d, 20), d))(join(dir, n));
const put = (d: string, path: string, text: string) => (mkdirSync(dirname(join(d, path)), { recursive: true }), writeFileSync(join(d, path), text));
const folder = (): PlacePick => ({ folder: join(dir, "disk") });
const setUp = async (d: string, pick = folder()) => ((r) => (r.ok ? r.passphrase! : Promise.reject(new Error(r.why))))(await setUpBackup(d, pick, { ...fast, now: () => T0 - DAY }));
const run = (d: string, now: number, o: Parameters<typeof runBackup>[1] = {}) => runBackup(d, { ...fast, now: () => now, ...o });
const night = async (d: string, day: number, o: Parameters<typeof runBackup>[1] = {}) => ((r) => (r.ok ? r : Promise.reject(new Error(JSON.stringify(r)))))(await run(d, T0 + day * DAY, o));
const store = (d: string) => openWhere(readConfig(d)!.on!.where, KEY, fast);
const root = (d: string) => (readConfig(d)!.on!.where as { root: string }).root;
const shelfOf = (d: string) => new Shelf(store(d), keyFrom(readMaster(d)!)).open();
const holds = async (d: string, word: string) => ((sh) => Promise.all([...sh.pieces.keys()].map((x) => readPiece(sh.store, sh.key, x))).then((all) => all.some((b) => b.includes(word))))(await shelfOf(d));
async function back(n: string, words: string, day: number, o: EngineOpts = {}) {
  const l = await lookBack(join(dir, "nobody"), folder(), words, { ...fast });
  if (!l.ok) throw new Error(l.why);
  const d = join(dir, n);
  const r = await bringBack({ ...fast, now: () => T0 + day * DAY, dataDir: d, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: "another", ...o });
  if (!r.ok) throw new Error(r.why);
  arrive(d, T0 + day * DAY), settleMove(d);
  return { d, r, offer: l.backups[0]! };
}
/** Every file of the home with its time and size, but Ducter's own of its backups. */
const all = (d: string) => (readdirSync(d, { recursive: true }) as string[]).filter((x) => !/^backup|\.db-(shm|wal)$/.test(x) && statSync(join(d, x)).isFile()).sort().map((x) => [x, statSync(join(d, x)).mtimeMs, readFileSync(join(d, x)).toString("base64")]);
const again = async (d: string, day: number, o: EngineOpts = {}) => ((r) => (settleAgain(d), r))(await tryAgain(d, { ...fast, now: () => T0 + day * DAY, ...o }));

test("a night writes nothing into the home: not what was missing and lies there by now, not what was forgotten elsewhere, not a damaged record", async () => {
  const d = home();
  put(d, "media/plan.txt", "a plan");
  const words = await setUp(d);
  await night(d, 0);
  const piece = join(root(d), (await shelfOf(d)).lists[0]!.b.files.find((f) => f.path === "media/plan.txt")!.pieces[0]!);
  renameSync(piece, join(dir, "aside"));
  const { d: n } = await back("n", words, 1);
  forget(d);
  await night(d, 1);
  renameSync(join(dir, "aside"), piece);
  writeFileSync(join(n, "left-out.json"), "{");
  const before = all(n);
  for (const day of [2, 3, 4]) await night(n, day);
  expect(all(n)).toEqual(before);
  expect([flawsOf(readStatus(n), T0 + 4 * DAY), leftHere(n, T0 + 4 * DAY)]).toMatchObject([{ here: { n: 1 } }, { without: { n: 1 } }]);
}, 30_000);

// Each moment at which it can be said is its own way for the words to slip through.
test("forgotten at any step of Try again, or between it and the start: what comes in comes without the words", async () => {
  const d = home();
  const words = await setUp(d);
  for (const day of [0, 1]) say(d), await night(d, day);
  const f = join(root(d), "f");
  renameSync(f, join(dir, "f"));
  const { d: n, r } = await back("n", words, 3);
  expect(r.missing).toMatchObject([{ entries: 1 }]);
  cpSync(join(dir, "f"), f, { recursive: true });
  for (let at = 0, on = true; on; at++) {
    const c = join(dir, `c${at}`);
    cpSync(n, c, { recursive: true });
    let k = 0;
    on = false;
    const got = await tryAgain(c, { ...fast, now: () => T0 + 4 * DAY, step: () => void (++k === at && ((on = true), forget(c))) });
    expect(got).toMatchObject({ ok: true, entries: 1 });
    if (!at) (on = true), forget(c); // said once it all lies here, before the start
    settleAgain(c);
    expect([at, told(c), leftView(c)]).toEqual([at, on ? [] : ["alpha"], { whole: true }]);
    rmSync(c, { recursive: true });
  }
}, 60_000);

test("forgotten on the old computer at any step of a restore: the one that comes hasn't the words, or says so and one word forgets them", async () => {
  let late = 0;
  // One home with its first night, put back as it was for each step.
  const d = home("o");
  const words = await setUp(d);
  await night(d, 0);
  for (const x of ["o", "disk"]) cpSync(join(dir, x), join(dir, "first", x), { recursive: true, preserveTimestamps: true });
  for (let at = 1, on = true; on; at++) {
    for (const x of ["o", "disk"]) {
      rmSync(join(dir, x), { recursive: true });
      cpSync(join(dir, "first", x), join(dir, x), { recursive: true, preserveTimestamps: true });
    }
    let k = 0;
    on = false;
    // The night of the old one happens whole in the middle of the restore.
    const over: EngineOpts["over"] = (s) => {
      const step = async <T>(f: () => Promise<T>) => (++k === at && ((on = true), forget(d), await night(d, 1)), f());
      return { ...s, get: (x) => step(() => s.get(x)), list: (x) => step(() => s.list(x)) };
    };
    const { d: n } = await back(`n${at}`, words, 2, { over });
    if (!on) break;
    if (told(n).length) {
      late++;
      await night(n, 3);
      expect(readStatus(n).flaws?.here?.at).toHaveLength(1);
      forgetHere(n, (a) => log(n, (l) => l.forget!({ again: a })));
      expect([at, await holds(n, "alpha")]).toEqual([at, false]);
    }
    expect([at, told(n)]).toEqual([at, []]);
  }
  expect(late).toBeLessThan(2); // what was said before the last look is heard by the restore itself
}, 60_000);

test("forgotten here again: what was said after that day stays, also with the clock at 1970", async () => {
  const d = home();
  await setUpBackup(d, folder(), { ...fast });
  await run(d, Date.now());
  cpSync(d, join(dir, "old"), { recursive: true });
  forget(d);
  await run(d, Date.now() + DAY);
  rmSync(d, { recursive: true });
  renameSync(join(dir, "old"), d);
  await Bun.sleep(5);
  tell(d, "delta");
  await run(d, Date.now() + 2 * DAY);
  const { forgets } = readStatus(d).flaws!.here!;
  const l = openLog({ path: join(d, "ducter.db"), persona: "p", clock: { now: () => 3_600_000 } as never });
  l.forget!({ again: forgets });
  l.close();
  expect(told(d)).toEqual(["delta"]);
});

// ---------- the clock ----------

test("a clock that can't be right does nothing: no backup, nothing deleted, no date written, whatever goes wrong besides", async () => {
  const d = home();
  await setUp(d);
  await night(d, 0);
  const [mine, there] = [readFileSync(join(d, "backup-status.json"), "utf8"), () => (readdirSync(join(dir, "disk"), { recursive: true }) as string[]).sort()];
  const had = there();
  for (const now of [3_600_000, BUILT - 1, T0 - 2 * DAY]) expect(await run(d, now)).toEqual({ ok: false, why: "clock_here" });
  // The person's word is not enough for a day before this Ducter was made.
  expect(await run(d, 3_600_000, { sure: true })).toEqual({ ok: false, why: "clock_here" });
  renameSync(join(dir, "disk"), join(dir, "off"));
  expect(await run(d, T0 - 2 * DAY)).toEqual({ ok: false, why: "clock_here" });
  renameSync(join(dir, "off"), join(dir, "disk"));
  expect([readFileSync(join(d, "backup-status.json"), "utf8"), there()]).toEqual([mine, had]);
  // Put right by an hour is no doubt, and neither is a time zone.
  expect(await run(d, T0 - 3_600_000)).toMatchObject({ ok: true });
});

test("one night far ahead stops nothing where the place has a clock of its own: it agrees with this one, so that date was the wrong one", async () => {
  bucket = fakeS3();
  const d = home();
  await setUpBackup(d, { bucket: { address: bucket.url, bucket: "bk", ...KEY, region: "auto" } }, fast);
  await run(d, Date.now());
  const wrong = Date.now() + 400 * DAY;
  // As one night with that clock would have left it.
  const s = readStatus(d);
  writeFileSync(join(d, "backup-status.json"), JSON.stringify({ ...s, last: { ...s.last, at: new Date(wrong).toISOString() } }));
  expect(await run(d, Date.now())).toMatchObject({ ok: true });
  expect(Date.parse(readStatus(d).last!.at)).toBeLessThan(wrong - 300 * DAY);
  // It answers, and has another day than this computer.
  writeFileSync(join(d, "backup-status.json"), JSON.stringify({ ...s, last: { ...s.last, at: new Date(wrong).toISOString() } }));
  bucket.lie = (_m, _k, _u, own) => new Response(own.body, { status: own.status, headers: { date: new Date(Date.now() - 30 * DAY).toUTCString() } });
  expect(await run(d, Date.now())).toEqual({ ok: false, why: "clock_here" });
});

test("who is right about the time: built, last, the person, a second clock", async () => {
  const [now, last] = [T0, new Date(T0 + 9 * DAY).toISOString()];
  const says = (at: number | undefined | Error) => ({ other: async () => { if (at instanceof Error) throw at; return at; } });
  expect(await isClockRight(now, undefined, {})).toBe(true);
  expect(await isClockRight(now, last, {})).toBe(false);
  expect([await isClockRight(now, last, says(now + 60_000)), await isClockRight(now, last, says(now + 3 * DAY)), await isClockRight(now, last, says(undefined)), await isClockRight(now, last, says(new Error("gone")))]).toEqual([true, false, false, false]);
  expect([await isClockRight(now, last, { sure: true }), await isClockRight(now, last, { sure: true, built: now + 1 })]).toEqual([true, false]);
  expect([saneNow(3_600_000, T0), saneNow(T0, T0 + DAY)]).toEqual([T0, T0]);
});

// ---------- whole ----------

test("whoever comes back from the backup of one that came back lacks all that one lacked: a file from before, the devices, a damaged record", async () => {
  if (process.getuid?.() === 0) return;
  const d = home();
  put(d, "media/plan.txt", "one");
  ((db) => (db.exec("CREATE TABLE t (x)"), db.close()))(new Database(join(d, "devices.db")));
  const words = await setUp(d);
  await night(d, 0);
  put(d, "media/plan.txt", "two, and more");
  chmodSync(join(d, "media/plan.txt"), 0);
  await night(d, 1);
  chmodSync(join(d, "media/plan.txt"), 0o600);
  rmSync(join(root(d), (await shelfOf(d)).lists[0]!.b.files.find((f) => f.path === "devices.db")!.pieces[0]!));
  // Opened to look into, it says the same.
  mkdirSync(join(dir, "me"));
  expect(await openBackup(d, { ...fast, id: readStatus(d).last!.name, in: join(dir, "me") })).toMatchObject({ ok: true, older: { n: 1, some: ["media/plan.txt"] } });
  const lacks = { without: { n: 1, some: ["devices.db"] }, older: { n: 1, some: [{ path: "media/plan.txt", at: new Date(T0).toISOString() }] } };
  const { d: b } = await back("b", words, 2);
  expect(leftView(b, undefined, T0 + 2 * DAY)).toEqual(lacks);
  await night(b, 3);
  const { d: c, offer } = await back("c", words, 4);
  expect(offer).toMatchObject({ without: 1, older: 1 });
  expect(leftView(c, undefined, T0 + 4 * DAY)).toEqual(lacks);
  // Nobody says it for ever, and nobody says "whole" because it isn't said.
  expect(leftView(c, undefined, T0 + 60 * DAY)).toEqual({});
  for (const x of ["left-out.json", "backup-work/left-out.json"]) writeFileSync(join(c, x), "");
  await night(c, 5);
  expect(leftView((await back("e", words, 6)).d, undefined, T0 + 6 * DAY)).toMatchObject({ damaged: true });
}, 30_000);

// ---------- what is missing, and Try again (the eleventh outside check) ----------

const pieceOf = async (d: string, path: string) => join(root(d), (await shelfOf(d)).lists[0]!.b.files.find((f) => f.path === path)!.pieces[0]!);
/** A home that came back without these files; `home`: they are in its place again. */
async function without(paths: string[], day = 1) {
  const d = home();
  for (const p of paths) put(d, p, `what ${p} says`);
  const words = await setUp(d);
  await night(d, 0);
  const pieces = await Promise.all(paths.map((p) => pieceOf(d, p)));
  pieces.forEach((p, i) => renameSync(p, join(dir, `aside${i}`)));
  const { d: b, r } = await back("b", words, day);
  expect(r).toMatchObject({ without: { n: paths.length } });
  return { d, b, words, whole: () => pieces.forEach((p, i) => renameSync(join(dir, `aside${i}`), p)) };
}

test("what is after a forget is told by the record, not by a clock: said by the right one after a year's jump, it comes back", async () => {
  const YEAR = { now: () => Date.now() + 365 * DAY } as never;
  for (const jump of ["the forget", "an entry"]) {
    const n = jump === "the forget" ? "f" : "e";
    const d = home(n);
    const words = await setUp(d);
    const l = openLog({ path: join(d, "ducter.db"), persona: "p", clock: YEAR });
    if (n === "f") l.forget!({ home: "/h" });
    else l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: "beta", from: "claude-code", words: "go on with beta", draft: "b", path: "/h/beta" }], looked: ["claude-code"], look: true } } } as never);
    l.close();
    if (n === "e") forget(d);
    tell(d, "delta");
    await run(d, Date.now());
    const { d: b } = await back(`${n}-back`, words, 80);
    expect([jump, told(b), leftView(b)]).toEqual([jump, ["delta"], { whole: true }]);
    rmSync(join(dir, "disk"), { recursive: true }), mkdirSync(join(dir, "disk"));
  }
}, 30_000);

// 183 days out of sight, at most five of them counted from one look to the next: no fewer nights show it.
test("what a home waits for is never cleared: a file, and words that lie apart, half a year of nights later", async () => {
  const d = home();
  put(d, "media/plan.txt", "a plan");
  const words = await setUp(d);
  await night(d, 0);
  const some = [await pieceOf(d, "media/plan.txt"), join(root(d), "f")];
  some.forEach((x, i) => (cpSync(x, join(dir, `aside${i}`), { recursive: true }), rmSync(x, { recursive: true })));
  const { d: b, r } = await back("b", words, 1);
  expect(r).toMatchObject({ without: { n: 1 }, missing: [{ entries: 1 }] });
  some.forEach((x, i) => cpSync(join(dir, `aside${i}`), x, { recursive: true }));
  for (const x of readdirSync(root(d), { recursive: true }) as string[]) if (/^[pf]\//.test(x) && statSync(join(root(d), x)).isFile()) utimesSync(join(root(d), x), T0 / 1000, T0 / 1000);
  for (let day = 2; day < 232; day += 5) await night(b, day);
  expect(await again(b, 233)).toEqual({ ok: true, files: 1, entries: 1 });
  expect([readFileSync(join(b, "media/plan.txt"), "utf8"), told(b), leftView(b)]).toEqual(["a plan", ["alpha"], { whole: true }]);
}, 60_000);

const FAR = process.env.DUCTER_TEST_DISK ?? (existsSync("/dev/shm") ? "/dev/shm" : undefined);
test.skipIf(!FAR)("Try again puts a file where a folder of ours is linked to another disk, whole and with its time", async () => {
  expect(statSync(FAR!).dev).not.toBe(statSync(dir).dev);
  const { d, b, whole } = await without(["media/plan.txt", "zz.txt"]);
  whole();
  const far = mkdtempSync(join(FAR!, "ducter-far-"));
  try {
    rmSync(join(b, "media"), { recursive: true, force: true }), symlinkSync(far, join(b, "media"));
    expect(await again(b, 2)).toMatchObject({ files: 2 });
    expect([readFileSync(join(far, "plan.txt"), "utf8"), readdirSync(far), leftView(b)]).toEqual(["what media/plan.txt says", ["plan.txt"], { whole: true }]);
    expect(Math.abs(statSync(join(far, "plan.txt")).mtimeMs - statSync(join(d, "media/plan.txt")).mtimeMs)).toBeLessThan(2000); // not every disk knows less than that
  } finally {
    rmSync(far, { recursive: true, force: true });
  }
}, 30_000);

test("a Try again always ends: killed while it cleans up, what has no place, a folder that takes nothing; each said, and the next one begins anew", async () => {
  const { b, whole } = await without(["media/plan.txt", "zz.txt", "media/a/b.txt"]);
  whole();
  const found = () => tryAgain(b, { ...fast, now: () => T0 + 2 * DAY });
  expect(await found()).toMatchObject({ files: 3 });
  // A folder of that name is a file here, and nothing can be put beside either.
  rmSync(join(b, "media/a"), { recursive: true, force: true }), put(b, "media/a", "mine"), writeFileSync(join(b, FROM), "mine too");
  settleAgain(b);
  expect([existsSync(againOf(b)), leftView(b, { mark: readConfig(b)!.on!.mark })]).toMatchObject([false, { without: { n: 1, some: ["media/a/b.txt"] }, stuck: true, again: true }]);
  expect([readFileSync(join(b, "media/plan.txt"), "utf8"), readFileSync(join(b, FROM), "utf8")]).toEqual(["what media/plan.txt says", "mine too"]);
  // A cleanup that was cut off left half of it: nothing on the list is taken for here, and it doesn't stay for good.
  expect(await found()).toMatchObject({ files: 1 });
  for (const x of ["rows.json", "f0"]) rmSync(join(againOf(b), x));
  settleAgain(b);
  expect([existsSync(againOf(b)), leftView(b).without]).toEqual([false, { n: 1, some: ["media/a/b.txt"] }]);
  // The next one finds nothing that can't be put in: that it couldn't once is no longer said.
  expect(leftView(b).stuck).toBe(true);
  mkdirSync(againOf(b, true)), readyAgain(b, { v: 1, files: [], entries: 0, forgets: [] }, [], new Map());
  settleAgain(b);
  expect(leftView(b)).toEqual({ without: { n: 1, some: ["media/a/b.txt"] } });
  // With room beside, it goes there under its name, and what is here stays.
  rmSync(join(b, FROM));
  expect(await again(b, 3)).toMatchObject({ files: 1 });
  expect(leftView(b)).toEqual({ came: { n: 1, some: [{ path: `${FROM}/media/a/b.txt`, at: new Date(T0).toISOString() }] } });
  expect(readFileSync(join(b, "media/a"), "utf8")).toBe("mine");
}, 30_000);

test("Try again brings a file as it was once: that is said, here and by whoever comes back from this one", async () => {
  const d = home();
  put(d, "media/plan.txt", "one");
  const words = await setUp(d);
  await night(d, 0);
  put(d, "media/plan.txt", "two, and much more"), chmodSync(join(d, "media/plan.txt"), 0);
  await night(d, 1);
  const p = await pieceOf(d, "media/plan.txt");
  renameSync(p, join(dir, "aside"));
  const { d: b } = await back("b", words, 2);
  renameSync(join(dir, "aside"), p);
  expect(await again(b, 3)).toMatchObject({ files: 1 });
  const older = { older: { n: 1, some: [{ path: "media/plan.txt", at: new Date(T0).toISOString() }] } };
  expect([readFileSync(join(b, "media/plan.txt"), "utf8"), leftView(b)]).toEqual(["one", older]);
  await night(b, 3);
  expect(leftView((await back("c", words, 4)).d, undefined, T0 + 5 * DAY)).toEqual(older);
}, 30_000);

test("missing, and backups made with a new key since: only opening one from then helps, that is what is said, and it does", async () => {
  for (const same of [false, true]) {
    const { d, b, words, whole } = await without(["media/plan.txt"]);
    const to = same ? folder() : { folder: join(dir, "disk2") };
    if (!same) mkdirSync(join(dir, "disk2"));
    await setUpBackup(b, to, { ...fast, now: () => T0 + 2 * DAY, fresh: true });
    handOver(b), confirmLock(b);
    await night(b, 2);
    whole();
    const left = leftHere(b, T0 + 2 * DAY)!;
    expect(left).toEqual({ without: { n: 1, some: ["media/plan.txt"] }, old: [{ name: "disk", at: root(d) }] });
    const l = await lookBack(b, { folder: left.old![0]!.at }, words, { ...fast });
    if (!l.ok) throw new Error(l.why);
    const o = await openBackup(b, { ...fast, id: l.backups[0]!.id, from: { at: l.at, passphrase: words }, in: dir });
    if (!o.ok) throw new Error(o.why);
    expect(readFileSync(join(o.at, "Files/media/plan.txt"), "utf8")).toBe("what media/plan.txt says");
    for (const x of [d, b, join(dir, "disk"), o.at]) rmSync(x, { recursive: true });
    mkdirSync(join(dir, "disk"));
  }
}, 30_000);

test("what is missing is the home's: said with backups off, before a new place has one, and with settings nobody can read", async () => {
  const { b } = await without(["media/plan.txt"]);
  const lacks = { without: { n: 1, some: ["media/plan.txt"] } };
  expect(leftHere(b, T0 + 2 * DAY)).toEqual({ ...lacks, again: true });
  stopBackups(b);
  expect(leftHere(b, T0 + 2 * DAY)).toEqual({ ...lacks, in: ["disk"] }); // the key is here: chosen again, it goes on
  mkdirSync(join(dir, "disk2"));
  await setUpBackup(b, { folder: join(dir, "disk2") }, { ...fast, now: () => T0 + 2 * DAY });
  expect(leftHere(b, T0 + 2 * DAY)).toEqual({ ...lacks, in: ["disk"] });
  writeFileSync(join(b, "backup.json"), "{");
  expect(leftHere(b, T0 + 2 * DAY)).toMatchObject({ ...lacks, old: [{ name: "disk" }] }); // the next one is a new key
}, 30_000);

test("forgotten between Try again and the start: the words are gone from the disk at once, and the rest waits on", async () => {
  const d = home();
  put(d, "media/plan.txt", "a plan");
  const words = await setUp(d);
  await night(d, 0);
  const some = [await pieceOf(d, "media/plan.txt"), join(root(d), "f")];
  some.forEach((x, i) => (cpSync(x, join(dir, `aside${i}`), { recursive: true }), rmSync(x, { recursive: true })));
  const { d: b } = await back("b", words, 1);
  some.forEach((x, i) => cpSync(join(dir, `aside${i}`), x, { recursive: true }));
  const lies = () => (readdirSync(b, { recursive: true }) as string[]).filter((x) => statSync(join(b, x)).isFile() && readFileSync(join(b, x)).includes("go on with alpha"));
  expect(await tryAgain(b, { ...fast, now: () => T0 + 2 * DAY })).toEqual({ ok: true, files: 1, entries: 1 });
  expect(lies()).toEqual(["backup-work/again/rows.json"]);
  // By a new word, or by one that was said elsewhere and is said again here.
  const waits = readFileSync(join(againOf(b), "rows.json"));
  log(b, (l) => l.forget!({ again: [{ id: "f".repeat(32), until: new Date(Date.now() + DAY).toISOString() }] }));
  expect(lies()).toEqual([]);
  writeFileSync(join(againOf(b), "rows.json"), waits);
  forget(b);
  expect(lies()).toEqual([]);
  settleAgain(b);
  expect([told(b), lies(), readFileSync(join(b, "media/plan.txt"), "utf8"), leftView(b)]).toEqual([[], [], "a plan", { whole: true }]);
}, 30_000);

// ---------- what opens it, and whose word decides (the twelfth outside check) ----------

const opens = async (words: string) => ((r) => (r.ok ? r.backups.length : r.why))(await lookBack(join(dir, "nobody"), folder(), words, fast));

test("a place chosen without a record of where backups go is a new backup: the old one is left alone, and each passphrase opens its own for good", async () => {
  for (const lost of [true, false]) {
    const n = lost ? "lost" : "damaged";
    let d = home(n);
    const first = await setUp(d);
    await night(d, 0);
    if (lost) ({ d } = await back(`${n}-back`, first, 1));
    const changed = await newLock(d, { ...fast, now: () => T0 + DAY });
    if (!changed.ok) throw new Error(changed.why);
    handOver(d), confirmLock(d);
    await night(d, 1);
    expect(await opens(first)).toBe("passphrase");
    const old = root(d);
    const there = () => (readdirSync(old, { recursive: true }) as string[]).sort().map((x) => [x, statSync(join(old, x)).mtimeMs]);
    const was = there();
    lost ? rmSync(join(d, "backup.json")) : writeFileSync(join(d, "backup.json"), "{");
    const anew = await setUp(d);
    expect([root(d) === old, readConfig(d)!.written]).toEqual([false, false]); // backups go there at once, as the first time
    await night(d, 2);
    handOver(d), confirmLock(d);
    for (const day of [3, 4, 40]) await night(d, day);
    expect([await opens(changed.passphrase), await opens(anew)]).toEqual([2, 4]);
    expect(there()).toEqual(was);
    rmSync(join(dir, "disk"), { recursive: true }), mkdirSync(join(dir, "disk"));
  }
}, 60_000);

test("a home put back as it was before a new passphrase: nobody knows which one is on paper, so both open it from then on", async () => {
  const d = home();
  const first = await setUp(d);
  await night(d, 0);
  confirmLock(d);
  cpSync(d, join(dir, "copy"), { recursive: true });
  const r = await newLock(d, { ...fast, now: () => T0 + DAY });
  if (!r.ok) throw new Error(r.why);
  handOver(d), confirmLock(d);
  await settlePlace(d, fast);
  expect([await opens(first), await opens(r.passphrase)]).toEqual(["passphrase", 1]);
  rmSync(d, { recursive: true }), renameSync(join(dir, "copy"), d);
  for (const day of [2, 3, 12]) await night(d, day);
  expect([await opens(first), await opens(r.passphrase)]).toEqual([4, 4]);
}, 30_000);

test("forgotten while its words were missing here, and said by a clock that ran ahead: they don't come back, nor stay in the place", async () => {
  // All of its words apart are away, or the stretch it is in as well.
  for (const which of ["words", "stretch"]) {
    const d = home(which);
    const words = await setUp(d);
    await night(d, 0);
    const { b } = (await shelfOf(d)).lists[0]!;
    const some = [join(root(d), "f"), ...(which === "stretch" ? b.log.parts.filter((p) => p.from <= 6 && p.to >= 6).map((p) => join(root(d), p.piece)) : [])];
    some.forEach((x, i) => (cpSync(x, join(dir, `${which}${i}`), { recursive: true }), rmSync(x, { recursive: true })));
    const { d: n } = await back(`${which}-back`, words, 1);
    const l = openLog({ path: join(n, "ducter.db"), persona: "p", clock: { now: () => Date.now() - 3 * DAY } as never });
    l.forget!({ home: "/h" });
    l.close();
    some.forEach((x, i) => cpSync(join(dir, `${which}${i}`), x, { recursive: true }));
    expect(await again(n, 0, { now: Date.now })).toMatchObject({ ok: true });
    expect([which, told(n), leftView(n)]).toEqual([which, [], { whole: true }]);
    await run(n, Date.now() + DAY);
    expect(await holds(n, "go on with alpha")).toBe(false);
    rmSync(join(dir, "disk"), { recursive: true }), mkdirSync(join(dir, "disk"));
  }
}, 30_000);

test("what was said here after a forget stays when Try again brings something of before it, whatever the clock said then: an entry, and a digest that tells of it", async () => {
  const d = home();
  const words = await setUp(d);
  await night(d, 0);
  const f = join(root(d), "f");
  renameSync(f, join(dir, "f"));
  const { d: b } = await back("b", words, 1);
  const l = openLog({ path: join(b, "ducter.db"), persona: "p", clock: { now: () => Date.now() + 365 * DAY } as never });
  l.forget!({ home: "/h" });
  l.close();
  const seq = tell(b, "delta");
  log(b, (x) => x.spine.freeze({ id: "S0001", kind: "segment", fromSeq: seq, toSeq: seq, body: { v: 1, narrative: "offered delta" } } as never));
  cpSync(join(dir, "f"), f, { recursive: true });
  expect(await again(b, 0, { now: Date.now })).toMatchObject({ entries: 1 });
  expect([told(b), log(b, (x) => x.spine.list().map((y) => y.id)), leftView(b)]).toEqual([["delta"], ["S0001"], { whole: true }]);
}, 30_000);

test("entries came in and the record of it couldn't be written: the next Try again looks at the Log, and it is whole", async () => {
  const d = home();
  const words = await setUp(d);
  await night(d, 0);
  const f = join(root(d), "f");
  renameSync(f, join(dir, "f"));
  const { d: b } = await back("b", words, 1);
  cpSync(join(dir, "f"), f, { recursive: true });
  const [record, had] = [join(b, "left-out.json"), readFileSync(join(b, "left-out.json"))];
  await again(b, 2);
  for (const x of [record, join(b, "backup-work/left-out.json")]) writeFileSync(x, had);
  expect(leftView(b)).toMatchObject({ missing: [{ entries: 1 }] });
  expect(await again(b, 3)).toEqual({ ok: true, files: 0, entries: 1 });
  expect([told(b), leftView(b), await again(b, 4)]).toEqual([["alpha"], { whole: true }, { ok: true, files: 0, entries: 0 }]);
}, 30_000);

test("a picture's or a file's own name says nothing of what is in it: a good copy goes beside one that is damaged here, down to the last byte", async () => {
  const [p, big] = ["media/named/0123456789ab/report.txt", "x".repeat(1_500_000)];
  const { b, whole } = await without([p, "media/big.txt"]);
  whole();
  put(b, p, "half"), put(b, "media/big.txt", big);
  expect(await again(b, 2)).toMatchObject({ files: 2 });
  expect([readFileSync(join(b, p), "utf8"), readFileSync(join(b, FROM, p), "utf8"), leftView(b).came?.n]).toEqual(["half", `what ${p} says`, 2]);
  // The same for its first megabyte, and not after it.
  put(b, "one", `${big}a`), put(b, "two", `${big}b`);
  expect([sameFile(join(b, "one"), join(b, "two"), statSync(join(b, "one")), statSync(join(b, "two"))), sameFile(join(b, "one"), join(b, "one"), statSync(join(b, "one")), statSync(join(b, "one")))]).toEqual([false, true]);
}, 30_000);

// ---------- getting in ----------

test("hundreds of key files nobody made: the right passphrase still opens, by the folder's own words; under another name it isn't called a wrong one", async () => {
  const d = home();
  const words = await setUp(d);
  await night(d, 0);
  const l = makeLock(newMaster(), "AAAA-AAAA-AAAA-AAAA", 1);
  for (let i = 0; i < 400; i++) {
    const [id, x] = [`${i.toString(16).padStart(8, "0")}${idOf(newMaster()).slice(8)}`, { ...l, salt: Buffer.from(`made-up-${i}`).toString("base64") }];
    writeFileSync(join(root(d), keyName(id, x, 1)), packKey(id, x));
  }
  const look = async (w: string) => ((r) => (r.ok ? "opens" : r.why))(await lookBack(join(dir, "nobody"), folder(), w, fast));
  expect(await look(words)).toBe("opens");
  expect(await look("ABCD-EFGH-JKMN-PQRS")).toBe("too_many_keys");
}, 60_000);

test("the passphrase as any keyboard types it: full-width letters, any dash or none, small letters", async () => {
  const d = home();
  const words = await setUp(d);
  await night(d, 0);
  const wide = [...words].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join("");
  for (const w of [wide, words.replaceAll("-", "\u2014"), words.replaceAll("-", "\u30fc"), words.replaceAll("-", "\u3000"), words.replaceAll("-", "").toLowerCase(), ` ${words}\u200b`]) expect([w, (await lookBack(join(dir, "nobody"), folder(), w, fast)).ok]).toEqual([w, true]);
});

test("the conversation as text has what the person answered, by a button or in words, and what they sent without any", async () => {
  const d = home();
  add(d, "decision", { decisionId: "q", question: "Which day for the train?", options: [] }, "partner");
  add(d, "decision_resolved", { decisionId: "q", option: "reply", text: "The Friday one", by: "user" });
  add(d, "decision_resolved", { decisionId: "r", option: "hold", by: "user" });
  add(d, "decision_resolved", { decisionId: "s", option: "go", by: "ended" }); // nobody's words
  add(d, "user_msg", { text: "", media: [{ id: "0", type: "image/jpeg", bytes: 1, k: "" }, { id: "1", type: "application/pdf", bytes: 1, k: "", name: "ticket.pdf" }] });
  await setUp(d);
  await night(d, 0);
  mkdirSync(join(dir, "me"));
  const o = await openBackup(d, { ...fast, id: readStatus(d).last!.name, in: join(dir, "me") });
  if (!o.ok) throw new Error(o.why);
  const lines = readFileSync(join(o.at, "Conversation.txt"), "utf8").trim().split("\n\n").slice(-4).map((x) => x.replace(/^\S+ \S+ +/, ""));
  expect(lines.slice(0, 1)).toEqual([expect.stringContaining("Which day for the train?")]);
  expect(lines.slice(1)).toEqual(["You\nThe Friday one", "You\nNot now", "You\n[Picture]\n[ticket.pdf]"]);
});

/** What a passphrase opens in a folder there: the days, or why nothing. */
const opened = async (at: string, words: string) => ((l) => (l.ok ? l.backups.length : l.why))(await lookBack(join(dir, "nobody"), { folder: at }, words, fast));
const anew = async (d: string, o: EngineOpts = {}) => ((r) => (r.ok ? (handOver(d), r.passphrase) : Promise.reject(new Error(r.why))))(await newLock(d, { ...fast, ...o }));

test("after a change of place, a new passphrase leaves the former one as it is: that place is known, also to a home that came back, and when its folder isn't there", async () => {
  const d = home();
  const first = await setUp(d);
  confirmLock(d);
  await night(d, 0);
  expect(readConfig(d)!.former).toBeUndefined();
  const old = root(d);
  mkdirSync(join(dir, "disk2"));
  await setUpBackup(d, { folder: join(dir, "disk2") }, { ...fast, now: () => T0 + DAY / 2 });
  await night(d, 1);
  const second = await anew(d);
  confirmLock(d), await settlePlace(d, fast);
  await night(d, 2);
  expect([await opened(join(dir, "disk"), first), await opened(join(dir, "disk"), second), await opened(join(dir, "disk2"), second)]).toEqual([1, "passphrase", 2]);
  expect(readConfig(d)!.former?.map((x) => x.place.at)).toEqual([old]);
  const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "disk2") }, second, fast);
  if (!l.ok) throw new Error(l.why);
  const n = join(dir, "n");
  expect((await bringBack({ ...fast, now: () => T0 + 3 * DAY, dataDir: n, at: l.at, passphrase: second, id: l.backups[0]!.id, machine: "another" })).ok).toBe(true);
  arrive(n, T0 + 3 * DAY), settleMove(n);
  await night(n, 3);
  expect(readConfig(n)!.former?.map((x) => x.place.at)).toEqual([old]);
  // The disk is in a drawer; then only its folder isn't there: deleted, or an app has yet to bring it. Nobody here can tell.
  renameSync(join(dir, "disk"), join(dir, "drawer"));
  await night(n, 4);
  expect(readConfig(n)!.former).toHaveLength(1);
  renameSync(join(dir, "drawer"), join(dir, "disk")), rmSync(old, { recursive: true });
  await night(n, 5);
  expect(readConfig(n)!.former).toHaveLength(1);
}, 30_000);

test("the folder left behind by a damaged backup.json is known as one that only the earlier passphrase opens", async () => {
  const d = home();
  await setUp(d);
  confirmLock(d);
  await night(d, 0);
  const old = root(d);
  writeFileSync(join(d, "backup.json"), "{");
  await setUp(d);
  expect(root(d)).not.toBe(old);
  expect(readConfig(d)!.former?.map((x) => x.place.at)).toEqual([old]);
});

test("a drive's own copy of a replaced passphrase's key file goes with it, and where it can't, that is said; another's stays", async () => {
  const d = home();
  const first = await setUp(d);
  confirmLock(d);
  await night(d, 0);
  const key = readdirSync(root(d)).find((x) => x.startsWith("key-"))!;
  const copies = [key.replace(".json", " (conflicted copy 2026-11-02).json"), "key.json"].map((x) => join(root(d), x));
  for (const x of copies) cpSync(join(root(d), key), x);
  const other = newMaster();
  writeFileSync(join(root(d), "key-other.json"), packKey(idOf(other), makeLock(other, "ABCD-EFGH-JKMN-PQRS", 1)));
  const second = await anew(d);
  const stuck: EngineOpts = { over: (s) => ({ ...s, del: (n) => (n.includes("conflicted") ? Promise.reject(new StoreError("not_allowed", "made up")) : s.del(n)) }) };
  confirmLock(d), await settlePlace(d, { ...fast, ...stuck });
  for (const day of [1, 2, 3, 9, 10]) await night(d, day, stuck);
  expect([await opened(join(dir, "disk"), first), flawsOf(readStatus(d), T0 + 10 * DAY)]).toMatchObject([1 + 5, { opens: expect.any(String) }]);
  await night(d, 11);
  expect(copies.filter((x) => existsSync(x))).toEqual([]);
  expect(existsSync(join(root(d), "key-other.json"))).toBe(true);
  expect([await opened(join(dir, "disk"), first), await opened(join(dir, "disk"), second), flawsOf(readStatus(d), T0 + 11 * DAY)?.opens]).toEqual(["passphrase", 7, undefined]);
}, 30_000);

test("in a drive's folder more than twenty new passphrases in a week: none of the replaced ones opens it for good", async () => {
  const d = home();
  const words = [await setUp(d)];
  confirmLock(d);
  await night(d, 0);
  const c = readConfig(d)!;
  writeFileSync(join(d, "backup.json"), JSON.stringify({ ...c, on: { ...c.on!, place: { ...c.on!.place, kind: "drive" } } }));
  for (let i = 0; i < 24; i++) words.push(await anew(d)), confirmLock(d), await settlePlace(d, fast), i % 6 === 5 && (await night(d, 1 + Math.floor(i / 6)));
  for (let day = 6; day < 18; day++) await night(d, day, { cloud: () => ({ synced: true, up: true }) });
  const open: number[] = [];
  for (const [i, x] of words.entries()) if (typeof (await opened(join(dir, "disk"), x)) === "number") open.push(i);
  expect(open).toEqual([24]);
}, 60_000);

test("Try again in the place itself, once its marker is lost: it is known by its key, and looked into", async () => {
  const d = home();
  put(d, "media/plan.txt", "a plan");
  const words = await setUp(d);
  await night(d, 0);
  const piece = join(root(d), (await shelfOf(d)).lists[0]!.b.files.find((f) => f.path === "media/plan.txt")!.pieces[0]!);
  renameSync(piece, join(dir, "aside"));
  const { d: n } = await back("n", words, 1);
  await night(n, 1);
  renameSync(join(dir, "aside"), piece);
  for (const x of readdirSync(root(n))) if (x.startsWith("place-")) rmSync(join(root(n), x));
  await again(n, 2);
  expect(existsSync(join(n, "media/plan.txt"))).toBe(true);
}, 30_000);

test("back in a place that somebody else's passphrase opens as well: that one is known at once, so key files spoilt before the first night there are made again for both", async () => {
  const d = home();
  const words = await setUp(d);
  confirmLock(d);
  await night(d, 0);
  const old = root(d);
  mkdirSync(join(dir, "disk2"));
  await setUpBackup(d, { folder: join(dir, "disk2") }, { ...fast, now: () => T0 + DAY / 2 });
  await night(d, 1);
  const [master, theirs] = [readMaster(d)!, "ABCD-EFGH-JKMN-PQRS"];
  const lock = makeLock(master, theirs, 9);
  writeFileSync(join(old, keyName(idOf(master), lock, 1)), packKey(idOf(master), lock));
  await setUpBackup(d, folder(), { ...fast, now: () => T0 + 1.5 * DAY });
  expect(root(d)).toBe(old);
  for (const x of readdirSync(old)) if (x.startsWith("key-")) writeFileSync(join(old, x), "");
  await night(d, 2);
  expect([await opened(join(dir, "disk"), words), await opened(join(dir, "disk"), theirs)]).toEqual([2, 2]);
});
