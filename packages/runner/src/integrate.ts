// Integrating a task's branch outside its worktree: merge into the base branch in the user's
// checkout (local, reversible with git) and open a draft PR (push + gh: an outside effect).
// Never forces anything; every no a person can meet is a code with its facts and ways on
// (protocol refusals.ts, D1159), its English sentence made from them.
import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import type { BranchChanges, CopyFacts, Place } from "@ducter/protocol";
import { inImage } from "@ducter/protocol/src/image.ts";
import { loginWhy } from "@ducter/protocol/src/git-login.ts";
import { refuse, type Refusal, type RefusalWay } from "@ducter/protocol/src/refusals.ts";
import { isInside } from "@ducter/protocol/src/os-env.ts";
import { worktreesRootOf } from "@ducter/protocol/src/ducter-folder.ts";
import { forkPoint } from "./fork-point.ts";
import { ghWithin as run, gitWithin, homeLimit, TooLong, type Limit } from "./long-git.ts";
import { addressOf, nameOf, sendBranch, type Sent } from "./one-push.ts";
import { expandHome, git } from "./places.ts";
import { keepLines } from "./only-here.ts";
import { mountsIn } from "./remove-tree.ts";

// Kept where callers have always found it (integrate's own stats and branchChanges); the one
// implementation lives in fork-point.ts, beside the workbench and the Mac's diff.
export { forkPoint } from "./fork-point.ts";

export interface ActionResult {
  ok: boolean;
  message: string;
  /** D1159: the no as a code, its facts and its ways on; `message` is its English. */
  refusal?: Refusal;
  ref?: string; // merge commit or PR URL
  /** A push: the commit the remote holds for the branch now, read back from it (ls-remote), never assumed. */
  sha?: string;
  /** D1277: a push: the repository it went to (owner/repo on GitHub, else host/path). */
  to?: string;
  /** D1277: it would have gone to another repository, or it can't be told to which: nothing was pushed. */
  elsewhere?: true;
  /**
   * #371: a push for a move that didn't go: what the computer holding the branch said of it, so the
   * move can tell whether origin already has all of it. head: the branch's commit there;
   * uncommitted: its working copy has changes no commit holds.
   */
  branch?: { head?: string; uncommitted?: boolean };
  /** D807: a push for a move: the origin the computer it leaves has, so the place it goes to is checked against it. */
  origin?: string;
}

type RepoPlace = Extract<Place, { kind: "repo" }>;

/** A ref name the model wrote must not read as an option to git or gh (`--receive-pack=…`). */
const asOption = (s: string | undefined) => s != null && s.trimStart().startsWith("-");

function repoOf(place: Place): RepoPlace | undefined {
  if (place.kind !== "repo" || !place.branch || !place.worktree) return undefined;
  return asOption(place.branch) || asOption(place.baseBranch) ? undefined : place;
}

/** Files git lists (tab-indented) under a "would be overwritten" error. */
function listedFiles(out: string, after: RegExp): string[] {
  const lines = out.split("\n");
  const i = lines.findIndex((l) => after.test(l));
  const rest = i < 0 ? [] : lines.slice(i + 1);
  const end = rest.findIndex((l) => !/^\s+\S/.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).map((l) => l.trim());
}

const AGAIN = (action: "merge" | "open_pr", how?: RefusalWay["how"]): RefusalWay => ({ do: "act", action, ...(how ? { how } : {}) });
const SEE: RefusalWay = { do: "changes" };
const ASK: RefusalWay = { do: "ask" };

/** The line of git's or gh's output that says why, at most a sentence. */
function whyLine(out: string): string {
  const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
  const l = lines.find((x) => /^(remote: )?(error|fatal):/i.test(x)) ?? lines.find((x) => /rejected|denied/i.test(x)) ?? lines[0] ?? "";
  return l.replace(/^(remote:\s*)?((error|fatal):\s*)?/i, "").slice(0, 200);
}

/** Why git merge said no, before or after it started. */
export function mergeRefusal(out: string, branch: string, base: string, started: boolean): ReturnType<typeof refuse> {
  const untracked = listedFiles(out, /untracked working tree files would be overwritten/i);
  if (untracked.length) return refuse("untracked_in_way", { branch, base, files: untracked }, [AGAIN("merge")]);
  if (/local changes to the following files would be overwritten/i.test(out)) {
    const files = listedFiles(out, /local changes to the following files would be overwritten/i);
    return files.length ? refuse("checkout_dirty", { base, files }, [AGAIN("merge")]) : refuse("checkout_dirty_any", { base }, [AGAIN("merge")]);
  }
  if (started || /CONFLICT|Automatic merge failed/.test(out)) return refuse("conflict_any", { branch, base }, [ASK, SEE]);
  return refuse("failed", { said: whyLine(out) }, [AGAIN("merge")]);
}

/** What the task branch holds that its base doesn't: commits ahead and uncommitted work in its
 *  worktree. Cheap (two git calls); undefined when it can't tell (no base, no worktree). */
export async function branchChanges(place: Place): Promise<BranchChanges | undefined> {
  const p = repoOf(place);
  if (!p || !p.baseBranch) return undefined;
  const fork = await forkPoint(p.worktree!, p.baseBranch);
  const [ahead, status] = await Promise.all([
    git(p.worktree!, ["rev-list", "--count", fork ? `${fork}..${p.branch}` : `${p.baseBranch}..${p.branch}`]),
    git(p.worktree!, ["status", "--porcelain"]),
  ]);
  if (!ahead.ok || !status.ok) return undefined;
  const commits = Number(ahead.out);
  if (!Number.isFinite(commits)) return undefined;
  const uncommitted = status.out.length > 0;
  const stuck = commits || uncommitted ? await stuckOf(p, uncommitted) : undefined;
  return { commits, uncommitted, ...(await diffStat(p.worktree!, p.baseBranch, fork)), ...(stuck ? { stuck } : {}) };
}

/** D1285: why a merge would be refused as things stand, read without touching anything. What passes
 *  by itself (another git at work) isn't said, nor a conflict with the base while there is work not
 *  committed, which may be what settles it. */
async function stuckOf(p: RepoPlace, uncommitted: boolean): Promise<Refusal | undefined> {
  const no = (await copyStands(p))?.refusal;
  if (no) return no.code === "index_locked" || no.code === "checkout_gone" ? undefined : no;
  if (uncommitted) return undefined;
  const plan = await mergeAhead(p.repoPath, `refs/heads/${p.baseBranch}`, `refs/heads/${p.branch}`);
  if (!plan || !("conflicts" in plan)) return undefined;
  const at = { branch: p.branch!, base: p.baseBranch! };
  return (plan.conflicts.length ? refuse("conflict", { ...at, files: plan.conflicts }, [ASK, SEE]) : refuse("conflict_any", at, [ASK, SEE])).refusal;
}

/** D128: files, lines added and removed since the branch left its base, committed or not
 *  (tracked files; a new file counts once it is added). Two more git calls; {} on failure. */
export async function diffStat(worktree: string, base: string, fork?: string): Promise<{ files?: number; adds?: number; dels?: number }> {
  const from = fork ?? (await forkPoint(worktree, base));
  if (!from) return {};
  const d = await git(worktree, ["diff", "--shortstat", from]);
  return d.ok ? parseShortstat(d.out) : {};
}

/** " 3 files changed, 42 insertions(+), 7 deletions(-)" → { files: 3, adds: 42, dels: 7 }; "" → zeros. */
export function parseShortstat(out: string): { files: number; adds: number; dels: number } {
  const n = (re: RegExp) => Number(out.match(re)?.[1] ?? 0);
  return { files: n(/(\d+) files? changed/), adds: n(/(\d+) insertions?\(\+\)/), dels: n(/(\d+) deletions?\(-\)/) };
}

/** A new file whose name says it holds a key: never committed without the person's word. */
export function keyFile(path: string): boolean {
  const parts = path.toLowerCase().split("/");
  const n = parts.at(-1)!;
  if (/\.(example|sample|template|dist|pub)$/.test(n)) return false;
  // The folders tools keep a sign-in in: ~/.aws/credentials, .docker/config.json, .kube/config, .ssh/*.
  if (/^\.(aws|azure|gcloud|ssh|gnupg)$/.test(parts.at(-2) ?? "") || (parts.at(-2) === ".docker" && n === "config.json") || (parts.at(-2) === ".kube" && n === "config")) return true;
  return /^\.env(\..+)?$/.test(n) || /^\.(envrc|dev\.vars(\..+)?|npmrc|netrc|pypirc|git-credentials|pgpass|htpasswd)$/.test(n) || /^id_(rsa|dsa|ecdsa|ed25519)/.test(n) || /\.(pem|key|p12|p8|pfx|jks|keystore|kdbx|ppk|tfvars|tfvars\.json|tfstate)$/.test(n) || /^(credentials|secrets?|service[-_]?account.*)(\.(json|ya?ml|toml|env|ini))?$/.test(n);
}

/** GitHub takes no file over this (100 MiB). */
const FILE_MAX = 100 * 1024 * 1024;

/** The person as GitHub knows them, for a commit on a computer whose git was never told a name. */
async function ghIdentity(gh: string, cwd: string, limit: Limit): Promise<string[]> {
  const r = await run([gh, "api", "user", "--jq", '[.name // .login, .login, (.id|tostring)] | @tsv'], cwd, limit);
  const [name, login, id] = r.out.split("\t");
  return r.ok && name && login && id ? ["-c", `user.name=${name}`, "-c", `user.email=${id}+${login}@users.noreply.github.com`] : [];
}

/**
 * git's own index of this checkout, kept to be put back; undefined when it couldn't be. `killed`: the
 * git Ducter had running there was, and may have left its lock.
 */
async function keepIndex(wt: string): Promise<((killed?: boolean) => void) | undefined> {
  const at = await git(wt, ["rev-parse", "--path-format=absolute", "--git-path", "index"]);
  if (!at.ok) return undefined;
  try {
    const was = existsSync(at.out) ? readFileSync(at.out) : undefined;
    return (killed) => {
      if (killed) rmSync(`${at.out}.lock`, { force: true });
      if (!was) return rmSync(at.out, { force: true });
      // As git itself does it: its lock taken, written, and moved into place whole.
      writeFileSync(`${at.out}.lock`, was, { flag: "wx" });
      renameSync(`${at.out}.lock`, at.out);
    };
  } catch {
    return undefined;
  }
}

/**
 * Whether the task's copy stands as a merge or a PR takes it: on the task's own branch, with no
 * conflict left in a file and no git at work there. Undefined: it does.
 */
async function copyStands(p: RepoPlace): Promise<ReturnType<typeof refuse> | undefined> {
  const wt = p.worktree!;
  const g = await copyGuards(wt, p.branch!);
  if (g.locked) return refuse("index_locked", { path: wt }, [ASK]);
  if (g.unread) return refuse("checkout_gone", { path: wt });
  // What is in conflict first: it says which files, whatever left them so (a stash applied leaves no merge behind).
  const left = [...new Set((await git(wt, ["ls-files", "-z", "-u"])).out.split("\0").filter(Boolean).map((l) => l.slice(l.indexOf("\t") + 1)))];
  if (left.length) return refuse("unmerged", { files: left }, [ASK, SEE]);
  if (g.busy) return refuse("git_busy", undefined, [ASK]);
  if (g.otherBranch) return refuse("other_branch", { branch: p.branch!, on: g.otherBranch }, [ASK]);
  if (g.detached) return refuse("detached", { branch: p.branch! }, [ASK]);
  return undefined;
}

/**
 * D1159: what the task left uncommitted on its branch, new files too, committed with the
 * repository's own hooks: one way for Open draft PR and for Merge. Everything is staged first and
 * what is staged is what is judged, so a file the task staged itself is read like any other: new
 * files that look like keys (`without`: they stay out), files GitHub doesn't take, a repository
 * inside this one. Refused, the index is put back as it was found. Undefined: committed, or nothing to.
 */
async function commitRest(p: RepoPlace, o: CommitOptions): Promise<ReturnType<typeof refuse> | undefined> {
  const wt = p.worktree!;
  const st = await git(wt, ["status", "--porcelain", "--untracked-files=all"]);
  if (!st.ok) return refuse("failed", { said: whyLine(st.err) });
  if (!st.out) return undefined;
  const back = await keepIndex(wt);
  if (!back) return refuse("commit_failed", { said: "git's index couldn't be read" }, [ASK]);
  const was = await git(wt, ["rev-parse", "HEAD"]);
  let killed = false;
  const no = await commitStaged(p, o).catch(async (err: Error) => {
    if (!(err instanceof TooLong)) return refuse("commit_failed", { said: whyLine(err.message) }, [ASK]);
    killed = err.killed;
    // Stopped in a hook that runs once the commit is made: it is made.
    if (was.ok && (await git(wt, ["rev-parse", "--verify", "--quiet", "HEAD^"])).out === was.out) return "committed" as const;
    return refuse("commit_too_long", undefined, [ASK, AGAIN(o.action)]);
  });
  if (no === "committed") return undefined;
  try {
    back(killed);
  } catch (err) {
    console.warn(`[integrate] ${wt}: the index wasn't put back: ${(err as Error).message}`);
  }
  return no === "nothing" ? undefined : no;
}

interface CommitOptions { title: string; action: "merge" | "open_pr"; without?: boolean; gh?: string; limit: Limit }

/** git's own words when a commit couldn't be signed, however it was made; undefined: that wasn't it. */
async function unsigned(at: string, out: string): Promise<string | undefined> {
  const signs = async () => (await git(at, ["config", "--bool", "commit.gpgsign"])).out === "true";
  if (!/failed to sign|couldn't sign|signing ?key|ssh-keygen/i.test(out) && !(/failed to write (the )?commit object/i.test(out) && !/no space|permission/i.test(out) && (await signs()))) return undefined;
  return whyLine(out).replace(/[\s:.]+$/, "") || "gpg";
}

async function commitStaged(p: RepoPlace, o: CommitOptions): Promise<ReturnType<typeof refuse> | "committed" | "nothing"> {
  const wt = p.worktree!;
  // A folder git lists whole is a repository of its own (one with no commit fails the add itself).
  const inner = (await git(wt, ["ls-files", "-z", "--others", "--exclude-standard"])).out.split("\0").filter((f) => f.endsWith("/")).map((f) => f.slice(0, -1));
  const nested = (files: string[]) => refuse("nested_repo", { files }, [ASK, SEE]);
  if (inner.length) return nested(inner);
  const add = await gitWithin(wt, ["add", "-A"], o.limit);
  if (!add.ok) return refuse("commit_failed", { said: whyLine(add.err) }, [ASK]);
  const raw = await git(wt, ["diff", "--cached", "--raw", "-z", "--no-renames", "--no-abbrev", "--no-ext-diff"]);
  if (!raw.ok) return refuse("commit_failed", { said: whyLine(raw.err) }, [ASK]);
  const f = raw.out.split("\0");
  const staged: { was: string; mode: string; sha: string; path: string }[] = [];
  for (let i = 0; i + 1 < f.length; i += 2) {
    const [was, mode, , sha] = f[i]!.replace(/^:/, "").split(" ");
    staged.push({ was: was!, mode: mode!, sha: sha!, path: f[i + 1]! });
  }
  const made = staged.filter((x) => x.was === "000000");
  const modules = made.some((x) => x.mode === "160000") ? (await git(wt, ["config", "--blob", ":.gitmodules", "--get-regexp", "^submodule\\..*\\.path$"])).out.split("\n").map((l) => l.slice(l.indexOf(" ") + 1)) : [];
  const links = made.filter((x) => x.mode === "160000" && !modules.includes(x.path)).map((x) => x.path);
  if (links.length) return nested(links);
  const keys = made.filter((x) => keyFile(x.path)).map((x) => x.path);
  if (keys.length && !o.without) return refuse("key_files", { files: keys }, [AGAIN(o.action, "without"), ASK, SEE]);
  const out = new Set(keys);
  const large: string[] = [];
  for (const x of staged) {
    if (out.has(x.path) || !x.mode.startsWith("100") || (statSync(join(wt, x.path), { throwIfNoEntry: false })?.size ?? 0) <= FILE_MAX) continue;
    // What goes in is the blob: a file kept elsewhere (LFS) is a small one.
    if (Number((await git(wt, ["cat-file", "-s", x.sha])).out) > FILE_MAX) large.push(x.path);
  }
  if (large.length) return refuse("too_large", { files: large }, [ASK, SEE]);
  if (keys.length) {
    const r = await git(wt, ["--literal-pathspecs", "reset", "-q", "--", ...keys]);
    if (!r.ok) return refuse("commit_failed", { said: whyLine(r.err) }, [ASK]);
  }
  if ((await git(wt, ["diff", "--cached", "--quiet"])).ok) return "nothing"; // only what stays out was left
  const commit = (id: string[]) => gitWithin(wt, [...id, "commit", "-q", "-m", o.title.replace(/\s+/g, " ").trim().slice(0, 200) || p.branch!], o.limit);
  let done = await commit([]);
  if (!done.ok && /tell me who you are|empty ident|auto-detect email/i.test(done.err) && o.gh) {
    const id = await ghIdentity(o.gh, wt, o.limit);
    if (id.length) done = await commit(id);
  }
  if (done.ok) return "committed";
  const sign = await unsigned(wt, done.err);
  if (sign) return refuse("sign_failed", { said: sign }, [AGAIN(o.action)]);
  const said = whyLine(`${done.err}\n${done.out}`);
  return said ? refuse("commit_failed", { said }, [ASK]) : refuse("hook_silent", undefined, [ASK]);
}

/** What a merge would make, worked out without touching any checkout (git 2.38); undefined: this git can't say. */
async function mergeAhead(repo: string, base: string, branch: string): Promise<{ tree: string } | { conflicts: string[] } | undefined> {
  const r = await git(repo, ["merge-tree", "--write-tree", "--name-only", "--no-messages", base, branch]);
  const [tree, ...files] = r.out.split("\n");
  if (!/^[0-9a-f]{40,64}$/.test(tree ?? "")) return undefined;
  return r.ok ? { tree: tree! } : { conflicts: files.filter(Boolean) };
}

/**
 * Where `branch` is in use: the checkout that has it out now, the repository's own or one of its
 * other worktrees; `busy`: one halfway through rebasing or bisecting it, where git shows no branch.
 */
async function checkoutOf(repo: string, branch: string): Promise<{ at?: string; busy?: string }> {
  const list = await git(repo, ["worktree", "list", "--porcelain"]);
  const all = list.out.split("\n\n").map((b) => ({ path: /^worktree (.+)$/m.exec(b)?.[1], on: b.split("\n").includes(`branch refs/heads/${branch}`) })).filter((w) => w.path);
  for (const w of all) {
    if (!existsSync(w.path!)) continue;
    const files = await git(w.path!, ["rev-parse", "--path-format=absolute", ...["rebase-merge/head-name", "rebase-apply/head-name", "BISECT_START"].flatMap((f) => ["--git-path", f])]);
    for (const f of files.ok ? files.out.split("\n") : []) {
      if (!existsSync(f)) continue;
      const name = readFileSync(f, "utf8").trim().replace(/^refs\/heads\//, "");
      if (name === branch) return { busy: w.path! };
    }
  }
  const at = all.find((w) => w.on)?.path;
  return at ? { at } : {};
}

/** D1159: a merge on the person's tap. */
export interface MergeOptions {
  /** What is uncommitted goes in under this title. */
  commit?: string;
  /** New files that look like keys stay out. */
  without?: boolean;
  /** The other tasks in the middle of a turn on this computer, and where each works. */
  others?: { cwd: string; title: string }[];
}

const real = (x: string) => {
  try {
    return realpathSync(expandHome(x));
  } catch {
    return resolve(expandHome(x));
  }
};
/** Whether `cwd` is in the checkout at `at`: the folder itself or one below it, and not another repository or worktree kept inside it. */
async function worksIn(cwd: string, at: string): Promise<boolean> {
  if (!isInside(real(cwd), real(at))) return false;
  const top = await git(expandHome(cwd), ["rev-parse", "--show-toplevel"]);
  return !top.ok || real(top.out) === real(at);
}

/** How often a merge is worked out again because the base moved under it. */
const PLANS = 3;

/**
 * Merge the task branch into its base branch in the user's own repository. The base merges where it
 * is checked out, with the person's unrelated edits left as they are; checked out nowhere, it moves
 * on its own and the branch they are on is untouched (D1159).
 */
export async function mergeTaskBranch(place: Place, o: { gh?: string; limit?: Limit } & MergeOptions = {}): Promise<ActionResult> {
  const limit = o.limit ?? homeLimit();
  const p = repoOf(place);
  if (!p) return refuse("no_branch");
  const base = p.baseBranch;
  const branch = p.branch!;
  if (!base) return refuse("no_base", { branch });
  const head = await git(p.repoPath, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!head.ok) return refuse("checkout_gone", { path: p.repoPath });
  const used = async () => {
    const c = await checkoutOf(p.repoPath, base);
    if (c.busy) return { no: refuse("base_busy", { base, path: c.busy }, [AGAIN("merge")]) };
    if (c.at && !existsSync(c.at)) return { no: refuse("checkout_gone", { path: c.at }) };
    for (const task of c.at ? (o.others ?? []) : [])
      if (await worksIn(task.cwd, c.at!)) return { no: refuse("checkout_in_use", { base, task: task.title }, [AGAIN("merge")]) };
    return { at: c.at };
  };
  // Said before anything is committed.
  const first = await used();
  if (first.no) return first.no;
  if (existsSync(p.worktree!)) {
    const no = (await copyStands(p)) ?? (await commitRest(p, { title: o.commit ?? `Changes left on ${branch}`, action: "merge", limit, ...(o.without ? { without: true } : {}), ...(o.gh ? { gh: o.gh } : {}) }));
    if (no) return no;
  }
  for (let n = 1; n <= PLANS; n++) {
    // One pair of commits for everything below: what is worked out, its parents, and where the base moves from.
    const [was, theirs] = await Promise.all([base, branch].map((b) => git(p.repoPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${b}^{commit}`])));
    if (!theirs!.ok) return refuse("no_branch");
    if (!was!.ok) return refuse("no_base", { branch });
    const pair = { base: was!.out, branch: theirs!.out };
    const ahead = await git(p.repoPath, ["rev-list", "--count", `${pair.base}..${pair.branch}`]);
    if (ahead.ok && ahead.out === "0") return refuse("nothing_new", { branch, base }, [SEE]);
    const plan = await mergeAhead(p.repoPath, pair.base, pair.branch);
    if (plan && "conflicts" in plan) return plan.conflicts.length ? refuse("conflict", { branch, base, files: plan.conflicts }, [ASK, SEE]) : refuse("conflict_any", { branch, base }, [ASK, SEE]);
    const { at, no } = await used();
    if (no) return no;
    if (at) return mergeIn(at, { base, branch, sha: pair.branch, planned: !!plan, limit });
    const r = await mergeUnseen(p.repoPath, { base, branch, on: head.out, tree: plan?.tree, was: pair.base, theirs: pair.branch, limit }, async () => {
      const c = await checkoutOf(p.repoPath, base);
      return !c.at && !c.busy;
    });
    if (r !== "moved") return r;
  }
  return refuse("base_moving", { base }, [AGAIN("merge")]);
}

/** The base is checked out at `at`: git merges it there. */
async function mergeIn(at: string, m: { base: string; branch: string; sha: string; planned: boolean; limit: Limit }): Promise<ActionResult> {
  const { base, branch } = m;
  // A merge of the person's own, halfway: never aborted by ours.
  const g = await copyGuards(at, base);
  if (g.locked) return refuse("index_locked", { path: at }, [AGAIN("merge")]);
  if (g.busy) return refuse("git_busy", undefined, [AGAIN("merge")]);
  // Known to be clean, git itself keeps edits the merge doesn't touch and refuses the rest; not known, a conflict over edits couldn't be undone.
  if (!m.planned && (await git(at, ["status", "--porcelain", "--untracked-files=no"])).out) return refuse("checkout_dirty_any", { base }, [AGAIN("merge")]);
  const merged = await mergeHere(at, base, ["--no-ff", "-m", `Merge branch '${branch}' into ${base}`, m.sha], m.limit);
  if ("late" in merged) return merged.late ? refuse("failed", { said: merged.late }) : refuse("merge_too_long", { base }, [AGAIN("merge")]);
  if (!merged.ok) {
    // Only a merge that started leaves something to abort; git refuses the others before touching anything.
    const started = (await git(at, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).ok;
    const conflicted = started && !!(await git(at, ["ls-files", "-u"])).out;
    if (started) await git(at, ["merge", "--abort"]);
    const out = `${merged.err}\n${merged.out}`;
    // Started with no conflict: a hook of the repository's own said no.
    const sign = conflicted ? undefined : await unsigned(at, merged.err);
    if (sign) return refuse("sign_failed", { said: sign }, [AGAIN("merge")]);
    if (started && !conflicted) {
      const said = whyLine(out.split("\n").filter((l) => !/^(Automatic merge went well|Not committing merge|Auto-merging )/.test(l)).join("\n"));
      return said ? refuse("hook_refused", { said, base }, [ASK, AGAIN("merge")]) : refuse("hook_silent", undefined, [AGAIN("merge")]);
    }
    return mergeRefusal(out, branch, base, started);
  }
  const ref = (await git(at, ["rev-parse", "HEAD"])).out;
  return { ok: true, message: `Merged ${branch} into ${base}.`, ref };
}

/**
 * One git merge in the checkout at `at`, on `branch`. Never an autostash, whatever their git is set
 * to: putting it back can leave their edits in conflict. late: it was stopped at its limit and the
 * checkout is as it was, or, when that couldn't be done, why.
 */
async function mergeHere(at: string, branch: string, args: string[], limit: Limit): Promise<Awaited<ReturnType<typeof git>> | { late: string }> {
  const [was, staged, own] = await Promise.all([git(at, ["rev-parse", "HEAD"]), git(at, ["diff", "--cached", "--quiet"]), git(at, ["config", "--get-all", `branch.${branch}.mergeOptions`])]);
  // An older git (before 2.27) has no --no-autostash; only options of their own that ask for one need it.
  const flags = /autostash/.test(own.out) ? ["--no-autostash"] : [];
  try {
    return await gitWithin(at, ["-c", "merge.autoStash=false", "merge", "--no-edit", ...flags, ...args], limit);
  } catch (err) {
    if (!(err instanceof TooLong)) throw err;
    if (err.killed) {
      const lock = await git(at, ["rev-parse", "--path-format=absolute", "--git-path", "index.lock"]);
      if (lock.ok) rmSync(lock.out, { force: true });
    }
    const now = await git(at, ["rev-parse", "HEAD"]);
    // Stopped in a hook that runs once the merge is made: it is made.
    if (now.ok && was.ok && now.out !== was.out) return { ok: true, out: "", err: "" };
    // git had merged the files and was in a hook or signing; with something staged it never begins.
    // What this undoes is the merge's own: edits git let it start over stay (what merge --abort does).
    const back = staged.ok ? await git(at, ["reset", "--merge"]) : { ok: true, err: "" };
    return { late: back.ok ? "" : whyLine(back.err) };
  }
}

/** The base is checked out nowhere: the merge commit is made and the base moved to it, from where it was seen; "moved": it isn't there any more. */
async function mergeUnseen(repo: string, m: { base: string; branch: string; on: string; tree?: string; was: string; theirs: string; limit: Limit }, free: () => Promise<boolean>): Promise<ActionResult | "moved"> {
  const { base, branch } = m;
  const hooks = await Promise.all(["pre-merge-commit", "commit-msg"].map((h) => git(repo, ["rev-parse", "--path-format=absolute", "--git-path", `hooks/${h}`])));
  // A hook of theirs that watches merges is never gone around.
  if (!m.tree || hooks.some((h) => !h.ok || existsSync(h.out))) return refuse("wrong_branch", { on: m.on, base }, [AGAIN("merge")]);
  const sign = (await git(repo, ["config", "--bool", "commit.gpgsign"])).out === "true" ? ["-S"] : [];
  const late = (err: Error) => {
    if (err instanceof TooLong) return undefined;
    throw err;
  };
  const made = await gitWithin(repo, ["commit-tree", ...sign, m.tree, "-p", m.was, "-p", m.theirs, "-m", `Merge branch '${branch}' into ${base}`], m.limit).catch(late);
  if (!made) return refuse("merge_too_long", { base }, [AGAIN("merge")]);
  const unsaid = made.ok ? undefined : await unsigned(repo, made.err);
  if (unsaid) return refuse("sign_failed", { said: unsaid }, [AGAIN("merge")]);
  if (!made.ok) return refuse("failed", { said: whyLine(made.err) }, [AGAIN("merge")]);
  // Checked out (or being rebased) since: its files would no longer be what the branch says.
  if (!(await free())) return "moved";
  const moved = await gitWithin(repo, ["update-ref", "-m", `merge ${branch}`, `refs/heads/${base}`, made.out, m.was], m.limit).catch(late);
  const now = await git(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${base}`]);
  if (moved?.ok || now.out === made.out) return { ok: true, message: `Merged ${branch} into ${base}.`, ref: made.out };
  if (!moved) return refuse("merge_too_long", { base }, [AGAIN("merge")]);
  return now.out !== m.was ? "moved" : refuse("failed", { said: whyLine(moved.err) }, [AGAIN("merge")]);
}

/**
 * D157 (E3): before a repo task moves to another computer, its branch goes to origin. Only
 * committed work moves; uncommitted changes stop the move (the task commits first).
 */
export async function pushForMove(place: Place, o: { open?: boolean; limit?: Limit; /** Only to this repository. */ to?: string; /** What they were told of it, or any for a move of theirs (one-push.ts). */ first?: import("@ducter/protocol/src/untrusted.ts").FirstPush | "any" } = {}): Promise<ActionResult> {
  const p = repoOf(place);
  if (!p) return refuse("no_branch");
  const remote = await git(p.repoPath, ["remote", "get-url", "origin"]);
  if (!remote.ok) return { ok: false, message: "This repo has no origin remote, so its branch can't move to another computer." };
  const head = await git(p.repoPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${p.branch}`]);
  const at = head.ok && head.out ? { head: head.out } : {};
  const origin = remote.out;
  const pending = await git(p.worktree!, ["status", "--porcelain", "--untracked-files=no"]);
  // D1146: with `open`, what isn't committed goes along by itself (carry-work.ts).
  if (pending.out && !o.open) return { ok: false, message: `The task has uncommitted changes on ${p.branch}. Ask it to commit first, then move it.`, branch: { ...at, uncommitted: true }, origin };
  const sent: Sent = await sendBranch({ cwd: p.worktree!, branch: p.branch!, ...(p.baseBranch ? { base: p.baseBranch } : {}), ...(o.to ? { to: o.to } : {}), ...(o.first ? { first: o.first } : {}), hooks: true, track: true, limit: o.limit ?? homeLimit() }).catch((err: Error) => ({ ok: false, why: "git", err: err.message }));
  const host = /github\.com/i.test(remote.out) ? "GitHub" : /gitlab/i.test(remote.out) ? "GitLab" : "origin";
  if (!sent.ok) {
    if (sent.why === "elsewhere") return { ...notSent(p.branch!, sent.err), branch: at, origin };
    if (sent.why === "own") return { ...refuse("own_branch", { branch: p.branch! }), branch: at, origin };
    if (sent.why === "unseen") return { ok: false, message: `${p.branch} went to ${host}, but ${host} doesn't show it at the task's commit${sent.err ? ` (${sent.err})` : ""}.`, branch: at, origin };
    if (sent.why === "trust") return { ok: false, message: `Pushing ${p.branch} failed: ${sent.err}.`, branch: at, origin };
    return { ok: false, message: `Pushing ${p.branch} failed: ${/^ ! \[.*$/m.exec(sent.err)?.[0].trim() ?? whyLine(sent.err)}`, branch: at, origin };
  }
  return { ok: true, message: `Pushed ${p.branch} to ${host}.`, ref: p.branch, sha: sent.sha, to: sent.to, origin };
}

/** D1277: where a push would go isn't where it may go. */
export const notSent = (branch: string, why: string): ActionResult => ({ ok: false, elsewhere: true, message: `Ducter didn't push ${branch}: ${why}. Nothing was pushed.` });

/**
 * #371: where a branch stands on origin, read from the computer a task moves to (its copy's origin,
 * or the address it will be cloned from): sha: the branch's commit there; none: origin has no such
 * branch; error: origin couldn't be read. A move whose old computer can't push decides by this.
 */
export async function remoteBranchAt(place: Place, branch: string): Promise<{ sha?: string; none?: true; error?: string }> {
  if (place.kind !== "repo" || !branch || asOption(branch)) return { error: "not a branch" };
  const ref = `refs/heads/${branch}`;
  const repoPath = expandHome(place.repoPath);
  const viaCopy = existsSync(repoPath);
  if (!viaCopy && (!place.clone || asOption(place.clone))) return { error: `${place.repoPath} isn't there` };
  // A copy there asks its own origin; none yet asks the address it would be cloned from (gh's owner/name: GitHub).
  const addr = viaCopy ? "origin" : /^[\w.-]+\/[\w.-]+$/.test(place.clone!) ? `https://github.com/${place.clone}.git` : place.clone!;
  const r = viaCopy ? await git(repoPath, ["ls-remote", "--heads", addr, ref]) : await run(["git", "ls-remote", "--heads", addr, ref], tmpdir());
  if (!r.ok) return { error: r.err.split("\n")[0] || "git ls-remote failed" };
  const sha = r.out.split("\n").map((l) => l.trim().split(/\s+/)).find((x) => x[1] === ref)?.[0];
  return sha ? { sha } : { none: true };
}

/** D596: a PR opened under the person's standing go: the task's own title and body, ready for review (not a draft). */
export interface PrOptions {
  title?: string;
  body?: string;
  ready?: boolean;
  /**
   * D1159: the person tapped Open draft PR: what is uncommitted is committed under this title first
   * (new files too; `without`: those that look like keys stay out), and a branch GitHub has newer
   * commits on is merged with them. Absent (an agent asked): the task commits its own work.
   */
  commit?: string;
  without?: boolean;
  /** D1277: only to this repository. */
  to?: string;
}

/** owner/repo of a github.com remote, else the remote's own address. */
const repoName = (remote: string) => ((a) => (a && nameOf(a)) ?? remote.replace(/\/\/[^/@]*@/, "//"))(addressOf(remote));

/** Why a push didn't go, from git's words. */
function pushRefusal(err: string, remote: string): ReturnType<typeof refuse> {
  const modules = listedFiles(err, /not be found on any remote/i);
  if (modules.length) return refuse("submodule_unpushed", { files: modules }, [ASK, SEE]);
  if (loginWhy(err) === "network") return refuse("github_unreachable", undefined, [AGAIN("open_pr")]);
  if (/could not read (Username|Password)|Authentication failed|terminal prompts disabled|Permission denied \(publickey/i.test(err)) return refuse("gh_signed_out_here", undefined, [{ do: "sign_in" }, AGAIN("open_pr")]);
  if (/Permission to .* denied|error: 403|Repository not found|write access/i.test(err)) return refuse("push_denied", { repo: repoName(remote) }, [{ do: "sign_in" }]);
  return refuse("push_rejected", { said: whyLine(err) }, [ASK, AGAIN("open_pr")]);
}

const BEHIND = /non-fast-forward|fetch first|tip of your current branch is behind/i;

/** Pushes the branch. `join`: commits only GitHub has are merged in first, never written over. */
async function pushBranch(p: RepoPlace, remote: string, join: boolean, limit: Limit, to?: string): Promise<ActionResult | undefined> {
  // A copy tidied away left its branch in the repository.
  const wt = existsSync(p.worktree!) ? p.worktree! : p.repoPath;
  // A submodule at a commit nobody else can get is never pushed for others to find missing.
  const push = async (): Promise<{ ok: boolean; err: string; why?: string }> => {
    const sent = await sendBranch({ cwd: wt, branch: p.branch!, ...(p.baseBranch ? { base: p.baseBranch } : {}), ...(to ? { to } : {}), hooks: true, track: true, limit });
    return sent.ok ? { ok: true, err: "" } : sent;
  };
  // Never --force: a push the remote refuses stays refused, and the message says why.
  let pushed = await push();
  if (!pushed.ok && join && BEHIND.test(pushed.err)) {
    if (!existsSync(p.worktree!)) return refuse("push_conflict", { branch: p.branch! });
    const got = await gitWithin(wt, ["fetch", "origin", `refs/heads/${p.branch}`], limit);
    if (!got.ok) return pushRefusal(got.err, remote);
    // Commits this branch had and was rewritten without stay gone: joined, they would come back.
    const [theirs, had] = await Promise.all([git(wt, ["rev-list", "HEAD..FETCH_HEAD"]), git(wt, ["reflog", "show", "--format=%H", `refs/heads/${p.branch}`])]);
    const once = new Set(had.out.split("\n"));
    if (!theirs.ok || !had.ok || theirs.out.split("\n").some((c) => c && once.has(c))) return refuse("push_conflict", { branch: p.branch! }, [ASK]);
    const joined = await mergeHere(wt, p.branch!, ["FETCH_HEAD"], limit);
    if ("late" in joined) return joined.late ? refuse("failed", { said: joined.late }, [ASK]) : refuse("push_too_long", { branch: p.branch! }, [AGAIN("open_pr")]);
    if (!joined.ok) {
      if ((await git(wt, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])).ok) await git(wt, ["merge", "--abort"]);
      const sign = await unsigned(wt, joined.err);
      if (sign) return refuse("sign_failed", { said: sign }, [AGAIN("open_pr")]);
      return refuse("push_conflict", { branch: p.branch! }, [ASK]);
    }
    pushed = await push();
  }
  if (pushed.why === "own") return refuse("own_branch", { branch: p.branch! });
  if (pushed.why === "trust") return refuse("failed", { said: pushed.err });
  if (pushed.why === "elsewhere") return { ...refuse("failed", { said: notSent(p.branch!, pushed.err).message }), elsewhere: true };
  return pushed.ok ? undefined : BEHIND.test(pushed.err) ? refuse("push_conflict", { branch: p.branch! }, [ASK]) : pushRefusal(pushed.err, remote);
}

/** Push the task branch and open a draft PR with gh. An outside effect: callers log it. */
export async function openDraftPr(place: Place, opts: { gh?: string; limit?: Limit } & PrOptions = {}): Promise<ActionResult> {
  const limit = opts.limit ?? homeLimit();
  const p = repoOf(place);
  if (!p) return refuse("no_branch");
  const gh = opts.gh ?? "gh";
  const auth = await run([gh, "auth", "status"], p.repoPath, limit);
  if (!auth.ok) {
    if (auth.late || loginWhy(auth.err) === "network") return refuse("github_unreachable", undefined, [AGAIN("open_pr")]);
    const missing = /ENOENT|not found|No such file/i.test(auth.err);
    const no = refuse(missing ? "gh_missing_here" : "gh_signed_out_here", undefined, [{ do: "sign_in" }, AGAIN("open_pr")]);
    // An older client has no way on to tap: its sentence says the steps.
    return {
      ...no,
      message: missing
        ? inImage()
          ? "GitHub CLI isn't in this container yet. Sign in to GitHub on this computer in Your devices: Ducter installs it there. Then try again."
          : "GitHub CLI isn't installed on this computer. Install it (macOS: brew install gh; Ubuntu: sudo apt install gh), run ducter git login here, then try again."
        : "This computer isn't signed in to GitHub. Run ducter git login here, or Sign in to GitHub when you clone in New task, then try again.",
    };
  }
  const remote = await git(p.repoPath, ["remote", "get-url", "origin"]);
  if (!remote.ok) return refuse("no_remote");
  // D596: only the task's own branch: never its base, never the remote's default branch.
  const head = await git(p.repoPath, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  const defaultBranch = head.ok ? head.out.trim().replace(/^origin\//, "") : undefined;
  if (p.branch === p.baseBranch || (defaultBranch && p.branch === defaultBranch)) return refuse("own_branch", { branch: p.branch! });
  const wt = existsSync(p.worktree!) ? p.worktree! : p.repoPath;
  if (wt === p.worktree) {
    const no = await copyStands(p);
    if (no) return no;
  }
  if (wt !== p.worktree) {
    // Tidied away: only what is committed on its branch is left.
  } else if (opts.commit !== undefined) {
    const no = await commitRest(p, { title: opts.commit, action: "open_pr", limit, ...(opts.without ? { without: true } : {}), gh });
    if (no) return no;
  } else {
    const pending = await git(p.worktree!, ["status", "--porcelain", "--untracked-files=no"]);
    if (pending.out) return refuse("uncommitted", { branch: p.branch! }, [ASK]);
  }
  const base = p.baseBranch;
  if (base && (await branchChanges(p))?.commits === 0) return refuse("nothing_new", { branch: p.branch!, base }, [SEE]);
  const no = await pushBranch(p, remote.out, opts.commit !== undefined, limit, opts.to).catch((err: Error) => {
    if (err instanceof TooLong) return refuse("push_too_long", { branch: p.branch! }, [AGAIN("open_pr")]);
    throw err;
  });
  if (no) return no;
  const title = opts.title?.trim().slice(0, 200);
  const args = [gh, "pr", "create", ...(opts.ready ? [] : ["--draft"]), ...(title ? ["--title", title, "--body", opts.body?.trim().slice(0, 8000) || title] : ["--fill"]), "--head", p.branch!]; // else title/body from the commits
  if (base) args.push("--base", base);
  const pr = await run(args, wt, limit);
  // Only a PR link read back from GitHub says a PR is there: never the branch, never gh's other words.
  if (!pr.ok) {
    if (pr.late) return refuse("github_unreachable", undefined, [AGAIN("open_pr")]);
    // One PR a head: the one already open for this branch is the PR asked for.
    const open = /already exists/i.test(pr.err) ? (prUrlOf(pr.err) ?? prUrlOf((await run([gh, "pr", "view", p.branch!, "--json", "url", "--jq", ".url"], wt, limit)).out)) : undefined;
    if (open) return { ok: true, message: `Pushed ${p.branch}; its PR is open already.`, ref: open };
    if (/draft pull requests are not supported/i.test(pr.err)) return refuse("no_drafts", { branch: p.branch! }, [AGAIN("open_pr", "not_draft")]);
    if (base && /base ref must be a branch|base sha can't be blank/i.test(pr.err)) return refuse("base_missing", { branch: p.branch!, base });
    return refuse("pr_not_opened", { branch: p.branch!, said: whyLine(pr.err) || "nothing" }, [AGAIN("open_pr")]);
  }
  const url = prUrlOf(pr.out);
  if (!url) return refuse("pr_not_opened", { branch: p.branch!, said: "gh gave back no PR link" }, [AGAIN("open_pr")]);
  return { ok: true, message: `Opened a ${opts.ready ? "" : "draft "}PR for ${p.branch}.`, ref: url };
}

/**
 * D1065: a marked task's PR (owner/repo#n) marked ready for review on the person's own Go, by
 * Ducter's gh (the task's gate refuses `gh pr ready`). Done only when GitHub reads back not a draft.
 */
export async function markPrReady(pr: string, opts: { gh?: string; cwd?: string; head?: string } = {}): Promise<ActionResult> {
  const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(pr.trim());
  if (!m) return { ok: false, message: `${pr} isn't a PR Ducter can name (owner/repo#123): nothing was marked.` };
  const gh = opts.gh ?? "gh";
  const cwd = opts.cwd ?? process.cwd();
  // D1120: marked for the commit that was reviewed, never one pushed since.
  if (opts.head && (await readPrNow(pr, opts))?.head !== opts.head) return { ok: false, message: `${pr} has a newer commit than the reviewed one: nothing was marked.` };
  const r = await run([gh, "pr", "ready", m[2]!, "-R", m[1]!], cwd);
  const back = await run([gh, "pr", "view", m[2]!, "-R", m[1]!, "--json", "isDraft,url", "--jq", '(.isDraft|tostring) + " " + .url'], cwd);
  const [draft, url] = back.out.split(" ");
  if (back.ok && draft === "false" && url && prUrlOf(url)) return { ok: true, message: `Marked ${pr} ready for review.`, ref: url };
  return { ok: false, message: r.ok ? `gh said ${pr} is ready, but GitHub still reads it as a draft.` : `Marking ${pr} ready didn't go: gh said ${r.err.split("\n")[0] || "nothing"}` };
}

export interface PrNow {
  open: boolean;
  draft: boolean;
  head: string;
  labels: string[];
  branch?: string;
}

/** D1120: a PR (owner/repo#n) as GitHub has it now; undefined when it can't be read. */
export async function readPrNow(pr: string, opts: { gh?: string; cwd?: string } = {}): Promise<PrNow | undefined> {
  const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(pr.trim());
  if (!m) return undefined;
  const r = await run([opts.gh ?? "gh", "pr", "view", m[2]!, "-R", m[1]!, "--json", "state,isDraft,headRefOid,headRefName,labels"], opts.cwd ?? process.cwd());
  try {
    const j = JSON.parse(r.out) as { state: string; isDraft: boolean; headRefOid: string; headRefName?: string; labels?: { name: string }[] };
    return r.ok ? { open: j.state === "OPEN", draft: j.isDraft === true, head: String(j.headRefOid), labels: (j.labels ?? []).map((l) => l.name), ...(j.headRefName ? { branch: j.headRefName } : {}) } : undefined;
  } catch {
    return undefined;
  }
}

/** A GitHub PR's link in gh's words (`https://…/pull/<n>`), else undefined. */
export function prUrlOf(text: string): string | undefined {
  return text.split("\n").map((l) => l.trim()).find((l) => /^https?:\/\/\S+\/pull\/\d+$/.test(l));
}

/**
 * After a merge the task is archived (product-model "Archive and disk"): its worktree is removed
 * and its branch kept, so a follow-up adds the worktree back from the branch. Only a worktree
 * Ducter made (D204: under <Ducter folder>/worktrees, or <dataDir>/worktrees for tasks from
 * before; at any depth, D198's <repo>/<slug> too) is removed, never with --force: uncommitted or
 * untracked files keep it, and the message says so. ok with removed false: nothing to remove.
 */
export async function archiveWorktree(place: Place, dataDir: string, o: { unstarted?: boolean } = {}): Promise<ActionResult & { removed: boolean; bytes?: number; gone?: boolean }> {
  const p = repoOf(place);
  if (!p) return { ok: true, removed: false, message: "No worktree to remove." };
  const wt = resolve(p.worktree!);
  const root = worktreesRootOf(wt, dataDir);
  if (!root) return { ok: true, removed: false, message: `Kept ${wt}: Ducter didn't make that worktree.` };
  if (!existsSync(wt)) {
    // D514: the folder went by other hands; only its own record in the repository goes (never a
    // repository-wide prune: the person's other worktree records are theirs, D415).
    const cleared = await dropRecord(p.repoPath, wt);
    return { ok: true, removed: false, ...(cleared ? { gone: true } : {}), message: cleared ? "The worktree was already gone; its record is cleared." : "The worktree was already gone." };
  }
  const status = await git(wt, ["status", "--porcelain", "--untracked-files=normal"]); // whatever its settings say to hide (D1304)
  if (!status.ok) return { ok: false, removed: false, message: `Kept the worktree ${wt}: git couldn't read it (${status.err.split("\n")[0]}).` };
  if (status.out) {
    const n = status.out.split("\n").filter(Boolean).length;
    return { ok: false, removed: false, message: `Kept the worktree ${wt}: it has ${n} uncommitted or untracked file${n === 1 ? "" : "s"}. ${p.branch} stays.` };
  }
  // D514: what git status doesn't show but a removal would lose, and a copy git is busy in.
  const g = await copyGuards(wt, p.branch!);
  if (g.busy) return { ok: false, removed: false, message: `Kept the worktree ${wt}: ${g.busy}.` };
  if (g.otherBranch) return { ok: false, removed: false, message: `Kept the worktree ${wt}: it is on ${g.otherBranch} now, not ${p.branch}.` };
  if (g.hidden) return { ok: false, removed: false, message: `Kept the worktree ${wt}: ${g.hidden} file${g.hidden === 1 ? " is" : "s are"} marked so git status doesn't show changes to ${g.hidden === 1 ? "it" : "them"}, or a repository sits in an ignored folder.` };
  // D514: commits that are nowhere else (no remote has them, its base doesn't hold them) keep it:
  // the branch would still hold them, but the copy is where the person would look for them.
  const ahead = await unpushedCommits(wt, p.branch!, p.baseBranch);
  if (ahead === null) return { ok: false, removed: false, message: `Kept the worktree ${wt}: git couldn't say whether its commits are pushed.` };
  if (ahead > 0) return { ok: false, removed: false, message: `Kept the worktree ${wt}: it has ${ahead} commit${ahead === 1 ? "" : "s"} not pushed anywhere and not in ${p.baseBranch ?? "its base"}. ${p.branch} stays.` };
  const bytes = await sizeOnDisk(wt);
  // D1304: git removes what is under it, another disk's files too.
  if ((await mountsIn(wt))?.length !== 0) return { ok: false, removed: false, message: `Kept the worktree ${wt}: a disk or another folder is mounted inside it.` };
  // D1303: commits no branch or tag names: the record that does goes with the worktree, and a remote's branch may go any day.
  if (!(await keptLines(p.repoPath, wt))) return { ok: false, removed: false, message: `Kept the worktree ${wt}: git couldn't keep the commits that are on no branch.` };
  const removed = await git(p.repoPath, ["worktree", "remove", wt]);
  if (!removed.ok) return { ok: false, removed: false, message: `Kept the worktree ${wt}: ${removed.err.split("\n")[0]}` };
  // D198: <worktrees>/<repo>/<slug>: the repo's folder goes once it holds nothing.
  const parent = dirname(wt);
  if (parent !== root) {
    try {
      if (readdirSync(parent).length === 0) rmdirSync(parent);
    } catch {}
  }
  // Never briefed: the branch Ducter made for it goes while it is still where its base is (no
  // commit of its own; `-d` refuses anything else).
  if (o.unstarted && p.branch?.startsWith("ducter/") && p.baseBranch) {
    const [tip, base, origins] = await Promise.all([`refs/heads/${p.branch}`, `refs/heads/${p.baseBranch}`, `refs/remotes/origin/${p.baseBranch}`].map((r) => git(p.repoPath, ["rev-parse", "--verify", "--quiet", r])));
    // D1127: it may have started from origin's base, which the checkout doesn't hold yet (what `-d` asks): origin has it.
    const how = !tip!.ok ? undefined : base!.ok && tip!.out === base!.out ? "-d" : origins!.ok && tip!.out === origins!.out ? "-D" : undefined;
    if (how && (await git(p.repoPath, ["branch", how, p.branch])).ok) return { ok: true, removed: true, bytes, message: `Removed the worktree and ${p.branch}.` };
  }
  return { ok: true, removed: true, bytes, message: `Removed the worktree; ${p.branch} stays.` };
}

/**
 * D514: commits in the copy (its HEAD and its branch) that are in no remote-tracking branch and
 * not in its base (local or origin's). null: git couldn't tell (then the copy stays).
 */
export async function unpushedCommits(wt: string, branch: string, base?: string): Promise<number | null> {
  const r = await onlyHere(wt, branch, base, ["rev-list", "--count"]);
  const n = r === undefined ? NaN : Number(r);
  return Number.isFinite(n) ? n : null;
}

/** What git says of the commits that are only in this copy, through `cmd`; undefined: it couldn't tell. */
async function onlyHere(wt: string, branch: string, base: string | undefined, cmd: string[]): Promise<string | undefined> {
  const has = async (ref: string) => (await git(wt, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])).ok;
  const tips = ["HEAD", ...((await has(`refs/heads/${branch}`)) ? [`refs/heads/${branch}`] : [])];
  const bases: string[] = [];
  if (base && !asOption(base)) for (const b of [`refs/heads/${base}`, `refs/remotes/origin/${base}`]) if (await has(b)) bases.push(b);
  const r = await git(wt, [...cmd, ...tips, "--not", "--remotes", ...bases]);
  return r.ok ? r.out.trim() : undefined;
}

/** A folder's size on disk in bytes (`du -sk`), undefined when it can't be read. */
export async function sizeOnDisk(path: string): Promise<number | undefined> {
  // D684 (#270): Windows has no du. A bounded walk of the folder's own files, never a link's
  // target and never more than SIZE_WALK_MAX entries (a runaway tree says "unknown", not a hang).
  if (process.platform === "win32") {
    let bytes = 0;
    let seen = 0;
    const walk = (dir: string) => {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (++seen > 50_000) throw new Error("too many");
        const f = join(dir, d.name);
        if (d.isSymbolicLink()) continue;
        if (d.isDirectory()) walk(f);
        else if (d.isFile()) bytes += statSync(f).size;
      }
    };
    try {
      walk(path);
      return bytes;
    } catch {
      return undefined;
    }
  }
  try {
    const p = Bun.spawn(["du", "-sk", path], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
    const out = await new Response(p.stdout).text();
    await p.exited;
    const k = Number(out.trim().split(/\s+/)[0]);
    return Number.isFinite(k) ? k * 1024 : undefined;
  } catch {
    return undefined;
  }
}

/** Is `wt` one of the repository's own worktree records? */
async function recorded(repoPath: string, wt: string): Promise<boolean> {
  const list = await git(repoPath, ["worktree", "list", "--porcelain"]);
  if (!list.ok) return false;
  return list.out.split("\n").some((l) => l.startsWith("worktree ") && resolve(l.slice(9)) === wt);
}

/** Keeps the commits only this worktree's record names (keepLines); false: it can't be said that they are. */
async function keptLines(repoPath: string, wt: string): Promise<boolean> {
  try {
    const mine: string[] = [];
    if (existsSync(wt)) {
      const own = await git(wt, ["rev-parse", "--absolute-git-dir"]);
      if (own.ok && own.out.trim()) mine.push(own.out.trim());
    } else {
      const common = (await git(repoPath, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).out.trim();
      for (const n of common ? await readdir(join(common, "worktrees")) : []) {
        const own = join(common, "worktrees", n);
        const at = (await readFile(join(own, "gitdir"), "utf8").catch(() => "")).trim(); // a broken record of somebody else's says nothing of this one
        if (at && dirname(resolve(own, at)) === wt) mine.push(own);
      }
    }
    if (!mine.length) return false;
    for (const own of mine) await keepLines(repoPath, own);
    return true;
  } catch {
    return false;
  }
}

/** D514: the record of one of Ducter's worktrees whose folder is gone, and only that one. */
async function dropRecord(repoPath: string, wt: string): Promise<boolean> {
  if (!existsSync(repoPath) || !(await recorded(repoPath, wt)) || !(await keptLines(repoPath, wt))) return false;
  if ((await git(repoPath, ["worktree", "remove", wt])).ok) return true;
  // git checks a copy is clean before it removes it, which a missing folder can't answer; with
  // nothing on disk there is nothing to lose, so the record alone goes.
  return !existsSync(wt) && (await git(repoPath, ["worktree", "remove", "--force", wt])).ok;
}

/**
 * D514: what the computer that holds a copy says of it, right before a tidy decides: Ducter's or
 * not, there or not, files changed, commits nowhere else, its size. Read-only.
 */
export async function copyFacts(place: Place, dataDir: string, brief?: boolean): Promise<CopyFacts | undefined> {
  const p = repoOf(place);
  if (!p) return undefined;
  const wt = resolve(p.worktree!);
  if (!worktreesRootOf(wt, dataDir)) return { ours: false, exists: existsSync(wt), dirty: 0, unpushed: 0 };
  if (!existsSync(wt)) return { ours: true, exists: false, dirty: 0, unpushed: 0 };
  const status = await git(wt, ["status", "--porcelain", "--untracked-files=normal"]);
  if (!status.ok) return { ours: true, exists: true, dirty: 0, unpushed: null };
  const g = await copyGuards(wt, p.branch!);
  const dirty = status.out.split("\n").filter(Boolean).length + g.hidden;
  const unpushed = await unpushedCommits(wt, p.branch!, p.baseBranch);
  // D1214: a brief look is taken when a task stops: which commits, and no walk of the folder for its size.
  const commits = brief && unpushed ? (await onlyHere(wt, p.branch!, p.baseBranch, ["log", "-n", "6", "--format=%cd %s", "--date=format:%H:%M"]))?.split("\n").filter(Boolean) : undefined;
  const head = brief ? await git(wt, ["rev-parse", "HEAD"]) : undefined;
  const bytes = brief ? undefined : await sizeOnDisk(wt);
  return { ours: true, exists: true, dirty, unpushed, ...(head?.ok && head.out ? { head: head.out.trim() } : {}), ...(commits?.length ? { commits } : {}), ...(g.busy ? { busy: true } : {}), ...(g.otherBranch ? { otherBranch: g.otherBranch } : {}), ...(bytes !== undefined ? { bytes } : {}) };
}

/**
 * D514: what `git status` doesn't say but `git worktree remove` would lose, and a copy git is busy
 * in. busy: a rebase, merge, cherry-pick, revert or bisect halfway (its progress and any autostash
 * live only there), or the index locked. otherBranch: HEAD is on another branch than the task's (its
 * Continue would come back on the task's). hidden: files marked assume-unchanged or skip-worktree
 * (status never reports their changes; a sparse checkout's own marks don't count), and
 * repositories inside ignored folders (removal deletes ignored files without asking).
 */
export async function copyGuards(wt: string, branch: string): Promise<{ busy?: string; /** busy, because git couldn't read it at all. */ unread?: true; /** busy, because another git holds the index. */ locked?: true; otherBranch?: string; /** HEAD is on no branch. */ detached?: true; hidden: number }> {
  const paths = await git(wt, ["rev-parse", "--git-path", "rebase-merge", "--git-path", "rebase-apply", "--git-path", "MERGE_HEAD", "--git-path", "MERGE_AUTOSTASH", "--git-path", "CHERRY_PICK_HEAD", "--git-path", "REVERT_HEAD", "--git-path", "BISECT_LOG", "--git-path", "index.lock"]);
  if (!paths.ok) return { busy: "git couldn't read it", unread: true, hidden: 0 };
  const states = paths.out.split("\n").filter(Boolean).map((s) => resolve(wt, s));
  const lock = states.pop();
  if (states.some((s) => existsSync(s))) return { busy: "a rebase, merge or bisect is halfway there", hidden: 0 };
  if (lock && existsSync(lock)) return { busy: "its git index is locked", locked: true, hidden: 0 };
  const head = await git(wt, ["symbolic-ref", "--quiet", "HEAD"]);
  const on = head.ok ? head.out.replace(/^refs\/heads\//, "") : "";
  const otherBranch = on && on !== branch ? on : undefined;
  const sparse = (await git(wt, ["config", "--bool", "core.sparseCheckout"])).out === "true";
  const flagged = await git(wt, ["ls-files", "-v"]);
  // Lowercase tags are assume-unchanged; "S" is skip-worktree.
  let hidden = flagged.ok ? flagged.out.split("\n").filter((l) => /^[a-z] /.test(l) || (!sparse && /^S /.test(l))).length : 0;
  const ignored = await git(wt, ["status", "--porcelain", "--ignored=matching"]);
  if (ignored.ok)
    for (const l of ignored.out.split("\n")) {
      if (!l.startsWith("!! ")) continue;
      const rel = l.slice(3).replace(/^"|"$/g, "");
      if (rel.endsWith("/") && existsSync(join(wt, rel, ".git"))) hidden++;
    }
  return { ...(otherBranch ? { otherBranch } : {}), ...(on ? {} : { detached: true as const }), hidden };
}
