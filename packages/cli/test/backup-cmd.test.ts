// D1212: what `ducter backup` says and takes, with the jobs done in this process. Against a running Ducter, and killed:
// backup-switch.test.ts.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type EngineOpts, newLock, openWhere, readConfig, readMaster, readStatus, setUpBackup, writeStatus } from "@ducter/core/src/backup-home.ts";
import { jobStarter } from "@ducter/core/src/backup-job.ts";
import { keyFrom } from "@ducter/core/src/backup-keys.ts";
import { Shelf } from "@ducter/core/src/backup-pieces.ts";
import { openLog } from "@ducter/core/src/log.ts";
import { arrive, comingOf, settleMove } from "@ducter/core/src/move-state.ts";
import { fakeS3, type FakeS3 } from "@ducter/core/test/fake-s3.ts";
import { cmdBackup, lostOf } from "../src/backup-cmd.ts";
import { translator } from "../src/i18n.ts";

let dir: string;
let bucket: FakeS3 | undefined;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-backup-cmd-")));
  process.env.DUCTER_SAVED_KEY = "file";
  mkdirSync(join(dir, "home"));
  const log = openLog({ path: join(dir, "home", "ducter.db"), persona: "p" });
  log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "the blue door" } } as never);
  log.close();
});
afterEach(() => {
  delete process.env.DUCTER_SAVED_KEY;
  bucket?.stop();
  bucket = undefined;
  rmSync(dir, { recursive: true, force: true });
});
/** A Mac with these drives. */
const mac = (...folders: string[]) => {
  for (const f of folders) mkdirSync(join(dir, "person", "Library", "CloudStorage", f), { recursive: true });
  return { home: join(dir, "person"), platform: "darwin" as const, env: {}, mounts: "", domains: {}, providers: "     com.getdropbox.dropbox.fileprovider(1)\n     com.google.drivefs.fpext(1)\n" };
};
async function ducter(words: string[], o: { stdin?: string; to?: string; json?: boolean; at?: string; places?: ReturnType<typeof mac>; zh?: boolean; tty?: boolean; fresh?: boolean; discard?: boolean; engine?: EngineOpts } = {}) {
  const out: string[] = [];
  const places = o.places ?? mac();
  const code = await cmdBackup({ t: translator(o.zh ? "zh" : "en"), dataDir: join(dir, o.to ?? "home"), port: 1, json: Boolean(o.json), rest: words, self: [], running: async () => false, start: async () => 0, print: (s) => void out.push(s), stdin: async () => o.stdin ?? "", tty: Boolean(o.tty), places, job: jobStarter([], { places, store: { timeoutMs: 2000, tries: 1 }, ...o.engine }), ...(o.at ? { at: o.at } : {}), ...(o.fresh ? { fresh: true } : {}), ...(o.discard ? { discard: true } : {}) });
  return { code, out: out.join("\n") };
}
const oursIn = (place: string) => readdirSync(place).find((n) => n.startsWith("Ducter Backup "))!;
const passphraseIn = (out: string) => /^ {2}((?:[A-Z0-9]{4}-){3}[A-Z0-9]{4})$/m.exec(out)![1]!;

test("a drive by its name: offered, set, made, and back on another computer, from an earlier day too", async () => {
  const places = mac("Dropbox", "GoogleDrive-ada@example.com", "GoogleDrive-studio@example.com");
  const off = await ducter([], { places });
  expect(off.out).toContain('ducter backup to "Dropbox"');
  expect(off.out).toContain('ducter backup to "Google Drive ada@example.com"');
  expect((await ducter(["to", "Google", "Drive"], { places })).code).toBe(1); // which of the two has to be said
  const set = await ducter(["to", "dropbox"], { places });
  expect(set.out).toContain(join(dir, "person/Library/CloudStorage/Dropbox", oursIn(join(dir, "person/Library/CloudStorage/Dropbox"))));
  const passphrase = passphraseIn(set.out);
  expect((await ducter([])).out).toContain("isn't there yet");
  expect((await ducter(["now"])).out).toMatch(/Last one: /);
  expect((await ducter([])).out).toMatch(/every night to Dropbox[^]*isn't running/);
  const noDay = await ducter(["restore", "Dropbox"], { places, to: "new", stdin: passphrase, at: "2001-01-01" });
  expect(noDay.code).toBe(1);
  const back = await ducter(["restore", "Dropbox"], { places, to: "new", stdin: `${passphrase}\n`, at: new Date().toLocaleDateString("sv") });
  expect([back.code, back.out]).toEqual([0, expect.stringContaining("ducter move --other-is-gone")]);
  expect((await ducter(["restore", "Dropbox"], { places, to: "new", stdin: passphrase })).out).toContain("already waits here");
  expect((await ducter(["restore", "Dropbox"], { places, stdin: passphrase })).out).toContain("Nothing was changed");
});

test("into a drive, by hand and as JSON: whether the one just made has gone up", async () => {
  const places = mac("Dropbox");
  await ducter(["to", "dropbox"], { places });
  const now = async (up: boolean) => JSON.parse((await ducter(["now"], { json: true, engine: { cloud: () => ({ synced: true, up }) } })).out);
  const one = await now(true);
  expect(one).toEqual({ ok: true, at: one.at, sent: one.sent, up: { at: "up" }, last: { at: one.at, sent: one.sent } });
  const two = await now(false);
  expect(two).toMatchObject({ ok: true, up: { at: "here", of: two.at, files: expect.any(Number) }, last: { at: one.at } });
});

test("a bucket: its key from two lines, said nowhere, and why it doesn't work when it doesn't", async () => {
  bucket = fakeS3({ region: "us-east-1" });
  const to = ["to", bucket.url, "bk"];
  expect((await ducter(["to", bucket.url, "other"], { stdin: "made-up-id\nmade-up-secret\n" })).out).toBe("There is no bucket called other there.");
  expect((await ducter(to, { stdin: "made-up-id\nwrong\n" })).out).toStartWith("bk doesn't take that key. Check that the Access Key ID");
  expect((await ducter(to, { stdin: "made-up-id\n", zh: true })).code).toBe(1);
  const set = await ducter(to, { stdin: "made-up-id\nmade-up-secret\n", json: true });
  expect(set.code).toBe(0);
  const now = await ducter(["now"]);
  const status = await ducter([], { json: true });
  expect(JSON.parse(status.out)).toMatchObject({ on: true, place: { kind: "bucket", name: "bk" }, last: {} });
  for (const s of [set.out, now.out, status.out, readFileSync(join(dir, "home", "backup.json"), "utf8")]) expect(s).not.toContain("made-up-secret");
  const anew = passphraseIn((await ducter(["passphrase"])).out);
  expect((await ducter(["restore", bucket.url, "bk"], { to: "new", stdin: `made-up-id\nmade-up-secret\n${anew}\n` })).code).toBe(0);
  expect((await ducter(["stop"])).out).toContain("What's in bk stays there");
  expect((await ducter(["now"])).out).toBe("Backup is off.");
  expect(readFileSync(join(dir, "home", "keys.env"), "utf8")).not.toContain("made-up");
});

test("another Ducter in the same place, a folder that isn't there, words that mean nothing", async () => {
  mkdirSync(join(dir, "disk"));
  expect((await ducter(["to", join(dir, "disk")])).code).toBe(0);
  mkdirSync(join(dir, "home2"));
  writeFileSync(join(dir, "home2", "x"), "");
  openLog({ path: join(dir, "home2", "ducter.db"), persona: "p" }).close();
  expect((await ducter(["to", join(dir, "disk")], { to: "home2" })).code).toBe(0); // a folder of its own
  expect(readdirSync(join(dir, "disk"))).toHaveLength(2);
  expect((await ducter(["to", join(dir, "gone")])).out).toContain("isn't there");
  expect((await ducter(["to", "Somebody's", "Drive"])).out).toContain("no place called Somebody's Drive");
  expect((await ducter(["what"])).code).toBe(2);
  expect((await ducter(["now"], { to: "nowhere" })).code).toBe(1);
});

test("a new passphrase that nobody has said is written down: said each time, with a failure for a script, and the one before still opens it", async () => {
  mkdirSync(join(dir, "disk"));
  const on = ["to", join(dir, "disk")];
  const restore = async (to: string, words: string) => (await ducter(["restore", join(dir, "disk")], { to, stdin: words })).code;
  // Cut off after it was made and before it was shown: the first one, and later a new one.
  const first = await ducter(on);
  const had = passphraseIn(first.out);
  await ducter(["now"]);
  const fine = await ducter([]);
  expect(fine.code).toBe(0);
  expect(fine.out).toContain("This folder is on this computer."); // each time, not only on the day it was chosen
  expect((await newLock(join(dir, "home"), { places: mac() })).ok).toBe(true);
  for (const zh of [false, true]) {
    const said = await ducter([], { zh });
    expect(said.code).toBe(1);
    expect(said.out).toContain(zh ? "之前的那个还能打开全部备份" : "The one before still opens everything");
  }
  expect(JSON.parse((await ducter([], { json: true })).out)).toMatchObject({ on: true, unconfirmed: true });
  await ducter(["now"]);
  expect(await restore("new1", had)).toBe(0);
  // One whose answer from the place got lost: it says no, and nothing has changed.
  const over: EngineOpts["over"] = (s) => ({ ...s, put: async (n, b) => (await s.put(n, b), Promise.reject(new Error("the line dropped"))) });
  expect((await ducter(["passphrase"], { engine: { over } })).code).toBe(1);
  expect(await restore("new2", had)).toBe(0);
  // And one that arrives: from the next night on it is the only one.
  const anew = passphraseIn((await ducter(["passphrase"])).out);
  expect((await ducter([])).code).toBe(0);
  await ducter(["now"]);
  expect([await restore("new3", had), await restore("new3", anew)]).toEqual([1, 0]);
});

test("the wrong day came back: it can be let go of, and what a killed one left half made is gone with the next word", async () => {
  mkdirSync(join(dir, "disk"));
  const words = passphraseIn((await ducter(["to", join(dir, "disk")])).out);
  await ducter(["now"]);
  const back = () => ducter(["restore", join(dir, "disk")], { to: "new", stdin: words });
  const first = await back();
  expect([first.code, first.out]).toEqual([0, expect.stringContaining("ducter backup restore --discard")]);
  expect((await back()).out).toContain("ducter backup restore --discard");
  expect(await ducter(["restore"], { to: "new", discard: true })).toMatchObject({ code: 0 });
  expect(await ducter(["restore"], { to: "new", discard: true })).toEqual({ code: 1, out: "No copy is waiting here." });
  expect((await back()).code).toBe(0);
  // Never one that was let in, nor a Ducter that is at home.
  arrive(join(dir, "new"), Date.now());
  expect((await ducter(["restore"], { to: "new", discard: true })).code).toBe(1);
  expect((await ducter(["restore"], { discard: true })).code).toBe(1);
  mkdirSync(comingOf(join(dir, "home")), { recursive: true });
  writeFileSync(join(comingOf(join(dir, "home")), "x"), "half");
  await ducter([]);
  expect(existsSync(comingOf(join(dir, "home")))).toBe(false);
});

test("--at is the day on this computer's own clock, east of Greenwich too", async () => {
  const zone = process.env.TZ;
  process.env.TZ = "Asia/Shanghai";
  try {
    mkdirSync(join(dir, "disk"));
    const words = passphraseIn((await ducter(["to", join(dir, "disk")])).out);
    // 3:12 on the 1st and on the 2nd here; the evening before in Greenwich.
    for (const at of ["2026-11-30T19:12:00Z", "2026-12-01T19:12:00Z"]) expect((await ducter(["now"], { engine: { now: () => Date.parse(at) } })).code).toBe(0);
    expect((await ducter(["restore", join(dir, "disk")], { to: "new", stdin: words, at: "2026-12-01" })).out).toContain("as it was at 2026-12-01 03:12");
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("two folders there that the passphrase opens: both are named, and naming one takes it; one that was let in is left alone", async () => {
  mkdirSync(join(dir, "disk"));
  const words = passphraseIn((await ducter(["to", join(dir, "disk")])).out);
  await ducter(["now"]);
  const now = oursIn(join(dir, "disk"));
  cpSync(join(dir, "disk", now), join(dir, "disk", "Ducter Backup old copy"), { recursive: true });
  writeFileSync(join(dir, "home", "device-name"), "the-second-one");
  await ducter(["now"]);
  const both = await ducter(["restore", join(dir, "disk")], { to: "new", stdin: words });
  expect(both.out).toMatch(/more than one folder[^]*the-second-one[^]*Ducter Backup old copy[^]*name its folder/);
  expect((await ducter(["restore", join(dir, "disk", "Ducter Backup old copy")], { to: "other", stdin: words })).out).not.toContain("the-second-one");
  arrive(join(dir, "new"));
  const again = await ducter(["restore", join(dir, "disk")], { to: "new", stdin: words });
  expect([again.code, again.out]).toEqual([1, expect.stringContaining("already brought here")]);
});

test("somebody else may have the passphrase: a new place with one of its own, unchanged until it is said, and what a bucket's region is", async () => {
  for (const d of ["disk", "disk2"]) mkdirSync(join(dir, d));
  const had = passphraseIn((await ducter(["to", join(dir, "disk")])).out);
  await ducter(["now"]);
  const to = await ducter(["to", join(dir, "disk2")], { fresh: true });
  const anew = passphraseIn(to.out);
  expect([to.code, anew === had]).toEqual([0, false]);
  expect(to.out).toContain("with a passphrase of its own");
  await ducter(["now"]);
  const restore = async (from: string, words: string) => (await ducter(["restore", join(dir, from)], { to: `new-${from}-${words === had}`, stdin: words })).code;
  expect([await restore("disk2", anew), await restore("disk2", had), await restore("disk", had)]).toEqual([0, 1, 0]);
  // Made, and cut off before anybody could write it down.
  expect((await setUpBackup(join(dir, "home"), { folder: join(dir, "disk") }, { places: mac(), fresh: true })).ok).toBe(true);
  const said = await ducter([]);
  expect([said.code, said.out]).toEqual([1, expect.stringContaining("everything is as it was")]);
  expect(JSON.parse((await ducter([], { json: true })).out)).toMatchObject({ unconfirmed: true, place: { name: "disk2" }, next: { name: "disk" } });
});

test("a bucket whose store wants a region and doesn't say which: that is what it says, and the region goes last", async () => {
  bucket = fakeS3({ region: "eu-made-1", mute: true });
  const stdin = "made-up-id\nmade-up-secret\n";
  expect((await ducter(["to", bucket.url, "bk"], { stdin })).out).toContain("the store doesn't say which");
  expect((await ducter(["to", bucket.url, "bk", "eu-made-1"], { stdin })).code).toBe(0);
});

test("back from a backup that lacks something: each day says how much before it is chosen, and the end says what", async () => {
  mkdirSync(join(dir, "disk"));
  const engine: EngineOpts = { pieceBytes: 2000 };
  const log = openLog({ path: join(dir, "home", "ducter.db"), persona: "p" });
  for (let i = 0; i < 60; i++) log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `the green door ${i}` } } as never);
  log.close();
  mkdirSync(join(dir, "home", "media"));
  writeFileSync(join(dir, "home", "media", "a.jpg"), "a photo");
  const words = passphraseIn((await ducter(["to", join(dir, "disk")], { engine })).out);
  const day = (n: number) => ({ ...engine, now: () => Date.parse(`2026-12-0${n}T03:00:00Z`) });
  for (const n of [1, 2]) await ducter(["now"], { engine: day(n) });
  const at = join(dir, "disk", oursIn(join(dir, "disk")));
  const shelf = await new Shelf(openWhere({ root: at }, undefined), keyFrom(readMaster(join(dir, "home"))!)).open();
  const b = shelf.lists[0]!.b;
  const cut = b.log.parts[1]!;
  for (const p of [cut.piece, b.files.find((f) => f.path === "media/a.jpg")!.pieces[0]!]) writeFileSync(join(at, p), "");
  const n = cut.to - cut.from + 1;
  const r = await ducter(["restore", join(dir, "disk")], { to: "new", stdin: `${words}\n1\n`, tty: true });
  expect(r.code).toBe(0);
  expect(r.out.match(new RegExp(`^ {2}[12] .*1 file missing {2}${n} entries missing$`, "gm"))).toHaveLength(2);
  expect(r.out).toMatch(new RegExp(`${n} entries of your conversation and tasks, (from|around) .*[0-9], couldn't come back$`, "m"));
  expect(r.out).toContain("Not here since this Ducter came back (1): media/a.jpg");
  const zh = await ducter(["restore", join(dir, "disk")], { to: "zh", stdin: words, zh: true });
  expect(zh.out).toContain(`有 ${n} 条对话和任务记录没能回来\n`);
  const json = JSON.parse((await ducter(["restore", join(dir, "disk")], { to: "json", stdin: words, json: true })).out);
  expect(json).toMatchObject({ ok: true, without: { n: 1 }, missing: [{ entries: n }] });
});

test("entries that couldn't come back: when, however little is known of it, and each of several", () => {
  const day = { entries: 412, from: "2026-12-24T09:10:00", to: "2026-12-24T14:32:00" };
  const en = (m: object[], rest = true) => lostOf(m as never, rest, translator("en"));
  expect(en([day])).toBe("412 entries of your conversation and tasks, from 2026-12-24 09:10 to 14:32, couldn't come back. Everything else is here.");
  expect(en([{ ...day, entries: 1, to: "2026-12-25T08:00:00" }], false)).toBe("1 entry of your conversation and tasks, between 2026-12-24 09:10 and 2026-12-25 08:00, couldn't come back");
  expect(en([{ ...day, to: day.from }])).toContain(", around 2026-12-24 09:10, couldn't");
  expect(en([{ entries: 9, to: day.from }])).toContain(", before 2026-12-24 09:10, couldn't");
  expect(en([{ entries: 9, to: "" }], false)).toBe("9 entries of your conversation and tasks couldn't come back");
  expect(en([{ entries: 1, to: day.from }, day]).split("\n")).toEqual([
    "413 entries of your conversation and tasks couldn't come back. Everything else is here.",
    "  1 entry before 2026-12-24 09:10",
    "  412 entries from 2026-12-24 09:10 to 14:32",
  ]);
  expect(lostOf([day], true, translator("zh"))).toBe("2026-12-24 09:10 到 14:32 之间有 412 条对话和任务记录没能回来。其他的都在。");
});

test("the key is gone from this computer: it says so, changes nothing, and starting again shows a new passphrase; the first one still opens what was there", async () => {
  const [on, home] = [join(dir, "disk"), join(dir, "home")];
  mkdirSync(on);
  mkdirSync(join(dir, "disk2"));
  const words = passphraseIn((await ducter(["to", on])).out);
  await ducter(["now"]);
  rmSync(join(home, "backup.key"));
  const no = await ducter(["now"]);
  expect([no.code, no.out]).toEqual([1, expect.stringContaining("The backups' key is no longer on this computer")]);
  expect((await ducter([])).out).toContain("opens with the passphrase you wrote down");
  expect((await ducter(["passphrase"], { zh: true })).out).toContain("备份的钥匙不在这台电脑上了");
  const anew = passphraseIn((await ducter(["to", join(dir, "disk2")])).out);
  expect((await ducter(["now"])).code).toBe(0);
  for (const [i, [at, w]] of [[on, words], [join(dir, "disk2"), anew]].entries()) expect((await ducter(["restore", at!], { to: `new${i}`, stdin: w })).code).toBe(0);
});

test("a file that couldn't be read back: Try again from the terminal; with backups elsewhere, where it is and what to do", async () => {
  const [one, two, home] = [join(dir, "disk"), join(dir, "disk2"), join(dir, "home")];
  for (const d of [one, two]) mkdirSync(d);
  mkdirSync(join(home, "media"));
  writeFileSync(join(home, "media", "thesis.md"), "first draft");
  const words = passphraseIn((await ducter(["to", one])).out);
  await ducter(["now"], { engine: { now: () => Date.now() - 2 * 86_400_000 } });
  writeFileSync(join(home, "media", "thesis.md"), "finished");
  await ducter(["now"]);
  const shelf = await new Shelf(openWhere({ root: join(one, oursIn(one)) }, undefined, {}), keyFrom(readMaster(home)!)).open();
  const piece = join(one, oursIn(one), shelf.lists[0]!.b.files.find((x) => x.path === "media/thesis.md")!.pieces[0]!);
  renameSync(piece, join(dir, "aside"));
  expect((await ducter(["restore", one], { to: "new", stdin: words })).out).toContain("media/thesis.md");
  arrive(join(dir, "new"), Date.now()), settleMove(join(dir, "new"));
  let day = Date.now();
  const night = async () => ((day += 86_400_000), await ducter(["now"], { to: "new", engine: { now: () => day } }));
  const said = async (zh = false) => (await ducter([], { to: "new", zh })).out;
  expect(await said()).toMatch(/Not here since this Ducter came back \(1\): media\/thesis\.md[^]*To look for what is missing once more in disk: ducter backup again/);
  const again = async (zh = false) => (await ducter(["again"], { to: "new", zh })).out;
  expect(await again()).toContain("Nothing more could be read from disk.");
  await ducter(["to", two], { to: "new" });
  await night();
  expect(await said()).toMatch(/Not here since[^]*Some of it is in disk, where backups went before\. To get it, choose that place again/);
  expect(await said(true)).toContain("其中有些在 disk，备份以前放在那里。");
  renameSync(join(dir, "aside"), piece);
  await ducter(["to", one], { to: "new" });
  expect(await again(true)).toContain("1 个文件、0 条对话和任务记录回来了。");
  expect(await said()).not.toMatch(/Not here since|in disk,|backup again/);
  expect(readFileSync(join(dir, "new", "media", "thesis.md"), "utf8")).toBe("finished");
  expect((await ducter(["forget"], { to: "new" })).out).toContain("Nothing you had forgotten is here again.");
});

test("opened to look into: one's own by its day, another computer's with the passphrase; a folder, and no home", async () => {
  const places = mac();
  mkdirSync(join(dir, "person"), { recursive: true });
  mkdirSync(join(dir, "disk"));
  expect((await ducter(["open"], { places })).out).toContain("Backup is off");
  const words = passphraseIn((await ducter(["to", join(dir, "disk")])).out);
  writeFileSync(join(dir, "home", "thesis.md"), "first draft");
  mkdirSync(join(dir, "home", "media"));
  writeFileSync(join(dir, "home", "media", "thesis.md"), "first draft");
  await ducter(["now"], { engine: { now: () => Date.now() - 2 * 86_400_000 } });
  rmSync(join(dir, "home", "media", "thesis.md"));
  await ducter(["now"]);
  const day = new Date(Date.now() - 2 * 86_400_000).toLocaleDateString("sv");
  const one = await ducter(["open"], { places, at: day, json: true });
  const at = (JSON.parse(one.out) as { folder: string }).folder;
  expect([one.code, readFileSync(join(at, "Files", "media", "thesis.md"), "utf8"), readFileSync(join(at, "Conversation.txt"), "utf8")]).toEqual([0, "first draft", expect.stringContaining("the blue door")]);
  expect((await ducter(["open"], { places, at: "2001-01-01" })).code).toBe(1);
  const far = await ducter(["open", join(dir, "disk")], { places, to: "nobody", stdin: `${words}\n` });
  expect([far.code, far.out, existsSync(join(dir, "nobody"))]).toEqual([0, expect.stringMatching(/It is only to look into/), false]);
  expect((await ducter(["open", join(dir, "disk")], { places, to: "nobody", stdin: "AAAA-AAAA-AAAA-AAAA\n" })).out).toContain("opens none of the backups");
  expect((await ducter(["open"], { places, to: "nobody" })).code).toBe(1);
});

test("where backups go can't be read: said, with a failure for a script, never that they are off; the same place again goes on", async () => {
  mkdirSync(join(dir, "disk"));
  await ducter(["to", join(dir, "disk")]);
  await ducter(["now"]);
  writeFileSync(join(dir, "home", "backup.json"), "");
  const said = await ducter([]);
  expect([said.code, said.out]).toEqual([1, expect.stringContaining("can't read where its backups go")]);
  expect(JSON.parse((await ducter([], { json: true })).out)).toMatchObject({ on: false, shut: true });
  for (const x of [["now"], ["open"], ["passphrase"], ["stop"]]) expect(await ducter(x)).toEqual({ code: 1, out: expect.stringContaining("can't read where its backups go") });
  expect(passphraseIn((await ducter(["to", join(dir, "disk")])).out)).toBeTruthy();
  // The folder from before stays: said here, at the passphrase and at each new one, as only the first one opens it.
  for (const x of [[], ["passphrase"]]) expect((await ducter(x)).out).toMatch(/Backups went to disk \(.+Ducter Backup .+\) before\. Those open only with the passphrase you had then/);
  expect(await ducter(["now"])).toMatchObject({ code: 0 });
});

test("what lies in From the backup: each says where it is, what it is and what to do with it, for as long as it lies there; a record nobody can read is said", async () => {
  const home = join(dir, "home");
  const at = "2026-12-01T03:00:00.000Z";
  for (const x of ["media/a.md", "keys.env", "saved/p.enc", "projects.json"]) mkdirSync(dirname(join(home, "From the backup", x)), { recursive: true }), writeFileSync(join(home, "From the backup", x), "x");
  writeFileSync(join(home, "left-out.json"), JSON.stringify({ v: 1, files: [], came: ["media/a.md", "keys.env"].map((x) => ({ as: `From the backup/${x}`, at })) }));
  const { out } = await ducter([]);
  expect(out).toContain("From the backup/media/a.md, from the backup of 2026-12-01");
  expect(out).toMatch(/From the backup\/keys\.env, from[^\n]*\n *It has keys in it/);
  expect(out).toMatch(/From the backup\/saved\/p\.enc, from a backup\n *Saved sign-ins and cards/);
  expect(out).toMatch(/From the backup\/projects\.json, from a backup\n *A file of Ducter's own/);
  writeFileSync(join(home, "left-out.json"), "{");
  expect((await ducter([])).out).toMatch(/Nobody can tell what is missing/);
});

test("what is missing here is said with backups off and with settings nobody can read, with the one command that brings it from an older passphrase's backups", async () => {
  const home = join(dir, "home");
  const old = join(dir, "disk", "Ducter-one-two-three");
  const lacks = { v: 1, files: [{ path: "media/plan.txt", at: "2026-12-01T03:00:00.000Z", in: "old", part: { path: "media/plan.txt", pieces: ["p/1"], size: 1 } }], places: { old: { name: "Disk", at: old, key: "another key" } } };
  mkdirSync(home, { recursive: true }), writeFileSync(join(home, "left-out.json"), JSON.stringify(lacks));
  for (const set of [() => rmSync(join(home, "backup.json"), { force: true }), () => writeFileSync(join(home, "backup.json"), "{")]) {
    set();
    const { out } = await ducter([]);
    expect(out).toContain("media/plan.txt");
    expect(out).toContain(`ducter backup open "${old}"`);
    expect(JSON.parse((await ducter([], { json: true })).out).left).toMatchObject({ without: { n: 1 }, old: [{ name: "Disk", at: old }] });
  }
});

for (const heard of ["the second time", "never"] as const)
  test(`"now", said while the one before is still being read back, is heard ${heard}: it doesn't wait for good`, async () => {
    mkdirSync(join(dir, "disk"));
    await ducter(["to", join(dir, "disk")]);
    await ducter(["now"]);
    const d = join(dir, "home"), was = readStatus(d), place = readConfig(d)!.on!.place;
    let asked = 0;
    const server = Bun.serve({
      port: 0,
      async fetch(req) {
        if (req.method === "POST" && ((await req.json()) as { do: string }).do === "now" && ++asked === 2 && heard !== "never") writeStatus(d, { ...was, last: { ...was.last!, at: new Date().toISOString() }, tried: new Date().toISOString() });
        return Response.json({ backup: { at: "on", place, last: was.last, offers: [] } });
      },
    });
    const out: string[] = [];
    const code = await cmdBackup({ t: translator("en"), dataDir: d, port: server.port!, json: false, rest: ["now"], self: [], running: async () => true, start: async () => 0, print: (x: string) => void out.push(x) } as never);
    void server.stop(true);
    expect([code, asked]).toEqual(heard === "never" ? [1, 4] : [0, 2]);
    expect(out.join()).toContain(heard === "never" ? "" : "Last one: ");
  }, 30_000);
