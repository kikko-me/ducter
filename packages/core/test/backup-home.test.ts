// D1212 (design/backup.md): a whole Ducter's folder into a place and back, with real Logs, over a folder and a bucket of
// our own. The same with real processes killed at every step: packages/cli/test/backup-switch.test.ts.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, basename, join } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { readKeys } from "@ducter/protocol/src/keys.ts";
import { bringBack, daysHere, openBackup, type Looked, lookBack, tryAgain } from "../src/backup-back.ts";
import { aboutHome, type EngineOpts, flawsOf, handOver, leftHere, confirmLock, dropNewLock, dropNext, newLock, openWhere, readConfig, readMaster, readNext, readSaid, readStatus, runBackup, setUpBackup, settlePlace, stopBackups } from "../src/backup-home.ts";
import { idOf, keyFrom, wordsOf } from "../src/backup-keys.ts";
import { type Backup, numberOf, readPiece, Shelf } from "../src/backup-pieces.ts";
import { StoreError } from "../src/backup-store.ts";
import { leftView, settleAgain } from "../src/left-out.ts";
import { openLog, OPENS_SCHEMA } from "../src/log.ts";
import { carried, finishReceived, isGarbled, readBundle, carriedBytes, writeBundle } from "../src/move-bundle.ts";
import { arrive, comingOf, incomingOf, incomingStand, readReceived, sendLock, settleMove } from "../src/move-state.ts";
import { openSaved } from "../src/saved/store.ts";
import { fakeS3, type FakeS3 } from "./fake-s3.ts";

const DAY = 86_400_000;
let dir: string;
let bucket: FakeS3 | undefined;
const envWas = process.env.DUCTER_SAVED_KEY;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-backup-"));
  night = 0;
  process.env.DUCTER_SAVED_KEY = "file";
  mkdirSync(join(dir, "disk"));
});
afterEach(() => {
  bucket?.stop();
  bucket = undefined;
  if (envWas === undefined) delete process.env.DUCTER_SAVED_KEY;
  else process.env.DUCTER_SAVED_KEY = envWas;
  rmSync(dir, { recursive: true, force: true });
});
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "" }, store: { timeoutMs: 2000, tries: 2, waitMs: 5 } };
const folder = (): PlacePick => ({ folder: join(dir, "disk") });
const inBucket = (): PlacePick => ((bucket ??= fakeS3({ page: 9 })), { bucket: { address: bucket.url, bucket: "bk", id: "made-up-id", secret: "made-up-secret", region: "auto" } });

function say(data: string, text: string, n = 1) {
  const log = openLog({ path: join(data, "ducter.db"), persona: "p" });
  for (let i = 0; i < n; i++) log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `${text} ${i}` } } as never);
  log.close();
}
/** Somebody's Ducter: words, a session's place, files, a small database, a file that never travels. */
function home(name = "home"): string {
  const data = join(dir, name);
  mkdirSync(join(data, "media"), { recursive: true });
  say(data, "记得那扇蓝色的门 the blue door", 40);
  const log = openLog({ path: join(data, "ducter.db"), persona: "p" });
  log.sessionLinks!.put({ taskId: "t1", device: "d1", key: "k1", n: 7 });
  log.close();
  writeFileSync(join(data, "persona.json"), JSON.stringify({ name: "小石" }));
  writeFileSync(join(data, "device-name"), "made-up-computer");
  writeFileSync(join(data, "media", "a.jpg"), Buffer.alloc(5000, 7));
  writeFileSync(join(data, "media", "odd \\ name.txt"), "x");
  writeFileSync(join(data, "empty.json"), "");
  writeFileSync(join(data, "keys.env"), "MADE_UP_API_KEY=not-a-real-one\n");
  writeFileSync(join(data, "agents-seen.json"), "{}");
  const db = new Database(join(data, "other.db"));
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (x); INSERT INTO t VALUES (1), (2)");
  db.close();
  return data;
}
const events = (data: string) => {
  const db = new Database(join(data, "ducter.db"));
  try {
    return db.query("SELECT * FROM events ORDER BY seq").values();
  } finally {
    db.close();
  }
};
const passphrase = async (data: string, pick: PlacePick, o: Parameters<typeof setUpBackup>[2] = {}) => {
  const r = await setUpBackup(data, pick, { ...fast, now: runs, ...o });
  if (!r.ok) throw new Error(r.why);
  return r.passphrase!;
};
/** Each `run` on a night of its own, up to now: of one day only the last stays. */
let night = 0;
const runs = () => Date.now() - 30 * DAY + night * DAY;
/** The folder of this Ducter's own, by its key; in a bucket, what its names begin with. */
const named = (data: string) => `Ducter Backup ${wordsOf(idOf(readMaster(data)!))}`;
const prefix = (data: string) => `ducter-backup-${wordsOf(idOf(readMaster(data)!))}/`;
/** What the place holds for this Ducter, read from it. */
async function listsOf(data: string, k = { id: "made-up-id", secret: "made-up-secret" }): Promise<{ name: string; b: Backup }[]> {
  return (await new Shelf(openWhere(readConfig(data)!.on!.where, k, fast), keyFrom(readMaster(data)!)).open()).lists;
}
const run = async (data: string, o: EngineOpts = {}) => {
  night++;
  const at = runs();
  const r = await runBackup(data, { ...fast, now: () => at, ...o });
  if (!r.ok) throw new Error("why" in r ? r.why : "quiet");
  return r;
};
const looked = (r: Looked) => {
  if (!r.ok) throw new Error(r.why);
  return r;
};
/** On another computer: looks, brings one, and lets it in. */
async function back(name: string, pick: PlacePick, words: string, which = 0, o: EngineOpts = {}) {
  const data = join(dir, name);
  mkdirSync(data, { recursive: true });
  const l = looked(await lookBack(data, pick, words, { ...fast, ...o }));
  const r = await bringBack({ ...fast, ...o, now: runs, dataDir: data, at: l.at, passphrase: words, id: l.backups[which]!.id, machine: "another" });
  if (!r.ok) throw new Error(r.why);
  expect(readReceived(data)).toMatchObject({ from: { computer: "made-up-computer", partner: "小石" }, at: l.backups[which]!.at });
  arrive(data, runs());
  settleMove(data);
  return { data, l, r };
}

for (const [where, pick] of [["a folder", folder], ["a bucket", inBucket]] as const)
  test(`a whole Ducter goes to ${where} and comes back the same, and goes on from there`, async () => {
    const data = home();
    const words = await passphrase(data, pick());
    expect(words).toMatch(/^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
    const first = await run(data);
    expect((await run(data)).sent).toBeLessThan(first.sent / 2);
    say(data, "one more");
    await run(data);

    const { data: other, l } = await back("other", pick(), words.toLowerCase().replaceAll("-", " "));
    expect(l.from).toBe("made-up-computer");
    expect(l.backups.map((b) => b.entries)).toEqual([41, 40, 40]);
    expect(events(other)).toEqual(events(data));
    const log = openLog({ path: join(other, "ducter.db"), persona: "p" });
    expect(log.search("蓝色的门").length).toBeGreaterThan(5);
    expect(log.search("one more").map((e) => e.seq)).toContain(41);
    expect(log.sessionLinks!.get("t1")).toMatchObject({ device: "d1", n: 7 });
    log.close();
    for (const f of ["media/a.jpg", "media/odd \\ name.txt", "empty.json", "persona.json"]) expect(readFileSync(join(other, f))).toEqual(readFileSync(join(data, f)));
    const db = new Database(join(other, "other.db"));
    expect(db.query("SELECT x FROM t").values()).toEqual([[1], [2]]);
    db.close();
    expect(readKeys(other).MADE_UP_API_KEY).toBe("not-a-real-one");
    expect(existsSync(join(other, "agents-seen.json"))).toBe(false);

    // It goes on in the same place, and the one it came from, should it still run, stops by itself.
    say(other, "back again");
    expect((await run(other)).name).toStartWith("m/00000004-");
    say(data, "still here after all");
    const before = JSON.stringify(looked(await lookBack(join(dir, "third"), pick(), words, fast)).backups);
    expect(await runBackup(data, fast)).toEqual({ ok: false, why: "another" });
    expect(JSON.stringify(looked(await lookBack(join(dir, "third"), pick(), words, fast)).backups)).toBe(before);
    expect(readStatus(data).trouble).toMatchObject({ why: "another" });
  });

test("an older one brought back goes on from there; the newer ones stay until they are cleared", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await run(data);
  say(data, "a day that will be given up");
  await run(data);
  const { data: other } = await back("other", folder(), words, 1);
  expect(events(other)).toHaveLength(40);
  say(other, "another way on");
  await run(other);
  say(other, "and on");
  await run(other);
  expect(looked(await lookBack(join(dir, "x"), folder(), words, fast)).backups.map((b) => b.entries)).toEqual([42, 41, 41, 40]);
});

test("nothing outside our own folder is ever made, and it holds no name, word or key", async () => {
  const data = home();
  writeFileSync(join(dir, "disk", "somebody's.txt"), "theirs");
  await passphrase(data, folder());
  await run(data);
  expect(readdirSync(join(dir, "disk")).sort()).toEqual([named(data), "somebody's.txt"]);
  const root = join(dir, "disk", named(data));
  expect(readdirSync(root).sort()).toEqual(["README.txt", expect.stringMatching(/^key-[0-9a-f]{8}-1-[0-9a-f]{8}-1.json$/), expect.stringMatching(/-2.json$/), "m", "p", expect.stringMatching(/^place-[0-9a-f]{12}$/)]);
  // Whoever finds it while tidying up can read what it is.
  expect(readFileSync(join(root, "README.txt"), "utf8")).toMatch(/keep this whole folder[^]*请整个留着/);
  for (const f of readdirSync(root, { recursive: true }) as string[]) {
    const path = join(root, f);
    if (!statSync(path).isFile()) continue;
    const bytes = readFileSync(path);
    for (const s of ["blue door", "蓝色", "not-a-real-one", "made-up-computer", "a.jpg", readFileSync(join(data, "backup.key"), "utf8").trim()]) expect(bytes.includes(s)).toBe(false);
    expect(statSync(path).mode & 0o077).toBe(0);
  }
});

test("two Ducters in one place: a folder each, whatever becomes of the other's, and each passphrase finds its own", async () => {
  for (const pick of [folder(), inBucket()]) {
    const [a, b] = [home(`a${"bucket" in pick}`), home(`b${"bucket" in pick}`)];
    const one = await passphrase(a, pick);
    await run(a);
    // The other one's folder can't be read, not one name of it: that is nothing to this one.
    const at = "bucket" in pick ? prefix(a) : named(a);
    const asked: string[] = [];
    const over: EngineOpts["over"] = (st, w) => (("root" in w ? basename(w.root) : w.bucket.prefix) !== at ? st : { ...st, get: (n) => (asked.push(n), Promise.reject(new StoreError("unreachable"))), list: () => Promise.reject(new StoreError("not_allowed")) });
    const two = await passphrase(b, pick, { over });
    say(b, "mine");
    await run(b, { over });
    expect(asked).toEqual([]);
    expect(flawsOf(readStatus(b), runs())).toBeUndefined();
    await run(a);
    const fresh = join(dir, "fresh");
    expect(looked(await lookBack(fresh, pick, two, { ...fast, over })).backups[0]!.entries).toBe(41);
    expect(looked(await lookBack(fresh, pick, one, fast)).backups[0]!.entries).toBe(40);
    // Skipped, and said only when nothing else opens.
    expect(await lookBack(fresh, pick, one, { ...fast, over })).toMatchObject({ ok: false, why: "not_allowed" });
    expect(await lookBack(fresh, pick, "ABCD-EFGH-JKMN-PQRS", fast)).toEqual({ ok: false, why: "passphrase" });
  }
});

test("a new passphrase opens everything, the old one no more, and nothing is sent again", async () => {
  const data = home();
  const old = await passphrase(data, folder());
  await run(data);
  const r = await newLock(data, fast);
  if (!r.ok) throw new Error(r.why);
  expect(readConfig(data)!.written).toBe(false);
  expect(looked(await lookBack(join(dir, "x"), folder(), r.passphrase, fast)).backups).toHaveLength(1);
  confirmLock(data);
  expect((await run(data)).sent).toBeLessThan(3000);
  expect(await lookBack(join(dir, "x"), folder(), old, fast)).toEqual({ ok: false, why: "passphrase" });
});

test("another place keeps the passphrase the person has; turned off and on again in the same one, it goes on", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await run(data);
  const c = readConfig(data)!;
  writeFileSync(join(data, "backup.json"), JSON.stringify({ ...c, written: true }));
  expect(await setUpBackup(data, inBucket(), fast)).toMatchObject({ ok: true, place: { kind: "bucket", name: "bk" } });
  expect(await passphrase(data, inBucket())).toBeUndefined();
  expect(readKeys(data)).toMatchObject({ DUCTER_BACKUP_KEY_ID: "made-up-id", DUCTER_BACKUP_SECRET: "made-up-secret" });
  await run(data);
  expect(looked(await lookBack(join(dir, "x"), inBucket(), words, fast)).backups).toHaveLength(1);
  stopBackups(data);
  expect(readConfig(data)).toMatchObject({ left: { place: { name: "bk" } } });
  expect(readKeys(data)).toEqual({ MADE_UP_API_KEY: "not-a-real-one" });
  expect(await runBackup(data, fast)).toEqual({ ok: false, quiet: true });
  expect(await setUpBackup(data, folder(), fast)).toEqual({ ok: true, place: { kind: "folder", name: "disk", at: join(readConfig(data)!.on!.place.at), here: true } });
  expect((await run(data)).name).toStartWith("m/00000002-");
});

test("a try at a place that isn't good changes nothing", async () => {
  const data = home();
  await passphrase(data, folder());
  await run(data);
  const was = readFileSync(join(data, "backup.json"), "utf8");
  const b = (inBucket() as { bucket: Record<string, string> }).bucket;
  const tries: [PlacePick, string][] = [
    [{ bucket: { ...b, secret: "wrong" } as never }, "key_refused"],
    [{ bucket: { ...b, bucket: "nope" } as never }, "no_bucket"],
    [{ bucket: { ...b, address: "http://127.0.0.1:9" } as never }, "unreachable"],
    [{ bucket: { ...b, address: "what is this" } as never }, "bad_place"],
    [{ folder: join(dir, "not there") }, "not_there"],
    [{ folder: "relative/path" }, "bad_place"],
    [{ folder: join(data, "media") }, "bad_place"],
    [{ folder: join(data, "persona.json") }, "bad_place"],
    [{ offer: "gone" }, "not_there"],
  ];
  if (process.getuid?.() !== 0) {
    mkdirSync(join(dir, "closed"), { mode: 0o500 });
    tries.push([{ folder: join(dir, "closed") }, "not_allowed"]);
  }
  for (const [pick, why] of tries) expect({ pick, r: await setUpBackup(data, pick, fast) }).toMatchObject({ pick, r: { ok: false, why } });
  chmodSync(join(dir, "closed"), 0o700);
  expect(readFileSync(join(data, "backup.json"), "utf8")).toBe(was);
  expect(readKeys(data)).toEqual({ MADE_UP_API_KEY: "not-a-real-one" });
  expect(existsSync(join(dir, "not there"))).toBe(false);
});

test("a disk that isn't plugged in: said since when, nothing made where it was, and fine again when it is back", async () => {
  const data = home();
  await passphrase(data, folder());
  const last = (await run(data)).at;
  renameSync(join(dir, "disk"), join(dir, "drawer"));
  mkdirSync(join(dir, "disk")); // on Linux the empty folder it was mounted on stays
  const now = Date.now();
  for (let d = 1; d <= 8; d++) expect(await runBackup(data, { ...fast, now: () => now + d * DAY })).toEqual({ ok: false, why: "not_there" });
  expect(readdirSync(join(dir, "disk"))).toEqual([]);
  expect(readStatus(data)).toMatchObject({ last: { at: last }, trouble: { why: "not_there", since: new Date(now + DAY).toISOString() } });
  expect(readStatus(data).trouble!.days).toHaveLength(8);
  rmSync(join(dir, "disk"), { recursive: true });
  renameSync(join(dir, "drawer"), join(dir, "disk"));
  await run(data);
  expect(readStatus(data).trouble).toBeUndefined();
});




test("a full disk here, a store that breaks off, and a backup with nothing of it left: nothing arrives, and the place stays as it was", async () => {
  const data = home();
  const words = await passphrase(data, inBucket());
  await run(data);
  const x = join(dir, "x");
  mkdirSync(x);
  const l = looked(await lookBack(x, inBucket(), words, fast));
  const bring = (o: Partial<Parameters<typeof bringBack>[0]> = {}) => bringBack({ ...fast, dataDir: x, at: l.at, passphrase: words, id: l.backups[0]!.id, ...o });
  expect(await bring({ freeBytes: 1000 })).toMatchObject({ ok: false, why: "no_space", free: 1000 });
  expect(await bring({ passphrase: "ABCD-EFGH-JKMN-PQRS" })).toEqual({ ok: false, why: "passphrase" });
  const all = bucket!.all;
  const every = [...all];
  for (const k of [...all.keys()]) if (k.startsWith(`${prefix(data)}p/`)) all.delete(k);
  expect(await bring()).toEqual({ ok: false, why: "damaged" });
  for (const [k, v] of every) all.set(k, v);
  let n = 0;
  bucket!.refuse = () => (++n > 6 ? [503, "SlowDown"] : undefined);
  expect(await bring()).toEqual({ ok: false, why: "unreachable" });
  bucket!.refuse = undefined;
  expect(await bring({ still: () => false })).toEqual({ ok: false, why: "not_empty" });
  expect([existsSync(incomingOf(x)), existsSync(`${incomingOf(x).replace(/incoming$/, "coming")}`)]).toEqual([false, false]);
  expect(await bring()).toMatchObject({ ok: true, events: 40 });
  // Never over somebody's.
  expect(await bringBack({ ...fast, dataDir: data, at: l.at, passphrase: words, id: l.backups[0]!.id })).toEqual({ ok: false, why: "not_empty" });
});

test("a moved Ducter goes on with its backups; the folder it left, and a second try at once, do nothing", async () => {
  const data = home();
  await passphrase(data, inBucket());
  await run(data);
  const [one, two] = await Promise.all([runBackup(data, { ...fast, now: runs }), runBackup(data, { ...fast, now: runs })]);
  expect([one.ok, two]).toEqual([true, { ok: false, quiet: true }]);
  writeFileSync(join(data, "move-held.json"), "{}");
  expect(await runBackup(data, fast)).toEqual({ ok: false, quiet: true });
  rmSync(join(data, "move-held.json"));
  // Held while one is being made: it stops there.
  let n = 0;
  say(data, "x".repeat(200), 60);
  expect(await runBackup(data, { ...fast, step: (s) => void (s.startsWith("put") && ++n === 3 && writeFileSync(join(data, "move-held.json"), "{}")) })).toEqual({ ok: false, quiet: true });
  rmSync(join(data, "move-held.json"));
  renameSync(data, join(dir, "moved"));
  expect((await run(join(dir, "moved"))).name).toStartWith("m/00000003-");
});

test("a night asks for nothing again but the key and a little to read back: a drive may keep the rest in the cloud", async () => {
  const data = home();
  await passphrase(data, inBucket());
  for (let i = 0; i < 4; i++) await run(data);
  const asked: string[] = [];
  bucket!.refuse = (m, k) => void (m === "GET" && k && asked.push(k));
  await run(data);
  bucket!.refuse = undefined;
  const [mine] = (await listsOf(data)).map((x) => prefix(data) + x.name);
  const keys = [...bucket!.all.keys()].filter((k) => k.startsWith(`${prefix(data)}key-`));
  expect(keys).toHaveLength(2);
  expect(asked.filter((k) => !k.includes("/p/")).sort()).toEqual([...keys, mine!, mine!, mine!].sort()); // is the number free, and did it arrive, twice: for the night to count, and before anything is cleared
  expect(asked.filter((k) => k.includes("/p/")).length).toBeLessThan(6);
});

test("a file that is as it was isn't read, one that grew is", async () => {
  const data = home();
  await passphrase(data, folder());
  await run(data);
  const f = join(data, "media", "a.jpg");
  const st = statSync(f);
  writeFileSync(f, Buffer.alloc(5000, 8));
  utimesSync(f, st.atime, st.mtime);
  expect((await run(data)).sent).toBeLessThan(3000);
  writeFileSync(f, Buffer.from(Array.from({ length: 9000 }, (_, i) => (i * 7919) % 251)));
  expect((await run(data)).sent).toBeGreaterThan(300);
});

// ---------- what a review found (each of these lost something while saying all was well) ----------

const root = () => join(dir, "disk", readdirSync(join(dir, "disk")).find((n) => n.startsWith("Ducter Backup")) ?? "none");
const keyFiles = (at = root()) => readdirSync(at).filter((n) => n.startsWith("key-")).sort();
/** The files in one of our folders; pieces lie in folders of their own there. */
const ls = (sub: string) => (existsSync(join(root(), sub)) ? (readdirSync(join(root(), sub), { recursive: true }) as string[]).filter((n) => statSync(join(root(), sub, n), { throwIfNoEntry: false })?.isFile()).sort() : []);
const NIGHT0 = Date.parse("2026-11-01T03:00:00Z");
const nightOf = (data: string, day: number, o: Parameters<typeof runBackup>[1] = {}) => runBackup(data, { ...fast, now: () => NIGHT0 + day * DAY, ...o });
/** The person's own Try again, and the start after it. */
const again = async (data: string, day: number, o: EngineOpts = {}) => ((r) => (settleAgain(data), r))(await tryAgain(data, { ...fast, now: () => NIGHT0 + day * DAY, ...o }));
/** Files there get the age their night would have given them. */
const agedTo = (day: number) => {
  for (const sub of ["m", "p"]) for (const f of ls(sub)) if (statSync(join(root(), sub, f)).mtimeMs > NIGHT0 + 200 * DAY || day < 0) utimesSync(join(root(), sub, f), 0, (NIGHT0 + Math.abs(day) * DAY) / 1000);
};
/** Every backup that is offered comes back; how many. */
async function allComeBack(words: string, pick = folder()): Promise<number> {
  const l = looked(await lookBack(join(dir, "x"), pick, words, fast));
  for (const b of l.backups) {
    const r = await bringBack({ ...fast, dataDir: join(dir, `all${++many}`), at: l.at, passphrase: words, id: b.id });
    expect([r.ok, r.ok && r.missing, b.missing]).toEqual([true, undefined, undefined]);
  }
  return l.backups.length;
}
let many = 0;

test("a list kept here that went bad, or is of before a move, never costs a backup there", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const day of [0, 10, 20, 29, 30]) say(data, `day ${day}`, 3), await nightOf(data, day), agedTo(-day);
  const cache = readdirSync(join(data, "backup-work")).find((f) => f.startsWith("lists-"))!;
  for (const f of readdirSync(join(data, "backup-work", cache))) writeFileSync(join(data, "backup-work", cache, f), "x");
  const before = ls("m");
  expect((await nightOf(data, 31)).ok).toBe(true);
  expect(ls("m")).toHaveLength(before.length + 1);
  await allComeBack(words);
  // Another one with the same key wrote a list anew meanwhile (what was forgotten there): the old one here is no word for what to delete.
  const list = join(root(), "m", ls("m")[0]!);
  const shelf = await new Shelf(openWhere({ root: root() }, undefined), keyFrom(readMaster(data)!)).open();
  const b = shelf.lists.at(-1)!;
  const photo = b.b.files.find((f) => f.path === "media/a.jpg")!;
  const fresh = `p/${"ab".repeat(32)}`;
  writeFileSync(join(root(), fresh), "put by another");
  utimesSync(join(root(), fresh), 0, NIGHT0 / 1000);
  photo.pieces = [fresh];
  photo.sealed = [14];
  await shelf.putList(b.name, b.b);
  expect(statSync(list).size).toBeGreaterThan(100);
  await nightOf(data, 32);
  expect(existsSync(join(root(), fresh))).toBe(true);
});

test("one piece of the Log cut short there is sent again the next night; one changed at its full size, within the days it takes to read all back", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const [{ b }] = (await listsOf(data)) as [{ b: Backup }];
  const [one, two] = [join(root(), b.log.parts[0]!.piece), join(root(), b.log.parts[1]!.piece)];
  writeFileSync(one, "");
  expect(looked(await lookBack(join(dir, "x"), folder(), words, fast)).backups.map((x) => x.missing)).toEqual([b.log.parts[0]!.to]);
  await nightOf(data, 1);
  expect(await allComeBack(words)).toBe(2);
  const was = readFileSync(two);
  const bad = Uint8Array.from(was, (x, i) => (i === 50 ? x ^ 1 : x));
  writeFileSync(two, bad);
  let day = 1;
  while (!readFileSync(two).equals(was) && readFileSync(two).equals(bad)) expect((await nightOf(data, ++day)).ok && day).toBeLessThan(30);
  await allComeBack(words);
});

test("what can't be read here is left out as it last was, said by name, and stops nothing", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  // Saved sign-ins without the key that opens them, and a folder that is closed.
  mkdirSync(join(data, "saved"));
  writeFileSync(join(data, "saved", "vault.enc"), "{}");
  const closed = process.getuid?.() !== 0;
  if (closed) chmodSync(join(data, "media"), 0);
  say(data, "this has to go along");
  const r = await nightOf(data, 1);
  if (closed) chmodSync(join(data, "media"), 0o700);
  expect(r.ok).toBe(true);
  expect(readStatus(data).trouble).toBeUndefined();
  const some = closed ? ["media/", "saved/vault.enc"] : ["saved/vault.enc"];
  expect(flawsOf(readStatus(data), NIGHT0 + DAY)!.skipped!.some.sort()).toEqual(some);
  const l = looked(await lookBack(join(dir, "x"), folder(), words, fast));
  expect(l.backups.map((x) => [x.entries, x.without])).toEqual([[41, 1], [40, undefined]]); // the photos are there from the night before
  const { data: other, r: back1 } = await back("other", folder(), words);
  expect(back1.without).toEqual({ n: 1, some: ["saved/vault.enc"] });
  expect(readFileSync(join(other, "media", "a.jpg"))).toEqual(readFileSync(join(data, "media", "a.jpg")));
  rmSync(join(data, "saved"), { recursive: true });
  await nightOf(data, 2);
  expect(flawsOf(readStatus(data), NIGHT0 + 2 * DAY)).toBeUndefined();
});

test("a photo that is gone here and went bad there: the older backups are without it and say so, and all come back", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const piece = (await listsOf(data))[0]!.b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!;
  rmSync(join(data, "media", "a.jpg"));
  writeFileSync(join(root(), piece), "rot");
  // On a new computer before Ducter here had a chance: everything else comes back.
  expect((await back("early", folder(), words)).r.without).toEqual({ n: 1, some: ["media/a.jpg"] });
  for (const day of [1, 2, 3, 4]) expect((await nightOf(data, day)).ok).toBe(true);
  expect(flawsOf(readStatus(data), NIGHT0 + 4 * DAY)).toEqual({ lost: { n: 1, some: ["media/a.jpg"] } });
  expect(looked(await lookBack(join(dir, "x"), folder(), words, fast)).backups.map((x) => x.without)).toEqual([undefined, undefined, undefined, undefined, 1]);
  await allComeBack(words);
});


test("only what has our own form is ours: anything else there is neither counted nor deleted", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  const theirs = ["p/family.jpg", "p/ab/holiday.jpg", "m/desktop.ini", "m/00000001-abc (conflicted copy)", `p/${"a".repeat(63)}`, "m/00000NaN-4f0c6f824615", "m/99999999-abcdefabcdef"];
  mkdirSync(join(root(), "p/ab"), { recursive: true });
  for (const f of theirs) writeFileSync(join(root(), f), "x"), utimesSync(join(root(), f), 0, 1e9);
  expect(((await nightOf(data, 40)) as { name: string }).name).toMatch(/^m\/00000002-/);
  expect(theirs.filter((f) => !existsSync(join(root(), f)))).toEqual([]);
  expect(readStatus(data).flaws).toBeUndefined();
});

test("a link in our folder is not ours: what it leads to is neither read nor deleted", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  mkdirSync(join(dir, "elsewhere"));
  const target = join(dir, "elsewhere", "b".repeat(64));
  writeFileSync(target, "theirs");
  utimesSync(target, 0, 1e9);
  const { symlinkSync } = await import("node:fs");
  mkdirSync(join(root(), "p", "bb"), { recursive: true });
  symlinkSync(target, join(root(), "p", "bb", "b".repeat(64)));
  expect((await nightOf(data, 40)).ok).toBe(true);
  expect(readFileSync(target, "utf8")).toBe("theirs");
  renameSync(join(root(), "p"), join(dir, "elsewhere", "p"));
  symlinkSync(join(dir, "elsewhere", "p"), join(root(), "p"));
  const all = readdirSync(join(dir, "elsewhere", "p"));
  expect((await nightOf(data, 41)).ok).toBe(false);
  expect(readdirSync(join(dir, "elsewhere", "p"))).toEqual(all);
});

test("started from an older one, what the one it was wrote stays, whatever this one clears of its own", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const day of [0, 1]) say(data, `day ${day}`, 5), await nightOf(data, day), agedTo(-day);
  const [first, newest] = ls("m");
  const { data: other } = await back("other", folder(), words, 1);
  for (let day = 2; day < 180; day += 4) expect((await nightOf(other, day)).ok).toBe(true), agedTo(-day);
  expect(ls("m")).toEqual(expect.arrayContaining([first, newest]));
  expect(ls("m").length).toBeLessThan(20);
  await allComeBack(words);
  for (let day = 184; day < 200; day += 4) await nightOf(other, day), agedTo(-day);
  expect(ls("m")).toEqual(expect.arrayContaining([first, newest]));
}, 20_000);

test("key files that were taken away, emptied or cut short: the next night adds good ones beside them, and until then it is no wrong passphrase", async () => {
  const data = home();
  const words = await passphrase(data, inBucket());
  await run(data);
  const keys = () => [...bucket!.all.keys()].filter((k) => k.startsWith(`${prefix(data)}key-`));
  const spoil: ((k: string) => void)[] = [(k) => bucket!.all.delete(k), (k) => bucket!.all.set(k, { bytes: new Uint8Array(), at: 0 }), (k) => bucket!.all.set(k, { bytes: bucket!.all.get(k)!.bytes.subarray(0, 60), at: 0 })];
  for (const [i, how] of spoil.entries()) {
    const was = keys();
    how(was[0]!);
    expect(await allComeBack(words, inBucket())).toBe(i + 1); // one that opens is enough
    was.slice(1).forEach(how);
    expect(await lookBack(join(dir, "x"), inBucket(), words, fast)).toMatchObject({ ok: false, why: i ? "unreachable" : "damaged" }); // empty is what a drive gives for one it can't fetch
    await run(data);
    expect(await allComeBack(words, inBucket())).toBe(i + 2);
  }
});

test("a listing that is late: no number is used twice, and nothing the hidden backup needs is deleted", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const day of [0, 1, 2]) say(data, `day ${day}`, 9), await nightOf(data, day), agedTo(-day);
  const hidden = ls("m").at(-1)!;
  const was = readFileSync(join(root(), "m", hidden));
  const late: EngineOpts = { over: (s) => ({ ...s, list: async (p) => (await s.list(p)).filter((x) => !x.name.endsWith(hidden)) }) };
  for (const forgets of [false, true]) {
    // Also with nothing left here to say what was there.
    if (forgets) rmSync(join(data, "backup-work"), { recursive: true }), writeFileSync(join(data, "backup-status.json"), "{}");
    const r = await nightOf(data, 12, late);
    expect(r.ok && numberOf(r.name)).toBeGreaterThan(3 + Number(forgets));
    expect(readFileSync(join(root(), "m", hidden))).toEqual(was);
  }
  await allComeBack(words);
});

test("after a power cut, or with an older copy of this folder, it goes on by itself", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const { cpSync } = await import("node:fs");
  cpSync(data, `${data}.older`, { recursive: true });
  say(data, "lost with the power", 9);
  await nightOf(data, 1);
  rmSync(data, { recursive: true });
  renameSync(`${data}.older`, data);
  say(data, "said since", 2);
  const all = ls("m");
  const r = await nightOf(data, 2);
  expect(r.ok && numberOf(r.name)).toBe(3);
  expect(ls("m")).toEqual(expect.arrayContaining(all));
  expect(looked(await lookBack(join(dir, "x"), folder(), words, fast)).backups.map((b) => b.entries)).toEqual([42, 49, 40]);
  await allComeBack(words);
});

test("the bucket it has with a new key: only the key changes", async () => {
  const data = home();
  await passphrase(data, inBucket());
  await run(data);
  writeFileSync(join(data, "backup.json"), JSON.stringify({ ...readConfig(data)!, written: true }));
  const before = { config: readConfig(data), all: bucket!.all };
  const old = bucket!;
  bucket = fakeS3({ page: 9, secret: "another-made-up-secret" });
  for (const [k, v] of old.all) bucket.all.set(k, v);
  old.stop();
  const c = readConfig(data)!;
  (c.on!.where as { bucket: { endpoint: string } }).bucket.endpoint = bucket.url;
  writeFileSync(join(data, "backup.json"), JSON.stringify(c));
  expect(await runBackup(data, fast)).toEqual({ ok: false, why: "key_refused" });
  const b = (inBucket() as { bucket: Record<string, string> }).bucket;
  expect(await setUpBackup(data, { bucket: { ...b, address: bucket.url, secret: "another-made-up-secret" } as never }, fast)).toMatchObject({ ok: true, place: { name: "bk" } });
  expect(readConfig(data)!.lock).toBe(before.config!.lock);
  expect(readStatus(data)).toMatchObject({ last: { name: expect.any(String) } });
  expect(readSaid(data).tell).toBeUndefined();
  expect((await run(data)).name).toStartWith("m/00000002-");
});

for (const [what, rules] of [["Cloudflare R2 says of itself", { r2: true, region: undefined }], ["a bucket that keeps everything for a while asks for", { keeps: true }]] as const)
  test(`two nights, and all of it back, by the rules ${what}`, async () => {
    bucket = fakeS3({ page: 9, ...rules });
    const slow: EngineOpts = { ...fast, store: { timeoutMs: 2000, waitMs: 700 } }; // one write a second to the same name
    const data = home();
    const set = await setUpBackup(data, inBucket(), slow);
    if (!set.ok || !set.passphrase) throw new Error(JSON.stringify(set));
    for (const n of [0, 1]) {
      say(data, `day ${n}`);
      expect(await runBackup(data, { ...slow, now: () => Date.now() + n * DAY })).toMatchObject({ ok: true });
    }
    const look = await lookBack(join(dir, "to"), inBucket(), set.passphrase, slow);
    expect(look).toMatchObject({ ok: true });
    const l = looked(look);
    expect(await bringBack({ ...slow, dataDir: join(dir, "to"), at: l.at, passphrase: set.passphrase, id: l.backups[0]!.id })).toMatchObject({ ok: true });
    expect(events(incomingOf(join(dir, "to")))).toEqual(events(data));
  }, 30_000);

test("two brought to one folder at once: one of them, whole", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (let i = 0; i < 20; i++) writeFileSync(join(data, "media", `f${i}.jpg`), `photo ${i}`);
  await nightOf(data, 0);
  const to = join(dir, "to");
  const l = looked(await lookBack(to, folder(), words, fast));
  const bring = () => bringBack({ ...fast, dataDir: to, at: l.at, passphrase: words, id: l.backups[0]!.id });
  const [one, two] = await Promise.all([bring(), bring()]);
  expect([one.ok, two]).toEqual([true, { ok: false, why: "busy" }]);
  expect(readdirSync(join(incomingOf(to), "media")).sort()).toEqual(readdirSync(join(data, "media")).sort());
  expect(readdirSync(dir).filter((f) => f.endsWith(".lock"))).toEqual([]);
});

test("a full disk here is this computer's, whatever fails first, and no error gets away without a word", async () => {
  const data = home();
  await passphrase(data, folder());
  const full = () => Promise.reject(Object.assign(new Error("no space left on device, write"), { code: "ENOSPC" }));
  expect(await nightOf(data, 0, { step: full })).toEqual({ ok: false, why: "no_space" });
  // Before anything is tried: a file where the folder has to be.
  rmSync(join(data, "backup-work"), { recursive: true });
  writeFileSync(join(data, "backup-work"), "");
  expect(await nightOf(data, 0)).toEqual({ ok: false, why: "failed" });
  expect(readStatus(data).trouble).toMatchObject({ why: "failed", tries: 2 });
});

test("a newer one that can't be read is said when bringing one back", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  say(data, "one more");
  await nightOf(data, 1);
  const newest = join(root(), "m", ls("m").at(-1)!);
  writeFileSync(newest, "rot");
  utimesSync(newest, 0, (NIGHT0 + DAY) / 1000);
  expect(looked(await lookBack(join(dir, "x"), folder(), words, fast))).toMatchObject({ unread: new Date(NIGHT0 + DAY).toISOString(), backups: [{ entries: 40 }] });
});

test("a conversation that a newer Ducter brought further is labelled so, and isn't brought back by this one (D1300)", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  const db = new Database(join(data, "ducter.db"));
  db.exec(`PRAGMA user_version = ${OPENS_SCHEMA + 1}`);
  db.close();
  expect(aboutHome(data, []).schema).toBe(OPENS_SCHEMA + 1);
  await nightOf(data, 0);
  expect(await lookBack(join(dir, "x"), folder(), words, fast)).toMatchObject({ ok: false, why: "newer" });
});

/** Does this passphrase open the place as it is now? */
const opens = async (words: string, pick = folder()) => (await lookBack(join(dir, "nobody"), pick, words, fast)).ok;

test("a new passphrase, wherever it is cut off or its answer lost: the one the person has goes on opening everything", async () => {
  const data = home();
  const had = await passphrase(data, folder());
  confirmLock(data);
  await run(data);
  // Each thing asked of the place on the way: refused before it is done, or done and the answer lost, or killed there.
  let went: Set<boolean> | undefined;
  for (const how of ["refused", "lost", "killed"] as const)
    for (let at = 0; at < 9; at++) {
      let n = 0;
      let stop!: () => void;
      const stopped = new Promise<undefined>((ok) => (stop = () => ok(undefined)));
      const on = async <T>(f: () => Promise<T>): Promise<T> => {
        if (n++ !== at) return f();
        if (how !== "refused") await f();
        return how === "killed" ? (stop(), new Promise<never>(() => {})) : Promise.reject(new StoreError("unreachable", "made up"));
      };
      const over: EngineOpts["over"] = (st) => ({ ...st, get: (x) => on(() => st.get(x)), put: (x, b) => on(() => st.put(x, b)) });
      const r = await Promise.race([newLock(data, { ...fast, over }), stopped]);
      if (how === "killed") rmSync(join(data, "backup-key.lock"), { force: true });
      if (r) (went ??= new Set()).add(r.ok);
      // One file that can't be read, while its copy can, is no reason to refuse.
      if (r?.ok) expect(await opens(r.passphrase)).toBe(true), dropNewLock(data);
      expect(await opens(had)).toBe(true);
      if (how !== "killed") expect(readConfig(data)!.written).toBe(true); // as if nothing had been asked
      await run(data);
      expect(await opens(had)).toBe(true);
    }
  expect(went).toEqual(new Set([true, false]));
  // Made, and not said to be written down: both. Written down: only the new one, from the next night on.
  const r = await newLock(data, fast);
  if (!r.ok) throw new Error(r.why);
  for (const nights of [0, 1]) {
    if (nights) await run(data);
    expect([await opens(had), await opens(r.passphrase), readConfig(data)!.written]).toEqual([true, true, false]);
  }
  expect(readSaid(data).tell).toBeUndefined();
  confirmLock(data);
  expect(readSaid(data).tell).toEqual({ what: "passphrase" });
  await run(data);
  expect([await opens(had), await opens(r.passphrase)]).toEqual([false, true]);
}, 60_000);

test("a night under way, or an older copy of the home, never takes a new passphrase back", async () => {
  const data = home();
  const had = await passphrase(data, folder());
  confirmLock(data);
  await run(data);
  cpSync(data, join(dir, "copy"), { recursive: true, preserveTimestamps: true });
  let steps = 0;
  await run(data, { step: () => void steps++ });
  let words = had;
  const change = async () => {
    const r = await newLock(data, fast);
    if (!r.ok) throw new Error(r.why);
    confirmLock(data);
    words = r.passphrase;
  };
  for (let at = 1; at <= Math.min(steps, 6); at++) {
    let n = 0;
    let changed: Promise<void> | undefined;
    // Another process: where the night has the key file in hand, it waits for it.
    await run(data, { step: async () => void (++n === at && (await Promise.race([(changed = change()), Bun.sleep(200)]))) });
    await changed;
    expect(await opens(words)).toBe(true);
  }
  // The folder as it was before all of them: its night leaves the way in that the person has now.
  rmSync(data, { recursive: true });
  renameSync(join(dir, "copy"), data);
  await run(data);
  expect(await opens(words)).toBe(true);
}, 20_000);

test("links and names: media on a larger disk goes along, any other link is named, and nothing else is left out without a word", async () => {
  const data = home();
  const far = join(dir, "far");
  mkdirSync(far);
  renameSync(join(data, "media"), join(far, "media"));
  symlinkSync(join(far, "media"), join(data, "media"));
  renameSync(join(data, "keys.env"), join(far, "keys.env"));
  symlinkSync(join(far, "keys.env"), join(data, "keys.env"));
  symlinkSync(join(far, "media", "a.jpg"), join(far, "media", "again.jpg"));
  symlinkSync(dir, join(data, "round"));
  const mine = ["apps/diary/2026.log", "apps/diary/door.lock", "apps/diary/half.tmp", "apps/site/.git/HEAD", "apps/site/node_modules/own/index.js"];
  for (const f of [...mine, "apps/shop/package.json", "apps/shop/node_modules/x/index.js"]) mkdirSync(join(data, f, ".."), { recursive: true }), writeFileSync(join(data, f), f);
  const db = new Database(join(data, "apps/diary/notes.db"));
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (x); INSERT INTO t VALUES (7)");
  const words = await passphrase(data, folder());
  await run(data);
  const named = ["media/again.jpg", "round"];
  expect(flawsOf(readStatus(data), Date.now())?.skipped).toEqual({ n: 2, some: named });
  const { data: other } = await back("other", folder(), words);
  // A move takes the same, and says the same.
  const file = join(dir, "one.ducter");
  const w = await writeBundle({ dataDir: data, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false });
  expect(w.ok && w.manifest.without).toEqual(named);
  const moved = await readBundle({ dataDir: join(dir, "moved"), file, passphrase: "made-up-passphrase", machine: "another" });
  expect(moved).toMatchObject({ ok: true, without: { n: 2, some: named } });
  db.close();
  for (const at of [other, incomingOf(join(dir, "moved"))]) {
    for (const f of ["media/a.jpg", "keys.env", "apps/shop/package.json", ...mine]) expect(readFileSync(join(at, f))).toEqual(readFileSync(join(data, f)));
    expect(existsSync(join(at, "apps/shop/node_modules"))).toBe(false); // its package.json brings them back
    const there = new Database(join(at, "apps/diary/notes.db"));
    expect(there.query("SELECT x FROM t").values()).toEqual([[7]]);
    there.close();
  }
  // The larger disk isn't plugged in: what was there stays in the backups as it last was, and that is said.
  renameSync(far, `${far}-away`);
  await run(data);
  expect(flawsOf(readStatus(data), Date.now())?.skipped?.some).toContain("media");
  expect((await listsOf(data))[0]!.b.files.map((f) => f.path)).toContain("media/a.jpg");
}, 20_000);

test("two folders one passphrase opens, one a copy that was put aside: both are offered, each brings its own back, and a folder that is named is the one", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  confirmLock(data);
  await run(data);
  const now = named(data);
  cpSync(root(), join(dir, "disk", "Ducter Backup old copy"), { recursive: true });
  writeFileSync(join(data, "device-name"), "made-up-computer 2");
  say(data, "only here", 3);
  await run(data);
  const l = looked(await lookBack(join(dir, "x"), folder(), words, fast));
  expect([l, ...(l.more ?? [])].map((f) => [f.from, f.at.place.at.split("/").at(-1), f.backups[0]!.entries])).toEqual([["made-up-computer 2", now, 43], ["made-up-computer", "Ducter Backup old copy", 40]]);
  const first = l.more![0]!;
  expect(await bringBack({ ...fast, dataDir: join(dir, "x"), at: first.at, passphrase: words, id: first.backups[0]!.id, machine: "another" })).toMatchObject({ ok: true, events: 40 });
  for (const [name, from] of [["Ducter Backup old copy", "made-up-computer"], [now, "made-up-computer 2"]]) {
    const only = looked(await lookBack(join(dir, "y"), { folder: join(dir, "disk", name!) }, words, fast));
    expect([only.from, only.more]).toEqual([from!, undefined]);
  }
});

test("a name this disk can't hold, or has already, costs that file and nothing else", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  const { name } = await run(data);
  const shelf = await new Shelf(openWhere({ root: root() }, undefined), keyFrom(readMaster(data)!)).open();
  const { b } = shelf.lists[0]!;
  const a = b.files.find((f) => f.path === "media/a.jpg")!;
  // As a disk that tells more names apart gives them: too long here, a file where a folder is, and (on a Mac) one that differs by case.
  const odd = [`media/${"n".repeat(300)}.jpg`, "media/a.jpg/inside.txt", "media/A.jpg"];
  b.files.push(...odd.map((path) => ({ ...a, path })));
  await shelf.putList(name, b);
  const { data: other, r } = await back("other", folder(), words);
  const lost = odd.slice(0, readdirSync(join(other, "media")).includes("A.jpg") ? 2 : 3);
  expect(r).toMatchObject({ without: { n: lost.length, some: lost } });
  expect(readFileSync(join(other, "media", "a.jpg"))).toEqual(readFileSync(join(data, "media", "a.jpg")));
});

test("a sign-in that can't be locked here is left out and said, never left open; a move stops instead", () => {
  for (const backup of [true, false]) {
    const target = join(dir, `new-${backup}`);
    const staging = comingOf(target);
    mkdirSync(join(staging, "saved"), { recursive: true });
    openLog({ path: join(staging, "ducter.db"), persona: "p" }).close();
    writeFileSync(join(staging, "saved", "key"), "not a key"); // as a keychain that says no
    writeFileSync(join(staging, "saved", "vault.enc"), "open words");
    const about = { createdAt: new Date().toISOString(), from: { computer: "a", os: "linux", partner: "P" }, log: { events: 0, last: { seq: 0, hash: "" } }, redo: [] };
    const without: string[] = [];
    const r = finishReceived({ target, staging, about, saved: ["saved/vault.enc"], without, taken: () => false, ...(backup ? { backup } : {}) });
    expect(r.ok).toBe(backup);
    if (!backup) continue;
    expect(without).toEqual(["saved/vault.enc"]);
    expect(leftView(incomingOf(target))).toEqual({ without: { n: 1, some: ["saved/vault.enc"] } });
    expect(existsSync(join(incomingOf(target), "saved", "vault.enc"))).toBe(false);
  }
});

test("a file another one is put in place of while it is read is one of the two, never both", async () => {
  const data = home();
  const path = join(data, "big.json");
  const [one, two] = ["1", "2"].map((x) => Buffer.from(x.repeat(9000)));
  const words = await passphrase(data, folder());
  let night_ = 0;
  // Put in place of it, or written into it, at every moment of the night there is.
  for (const how of ["renamed", "written into"] as const)
    for (let at = 1; at < 40; at += 3) {
      writeFileSync(path, one!);
      let n = 0;
      const step = () => {
        if (++n !== at) return;
        if (how === "renamed") writeFileSync(`${path}.new`, two!), renameSync(`${path}.new`, path);
        else writeFileSync(path, two!);
      };
      expect((await nightOf(data, ++night_, { step })).ok).toBe(true);
      const { b } = (await listsOf(data))[0]!;
      const f = b.files.find((x) => x.path === "big.json")!;
      const shelf = new Shelf(openWhere({ root: root() }, undefined), keyFrom(readMaster(data)!));
      const got = Buffer.concat(await Promise.all(f.pieces.map((p) => readPiece(shelf.store, shelf.key, p))));
      expect([one!, two!].some((x) => x.equals(got))).toBe(true);
    }
  await allComeBack(words);
}, 30_000);

test("other bytes with the same size and time are seen", async () => {
  const data = home();
  await passphrase(data, folder());
  const path = join(data, "media", "a.jpg");
  utimesSync(path, 1000, 1000);
  await run(data);
  writeFileSync(path, Buffer.alloc(5000, 8));
  utimesSync(path, 1000, 1000);
  await run(data);
  const { b } = (await listsOf(data))[0]!;
  const store = openWhere({ root: root() }, undefined);
  expect((await readPiece(store, keyFrom(readMaster(data)!), b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!))[0]).toBe(8);
});

test("a home that can't be listed is a night that failed, not one with nothing in it", async () => {
  if (process.getuid?.() === 0) return;
  const data = home();
  await passphrase(data, folder());
  await run(data);
  chmodSync(data, 0o300);
  const r = await nightOf(data, 40);
  chmodSync(data, 0o700);
  expect(r).toEqual({ ok: false, why: "failed" });
  expect(readStatus(data).trouble).toMatchObject({ why: "failed" });
  expect(ls("m")).toHaveLength(1);
});

test("one that was let in and hasn't started yet is never replaced by another", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await run(data);
  const to = join(dir, "other");
  const l = looked(await lookBack(to, folder(), words, fast));
  const bring = () => bringBack({ ...fast, dataDir: to, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: "another" });
  expect((await bring()).ok).toBe(true);
  arrive(to);
  writeFileSync(join(incomingOf(to), "mine.txt"), "x");
  expect(await bring()).toEqual({ ok: false, why: "not_empty" });
  const file = join(dir, "one.ducter");
  expect((await writeBundle({ dataDir: data, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false })).ok).toBe(true);
  expect(await readBundle({ dataDir: to, file, passphrase: "made-up-passphrase", machine: "another" })).toMatchObject({ ok: false, error: "not_empty" });
  expect([incomingStand(to), existsSync(join(incomingOf(to), "mine.txt"))]).toEqual(["arrived", true]);
});

/** What a change of place writes. */
const files = (at: string) => ["backup.json", "backup.key", "backup-status.json", "backup-said.json", "keys.env"].map((f) => (existsSync(join(at, f)) ? readFileSync(join(at, f), "utf8") : ""));
const NEXT = "backup-next.json";

test("a new place with a key of its own: nothing changes until its passphrase is written down, then the old passphrase and the old key files open nothing there", async () => {
  const data = home();
  const had = await passphrase(data, folder());
  confirmLock(data);
  await run(data);
  const old = root();
  const said = () => files(data).map((x) => x.replace(/,\s*"undone": \[[^\]]*\]/, ""));
  const [was, on] = [said(), readConfig(data)!.on!];
  mkdirSync(join(dir, "disk2"));
  const to: PlacePick = { folder: join(dir, "disk2") };
  // Not there, refused half way, or its answer lost: all is as it was.
  for (let at = 0; at < 4; at++) {
    let n = 0;
    const over: EngineOpts["over"] = (st) => ({ ...st, get: async (x) => (await st.get(x), n++ >= at ? Promise.reject(new StoreError("unreachable")) : st.get(x)), put: async (x, b) => (await st.put(x, b), n++ >= at ? Promise.reject(new StoreError("unreachable")) : undefined) });
    expect(await setUpBackup(data, to, { ...fast, over, fresh: true })).toMatchObject({ ok: false });
    expect([said(), existsSync(join(data, NEXT))]).toEqual([was, false]);
  }
  // Made and proven, and nobody has said that it is written down.
  const first = await setUpBackup(data, to, { ...fast, fresh: true });
  if (!first.ok) throw new Error(first.why);
  expect(readdirSync(join(dir, "disk2"))).toEqual([expect.stringMatching(/^Ducter Backup [a-z]+-[a-z]+-[a-z]+$/)]);
  expect([first.next, said()]).toEqual([true, was]);
  expect(statSync(join(data, NEXT)).mode & 0o777).toBe(0o600);
  const there = (first.place as { at: string }).at;
  say(data, "still to the old place", 2);
  await run(data);
  expect((await listsOf(data))[0]!.b.log.events).toBe(42);
  expect([keyFiles(there).length, existsSync(join(there, "m"))]).toEqual([2, false]);
  expect(await allComeBack(had)).toBe(2);
  // Another one, as the answer got lost. Then it is said.
  const second = await newLock(data, fast);
  if (!second.ok) throw new Error(second.why);
  confirmLock(data);
  expect(readConfig(data)).toMatchObject({ on: { place: { at: there } }, written: true });
  expect([existsSync(join(data, NEXT)), readSaid(data).tell]).toEqual([false, { what: "place", place: "disk2", was: "disk" }]);
  await run(data);
  expect(await opens(second.passphrase, to)).toBe(true);
  for (const x of [had, first.passphrase!]) expect(await opens(x, to)).toBe(false);
  // The old key files put beside the new backups: the old passphrase opens a key that isn't theirs.
  for (const f of keyFiles(old)) cpSync(join(old, f), join(there, f));
  const thief = await lookBack(join(dir, "thief"), to, had, fast);
  expect(thief.ok && thief.backups.length > 0).toBe(false);
  await run(data).catch(() => {});
  // And the old place still opens, with the passphrase it had.
  expect(await opens(had, { folder: (on.where as { root: string }).root })).toBe(true);
});

test("the change to a new key is cut off anywhere: whoever comes next finishes it, and a night under way says nothing of the old place", async () => {
  const data = home();
  await passphrase(data, folder());
  confirmLock(data);
  await run(data);
  mkdirSync(join(dir, "disk2"));
  const r = await setUpBackup(data, { folder: join(dir, "disk2") }, { ...fast, fresh: true });
  if (!r.ok) throw new Error(r.why);
  const before = join(dir, "before");
  cpSync(data, before, { recursive: true });
  confirmLock(data);
  const done = files(data);
  // Said, and then each number of its files already changed.
  for (let n = 0; n <= done.length; n++) {
    const at = join(dir, `cut${n}`);
    cpSync(before, at, { recursive: true });
    writeFileSync(join(at, NEXT), JSON.stringify({ ...JSON.parse(readFileSync(join(at, NEXT), "utf8")), ready: true }));
    for (const f of ["backup-said.json", "backup.key", "keys.env", "backup-status.json", "backup.json"].slice(0, n)) if (existsSync(join(data, f))) writeFileSync(join(at, f), readFileSync(join(data, f)));
    expect(await runBackup(at, { ...fast, now: () => Date.parse("2026-12-02T03:00:00Z") })).toMatchObject({ ok: n === 0 || expect.any(Boolean) });
    expect([readConfig(at)!.on!.place.at, existsSync(join(at, NEXT)), readFileSync(join(at, "backup.key"), "utf8")]).toEqual([r.place.at, false, done[1]!]);
  }
  // Written down in the middle of a night: that night ends without a word, and never puts the new key in the old place.
  rmSync(data, { recursive: true });
  cpSync(before, data, { recursive: true });
  const old = keyFiles();
  let steps = 0;
  say(data, "on");
  const end = await nightOf(data, 70, { step: (s) => void (s.startsWith("put p/") && ++steps === 1 && confirmLock(data)) });
  expect(end).toEqual({ ok: false, quiet: true });
  expect(readStatus(data).last).toBeUndefined();
  expect(keyFiles()).toEqual(old);
});

test("a new key at the same place, in a bucket; and one that is thought better of", async () => {
  const data = home();
  const b = fakeS3();
  const pick: PlacePick = { bucket: { address: b.url, bucket: "bk", id: "made-up-id", secret: "made-up-secret", region: "auto" } };
  try {
    const had = await passphrase(data, pick);
    confirmLock(data);
    await run(data);
    const r = await setUpBackup(data, pick, { ...fast, fresh: true });
    if (!r.ok) throw new Error(r.why);
    // Not after all, and then without a new key: the one there is goes on.
    dropNext(data);
    const folders = () => new Set([...b.all.keys()].map((k) => k.split("/")[0])).size;
    expect(folders()).toBe(2);
    // What isn't its own stays, whatever it is called.
    const its = [...b.all.keys()].find((k) => !k.startsWith(prefix(data)))!.split("/")[0]!;
    const other = `${its}/key-0123abcd-1-0123abcd-1.json`;
    b.all.set(other, b.all.get([...b.all.keys()].find((k) => k.startsWith(`${its}/key-`))!)!);
    expect(await setUpBackup(data, pick, fast)).toEqual({ ok: true, place: { ...r.place, at: expect.stringContaining("/bk/ducter-backup-") } });
    expect([...b.all.keys()].filter((k) => k.startsWith(`${its}/`))).toEqual([`${its}/README.txt`, other]); // whose note that is, beside another's, nobody can tell
    b.all.delete(other), b.all.delete(`${its}/README.txt`);
    expect(folders()).toBe(1);
    const again = await setUpBackup(data, pick, { ...fast, fresh: true });
    if (!again.ok) throw new Error(again.why);
    confirmLock(data);
    expect(readSaid(data).tell).toEqual({ what: "passphrase" });
    await run(data);
    const l = looked(await lookBack(join(dir, "x"), pick, again.passphrase!, fast));
    expect([l.backups.length, l.more]).toEqual([1, undefined]);
    expect(await opens(had, pick)).toBe(true); // what was there before
    expect(await setUpBackup(data, pick, { ...fast, fresh: true })).toMatchObject({ ok: true, next: true });
    stopBackups(data);
    expect(readNext(data)).toBeUndefined();
  } finally {
    b.stop();
  }
});

test("one that is cleared after it was offered isn't called damaged: a night goes on clearing once its backup is safe", async () => {
  const data = home();
  const pick = folder();
  const pass = await passphrase(data, pick);
  const start = runs();
  for (let i = 0; i < 9; i++) say(data, "on"), await runBackup(data, { ...fast, now: () => start + i * DAY }); // until those that stay were read back
  let first = "";
  let there: Looked | undefined;
  let safe = "";
  const again = await runBackup(data, {
    ...fast,
    now: () => start + 9 * DAY,
    step: async (what) => {
      if (there || !what.startsWith("del m/")) return;
      first = what.slice(4);
      safe = readStatus(data).last!.name;
      there = await lookBack(join(dir, "x"), pick, pass, fast);
    },
  });
  expect(again).toMatchObject({ ok: true, name: safe });
  if (!there?.ok) throw new Error("not offered");
  expect(there.backups.map((b) => b.id)).toEqual(expect.arrayContaining([safe, first]));
  expect(await bringBack({ ...fast, dataDir: join(dir, "old"), at: there.at, passphrase: pass, id: first })).toEqual({ ok: false, why: "failed" });
  expect(await bringBack({ ...fast, dataDir: join(dir, "new"), at: there.at, passphrase: pass, id: safe })).toMatchObject({ ok: true });
});

test("back to an earlier place: the passphrase it had opens it until the first backup there, then only the one the person has", async () => {
  const data = home();
  mkdirSync(join(dir, "disk2"));
  const second = { folder: join(dir, "disk2") };
  const old = await passphrase(data, folder());
  await runBackup(data, { ...fast, now: runs });
  expect(await setUpBackup(data, second, { ...fast, now: runs })).toMatchObject({ ok: true });
  const now = await newLock(data, fast);
  if (!now.ok) throw new Error(now.why);
  confirmLock(data);
  const opens = async (words: string) => (await lookBack(join(dir, "x"), folder(), words, fast)).ok;
  expect([await opens(old), await opens(now.passphrase)]).toEqual([true, false]);
  expect(await setUpBackup(data, folder(), { ...fast, now: runs })).toEqual({ ok: true, place: expect.any(Object) } as never);
  expect([await opens(old), await opens(now.passphrase)]).toEqual([true, true]);
  night = 1;
  expect((await runBackup(data, { ...fast, now: runs })).ok).toBe(true);
  expect([await opens(old), await opens(now.passphrase)]).toEqual([false, true]);
});

// ---------- a world that isn't as it should be ----------

test("a stretch of the Log that went bad: the rest comes back, its numbers are held, and it says from when to when; the days after go on whole", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  say(data, "later", 10);
  await nightOf(data, 1);
  const [{ b: newest }, { b: older }] = (await listsOf(data)) as [{ b: Backup }, { b: Backup }];
  const rot = (piece: string) => writeFileSync(join(root(), piece), Buffer.alloc(statSync(join(root(), piece)).size));
  const [first, second] = newest.log.parts as [Backup["log"]["parts"][0], Backup["log"]["parts"][0]];
  rot(second.piece);
  const was = events(data);
  const { data: other, r } = await back("other", folder(), words);
  expect(r.missing).toEqual([{ entries: second.to - second.from + 1, from: was[second.from - 2]![1] as string, to: was[second.to]![1] as string }]);
  expect(readReceived(other)).toBeUndefined(); // let in
  const now = events(other);
  const hole = (i: number) => i >= second.from - 1 && i < second.to;
  expect(now.map((e, i) => (hole(i) ? e[5] : e))).toEqual(was.map((e, i) => (hole(i) ? "missing" : e)));
  const log = openLog({ path: join(other, "ducter.db"), persona: "p" });
  expect(log.search("later").length).toBeGreaterThan(5);
  log.close();
  // Its own nights go on, each says what it lacks, and what is bad there isn't overwritten with the hole.
  const bytes = readFileSync(join(root(), second.piece));
  for (const day of [2, 3]) say(other, "on"), expect((await nightOf(other, day)).ok).toBe(true);
  const days = looked(await lookBack(join(dir, "x"), folder(), words, fast)).backups;
  expect((await bringBack({ ...fast, dataDir: join(dir, "again"), at: looked(await lookBack(join(dir, "x"), folder(), words, fast)).at, passphrase: words, id: days[0]!.id })) as object).toMatchObject({ missing: r.missing });
  expect(days.slice(0, 2).map((x) => x.missing)).toEqual([r.missing![0]!.entries, r.missing![0]!.entries]);
  expect(readFileSync(join(root(), second.piece))).toEqual(bytes);
  // Even the last stretch: what another night has of it is taken from there.
  const last = older.log.parts.at(-1)!;
  rot(last.piece);
  const l = looked(await lookBack(join(dir, "x"), folder(), words, fast));
  const old = await bringBack({ ...fast, dataDir: join(dir, "old"), at: l.at, passphrase: words, id: l.backups.at(-1)!.id });
  expect(old.ok && old.missing?.map((x) => x.entries)).toEqual([second.to - second.from + 1]);
  // The first, and the small tables: the rest is still a Ducter.
  rot(first.piece);
  rot(newest.tables.pieces[0]!);
  const n = l.backups.findIndex((x) => x.id.includes(newest.writer) && x.entries === 50);
  const early = await bringBack({ ...fast, dataDir: join(dir, "early"), at: l.at, passphrase: words, id: l.backups[n]!.id });
  expect(early).toMatchObject({ ok: true, missing: [{ entries: second.to, to: was[second.to]![1] }], without: { n: 1, some: ["ducter.db"] } });
  expect(early.ok && early.missing![0]).not.toHaveProperty("from");
});

test("a store that answers for names it never got, says yes and keeps nothing, or loses the night's own list: no night counts there, and each ends", async () => {
  const data = home();
  await passphrase(data, inBucket());
  await run(data);
  const last = readStatus(data).last;
  const lies: Record<string, FakeS3["lie"]> = {
    "an empty answer to everything": (m, _k, url) => (m === "GET" && !url.searchParams.has("list-type") ? new Response("") : undefined),
    "an empty answer for lists": (m, k) => (m === "GET" && k.includes("/m/") ? new Response("") : undefined),
    "a page for lists": (m, k) => (m === "GET" && k.includes("/m/") ? new Response("<html>Sign in</html>") : undefined),
    "keeps no list": (m, k) => (m === "PUT" && k.includes("/m/") ? (bucket!.all.delete(k), new Response()) : undefined),
    "keeps no piece": (m, k) => (m === "PUT" && k.includes("/p/") ? (bucket!.all.delete(k), new Response()) : undefined),
  };
  for (const [what, lie] of Object.entries(lies)) {
    bucket!.lie = lie;
    say(data, what, 30);
    let alive = 0;
    const r = await runBackup(data, { ...fast, now: () => runs() + DAY, alive: () => void alive++ });
    expect([what, r.ok, alive < 200]).toEqual([what, false, true]);
    expect([readStatus(data).last, Boolean(readStatus(data).trouble)]).toEqual([last, true]);
  }
  bucket!.lie = undefined;
  await run(data);
  expect(readStatus(data).trouble).toBeUndefined();
});

test("a piece that went bad in a bucket whose lock keeps it: the nights go on, with the same bytes under another name", async () => {
  const data = home();
  const words = await passphrase(data, inBucket());
  await run(data);
  const { b } = (await listsOf(data))[0]!;
  const key = prefix(data) + b.log.parts[0]!.piece;
  const bytes = bucket!.all.get(key)!;
  bucket!.all.set(key, { ...bytes, bytes: bytes.bytes.subarray(5) } as typeof bytes);
  // Object lock: nothing but the key files is written over or deleted.
  bucket!.refuse = (m, k) => ((m === "PUT" || m === "DELETE") && !k.includes("/key") && bucket!.all.has(k) ? [409, "ObjectLocked"] : undefined);
  for (let i = 0; i < 5; i++) say(data, "on"), expect(await run(data)).toMatchObject({ ok: true });
  delete bucket!.refuse;
  const { data: other, r } = await back("other", inBucket(), words);
  expect(r).not.toHaveProperty("missing");
  expect(events(other)).toEqual(events(data));
});

test("the same thing asked over and over is no sign of life", async () => {
  let alive = 0;
  const s = openWhere({ root: join(dir, "disk") }, undefined, { alive: () => void alive++ });
  for (let i = 0; i < 100; i++) await s.get("m/x"), await s.list("m/");
  expect(alive).toBeLessThan(30);
  await s.get("m/another");
  expect(alive).toBeGreaterThan(0);
});

test("older backups that vanish are looked for on three days, then said to be gone", async () => {
  const data = home();
  await passphrase(data, folder());
  for (const day of [0, 1, 2, 3]) await nightOf(data, day);
  for (const f of ls("m").slice(0, 2)) rmSync(join(root(), "m", f));
  await nightOf(data, 4);
  const days = [0, 1].map((d) => new Date(NIGHT0 + d * DAY).toISOString());
  expect(flawsOf(readStatus(data), NIGHT0 + 4 * DAY)).toEqual({ again: { backups: days } });
  await nightOf(data, 5);
  for (const day of [6, 7, 20]) {
    await nightOf(data, day);
    expect(flawsOf(readStatus(data), NIGHT0 + day * DAY)).toEqual({ gone: days });
  }
  await nightOf(data, 40);
  expect(flawsOf(readStatus(data), NIGHT0 + 40 * DAY)).toBeUndefined();
});

test("another that holds the folder is let be for a night, not for days", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  const free = sendLock(data, "backup.lock")!;
  expect(await nightOf(data, 1)).toEqual({ ok: false, quiet: true });
  expect(await nightOf(data, 2)).toEqual({ ok: false, why: "failed" });
  expect(readStatus(data).trouble).toMatchObject({ why: "failed" });
  free();
  expect((await nightOf(data, 3)).ok).toBe(true);
});

test("a folder of backups under any name, chosen itself or in the one around it", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const was = named(data);
  mkdirSync(join(dir, "disk", "notes"));
  writeFileSync(join(dir, "disk", "notes", "key-lime.json"), '{"a":1}'); // no key file of ours
  for (const name of ["Ducter Backup (1)", "old laptop"]) {
    renameSync(root(), join(dir, "disk", name));
    for (const pick of [join(dir, "disk", name), join(dir, "disk")]) expect(looked(await lookBack(join(dir, "x"), { folder: pick }, words, fast)).at.where).toEqual({ root: realpathSync(join(dir, "disk", name)) });
    // Chosen again it is this one's own: nothing begins anew beside it.
    expect(await setUpBackup(data, folder(), { ...fast, now: () => NIGHT0 })).toMatchObject({ ok: true, place: { at: realpathSync(join(dir, "disk", name)) } });
    renameSync(join(dir, "disk", name), join(dir, "disk", was));
  }
  expect(readdirSync(join(dir, "disk")).sort()).toEqual([was, "notes"]);
});

test("a passphrase from before a newer one, brought back by a drive, doesn't come to life again", async () => {
  const data = home();
  const one = await passphrase(data, folder());
  confirmLock(data);
  await nightOf(data, 0);
  const was = keyFiles().map((f) => [f, readFileSync(join(root(), f))] as const);
  const two = await newLock(data, fast);
  if (!two.ok) throw new Error(two.why);
  confirmLock(data);
  await nightOf(data, 1);
  for (const [f, x] of was) writeFileSync(join(root(), f), x);
  await nightOf(data, 2);
  expect([await opens(one), await opens(two.passphrase)]).toEqual([false, true]);
});

test("one bundle on two computers: only one of them goes on in the place, and the other says why", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  const file = join(dir, "one.ducter");
  expect((await writeBundle({ dataDir: data, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false })).ok).toBe(true);
  await nightOf(data, 0.5); // the old one, once more before it was put away
  const two = [];
  for (const name of ["one", "two"]) {
    const to = join(dir, name);
    expect(await readBundle({ dataDir: to, file, passphrase: "made-up-passphrase", machine: "another" })).toMatchObject({ ok: true });
    arrive(to, NIGHT0 + 0.6 * DAY);
    settleMove(to);
    say(to, name);
    two.push(to);
  }
  expect(new Set([data, ...two].map((x) => readConfig(x)!.writer)).size).toBe(3);
  expect((await nightOf(two[0]!, 1)).ok).toBe(true);
  expect(await nightOf(two[1]!, 1.1)).toEqual({ ok: false, why: "another" });
  expect((await nightOf(two[0]!, 2)).ok).toBe(true);
});

test("the folder of a home simply copied to another computer: both have one name, and from the next night on only one goes on", async () => {
  const data = home();
  await passphrase(data, folder());
  for (const day of [0, 1, 2]) say(data, `day ${day}`), await nightOf(data, day);
  const copy = join(dir, "copied");
  cpSync(data, copy, { recursive: true });
  const went: string[] = [];
  for (let day = 3; day < 7; day++)
    for (const at of [data, copy]) {
      say(at, `${basename(at)} ${day}`);
      const r = await nightOf(at, day + (at === copy ? 0.1 : 0));
      went.push(r.ok ? basename(at) : (r as { why: string }).why);
    }
  expect(went).toEqual(["home", "copied", "another", "copied", "another", "copied", "another", "copied"]);
  expect(ls("m").length).toBeGreaterThan(7); // and none of the days of the one that stopped went for the other's
});

test("a clock that was a year ahead when it began doesn't let two go on in one place", async () => {
  const data = home();
  const words = await passphrase(data, folder(), { now: () => NIGHT0 + 365 * DAY });
  await nightOf(data, 0);
  const { data: other } = await back("other", folder(), words);
  say(other, "on");
  expect((await nightOf(other, 32)).ok).toBe(true);
  say(data, "awake again");
  expect(await nightOf(data, 33)).toEqual({ ok: false, why: "another" });
  expect((await nightOf(other, 34)).ok).toBe(true);
});

test("most files gone in one night is written down to be said; the backup from before has them", async () => {
  const data = home();
  await passphrase(data, folder());
  for (let i = 0; i < 20; i++) writeFileSync(join(data, "media", `${i}.jpg`), `${i}`);
  await nightOf(data, 0);
  expect(readStatus(data).flaws).toBeUndefined();
  rmSync(join(data, "media"), { recursive: true });
  await nightOf(data, 1);
  expect(readStatus(data).flaws?.away).toMatchObject({ n: 22, at: new Date(NIGHT0 + DAY).toISOString() });
  expect(flawsOf(readStatus(data), NIGHT0 + DAY)).toBeUndefined(); // the partner's to say, once
});

test("another bucket with its own key, cut off at any write: the settings and the key are of the same one", async () => {
  const data = home();
  await passphrase(data, inBucket());
  await run(data);
  confirmLock(data);
  const other = fakeS3({ bucket: "two", id: "made-up-other", secret: "made-up-other-secret" });
  try {
    const r = await setUpBackup(data, { bucket: { address: other.url, bucket: "two", id: "made-up-other", secret: "made-up-other-secret", region: "auto" } }, { ...fast, now: runs });
    expect(r.ok).toBe(true);
    // As it is when a kill came right after the one file that decides.
    const after = Object.fromEntries(["backup.json", "keys.env", "backup-status.json"].map((f) => [f, readFileSync(join(data, f), "utf8")]));
    expect(readKeys(data).DUCTER_BACKUP_KEY_ID).toBe("made-up-other");
    const c = readConfig(data)!;
    const where = c.on!.where;
    const back1 = await setUpBackup(data, inBucket(), { ...fast, now: runs });
    expect(back1.ok).toBe(true);
    writeFileSync(join(data, NEXT), JSON.stringify({ place: c.on!.place, where, mark: c.on!.mark, began: { n: 0, at: 0 }, master: readMaster(data)!.toString("base64"), lock: c.lock, key: { id: "made-up-other", secret: "made-up-other-secret" }, ready: true, as: { config: c, status: JSON.parse(after["backup-status.json"]!), stays: false } }));
    expect((await run(data)).ok).toBe(true);
    expect([readKeys(data).DUCTER_BACKUP_KEY_ID, readConfig(data)!.on!.where, existsSync(join(data, NEXT))]).toEqual(["made-up-other", where, false]);
  } finally {
    other.stop();
  }
});

test("a name that would be a path on Windows is left out there, and the rest arrives", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const l = looked(await lookBack(join(dir, "x"), folder(), words, fast));
  const r = await bringBack({ ...fast, dataDir: join(dir, "x"), at: l.at, passphrase: words, id: l.backups[0]!.id, platform: "win32" });
  expect(r).toMatchObject({ ok: true, without: { n: 1, some: ["media/odd \\ name.txt"] } });
});

test("a name that isn't text is said, never passed over", () => {
  expect([isGarbled("caf\uFFFD.jpg"), isGarbled("café.jpg")]).toEqual([true, false]);
  if (process.platform !== "linux") return; // no other system has such names
  const data = home();
  writeFileSync(Buffer.concat([Buffer.from(join(data, "media") + "/caf"), Buffer.from([0xe9]), Buffer.from(".jpg")]), "x");
  const unread: string[] = [];
  for (const _ of carried(data, { includeBrowser: false, platform: "linux", env: { DUCTER_SAVED_KEY: "file" }, unread: (p) => void unread.push(p) }));
  expect(unread).toEqual(["media/caf\uFFFD.jpg"]);
});

// ---------- one thing there is in trouble, not the place ----------

/** The place, with these names, or all that begin so, that can't be read (as a file with wrong rights, or that is only in the cloud). */
const closed = (...names: string[]): EngineOpts["over"] => (st) => ({ ...st, get: (n) => (names.some((x) => n.startsWith(x)) ? Promise.reject(new StoreError("unreachable", "made up")) : st.get(n)) });
const lookFrom = (words: string, o: EngineOpts = {}, pick = folder()) => lookBack(join(dir, "nobody"), pick, words, { ...fast, ...o }).then(looked);
const bringOne = async (name: string, words: string, id: string, o: EngineOpts = {}, pick = folder()) => {
  const r = await bringBack({ ...fast, ...o, dataDir: join(dir, name), at: (await lookFrom(words, o, pick)).at, passphrase: words, id });
  if (!r.ok) throw new Error(r.why);
  return r;
};

test("one piece that is there and can't be read: every other one is read back and cleared, it is said, and each backup comes back without that one thing", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const photo = (await listsOf(data))[0]!.b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!;
  const over = closed(photo);
  let said = 0;
  for (let day = 1; day < 60; day++) {
    say(data, "on");
    expect((await nightOf(data, day, { over })).ok).toBe(true);
    if (said || !flawsOf(readStatus(data), NIGHT0 + day * DAY)) continue;
    said = day;
    expect(flawsOf(readStatus(data), NIGHT0 + day * DAY)).toEqual({ again: { files: { n: 1, some: ["media/a.jpg"] } } });
    say(data, "on");
    await runBackup(data, { ...fast, over, now: () => NIGHT0 + day * DAY + DAY / 2 });
    const { backups } = await lookFrom(words, { over });
    // Those from before are without the photo and say so; the one after has it, under a name that can be read.
    expect(await bringOne("new", words, backups[0]!.id, { over })).not.toHaveProperty("without");
    for (const b of backups.slice(1)) expect(await bringOne(`back ${b.id.slice(2, 10)}`, words, b.id, { over })).toMatchObject({ without: { n: 1, some: ["media/a.jpg"] } });
  }
  expect([said > 0, said <= 27]).toEqual([true, true]); // READ_DAYS, from when it was last read
  expect(ls("m").length).toBeLessThan(18); // cleared, by the rule
  expect(readStatus(data).flaws).not.toHaveProperty("unread");
  // Nothing at all can be read: that is the place, and no night counts.
  expect(await nightOf(data, 60, { over: (st) => ({ ...st, get: () => Promise.reject(new StoreError("unreachable")) }) })).toEqual({ ok: false, why: "unreachable" });
});

test("every key file is empty before the first backup is there: that first night adds good ones all the same", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const n of ls("").filter((x) => x.startsWith("key-"))) writeFileSync(join(root(), n), "");
  expect(await nightOf(data, 0)).toMatchObject({ ok: true });
  expect(await lookFrom(words)).toMatchObject({ ok: true });
});

test("one key file can't be read: a good one goes beside it, and the nights go on", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const over = closed(keyFiles()[0]!);
  say(data, "on");
  expect((await nightOf(data, 1, { over })).ok).toBe(true);
  expect(keyFiles()).toHaveLength(3);
  expect((await lookFrom(words, { over })).backups).toHaveLength(2);
});

test("no key file can be read back, not one that was just added: no night is good, with its reason, and all goes on once one can", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const day of [0, 1]) {
    const had = keyFiles().length;
    // One that takes them and shows none isn't filled with them.
    expect(await nightOf(data, day, { over: (st) => ({ ...st, get: async (n) => (n.startsWith("key-") ? undefined : st.get(n)) }) })).toMatchObject({ ok: false });
    expect(keyFiles().length - had).toBeLessThanOrEqual(2);
    expect(await nightOf(data, day, { over: closed("key-") })).toEqual({ ok: false, why: "unreachable" });
    expect(readStatus(data).trouble).toMatchObject({ why: "unreachable" });
    say(data, "on");
    expect((await nightOf(data, day + 0.5)).ok).toBe(true);
  }
  expect((await lookFrom(words)).backups).toHaveLength(2);
});

test("after a power cut took entries back, a backup from before it never stands in for one from after it, also when those in between are gone", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const db = join(data, "ducter.db");
  cpSync(db, `${db}.was`);
  say(data, "lost in the power cut", 8);
  await nightOf(data, 1);
  for (const x of ["", "-wal", "-shm"]) rmSync(db + x, { force: true });
  cpSync(`${db}.was`, db);
  rmSync(`${db}.was`);
  say(data, "after it", 3);
  await nightOf(data, 2);
  say(data, "after it", 9);
  await nightOf(data, 3);
  const [last, between] = await listsOf(data);
  rmSync(join(root(), between!.name)); // thinned out
  for (const p of last!.b.log.parts) if (p.to > 44) rmSync(join(root(), p.piece));
  await bringOne("back", words, (await lookFrom(words)).backups[0]!.id);
  const back = new Database(join(existsSync(join(dir, "back", "ducter.db")) ? join(dir, "back") : incomingOf(join(dir, "back")), "ducter.db"));
  expect(back.query("SELECT count(*) AS n FROM events WHERE body LIKE '%lost in the power cut%'").get()).toEqual({ n: 0 });
  back.close();
});

test("trouble first met while the clock ran ahead is said some days after it is right again, not on that day", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  const both: EngineOpts = { over: (st) => ({ ...st, get: (n) => (n.startsWith("p/") ? Promise.reject(new Error("anything at all")) : st.get(n)) }) }; // nothing is read back to the end
  await nightOf(data, 60, both);
  // Right again: before the last one, so nothing is done until the person says that this is the time.
  expect(await nightOf(data, 1, both)).toEqual({ ok: false, why: "clock_here" });
  for (const day of [1, 2, 3, 4]) say(data, "on"), await nightOf(data, day, day === 1 ? { ...both, sure: true } : both);
  expect(flawsOf(readStatus(data), NIGHT0 + 4 * DAY)?.unread).toBe(new Date(NIGHT0 + DAY).toISOString());
});




test("one read fails while bringing back, and the next one of the same thing doesn't: nothing is missing", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const { b } = (await listsOf(data))[0]!;
  for (const piece of [b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!, b.log.parts[0]!.piece]) {
    let failed = 0;
    // It is tried again at once as well, so all of those fail.
    const over: EngineOpts["over"] = (st) => ({ ...st, get: (n) => (n === piece && failed++ < 3 ? Promise.reject(new StoreError("unreachable", "made up")) : st.get(n)) });
    const { data: other, r } = await back(`other${piece.slice(2, 8)}`, folder(), words, 0, { over });
    expect(failed).toBeGreaterThan(3);
    expect([r.missing, r.without]).toEqual([undefined, undefined]);
    expect(events(other)).toEqual(events(data));
  }
});

test("a night that is cut off once its backup is made, before it could forget: the forgetting isn't called finished", async () => {
  const data = home();
  await passphrase(data, folder());
  const log = (f: (l: ReturnType<typeof openLog>) => unknown) => ((l) => (f(l), l.close()))(openLog({ path: join(data, "ducter.db"), persona: "p" }));
  log((l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: "alpha", from: "claude-code", words: "go on with alpha", draft: "alpha", path: "/h/alpha" }], looked: ["claude-code"], look: true } } } as never));
  await nightOf(data, 0);
  log((l) => l.forget!({ home: "/h", folder: "/h/alpha" }));
  // Its list is read once more before it counts; from then on nothing answers.
  let made = false, gone = false;
  const over: EngineOpts["over"] = (st) => {
    const ask = <T>(is: () => Promise<T>): Promise<T> => (gone ? Promise.reject(new StoreError("unreachable", "gone in the middle")) : is());
    return { ...st, put: (n, b) => ask(() => ((made ||= n.startsWith("m/")), st.put(n, b))), get: (n) => ask(() => ((gone = made && n.startsWith("m/")), st.get(n))), list: (p) => ask(() => st.list(p)), del: (n) => ask(() => st.del(n)) };
  };
  expect((await nightOf(data, 1, { over })).ok).toBe(true);
  expect(gone).toBe(true);
  expect(readStatus(data).flaws?.kept).toBe(new Date(NIGHT0 + DAY).toISOString());
  await nightOf(data, 2);
  expect(readStatus(data).flaws?.kept).toBeUndefined();
});

test.if(process.getuid?.() !== 0)("a replaced passphrase's file that can't be read, in a place that is no drive: it stays while it is looked at again, and is said", async () => {
  const data = home();
  await passphrase(data, folder());
  confirmLock(data);
  await nightOf(data, 0);
  const keys = () => readdirSync(root()).filter((n) => n.startsWith("key-")).sort();
  const old = keys();
  const r = await newLock(data, { ...fast, now: () => NIGHT0 + DAY });
  if (!r.ok) throw new Error(r.why);
  for (const n of old) chmodSync(join(root(), n), 0);
  handOver(data), confirmLock(data);
  await settlePlace(data, fast).catch(() => {});
  for (const day of [1, 2, 3, 4, 5]) {
    await nightOf(data, day);
    expect(keys()).toEqual(expect.arrayContaining(old));
    expect(readStatus(data).flaws?.opens).toBeTruthy();
  }
  for (let day = 6; day <= 10; day++) await nightOf(data, day);
  expect(keys().filter((n) => old.includes(n))).toEqual([]);
});

test("nights that can't read back to the end, whatever the reason: it is said after some days, and no longer once one can", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  // Its night's own list is read before anything else, so the place is there; then it stops.
  const over: EngineOpts["over"] = (st) => ({ ...st, get: (n) => (n.startsWith("p/") ? Promise.reject(new StoreError("not_there", "gone in the middle")) : st.get(n)), list: st.list });
  const cut = { over: ((st, w) => ({ ...over!(st, w), get: (n: string) => (n.startsWith("p/") ? Promise.reject(new Error("anything at all")) : st.get(n)) })) as EngineOpts["over"] };
  const said = () => flawsOf(readStatus(data), Date.now())?.unread;
  for (const day of [1, 2, 3, 4]) say(data, "on"), expect((await nightOf(data, day, cut)).ok).toBe(true);
  expect(said()).toBe(new Date(NIGHT0 + DAY).toISOString());
  await nightOf(data, 5);
  expect(said()).toBeUndefined();
});

test("bytes a drive can't read are no damage: nothing is deleted for it, and all is back when it can", async () => {
  // The real folder: one that reads as nothing at all, as a drive's own folder gives for a file it can't fetch.
  const data = home();
  const words = await passphrase(data, folder());
  confirmLock(data);
  writeFileSync(join(data, "media", "old.jpg"), Buffer.alloc(3000, 9));
  for (const day of [0, 1, 2, 3]) await nightOf(data, day);
  const piece = (await listsOf(data))[0]!.b.files.find((f) => f.path === "media/old.jpg")!.pieces[0]!;
  rmSync(join(data, "media", "old.jpg")); // from here on it is only in the place
  const [at, bytes] = [join(root(), piece), readFileSync(join(root(), piece))];
  writeFileSync(at, "");
  const last = ls("m")[3]!; // of its week, so it stays for a month
  for (let day = 4; day < 25; day++) await nightOf(data, day);
  expect(flawsOf(readStatus(data), NIGHT0 + 24 * DAY)).toMatchObject({ again: { files: { some: ["media/old.jpg"] } } });
  expect([existsSync(at), ls("m").includes(last)]).toEqual([true, true]);
  writeFileSync(at, bytes);
  await nightOf(data, 25);
  expect(flawsOf(readStatus(data), NIGHT0 + 25 * DAY)).toBeUndefined();
  const l = await lookFrom(words);
  expect(await bringOne("then", words, l.backups.at(-1)!.id)).not.toHaveProperty("without");
  // Every piece, as when a drive is signed out: the place can't be read, and it is still this Ducter's.
  const all = new Map([...keyFiles(), ...ls("p").map((x) => `p/${x}`), ...ls("m").map((x) => `m/${x}`)].map((n) => [n, readFileSync(join(root(), n))]));
  for (const n of all.keys()) writeFileSync(join(root(), n), "");
  rmSync(join(data, "backup-work"), { recursive: true });
  expect(await nightOf(data, 26)).toEqual({ ok: false, why: "unreachable" });
  expect(await lookBack(join(dir, "nobody"), folder(), words, fast)).toMatchObject({ ok: false, why: "unreachable" });
  for (const [n, x] of all) writeFileSync(join(root(), n), x);
  expect((await nightOf(data, 27)).ok).toBe(true);
});

test("a backup that can't be read is told by its own night, whenever the file was last written", async () => {
  const data = home();
  await passphrase(data, folder());
  for (const day of [0, 1, 2]) say(data, "on"), await nightOf(data, day);
  const [, name] = ls("m");
  const at = (await listsOf(data)).find((x) => x.name === `m/${name}`)!.b.at;
  writeFileSync(join(root(), "m", name!), "");
  utimesSync(join(root(), "m", name!), new Date(NIGHT0 + 2 * DAY), new Date(NIGHT0 + 2 * DAY));
  const work = join(data, "backup-work"); // what was kept of it here
  for (const d of readdirSync(work).filter((x) => x.startsWith("lists-"))) rmSync(join(work, d), { recursive: true });
  await nightOf(data, 3);
  expect(flawsOf(readStatus(data), NIGHT0 + 3 * DAY)).toEqual({ again: { backups: [at] } });
});

test("small tables of an older backup that can't be read are said, as a file is", async () => {
  const data = home();
  await passphrase(data, folder());
  for (const day of [0, 1, 2, 3]) say(data, "on"), await nightOf(data, day);
  const piece = (await listsOf(data))[0]!.b.tables.pieces[0]!; // of its week, so it stays for a month
  const seen = join(data, "backup-work", readdirSync(join(data, "backup-work")).find((x) => x.startsWith("read-"))!);
  const was = JSON.parse(readFileSync(seen, "utf8")) as { read: Record<string, number> };
  writeFileSync(seen, JSON.stringify({ ...was, read: { ...was.read, [piece]: -(NIGHT0 + 3 * DAY) } })); // sent that night, and its turn to be read hasn't come yet
  const db = new Database(join(data, "ducter.db"));
  db.exec("CREATE TABLE made_up (x); INSERT INTO made_up VALUES (1)"); // the next ones have other tables
  db.close();
  for (let day = 4; day < 25; day++) say(data, "on"), await nightOf(data, day, { over: closed(piece) }); // read back within these
  expect(flawsOf(readStatus(data), NIGHT0 + 24 * DAY)).toMatchObject({ again: { files: { n: 1, some: ["ducter.db"] } } });
});

test("a home that came back with a hole: each backup of it says what it lacks, those that have it stay, and Try again fills it from there", async () => {
  const data = home();
  say(data, "more", 60);
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const was = events(data);
  const part = (await listsOf(data))[0]!.b.log.parts[1]!;
  const [at, bytes] = [join(root(), part.piece), readFileSync(join(root(), part.piece))];
  writeFileSync(at, "");
  const { data: other, r } = await back("other", folder(), words);
  const n = part.to - part.from + 1;
  expect(r.missing).toMatchObject([{ entries: n }]);
  const first = ls("m")[0]!;
  for (let day = 1; day < 20; day++) say(other, "on"), expect((await nightOf(other, day)).ok).toBe(true);
  let { backups } = await lookFrom(words);
  expect(backups.map((x) => x.missing)).toEqual(backups.map(() => n));
  expect((await bringOne("again", words, backups[0]!.id)).missing).toMatchObject([{ entries: n }]);
  expect(ls("m")).toContain(first);
  // It can be read again.
  writeFileSync(at, bytes);
  await nightOf(other, 20);
  expect(leftView(other).missing).toHaveLength(1); // no night does it
  expect(await again(other, 20)).toEqual({ ok: true, files: 0, entries: n });
  expect(events(other).slice(0, was.length)).toEqual(was);
  const log = openLog({ path: join(other, "ducter.db"), persona: "p" });
  const first_ = openLog({ path: join(data, "ducter.db"), persona: "p" });
  expect(log.search("more", { limit: 500 }).map((x) => x.seq).sort()).toEqual(first_.search("more", { limit: 500 }).map((x) => x.seq).sort()); // found again, too
  [log, first_].forEach((x) => x.close());
  await nightOf(other, 21);
  ({ backups } = await lookFrom(words));
  expect(backups[0]).not.toHaveProperty("missing");
  expect(await bringOne("whole", words, backups[0]!.id)).not.toHaveProperty("missing");
  // One from before that, whose own stretch is gone now, takes the whole one's: it lacks nothing any more, and that is what is offered.
  const holed = (await listsOf(other)).find((x) => x.b.log.holes)!;
  rmSync(join(root(), holed.b.log.parts.find((p) => p.from === part.from)!.piece));
  expect((await lookFrom(words)).backups.find((x) => x.id === holed.name)).not.toHaveProperty("missing");
  expect(await bringOne("by another", words, holed.name)).not.toHaveProperty("missing");
});





test("a backup that ends right where the hole does proves nothing, and doesn't keep the hole from being filled by one that goes on", async () => {
  const data = home();
  say(data, "more", 30);
  const words = await passphrase(data, folder());
  let day = 0;
  const newest = async () => (await listsOf(data))[0]!.b;
  for (await nightOf(data, day); !(await newest()).log.parts.at(-1)!.full; await nightOf(data, ++day)) say(data, "one");
  const part = (await newest()).log.parts.at(-1)!; // full, and the last there is
  say(data, "after", 3);
  await nightOf(data, ++day);
  const was = events(data);
  // Nor in what it was on the nights before.
  const pieces = [...new Set((await listsOf(data)).flatMap(({ b }) => b.log.parts.filter((p) => p.from === part.from).map((p) => join(root(), p.piece))))].map((at) => [at, readFileSync(at)] as const);
  for (const [at] of pieces) writeFileSync(at, "");
  const { data: other, r } = await back("other", folder(), words);
  expect(r.missing).toMatchObject([{ entries: part.to - part.from + 1 }]);
  for (let i = 0; i < 3; i++) say(other, "on"), expect((await nightOf(other, ++day)).ok).toBe(true);
  for (const [at, bytes] of pieces) writeFileSync(at, bytes);
  await again(other, ++day);
  expect(events(other).slice(0, was.length)).toEqual(was);
});

test("another Log that has other words under the same numbers never fills a hole", async () => {
  const data = home();
  say(data, "more", 60);
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const all = (await listsOf(data))[0]!.b.log.parts;
  const part = all[1]!;
  writeFileSync(join(root(), part.piece), "");
  const { data: other } = await back("other", folder(), words);
  await nightOf(other, 1);
  // The same numbers, said by another copy of this home that went its own way before them.
  const db = new Database(join(data, "ducter.db"));
  for (const t of ["events", "events_fts", "events_bg"]) db.query(`DELETE FROM ${t} WHERE ${t === "events" ? "seq" : "rowid"} >= ?`).run(part.from);
  db.close();
  say(data, "elsewhere", 100);
  const b = (await runBackup(data, { ...fast, now: () => NIGHT0 + 2 * DAY })) as object;
  expect(b).toMatchObject({ ok: false, why: "another" }); // it goes nowhere near it; its list is put there by a drive
  const spare = join(dir, "spare");
  mkdirSync(spare);
  await setUpBackup(data, { folder: spare }, { ...fast, now: () => NIGHT0 + 2 * DAY });
  await nightOf(data, 2);
  cpSync(join(spare, named(data), "m"), join(root(), "m"), { recursive: true });
  cpSync(join(spare, named(data), "p"), join(root(), "p"), { recursive: true });
  await nightOf(other, 3);
  expect(events(other).filter((x) => x[5] === "missing").length).toBe(part.to - part.from + 1);
});

test("an old computer that wakes doesn't let a passphrase in again that was taken out where Ducter goes on", async () => {
  const data = home();
  const leaked = await passphrase(data, folder());
  confirmLock(data);
  await nightOf(data, 0);
  const { data: other } = await back("other", folder(), leaked);
  say(other, "from here on");
  await nightOf(other, 1);
  const r = await newLock(other, { ...fast, now: () => NIGHT0 + DAY });
  if (!r.ok) throw new Error(r.why);
  confirmLock(other);
  await nightOf(other, 2);
  expect([await opens(leaked), await opens(r.passphrase)]).toEqual([false, true]);
  say(data, "awake");
  expect(await nightOf(data, 3)).toEqual({ ok: false, why: "another" });
  expect(await newLock(data, { ...fast, now: () => NIGHT0 + 3 * DAY })).toMatchObject({ ok: false, why: "another" });
  expect([await opens(leaked), await opens(r.passphrase)]).toEqual([false, true]);
});

test("a linked folder that leads to the disk with the backups: they don't back themselves up", async () => {
  const data = home();
  writeFileSync(join(dir, "disk", "holiday.jpg"), "a photo beside them");
  symlinkSync(join(dir, "disk"), join(data, "photos"));
  await passphrase(data, folder());
  for (const day of [0, 1, 2]) say(data, "on"), await nightOf(data, day);
  const { b } = (await listsOf(data))[0]!;
  expect(b.files.map((f) => f.path).filter((p) => p.startsWith("photos/"))).toEqual(["photos/holiday.jpg"]);
  expect(b.skipped).toBeUndefined();
  // Nor does a move take them along.
  const before = carriedBytes(data, false);
  writeFileSync(join(root(), "p", "more"), Buffer.alloc(500_000));
  expect(carriedBytes(data, false)).toBe(before);
  const file = join(dir, "one.ducter");
  const w = await writeBundle({ dataDir: data, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false });
  expect(w.ok).toBe(true);
  expect(statSync(file).size).toBeLessThan(300_000);
});

test("saved sign-ins are never on the disk open while a backup comes back", async () => {
  const data = home();
  const secret = "made-up-words-0000";
  const vault = (at: string) => openSaved({ dataDir: at, persona: "p", platform: "linux" });
  vault(data).put({ kind: "detail", values: { name: secret } });
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const to = join(dir, "to");
  const open = () => (existsSync(comingOf(to)) ? readdirSync(comingOf(to), { recursive: true, withFileTypes: true }) : []).some((f) => f.isFile() && readFileSync(join(f.parentPath, f.name)).includes(secret));
  let [asked, seen] = [0, 0];
  const l = await lookFrom(words);
  const r = await bringBack({ ...fast, step: () => void (asked++, (seen += Number(open()))), said: () => void (seen += Number(open())), dataDir: to, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: "another" });
  expect([r.ok, asked > 5, seen]).toEqual([true, true, 0]);
  arrive(to, NIGHT0);
  settleMove(to);
  expect(readFileSync(join(to, "saved", "p.enc")).includes(secret)).toBe(false);
  expect(vault(to).secret("me.name")).toBe(secret);
});

test("more than a thousand things that can't be read are counted right", async () => {
  if (process.getuid?.() === 0) return;
  const data = home();
  mkdirSync(join(data, "many"));
  for (let i = 0; i < 1200; i++) symlinkSync("nowhere", join(data, "many", `l${i}`));
  await passphrase(data, folder());
  await nightOf(data, 0);
  expect(flawsOf(readStatus(data), NIGHT0)?.skipped?.n).toBe(1200);
});

test("files that couldn't be read when it came back: the home's own record says so, moves take it along, and Try again brings them; the small tables, with no earlier ones there, are said to be lost", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const { b } = (await listsOf(data))[0]!;
  const photo = b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!;
  const over = closed(photo, b.tables.pieces[0]!);
  const { data: other } = await back("other", folder(), words, 0, { over });
  const left = { without: { n: 2, some: ["media/a.jpg", "ducter.db"] } };
  const now = NIGHT0 + 2 * DAY;
  expect(leftView(other, undefined, now)).toEqual(left);
  await nightOf(other, 1, { over });
  expect(leftHere(other, now)).toMatchObject(left);
  // Each backup made without them says so, whoever comes back from it; and a move has the record with it.
  expect((await lookFrom(words, { over })).backups[0]).toMatchObject({ without: 2 });
  const file = join(dir, "one.ducter");
  expect((await writeBundle({ dataDir: other, out: file, passphrase: "made-up-passphrase", from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false })).ok).toBe(true);
  expect((await readBundle({ dataDir: join(dir, "moved"), file, passphrase: "made-up-passphrase", machine: "another" })).ok).toBe(true);
  expect(leftView(incomingOf(join(dir, "moved")), undefined, now)).toEqual(left);
  say(other, "on");
  await again(other, 2);
  expect(leftView(other, undefined, now)).toEqual({ without: { n: 1, some: ["ducter.db"] } });
  expect(readFileSync(join(other, "media", "a.jpg"))).toEqual(readFileSync(join(data, "media", "a.jpg")));
  await nightOf(other, 3);
  expect((await lookFrom(words)).backups[0]).toMatchObject({ without: 1 }); // the tables of this home are not all it had
});

test("two versions of one file are missing: the later one gets its own place and the other the folder for that, whichever can be had first", async () => {
  const data = home();
  const F = join("media", "a.jpg");
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const old = readFileSync(join(data, F));
  const piece = (b: Backup) => b.files.find((f) => f.path === F)!.pieces[0]!;
  const first = piece((await listsOf(data))[0]!.b);
  // It comes back without it, the person makes another, and that one is backed up.
  const { data: other } = await back("other", folder(), words, 0, { over: closed(first) });
  writeFileSync(join(other, "device-name"), "made-up-computer");
  writeFileSync(join(other, F), "made again");
  await nightOf(other, 1, { over: closed(first) });
  const second = piece((await listsOf(other))[0]!.b);
  // And comes back once more, now without either. Whichever can be had first, the later one gets the place of its own.
  const [old_, new_] = [`From the backup/${F}`, "made again"];
  for (const [name, over] of [["third", closed(second)], ["fourth", undefined]] as const) {
    const { data: d } = await back(name, folder(), words, 0, { over: closed(first, second) });
    await again(d, 2, over ? { over } : {});
    if (over) {
      expect([existsSync(join(d, F)), readFileSync(join(d, old_)).equals(old), leftView(d).without]).toEqual([false, true, { n: 1, some: [F] }]);
      await again(d, 3);
    }
    expect([readFileSync(join(d, F), "utf8"), readFileSync(join(d, old_)).equals(old)]).toEqual([new_, true]);
    expect(leftView(d)).toEqual({ came: { n: 1, some: [{ path: old_, at: new Date(NIGHT0).toISOString() }] } });
  }
});

test("the small tables are lost there: those of the newest backup before it stand in, and that is said with their date", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const more = openLog({ path: join(data, "ducter.db"), persona: "p" });
  for (let i = 0; i < 40; i++) more.sessionLinks!.put({ taskId: `more${i}`, device: "d1", key: `k${i}`, n: i });
  more.close();
  await nightOf(data, 1);
  const [{ b }, { b: old }] = (await listsOf(data)) as [{ b: Backup }, { b: Backup }];
  const { data: other, r } = await back("other", folder(), words, 0, { over: closed(...b.tables.pieces.filter((x) => ![old.tables, ...b.files].some((f) => f.pieces.includes(x)))) });
  expect(r).toMatchObject({ older: { n: 1, some: [{ path: "ducter.db", at: new Date(NIGHT0).toISOString() }] } });
  // And the offer said just that before: not that a file is missing.
  const its = b.tables.pieces.filter((x) => !old.tables.pieces.includes(x));
  for (const x of its) rmSync(join((readConfig(data)!.on!.where as { root: string }).root, x));
  const l = await lookBack(join(dir, "nobody"), folder(), words, fast);
  expect(l.ok && [l.backups[0]!.without, l.backups[0]!.older]).toEqual([undefined, 1]);
  const log = openLog({ path: join(other, "ducter.db"), persona: "p" });
  expect(log.sessionLinks!.get("t1")).toMatchObject({ device: "d1", n: 7 });
  log.close();
});

test.if(process.getuid?.() !== 0)("a database here that can't be read, at the top or deep in a folder: the night goes on, it is named, and it comes once it can be", async () => {
  const data = home();
  await passphrase(data, folder());
  mkdirSync(join(data, "evidence", "t1"), { recursive: true });
  const all = ["evidence/t1/x.db", "other.db"];
  for (const x of ["x.db", "x.db-wal"]) writeFileSync(join(data, "evidence", "t1", x), "no database");
  for (const x of all) chmodSync(join(data, x), 0);
  await nightOf(data, 0);
  expect(readStatus(data).flaws?.skipped).toEqual({ n: 2, some: all });
  for (const x of all) chmodSync(join(data, x), 0o600);
  rmSync(join(data, "evidence", "t1"), { recursive: true });
  await nightOf(data, 1);
  expect(readStatus(data).flaws?.skipped).toBeUndefined();
});

test("one backup, opened into a folder: its files and what was said, never its sign-ins; it is no home, the place is as it was, and one that lies there already isn't touched", async () => {
  const data = home();
  openSaved({ dataDir: data, persona: "p", platform: "linux" }).put({ kind: "detail", values: { name: "made-up-words-0000" } });
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  rmSync(join(data, "media", "a.jpg"));
  await nightOf(data, 1);
  const there = () => (readdirSync(root(), { recursive: true }) as string[]).sort().map((x) => [x, statSync(join(root(), x)).mtimeMs]);
  // Not what SQLite keeps beside the Log: the set-up's own handle on it is let go whenever it is collected, and takes both along.
  const files = () => (readdirSync(data, { recursive: true }) as string[]).filter((x) => !/^ducter\.db-(wal|shm)$/.test(x)).sort();
  const [before, mine] = [there(), files()];
  mkdirSync(join(dir, "person"));
  const o = { ...fast, places: { home: join(dir, "person"), mounts: "" } };
  const days = await daysHere(data, o);
  if (!days.ok) throw new Error(days.why);
  expect(days.backups.map((x) => x.at)).toEqual([1, 0].map((d) => new Date(NIGHT0 + d * DAY).toISOString()));
  // One that was killed half way, and one that is at it.
  const half = [Bun.spawnSync(["true"]).pid, process.pid].map((pid) => `.Ducter backup 2026-12-01 03.12.${pid}.0123abcd`);
  for (const x of half) mkdirSync(join(dir, "person", x, "Files"), { recursive: true });
  const one = await openBackup(data, { ...o, id: days.backups[1]!.id });
  expect(half.map((x) => existsSync(join(dir, "person", x)))).toEqual([false, true]);
  rmSync(join(dir, "person", half[1]!), { recursive: true });
  if (one.ok) expect(one.at).toEndWith(`Ducter backup ${new Date(NIGHT0).toLocaleString("sv-SE").slice(0, 16).replace(":", ".")}`);
  const again = await openBackup(data, { ...o, id: days.backups[1]!.id, lang: "zh" });
  if (!one.ok || !again.ok) throw new Error(JSON.stringify([one, again]));
  expect([one.at === again.at, one.at.startsWith(join(dir, "person"))]).toEqual([false, true]);
  expect(readFileSync(join(one.at, "Files", "media", "a.jpg"))).toEqual(Buffer.alloc(5000, 7));
  expect(readFileSync(join(one.at, "Conversation.txt"), "utf8")).toContain("the blue door 39");
  expect(readdirSync(again.at).sort()).toEqual(["Files", "Log.sqlite", "对话.txt"]);
  expect([existsSync(join(one.at, "Files", "saved")), one.without, one.shut]).toEqual([false, undefined, { n: 6, some: ["device-name", "empty.json", "keys.env", "other.db", "persona.json"] }]);
  expect(existsSync(join(one.at, "Files", "keys.env"))).toBe(false);
  expect(statSync(one.at).mode & 0o77).toBe(0);
  expect([there(), files()]).toEqual([before, mine]);
  // Also from another computer, with the passphrase, and there it makes no home either.
  const l = await lookFrom(words);
  const far = await openBackup(join(dir, "nobody"), { ...o, id: l.backups[0]!.id, from: { at: l.at, passphrase: words } });
  expect([far.ok, existsSync(join(dir, "nobody")), there()]).toEqual([true, false, before]);
  expect(readdirSync(join(dir, "person")).filter((x) => x.startsWith("."))).toEqual([]);
});

test("newer backups that weren't to be seen when it came back: said once they are, with the one it came from; those it knew of aren't", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  for (const day of [0, 1, 2, 3]) say(data, "on"), await nightOf(data, day);
  const late = ls("m").at(-1)!;
  renameSync(join(root(), "m", late), join(dir, late));
  const other = join(dir, "other");
  const l = await lookFrom(words);
  expect(await bringBack({ ...fast, now: () => NIGHT0 + 3.5 * DAY, dataDir: other, at: l.at, passphrase: words, id: l.backups[1]!.id, machine: "another" })).toMatchObject({ ok: true });
  arrive(other, NIGHT0 + 3.5 * DAY);
  settleMove(other);
  await nightOf(other, 4);
  expect(flawsOf(readStatus(other), NIGHT0 + 4 * DAY)).toBeUndefined();
  renameSync(join(dir, late), join(root(), "m", late));
  await nightOf(other, 5);
  expect(flawsOf(readStatus(other), NIGHT0 + 5 * DAY)).toEqual({ newer: { at: new Date(NIGHT0 + 3 * DAY).toISOString(), of: l.backups[1]!.at } });
  // Stopped and begun again there: it is still so.
  stopBackups(other);
  expect(await setUpBackup(other, folder(), { ...fast, now: () => NIGHT0 + 5.5 * DAY })).toMatchObject({ ok: true });
  await nightOf(other, 6);
  expect(flawsOf(readStatus(other), NIGHT0 + 6 * DAY)).toEqual({ newer: { at: new Date(NIGHT0 + 3 * DAY).toISOString(), of: l.backups[1]!.at } });
  // Some days in another place, which has nothing to say about it, and back.
  mkdirSync(join(dir, "two"));
  for (const [day, at] of [[7, "two"], [9, "disk"]] as const) {
    expect(await setUpBackup(other, { folder: join(dir, at) }, { ...fast, now: () => NIGHT0 + (day - 0.5) * DAY })).toMatchObject({ ok: true });
    await nightOf(other, day);
    expect(Boolean(flawsOf(readStatus(other), NIGHT0 + day * DAY)?.newer)).toBe(at === "disk");
  }
  await nightOf(other, 40);
  expect(flawsOf(readStatus(other), NIGHT0 + 40 * DAY)).toBeUndefined();
});

test("somebody copied the folder before there was a backup in it, and renamed the one that has them: that one goes on", async () => {
  const data = home();
  await passphrase(data, folder());
  const at = named(data);
  cpSync(join(dir, "disk", at), join(dir, "copy"), { recursive: true });
  await nightOf(data, 0);
  // A disk lists them in an order of its own: each name has them once.
  for (const name of ["one", "two", "three"]) {
    renameSync(join(dir, "disk"), join(dir, "was"));
    mkdirSync(join(dir, "disk"));
    for (const x of ["one", "two", "three"]) cpSync(x === name ? join(dir, "was", at) : join(dir, "copy"), join(dir, "disk", x), { recursive: true });
    expect(await setUpBackup(data, folder(), { ...fast, now: () => NIGHT0 + DAY })).toMatchObject({ ok: true });
    expect(readConfig(data)!.on!.where).toEqual({ root: realpathSync(join(dir, "disk", name)) });
    rmSync(join(dir, "disk"), { recursive: true });
    renameSync(join(dir, "was"), join(dir, "disk"));
  }
});

test("another computer goes on in the place, and beside it lies an empty copy of its folder: that is said, and nothing begins in the copy", async () => {
  const data = home();
  const words = await passphrase(data, folder());
  const at = named(data);
  cpSync(join(dir, "disk", at), join(dir, "disk", "old backups"), { recursive: true });
  await nightOf(data, 0);
  const { data: other } = await back("other", folder(), words);
  say(other, "from here on it is this one");
  await nightOf(other, 1);
  say(data, "still here");
  const was = readConfig(data);
  expect(await setUpBackup(data, folder(), { ...fast, now: () => NIGHT0 + 2 * DAY })).toMatchObject({ ok: false, why: "another" });
  expect(readConfig(data)).toEqual(was);
});

test("another disk of the same name: not plugged in until it is chosen, and then each has a memory of its own", async () => {
  const data = home();
  await passphrase(data, folder());
  await nightOf(data, 0);
  const swap = (to: string, from: string) => (renameSync(join(dir, "disk"), join(dir, to)), renameSync(join(dir, from), join(dir, "disk")));
  // One that has a folder of this Ducter's, from another time, and that it never used.
  cpSync(join(dir, "disk"), join(dir, "two"), { recursive: true });
  const [mark] = readdirSync(join(dir, "two", named(data))).filter((n) => n.startsWith("place-"));
  renameSync(join(dir, "two", named(data), mark!), join(dir, "two", named(data), "place-0123456789ab"));
  swap("one", "two");
  expect(await nightOf(data, 1)).toEqual({ ok: false, why: "not_there" });
  expect(await setUpBackup(data, folder(), { ...fast, now: () => NIGHT0 + DAY })).toMatchObject({ ok: true });
  for (const [day, to, from] of [[2, "two", "one"], [3, "", ""], [4, "", ""], [5, "one", "two"], [6, "two", "one"]] as const) {
    say(data, "on");
    expect((await nightOf(data, day)).ok).toBe(true);
    expect(flawsOf(readStatus(data), NIGHT0 + day * DAY)).toBeUndefined();
    if (to) swap(to, from);
  }
});

test("a key that may not delete: backups go on, it says once that the bucket only grows, and that ends when it may", async () => {
  const data = home();
  await passphrase(data, inBucket());
  bucket!.refuse = (method) => (method === "DELETE" ? [403, "AccessDenied"] : undefined);
  for (let day = 0; day < 12; day++) say(data, `day ${day}`), expect((await nightOf(data, day)).ok).toBe(true);
  const since = flawsOf(readStatus(data), NIGHT0 + 12 * DAY)!.grows!;
  expect(Date.parse(since)).toBeLessThan(NIGHT0 + 12 * DAY);
  await nightOf(data, 12);
  expect(flawsOf(readStatus(data), NIGHT0 + 13 * DAY)).toEqual({ grows: since });
  bucket!.refuse = undefined;
  for (let day = 13; day < 16; day++) say(data, `day ${day}`), await nightOf(data, day);
  expect(flawsOf(readStatus(data), NIGHT0 + 16 * DAY)).toBeUndefined();
});

test("a picture that is missing is called what the person knows it by, and its name is in no file of ours", async () => {
  const data = home();
  const [named, bare, tasks, lost] = ["1", "2", "3", "4"].map((x) => x.repeat(64)) as [string, string, string, string];
  const log = openLog({ path: join(data, "ducter.db"), persona: "p" });
  const met = (stream: string, media: object[]) => log.append({ stream, origin: "user", kind: "user_msg", body: { text: "看", media } } as never) as { ts: string };
  met("channel", [{ id: named, type: "image/jpeg", name: "厨房的新架子.jpg" }]);
  met("channel", [{ id: bare, type: "image/png" }]);
  met("task:t1", [{ id: tasks, thumb: { id: "5".repeat(64) } }]);
  log.close();
  const files = [`media/${named}.jpg`, `media/${bare}.png`, `media/${tasks}.mp4`, `media/${lost}.jpg`, `media/${named}.json`];
  for (const f of files) writeFileSync(join(data, f), f);
  const words = await passphrase(data, folder());
  await nightOf(data, 0);
  const of = (await listsOf(data))[0]!.b.files;
  for (const f of files) writeFileSync(join(root(), of.find((x) => x.path === f)!.pieces[0]!), "rot"), rmSync(join(data, f));
  const known = { [files[0]!]: { kind: "picture", at: expect.any(String), name: "厨房的新架子.jpg" }, [files[1]!]: { kind: "picture", at: expect.any(String) }, [files[2]!]: { kind: "video", at: expect.any(String), task: true }, [files[3]!]: { kind: "picture" }, [files[4]!]: { kind: "about", at: expect.any(String), name: "厨房的新架子.jpg" } };
  const { data: other } = await back("other", folder(), words);
  expect(leftView(other)!.without!.known).toEqual(known as never);
  mkdirSync(join(dir, "opened"));
  const o = await openBackup(data, { ...fast, id: (await daysHere(data, fast) as { backups: { id: string }[] }).backups[0]!.id, in: join(dir, "opened") });
  expect((o as { without?: { known?: object } }).without?.known).toEqual(known as never);
  for (const day of [1, 2, 3, 4]) await nightOf(data, day);
  expect(flawsOf(readStatus(data), NIGHT0 + 4 * DAY, data)!.lost!.known).toEqual(known as never);
  // It would outlive what the person has forgotten.
  for (const at of [data, other]) for (const f of readdirSync(at)) if (f.endsWith(".json")) expect([f, readFileSync(join(at, f), "utf8").includes("厨房")]).toEqual([f, false]);
});
