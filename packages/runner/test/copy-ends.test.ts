// D1303: no copy stays without an end. Each way a copy was kept for good on a real computer, made with real git: it is
// saved and proven saved, goes, and comes back as it was; or it stays with its reason and since when.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CopiesTidied, copiesBack, restoreCopies, savedCopies, tidyCopies } from "../src/copy-tidy.ts";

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
  expect(back.failed).toEqual([]);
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
  g(d, "clone", "-q", origin, inner);
  g(inner, "remote", "set-url", "origin", "https://example.com/acme/lib.git");
  put(inner, "a.txt", "changed\n");
  const clean = join(at, "vendor/other");
  g(d, "clone", "-q", origin, clean);
  g(clean, "remote", "set-url", "origin", "https://example.com/acme/other.git");
  put(at, "mine.txt");
  const back = await ends(at);
  expect(back.back.map((s) => s.path)).toEqual([at, inner]);
  expect(back.clean.map((s) => s.path)).toEqual([clean]);
  expect([read(at, "mine.txt"), read(inner, "a.txt")]).toEqual(["mine.txt\n", "changed\n"]);
  expect(g(inner, "remote", "get-url", "origin")).toBe("https://example.com/acme/lib.git");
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

posix("files marked so that status hides their changes: the changes are read all the same", async () => {
  const at = clone("t1", "app");
  g(at, "update-index", "--assume-unchanged", "a.txt");
  put(at, "a.txt", "hidden change\n");
  await ends(at);
  expect(read(at, "a.txt")).toBe("hidden change\n");
  const same = clone("t2", "same");
  g(same, "update-index", "--skip-worktree", "a.txt"); // marked, nothing changed
  const r = await twice(9 * DAY);
  expect(r.gone.map((c) => [c.path, c.files])).toContainEqual([same, 0]);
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

posix("a lock git left behind when it was stopped holds nothing", async () => {
  const at = clone("t1", "app");
  put(at, ".git/index.lock", "");
  expect((await go(5)).kept).toEqual({ mid_operation: 1 });
  expect((await twice(2 * DAY)).gone.map((c) => c.path)).toEqual([at]);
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

posix("a partial clone whose branch moved on at its remote: the commit it stands on is asked for by name", async () => {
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
    expect((await go(8 * DAY)).gone.map((c) => c.path).sort()).toEqual([clean, work]);
    const back = await restoreCopies(data, "t1");
    expect(back).toMatchObject({ back: [{ path: work }], failed: [] });
    expect([g(work, "rev-parse", "HEAD"), read(work, "b.txt")]).toEqual([tip, "mine\n"]);
  });
});

posix("a partial clone whose remote is gone is kept whole", async () => {
  const at = partial("a");
  g(at, "remote", "set-url", "origin", "https://127.0.0.1:9/none.git");
  put(at, "b.txt", "mine\n");
  expect((await go(4 * DAY)).kept).toEqual({ not_saved: 1 });
  await ends(at);
  expect(read(at, "b.txt")).toBe("mine\n");
  expect(g(at, "log", "--format=%s")).toBe("first");
});

posix("a worktree somebody's agent locked and left goes", async () => {
  const main = clone("t1", "main");
  const tree = join(data, "scratch/t1/tree");
  g(main, "worktree", "add", "-q", tree);
  g(main, "worktree", "lock", "--reason", "agent (pid 1)", tree);
  expect((await go(2 * DAY)).gone.map((c) => c.path).sort()).toEqual([main, tree]);
});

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

posix("big files git doesn't have: kept with it, a week on", async () => {
  const at = clone("t1", "app");
  put(at, "film.bin", Buffer.alloc(210 * 1024 ** 2));
  expect((await twice(4 * DAY)).kept).toEqual({ too_big: 1 });
  await ends(at);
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

posix("saved work of a kind that stayed for good before D1303 outlives its month, counted with its age, until it may expire; the rest goes as before", async () => {
  const plain = clone("t1", "plain");
  put(plain, "a.txt", "changed\n");
  const broken = clone("t1", "broken");
  put(broken, "only.txt", "mine\n");
  rmSync(join(broken, ".git/HEAD"));
  const locked = clone("t1", "locked");
  put(locked, "only.txt", "mine\n");
  put(locked, ".git/index.lock", "");
  const outer = clone("t1", "outer");
  g(outer, "clone", "-q", origin, "inside");
  put(outer, "inside/only.txt", "mine\n");
  await twice(8 * DAY);
  expect([plain, broken, locked, outer].filter((x) => existsSync(x))).toEqual([]);
  const names = async () => (await savedCopies(data, "t1")).map((s) => s.path.slice(join(data, "scratch/t1/").length)).sort();
  const all = ["broken", "locked", "outer", "outer/inside", "plain"];
  expect(await names()).toEqual(all);
  const before = await go(20 * DAY, { expire: false });
  expect(await names()).toEqual(all);
  expect(before.savedWaits).toMatchObject({ n: 4 });
  expect(before.savedWaits!.bytes).toBeGreaterThan(0);
  const r = await go(400 * DAY, { expire: false }); // NEW_SAVES_EXPIRE off
  expect(await names()).toEqual(all.slice(0, 4));
  expect(r.savedWaits).toEqual(before.savedWaits!);
  expect(Math.abs(Date.parse(r.savedWaits!.since) - (Date.now() + (8 * DAY + 1) * HOUR))).toBeLessThan(HOUR);
  const on = await go(400 * DAY, { expire: true });
  expect(await names()).toEqual([]);
  expect(on.savedWaits).toBeUndefined();
});
