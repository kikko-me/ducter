// D1140: a task's own copies go by their own age, and nothing is lost: real git in a scratch folder.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { restoreCopies, savedCopies, tidyCopies } from "../src/copy-tidy.ts";

const HOUR = 3600_000;
let d = "", data = "", origin = "";
const g = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...a]);
  if (!r.success) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
};
/** A clone whose origin reads as one on the network, as a task's are. */
const clone = (task: string, name: string) => {
  const at = join(data, "scratch", task, name);
  mkdirSync(join(data, "scratch", task), { recursive: true });
  g(d, "clone", "-q", origin, at);
  g(at, "remote", "set-url", "origin", "https://example.com/acme/site.git");
  return at;
};
const go = (hours: number, o: Parameters<typeof tidyCopies>[1] = {}) => tidyCopies(data, { now: Date.now() + hours * HOUR, used: async () => [], ...o });
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "copytidy-")));
  data = join(d, "data");
  origin = join(d, "origin.git");
  const seed = join(d, "seed");
  mkdirSync(data);
  mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  writeFileSync(join(seed, "a.txt"), "one\n");
  writeFileSync(join(seed, ".gitignore"), ".env\ntarget/\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "first");
  g(d, "clone", "-q", "--bare", seed, origin);
});
afterEach(() => rmSync(d, { recursive: true, force: true }));

test("a clean copy goes after a day, one with work in it after three, saved first and put back as it was", async () => {
  const clean = clone("t1", "clean");
  const work = clone("t1", "work");
  g(work, "switch", "-qc", "fix");
  writeFileSync(join(work, "b.txt"), "mine\n");
  g(work, "add", ".");
  g(work, "commit", "-qm", "only here");
  const tip = g(work, "rev-parse", "HEAD");
  writeFileSync(join(work, "b.txt"), "put aside\n");
  g(work, "stash", "-q");
  writeFileSync(join(work, "a.txt"), "changed\n");
  writeFileSync(join(work, "new file.txt"), "untracked\n");
  writeFileSync(join(work, ".env"), "KEY=x\n");
  mkdirSync(join(work, "target"));
  writeFileSync(join(work, "target/out"), "built\n");
  writeFileSync(join(work, "target/CACHEDIR.TAG"), "Signature: 8a477f597d28d172789f06886806bc55");
  expect((await go(5)).gone).toEqual([]);
  const day = await go(25);
  expect(day.gone.map((c) => c.path)).toEqual([clean]);
  expect(existsSync(clean)).toBe(false);
  expect(existsSync(work)).toBe(true);
  const plan = await go(73, { plan: true });
  expect(plan.gone).toMatchObject([{ path: work, commits: 3, files: 2 }]);
  expect(existsSync(work)).toBe(true);
  expect((await go(73)).gone.length).toBe(1);
  expect(existsSync(work)).toBe(false);
  expect((await savedCopies(data, "t1")).length).toBe(2);
  const r = await restoreCopies(data, "t1");
  expect(r.back.map((s) => s.path)).toEqual([work]);
  expect(r.clean.map((s) => s.path)).toEqual([clean]);
  expect(g(work, "rev-parse", "HEAD")).toBe(tip);
  expect(g(work, "symbolic-ref", "--short", "HEAD")).toBe("fix");
  expect(g(work, "remote", "get-url", "origin")).toBe("https://example.com/acme/site.git");
  expect(["a.txt", "new file.txt", ".env"].map((f) => readFileSync(join(work, f), "utf8"))).toEqual(["changed\n", "untracked\n", "KEY=x\n"]);
  expect(g(work, "show", "stash@{0}:b.txt")).toBe("put aside");
  expect(existsSync(join(work, "target"))).toBe(false);
  expect((await restoreCopies(data, "t1")).back).toEqual([]); // there again: left alone
});

test("a copy emptied of its files is saved as their names, not their text again, and comes back emptied (D1174)", async () => {
  const seed = join(d, "seed");
  for (let i = 0; i < 40; i++) writeFileSync(join(seed, `big ${i}.txt`), `${i}\n`.repeat(20_000));
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "big");
  g(seed, "push", "-q", origin, "main");
  const at = clone("t1", "emptied");
  for (let i = 0; i < 40; i++) rmSync(join(at, `big ${i}.txt`));
  g(at, "rm", "-q", "a.txt");
  mkdirSync(join(at, "a.txt")); // a new folder where a file was
  writeFileSync(join(at, "a.txt/in.txt"), "new\n");
  g(at, "add", "a.txt");
  const was = g(at, "status", "--porcelain", "-z", "--no-renames").split("\0").map((l) => l.slice(3)).sort();
  expect((await go(73)).gone.map((c) => c.path)).toEqual([at]);
  const size = (dir: string): number => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.name === "copies.git" ? 0 : e.isDirectory() ? size(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0);
  expect(size(join(data, "saved-work"))).toBeLessThan(20_000);
  expect((await restoreCopies(data, "t1")).back.map((s) => s.path)).toEqual([at]);
  g(at, "add", "-A");
  expect(g(at, "status", "--porcelain", "-z", "--no-renames").split("\0").map((l) => l.slice(3)).sort()).toEqual(was);
  expect(readFileSync(join(at, "a.txt/in.txt"), "utf8")).toBe("new\n");
});

test("in use, a busy task, halfway through a merge, or a computer that can't tell: it stays", async () => {
  const a = clone("t1", "a");
  const b = clone("t2", "b");
  const c = clone("t3", "c");
  writeFileSync(join(c, ".git/MERGE_HEAD"), g(c, "rev-parse", "HEAD"));
  const r = await go(100, { busy: ["t2"], used: async () => [join(a, "sub/log.txt")] });
  expect(r.gone).toEqual([]);
  expect(r.kept).toEqual({ in_use: 2, mid_operation: 1 });
  expect(await go(200, { used: async () => undefined })).toMatchObject({ unknown: true, gone: [] });
  expect([a, b, c].every((x) => existsSync(x))).toBe(true);
});

test("a submodule is in no save but its whole folder's, whatever its remote has: untouched, edited or ahead (D1303)", async () => {
  const lib = join(d, "lib");
  mkdirSync(lib);
  g(lib, "init", "-q", "-b", "main");
  writeFileSync(join(lib, "l.txt"), "lib\n");
  g(lib, "add", ".");
  g(lib, "commit", "-qm", "lib");
  const seed = join(d, "seed");
  g(seed, "submodule", "--quiet", "add", lib, "forks/lib");
  g(seed, "commit", "-qm", "with lib");
  g(seed, "push", "-q", origin, "main");
  const at = ["plain", "edited", "ahead"].map((n) => {
    const c = clone("t9", n);
    g(c, "submodule", "--quiet", "update", "--init");
    g(join(c, "forks/lib"), "remote", "set-url", "origin", "https://example.com/acme/lib.git");
    return c;
  });
  writeFileSync(join(at[1]!, "forks/lib/new.txt"), "mine\n");
  g(join(at[2]!, "forks/lib"), "switch", "-qc", "side");
  g(join(at[2]!, "forks/lib"), "commit", "-q", "--allow-empty", "-m", "only here");
  g(join(at[2]!, "forks/lib"), "switch", "-q", "--detach", "HEAD~1");
  expect((await go(100)).kept).toEqual({ cant_tell: 3 });
  const r = await go(200);
  expect(r.gone).toEqual([]);
  expect(r.planned?.map((c) => c.path).sort()).toEqual([...at].sort()); // saved as the folder it is (copy-ends.test.ts)
});

test("a copy another leans on stays while that one does, and goes with it", async () => {
  const main = clone("t1", "main");
  const tree = join(data, "scratch/t1/tree");
  g(main, "worktree", "add", "-q", "-b", "side", tree);
  const borrower = join(data, "scratch/t2/borrower");
  mkdirSync(join(data, "scratch/t2"), { recursive: true });
  g(d, "clone", "-q", "--shared", main, borrower);
  writeFileSync(join(borrower, "a.txt"), "x\n");
  const r = await go(25);
  expect(r.gone.map((c) => c.path)).toEqual([tree]);
  expect(r.kept).toEqual({ depended_on: 1, recent: 1 });
  expect(g(main, "worktree", "list").split("\n").length).toBe(1);
  expect(g(main, "branch", "--list", "side")).toContain("side");
  // The borrower goes at three days (its origin is a folder here, so its commits count as only there), then main.
  expect((await go(73)).gone.map((c) => c.path).sort()).toEqual([borrower, main].sort());
});

test("a nearly full disk takes the longest untouched first, from six hours, only until there is room", async () => {
  const older = clone("t1", "older");
  await Bun.sleep(30);
  const newer = clone("t2", "newer");
  expect((await go(5, { need: 1 })).gone).toEqual([]);
  expect((await go(7, { need: 1 })).gone.map((c) => c.path)).toEqual([older]);
  expect(existsSync(newer)).toBe(true);
});

test("a save that fails keeps the copy", async () => {
  const a = clone("t1", "a");
  writeFileSync(join(data, "saved-work"), "a file where the folder belongs");
  await go(200);
  const r = await go(201);
  expect(r).toMatchObject({ gone: [], kept: { not_saved: 1 } });
  expect(existsSync(a)).toBe(true);
  rmSync(join(data, "saved-work"));
  expect((await go(201.5)).kept).toEqual({ not_saved: 1 }); // tried again after an hour, then two (D1303)
  await go(203);
  expect((await savedCopies(data, "t1")).length).toBe(1);
});

test("a partial clone an earlier Ducter saved as a bundle beside what its remote has still comes back (D1177)", async () => {
  g(origin, "config", "uploadpack.allowFilter", "true");
  g(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  const at = join(data, "scratch/t1/work");
  mkdirSync(join(data, "scratch/t1"), { recursive: true });
  g(d, "clone", "-q", "--filter=blob:none", `file://${origin}`, at);
  g(at, "switch", "-qc", "feature");
  writeFileSync(join(at, "b.txt"), "mine\n");
  g(at, "add", ".");
  g(at, "commit", "-qm", "only here");
  const tip = g(at, "rev-parse", "HEAD");
  writeFileSync(join(at, "a.txt"), "stashed\n");
  g(at, "stash", "-q");
  const save = join(data, "saved-work/t1-old1");
  mkdirSync(save, { recursive: true });
  const of = (b: string) => g(at, "rev-parse", b);
  g(at, "bundle", "create", "-q", join(save, "work.bundle"), "HEAD", "--branches", "refs/stash", "--not", "origin/main");
  const when = new Date().toISOString();
  writeFileSync(join(save, "copy.json"), JSON.stringify({ partial: true, heads: { main: of("main"), feature: tip }, stash: of("refs/stash"), task: "t1", path: at, at: when, savedAt: when, url: `file://${origin}`, branch: "feature", tip, commits: 1, files: 0 }));
  rmSync(at, { recursive: true });
  expect(await restoreCopies(data, "t1")).toMatchObject({ back: [{ path: at }], failed: [] });
  expect([g(at, "symbolic-ref", "--short", "HEAD"), of("HEAD"), g(at, "show", "stash@{0}:a.txt"), readFileSync(join(at, "b.txt"), "utf8")]).toEqual(["feature", tip, "stashed", "mine\n"]);
});
