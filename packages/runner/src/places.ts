// Environment port (system.md): resolve a task's Place into a working directory.
//   repo   -> git worktree at <Ducter folder>/worktrees/<repo>/<slug> on branch ducter/<slug>
//             (D204, the visible ~/ducter: protocol/src/ducter-folder.ts; D198's naming; D522:
//             the slug is ASCII, written by the model, branch-name.ts). Tasks
//             from before keep their stored path (<dataDir>/worktrees/<repo>/<slug> or <taskId>)
//   folder -> the folder as given
//   none   -> scratch dir <dataDir>/scratch/<taskId>
//   browser-> scratch dir too; the browser is a cua-driver MCP sidecar (browser.ts)
import { mkdirSync, existsSync, readdirSync, realpathSync, rmdirSync, statSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import type { Warmed } from "./warm-copy.ts";
import type { FreshBase, MoveWhy, Place } from "@ducter/protocol";
import { gitEnv } from "@ducter/protocol/src/tool-env.ts";
import { ducterDataRefusal, ducterFolder, isDucterData, linkWorktrees, markDucterFolder, worktreesName } from "@ducter/protocol/src/ducter-folder.ts";
import { brokeOff, cloneRepo, cloneTarget } from "@ducter/protocol/src/clone.ts";
import { bringIn, startPoint } from "@ducter/protocol/src/copy.ts";
import { remoteKey } from "@ducter/protocol/src/clones.ts";
import { cutAtWordEnd } from "@ducter/protocol/src/names.ts";
import { fallbackBranch } from "./branch-name.ts";
import { slowOpen } from "./open-wait.ts";
import { expandTilde, isInside } from "@ducter/protocol/src/os-env.ts";

export function expandHome(p: string): string {
  return expandTilde(p, homedir());
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * D201: one readable name, in its words' own script. Letters, marks and digits of any script
 * stay (`\p{L}\p{M}\p{N}`; a path segment keeps `.`, `_` and `-` too); every run of anything
 * else is one `-`. NFC (as macOS stores names, so one name compares equal however it was typed);
 * never starts with `-`, `.` or a mark, never ends with `-` or `.`; at most `max` characters,
 * cut between graphemes and within 200 UTF-8 bytes (a file name holds 255). "" if nothing is left.
 */
export function nameSegment(s: string, opts: { path?: boolean; lowerAscii?: boolean; max?: number } = {}): string {
  let t = s.normalize("NFC");
  if (opts.lowerAscii) t = t.replace(/[A-Z]+/g, (m) => m.toLowerCase());
  t = t.replace(opts.path ? /[^\p{L}\p{M}\p{N}._-]+/gu : /[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^[-.\p{M}]+/u, "");
  const max = opts.max ?? 80;
  let out = "";
  let n = 0;
  let next = "";
  for (const { segment } of graphemes.segment(t)) {
    if (n >= max || Buffer.byteLength(out + segment) > 200) {
      next = segment;
      break;
    }
    out += segment;
    n++;
  }
  return cutAtWordEnd(out, next).replace(/[-.]+$/, "");
}


/**
 * D201: a title as one readable name in its own script, ASCII letters lowercased, at most 40
 * characters; `task` only when the title has no letter or digit at all. D522: no longer a new
 * task's branch (that is ASCII, branch-name.ts); a branch named before it keeps these words.
 */
export function slugify(title: string, max = 40): string {
  return nameSegment(title, { lowerAscii: true, max }) || "task";
}

export async function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string; err: string }> {
  // D102: git in the user's repo gets the basics and its own GIT_* settings, never Ducter's keys.
  // D415: and never an optional lock: Ducter's own reads (a status, a diff) don't refresh the
  // index, so they can't hold index.lock while a worktree is being made (hel, 2026-11-20).
  const p = Bun.spawn(["git", "-C", cwd, ...args], { env: { ...gitEnv(), GIT_OPTIONAL_LOCKS: "0" }, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { ok: code === 0, out: out.trim(), err: err.trim() };
}

export interface ResolvedPlace {
  place: Place; // with resolved fields filled in (worktree, branch, baseBranch, absolute paths)
  cwd: string;
  /** #309: this computer's Ducter data folder (scratch and evidence live under it). */
  dataDir?: string;
  /** D157: a task moved here from another computer: its branch comes from origin. */
  fetch?: boolean;
  /** D204: the Ducter folder the new worktree goes in (made and marked when it is provisioned). */
  folder?: string;
  /** D395: the repository is cloned into repoPath first (no computer had it). */
  clone?: { address: string; dataDir: string };
  /** D415: 清掉旧的再试 / Clear it and try again: a lock git left is removed when no git is running. */
  clearLock?: boolean;
  /**
   * D1127: the branch was here already, Ducter's own and empty (a start that failed): it begins again
   * at today's base. Only a new task's plan says so; checked once more as it is made.
   */
  renew?: true;
  /** D514: added back after its copy was tidied: a branch deleted here since but still on origin comes from there. */
  again?: boolean;
  /**
   * D908: more words to a finished task: when its work is already in its base (merged:
   * Ducter's record says its PR or branch merged), it carries on from the base as it is now (fresh-base.ts).
   */
  fresh?: { merged?: boolean };
}

/** What provisioning did beyond making the place there (an older worker answers nothing). */
export interface Provisioned {
  fresh?: FreshBase;
  /** D1148: a new working copy: what it got beyond git, and what it didn't. */
  warm?: Warmed;
}

/**
 * D395: a start that failed because of its place, read from its message (a worker's error comes
 * back as its words alone): no repository there, no folder, or a clone that failed.
 */
export function placeProblem(message: string): { why: PlaceWhy; path: string; download?: true } | undefined {
  const m = /^(?:Error: )?not a git repository: (.+)$/m.exec(message);
  if (m) return { why: "no_repo", path: m[1]!.trim() };
  const f = /^(?:Error: )?folder does not exist: (.+)$/m.exec(message);
  if (f) return { why: "no_folder", path: f[1]!.trim() };
  const c = /^(?:Error: )?couldn't clone ([^\s:]+)/m.exec(message) ?? /^(?:Error: )?cloned (\S+) into/m.exec(message);
  if (c) return { why: "clone_failed", path: c[1]!.trim(), ...(brokeOff(message) ? { download: true as const } : {}) };
  // D1127: git fetching what the place needs (a partial copy's files, a moved branch) lost its
  // connection. Only after Ducter's own lead: an agent's "unexpected disconnect" is not git's.
  if (/^(?:Error: )?(?:git worktree add failed: |couldn't download |couldn't fetch \S+ from origin: )/.test(message) && brokeOff(message)) return { why: "clone_failed", path: "", download: true };
  // D415: git said another git holds the repository (a lock file it found there).
  const l = /Unable to create '([^']+\.lock)': File exists/.exec(message) ?? /^(?:Error: )?the repository is busy: (.+)$/m.exec(message);
  if (l) return { why: "busy", path: l[1]!.trim() };
  // D472: a working folder that isn't there, as the agent's start or git said it (the folder a
  // task was to run in, missing on that computer: hel's /root/dev/mem read as "other" before).
  const g = /cannot change to '([^']+)': No such file or directory/.exec(message);
  if (g) return { why: "no_folder", path: g[1]!.trim() };
  const e = /ENOENT: no such file or directory, (?:chdir|uv_cwd|scandir|stat|lstat|realpath|posix_spawn)\b[^'\n]*'([^']+)'/.exec(message) ?? /no such file or directory \(cwd: ([^)]+)\)/i.exec(message);
  if (e && !/spawn \S+ ENOENT/.test(message)) return { why: "no_folder", path: e[1]!.trim() };
  return undefined;
}

export type PlaceWhy = "no_repo" | "no_folder" | "clone_failed" | "busy";
export type StartWhy = PlaceWhy | "agent" | "not_installed" | "signed_out" | "old" | "refuses_root" | "full" | "away" | "slow" | "other";

/**
 * D415: every start failure, read into a word the card can say: its place (above), the agent that
 * couldn't start (its program, a sign-in, its session), its computer gone away, or something else
 * (said plainly, with 再试一次). The card never shows a bare git or stack message.
 */
export function startProblem(message: string): { why: StartWhy; path: string; download?: true; copy?: true } {
  // D804, D1247: the agent didn't start, or answer its opening readbacks, in time (OAR: "claude did not
  // answer get_settings within 30000 ms, so effort high cannot be confirmed"): it was slow to open, not
  // its model or its settings at fault. Read first: its own stderr may follow, and says anything.
  if (slowOpen(message)) return { why: "slow", path: "" };
  const p = placeProblem(message);
  if (p) return p;
  // D1230: the browser there, never the agent, whatever words its fix has in it ("sudo", "spawn").
  if (/browser tasks are unavailable: /.test(message)) return { why: "other", path: "" };
  // D549: an agent that won't run as root (Claude Code's own check, or Ducter's pre-flight saying it):
  // nothing a retry, another place or a sign-in changes on that computer.
  if (/cannot be used with root\/sudo privileges|refuses to run as root/i.test(message)) return { why: "refuses_root", path: "" };
  // D1111: the disk there is full, in Ducter's words or the agent's own stderr (Codex says only "app-server exited" before it).
  if (/No space left on device|ENOSPC|disk is full/i.test(message)) return { why: "full", path: "" };
  // D1127: git couldn't make the working copy for any other reason: this copy's trouble, never the agent's.
  if (/^(?:Error: )?git worktree add failed: /.test(message)) return { why: "other", path: "", copy: true };
  if (/can't be reached|is offline|not connected|went away|disconnected/i.test(message)) return { why: "away", path: "" };
  // D472: the common agent failures have their own word and their own fix (install it there, sign
  // in there, update that computer's Ducter), so "other" is what is truly unknown.
  if (/\bis not installed\b|command not found|spawn \S+ ENOENT|not found on PATH|needs node or the \S+ command on PATH/i.test(message)) return { why: "not_installed", path: "" };
  if (/not (?:signed|logged) in|please (?:sign|log) ?in|\b(?:sign|log) ?in (?:required|again|first)|unauthori[sz]ed|\b401\b|invalid (?:api key|credentials)|authentication (?:failed|required)|failed to authenticate|log ?in (?:has )?(?:expired|reached its time limit)|credentials? (?:expired|missing)/i.test(message)) return { why: "signed_out", path: "" };
  if (/unknown op \w+|runs an older Ducter|needs a newer Ducter|unknown harness|harness \S+ is not supported/i.test(message)) return { why: "old", path: "" };
  if (/session|harness|exited as it started|not installed|command not found|ENOENT|spawn|signed? in|log ?in|auth|api key|quota|rate.?limit/i.test(message)) return { why: "agent", path: "" };
  return { why: "other", path: "" };
}

/** D395: a place that can't be used as it is: the reason in a word, for the task's card. */
export class PlaceError extends Error {
  override name = "PlaceError";
  constructor(
    readonly why: PlaceWhy,
    readonly path: string,
    message: string,
  ) {
    super(message);
  }
}

/** D812 (D807): a move's place there refused, with the reason code the clients say in their own words. */
export class MoveError extends Error {
  override name = "MoveError";
  constructor(
    readonly why: MoveWhy,
    message: string,
  ) {
    super(message);
  }
}

/**
 * D812: why a move's place there was refused, as a code. Here the error carries it; a worker's
 * comes back as its words alone (as placeProblem reads a start's), so its own sentences above are
 * read: the same ones planMove and catchUp say, on a worker of any version since D807.
 */
export function moveProblem(err: unknown): MoveWhy {
  if (err instanceof MoveError) return err.why;
  if (err instanceof PlaceError) return err.why === "no_repo" ? "no_repo" : "other";
  const m = err instanceof Error ? err.message : String(err);
  if (placeProblem(m)?.why === "no_repo") return "no_repo";
  if (/ has no origin, so it isn't a copy of | is a copy of .+, not of /.test(m)) return "other_origin";
  if (/ here and on origin have each moved on/.test(m)) return "diverged";
  return "other";
}

/** D207: a place in Ducter's own data folder, refused before the task exists. */
export class DucterDataError extends Error {
  override name = "DucterDataError";
  constructor(readonly path: string) {
    super(ducterDataRefusal(path));
  }
}

/**
 * D1127: a place that says "clone it" on a computer that has the repository already (the home's
 * question timed out, or it is an older one): that computer's own copy, from the project's default
 * branch when no base was named.
 */
export async function withOwnCopy<P extends Place | undefined>(place: P, own: (address: string) => Promise<{ path: string; defaultBranch?: string } | undefined>): Promise<P> {
  if (place?.kind !== "repo" || !place.clone || (place.worktree && existsSync(expandHome(place.worktree))) || (await isCopyOf(resolve(expandHome(place.repoPath)), place.clone))) return place;
  const c = await own(place.clone).catch(() => undefined);
  if (!c) return place;
  const { clone: _c, ...rest } = place;
  const baseBranch = place.baseBranch ?? c.defaultBranch;
  return { ...rest, repoPath: c.path, ...(baseBranch ? { baseBranch } : {}) } as P;
}

/** Whether the folder is a copy of that repository, by the origin written in it. */
async function isCopyOf(repoPath: string, address: string): Promise<boolean> {
  if (!existsSync(repoPath)) return false;
  const url = await git(repoPath, ["config", "--get", "remote.origin.url"]);
  return url.ok && remoteKey(url.out) === remoteKey(address);
}

/**
 * D395, D1127: where the repository of a place that says "clone it" is on this computer: the folder
 * it names when that is a copy of it, else the one the clone makes (or made). A folder of the same
 * name holding another repository is never it.
 */
async function cloneSpot(p: { repoPath: string; clone?: string; worktree?: string }, dataDir: string): Promise<string> {
  const at = resolve(expandHome(p.repoPath));
  // A working copy already made belongs to its repository, whatever that one's origin says by now.
  if (!p.clone || (existsSync(at) && p.worktree && existsSync(expandHome(p.worktree))) || (await isCopyOf(at, p.clone))) return at;
  const target = cloneTarget(p.clone, { dataDir });
  if (!target && existsSync(at)) throw new PlaceError("clone_failed", at, `couldn't clone ${p.clone}: ${at} holds another repository`);
  return target ?? at;
}

/** Decide paths and names without touching the disk (used for task_open). */
export async function planPlace(place: Place | undefined, taskId: string, title: string, dataDir: string): Promise<ResolvedPlace> {
  const p = place ?? { kind: "none" };
  switch (p.kind) {
    case "none":
      return { place: p, cwd: join(dataDir, "scratch", taskId), dataDir };
    case "folder": {
      const path = resolve(expandHome(p.path));
      if (isDucterData(path, dataDir)) throw new DucterDataError(path);
      return { place: { ...p, path }, cwd: path, dataDir };
    }
    case "repo": {
      // D395: cloned here first: the folder the clone makes (or this computer's copy already there).
      const repoPath = await cloneSpot(p, dataDir);
      if (isDucterData(repoPath, dataDir)) throw new DucterDataError(repoPath);
      // Whether Open draft PR can work at all (fresh-user QA: offered on a repo with no origin).
      const hasRemote = existsSync(repoPath) ? { hasRemote: (await git(repoPath, ["remote", "get-url", "origin"])).ok } : {};
      if (p.worktree) {
        const wt = resolve(expandHome(p.worktree));
        if (isDucterData(wt, dataDir)) throw new DucterDataError(wt);
        return { place: { ...p, repoPath, worktree: wt, ...hasRemote }, cwd: wt, dataDir };
      }
      let baseBranch = p.baseBranch;
      if (!baseBranch && existsSync(repoPath)) {
        const head = await git(repoPath, ["rev-parse", "--abbrev-ref", "HEAD"]);
        baseBranch = head.ok && head.out !== "HEAD" ? head.out : undefined;
      }
      // D415: a name already there is used again only when it carries nothing (a start that failed).
      // D522: the runner names a new task's branch first (the model's ASCII words, branch-name.ts);
      // one that reaches here unnamed gets the ASCII fallback, never the title's own script.
      const want = p.branch ?? fallbackBranch(taskId);
      const branch = existsSync(repoPath) ? await freeBranch(repoPath, want, baseBranch) : want;
      const renew = existsSync(repoPath) && (await emptyOwn(repoPath, branch, baseBranch));
      void title;
      const folder = ducterFolder({ dataDir }).path;
      const worktree = worktreeFor(dataDir, repoPath, branch, folder);
      return { place: { ...p, repoPath, worktree, branch, baseBranch, ...hasRemote }, cwd: worktree, dataDir, folder, ...(renew ? { renew } : {}), ...(p.clone && !existsSync(repoPath) ? { clone: { address: p.clone, dataDir } } : {}) };
    }
    case "browser":
      // The browser itself is a sidecar (browser.ts); the task also gets a scratch dir.
      return { place: { ...p, device: p.device || "local", profile: p.profile || "default" }, cwd: join(dataDir, "scratch", taskId), dataDir };
  }
}

/**
 * D807: a task moved here from another computer, planned and proven before anything changes
 * (the computer it leaves still has it). The folder must be a repository here, of the task's origin
 * when it is known (or a clone of it planned); anything else throws, and the move doesn't happen.
 * The task keeps its own branch: a working copy here already on it is used again, else a new one is
 * made on that branch (provisionPlace brings it up to origin's commit). Never a new branch name.
 */
export async function planMove(place: Place, taskId: string, title: string, dataDir: string, o: { origin?: string } = {}): Promise<ResolvedPlace> {
  if (place.kind !== "repo" || !place.branch) return { ...(await planPlace(place, taskId, title, dataDir)), fetch: true };
  const p = place;
  const branch = p.branch!;
  const repoPath = await cloneSpot(p, dataDir);
  if (isDucterData(repoPath, dataDir)) throw new DucterDataError(repoPath);
  const folder = ducterFolder({ dataDir }).path;
  if (p.clone && !existsSync(repoPath)) {
    const worktree = worktreeFor(dataDir, repoPath, branch, folder);
    return { place: { ...p, repoPath, worktree, branch }, cwd: worktree, dataDir, folder, fetch: true, clone: { address: p.clone!, dataDir } };
  }
  if (!existsSync(repoPath) || !(await git(repoPath, ["rev-parse", "--show-toplevel"])).ok) throw new PlaceError("no_repo", repoPath, `not a git repository: ${repoPath}`);
  const url = await git(repoPath, ["remote", "get-url", "origin"]);
  if (o.origin) {
    const want = remoteKey(o.origin);
    if (!url.ok) throw new MoveError("other_origin", `${repoPath} has no origin, so it isn't a copy of ${want}`);
    const got = remoteKey(url.out);
    if (want && got !== want) throw new MoveError("other_origin", `${repoPath} is a copy of ${got || "another repository"}, not of ${want}`);
  }
  // Its own working copy here, still on its branch: used again as it is.
  const list = await git(repoPath, ["worktree", "list", "--porcelain"]);
  const held = list.ok ? list.out.split("\n\n").map((b) => ({ path: /^worktree (.+)$/m.exec(b)?.[1], branch: /^branch refs\/heads\/(.+)$/m.exec(b)?.[1] })).find((w) => w.branch === branch && w.path && existsSync(w.path)) : undefined;
  const worktree = held?.path ?? worktreeFor(dataDir, repoPath, branch, folder);
  return { place: { ...p, repoPath, worktree, branch, hasRemote: url.ok }, cwd: worktree, dataDir, ...(held ? {} : { folder }), fetch: true };
}

/**
 * D807: a moved task's branch here brought up to origin's: fetched (a failure is fine when the
 * branch is here already), made here from origin's when it isn't, fast-forwarded when origin is
 * ahead (in its working copy when one holds it). A branch that went its own way here and on origin
 * is refused; one ahead of origin stays as it is.
 */
async function catchUp(repoPath: string, branch: string, worktree: string | undefined): Promise<void> {
  const remote = `refs/remotes/origin/${branch}`;
  const got = await git(repoPath, ["fetch", "origin", `+refs/heads/${branch}:${remote}`]);
  const local = await git(repoPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
  if (!got.ok) {
    if (local.ok) return;
    throw new Error(`couldn't fetch ${branch} from origin: ${got.err.split("\n")[0]}`);
  }
  const theirs = await git(repoPath, ["rev-parse", "--verify", "--quiet", remote]);
  if (!local.ok) {
    const made = await git(repoPath, ["branch", "--no-track", branch, remote]);
    if (!made.ok) throw new Error(`couldn't make ${branch} here from origin's: ${made.err.split("\n")[0]}`);
    return;
  }
  if (!theirs.ok || theirs.out === local.out) return;
  if ((await git(repoPath, ["merge-base", "--is-ancestor", remote, `refs/heads/${branch}`])).ok) return; // ahead here: kept
  if (!(await git(repoPath, ["merge-base", "--is-ancestor", `refs/heads/${branch}`, remote])).ok) throw new MoveError("diverged", `${branch} here and on origin have each moved on, so it can't simply carry on from either`);
  const ff = worktree ? await git(worktree, ["merge", "--ff-only", "-q", remote]) : await git(repoPath, ["update-ref", `refs/heads/${branch}`, theirs.out, local.out]);
  if (!ff.ok) throw new Error(`couldn't bring ${branch} up to origin's ${theirs.out.slice(0, 7)}: ${ff.err.split("\n")[0]}`);
}

/** A branch of Ducter's own that was never pushed and has no commit past its base. */
async function emptyOwn(repoPath: string, branch: string, base?: string): Promise<boolean> {
  const has = async (ref: string) => (await git(repoPath, ["rev-parse", "--verify", "--quiet", ref])).ok;
  if (!branch.startsWith("ducter/") || !(await has(`refs/heads/${branch}`)) || (await has(`refs/remotes/origin/${branch}`))) return false;
  // It may have started from origin's base, ahead of the local one.
  const origins = base && (await has(`refs/remotes/origin/${base}`)) ? [`refs/remotes/origin/${base}`] : [];
  const ahead = await git(repoPath, ["rev-list", "--count", `refs/heads/${branch}`, "--not", base ?? "HEAD", ...origins]);
  return ahead.ok && ahead.out === "0";
}

/**
 * D415: the branch a new task gets. Free: used as is. Already there but Ducter's own, never pushed
 * and carrying nothing (what a start that failed left behind): used again, from today's base
 * (`renew`, D1127). Any other name already there (checked out, with work on it, the person's own):
 * the next free `-2`, `-3`, never someone else's; one that is exactly at the start point is used.
 */
export async function freeBranch(repoPath: string, want: string, base?: string): Promise<string> {
  const list = await git(repoPath, ["worktree", "list", "--porcelain"]);
  const out = new Set(list.ok ? [...list.out.matchAll(/^branch refs\/heads\/(.+)$/gm)].map((m) => m[1]!) : []);
  const usable = async (b: string) => {
    if (out.has(b) || plannedBranches.has(`${repoPath}|${b}`)) return false;
    const at = await git(repoPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${b}`]);
    if (!at.ok || (await emptyOwn(repoPath, b, base))) return true;
    return at.out === (await startPoint(repoPath, base))?.sha;
  };
  let name = want;
  for (let n = 2; !(await usable(name)) && n < 100; n++) name = `${want}-${n}`;
  plannedBranches.add(`${repoPath}|${name}`);
  if (plannedBranches.size > 256) plannedBranches.delete(plannedBranches.values().next().value!);
  return name;
}
/** Branches planned in this process and not made yet: two tasks planned at once never share one. */
const plannedBranches = new Set<string>();

/** Paths planned in this process and not yet on disk: two tasks planned at once never share one. */
const planned = new Set<string>();

/** One path segment a person can read (D201: letters and digits of any script, `.`, `_`, `-`); never empty, `.` or `..`. */
function segment(s: string): string {
  return nameSegment(s, { path: true }) || "task";
}

/**
 * A name already taken in `dir`: on disk or planned in this process. APFS matches case and
 * Unicode form by itself; a case- and form-sensitive disk (ext4) doesn't, so the names there
 * are compared NFC too (two spellings of one title never get two folders that look the same).
 */
function taken(dir: string, name: string): boolean {
  const path = join(dir, name);
  if (existsSync(path) || planned.has(path)) return true;
  try {
    return readdirSync(dir).some((n) => n.normalize("NFC") === name);
  } catch {
    return false;
  }
}

/**
 * D198, D204: a new task's worktree is <Ducter folder>/worktrees/<repo name>/<branch slug>, so an
 * editor's recent list or Finder says which task it is. The slug is the branch's part after
 * `ducter/`; a path already there (on disk or planned) gets `-2`, `-3`. archiveWorktree removes
 * only what Ducter made (worktreesRootOf). `folder` defaults to this computer's Ducter folder.
 */
export function worktreeFor(dataDir: string, repoPath: string, branch: string, folder = ducterFolder({ dataDir }).path): string {
  linkWorktrees(folder);
  const dir = join(folder, worktreesName(), segment(basename(repoPath)));
  const base = segment(branch.replace(/^ducter\//, ""));
  let name = base;
  for (let n = 2; taken(dir, name); n++) name = `${base}-${n}`;
  const path = join(dir, name);
  planned.add(path);
  if (planned.size > 256) planned.delete(planned.values().next().value!);
  return path;
}

/** An address with any user:password@ (a token in a URL) taken out, so it can stand in a brief. */
function plainAddress(url: string): string {
  return url.trim().replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, "$1");
}

/**
 * D939 (research/304 row 16): an Auto's repository work is always a fresh clone, never the
 * person's own copy (their checkout carries their hooks, config, branches and uncommitted work;
 * on 2026-12-09 a task opened for mem-release worked in the author's ~/dev/nowledge-mem). A repo
 * place becomes the task's scratch folder on the same computer, and the brief's first line says
 * what to clone there: the place's clone address, else the local copy's origin (read here, its
 * credentials left out), else the task reads the origin itself. Any other place is kept.
 */
export async function autoFreshClone(place: Place): Promise<{ place: Place; line?: string }> {
  if (place.kind !== "repo") return { place };
  const device = place.device && place.device !== "local" ? place.device : undefined;
  let addr = place.clone ? (/^[\w.-]+\/[\w.-]+$/.test(place.clone) ? `https://github.com/${place.clone}.git` : plainAddress(place.clone)) : undefined;
  const path = expandHome(place.repoPath);
  if (!addr && !device && existsSync(path)) {
    const r = await git(path, ["config", "--get", "remote.origin.url"]).catch(() => undefined);
    if (r?.ok && r.out) addr = plainAddress(r.out);
  }
  const what = addr ? `\`git clone ${addr}\`` : `a clone of the repository whose origin \`git -C ${place.repoPath} remote get-url origin\` names`;
  const line = `This is an Auto's work, so its repository work happens in a fresh clone, never in the person's own copy: make ${what} inside your working folder and work, commit and push only there. Never work in, commit to or push from ${place.repoPath}.`;
  return { place: { kind: "none", ...(device ? { device } : {}) }, line };
}

/** Working directory of an already-planned place (task recovery after a restart). */
export function cwdOf(p: Place, taskId: string, dataDir: string): string {
  switch (p.kind) {
    case "repo":
      return p.worktree ?? p.repoPath;
    case "folder":
      return p.path;
    default:
      return join(dataDir, "scratch", taskId);
  }
}

/**
 * Create the directory / worktree. Throws with git's message on failure. `going` hears that a
 * download gets somewhere (D1127), whoever asked for the place first.
 */
export function provisionPlace(r: ResolvedPlace, going?: () => void): Promise<Provisioned | void> {
  if (r.place.kind !== "repo") return provisionNow(r, () => {});
  // D1126: the home asks again after a reconnect while this computer is still making the place (a
  // clone takes minutes): the one being made is the answer, never a second one beside it.
  const now = provisioning.get(r.cwd);
  if (now) {
    if (going) now.hear.add(going);
    return now.done;
  }
  const hear = new Set(going ? [going] : []);
  const done = provisionNow(r, () => hear.forEach((f) => f())).finally(() => provisioning.delete(r.cwd));
  provisioning.set(r.cwd, { done, hear });
  return done;
}
const provisioning = new Map<string, { done: Promise<Provisioned | void>; hear: Set<() => void> }>();

async function provisionNow(r: ResolvedPlace, going: () => void): Promise<Provisioned | void> {
  const p = r.place;
  if (p.kind === "none" || p.kind === "browser") {
    mkdirSync(r.cwd, { recursive: true });
    return;
  }
  if (p.kind === "folder") {
    if (!existsSync(r.cwd)) throw new PlaceError("no_folder", r.cwd, `folder does not exist: ${r.cwd}`);
    return;
  }
  if (p.kind === "repo") {
    // D908: a finished task's work already in its base: carried on from the base as it is now.
    if (r.fresh && p.branch && !r.fetch && existsSync(p.repoPath)) {
      const { freshBase } = await import("./fresh-base.ts");
      const fresh = await freshBase(r, r.fresh);
      if (fresh) return { fresh };
    }
    if (existsSync(r.cwd) && !r.fetch) return; // explicit or already-created worktree
    // D395: no computer had it: cloned here first, into the Ducter folder, with this computer's own git.
    // D1126: a reconnect sends the place alone; the place itself says it is a clone.
    const clone = r.clone ?? (p.clone && r.dataDir ? { address: p.clone, dataDir: r.dataDir } : undefined);
    if (r.clone && existsSync(p.repoPath) && !(await isCopyOf(p.repoPath, r.clone.address))) throw new PlaceError("clone_failed", p.repoPath, `couldn't clone ${r.clone.address}: ${p.repoPath} holds another repository now`);
    if (clone && !existsSync(p.repoPath)) {
      const c = await cloneRepo(clone.address, { dataDir: clone.dataDir, onProgress: going });
      if (!c.ok) throw new PlaceError("clone_failed", p.repoPath, `couldn't clone ${clone.address}: ${c.message}`);
      if (resolve(c.path) !== resolve(p.repoPath)) throw new PlaceError("clone_failed", p.repoPath, `cloned ${clone.address} into ${c.path}, not ${p.repoPath}`);
    }
    const top = await git(p.repoPath, ["rev-parse", "--show-toplevel"]);
    if (!top.ok) throw new PlaceError("no_repo", p.repoPath, `not a git repository: ${p.repoPath}`);
    // D157: moved here from another computer: the pushed branch is the work (E3). D807: its
    // own working copy here (moved back) is caught up in place.
    if (r.fetch && p.branch) await catchUp(p.repoPath, p.branch, existsSync(r.cwd) ? r.cwd : undefined);
    if (existsSync(r.cwd)) return;
    if (r.folder && inDucterFolder(r.cwd, r.folder)) markDucterFolder(r.folder);
    mkdirSync(join(r.cwd, ".."), { recursive: true });
    // D415: a lock another git holds for a moment (an editor's status, a reader of the new
    // worktree) is waited out; one a dead git left is cleared when no git is running; only a lock
    // that stays is the card's 仓库正忙 / The repository is busy, with 清掉旧的再试.
    let last = "";
    let ready = "";
    for (let attempt = 0; attempt < LOCK_TRIES; attempt++) {
      // An empty branch a failed start left begins again at the start point (-B, which git refuses for
      // a branch checked out anywhere). One that got work since the plan is left alone: -b fails on it.
      const again = !!r.renew && !!p.branch && (await emptyOwn(p.repoPath, p.branch, p.baseBranch));
      const branchExists = !r.renew && p.branch ? (await git(p.repoPath, ["rev-parse", "--verify", "--quiet", `refs/heads/${p.branch}`])).ok : false;
      // D514: a tidied task's branch, gone here but pushed: its work is on origin, never a fresh branch off the base.
      const pushed = !branchExists && r.again && p.branch ? (await git(p.repoPath, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${p.branch}`])).ok : false;
      // D1127: new work starts from the newer of the local base and origin's.
      const start = branchExists || pushed ? undefined : await startPoint(p.repoPath, p.baseBranch);
      const args = branchExists
        ? ["worktree", "add", r.cwd, p.branch!]
        : ["worktree", "add", r.cwd, again ? "-B" : "-b", p.branch!, ...(pushed ? [`origin/${p.branch}`] : start && !start.said ? ["--no-track", start.sha] : [p.baseBranch ?? "HEAD"])];
      const from = branchExists ? `refs/heads/${p.branch}` : pushed ? `origin/${p.branch}` : start?.sha;
      if (from && from !== ready) {
        const got = await bringIn(p.repoPath, from, { onProgress: going });
        // Refused for another reason: git may still get them its own way as it makes the copy.
        if (!got.ok && brokeOff(got.err)) throw new PlaceError("clone_failed", p.repoPath, `couldn't download what ${p.repoPath} still lacks of ${start?.ref ?? p.branch}: ${got.err}`);
        ready = from;
        going();
      }
      const res = await git(p.repoPath, args);
      // The branch is on disk now (or the add failed for good): git says from here whether it is taken.
      plannedBranches.delete(`${p.repoPath}|${p.branch}`);
      if (res.ok) {
        going();
        // D1148: what git ignores and the work needs. Only a copy that was just made for a new branch or a move.
        const { warmCopy } = await import("./warm-copy.ts");
        const warm = await warmCopy(p.repoPath, r.cwd);
        return warm ? { warm } : undefined;
      }
      last = res.err;
      const lock = lockIn(res.err);
      if (!lock) throw new Error(`git worktree add failed: ${res.err}`);
      // What the failed add left of Ducter's own: an empty folder (git removes its own record). The
      // person's other worktree records are theirs: never pruned from here.
      try {
        if (existsSync(r.cwd) && !existsSync(join(r.cwd, ".git")) && readdirSync(r.cwd).length === 0) rmdirSync(r.cwd);
      } catch {}
      const cleared = await clearStaleLock(lock, { force: !!r.clearLock });
      if (attempt < LOCK_TRIES - 1) await Bun.sleep(cleared ? 50 : LOCK_WAIT_MS * (attempt + 1));
    }
    const lock = lockIn(last) ?? p.repoPath;
    throw new PlaceError("busy", lock, `the repository is busy: ${lock}`);
  }
}

const lockIn = (err: string) => /Unable to create '([^']+\.lock)': File exists/.exec(err)?.[1];

/** D415: how many times a worktree add meets a lock before the card says the repository is busy. */
export const LOCK_TRIES = 4;
export const LOCK_WAIT_MS = 400;
/** A lock older than this, with no git running, was left by a git that died: cleared by itself. */
export const STALE_LOCK_MS = 10 * 60_000;

/** D684 (#270): is a working folder inside the Ducter folder (the marker's rule), by the platform's paths. */
export function inDucterFolder(cwd: string, folder: string, platform: NodeJS.Platform | string = process.platform): boolean {
  return isInside(cwd, folder, platform);
}

/** Is a git running on this computer now (whatever lock it holds is never cleared)? */
export async function gitRunning(platform: NodeJS.Platform | string = process.platform): Promise<boolean> {
  try {
    // Windows has no pgrep: tasklist's CSV names git.exe while one runs.
    if (platform === "win32") {
      const p = Bun.spawn(["tasklist", "/FI", "IMAGENAME eq git.exe", "/FO", "CSV", "/NH"], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
      const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
      if (code !== 0) return true;
      return /"git\.exe"/i.test(out);
    }
    const p = Bun.spawn(["pgrep", "-x", "git"], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
    const [out, code] = await Promise.all([new Response(p.stdout).text(), p.exited]);
    if (code > 1) return true; // pgrep itself failed: assume one is, and never clear
    return out.trim().length > 0;
  } catch {
    return true;
  }
}

/**
 * D415: clear a lock git left, only when it is safe: a `.lock` file inside a repository's git folder,
 * no git running on this computer, and either old (STALE_LOCK_MS: its git died long ago) or the
 * person tapped 清掉旧的再试 (`force`). Only that file, never while a git could be holding it.
 * True when it was cleared (or is gone already).
 */
export async function clearStaleLock(lock: string, o: { force?: boolean; now?: number; running?: () => Promise<boolean> } = {}): Promise<boolean> {
  if (!lock.endsWith(".lock") || !/\/\.git\//.test(lock)) return false;
  let at: number;
  try {
    at = statSync(lock).mtimeMs;
  } catch {
    return true; // gone already: the next try goes ahead
  }
  if (!o.force && (o.now ?? Date.now()) - at < STALE_LOCK_MS) return false;
  if (await (o.running ?? gitRunning)()) return false;
  try {
    unlinkSync(lock);
    return true;
  } catch {
    return false;
  }
}

export function realpathOr(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}
