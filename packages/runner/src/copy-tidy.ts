// D1140: the working copies a task made for itself in its scratch folder (`<data>/scratch/<task>/…`:
// clones, and worktrees of them). Measured on haswell (2026-12-25): 225 of them, 156 GB, about 100 GB
// new a day, nearly all in tasks still going, so a task's end is the wrong clock. Each copy has its own:
//
//   - nothing in it is only there (clean, every commit on a remote): it goes a day after it was last touched;
//   - something is: that is saved first, and it goes after three days;
//   - a nearly full disk: after six hours, the longest untouched first, until there is room.
//
// D1303: what stays has an end. A repository inside a copy is saved as a copy of its own; files marked so that status hides
// their changes are read all the same; and what git can't read, or can't save, is saved as the folder it is, whole, after a
// week. What is still left (in use, one another leans on, more than can be saved, nothing may be removed there) is said with
// its reason and since when, tried again at growing waits, and after a week it comes before whoever can do something.
// Nothing is deleted that wasn't saved or isn't elsewhere.
//
// Saved work is one bare repository per computer (`<data>/saved-work/copies.git`, so ten copies of one
// project cost one) with refs/keep/<id>/…, and `<data>/saved-work/<id>/`: copy.json, changes.diff, deleted.txt, files.tgz, or whole.tgz.
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, rmdir, stat, statfs, utimes, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { remoteKey } from "@ducter/protocol/src/clones.ts";
import { GOING, goingName, rebuildable, scratchInHand } from "./scratch-tidy.ts";
import { book, dropOldPlans, NEW_SAVES_EXPIRE, planned, stays } from "./tidy-book.ts";
import type { TreesTidied } from "./tree-tidy.ts";

const HOUR = 3600_000;
export const COPY_CLEAN_MS = 24 * HOUR;
export const COPY_SAVED_MS = 72 * HOUR;
export const COPY_TIGHT_MS = 6 * HOUR;
/** Saved work is kept this long after its copy went. */
export const SAVED_KEEP_MS = 30 * 24 * HOUR;
/** More than this in files git doesn't have, and it is saved only after a week, as one kept whole is. */
const SAVE_MAX = 200 * 1024 * 1024;
/** D1303: a copy git can't save is kept as the folder it is, after a week (three days on a nearly full disk), up to this size. */
export const COPY_WHOLE_MS = 7 * 24 * HOUR;
const WHOLE_MAX = 2 * 1024 ** 3;
const WHOLE_ENTRIES = 400_000;
/** A lock this old belongs to a git that was stopped: nothing is written through it any more. */
const LOCK_OLD_MS = 24 * HOUR;
const DEPTH = 5;

export type CopyKeep = "in_use" | "depended_on" | "mid_operation" | "too_big" | "cant_tell" | "recent" | "not_saved" | "not_removed";
export interface CopyLook {
  task: string;
  path: string;
  idleMs: number;
  bytes: number;
  /** Commits on no remote, and files changed or untracked. */
  commits: number;
  files: number;
  keep?: CopyKeep;
  /** More exactly, for whoever can do something about it. */
  why?: string;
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
export interface CopiesTidied {
  looked: number;
  /** What went, or on a plan would go. */
  gone: CopyLook[];
  kept: Partial<Record<CopyKeep, number>>;
  bytes: number;
  /** D1248: the build trees Bazel keeps elsewhere for copies here (tree-tidy.ts); an older worker says none. */
  trees?: TreesTidied;
  /** This computer can't say what is in use, so nothing goes on it. */
  unknown?: true;
  /** D1303: what stayed for good before and goes at a later pass, when nothing about it changed: written down first. */
  planned?: CopyLook[];
  stays?: CopyStays[];
  /** What all the copies here take, and what was saved out of those that went. */
  copyBytes?: number;
  savedBytes?: number;
  /** Of it, what never goes until the author says so (NEW_SAVES_EXPIRE), and the oldest. Commits all copies share aren't in its size. */
  savedWaits?: { n: number; bytes: number; since: string };
  /** The scratch folder is a link to somewhere else: what is there may be the person's, so nothing goes. */
  link?: true;
}

type Ran = { ok: boolean; out: string; err: string };
export async function sh(cmd: string[], o: { ms?: number; input?: string; cwd?: string } = {}): Promise<Ran> {
  try {
    const p = Bun.spawn(cmd, { cwd: o.cwd, stdin: o.input === undefined ? "ignore" : new Blob([o.input]), stdout: "pipe", stderr: "pipe", env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", COPYFILE_DISABLE: "1", LC_ALL: "C" } });
    const timer = setTimeout(() => p.kill(), o.ms ?? 60_000);
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    clearTimeout(timer);
    return { ok: code === 0, out, err };
  } catch (e) {
    return { ok: false, out: "", err: String(e) };
  }
}
/** D1303: a copy a container wrote in as another user is read all the same; no watcher is started in it, and nothing is written in it. */
const git = (dir: string, args: string[], ms?: number, input?: string) => sh(["git", "-c", "safe.directory=*", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "-C", dir, ...args], { ms, input });

export async function each<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await f(items[k]!);
    }
  }));
  return out;
}

export const within = (p: string, dir: string) => p === dir || p.startsWith(dir + sep);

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
  const [st, link, stash, remotes, tip, of] = await Promise.all([
    git(at, ["status", "--porcelain", "-z", "--untracked-files=all"]),
    git(top, ["ls-files", "-s", "--", at]),
    git(at, ["rev-parse", "-q", "--verify", "refs/stash"]),
    git(at, ["remote", "-v"]),
    git(at, ["rev-parse", "-q", "--verify", "HEAD"]),
    git(top, ["ls-tree", "--full-name", "HEAD", "--", at]),
  ]);
  const named = /^160000 ([0-9a-f]{40,64}) /.exec(link.out)?.[1];
  const head = tip.out.trim();
  if (!st.ok || st.out || !named || stash.ok || !remotes.ok || !head) return false;
  // At another commit than the copy's own history names, where it stands is known only here (D1303): kept as a copy of its own.
  if (head !== named || named !== /^160000 commit ([0-9a-f]{40,64})\t/.exec(of.out)?.[1]) return false;
  const own = async (...revs: string[]) => {
    const n = await git(at, ["rev-list", "--count", ...revs]);
    return n.ok && n.out.trim() === "0";
  };
  if (!(await own("--branches", "--not", "--remotes", head))) return false;
  if (elsewhere(remotes.out) && (await own(head, "--not", "--remotes"))) return true;
  // By its own address, which is how it came here, whatever way the copy writes it (`../lib.git`).
  const mine = (await git(at, ["remote", "get-url", "origin"])).out.trim();
  if (mine && elsewhere(remotes.out) && (await gives(mine, named))) return true;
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
  /** Files git doesn't have, or hides: untracked, small ignored ones outside build folders (an `.env`), and marked ones that changed. */
  loose: string[];
  touched: number;
  /** D1303: repositories inside it, each saved as a copy of its own before this one goes. */
  inner: Facts[];
  /** Files marked so that status hides it, and gone. */
  missing: string[];
  /** Saved as the folder it is: why git can't do it, and every path in it that no build makes again. */
  whole?: { why: string; keep: CopyKeep; bytes: number; list: string[] };
  /** It stayed for good before D1303, or holds more than is saved at once: written down by one pass, gone with a later one. */
  fresh?: true;
  big?: true;
  /** Any other way it stayed for good before: a locked worktree, one too deep for the search, or a part of one that did. */
  late?: true;
}

/** A folder a tool makes again: never worth saving out of a copy. */
const MADE = /(^|\/)(node_modules|target|\.next|\.venv|venv|__pycache__|\.cache|\.turbo|\.gradle|\.pytest_cache|\.mypy_cache)(\/|$)/;

async function sameFile(a: string, b: string, size: number): Promise<boolean> {
  const s = await lstat(b).catch(() => undefined);
  if (!s?.isFile() || s.size !== size) return false;
  const [x, y] = await Promise.all([readFile(a), readFile(b)]).catch(() => [undefined, undefined]);
  return !!x && !!y && x.equals(y);
}

/** Everything in a folder that no build makes again, its size, and the newest write in it. Never through a link. `over`: more than is kept whole. */
async function measure(dir: string): Promise<{ bytes: number; list: string[]; last: number; over?: true; unread?: string }> {
  const r: Awaited<ReturnType<typeof measure>> = { bytes: 0, list: [], last: 0 };
  const walk = async (d: string, rel: string): Promise<void> => {
    let es;
    try {
      es = await readdir(d, { withFileTypes: true });
    } catch {
      r.unread ??= rel || ".";
      return;
    }
    for (const e of es) {
      if (r.over) return;
      const p = join(d, e.name);
      const at = rel ? `${rel}/${e.name}` : e.name;
      const s = await lstat(p).catch(() => undefined);
      if (!s || (!s.isFile() && !s.isDirectory() && !s.isSymbolicLink())) continue; // a socket or a pipe holds nothing
      if (s.isDirectory() && !/(^|\/)\.git(\/|$)/.test(at) && (await rebuildable(p, e.name))) continue;
      r.list.push(at);
      r.last = Math.max(r.last, s.mtimeMs);
      if (s.isFile()) r.bytes += s.size;
      if (r.bytes > WHOLE_MAX || r.list.length > WHOLE_ENTRIES) r.over = true;
      else if (s.isDirectory()) await walk(p, at);
    }
  };
  r.last = (await lstat(dir).catch(() => undefined))?.mtimeMs ?? 0;
  await walk(dir, "");
  return r;
}
/** The folders whose objects a repository borrows. */
const lenders = async (common: string) => (await readFile(join(common, "objects/info/alternates"), "utf8").catch(() => "")).split("\n").filter(Boolean).map((l) => resolve(common, "objects", l));
/**
 * D1303: what git can't read or save, kept as it is: only where all of its git data is in the folder itself, or is nowhere.
 * A worktree that still hangs on its repository has the rest of its state there.
 */
async function asWhole(base: Facts, keep: CopyKeep, why: string, now: number): Promise<Facts> {
  const stay = (w = why): Facts => ({ ...base, inner: [], loose: [], missing: [], keep, why: w });
  const at = join(base.path, ".git");
  const own = (await lstat(at).catch(() => undefined))?.isDirectory();
  if (!own && base.own) return stay();
  const common = own ? await realpath(at).catch(() => at) : "";
  if (common) for (const l of await lenders(common)) if (await stat(l).catch(() => undefined)) return stay(`${why}; it borrows the history of ${l}`);
  const m = await measure(base.path);
  if (m.unread) return stay(`${why}; ${m.unread} can't be read by Ducter's user`);
  if (m.over) return stay(`${why}; it is too big to be kept whole`);
  return { ...base, common, inner: [], loose: [], missing: [], touched: m.last, idleMs: now - m.last, fresh: true, whole: { why, keep, bytes: m.bytes, list: m.list } };
}

const firstLine = (t: string) => t.split("\n").find((l) => /^(fatal|error):/.test(l))?.replace(/^(fatal|error): /, "").slice(0, 200) ?? "";

/** `ms`: how long git may take for each of its answers here. */
async function look(task: string, copy: string, now: number, o: { ms?: number; size?: boolean; depth?: number } = {}): Promise<Facts> {
  const base: Facts = { task, path: copy, idleMs: 0, bytes: 0, commits: 0, files: 0, own: "", common: "", linked: false, loose: [], touched: 0, inner: [], missing: [] };
  const ask = (args: string[]) => git(copy, args, o.ms);
  const du = o.size === false ? undefined : sh(["du", "-sk", copy], { ms: 120_000 });
  const dirs = await gitDirs(copy);
  const [st, un, ig, flags, remotes] = dirs
    ? await Promise.all([
        ask(["status", "--porcelain", "-z", "--untracked-files=no", "--no-renames"]),
        ask(["ls-files", "-o", "--exclude-standard", "-z"]),
        ask(["ls-files", "-o", "-i", "--exclude-standard", "-z"]),
        ask(["ls-files", "-v", "-z"]),
        ask(["remote", "-v"]),
      ])
    : [];
  base.bytes = (Number((await du)?.out.split(/\s/)[0]) || 0) * 1024;
  if (!dirs) return asWhole(base, "cant_tell", firstLine((await ask(["rev-parse", "--git-dir"])).err) || "git can't read it", now);
  Object.assign(base, dirs, { linked: dirs.own !== dirs.common });
  const bad = [st, un, ig, flags, remotes].find((x) => !x!.ok);
  if (bad) return asWhole(base, "cant_tell", firstLine(bad.err) || "git gave no answer in time", now);
  const changed = st!.out.split("\0").filter(Boolean).map((l) => l.slice(3));
  const named = (out: string) => out.split("\0").filter(Boolean);
  let untracked = named(un!.out).filter((f) => !MADE.test(f));
  base.touched = await touchedAt(copy, dirs.own, [...changed, ...untracked].slice(0, 5000));
  base.idleMs = now - base.touched;
  // Halfway through a rebase, a merge or a bisect, or locked: its progress lives only there.
  for (const s of ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_LOG"]) if (await stat(join(dirs.own, s)).catch(() => undefined)) return asWhole(base, "mid_operation", `git is halfway through something (${s})`, now);
  const lock = await stat(join(dirs.own, "index.lock")).catch(() => undefined);
  if (lock && now - lock.mtimeMs < LOCK_OLD_MS) return { ...base, keep: "mid_operation", why: "git is at work in it" };
  if (lock) base.fresh = true;
  // Marked so that status hides its changes: each is compared with what git has of it.
  const sparse = (await ask(["config", "--bool", "core.sparseCheckout"])).out.trim() === "true";
  const marked = named(flags!.out).filter((l) => /^[a-z] /.test(l) || (!sparse && l.startsWith("S "))).map((l) => l.slice(2));
  if (marked.length) {
    base.fresh = true;
    const has = new Map(named((await ask(["ls-files", "-s", "-z"])).out).map((l) => [l.slice(l.indexOf("\t") + 1), l.split(" ")[1]!] as const));
    const files: string[] = [];
    for (const f of marked) {
      const s = await lstat(join(copy, f)).catch(() => undefined);
      if (!s) base.missing.push(f);
      else if (s.isFile() && !f.includes("\n")) files.push(f);
      else if (!s.isDirectory()) base.loose.push(f);
    }
    const sums = files.length ? await git(copy, ["hash-object", "--stdin-paths"], o.ms, files.join("\n")) : undefined;
    if (sums && !sums.ok) return asWhole(base, "cant_tell", firstLine(sums.err) || "git can't compare the files marked as unchanged", now);
    const now0 = sums?.out.trim().split("\n") ?? [];
    files.forEach((f, i) => now0[i] === has.get(f) || base.loose.push(f));
    base.files += base.loose.length + base.missing.length;
  }
  // The repositories inside: a submodule as the copy names it goes with it; any other is a copy of its own (D1303).
  const nested = [...named(un!.out), ...named(ig!.out)].filter((f) => f.endsWith("/") && !MADE.test(f)).map((f) => join(copy, f.slice(0, -1)));
  for (const at of new Set([...(await innerRepos(copy)), ...nested])) {
    if (base.inner.some((x) => within(at, x.path)) || (await plainSubmodule(copy, at, dirs.common))) continue;
    const x = (o.depth ?? 0) < 4 ? await look(task, at, now, { ...o, size: false, depth: (o.depth ?? 0) + 1 }) : undefined;
    const rel = relative(copy, at);
    if (!x || x.keep) return asWhole(base, x?.keep ?? "cant_tell", `${rel}, a repository inside it: ${x?.why ?? "too many inside each other"}`, now);
    base.inner.push(x);
    base.fresh = true;
    base.touched = Math.max(base.touched, x.touched);
  }
  base.idleMs = now - base.touched;
  const inInner = (f: string) => base.inner.some((x) => within(join(copy, f.replace(/\/$/, "")), x.path));
  untracked = untracked.filter((f) => !f.endsWith("/") && !inInner(f));
  const has = async (ref: string) => (await ask(["rev-parse", "-q", "--verify", ref])).ok;
  const born = await has("HEAD");
  const stash = !base.linked && (await has("refs/stash"));
  if (born) {
    const n = await ask(["rev-list", "--count", "HEAD", ...(base.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : []), ...(elsewhere(remotes!.out) ? ["--not", "--remotes"] : [])]);
    if (!n.ok) return asWhole(base, "cant_tell", firstLine(n.err) || "git can't read its history", now);
    base.commits = Number(n.out.trim());
  }
  // A linked worktree's branch stays in the repository it hangs on; only a commit on no branch is its own.
  if (base.linked && base.commits && (await ask(["symbolic-ref", "-q", "HEAD"])).ok) base.commits = 0;
  // Git LFS keeps a file's text beside the history, where no save of the history takes it along.
  if ((base.commits || changed.length || base.loose.length) && (await readdir(join(dirs.common, "lfs/objects")).catch(() => [])).length) return asWhole(base, "cant_tell", "it keeps big files with Git LFS, and has work of its own", now);
  let size = 0;
  const small: string[] = [];
  for (const f of named(ig!.out)) {
    if (MADE.test(f) || inInner(f)) continue;
    const s = await lstat(join(copy, f)).catch(() => undefined);
    // D1148: the same file, byte for byte, in the checkout it was copied from is kept there already.
    if (s?.isFile() && s.size <= 256 * 1024 && small.length < 200 && !(base.linked && (await sameFile(join(copy, f), join(dirname(dirs.common), f), s.size)))) small.push(f);
  }
  base.loose.push(...untracked);
  for (const f of base.loose) size += (await lstat(join(copy, f)).catch(() => undefined))?.size ?? 0;
  base.loose.push(...small);
  base.files += changed.length + untracked.length;
  if (size > WHOLE_MAX) return { ...base, keep: "too_big", why: `${(size / 1024 ** 3).toFixed(1)} GB of files git doesn't have` };
  return size > SAVE_MAX ? { ...base, big: true, fresh: true } : base;
}
/** The same copy, with nothing written in it meanwhile. */
const print = (c: Facts): string => [c.path, c.touched, c.commits, c.files, c.loose.length, c.missing.length, c.whole ? `${c.whole.bytes}/${c.whole.list.length}` : "", ...c.inner.map(print)].join("|");
/** Something in it is only there. */
const worth = (c: Pick<Facts, "whole" | "commits" | "files" | "inner">): boolean => !!c.whole || c.commits > 0 || c.files > 0 || c.inner.some(worth);

/** Which copies others lean on: a repository elsewhere borrows its objects, or a worktree elsewhere hangs on it. */
async function dependedOn(copies: Facts[], others: string[]): Promise<Map<string, Set<string>>> {
  const by = new Map<string, Set<string>>();
  const real = new Map<string, string>();
  for (const c of copies) real.set(c.path, await realpath(c.path).catch(() => c.path));
  const lean = (from: string, on: string) => {
    for (const c of copies) if (c.path !== from && within(on, real.get(c.path)!)) by.set(c.path, (by.get(c.path) ?? new Set()).add(from));
  };
  const all = (c: Facts): Facts[] => [c, ...c.inner.flatMap(all)];
  const commons = [...copies.flatMap((c) => all(c).filter((x) => x.common).map((x) => [c.path, x.common] as const)), ...(await each(others, 8, async (o) => [o, (await gitDirs(o))?.common ?? ""] as const))];
  for (const [path, common] of commons) {
    if (!common) continue;
    lean(path, common);
    for (const l of await lenders(common)) lean(path, await realpath(l).catch(() => l));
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

/** A clone made with --filter: git fetches the rest from its remote when it needs it. */
async function partialClone(dir: string): Promise<boolean> {
  return !!(await git(dir, ["config", "--get-regexp", "^remote\\..*\\.(promisor|partialclonefilter)$"])).out.trim();
}

/**
 * D1177: a partial clone can't be fetched whole out of: it never had it all. What its remote has now (asked, never
 * remembered: a merged branch is gone there) stays there; every commit after that goes into one bundle.
 * D1303: a branch there that has moved on no longer ends where this copy stands, so the remote's list names none of it
 * (and the copy stayed for good): the commits it stands on are then asked for one by one, by name.
 * Which of the two it was ("asked" is new since D1303) decides whether the save may expire.
 */
async function savePartial(c: Facts, revs: string[], to: string): Promise<false | "listed" | "asked"> {
  const url = (await git(c.path, ["remote", "get-url", "origin"])).out.trim();
  const listed = await git(c.path, ["ls-remote", "origin"], 2 * 60_000);
  const mine = await git(c.path, ["rev-list", ...revs, "--remotes=origin"], 2 * 60_000);
  if (!listed.ok || !mine.ok || !url) return false;
  const here = new Set(mine.out.split("\n").filter(Boolean));
  let how: "listed" | "asked" = "listed";
  let there = [...new Set(listed.out.split("\n").map((l) => l.split("\t")[0]!))].filter((x) => here.has(x));
  if (!there.length) {
    how = "asked";
    const stands = await git(c.path, ["rev-list", "--boundary", "--max-count=5000", ...revs, "--not", "--remotes=origin"], 2 * 60_000);
    if (!stands.ok) return false;
    const lines = stands.out.split("\n").filter(Boolean);
    const on = lines.filter((l) => l.startsWith("-")).map((l) => l.slice(1));
    // No commit of its own: it stands on its own tips.
    if (!lines.length) on.push(...(await git(c.path, ["rev-parse", ...revs.filter((x) => !x.startsWith("--")), ...(revs.includes("--branches") ? ["--branches"] : [])])).out.split("\n").filter(Boolean));
    there = [...new Set(on)];
    if (there.length > 20 || !(await each(there, 4, (x) => gives(url, x))).every(Boolean)) return false;
  }
  if (!there.length) return false;
  const not = there.map((x) => `^${x}`).join("\n");
  const n = await git(c.path, ["rev-list", "--count", ...revs, "--stdin"], 2 * 60_000, not);
  if (!n.ok) return false;
  if (Number(n.out.trim()) === 0) return how;
  const file = join(to, "work.bundle");
  return (await git(c.path, ["bundle", "create", "-q", file, ...revs, "--stdin"], 10 * 60_000, not)).ok && (await git(c.path, ["bundle", "verify", "-q", file], 5 * 60_000)).ok && how;
}

const savedJson = async (at: string) => {
  try {
    return JSON.parse(await readFile(join(at, "copy.json"), "utf8")) as SavedCopy & { back?: string };
  } catch {
    return undefined;
  }
};
/** Saves what is only in this copy, and checks it is there; each repository inside it first, as a copy of its own. False: nothing may go. */
async function save(dataDir: string, c: Facts, now: number, expire: boolean): Promise<boolean> {
  let late = !!(c.fresh || c.big || c.whole || c.late || (c.linked && (await stat(join(c.own, "locked")).catch(() => undefined))));
  for (const x of c.inner) if (!(await save(dataDir, { ...x, late: true }, now, expire))) return false;
  const dir = savedDir(dataDir);
  const bare = join(dir, "copies.git");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  // What was saved from this path before and never went back keeps its place for its month.
  const before = await savedJson(join(dir, savedId(c)));
  const id = before && hadWork(before) && (!before.back || (before.late && !expire)) ? `${savedId(c)}-${now.toString(36)}` : savedId(c);
  const at = join(dir, id);
  const tmp = `${at}.new`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { mode: 0o700 });
  const settle = async (j: object) => {
    await writeFile(join(tmp, "copy.json"), JSON.stringify({ task: c.task, path: c.path, at: new Date(now).toISOString(), commits: c.commits, files: c.files, ...(late && worth(c) ? { late: true } : {}), ...j }));
    await rm(at, { recursive: true, force: true });
    await rename(tmp, at);
    return true;
  };
  if (c.whole) {
    const disk = await statfs(dir).catch(() => undefined);
    if (!disk || disk.bavail * disk.bsize < c.whole.bytes + 1024 ** 3) return false;
    const file = join(tmp, "whole.tgz");
    const t = await sh(["tar", "-C", c.path, "--no-recursion", "--null", "-T", "-", "-czf", file], { ms: 15 * 60_000, input: c.whole.list.join("\0") });
    const l = t.ok ? await sh(["tar", "-tzf", file], { ms: 15 * 60_000 }) : t;
    return l.ok && l.out.split("\n").filter(Boolean).length >= c.whole.list.length ? settle({ whole: c.whole.why }) : false;
  }
  if (!(await stat(bare).catch(() => undefined)) && !(await sh(["git", "init", "-q", "--bare", bare])).ok) return false;
  const tip = (await git(c.path, ["rev-parse", "-q", "--verify", "HEAD"])).out.trim();
  const branch = (await git(c.path, ["symbolic-ref", "-q", "--short", "HEAD"])).out.trim();
  const url = (await git(c.path, ["remote", "get-url", "origin"])).out.trim();
  const stash = !!tip && !c.linked && (await git(c.path, ["rev-parse", "-q", "--verify", "refs/stash"])).ok;
  const partial = !!tip && (await partialClone(c.path));
  if (partial) {
    const how = await savePartial(c, ["HEAD", ...(c.linked ? [] : ["--branches"]), ...(stash ? ["refs/stash"] : [])], tmp);
    if (!how) return false;
    late ||= how === "asked";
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
  if (gone?.out || c.missing.length) await writeFile(join(tmp, "deleted.txt"), [...(gone?.out.split("\0") ?? []), ...c.missing].filter(Boolean).join("\0"));
  const diff = await git(c.path, ["diff", ...(tip ? ["HEAD", "--no-renames", "--diff-filter=d"] : ["--cached"]), "--binary", "--ignore-submodules=all", "--no-ext-diff", "--no-textconv", `--output=${join(tmp, "changes.diff")}`], 5 * 60_000);
  if (!diff.ok) return false;
  if (!((await stat(join(tmp, "changes.diff")).catch(() => undefined))?.size)) await rm(join(tmp, "changes.diff"), { force: true });
  if (c.loose.length) {
    const t = await sh(["tar", "-C", c.path, "--null", "-T", "-", "-czf", join(tmp, "files.tgz")], { ms: 5 * 60_000, input: c.loose.join("\0") });
    if (!t.ok || !(await sh(["tar", "-tzf", join(tmp, "files.tgz")], { ms: 5 * 60_000 })).ok) return false;
  }
  const heads = partial && !c.linked ? Object.fromEntries((await git(c.path, ["for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads"])).out.split("\n").filter(Boolean).map((l) => l.split(" ") as [string, string])) : undefined;
  return settle({ ...(partial ? { partial, heads, ...(stash ? { stash: (await git(c.path, ["rev-parse", "refs/stash"])).out.trim() } : {}) } : {}), ...(url ? { url: url.replace(/^(https?:\/\/)[^/@]*@/, "$1") } : {}), ...(branch ? { branch } : {}), ...(tip ? { tip } : {}), ...(c.inner.some(worth) ? { holds: true } : {}) });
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
  // A worktree's record in the repository it hung on goes too, one somebody locked as well (-f twice).
  for (const x of [c, ...c.inner]) if (x.linked && (await stat(x.common).catch(() => undefined)) && !(await lstat(x.path).catch(() => undefined))) await sh(["git", "-c", "safe.directory=*", "--git-dir", x.common, "worktree", "remove", "-f", "-f", x.path], { ms: 60_000 });
  return true;
}
/** Removes a folder whole, a read-only one too. Never follows a link. */
export async function removeTree(path: string): Promise<boolean> {
  const loosen = async (d: string): Promise<void> => {
    await chmod(d, 0o755).catch(() => {});
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) await loosen(join(d, e.name));
  };
  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    await loosen(path); // Bazel leaves its trees read-only
    await rm(path, { recursive: true, force: true }).catch(() => {});
  }
  return !(await stat(path).catch(() => undefined));
}

/** Saved work past its month goes, except of the kinds new in D1303 until `expire` (NEW_SAVES_EXPIRE); the shared repository then sheds what nothing names. */
async function sweepSaved(dataDir: string, now: number, expire: boolean) {
  const dir = savedDir(dataDir);
  let went = 0;
  for (const id of await readdir(dir).catch(() => [] as string[])) {
    // A save that didn't finish: its copy is still there.
    if (id.endsWith(".new")) await rm(join(dir, id), { recursive: true, force: true });
    const j = JSON.parse(await readFile(join(dir, id, "copy.json"), "utf8").catch(() => "null")) as { at?: string; late?: true } | null;
    if (j?.late && !expire) continue;
    if (!j?.at || now - Date.parse(j.at) < SAVED_KEEP_MS) continue;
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
  /** Tests: how long git may take for an answer. */
  ms?: number;
  /** Tests: NEW_SAVES_EXPIRE the other way. */
  expire?: boolean;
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
export function waitsFor(c: Pick<Facts, "whole" | "big" | "commits" | "files" | "inner">, tight: boolean): number {
  if (c.whole || c.big) return tight ? COPY_SAVED_MS : COPY_WHOLE_MS;
  return tight ? COPY_TIGHT_MS : worth(c) ? COPY_SAVED_MS : COPY_CLEAN_MS;
}
const stayKey = (path: string) => `copy:${path}`;

/** One pass over every task's copies on this computer. */
export async function tidyCopies(dataDir: string, o: TidyCopiesOpts = {}): Promise<CopiesTidied> {
  const now = o.now ?? Date.now();
  const began = asks;
  const expire = o.expire ?? NEW_SAVES_EXPIRE;
  if (!o.plan) await sweepSaved(dataDir, now, expire).catch(() => {});
  const root = join(dataDir, "scratch");
  const usedNow = o.used ?? usedPaths;
  const busy = new Set(o.busy ?? []);
  const res: CopiesTidied = { looked: 0, gone: [], kept: {}, bytes: 0 };
  const left = await leftOvers(root, now);
  const found: { task: string; path: string; deep?: true }[] = [];
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && /^[A-Za-z0-9_-]+$/.test(e.name)) for (const p of await findCopies(join(root, e.name))) found.push({ task: e.name, path: p });
  if (!found.length && !left.length) return o.plan ? res : Object.assign(res, await savedSizes(dataDir, expire));
  await alsoHanging(root, found);
  const used = await usedNow();
  if (!used) return { ...res, looked: found.length, unknown: true };
  const was = await book(dataDir, (b) => (dropOldPlans(b, now), { ...b.stays }));
  // One git gave no answer for is asked again with more time: a large repository on a busy disk.
  const copies = await each(found, 6, (f) => look(f.task, f.path, now, { ms: (o.ms ?? 60_000) * ((was[stayKey(f.path)]?.tries ?? 0) > 1 ? 5 : 1) }));
  const deep = new Set(found.filter((f) => f.deep).map((f) => f.path));
  const others = (await each(o.others ?? [], 2, (d) => findCopies(d))).flat();
  const leans = await dependedOn(copies, others);
  const reals = new Map(await Promise.all(copies.map(async (c) => [c.path, await realpath(c.path).catch(() => c.path)] as const)));
  const holds = (c: Facts, paths: string[]) => busy.has(c.task) || scratchInHand(dataDir, c.task) || paths.some((u) => within(u, reals.get(c.path)!) || within(u, c.path));
  for (const c of copies) {
    res.looked++;
    if (!c.keep && holds(c, used)) (c.keep = "in_use"), (c.why = busy.has(c.task) ? "its task is at work" : "a program or a container is using it");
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
      if (c.idleMs < waitsFor(c, false) && !(res.bytes < (o.need ?? 0) && c.idleMs >= waitsFor(c, true))) {
        // One that will be kept whole stays for its reason until then.
        (c.keep = c.whole?.keep ?? (c.big ? "too_big" : "recent")), (c.why = c.whole?.why);
        continue;
      }
      const on = [...(leans.get(c.path) ?? [])].find((p) => !wentWith(p));
      if (on) {
        (c.keep = "depended_on"), (c.why = `${on} hangs on it`);
        continue;
      }
      delete c.keep;
      if (!o.plan) {
        const stay = was[stayKey(c.path)];
        if (stay?.next && stay.next > now && (stay.keep === "not_saved" || stay.keep === "not_removed")) {
          (c.keep = stay.keep), (c.why = WHY_NOT[stay.keep]), tried.add(c.path);
          continue;
        }
        if (c.fresh && !(await book(dataDir, (b) => planned(b, stayKey(c.path), print(c), now)))) {
          ahead.add(c.path);
          continue;
        }
        // Looking and saving take time: it is read again before, and once more right before it goes.
        let it = await look(c.task, c.path, now, { size: false });
        if (deep.has(c.path)) it.late = true;
        if (it.keep || it.touched > c.touched) {
          (c.keep = it.keep ?? "recent"), (c.why = it.why), tried.add(c.path);
          continue;
        }
        let saved = await save(dataDir, it, now, expire).catch(() => false);
        if (!saved && !it.whole) {
          // D1303: what git can't save goes whole, by that one's longer wait.
          const w = await asWhole(it, "not_saved", "git couldn't save its work", now);
          const due = w.whole && w.idleMs >= waitsFor(w, res.bytes < (o.need ?? 0));
          if (due && !(await book(dataDir, (b) => planned(b, stayKey(c.path), print(w), now)))) {
            ahead.add(c.path);
            continue;
          }
          if (due) (it = w), (saved = await save(dataDir, w, now, expire).catch(() => false));
          else c.why = w.why;
        }
        tried.add(c.path);
        if (!saved) {
          (c.keep = "not_saved"), (c.why ??= WHY_NOT.not_saved);
          continue;
        }
        const inUse = await usedNow();
        const again = it.whole ? await asWhole({ ...it, whole: undefined }, it.whole.keep, it.whole.why, now) : await look(c.task, c.path, now, { size: false });
        if (!inUse || print(again) !== print(it) || holds(c, inUse) || wentOn(dataDir, c.task, began)) {
          (c.keep = "in_use"), (c.why = "something used it just now");
          continue;
        }
        const going = remove(dataDir, it);
        const key = taskKey(dataDir, c.task);
        moving.set(key, going);
        const went = await going;
        if (moving.get(key) === going) moving.delete(key);
        if (!went) {
          (c.keep = "not_removed"), (c.why = WHY_NOT.not_removed);
          continue;
        }
      }
      gone.add(c.path);
      more = true;
      res.bytes += c.bytes;
    }
  }
  const brief = (c: Facts): CopyLook => ({ task: c.task, path: c.path, idleMs: c.idleMs, bytes: c.bytes, commits: c.commits, files: c.files + c.inner.filter(worth).length, ...(c.whole ? { why: `kept whole: ${c.whole.why}` } : {}) });
  for (const c of copies) {
    res.copyBytes = (res.copyBytes ?? 0) + (gone.has(c.path) ? 0 : c.bytes);
    if (gone.has(c.path)) res.gone.push(brief(c));
    else if (ahead.has(c.path)) (res.planned ??= []).push(brief(c));
    else if (c.keep) res.kept[c.keep] = (res.kept[c.keep] ?? 0) + 1;
  }
  if (o.plan) return res;
  const staying = copies.filter((c) => c.keep && c.keep !== "recent" && !gone.has(c.path) && !ahead.has(c.path));
  Object.assign(res, await savedSizes(dataDir, expire));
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

/** What saved work takes, and of it what waits. */
async function savedSizes(dataDir: string, expire: boolean): Promise<Pick<CopiesTidied, "savedBytes" | "savedWaits">> {
  const dir = savedDir(dataDir);
  const ids = await readdir(dir).catch(() => [] as string[]);
  if (!ids.length) return {};
  const du = await sh(["du", "-sk", dir], { ms: 60_000 });
  const waits = { n: 0, bytes: 0, since: "" };
  for (const id of expire ? [] : ids) {
    const j = await savedJson(join(dir, id));
    if (!j?.late) continue;
    waits.n++;
    if (!waits.since || j.at < waits.since) waits.since = j.at;
    for (const f of await readdir(join(dir, id)).catch(() => [] as string[])) waits.bytes += (await lstat(join(dir, id, f)).catch(() => undefined))?.size ?? 0;
  }
  return { ...(du.ok ? { savedBytes: (Number(du.out.split(/\s/)[0]) || 0) * 1024 } : {}), ...(waits.n ? { savedWaits: waits } : {}) };
}

/** A worktree lying deeper in scratch than the search goes, as the repository it hangs on names it: it is a copy like any other. */
async function alsoHanging(root: string, found: { task: string; path: string; deep?: true }[]) {
  const real = await realpath(root).catch(() => root);
  for (const f of [...found])
    for (const w of await readdir(join(f.path, ".git/worktrees")).catch(() => [] as string[])) {
      const at = dirname((await readFile(join(f.path, ".git/worktrees", w, "gitdir"), "utf8").catch(() => "")).trim());
      if (!isAbsolute(at) || at === real || !within(at, real) || !(await stat(join(at, ".git")).catch(() => undefined))) continue;
      const path = join(root, relative(real, at));
      const task = relative(real, at).split(sep)[0]!;
      if (/^[A-Za-z0-9_-]+$/.test(task) && !found.some((x) => within(path, x.path))) found.push({ task, path, deep: true });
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
  /** D1303: kept as the folder it was, and why; a repository inside it held work; when it was put back; its folder in saved-work. */
  whole?: string;
  holds?: boolean;
  back?: string;
  id?: string;
  /** Of a kind of copy that stayed for good before D1303: kept past its 30 days while NEW_SAVES_EXPIRE is off. */
  late?: true;
}
const hadWork = (s: SavedCopy) => !!(s.commits || s.files || s.whole || s.holds);
/** What was saved out of a task's copies here. */
export async function savedCopies(dataDir: string, task: string): Promise<SavedCopy[]> {
  const out: SavedCopy[] = [];
  for (const id of await readdir(savedDir(dataDir)).catch(() => [] as string[])) {
    if (!id.startsWith(`${task}-`)) continue;
    const j = await savedJson(join(savedDir(dataDir), id));
    if (j?.task === task) out.push({ ...j, id });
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
  // The newest of each path, a copy before what was inside it.
  const all = (await savedCopies(dataDir, task)).sort((a, b) => b.at.localeCompare(a.at));
  for (const s of all.filter((x, i) => all.findIndex((y) => y.path === x.path) === i).sort((a, b) => a.path.length - b.path.length)) {
    // An empty folder is where its copy's history names a submodule.
    if ((await stat(s.path).catch(() => undefined)) && !(await rmdir(s.path).then(() => true, () => false))) continue; // made again since
    if (!hadWork(s)) {
      res.clean.push(s);
      continue;
    }
    if (res.failed.some((f) => within(s.path, f.path))) {
      res.failed.push(s);
      continue;
    }
    const id = s.id ?? savedId(s);
    const dir = join(savedDir(dataDir), id);
    const tmp = `${s.path}.ducter-back`;
    await rm(tmp, { recursive: true, force: true });
    await mkdir(dirname(tmp), { recursive: true });
    if (s.whole) {
      const ok = (await mkdir(tmp).then(() => true, () => false)) && (await sh(["tar", "-C", tmp, "-xzf", join(dir, "whole.tgz")], { ms: 15 * 60_000 })).ok && (await rename(tmp, s.path).then(() => true, () => false));
      if (!ok) await rm(tmp, { recursive: true, force: true }).catch(() => {});
      else await writeFile(join(dir, "copy.json"), JSON.stringify({ ...s, back: new Date().toISOString() })).catch(() => {});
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
    else await writeFile(join(dir, "copy.json"), JSON.stringify({ ...s, back: new Date().toISOString() })).catch(() => {});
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

/** What the task hears of it, before the words that woke it. */
export function copiesNote(r: CopiesBack): string | undefined {
  const lines = [
    ...r.back.map((c) => `- ${c.path}: put back as it was${c.whole ? ", the whole folder, without what a build makes again" : c.branch ? ` on ${c.branch}` : ""}${c.whole ? "" : ", with its commits and uncommitted files"}; what a build or an install made is not there, so run it again, and its submodules are empty (git submodule update --init). Fetch before you compare with origin.`),
    ...r.clean.map((c) => `- ${c.path}: removed, with nothing in it that isn't on ${c.url ?? "its remote"}${c.branch ? ` (it was on ${c.branch}${c.tip ? ` at ${c.tip.slice(0, 12)}` : ""})` : ""}. Clone it again there if you need it, with its submodules if it has any.`),
    ...r.failed.map((c) => `- ${c.path}: couldn't be put back. Its work is safe in this Ducter's data folder, saved-work/${c.id ?? savedId(c)} (${c.whole ? "the folder in whole.tgz" : "its uncommitted files"}${c.partial ? ", and its commits in work.bundle" : ""})${c.partial || c.whole ? "" : ", its commits under refs/keep/ in saved-work/copies.git"}.`),
  ];
  return lines.length ? `While you were idle, Ducter tidied working copies you made in your scratch folder:\n${lines.join("\n")}` : undefined;
}
