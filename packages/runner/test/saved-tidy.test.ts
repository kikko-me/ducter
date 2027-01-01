// D1303: how long saved work is kept, on real saves made by the real pass: 90 days once its task is over, 30 at least when room is
// short, the oldest first and no more than is needed; written down first; never one of a task that goes on or is held.
// About 5 s: each save is a real clone, saved and removed by git, which is what shows that its commits leave the shared repository.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { copiesBack, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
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
/** A task's copy with a commit of its own and a file of `mb`, cleared on `day`: its work is saved that day. */
async function saved(task: string, day: number, mb = 1) {
  const at = join(data, "scratch", task, "app");
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", origin, at);
  g(at, "remote", "set-url", "origin", "https://example.com/acme/site.git");
  writeFileSync(join(at, "b.txt"), `${task}\n`);
  g(at, "add", ".");
  g(at, "commit", "-qm", `only ${task}`);
  writeFileSync(join(at, "big.bin"), randomBytes(mb * MB));
  const r = await tidyCopies(data, { now: T0 + day * DAY, used: async () => [] });
  expect(r.gone.map((c) => c.task)).toEqual([task]);
  return at;
}
const ROOM = { free: 500 * GB, total: 1000 * GB };
const pass = (day: number, o: SavedAsk = {}) => tidySaved(data, { now: T0 + day * DAY, open: [], disk: async () => ROOM, ...o });
const names = async () => (await savedCopies(data)).map((s) => s.task).sort();
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "savedtidy-")));
  data = join(d, "data");
  origin = join(d, "origin.git");
  const seed = join(d, "seed");
  mkdirSync(data);
  mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "one\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "first");
  g(d, "clone", "-q", "--bare", seed, origin);
});
afterEach(() => rmSync(d, { recursive: true, force: true }));
const posix = process.platform === "win32" ? test.skip : test;
/** The book's times are the passes' own: an hour between two is enough. */
const H = 1 / 24;

posix("with room: 90 full days, written down first, and then its commits are gone from the shared repository too", async () => {
  await saved("t1", 10);
  const tip = (await savedCopies(data, "t1"))[0]!.tip!;
  const bare = join(data, "saved-work/copies.git");
  expect((await pass(39)).savedWould).toBeUndefined();
  // The first pass that sees it only says so, even when it is far over its time (an update after a long while).
  const first = await pass(200);
  expect(first.savedWould).toMatchObject([{ task: "t1", at: new Date(T0 + 10 * DAY).toISOString() }]);
  expect(await names()).toEqual(["t1"]);
  expect((await pass(99.9)).savedWould).toBeUndefined(); // said once
  expect((await pass(99.9 + H / 24)).savedGoes).toMatchObject({ n: 1, from: new Date(T0 + 100 * DAY).toISOString() });
  expect(await names()).toEqual(["t1"]);
  const r = await pass(200 + H);
  expect([await names(), r.savedGoes]).toEqual([[], undefined]);
  expect(Bun.spawnSync(["git", "--git-dir", bare, "cat-file", "-e", tip]).success).toBe(false);
  const book = JSON.parse(readFileSync(join(data, "tidy-book.json"), "utf8"));
  expect(book.gone).toMatchObject([{ task: "t1", path: "app", saved: new Date(T0 + 10 * DAY).toISOString() }]);
});

posix("short of room: the oldest first, only until there is room, and nothing before its 30 full days", async () => {
  for (const [t, day] of [["t1", 10], ["t2", 20], ["t3", 30], ["t4", 69]] as const) await saved(t, day, 3);
  let free = 99 * GB; // its room is 100 GB
  const disk = async () => ({ free, total: 1000 * GB });
  expect((await pass(70, { disk })).savedWould?.map((s) => s.task)).toEqual(["t1", "t2", "t3"]);
  expect(await names()).toEqual(["t1", "t2", "t3", "t4"]); // only written down, however short
  // 4 MB are missing, and the disk's own reading never moves (a snapshot holds what went): it stops at what it took itself.
  free = 100 * GB - 4 * MB;
  await pass(70 + H, { disk });
  expect(await names()).toEqual(["t3", "t4"]);
  // Room again: nothing more goes before its 90 days.
  free = 100 * GB;
  await pass(71, { disk });
  expect(await names()).toEqual(["t3", "t4"]);
  free = 0;
  await pass(72, { disk });
  expect(await names()).toEqual(["t4"]); // three days old
  await pass(105, { disk: async () => undefined }); // 36 days old, on a disk that can't be read
  expect(await names()).toEqual(["t4"]);
});

posix("what stays: a task that goes on or is held, a home that doesn't say, an age nobody can read, a clock in the future, one just asked for", async () => {
  const at = await saved("t1", 10);
  const file = join(data, "saved-work", (await savedCopies(data, "t1"))[0]!.id!, "copy.json");
  const was = readFileSync(file, "utf8");
  const twice = async (o: SavedAsk = {}) => (await pass(400, o), await pass(400 + H, o), (await names()).length || existsSync(file));
  const disk = async () => ({ free: 0, total: 1000 * GB });
  expect(await twice({ open: ["t1"], disk })).toBeTruthy();
  expect(await twice({ open: undefined, disk })).toBeTruthy();
  for (const text of [was.replace(/"at":"[^"]*"/, '"at":"some day"'), was.replace(/"at":"[^"]*",/, ""), was.replace(/"at":"[^"]*"/, `"at":"${new Date(T0 + 500 * DAY).toISOString()}"`), "{"]) {
    writeFileSync(file, text);
    expect(await twice({ disk })).toBeTruthy();
  }
  writeFileSync(file, was);
  expect((await pass(400, { plan: true })).savedWould?.map((s) => s.task)).toEqual(["t1"]);
  await pass(400);
  const going = pass(400 + H, { disk: async () => ((await copiesBack(data, "t1")), { free: 0, total: 1000 * GB }) }); // asked for while the pass is under way
  await going;
  expect([existsSync(join(at, "big.bin")), (await names()).length]).toEqual([true, 1]);
});

posix("put back once and cleared again: both saves keep their own time", async () => {
  const at = await saved("t1", 10);
  await copiesBack(data, "t1");
  writeFileSync(join(at, "b.txt"), "second\n");
  await tidyCopies(data, { now: T0 + 50 * DAY, used: async () => [] });
  await pass(99);
  expect(await names()).toEqual(["t1", "t1"]);
  await pass(100 + H);
  expect((await savedCopies(data)).map((s) => s.at)).toEqual([new Date(T0 + 50 * DAY).toISOString()]);
  await copiesBack(data, "t1");
  expect(readFileSync(join(at, "b.txt"), "utf8")).toBe("second\n");
});

posix("a repository inside a copy goes with the copy it was in, never by itself", async () => {
  const at = join(data, "scratch/t1/app");
  mkdirSync(join(at, ".."), { recursive: true });
  for (const x of [at, join(at, "inside")]) g(d, "clone", "-q", origin, x), g(x, "remote", "set-url", "origin", "https://example.com/acme/site.git"), writeFileSync(join(x, "only.txt"), "mine\n");
  for (const h of [0, 1]) await tidyCopies(data, { now: T0 + 10 * DAY + h * HOUR, used: async () => [] });
  expect(await names()).toEqual(["t1", "t1"]);
  const disk = async () => ({ free: 100 * GB - 1, total: 1000 * GB });
  expect((await pass(60, { disk })).savedWould?.map((s) => s.path)).toEqual([at]);
  await pass(60 + H, { disk });
  expect(await names()).toEqual([]);
});

test("the order is by when it was saved, to the full day", () => {
  const all = [40, 95, 29.99, 30, 90, 89.99, -5, Number.NaN].map((age) => ({ at: T0 - age * DAY, age }));
  const { due, spare } = savedOrder(all, T0);
  expect([due.map((x) => x.age), spare.map((x) => x.age)]).toEqual([[95, 90], [89.99, 40, 30]]);
});
