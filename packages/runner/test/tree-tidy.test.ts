// D1248: Bazel's output bases of copies this Ducter made go with them; anybody else's never. Made-up folders only.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, lutimesSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOLDER_MARKER } from "@ducter/protocol/src/ducter-folder.ts";
import { scratchNote, scratchSizes } from "../src/scratch-size.ts";
import { tidyHere } from "../src/tidy-here.ts";
import { type TidyTreesOpts, bazelRoots, tidyTrees } from "../src/tree-tidy.ts";

const HOUR = 3600_000;
let d = "", data = "", root = "";
const md5 = (s: string) => createHash("md5").update(s).digest("hex");
/** An output base as Bazel leaves it, last written `hours` ago. */
const base = (ws: string, hours = 48, o: { name?: string; says?: string; pid?: number; at?: string } = {}) => {
  const p = join(o.at ?? root, o.name ?? md5(ws));
  for (const n of ["server", "action_cache", "external", "execroot/_main/bazel-out"]) mkdirSync(join(p, n), { recursive: true });
  writeFileSync(join(p, "DO_NOT_BUILD_HERE"), o.says ?? ws);
  writeFileSync(join(p, "execroot/_main/bazel-out/lib.a"), "x".repeat(200_000));
  if (o.pid) writeFileSync(join(p, "server/server.pid.txt"), String(o.pid));
  age(p, hours);
  return p;
};
const age = (p: string, hours: number) => {
  if (lstatSync(p).isDirectory()) for (const n of readdirSync(p)) age(join(p, n), hours);
  const at = new Date(Date.now() - hours * HOUR);
  lutimesSync(p, at, at);
};
const copy = (rel: string) => {
  const p = join(data, rel);
  mkdirSync(p, { recursive: true });
  return p;
};
const none = async () => ({ held: [] as string[], mounts: [] as string[] });
const held = (...ps: string[]) => async () => ({ held: ps, mounts: [] });
const mounted = (...ps: string[]) => async () => ({ held: [], mounts: ps });
const go = (o: TidyTreesOpts = {}) => tidyTrees(data, { roots: [root], used: none, programs: async () => new Map([[1, "init"]]), ...o });
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "treetidy-")));
  data = join(d, "data");
  root = join(d, "cache/bazel/_bazel_me");
  mkdirSync(join(data, "scratch"), { recursive: true });
  mkdirSync(root, { recursive: true });
});
afterEach(() => {
  Bun.spawnSync(["chmod", "-R", "u+rwX", d]);
  rmSync(d, { recursive: true, force: true });
});
const posix = process.platform === "win32" ? test.skip : test;

posix("a gone copy's goes an hour after the last write; a copy's that is there after a day, or an hour on a full disk", async () => {
  const gone = base(join(data, "scratch/t1/app"), 2);
  const fresh = base(join(data, "scratch/t1/again"), 0.5);
  const there = base(copy("scratch/t2/app"), 20);
  const old = base(copy("scratch/t3/app/sub"), 25);
  const plan = await go({ plan: true });
  expect(plan.gone.map((t) => t.path).sort()).toEqual([gone, old].sort());
  expect(plan.bytes).toBeGreaterThan(300_000);
  expect(existsSync(gone)).toBe(true);
  const r = await go();
  expect(r).toMatchObject({ looked: 4, kept: { recent: 2 } });
  expect([gone, fresh, there, old].map((p) => existsSync(p))).toEqual([false, true, true, false]);
  expect((await go({ tight: true, busy: ["t2"] })).gone).toEqual([]);
  expect((await go({ tight: true })).gone.map((t) => t.path)).toEqual([there]);
  expect(readdirSync(root)).toEqual([md5(join(data, "scratch/t1/again"))]);
});

posix("only one that proves it is of this Ducter's copies: the person's, a link to theirs, and anything unclear stay", async () => {
  const mine = join(d, "mine");
  mkdirSync(mine);
  copy("scratch/t1");
  symlinkSync(mine, join(data, "scratch/t1/link"));
  symlinkSync(mine, join(data, "scratch/t9"));
  symlinkSync(join(d, "nowhere"), join(data, "scratch/t1/dead"));
  const s = join(data, "scratch");
  const stay = [
    base(mine, 999),
    base(join(d, "mine-gone"), 999),
    base(join(d, "data/scratch-other/t1/x"), 999),
    base(join(s, "t1/link"), 999), // a link to the person's folder
    base(join(s, "t1/link/sub"), 999),
    base(join(s, "t9/sub"), 999),
    base(join(s, "t1/dead/x"), 999),
    base(`${s}/../../mine`, 999),
    base(join(data, "other/x"), 999),
    base(s, 999),
    base(join(s, "t1/a"), 999, { name: "0".repeat(32) }), // its name isn't that path's
    base(join(s, "t1/b"), 999, { says: "" }),
    base(join(s, "t1/c"), 999, { says: "relative/path" }),
  ];
  for (const n of ["cache", "install", "local-disk"]) base(join(s, "t1/shared"), 999, { name: n });
  const r = await go({ tight: true });
  expect(r).toMatchObject({ gone: [], kept: { not_ours: stay.length } });
  expect(stay.every((p) => existsSync(p))).toBe(true);
  expect(readdirSync(root).length).toBe(stay.length + 3);
});

posix("nothing outside scratch counts: a clone or a linked worktree a person put under a worktrees folder, there or gone", async () => {
  const mine = join(d, "mine");
  mkdirSync(mine);
  const g = (dir: string, ...a: string[]) => expect(Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a]).exitCode).toBe(0);
  g(mine, "init", "-q");
  g(mine, "commit", "-q", "--allow-empty", "-m", "one");
  copy("ducter/worktrees/repo");
  writeFileSync(join(data, "ducter", FOLDER_MARKER), "");
  g(d, "clone", "-q", mine, join(data, "ducter/worktrees/repo/clone"));
  g(mine, "worktree", "add", "-q", join(data, "worktrees/repo/linked"));
  const stay = ["ducter/worktrees/repo/clone", "worktrees/repo/linked", "worktrees/repo/gone"].map((x) => base(join(data, x), 999));
  expect(await go({ tight: true })).toMatchObject({ gone: [], kept: { not_ours: 3 } });
  expect(stay.every((p) => existsSync(p))).toBe(true);
});

posix("scratch that is a link into somebody's projects holds nothing of Ducter's: no tree goes, and no copy", async () => {
  const theirs = join(d, "projects");
  const at = join(theirs, "app/repo");
  mkdirSync(at, { recursive: true });
  for (const a of [["init", "-q"], ["remote", "add", "origin", "https://example.com/acme/site.git"]]) Bun.spawnSync(["git", "-C", at, ...a]);
  age(at, 999);
  rmSync(join(data, "scratch"), { recursive: true });
  symlinkSync(theirs, join(data, "scratch"));
  const trees = [base(at, 999), base(join(data, "scratch/app/repo"), 999)];
  expect((await go({ tight: true })).kept).toEqual({ not_ours: 2 });
  expect(await tidyHere(data, { busy: [], plan: false }, [root])).toMatchObject({ looked: 0, gone: [] });
  expect([at, ...trees].every((p) => existsSync(p))).toBe(true);
}, 60_000);

posix("one whose copy a program names, or a container could reach by a mount above it or in it, stays", async () => {
  const ws = join(data, "scratch/t1/app");
  const p = base(ws, 999);
  expect((await go({ programs: async () => new Map([[7, `python3 ${ws}/bazel-bin/x.py`]]) })).kept).toEqual({ in_use: 1 });
  for (const m of [join(d, "cache/bazel"), root, p, join(p, "external")]) expect((await go({ used: mounted(m) })).kept).toEqual({ in_use: 1 });
  // A shell standing in the cache's own folder, or a mount beside the tree, uses nothing of it.
  expect((await go({ plan: true, used: held(root, d) })).gone.length).toBe(1);
  expect((await go({ used: mounted(join(d, "cache/bazel/local-disk"), join(root, "install")) })).gone.length).toBe(1);
});

posix("it is looked at again right before it goes: a program started, a build written, a use that can't be read", async () => {
  const p = base(join(data, "scratch/t1/app"), 999);
  const then = <T,>(a: T, b: () => T) => {
    let n = 0;
    return async () => (n++ ? b() : a);
  };
  const free = { held: [], mounts: [] };
  expect((await go({ used: then({ ...free }, () => ({ held: [join(p, "execroot/_main/bazel-out/lib.a")], mounts: [] })) })).kept).toEqual({ in_use: 1 });
  expect((await go({ used: then<Awaited<ReturnType<NonNullable<TidyTreesOpts["used"]>>>>(free, () => undefined) })).kept).toEqual({ in_use: 1 });
  expect((await go({ programs: then(new Map([[1, "init"]]), () => new Map([[2, `bazel --output_base=${p}`]])) })).kept).toEqual({ in_use: 1 });
  const wrote = then({ ...free }, () => (writeFileSync(join(p, "command.profile.gz"), "x"), { ...free }));
  expect((await go({ used: wrote })).kept).toEqual({ recent: 1 });
  expect(existsSync(p)).toBe(true);
});

(process.getuid?.() ? posix : test.skip)("one that can't be read all through stays", async () => {
  const p = base(join(data, "scratch/t1/app"), 999);
  chmodSync(join(p, "action_cache"), 0);
  expect((await go()).kept).toEqual({ in_use: 1 });
  expect(existsSync(p)).toBe(true);
});

posix("a root that is another user's is never read", async () => {
  const p = base(join(data, "scratch/t1/app"), 999);
  expect((await go({ uid: process.getuid!() + 1 })).looked).toBe(0);
  expect(existsSync(p)).toBe(true);
});

posix("one with a live server stays, by the program's own words; a number another program got since doesn't count", async () => {
  const p = base(join(data, "scratch/t1/app"), 999, { pid: process.pid });
  const progs = (cmd?: string) => ({ programs: async () => new Map([[1, "init"], ...(cmd === undefined ? [] : [[process.pid, cmd] as const])]) });
  expect((await go(progs(`bazel(app) --output_base=${p}`))).kept).toEqual({ in_use: 1 });
  expect((await go({ programs: async () => new Map([[77, `java /elsewhere/${md5(join(data, "scratch/t1/app"))}/x`]]) })).kept).toEqual({ in_use: 1 }); // a container's, by another path
  expect((await go(progs(""))).kept).toEqual({ in_use: 1 }); // it lives, and can't be read
  expect((await go({ programs: async () => undefined })).kept).toEqual({ in_use: 1 });
  expect((await go({ used: held(join(p, "java.log")) })).kept).toEqual({ in_use: 1 });
  expect((await go(progs("vim notes"))).gone.length).toBe(1);
});

posix("a real program named after the tree is seen by this computer's own list", async () => {
  const ws = join(data, "scratch/t1/app");
  const p = base(ws, 999);
  const child = Bun.spawn([process.execPath, "-e", "console.log(1); setTimeout(() => {}, 60000)", `--output_base=${p}`], { stdout: "pipe", env: { ...process.env, BUN_BE_BUN: "1" } });
  try {
    await child.stdout.getReader().read();
    expect((await tidyTrees(data, { roots: [root], used: none })).kept).toEqual({ in_use: 1 });
  } finally {
    child.kill();
    await child.exited;
  }
  expect((await tidyTrees(data, { roots: [root], used: none })).gone.length).toBe(1);
});

posix("links are never followed: out of a tree, a read-only one too, nor to a tree or a root's neighbour", async () => {
  const keep = join(d, "shared/repo");
  mkdirSync(keep, { recursive: true });
  writeFileSync(join(keep, "a"), "a");
  chmodSync(keep, 0o555);
  const p = base(join(data, "scratch/t1/app"), 999);
  symlinkSync(keep, join(p, "external/repo"));
  symlinkSync(join(d, "shared"), join(p, "install"));
  chmodSync(join(p, "execroot/_main/bazel-out"), 0o555);
  age(p, 999);
  const real = base(join(data, "scratch/t1/linked"), 999, { at: join(d, "else") });
  const link = join(root, md5(join(data, "scratch/t1/linked")));
  symlinkSync(real, link);
  age(link, 999);
  expect((await go()).gone.map((t) => t.path)).toEqual([p]);
  expect([existsSync(p), existsSync(join(keep, "a")), lstatSync(keep).mode & 0o777, existsSync(real)]).toEqual([false, true, 0o555, true]);
});

posix("it is renamed before it is removed; one that can't be removed is in nobody's way, and is tried again a day later", async () => {
  const ws = join(data, "scratch/t1/app");
  const p = base(ws, 999);
  const asked: string[] = [];
  const stuck = async (x: string) => (asked.push(x), false);
  expect((await go({ remove: stuck })).kept).toEqual({ not_removed: 1 });
  expect(asked[0]).toStartWith(`${p}.ducter-gone-`);
  expect([existsSync(p), existsSync(asked[0]!)]).toEqual([false, true]);
  base(ws, 999); // built again
  expect((await go({ remove: stuck })).kept).toEqual({ not_removed: 1 });
  expect([asked.length, new Set(asked).size]).toEqual([2, 2]); // the first wasn't read again within the hour
  base(ws, 999);
  mkdirSync(join(root, "notes.ducter-gone-1"));
  const later = Date.now() + 25 * HOUR;
  await go({ plan: true, now: later });
  expect(readdirSync(root).length).toBe(4);
  expect((await go({ now: later })).gone.length).toBe(1);
  expect(readdirSync(root)).toEqual(["notes.ducter-gone-1"]);
});

posix("the regular pass takes a copy and its tree together, and a task's size counts its trees", async () => {
  const at = copy("scratch/t1/app");
  for (const a of [["init", "-q"], ["remote", "add", "origin", "https://example.com/acme/site.git"]]) Bun.spawnSync(["git", "-C", at, ...a]);
  age(at, 30);
  const p = base(at, 20);
  const sized = await scratchSizes(data, 100_000, Date.now(), [root]);
  expect(sized.map((s) => [s.task, (s.outside ?? 0) > 150_000])).toEqual([["t1", true]]);
  expect(scratchNote(sized[0]!, "a worker")).toContain("Bazel's output");
  const plan = await tidyHere(data, { busy: [], plan: true }, [root]);
  expect([plan.gone.length, plan.trees?.gone.length, existsSync(p)]).toEqual([1, 1, true]);
  const r = await tidyHere(data, { busy: [], plan: false }, [root]);
  expect([r.gone.length, r.trees?.gone.map((t) => t.path), existsSync(at), existsSync(p)]).toEqual([1, [p], false, false]);
}, 60_000);

test("where Bazel keeps them, by its own docs; a test never gets the real ones", () => {
  expect(bazelRoots()).toEqual([]);
  const env = { HOME: "/h", USER: "me" };
  expect(bazelRoots(env, "linux")).toEqual(["/h/.cache/bazel/_bazel_me"]);
  expect(bazelRoots({ ...env, XDG_CACHE_HOME: "/x", TEST_TMPDIR: "/t" }, "linux")).toEqual(["/t/_bazel_me", "/x/bazel/_bazel_me", "/h/.cache/bazel/_bazel_me"]);
  expect(bazelRoots(env, "darwin")).toEqual(["/h/Library/Caches/bazel/_bazel_me", "/private/var/tmp/_bazel_me"]);
  expect(bazelRoots(env, "win32")).toEqual([]);
});
