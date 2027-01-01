// D1140: the working copies a task made for itself in its scratch folder (`<data>/scratch/<task>/…`:
// clones, and worktrees of them). Measured on haswell (2026-12-25): 225 of them, 156 GB, about 100 GB
// new a day, nearly all in tasks still going, so a task's end is the wrong clock. Each copy has its own:
//
//   - nothing in it is only there (clean, every commit on a remote): it goes a day after it was last touched;
//   - something is: that is saved first, and it goes after three days;
//   - a nearly full disk: after six hours, the longest untouched first, until there is room.
//
// D1304: everything in a copy is made again by a build, or at its remote, or in the save and compared with it. What the usual save
// doesn't carry (only-here.ts), and what git can't read, is saved as the folder it is after a week (D1303, folder-save.ts). What is
// still left (in use, one another leans on, git data that lies elsewhere, more than can be saved) is said with its reason and since
// when, tried again at growing waits, and after a week it comes before whoever can do something.
//
// Saved work is one bare repository per computer (`<data>/saved-work/copies.git`, so ten copies of one project cost one) with
// refs/keep/<id>/…, and `<data>/saved-work/<id>/`: copy.json, changes.diff, deleted.txt, files.tgz; or folder.json, folder.tgz, objects.
// How long it is kept is saved-tidy.ts's.
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, rmdir, stat, utimes, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { remoteKey } from "@ducter/protocol/src/clones.ts";
import { type FolderLook, buildFolder, lookFolder, printFolder, saveFolder } from "./folder-save.ts";
import { borrowsFrom, compared, madeAgain, modulesIn, type OnlyHere, ownHook, strays, survey } from "./only-here.ts";
import { mountsIn, removeTree } from "./remove-tree.ts";
import { each, git, inTime, sh, within, zs } from "./run-git.ts";
import type { SavedTidied } from "./saved-tidy.ts";
import { GOING, goingName, scratchInHand } from "./scratch-tidy.ts";
import { book, dropOldPlans, planned, stays } from "./tidy-book.ts";
import type { TreesTidied } from "./tree-tidy.ts";

const HOUR = 3600_000;
export const COPY_CLEAN_MS = 24 * HOUR;
export const COPY_SAVED_MS = 72 * HOUR;
export const COPY_TIGHT_MS = 6 * HOUR;
/** D1303: one the usual save can't carry is saved as a folder after this long (three days on a nearly full disk). */
export const COPY_FOLDER_MS = 7 * 24 * HOUR;
/** More than this in files git doesn't have, and it waits as long. */
const SAVE_MAX = 200 * 1024 * 1024;
const DEPTH = 5;

export type CopyKeep = "in_use" | "depended_on" | "mid_operation" | "too_big" | "cant_tell" | "recent" | "not_saved" | "only_here" | "not_removed";
export interface CopyLook {
  task: string;
  path: string;
  idleMs: number;
  bytes: number;
  /** Commits on no remote, and files changed or untracked. */
  commits: number;
  files: number;
  keep?: CopyKeep;
  /** More exactly, for whoever can do something about it; and its word for the count in the home's log (D1304). */
  why?: string;
  only?: OnlyHere;
}
/** D1303: one that stays, and since when for this reason. */
export interface CopyStays {
  task: string;
  path: string;
  bytes: number;
  keep: CopyKeep;
  why?: string;
  since: string;
  /** It only waits for another one here, which is listed itself. */
  follows?: true;
}
export interface CopiesTidied extends SavedTidied {
  looked: number;
  /** What went, or on a plan would go. */
  gone: CopyLook[];
  kept: Partial<Record<CopyKeep, number>>;
  /** D1304: of these, how many for what only they hold, so that what the rule costs is seen. */
  why?: Partial<Record<OnlyHere, number>>;
  whyBytes?: number;
  bytes: number;
  /** D1248: the build trees Bazel keeps elsewhere for copies here (tree-tidy.ts); an older worker says none. */
  trees?: TreesTidied;
  /** This computer can't say what is in use, so nothing goes on it. */
  unknown?: true;
  /** D1303: what stayed for good before and goes at a later pass, when nothing about it changed: written down first. */
  planned?: CopyLook[];
  stays?: CopyStays[];
  /** What all the copies here take. */
  copyBytes?: number;
  /** The scratch folder is a link to somewhere else: what is there may be the person's, so nothing goes. */
  link?: true;
}

export { each, sh, within } from "./run-git.ts";

export interface InUse {
  /** Every folder and open file a program here holds. */
  held: string[];
  /** What containers mount: a program inside may use anything under it, unseen from here. */
  mounts: string[];
}
/** What is in use on this computer; undefined when it can't be known. */
export async function inUse(): Promise<InUse | undefined> {
  const used: string[] = [];
  const mounts: string[] = [];
  if (process.platform === "linux") {
    const pids = (await readdir("/proc").catch(() => [] as string[])).filter((x) => /^\d+$/.test(x));
    if (!pids.length) return undefined;
    await each(pids, 16, async (pid) => {
      for (const l of ["cwd", "exe", "root"]) used.push(await readlink(`/proc/${pid}/${l}`).catch(() => ""));
      for (const f of await readdir(`/proc/${pid}/fd`).catch(() => [] as string[])) used.push(await readlink(`/proc/${pid}/fd/${f}`).catch(() => ""));
    });
  } else if (process.platform === "darwin") {
    const r = await sh(["lsof", "-n", "-P", "-w", "-Fn", "-u", String(process.getuid?.() ?? "")], { ms: 45_000 });
    if (!r.out) return undefined;
    for (const l of r.out.split("\n")) if (l.startsWith("n/")) used.push(l.slice(1));
  } else return undefined;
  if (Bun.which("docker", { PATH: process.env.PATH ?? "" })) {
    const ids = await sh(["docker", "ps", "-q"], { ms: 20_000 });
    if (ids.ok && ids.out.trim()) {
      const m = await sh(["docker", "inspect", "--format", "{{range .Mounts}}{{println .Source}}{{end}}", ...ids.out.trim().split(/\s+/)], { ms: 20_000 });
      if (!m.ok) return undefined;
      mounts.push(...m.out.split("\n"));
    } else if (!ids.ok && !/daemon|connect|no such file/i.test(ids.err)) return undefined;
  }
  const abs = (ps: string[]) => ps.filter((p) => p.startsWith("/"));
  return { held: abs(used), mounts: abs(mounts) };
}
async function usedPaths(): Promise<string[] | undefined> {
  const u = await inUse();
  return u && [...u.held, ...u.mounts];
}

const SKIP = new Set([".git", "node_modules", "target", ".next"]);
/** The copies under a folder: a folder holding `.git`. A copy inside a copy belongs to the outer one, and is found by `innerRepos`. */
async function findCopies(dir: string, depth = 0, out: string[] = []): Promise<string[]> {
  const es = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (depth > 0 && es.some((e) => e.name === ".git")) return out.push(dir), out;
  if (depth < DEPTH) for (const e of es) if (e.isDirectory() && !SKIP.has(e.name)) await findCopies(join(dir, e.name), depth + 1, out);
  return out;
}
/** How git's own record of a copy (its reflog) begins the line of a commit made there; one that was fetched, pulled or checked out begins otherwise. */
const MADE_HERE = /^commit\b|^(revert|am): |^cherry-pick: (?!fast-forward$)|^(rebase|pull)\b.*?\((pick|reword|edit|squash|fixup|continue|merge)\): |^(merge|pull)\b.*: Merge made by /;
/**
 * D1227: the commits made in a task's own copies: where it works, the worktrees inside that, and what it cloned into
 * its scratch, by the repository each is a copy of. `since` (seconds): in a folder it shares with others, only from then on.
 * Undefined: the folder it works in is gone, or one of its copies doesn't answer.
 */
export interface Made { repo?: string; commits: string[] }
export async function madeHere(dataDir: string, a: { taskId: string; cwd: string; since?: number }): Promise<Made[] | undefined> {
  const at = await realpath(a.cwd).catch(() => undefined);
  if (!at) return undefined;
  const own = (await git(at, ["worktree", "list", "--porcelain"], 10_000)).out.split("\n").flatMap((l) => (l.startsWith("worktree ") ? [l.slice(9)] : [])).filter((p) => within(p, at));
  const mine = /^[\w-]+$/.test(a.taskId) ? await findCopies(join(dataDir, "scratch", a.taskId)) : [];
  const out = new Map<string | undefined, Set<string>>();
  for (const dir of new Set([at, ...own, ...mine])) {
    if (!(await git(dir, ["rev-parse", "-q", "--verify", "HEAD"], 10_000)).ok) continue; // no repository, or one with no commit yet
    const log = await git(dir, ["log", "-g", "--date=unix", "--format=%H %gd %gs", "HEAD"], 20_000);
    if (!log.ok) return undefined;
    const key = remoteKey((await git(dir, ["remote", "get-url", "origin"], 10_000)).out);
    const repo = /^[\w-]+(\.[\w-]+)+\/[^/]+\/./.test(key) ? key.replace(/^github\.com\//, "") : undefined; // a folder, or a name of ssh's own, names none
    const had = out.get(repo) ?? new Set();
    out.set(repo, had);
    for (const l of log.out.split("\n").reverse()) {
      const m = /^([0-9a-f]{40,64}) \S*?@\{(\d+)\} (.*)$/.exec(l);
      if (m && MADE_HERE.test(m[3]!) && !(a.since && Number(m[2]) < a.since)) had.add(m[1]!);
    }
  }
  return [...out].map(([repo, commits]) => ({ ...(repo ? { repo } : {}), commits: [...commits] }));
}

/** The repositories inside a copy, the outermost of each first: its submodules, and any other. */
async function innerRepos(copy: string, dir = copy, depth = 0, out: string[] = []): Promise<string[]> {
  const es = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (dir !== copy && es.some((e) => e.name === ".git")) out.push(dir);
  if (depth < DEPTH) for (const e of es) if (e.isDirectory() && !SKIP.has(e.name)) await innerRepos(copy, join(dir, e.name), depth + 1, out);
  return out;
}

/** From `git remote -v`: a remote that is a folder here says nothing about a commit being anywhere else. */
const elsewhere = (remotes: string) => /\S/.test(remotes) && !remotes.split("\n").filter(Boolean).some((l) => /^(\/|~|\.|file:)/.test(l.split("\t")[1] ?? ""));

/** Commits an address was asked for and has. A commit doesn't leave an answer true once, so it is asked once. */
const there = new Set<string>();
/** Whether `url` gives this commit to whoever asks now: the commit alone, no files, into a folder that goes at once. */
async function gives(url: string, sha: string): Promise<boolean> {
  const key = `${url} ${sha}`;
  if (there.has(key)) return true;
  const tmp = await mkdtemp(join(tmpdir(), "ducter-ask-")).catch(() => undefined);
  if (!tmp) return false;
  try {
    const ok = (await git(tmp, ["init", "-q"])).ok && (await git(tmp, ["fetch", "-q", "--depth=1", "--no-tags", "--filter=tree:0", "--", url, sha], 30_000)).ok;
    if (ok) there.add(key);
    return ok;
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * A submodule this copy checked out and nothing more: its files are its commit's, and
 * `git submodule update` makes it again. D1196: one a task cloned by hand into its place counts too
 * (27 GB of copies stayed on one computer for it), at the very commit the copy names. That commit is on
 * its remote, or the address the copy names for it gives it now: a commit made here and named here is only here.
 * Anything else inside (a clone someone put there, work in a submodule) is not ours to judge.
 */
async function plainSubmodule(copy: string, at: string, common: string): Promise<boolean> {
  const dirs = await gitDirs(at);
  if (!dirs) return false;
  const byGit = within(dirs.own, join(common, "modules"));
  const top = (await git(at, ["rev-parse", "--show-superproject-working-tree"])).out.trim();
  if (!top || (!byGit && dirs.own !== dirs.common)) return false;
  const [st, link, stash, remotes, tip, hid, flags] = await Promise.all([
    git(at, ["status", "--porcelain", "-z", "--untracked-files=all"]),
    git(top, ["ls-files", "-s", "--", at]),
    git(at, ["rev-parse", "-q", "--verify", "refs/stash"]),
    git(at, ["remote", "-v"]),
    git(at, ["rev-parse", "-q", "--verify", "HEAD"]),
    git(at, ["ls-files", "-o", "-i", "--exclude-standard", "-z"]),
    git(at, ["ls-files", "-v"]),
  ]);
  const named = /^160000 ([0-9a-f]{40,64}) /.exec(link.out)?.[1];
  const head = tip.out.trim();
  if (!st.ok || st.out || !named || stash.ok || !remotes.ok || !head) return false;
  if (!byGit && head !== named) return false;
  const own = async (...revs: string[]) => {
    const n = await git(at, ["rev-list", "--count", ...revs]);
    return n.ok && n.out.trim() === "0";
  };
  if (!(await own("--branches", "--not", "--remotes", head))) return false;
  // D1304: nothing of a submodule is saved, so a file it ignores, a hidden change, a tag or a commit only its reflog names keeps the copy.
  const made = madeAgain(at);
  for (const f of zs(hid.out)) if (!(await made(f))) return false;
  if (!hid.ok || hid.err || !flags.ok || flags.out.split("\n").some((l) => /^([a-z]|S) /.test(l))) return false;
  if (await strays(dirs.common, { saved: false, has: [head], elsewhere: elsewhere(remotes.out) })) return false;
  if (elsewhere(remotes.out) && (await own(head, "--not", "--remotes"))) return true;
  if (head !== named) return false;
  const path = relative(await realpath(top).catch(() => top), await realpath(at).catch(() => at)).split(sep).join("/");
  const listed = (await git(top, ["config", "-f", ".gitmodules", "--get-regexp", "^submodule\\..*\\.path$"])).out.split("\n").find((l) => l.slice(l.indexOf(" ") + 1) === path);
  if (!listed) return false;
  const url = (await git(top, ["config", "-f", ".gitmodules", "--get", listed.slice(0, listed.indexOf(" ")).replace(/\.path$/, ".url")])).out.trim();
  return !!url && !/^(\.|-)/.test(url) && (await gives(url, named));
}

/** A copy's own git folder and the one it shares with its worktrees. */
async function gitDirs(copy: string): Promise<{ own: string; common: string } | undefined> {
  const r = await git(copy, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"]);
  const [own, common] = r.out.trim().split("\n");
  return r.ok && own && common ? { own: await realpath(own).catch(() => own), common: await realpath(common).catch(() => common) } : undefined;
}

/** When a copy was last touched: its folders five deep, git's own marks, and its changed files. */
async function touchedAt(copy: string, own: string, changed: string[]): Promise<number> {
  let last = 0;
  const see = async (p: string) => (last = Math.max(last, (await lstat(p).catch(() => undefined))?.mtimeMs ?? 0));
  for (const f of ["HEAD", "index", "logs/HEAD", "FETCH_HEAD", "COMMIT_EDITMSG"]) await see(join(own, f));
  for (const f of changed) await see(join(copy, f));
  const walk = async (d: string, depth: number): Promise<void> => {
    await see(d);
    if (depth >= DEPTH) return;
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && e.name !== ".git") await walk(join(d, e.name), depth + 1);
  };
  await walk(copy, 0);
  return last;
}

interface Facts extends CopyLook {
  own: string;
  common: string;
  linked: boolean;
  /** Files git doesn't have: untracked, and small ignored ones outside build folders (an `.env`). */
  loose: string[];
  /** Every file there is changed or git doesn't have, and when the last was written. */
  changed: string[];
  touched: number;
  inner: string[];
  /** D1304: a file the save would leave out, or what was staged and isn't on disk any more. */
  left?: OnlyHere;
  /** D1303: only the folder as it is holds all of it: what it is called while it waits, and why. */
  folder?: { keep: CopyKeep; why: string };
}

/** A folder a tool makes again: never worth saving out of a copy. */
const MADE = /(^|\/)(node_modules|target|\.next|\.venv|venv|__pycache__|\.cache|\.turbo|\.gradle|\.pytest_cache|\.mypy_cache)(\/|$)/;

async function sameFile(a: string, b: string, size: number): Promise<boolean> {
  const s = await lstat(b).catch(() => undefined);
  if (!s?.isFile() || s.size !== size) return false;
  const [x, y] = await Promise.all([readFile(a), readFile(b)]).catch(() => [undefined, undefined]);
  return !!x && !!y && x.equals(y);
}

const kb = (du: string) => (Number(du.split(/\s/)[0]) || 0) * 1024;

async function look(task: string, copy: string, now: number): Promise<Facts> {
  const base: Facts = { task, path: copy, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [] };
  const dirs = await gitDirs(copy);
  if (!dirs) return { ...base, touched: await touchedAt(copy, join(copy, ".git"), []), keep: "cant_tell", why: "git can't read it" };
  Object.assign(base, dirs, { linked: dirs.own !== dirs.common });
  base.inner = await innerRepos(copy);
  const [st, un, ig, flags, remotes, du] = await Promise.all([
    git(copy, ["status", "--porcelain", "-z", "--untracked-files=no", "--no-renames"]),
    git(copy, ["ls-files", "-o", "--exclude-standard", "-z"]),
    git(copy, ["ls-files", "-o", "-i", "--exclude-standard", "-z"]),
    git(copy, ["ls-files", "-v"]),
    git(copy, ["remote", "-v"]),
    sh(["du", "-sk", copy], { ms: 120_000 }),
  ]);
  // A folder git can't open is a warning to git, and no failure.
  if (!st.ok || !un.ok || !ig.ok || !flags.ok || !remotes.ok || un.err || ig.err) return { ...base, touched: await touchedAt(copy, dirs.own, []), bytes: kb(du.out), keep: "cant_tell", why: "git can't read it" };
  base.bytes = kb(du.out);
  const changed = st.out.split("\0").filter(Boolean).map((l) => l.slice(3));
  const untracked = zs(un.out);
  base.touched = await touchedAt(copy, dirs.own, [...changed, ...untracked].slice(0, 5000));
  base.idleMs = now - base.touched;
  // Saved is what is on disk: what was staged and then changed or deleted there again is only in the index.
  if (zs(st.out).some((l) => /^[^ ?][^ ]|U/.test(l.slice(0, 2)))) base.left = "staged";
  // A folder named like a build's isn't one because of its name, when git would take what is in it.
  if (untracked.some((f) => MADE.test(f))) base.left ??= "build_like";
  if ([...untracked, ...zs(ig.out)].some((f) => f.endsWith("/"))) base.left ??= "inner_repo"; // as git lists a repository that isn't a submodule
  // Halfway through a rebase, a merge or a bisect, or locked: its progress lives only there.
  for (const s of ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_LOG", "sequencer", "index.lock", "HEAD.lock", "packed-refs.lock"]) if (await stat(join(dirs.own, s)).catch(() => undefined)) return { ...base, keep: "mid_operation", why: `git is halfway through something in it (${s})` };
  // Marked so status hides its changes, or a repository of its own inside: not ours to judge.
  const sparse = (await git(copy, ["config", "--bool", "core.sparseCheckout"])).out.trim() === "true";
  if (flags.out.split("\n").some((l) => /^[a-z] /.test(l) || (!sparse && l.startsWith("S ")))) return { ...base, keep: "cant_tell", why: "files in it are marked so that git hides their changes" };
  for (const at of base.inner) if (!(await plainSubmodule(copy, at, dirs.common))) return { ...base, keep: "cant_tell", why: `the repository in ${relative(copy, at)} has something of its own` };
  const has = async (ref: string) => (await git(copy, ["rev-parse", "-q", "--verify", ref])).ok;
  const born = await has("HEAD");
  const stash = !base.linked && (await has("refs/stash"));
  if (born) {
    const n = await git(copy, ["rev-list", "--count", "HEAD", ...(base.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : []), ...(elsewhere(remotes.out) ? ["--not", "--remotes"] : [])]);
    if (!n.ok) return { ...base, keep: "cant_tell", why: "git can't read it" };
    base.commits = Number(n.out.trim());
  }
  // A linked worktree's branch stays in the repository it hangs on; only a commit on no branch is its own.
  if (base.linked && base.commits && (await git(copy, ["symbolic-ref", "-q", "HEAD"])).ok) base.commits = 0;
  let size = 0;
  const small: string[] = [];
  const made = madeAgain(copy);
  for (const f of zs(ig.out)) {
    if (await made(f)) continue;
    const s = await lstat(join(copy, f)).catch(() => undefined);
    // D1148: the same file, byte for byte, in the checkout it was copied from is kept there already.
    if (s && !s.isFile()) continue; // a link, as Bazel's into its output: it holds nothing itself
    if (s && base.linked && s.size <= 16 * 1024 * 1024 && (await sameFile(join(copy, f), join(dirname(dirs.common), f), s.size))) continue;
    if (s && s.size <= 256 * 1024 && small.length < 200) small.push(f);
    else base.left ??= "ignored";
  }
  for (const f of untracked) size += (await lstat(join(copy, f)).catch(() => undefined))?.size ?? 0;
  base.loose = [...untracked, ...small];
  base.changed = [...changed, ...untracked].sort();
  base.files = changed.length + untracked.length;
  if (size > SAVE_MAX) return { ...base, keep: "too_big", why: `${(size / 1024 ** 3).toFixed(1)} GB in it are files git doesn't have` };
  return base;
}

/** D1304: why this copy has to stay, whatever its age: what today's save wouldn't carry, or a question without an answer. */
async function onlyHere(c: Facts): Promise<OnlyHere | undefined> {
  const mounts = await mountsIn(c.path);
  if (!mounts) return "unreadable";
  if (mounts.length) return "mount";
  if (c.left) return c.left;
  const all = await survey(c.path);
  if (all.why) return all.why;
  // One that lies too deep for the search above was never asked about.
  if (all.repos.some((r) => !c.inner.includes(r))) return "inner_repo";
  if (c.linked && (await stat(join(c.own, "locked")).catch(() => undefined))) return "locked";
  const has = async (ref: string) => (await git(c.path, ["rev-parse", "-q", "--verify", ref])).ok;
  const heads = await git(c.path, ["for-each-ref", "--count=1", "refs/heads", "refs/stash"]);
  if (!heads.ok) return "no_answer";
  if (!c.linked && heads.out && !(await has("HEAD"))) return "unborn";
  const links = await git(c.path, ["ls-files", "-s", "-z"]);
  if (!links.ok) return "no_answer";
  for (const l of zs(links.out)) {
    if (!l.startsWith("160000 ")) continue;
    const at = join(c.path, l.slice(l.indexOf("\t") + 1));
    // Never checked out, and yet something in its place, which git doesn't mention.
    if (!all.repos.includes(at) && (await readdir(at).catch(() => [])).length) return "submodule";
  }
  const out = elsewhere((await git(c.path, ["remote", "-v"])).out);
  const why = await strays(c.common, { saved: true, elsewhere: out, ...(c.linked ? { linked: c.own } : {}) });
  if (why) return why;
  // Submodules checked out now were looked at where they are; one that isn't any more keeps its work in the copy's git folder.
  const open = new Set((await each(c.inner, 4, gitDirs)).flatMap((x) => (x ? [x.own] : [])));
  for (const m of await modulesIn(c.linked ? c.own : c.common)) {
    if (open.has(await realpath(m).catch(() => m))) continue;
    if (await strays(m, { saved: false, elsewhere: elsewhere((await git(m, ["remote", "-v"])).out) })) return "submodule";
  }
  if (c.linked) return undefined;
  if (c.commits && (await readdir(join(c.common, "lfs/objects")).catch(() => [])).length) return "lfs";
  return (await ownHook(c.common)) ? "own_hook" : undefined;
}
/** The same copy, with nothing in it changed meanwhile. */
const print = (c: Facts) => JSON.stringify([c.path, c.touched, c.commits, c.changed, c.loose, c.keep, c.left]);

/** Which copies others lean on: a repository elsewhere borrows its objects, or a worktree elsewhere hangs on it. */
async function dependedOn(copies: Facts[], others: string[]): Promise<Map<string, Set<string>>> {
  const by = new Map<string, Set<string>>();
  const real = new Map<string, string>();
  for (const c of copies) real.set(c.path, await realpath(c.path).catch(() => c.path));
  const lean = (from: string, on: string) => {
    for (const c of copies) if (c.path !== from && within(on, real.get(c.path)!)) by.set(c.path, (by.get(c.path) ?? new Set()).add(from));
  };
  /** Its own git folder, and those of the repositories inside it. */
  const gits = async (at: string, inner: string[]) => (await each([at, ...inner], 4, gitDirs)).flatMap((x) => (x ? [[at, x.common] as const] : []));
  const commons = [...(await each(copies, 4, (c) => gits(c.path, c.inner))).flat(), ...(await each(others, 8, async (o) => gits(o, await innerRepos(o)))).flat()];
  for (const [path, common] of commons) {
    if (!common) continue;
    lean(path, common);
    for (const l of await borrowsFrom(common)) lean(path, await realpath(l).catch(() => l));
  }
  // The other way round: a repository's own list of its worktrees, wherever they are.
  for (const c of copies) {
    if (c.linked || !c.common) continue;
    for (const w of await readdir(join(c.common, "worktrees")).catch(() => [] as string[])) {
      const at = dirname((await readFile(join(c.common, "worktrees", w, "gitdir"), "utf8").catch(() => "")).trim());
      if (isAbsolute(at) && !within(at, c.path) && !within(at, real.get(c.path)!) && (await stat(at).catch(() => undefined))) by.set(c.path, (by.get(c.path) ?? new Set()).add(at));
    }
  }
  return by;
}

export const savedDir = (dataDir: string) => join(dataDir, "saved-work");
const savedId = (c: { task: string; path: string }) => `${c.task}-${createHash("sha256").update(c.path).digest("hex").slice(0, 10)}`;

/** Saves what is only in this copy, and checks it is there. False: nothing may go. */
/** A clone made with --filter: git fetches the rest from its remote when it needs it. */
async function partialClone(dir: string): Promise<boolean> {
  return !!(await git(dir, ["config", "--get-regexp", "^remote\\..*\\.(promisor|partialclonefilter)$"])).out.trim();
}

/**
 * D1177: a partial clone can't be fetched whole out of: it never had it all. What its remote has now (asked, never
 * remembered: a merged branch is gone there) stays there; every commit after that goes into one bundle.
 * D1303: a branch there that has moved on no longer ends where this copy stands, so the remote's list names none of it
 * (and the copy stayed for good): the commits it stands on are then asked for one by one, by name.
 */
async function savePartial(c: Facts, revs: string[], to: string): Promise<boolean> {
  const url = (await git(c.path, ["remote", "get-url", "origin"])).out.trim();
  const stands = await git(c.path, ["rev-list", "--boundary", "--max-count=5000", ...revs, "--not", "--remotes=origin"], 2 * 60_000);
  if (!stands.ok || !url) return false;
  const lines = stands.out.split("\n").filter(Boolean);
  const on = lines.filter((l) => l.startsWith("-")).map((l) => l.slice(1));
  // No commit of its own: it stands on its own tips.
  if (!lines.length) on.push(...(await git(c.path, ["rev-parse", ...revs.filter((x) => !x.startsWith("--")), ...(revs.includes("--branches") ? ["--branches"] : [])])).out.split("\n").filter(Boolean));
  let there = [...new Set(on)];
  if (!there.length || there.length > 20 || !(await each(there, 4, (x) => gives(url, x))).every(Boolean)) {
    const listed = await git(c.path, ["ls-remote", "origin"], 2 * 60_000);
    const mine = await git(c.path, ["rev-list", ...revs, "--remotes=origin"], 2 * 60_000);
    if (!listed.ok || !mine.ok) return false;
    const here = new Set(mine.out.split("\n").filter(Boolean));
    there = [...new Set(listed.out.split("\n").map((l) => l.split("\t")[0]!))].filter((x) => here.has(x));
  }
  if (!there.length) return false;
  const not = there.map((x) => `^${x}`).join("\n");
  const n = await git(c.path, ["rev-list", "--count", ...revs, "--stdin"], 2 * 60_000, not);
  if (!n.ok) return false;
  if (Number(n.out.trim()) === 0) return true;
  const file = join(to, "work.bundle");
  return (await git(c.path, ["bundle", "create", "-q", file, ...revs, "--stdin"], 10 * 60_000, not)).ok && (await git(c.path, ["bundle", "verify", "-q", file], 5 * 60_000)).ok;
}

/** HEAD, every branch and the stash are in the shared repository as they are in the copy. */
async function refsSaved(c: Facts, bare: string, id: string, tip: string): Promise<boolean> {
  const theirs = await sh(["git", "--git-dir", bare, "for-each-ref", "--format=%(objectname) %(refname)", `refs/keep/${id}/`]);
  const mine = c.linked ? undefined : await git(c.path, ["for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/stash"]);
  if (!theirs.ok || (mine && !mine.ok)) return false;
  const have = new Set(theirs.out.split("\n"));
  return [`${tip} refs/HEAD`, ...(mine?.out.split("\n").filter(Boolean) ?? [])].every((l) => have.has(l.replace(" refs/", ` refs/keep/${id}/`)));
}

/** Where a new save goes: never in the place of one that held work, or that can't be read (each has its own time). */
async function saveInto(dataDir: string, c: Facts, now: number, f: (tmp: string, bare: string, id: string) => Promise<[name: string, what: object] | undefined>): Promise<boolean> {
  const dir = savedDir(dataDir);
  const bare = join(dir, "copies.git");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!(await stat(bare).catch(() => undefined)) && !(await sh(["git", "init", "-q", "--bare", bare])).ok) return false;
  let id = savedId(c);
  const before = (await savedCopies(dataDir, c.task)).find((s) => s.id === id);
  if ((await lstat(join(dir, id)).catch(() => undefined)) && (!before || savedHadWork(before))) id = `${id}-${now.toString(36)}`;
  const at = join(dir, id);
  const tmp = `${at}.new`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { mode: 0o700 });
  const what = await f(tmp, bare, id).catch(() => undefined);
  if (!what) {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    return false;
  }
  // `savedAt`, not `at`: a Ducter from before D1303 lets go of what has an `at` after 30 days, and would not know a folder.
  await writeFile(join(tmp, what[0]), JSON.stringify({ ...what[1], task: c.task, path: c.path, savedAt: new Date(now).toISOString() }), { mode: 0o600 });
  await rm(at, { recursive: true, force: true });
  return rename(tmp, at).then(() => true, () => false);
}
const save = (dataDir: string, c: Facts, now: number) => saveInto(dataDir, c, now, (tmp, bare, id) => saveWork(c, tmp, bare, id));
const saveWhole = (dataDir: string, c: Facts, f: FolderLook, now: number) =>
  saveInto(dataDir, c, now, async (tmp, bare, id) => {
    const at = async (...a: string[]) => (await git(c.path, a)).out.trim();
    const branch = await at("symbolic-ref", "-q", "--short", "HEAD");
    return (await saveFolder(c.path, f, tmp, bare, id)) ? ["folder.json", { whole: c.folder!.why, ...(branch ? { branch } : {}), commits: c.commits, files: c.files }] : undefined;
  });

async function saveWork(c: Facts, tmp: string, bare: string, id: string): Promise<[string, object] | undefined> {
  const tip = (await git(c.path, ["rev-parse", "-q", "--verify", "HEAD"])).out.trim();
  const branch = (await git(c.path, ["symbolic-ref", "-q", "--short", "HEAD"])).out.trim();
  const url = (await git(c.path, ["remote", "get-url", "origin"])).out.trim();
  const stash = !!tip && !c.linked && (await git(c.path, ["rev-parse", "-q", "--verify", "refs/stash"])).ok;
  const partial = !!tip && (await partialClone(c.path));
  if (partial) {
    if (!(await savePartial(c, ["HEAD", ...(c.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : [])], tmp))) return undefined;
  } else if (tip) {
    const specs = [`+HEAD:refs/keep/${id}/HEAD`, ...(c.linked ? [] : [`+refs/heads/*:refs/keep/${id}/heads/*`]), ...(stash ? [`+refs/stash:refs/keep/${id}/stash`] : [])];
    const f = await sh(["git", "--git-dir", bare, "fetch", "-q", "--no-tags", "--update-shallow", "--no-auto-gc", "--no-write-fetch-head", c.path, ...specs], { ms: 15 * 60_000 });
    if (!f.ok) return undefined;
    const got = await sh(["git", "--git-dir", bare, "rev-parse", "-q", "--verify", `refs/keep/${id}/HEAD`]);
    if (got.out.trim() !== tip) return undefined;
  }
  // D1174: a deleted file is kept by its name. As a patch each one is its whole text again: a copy emptied of its
  // 35,000 files (six on haswell) would take more room saved than it gave back.
  const gone = tip ? await git(c.path, ["diff", "HEAD", "--name-only", "--no-renames", "--diff-filter=D", "-z"], 5 * 60_000) : undefined;
  if (gone && !gone.ok) return undefined;
  if (gone?.out) await writeFile(join(tmp, "deleted.txt"), gone.out);
  const diff = await git(c.path, ["diff", ...(tip ? ["HEAD", "--no-renames", "--diff-filter=d"] : ["--cached"]), "--binary", "--no-ext-diff", "--no-textconv", `--output=${join(tmp, "changes.diff")}`], 5 * 60_000);
  if (!diff.ok) return undefined;
  if (!((await stat(join(tmp, "changes.diff")).catch(() => undefined))?.size)) await rm(join(tmp, "changes.diff"), { force: true });
  if (c.loose.length) {
    const t = await sh(["tar", "-C", c.path, "--null", "-T", "-", "-czf", join(tmp, "files.tgz")], { ms: 5 * 60_000, input: c.loose.join("\0") });
    if (!t.ok || !(await sh(["tar", "-tzf", join(tmp, "files.tgz")], { ms: 5 * 60_000 })).ok) return undefined;
  }
  const heads = partial && !c.linked ? Object.fromEntries((await git(c.path, ["for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads"])).out.split("\n").filter(Boolean).map((l) => l.split(" ") as [string, string])) : undefined;
  // D1304: a count says nothing about what is in there: the save is put together again and compared before the copy may go.
  if (tip && !partial && !(await refsSaved(c, bare, id, tip))) return undefined;
  if (!(await compared(c.path, c.own, c.common, tmp, c.loose, tip, (cmd, ms) => sh(cmd, { ms })))) return undefined;
  return ["copy.json", { ...(partial ? { partial, heads, ...(stash ? { stash: (await git(c.path, ["rev-parse", "refs/stash"])).out.trim() } : {}) } : {}), ...(url ? { url: url.replace(/^(https?:\/\/)[^/@]*@/, "$1") } : {}), ...(branch ? { branch } : {}), ...(tip ? { tip } : {}), commits: c.commits, files: c.files }];
}

/**
 * Removes one copy. It is moved out of its place first, in one step: never half of it where its task would look, and one that
 * can't be moved stays as it was. What of it can't be removed (a container's files) is left beside the scratches and said.
 */
async function remove(dataDir: string, c: Facts): Promise<boolean> {
  const to = goingName(dataDir, c.task);
  await mkdir(dirname(to), { recursive: true }).catch(() => {});
  if (!(await rename(c.path, to).then(() => true, () => false))) return false;
  const now = new Date();
  await utimes(to, now, now).catch(() => {});
  await removeTree(to);
  // A worktree's record in the repository it hung on goes too.
  if (c.linked && within(c.own, join(c.common, "worktrees"))) await removeTree(c.own);
  return true;
}

export interface TidyCopiesOpts {
  /** Tasks with a turn or a job under way, whose folders are left alone. */
  busy?: string[];
  /** Only say what would go. */
  plan?: boolean;
  /** Free this much, longest untouched first, from six idle hours on (a nearly full disk). */
  need?: number;
  now?: number;
  /** Tests: what is in use here. */
  used?: () => Promise<string[] | undefined>;
  /** Other folders whose repositories may lean on a copy (Ducter's own worktrees). */
  others?: string[];
}

/** Tasks that went on, by data folder and id: their copies were asked for, so a pass under way takes none of them. */
const wanted = new Map<string, number>();
let asks = 0;
/** Where a pass begins, and whether a task went on since. */
export const asksNow = () => asks;
export const wentOn = (dataDir: string, task: string, since: number) => (wanted.get(taskKey(dataDir, task)) ?? 0) > since;
/** A copy on its way out, which a task that goes on waits for. */
const moving = new Map<string, Promise<unknown>>();
const taskKey = (dataDir: string, task: string) => `${dataDir}|${task}`;

/** When it may go, on a disk with room and on a nearly full one. */
export function waitsFor(c: { folder?: unknown; commits: number; files: number }, tight: boolean): number {
  if (c.folder) return tight ? COPY_SAVED_MS : COPY_FOLDER_MS;
  return tight ? COPY_TIGHT_MS : c.commits > 0 || c.files > 0 ? COPY_SAVED_MS : COPY_CLEAN_MS;
}
const stayKey = (path: string) => `copy:${path}`;
const ONLY: Partial<Record<OnlyHere, string>> = {
  mount: "a disk or another folder is mounted in it",
  unreadable: "something in it can't be read by Ducter's user",
  no_answer: "its remote or git gave no answer",
  older_stash: "it has several stashes",
  tag_or_note: "it has a tag or a note its remote doesn't",
  left_commit: "it has commits that are on no branch",
  unborn: "it has branches beside one that was just begun",
  staged: "what is staged in it isn't what is on disk",
  submodule: "a submodule of it has work of its own",
  inner_repo: "it has another repository inside",
  lfs: "it has Git LFS files beside work of its own",
  locked: "the worktree is locked",
  own_hook: "it has a git hook of its own",
  build_like: "it has files of its own in a folder named like a build's",
  ignored: "it has files git ignores that no build is known to make",
};

/** One that doesn't answer (a share that went away under it) stays, and the others have their turn. */
const lookAt = (task: string, path: string, now: number): Promise<Facts> => {
  const no: Facts = { task, path, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [], keep: "cant_tell", why: "it gives no answer" };
  return inTime(look(task, path, now).catch(() => no), 15 * 60_000, no);
};

/** One pass over every task's copies on this computer. */
export async function tidyCopies(dataDir: string, o: TidyCopiesOpts = {}): Promise<CopiesTidied> {
  const now = o.now ?? Date.now();
  const began = asks;
  const root = join(dataDir, "scratch");
  const usedNow = o.used ?? usedPaths;
  const busy = new Set(o.busy ?? []);
  const res: CopiesTidied = { looked: 0, gone: [], kept: {}, bytes: 0 };
  const left = await leftOvers(root, now);
  const found: { task: string; path: string }[] = [];
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && /^[A-Za-z0-9_-]+$/.test(e.name)) for (const p of await findCopies(join(root, e.name))) found.push({ task: e.name, path: p });
  if (!found.length && !left.length) return res;
  await alsoHanging(root, found);
  const used = await usedNow();
  if (!used) return { ...res, looked: found.length, unknown: true };
  const was = await book(dataDir, (b) => (dropOldPlans(b, now), { ...b.stays }));
  const copies = await each(found, 6, (f) => lookAt(f.task, f.path, now));
  const others = (await each(o.others ?? [], 2, (d) => findCopies(d))).flat();
  const leans = await dependedOn(copies, others);
  const reals = new Map(await Promise.all(copies.map(async (c) => [c.path, await realpath(c.path).catch(() => c.path)] as const)));
  const holds = (c: Facts, paths: string[]) => busy.has(c.task) || scratchInHand(dataDir, c.task) || paths.some((u) => within(u, reals.get(c.path)!) || within(u, c.path));
  for (const c of copies) {
    res.looked++;
    if (!c.keep && holds(c, used)) (c.keep = "in_use"), (c.why = busy.has(c.task) ? "its task is at work" : "a program or a container is using it");
    // What the usual save can't carry waits to be saved as the folder it is, unless it says nothing at all.
    else if (c.keep && c.touched && ["cant_tell", "mid_operation", "too_big"].includes(c.keep)) (c.folder = { keep: c.keep, why: c.why ?? "" }), (c.idleMs = now - c.touched), delete c.keep;
  }
  const gone = new Set<string>();
  const ahead = new Set<string>();
  const tried = new Set<string>();
  const wentWith = (p: string) => [...gone].some((g) => within(p, g));
  const order = copies.filter((c) => !c.keep).sort((a, b) => b.idleMs - a.idleMs);
  // A worktree goes before the clone it hangs on, so a second look finds the clone free.
  for (let round = 0, more = true; more && round < 5; round++) {
    more = false;
    for (const c of order) {
      if (gone.has(c.path) || ahead.has(c.path) || tried.has(c.path)) continue;
      const due = (x: Facts) => x.idleMs >= waitsFor(x, false) || (res.bytes < (o.need ?? 0) && x.idleMs >= waitsFor(x, true));
      if (!due(c)) {
        (c.keep = c.folder?.keep ?? "recent"), (c.why = c.folder?.why);
        continue;
      }
      const on = [...(leans.get(c.path) ?? [])].find((p) => !wentWith(p));
      if (on) {
        (c.keep = "depended_on"), (c.why = `${on} hangs on it`);
        continue;
      }
      delete c.keep;
      const stay = was[stayKey(c.path)];
      if (!o.plan && stay?.next && stay.next > now && (stay.keep === "not_saved" || stay.keep === "not_removed")) {
        (c.keep = stay.keep), (c.why = WHY_NOT[stay.keep]), tried.add(c.path);
        continue;
      }
      const stop = (keep: CopyKeep, why?: string) => void ((c.keep = keep), (c.why = why), tried.add(c.path));
      // Looking took time: it is read again, then saved and compared, then read once more right before it goes.
      let it = c;
      if (!c.folder) {
        if (!o.plan) it = await lookAt(c.task, c.path, now);
        if (it.keep || it.touched > c.touched) {
          stop(it.keep ?? "recent", it.why);
          continue;
        }
        const why = await inTime(onlyHere(it).catch((): OnlyHere => "unreadable"), 15 * 60_000, "no_answer");
        if (why) {
          c.only = why;
          c.folder = it.folder = { keep: "only_here", why: ONLY[why] ?? why };
        }
      }
      let saved = o.plan && !c.folder;
      if (!o.plan && !c.folder) {
        saved = await save(dataDir, it, now).catch(() => false);
        if (!saved) c.folder = it.folder = { keep: "not_saved", why: WHY_NOT.not_saved };
      }
      let f: FolderLook | undefined;
      if (c.folder) {
        if (!due(c)) {
          stop(c.folder.keep, c.folder.why);
          continue;
        }
        const r = await inTime(lookFolder(c.path, root).catch(() => ({ no: "it can't be read" })), 30 * 60_000, { no: "it gives no answer" });
        if ("no" in r) {
          stop(c.folder.keep, `${c.folder.why}; ${r.no}`);
          continue;
        }
        f = r;
        c.idleMs = now - f.touched;
        if (!due(c)) {
          stop(c.folder.keep, c.folder.why);
          continue;
        }
        if (!o.plan) {
          if (!(await book(dataDir, (b) => planned(b, stayKey(c.path), printFolder(r), now)))) {
            ahead.add(c.path);
            continue;
          }
          saved = await saveWhole(dataDir, it, f, now).catch(() => false);
        }
      }
      if (!o.plan) {
        if (!saved) {
          stop("not_saved", c.folder && c.folder.keep !== "not_saved" ? `${c.folder.why}; ${WHY_NOT.not_saved}` : WHY_NOT.not_saved);
          continue;
        }
        const inUse = await usedNow();
        const again = f ? await lookFolder(c.path, root) : await lookAt(c.task, c.path, now);
        const same = f ? !("no" in again) && "list" in again && printFolder(again) === printFolder(f) : !("no" in again) && "path" in again && print(again) === print(it);
        if (!inUse || !same || holds(c, inUse) || (await mountsIn(c.path))?.length !== 0 || wentOn(dataDir, c.task, began)) {
          stop("in_use", "something used it just now");
          continue;
        }
        const going = remove(dataDir, it);
        const key = taskKey(dataDir, c.task);
        moving.set(key, going);
        const went = await going;
        if (moving.get(key) === going) moving.delete(key);
        if (!went) {
          stop("not_removed", WHY_NOT.not_removed);
          continue;
        }
      }
      gone.add(c.path);
      more = true;
      res.bytes += c.bytes;
    }
  }
  const brief = (c: Facts): CopyLook => ({ task: c.task, path: c.path, idleMs: c.idleMs, bytes: c.bytes, commits: c.commits, files: c.files, ...(c.folder ? { why: `saved as a folder: ${c.folder.why}` } : {}) });
  for (const c of copies) {
    res.copyBytes = (res.copyBytes ?? 0) + (gone.has(c.path) ? 0 : c.bytes);
    if (gone.has(c.path)) res.gone.push(brief(c));
    else if (ahead.has(c.path)) (res.planned ??= []).push(brief(c));
    else if (c.keep) res.kept[c.keep] = (res.kept[c.keep] ?? 0) + 1;
    if (!gone.has(c.path) && !ahead.has(c.path) && c.keep === "only_here") ((res.why ??= {})[c.only!] = (res.why[c.only!] ?? 0) + 1), (res.whyBytes = (res.whyBytes ?? 0) + c.bytes);
  }
  if (o.plan) return res;
  const staying = copies.filter((c) => c.keep && c.keep !== "recent" && !gone.has(c.path) && !ahead.has(c.path));
  const since = await book(dataDir, (b) => {
    const at = new Map<string, string>();
    for (const c of [...staying, ...left]) at.set(c.path, new Date(stays(b, stayKey(c.path), c.keep!, now, tried.has(c.path) ? !(b.stays[stayKey(c.path)]?.next! > now) : c.keep === "cant_tell").since).toISOString());
    for (const k of Object.keys(b.stays)) if (k.startsWith("copy:") && !at.has(k.slice(5))) delete b.stays[k];
    return at;
  });
  const here = new Set(copies.map((c) => c.path));
  const list = [...staying, ...left].map((c): CopyStays => ({ task: c.task, path: c.path, bytes: c.bytes, keep: c.keep!, ...(c.why ? { why: c.why } : {}), since: since.get(c.path) ?? new Date(now).toISOString(), ...(c.keep === "depended_on" && [...(leans.get(c.path) ?? [])].some((p) => here.has(p)) ? { follows: true as const } : {}) }));
  if (list.length) res.stays = list.sort((a, b) => b.bytes - a.bytes).slice(0, 200);
  return res;
}
const WHY_NOT = { not_saved: "its work couldn't be saved", not_removed: "the folder can't be moved by Ducter's user" };

/** What a removal couldn't take (a container's files, another user's), once it has lain there a day: tried again, and said. */
async function leftOvers(root: string, now: number): Promise<CopyLook[]> {
  const out: CopyLook[] = [];
  for (const n of await readdir(join(root, GOING)).catch(() => [] as string[])) {
    const path = join(root, GOING, n);
    const at = (await lstat(path).catch(() => undefined))?.mtimeMs;
    if (at === undefined || now - at < 24 * HOUR || (await removeTree(path))) continue;
    const bytes = (Number((await sh(["du", "-sk", path], { ms: 120_000 })).out.split(/\s/)[0]) || 0) * 1024;
    out.push({ task: n.slice(0, n.lastIndexOf("-")), path, idleMs: now - at, bytes, commits: 0, files: 0, keep: "not_removed", why: "what is left of a removed folder: files of another user, as a container leaves them" });
  }
  return out;
}

/** A worktree lying deeper in scratch than the search goes, as the repository it hangs on names it: it is a copy like any other. */
async function alsoHanging(root: string, found: { task: string; path: string }[]) {
  const real = await realpath(root).catch(() => root);
  for (const f of [...found])
    for (const w of await readdir(join(f.path, ".git/worktrees")).catch(() => [] as string[])) {
      const at = dirname((await readFile(join(f.path, ".git/worktrees", w, "gitdir"), "utf8").catch(() => "")).trim());
      if (!isAbsolute(at) || at === real || !within(at, real) || !(await stat(join(at, ".git")).catch(() => undefined))) continue;
      const path = join(root, relative(real, at));
      const task = relative(real, at).split(sep)[0]!;
      if (/^[A-Za-z0-9_-]+$/.test(task) && !found.some((x) => within(path, x.path))) found.push({ task, path });
    }
}

export interface SavedCopy {
  task: string;
  path: string;
  at: string;
  url?: string;
  branch?: string;
  tip?: string;
  commits: number;
  files: number;
  /** D1177: from a partial clone: its remote holds the rest, and these were its branches. */
  partial?: boolean;
  heads?: Record<string, string>;
  stash?: string;
  /** D1303: saved as the folder it was, and why; when it was put back (or its task told), which is done once; its folder in saved-work. */
  whole?: string;
  back?: string;
  id?: string;
  /** D1304: files git ignores were saved with it (an `.env`), though it had no work in it. */
  more?: true;
}
export const savedHadWork = (s: SavedCopy) => !!(s.commits || s.files || s.whole || s.more);
const savedFile = async (at: string): Promise<[string, SavedCopy & { savedAt?: string }] | undefined> => {
  for (const n of ["copy.json", "folder.json"]) {
    try {
      const j = JSON.parse(await readFile(join(at, n), "utf8"));
      if (j && typeof j === "object" && typeof j.path === "string") return [n, j];
    } catch {}
  }
  return undefined;
};
/** What was saved out of a task's copies here; of every task's, when none is named. */
export async function savedCopies(dataDir: string, task?: string): Promise<SavedCopy[]> {
  const out: SavedCopy[] = [];
  for (const id of await readdir(savedDir(dataDir)).catch(() => [] as string[])) {
    if ((task !== undefined && !id.startsWith(`${task}-`)) || id.endsWith(".new")) continue;
    const at = join(savedDir(dataDir), id);
    const j = (await savedFile(at))?.[1];
    if (!j || !id.startsWith(`${j.task}-`) || (task !== undefined && j.task !== task)) continue;
    out.push({ ...j, at: j.savedAt ?? j.at, id, ...((await stat(join(at, "files.tgz")).catch(() => undefined)) ? { more: true as const } : {}) });
  }
  return out;
}
/** Written beside and put in its place in one step: a full disk never leaves a save without its date. */
async function setBack(at: string) {
  const j = await savedFile(at);
  if (!j) return;
  const tmp = join(at, `${j[0]}.new`);
  await writeFile(tmp, JSON.stringify({ ...j[1], back: new Date().toISOString() }), { mode: 0o600 }).then(() => rename(tmp, join(at, j[0]))).catch(() => {});
}

export interface CopiesBack {
  back: SavedCopy[];
  failed: SavedCopy[];
  clean: SavedCopy[];
}
/** `git stash list` reads its own record, which a ref alone doesn't make. */
const stashBack = async (dir: string, commit: string) => (await git(dir, ["stash", "store", "-m", "put back by Ducter", (await git(dir, ["rev-parse", commit])).out.trim()])).ok;
/** D1177: a partial clone again, with the commits only the bundle has, and its branches where they were. */
async function partialBack(s: SavedCopy, to: string, bundle: string): Promise<boolean> {
  if (!s.url || !(await sh(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", s.url, to], { ms: 15 * 60_000 })).ok) return false;
  if (await stat(bundle).catch(() => undefined)) {
    // What its commits stand on may be on no branch any more, only in a pull request.
    for (const [, sha] of (await git(to, ["bundle", "verify", bundle])).err.matchAll(/^(?:error: )?([0-9a-f]{40,64})\b/gm)) await git(to, ["fetch", "-q", "--no-tags", "origin", sha!], 5 * 60_000);
    const listed = (await git(to, ["bundle", "list-heads", bundle])).out.split("\n").filter(Boolean).map((l) => l.split(" ")[1]!);
    if (!(await git(to, ["fetch", "-q", "--no-tags", bundle, ...listed.map((r) => `+${r}:refs/ducter/saved/${r}`)], 5 * 60_000)).ok) return false;
  }
  // Asking for a commit it lacks makes git fetch it from the remote.
  for (const [b, sha] of Object.entries(s.heads ?? {}))
    if (!(await git(to, ["rev-parse", "-q", "--verify", `${sha}^{commit}`], 5 * 60_000)).ok || !(await git(to, ["update-ref", `refs/heads/${b}`, sha])).ok) return false;
  return !s.stash || (await stashBack(to, s.stash));
}
/** Puts a task's copies that held work back where they were, before it goes on. A clean one it clones again itself. */
export async function restoreCopies(dataDir: string, task: string): Promise<CopiesBack> {
  const res: CopiesBack = { back: [], failed: [], clean: [] };
  const bare = join(savedDir(dataDir), "copies.git");
  // The newest of each path, a copy before what was inside it.
  const all = (await savedCopies(dataDir, task)).sort((a, b) => b.at.localeCompare(a.at));
  for (const s of all.filter((x, i) => all.findIndex((y) => y.path === x.path) === i).sort((a, b) => a.path.length - b.path.length)) {
    // Put back once, what became of it since is the task's own doing.
    if (s.back) continue;
    if ((await stat(s.path).catch(() => undefined)) && !(await rmdir(s.path).then(() => true, () => false))) continue; // made again since
    if (!savedHadWork(s)) {
      res.clean.push(s);
      await setBack(join(savedDir(dataDir), s.id!));
      continue;
    }
    const id = s.id ?? savedId(s);
    const dir = join(savedDir(dataDir), id);
    const tmp = `${s.path}.ducter-back`;
    await rm(tmp, { recursive: true, force: true });
    await mkdir(dirname(tmp), { recursive: true });
    if (s.whole) {
      const ok = (await buildFolder(dir, bare, tmp)) && (await rename(tmp, s.path).then(() => true, () => false));
      if (ok) await setBack(dir);
      else await rm(tmp, { recursive: true, force: true }).catch(() => {});
      (ok ? res.back : res.failed).push(s);
      continue;
    }
    let ok = s.partial ? await partialBack(s, tmp, join(dir, "work.bundle")) : (await sh(["git", "init", "-q", tmp])).ok;
    if (ok && s.tip) {
      if (!s.partial) {
        ok = (await git(tmp, ["fetch", "-q", "--no-tags", "--update-shallow", "--update-head-ok", bare, `+refs/keep/${id}/heads/*:refs/heads/*`, `+refs/keep/${id}/HEAD:refs/ducter/head`], 15 * 60_000)).ok;
        if (ok && (await sh(["git", "--git-dir", bare, "rev-parse", "-q", "--verify", `refs/keep/${id}/stash`])).ok) ok = (await git(tmp, ["fetch", "-q", bare, `+refs/keep/${id}/stash:refs/ducter/stash`])).ok && (await stashBack(tmp, "refs/ducter/stash"));
      }
      if (ok && s.branch) ok = (await git(tmp, ["update-ref", `refs/heads/${s.branch}`, s.tip])).ok && (await git(tmp, ["symbolic-ref", "HEAD", `refs/heads/${s.branch}`])).ok && (await git(tmp, ["reset", "-q", "--hard"], 5 * 60_000)).ok;
      else if (ok) ok = (await git(tmp, ["checkout", "-q", "--detach", s.tip], 5 * 60_000)).ok;
    }
    if (ok && s.url && !s.partial) ok = (await git(tmp, ["remote", "add", "origin", s.url])).ok;
    // First what was deleted: a new file may stand where one was.
    if (ok) for (const f of (await readFile(join(dir, "deleted.txt"), "utf8").catch(() => "")).split("\0")) if (f && within(resolve(tmp, f), tmp)) await rm(resolve(tmp, f), { force: true });
    if (ok && (await stat(join(dir, "changes.diff")).catch(() => undefined))) ok = (await git(tmp, ["apply", "--binary", "--whitespace=nowarn", join(dir, "changes.diff")], 5 * 60_000)).ok;
    if (ok && (await stat(join(dir, "files.tgz")).catch(() => undefined))) ok = (await sh(["tar", "-C", tmp, "-xzf", join(dir, "files.tgz")], { ms: 5 * 60_000 })).ok;
    if (ok) ok = await rename(tmp, s.path).then(() => true, () => false);
    if (!ok) await rm(tmp, { recursive: true, force: true }).catch(() => {});
    else await setBack(dir);
    (ok ? res.back : res.failed).push(s);
  }
  return res;
}

const back = new Map<string, Promise<CopiesBack>>();
/** One at a time per task: two messages at once put a copy back once. */
export async function copiesBack(dataDir: string, task: string): Promise<CopiesBack | undefined> {
  if (!/^[A-Za-z0-9_-]+$/.test(task)) return undefined;
  const key = taskKey(dataDir, task);
  wanted.set(key, ++asks);
  await moving.get(key);
  if (!(await savedCopies(dataDir, task)).length) return undefined;
  const going = back.get(key) ?? restoreCopies(dataDir, task).finally(() => back.delete(key));
  back.set(key, going);
  return going;
}

/** Takes saved work of a task away with `f`, unless the task went on since `since`; one that goes on meanwhile waits for it. */
export async function takeSaved<T>(dataDir: string, task: string, since: number, f: () => Promise<T>): Promise<T | undefined> {
  const key = taskKey(dataDir, task);
  if (wentOn(dataDir, task, since) || back.has(key) || moving.has(key)) return undefined;
  const going = f();
  moving.set(key, going.catch(() => {}));
  try {
    return await going;
  } finally {
    moving.delete(key);
  }
}

/** What the task hears of it, before the words that woke it. */
export function copiesNote(r: CopiesBack): string | undefined {
  const lines = [
    ...r.back.map((c) => `- ${c.path}: put back as it was${c.whole ? ", the whole folder, without what a build makes again" : c.branch ? ` on ${c.branch}` : ""}${c.whole ? "" : ", with its commits and uncommitted files"}; what a build or an install made is not there, so run it again, and its submodules are empty (git submodule update --init). Fetch before you compare with origin.`),
    ...r.clean.map((c) => `- ${c.path}: removed, with nothing in it that isn't on ${c.url ?? "its remote"}${c.branch ? ` (it was on ${c.branch}${c.tip ? ` at ${c.tip.slice(0, 12)}` : ""})` : ""}. Clone it again there if you need it, with its submodules if it has any.`),
    ...r.failed.map((c) => `- ${c.path}: couldn't be put back. Its work is safe in this Ducter's data folder, saved-work/${c.id ?? savedId(c)} (${c.whole ? "the folder in folder.tgz, its history beside it and in saved-work/copies.git" : "its uncommitted files"}${c.partial ? ", and its commits in work.bundle" : ""})${c.partial || c.whole ? "" : ", its commits under refs/keep/ in saved-work/copies.git"}.`),
  ];
  return lines.length ? `While you were idle, Ducter tidied working copies you made in your scratch folder:\n${lines.join("\n")}` : undefined;
}
