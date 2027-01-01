// D1303: the histories of saved work, kept once per project (object-pool.ts). With real git; over a second in all, since each
// case saves, clears and puts back: what it catches is a save that lost an object another one was let go with.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copiesBack, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { clearPools, inPool, readingPools } from "../src/object-pool.ts";
import { asideMayGo, asideName, unreadable } from "../src/save-store.ts";
import { tidySaved } from "../src/saved-tidy.ts";

const HOUR = 3600_000, DAY = 24;
let d = "", data = "", origin = "";
const posix = test.skipIf(process.platform === "win32");
const g = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...a]);
  if (!r.success) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
};
const put = (dir: string, rel: string, text: string | Buffer = `${rel}\n`) => (mkdirSync(join(dir, rel, ".."), { recursive: true }), writeFileSync(join(dir, rel), text));
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "pool-")));
  [data, origin] = [join(d, "data"), join(d, "origin.git")];
  const seed = join(d, "seed");
  mkdirSync(data), mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  put(seed, "big.bin", randomBytes(1024 ** 2));
  g(seed, "add", "."), g(seed, "commit", "-qm", "first");
  put(seed, "a.txt");
  g(seed, "add", "."), g(seed, "commit", "-qm", "second");
  g(d, "clone", "-q", "--bare", seed, origin);
  g(origin, "config", "uploadpack.allowFilter", "true");
});
afterEach(() => {
  Bun.spawnSync(["chmod", "-R", "u+rwX", d]);
  rmSync(d, { recursive: true, force: true });
});
const saved = () => join(data, "saved-work");
/** A partial clone with a commit of its own. */
const copy = (task: string, ...o: string[]) => {
  const at = join(data, "scratch", task, "app");
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", ...(o.length ? o : ["--filter=blob:limit=2m"]), `file://${origin}`, at);
  put(at, `${task}.bin`, randomBytes(4000));
  g(at, "add", "."), g(at, "commit", "-qm", task);
  put(at, "loose.txt", `${task}\n`);
  return at;
};
const go = (hours: number) => tidyCopies(data, { now: Date.now() + hours * HOUR, used: async () => [] });
const saveAll = async (hours = 8 * DAY) => (await go(hours), (await go(hours + 1)).gone.length);
const packs = () => readdirSync(join(saved(), "pools")).flatMap((p) => readdirSync(join(saved(), "pools", p, "objects/pack")).filter((n) => n.endsWith(".pack")).map((n) => join(saved(), "pools", p, "objects/pack", n)));
const takes = () => packs().reduce((n, p) => n + statSync(p).size, 0);
const state = (at: string) => [g(at, "log", "--format=%H %s"), g(at, "status", "--porcelain"), g(at, "cat-file", "--batch-all-objects", "--batch-check=%(objectname)"), g(at, "fsck", "--no-dangling"), readFileSync(join(at, "loose.txt"), "utf8")];
const drop = async (task: string) => rmSync(join(saved(), (await savedCopies(data, task))[0]!.id), { recursive: true });

posix("three copies of a project take the room of one; each comes back with the very objects it had, whatever else went", async () => {
  const at = ["t1", "t2", "t3"].map((t) => copy(t));
  const was = at.map(state);
  const marks = (x: string) => readdirSync(join(x, ".git/objects/pack")).some((n) => n.endsWith(".promisor"));
  expect(at.every(marks)).toBe(true);
  expect(await saveAll()).toBe(3);
  expect(takes()).toBeLessThan(1.1 * 1024 ** 2);
  for (const t of ["t1", "t2", "t3"]) for (const f of readdirSync(join(saved(), (await savedCopies(data, t))[0]!.id))) expect(f.startsWith("folder") && f.endsWith(".tgz")).toBe(false); // an older Ducter says it can't, never half
  await drop("t1");
  const before = takes();
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(takes()).toBeLessThanOrEqual(before);
  for (const i of [1, 2]) {
    expect((await copiesBack(data, `t${i + 1}`))?.failed).toEqual([]);
    expect(state(at[i]!)).toEqual(was[i]!);
    expect(marks(at[i]!)).toBe(true);
  }
  await drop("t2"), await drop("t3");
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(readdirSync(join(saved(), "pools"))).toEqual([]);
}, 60_000);

posix("what no save lists goes only when the rest was written anew and read back; on a disk with no room for that, all stays", async () => {
  const t1 = copy("t1");
  put(t1, "own.bin", randomBytes(2 * 1024 ** 2)), g(t1, "add", "own.bin"), g(t1, "commit", "-qm", "own");
  await saveAll();
  const t2 = copy("t2");
  const was = state(t2);
  await saveAll(20 * DAY);
  await drop("t1");
  const before = packs();
  expect(await clearPools(saved(), async () => 1024)).toBe(true);
  expect(packs()).toEqual(before);
  await readingPools(saved(), async () => expect(await clearPools(saved(), async () => undefined)).toBe(false)); // a task is being given its copy
  expect(packs()).toEqual(before);
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect([packs().length, takes() < 1.1 * 1024 ** 2]).toEqual([1, true]);
  expect((await copiesBack(data, "t2"))?.failed).toEqual([]);
  expect(state(t2)).toEqual(was);
}, 60_000);

posix("a damaged pack: no copy goes on its word, the next one begins a new pool, and the older save finds there what both had", async () => {
  const t1 = copy("t1");
  const was = state(t1);
  await saveAll();
  const one = packs()[0]!;
  const b = readFileSync(one);
  const shared = b.length > 1024 ** 2 ? 300_000 : b.length / 2; // inside the big file both have
  b[shared]! ^= 0xff;
  chmodSync(one, 0o644), writeFileSync(one, b);
  const [s] = await savedCopies(data, "t1");
  expect(await unreadable(data, s!)).toEqual(["its history"]);
  const aside = join(data, "scratch/.going", asideName("t1", s!.id));
  put(aside, ".git/HEAD");
  expect(await asideMayGo(data, "t1", aside, asideName("t1", s!.id))).toBe(false); // the copy itself is the only one left
  const t2 = copy("t2");
  const second = state(t2);
  expect(await saveAll(20 * DAY)).toBe(1);
  expect(readdirSync(join(saved(), "pools")).length).toBe(2);
  expect(await unreadable(data, s!)).toEqual([]);
  for (const [t, at, x] of [["t2", t2, second], ["t1", t1, was]] as const) {
    expect((await copiesBack(data, t))?.failed).toEqual([]);
    expect(state(at)).toEqual(x);
  }
}, 60_000);

posix("an object some save lists and no pool has, or a save that doesn't say its pool: nothing at all goes", async () => {
  copy("t1"), copy("t2");
  await saveAll();
  const [s] = await savedCopies(data, "t1");
  await drop("t2");
  const list = join(saved(), s!.id, "ids-0-own");
  const had = readFileSync(list);
  const before = packs();
  for (const bad of [Buffer.concat([had, randomBytes(20)]), had.subarray(0, -3)]) {
    writeFileSync(list, bad);
    expect(await clearPools(saved(), async () => undefined)).toBe(false);
    expect(packs()).toEqual(before);
  }
  writeFileSync(list, had);
  const pool = join(saved(), s!.id, "pool.json");
  renameSync(pool, `${pool}.x`);
  expect(await clearPools(saved(), async () => undefined)).toBe(false);
  writeFileSync(join(data, "x"), ""), renameSync(`${pool}.x`, pool);
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(await unreadable(data, s!)).toEqual([]);
}, 60_000);

posix("stopped halfway: half a pack is nobody's and goes, a save without its name holds what it lists until it goes", async () => {
  copy("t1");
  await saveAll();
  const [s] = await savedCopies(data, "t1");
  const half = packs()[0]!.replace(/pack-[0-9a-f]+/, `pack-${"0".repeat(40)}`);
  writeFileSync(half, "half");
  renameSync(join(saved(), s!.id), join(saved(), `${s!.id}.new`));
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect([existsSync(half), packs().length]).toEqual([false, 1]);
  await tidySaved(data, { open: [], known: [] }); // the next pass takes what never got its name
  expect(existsSync(join(saved(), `${s!.id}.new`))).toBe(false);
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(readdirSync(join(saved(), "pools"))).toEqual([]);
}, 60_000);

posix("two at once: a save is finished before the next asks what the pool has, and before anything is cleared", async () => {
  const said: string[] = [];
  const one = inPool(saved(), async () => (said.push("a"), await Bun.sleep(20), said.push("b")));
  const two = inPool(saved(), async () => said.push("c"));
  await Promise.all([one, two]);
  expect(said).toEqual(["a", "b", "c"]);
  await inPool(saved(), () => Promise.reject(new Error("x"))).catch(() => {});
  expect(await inPool(saved(), async () => 1)).toBe(1); // one that failed holds nobody up
});

posix("shallow clones share too, and where each history ends stays its own", async () => {
  const a = copy("t1", "--depth=1");
  const was = g(a, "log", "--format=%H");
  await saveAll();
  const b = copy("t2", "--no-single-branch", "--depth=2");
  const second = g(b, "log", "--format=%H");
  await saveAll(20 * DAY);
  expect(takes()).toBeLessThan(1.1 * 1024 ** 2);
  for (const [t, at, x] of [["t1", a, was], ["t2", b, second]] as const) {
    expect((await copiesBack(data, t))?.failed).toEqual([]);
    expect(g(at, "log", "--format=%H")).toBe(x);
    g(at, "fsck", "--no-dangling");
  }
}, 60_000);

posix("a history git can't read through goes along as the files it is", async () => {
  const at = copy("t1");
  const pack = readdirSync(join(at, ".git/objects/pack")).find((n) => n.endsWith(".pack"))!;
  rmSync(join(at, ".git/objects/pack", pack.replace(/pack$/, "idx")), { force: true });
  const bytes = readFileSync(join(at, ".git/objects/pack", pack));
  expect(await saveAll()).toBe(1);
  expect(existsSync(join(saved(), "pools"))).toBe(false);
  expect((await copiesBack(data, "t1"))?.failed).toEqual([]);
  expect(readFileSync(join(at, ".git/objects/pack", pack)).equals(bytes)).toBe(true);
}, 60_000);
