// D1304: work that is only in a copy, each kind put there with real git: after the tidy had its passes it is still somewhere, or
// the copy stays and says why. Every one of these lost it before. About 20 s: each is a clone, looked at and compared by real git.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { restoreCopies, tidyCopies } from "../src/copy-tidy.ts";
import { archiveWorktree, copyFacts } from "../src/integrate.ts";
import { mountsIn, removeTree } from "../src/remove-tree.ts";
import { sh } from "../src/run-git.ts";
import { tidyScratch } from "../src/scratch-tidy.ts";

const HOUR = 3600_000;
const TAG = "Signature: 8a477f597d28d172789f06886806bc55";
let d = "", data = "", origin = "", seed = "";
const g = (dir: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "protocol.file.allow=always", ...a]);
  if (!r.success) throw new Error(`git ${a.join(" ")}: ${r.stderr}`);
  return r.stdout.toString().trim();
};
const put = (dir: string, rel: string, text: string | Buffer = `${rel}\n`) => (mkdirSync(join(dir, rel, ".."), { recursive: true }), writeFileSync(join(dir, rel), text));
const clone = (task: string, name: string, ...o: string[]) => {
  const at = join(data, "scratch", task, name);
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", ...o, origin, at);
  g(at, "remote", "set-url", "origin", "https://127.0.0.1:9/acme/site.git");
  return at;
};
const commit = (at: string, f: string) => (put(at, f), g(at, "add", "-f", f), g(at, "commit", "-qm", f), g(at, "rev-parse", "HEAD"));
const go = (hours = 100, o: Parameters<typeof tidyCopies>[1] = {}) => tidyCopies(data, { now: Date.now() + hours * HOUR, used: async () => [], ...o });
/** It stays for this, through two passes; a plan says the same. After a week it is saved as the folder it is (copy-ends.test.ts). */
const stays = async (at: string, why: string, n = 1) => {
  for (const o of [{ plan: true }, {}, {}]) {
    const r = await go(100, o);
    expect([r.gone.map((c) => c.path), r.kept, r.why]).toEqual([[], { only_here: n }, { [why]: n }] as never);
  }
  expect(existsSync(at)).toBe(true);
};
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "onlyhere-")));
  data = join(d, "data");
  origin = join(d, "origin.git");
  seed = join(d, "seed");
  mkdirSync(data);
  mkdirSync(seed);
  g(seed, "init", "-q", "-b", "main");
  put(seed, "a.txt", "one\n");
  put(seed, ".gitignore", ".env\ntarget/\n*.db\nnode_modules/\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "first");
  g(d, "clone", "-q", "--bare", seed, origin);
});
afterEach(() => {
  Bun.spawnSync(["chmod", "-R", "u+rwX", d]);
  rmSync(d, { recursive: true, force: true });
});
// What is in use can't be known on Windows, so no copy goes there.
const posix = process.platform === "win32" ? test.skip : test;

posix("an older stash, a commit only a reflog names (HEAD's, a branch's, an amended one), a tag, a note: each keeps the copy", async () => {
  const at = clone("t1", "app");
  put(at, "a.txt", "first try\n");
  g(at, "stash");
  put(at, "a.txt", "second\n");
  g(at, "stash");
  await stays(at, "older_stash");
  g(at, "stash", "drop", "-q");
  expect((await go(100, { plan: true })).gone.length).toBe(1); // one is what the save carries
  g(at, "stash", "clear");
  for (const made of [
    () => (g(at, "checkout", "-q", "--detach"), commit(at, "n.txt"), g(at, "checkout", "-q", "main")),
    () => (commit(at, "m.txt"), g(at, "commit", "-q", "--amend", "-m", "again"), g(at, "reset", "-q", "--hard", "origin/main")),
  ]) {
    made();
    await stays(at, "left_commit");
    g(at, "reflog", "expire", "--expire=now", "--all");
    expect((await go(100, { plan: true })).gone.length).toBe(1);
  }
  g(at, "notes", "add", "-m", "measured", "HEAD");
  await stays(at, "tag_or_note"); // its remote may have it: it is asked, and says nothing
  g(at, "update-ref", "-d", "refs/notes/commits");
  commit(at, "n.txt");
  g(at, "tag", "keep-me");
  g(at, "reset", "-q", "--hard", "origin/main");
  g(at, "reflog", "expire", "--expire=now", "--all");
  await stays(at, "tag_or_note");
}, 60_000);

posix("a tag the remote has is no reason to stay; one it doesn't have is", async () => {
  g(seed, "tag", "-am", "one", "v1");
  g(seed, "push", "-q", origin, "v1");
  const at = clone("t1", "app");
  writeFileSync(join(d, "ssh"), '#!/bin/sh\nfor last; do :; done\neval "$last"\n', { mode: 0o755 });
  const env = { GIT_SSH_COMMAND: join(d, "ssh"), GIT_SSH_VARIANT: "simple" };
  Object.assign(process.env, env);
  try {
    g(at, "remote", "set-url", "origin", `ssh://example.com${origin}`);
    expect((await go(100, { plan: true })).gone.length).toBe(1);
    g(at, "tag", "mine");
    await stays(at, "tag_or_note");
  } finally {
    for (const k of Object.keys(env)) delete process.env[k];
  }
}, 30_000);

posix("a branch begun from nothing, with commits on another; what was staged and is gone or other on disk", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  g(at, "checkout", "-q", "--orphan", "pages");
  await stays(at, "unborn");
  g(at, "checkout", "-q", "-f", "main");
  put(at, "s.txt", "only in the index\n");
  g(at, "add", "s.txt");
  rmSync(join(at, "s.txt"));
  await stays(at, "staged");
  put(at, "s.txt", "something else\n");
  await stays(at, "staged");
  g(at, "add", "s.txt");
  expect((await go()).gone.length).toBe(1);
  await restoreCopies(data, "t1");
  expect(readFileSync(join(at, "s.txt"), "utf8")).toBe("something else\n");
}, 60_000);

const withLib = () => {
  const lib = join(d, "lib");
  mkdirSync(lib);
  g(lib, "init", "-q", "-b", "main");
  commit(lib, "l.txt");
  put(lib, ".gitignore", ".env\n");
  g(lib, "add", ".");
  g(lib, "commit", "-qm", "ignore");
  g(seed, "submodule", "--quiet", "add", lib, "lib");
  g(seed, "commit", "-qm", "lib");
  g(seed, "push", "-q", origin, "main");
  return lib;
};
posix("a submodule: work kept in the copy's git folder after it was put away; an ignored file, a tag, a commit left behind in one", async () => {
  withLib();
  const at = clone("t1", "app");
  g(at, "submodule", "--quiet", "update", "--init");
  expect((await go(100, { plan: true })).gone.length).toBe(1);
  g(join(at, "lib"), "checkout", "-q", "-b", "fix");
  commit(join(at, "lib"), "fix.txt");
  g(at, "submodule", "--quiet", "deinit", "-f", "lib");
  await stays(at, "submodule");
  for (const [n, f] of Object.entries({
    env: (l: string) => put(l, ".env", "KEY=x\n"),
    tag: (l: string) => g(l, "tag", "mine"),
    left: (l: string) => (commit(l, "x.txt"), g(l, "checkout", "-q", "--detach", "HEAD~1")),
  })) {
    const c = clone("t2", n);
    g(c, "submodule", "--quiet", "update", "--init");
    f(join(c, "lib"));
  }
  const r = await go();
  expect([r.gone, r.kept]).toEqual([[], { only_here: 1, cant_tell: 3 }]);
}, 60_000);

posix("files: one git would take in a folder named like a build's, a big ignored one, one past the two hundredth, a repository too deep to find, a folder that can't be read", async () => {
  const a = clone("t1", "a");
  g(a, "config", "core.excludesFile", "/dev/null");
  put(a, "src/.cache/arm.ts", "hand written\n");
  await stays(a, "build_like");
  rmSync(a, { recursive: true });
  const b = clone("t1", "b");
  put(b, "local.db", Buffer.alloc(300 * 1024, 7));
  await stays(b, "ignored");
  rmSync(join(b, "local.db"));
  for (let i = 0; i < 201; i++) put(b, `n/${i}.db`, "x");
  await stays(b, "ignored");
  rmSync(join(b, "n"), { recursive: true });
  // What a tool marked as its own, whatever it weighs, is no reason.
  put(b, "target/CACHEDIR.TAG", TAG);
  put(b, "target/debug/app", Buffer.alloc(300 * 1024, 1));
  expect((await go(100, { plan: true })).gone.length).toBe(1);
  put(b, "1/2/3/4/5/6/7/x", "x");
  g(join(b, "1/2/3/4/5/6/7"), "init", "-q");
  const r = await go();
  expect([r.gone, r.kept]).toEqual([[], { only_here: 1 }]);
  rmSync(join(b, "1"), { recursive: true });
  put(b, "shut/only.txt", "here\n");
  chmodSync(join(b, "shut"), 0o000);
  const s = await go();
  chmodSync(join(b, "shut"), 0o755);
  if (process.getuid?.() !== 0) expect([s.gone, s.kept]).toEqual([[], { cant_tell: 1 }]);
  expect(existsSync(join(b, "shut/only.txt"))).toBe(true);
}, 60_000);

posix("a hook somebody wrote keeps the clone; git's samples and a tool's own don't", async () => {
  const at = clone("t1", "app");
  put(at, ".git/hooks/pre-push", "#!/bin/sh\ngit lfs pre-push \"$@\"\n");
  expect((await go(100, { plan: true })).gone.length).toBe(1);
  put(at, ".git/hooks/post-commit", "#!/bin/sh\n./mine\n");
  await stays(at, "own_hook");
});

posix("a clean clone's .env comes back with it", async () => {
  const at = clone("t1", "app");
  put(at, ".env", "KEY=x\n");
  expect((await go(25)).gone.map((c) => c.path)).toEqual([at]);
  const r = await restoreCopies(data, "t1");
  expect([r.back.length, r.clean.length, readFileSync(join(at, ".env"), "utf8"), g(at, "status", "--porcelain")]).toEqual([1, 0, "KEY=x\n", ""]);
});

posix("a linked worktree: a commit only its own reflog names, a lock; what goes takes its record along, and nobody else's", async () => {
  const main = clone("t1", "main");
  const [left, locked, plain] = ["left", "locked", "plain"].map((n) => (g(main, "worktree", "add", "-q", "-b", n, join(data, "scratch/t1", n)), join(data, "scratch/t1", n)));
  g(left!, "checkout", "-q", "--detach");
  commit(left!, "x.txt");
  g(left!, "checkout", "-q", "left");
  g(main, "worktree", "lock", locked!);
  const r = await go();
  expect(r.gone.map((c) => c.path)).toEqual([plain!]);
  expect([r.kept, r.why]).toEqual([{ only_here: 2, depended_on: 1 }, { left_commit: 1, locked: 1 }]);
  expect(g(main, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree "))).toEqual([main, left, locked].map((x) => `worktree ${x}`));
}, 30_000);

posix("a save that isn't the same as the copy is no save: other bytes under the right names, a filter's pointer", async () => {
  const at = clone("t1", "app");
  put(at, "n.bin", "the real content");
  const bin = join(d, "bin");
  const fake = join(d, "fake");
  mkdirSync(bin);
  put(fake, "n.bin", "xxxxxxxxxxxxxxxx");
  const tar = Bun.which("tar")!;
  writeFileSync(join(bin, "tar"), `#!/bin/bash\nif [ "$1" = -C ] && [[ "$*" == *" -czf "* ]]; then shift 2; exec ${tar} -C "${fake}" "$@"; fi\nexec ${tar} "$@"\n`, { mode: 0o755 });
  const was = process.env.PATH;
  process.env.PATH = `${bin}:${was}`;
  try {
    expect(await go()).toMatchObject({ gone: [], kept: { not_saved: 1 } });
  } finally {
    process.env.PATH = was;
  }
  rmSync(join(at, "n.bin"));
  // As Git LFS: git has a pointer, the text itself is only on disk.
  g(at, "config", "filter.point.clean", "echo pointer");
  put(at, ".git/info/attributes", "a.txt filter=point\n");
  put(at, "a.txt", "the whole film\n");
  expect(await go()).toMatchObject({ gone: [], kept: { not_saved: 1 } });
  expect(readFileSync(join(at, "a.txt"), "utf8")).toBe("the whole film\n");
}, 30_000);

posix("a submodule of a live copy borrows from a copy: that one stays", async () => {
  const lib = withLib();
  const lender = join(data, "scratch/t1/lender");
  mkdirSync(join(lender, ".."), { recursive: true });
  g(d, "clone", "-q", lib, lender);
  g(lender, "remote", "set-url", "origin", "https://example.com/l.git");
  const live = clone("t2", "live");
  g(live, "submodule", "--quiet", "update", "--init", "--reference", lender);
  expect(await go(100, { busy: ["t2"] })).toMatchObject({ gone: [], kept: { in_use: 1, depended_on: 1 } });
}, 30_000);

posix("a remote that takes the call and says nothing holds up neither git nor the pass", async () => {
  const srv = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  try {
    const at = clone("t1", "app");
    const t = Date.now();
    const r = await sh(["git", "-C", at, "ls-remote", `http://127.0.0.1:${srv.port}/x.git`], { ms: 500 });
    expect([r.ok, Date.now() - t < 5000]).toEqual([false, true]);
    // The helper git started is gone with it.
    await Bun.sleep(100);
    expect(Bun.spawnSync(["pgrep", "-f", `127.0.0.1:${srv.port}/x.git`]).stdout.toString()).toBe("");
  } finally {
    srv.stop(true);
  }
}, 30_000);

test("what is mounted in a folder, as Linux and a Mac say it: a folder bound onto another counts, a neighbour doesn't", async () => {
  const at = join(d, "co py");
  mkdirSync(at);
  const says = (t: string | undefined, platform: string) => mountsIn(at, async () => t, platform);
  const enc = at.replaceAll(" ", "\\040");
  const line = (m: string) => `36 35 98:0 /x ${m} rw,noatime shared:1 - ext4 /dev/sda1 rw`;
  expect(await says([line("/"), line(`${enc}/drive`), line(`${enc}-other`)].join("\n"), "linux")).toEqual([`${at}/drive`]);
  expect((await says(`/dev/disk3s1 on / (apfs)\n/dev/disk9 on ${at}/drive (hfs, local)\n/dev/disk8 on ${at}-other (hfs)`, "darwin"))?.length).toBe(1);
  for (const p of ["linux", "darwin"]) expect([await says(undefined, p), await says(line("/"), p)]).toEqual([undefined, []]);
  expect(await mountsIn(join(d, "not there"))).toBeUndefined();
});

test.skipIf(process.platform !== "darwin")("a disk mounted inside a copy, a build folder or a worktree keeps its files, and removing never enters it", async () => {
  const img = join(d, "theirs.dmg");
  expect(Bun.spawnSync(["hdiutil", "create", "-size", "4m", "-fs", "HFS+", "-volname", "theirs", img]).exitCode).toBe(0);
  const at = clone("t1", "app");
  const wt = join(data, "worktrees/w");
  const repo = clone("t2", "repo");
  g(repo, "worktree", "add", "-q", "-b", "w", wt);
  put(at, "target/CACHEDIR.TAG", TAG);
  for (const mnt of [join(at, "target/drive"), join(wt, "target/drive")]) {
    mkdirSync(mnt, { recursive: true });
    expect(Bun.spawnSync(["hdiutil", "attach", img, "-nobrowse", "-mountpoint", mnt]).exitCode).toBe(0);
    try {
      writeFileSync(join(mnt, "photo.raw"), "theirs");
      if (mnt.startsWith(at)) {
        const r = await go(100, { busy: ["t2"] });
        expect([r.gone, r.why]).toEqual([[], { mount: 1 }]);
        expect((await tidyScratch(data, "t1", undefined, Date.now() + 9 * HOUR)).removed).toEqual([]);
      } else expect(await archiveWorktree({ kind: "repo", device: "local", repoPath: repo, worktree: wt, branch: "w", baseBranch: "main" }, data)).toMatchObject({ removed: false, message: expect.stringContaining("mounted") });
      expect(await removeTree(join(mnt, "../.."))).toBe(false);
      expect(readFileSync(join(mnt, "photo.raw"), "utf8")).toBe("theirs");
    } finally {
      Bun.spawnSync(["hdiutil", "detach", "-force", mnt]);
    }
  }
}, 60_000);

posix("build folders: one git has files of stays, and a node_modules nobody installed or with a repository in it", async () => {
  const at = clone("t1", "app");
  g(at, "config", "core.excludesFile", "/dev/null");
  put(at, "vendored/node_modules/x/i.js", "patched\n");
  g(at, "add", "-f", "vendored");
  put(at, "out/CACHEDIR.TAG", TAG);
  put(at, "out/keep.ts", "mine\n");
  g(at, "add", "-f", "out/keep.ts");
  put(at, "node_modules/react/i.js");
  put(at, "linked/node_modules/mine/x.js");
  g(join(at, "linked/node_modules/mine"), "init", "-q");
  put(at, ".gitignore", "/node_modules\n/linked/node_modules\n");
  put(at, "byhand/node_modules/mine.js");
  put(at, "target/CACHEDIR.TAG", TAG);
  const r = await tidyScratch(data, "t1", undefined, Date.now() + 9 * HOUR);
  expect(r.removed.sort()).toEqual(["app/node_modules", "app/target"]);
  expect(["vendored/node_modules/x/i.js", "out/keep.ts", "linked/node_modules/mine/x.js", "byhand/node_modules/mine.js"].filter((f) => !existsSync(join(at, f)))).toEqual([]);
}, 30_000);

posix("a worktree whose settings hide new files from git's status still counts them", async () => {
  const repo = clone("t1", "repo");
  const wt = join(data, "worktrees/w");
  g(repo, "worktree", "add", "-q", "-b", "w", wt);
  g(repo, "config", "status.showUntrackedFiles", "no");
  put(wt, "new.ts", "mine\n");
  const place = { kind: "repo" as const, device: "local", repoPath: repo, worktree: wt, branch: "w", baseBranch: "main" };
  expect((await copyFacts(place, data))?.dirty).toBe(1);
  expect(await archiveWorktree(place, data)).toMatchObject({ removed: false });
  expect(existsSync(join(wt, "new.ts"))).toBe(true);
});

test("removing a folder follows no link, and takes a read-only one", async () => {
  const at = join(d, "gone");
  const theirs = join(d, "theirs");
  put(theirs, "x", "theirs");
  put(at, "ro/f", "x");
  symlinkSync(theirs, join(at, "ro/link"));
  chmodSync(join(at, "ro"), 0o555);
  expect([await removeTree(at), existsSync(at), readdirSync(theirs), await removeTree(at)]).toEqual([true, false, ["x"], true]);
});
