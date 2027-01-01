// D1303: no copy stays without an end. Each way a copy was kept for good on a real computer, made with real git: it is
// saved and proven saved, goes, and comes back as it was; or it stays with its reason and since when.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CopiesTidied, copiesBack, copiesNote, restoreCopies, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { buildFolders } from "../src/folder-save.ts";
import { lockWaits } from "../src/saved-lock.ts";

const HOUR = 3600_000;
const DAY = 24;
let d = "", data = "", origin = "", seed = "";
const g = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...a]);
  if (!r.success) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
};
const put = (dir: string, rel: string, text: string | Buffer = `${rel}\n`) => {
  mkdirSync(join(dir, rel, ".."), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const read = (dir: string, rel: string) => readFileSync(join(dir, rel), "utf8");
/** A clone whose origin reads as one on the network, as a task's are. */
const clone = (task: string, name: string, ...o: string[]) => {
  const at = join(data, "scratch", task, name);
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", ...o, origin, at);
  g(at, "remote", "set-url", "origin", "https://example.com/acme/site.git");
  return at;
};
const go = (hours: number, o: Parameters<typeof tidyCopies>[1] = {}): Promise<CopiesTidied> => tidyCopies(data, { now: Date.now() + hours * HOUR, used: async () => [], ...o });
/** What a real computer does: a pass, and the next one an hour later (D1303: what is new to go is only written down by the first). */
const twice = async (hours: number, o: Parameters<typeof tidyCopies>[1] = {}) => (await go(hours, o), go(hours + 1, o));
/** Only the folder as it is holds this: git is halfway through something. */
const midway = (at: string) => (put(at, ".git/MERGE_HEAD", `${g(at, "rev-parse", "HEAD")}\n`), at);
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "copyends-")));
  data = join(d, "data");
  origin = join(d, "origin.git");
  seed = join(d, "seed");
  mkdirSync(data);
  mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  put(seed, "a.txt", "one\n");
  put(seed, ".gitignore", ".env\ntarget/\n.trees/\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "first");
  g(d, "clone", "-q", "--bare", seed, origin);
});
afterEach(() => {
  setSystemTime();
  Bun.spawnSync(["chmod", "-R", "u+rwX", d]);
  rmSync(d, { recursive: true, force: true });
});
const posix = process.platform === "win32" ? test.skip : test;

/** Goes at the second pass, after its work was saved; comes back when its task goes on. */
const ends = async (at: string, hours = 8 * DAY) => {
  const plan = await go(hours);
  expect(existsSync(at)).toBe(true);
  expect(plan.gone).toEqual([]);
  expect(plan.planned?.map((c) => c.path)).toEqual([at]);
  const r = await go(hours + 1);
  expect(r.gone.map((c) => c.path)).toEqual([at]);
  expect(existsSync(at)).toBe(false);
  const back = await restoreCopies(data, "t1");
  expect([back.failed, back.clean]).toEqual([[], []]);
  return back;
};

posix("a worktree a task made inside its own clone: both go, its files and commits come back", async () => {
  const at = clone("t1", "app");
  const tree = join(at, ".trees/fix");
  g(at, "worktree", "add", "-q", "-b", "fix", tree);
  put(tree, "b.txt", "mine\n");
  g(tree, "add", ".");
  g(tree, "commit", "-qm", "only here");
  const tip = g(tree, "rev-parse", "HEAD");
  put(tree, "c.txt", "not committed\n");
  await ends(at);
  expect(g(at, "rev-parse", "fix")).toBe(tip);
  expect(g(tree, "rev-parse", "HEAD")).toBe(tip);
  expect([read(tree, "b.txt"), read(tree, "c.txt")]).toEqual(["mine\n", "not committed\n"]);
});

posix("another project cloned inside a copy, with work of its own, and one nothing was done in", async () => {
  const at = clone("t1", "app");
  const inner = join(at, "vendor/lib");
  const clean = join(at, "vendor/other");
  for (const x of [inner, clean]) g(d, "clone", "-q", origin, x), g(x, "remote", "set-url", "origin", "https://example.com/acme/lib.git");
  put(inner, "a.txt", "changed\n");
  put(at, "mine.txt");
  expect((await ends(at)).back.map((s) => s.path)).toEqual([at]);
  expect([read(at, "mine.txt"), read(inner, "a.txt"), read(clean, "a.txt")]).toEqual(["mine.txt\n", "changed\n", "one\n"]);
  for (const x of [at, inner, clean]) g(x, "fsck", "--strict");
});

posix("work in a submodule comes back in its place", async () => {
  const lib = join(d, "lib");
  mkdirSync(lib);
  g(lib, "init", "-q", "-b", "main");
  put(lib, "l.txt");
  g(lib, "add", ".");
  g(lib, "commit", "-qm", "lib");
  g(seed, "submodule", "--quiet", "add", lib, "forks/lib");
  g(seed, "commit", "-qm", "with lib");
  g(seed, "push", "-q", origin, "main");
  const at = clone("t1", "app");
  g(at, "submodule", "--quiet", "update", "--init");
  const sub = join(at, "forks/lib");
  g(sub, "commit", "-q", "--allow-empty", "-m", "only here");
  put(sub, "new.txt");
  const tip = g(sub, "rev-parse", "HEAD");
  await ends(at);
  expect([g(sub, "rev-parse", "HEAD"), read(sub, "new.txt")]).toEqual([tip, "new.txt\n"]);
});

posix("a submodule that was put away, its work still in the copy's git folder: it comes back there", async () => {
  const lib = join(d, "lib");
  mkdirSync(lib);
  g(lib, "init", "-q", "-b", "main");
  put(lib, "l.txt");
  g(lib, "add", "."), g(lib, "commit", "-qm", "lib");
  const at = clone("t1", "app");
  g(at, "submodule", "--quiet", "add", lib, "lib");
  g(join(at, "lib"), "checkout", "-q", "-b", "fix");
  put(join(at, "lib"), "fix.txt");
  g(join(at, "lib"), "add", "."), g(join(at, "lib"), "commit", "-qm", "fix");
  const mine = g(join(at, "lib"), "rev-parse", "HEAD");
  g(at, "submodule", "--quiet", "deinit", "-f", "lib");
  await ends(at);
  expect(g(join(at, ".git/modules/lib"), "log", "-1", "--format=%H %s", "fix")).toBe(`${mine} fix`);
});

posix("files marked so that status hides their changes: the changes are read all the same", async () => {
  const at = clone("t1", "app");
  g(at, "update-index", "--assume-unchanged", "a.txt");
  put(at, "a.txt", "hidden change\n");
  await ends(at);
  expect(read(at, "a.txt")).toBe("hidden change\n");
});

posix("halfway through a merge: after a week it is kept whole, and comes back halfway through", async () => {
  const at = clone("t1", "app");
  g(at, "switch", "-qc", "side");
  put(at, "a.txt", "side\n");
  g(at, "commit", "-qam", "side");
  g(at, "switch", "-q", "main");
  put(at, "a.txt", "main\n");
  g(at, "commit", "-qam", "main");
  Bun.spawnSync(["git", "-C", at, "-c", "user.name=T", "-c", "user.email=t@example.com", "merge", "side"]);
  expect(existsSync(join(at, ".git/MERGE_HEAD"))).toBe(true);
  const status = g(at, "status", "--porcelain");
  expect((await twice(6 * DAY)).kept).toEqual({ mid_operation: 1 });
  await ends(at);
  expect(g(at, "status", "--porcelain")).toBe(status);
  expect(existsSync(join(at, ".git/MERGE_HEAD"))).toBe(true);
});

posix("git's own state comes back as it was: stashes, what is staged, reflogs, tags, notes, hooks, a branch just begun; what a build makes doesn't", async () => {
  const at = clone("t1", "app");
  for (const n of ["one", "two"]) put(at, "a.txt", `${n}\n`), g(at, "stash");
  g(at, "commit", "-q", "--allow-empty", "-m", "left behind");
  const left = g(at, "rev-parse", "HEAD");
  g(at, "reset", "-q", "--hard", "HEAD~1");
  g(at, "tag", "-am", "mine", "v9");
  g(at, "notes", "add", "-m", "measured", "HEAD");
  put(at, "s.txt", "staged only\n");
  g(at, "add", "s.txt");
  put(at, "s.txt", "on disk\n");
  put(at, ".git/hooks/post-commit", "#!/bin/sh\n./mine\n");
  chmodSync(join(at, ".git/hooks/post-commit"), 0o755);
  put(at, "odd name\nwith a break", "x");
  symlinkSync("nowhere", join(at, "link"));
  mkdirSync(join(at, "empty"));
  put(at, "target/CACHEDIR.TAG", "Signature: 8a477f597d28d172789f06886806bc55");
  put(at, "target/out");
  midway(at);
  const state = () => [["stash", "list", "--format=%H"], ["status", "--porcelain", "-z"], ["reflog", "--all", "--format=%H %gs"], ["for-each-ref"], ["diff", "--cached"], ["log", "-1", "--format=%N"], ["cat-file", "-t", left]].map((a) => g(at, ...a));
  const was = state();
  await ends(at);
  expect(state()).toEqual(was);
  expect([read(at, "odd name\nwith a break"), readlinkSync(join(at, "link")), existsSync(join(at, "empty")), statSync(join(at, ".git/hooks/post-commit")).mode & 0o777, existsSync(join(at, "target"))]).toEqual(["x", "nowhere", true, 0o755, false]);
  g(at, "fsck", "--strict");
}, 30_000);

posix("a save that isn't the same as the folder is none: the copy stays, and is tried again later", async () => {
  const at = midway(clone("t1", "app"));
  put(at, "n.bin", "the real content");
  const bin = join(d, "bin");
  mkdirSync(bin);
  const tar = Bun.which("tar")!;
  writeFileSync(join(bin, "tar"), `#!/bin/bash\n${tar} "$@" || exit 1\nfor a; do if [ "$p" = -C ]; then [ -f "$a/n.bin" ] && [[ "$a" == */check/0 ]] && printf x | dd of="$a/n.bin" conv=notrunc 2>/dev/null; fi; p=$a; done\nexit 0\n`, { mode: 0o755 });
  const was = process.env.PATH;
  process.env.PATH = `${bin}:${was}`;
  try {
    const r = await twice(8 * DAY);
    expect([r.kept, r.stays![0]!.why]).toEqual([{ mid_operation: 1 }, expect.stringContaining("n.bin isn't the same in the save")]);
  } finally {
    process.env.PATH = was;
  }
  expect(read(at, "n.bin")).toBe("the real content");
  expect((await go(9 * DAY)).gone.map((c) => c.path)).toEqual([at]);
});

posix("git data that lies elsewhere keeps the folder: a worktree of a living repository inside it, borrowed history, a worktree that hangs on it from outside", async () => {
  const other = join(d, "other");
  g(d, "clone", "-q", origin, other);
  const a = clone("t1", "a");
  g(other, "worktree", "add", "-q", join(a, "inner"));
  put(a, "inner/b.txt", "mine\n");
  const b = join(data, "scratch/t1/b");
  g(d, "clone", "-q", "--shared", other, b);
  midway(b);
  const c = midway(clone("t1", "c"));
  g(c, "worktree", "add", "-q", join(d, "outside"));
  const r = await twice(9 * DAY);
  expect([r.gone, [a, b, c].map((x) => existsSync(x))]).toEqual([[], [true, true, true]]);
  const why = (p: string) => r.stays!.find((s) => s.path === p)!.why;
  expect([why(a), why(b), why(c)]).toEqual([expect.stringContaining("the git data of inner is somewhere else"), expect.stringContaining("borrows the history"), expect.stringContaining("hangs on it")]);
}, 30_000);

posix("put back once, and deleted by the task since: not put back again; a save whose date was cut off by a full disk is never written over", async () => {
  const at = midway(clone("t1", "app"));
  await ends(at);
  rmSync(at, { recursive: true });
  expect(await restoreCopies(data, "t1")).toEqual({ back: [], failed: [], clean: [] });
  expect(existsSync(at)).toBe(false);
  const dir = join(data, "saved-work");
  const first = readdirSync(dir).find((n) => n.startsWith("t1-"))!;
  writeFileSync(join(dir, first, "folder.json"), "");
  put(clone("t1", "app"), "b.txt");
  await go(20 * DAY);
  expect([existsSync(at), existsSync(join(dir, first, "tree-0.tgz")), readdirSync(dir).filter((n) => n.startsWith("t1-")).length]).toEqual([false, true, 2]);
});

posix("a Ducter from before keeps each save as long as this one does, and sees no folder it can't put back", async () => {
  midway(clone("t1", "app"));
  put(clone("t1", "two"), "b.txt");
  const now = Date.now();
  await tidyCopies(data, { now: now + 216 * HOUR, used: async () => [] });
  await tidyCopies(data, { now: now + 217 * HOUR, used: async () => [] });
  const dir = join(data, "saved-work");
  const jsons = readdirSync(dir).filter((n) => n.startsWith("t1-")).flatMap((n) => readdirSync(join(dir, n)).filter((x) => x === "copy.json" || x === "folder.json").map((x) => [x, JSON.parse(read(join(dir, n), x))] as const));
  expect(jsons.map(([n]) => n).sort()).toEqual(["copy.json", "folder.json"]);
  // It lets go 30 days after `at`: that is the 90th day.
  for (const [, j] of jsons) expect(Date.parse(j.at) + 30 * DAY * HOUR - Date.parse(j.savedAt)).toBe(90 * DAY * HOUR);
});

posix("git can't read it: a worktree whose clone is gone, and a clone that borrowed from one that is gone", async () => {
  const main = clone("t1", "main");
  const tree = join(data, "scratch/t1/tree");
  g(main, "worktree", "add", "-q", tree);
  put(tree, "b.txt", "mine\n");
  rmSync(main, { recursive: true });
  const back = await ends(tree);
  expect(back.back.map((s) => s.path)).toEqual([tree]);
  expect(read(tree, "b.txt")).toBe("mine\n");
  rmSync(tree, { recursive: true });
  const lender = clone("t1", "lender");
  const borrower = join(data, "scratch/t1/borrower");
  g(d, "clone", "-q", "--shared", lender, borrower);
  put(borrower, "b.txt", "mine too\n");
  rmSync(lender, { recursive: true });
  rmSync(join(data, "saved-work"), { recursive: true });
  await ends(borrower);
  expect(read(borrower, "b.txt")).toBe("mine too\n");
});

/** A clone without its files' text, whose origin answers as GitHub does. */
const partial = (name: string, ...o: string[]) => {
  g(origin, "config", "uploadpack.allowFilter", "true");
  g(origin, "config", "uploadpack.allowAnySHA1InWant", "true");
  const at = join(data, "scratch/t1", name);
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", "--filter=blob:none", ...o, `file://${origin}`, at);
  return at;
};
const answers = async (f: (url: string) => Promise<void>) => {
  writeFileSync(join(d, "ssh"), '#!/bin/sh\nfor last; do :; done\neval "$last"\n', { mode: 0o755 });
  const env = { GIT_SSH_COMMAND: join(d, "ssh"), GIT_SSH_VARIANT: "simple" };
  Object.assign(process.env, env);
  try {
    await f(`ssh://example.com${origin}`);
  } finally {
    for (const k of Object.keys(env)) delete process.env[k];
  }
};

/** A branch is merged and deleted at its remote, which then throws away what nothing names, as a server does some day. */
const forgets = (at: string, branch: string) => {
  Bun.spawnSync(["git", "-C", at, "update-ref", "-d", `refs/heads/${branch}`]);
  g(at, "reflog", "expire", "--expire=now", "--all");
  g(at, "gc", "-q", "--prune=now");
};
posix("no answer of a remote is proof: a pushed branch it deletes after the copy went is still there, of a partial clone and of a submodule", () => answers(async (url) => {
  const lib = join(d, "lib.git");
  g(d, "clone", "-q", "--bare", seed, lib);
  const [cut, whole] = [partial("cut"), clone("t1", "whole")];
  g(whole, "submodule", "--quiet", "add", lib, "lib");
  const tips = ([[cut, url], [join(whole, "lib"), url.replace(origin, lib)]] as const).map(([x, at]) => {
    g(x, "remote", "set-url", "origin", at);
    g(x, "checkout", "-q", "-b", "fix");
    put(x, "n.txt", "mine\n");
    g(x, "add", "n.txt");
    g(x, "commit", "-qm", "pushed");
    g(x, "push", "-q", "origin", "fix");
    return g(x, "rev-parse", "HEAD");
  });
  put(cut, "u.txt", "only here\n");
  g(whole, "add", "lib");
  g(whole, "commit", "-qm", "names it");
  await twice(8 * DAY);
  expect([existsSync(cut), existsSync(whole)]).toEqual([false, false]);
  put(seed, "later.txt");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "moved on");
  g(seed, "push", "-q", origin, "main");
  for (const x of [origin, lib]) forgets(x, "fix");
  expect(Bun.spawnSync(["git", "--git-dir", lib, "cat-file", "-e", tips[1]!]).success).toBe(false);
  expect((await restoreCopies(data, "t1")).failed).toEqual([]);
  expect([cut, join(whole, "lib")].map((x) => [g(x, "rev-parse", "HEAD"), read(x, "n.txt")])).toEqual(tips.map((t) => [t, "mine\n"]));
}), 30_000);

posix("a partial clone whose branch moved on at its remote is saved as the folder it is", async () => {
  const clean = partial("clean", "--single-branch", "--no-tags");
  const work = partial("work", "--single-branch", "--no-tags");
  put(work, "b.txt", "mine\n");
  g(work, "add", ".");
  g(work, "commit", "-qm", "only here");
  const tip = g(work, "rev-parse", "HEAD");
  put(seed, "a.txt", "two\n");
  g(seed, "commit", "-qam", "second");
  g(seed, "push", "-q", origin, "main"); // no branch there ends where these two stand
  await answers(async (url) => {
    for (const c of [clean, work]) g(c, "remote", "set-url", "origin", url);
    const r = await go(8 * DAY);
    expect([r.gone, r.planned?.map((c) => c.path).sort()]).toEqual([[], [clean, work]]);
    expect((await go(8 * DAY + 1)).gone.map((c) => c.path).sort()).toEqual([clean, work]);
    const back = await restoreCopies(data, "t1");
    expect([back.back.map((b) => b.path).sort(), back.failed]).toEqual([[clean, work], []]);
    expect([g(work, "rev-parse", "HEAD"), read(work, "b.txt")]).toEqual([tip, "mine\n"]);
  });
});

posix("a partial clone whose remote is gone is kept whole", async () => {
  const at = partial("a");
  g(at, "remote", "set-url", "origin", "https://127.0.0.1:9/none.git");
  put(at, "b.txt", "mine\n");
  const r = await go(4 * DAY);
  expect([r.gone, r.kept, r.why]).toEqual([[], { only_here: 1 }, { partial: 1 }]);
  await ends(at);
  expect(read(at, "b.txt")).toBe("mine\n");
  expect(g(at, "log", "--format=%s")).toBe("first");
});

/** A partial clone with two worktrees beside it, one with a submodule cloned by hand and work in each of the four. */
const together = () => {
  const lib = join(d, "lib.git");
  g(d, "clone", "-q", "--bare", seed, lib);
  const at = partial("main");
  const [wt, sub] = ["wt", "sub"].map((n) => join(data, "scratch/t1", n)) as [string, string];
  g(at, "worktree", "add", "-q", "-b", "side", wt);
  g(at, "worktree", "add", "-q", "-b", "with-lib", sub);
  put(wt, "big.txt", randomBytes(2 * 1024 ** 2));
  g(wt, "add", ".");
  g(wt, "commit", "-qm", "only here");
  put(wt, "a.txt", "changed\n");
  put(wt, "staged.txt"), g(wt, "add", "staged.txt");
  put(wt, ".env", "KEY=x\n");
  put(at, "u.txt", "untracked\n");
  put(wt, "run.sh", "#!/bin/sh\n"), chmodSync(join(wt, "run.sh"), 0o755), g(wt, "add", "run.sh");
  g(sub, "submodule", "--quiet", "add", lib, "lib");
  put(join(sub, "lib"), "l.txt", "in the submodule\n");
  g(join(sub, "lib"), "add", "."), g(join(sub, "lib"), "commit", "-qm", "lib");
  const state = () => [at, wt, sub, join(sub, "lib")].map((x) => [g(x, "rev-parse", "HEAD"), g(x, "status", "--porcelain"), g(x, "log", "--format=%s"), g(x, "rev-parse", "--path-format=absolute", "--git-common-dir")]).concat([[read(wt, "a.txt"), read(wt, ".env"), read(at, "u.txt"), `${statSync(join(wt, "run.sh")).mode}`, g(at, "worktree", "list")]]);
  return { at, wt, sub, state, all: [at, sub, wt] };
};
const paths = (xs: { path: string }[] | undefined) => (xs ?? []).map((x) => x.path).sort();

posix("a partial clone and the worktrees that hang on it go as one save and come back as they were, each at its place; what git has isn't packed twice", async () => {
  const { wt, state, all } = together();
  const was = state();
  const first = await go(8 * DAY);
  expect([first.gone, paths(first.planned)]).toEqual([[], all]);
  const r = await go(8 * DAY + 1);
  expect([paths(r.gone), r.kept, all.some((x) => existsSync(x))]).toEqual([all, {}, false]);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  const saves = await savedCopies(data, "t1");
  expect(saves.length).toBe(1);
  const size = readdirSync(join(data, "saved-work", saves[0]!.id)).filter((f) => f.endsWith(".tgz")).map((f) => statSync(join(data, "saved-work", saves[0]!.id, f)).size);
  expect([size.length, size.reduce((a, b) => a + b) < 1024 ** 2]).toEqual([3, true]); // the 2 MB once, in the pool
  const back = await restoreCopies(data, "t1");
  expect([back.failed, paths(back.back)]).toEqual([[], all]);
  expect(state()).toEqual(was);
  expect(readdirSync(join(data, "scratch/t1")).sort()).toEqual(["main", "sub", "wt"]);
  g(wt, "fsck", "--connectivity-only");
  expect(copiesNote(back)).toContain(`- ${wt}: put back as the folder it was`);
}, 60_000);

posix("one of them in use, just touched, changed meanwhile or wanted from elsewhere: all of them stay", async () => {
  const { at, wt, all } = together();
  const stands = (r: Awaited<ReturnType<typeof go>>) => expect([r.gone, all.every((x) => existsSync(x))]).toEqual([[], true]);
  for (const used of [at, wt]) for (const h of [8 * DAY, 8 * DAY + 1]) stands(await go(h, { used: async () => [used] }));
  let n = 0;
  await go(8 * DAY);
  stands(await go(8 * DAY + 1, { used: async () => (n++ && put(wt, "late.txt"), []) })); // written to while it was saved
  expect(await savedCopies(data, "t1")).toEqual([]);
  rmSync(join(wt, "late.txt"));
  const far = join(data, "scratch/t2/far");
  mkdirSync(join(far, ".."), { recursive: true });
  g(at, "worktree", "add", "-q", "--detach", far);
  await go(9 * DAY);
  const r = await go(9 * DAY + 1);
  stands(r);
  expect(r.stays?.find((s) => s.path === far)?.why).toContain("somewhere else");
  g(at, "worktree", "remove", far);
  await go(10 * DAY);
  expect(paths((await go(10 * DAY + 1)).gone)).toEqual(all);
}, 60_000);

posix("stopped while they were moved aside, or moved back: nothing is half there", async () => {
  const { at, wt, sub, state, all } = together();
  const was = state();
  // Two of the three were moved when Ducter stopped.
  await go(8 * DAY);
  const part = join(data, "scratch/.going/t1-0123456789.part");
  mkdirSync(part, { recursive: true });
  const save = join(data, "saved-work/t1-0123456789");
  mkdirSync(save, { recursive: true });
  writeFileSync(join(part, "paths.json"), JSON.stringify({ id: "t1-0123456789", paths: [at, wt, sub] }));
  renameSync(at, join(part, "0")), renameSync(wt, join(part, "1"));
  await restoreCopies(data, "t1");
  expect([state(), existsSync(part), existsSync(save)]).toEqual([was, false, false]);
  // One can't be moved: all stay where they are.
  chmodSync(join(data, "scratch/t1"), 0o555);
  if (process.getuid?.()) expect((await twice(8 * DAY + 2)).gone).toEqual([]);
  chmodSync(join(data, "scratch/t1"), 0o755);
  expect([state(), await savedCopies(data, "t1")]).toEqual([was, []]);
  await twice(12 * DAY);
  expect(existsSync(at)).toBe(false);
  // One of the three stood at its place again when Ducter stopped.
  const dir = join(data, "saved-work", (await savedCopies(data, "t1"))[0]!.id);
  const order = [at, ...(await savedCopies(data, "t1"))[0]!.with!.map((w) => w.path)];
  expect(await buildFolders(dir, order.map((p) => `${p}.ducter-back`))).toBe(true);
  writeFileSync(join(dir, "putting"), "");
  renameSync(`${at}.ducter-back`, at);
  const back = await restoreCopies(data, "t1");
  expect([back.failed, paths(back.back), state()]).toEqual([[], all, was]);
}, 60_000);

posix("stopped while they moved back in, and the task never went on: the next pass puts all in their places, and what was half built goes", async () => {
  const { at, wt, state, all } = together();
  const was = state();
  await twice(8 * DAY);
  const [s] = await savedCopies(data, "t1");
  const dir = join(data, "saved-work", s!.id);
  const order = [at, ...s!.with!.map((w) => w.path)];
  mkdirSync(join(`${wt}.ducter-back`, ".git"), { recursive: true }); // stopped before the mark
  const pack = join(dir, readdirSync(dir).find((n) => n.endsWith(".tgz"))!);
  const whole = readFileSync(pack);
  writeFileSync(pack, whole.subarray(0, 100));
  await go(19 * DAY);
  expect(existsSync(`${wt}.ducter-back`)).toBe(true); // its save can't be read: this may be the last of it
  writeFileSync(pack, whole);
  expect((await go(20 * DAY)).looked).toBe(0);
  expect(existsSync(`${wt}.ducter-back`)).toBe(false);
  expect(await buildFolders(dir, order.map((p) => `${p}.ducter-back`))).toBe(true);
  writeFileSync(join(dir, "putting"), "");
  renameSync(`${at}.ducter-back`, at);
  await twice(21 * DAY);
  expect(readdirSync(join(data, "scratch/t1")).filter((n) => n.endsWith(".ducter-back"))).toEqual([]);
  const back = await restoreCopies(data, "t1");
  expect([back.failed, paths(back.back), state()]).toEqual([[], all, was]);
}, 60_000);

posix("a file git has in other words (line ends), a read-only one and one whose text the history lost: each is packed as it is", async () => {
  const at = midway(clone("t1", "app"));
  put(at, ".gitattributes", "*.txt text eol=crlf\n");
  put(at, "w.txt", "one\r\ntwo\r\n");
  put(at, "-dash 'q' ü.md", "odd name\n");
  put(at, "ro/x.md", "kept\n");
  g(at, "add", ".");
  g(at, "commit", "-qm", "words");
  midway(at);
  chmodSync(join(at, "ro/x.md"), 0o444), chmodSync(join(at, "ro"), 0o555);
  await ends(at);
  expect([read(at, "w.txt"), read(at, "-dash 'q' ü.md"), statSync(join(at, "ro/x.md")).mode & 0o777]).toEqual(["one\r\ntwo\r\n", "odd name\n", 0o444]);
  chmodSync(join(at, "ro"), 0o755);
  const gone = g(at, "rev-parse", "HEAD:-dash 'q' ü.md");
  // Its history came back in a pack.
  const packs = join(at, ".git/objects/pack");
  const held = readdirSync(packs).filter((n) => n.endsWith(".pack")).map((n) => readFileSync(join(packs, n)));
  rmSync(packs, { recursive: true }), mkdirSync(packs);
  for (const b of held) Bun.spawnSync(["git", "-C", at, "unpack-objects", "-q"], { stdin: b });
  rmSync(join(at, ".git/objects", gone.slice(0, 2), gone.slice(2)));
  await ends(at, 9 * DAY);
  expect(read(at, "-dash 'q' ü.md")).toBe("odd name\n");
}, 30_000);

posix("a clone whose worktree lies deeper than the look goes, or in a folder reached by a link, is not held by it for good", async () => {
  const main = clone("t1", "main");
  const deep = join(data, "scratch/t1/a/b/c/d/e/f/tree");
  g(main, "worktree", "add", "-q", deep);
  await go(2 * DAY);
  const r = await go(2 * DAY + 1);
  expect([existsSync(deep), existsSync(main), r.kept]).toEqual([false, false, {}]);
  const real = join(d, "real");
  renameSync(data, real);
  symlinkSync(real, data);
  const again = clone("t1", "again");
  g(again, "worktree", "add", "-q", join(again, ".trees/x"));
  await twice(9 * DAY);
  expect(existsSync(again)).toBe(false);
});

posix("a disk that runs low: a copy whose save would take more than it gives back isn't saved early, and goes at its ordinary time", async () => {
  const at = clone("t2", "app");
  const wt = join(data, "scratch/t1/wt");
  mkdirSync(join(wt, ".."), { recursive: true });
  g(at, "worktree", "add", "-q", "-b", "mine", wt);
  // Two versions in its history, one on disk.
  for (const n of [1, 2]) writeFileSync(join(wt, "film.db"), randomBytes(3 * 1024 ** 2)), g(wt, "add", "."), g(wt, "commit", "-qm", `v${n}`);
  const low = await go(8, { need: 1, busy: ["t2"] });
  expect([existsSync(wt), low.kept.not_saved, low.stays?.find((s) => s.path === wt)?.why]).toEqual([true, 1, "its save would take as much room as it gives back"]);
  await go(4 * 24, { busy: ["t2"] });
  expect(existsSync(wt)).toBe(false);
});

posix("pushed work whose branch is deleted there once its copy went: the save has it, whoever was asked before", async () => {
  const at = clone("t1", "app");
  g(at, "checkout", "-q", "-b", "fix");
  put(at, "n.txt"), g(at, "add", "."), g(at, "commit", "-qm", "pushed");
  const mine = g(at, "rev-parse", "HEAD");
  g(at, "push", "-q", origin, "fix");
  g(at, "update-ref", "refs/remotes/origin/fix", mine);
  // A second copy of the same costs no room, so it goes on a disk without any.
  const two = clone("t2", "app", "-b", "fix");
  expect((await go(30, { busy: ["t2"] })).gone.map((c) => c.path)).toEqual([at]);
  g(origin, "branch", "-D", "fix"), g(origin, "gc", "-q", "--prune=now");
  const r = await go(31, { need: 1, free: async () => 0 });
  expect([r.gone.map((c) => c.path), r.bytes > 0]).toEqual([[two], true]);
  for (const c of [...(await savedCopies(data, "t1")), ...(await savedCopies(data, "t2"))]) expect(g(join(data, "saved-work/copies.git"), "rev-parse", `refs/keep/${c.id}/HEAD`)).toBe(mine);
});

posix("a proof that takes long and doesn't finish isn't begun again for a day, on a full disk too; then it is", async () => {
  const at = clone("t1", "app");
  put(at, "n.txt"), g(at, "add", "."), g(at, "commit", "-qm", "only here");
  const bin = join(d, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/bash\n[[ "$*" == *"rev-list --objects --quiet"* ]] && exit 1\nexec ${Bun.which("git")} "$@"\n`, { mode: 0o755 });
  const path = process.env.PATH;
  const t0 = Date.now();
  let begun = 0;
  const pass = (hours: number, o = {}) => tidyCopies(data, { now: t0 + (50 + hours) * HOUR, used: async () => [], need: 1, free: async () => (begun++ || setSystemTime(Date.now() + 6 * 60_000), undefined), ...o });
  try {
    process.env.PATH = `${bin}:${path}`;
    expect((await pass(0)).kept).toEqual({ not_saved: 1 });
    const once = begun;
    const again = await pass(3);
    expect([begun, again.kept, again.stays?.map((s) => [s.path, s.bytes > 0])]).toEqual([once, { not_saved: 1 }, [[at, true]]]);
  } finally {
    process.env.PATH = path;
  }
  expect((await pass(25)).gone.map((c) => c.path)).toEqual([at]);
});

posix("hundreds of tags of its own: saved in one file, not each by itself, and all come back", async () => {
  const at = clone("t1", "app");
  const head = g(at, "rev-parse", "HEAD");
  writeFileSync(join(at, ".git/packed-refs"), `# pack-refs with: peeled fully-peeled sorted\n${Array.from({ length: 300 }, (_, i) => `${head} refs/tags/v${String(i).padStart(4, "0")}\n`).join("")}`);
  expect((await go(4 * 24)).gone.length).toBe(1);
  expect(readdirSync(join(data, "saved-work/copies.git/refs"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())).toEqual([]);
  await restoreCopies(data, "t1");
  expect(g(at, "tag").split("\n").length).toBe(300);
});

posix("big files git doesn't have: kept with it, a week on", async () => {
  const at = clone("t1", "app");
  put(at, "film.bin", Buffer.alloc(210 * 1024 ** 2));
  expect((await twice(4 * DAY)).kept).toEqual({ too_big: 1 });
  // The same in a worktree, whose history lies in the clone: what can only be saved as a folder can't be saved there, this can.
  const tree = join(data, "scratch/t2/tree");
  g(clone("t2", "main"), "worktree", "add", "-q", tree);
  put(tree, "dist/out.bin", Buffer.alloc(210 * 1024 ** 2));
  const plan = await go(8 * DAY);
  expect([plan.gone, plan.planned?.map((c) => c.path).sort()]).toEqual([[], [at, tree].sort()]);
  expect(plan.planned![0]!.words).toContain("0.2 GB in files no build is known to make again");
  expect((await go(8 * DAY + 1)).gone.length).toBe(3);
  expect(Number(Bun.spawnSync(["du", "-sm", join(data, "saved-work")]).stdout.toString().split("\t")[0])).toBeLessThan(5);
  for (const t of ["t1", "t2"]) expect((await restoreCopies(data, t)).failed).toEqual([]);
  expect(statSync(join(tree, "dist/out.bin")).size).toBe(210 * 1024 ** 2);
  expect(statSync(join(at, "film.bin")).size).toBe(210 * 1024 ** 2);
}, 60_000);

posix("what can't be removed is left as it was, and is said with its reason, its size and since when", async () => {
  const at = clone("t1", "app");
  put(at, "b.txt");
  const held = join(data, "scratch/t1");
  chmodSync(held, 0o555); // nothing in it may be moved
  const first = await go(4 * DAY);
  expect(first.kept).toEqual({ not_removed: 1 });
  expect([existsSync(join(at, "b.txt")), existsSync(join(at, ".git"))]).toEqual([true, true]);
  const later = await go(6 * DAY);
  expect(later.stays).toMatchObject([{ path: at, task: "t1", keep: "not_removed", since: first.stays![0]!.since }]);
  expect(later.stays![0]!.bytes).toBeGreaterThan(0);
  chmodSync(held, 0o755);
  expect((await go(9 * DAY)).gone.map((c) => c.path)).toEqual([at]);
});

posix("its task goes on while it is being saved: it stays", async () => {
  const at = clone("t1", "app");
  put(at, "b.txt");
  let looks = 0;
  const r = await go(4 * DAY, { used: async () => (++looks === 2 && void (await copiesBack(data, "t1")), []) });
  expect(r.gone).toEqual([]);
  expect(existsSync(join(at, "b.txt"))).toBe(true);
});

posix("written to while it is being saved: it stays, and what was written is there", async () => {
  const at = clone("t1", "app");
  put(at, "b.txt");
  let looks = 0;
  const r = await go(4 * DAY, {
    used: async () => {
      if (++looks === 2) put(at, "b.txt", "newer\n"), utimesSync(join(at, "b.txt"), new Date(), new Date(Date.now() + 4 * DAY * HOUR));
      return [];
    },
  });
  expect(r.gone).toEqual([]);
  expect(read(at, "b.txt")).toBe("newer\n");
});

posix("stopped between the move and the removal: the next pass goes on from there, and the work is saved", async () => {
  const at = clone("t1", "app");
  put(at, "b.txt");
  await go(4 * DAY);
  expect(existsSync(at)).toBe(false);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  // As a pass that was stopped right after the move leaves it: removed a day later, its work is in the save.
  put(join(data, "scratch/.going"), "t1-half/b.txt");
  utimesSync(join(data, "scratch/.going/t1-half"), new Date(), new Date());
  await go(5);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual(["t1-half"]);
  await go(30);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  // Saved once with work, and cloned anew there before it was given back: the newer save never takes the older one's place.
  clone("t1", "app");
  await go(2 * DAY);
  expect(existsSync(at)).toBe(false);
  expect(readdirSync(join(data, "saved-work")).filter((n) => n.startsWith("t1-")).length).toBe(2);
});

// Two processes, the first stopped between two of its moves: with a lock for it the second waits, and on a disk that gives none neither removes what the other put in place.
for (const locks of [true, false])
  posix(`two Ducters give a task its copies back at once, ${locks ? "one after the other" : "on a disk without locks"}: what the task does in them stays`, async () => {
    if (!locks && !process.getuid?.()) return;
    const { at, wt, state, all } = together();
    const was = state();
    await twice(8 * DAY);
    expect(existsSync(at)).toBe(false);
    if (!locks) for (const n of [...readdirSync(join(data, "saved-work/locks")), ""]) chmodSync(join(data, "saved-work/locks", n), n ? 0o444 : 0o500);
    const mark = join(d, "hold");
    const src = (n: string) => JSON.stringify(join(import.meta.dir, "../src", n));
    const code = `const { mock } = await import("bun:test"); const real = { ...(await import("node:fs/promises")) }; const { existsSync, writeFileSync } = await import("node:fs");
      let moved = 0; mock.module("node:fs/promises", () => ({ ...real, rename: async (a, b) => { if (String(a).endsWith(".ducter-back") && ++moved === 2) { writeFileSync(${JSON.stringify(mark)}, ""); while (!existsSync(${JSON.stringify(`${mark}.go`)})) await Bun.sleep(10); } return real.rename(a, b); } }));
      const r = await (await import(${src("copy-tidy.ts")})).copiesBack(${JSON.stringify(data)}, "t1"); console.log(r.back.length, r.failed.length);`;
    const p = Bun.spawn([process.execPath, "-e", code], { stdout: "pipe", stderr: "inherit" });
    const waits = { ...lockWaits };
    try {
      while (!existsSync(mark) && p.exitCode === null) await Bun.sleep(10);
      expect([existsSync(mark), existsSync(at), existsSync(wt)]).toEqual([true, true, false]);
      lockWaits.back = 100;
      const r = await copiesBack(data, "t1");
      expect(paths(r!.failed).includes(wt)).toBe(locks); // not now, and its work is safe
      expect(r!.failed.every((s) => !s.bad)).toBe(true);
      writeFileSync(join(at, "next.txt"), "what the task did next");
      writeFileSync(`${mark}.go`, "");
      const said = (await new Response(p.stdout).text()).trim();
      if (locks) expect(said).toBe(`${all.length} 0`);
      lockWaits.back = waits.back;
      await copiesBack(data, "t1"), await copiesBack(data, "t1");
      expect(readFileSync(join(at, "next.txt"), "utf8")).toBe("what the task did next");
      rmSync(join(at, "next.txt"));
      expect(state()).toEqual(was);
    } finally {
      Object.assign(lockWaits, waits);
      p.kill("SIGKILL");
      if (!locks) chmodSync(join(data, "saved-work/locks"), 0o700);
    }
  }, 60_000);

posix("put back halfway, and something else stands in one place since: that and what came back stay as they are", async () => {
  const { at, wt, all } = together();
  await twice(8 * DAY);
  const [s] = await savedCopies(data, "t1");
  const dir = join(data, "saved-work", s!.id);
  const order = [at, ...s!.with!.map((w) => w.path)];
  expect(await buildFolders(dir, order.map((p) => `${p}.ducter-back`))).toBe(true);
  writeFileSync(join(dir, "putting"), "");
  renameSync(`${at}.ducter-back`, at);
  writeFileSync(join(at, "next.txt"), "next");
  put(wt, "new.txt", "another");
  const r = await copiesBack(data, "t1");
  expect([paths(r!.failed), paths(r!.back)]).toEqual([[wt], all.filter((p) => p !== wt)]);
  expect([readFileSync(join(at, "next.txt"), "utf8"), readdirSync(wt), existsSync(`${wt}.ducter-back`), (await savedCopies(data, "t1"))[0]!.back !== undefined]).toEqual(["next", ["new.txt"], false, true]);
}, 60_000);
