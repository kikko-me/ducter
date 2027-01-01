// D1304: work that is only in a copy, each kind put there with real git: after the tidy had its passes it is still somewhere, or
// the copy stays and says why. Every one of these lost it before. About 45 s: each is a clone, looked at and compared by real git.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copiesBack, copiesNote, plainUrl, restoreCopies, savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { archiveWorktree, copyFacts } from "../src/integrate.ts";
import { mountsIn, ownedByOther, removeTree } from "../src/remove-tree.ts";
import { sh } from "../src/run-git.ts";
import { asideMayGo, asideName, holdsAll } from "../src/save-store.ts";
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
/** Four days on: what the usual save carries goes then. What it can't is saved as a folder after a week (copy-ends.test.ts). */
const go = (hours = 100, o: Parameters<typeof tidyCopies>[1] = {}) => tidyCopies(data, { now: Date.now() + hours * HOUR, used: async () => [], ...o });
/** It stays for this, through two passes; a plan says the same. */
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

/** It goes, and comes back with everything `state` says. */
const comesBack = async (at: string, state: () => unknown, hours = 100) => {
  const was = state();
  const r = await go(hours);
  expect([r.gone.map((c) => c.path), r.kept]).toEqual([[at], {}]);
  expect(existsSync(at)).toBe(false);
  const back = (await copiesBack(data, "t1"))!;
  expect([back.back.map((c) => c.path), back.failed]).toEqual([[at], []]);
  expect(state()).toEqual(was);
  return copiesNote(back)!;
};
const git = (at: string, ...a: string[][]) => a.map((x) => g(at, ...x));

posix("git's own beside the branches goes into the save and comes back: several stashes, tags, notes, what is staged, commits only a reflog names", async () => {
  const at = clone("t1", "app");
  for (const n of ["first", "second", "third"]) put(at, "a.txt", `${n}\n`), g(at, "stash", "push", "-m", n);
  g(at, "checkout", "-q", "--detach");
  const detached = commit(at, "n.txt");
  g(at, "checkout", "-q", "main");
  g(at, "checkout", "-q", "-b", "remotes/fix"); // a branch of one's own, whatever it is called
  const first = commit(at, "m.txt");
  g(at, "commit", "-q", "--amend", "-m", "again");
  g(at, "reset", "-q", "--hard", "origin/main");
  rmSync(join(at, ".git/logs/HEAD"));
  g(at, "checkout", "-q", "main");
  g(at, "tag", "-am", "mine", "keep-me");
  g(at, "notes", "add", "-m", "measured", "HEAD");
  put(at, "s.txt", "only in the index\n");
  g(at, "add", "s.txt");
  rmSync(join(at, "s.txt"));
  put(at, "a.txt", "staged\n");
  g(at, "add", "a.txt");
  put(at, "a.txt", "on disk\n");
  const note = await comesBack(at, () => [git(at, ["stash", "list", "--format=%H %gs"], ["status", "--porcelain"], ["diff", "--cached"], ["tag"], ["log", "-1", "--format=%N"], ["cat-file", "-t", first]), readFileSync(join(at, "a.txt"), "utf8")]);
  expect(note).toContain("refs/ducter/left/");
  g(at, "fsck", "--strict");
  expect(Bun.spawnSync(["git", "-C", at, "cat-file", "-e", detached]).success).toBe(false); // its one reflog was deleted before: nothing named it
}, 60_000);

posix("a tag is saved whether its remote has it or not; only one it doesn't have brings the copy back unasked", async () => {
  g(seed, "tag", "-am", "one", "v1");
  g(seed, "push", "-q", origin, "v1");
  const at = clone("t1", "app");
  writeFileSync(join(d, "ssh"), '#!/bin/sh\nfor last; do :; done\neval "$last"\n', { mode: 0o755 });
  const env = { GIT_SSH_COMMAND: join(d, "ssh"), GIT_SSH_VARIANT: "simple" };
  Object.assign(process.env, env);
  try {
    g(at, "remote", "set-url", "origin", `ssh://example.com${origin}`);
    expect((await go()).gone.length).toBe(1);
    const s = (await savedCopies(data, "t1"))[0]!;
    expect([s.more, g(join(data, "saved-work/copies.git"), "rev-parse", `refs/keep/${s.id}/refs/tags/v1`)]).toEqual([undefined, g(seed, "rev-parse", "v1")]);
    const back = (await copiesBack(data, "t1"))!;
    expect([back.clean.length, copiesNote(back)!.includes(`refs/keep/${s.id}/`)]).toEqual([1, true]);
    const b = clone("t1", "b");
    g(b, "remote", "set-url", "origin", `ssh://example.com${origin}`);
    g(b, "tag", "mine");
    expect((await go()).gone.length).toBe(1);
    expect((await savedCopies(data, "t1")).find((x) => x.path === b)!.more?.refs).toEqual(["refs/tags/mine", "refs/tags/v1"]);
  } finally {
    for (const k of Object.keys(env)) delete process.env[k];
  }
}, 30_000);

posix("a commit only a remote's branch names, since this copy pushed it, is in the save; what others pushed isn't taken for its own", async () => {
  g(seed, "checkout", "-q", "-b", "theirs");
  const theirs = commit(seed, "t.txt");
  g(seed, "push", "-q", origin, "theirs");
  g(seed, "checkout", "-q", "main");
  const at = clone("t1", "app");
  g(at, "remote", "set-url", "origin", origin);
  const wt = join(d, "wt"); // made in a worktree since removed, so no record of a HEAD has it
  g(at, "worktree", "add", "-q", "-b", "fix", wt);
  const mine = commit(wt, "n.txt");
  g(wt, "push", "-q", "origin", "fix");
  g(at, "worktree", "remove", wt);
  g(at, "branch", "-q", "-D", "fix");
  g(at, "remote", "set-url", "origin", "https://127.0.0.1:9/acme/site.git");
  expect((await go()).gone.length).toBe(1);
  const s = (await savedCopies(data, "t1"))[0]!;
  const refs = g(join(data, "saved-work/copies.git"), "for-each-ref", "--format=%(objectname)", `refs/keep/${s.id}/`);
  expect([refs.includes(mine), refs.includes(theirs), s.more]).toEqual([true, false, undefined]);
}, 30_000);

posix("a branch begun from nothing, with commits on another", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  g(at, "checkout", "-q", "--orphan", "pages");
  await stays(at, "unborn");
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
posix("a submodule: one checked out, and its history in the copy's git folder after it was put away, or after its worktree was deleted, keep the copy from the usual save", async () => {
  withLib();
  const at = clone("t1", "app");
  g(at, "submodule", "--quiet", "update", "--init");
  expect((await go()).kept).toEqual({ cant_tell: 1 });
  g(at, "submodule", "--quiet", "deinit", "-f", "lib");
  await stays(at, "submodule");
  rmSync(at, { recursive: true });
  const b = clone("t1", "b");
  const wt = join(d, "wt");
  g(b, "worktree", "add", "-q", "--detach", wt);
  g(wt, "submodule", "--quiet", "update", "--init");
  rmSync(wt, { recursive: true });
  await stays(b, "submodule");
}, 60_000);

posix("files: ignored ones and ones in a folder named like a build's come back; what a tool marked doesn't; over 200 MB it stays", async () => {
  const at = clone("t1", "app");
  put(at, "src/.cache/arm.ts", "hand written\n");
  put(at, "local.db", Buffer.alloc(300 * 1024, 7));
  for (let i = 0; i < 250; i++) put(at, `n/${i}.db`, "x");
  symlinkSync("nowhere", join(at, "link.db"));
  put(at, "node_modules/byhand/i.js", "hand written\n");
  put(at, "target/CACHEDIR.TAG", TAG);
  put(at, "target/debug/app", "built");
  put(at, "pkg/__pycache__/m.cpython-313.pyc", "x");
  await comesBack(at, () => [["src/.cache/arm.ts", "node_modules/byhand/i.js"].map((f) => readFileSync(join(at, f), "utf8")), statSync(join(at, "local.db")).size, readdirSync(join(at, "n")).length]);
  expect([existsSync(join(at, "target")), existsSync(join(at, "pkg"))]).toEqual([false, false]);
  put(at, "film.db", Buffer.alloc(201 * 1024 ** 2));
  expect((await go(160)).kept).toEqual({ too_big: 1 });
}, 60_000);

posix("a repository too deep to find, a folder that can't be read, what git-annex keeps, files that are elsewhere, a broken .git with a repository around it: each stays", async () => {
  const b = clone("t1", "b");
  put(b, "1/2/3/4/5/6/7/x", "x");
  g(join(b, "1/2/3/4/5/6/7"), "init", "-q");
  expect((await go()).gone).toEqual([]);
  rmSync(join(b, "1"), { recursive: true });
  put(b, "shut/only.txt", "here\n");
  chmodSync(join(b, "shut"), 0o000);
  const s = await go();
  chmodSync(join(b, "shut"), 0o755);
  if (process.getuid?.() !== 0) expect([s.gone, s.kept]).toEqual([[], { cant_tell: 1 }]);
  expect(existsSync(join(b, "shut/only.txt"))).toBe(true);
  rmSync(join(b, "shut"), { recursive: true });
  for (const x of ["annex", "lfs"]) {
    put(b, `.git/${x}/objects/aa/big`, "film");
    await stays(b, "big_files");
    rmSync(join(b, ".git", x), { recursive: true });
  }
  const other = join(d, "other");
  for (const f of ["a.txt", ".gitignore"]) put(other, f, readFileSync(join(b, f), "utf8"));
  g(b, "config", "core.worktree", other);
  put(b, "mine.txt");
  expect((await go()).kept).toEqual({ cant_tell: 1 });
  g(d, "init", "-q");
  put(d, ".gitignore", "*\n");
  g(d, "add", "-f", ".gitignore");
  g(d, "commit", "-qm", "dotfiles");
  writeFileSync(join(b, ".git/HEAD"), "");
  expect((await go()).kept).toEqual({ cant_tell: 1 });
}, 60_000);

posix("a hook somebody wrote comes back, whatever its words; git's samples and a tool's own aren't saved", async () => {
  const at = clone("t1", "app");
  put(at, ".git/hooks/pre-push", '#!/bin/sh\ncommand -v git-lfs >/dev/null 2>&1 || exit 2\ngit lfs pre-push "$@"\n');
  expect((await go()).gone.length).toBe(1);
  expect((await restoreCopies(data, "t1")).clean.length).toBe(1);
  const b = clone("t1", "b");
  put(b, ".git/hooks/pre-commit", "#!/bin/sh\n# my pre-commit checks\n./mine\n");
  await comesBack(b, () => readFileSync(join(b, ".git/hooks/pre-commit"), "utf8"));
});

posix("files of every sort come back as they were: a folder that became a file, a link in a file's place, odd names, modes, deleted, added in name only", async () => {
  for (const f of ["dir/x", "link", "old name", "gone.txt"]) put(seed, f);
  put(seed, "bin.dat", Buffer.from([0, 1, 2, 255, 10, 13]));
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "more");
  g(seed, "push", "-q", origin, "main");
  const at = clone("t1", "app");
  rmSync(join(at, "dir"), { recursive: true });
  put(at, "dir", "a file now\n");
  for (const f of ["link", "gone.txt"]) rmSync(join(at, f));
  symlinkSync("/nowhere", join(at, "link"));
  put(at, "bin.dat", Buffer.from([0, 9, 255]));
  g(at, "mv", "old name", "new name");
  chmodSync(join(at, "a.txt"), 0o755);
  for (const f of ["with\nbreak", "-dash", "@at", "named"]) put(at, f);
  g(at, "add", "-N", "named");
  // Of a file it has, git keeps whether it can be run; the rest is as whoever writes it is set up (umask).
  const tracked = new Set(g(at, "ls-files", "-z").split("\0"));
  const list = () => readdirSync(at).filter((f) => f !== ".git").sort().map((f) => ((s) => [f, tracked.has(f) ? s.mode & 0o100 : s.mode, s.isSymbolicLink() ? readlinkSync(join(at, f)) : readFileSync(join(at, f)).toString("hex")])(lstatSync(join(at, f))));
  await comesBack(at, list);
});

posix("an ordinary finished copy goes, or disks fill: pushed, amended, rebased, popped, built", async () => {
  put(seed, ".gitignore", ".env\ntarget/\nnode_modules/\ndist/\ncoverage/\n*.log\n");
  g(seed, "commit", "-qam", "i");
  g(seed, "push", "-q", origin, "main");
  const pushed = (at: string, b: string) => g(at, "update-ref", `refs/remotes/origin/${b}`, "HEAD");
  const big = Buffer.alloc(300 * 1024, 65);
  const kinds: Record<string, (at: string) => void> = {
    clean: () => {},
    amended: (at) => (g(at, "checkout", "-q", "-b", "fix"), commit(at, "n.txt"), pushed(at, "fix"), g(at, "commit", "-q", "--amend", "-m", "better"), pushed(at, "fix")),
    rebased: (at) => (g(at, "checkout", "-q", "-b", "fix"), commit(at, "n.txt"), g(at, "checkout", "-q", "main"), commit(at, "m.txt"), pushed(at, "main"), g(at, "checkout", "-q", "fix"), g(at, "rebase", "-q", "main"), pushed(at, "fix")),
    popped: (at) => (put(at, "a.txt", "e\n"), g(at, "stash"), g(at, "stash", "pop", "-q")),
    added: (at) => (put(at, "a.txt", "e\n"), g(at, "add", "a.txt"), put(at, "a.txt", "f\n")),
    built: (at) => (put(at, "dist/app.js", big), put(at, "test.log", big), put(at, "pkg/__pycache__/m.cpython-313.pyc", "x")),
    covered: (at) => Array.from({ length: 250 }, (_, i) => put(at, `coverage/${i}.html`, "x")),
    installed: (at) => (put(at, "node_modules/.package-lock.json", "{}"), put(at, "node_modules/r/i.js", big)),
  };
  for (const [n, f] of Object.entries(kinds)) f(clone("t1", n));
  const r = await go();
  expect([r.gone.length, r.kept, r.why]).toEqual([Object.keys(kinds).length, {}, undefined]);
}, 60_000);

/** A git first on the PATH that runs `before` and is then the real one. */
const wrapped = async <T>(before: string, f: () => Promise<T>): Promise<T> => {
  const bin = join(d, "gitbin");
  mkdirSync(bin, { recursive: true });
  const real = Bun.which("git")!;
  writeFileSync(join(bin, "git"), `#!/bin/bash\n${before}\nexec ${real} "$@"\n`, { mode: 0o755 });
  const was = process.env.PATH;
  process.env.PATH = `${bin}:${was}`;
  try {
    return await f();
  } finally {
    process.env.PATH = was;
  }
};

posix("an error is never a no: git failing at any one of its answers loses nothing", async () => {
  // Every question it is asked, one after the other, fails once: silently as "there is none" does not, and with other ends.
  const at = clone("t1", "app");
  const tip = commit(at, "n.txt");
  g(at, "tag", "mine");
  for (const n of ["first", "second"]) put(at, "a.txt", `${n}\n`), g(at, "stash");
  put(at, ".env", "KEY=x\n");
  const log = join(d, "asked");
  await wrapped(`echo "\${@: -4}" >> ${log}`, () => go(100, { plan: true }));
  const asked = readFileSync(log, "utf8").split("\n").filter(Boolean).length;
  expect(asked).toBeGreaterThan(10);
  const stash = g(at, "rev-parse", "stash@{1}");
  let went = 0;
  for (let n = 1; n < asked + 60; n += 3) {
    rmSync(join(data, "tidy-book.json"), { force: true }); // one that came to nothing would rest, and the next round never look
    const count = join(d, "count");
    writeFileSync(count, "");
    await wrapped(`echo x >> ${count}; [ "$(wc -l < ${count} | tr -d ' ')" = ${n} ] && exit 128`, () => go());
    if (!existsSync(at)) {
      went++;
      const back = (await copiesBack(data, "t1"))!;
      expect([n, back.failed, back.back.length]).toEqual([n, [], 1]);
    }
    expect([n, g(at, "rev-parse", "HEAD"), g(at, "rev-parse", "stash@{1}"), g(at, "tag"), readFileSync(join(at, ".env"), "utf8")]).toEqual([n, tip, stash, "mine", "KEY=x\n"]);
  }
  expect(went).toBeGreaterThan(0); // past its last question, nothing fails and it goes
}, 180_000);

posix("git gives no answer for a copy that borrows from another: that one stays", async () => {
  const lender = clone("t1", "lender");
  const b = join(data, "scratch/t2/b");
  mkdirSync(join(b, ".."), { recursive: true });
  g(d, "clone", "-q", "--shared", lender, b);
  const r = await wrapped(`[[ "$*" == *"-C ${b} rev-parse --path-format"* ]] && exit 128`, () => go());
  expect([r.gone, r.kept]).toEqual([[], { cant_tell: 1, depended_on: 1 }]);
});

posix("what can't be removed, or wasn't before Ducter stopped, never leaves half a copy: it comes back from its save", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  put(at, "db/data.txt", "x\n");
  const stuck = process.platform === "darwin" && Bun.spawnSync(["chflags", "uchg", join(at, "db/data.txt")]).success;
  try {
    expect((await go()).gone.length).toBe(1);
    expect(readdirSync(join(data, "scratch/.going")).length).toBe(stuck ? 1 : 0);
    expect((await copiesBack(data, "t1"))!.back.length).toBe(1);
    expect([existsSync(join(at, "n.txt")), readFileSync(join(at, "db/data.txt"), "utf8")]).toEqual([true, "x\n"]);
  } finally {
    if (stuck) Bun.spawnSync(["chflags", "-R", "nouchg", data]);
  }
});

posix("a second copy at the same place never takes the first one's save; the first is named to its task, and neither is put back twice", async () => {
  const at = clone("t1", "app");
  commit(at, "first.txt");
  await go(100);
  clone("t1", "app");
  commit(at, "second.txt");
  await go();
  const saves = await savedCopies(data, "t1");
  expect(new Set(saves.map((s) => s.id)).size).toBe(2);
  const r = (await copiesBack(data, "t1"))!;
  expect([r.back.map((s) => s.id), r.earlier?.map((s) => s.id)]).toEqual([[saves[0]!.id], [saves[1]!.id]]);
  expect([existsSync(join(at, "second.txt")), copiesNote(r)!.includes(saves[1]!.id)]).toEqual([true, true]);
  expect(Bun.spawnSync(["git", "--git-dir", join(data, "saved-work/copies.git"), "cat-file", "-e", saves[1]!.tip!]).success).toBe(true);
  rmSync(at, { recursive: true });
  expect(copiesNote((await copiesBack(data, "t1"))!)).toBeUndefined();
  expect(existsSync(at)).toBe(false);
}, 30_000);

posix("changed while it is saved, in place, or its task goes on: it stays, and the save made of it goes", async () => {
  const at = clone("t1", "app");
  put(at, ".env", "KEY=old\n");
  for (const f of [() => writeFileSync(join(at, ".env"), "KEY=new\n"), () => writeFileSync(join(at, "a.txt"), "edited\n"), () => copiesBack(data, "t1")]) {
    let n = 0;
    const r = await go(100, { used: async () => (++n === 2 && (await f()), []) });
    expect([r.gone, r.kept, n]).toEqual([[], { in_use: 1 }, 2]);
    expect(readdirSync(join(data, "saved-work")).filter((n) => n !== "locks")).toEqual(["copies.git"]);
  }
  // A change git was told not to look for: the same size, and its old date kept.
  g(at, "checkout", "-q", "a.txt");
  const t = new Date(Date.now() - 1e7);
  utimesSync(join(at, "a.txt"), t, t);
  g(at, "update-index", "--refresh");
  g(at, "config", "core.trustctime", "false");
  await Bun.sleep(1100); // the index must be a second older than the change
  writeFileSync(join(at, "a.txt"), "two\n");
  utimesSync(join(at, "a.txt"), t, t);
  await comesBack(at, () => readFileSync(join(at, "a.txt"), "utf8"));
}, 30_000);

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
  const x = commit(left!, "x.txt");
  g(left!, "checkout", "-q", "left");
  g(main, "worktree", "lock", locked!);
  const r = await go();
  expect(r.gone.map((c) => c.path).sort()).toEqual([left!, plain!].sort());
  expect((await savedCopies(data, "t1")).find((s) => s.path === left)!.more!.left).toEqual([x]);
  expect([r.kept, r.why]).toEqual([{ only_here: 1, depended_on: 1 }, { locked: 1 }]);
  expect(g(main, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree "))).toEqual([main, locked].map((x) => `worktree ${x}`));
}, 30_000);

posix("a save that isn't the same as the copy is no save: other bytes under the right names, a filter's pointer", async () => {
  const at = clone("t1", "app");
  put(at, "n.bin", "the real content");
  const bin = join(d, "bin");
  const fake = join(d, "fake");
  mkdirSync(bin);
  put(fake, "n.bin", "xxxxxxxxxxxxxxxx");
  const tar = Bun.which("tar")!;
  writeFileSync(join(bin, "tar"), `#!/bin/bash\nif [[ "$*" == *" -czf "* ]]; then a=(); while [ $# -gt 0 ]; do a+=("$1"); [ "$1" = -C ] && { a+=("${fake}"); shift; }; shift; done; set -- "\${a[@]}"; fi\nexec ${tar} "$@"\n`, { mode: 0o755 });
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

posix("whose folder stands in the way is never said of a copy a disk is mounted in, even one the walk would pass", async () => {
  const at = clone("t1", "app");
  put(at, "target/db/x"), chmodSync(join(at, "target/db"), 0);
  const else_ = process.getuid!() + 1;
  if (!process.getuid!()) return;
  expect(await ownedByOther(at, else_)).toBeTruthy();
  for (const says of [[join(at, "drive")], undefined]) expect(await ownedByOther(at, else_, async () => says)).toBeUndefined(); // a folder bound onto another has the same device
  chmodSync(join(at, "target/db"), 0o755);
});

test.skipIf(process.platform !== "darwin")("a disk mounted inside a copy, a build folder or a worktree keeps its files, and removing never enters it", async () => {
  const img = join(d, "theirs.dmg");
  expect(Bun.spawnSync(["hdiutil", "create", "-size", "4m", "-fs", "HFS+", "-volname", "theirs", img]).exitCode).toBe(0);
  const at = clone("t1", "app");
  const wt = join(data, "worktrees/w");
  const repo = clone("t2", "repo");
  g(repo, "worktree", "add", "-q", "-b", "w", wt);
  put(at, "target/CACHEDIR.TAG", TAG);
  // Somebody else's folder in it: the line that hands it over, unless a disk is mounted in there too.
  put(at, "target/db/x"), chmodSync(join(at, "target/db"), 0);
  const else_ = process.getuid!() + 1;
  expect(await ownedByOther(at, else_)).toBeTruthy();
  for (const mnt of [join(at, "target/drive"), join(wt, "target/drive")]) {
    mkdirSync(mnt, { recursive: true });
    expect(Bun.spawnSync(["hdiutil", "attach", img, "-nobrowse", "-mountpoint", mnt]).exitCode).toBe(0);
    try {
      writeFileSync(join(mnt, "photo.raw"), "theirs");
      if (mnt.startsWith(at)) {
        expect(await ownedByOther(at, else_)).toBeUndefined();
        chmodSync(join(at, "target/db"), 0o755);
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
  put(at, "node_modules/.package-lock.json", "{}");
  put(at, "tagged/CACHEDIR.TAG", TAG); // git would take it, and what stands beside it
  put(at, "tagged/keep.ts", "mine\n");
  put(at, "linked/node_modules/mine/x.js");
  g(join(at, "linked/node_modules/mine"), "init", "-q");
  put(at, ".gitignore", "/node_modules\n/linked/node_modules\n/target\n");
  put(at, "byhand/node_modules/mine.js");
  put(at, "linked/node_modules/.package-lock.json", "{}");
  put(data, "scratch/t1/loose/node_modules/byhand.js");
  put(at, "target/CACHEDIR.TAG", TAG);
  const r = await tidyScratch(data, "t1", undefined, Date.now() + 9 * HOUR);
  expect(r.removed.sort()).toEqual(["app/node_modules", "app/target"]);
  expect(["vendored/node_modules/x/i.js", "out/keep.ts", "linked/node_modules/mine/x.js", "byhand/node_modules/mine.js", "tagged/keep.ts", "../loose/node_modules/byhand.js"].filter((f) => !existsSync(join(at, f)))).toEqual([]);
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

const shallowClone = (task: string, from: string) => {
  const at = join(data, "scratch", task, "small");
  mkdirSync(join(at, ".."), { recursive: true });
  g(d, "clone", "-q", "--depth=1", `file://${from}`, at);
  return at;
};
const shallowHere = (at: string) => g(at, "rev-parse", "--is-shallow-repository");

posix("a shallow clone saved first cuts no other copy's history: it has a repository of its own, and comes back shallow as it was", async () => {
  const at = clone("t1", "app");
  const first = [commit(at, "1.txt"), commit(at, "2.txt"), commit(at, "3.txt")][0];
  const small = shallowClone("t1", at);
  put(small, "mine.txt");
  expect((await go(200, { used: async () => [at] })).gone.map((c) => c.path)).toEqual([small]);
  expect((await go()).gone.map((c) => c.path)).toEqual([at]);
  expect(existsSync(join(data, "saved-work/copies.git/shallow"))).toBe(false);
  expect((await copiesBack(data, "t1"))!.back.length).toBe(2);
  expect([g(at, "rev-list", "--count", "HEAD"), g(at, "cat-file", "-t", first!), shallowHere(at), shallowHere(small), g(small, "rev-list", "--count", "HEAD")]).toEqual(["4", "commit", "false", "true", "1"]);
}, 60_000);

posix("a computer whose shared repository is shallow already: full copies go whole into a second one, and what rests on the first still comes back", async () => {
  for (let i = 0; i < 5; i++) put(seed, "a.txt", `v${i}\n`), g(seed, "commit", "-qam", `s${i}`);
  g(seed, "push", "-q", origin, "main");
  // As an older Ducter left it: a shallow clone fetched into the repository all share, its save without a word of where.
  const old = shallowClone("t2", origin);
  const tip = commit(old, "old.txt");
  const bare = join(data, "saved-work/copies.git");
  mkdirSync(join(data, "saved-work/t2-0123456789"), { recursive: true });
  g(d, "init", "-q", "--bare", bare);
  g(bare, "fetch", "-q", "--update-shallow", old, "+HEAD:refs/keep/t2-0123456789/HEAD", "+refs/heads/*:refs/keep/t2-0123456789/heads/*");
  writeFileSync(join(data, "saved-work/t2-0123456789/copy.json"), JSON.stringify({ task: "t2", path: old, at: new Date().toISOString(), branch: "main", tip, commits: 1, files: 0 }));
  const boundary = readFileSync(join(bare, "shallow"), "utf8");
  rmSync(old, { recursive: true });
  const at = clone("t1", "app");
  commit(at, "n.txt");
  const two = clone("t3", "app");
  commit(two, "m.txt");
  expect((await go()).gone.length).toBe(2);
  expect([readFileSync(join(bare, "shallow"), "utf8"), existsSync(join(data, "saved-work/copies-full.git/shallow"))]).toEqual([boundary, false]);
  const r = (await copiesBack(data, "t1"))!;
  expect([g(at, "rev-list", "--count", "HEAD"), shallowHere(at), copiesNote(r)!.includes("--unshallow")]).toEqual(["7", "false", false]);
  const was = (await copiesBack(data, "t2"))!;
  expect([was.back.length, g(old, "rev-parse", "HEAD"), copiesNote(was)!.includes("git fetch --unshallow")]).toEqual([1, tip, true]);
  const again = clone("t4", "app");
  commit(again, "k.txt");
  await go();
  await copiesBack(data, "t4");
  expect([g(again, "rev-list", "--count", "HEAD"), shallowHere(again)]).toEqual(["7", "false"]);
}, 60_000);

posix("a store that lacks an object, or a commit's own past, doesn't hold the copy", async () => {
  const at = clone("t1", "app");
  const c = commit(at, "n.txt");
  g(at, "update-ref", "refs/x/HEAD", c);
  const store = (name: string, ...o: string[]) => {
    const to = join(d, name);
    g(d, "init", "-q", "--bare", to);
    g(to, "-c", "fetch.unpackLimit=1000", "fetch", "-q", ...o, `file://${at}`, "+refs/x/*:refs/keep/i/*");
    return to;
  };
  const whole = store("whole.git");
  const holds = (to: string) => holdsAll(d, join(at, ".git"), "refs/x/", to, "refs/keep/i/").catch(() => false);
  expect([await holds(whole), await holds(store("cut.git", "--depth=1"))]).toEqual([true, false]);
  const blob = g(at, "rev-parse", "HEAD:n.txt");
  rmSync(join(whole, "objects", blob.slice(0, 2), blob.slice(2)), { force: true });
  expect(await holds(whole)).toBe(false);
}, 30_000);

posix("its remotes, settings and what it ignores come back; a key in an address is in the save's own settings and nowhere else", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  g(at, "remote", "set-url", "origin", "https://someone:not-a-real-key@127.0.0.1:9/acme/site.git");
  g(at, "remote", "add", "fork", "https://127.0.0.1:9/me/site.git");
  g(at, "config", "user.email", "me@example.com");
  put(at, ".git/info/exclude", "drafts/\n");
  put(at, ".git/hooks/lib/check.sh", "exit 0\n");
  put(at, "drafts/one.md");
  const note = await comesBack(at, () => [g(at, "remote", "-v"), g(at, "config", "user.email"), g(at, "status", "--porcelain"), readFileSync(join(at, ".git/hooks/lib/check.sh"), "utf8"), readFileSync(join(at, "drafts/one.md"), "utf8")]);
  const dir = join(data, "saved-work", (await savedCopies(data, "t1"))[0]!.id);
  expect([note, readFileSync(join(dir, "copy.json"), "utf8")].filter((t) => t.includes("not-a-real-key"))).toEqual([]);
  expect(statSync(join(dir, "config")).mode & 0o777).toBe(0o600);
}, 30_000);

posix("a clean copy whose branch only another remote has: its task is told which", async () => {
  const at = clone("t1", "app");
  g(at, "remote", "add", "fork", "https://127.0.0.1:9/me/site.git");
  g(at, "checkout", "-q", "-b", "feat");
  commit(at, "n.txt");
  g(at, "update-ref", "refs/remotes/fork/feat", "HEAD");
  expect((await go()).gone.length).toBe(1);
  const note = copiesNote((await copiesBack(data, "t1"))!)!;
  expect(note).toContain("beyond what was on https://127.0.0.1:9/me/site.git (it was on feat");
  expect(note).toContain("Clone it again from https://127.0.0.1:9/me/site.git");
}, 30_000);

posix("no room for the save: it isn't begun and the copy stays; what was given back is the copy less its save", async () => {
  const at = clone("t1", "app");
  put(at, "s.db", randomBytes(8 * 1024 ** 2));
  const r = await go(200, { free: async () => 15 * 1024 ** 2 });
  expect([r.gone, r.kept, readdirSync(join(data, "saved-work")).filter((n) => n !== "locks")]).toEqual([[], { not_saved: 1 }, []]);
  const went = await go(202, { free: async () => 64 * 1024 ** 2 });
  expect(went.gone[0]!.bytes).toBeGreaterThan(8 * 1024 ** 2);
  expect(went.bytes).toBeLessThan(1024 ** 2);
}, 30_000);

posix("a save cut off with the power: what lies aside stays, and nobody is told it was put back", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  put(at, "note.txt");
  const other = join(d, "other");
  Bun.spawnSync(["cp", "-Rp", at, other]);
  await go();
  const s = (await savedCopies(data, "t1"))[0]!;
  const going = join(data, "scratch/.going");
  const mine = join(going, `t1-${s.id.slice(3)}`);
  for (const to of [mine, join(going, "t1-older1")]) Bun.spawnSync(["cp", "-Rp", other, to]);
  const tgz = join(data, "saved-work", s.id, "files.tgz");
  const was = readFileSync(tgz);
  writeFileSync(tgz, "");
  await tidyScratch(data, "t1");
  expect(readdirSync(going).length).toBe(2);
  const r = (await copiesBack(data, "t1"))!;
  expect([r.back, r.failed.length, existsSync(at)]).toEqual([[], 1, false]);
  const note = copiesNote(r)!;
  expect([note.includes("can't be read (files.tgz)"), note.includes(mine), note.includes("is safe")]).toEqual([true, true, false]);
  // Its commits cut off, in the repository many saves share: the same.
  writeFileSync(tgz, was);
  const packs = join(data, "saved-work/copies.git/objects");
  const aside = join(d, "objects");
  renameSync(packs, aside);
  mkdirSync(packs);
  await tidyScratch(data, "t1");
  expect([readdirSync(going).length, copiesNote((await copiesBack(data, "t1"))!)!.includes("can't be read (its commits)")]).toEqual([2, true]);
  rmSync(packs, { recursive: true });
  renameSync(aside, packs);
  await tidyScratch(data, "t1");
  expect([readdirSync(going), (await copiesBack(data, "t1"))!.back.length]).toEqual([[], 1]);
}, 30_000);

// Only Linux takes such a name.
(process.platform === "linux" ? test : test.skip)("a name that isn't UTF-8 keeps the copy, tracked, untracked or ignored; in what a build made it doesn't", async () => {
  const name = (at: string, f: string) => expect(Bun.spawnSync(["bash", "-c", `printf secret > "$1"/${f}`, "x", at]).success).toBe(true);
  name(clone("t1", "a"), "$'caf\\xe9.db'");
  name(clone("t1", "b"), "$'caf\\xe9.txt'");
  const c = clone("t1", "c");
  name(c, "$'t\\xe9.txt'");
  g(c, "add", ".");
  g(c, "commit", "-qm", "t");
  name(c, "$'t\\xe9.txt'more");
  expect(Bun.spawnSync(["bash", "-c", `printf changed > "$1"/$'t\\xe9.txt'`, "x", c]).success).toBe(true);
  await stays(join(data, "scratch/t1/a"), "odd_name", 3);
  const built = clone("t2", "built");
  put(built, "target/CACHEDIR.TAG", "Signature: 8a477f597d28d172789f06886806bc55");
  name(join(built, "target"), "$'o\\xe9.o'");
  expect((await go()).gone.map((x) => x.path)).toEqual([built]);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
}, 30_000);

test("an address is told without the key in it, whatever the key looks like", () => {
  expect(
    ["https://u:a@b@host/x.git", "https://host/x.git?private_token=k", "ssh://git:p@q@host/x", "ssh://git@host/x", "git@host:me/x.git", "/disk/what?/x"].map(plainUrl),
  ).toEqual(["https://host/x.git", "https://host/x.git", "ssh://git@host/x", "ssh://git@host/x", "git@host:me/x.git", "/disk/what?/x"]);
});

test("a copy lying aside whose own save is gone stays, beside another good save of its task and however old its files are", async () => {
  const at = clone("t1", "app");
  commit(at, "n.txt");
  expect((await go()).gone.length).toBe(1);
  const [good] = await savedCopies(data, "t1");
  const aside = join(data, "aside");
  mkdirSync(join(aside, ".git"), { recursive: true });
  utimesSync(aside, new Date(0), new Date(0));
  expect([await asideMayGo(data, "t1", aside, asideName("t1", good!.id)), await asideMayGo(data, "t1", aside, "t1-0123456789"), await asideMayGo(data, "t1", aside, "t1-0123456789_mjx1abc2")]).toEqual([true, false, false]);
});

/** An idle clone of another task, which nothing keeps. */
const idle = (task: string) => clone(task, "idle");
/** A copy whose `.git` is a file (a worktree moved there from elsewhere), and a submodule in it whose own `.git` still points through that. */
const moved = () => {
  const at = join(data, "scratch/t1/moved");
  put(at, ".git", "gitdir: /nowhere/app/.git/worktrees/moved\n");
  put(at, "forks/rig/.git", `gitdir: ${join(at, ".git/modules/forks/rig")}\n`);
  put(at, "forks/rig/a.txt");
  return at;
};
posix("a submodule's pointer that leads through a file is no folder that can't be read: the copies beside it go", async () => {
  const [at, other] = [moved(), idle("t2")];
  const r = await go();
  expect([r.gone.map((c) => c.path), r.kept, r.stopped, existsSync(at)]).toEqual([[other], { cant_tell: 1 }, undefined, true]);
});

posix("one folder that really can't be read keeps what it may lean on and nothing else, and it is said which, why and since when", async () => {
  if (!process.getuid?.()) return; // root reads it all the same
  const [bad, main] = [clone("t1", "bad"), idle("t2")];
  const tree = join(data, "scratch/t3/tree");
  mkdirSync(join(tree, ".."), { recursive: true });
  g(main, "worktree", "add", "-q", "--detach", tree);
  const shut = join(bad, ".git/modules/lib");
  mkdirSync(shut, { recursive: true }), chmodSync(shut, 0o000);
  const first = await go();
  expect([first.gone.map((c) => c.path), first.kept]).toEqual([[tree], { depended_on: 1, only_here: 1 }]);
  expect(first.stopped).toEqual([{ path: bad, task: "t1", why: expect.stringContaining(`EACCES`), n: 1, bytes: expect.any(Number), since: expect.any(String) }]);
  expect(first.stays!.find((s) => s.path === main)).toMatchObject({ keep: "depended_on", follows: true, why: expect.stringContaining(`${bad} can't be read`) });
  expect((await go(130)).stopped![0]!.since).toBe(first.stopped![0]!.since!);
  chmodSync(shut, 0o755);
  const r = await go(131);
  expect([r.gone.map((c) => c.path).includes(main), r.stopped]).toEqual([true, undefined]);
});

posix("a computer that can't say what is in use, or a pass that breaks off, is stopped since then, not only for this pass", async () => {
  idle("t1");
  const at = async (h: number) => (await tidyCopies(data, { now: Date.now() + h * 3600_000, used: async () => undefined })).stopped;
  const first = await at(100);
  expect(first).toMatchObject([{ path: join(data, "scratch"), n: 1, why: expect.stringContaining("in use") }]);
  expect((await at(130))![0]!.since).toBe(first![0]!.since!);
  const r = await tidyCopies(data, { now: Date.now() + 131 * 3600_000, used: () => Promise.reject(new Error("no more files")) });
  expect(r.stopped).toMatchObject([{ path: join(data, "scratch"), n: 0, why: expect.stringContaining("no more files"), since: first![0]!.since! }]);
});
