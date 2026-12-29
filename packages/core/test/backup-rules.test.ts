// D1212 (design/backup.md "Rules"): what a backup and a restore hold to, whatever happens, each tried where it once broke
// (the tenth outside check). A night only reads the home; what is forgotten stays so; a clock that can't be right does nothing;
// whole is worked out; whoever has the passphrase gets in. The slow ones say it at every single step of a restore.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { PlacePick } from "@ducter/protocol/src/backup.ts";
import { bringBack, lookBack, openBackup, tryAgain } from "../src/backup-back.ts";
import { BUILT, isClockRight, saneNow } from "../src/backup-clock.ts";
import { type EngineOpts, flawsOf, forgetHere, openWhere, readConfig, readMaster, readStatus, runBackup, setUpBackup } from "../src/backup-home.ts";
import { idOf, keyFrom, keyName, makeLock, newMaster, packKey } from "../src/backup-keys.ts";
import { readPiece, Shelf } from "../src/backup-pieces.ts";
import { leftView, settleAgain } from "../src/left-out.ts";
import { openLog } from "../src/log.ts";
import { arrive, settleMove } from "../src/move-state.ts";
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
  expect(flawsOf(readStatus(n), T0 + 4 * DAY, leftView(n))).toMatchObject({ here: { n: 1 }, left: { without: { n: 1 } } });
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
