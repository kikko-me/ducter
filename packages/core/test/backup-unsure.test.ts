// D1212 (design/backup.md): what is there and can't be told is never taken for something that is known. One file of the home nobody
// has said anything about, a name this disk can't have, a name a place gives and then has nothing of, a clock that jumped, a
// record that can't be read: each time it stays shut, waits, or is said. Found by the ninth outside check. The slow ones are many nights.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bringBack, lookBack, openBackup, tryAgain } from "../src/backup-back.ts";
import { type EngineOpts, flawsOf, openWhere, readConfig, readMaster, readStatus, runBackup, setUpBackup } from "../src/backup-home.ts";
import { keyFrom, makeLock, newMaster, settleWays } from "../src/backup-keys.ts";
import { type Backup, clockOf, newSeen, openList, type PieceStore, readPiece, seal, Shelf } from "../src/backup-pieces.ts";
import { leftView, readLeft, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { arrive, settleMove } from "../src/move-state.ts";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 5, 1, 2);
const NOTES = `f/${"0".repeat(32)}/`;
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "" } };
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "unsure-"));
  mkdirSync(join(dir, "disk"));
  mkdirSync(join(dir, "me"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
function at<T>(data: string, now: number, f: (l: ReturnType<typeof openLog>) => T): T {
  let t = now;
  const l = openLog({ path: join(data, "ducter.db"), persona: "p", clock: { now: () => (t += 5) } as never });
  try {
    return f(l);
  } finally {
    l.close();
  }
}
const say = (d: string, now: number, n = 5) => at(d, now, (l) => { for (let i = 0; i < n; i++) l.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `w ${i}` } } as never); });
const start = (n: string) => ({ id: n, from: "claude-code", words: `go on with ${n}`, draft: `go on with ${n}`, path: `/h/${n.split("-")[0]}` });
const tell = (d: string, now: number, ...ids: string[]) => at(d, now, (l) => (l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "", first: { starts: ids.map(start), looked: ["claude-code"], look: true } } } as never) as { seq: number }).seq);
const ids = (d: string, seq: number) => at(d, T0, (l) => (l.read({ fromSeq: seq, limit: 1 })[0]?.body as { first?: { starts: { id: string }[] } } | undefined)?.first?.starts.map((s) => s.id) ?? []);
const put = (d: string, path: string, bytes = path) => (mkdirSync(dirname(join(d, path)), { recursive: true }), writeFileSync(join(d, path), bytes));
const home = () => ((d) => (mkdirSync(d), say(d, T0), d))(join(dir, "home"));
const setUp = async (d: string) => ((r) => (r.ok ? r.passphrase! : Promise.reject(new Error(r.why))))(await setUpBackup(d, { folder: join(dir, "disk") }, { ...fast, now: () => T0 }));
const night = async (d: string, day: number, o: Parameters<typeof runBackup>[1] = {}) => ((r) => (r.ok ? r : Promise.reject(new Error(JSON.stringify(r)))))(await runBackup(d, { ...fast, now: () => T0 + day * DAY, ...o }));
const root = (d: string) => (readConfig(d)!.on!.where as { root: string }).root;
async function back(name: string, words: string, now: number, o: EngineOpts & { nth?: number } = {}) {
  const e = { ...fast, ...o, now: () => now };
  const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "disk") }, words, e);
  if (!l.ok) throw new Error(l.why);
  const d = join(dir, name);
  const r = await bringBack({ ...e, dataDir: d, at: l.at, passphrase: words, id: l.backups.at(o.nth ?? 0)!.id, machine: "another" });
  if (r.ok) arrive(d, now), settleMove(d);
  return { d, r, l };
}
const open = async (d: string, o: EngineOpts = {}) => ((r) => (r.ok ? r : Promise.reject(new Error(r.why))))(await openBackup(d, { ...fast, ...o, id: readStatus(d).last!.name, in: join(dir, "me") }));
/** The backup of that name, with something else in it. */
const changed = (d: string, name: string, f: (b: Backup) => void) => (s: PieceStore): PieceStore => ({ ...s, get: async (n) => {
  const got = await s.get(n);
  if (n !== name || !got) return got;
  const b = openList(keyFrom(readMaster(d)!), n, got);
  f(b);
  return seal(keyFrom(readMaster(d)!), n, Buffer.from(JSON.stringify(b)));
} });
/** Named, and then nothing of it to be had. */
const nothingOf = (which: (n: string) => boolean) => (s: PieceStore): PieceStore => ({ ...s, get: async (n) => (which(n) ? undefined : s.get(n)) });

test("looking into a backup lays open what is known to be the person's own, and names the rest: keys, sign-ins, and a file nobody has answered for", async () => {
  const d = home();
  const shut = ["apns.json", "apps/a1/.key", "channels.json", "home-key.pem", "keys.env", "partners.json", "saved/sites.json", "some-new-thing.json"];
  const own = ["apps/a1/index.html", "evidence/t1/shot.png", "media/x.txt"];
  for (const p of [...shut, ...own]) put(d, p, p.endsWith(".json") ? '{"token":"made-up-words"}' : "made up");
  const mine = new Database(join(d, "ducter.db"));
  mine.exec("CREATE TABLE odd_links (key TEXT); INSERT INTO odd_links VALUES ('made-up-link-key')");
  mine.close();
  await setUp(d);
  await night(d, 2);
  const o = await open(d);
  const files = readdirSync(join(o.at, "Files"), { recursive: true, withFileTypes: true }).filter((x) => x.isFile()).map((x) => join(x.parentPath, x.name).slice(join(o.at, "Files").length + 1));
  expect(files.sort()).toEqual(own);
  expect([o.without, o.shut!.n]).toEqual([undefined, shut.length]);
  expect(readFileSync(join(o.at, "Log.sqlite")).includes("made-up-link-key")).toBe(false);
  const db = new Database(join(o.at, "Log.sqlite"), { readonly: true });
  expect(db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([{ name: "events" }]);
  db.close();
}, 30_000);

test("the conversation as text: each partner's words under their own name, what was said when something was taken on, and a message that was revised once, as it is now", async () => {
  const d = home();
  put(d, "persona.json", '{"name":"Stone"}');
  put(d, "partners.json", '{"v":1,"others":[{"id":"work","name":"Willow"}]}');
  at(d, T0 + 1000, (l) => {
    const add = (stream: string, origin: string, kind: string, body: object, more = {}) => l.append({ stream, origin, kind, body, ...more } as never) as { seq: number };
    add("channel:work", "partner", "ai_msg", { text: "said by the second" });
    add("channel:work", "user", "user_msg", { text: "said to the second" });
    add("channel:gone", "partner", "ai_msg", { text: "said by one nobody knows" });
    add("channel", "partner", "ack", { jobId: "j", text: "booking the train", replyTo: 1 });
    const first = add("channel", "partner", "living_msg", { jobId: "j", items: [{ text: "as it was first" }] });
    add("channel", "partner", "living_msg", { jobId: "j", items: [{ text: "as it is now" }] }, { supersedes: first.seq });
  });
  await setUp(d);
  await night(d, 2);
  const t = readFileSync(join((await open(d)).at, "Conversation.txt"), "utf8");
  for (const [who, what] of [["Willow", "said by the second"], ["You to Willow", "said to the second"], ["Another partner", "said by one nobody knows"], ["Stone", "booking the train"], ["Stone", "as it is now"], ["You", "w 0"]]) expect(t).toContain(`  ${who}\n${what}\n`);
  expect(t).not.toContain("as it was first");
}, 30_000);

test("whatever can't be made here, of every kind, is left out and said, and all the rest comes", async () => {
  const d = home();
  put(d, "media/x.txt");
  put(d, "saved/p.enc", "locked elsewhere");
  const words = await setUp(d);
  const { name } = await night(d, 2);
  const long = "\u540d".repeat(300); // fewer letters than a name may have, and too many bytes
  const names: [string, string][] = [["long", `media/${long}`], ["within a long one", `media/${long}/a`], ["through a file", "media/x.txt/a"], ["where a folder is", "evidence"], ["no name of ours", "media/../../out"], ["a sign no name has", "media/nul\0"], ["a long one of the saved", `saved/${long}`], ["what is this home's own", "backup.json"]];
  for (const kind of ["file", "saved", "empty"] as const) {
    const over = changed(d, name, (b) => {
      const like = b.files.find((f) => f.path === "media/x.txt")!;
      b.files.push({ ...like, path: "evidence/t/a" });
      for (const [, path] of names) kind === "empty" ? (b.empty ??= []).push(path) : b.files.push({ ...like, path, ...(kind === "saved" ? { saved: true as const } : {}) });
      b.files.push({ ...like }); // twice the same name, as where a.jpg is A.jpg
    });
    const { d: n, r } = await back(kind, words, T0 + 3 * DAY, { over });
    expect([kind, r.ok, readFileSync(join(n, "media/x.txt"), "utf8"), existsSync(join(dir, "out"))]).toEqual([kind, true, "media/x.txt", false]);
    const left = readLeft(n)!.files.map((f) => f.path.replace(/\/$/, ""));
    expect(left).toContain("media/x.txt");
    // A folder with nothing in it that is there already, with something in it, lacks nothing.
    expect([kind, names.filter(([, p]) => !left.includes(p)).map(([why]) => why)]).toEqual([kind, kind === "empty" ? ["where a folder is"] : []]);
    expect([leftView(n).whole, leftView(n, undefined, T0 + 3 * DAY).without?.n]).toEqual([undefined, new Set(left).size]);
  }
}, 30_000);

test("a note of a forget that is named and can't be had, whatever the place answers, is never taken for none", async () => {
  const d = home();
  const words = await setUp(d);
  const seq = tell(d, T0 + DAY, "alpha-1", "beta-1");
  await night(d, 2);
  at(d, T0 + 3 * DAY, (l) => l.forget!({ home: "/h", folder: "/h/alpha" }));
  // Cut off once the note is there: the words of before are, too.
  let there = false;
  await runBackup(d, { ...fast, now: () => T0 + 4 * DAY, step: (w) => {
    if (there) throw new Error("cut off");
    there = w.startsWith(`put ${NOTES}`);
  } });
  const over = nothingOf((n) => n.startsWith(NOTES));
  const { d: n, r } = await back("n", words, T0 + 5 * DAY, { over, nth: -1 });
  expect([ids(n, seq), r]).toEqual([[], expect.objectContaining({ missing: [expect.anything()] })]);
  await night(n, 6);
  expect(await tryAgain(n, { ...fast, now: () => T0 + 6 * DAY })).toMatchObject({ ok: true, entries: 1 });
  settleAgain(n);
  expect(ids(n, seq)).toEqual(["beta-1"]);
}, 30_000);

test("a file's piece that is named and can't be had for some nights isn't lost: it is waited for as one that can't be read is", async () => {
  const d = home();
  put(d, "media/x.txt", "made up, and nowhere else".repeat(9));
  await setUp(d);
  const { name } = await night(d, 1);
  const shelf = await new Shelf(openWhere(readConfig(d)!.on!.where, undefined, fast), keyFrom(readMaster(d)!)).open();
  const [piece] = shelf.lists.find((x) => x.name === name)!.b.files.find((f) => f.path === "media/x.txt")!.pieces;
  // It isn't here any more to be sent again.
  rmSync(join(d, "media", "x.txt"));
  const over = nothingOf((n) => n === piece);
  // After so many days off everything there is read back in one night.
  const says = [];
  for (let day = 26; day < 31; day++) await night(d, day, { over }), says.push(flawsOf(readStatus(d), T0 + day * DAY));
  expect(says).toEqual(Array(5).fill({ again: { files: { n: 1, some: ["media/x.txt"] } } }));
  await night(d, 31);
  expect(flawsOf(readStatus(d), T0 + 31 * DAY)).toBeUndefined();
}, 30_000);

test("something among those notes that never was one: after some days it is said, what this home has stays, and its words are in the next backup", async () => {
  const d = home();
  const words = await setUp(d);
  const seq = tell(d, T0 + DAY, "alpha-1", "beta-1");
  await night(d, 2);
  mkdirSync(join(root(d), NOTES), { recursive: true });
  writeFileSync(join(root(d), NOTES, "ab".repeat(32)), "nobody knows what this is");
  for (let day = 3; day < 9; day++) await night(d, day);
  expect(ids(d, seq)).toEqual(["alpha-1", "beta-1"]);
  expect(flawsOf(readStatus(d), T0 + 9 * DAY)).toEqual({ note: expect.any(String) });
  const { d: n } = await back("n", words, T0 + 10 * DAY);
  expect([ids(n, seq), leftView(n)]).toEqual([["alpha-1", "beta-1"], { whole: true }]);
  await night(d, 45);
  expect(flawsOf(readStatus(d), T0 + 45 * DAY)).toBeUndefined();
}, 30_000);

test("a key file that is named and can't be had isn't a damaged one, and a newer one like that isn't taken out", async () => {
  const d = home();
  const words = await setUp(d);
  await night(d, 2);
  const look = async (which: RegExp) => ((r) => (r.ok ? "opens" : r.why))(await lookBack(join(dir, "nobody"), { folder: join(dir, "disk") }, words, { ...fast, over: nothingOf((n) => which.test(n)) }));
  expect([await look(/^key-.*-1\.json$/), await look(/^key-/)]).toEqual(["opens", "unreachable"]);
  const master = newMaster();
  const [first, second] = [await makeLock(master, "made up words one", 1), await makeLock(master, "made up words two", 2)];
  const at2 = join(dir, "keys");
  mkdirSync(at2);
  const keys = openWhere({ root: at2 } as never, undefined, fast);
  await settleWays(keys, master, { lock: second });
  const newer = (await keys.list("key-"))[0]!.name;
  const r = await settleWays(nothingOf((n) => n.includes("-2-"))(keys), master, { lock: first });
  expect([r.opens, (await keys.list("key-")).map((x) => x.name).includes(newer)]).toEqual([true, true]);
}, 30_000);

test("a clock that jumps for a night takes nothing: not what another name of this home wrote, not its own of the last weeks, not a spare piece", async () => {
  const d = home();
  await setUp(d);
  for (let i = 1; i <= 200; i += 3) say(d, T0 + i * DAY, 1), await night(d, i);
  // A power cut: its last entry is gone, and it goes on under another name.
  const db = new Database(join(d, "ducter.db"));
  db.exec("DROP TRIGGER IF EXISTS events_frozen_delete; DELETE FROM events_fts WHERE rowid = (SELECT max(seq) FROM events); DELETE FROM events_bg WHERE rowid = (SELECT max(seq) FROM events); DELETE FROM events WHERE seq = (SELECT max(seq) FROM events)");
  db.close();
  for (const i of [201, 202, 203]) say(d, T0 + i * DAY, 1), await night(d, i);
  const lists = () => readdirSync(join(root(d), "m"));
  // What one that was cut off had sent.
  const spare = join(root(d), "p", "ab", "ab".repeat(32));
  mkdirSync(dirname(spare), { recursive: true });
  writeFileSync(spare, "made up");
  utimesSync(spare, (T0 + 203 * DAY) / 1000, (T0 + 203 * DAY) / 1000);
  const before = lists();
  for (const [i, jump] of [[204, 365], [205, 0], [206, 3650], [207, 0]] as const) {
    say(d, T0 + i * DAY, 1);
    // Back before the last one: nothing is done, and nobody else can tell here. The person says that it is right now.
    if (!jump) expect(await runBackup(d, { ...fast, now: () => T0 + i * DAY })).toEqual({ ok: false, why: "clock_here" });
    await night(d, i + jump, jump ? {} : { sure: true });
  }
  expect(before.filter((x) => !lists().includes(x))).toEqual([]);
  expect(existsSync(spare)).toBe(true);
  for (let i = 208; i < 220; i++) await night(d, i);
  expect(existsSync(spare)).toBe(false);
}, 60_000);

test("the clock of what deletes: never later than now, some days at most from one night to the next, and as far as the nights of one day may go once", () => {
  const seen = newSeen();
  expect(clockOf(seen, T0)).toBe(T0);
  expect(clockOf(seen, T0 + DAY)).toBe(T0 + DAY);
  for (let i = 0; i < 5; i++) expect(clockOf(seen, T0 + 400 * DAY + i)).toBe(T0 + 6 * DAY);
  expect(clockOf(seen, T0 + 2 * DAY)).toBe(T0 + 2 * DAY);
});

test("the record of what is missing was damaged: what came only as it was before is no whole home afterwards, and one that can't be looked at isn't either", async () => {
  if (process.getuid?.() === 0) return;
  const d = home();
  const f = join(d, "media", "plan.txt");
  put(d, "media/plan.txt", "one");
  const words = await setUp(d);
  await night(d, 1);
  writeFileSync(f, "two, and more");
  chmodSync(f, 0);
  await night(d, 2);
  chmodSync(f, 0o600);
  const { d: n } = await back("n", words, T0 + 3 * DAY);
  const older = leftView(n, undefined, T0 + 3 * DAY).older;
  expect(older?.n).toBe(1);
  const damage = () => ["left-out.json", "backup-work/left-out.json"].forEach((x) => writeFileSync(join(n, x), ""));
  // No backup of its own has it yet: nobody can say.
  damage();
  await night(n, 3);
  expect(leftView(n)).toEqual({ damaged: true });
  // Nor with one that has it: a night writes nothing here.
  const { d: m } = await back("m", words, T0 + 3 * DAY, { nth: 1 });
  await night(m, 4);
  ["left-out.json", "backup-work/left-out.json"].forEach((x) => writeFileSync(join(m, x), ""));
  await night(m, 5);
  expect(leftView(m, undefined, T0 + 5 * DAY)).toEqual({ damaged: true });
  // Whole, but for a folder nobody may look into.
  rmSync(join(d, "media"), { recursive: true });
  await night(d, 6);
  const { d: w } = await back("w", words, T0 + 7 * DAY);
  expect(leftView(w)).toEqual({ whole: true });
  mkdirSync(join(w, "From the backup"));
  chmodSync(join(w, "From the backup"), 0);
  expect(leftView(w).whole).toBeUndefined();
  chmodSync(join(w, "From the backup"), 0o700);
}, 30_000);

test("forgotten words quoted in why a digest wasn't made go with them, at home and there", async () => {
  const d = home();
  const seq = tell(d, T0 + DAY, "alpha-1");
  at(d, T0 + DAY, (l) => l.spine.attempt({ fromSeq: 1, toSeq: seq, n: 1, ok: false, writer: "made up", reasons: ["it left out alpha-1"] } as never));
  await setUp(d);
  await night(d, 2);
  at(d, T0 + 3 * DAY, (l) => l.forget!({ home: "/h", folder: "/h/alpha" }));
  for (const day of [4, 5]) await night(d, day);
  const shelf = await new Shelf(openWhere(readConfig(d)!.on!.where, undefined, fast), keyFrom(readMaster(d)!)).open();
  const now = shelf.lists[0]!.b.tables.pieces;
  for (const p of now) expect((await readPiece(shelf.store, shelf.key, p)).includes("alpha-1")).toBe(false);
  expect(at(d, T0, (l) => l.spine.attempts()).map((x) => x.reasons)).toEqual([[]]);
}, 30_000);
