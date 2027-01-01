// D1140: the working copies a task made for itself in its scratch folder (`<data>/scratch/<task>/…`:
// clones, and worktrees of them). Measured on haswell (2026-12-25): 225 of them, 156 GB, about 100 GB
// new a day, nearly all in tasks still going, so a task's end is the wrong clock. Each copy has its own:
//
//   - nothing in it is only there (clean, every commit on a remote): it goes a day after it was last touched;
//   - something is: that is saved first, and it goes after three days;
//   - a nearly full disk: after six hours, the longest untouched first, until there is room.
//
// What stays, whatever its age: a copy a process or a container uses, one another copy depends on
// (its objects borrowed, a worktree hanging on it), one git is busy in, one with files too big to save,
// one git, or this computer, can't tell about, and (D1304) one that holds anything the save below doesn't carry (only-here.ts).
// Nothing is deleted that wasn't saved and compared, or isn't elsewhere.
//
// Saved work is one bare repository per computer (`<data>/saved-work/copies.git`, so ten copies of one
// project cost one) with refs/keep/<id>/…, and `<data>/saved-work/<id>/`: copy.json, changes.diff, deleted.txt, files.tgz.
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { remoteKey } from "@ducter/protocol/src/clones.ts";
import { borrowsFrom, compared, madeAgain, modulesIn, type OnlyHere, ownHook, strays, survey } from "./only-here.ts";
import { mountsIn, removeTree } from "./remove-tree.ts";
import { each, git, inTime, sh, within, zs } from "./run-git.ts";
import type { TreesTidied } from "./tree-tidy.ts";

const HOUR = 3600_000;
export const COPY_CLEAN_MS = 24 * HOUR;
export const COPY_SAVED_MS = 72 * HOUR;
export const COPY_TIGHT_MS = 6 * HOUR;
/** Saved work is kept this long after its copy went. */
export const SAVED_KEEP_MS = 30 * 24 * HOUR;
/** More than this in files git doesn't have, and the copy stays. */
const SAVE_MAX = 200 * 1024 * 1024;
const DEPTH = 5;

export type CopyKeep = "in_use" | "depended_on" | "mid_operation" | "too_big" | "cant_tell" | "recent" | "not_saved" | "only_here";
export interface CopyLook {
  task: string;
  path: string;
  idleMs: number;
  bytes: number;
  /** Commits on no remote, and files changed or untracked. */
  commits: number;
  files: number;
  keep?: CopyKeep;
  /** D1304: what it holds that the save wouldn't (`only_here`), or how the save failed. */
  why?: OnlyHere;
}
export interface CopiesTidied {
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
}

/** A folder a tool makes again: never worth saving out of a copy. */
const MADE = /(^|\/)(node_modules|target|\.next|\.venv|venv|__pycache__|\.cache|\.turbo|\.gradle|\.pytest_cache|\.mypy_cache)(\/|$)/;

async function sameFile(a: string, b: string, size: number): Promise<boolean> {
  const s = await lstat(b).catch(() => undefined);
  if (!s?.isFile() || s.size !== size) return false;
  const [x, y] = await Promise.all([readFile(a), readFile(b)]).catch(() => [undefined, undefined]);
  return !!x && !!y && x.equals(y);
}

async function look(task: string, copy: string, now: number): Promise<Facts> {
  const base: Facts = { task, path: copy, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [] };
  const dirs = await gitDirs(copy);
  if (!dirs) return { ...base, keep: "cant_tell" };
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
  if (!st.ok || !un.ok || !ig.ok || !flags.ok || !remotes.ok || un.err || ig.err) return { ...base, keep: "cant_tell" };
  base.bytes = (Number(du.out.split(/\s/)[0]) || 0) * 1024;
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
  for (const s of ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_LOG", "sequencer", "index.lock", "HEAD.lock", "packed-refs.lock"]) if (await stat(join(dirs.own, s)).catch(() => undefined)) return { ...base, keep: "mid_operation" };
  // Marked so status hides its changes, or a repository of its own inside: not ours to judge.
  const sparse = (await git(copy, ["config", "--bool", "core.sparseCheckout"])).out.trim() === "true";
  if (flags.out.split("\n").some((l) => /^[a-z] /.test(l) || (!sparse && l.startsWith("S ")))) return { ...base, keep: "cant_tell" };
  for (const at of base.inner) if (!(await plainSubmodule(copy, at, dirs.common))) return { ...base, keep: "cant_tell" };
  const has = async (ref: string) => (await git(copy, ["rev-parse", "-q", "--verify", ref])).ok;
  const born = await has("HEAD");
  const stash = !base.linked && (await has("refs/stash"));
  if (born) {
    const n = await git(copy, ["rev-list", "--count", "HEAD", ...(base.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : []), ...(elsewhere(remotes.out) ? ["--not", "--remotes"] : [])]);
    if (!n.ok) return { ...base, keep: "cant_tell" };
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
  if (size > SAVE_MAX) return { ...base, keep: "too_big" };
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
      if (isAbsolute(at) && !within(at, c.path) && (await stat(at).catch(() => undefined))) by.set(c.path, (by.get(c.path) ?? new Set()).add(at));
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
 */
async function savePartial(c: Facts, revs: string[], to: string): Promise<boolean> {
  const listed = await git(c.path, ["ls-remote", "origin"], 2 * 60_000);
  const mine = await git(c.path, ["rev-list", ...revs, "--remotes=origin"], 2 * 60_000);
  if (!listed.ok || !mine.ok) return false;
  const here = new Set(mine.out.split("\n").filter(Boolean));
  const there = [...new Set(listed.out.split("\n").map((l) => l.split("\t")[0]!))].filter((x) => here.has(x));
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

async function save(dataDir: string, c: Facts, now: number): Promise<boolean> {
  const dir = savedDir(dataDir);
  const bare = join(dir, "copies.git");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!(await stat(bare).catch(() => undefined)) && !(await sh(["git", "init", "-q", "--bare", bare])).ok) return false;
  const id = savedId(c);
  const at = join(dir, id);
  const tmp = `${at}.new`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { mode: 0o700 });
  const tip = (await git(c.path, ["rev-parse", "-q", "--verify", "HEAD"])).out.trim();
  const branch = (await git(c.path, ["symbolic-ref", "-q", "--short", "HEAD"])).out.trim();
  const url = (await git(c.path, ["remote", "get-url", "origin"])).out.trim();
  const stash = !!tip && !c.linked && (await git(c.path, ["rev-parse", "-q", "--verify", "refs/stash"])).ok;
  const partial = !!tip && (await partialClone(c.path));
  if (partial) {
    if (!(await savePartial(c, ["HEAD", ...(c.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : [])], tmp))) return false;
  } else if (tip) {
    const specs = [`+HEAD:refs/keep/${id}/HEAD`, ...(c.linked ? [] : [`+refs/heads/*:refs/keep/${id}/heads/*`]), ...(stash ? [`+refs/stash:refs/keep/${id}/stash`] : [])];
    const f = await sh(["git", "--git-dir", bare, "fetch", "-q", "--no-tags", "--update-shallow", "--no-auto-gc", "--no-write-fetch-head", c.path, ...specs], { ms: 15 * 60_000 });
    if (!f.ok) return false;
    const got = await sh(["git", "--git-dir", bare, "rev-parse", "-q", "--verify", `refs/keep/${id}/HEAD`]);
    if (got.out.trim() !== tip) return false;
  }
  // D1174: a deleted file is kept by its name. As a patch each one is its whole text again: a copy emptied of its
  // 35,000 files (six on haswell) would take more room saved than it gave back.
  const gone = tip ? await git(c.path, ["diff", "HEAD", "--name-only", "--no-renames", "--diff-filter=D", "-z"], 5 * 60_000) : undefined;
  if (gone && !gone.ok) return false;
  if (gone?.out) await writeFile(join(tmp, "deleted.txt"), gone.out);
  const diff = await git(c.path, ["diff", ...(tip ? ["HEAD", "--no-renames", "--diff-filter=d"] : ["--cached"]), "--binary", "--no-ext-diff", "--no-textconv", `--output=${join(tmp, "changes.diff")}`], 5 * 60_000);
  if (!diff.ok) return false;
  if (!((await stat(join(tmp, "changes.diff")).catch(() => undefined))?.size)) await rm(join(tmp, "changes.diff"), { force: true });
  if (c.loose.length) {
    const t = await sh(["tar", "-C", c.path, "--null", "-T", "-", "-czf", join(tmp, "files.tgz")], { ms: 5 * 60_000, input: c.loose.join("\0") });
    if (!t.ok || !(await sh(["tar", "-tzf", join(tmp, "files.tgz")], { ms: 5 * 60_000 })).ok) return false;
  }
  const heads = partial && !c.linked ? Object.fromEntries((await git(c.path, ["for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads"])).out.split("\n").filter(Boolean).map((l) => l.split(" ") as [string, string])) : undefined;
  await writeFile(join(tmp, "copy.json"), JSON.stringify({ ...(partial ? { partial, heads, ...(stash ? { stash: (await git(c.path, ["rev-parse", "refs/stash"])).out.trim() } : {}) } : {}), task: c.task, path: c.path, at: new Date(now).toISOString(), ...(url ? { url: url.replace(/^(https?:\/\/)[^/@]*@/, "$1") } : {}), ...(branch ? { branch } : {}), ...(tip ? { tip } : {}), commits: c.commits, files: c.files }));
  // D1304: a count says nothing about what is in there: the save is put together again and compared before the copy may go.
  if (tip && !partial && !(await refsSaved(c, bare, id, tip))) return false;
  if (!(await compared(c.path, c.own, c.common, tmp, c.loose, tip, (cmd, ms) => sh(cmd, { ms })))) return false;
  await rm(at, { recursive: true, force: true });
  await rename(tmp, at);
  return true;
}

/** Removes one copy; a linked worktree's own record in its repository after it, as `git worktree remove` does. */
const remove = async (c: Facts): Promise<boolean> => (await removeTree(c.path)) && (!c.linked || !within(c.own, join(c.common, "worktrees")) || (await removeTree(c.own)));

/** Saved work past its month goes; the shared repository then sheds what nothing names. */
async function sweepSaved(dataDir: string, now: number) {
  const dir = savedDir(dataDir);
  let went = 0;
  for (const id of await readdir(dir).catch(() => [] as string[])) {
    // A save that didn't finish: its copy is still there.
    if (id.endsWith(".new")) await rm(join(dir, id), { recursive: true, force: true });
    const j = JSON.parse(await readFile(join(dir, id, "copy.json"), "utf8").catch(() => "null")) as { at?: string } | null;
    if (!j?.at || !(now - Date.parse(j.at) >= SAVED_KEEP_MS)) continue; // nor one whose date can't be read
    const bare = join(dir, "copies.git");
    const refs = await sh(["git", "--git-dir", bare, "for-each-ref", "--format=delete %(refname)", `refs/keep/${id}/`]);
    if (refs.out.trim()) await sh(["git", "--git-dir", bare, "update-ref", "--stdin"], { input: refs.out });
    await rm(join(dir, id), { recursive: true, force: true });
    went++;
  }
  if (went) await sh(["git", "--git-dir", join(dir, "copies.git"), "gc", "--quiet", "--prune=now"], { ms: 10 * 60_000 });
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

/** One that doesn't answer (a share that went away under it) stays, and the others have their turn. */
const lookAt = (task: string, path: string, now: number): Promise<Facts> => {
  const no: Facts = { task, path, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [], keep: "cant_tell" };
  return inTime(look(task, path, now).catch(() => no), 15 * 60_000, no);
};

/** One pass over every task's copies on this computer. */
export async function tidyCopies(dataDir: string, o: TidyCopiesOpts = {}): Promise<CopiesTidied> {
  const now = o.now ?? Date.now();
  if (!o.plan) await sweepSaved(dataDir, now).catch(() => {});
  const root = join(dataDir, "scratch");
  const usedNow = o.used ?? usedPaths;
  const busy = new Set(o.busy ?? []);
  const res: CopiesTidied = { looked: 0, gone: [], kept: {}, bytes: 0 };
  const found: { task: string; path: string }[] = [];
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && /^[A-Za-z0-9_-]+$/.test(e.name)) for (const p of await findCopies(join(root, e.name))) found.push({ task: e.name, path: p });
  if (!found.length) return res;
  const used = await usedNow();
  if (!used) return { ...res, looked: found.length, unknown: true };
  const copies = await each(found, 6, (f) => lookAt(f.task, f.path, now));
  const others = (await each(o.others ?? [], 2, (d) => findCopies(d))).flat();
  const leans = await dependedOn(copies, others);
  const holds = async (c: Facts, paths: string[]) => {
    const real = await realpath(c.path).catch(() => c.path);
    return busy.has(c.task) || paths.some((u) => within(u, real) || within(u, c.path));
  };
  for (const c of copies) {
    res.looked++;
    if (!c.keep && (await holds(c, used))) c.keep = "in_use";
  }
  /** Why it has to stay, asked only of one whose time has come. */
  const proven = async (c: Facts) => {
    const why = await inTime(onlyHere(c).catch((): OnlyHere => "unreadable"), 15 * 60_000, "no_answer");
    if (why) (c.keep = "only_here"), (c.why = why);
    return !why;
  };
  const gone = new Set<string>();
  const order = copies.filter((c) => !c.keep).sort((a, b) => b.idleMs - a.idleMs);
  // A worktree goes before the clone it hangs on, so a second look finds the clone free.
  for (let round = 0; round < 2; round++)
    for (const c of order) {
      if (gone.has(c.path) || c.keep === "not_saved" || c.keep === "only_here") continue;
      const worth = c.commits > 0 || c.files > 0;
      const due = c.idleMs >= (worth ? COPY_SAVED_MS : COPY_CLEAN_MS) || (c.idleMs >= COPY_TIGHT_MS && res.bytes < (o.need ?? 0));
      if (!due) {
        c.keep = "recent";
        continue;
      }
      if ([...(leans.get(c.path) ?? [])].some((p) => !gone.has(p))) {
        c.keep = "depended_on";
        continue;
      }
      delete c.keep;
      if (!o.plan) {
        // Looking and saving took time: it is read again right before it goes.
        const again = await lookAt(c.task, c.path, now);
        if (again.keep || again.touched > c.touched) {
          c.keep = "in_use";
          continue;
        }
        if (!(await proven(again))) {
          (c.keep = again.keep), (c.why = again.why);
          continue;
        }
        if (!(await save(dataDir, again, now).catch(() => false))) {
          (c.keep = "not_saved"), (c.why = "not_compared");
          continue;
        }
        // Saving took its time too: the copy is still the one that was saved, nobody uses it, and no disk was put in it.
        const last = await lookAt(c.task, c.path, now);
        const inUse = await usedNow();
        if (!inUse || print(last) !== print(again) || (await holds(c, inUse)) || (await mountsIn(c.path))?.length !== 0) {
          c.keep = "in_use";
          continue;
        }
        if (!(await remove(again))) {
          c.keep = "not_saved";
          continue;
        }
      } else if (!(await proven(c))) continue;
      gone.add(c.path);
      res.bytes += c.bytes;
    }
  for (const c of copies) {
    if (gone.has(c.path)) res.gone.push({ task: c.task, path: c.path, idleMs: c.idleMs, bytes: c.bytes, commits: c.commits, files: c.files });
    else if (c.keep) res.kept[c.keep] = (res.kept[c.keep] ?? 0) + 1;
    if (!gone.has(c.path) && c.keep === "only_here") ((res.why ??= {})[c.why!] = (res.why[c.why!] ?? 0) + 1), (res.whyBytes = (res.whyBytes ?? 0) + c.bytes);
  }
  return res;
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
}
/** What was saved out of a task's copies here. */
export async function savedCopies(dataDir: string, task: string): Promise<SavedCopy[]> {
  const out: SavedCopy[] = [];
  for (const id of await readdir(savedDir(dataDir)).catch(() => [] as string[])) {
    if (!id.startsWith(`${task}-`)) continue;
    const j = JSON.parse(await readFile(join(savedDir(dataDir), id, "copy.json"), "utf8").catch(() => "null")) as SavedCopy | null;
    if (j?.task === task) out.push(j);
  }
  return out;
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
  for (const s of await savedCopies(dataDir, task)) {
    if (await stat(s.path).catch(() => undefined)) continue; // made again since
    // D1304: a clean one that had an ignored file of its own (an `.env`) has it in the save: it comes back with it.
    if (!s.commits && !s.files && !(await stat(join(savedDir(dataDir), savedId(s), "files.tgz")).catch(() => undefined))) {
      res.clean.push(s);
      continue;
    }
    const id = savedId(s);
    const dir = join(savedDir(dataDir), id);
    const tmp = `${s.path}.ducter-back`;
    await rm(tmp, { recursive: true, force: true });
    await mkdir(dirname(tmp), { recursive: true });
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
    (ok ? res.back : res.failed).push(s);
  }
  return res;
}

const back = new Map<string, Promise<CopiesBack>>();
/** One at a time per task: two messages at once put a copy back once. */
export async function copiesBack(dataDir: string, task: string): Promise<CopiesBack | undefined> {
  if (!/^[A-Za-z0-9_-]+$/.test(task) || !(await savedCopies(dataDir, task)).length) return undefined;
  const key = `${dataDir}|${task}`;
  const going = back.get(key) ?? restoreCopies(dataDir, task).finally(() => back.delete(key));
  back.set(key, going);
  return going;
}

/** What the task hears of it, before the words that woke it. */
export function copiesNote(r: CopiesBack): string | undefined {
  const lines = [
    ...r.back.map((c) => `- ${c.path}: put back as it was${c.branch ? ` on ${c.branch}` : ""}, with its commits and uncommitted files; what a build or an install made is not there, so run it again, and its submodules are empty (git submodule update --init). Fetch before you compare with origin.`),
    ...r.clean.map((c) => `- ${c.path}: removed, with nothing in it that isn't on ${c.url ?? "its remote"}${c.branch ? ` (it was on ${c.branch}${c.tip ? ` at ${c.tip.slice(0, 12)}` : ""})` : ""}. Clone it again there if you need it, with its submodules if it has any.`),
    ...r.failed.map((c) => `- ${c.path}: couldn't be put back. Its work is safe in this Ducter's data folder, saved-work/${savedId(c)} (its uncommitted files${c.partial ? ", and its commits in work.bundle" : ""})${c.partial ? "" : ", its commits under refs/keep/ in saved-work/copies.git"}.`),
  ];
  return lines.length ? `While you were idle, Ducter tidied working copies you made in your scratch folder:\n${lines.join("\n")}` : undefined;
}
