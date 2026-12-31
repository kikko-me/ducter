// D1212: every state and every reason of the backup door has its page and its words in both languages, and a
// key that was sent leaves the form.
import { describe, expect, test } from "bun:test";
import type { BackupPlace, BackupView, BackupWhy } from "@ducter/protocol/src/backup.ts";
import { backupScreen, backupWhen, brokeKey, backupWhenIn, driveSaid, waitsSaid, addressOf, emptyForm, fieldOf, flawsSaid, forgotSaid, formerKeep, formPick, hereSaid, lacksSaid, lostSaid, namesSaid, newAsk, passSaid, passWrong, rowFacts, rowValue, sent, upSaid, wantsRegion, wholeInstead, whySaid } from "../src/backup-words.ts";
import { backupWords } from "../src/i18n-backup.ts";
import { strings } from "../src/i18n.ts";
import { foundIn, screenOf } from "../src/move-screen.ts";
import { railTo } from "../src/set-land.ts";

const drive: BackupPlace = { kind: "drive", app: "google_drive", name: "Google Drive", account: "ada@example.com", at: "/Users/ada/Google Drive/Ducter Backup" };
const disk: BackupPlace = { kind: "disk", name: "Backup Disk", at: "/Volumes/Backup Disk/Ducter Backup" };
const folder: BackupPlace = { kind: "folder", name: "Backups", at: "/Users/ada/Backups" };
const bucket: BackupPlace = { kind: "bucket", name: "ducter-backup", at: "https://example.r2.cloudflarestorage.com" };
const WHYS: BackupWhy[] = ["unreachable", "not_there", "key_refused", "no_access", "read_only", "no_bucket", "full", "clock", "not_allowed", "another", "newer", "passphrase", "nothing", "damaged", "bad_place", "in_drive", "region", "no_space", "not_up", "key_gone", "key_shut", "settings_shut", "failed"];
const V = (backup: object, broke?: object) => ({ backup, ...(broke ? { broke } : {}) }) as BackupView;
const now = Date.parse("2026-12-28T09:00:00");
const last = { at: "2026-12-28T03:12:00", sent: 1 };

describe("D1212 which page a view is", () => {
  test("each state has one", () => {
    expect(backupScreen(V({ at: "off", offers: [] }))).toEqual({ id: "places", change: false });
    expect(backupScreen(V({ at: "checking", place: drive }))).toEqual({ id: "checking" });
    expect(backupScreen(V({ at: "passphrase", place: drive }))).toEqual({ id: "pass" });
    expect(backupScreen(V({ at: "first", place: drive }))).toEqual({ id: "status" });
    expect(backupScreen(V({ at: "on", place: drive, last }))).toEqual({ id: "status" });
    expect(backupScreen(V({ at: "on", place: drive, last }), { open: "places" })).toEqual({ id: "places", change: true });
  });

  test("settings that can't be read are never said as off, and choosing a place is what helps", () => {
    const v = V({ at: "shut", offers: [] });
    expect(backupScreen(v)).toEqual({ id: "places", change: false });
    for (const l of ["zh", "en"] as const) {
      expect(rowFacts(strings(l), v, now)).toEqual({ facts: [strings(l).t("bk.why.settings_shut")], bad: true });
      expect(rowValue(strings(l), v)).not.toBe(strings(l).t("setfind.off"));
    }
  });

  test("looking into a backup is a page of its own, only while backups are on; what ended it is said there", () => {
    const broke = { why: "not_there", place: disk } as const;
    expect(backupScreen(V({ at: "on", place: disk, last }), { open: "look" })).toEqual({ id: "look" });
    expect(backupScreen(V({ at: "on", place: disk, last }, broke), { open: "look" })).toEqual({ id: "look", broke });
    expect(backupScreen(V({ at: "off", offers: [] }), { open: "look" })).toEqual({ id: "places", change: false });
  });

  test("a try that ended opens where it can be put right, once", () => {
    for (const why of WHYS)
      for (const place of [drive, disk, folder, bucket]) {
        const v = V({ at: "off", offers: [] }, { why, place });
        const own = (place.kind === "bucket" || place.kind === "folder") && fieldOf(why, place.kind) ? place.kind : "places";
        expect({ why, kind: place.kind, id: backupScreen(v).id }).toEqual({ why, kind: place.kind, id: own });
        expect(backupScreen(v, { shut: brokeKey(v) })).toEqual({ id: "places", change: false });
      }
    // Backups go on under a change that failed, and putting it away goes back to them.
    const v = V({ at: "on", place: drive, last }, { why: "key_refused", place: bucket });
    expect(backupScreen(v)).toMatchObject({ id: "bucket", change: true });
    expect(backupScreen(v, { shut: brokeKey(v) })).toEqual({ id: "status" });
  });

  test("a new passphrase that didn't come to be is said where it was asked for", () => {
    const broke = { why: "unreachable", place: bucket } as const;
    expect(backupScreen(V({ at: "on", place: bucket, last }, broke), { anew: true })).toEqual({ id: "status", broke });
    expect(backupScreen(V({ at: "passphrase", place: bucket }, broke))).toEqual({ id: "pass", broke });
  });
});

describe("D1212 words", () => {
  test("every reason is said with something to do, for every kind of place, in both languages", () => {
    for (const l of ["zh", "en"] as const)
      for (const why of WHYS.filter((w) => w !== "passphrase")) // the passphrase's own field says that one (arr.from.passphrase)
        for (const place of [drive, disk, folder, bucket, undefined])
          for (const mac of [true, false])
            for (const picking of [true, false]) {
              const s = whySaid(strings(l), why, place, { computer: "Ada's MacBook", mac }, picking);
              expect(s.title + s.how).not.toMatch(/bk\.|%s|undefined/);
              expect(why === "failed" || s.title !== strings(l).t("bk.why.failed")).toBe(true);
            }
  });

  test("D1256: a drive: up, still going up, nobody can see; and a day later what to do, by the drive's name", () => {
    const [zh, en] = [strings("zh"), strings("en")];
    const here = { at: "here", of: last.at, files: 14 } as const;
    expect(driveSaid(zh, false, "Google Drive", "Ada", { at: "up" })).toBe("已经传到 Google Drive 了。");
    expect(driveSaid(en, false, "Google Drive", "Ada", { at: "unseen" })).toBe("It's in the Google Drive folder on Ada. Whether it has gone up to Google Drive, I can't see from here, so I always keep an early one too.");
    // Two lots of backups in one bucket: the older one is called by its folder, so nobody deletes the new ones with it.
    const two = (id: string) => ({ ...bucket, at: `https://example.r2.cloudflarestorage.com/ducter-backup/ducter-backup-${id}` });
    const pass = passSaid(zh, { at: "passphrase", place: two("new"), was: two("old"), fresh: true, passphrase: "x" } as never);
    expect([pass.lead.includes("还是放在 ducter-backup 的「ducter-backup-old」"), pass.old![0]!.includes("ducter-backup 的「ducter-backup-old」")]).toEqual([true, true]);
    expect(addressOf(two("new").at)).toBe("https://example.r2.cloudflarestorage.com");
    // What stays there while it doesn't go up; that a full drive needs room is said, not solved by deleting.
    expect(waitsSaid(zh, { at: "here", of: last.at, files: 12 }, false)).toEqual(["还剩 12 个文件没传上去", "新的传上去以前，旧的我都不清理，所以会越来越占地方。"]);
    expect(waitsSaid(en, { at: "here", of: last.at }, false)).toEqual(["The last one that went up stays there."]);
    expect(waitsSaid(en, { at: "here", of: last.at }, true)).toEqual([]);
    expect(flawsSaid(en, { opens: last.at }, drive, { computer: "Ada", mac: true }, now)[0]!.how).toBe("I haven't seen the new one's key file go up to Google Drive, so I'm keeping the old one.");
    expect(driveSaid(zh, true, "Google Drive", "Ada", here)).toStartWith("已放进"); // it is there already
    expect(upSaid(zh, here, "Google Drive", false, now)).toBe("昨晚 3:12 那份还在传，剩 14 个文件");
    expect(upSaid(zh, { at: "here", of: last.at }, "Google Drive", false, now)).toBe("昨晚 3:12 那份还在传");
    expect(upSaid(en, here, "Google Drive", true, now)).toBe("Files still to go up: 14");
    for (const up of [undefined, { at: "up" }, { at: "unseen" }] as const) expect(upSaid(zh, up, "Google Drive", false, now)).toBe("");
    expect(whySaid(zh, "not_up", drive, { computer: "Ada", mac: true })).toEqual({ title: "备份还没全传到 Google Drive", how: "打开 Google Drive，看看登录了没有，是不是暂停了。满了的话，要腾出地方。" });
    expect(whySaid(en, "not_up", { ...drive, app: "icloud", name: "iCloud Drive" }, { computer: "Ada", mac: true }).how).toContain("System Settings");
    // None has left: the row never says a time.
    expect(rowFacts(zh, V({ at: "first", place: drive, up: here, trouble: { why: "not_up", since: last.at } }), now).facts).toEqual([zh.t("bk.first.wait"), "Google Drive"]);
  });

  test("a night that failed is quiet; seven days are not", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      expect(rowFacts(L, V({ at: "on", place: drive, last }), now)).toEqual({ facts: [backupWhen(L, last.at, now), "Google Drive"] });
      expect(rowFacts(L, V({ at: "on", place: drive, last, trouble: { why: "full", since: last.at } }), now).bad).toBeUndefined();
      const long = rowFacts(L, V({ at: "on", place: drive, last: { at: "2026-12-19T03:12:00", sent: 1 }, trouble: { why: "full", since: "2026-12-20T03:10:00", long: true } }), now);
      expect(long).toEqual({ facts: [L.t("bk.long", 9)], bad: true });
      expect(rowValue(L, undefined)).toBe("");
    }
  });

  test("both languages say the same things, with the same blanks, joined by no dots", () => {
    expect(Object.keys(backupWords.en).sort()).toEqual(Object.keys(backupWords.zh).sort());
    for (const [k, zh] of Object.entries(backupWords.zh)) {
      expect({ k, n: backupWords.en[k]!.split("%s").length }).toEqual({ k, n: zh.split("%s").length });
      expect(zh + backupWords.en[k]).not.toContain(" · ");
    }
  });

  test("every word is used", async () => {
    const src = (await Promise.all(["backup-settings.tsx", "backup-places.tsx", "backup-words.ts", "move.tsx", "setfind.ts"].map((f) => Bun.file(new URL(`../src/${f}`, import.meta.url)).text()))).join("\n");
    const made = /^(bk\.(why|do|kind|flaw\.came)\.|bk\.met\.(picture|video|sound|file|about)$|bk\.(in|out)(\.what)?$|arr\.(looking|found)$)/;
    expect(Object.keys(backupWords.zh).filter((k) => !made.test(k) && !src.includes(`"${k.replace(/\.one$/, "")}"`))).toEqual([]);
  });
});

describe("D1212 what isn't as it should be", () => {
  const f = { computer: "Ada's MacBook", mac: true };
  test("a file that can't be read is a quiet line; a loss is not, and the row says it", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const quiet = { skipped: { n: 1, some: ["Private/a.pdf"] } };
      expect(flawsSaid(L, quiet, drive, f, now).map((x) => [x.id, x.loud])).toEqual([["skipped", false]]);
      expect(rowFacts(L, V({ at: "on", place: drive, last, flaws: quiet }), now)).toEqual({ facts: [backupWhen(L, last.at, now), "Google Drive"] });
      for (const flaws of [{ lost: { n: 2, some: ["a", "b"] } }, { gone: [last.at] }]) expect(rowFacts(L, V({ at: "on", place: drive, last, flaws }), now)).toEqual({ facts: [backupWhen(L, last.at, now), L.t("bk.row.lost")] });
      const all = flawsSaid(L, { ...quiet, lost: { n: 2, some: ["a", "saved/logins.json"] }, gone: [last.at, last.at], kept: last.at }, drive, f, now);
      expect(all.map((x) => x.id)).toEqual(["gone", "lost", "kept", "skipped"]);
      expect(all.filter((x) => x.how.includes(L.t("bk.flaw.again"))).map((x) => x.id)).toEqual(["lost"]);
      for (const x of all) expect(x.title + x.how).not.toMatch(/bk\.|%s|undefined/);
      expect(all.at(-1)!.how).toContain("Ada's MacBook"); // the computer's doing, never the place's
    }
  });
  test("names: the first few, sign-ins and cards by what they are, and how many more", () => {
    expect(namesSaid(strings("en"), { n: 6, some: ["a.txt", "saved/logins.json", "saved/cards.json"] })).toEqual(["a.txt", "Saved sign-ins and cards", "and 3 more"]);
    expect(namesSaid(strings("zh"), { n: 1, some: ["a.txt"] })).toEqual(["a.txt"]);
  });
  test("a drive's folder is named with its computer, in each language's own order", () => {
    expect(driveSaid(strings("en"), false, "Google Drive", "Ada's MacBook")).toBe("It's in the Google Drive folder on Ada's MacBook. Google Drive's own app sends it up from there.");
    expect(driveSaid(strings("zh"), false, "Dropbox", "小雨的电脑").replace(/\s/g, "")).toBe("已放进小雨的电脑上的Dropbox文件夹，由Dropbox自己传上去。");
  });
  test("what an arrival says is missing reaches its page", () => {
    const without = { n: 2, some: ["a", "b"] };
    expect(screenOf({ arriving: { at: "received", from: "x", asOf: last.at, entries: 1, copy: true, without } })).toMatchObject({ id: "sure", without });
    expect(screenOf({ arriving: { at: "found", from: "x", place: drive, backups: [], unread: last.at } })).toMatchObject({ id: "found", place: drive, unread: last.at });
  });
  test("reading back that isn't finished for days is said aloud", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const x = flawsSaid(L, { unread: last.at }, drive, f, now);
      expect(x.map((y) => [y.id, y.loud, y.names])).toEqual([["unread", true, undefined]]);
      for (const y of x) expect([y.title.includes("Google Drive"), y.how.includes(backupWhenIn(L, last.at, now)), /%s/.test(y.title + y.how)]).toEqual([true, true, false]);
    }
  });
  test("what didn't read back right may only be on its way: a quiet line, never a loss, and the row says nothing", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const again = { files: { n: 5, some: ["a.jpg", "saved/logins.json"] }, backups: [last.at] };
      const [x] = flawsSaid(L, { again }, drive, f, now);
      expect(x).toMatchObject({ id: "again", loud: false });
      expect(x!.title).toContain("6");
      expect(x!.how).toContain("Google Drive");
      expect(x!.names).toEqual([L.t("bk.flaw.wait.day", backupWhenIn(L, last.at, now)), "a.jpg", L.t("bk.flaw.saved"), L.t("bk.flaw.more", 3)]);
      // A bucket has what it was given at once: nothing is on its way there.
      expect(flawsSaid(L, { again: { backups: [last.at] } }, { ...drive, kind: "bucket" }, f, now)[0]!.how).toBe(L.t("bk.flaw.wait.how.bucket", drive.name));
      expect(flawsSaid(L, { again: { backups: [last.at] } }, drive, f, now)[0]!.title).toBe(L.t("bk.flaw.wait.one", 1));
      expect(flawsSaid(L, { again: { files: { n: 0, some: [] } } }, drive, f, now)).toEqual([]);
      expect(rowFacts(L, V({ at: "on", place: drive, last, flaws: { again } }), now)).toEqual({ facts: [backupWhen(L, last.at, now), "Google Drive"] });
      const all = flawsSaid(L, { again, skipped: { n: 1, some: ["a"] }, kept: last.at, gone: [last.at] }, drive, f, now);
      expect(all.map((y) => y.id)).toEqual(["gone", "kept", "again", "skipped"]);
    }
  });
  test("several folders the passphrase opens: each by its computer, told apart by the folder when that is one name twice", () => {
    const at = (n: string, from: string, id: string) => ({ place: { ...drive, at: `/Users/ada/Google Drive/${n}` }, from, backups: [{ id, at: last.at, entries: 1, bytes: 1 }] });
    const one = at("Ducter Backup", "Ada's MacBook", "a"), two = at("Ducter Backup 2", "studio-server", "b"), three = at("Ducter Backup 3", "Ada's MacBook", "c");
    const s = screenOf({ arriving: { at: "found", ...one, more: [two] } });
    expect(s).toMatchObject({ id: "found", more: [two] });
    expect(foundIn(s as never).map((x) => [x.from, x.folder])).toEqual([["Ada's MacBook", undefined], ["studio-server", undefined]]);
    expect(foundIn({ ...one, more: [two, three] }).map((x) => x.folder)).toEqual(["Ducter Backup", undefined, "Ducter Backup 3"]);
    expect(foundIn(one)).toHaveLength(1);
  });
  test("what a move couldn't bring reaches its pages too", () => {
    const without = { n: 2, some: ["a", "b"] };
    const v = { arriving: { at: "received", from: "x", asOf: last.at, entries: 1, without } } as const;
    expect(screenOf(v, { sure: true })).toMatchObject({ id: "sure", copy: false, without });
    expect(screenOf(v, {}, 60_000)).toMatchObject({ id: "stuck", without });
  });
});

describe("D1212 entries that went bad", () => {
  const say = { whole: (x: string) => (x ? `Dec ${Number(x.slice(8, 10))}, ${x.slice(11, 16)}` : ""), clock: (x: string) => x.slice(11, 16) };
  const day = { entries: 412, from: "2026-12-24T09:10:00", to: "2026-12-24T14:32:00" };
  test("one stretch says when: within a day, over days, in a minute, from the beginning, or not at all", () => {
    const en = (m: object) => lostSaid(strings("en"), [m as typeof day], say).title;
    expect(en(day)).toBe("412 entries of your conversation and tasks, from Dec 24, 09:10 to 14:32, couldn't come back");
    expect(en({ ...day, entries: 1204, to: "2026-12-26T08:05:00" })).toBe("1,204 entries of your conversation and tasks, from Dec 24, 09:10 to Dec 26, 08:05, couldn't come back");
    expect(en({ ...day, entries: 1 })).toBe("1 entry of your conversation and tasks, between Dec 24, 09:10 and 14:32, couldn't come back");
    expect(en({ ...day, to: "2026-12-24T09:10:40" })).toContain(", around Dec 24, 09:10, couldn't");
    expect(en({ entries: 96, to: day.to })).toContain(", before Dec 24, 14:32, couldn't");
    expect(en({ entries: 96, to: "" })).toBe("96 entries of your conversation and tasks couldn't come back");
    expect(lostSaid(strings("zh"), [day], say)).toEqual({ title: "Dec 24, 09:10 到 14:32 之间有 412 条对话和任务记录没能回来" });
  });
  test("several are their sum, and each of them on demand", () => {
    expect(lostSaid(strings("en"), [{ entries: 1, to: day.from }, day], say)).toEqual({
      title: "413 entries of your conversation and tasks couldn't come back",
      stretches: ["Before Dec 24, 09:10: 1\u00a0entry", "From Dec 24, 09:10 to 14:32: 412\u00a0entries"],
    });
  });
  test("a day says what it lacks, and the latest that lacks no entry is offered instead, never one with more files gone", () => {
    const x = (id: string, more: object = {}) => ({ id, at: day.to, entries: 9, bytes: 9, ...more });
    const days = [x("a", { missing: 412 }), x("b", { missing: 412 }), x("c", { without: 2 }), x("d"), x("e")];
    expect(lacksSaid(strings("en"), x("a", { missing: 1, without: 3 }))).toEqual(["3 files missing", "1 entry missing"]);
    expect(wholeInstead(days, days[0], () => false)?.id).toBe("d");
    expect(wholeInstead(days, days[0], (d) => d.id === "d")?.id).toBe("e");
    expect(wholeInstead(days, days[3], () => false)).toBeUndefined();
    expect(wholeInstead(days.slice(0, 2), days[0], () => false)).toBeUndefined();
  });
  test("the page after a backup is brought back has them", () => {
    expect(screenOf({ arriving: { at: "received", from: "x", asOf: day.to, entries: 9, copy: true, missing: [day] } })).toMatchObject({ id: "sure", missing: [day] });
  });
  test("the last page has them from the door, and nothing of it is remembered here; no page says that all of it came unless the door does", () => {
    const at = (more: object, ask = {}, since = 0) => screenOf({ arriving: { from: "x", asOf: day.to, entries: 9, redo: [], ...more } } as never, ask, since);
    expect(at({ at: "arrived", copy: true, missing: [day], without: { n: 1, some: ["a"] } })).toMatchObject({ id: "arrived", copy: day.to, missing: [day], without: { n: 1 } });
    expect(at({ at: "arrived", whole: true })).toMatchObject({ id: "arrived", whole: true });
    // Nothing is said of why: then the page says that it can't tell, never only that something is missing.
    // Only the door says that nobody knows: one that says nothing alarms nobody.
    expect(at({ at: "arrived" })).toEqual(expect.not.objectContaining({ damaged: true }));
    expect(at({ at: "arrived", damaged: true })).toMatchObject({ damaged: true });
    for (const s of [at({ at: "arrived" }), at({ at: "received" }, { sure: true }), at({ at: "received" }, {}, 60_000)]) expect(s).not.toHaveProperty("whole");
  });
  test("what still isn't here since it came back, and a newer backup that turned up: quiet lines, with which ones", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const x = flawsSaid(L, { left: { without: { n: 5, some: ["a.jpg"] }, missing: [{ entries: 3, to: last.at }, day] }, newer: { at: last.at, of: day.to } }, drive, { computer: "x", mac: true }, now);
      expect(x.map((y) => [y.id, y.loud, y.names?.length])).toEqual([["left", false, 2], ["missing", false, 2], ["newer", false, undefined]]);
      for (const y of x) expect(y.title + y.how).not.toMatch(/bk\.|arr\.|%s|undefined/);
      expect(flawsSaid(L, { left: { whole: true } }, drive, { computer: "x", mac: true }, now)).toEqual([]);
    }
  });

  test("what helps is one press away, said once, under the last of what is missing", () => {
    const now = Date.parse("2026-12-20T09:00:00Z");
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const without = { n: 5, some: ["a.jpg"] };
      const missing = [{ entries: 3, to: last.at }];
      const of = (left: object, tried?: object) => flawsSaid(L, { left }, drive, { computer: "x", mac: true }, now, tried as never);
      const both = of({ without, missing, again: true, in: ["NAS", "Dropbox"] });
      expect(both.map((x) => [x.id, x.act?.do])).toEqual([["left", undefined], ["missing", "again"]]);
      expect(both[1]!.how).toContain(L.t("bk.flaw.left.again", drive.name));
      expect(both[1]!.how).toContain(L.t("bk.flaw.in", l === "zh" ? "NAS、Dropbox" : "NAS, Dropbox"));
      // Elsewhere only: there is nothing to press here.
      expect(of({ without, in: ["NAS"] })[0]!.act).toBeUndefined();
      // Another key opens those: choosing the place again wouldn't.
      const old = of({ without, old: [{ name: "NAS", at: "/a" }, { name: "NAS", at: "/b" }] })[0]!;
      expect([old.act, old.how.includes(L.t("bk.flaw.old", "NAS")), old.how.includes(L.t("bk.flaw.in", "NAS"))]).toEqual([undefined, true, false]);
      expect(of({ without, again: true, stuck: true })[0]).toMatchObject({ act: { do: "again" }, how: expect.stringContaining(L.t("bk.flaw.left.stuck", drive.name)) });
      expect(of({ without, again: true }, { at: "asked", files: 0, entries: 0 })[0]!.how).toContain(L.t("bk.flaw.left.none", drive.name));
      // Found: one way on, which starts Ducter over.
      const ready = of({ without, again: true, ready: { files: 4, entries: 0 } });
      expect(ready.map((x) => [x.id, x.act?.label])).toEqual([["left", undefined], ["ready", L.t("bk.flaw.ready.do")]]);
      const [here] = flawsSaid(L, { here: { n: 3, days: ["2026-11-02", "2026-11-04", "2026-11-09"] } }, drive, { computer: "x", mac: true }, now);
      expect([here!.id, here!.loud, here!.act?.do, here!.names?.length]).toEqual(["here", true, "forget", 3]);
      expect(here!.title + here!.how).not.toMatch(/bk\.|%s|undefined/);
    }
  });
  test("what is here as it was once, where the rest is, what lies beside, what never came: each said once, with names", () => {
    const now = Date.parse("2026-12-20T09:00:00Z");
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const of = (left: object) => flawsSaid(L, { left }, drive, { computer: "x", mac: true }, now);
      const older = { n: 7, some: [{ path: "a.md", at: last.at }, { path: "b.db", torn: true as const }, { path: "c" }] };
      const [x, ...none] = of({ older, in: ["NAS", "Dropbox"] });
      expect([x!.id, x!.loud, none.length]).toEqual(["older", false, 0]);
      expect(x!.title).toBe(L.t("bk.flaw.older", 7));
      for (const w of [L.t("bk.flaw.older.how")]) expect(x!.how).toContain(w);
      expect(x!.names).toHaveLength(4);
      expect(x!.names![1]).toBe(L.t("bk.flaw.older.torn", "b.db"));
      expect(of({ came: { n: 3, some: [{ path: "From the backup/apps/a.md", at: last.at }, { path: "From the backup/keys.env", at: last.at, what: "keys" }, { path: "From the backup/saved/p.enc", at: last.at, what: "saved" }] } }).map((x) => [x.id, x.names!.length])).toEqual([["came", 3]]);
      expect(flawsSaid(L, { opens: last.at }, bucket, { computer: "x", mac: true }, now)[0]).toMatchObject({ loud: true, how: L.t("bk.flaw.kept.how.bucket", bucket.name) });
    }
    expect(hereSaid(strings("en"), { ...drive, unsure: true }, "nas")).toBe(strings("en").t("bk.here.unsure"));
    expect(lacksSaid(strings("en"), { id: "a", at: last.at, entries: 1, bytes: 1, older: 1 })).toEqual(["1 file not as it last was"]);
  });
});

describe("D1212 the passphrase page", () => {
  test("a new passphrase: the old one works until the new one is written down", () => {
    expect(strings("en").t("bk.new.ask")).toBe("The new one will open every backup.");
    expect(strings("zh").t("bk.new.ask")).toBe("以后所有备份都用新的打开。");
    for (const l of ["zh", "en"] as const) expect(passSaid(strings(l), { at: "passphrase", place: drive, passphrase: "x", anew: true }).lead).toBe(strings(l).t("bk.new.ask") + (l === "en" ? " " : "") + strings(l).t("bk.new.drive")); // its key file is kept there a while
  });
  test("backups that went elsewhere before: nothing says that the new passphrase opens those", () => {
    const former = [{ name: "Backup Disk", at: "/Volumes/Backup Disk/Ducter Backup a-b-c" }, { name: "Google Drive", at: "/x/My Drive/Ducter Backup d-e-f" }];
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const anew = passSaid(L, { at: "passphrase", place: drive, passphrase: "x", anew: true }, former);
      for (const x of [newAsk(L, drive, former), anew.lead]) expect(x).toBe(L.t("bk.new.ask.here", "Google Drive") + (l === "en" ? " " : "") + L.t("bk.new.drive")); // what must be kept stands on its own
      const said = [formerKeep(L, drive, former), anew.keep!, passSaid(L, { at: "passphrase", place: drive, passphrase: "x" }, former).keep!, passSaid(L, { at: "passphrase", place: bucket, passphrase: "x", fresh: true, was: drive }, former).old!.join()];
      for (const x of said) expect(x).toContain("Backup Disk");
      for (const x of said.slice(0, 3)) expect(x).toContain("Ducter Backup d-e-f"); // of one name: by its folder
      for (const x of said) expect(x).not.toContain(L.t("bk.new.ask").slice(0, 12 + (l === "en" ? 24 : 0)));
    }
  });
  test("at a new place with its own: where backups go meanwhile, and what the old one still opens", () => {
    for (const l of ["zh", "en"] as const) {
      const L = strings(l);
      const said = passSaid(L, { at: "passphrase", place: bucket, passphrase: "x", fresh: true, was: drive });
      expect(said.title).toBe(L.t("bk.pass.anew"));
      expect(said.lead).toContain("ducter-backup");
      expect(said.lead).toContain("Google Drive");
      expect(said.old).toEqual([L.t("bk.fresh.old.named", "Google Drive")]);
      expect(passSaid(L, { at: "passphrase", place: bucket, passphrase: "x", fresh: true }).lead).toBe(L.t("bk.fresh", "ducter-backup"));
      const other = passSaid(L, { at: "passphrase", place: bucket, fresh: true, was: drive });
      expect(other.title).toBe(L.t("bk.pass.else"));
      expect(other.lead).toContain("Google Drive");
      expect(passSaid(L, { at: "passphrase", place: bucket, passphrase: "x" })).toEqual({ title: L.t("bk.pass"), lead: L.t("bk.pass.how") });
    }
  });
  test("one nobody was shown can't have been written down, and that isn't a change that failed", () => {
    const L = strings("en"), f = { computer: "Ada's MacBook", mac: true };
    expect(passWrong(L, { why: "failed", place: bucket }, false, f)!.title).toBe(L.t("bk.pass.unseen"));
    expect(passWrong(L, { why: "failed", place: bucket }, true, f)!.title).toBe(L.t("bk.new.no"));
    expect(passWrong(L, { why: "unreachable", place: bucket }, false, f)!.title).toBe(L.t("bk.new.no"));
    expect(passWrong(L, undefined, false, f)).toBeUndefined();
  });
});

describe("D1212 forgetting", () => {
  test("where backups work, it says when what was forgotten leaves them; a drive keeps its own a while", () => {
    const L = strings("en");
    expect(forgotSaid(L, V({ at: "on", place: bucket, last }))).toBe(L.t("bk.forgot"));
    expect(forgotSaid(L, V({ at: "on", place: drive, last }))).toBe(`${L.t("bk.forgot.week")} ${L.t("bk.forgot.drive")}`);
    for (const v of [undefined, V({ at: "off", offers: [] }), V({ at: "first", place: drive }), V({ at: "on", place: drive, last, trouble: { why: "full", since: last.at } })]) expect(forgotSaid(L, v)).toBe("");
  });
});

describe("the wide Settings' list", () => {
  test("every tab is seen whole in a short window, clear of the fade, and one in sight moves nothing", () => {
    for (const view of [120, 200, 340, 900])
      for (let i = 0; i < 11; i++)
        for (const from of [0, 300, 500]) {
          const y = i * 64, to = railTo(from, view, y, 56);
          expect(y).toBeGreaterThanOrEqual(to);
          expect(y + 56 + 32).toBeLessThanOrEqual(to + view);
          expect(railTo(to, view, y, 56)).toBe(to);
        }
    expect(railTo(0, 340, 64, 56)).toBe(0);
  });
});

describe("D1212 a place that is typed", () => {
  test("a bucket needs all four, and its key leaves the form once it was heard", () => {
    const f = { ...emptyForm(), address: " example.r2.cloudflarestorage.com/ ", bucket: "b", id: "i" };
    expect(formPick("bucket", f)).toBeUndefined();
    f.secret = " made-up ";
    const want = { bucket: { address: "example.r2.cloudflarestorage.com", bucket: "b", id: "i", secret: "made-up" } };
    expect(formPick("bucket", f)).toEqual(want);
    sent(f);
    expect(f.secret).toBe("");
    expect(formPick("bucket", f)).toEqual(want); // another try doesn't ask for it again
    expect(formPick("folder", { ...emptyForm(), folder: "  " })).toBeUndefined();
  });

  test("a region is asked for only when the store wants one and didn't say which, and is sent when given", () => {
    const f = { ...emptyForm(), address: "https://s3.example.com", bucket: "b", id: "i", secret: "made-up" };
    for (const why of [undefined, ...WHYS]) expect(wantsRegion(f, why)).toBe(why === "region");
    expect(fieldOf("region", "bucket")).toBe("region");
    expect(["key_refused", "no_access", "read_only"].map((w) => fieldOf(w as BackupWhy, "bucket"))).toEqual(["key", "bucket", "key"]);
    const trail = { ...bucket, name: "ducter-trail" };
    const says = (w: BackupWhy, picking: boolean | "read") => ((s) => `${s.title}。${s.how}`)(whySaid(strings("zh"), w, trail, { computer: "Ada", mac: true }, picking));
    expect(says("no_access", true)).toBe("这把钥匙进不了 ducter-trail。看看存储桶的名字，还有这把钥匙能不能在里面读和写。");
    expect(says("no_access", "read")).toBe("这把钥匙进不了 ducter-trail。看看存储桶的名字，还有这把钥匙能不能在里面读。");
    expect(says("key_refused", true)).not.toContain("新的"); // a second key fails the same
    // What came up in a conversation, by what the person knows of it.
    const at = new Date(now - 11 * 86_400_000).toISOString();
    const known = { "media/1.jpg": { kind: "picture", at, name: "厨房的新架子.jpg" }, "media/2.png": { kind: "picture", at }, "media/3.mp4": { kind: "video", at, task: true }, "media/4.jpg": { kind: "picture" } } as const;
    const lost = { n: 5, some: [...Object.keys(known), "apps/trip/"], known };
    const named = namesSaid(strings("zh"), lost, now);
    expect(named.join("\n")).not.toContain("media/");
    expect(named).toEqual([expect.stringMatching(/^厨房的新架子\.jpg，.*的对话里$/), expect.stringMatching(/^图片，.*的对话里$/), expect.stringMatching(/^视频，.*的一个任务里$/), "图片，不知道是哪天的", "apps/trip/"]);
    expect(flawsSaid(strings("en"), { grows: at }, bucket, { computer: "Ada", mac: true }, now).map((x) => [x.id, x.loud])).toEqual([["grows", false]]);
    expect(flawsSaid(strings("en"), { grows: at, kept: at }, bucket, { computer: "Ada", mac: true }, now).map((x) => x.id)).toEqual(["kept"]);
    // In a drive the old ones wait for the changed ones: that isn't "I can't delete it".
    expect(flawsSaid(strings("en"), { kept: at }, { kind: "drive", name: "Google Drive", at: "/made-up" } as never, { computer: "Ada", mac: true }, now)[0]!.how).toContain("once the changed ones have reached Google Drive");
    expect(wantsRegion({ ...f, region: "" })).toBe(true); // once asked for, it doesn't leave while it is typed over
    expect(formPick("bucket", { ...f, region: " " })).toEqual({ bucket: { address: "https://s3.example.com", bucket: "b", id: "i", secret: "made-up" } });
    expect(formPick("bucket", { ...f, region: " eu-west-1 " })).toMatchObject({ bucket: { region: "eu-west-1" } });
    expect(wantsRegion({ ...f, region: "eu-west-1" })).toBe(true);
  });
});
