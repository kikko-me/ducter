// D1212 (design/backup.md "Forgetting"): what the person has forgotten leaves every backup, however often, in whatever order,
// and nothing that is put back brings it back. Real first words, real homes in a folder and a bucket of our own.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { bringBack, lookBack, openBackup, tryAgain } from "../src/backup-back.ts";
import { type EngineOpts, flawsOf, forgetHere, openWhere, readConfig, readMaster, readStatus, runBackup, setUpBackup } from "../src/backup-home.ts";
import { keyFrom } from "../src/backup-keys.ts";
import { DamagedError, readPiece, Shelf } from "../src/backup-pieces.ts";
import { forgetFirstWordsIn } from "../src/first-words.ts";
import { leftView, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { arrive, settleMove } from "../src/move-state.ts";
import { fakeS3, type FakeS3 } from "./fake-s3.ts";

const DAY = 86_400_000;
const NIGHT0 = Date.UTC(2026, 10, 1, 2);
const FIRST = 11;
const KEY = { id: "made-up-id", secret: "made-up-secret" };
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "" }, store: { timeoutMs: 2000, tries: 2, waitMs: 5 } };
let dir: string;
let bucket: FakeS3 | undefined;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-forget-"));
  mkdirSync(join(dir, "disk"));
});
afterEach(() => {
  bucket?.stop();
  bucket = undefined;
  rmSync(dir, { recursive: true, force: true });
});
const log = <T>(data: string, f: (l: ReturnType<typeof openLog>) => T): T => {
  const l = openLog({ path: join(data, "ducter.db"), persona: "p" });
  try {
    return f(l);
  } finally {
    l.close();
  }
};
const say = (data: string, text: string, n = 1) => log(data, (l) => { for (let i = 0; i < n; i++) l.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `${text} ${i}` } } as never); });
const start = (n: string) => ({ id: n, from: "claude-code", words: `go on with ${n}`, draft: `go on with ${n}`, path: `/h/${n}` });
/** A Ducter whose eleventh entry tells of three folders, and a digest from before digests left that out. */
function home(name = "home", digest = false): string {
  const data = join(dir, name);
  mkdirSync(data, { recursive: true });
  say(data, "hello", FIRST - 1);
  log(data, (l) => {
    l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: ["alpha", "beta", "gamma"].map(start), looked: ["claude-code"], look: true } } } as never);
    if (digest) l.spine.freeze({ id: "S0001", kind: "segment", fromSeq: 1, toSeq: 20, body: { v: 1, narrative: "offered alpha beta gamma" } } as never);
    if (digest) l.spine.freeze({ id: "S0002", kind: "segment", fromSeq: 1, toSeq: 20, body: { v: 1, narrative: "new", clean: true } } as never);
  });
  say(data, "on", 40);
  return data;
}
const bodyOf = (data: string) => log(data, (l) => l.read({ fromSeq: FIRST, limit: 1 })[0]!.body as never as { text: string; first: { starts: { id: string }[]; forgot?: true } });
const ids = (data: string) => bodyOf(data).first.starts.map((s) => s.id);
/** As ws.ts does. `folder` absent: all. */
const forget = (data: string, folder?: string) => log(data, (l) => l.forget!({ home: "/h", ...(folder ? { folder: `/h/${folder}` } : {}) }));
const digests = (data: string) => log(data, (l) => l.spine.list().map((x) => x.id));
const folder = (): PlacePick => ({ folder: join(dir, "disk") });
const setUp = async (data: string, pick = folder()) => {
  const r = await setUpBackup(data, pick, { ...fast, now: () => NIGHT0 - DAY });
  if (!r.ok) throw new Error(r.why);
  return r.passphrase!;
};
const nightOf = async (data: string, day: number, o: EngineOpts = {}) => {
  const r = await runBackup(data, { ...fast, now: () => NIGHT0 + day * DAY, ...o });
  if (!r.ok) throw new Error("why" in r ? r.why : "quiet");
};
const store = (data: string) => openWhere(readConfig(data)!.on!.where, KEY, fast);
const root = (data: string) => (readConfig(data)!.on!.where as { root: string }).root;
/** Everything there that opens with this home's key and has one of the words in it. */
async function holds(data: string, word: string): Promise<string[]> {
  const sh = await new Shelf(store(data), keyFrom(readMaster(data)!)).open();
  const out: string[] = [];
  for (const x of sh.pieces.keys()) if ((await readPiece(sh.store, sh.key, x).catch((e) => (e instanceof DamagedError ? "" : Promise.reject(e)))).includes(word)) out.push(x);
  return out;
}
async function back(name: string, words: string, at = 0, pick = folder(), day = 50, o: EngineOpts = {}) {
  const l = await lookBack(join(dir, "nobody"), pick, words, { ...fast, ...o });
  if (!l.ok) throw new Error(l.why);
  const data = join(dir, name);
  const r = await bringBack({ ...fast, ...o, now: () => NIGHT0 + day * DAY, dataDir: data, at: l.at, passphrase: words, id: l.backups.at(at)!.id, machine: "another" });
  if (!r.ok) throw new Error(r.why);
  arrive(data, NIGHT0 + day * DAY);
  settleMove(data);
  return { data, r, l };
}

/** The person's own Try again, and the start after it. */
async function again(data: string, day: number, o: EngineOpts = {}) {
  const r = await tryAgain(data, { ...fast, now: () => NIGHT0 + day * DAY, ...o });
  settleAgain(data);
  return r;
}
const forgetAgain = (data: string) => forgetHere(data, (all) => log(data, (l) => l.forget!({ again: all })));

test("one folder left out, then another, then all of it, on different days: each leaves every backup, and an old one comes back without", async () => {
  const data = home();
  const words = await setUp(data);
  for (const day of [0, 1]) say(data, "more"), await nightOf(data, day);
  expect(await holds(data, "alpha")).toHaveLength(1); // in one object, however many backups there are
  forget(data, "alpha");
  await nightOf(data, 2);
  expect([await holds(data, "alpha"), (await holds(data, "beta")).length]).toEqual([[], 1]);
  expect(ids((await back("first", words, -1)).data)).toEqual(["beta", "gamma"]);
  forget(data, "beta");
  await nightOf(data, 3);
  await nightOf(data, 4);
  expect([await holds(data, "beta"), (await holds(data, "gamma")).length]).toEqual([[], 1]);
  forget(data);
  say(data, "more");
  await nightOf(data, 5);
  expect(await holds(data, "gamma")).toEqual([]);
  expect(flawsOf(readStatus(data), NIGHT0 + 5 * DAY)).toBeUndefined();
  const { data: old, r } = await back("old", words, -1);
  expect(bodyOf(old)).toEqual(bodyOf(data));
  expect(r).toMatchObject({ whole: true });
});

test("only what is marked when it is written is forgotten: nothing else in the Log changes", () => {
  const data = home();
  const all = () => log(data, (l) => l.read({ limit: 99 })).filter((e) => e.seq !== FIRST);
  const before = all();
  forget(data);
  expect([all(), ids(data)]).toEqual([before, []]);
});

test("an older copy of the home, put back: what was forgotten more often is what counts, here too", async () => {
  const data = home("home", true);
  await setUp(data);
  await nightOf(data, 0);
  cpSync(data, join(dir, "copy"), { recursive: true });
  for (const [day, x] of [[1, "alpha"], [2, "beta"]] as const) forget(data, x), await nightOf(data, day);
  rmSync(data, { recursive: true });
  renameSync(join(dir, "copy"), data);
  await nightOf(data, 3);
  // A night writes nothing here. It is said, by its days and never the words, and one word of the person's does it.
  expect([ids(data), digests(data)]).toEqual([["alpha", "beta", "gamma"], ["S0001", "S0002"]]);
  expect([await holds(data, "alpha"), await holds(data, "beta")]).toEqual([[], []]);
  expect(flawsOf(readStatus(data), NIGHT0 + 3 * DAY)).toEqual({ here: { n: 2, days: [expect.stringMatching(/^\d{4}-\d\d-\d\d$/)] } });
  expect(JSON.stringify(readStatus(data))).not.toContain("alpha");
  forgetAgain(data);
  expect([ids(data), digests(data), flawsOf(readStatus(data), NIGHT0 + 3 * DAY)]).toEqual([["gamma"], ["S0002"], undefined]);
  await nightOf(data, 4);
  expect([(await holds(data, "gamma")).length, flawsOf(readStatus(data), NIGHT0 + 4 * DAY)]).toEqual([1, undefined]);
});

test("forgotten twice, and come back from a backup between the two while the newer ones are out of sight: then they show", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  forget(data, "alpha");
  await nightOf(data, 1);
  cpSync(root(data), join(dir, "then"), { recursive: true });
  forget(data);
  for (const day of [2, 3]) say(data, "x"), await nightOf(data, day);
  renameSync(root(data), join(dir, "now"));
  cpSync(join(dir, "then"), root(data), { recursive: true });
  const { data: other } = await back("other", words);
  expect(ids(other)).toEqual(["beta", "gamma"]);
  cpSync(join(dir, "now"), root(data), { recursive: true }); // the drive has fetched the rest
  await nightOf(other, 51);
  forgetAgain(other);
  expect(ids(other)).toEqual([]);
  expect(await holds(other, "beta")).toEqual([]);
});

test("forgotten by a Ducter that didn't write that down, before its first backup: nothing was there, and nothing is missing", async () => {
  const late = home("late");
  const next = JSON.stringify({ ...bodyOf(late), ...forgetFirstWordsIn(bodyOf(late), { home: "/h", folder: "/h/alpha" })! });
  const d2 = new Database(join(late, "ducter.db"));
  d2.query("UPDATE events SET body = ? WHERE seq = ?").run(next, FIRST);
  d2.close();
  mkdirSync(join(dir, "two"));
  const w2 = await setUp(late, { folder: join(dir, "two") });
  await nightOf(late, 0);
  expect((await back("late2", w2, 0, { folder: join(dir, "two") })).r).toMatchObject({ whole: true });
});

test("a digest from before that tells of it goes at home and from every backup; one that never could stays", async () => {
  const data = home("home", true);
  const words = await setUp(data);
  for (const day of [0, 1]) say(data, "x"), await nightOf(data, day);
  expect(await holds(data, "offered alpha")).toHaveLength(1);
  expect(log((await back("before", words, -1)).data, (l) => l.spine.list().map((x) => (x.body as { narrative: string }).narrative))).toEqual(["offered alpha beta gamma", "new"]);
  forget(data, "gamma");
  expect(digests(data)).toEqual(["S0002"]);
  await nightOf(data, 2);
  expect(await holds(data, "offered alpha")).toEqual([]);
  const { data: old, r } = await back("old", words, -1);
  expect([digests(old), r]).toMatchObject([["S0002"], { whole: true }]);
});

test("an older copy goes its own way and forgets an entry whose number is something else in the backups from before: that counts for those too, whatever number they have", async () => {
  const data = join(dir, "home");
  mkdirSync(data);
  say(data, "hello", FIRST - 1);
  const words = await setUp(data);
  cpSync(data, join(dir, "copy"), { recursive: true });
  const first = (l: ReturnType<typeof openLog>, n: string) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [start(n)], looked: ["claude-code"], look: true } } } as never);
  say(data, "not one that can be forgotten");
  log(data, (l) => {
    first(l, "delta"); // the twelfth
    l.spine.freeze({ id: "S0001", kind: "segment", fromSeq: FIRST, toSeq: FIRST + 1, body: { v: 1, narrative: "offered delta" } } as never);
  });
  await nightOf(data, 0);
  rmSync(data, { recursive: true });
  renameSync(join(dir, "copy"), data);
  log(data, (l) => first(l, "alpha")); // the eleventh
  await nightOf(data, 1);
  forget(data);
  // That night the list that names it is out of sight: then it says itself what it is of.
  const lists = join(root(data), "m");
  const its = readdirSync(lists).sort()[0]!;
  renameSync(join(lists, its), join(dir, "list"));
  await nightOf(data, 2);
  renameSync(join(dir, "list"), join(lists, its));
  await nightOf(data, 3);
  expect([await holds(data, "alpha"), await holds(data, "delta")]).toEqual([[], []]);
  const { data: before, r } = await back("before", words, -1);
  expect([digests(before), r]).toMatchObject([[], { whole: true }]);
});

test("small tables taken from a backup of another way of the home: no digest of a conversation this Log never had comes along", async () => {
  const data = join(dir, "home");
  mkdirSync(data);
  say(data, "hello there, somebody", 60); // more than one piece
  const freeze = (id: string, from: number, to: number) => log(data, (l) => l.spine.freeze({ id, kind: "segment", fromSeq: from, toSeq: to, body: { v: 1, narrative: id, clean: true } } as never));
  freeze("S0001", 1, 5);
  const words = await setUp(data);
  await nightOf(data, 0);
  cpSync(data, join(dir, "copy"), { recursive: true });
  say(data, "one way", 5);
  freeze("S0002", 61, 65);
  await nightOf(data, 1);
  rmSync(data, { recursive: true });
  renameSync(join(dir, "copy"), data);
  say(data, "the other way, with more in it", 9);
  await nightOf(data, 2);
  const lists = (await new Shelf(store(data), keyFrom(readMaster(data)!)).open()).lists.map((x) => x.b);
  expect(lists).toHaveLength(3);
  const its = lists[0]!.tables.pieces.filter((x) => !lists[1]!.tables.pieces.includes(x));
  for (const x of its) rmSync(join(root(data), x));
  const { data: other, r } = await back("other", words);
  expect(r).toMatchObject({ older: { n: 1, some: [{ path: "ducter.db", at: lists[1]!.at }] } });
  expect(digests(other)).toEqual(["S0001"]);
});

test("a place that keeps everything for a while: whoever comes back meanwhile hasn't the words, it is said, and they go when they can", async () => {
  bucket = fakeS3({ page: 9 });
  const pick: PlacePick = { bucket: { address: bucket.url, bucket: "bk", ...KEY, region: "auto" } };
  const data = home("home", true);
  const words = await setUp(data, pick);
  for (const day of [0, 1]) say(data, "x"), await nightOf(data, day);
  bucket.refuse = (m, k) => ((m === "PUT" || m === "DELETE") && bucket!.all.has(k) ? [409, "ObjectLocked"] : undefined);
  forget(data);
  for (const day of [2, 3, 4, 5, 6, 7]) await nightOf(data, day);
  expect(await holds(data, "alpha")).not.toEqual([]);
  expect(flawsOf(readStatus(data), NIGHT0 + 7 * DAY)?.kept).toBeString();
  const { data: old } = await back("old", words, -1, pick);
  expect([ids(old), digests(old)]).toEqual([[], ["S0002"]]);
  bucket.refuse = undefined;
  await nightOf(data, 8);
  expect([await holds(data, "alpha"), flawsOf(readStatus(data), NIGHT0 + 8 * DAY)?.kept]).toEqual([[], undefined]);
});

test("the last words go bad there, or can't be read: from here they are put again; with this computer gone older ones stand in, after what was forgotten", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  const [before] = await holds(data, "alpha");
  const had = readFileSync(join(root(data), before!));
  forget(data, "alpha");
  await nightOf(data, 1);
  const [now] = await holds(data, "beta");
  const good = readFileSync(join(root(data), now!));
  writeFileSync(join(root(data), now!), "not what was sealed");
  writeFileSync(join(root(data), before!), had); // a drive that brings back what was deleted
  const { data: other } = await back("other", words);
  expect(ids(other)).toEqual(["beta", "gamma"]); // from the older ones, after what the place says was forgotten
  // Nothing under its name: missing, said, and back once it shows.
  rmSync(join(root(data), before!));
  rmSync(join(root(data), now!));
  const { data: third, r } = await back("third", words);
  expect(r).toMatchObject({ missing: [{ entries: 1 }] });
  writeFileSync(join(root(data), now!), good);
  await nightOf(third, 51);
  expect(leftView(third).missing).toHaveLength(1); // a night doesn't look for it
  expect(await again(third, 51)).toEqual({ ok: true, files: 0, entries: 1 });
  expect([ids(third), leftView(third)]).toEqual([["beta", "gamma"], { whole: true }]);
});

test("two computers forgot equally often and not the same: neither brings back what the other forgot", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  const { data: other } = await back("other", words, 0, folder(), 1);
  cpSync(data, join(dir, "copy"), { recursive: true });
  forget(data, "alpha");
  await nightOf(data, 0.5);
  forget(other, "beta");
  await nightOf(other, 2);
  forgetAgain(other);
  expect(ids(other)).toEqual(["gamma"]);
  expect([await holds(other, "alpha"), await holds(other, "beta"), (await holds(other, "gamma")).length]).toEqual([[], [], 1]);
});

test("nor when one forgot more often than the other", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  const { data: other } = await back("other", words, 0, folder(), 1);
  forget(data, "alpha");
  await nightOf(data, 0.5);
  forget(other, "beta");
  forget(other, "gamma");
  await nightOf(other, 2);
  forgetAgain(other);
  expect(ids(other)).toEqual([]);
  expect([await holds(other, "alpha"), await holds(other, "beta"), await holds(other, "gamma")]).toEqual([[], [], []]);
});

test("the small tables are lost, with the list in them: the place itself says it was forgotten", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  forget(data, "alpha");
  await nightOf(data, 1);
  const sh = await new Shelf(store(data), keyFrom(readMaster(data)!)).open();
  for (const { b } of sh.lists) for (const p of b.tables.pieces) rmSync(join(root(data), p), { force: true });
  const { data: other } = await back("other", words, -1);
  expect(ids(other)).toEqual(["beta", "gamma"]);
  const db = new Database(join(other, "ducter.db"));
  expect(db.query("SELECT COUNT(*) FROM forgets").values()).toEqual([[1]]);
  db.close();
});

// Over a second: every request of a night is a moment at which the person can say it.
test("at whatever moment of a night it is said: that night, whole or killed there, never puts it back for good", async () => {
  for (let at = 1; ; at++) {
    rmSync(join(dir, "disk"), { recursive: true });
    mkdirSync(join(dir, "disk"));
    const data = home(`at${at}`, true);
    const words = await setUp(data);
    await nightOf(data, 0);
    say(data, "x");
    let n = 0;
    let said = false;
    await nightOf(data, 1, { step: () => void (++n === at && ((said = true), forget(data, "alpha"))) }).catch((e) => Promise.reject(e));
    if (!said) break;
    expect(ids(data)).toEqual(["beta", "gamma"]);
    await nightOf(data, 2);
    expect(await holds(data, "alpha")).toEqual([]);
    if (at % 7 === 0) expect(ids((await back(`back${at}`, words, -1)).data)).toEqual(["beta", "gamma"]);
  }
}, 60_000);

test("come back from an earlier backup, then all of it forgotten: what the other way of this home said after that day goes as well, from every backup and from one opened to look into", async () => {
  const data = join(dir, "home");
  mkdirSync(data);
  say(data, "hello", 10);
  const words = await setUp(data);
  await nightOf(data, 0);
  log(data, (l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "You worked on alpha", first: { starts: [start("alpha")], looked: ["claude-code"], look: true } } } as never));
  say(data, "on", 5);
  for (const day of [1, 2]) await nightOf(data, day);
  const { data: other } = await back("other", words, -1, folder(), 3);
  expect(await holds(other, "alpha")).toHaveLength(1);
  forget(other);
  say(other, "x");
  await nightOf(other, 4);
  expect([await holds(other, "alpha"), flawsOf(readStatus(other), NIGHT0 + 4 * DAY)]).toEqual([[], undefined]);
  // The backups of that way are still there, and whole but for that.
  const l = await lookBack(join(dir, "nobody"), folder(), words, fast);
  const of = l.ok ? l.backups.find((b) => b.at === new Date(NIGHT0 + 2 * DAY).toISOString())! : undefined;
  expect(of?.missing).toBeUndefined();
  mkdirSync(join(dir, "me"));
  const o = await openBackup(other, { ...fast, id: of!.id, in: join(dir, "me") });
  if (!o.ok) throw new Error(o.why);
  expect(o.missing).toBeUndefined();
  for (const x of ["Conversation.txt", "Log.sqlite"]) expect(readFileSync(join(o.at, x)).includes("alpha")).toBe(false);
});

test("an entry that couldn't come back, and all of it is forgotten meanwhile: once its words can be had it comes without them, and they go there too", async () => {
  const data = home();
  const words = await setUp(data);
  for (const day of [0, 1]) say(data, "x"), await nightOf(data, day);
  const f = join(root(data), "f");
  renameSync(f, join(dir, "away"));
  const { data: other, r } = await back("other", words, 0, folder(), 3);
  expect(r).toMatchObject({ missing: [{ entries: 1 }] });
  forget(other);
  await nightOf(other, 4);
  cpSync(join(dir, "away"), f, { recursive: true });
  await nightOf(other, 5);
  await again(other, 5);
  await nightOf(other, 6);
  expect([bodyOf(other).first.starts, leftView(other)]).toEqual([[], { whole: true }]);
  expect([await holds(other, "alpha"), flawsOf(readStatus(other), NIGHT0 + 6 * DAY)]).toEqual([[], undefined]);
});

test("what was forgotten can't be read there: whoever comes back gets nothing of before that it might be about, and it is said; lost for good, nothing of before is taken from there any more", async () => {
  const data = home("home", true);
  const words = await setUp(data);
  await nightOf(data, 0);
  cpSync(root(data), join(dir, "then"), { recursive: true });
  forget(data, "alpha");
  await nightOf(data, 1);
  const at = join(root(data), "f", "0".repeat(32));
  // As when the words weren't gone there yet, and what says that they should be went bad.
  cpSync(join(dir, "then", "f"), join(root(data), "f"), { recursive: true });
  const [name] = readdirSync(at);
  writeFileSync(join(at, name!), "damaged");
  // The offer counts it too, before anybody chooses.
  const l = await lookBack(join(dir, "nobody"), folder(), words, fast);
  expect(l.ok && l.backups.map((b) => b.missing)).toEqual([1, 1]);
  const { data: other, r } = await back("other", words, -1, folder(), 3);
  expect(r).toMatchObject({ missing: [{ entries: 1 }] });
  await nightOf(other, 4);
  expect([bodyOf(other).first, flawsOf(readStatus(other), NIGHT0 + 4 * DAY)?.kept !== undefined || readStatus(other).flaws?.kept !== undefined]).toEqual([undefined as never, true]);
  for (let day = 5; day < 12; day++) await nightOf(other, day);
  await again(other, 11);
  await nightOf(other, 12);
  expect([ids(other), digests(other), await holds(other, "alpha"), leftView(other)]).toEqual([[], ["S0002"], [], { whole: true }]);
  expect(flawsOf(readStatus(other), NIGHT0 + 13 * DAY)?.kept).toBeUndefined();
});

test("a place says nothing of what was forgotten but that something was: no folder's name, also not to whoever has the key", async () => {
  const data = home();
  await setUp(data);
  forget(data, "alpha");
  await nightOf(data, 0);
  expect([await holds(data, "alpha"), log(data, (l) => l.read({ limit: 99 })).length > 40]).toEqual([[], true]);
  const db = readFileSync(join(data, "ducter.db"));
  expect(db.includes("/h/alpha")).toBe(false);
});

test("all of it forgotten while the clock is behind: the digest made just after the last such entry goes from the backups too", async () => {
  const data = home();
  await Bun.sleep(5); // it is a little younger than what it tells of
  log(data, (l) => l.spine.freeze({ id: "S0001", kind: "segment", fromSeq: 1, toSeq: 20, body: { v: 1, narrative: "offered alpha" } } as never));
  await setUp(data);
  await nightOf(data, 90);
  expect(await holds(data, "offered alpha")).toHaveLength(1);
  const l = openLog({ path: join(data, "ducter.db"), persona: "p", clock: { now: () => Date.UTC(2023, 0, 1) } as never });
  l.forget!({ home: "/h" });
  l.close();
  for (const day of [91, 92]) await nightOf(data, day);
  expect([digests(data), await holds(data, "alpha")]).toEqual([[], []]);
});

test("an older copy put back hears in a night of what was forgotten: what is said while that night runs, or after it, isn't of before", async () => {
  const offer = (data: string, n: string) => log(data, (l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "", first: { starts: [start(n)], looked: ["claude-code"], look: true } } } as never));
  const T = Date.now();
  const data = home();
  const at = (now: () => number) => ({ ...fast, now });
  expect((await setUpBackup(data, folder(), at(() => T - 5 * DAY))).ok).toBe(true);
  expect((await runBackup(data, at(() => T - 4 * DAY))).ok).toBe(true);
  cpSync(data, join(dir, "copy"), { recursive: true });
  forget(data);
  expect((await runBackup(data, at(() => T - 3 * DAY))).ok).toBe(true);
  rmSync(data, { recursive: true });
  renameSync(join(dir, "copy"), data);
  await Bun.sleep(5);
  let begun = 0;
  const r = await runBackup(data, at(() => {
    const now = Date.now();
    if (begun++) return now;
    Bun.sleepSync(3);
    offer(data, "delta");
    Bun.sleepSync(3);
    return now;
  }));
  expect(r.ok).toBe(true);
  forgetAgain(data);
  const said = log(data, (l) => l.read({ limit: 99 }).filter((e) => e.kind === "ai_msg").map((e) => (e.body as unknown as { first: { starts: { id: string }[] } }).first.starts.map((s) => s.id)));
  expect([r.ok, said]).toEqual([true, [[], ["delta"]]]);
});

test("the new words arrive wrong at their full size: the older good ones stay until the new ones were read back", async () => {
  const data = home();
  const words = await setUp(data);
  await nightOf(data, 0);
  forget(data, "alpha");
  const bad: NonNullable<EngineOpts["over"]> = (s) => ({ ...s, put: (n, b) => s.put(n, n.startsWith("f/") && !n.startsWith("f/000000") ? Buffer.from(b).map((x, i) => (i === 40 ? x ^ 1 : x)) : b) });
  await nightOf(data, 1, { over: bad });
  expect(leftView((await back("other", words, 0, folder(), 2)).data).missing).toBeUndefined();
  expect(ids((await back("another", words, 0, folder(), 2)).data)).toEqual(["beta", "gamma"]);
  for (const day of [2, 3]) await nightOf(data, day); // read, found wrong and made again; then the older ones go
  expect(await holds(data, "go on with alpha")).toEqual([]);
  expect(ids((await back("third", words, 0, folder(), 4)).data)).toEqual(["beta", "gamma"]);
});
