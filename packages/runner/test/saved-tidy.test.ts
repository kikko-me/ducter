// D1303: how long saved work is kept, on real saves made by the real pass: 90 days once its task is over, 30 at least when room is
// short, the oldest first and no more than is needed; written down first; never one of a task that goes on or is held.
// About 5 s: each save is a real clone, saved and removed by git, which is what shows that its commits leave the shared repository.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { copiesBack, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { lockWaits } from "../src/saved-lock.ts";
import { unreadable } from "../src/save-store.ts";
import { type SavedAsk, savedOrder, tidySaved } from "../src/saved-tidy.ts";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const MB = 1024 ** 2;
const GB = 1024 ** 3;
const T0 = Date.now();
let d = "", data = "", origin = "";
const g = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a]);
  if (!r.success) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
};
/** A task's copy with a commit of its own and a file of `mb`, cleared on `day`: its work is saved that day, and seen (`seen`) by a pass the same day. */
async function saved(task: string, day: number, mb = 1, committed = false, seen = true) {
  if (seen) await fill(day);
  const at = join(data, "scratch", task, "app");
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", origin, at);
  g(at, "remote", "set-url", "origin", "https://example.com/acme/site.git");
  writeFileSync(join(at, "b.txt"), committed ? randomBytes(mb * MB) : `${task}\n`);
  g(at, "add", ".");
  g(at, "commit", "-qm", `only ${task}`);
  if (!committed) writeFileSync(join(at, "big.bin"), randomBytes(mb * MB));
  const r = await tidyCopies(data, { now: T0 + day * DAY, used: async () => [] });
  expect(r.gone.map((c) => c.task)).toEqual([task]);
  if (seen) await pass(day, { open: ALL });
  return at;
}
const ROOM = { free: 500 * GB, total: 1000 * GB };
const ALL = ["t1", "t2", "t3", "t4"];
let last: number | undefined;
const pass = (day: number, o: SavedAsk = {}) => ((last = day), tidySaved(data, { now: T0 + day * DAY, open: [], known: ALL, disk: async () => ROOM, ...o }));
/** The days up to `day`, while every task still goes on: nothing is written down. */
async function fill(day: number) {
  for (let t = last === undefined ? day - 0.5 : last + 1; t < day; t += 1) await pass(t, { open: ALL });
}
const names = async () => (await savedCopies(data)).map((s) => s.task).sort();
beforeEach(() => {
  last = undefined;
  d = realpathSync(mkdtempSync(join(tmpdir(), "savedtidy-")));
  data = join(d, "data");
  origin = join(d, "origin.git");
  const seed = join(d, "seed");
  mkdirSync(join(data, "saved-work", "none"), { recursive: true }); // a folder, so that its clock is read from the first pass on
  mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "one\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "first");
  g(d, "clone", "-q", "--bare", seed, origin);
});
afterEach(() => rmSync(d, { recursive: true, force: true }));
const posix = process.platform === "win32" ? test.skip : test;
/** The book's times are the passes' own. */
const H = 1 / 24;
/** The days go by, as they do on a computer that is on: a pass now and then, so its clock never jumps. */
async function until(day: number, from: number, o: SavedAsk = {}) {
  for (let t = from; t < day; t += 1) await pass(t, o);
  return pass(day, o);
}

posix("with room: 90 full days, written down first, and then its commits are gone from the shared repository too", async () => {
  await saved("t1", 10);
  const tip = (await savedCopies(data, "t1"))[0]!.tip!;
  const bare = join(data, "saved-work/copies.git");
  expect((await until(39, 11)).savedWould).toBeUndefined();
  expect((await pass(40)).savedWould).toMatchObject([{ task: "t1", at: new Date(T0 + 10 * DAY).toISOString() }]); // its 30th day, for a disk that runs low
  const r = await until(99.9, 41);
  expect([r.savedWould, r.savedGoes, await names()]).toEqual([undefined, { n: 1, bytes: expect.any(Number), from: new Date(T0 + 100 * DAY).toISOString() }, ["t1"]]); // said once
  await pass(100);
  expect(await names()).toEqual([]);
  expect(Bun.spawnSync(["git", "--git-dir", bare, "cat-file", "-e", tip]).success).toBe(false);
  const book = JSON.parse(readFileSync(join(data, "tidy-book.json"), "utf8"));
  expect(book.gone).toMatchObject([{ task: "t1", path: "app", saved: new Date(T0 + 10 * DAY).toISOString() }]);
});

posix("the first pass that sees it only says so, however old it is; and a clock that jumped isn't believed for some hours", async () => {
  await saved("t1", 10);
  await fill(105);
  expect((await pass(105)).savedWould?.length).toBe(1);
  await pass(105 + H / 2), await pass(20), await pass(20 + 7 * H); // the clock is set back
  await pass(300), await pass(300 + H), await pass(300 + 7 * H); // and months ahead: days nobody saw go by are no days kept
  expect(await names()).toEqual(["t1"]);
});

posix("short of room: the oldest first, only until there is room, and nothing before its 30 full days", async () => {
  for (const [t, day] of [["t1", 10], ["t2", 20], ["t3", 30], ["t4", 69]] as const) await saved(t, day, 3);
  let free = 99 * GB; // its room is 100 GB
  const disk = async () => ({ free, total: 1000 * GB });
  expect((await pass(70, { disk })).savedWould?.map((s) => s.task)).toEqual(["t1", "t2", "t3"]);
  expect(await names()).toEqual(["t1", "t2", "t3", "t4"]); // only written down, however short
  // 4 MB are missing, and the disk's own reading never moves (a snapshot holds what went): it stops at what it took itself.
  free = 100 * GB - 4 * MB;
  await pass(70.5, { disk });
  expect(await names()).toEqual(["t3", "t4"]);
  // Room again: nothing more goes before its 90 days.
  free = 100 * GB;
  await pass(71, { disk });
  expect(await names()).toEqual(["t3", "t4"]);
  free = 0;
  await pass(72, { disk });
  expect(await names()).toEqual(["t4"]); // three days old
  await until(105, 73, { disk: async () => undefined }); // 36 days old, on a disk that can't be read
  expect(await names()).toEqual(["t4"]);
});

posix("its days count from when a clock that is believed first saw it: one saved while the clock was far behind is kept its 30 days all the same; a task this home doesn't know keeps its own", async () => {
  await saved("t1", 100, 1, false, false); // the clock said so; it is day 200
  const disk = async () => ({ free: GB, total: 1000 * GB });
  await until(229, 200, { disk });
  expect(await names()).toEqual(["t1"]);
  await until(290, 230, { disk, known: ["t2"] });
  expect(await names()).toEqual(["t1"]);
  await until(292, 291, { disk, known: ["t1"] });
  expect(await names()).toEqual([]);
});

posix("a clock put right after days of being wrong: what it saw counts anew", async () => {
  await saved("t1", 100);
  await until(110, 101);
  const disk = async () => ({ free: GB, total: 1000 * GB });
  await until(209, 190, { disk }); // ten days before the jump, nineteen since
  expect(await names()).toEqual(["t1"]);
  await until(213, 210, { disk });
  expect(await names()).toEqual([]);
});

posix("an earlier Ducter's shallow repository beside the one that took over: both count as saved work, and making room stops as soon as either gave enough", async () => {
  await saved("t1", 10, 5, true);
  const bare = join(data, "saved-work/copies.git");
  writeFileSync(join(bare, "shallow"), `${g(origin, "rev-parse", "HEAD")}\n`);
  await saved("t2", 20, 5, true);
  expect(existsSync(join(data, "saved-work/copies-full.git"))).toBe(true);
  let free = 500 * GB;
  const disk = async () => ({ free, total: 1000 * GB });
  const first = await until(60, 21, { disk });
  expect([first.savedBytes! > 10 * MB, await names()]).toEqual([true, ["t1", "t2"]]);
  free = 100 * GB - 4 * MB;
  const r = await pass(60.5, { disk });
  expect([await names(), r.savedBytes! < 6 * MB]).toEqual([["t2"], true]);
}, 30_000);

posix("what stays: a task that goes on or is held, a home that doesn't say, an age nobody can read, a clock in the future, one just asked for", async () => {
  const at = await saved("t1", 10);
  const file = join(data, "saved-work", (await savedCopies(data, "t1"))[0]!.id, "copy.json");
  const was = readFileSync(file, "utf8");
  await fill(101);
  const book = join(data, "tidy-book.json");
  const seen = readFileSync(book, "utf8");
  const twice = async (o: SavedAsk = {}) => (writeFileSync(book, seen), await pass(101, o), await pass(101 + 7 * H, o), (await names()).length || existsSync(file));
  const disk = async () => ({ free: 0, total: 1000 * GB });
  expect(await twice({ open: ["t1"], disk })).toBeTruthy();
  expect(await twice({ open: undefined, disk })).toBeTruthy();
  expect(await twice({ known: undefined, disk })).toBeTruthy(); // a home from before says who goes on, not whom it knows
  for (const text of [was.replace(/"savedAt":"[^"]*"/, '"savedAt":"some day"'), was.replace(/"(at|savedAt)":"[^"]*",?/g, "").replace(/,}$/, "}"), was.replace(/"savedAt":"[^"]*"/, `"savedAt":"${new Date(60_000).toISOString()}"`), was.replace(/"savedAt":"[^"]*"/, `"savedAt":"${new Date(T0 + 500 * DAY).toISOString()}"`), "{"]) {
    writeFileSync(file, text);
    expect(await twice({ disk })).toBeTruthy();
  }
  writeFileSync(file, was), writeFileSync(book, seen);
  expect((await pass(101, { plan: true })).savedWould?.map((s) => s.task)).toEqual(["t1"]);
  await pass(101);
  const going = pass(101 + 7 * H, { disk: async () => ((await copiesBack(data, "t1")), { free: 0, total: 1000 * GB }) }); // asked for while the pass is under way
  await going;
  expect([existsSync(join(at, "big.bin")), (await names()).length]).toEqual([true, 1]);
});

posix("put back once and cleared again: both saves keep their own time", async () => {
  const at = await saved("t1", 10);
  await copiesBack(data, "t1");
  writeFileSync(join(at, "b.txt"), "second\n");
  await fill(50);
  await tidyCopies(data, { now: T0 + 50 * DAY, used: async () => [] });
  await until(99, 50);
  expect(await names()).toEqual(["t1", "t1"]);
  await pass(100);
  expect((await savedCopies(data)).map((s) => s.at)).toEqual([new Date(T0 + 50 * DAY).toISOString()]);
  await copiesBack(data, "t1");
  expect(readFileSync(join(at, "b.txt"), "utf8")).toBe("second\n");
});

test("the order is by when it was saved, to the full day", () => {
  const all = [40, 95, 29.99, 30, 90, 89.99, -5, Number.NaN].map((age) => ({ at: T0 - age * DAY, age }));
  const { due, spare } = savedOrder(all, T0);
  expect([due.map((x) => x.age), spare.map((x) => x.age)]).toEqual([[95, 90], [89.99, 40, 30]]);
});

// Git drops what it found unnamed when it began. A save that finds its commits still lying there takes them for its own: both at once, in two processes, and they were gone with the copy (so until D1303's lock).
posix("another Ducter's git is dropping what an expired save had: a copy with the same commits stays until that is done", async () => {
  const src = join(d, "src");
  g(d, "clone", "-q", origin, src);
  g(src, "remote", "set-url", "origin", "https://example.com/acme/site.git");
  for (let i = 0; i < 120; i++) writeFileSync(join(src, `b${i}.txt`), `both ${i}\n`); // from 100 objects on a fetch stays one pack, which goes whole; loose ones are asked about once more
  g(src, "add", "."), g(src, "commit", "-qm", "both");
  const lay = (task: string) => (mkdirSync(join(data, "scratch", task), { recursive: true }), Bun.spawnSync(["cp", "-Rp", src, join(data, "scratch", task, "app")]), join(data, "scratch", task, "app"));
  const clear = (day: number) => tidyCopies(data, { now: T0 + day * DAY, used: async () => [] });
  await fill(10);
  lay("t1");
  await clear(10), await pass(10, { open: ALL });
  await until(99.9, 11);
  // Git's own git: what packs the objects stops once it has seen which are named.
  const real = Bun.spawnSync(["git", "--exec-path"]).stdout.toString().trim();
  const exec = join(d, "exec"), mark = join(d, "hold");
  mkdirSync(exec);
  for (const n of readdirSync(real)) if (n !== "git") symlinkSync(join(real, n), join(exec, n));
  writeFileSync(join(exec, "git"), `#!/bin/sh\n"${join(real, "git")}" "$@"; r=$?\nfor a; do if [ "$a" = pack-objects ]; then : > "${mark}"; while [ ! -e "${mark}.go" ]; do sleep 0.02; done; fi; done\nexit $r\n`, { mode: 0o755 });
  const code = `const { tidySaved } = await import(${JSON.stringify(join(import.meta.dir, "../src/saved-tidy.ts"))}); await tidySaved(${JSON.stringify(data)}, { now: ${T0 + 100 * DAY}, open: [], known: ["t1", "t2"], disk: async () => (${JSON.stringify(ROOM)}) });`;
  const p = Bun.spawn([process.execPath, "-e", code], { env: { ...process.env, GIT_EXEC_PATH: exec }, stdout: "ignore", stderr: "inherit" });
  const was = lockWaits.saving;
  try {
    while (!existsSync(mark) && p.exitCode === null) await Bun.sleep(10);
    expect(existsSync(mark)).toBe(true);
    const at = lay("t2");
    lockWaits.saving = 200;
    await clear(100);
    const stayed = existsSync(at);
    writeFileSync(`${mark}.go`, "");
    await p.exited;
    await clear(100);
    const [s] = await savedCopies(data, "t2");
    expect([existsSync(at), await unreadable(data, s!)]).toEqual([false, []]);
    expect(stayed).toBe(true);
  } finally {
    lockWaits.saving = was;
    p.kill("SIGKILL");
  }
}, 60_000);

posix("a project whose saved history can't be cleared keeps its saves when room is short, and it is said why, once a day; another project's go", async () => {
  const shallow = async (task: string, day: number, from = origin) => {
    await fill(day);
    const at = join(data, "scratch", task, "app");
    mkdirSync(join(at, ".."), { recursive: true });
    g(d, "clone", "-q", "--depth=1", `file://${from}`, at);
    writeFileSync(join(at, "b.bin"), randomBytes(2 * MB));
    g(at, "add", "."), g(at, "commit", "-qm", task);
    expect((await tidyCopies(data, { now: T0 + day * DAY, used: async () => [] })).gone.length).toBe(1);
    await pass(day, { open: ALL });
  };
  const two = join(d, "two.git");
  g(d, "clone", "-q", "--bare", origin, two);
  await shallow("t1", 10), await shallow("t2", 11), await shallow("t3", 12, two);
  const list = join(data, "saved-work", (await savedCopies(data, "t2"))[0]!.id, "ids-0-own");
  const was = readFileSync(list);
  writeFileSync(list, was.subarray(0, 37));
  await until(44, 13);
  const disk = async () => ({ free: 50 * GB, total: 1000 * GB });
  const r = await pass(44.1, { disk });
  expect(r.savedStuck).toEqual([{ why: `the save ${(await savedCopies(data, "t2"))[0]!.id} can't be read`, bytes: expect.any(Number) }]);
  expect(await names()).toEqual(["t1", "t2"]);
  expect((await pass(44.2, { disk })).savedStuck).toBeUndefined();
  expect((await pass(45.2, { disk })).savedStuck?.length).toBe(1);
  expect(await names()).toEqual(["t1", "t2"]);
  // It can be read again: a day on they go as others do.
  writeFileSync(list, was);
  await pass(46.3, { disk });
  expect(await names()).toEqual([]);
  expect(readdirSync(join(data, "saved-work/pools"))).toEqual([]);
}, 60_000);
