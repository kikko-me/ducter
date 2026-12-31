// D1256 (design/backup.md "A folder is not a drive"): a drive's app takes away what is gone here, also while it sends
// nothing new. So nothing goes from its folder before what stands for it was seen to have left: what the cloud holds
// always opens with a passphrase the person has, and is no older than what the page says. Every drive here is made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { bringBack, lookBack } from "../src/backup-back.ts";
import { confirmLock, type EngineOpts, flawsOf, handOver, newLock, readConfig, readStatus, runBackup, settlePlace, setUpBackup, stopBackups, writeConfig } from "../src/backup-home.ts";
import { type Cloud, readUp, standing } from "../src/backup-up.ts";
import { openLog } from "../src/log.ts";
import { arrive, settleMove } from "../src/move-state.ts";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 1, 2);
const at = (day: number) => T0 + day * DAY;
const iso = (day: number) => new Date(at(day)).toISOString();
let dir: string;
const fast: EngineOpts = { share: 1, pieceBytes: 2000, places: { home: "/nonexistent", mounts: "" }, store: { tries: 1, waitMs: 5 } };
beforeEach(() => void mkdirSync(join((dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-drive-")))), "disk")));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const say = (d: string, n: number) => ((l) => (Array.from({ length: n }, (_, i) => l.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `word ${i}` } } as never)), l.close()))(openLog({ path: join(d, "ducter.db"), persona: "p" }));
const filesIn = (r: string) => (existsSync(r) ? (readdirSync(r, { recursive: true }) as string[]).filter((x) => !basename(x).startsWith(".") && statSync(join(r, x)).isFile()) : []);

/** A home whose backups go to a drive's folder, and the cloud behind it. */
async function drive() {
  const d = join(dir, "home");
  mkdirSync(d), say(d, 20);
  const set = await setUpBackup(d, { folder: join(dir, "disk") }, { ...fast, now: () => at(-1) });
  if (!set.ok) throw new Error(set.why);
  const c = readConfig(d)!;
  writeConfig(d, { ...c, on: { ...c.on!, place: { ...c.on!.place, kind: "drive" } } });
  const root = (c.on!.where as { root: string }).root;
  const sky = join(dir, "cloud", basename(root));
  /** `full`: it takes away what is gone here, and nothing new. `mute`: what it says of a file is nothing; `away`: of the folder as well. */
  const is = { full: false, how: undefined as undefined | "mute" | "away" };
  const cloud: Cloud = (p) => (is.how === "away" ? undefined : p === root || is.how ? { synced: true } : { synced: true, up: existsSync(join(sky, p.slice(root.length + 1))) });
  const sync = () => {
    const here = filesIn(root);
    for (const x of filesIn(sky)) if (!here.includes(x)) rmSync(join(sky, x));
    if (!is.full) for (const x of here) mkdirSync(dirname(join(sky, x)), { recursive: true }), cpSync(join(root, x), join(sky, x), { preserveTimestamps: true });
  };
  const look = (day: number) => readUp(d, { now: () => at(day), cloud });
  const says = (day: number) => standing(d, readStatus(d), readConfig(d), at(day));
  return {
    d, root, sky, is, cloud, sync, look, says,
    words: set.passphrase!,
    async night(day: number) {
      say(d, 2);
      const r = await runBackup(d, { ...fast, cloud, now: () => at(day) });
      if (!r.ok) throw new Error(JSON.stringify(r));
      sync();
      await look(day);
    },
    async relock(day: number): Promise<string> {
      const r = await newLock(d, { ...fast, now: () => at(day) });
      if (!r.ok) throw new Error(r.why);
      handOver(d), confirmLock(d);
      await settlePlace(d, fast);
      return r.passphrase!;
    },
    /** The newest backup whoever has these words gets from the cloud, brought back whole. */
    async inCloud(words: string): Promise<string> {
      const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "cloud") }, words, fast);
      if (!l.ok) return l.why;
      const to = join(dir, `back-${Math.random()}`);
      const r = await bringBack({ ...fast, now: () => at(99), dataDir: to, at: l.at, passphrase: words, id: l.backups[0]!.id, machine: "x" });
      return r.ok && !r.without && !r.missing ? r.at : `not whole: ${JSON.stringify(r)}`;
    },
  };
}
const T = 60_000;

for (const anew of [false, true])
  test(`a full drive that still takes away what is gone here: nothing goes${anew ? ", nor what the old passphrase opens it with" : ""}`, async () => {
    const h = await drive();
    await h.night(0);
    expect(h.says(0)).toEqual({ last: { at: iso(0), sent: expect.any(Number) }, up: { at: "up" } });
    h.is.full = true;
    const fresh = anew ? await h.relock(0.5) : undefined;
    for (let day = 1; day <= 24; day++) {
      await h.night(day);
      if (day % 4) continue;
      expect(await h.inCloud(h.words)).toBe(iso(0));
      expect(h.says(day)).toMatchObject({ last: { at: iso(0) }, up: { at: "here", of: iso(day) }, trouble: { why: "not_up" } });
    }
    const n = () => filesIn(h.root).filter((x) => x.startsWith("m/")).length;
    expect(n()).toBe(25); // it grows, and the page says that the drive needs room
    // There is room again: the newest is up, old ones thin out, and what the old passphrase opens goes after its nights.
    h.is.full = false;
    for (let day = 25; day <= 34; day++) await h.night(day);
    expect(n()).toBeLessThan(16);
    expect(await h.inCloud(fresh ?? h.words)).toBe(iso(34));
    if (fresh) expect(await h.inCloud(h.words)).toBe("passphrase");
  }, T);

test("what was sent keeps its days among what was sent, also when newer ones that aren't take them", async () => {
  const h = await drive();
  for (let day = 0; day <= 6; day++) await h.night(day);
  h.is.full = true;
  for (let day = 7; day <= 30; day++) await h.night(day);
  expect(filesIn(h.sky).filter((x) => x.startsWith("m/")).length).toBe(7);
  expect(await h.inCloud(h.words)).toBe(iso(6));
}, T);

test("something is forgotten while the drive is full: the old words go once what is left of them has gone up, nobody else's with them, and until then it is said", async () => {
  const h = await drive();
  const tell = (n: string) => ((l) => (l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: n, from: "claude-code", words: `go on with ${n}`, draft: n, path: `/h/${n}` }], looked: ["claude-code"], look: true } } } as never), l.close()))(openLog({ path: join(h.d, "ducter.db"), persona: "p" }));
  tell("alpha"), tell("beta"), tell("gamma");
  await h.night(0);
  const words = () => filesIn(h.sky).filter((x) => /^f\/(?!0{32})/.test(x)).length;
  expect(words()).toBe(3);
  h.is.full = true;
  for (const [day, n] of [[1, "alpha"], [2, "beta"]] as const) {
    ((l) => (l.forget!({ home: "/h", folder: `/h/${n}` }), l.close()))(openLog({ path: join(h.d, "ducter.db"), persona: "p" }));
    await h.night(day);
    expect(words()).toBe(3);
  }
  expect(flawsOf(readStatus(h.d), at(9))?.kept).toBe(iso(1));
  h.is.full = false;
  await h.night(3), await h.night(4), await h.night(5);
  expect(readStatus(h.d).flaws?.kept).toBeUndefined(); // nothing that was forgotten is there still
  expect(filesIn(h.sky).sort()).toEqual(filesIn(h.root).sort());
  expect(filesIn(h.root).filter((x) => /^f\/(?!0{32})/.test(x)).length).toBe(3); // each once, under its name of now
}, T);

/** One entry that tells of two folders; one of them is forgotten, so its words are written anew. */
async function halfForgotten(silent: boolean) {
  const h = await drive();
  if (silent) h.is.how = "away";
  const log = (f: (l: ReturnType<typeof openLog>) => unknown) => ((l) => (f(l), l.close()))(openLog({ path: join(h.d, "ducter.db"), persona: "p" }));
  log((l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: ["alpha", "beta"].map((n) => ({ id: n, from: "claude-code", words: `go on with ${n}`, draft: n, path: `/h/${n}` })), looked: ["claude-code"], look: true } } } as never));
  await h.night(0);
  const old = filesIn(h.root).filter((x) => /^f\/(?!0{32})/.test(x));
  expect(old).toHaveLength(1);
  log((l) => l.forget!({ home: "/h", folder: "/h/alpha" }));
  return { h, old: old[0]! };
}
for (const how of ["fine", "shut", "spoilt"] as const)
  for (const sees of ["is full", "says nothing"] as const)
    test.if(how !== "shut" || process.getuid?.() !== 0)(`something is forgotten, its old words are ${how} here and the drive ${sees}: while the cloud has them it is said`, async () => {
      const { h, old } = await halfForgotten(sees === "says nothing");
      const [path, up] = [join(h.root, old), join(h.sky, old)];
      const whole = readFileSync(up);
      h.is.full = sees === "is full";
      if (how === "spoilt") writeFileSync(path, Buffer.from(whole).map((x, i) => (i === 40 ? x ^ 1 : x)));
      utimesSync(path, at(0) / 1000, at(0) / 1000); // the time of the night that wrote it
      if (how === "shut") chmodSync(path, 0);
      const has: boolean[] = [];
      for (let day = 1; day <= (h.is.full ? 8 : 40); day++) {
        // What went bad here went bad on this disk: the drive has what it was given.
        say(h.d, 1);
        const r = await runBackup(h.d, { ...fast, cloud: h.cloud, now: () => at(day) });
        expect(r.ok).toBe(true);
        if (!h.is.full) for (const x of filesIn(h.sky)) if (!existsSync(join(h.root, x))) rmSync(join(h.sky, x));
        if (!h.is.full) for (const x of filesIn(h.root)) if (!existsSync(join(h.sky, x))) mkdirSync(dirname(join(h.sky, x)), { recursive: true }), cpSync(join(h.root, x), join(h.sky, x));
        await h.look(day);
        has.push(existsSync(up) && readFileSync(up).equals(whole));
        expect({ day, unsaid: has.at(-1)! && !readStatus(h.d).flaws?.kept }).toEqual({ day, unsaid: false });
      }
      // A drive that is full keeps them to the end. One that says nothing has them for the nights in which they can't be read here.
      if (h.is.full) expect(has.at(-1)).toBe(true);
      else if (how !== "fine") expect(has.slice(0, 3)).toEqual([true, true, true]);
      if (!h.is.full && !has.at(-1)) expect(readStatus(h.d).flaws?.kept).toBeUndefined();
    }, T);

/** They are of an entry this home no longer has, as it was put back from before that. */
for (const how of ["fine", "shut", "spoilt", "hidden till day 5"] as const)
  test.if(how !== "shut" || process.getuid?.() !== 0)(`something is forgotten that is in the backups only, its words are ${how} here and whole in the cloud: that is said for as long`, async () => {
    const h = await drive();
    await h.night(0);
    cpSync(join(h.d, "ducter.db"), `${h.d}.before`);
    const log = (f: (l: ReturnType<typeof openLog>) => unknown) => ((l) => (f(l), l.close()))(openLog({ path: join(h.d, "ducter.db"), persona: "p" }));
    log((l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: "a", from: "claude-code", words: "go on", draft: "a", path: "/h/a" }], looked: ["claude-code"], look: true } } } as never));
    await h.night(1);
    const [old] = filesIn(h.root).filter((x) => /^f\/(?!0{32})/.test(x));
    const [path, whole] = [join(h.root, old!), readFileSync(join(h.sky, old!))];
    for (const x of ["", "-wal", "-shm"]) rmSync(join(h.d, `ducter.db${x}`), { force: true });
    cpSync(`${h.d}.before`, join(h.d, "ducter.db"));
    log((l) => l.forget!({}));
    h.is.full = true; // nothing leaves the cloud any more
    if (how === "spoilt") writeFileSync(path, Buffer.from(whole).map((x, i) => (i === 40 ? x ^ 1 : x))), utimesSync(path, at(1) / 1000, at(1) / 1000);
    if (how === "shut") chmodSync(path, 0);
    const hidden = how.startsWith("hidden");
    if (hidden) renameSync(path, `${h.d}.hidden`);
    const seen: unknown[] = [];
    for (let day = 2; day <= 9; day++) {
      if (hidden && day === 5) mkdirSync(dirname(path), { recursive: true }), renameSync(`${h.d}.hidden`, path); // nobody can know of it before
      const r = await runBackup(h.d, { ...fast, cloud: h.cloud, now: () => at(day) });
      seen.push({ day, ok: r.ok, here: existsSync(path), sky: existsSync(join(h.sky, old!)), kept: Boolean(readStatus(h.d).flaws?.kept) });
    }
    expect(seen).toEqual(seen.map((x) => ({ ...(x as { day: number }), ok: true, kept: !hidden || (x as { day: number }).day >= 5 })));
  }, T);

const db = (d: string, f: (l: ReturnType<typeof openLog>) => unknown) => ((l) => (f(l), l.close()))(openLog({ path: join(d, "ducter.db"), persona: "p" }));
/** An entry that only the backups have: this home was put back from before it. */
async function onlyThere(h: Awaited<ReturnType<typeof drive>>, first = false) {
  if (!first) await h.night(0);
  cpSync(join(h.d, "ducter.db"), `${h.d}.before`);
  db(h.d, (l) => l.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: [{ id: "a", from: "claude-code", words: "go on", draft: "a", path: "/h/a" }], looked: ["claude-code"], look: true } } } as never));
  await h.night(1);
  const [old] = filesIn(h.root).filter((x) => /^f\/(?!0{32})/.test(x));
  utimesSync(join(h.root, old!), at(1) / 1000, at(1) / 1000);
  for (const x of ["", "-wal", "-shm"]) rmSync(join(h.d, `ducter.db${x}`), { force: true });
  cpSync(`${h.d}.before`, join(h.d, "ducter.db"));
  return old!;
}
const note = (h: Awaited<ReturnType<typeof drive>>, bytes: string) => { const p = join(h.root, "f", "0".repeat(32)); mkdirSync(p, { recursive: true }); writeFileSync(join(p, "ab".repeat(32)), bytes); };
for (const how of ["full", "away"] as const)
  test(`another's note of a forget is lost, the drive is ${how}: the words it may be about are still in the cloud, and that is said`, async () => {
    const h = await drive();
    if (how === "away") h.is.how = "away";
    const old = await onlyThere(h, how === "away");
    note(h, "damaged");
    if (how === "full") h.is.full = true;
    const unsaid: number[] = [];
    for (let day = 2; day <= 40; day++) {
      await h.night(day);
      const s = readStatus(h.d).flaws;
      const inSky = existsSync(join(h.sky, old));
      if (inSky && !s?.kept) unsaid.push(day);
    }
    expect(unsaid).toEqual([]);
  }, T);

test("a folder nobody can tell to be a drive's: the forgotten words have bad bytes here and are whole in the cloud, and that is said", async () => {
  const h = await drive();
  const c = readConfig(h.d)!;
  writeConfig(h.d, { ...c, on: { ...c.on!, place: { ...c.on!.place, kind: "folder" } } });
  const old = await onlyThere(h);
  db(h.d, (l) => l.forget!({}));
  h.is.full = true;
  const p = join(h.root, old);
  writeFileSync(p, Buffer.from(readFileSync(p)).map((x, i) => (i === 40 ? x ^ 1 : x))), utimesSync(p, at(1) / 1000, at(1) / 1000);
  const unsaid: number[] = [];
  for (let day = 2; day <= 14; day++) {
    await h.night(day);
    if (existsSync(join(h.sky, old)) && !readStatus(h.d).flaws?.kept) unsaid.push(day);
  }
  expect(unsaid).toEqual([]);
}, T);

test("the old key file counts its nights from when the new one was seen up, not from when it was made", async () => {
  const h = await drive();
  await h.night(0);
  h.is.full = true;
  const fresh = await h.relock(0.5);
  for (let day = 1; day <= 12; day++) await h.night(day);
  h.is.full = false;
  h.sync(); // by now both are up
  for (let day = 13; day <= 19; day++) await h.night(day);
  expect(await h.inCloud(h.words)).toBe(iso(19));
  await h.night(20), await h.night(21);
  expect(await h.inCloud(h.words)).toBe("passphrase");
  expect(await h.inCloud(fresh)).toBe(iso(21));
}, T);

test("a new passphrase whose key files haven't gone up: not all is, and it is late from then", async () => {
  const h = await drive();
  await h.night(0);
  h.is.full = true;
  await h.relock(9.5);
  expect(h.says(9.5)).toMatchObject({ last: { at: iso(0) }, up: { at: "here" } }); // before anybody looked
  expect(h.says(9.5).trouble).toBeUndefined();
  await h.look(9.6);
  expect(h.says(9.6)).toMatchObject({ last: { at: iso(0) }, up: { at: "here", files: 2 } });
  expect(h.says(10).trouble).toBeUndefined();
  expect(h.says(10.7).trouble).toEqual({ why: "not_up", since: iso(9.6) });
  h.is.full = false;
  h.sync(), await h.look(10.8);
  expect(h.says(10.8)).toMatchObject({ up: { at: "up" } });
}, T);

for (const how of ["mute", "away"] as const)
  test(`a drive that falls silent (${how}): the last one known to have left stays the last one, stays there, and a day later it is said`, async () => {
    const h = await drive();
    await h.night(0), await h.night(1);
    h.is.how = how;
    h.is.full = true; // and it isn't sending either, which nobody can see
    await h.look(1.5);
    expect(h.says(1.5)).toMatchObject({ last: { at: iso(1) }, up: { at: "here" } });
    expect(h.says(1.5).trouble).toBeUndefined();
    const fresh = await h.relock(1.6);
    for (let day = 2; day <= 30; day++) await h.night(day);
    expect(h.says(30)).toMatchObject({ last: { at: iso(1) }, up: { at: "here", of: iso(30) }, trouble: { why: "not_up", long: true } });
    expect(await h.inCloud(h.words)).toBe(iso(1));
    expect(filesIn(h.root).filter((x) => x.startsWith("m/")).length).toBeLessThan(16); // that could go on for ever, so the rest thins out
    // It answers again.
    h.is.how = undefined, h.is.full = false;
    for (let day = 31; day <= 42; day++) await h.night(day);
    expect(h.says(42)).toEqual({ last: { at: iso(42), sent: expect.any(Number) }, up: { at: "up" } });
    expect(await h.inCloud(fresh)).toBe(iso(42));
    expect(await h.inCloud(h.words)).toBe("passphrase");
  }, T);

test("where nobody can say what has left (Windows, Linux): the first one stays, and what opens it, and the page says that the old passphrase does", async () => {
  const h = await drive();
  h.is.how = "away";
  await h.night(0);
  h.is.full = true;
  await h.relock(0.5);
  for (let day = 1; day <= 40; day++) await h.night(day);
  expect(h.says(40)).toEqual({ last: { at: iso(40), sent: expect.any(Number) }, up: { at: "unseen" } });
  expect(await h.inCloud(h.words)).toBe(iso(0));
  expect(filesIn(h.root).filter((x) => x.startsWith("m/")).length).toBeLessThan(16);
  expect(flawsOf(readStatus(h.d), at(40))?.opens).toBeTruthy();
}, T);

test("turned off: the last one is the last that left; that one was made and never did keeps the place known", async () => {
  const h = await drive();
  await h.night(0);
  h.is.full = true;
  await h.night(1);
  stopBackups(h.d);
  expect(readConfig(h.d)!.left).toMatchObject({ last: iso(0), made: iso(1) });
}, T);

test("right after it came back from a drive nothing is a warning before the first look has ended", async () => {
  const h = await drive();
  await h.night(0);
  const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "disk") }, h.words, fast);
  if (!l.ok) throw new Error(l.why);
  const to = join(dir, "new");
  const r = await bringBack({ ...fast, now: () => at(9), dataDir: to, at: { ...l.at, place: { ...l.at.place, kind: "drive" } }, passphrase: h.words, id: l.backups[0]!.id, machine: "x" });
  expect(r).toMatchObject({ ok: true });
  arrive(to, at(9)), settleMove(to);
  const says = () => standing(to, readStatus(to), readConfig(to), at(9));
  expect(says()).toEqual({ last: { at: iso(0), sent: 0 }, look: true });
  await readUp(to, { now: () => at(9), cloud: h.cloud });
  expect(says()).toEqual({ last: { at: iso(0), sent: 0 }, up: { at: "up" } });
}, T);

test("a file that is only in the cloud and doesn't come is one that can't be had now, never a damaged one", async () => {
  const h = await drive();
  await h.night(0);
  const kinds = { all: /./, pieces: /^p\//, lists: /^m\//, keys: /^key-/, "one piece in three": /^p\/[0-4]/ };
  for (const [what, is] of Object.entries(kinds)) {
    const gone = filesIn(h.root).filter((x) => is.test(x)).map((x) => [join(h.root, x), join(h.root, dirname(x), `.${basename(x)}.icloud`)] as const);
    expect(gone.length).toBeGreaterThan(0);
    for (const [a, b] of gone) renameSync(a, b);
    const l = await lookBack(join(dir, "nobody"), { folder: join(dir, "disk") }, h.words, { ...fast, folder: { waitMs: 1 } });
    const r = l.ok ? await bringBack({ ...fast, folder: { waitMs: 1 }, now: () => at(3), dataDir: join(dir, `n-${what}`), at: l.at, passphrase: h.words, id: l.backups[0]!.id, machine: "x" }) : l;
    if (what !== "one piece in three" || !r.ok) expect([what, r]).toEqual([what, { ok: false, why: "unreachable" }]);
    else expect(r.damaged).toBeUndefined();
    for (const [a, b] of gone) renameSync(b, a);
  }
}, T);
