// D939 (research/304 row 6): push-for-the-task (D780's Go) from a fresh clone in the task's own
// scratch folder. On 2026-12-09 the Go on mem-release's push failed with "This task has no branch
// of its own to push": the task had cloned the repository into its scratch folder (a `none`
// place), as an Auto's work should (row 16), so Ducter knew no branch for it.
//
// Now the task's question carries the clone's folder and branch (report_to_main `repo_dir`,
// `branch`), and on the person's own Go Ducter pushes that branch from that folder through its
// own git and environment, never the task's (no DUCTER_UNTRUSTED, no gate, no task-set hooks).
// Everything in that folder was written by a task that started from untrusted content, so it is
// checked before anything runs there that could act on it:
//   - the folder resolves (symlinks followed) inside the task's scratch folder, and so do the
//     repository's top and its git directory (a worktree of the person's own copy is refused);
//   - its own git config holds nothing that runs a program or sends elsewhere (at any level the clone can write; ssh/askpass
//     commands, hooks, credential helpers, url rewrites, push URLs, includes, http settings);
//   - its origin is a GitHub repository, and the push goes to that address itself (the person's
//     own global git config still applies, as for any push of theirs);
//   - the branch is a plain branch name that exists there, never `main`, `master`, `trunk` or
//     `develop`, never the remote's default branch (into an empty repository, by a Go that said so, any: it has none);
//   - the push itself is Ducter's one push (one-push.ts, D1277): that branch to that address, never
//     forced, no tags, and no hooks at all.
// A PR (step pr_open) is then opened by gh against that repository (`--repo`, `--head`), a draft.
// A branch already on GitHub at the clone's commit (the task pushed it itself, a ref its Auto's
// file allows, D939 A) isn't pushed again: the PR is opened for it as it is. On a worker the same
// runs there (worker-host `clonePush`), against that computer's own scratch folder.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { FirstPush } from "@ducter/protocol/src/untrusted.ts";
import { ghEnv } from "@ducter/protocol/src/tool-env.ts";
import { isInside } from "@ducter/protocol/src/os-env.ts";
import { git } from "./places.ts";
import { notSent, type ActionResult } from "./integrate.ts";
import { homeLimit, type Limit } from "./long-git.ts";
import { placesOwn, pushTarget, sendBranch, settingsOf, type PushTo, type Sent } from "./one-push.ts";

/** Where a task's own clone is, as its question named it. */
export interface CloneAt {
  dir: string;
  branch: string;
}

/** Branches that are a repository's own, never a task's. */
const SHARED_BRANCHES = new Set(["main", "master", "trunk", "develop"]);

/** Local git config keys that run a program, rewrite where a push goes, or pull in more config. */
const RISKY_CONFIG = /^(?:core\.(?:sshcommand|hookspath|fsmonitor|askpass|gitproxy|alternaterefscommand)|credential\.|url\.|include\.|includeif\.|http\.|https\.|protocol\.|push\.|ssh\.|remote\.[^\n]*\.(?:pushurl|receivepack|uploadpack|proxy|vcs|mirror|push))/i;

/** A GitHub `owner/repo` and the address to push to, from an origin URL; undefined for anything else. */
export function githubOrigin(url: string): { repo: string; address: string } | undefined {
  const u = url.trim();
  const m =
    u.match(/^https:\/\/(?:[^@/]*@)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i) ??
    u.match(/^git@github\.com:([\w.-]+)\/([\w.-]+?)(?:\.git)?$/i) ??
    u.match(/^ssh:\/\/git@github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  if (!m) return undefined;
  const repo = `${m[1]}/${m[2]}`;
  // The same scheme the clone used (its sign-in route), never a token the URL carried.
  return { repo, address: u.startsWith("https:") ? `https://github.com/${repo}.git` : `git@github.com:${repo}.git` };
}

/** A branch name Ducter will push for a task: plain, never an option, never a shared branch. */
export function plainBranch(b: string, /** Into an empty repository: it has no branch of its own yet. */ first = false): boolean {
  if (!/^[A-Za-z0-9._/-]+$/.test(b) || b.startsWith("-") || b.startsWith("/") || b.endsWith("/") || b.endsWith(".lock")) return false;
  if (b.includes("..") || b.includes("//") || b.split("/").some((s) => !s || s.startsWith("."))) return false;
  return first || !SHARED_BRANCHES.has(b.toLowerCase());
}

const real = (p: string): string | undefined => {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
};

async function gh(cmd: string[], cwd: string, bin: string): Promise<{ ok: boolean; out: string; err: string }> {
  try {
    const p = Bun.spawn([bin, ...cmd], { cwd, env: ghEnv(), stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    return { ok: code === 0, out: out.trim(), err: err.trim() };
  } catch (err) {
    return { ok: false, out: "", err: (err as Error).message };
  }
}

/** The task's own clone, everything it wrote there checked, and the GitHub repository it is of; or why it isn't one Ducter pushes from. */
async function ownClone(at: CloneAt, scratchDir: string, first?: FirstPush): Promise<{ topReal: string; gh0: { repo: string; address: string } } | string> {
  if (!plainBranch(at.branch, first === "empty")) return `${at.branch || "That branch"} isn't a branch of the task's own that Ducter pushes: nothing was pushed.`;
  const scratch = real(scratchDir);
  const dir = real(resolve(scratchDir, at.dir));
  if (!scratch || !dir || !isInside(dir, scratch)) return "That folder isn't inside this task's own scratch folder: nothing was pushed.";
  const top = await git(dir, ["rev-parse", "--show-toplevel"]);
  const gitDir = await git(dir, ["rev-parse", "--absolute-git-dir"]);
  const topReal = top.ok ? real(top.out) : undefined;
  const gitDirReal = gitDir.ok ? real(gitDir.out) : undefined;
  if (!topReal || !gitDirReal || !isInside(topReal, scratch) || !isInside(gitDirReal, topReal)) return "That folder isn't a clone of the task's own (its repository must be inside the task's scratch folder): nothing was pushed.";
  // At every level the clone itself can hold: its config, its worktree's, a file either includes.
  const settings = await settingsOf(topReal);
  const risky = settings ? placesOwn(settings).map((s) => s.key).filter((k) => RISKY_CONFIG.test(k)) : ["(unreadable)"];
  if (risky.length) return `The clone's own git settings change how a push runs or where it goes (${risky.slice(0, 3).join(", ")}): nothing was pushed.`;
  const origin = await git(topReal, ["config", "--local", "--get", "remote.origin.url"]);
  const gh0 = origin.ok ? githubOrigin(origin.out) : undefined;
  return gh0 ? { topReal, gh0 } : "The clone's origin isn't a GitHub repository: nothing was pushed.";
}

/** D1277: the repository a push from the task's clone would go to; undefined: it isn't one Ducter pushes from. */
export async function cloneTarget(at: CloneAt, scratch: string): Promise<PushTo> {
  const branch = at.branch.trim();
  const c = await ownClone({ ...at, branch }, scratch, "empty");
  if (typeof c === "string") return { why: c.replace(/: nothing was pushed\.$/, "") };
  const goes = await pushTarget(c.topReal, branch, c.gh0.address);
  return { ...(goes.to && !plainBranch(branch, goes.first === "empty") ? { why: `${branch} isn't a branch of the task's own` } : goes), dir: c.topReal };
}

/**
 * Push the task's own clone's branch (and, with `pr`, open a draft PR for it), on the person's
 * Go. Refuses plainly, with nothing sent, when any check above fails.
 */
export async function pushFromClone(at: CloneAt, o: { scratch: string; pr?: { title?: string; body?: string }; gh?: string; limit?: Limit; /** Only to this repository. */ to?: string; /** What they were told of it (one-push.ts). */ first?: FirstPush }): Promise<ActionResult> {
  const branch = at.branch.trim();
  const c = await ownClone({ ...at, branch }, o.scratch, o.first);
  if (typeof c === "string") return { ok: false, message: c };
  const { topReal, gh0 } = c;
  // D1277: the one push. Never the remote's default branch, no hook of the clone's; a branch already on GitHub at the
  // clone's commit (the task pushed a ref its Auto's file allows, D939 A) isn't pushed again: the PR is opened for it as it is.
  const sent: Sent = await sendBranch({ cwd: topReal, branch, address: gh0.address, ...(o.to ? { to: o.to } : {}), ...(o.first ? { first: o.first } : {}), limit: o.limit ?? homeLimit() }).catch((err: Error) => ({ ok: false, why: "git", err: err.message }));
  if (!sent.ok) {
    if (sent.why === "elsewhere") return notSent(branch, sent.err);
    if (sent.why === "no_branch") return { ok: false, message: `The clone has no branch ${branch}: nothing was pushed. Commit on it first.` };
    if (sent.why === "trust") return { ok: false, message: `Pushing ${branch} to ${gh0.repo} failed: ${sent.err}.` };
    if (sent.why === "own") return { ok: false, message: `${branch} is ${gh0.repo}'s own branch, not this task's: nothing was pushed.` };
    if (sent.why === "unseen") return { ok: false, message: `${branch} went to ${gh0.repo}, but GitHub doesn't show it at the task's commit${sent.err ? ` (${sent.err})` : ""}.` };
    return { ok: false, message: `Pushing ${branch} to ${gh0.repo} failed: ${sent.err.split("\n").find((l) => l.trim()) ?? "git push failed"}` };
  }
  const { sha, already } = sent;
  const on = already ? `${branch} is already on ${gh0.repo} at the task's commit` : `${branch} is pushed to ${gh0.repo}`;
  if (!o.pr) {
    return { ok: true, message: already ? `${on}; there was nothing more to push.` : `Pushed ${branch} to ${gh0.repo} on GitHub.`, ref: branch, sha, to: sent.to };
  }
  const title = o.pr.title?.trim().slice(0, 200);
  const args = ["pr", "create", "--repo", gh0.repo, "--draft", "--head", branch, ...(title ? ["--title", title, "--body", o.pr.body?.trim().slice(0, 8000) || title] : ["--fill"])];
  const pr = await gh(args, topReal, o.gh ?? "gh");
  const prUrl = (t: string) => t.split("\n").map((l) => l.trim()).find((l) => /^https?:\/\/\S+\/pull\/\d+$/.test(l));
  // A PR for this branch that is open already (the task opened it itself) is the answer, not a failure.
  const open = !pr.ok && /already exists/i.test(pr.err) ? (prUrl(pr.err) ?? prUrl((await gh(["pr", "view", branch, "--repo", gh0.repo, "--json", "url", "--jq", ".url"], topReal, o.gh ?? "gh")).out)) : undefined;
  if (open) return { ok: true, message: `${on}, and its PR is open already.`, ref: open };
  if (!pr.ok) return { ok: false, message: `${on}, but the PR didn't open: gh said ${pr.err.split("\n")[0] || "nothing"}` };
  // Only a PR link read back from GitHub says a PR is there: never the branch, never gh's other words.
  const url = prUrl(pr.out);
  if (!url) return { ok: false, message: `${on}, but the PR didn't open: gh gave back no PR link.` };
  return { ok: true, message: `Opened a draft PR for ${branch} on ${gh0.repo}${already ? " (the branch was already there)" : ""}.`, ref: url };
}
