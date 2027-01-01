// D1140: the working copies a task made for itself in its scratch folder (`<data>/scratch/<task>/…`:
// clones, and worktrees of them). Measured on haswell (2026-12-25): 225 of them, 156 GB, about 100 GB
// new a day, nearly all in tasks still going, so a task's end is the wrong clock. Each copy has its own:
//
//   - nothing in it is only there (clean, every commit on a remote): it goes a day after it was last touched;
//   - something is: that is saved first, and it goes after three days;
//   - a nearly full disk: after six hours, the longest untouched first, until there is room.
//
// The one rule (D1304): everything in a copy is made again by a build, or in the save and compared with it. No answer from a remote
// is ever proof, neither by number nor by branch: the branch may go the day after (D1303). Partial clones, copies with submodules
// and whatever else the usual save doesn't carry (only-here.ts), and what git can't read, is saved as the folder it is after a week (D1303,
// folder-save.ts). What is still left (in use, another one leans on it, git data elsewhere, more than can be saved) is said with
// its reason and since when, tried again at growing waits, and after a week comes before whoever can do something.
//
// Saved work is one bare repository per computer (`<data>/saved-work/copies.git`, so ten copies of one
// project cost one; save-store.ts says when it is another) with refs/keep/<id>/…, and `<data>/saved-work/<id>/`: copy.json, config,
// changes.diff, deleted.txt, files.tgz; or folder.json and folder.tgz. How long it is kept is saved-tidy.ts's.
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { remoteKey } from "@ducter/protocol/src/clones.ts";
import { alone, inPool, intoPool, notPooled, ownPooled, poolBytes, readingPools, saysWhere, wholeOwn } from "./object-pool.ts";
import { buildFolders, type FolderLook, lookFolder, printFolder, saveFolders, saveMost } from "./folder-save.ts";
import { borrowsFrom, commonByHand, compared, type Extras, extras, madeAgain, modulesIn, type OnlyHere, ownHooks, ownInfo, ownSettings, survey } from "./only-here.ts";
import { ownedByOther, mountsIn, removeTree } from "./remove-tree.ts";
import { each, git, inTime, isThere, must, names, none, packs, sh, told, unpacks, Unsure, within, words, zs } from "./run-git.ts";
import { asideMayGo, asideName, diskFree, forget, holdsAll, isShallow, NoRoom, objectBytes, PART, pickStore, savedDir, SAVED_KEEP_MS, sharedStores, storeOf, sumsOf, synced, unreadable, wouldAdd } from "./save-store.ts";
import { locked, lockedIfAny, lockWaits, NoLock, saidOn, saysOn, taskLock } from "./saved-lock.ts";
import type { SavedTidied } from "./saved-tidy.ts";
import { goingDir, scratchInHand } from "./scratch-tidy.ts";
import { book, dropOldPlans, planned, stays } from "./tidy-book.ts";
import type { TreesTidied } from "./tree-tidy.ts";

const HOUR = 3600_000;
export const COPY_CLEAN_MS = 24 * HOUR;
export const COPY_SAVED_MS = 72 * HOUR;
export const COPY_TIGHT_MS = 6 * HOUR;
export { SAVED_KEEP_MS, savedDir } from "./save-store.ts";
/** D1303: what the usual save can't carry, and big files no build is known to make, wait this long (three days on a nearly full disk). */
export const COPY_FOLDER_MS = 7 * 24 * HOUR;
/** More than this in files git doesn't have, and the copy waits as long. */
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
  /** D1304: what it holds that the save wouldn't (`only_here`), or how the save failed. */
  why?: OnlyHere;
  /** D1303: the same for whoever can do something about it. */
  words?: string;
}
export interface Stopped {
  path: string;
  /** Whose folder it is, when it is a task's own. */
  task?: string;
  why: string;
  /** How many copies had to stay for it, and what they take. */
  n: number;
  bytes: number;
  since?: string;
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
  /** Another user's files are in it (a container's), and only this stops Ducter: who they'd have to belong to. */
  giveTo?: string;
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
  /** What kept others here from going though nothing was wrong with them: a folder that can't be read (it may lean on any of them), or the whole pass. */
  stopped?: Stopped[];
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

/** What a copy is called while it is built again out of its save, beside its place. */
const BACK = ".ducter-back";
const SKIP = new Set([".git", "node_modules", "target", ".next"]);
/** The copies under a folder: a folder holding `.git`. A copy inside a copy belongs to the outer one, and is found by `innerRepos`. */
async function findCopies(dir: string, depth = 0, out: string[] = []): Promise<string[]> {
  const es = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (depth > 0 && es.some((e) => e.name === ".git")) return out.push(dir), out;
  if (depth < DEPTH) for (const e of es) if (e.isDirectory() && !SKIP.has(e.name) && !e.name.endsWith(BACK)) await findCopies(join(dir, e.name), depth + 1, out);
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
  const es = await readdir(dir, { withFileTypes: true });
  if (dir !== copy && es.some((e) => e.name === ".git")) out.push(dir);
  if (depth < DEPTH) for (const e of es) if (e.isDirectory() && !SKIP.has(e.name)) await innerRepos(copy, join(dir, e.name), depth + 1, out);
  return out;
}

/** From `git remote -v`: a remote that is a folder here says nothing about a commit being anywhere else. */
const elsewhere = (remotes: string) => /\S/.test(remotes) && !remotes.split("\n").filter(Boolean).some((l) => /^(\/|~|\.|file:)/.test(l.split("\t")[1] ?? ""));

/** A copy's own git folder and the one it shares with its worktrees. Only when git answers for this very folder: a broken one is passed over for a repository around it, and one may be told its files are elsewhere. */
async function gitDirs(copy: string): Promise<{ own: string; common: string } | undefined> {
  const r = await git(copy, ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--show-toplevel"]);
  const [own, common, top] = r.out.trim().split("\n");
  if (!r.ok || !own || !common || !top || (await realpath(top)) !== (await realpath(copy))) return undefined;
  return { own: await realpath(own), common: await realpath(common) };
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
  /** The commit it stands on ("": none yet), its refs as they are, and whether what is staged isn't what is on disk. */
  tip: string;
  refs: string;
  staged: boolean;
  /** Each file the save takes, by its size and its two times: one changed in place shows nowhere else. */
  marks: string;
  /** Another repository lies in it that git lists, and that is no submodule. */
  left?: OnlyHere;
  /** What it has beside all that, once it was asked for. */
  more?: Extras;
  /** D1303: more than the usual save takes in files no build is known to make: it waits longer, and is written down first. */
  big?: number;
  /** How much the save has to take of its files. */
  size: number;
}
const kb = (du: string) => (Number(du.split(/\s/)[0]) || 0) * 1024;

async function sameFile(a: string, b: string, size: number): Promise<boolean> {
  const s = await lstat(b).catch(() => undefined);
  if (!s?.isFile() || s.size !== size) return false;
  const [x, y] = await Promise.all([readFile(a), readFile(b)]).catch(() => [undefined, undefined]);
  return !!x && !!y && x.equals(y);
}

/** `bigAfter`: how long it must have lain for its big files to be saved, too. */
async function look(task: string, copy: string, now: number, bigAfter = COPY_FOLDER_MS): Promise<Facts> {
  const base: Facts = { task, path: copy, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [], tip: "", refs: "", staged: false, marks: "", size: 0 };
  const dirs = await gitDirs(copy);
  if (!dirs) return unread(base, now);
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
  if (!st.ok || !un.ok || !ig.ok || !flags.ok || !remotes.ok || un.err || ig.err) return unread(base, now);
  base.bytes = kb(du.out);
  const changed = zs(st.out).map((l) => l.slice(3));
  const made = madeAgain(copy);
  const untracked: string[] = [];
  for (const x of zs(un.out)) if (!(await made(x, true))) untracked.push(x);
  base.touched = await touchedAt(copy, dirs.own, [...changed, ...untracked].slice(0, 5000));
  base.idleMs = now - base.touched;
  // What was staged and then changed or deleted on disk is only in the index.
  base.staged = zs(st.out).some((l) => /^[^ ?][^ ]|U/.test(l.slice(0, 2)));
  if ([...untracked, ...zs(ig.out)].some((x) => x.endsWith("/"))) base.left = "inner_repo"; // as git lists a repository that isn't a submodule
  // Halfway through a rebase, a merge or a bisect, or locked: its progress lives only there.
  for (const s of ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_LOG", "sequencer", "index.lock", "HEAD.lock", "packed-refs.lock"]) if (await isThere(join(dirs.own, s))) return { ...base, keep: "mid_operation" };
  // Marked so status hides its changes, or a repository of its own inside: not ours to judge.
  const sparse = (await told(copy, ["config", "--bool", "core.sparseCheckout"])) === "true";
  if (flags.out.split("\n").some((l) => /^[a-z] /.test(l) || (!sparse && l.startsWith("S ")))) return { ...base, keep: "cant_tell" };
  // A submodule's commits are in no save but the one of the folder as it is: that its remote has them says nothing of tomorrow.
  if (base.inner.length) return { ...base, keep: "cant_tell" };
  base.tip = (await told(copy, ["rev-parse", "-q", "--verify", "HEAD"])) ?? "";
  if (!base.tip) {
    // "No commit yet" is believed of a branch that isn't there, and of nothing else: a cut-off one reads the same.
    const on = await told(copy, ["symbolic-ref", "-q", "HEAD"]);
    if (!on || (await isThere(join(dirs.common, on)))) return { ...base, keep: "cant_tell" };
  }
  base.refs = `${await told(copy, ["for-each-ref", "--format=%(objectname) %(refname)"])}${base.linked ? "" : await words(join(dirs.common, "logs/refs/stash"))}`;
  if (base.refs.includes("\ufffd")) base.left ??= "odd_name";
  if ((await words(join(dirs.common, "info/grafts"))).trim()) return { ...base, keep: "cant_tell" }; // git itself reads another history then
  const stash = !base.linked && !!(await told(copy, ["rev-parse", "-q", "--verify", "refs/stash"]));
  if (base.tip) {
    const n = await git(copy, ["rev-list", "--count", "HEAD", ...(base.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : []), ...(elsewhere(remotes.out) ? ["--not", "--remotes"] : [])]);
    if (!n.ok) return { ...base, keep: "cant_tell" };
    base.commits = Number(n.out.trim());
  }
  // A linked worktree's branch stays in the repository it hangs on; only a commit on no branch is its own.
  if (base.linked && base.commits && (await told(copy, ["symbolic-ref", "-q", "HEAD"]))) base.commits = 0;
  let size = 0;
  const most = base.idleMs >= bigAfter ? await saveMost(copy) : SAVE_MAX;
  const marks: string[] = [];
  /** False once they are more than the save takes: then it stays, and the rest needn't be looked at. */
  const see = async (x: string, sure = true) => {
    // Read as text, such a name is another one: nothing could be asked or saved by it.
    if (x.includes("\ufffd")) return void (base.left ??= "odd_name");
    const s = await lstat(join(copy, x)).catch((e) => (none(e) ? undefined : Promise.reject(e))); // a file may stand where its folder was
    if (!s && sure) throw new Unsure(`listed, and not there: ${x}`);
    marks.push(s ? `${x}|${s.size}|${s.mtimeMs}|${s.ctimeMs}` : x);
    return s;
  };
  for (const x of changed) size += (await see(x, false))?.size ?? 0;
  base.size = size;
  size = 0;
  for (const x of untracked) if ((size += (await see(x))?.size ?? 0) > most) break;
  const ignored: string[] = [];
  const hooks = !base.linked && dirs.own === join(await realpath(copy), ".git") ? (await ownHooks(dirs.common)).map((h) => `.git/${h}`).concat((await ownInfo(dirs.common)).map((f) => `.git/${f}`)) : [];
  await see(relative(copy, join(dirs.common, "config")));
  for (const x of [...zs(ig.out), ...hooks]) {
    if (size > most) break;
    if (await made(x)) continue;
    const s = await see(x);
    if (!s || s.isDirectory()) continue;
    // D1148: the same file, byte for byte, in the checkout it was copied from is kept there already.
    if (base.linked && s.isFile() && s.size <= 16 * 1024 * 1024 && (await sameFile(join(copy, x), join(dirname(dirs.common), x), s.size))) continue;
    size += s.size;
    ignored.push(x);
  }
  base.size += size;
  base.marks = Bun.hash(marks.join("\0")).toString(36);
  base.loose = [...untracked, ...ignored];
  base.changed = [...changed, ...untracked].sort();
  base.files = changed.length + untracked.length;
  if (size > SAVE_MAX) base.big = size;
  if (size > most) return { ...base, keep: "too_big" };
  return base;
}

/** One git can't read: when it was last touched, and what it takes, is known all the same. */
const unread = async (base: Facts, now: number): Promise<Facts> => {
  const touched = await touchedAt(base.path, join(base.path, ".git"), []);
  return { ...base, touched, idleMs: now - touched, bytes: kb((await sh(["du", "-sk", base.path], { ms: 120_000 })).out), keep: "cant_tell" };
};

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
  if (c.linked && c.idleMs < COPY_FOLDER_MS && (await isThere(join(c.own, "locked")))) return "locked"; // D1303: for a week, as anything of its own
  if (await partialClone(c.path)) return "partial";
  if (!c.tip && !c.linked && (await must(c.path, ["for-each-ref", "--count=1", "refs/heads", "refs/stash"]))) return "unborn";
  const links = await git(c.path, ["ls-files", "-s", "-z"]);
  if (!links.ok) return "no_answer";
  for (const l of zs(links.out)) {
    if (!l.startsWith("160000 ")) continue;
    const at = join(c.path, l.slice(l.indexOf("\t") + 1));
    // Never checked out, and yet something in its place, which git doesn't mention.
    if (!all.repos.includes(at) && (await names(at)).length) return "submodule";
  }
  const more = await extras(c.path, c.common, { elsewhere: elsewhere(await must(c.path, ["remote", "-v"])), ...(c.linked ? { linked: c.own } : {}) });
  // The last stash is saved as it always was; those before it are the older ones.
  c.more = { ...more, stashes: more.stashes.slice(0, -1), ...(more.stashes.length > 1 ? { last: more.stashes.at(-1)!.words } : {}) };
  if (!c.tip && (c.staged || more.left.length || more.refs.length)) return "unborn";
  // A submodule that isn't checked out any more keeps its history in the copy's git folder, or in the one of a worktree deleted since.
  for (const at of c.linked ? [c.own] : [c.common, ...(await names(join(c.common, "worktrees"))).map((w) => join(c.common, "worktrees", w))]) if ((await modulesIn(at)).length) return "submodule";
  if (c.linked) return undefined;
  // What Git LFS and git-annex keep outside git's own history.
  if ((await names(join(c.common, "lfs/objects"))).length || (await names(join(c.common, "annex/objects"))).length) return "big_files";
  return undefined;
}
/** The same copy, with nothing in it changed meanwhile. */
const print = (c: Facts) => JSON.stringify([c.path, !!c.big, c.touched, c.commits, c.changed, c.loose, c.marks, c.tip, c.refs, c.staged, c.keep, c.left]);

/** What the disk said, in a few words. */
const reason = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0]!.slice(0, 300);
/**
 * Which copies others lean on: a repository elsewhere borrows its objects, or a worktree elsewhere hangs on it. `unread`: folders whose
 * own files don't say what they borrow from, and why; they may lean on any copy that has objects to lend.
 */
async function dependedOn(copies: Facts[], others: string[]): Promise<{ by: Map<string, Set<string>>; unread: Map<string, string> }> {
  // One git doesn't answer for may borrow all the same: then its own files are read.
  const unread = new Map<string, string>();
  const by = new Map<string, Set<string>>();
  const real = new Map<string, string>();
  for (const c of copies) real.set(c.path, await realpath(c.path).catch(() => c.path));
  const lean = (from: string, on: string) => {
    for (const c of copies) if (c.path !== from && within(on, real.get(c.path)!)) by.set(c.path, (by.get(c.path) ?? new Set()).add(from));
  };
  /** Its own git folder, and those of the repositories inside it. */
  const gits = async (at: string, inner: () => Promise<string[]>) => {
    const read = async () => {
      for (const x of [at, ...(await inner())]) {
        const common = (await gitDirs(x).catch(() => undefined))?.common ?? (await commonByHand(x));
        if (!common) continue;
        const real = await realpath(common).catch(() => common);
        lean(at, real);
        for (const l of await borrowsFrom(real)) lean(at, await realpath(l).catch(() => l));
      }
      return true;
    };
    try {
      if (!(await inTime(read(), LEANS_MS, false))) unread.set(at, "it gives no answer");
    } catch (e) {
      unread.set(at, reason(e));
    }
  };
  const inside = (o: string) => innerRepos(o).catch(() => [] as string[]); // a folder that can't be read hides nothing a program here could use
  await each(copies, 4, (c) => gits(c.path, async () => (c.inner.length ? c.inner : inside(c.path))));
  await each(others, 8, (o) => gits(o, () => inside(o)));
  // The other way round: a repository's own list of its worktrees, wherever they are.
  for (const c of copies) {
    if (c.linked || !c.common) continue;
    for (const w of await names(join(c.common, "worktrees")).catch(() => [""])) {
      const list = join(c.common, "worktrees", w);
      const at = w ? await words(join(list, "gitdir")).then((t) => dirname(t.trim()), () => list) : list; // its list can't be read: something may hang on this one, and on no other
      if (at === list || (isAbsolute(at) && !within(at, c.path) && !within(at, real.get(c.path)!) && (await isThere(at).catch(() => true)))) by.set(c.path, (by.get(c.path) ?? new Set()).add(at));
    }
  }
  return { by, unread };
}

const savedId = (c: { task: string; path: string }) => `${c.task}-${createHash("sha256").update(c.path).digest("hex").slice(0, 10)}`;

/** A clone made with --filter: git fetches the rest from its remote when it needs it. */
async function partialClone(dir: string): Promise<boolean> {
  // All of them by name: asked for one, git's "there is none" is a bare failure, and so are others.
  return zs(await must(dir, ["config", "--name-only", "--list", "-z"])).some((k) => /^remote\..*\.(promisor|partialclonefilter)$/i.test(k));
}

/**
 * Everything git's own of a copy, by name, in a small repository beside the save that borrows the copy's objects: nothing is
 * written in the copy, and the shared repository then fetches all of it in one go, checked by git to be complete.
 */
async function gather(c: Facts, tmp: string): Promise<string> {
  const at = join(tmp, "x.git");
  const run = (args: string[], input?: string, env?: Record<string, string>) => must(tmp, ["--git-dir", at, ...args], 5 * 60_000, input, env);
  const format = (await told(c.path, ["rev-parse", "--show-object-format"]))!;
  await must(tmp, ["init", "-q", "--bare", `--object-format=${format}`, at]);
  await mkdir(join(at, "objects/info"), { recursive: true });
  await writeFile(join(at, "objects/info/alternates"), `${join(c.common, "objects")}\n`);
  if (await isThere(join(c.common, "shallow"))) await copyFile(join(c.common, "shallow"), join(at, "shallow"));
  const refs: [string, string][] = [["HEAD", c.tip]];
  if (!c.linked) for (const l of (await must(c.path, ["for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/stash"])).split("\n").filter(Boolean)) refs.push([l.slice(l.indexOf(" refs/") + 6), l.split(" ")[0]!]);
  c.more!.stashes.forEach((s, i) => refs.push([`stashes/${i}`, s.id]));
  c.more!.left.forEach((id, i) => refs.push([`left/${i}`, id]));
  for (const r of c.more!.refs) refs.push([r.name, r.id]);
  if (c.staged) {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    await copyFile(join(c.own, "index"), env.GIT_INDEX_FILE);
    const who = { GIT_AUTHOR_NAME: "Ducter", GIT_AUTHOR_EMAIL: "ducter@localhost", GIT_COMMITTER_NAME: "Ducter", GIT_COMMITTER_EMAIL: "ducter@localhost" };
    const tree = (await run(["write-tree"], undefined, env)).trim();
    refs.push(["staged", (await run(["commit-tree", tree, "-p", c.tip, "-m", "What was staged"], undefined, who)).trim()]);
    await rm(env.GIT_INDEX_FILE, { force: true });
  }
  await run(["update-ref", "--stdin"], refs.map(([n, id]) => `create refs/x/${n} ${id}\n`).join(""));
  return at;
}

/** What a save would do to the disk, when its copy goes before its ordinary time to make room. */
interface Early {
  gives: number;
}
/**
 * Saves what is only in this copy, and checks it is there; `folders`: as the folder it is, and the worktrees that hang on it. Its name in the saved work and the room it
 * took, or why nothing may go. `early`: the copy goes sooner because the disk is short, so a save that takes as much as it gives isn't made.
 */
const save = (dataDir: string, ...a: Saving): ReturnType<typeof saveNow> => inPool(savedDir(dataDir), () => saveNow(dataDir, ...a)).catch((e) => (e instanceof NoLock ? { no: e.message } : Promise.reject(e)));
type Saving = Parameters<typeof saveNow> extends [string, ...infer R] ? R : never;
async function saveNow(dataDir: string, c: Facts, now: number, free: () => Promise<number | undefined>, early?: Early, folders?: { c: Facts; look: FolderLook }[]): Promise<{ id: string; took: number } | { no: string; room?: true }> {
  const dir = savedDir(dataDir);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  // Never in the place of an earlier one: each is the only one there is of its copy.
  let id = savedId(c);
  if (await isThere(join(dir, id))) id = `${id}-${Date.now().toString(36)}`;
  const tmp = join(dir, `${id}.new`);
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { mode: 0o700 });
  /** What is written here may be on the disk twice for a while: packed, and put together again to compare. */
  const room = async (bytes: number, more = 0) => {
    if (early && bytes >= early.gives) throw new NoRoom("its save would take as much room as it gives back");
    const has = await free();
    if (has !== undefined && has < 2 * bytes + more) throw new NoRoom("the disk has no room to save it");
  };
  const shared = async () => (await each(await sharedStores(dataDir), 1, objectBytes)).reduce((a, b) => a + b, 0) + (await poolBytes(dir));
  try {
    const had = await shared();
    if (folders) {
      await saveFolders(folders.map((f) => ({ path: f.c.path, look: f.look })), tmp, await saveMost(dataDir), room);
      const of = await each(folders, 1, async (f) => ({ path: f.c.path, branch: (await git(f.c.path, ["symbolic-ref", "-q", "--short", "HEAD"])).out.trim() }));
      const { branch } = of[0]!;
      await writeFile(join(tmp, "folder.json"), JSON.stringify({ whole: true, ...(branch ? { branch } : {}), ...(of.length > 1 ? { with: of.slice(1).map((x) => ({ path: x.path, ...(x.branch ? { branch: x.branch } : {}) })) } : {}), commits: c.commits, files: c.files, ...saidAt(c, now), sums: await sumsOf(tmp) }), { mode: 0o600 });
    } else {
      await room(c.size);
      await saveAs(dataDir, c, now, id, tmp, room);
    }
    await synced(tmp);
    await rename(tmp, join(dir, id));
    for (const x of [dir, dataDir]) await synced(x, false);
    const du = await sh(["du", "-sk", join(dir, id)], { ms: 120_000 });
    return { id, took: (Number(du.out.split(/\s/)[0]) || 0) * 1024 + Math.max(0, (await shared()) - had) };
  } catch (e) {
    await unsave(dataDir, id);
    return { no: e instanceof Unsure ? e.message : "its work couldn't be saved", ...(e instanceof NoRoom ? { room: true as const } : {}) };
  }
}
/** Older ones let go of what is 30 days past its `at`: what they find there is so much later that they keep it 90 days, too. */
const OLD_KEEP_MS = 30 * 24 * HOUR;
const saidAt = (c: Facts, now: number) => ({ task: c.task, path: c.path, at: new Date(now + SAVED_KEEP_MS - OLD_KEEP_MS).toISOString(), savedAt: new Date(now).toISOString() });
/** A save whose copy is still there after all, or that didn't come to its end. */
async function unsave(dataDir: string, id: string) {
  for (const x of [id, `${id}.new`]) await rm(join(savedDir(dataDir), x), { recursive: true, force: true }).catch(() => {});
  await forget(dataDir, id);
}
/** An address as it may be said: a key in it stays in the save's own copy of the settings. */
export const plainUrl = (url: string) =>
  /^[a-z][a-z+]*:\/\//i.test(url) ? url.replace(/[?#].*$/s, "").replace(/^([a-z+]+:\/\/)[^/]*@/i, (_, p: string) => (/^ssh/i.test(p) ? _ : p)).replace(/^(ssh:\/\/[^/@:]*):[^/]*@/i, "$1@") : url;
/** Of a copy whose every commit was at some remote when it last heard from it (the save has them all the same): where HEAD's was, when that isn't origin, and every address one of them needs. */
async function whereItIs(c: Facts): Promise<{ on?: string; also?: string[] }> {
  const revs = ["HEAD", ...(c.linked ? [] : ["--branches"])];
  const left = async (what: string[], at: string[]) => Number(await must(c.path, ["rev-list", "--count", ...what, "--not", ...at.map((r) => `--remotes=${r}`)]));
  const all = (await must(c.path, ["remote"])).split("\n").filter(Boolean).sort((a, b) => Number(b === "origin") - Number(a === "origin"));
  const url = async (r: string) => plainUrl((await must(c.path, ["remote", "get-url", r])).trim());
  const used: string[] = [];
  let on: string | undefined;
  for (const r of all) if (!(await left(["HEAD"], [r]))) ((on ??= r), used.length || used.push(r));
  for (const r of all) if (!used.includes(r) && (await left(revs, used)) > (await left(revs, [...used, r]))) used.push(r);
  // A worktree's branch stays in the repository it hangs on.
  if (!on && c.linked) return { on: dirname(c.common) };
  if (!on || (on === "origin" && used.length === 1)) return {};
  return { on: await url(on), also: await each(used.filter((r) => r !== on), 1, url) };
}
/** The objects of a save's own repository go to its project's pool, and it borrows them from there: nothing that asks it has to know. One that can't keeps its own. */
async function ownToPool(tmp: string, at: string, url: string | undefined, room: (bytes: number, more?: number) => Promise<void>): Promise<void> {
  const objects = join(at, "objects");
  try {
    const [p] = await intoPool(tmp, [{ in: 0, objects: "objects", path: objects, git: at, ...(url ? { url } : {}) }], room);
    if (!p) return;
    await saysWhere(tmp, p.pool);
    for (const n of await names(objects)) if (n !== "info") await rm(join(objects, n), { recursive: true, force: true });
    await mkdir(join(objects, "pack"));
  } catch (e) {
    await notPooled(tmp);
    if (!(e instanceof Unsure) || e instanceof NoRoom) throw e;
  }
}
async function saveAs(dataDir: string, c: Facts, now: number, id: string, tmp: string, room: (bytes: number, more?: number) => Promise<void>): Promise<void> {
  const not = (what: string): never => {
    throw new Unsure(what);
  };
  const tip = (await told(c.path, ["rev-parse", "-q", "--verify", "HEAD"])) ?? "";
  if (tip !== c.tip || !c.more) not("it isn't the copy that was looked at");
  const branch = await told(c.path, ["symbolic-ref", "-q", "--short", "HEAD"]);
  const url = await told(c.path, ["config", "--get", "remote.origin.url"]);
  const more = c.more!;
  let repo: string | undefined;
  if (tip) {
    const x = await gather(c, tmp);
    const to = await pickStore(dataDir, tmp, await isShallow(c.path));
    repo = to.repo;
    const ids = (await must(c.path, ["for-each-ref", "--format=%(objectname)"])).split("\n").filter(Boolean);
    await room(c.size + (await wouldAdd(tmp, x, [...new Set(ids)], to.at)));
    await must(tmp, ["-c", "core.fsync=all,-reference", "--git-dir", to.at, "fetch", "-q", "--no-tags", ...(repo === "own" ? ["--update-shallow"] : []), "--no-auto-gc", "--no-write-fetch-head", x, `+refs/x/*:refs/keep/${id}/*`], 15 * 60_000);
    // Its names go to the disk in one file: 3,000 tags, each synced by itself, took a minute.
    await must(tmp, ["-c", "core.fsync=all", "--git-dir", to.at, "pack-refs", "--all"], 5 * 60_000);
    if (repo === "own") await ownToPool(tmp, to.at, url, room);
    // D1304: a count says nothing about what is in there: the same names, the same history behind each, and every object of it.
    const own = repo === "own" && (await ownPooled(tmp)) ? await wholeOwn(tmp) : undefined; // as it will come back
    if (!(await holdsAll(tmp, x, "refs/x/", own?.git ?? to.at, `refs/keep/${id}/`).finally(own?.done))) not("its commits aren't all there");
    await rm(x, { recursive: true, force: true });
  }
  // D1174: a deleted file is kept by its name. As a patch each one is its whole text again: a copy emptied of its
  // 35,000 files (six on haswell) would take more room saved than it gave back.
  const gone = tip ? await must(c.path, ["diff", "HEAD", "--name-only", "--no-renames", "--diff-filter=D", "-z"], 5 * 60_000) : "";
  if (gone) await writeFile(join(tmp, "deleted.txt"), gone);
  const diff = join(tmp, "changes.diff");
  await must(c.path, ["diff", ...(tip ? ["HEAD", "--no-renames", "--diff-filter=d"] : ["--cached"]), "--binary", "--no-ext-diff", "--no-textconv", `--output=${diff}`], 5 * 60_000);
  if (!(await stat(diff)).size) await rm(diff);
  if (c.loose.length && !(await sh(["tar", ...(await packs()), "-C", c.path, "--null", "-T", "-", "-czf", join(tmp, "files.tgz")], { ms: 60 * 60_000, input: c.loose.map((x) => `./${x}`).join("\0") })).ok) not("its files can't be packed");
  await copyFile(join(c.common, "config"), join(tmp, "config"));
  await chmod(join(tmp, "config"), 0o600); // an address in it may hold a key
  const also = !!more.stashes.length || more.own || c.staged;
  const j: Omit<SavedCopy, "id"> & { savedAt: string } = {
    ...(repo ? { repo } : {}), ...(await ownSettings(c.path) ? { settings: true as const } : {}), ...(tip && !c.commits ? await whereItIs(c) : {}),
    ...(also ? { more: { stashes: more.stashes.map((s) => s.words), ...(more.last ? { last: more.last } : {}), left: more.left, refs: more.refs.map((r) => r.name), ...(c.staged ? { staged: true as const } : {}) } } : {}),
    ...saidAt(c, now), ...(url ? { url: plainUrl(url) } : {}), ...(branch ? { branch } : {}), ...(tip ? { tip } : {}), commits: c.commits, files: c.files, sums: await sumsOf(tmp),
  };
  await writeFile(join(tmp, "copy.json"), JSON.stringify(j), { mode: 0o600 });
  // The files: put together again beside the save, and compared.
  if (!(await compared(c.path, c.own, c.common, tmp, c.loose, tip, (cmd, ms) => sh(cmd, { ms })))) not("the save isn't the same as the copy");
}

/** Moves copies out of their places, unless their task went on, here or in another Ducter. */
type Out = (f: () => Promise<boolean>) => Promise<boolean>;
/**
 * Removes one copy. It is moved out of its place first, in one step: never half of it where its task would look, and one that
 * can't be moved stays as it was. What of it can't be removed (a container's files), or wasn't before Ducter stopped, lies
 * beside the scratches and is tried again with the task's next tidying; the copy itself comes back from its save.
 */
async function remove(dataDir: string, c: Facts, id: string, out: Out): Promise<boolean> {
  const to = join(goingDir(dataDir), asideName(c.task, id));
  await mkdir(dirname(to), { recursive: true }).catch(() => {});
  if (!(await out(() => rename(c.path, to).then(() => true, () => false)))) return false;
  const now = new Date();
  await utimes(to, now, now).catch(() => {});
  await removeTree(to);
  // A worktree's record in the repository it hung on goes too, as `git worktree remove` does.
  if (c.linked && within(c.own, join(c.common, "worktrees"))) await removeTree(c.own);
  return true;
}

/**
 * Removes a clone and the worktrees that hang on it, all or none: they are moved one by one into a folder that says it isn't whole yet,
 * and only when the last is in it does it get its name. Stopped in between, `partsBack` puts them where they were.
 */
async function removeTogether(dataDir: string, all: Facts[], id: string, out: Out): Promise<boolean> {
  const to = join(goingDir(dataDir), asideName(all[0]!.task, id));
  const part = to + PART;
  const went = await out(() => locked(savedDir(dataDir), "parts", async () => {
    try {
      await mkdir(part, { recursive: true });
      await writeFile(join(part, "paths.json"), JSON.stringify({ id, paths: all.map((c) => c.path) }));
      await synced(part);
      for (const [n, c] of all.entries()) await rename(c.path, join(part, `${n}`));
      await rename(part, to);
      return true;
    } catch {
      await partsBackNow(dataDir, all[0]!.task);
      return false;
    }
  }, { ms: lockWaits.parts })).catch(() => false);
  if (!went) return false;
  const now = new Date();
  await utimes(to, now, now).catch(() => {});
  await removeTree(to);
  return true;
}
/** Copies that were on their way out together when something stopped it: each back in its place, and the save made of them goes. */
async function partsBack(dataDir: string, task?: string): Promise<void> {
  // Not those another Ducter here is moving out right now: it would be left with half of them.
  if ((await partsOf(dataDir, task)).length) await locked(savedDir(dataDir), "parts", () => partsBackNow(dataDir, task), { ms: lockWaits.parts }).catch(() => {});
}
const partsOf = async (dataDir: string, task?: string) => (await names(goingDir(dataDir)).catch(() => [] as string[])).filter((n) => n.endsWith(PART) && (task === undefined || n.slice(0, n.lastIndexOf("-")) === task));
async function partsBackNow(dataDir: string, task?: string): Promise<void> {
  for (const n of await partsOf(dataDir, task)) {
    const part = join(goingDir(dataDir), n);
    try {
      const text = await words(join(part, "paths.json"));
      const j = text ? (JSON.parse(text) as { id: string; paths: string[] }) : undefined;
      let all = true;
      for (const [i, path] of (j?.paths ?? []).entries()) {
        if (!(await isThere(join(part, `${i}`)))) continue;
        if (await isThere(path)) all = false; // something newer stands there
        else await mkdir(dirname(path), { recursive: true }), await rename(join(part, `${i}`), path);
      }
      if (!all || (!j && (await names(part)).some((x) => x !== "paths.json"))) continue;
      if (j) await unsave(dataDir, j.id);
      await rm(part, { recursive: true, force: true });
    } catch {} // the next pass tries again
  }
}

/** What Ducter 0.1.402 left of a save whose time was up; since then the home's log has it (tidy-book.ts). */
const goneNote = async (at: string) => {
  try {
    return JSON.parse(await readFile(join(at, "gone.json"), "utf8")) as { task: string; path: string; at: string };
  } catch {
    return undefined;
  }
};
/** Tasks that went on, by data folder and id: their copies were asked for, so a pass under way takes none of them. */
const wanted = new Map<string, number>();
let asks = 0;
/** Where a pass begins, and whether a task went on since. */
export const asksNow = () => asks;
export const wentOn = (dataDir: string, task: string, since: number) => (wanted.get(taskKey(dataDir, task)) ?? 0) > since;
/** A copy on its way out, which a task that goes on waits for. */
const moving = new Map<string, Promise<unknown>>();
const taskKey = (dataDir: string, task: string) => `${dataDir}|${task}`;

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
  /** Tests: how much room is free. */
  free?: () => Promise<number | undefined>;
  /** Other folders whose repositories may lean on a copy (Ducter's own worktrees). */
  others?: string[];
}

/** What took this long and still came to nothing isn't asked again for a day, however short the disk is: each time holds up all the others. */
const SLOW_MS = 5 * 60_000;
/** How long one folder may take to say what it borrows from. */
const LEANS_MS = 5 * 60_000;
/** One that doesn't answer (a share that went away under it) stays, and the others have their turn. */
const unlooked = (task: string, path: string): Facts => ({ task, path, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], changed: [], touched: 0, inner: [], tip: "", refs: "", staged: false, marks: "", size: 0 });
const lookAt = (task: string, path: string, now: number, bigAfter?: number): Promise<Facts> => {
  const no: Facts = { ...unlooked(task, path), keep: "cant_tell" };
  return inTime(look(task, path, now, bigAfter).catch(() => unread(no, now)).catch(() => no), 15 * 60_000, no);
};
/** When it may go, on a disk with room and on a nearly full one. `folder`: only saved as the folder it is, or with big files. */
export function waitsFor(c: { folder?: boolean; commits: number; files: number }, tight: boolean): number {
  if (c.folder) return tight ? COPY_SAVED_MS : COPY_FOLDER_MS;
  return tight ? COPY_TIGHT_MS : c.commits > 0 || c.files > 0 ? COPY_SAVED_MS : COPY_CLEAN_MS;
}
const WORDS: Record<string, string> = {
  in_use: "a program, a container or its task is using it",
  mid_operation: "git is halfway through something in it",
  cant_tell: "git can't read all of it, or it has a submodule or another repository inside",
  too_big: "it holds more in files no build is known to make again than can be saved",
  not_saved: "its work couldn't be saved",
  not_removed: "Ducter's user can't move or remove all of it",
  mount: "a disk or another folder is mounted in it",
  unreadable: "something in it can't be read by Ducter's user",
  no_answer: "git gave no answer",
  partial: "it is a partial clone",
  unborn: "it has branches beside one that was just begun",
  submodule: "the history of a submodule is in it",
  inner_repo: "it has another repository inside",
  big_files: "it keeps Git LFS or git-annex files",
  locked: "the worktree is locked",
};
/** What a removal couldn't take (a container's files), once it has lain there a day: tried again, and said. */
async function leftOvers(dataDir: string, now: number): Promise<CopyLook[]> {
  const out: CopyLook[] = [];
  for (const n of await readdir(goingDir(dataDir)).catch(() => [] as string[])) {
    const path = join(goingDir(dataDir), n);
    const task = n.slice(0, n.lastIndexOf("-"));
    const at = (await lstat(path).catch(() => undefined))?.mtimeMs;
    if (at === undefined || now - at < 24 * HOUR || ((await asideMayGo(dataDir, task, path, n)) && (await removeTree(path)))) continue;
    out.push({ task, path, idleMs: now - at, bytes: kb((await sh(["du", "-sk", path], { ms: 120_000 })).out), commits: 0, files: 0, keep: "not_removed" });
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
const stayKey = (path: string) => `copy:${path}`;

/** One pass over every task's copies on this computer. What stopped it, or kept others from going, is in `stopped`, with since when. */
export async function tidyCopies(dataDir: string, o: TidyCopiesOpts = {}): Promise<CopiesTidied> {
  const now = o.now ?? Date.now();
  const r = await tidyPass(dataDir, o).catch((e): CopiesTidied => ({ looked: 0, gone: [], kept: {}, bytes: 0, stopped: [{ path: join(dataDir, "scratch"), why: `the pass over it broke off: ${reason(e)}`, n: 0, bytes: 0 }] }));
  if (o.plan) return r;
  await book(dataDir, (b) => {
    for (const s of r.stopped ?? []) s.since = new Date(stays(b, `stop:${s.path}`, "stopped", now).since).toISOString();
    for (const k of Object.keys(b.stays)) if (k.startsWith("stop:") && !r.stopped?.some((s) => k === `stop:${s.path}`)) delete b.stays[k];
  });
  return r;
}
async function tidyPass(dataDir: string, o: TidyCopiesOpts): Promise<CopiesTidied> {
  const now = o.now ?? Date.now();
  const began = asks, beganAt = Date.now();
  const root = join(dataDir, "scratch");
  const usedNow = o.used ?? usedPaths;
  const busy = new Set(o.busy ?? []);
  const res: CopiesTidied = { looked: 0, gone: [], kept: {}, bytes: 0 };
  if (!o.plan) await partsBack(dataDir), await carryBack(dataDir, began);
  const left = o.plan ? [] : await leftOvers(dataDir, now);
  const found: { task: string; path: string }[] = [];
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && /^[A-Za-z0-9_-]+$/.test(e.name)) for (const p of await findCopies(join(root, e.name))) found.push({ task: e.name, path: p });
  if (!found.length && !left.length) return res;
  await alsoHanging(root, found);
  const used = await usedNow();
  if (!used) return { ...res, looked: found.length, unknown: true, ...(process.platform === "win32" ? {} : { stopped: [{ path: root, why: "this computer can't say which folders are in use", n: found.length, bytes: 0 }] }) }; // Windows never can
  const was = await book(dataDir, (b) => (dropOldPlans(b, now), { ...b.stays }));
  const bigAfter = o.need ? COPY_SAVED_MS : COPY_FOLDER_MS;
  const resting = (path: string) => ((s) => (!o.plan && s?.rest && s.next! > now ? s : undefined))(was[stayKey(path)]);
  const slow = new Set<string>();
  const copies = await each(found, 6, async (f): Promise<Facts> => {
    const s = resting(f.path);
    if (s) return { ...unlooked(f.task, f.path), bytes: s.bytes ?? 0, keep: s.keep as CopyKeep, why: s.why as OnlyHere | undefined, words: s.words };
    const from = Date.now();
    const c = await lookAt(f.task, f.path, now, bigAfter);
    if (c.keep === "cant_tell" && Date.now() - from > SLOW_MS) slow.add(c.path);
    return c;
  });
  const others = (await each(o.others ?? [], 2, (d) => findCopies(d))).flat();
  const leans = await dependedOn(copies, others);
  const holds = async (c: Facts, paths: string[]) => {
    const real = await realpath(c.path).catch(() => c.path);
    return busy.has(c.task) || scratchInHand(dataDir, c.task) || paths.some((u) => within(u, real) || within(u, c.path));
  };
  const gone = new Set<string>();
  const stoppedBy = new Map<string, Set<Facts>>();
  /**
   * What still leans on this copy, and how to say so. One that can't be read may lean on any, but for a worktree with no repository in
   * it: it has no objects to lend. `whole`: it goes as the folder it is, where that wasn't looked at as closely. `its`: what goes along.
   */
  const leaning = (c: Facts, whole: boolean, its: Facts[] = []): string | undefined => {
    const rest = (p: string) => p !== c.path && ![...gone, ...its.map((x) => x.path)].some((g) => within(p, g));
    const on = [...(leans.by.get(c.path) ?? [])].find(rest);
    if (on) return `${on} hangs on ${its.length > 1 ? c.path : "it"}`;
    if (!whole && c.linked && !c.inner.length) return undefined;
    const no = [...leans.unread].find(([p]) => rest(p));
    if (!no) return undefined;
    stoppedBy.set(no[0], (stoppedBy.get(no[0]) ?? new Set()).add(c));
    return `${no[0]} can't be read (${no[1]}), so it may lean on this one`;
  };
  /** Written down by this pass, to go with a later one. */
  const ahead = new Set<string>();
  /** Looked at closely once: one that stayed then has the next pass, or a later one (`stays`). */
  const tried = new Set<string>();
  const waited = new Set<string>();
  const stop = (c: Facts, keep: CopyKeep, why?: OnlyHere, words?: string) => ((c.keep = keep), (c.why = why), (c.words = words));
  const due = (c: Facts, folder: boolean, idle = c.idleMs) => idle >= waitsFor({ ...c, folder }, false) || (idle >= waitsFor({ ...c, folder }, true) && res.bytes < (o.need ?? 0));
  const free = o.free ?? (() => diskFree(dataDir));
  const early = (c: Facts, folder: boolean): Early | undefined => (c.idleMs < waitsFor({ ...c, folder }, false) ? { gives: c.bytes } : undefined);
  /** What the last save took. */
  let took = 0;
  /** What goes with this copy when it is saved as the folder it is: the clone it hangs on first, and every worktree of that, as far as they lie in its task's scratch. */
  const together = async (c: Facts): Promise<Facts[]> => {
    const at = async (x: Facts) => x.common || (await gitDirs(x.path).catch(() => undefined))?.common;
    const common = await at(c);
    const its = copies.filter((x) => x.task === c.task && !gone.has(x.path));
    const main = common ? (await each(its, 8, async (x) => ((await realpath(join(x.path, ".git")).catch(() => "")) === common ? [x] : []))).flat()[0] : undefined;
    if (!main) return [c];
    return [main, ...(await each(its, 8, async (x) => (x !== main && (await at(x)) === common ? [x] : []))).flat()];
  };
  /** A clone and its worktrees that had to stay, by the clone: each of the others stays for the same reason, and isn't looked at all over again. */
  const refused = new Map<string, Pick<Facts, "keep" | "why" | "words"> & { slow?: boolean }>();
  let asked: string | undefined;
  /** One copy whose time has come. True: it is gone. */
  const take = async (c: Facts): Promise<boolean> => {
    took = 0;
    asked = undefined;
    /** What stands in the way of the usual save. */
    let hard: { keep: CopyKeep; why?: OnlyHere; words?: string } | undefined = c.keep ? { keep: c.keep } : undefined;
    let it = c;
    let id: string | undefined;
    if (!hard) {
      // Looking and saving took time: it is read again right before it goes.
      if (!o.plan) it = await lookAt(c.task, c.path, now, bigAfter);
      if (it.keep || it.touched > c.touched) return stop(c, "in_use"), false;
      const why = await inTime(onlyHere(it).catch((): OnlyHere => "unreadable"), 15 * 60_000, "no_answer");
      if (why) hard = { keep: "only_here", why };
      else if (o.plan) return true;
      else if (it.big && !(await book(dataDir, (b) => planned(b, stayKey(c.path), print(it), now)))) return ahead.add(c.path), false;
      else {
        const s = await save(dataDir, it, now, free, early(c, false));
        if ("id" in s) (id = s.id), (took = s.took);
        else if (s.room) return stop(c, "not_saved", "no_room", s.no), false; // the whole folder would take more
        else hard = { keep: "not_saved", why: "not_compared", words: s.no };
      }
    }
    let all = [it];
    let folders: { c: Facts; look: FolderLook }[] | undefined;
    const lookAll = async (most: number): Promise<{ c: Facts; look: FolderLook }[]> => {
      const out: { c: Facts; look: FolderLook }[] = [];
      for (const x of all) out.push({ c: x, look: await lookFolder(x.path, root, most - out.reduce((n, y) => n + y.look.bytes, 0), all.map((y) => y.path)) });
      return out;
    };
    const key = taskKey(dataDir, c.task);
    if (hard) {
      stop(c, hard.keep, hard.why, hard.words);
      if (!due(c, true)) return false;
      const why = `${hard.words ?? WORDS[hard.why ?? hard.keep] ?? hard.keep}; `;
      try {
        all = await together(c);
        const no = all.length > 1 ? refused.get(all[0]!.path) : undefined;
        if (no) return stop(c, no.keep!, no.why, no.words), no.slow && slow.add(c.path), false;
        if (all.length > 1) asked = all[0]!.path;
        for (const x of all) {
          if (x !== c && (await holds(x, used))) return stop(c, "in_use", undefined, `${x.path}, which goes with it, is in use`), false;
          const on = leaning(x, true, all);
          if (x !== c && x.touched && !due(x, true)) return stop(c, "recent"), false;
          if (on) return stop(c, "depended_on", undefined, on), false;
        }
        const most = await saveMost(dataDir);
        folders = await inTime(lookAll(most), 30 * 60_000, undefined);
        if (!folders) throw new Unsure("it gives no answer");
      } catch (e) {
        c.words = why + (e instanceof Unsure ? e.message : "it can't be read");
        return false;
      }
      for (const { c: x, look } of folders) {
        const idle = now - look.touched;
        if (x === c) c.idleMs = idle;
        if (!due(x, true, idle)) return x === c || stop(c, "recent"), false;
      }
      if (o.plan) return true;
      if (!(await book(dataDir, (b) => planned(b, stayKey(all[0]!.path), printFolder(folders!.map((f) => f.look)), now)))) {
        for (const x of all) ahead.add(x.path), (x.words ??= why.slice(0, -2));
        return false;
      }
      const sooner = folders.some((f) => now - f.look.touched < waitsFor({ ...f.c, folder: true }, false));
      const s = await save(dataDir, all[0]!, now, free, sooner ? { gives: all.reduce((n, x) => n + x.bytes, 0) } : undefined, folders);
      if ("no" in s) return (c.words = why + s.no), false;
      (id = s.id), (took = s.took);
    }
    // Saving took its time too. What is in use is asked first (it takes seconds), then the copy is read: it is still the one
    // that was saved, no disk was put in it, and its task didn't go on.
    const inUse = await usedNow();
    const same = folders ? printFolder((await lookAll(Number.POSITIVE_INFINITY).catch(() => [])).map((f) => f.look)) === printFolder(folders.map((f) => f.look)) : print(await lookAt(c.task, c.path, now, bigAfter)) === print(it);
    const taken = !inUse || (await each(all, 1, async (x) => (await holds(x, inUse)) || (await mountsIn(x.path))?.length !== 0)).some(Boolean);
    if (taken || !same || wentOn(dataDir, c.task, began)) {
      await unsave(dataDir, id!);
      return stop(c, "in_use"), false;
    }
    // Another Ducter's task may have gone on since: it says so before it takes this lock to look for its copies, and finds them whole or in their save.
    const out = async (f: () => Promise<boolean>) => locked(savedDir(dataDir), taskLock(c.task), async () => !(await saidOn(savedDir(dataDir), c.task, beganAt)) && (await f()), { ms: lockWaits.parts }).catch(() => false);
    const going = all.length > 1 ? removeTogether(dataDir, all, id!, out) : remove(dataDir, it, id!, out);
    moving.set(key, going);
    const went = await going;
    if (moving.get(key) === going) moving.delete(key);
    if (!went) {
      await unsave(dataDir, id!);
      stop(c, "not_removed");
    }
    // Those that went with it: what the disk got of them is counted here, and the save with the one that was asked about.
    if (went) for (const x of all) if (x.path !== c.path) gone.add(x.path), (res.bytes += x.bytes);
    return went;
  };
  for (const c of copies) {
    res.looked++;
    if (await holds(c, used)) c.keep = "in_use";
  }
  const HARD = ["cant_tell", "mid_operation", "too_big"];
  const order = copies.filter((c) => !c.keep || (HARD.includes(c.keep) && c.touched)).sort((a, b) => b.idleMs - a.idleMs);
  const hard = new Set(order.filter((c) => c.keep));
  // A worktree goes before the clone it hangs on, and that before the one it borrows from: again while something went.
  for (let more = true; more; ) {
    more = false;
    for (const c of order) {
      if (gone.has(c.path) || ahead.has(c.path) || tried.has(c.path)) continue;
      if (!hard.has(c)) delete c.keep;
      if (!due(c, hard.has(c) || !!c.big)) {
        c.keep ??= "recent";
        continue;
      }
      const on = leaning(c, hard.has(c));
      if (on) {
        stop(c, "depended_on", undefined, on);
        hard.delete(c);
        continue;
      }
      tried.add(c.path);
      const before = was[stayKey(c.path)];
      if (!o.plan && before?.next && before.next > now && !o.need) {
        stop(c, before.keep as CopyKeep, before.why as OnlyHere | undefined, before.words);
        waited.add(c.path);
        continue;
      }
      const from = Date.now();
      const went = await take(c).catch(() => (stop(c, "not_saved", "not_compared"), false)); // a full disk, or nothing may be written: the others have their turn
      if (!went && c.why !== "no_room" && Date.now() - from > SLOW_MS) slow.add(c.path);
      if (!went && asked && c.keep && !ahead.has(c.path)) refused.set(asked, { keep: c.keep, why: c.why, words: c.words, slow: slow.has(c.path) });
      if (!went) continue;
      gone.add(c.path);
      more = true;
      res.bytes += Math.max(0, c.bytes - took); // what the disk got
    }
  }
  const brief = (c: Facts): CopyLook => ({ task: c.task, path: c.path, idleMs: c.idleMs, bytes: c.bytes, commits: c.commits, files: c.files });
  for (const c of copies) {
    if (!gone.has(c.path)) res.copyBytes = (res.copyBytes ?? 0) + c.bytes;
    if (gone.has(c.path)) res.gone.push(brief(c));
    else if (ahead.has(c.path)) (res.planned ??= []).push({ ...brief(c), words: c.big ? `${(c.big / 1024 ** 3).toFixed(1)} GB in files no build is known to make again` : (c.words ?? WORDS[c.why ?? c.keep ?? ""]) });
    else if (c.keep) res.kept[c.keep] = (res.kept[c.keep] ?? 0) + 1;
    if (!gone.has(c.path) && !ahead.has(c.path) && c.keep === "only_here") ((res.why ??= {})[c.why!] = (res.why[c.why!] ?? 0) + 1), (res.whyBytes = (res.whyBytes ?? 0) + c.bytes);
  }
  const stopped = [...leans.unread].flatMap(([path, why]): Stopped[] => {
    const its = [...(stoppedBy.get(path) ?? [])].filter((c) => c.keep === "depended_on" && !gone.has(c.path));
    const task = copies.find((c) => c.path === path)?.task;
    return its.length ? [{ path, ...(task ? { task } : {}), why: `can't be read: ${why}`, n: its.length, bytes: its.reduce((n, c) => n + c.bytes, 0) }] : [];
  });
  if (stopped.length) res.stopped = stopped;
  if (o.plan) return res;
  const staying = [...copies.filter((c) => c.keep && c.keep !== "recent" && !gone.has(c.path) && !ahead.has(c.path)), ...left];
  const since = await book(dataDir, (b) => {
    const at = new Map<string, string>();
    for (const c of staying) {
      const s = stays(b, stayKey(c.path), c.keep!, now, tried.has(c.path) && !waited.has(c.path) && c.keep !== "in_use", slow.has(c.path) && c.keep !== "in_use");
      s.bytes = c.bytes;
      (s.why = c.why), (s.words = c.words);
      at.set(c.path, new Date(s.since).toISOString());
    }
    for (const k of Object.keys(b.stays)) if (k.startsWith("copy:") && !at.has(k.slice(5))) delete b.stays[k];
    return at;
  });
  const here = new Set(copies.map((c) => c.path));
  const list = staying.sort((a, b) => b.bytes - a.bytes).slice(0, 200);
  res.stays = await each(list, 4, async (c): Promise<CopyStays> => {
    const giveTo = c.keep === "in_use" || c.keep === "depended_on" ? undefined : await ownedByOther(c.path).catch(() => undefined);
    const why = c.words ?? WORDS[c.why ?? c.keep!];
    return { task: c.task, path: c.path, bytes: c.bytes, keep: c.keep!, ...(why ? { why } : {}), since: since.get(c.path)!, ...(c.keep === "depended_on" && ([...(leans.by.get(c.path) ?? [])].some((p) => here.has(p)) || [...stoppedBy.values()].some((s) => s.has(c as Facts))) ? { follows: true as const } : {}), ...(giveTo ? { giveTo } : {}) };
  });
  if (!list.length) delete res.stays;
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
  /** D1304: older stashes (their words), commits only a reflog named, tags and other refs, and what was staged. */
  more?: { stashes: string[]; last?: string; left: string[]; refs: string[]; staged?: true };
  /** D1303: saved as the folder it was. */
  whole?: true;
  /** The worktrees that hung on it and were saved with it, each in an archive of its own. */
  with?: { path: string; branch?: string }[];
  /** D1304: files git ignores were saved with it (an `.env`), though it had no work in it. */
  loose?: true;
  /** Which repository has its commits (save-store.ts); none: copies.git. */
  repo?: string;
  /** Its files by what was in them. */
  sums?: Record<string, string>;
  /** Somebody set something in its settings; they are in `config`. */
  settings?: true;
  /** All of it is elsewhere, and not (only) on origin: where HEAD's commit is, and the others. */
  on?: string;
  also?: string[];
  /** Said when it couldn't be put back: what of its save can't be read, and where the copy itself still lies. */
  bad?: string[];
  aside?: string;
  /** Put back from a shallow repository: its history ends where that did. */
  cut?: true;
  /** When it was put back, or its task told of it: that is done once. */
  back?: string;
  /** Its folder in saved-work. */
  id: string;
}
export const savedHadWork = (s: SavedCopy) => !!(s.commits || s.files || s.more || s.whole || s.loose || s.sums?.["files.tgz"]);
const savedFile = async (at: string): Promise<[string, SavedCopy & { savedAt?: string }] | undefined> => {
  for (const n of ["copy.json", "folder.json"]) {
    try {
      const j = JSON.parse(await readFile(join(at, n), "utf8"));
      if (typeof j?.path === "string") return [n, j];
    } catch {}
  }
  return undefined;
};
/** What was saved out of a task's copies here, the newest first; of every task's, when none is named. */
export async function savedCopies(dataDir: string, task?: string): Promise<SavedCopy[]> {
  const out: SavedCopy[] = [];
  for (const id of await readdir(savedDir(dataDir)).catch(() => [] as string[])) {
    if ((task !== undefined && !id.startsWith(`${task}-`)) || id.endsWith(".new")) continue;
    const at = join(savedDir(dataDir), id);
    const j = (await savedFile(at))?.[1];
    if (!j || !id.startsWith(`${j.task}-`) || (task !== undefined && j.task !== task)) continue;
    const { savedAt, ...c } = j;
    out.push({ ...c, at: savedAt ?? j.at ?? "", id, ...((await stat(join(at, "files.tgz")).catch(() => undefined)) ? { loose: true as const } : {}) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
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
  /** D1304: saved from a place where a newer copy stands, or was put back now: only named. */
  earlier?: SavedCopy[];
  /** Never asked for while it was kept, and gone since. Said once. */
  over?: { path: string; at: string }[];
}
/** `git stash list` reads its own record, which a ref alone doesn't make. */
const stashBack = async (dir: string, commit: string, as = "put back by Ducter") => (await git(dir, ["stash", "store", "-m", as, (await git(dir, ["rev-parse", commit])).out.trim()])).ok;
/** D1177: a partial clone again, with the commits only the bundle has, and its branches where they were: as an earlier Ducter saved it. */
async function partialBack(s: SavedCopy, to: string, bundle: string): Promise<boolean> {
  if (!s.url || !(await sh(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", s.url, to], { ms: 15 * 60_000 })).ok) return false;
  if (await stat(bundle).catch(() => undefined)) {
    // What its commits stand on may be on no branch any more, only in a pull request.
    for (const [, sha] of (await git(to, ["bundle", "verify", bundle])).err.matchAll(/^(?:error: )?([0-9a-f]{40,64})\b/gm)) await git(to, ["fetch", "-q", "--no-tags", "origin", sha!], 5 * 60_000);
    const listed = (await git(to, ["bundle", "list-heads", bundle])).out.split("\n").filter(Boolean).map((l) => l.split(" ")[1]!);
    if (!(await git(to, ["fetch", "-q", "--no-tags", "--stdin", bundle], 5 * 60_000, listed.map((r) => `+${r}:refs/ducter/saved/${r}\n`).join(""))).ok) return false;
  }
  // Asking for a commit it lacks makes git fetch it from the remote.
  for (const [b, sha] of Object.entries(s.heads ?? {}))
    if (!(await git(to, ["rev-parse", "-q", "--verify", `${sha}^{commit}`], 5 * 60_000)).ok || !(await git(to, ["update-ref", `refs/heads/${b}`, sha])).ok) return false;
  return !s.stash || (await stashBack(to, s.stash));
}
/** Its remotes, its own name and whatever else was set in it. Not how it hung on another repository: it stands by itself now. */
async function settingsBack(dir: string, from: string): Promise<boolean> {
  const to = join(dir, ".git/config");
  await copyFile(from, to);
  for (const k of ["core.worktree", "core.bare"]) await git(dir, ["config", "-f", to, "--unset-all", k]);
  return (await git(dir, ["rev-parse", "--git-dir"])).ok;
}
/** In a save, while what was built out of it goes to its places. */
const PUTTING = "putting";
/**
 * Builds the folders of a save again beside their old places, and then moves all of them in. At those very places a worktree and its clone find each other. `not`: those that don't stand there
 * from this save. One that stood in its place is its task's from then on, whatever happens to the others: it is never moved out again or removed. What couldn't follow it stays beside, and the next
 * message or pass goes on with it (`done` is false until then).
 */
async function foldersBack(dir: string, paths: string[], keep = false): Promise<{ done: boolean; not: number[] }> {
  const tmp = paths.map((p) => `${p}${BACK}`);
  const mark = join(dir, PUTTING);
  const all = [...paths.keys()];
  const look = async () => {
    const at = await each(all, 1, async (n) => [await isThere(tmp[n]!), await isThere(paths[n]!)] as const);
    const of = (built: boolean, inPlace: boolean) => all.filter((n) => at[n]![0] === built && at[n]![1] === inPlace);
    return { ready: of(true, false), in: of(false, true), taken: of(true, true), lost: of(false, false) };
  };
  /** Only while none of them stood in its place: these are copies of the save. */
  const clean = async () => {
    await rm(mark, { force: true }); // first: without it nothing beside counts as on its way in
    for (const t of tmp) await rm(t, { recursive: true, force: true }).catch(() => {});
    return { done: false, not: all };
  };
  let is = (await isThere(mark)) ? await look() : undefined;
  if (is && !is.in.length && is.lost.length) {
    await clean();
    if (keep) return { done: false, not: all };
    is = undefined;
  }
  if (!is) {
    for (const [n, t] of tmp.entries()) await sh(["chmod", "-R", "u+rwX", t]), await rm(t, { recursive: true, force: true }), await mkdir(dirname(paths[n]!), { recursive: true });
    if (!(await buildFolders(dir, tmp))) return clean();
    await writeFile(mark, "");
    is = await look();
  }
  if (is.taken.length && !is.in.length) return clean(); // something newer stands there
  const stands = new Set(is.in);
  for (const n of is.ready)
    try {
      await rename(tmp[n]!, paths[n]!);
      stands.add(n);
    } catch {
      return stands.size ? { done: false, not: all.filter((x) => !stands.has(x)) } : clean();
    }
  // Its task made something else there since, or removed it: that stays so.
  for (const n of is.taken) await rm(tmp[n]!, { recursive: true, force: true }).catch(() => {});
  if (!keep) await rm(mark, { force: true }).catch(() => {});
  return { done: true, not: [...is.taken, ...is.lost] };
}
/**
 * Copies that were on their way back when Ducter stopped, and whose task didn't go on since. All of them go in, or none; the save keeps its mark, so
 * that the task hears of it when it does go on. What was only half built goes, once the save has been read through: it has all of it.
 */
async function carryBack(dataDir: string, since: number): Promise<void> {
  for (const s of await savedCopies(dataDir)) {
    const dir = join(savedDir(dataDir), s.id);
    const paths = [s.path, ...(s.with ?? []).map((w) => w.path)];
    try {
      // What the way back took out of the pools, when it couldn't be removed: only ever needed while it was under way.
      for (const p of paths) if (await isThere(`${p}${BACK}.pool`)) await alone(savedDir(dataDir), () => rm(`${p}${BACK}.pool`, { recursive: true, force: true }));
      if (!(await each(paths, 4, (p) => isThere(`${p}${BACK}`))).some(Boolean)) continue;
      await takeSaved(dataDir, s.task, since, async () => {
        const all = s.whole && (await isThere(join(dir, PUTTING)));
        if (!all && (await unreadable(dataDir, s)).length) return; // what is half built may be the last of it
        // Not what another Ducter here is building right now, nor for a save that went meanwhile.
        await alone(savedDir(dataDir), async () => {
          if (!(await isThere(dir)) || all !== (s.whole && (await isThere(join(dir, PUTTING))))) return;
          if (all) return void (await foldersBack(dir, paths, true));
          for (const p of paths) await sh(["chmod", "-R", "u+rwX", `${p}${BACK}`]), await rm(`${p}${BACK}`, { recursive: true, force: true });
        });
      });
    } catch {} // the next pass tries again
  }
}
/** Puts a task's copies that held work back where they were, before it goes on. A clean one it clones again itself. */
export async function restoreCopies(dataDir: string, task: string): Promise<CopiesBack> {
  const res: CopiesBack = { back: [], failed: [], clean: [] };
  for (const id of await names(savedDir(dataDir)))
    if (id.startsWith(`${task}-`)) {
      const g = await goneNote(join(savedDir(dataDir), id));
      if (g?.task === task) (res.over ??= []).push({ path: g.path, at: g.at }), await rm(join(savedDir(dataDir), id), { recursive: true, force: true });
    }
  await partsBack(dataDir, task);
  const seen = new Set<string>();
  for (const s of await savedCopies(dataDir, task)) {
    const id = s.id;
    const dir = join(savedDir(dataDir), id);
    const paths = [s.path, ...(s.with ?? []).map((w) => w.path)];
    const newest = !paths.some((p) => seen.has(p));
    for (const p of paths) seen.add(p);
    if (s.back) continue; // what became of it since is the task's own doing
    let bare = storeOf(dataDir, s);
    const held = savedHadWork(s);
    const begun = s.whole && (await isThere(join(dir, PUTTING)).catch(() => false)); // what stands there may be its own
    if (!newest || (!begun && (await each(paths, 1, (p) => stat(p).catch(() => undefined))).some(Boolean))) {
      // A newer one stands there.
      if (held) (res.earlier ??= []).push(s);
      await setBack(dir);
      continue;
    }
    // D1304: a clean one that had an ignored file of its own (an `.env`) has it in the save: it comes back with it.
    if (!held) {
      res.clean.push(s);
      await setBack(dir);
      continue;
    }
    const fails = async (bad: string[]) => {
      const aside = join(goingDir(dataDir), asideName(task, id));
      res.failed.push({ ...s, ...(bad.length ? { bad, ...((await isThere(aside).catch(() => false)) ? { aside } : {}) } : {}) });
    };
    const bad = await unreadable(dataDir, s, false).catch(() => ["its files"]);
    if (bad.length) {
      await fails(bad);
      continue;
    }
    if (s.whole) {
      const { done, not } = await foldersBack(dir, paths).catch(() => ({ done: false, not: [...paths.keys()] }));
      if (done) await setBack(dir);
      const bad = not.length ? await unreadable(dataDir, s).catch(() => ["its files"]) : []; // "its work is safe" is said only when it is
      if (not.includes(0)) await fails(bad);
      else res.back.push(s);
      for (const [n, w] of (s.with ?? []).entries()) not.includes(n + 1) ? res.failed.push({ ...s, branch: undefined, ...(bad.length ? { bad } : {}), ...w }) : res.back.push({ ...s, branch: undefined, ...w });
      continue;
    }
    const own = s.repo === "own" && (await ownPooled(dir)) ? await wholeOwn(dir).catch(() => null) : undefined;
    if (own === null) {
      await fails(["its history"]);
      continue;
    }
    if (own) bare = own.git;
    const tmp = `${s.path}${BACK}`;
    await rm(tmp, { recursive: true, force: true });
    await mkdir(dirname(tmp), { recursive: true });
    let ok = s.partial ? await partialBack(s, tmp, join(dir, "work.bundle")) : (await sh(["git", "init", "-q", tmp])).ok;
    // Its own settings first: how its files are written out is among them.
    if (ok && s.sums?.config) ok = await settingsBack(tmp, join(dir, "config"));
    if (ok && s.tip) {
      if (!s.partial) {
        ok = (await git(tmp, ["fetch", "-q", "--no-tags", "--update-shallow", "--update-head-ok", bare, `+refs/keep/${id}/heads/*:refs/heads/*`, `+refs/keep/${id}/HEAD:refs/ducter/head`], 15 * 60_000)).ok;
        if (ok && (await sh(["git", "--git-dir", bare, "rev-parse", "-q", "--verify", `refs/keep/${id}/stash`])).ok) ok = (await git(tmp, ["fetch", "-q", bare, `+refs/keep/${id}/stash:refs/ducter/stash`])).ok && (await stashBack(tmp, "refs/ducter/stash"));
      }
      if (ok && s.branch) ok = (await git(tmp, ["update-ref", `refs/heads/${s.branch}`, s.tip])).ok && (await git(tmp, ["symbolic-ref", "HEAD", `refs/heads/${s.branch}`])).ok && (await git(tmp, ["reset", "-q", "--hard"], 5 * 60_000)).ok;
      else if (ok) ok = (await git(tmp, ["checkout", "-q", "--detach", s.tip], 5 * 60_000)).ok;
    }
    if (ok && s.more) {
      const n = s.more;
      ok = (await git(tmp, ["fetch", "-q", "--no-tags", "--update-shallow", "--stdin", bare], 15 * 60_000, [...n.refs.map((r) => `+refs/keep/${id}/${r}:${r}`), ...n.left.map((x, i) => `+refs/keep/${id}/left/${i}:refs/ducter/left/${x.slice(0, 12)}`), ...(n.stashes.length ? [`+refs/keep/${id}/stashes/*:refs/ducter/stashes/*`] : []), ...(n.staged ? [`+refs/keep/${id}/staged:refs/ducter/staged`] : [])].map((l) => `${l}\n`).join(""))).ok;
      // A stash goes on top of the list: the oldest first, and the last one again after them.
      if (ok && n.stashes.length) {
        await git(tmp, ["stash", "clear"]);
        for (const [i, w] of n.stashes.entries()) ok &&= await stashBack(tmp, `refs/ducter/stashes/${i}`, w);
        if (ok && (await told(tmp, ["rev-parse", "-q", "--verify", "refs/ducter/stash"]))) ok = await stashBack(tmp, "refs/ducter/stash", n.last);
      }
    }
    await own?.done();
    if (ok && s.url && !s.partial && !s.sums?.config) ok = (await git(tmp, ["remote", "add", "origin", s.url])).ok;
    // First what was deleted: a new file may stand where one was.
    if (ok) for (const f of (await readFile(join(dir, "deleted.txt"), "utf8").catch(() => "")).split("\0")) if (f && within(resolve(tmp, f), tmp)) await rm(resolve(tmp, f), { force: true });
    if (ok && (await stat(join(dir, "changes.diff")).catch(() => undefined))) ok = (await git(tmp, ["apply", "--binary", "--whitespace=nowarn", join(dir, "changes.diff")], 5 * 60_000)).ok;
    if (ok && (await stat(join(dir, "files.tgz")).catch(() => undefined))) ok = (await sh(["tar", ...(await unpacks()), "-C", tmp, "-xzf", join(dir, "files.tgz")], { ms: 60 * 60_000 })).ok;
    if (ok && s.more?.staged) ok = (await git(tmp, ["read-tree", "refs/ducter/staged^{tree}"])).ok;
    // What the above only needed on the way.
    if (ok) for (const r of (await git(tmp, ["for-each-ref", "--format=%(refname)", "refs/ducter"])).out.split("\n")) if (r && !r.startsWith("refs/ducter/left/")) await git(tmp, ["update-ref", "-d", r]);
    const cut = ok && !s.partial && (await isShallow(tmp).catch(() => false));
    if (ok) ok = await rename(tmp, s.path).then(() => true, () => false);
    if (ok) {
      await setBack(dir);
      res.back.push(cut ? { ...s, cut } : s);
      continue;
    }
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    await fails(await unreadable(dataDir, s).catch(() => ["its commits"])); // "its work is safe" is said only when it is
  }
  return res;
}

/** Another Ducter here took too long with the saved work: the task hears where its work is, and its next message tries again. */
async function notNow(dataDir: string, task: string): Promise<CopiesBack> {
  const seen = new Set<string>();
  const its = (await savedCopies(dataDir, task)).filter((s) => !seen.has(s.path) && seen.add(s.path) && !s.back && savedHadWork(s));
  return { back: [], clean: [], failed: (await each(its.flatMap((s) => [s, ...(s.with ?? []).map((w) => ({ ...s, branch: undefined, ...w }))]), 4, async (s) => ((await isThere(s.path)) ? [] : [s]))).flat() };
}
const back = new Map<string, Promise<CopiesBack>>();
/** One at a time per task, of all Ducters here: two messages at once put a copy back once. Whoever comes second reads the saves when the first is through. */
export async function copiesBack(dataDir: string, task: string): Promise<CopiesBack | undefined> {
  if (!/^[A-Za-z0-9_-]+$/.test(task)) return undefined;
  const key = taskKey(dataDir, task);
  // A pass under way takes none of them from here on; one on its way out is waited for, and comes back.
  wanted.set(key, ++asks);
  await saysOn(savedDir(dataDir), task);
  await moving.get(key);
  if (!(await names(savedDir(dataDir)).catch(() => [] as string[])).some((n) => n.startsWith(`${task}-`) && !n.endsWith(".new"))) return undefined;
  const going = back.get(key) ?? readingPools(savedDir(dataDir), () => lockedIfAny(savedDir(dataDir), taskLock(task), () => restoreCopies(dataDir, task), { ms: lockWaits.back })).catch((e) => (e instanceof NoLock ? notNow(dataDir, task) : Promise.reject(e))).finally(() => back.delete(key));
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

/** Where a save's two halves are. */
const where = (c: SavedCopy) => c.whole ? `saved-work/${c.id} (the whole folder${c.sums?.["pool.json"] ? "; its history is in saved-work/pools" : ", in folder.tgz"})` : `saved-work/${c.id} (its uncommitted files${c.partial ? ", and its commits in work.bundle)" : `), its commits under refs/keep/${c.id}/ in saved-work/${c.repo === "own" ? `${c.id}/work.git` : (c.repo ?? "copies.git")}`}`;
/** What the task hears of it, before the words that woke it. */
export function copiesNote(r: CopiesBack): string | undefined {
  const lines = [
    ...r.back.map((c) => c.whole ? `- ${c.path}: put back as the folder it was, its repository with it${c.branch ? `, on ${c.branch}` : ""}; what a build or an install made is not there, so run it again.` : `- ${c.path}: put back as it was${c.branch ? ` on ${c.branch}` : ""}, with its commits and uncommitted files${c.more?.left.length ? ` (commits that were on no branch are under refs/ducter/left/)` : ""}; what a build or an install made is not there, so run it again, and its submodules are empty (git submodule update --init). Fetch before you compare with origin.${c.cut ? " Its history ends where the saved one did: git fetch --unshallow brings the rest." : ""}`),
    ...r.clean.map((c) => `- ${c.path}: removed, with nothing of its own beyond what was on ${[c.on ?? c.url ?? "its remote", ...(c.also ?? [])].join(" or ")}${c.branch ? ` (it was on ${c.branch}${c.tip ? ` at ${c.tip.slice(0, 12)}` : ""}${c.on ? `, which is on ${c.on}` : ""})` : ""}. Clone it again${c.on ? ` from ${c.on}` : ""} if you need it, with its submodules if it has any.${c.tip && !c.partial ? ` What isn't there any more is in this Ducter's data folder, ${where(c)}, for at least 30 days after it was saved (${c.at.slice(0, 10)}).` : ""}${c.settings ? ` Its own git settings and remotes are in this Ducter's data folder, saved-work/${c.id}/config, for at least 30 days after it was saved (${c.at.slice(0, 10)}).` : ""}`),
    ...r.failed.map((c) =>
      c.bad
        ? `- ${c.path}: couldn't be put back. Part of its save can't be read (${c.bad.join(", ")}); what is left of it is in this Ducter's data folder, ${where(c)}.${c.aside ? ` The copy itself, or what is left of it, still lies in ${c.aside}: take what you need from there.` : ""}`
        : `- ${c.path}: couldn't be put back. Its work is safe in this Ducter's data folder, ${where(c)}.`),
    ...(r.earlier ?? []).map((c) => `- ${c.path}: another copy stood there before the one there now. Its work is in this Ducter's data folder for at least 30 days after it was saved (${c.at.slice(0, 10)}): ${where(c)}.`),
    ...(r.over ?? []).map((c) => `- ${c.path}: tidied away on ${c.at.slice(0, 10)}. The work in it was kept for 30 days, nobody asked for it, and it is gone now.`),
  ];
  return lines.length ? `While you were idle, Ducter tidied working copies you made in your scratch folder:\n${lines.join("\n")}` : undefined;
}
