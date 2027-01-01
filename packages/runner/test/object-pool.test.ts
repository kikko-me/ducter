// D1303: the histories of saved work, kept once per project (object-pool.ts). With real git; over a second in all, since each
// case saves, clears and puts back: what it catches is a save that lost an object another one was let go with.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copiesBack, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { clearPools, inPool, poolBytes, readingPools } from "../src/object-pool.ts";
import { asideMayGo, asideName, unreadable } from "../src/save-store.ts";
import { lockWaits, NoLock, saysOn } from "../src/saved-lock.ts";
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
const WAITS = { ...lockWaits };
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
  Object.assign(lockWaits, WAITS);
  for (const p of others.splice(0)) p.kill("SIGKILL");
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
/** Another Ducter on the same folder: does `f` (a body that has the runner's `pool` and `tidy`, and `hold()`, which says so here and waits for ever). */
const others: Bun.Subprocess[] = [];
async function other(f: string): Promise<{ let: () => Promise<string>; kill: () => Promise<unknown> }> {
  const mark = join(d, `hold${others.length}`);
  const src = join(import.meta.dir, "../src");
  const code = `const pool = await import(${JSON.stringify(join(src, "object-pool.ts"))}), copies = await import(${JSON.stringify(join(src, "copy-tidy.ts"))}), lock = await import(${JSON.stringify(join(src, "saved-lock.ts"))}); const { existsSync, writeFileSync } = await import("node:fs");
    const saved = ${JSON.stringify(saved())}, data = ${JSON.stringify(data)}; const hold = async () => { writeFileSync(${JSON.stringify(mark)}, ""); while (!existsSync(${JSON.stringify(`${mark}.go`)})) await Bun.sleep(10); }; ${f}`;
  const p = Bun.spawn([process.execPath, "-e", code], { stdout: "pipe", stderr: "inherit" });
  others.push(p);
  while (!existsSync(mark)) {
    if (p.exitCode !== null) throw new Error("the other one ended");
    await Bun.sleep(10);
  }
  return { let: () => (writeFileSync(`${mark}.go`, ""), new Response(p.stdout).text()), kill: () => (p.kill("SIGKILL"), p.exited) };
}
/** Breaks the list of what a save has. */
const cutList = (id: string) => ((f) => writeFileSync(f, readFileSync(f).subarray(0, 37)))(join(saved(), id, "ids-0-own"));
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
  lockWaits.alone = 100;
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

posix("a shallow clone's save still comes back when the pool it was saved to was damaged, another began, and what the first had alone was cleared", async () => {
  const keep = copy("t0");
  put(keep, "own.bin", randomBytes(300_000)), g(keep, "add", "own.bin"), g(keep, "commit", "-qm", "own");
  await saveAll();
  const [bad] = packs();
  const at = copy("t1", "--depth=1");
  const was = g(at, "log", "--format=%H");
  await saveAll(20 * DAY);
  const [s] = await savedCopies(data, "t1");
  expect([s!.repo, await unreadable(data, s!)]).toEqual(["own", []]);
  const b = readFileSync(bad!);
  b[Math.floor(b.length / 2)]! ^= 0xff;
  chmodSync(bad!, 0o644), writeFileSync(bad!, b);
  copy("t2");
  await saveAll(30 * DAY);
  expect(readdirSync(join(saved(), "pools")).length).toBe(2);
  await drop("t0");
  await clearPools(saved(), async () => undefined);
  expect(existsSync(bad!)).toBe(false); // what the first pool had went to the second
  expect(await unreadable(data, s!)).toEqual([]);
  g(join(saved(), s!.id, "work.git"), "fsck", "--no-dangling", "--connectivity-only"); // and whoever asks it by hand is sent there
  writeFileSync(join(saved(), s!.id, "work.git/objects/info/alternates"), ""); // nothing goes by what it says
  expect(await unreadable(data, s!)).toEqual([]);
  expect((await copiesBack(data, "t1"))?.failed).toEqual([]);
  expect(g(at, "log", "--format=%H")).toBe(was);
  expect((await copiesBack(data, "t2"))?.failed).toEqual([]);
  expect(readdirSync(saved()).filter((n) => n.includes(".asks"))).toEqual([]);
}, 60_000);

posix("a clearing drops no old pack while one save can't be built again out of the new one alone", async () => {
  const t1 = copy("t1");
  put(t1, "own.bin", randomBytes(2 * 1024 ** 2)), g(t1, "add", "own.bin"), g(t1, "commit", "-qm", "own");
  await saveAll();
  copy("t2", "--depth=1");
  await saveAll(20 * DAY);
  const [s] = await savedCopies(data, "t2");
  await drop("t1");
  const before = packs();
  // Every object it lists is there, and still it doesn't read: where its history ends was lost.
  const ends = join(saved(), s!.id, "work.git/shallow");
  renameSync(ends, `${ends}.x`);
  expect(await clearPools(saved(), async () => undefined)).toBe(false);
  expect(packs()).toEqual(before);
  renameSync(`${ends}.x`, ends);
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(takes()).toBeLessThan(1.1 * 1024 ** 2);
}, 60_000);

posix("another Ducter clears: a copy whose objects it may be dropping stays until it is done, and then goes with every one of them saved", async () => {
  const t1 = copy("t1");
  put(t1, "own.bin", randomBytes(900_000)), g(t1, "add", "own.bin"), g(t1, "commit", "-qm", "own");
  const at = join(data, "scratch/t2/app");
  const was = state(t1);
  const twin = join(d, "twin");
  Bun.spawnSync(["cp", "-Rp", t1, twin]);
  await saveAll();
  copy("t3");
  await saveAll(20 * DAY);
  await drop("t1");
  const it = await other(`console.log(await pool.clearPools(saved, async () => void (await hold())));`); // it has read what the saves list, and is about to write only that anew
  mkdirSync(join(at, ".."), { recursive: true });
  Bun.spawnSync(["cp", "-Rp", twin, at]);
  lockWaits.saving = 200;
  expect(await saveAll(30 * DAY)).toBe(0);
  expect([existsSync(at), await clearPools(saved(), async () => undefined)]).toEqual([true, false]);
  expect((await it.let()).trim()).toBe("true");
  await saveAll(31 * DAY);
  expect(existsSync(at)).toBe(false);
  const [s] = await savedCopies(data, "t2");
  expect(await unreadable(data, s!)).toEqual([]);
  expect((await copiesBack(data, "t2"))?.failed).toEqual([]);
  expect(state(at)).toEqual(was);
}, 60_000);

posix("what one Ducter holds another leaves, for a while and never for ever; one that is killed holds nothing", async () => {
  const t1 = copy("t1");
  const was = state(t1);
  await saveAll();
  const t2 = copy("t2");
  Object.assign(lockWaits, { saving: 100, alone: 100, back: 100, parts: 100 });
  // One is saving: nothing is saved here, cleared, or taken for something that was left behind.
  let it = await other(`await pool.inPool(saved, hold);`);
  mkdirSync(join(saved(), "t9-0000000000.new"));
  await tidySaved(data, { open: [], known: [] });
  expect(existsSync(join(saved(), "t9-0000000000.new"))).toBe(true);
  expect([await saveAll(20 * DAY), existsSync(t2)]).toEqual([0, true]);
  expect(await inPool(saved(), async () => 1).catch((e) => e.message)).toBe("another Ducter on this computer is at the saved work");
  await it.kill();
  await tidySaved(data, { open: [], known: [] });
  expect(existsSync(join(saved(), "t9-0000000000.new"))).toBe(false);
  // One takes something away: a task hears that its work is safe, and has it with its next message.
  it = await other(`await pool.alone(saved, hold);`);
  expect((await copiesBack(data, "t1"))?.failed.map((s) => [s.path, s.bad])).toEqual([[t1, undefined]]);
  await it.kill();
  // One gives a task its copies: so may another, and nothing goes.
  it = await other(`await pool.readingPools(saved, hold);`);
  put(`${t2}-x.ducter-back`, "half"), renameSync(`${t2}-x.ducter-back`, `${t1}.ducter-back`);
  await go(1);
  expect(existsSync(`${t1}.ducter-back`)).toBe(true); // it may be what the other one is building
  const before = await poolBytes(saved());
  await drop("t1").then(() => clearPools(saved(), async () => undefined)).then((r) => expect(r).toBe(false));
  expect(await poolBytes(saved())).toBe(before);
  await it.kill();
  rmSync(`${t1}.ducter-back`, { recursive: true });
  expect([await saveAll(40 * DAY), was.length]).toEqual([1, 5]);
  it = await other(`await pool.readingPools(saved, hold);`);
  expect((await copiesBack(data, "t2"))?.failed).toEqual([]);
  await it.kill();
  // One is moving copies out together: none of them is put back behind its back.
  const part = join(data, "scratch/.going/t5-0123456789.part");
  const t5 = join(data, "scratch/t5/app");
  put(part, "0/a.txt"), put(part, "paths.json", JSON.stringify({ id: "t5-0123456789", paths: [t5] }));
  it = await other(`await lock.locked(saved, "parts", hold, { ms: 0 });`);
  await go(1);
  expect([existsSync(part), existsSync(t5)]).toEqual([true, false]);
  await it.kill();
  await go(1);
  expect([existsSync(part), existsSync(t5)]).toEqual([false, true]);
}, 60_000);

posix("what the way back couldn't remove beside a copy goes with a later pass", async () => {
  const at = copy("t1");
  await saveAll();
  expect((await copiesBack(data, "t1"))?.failed).toEqual([]);
  put(`${at}.ducter-back.pool`, "pack");
  await go(1);
  expect([existsSync(`${at}.ducter-back.pool`), existsSync(at)]).toEqual([false, true]);
}, 60_000);

posix("one big file in a pack of many small ones: what it took comes back when its save is over", async () => {
  const src = join(d, "src");
  g(d, "clone", "-q", origin, src);
  for (let i = 0; i < 300; i++) put(src, `f/${i}.txt`, `${i}\n`);
  g(src, "add", "."), g(src, "commit", "-qm", "many"), g(src, "push", "-q", "origin", "HEAD:main");
  const t1 = copy("t1");
  put(t1, "own.bin", randomBytes(3 * 1024 ** 2)), g(t1, "add", "own.bin"), g(t1, "commit", "-qm", "own");
  await saveAll();
  const t2 = copy("t2");
  const was = state(t2);
  await saveAll(20 * DAY);
  await drop("t1");
  expect(takes()).toBeGreaterThan(4 * 1024 ** 2);
  expect(await clearPools(saved(), async () => undefined)).toBe(true);
  expect(takes()).toBeLessThan(1.3 * 1024 ** 2);
  expect((await copiesBack(data, "t2"))?.failed).toEqual([]);
  expect(state(t2)).toEqual(was);
}, 60_000);

posix("a save that can't be read holds up its own project only, whichever of its files is broken", async () => {
  const first = origin;
  const own = (at: string) => (put(at, "own.bin", randomBytes(1024 ** 2)), g(at, "add", "own.bin"), g(at, "commit", "-qm", "own"));
  own(copy("t1")), copy("t2");
  await saveAll();
  origin = join(d, "another.git");
  Bun.spawnSync(["cp", "-Rp", first, origin]);
  own(copy("u1"));
  const u2 = copy("u2");
  const was = state(u2);
  await saveAll(20 * DAY);
  const of = (k: string) => packs().filter((p) => p.includes(k)).reduce((n, p) => n + statSync(p).size, 0);
  const [[t], [u]] = await Promise.all([savedCopies(data, "t2"), savedCopies(data, "u2")]);
  const key = (id: string) => (JSON.parse(readFileSync(join(saved(), id, "pool.json"), "utf8")) as { pool: string }[])[0]!.pool.slice(0, 16);
  const [kt, ku] = [key(t!.id), key(u!.id)];
  await drop("t1");
  const before = of(kt);
  cutList(t!.id);
  expect(await clearPools(saved(), async () => undefined)).toBe(false);
  await drop("u1");
  rmSync(join(saved(), t!.id, "pool.json")); // now it can't even say where its history is
  expect(await clearPools(saved(), async () => undefined)).toBe(false);
  expect([of(kt), of(ku) < 1.1 * 1024 ** 2]).toEqual([before, true]);
  expect((await copiesBack(data, "u2"))?.failed).toEqual([]);
  expect(state(u2)).toEqual(was);
}, 60_000);

posix("a lock file that can't be written is no lock: a copy stays, nothing is cleared, and a task still gets its copy", async () => {
  if (!process.getuid?.()) return; // root writes it all the same
  const t1 = copy("t1");
  const was = state(t1);
  await saveAll();
  await copiesBack(data, "nobody");
  const files = readdirSync(join(saved(), "locks")).map((n) => join(saved(), "locks", n));
  for (const f of files) chmodSync(f, 0o444);
  const why = await Promise.all([1, 2].map(() => inPool(saved(), async () => "in").catch((e) => (e as NoLock).busy)));
  expect(why).toEqual([false, false]);
  const t2 = copy("t2");
  expect([await saveAll(20 * DAY), existsSync(t2), await clearPools(saved(), async () => undefined)]).toEqual([0, true, false]);
  expect((await copiesBack(data, "t1"))?.failed).toEqual([]);
  expect(state(t1)).toEqual(was);
}, 60_000);

posix("a task that another Ducter wakes while its copy is on the way out keeps it", async () => {
  const at = copy("t1");
  await go(8 * DAY);
  let n = 0;
  const r = await tidyCopies(data, { now: Date.now() + (8 * DAY + 1) * HOUR, used: async () => {
    if (++n === 2) await Bun.sleep(5), await saysOn(saved(), "t1"); // what the other one writes down; this process knows nothing of it
    return [];
  } });
  expect([n, r.gone, existsSync(at), await savedCopies(data, "t1")]).toEqual([2, [], true, []]);
}, 60_000);
