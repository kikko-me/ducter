// D1248: Bazel's output bases of copies this Ducter made go with them; anybody else's never. Made-up folders only.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, lutimesSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
const go = (o: TidyTreesOpts = {}) => tidyTrees(data, { roots: [root], used: async () => [], programs: async () => new Map([[1, "init"]]), ...o });
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "treetidy-")));
  data = join(d, "data");
  root = join(d, "cache/bazel/_bazel_me");
  mkdirSync(join(data, "scratch"), { recursive: true });
  mkdirSync(root, { recursive: true });
});
afterEach(() => {
  Bun.spawnSync(["chmod", "-R", "u+w", d]);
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
  symlinkSync(mine, join(copy("worktrees/repo"), "link"));
  symlinkSync(join(d, "nowhere"), join(data, "scratch/t1/dead"));
  const s = join(data, "scratch");
  const stay = [
    base(mine, 999),
    base(join(d, "mine-gone"), 999),
    base(join(d, "data/scratch-other/t1/x"), 999),
    base(join(s, "t1/link"), 999), // a link to the person's folder
    base(join(s, "t1/link/sub"), 999),
    base(join(data, "worktrees/repo/link/sub"), 999),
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

posix("Ducter's worktrees count, in its marked folder; somebody at work in one keeps it", async () => {
  const wt = copy("ducter/worktrees/repo/fix");
  mkdirSync(join(wt, "native"));
  const p = base(join(wt, "native"), 30);
  expect((await go()).gone).toEqual([]);
  writeFileSync(join(data, "ducter", FOLDER_MARKER), "");
  expect((await go({ used: async () => [wt] })).kept).toEqual({ in_use: 1 }); // an agent stands in the worktree, above the workspace
  expect((await go({ used: async () => undefined })).kept).toEqual({ in_use: 1 });
  expect((await go()).gone.map((t) => t.path)).toEqual([p]);
});

posix("one with a live server stays, by the program's own words; a number another program got since doesn't count", async () => {
  const p = base(join(data, "scratch/t1/app"), 999, { pid: process.pid });
  const progs = (cmd?: string) => ({ programs: async () => new Map([[1, "init"], ...(cmd === undefined ? [] : [[process.pid, cmd] as const])]) });
  expect((await go(progs(`bazel(app) --output_base=${p}`))).kept).toEqual({ in_use: 1 });
  expect((await go({ programs: async () => new Map([[77, `java /elsewhere/${md5(join(data, "scratch/t1/app"))}/x`]]) })).kept).toEqual({ in_use: 1 }); // a container's, by another path
  expect((await go(progs(""))).kept).toEqual({ in_use: 1 }); // it lives, and can't be read
  expect((await go({ programs: async () => undefined })).kept).toEqual({ in_use: 1 });
  expect((await go({ used: async () => [join(p, "java.log")] })).kept).toEqual({ in_use: 1 });
  expect((await go(progs("vim notes"))).gone.length).toBe(1);
});

posix("a real program named after the tree is seen by this computer's own list", async () => {
  const ws = join(data, "scratch/t1/app");
  const p = base(ws, 999);
  const child = Bun.spawn([process.execPath, "-e", "console.log(1); setTimeout(() => {}, 60000)", `--output_base=${p}`], { stdout: "pipe", env: { ...process.env, BUN_BE_BUN: "1" } });
  try {
    await child.stdout.getReader().read();
    expect((await tidyTrees(data, { roots: [root], used: async () => [] })).kept).toEqual({ in_use: 1 });
  } finally {
    child.kill();
    await child.exited;
  }
  expect((await tidyTrees(data, { roots: [root], used: async () => [] })).gone.length).toBe(1);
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

posix("a removal cut short is finished by the next pass, never by a plan", async () => {
  const p = base(join(data, "scratch/t1/app"), 1);
  renameSync(p, `${p}.ducter-gone`);
  mkdirSync(join(root, "notes.ducter-gone"));
  await go({ plan: true });
  expect(existsSync(`${p}.ducter-gone`)).toBe(true);
  await go();
  expect(readdirSync(root)).toEqual(["notes.ducter-gone"]);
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
