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
//   - its own git config holds nothing that runs a program or sends elsewhere (ssh/askpass
//     commands, hooks, credential helpers, url rewrites, push URLs, includes, http settings);
//   - its origin is a GitHub repository, and the push goes to that address itself (the person's
//     own global git config still applies, as for any push of theirs);
//   - the branch is a plain branch name that exists there, never `main`, `master`, `trunk` or
//     `develop`, never the remote's default branch;
//   - never --force, never a deletion, never tags (`push.followTags=false`), no hooks at all
//     (`--no-verify`, `core.hooksPath=/dev/null`).
// A PR (step pr_open) is then opened by gh against that repository (`--repo`, `--head`), a draft.
// A branch already on GitHub at the clone's commit (the task pushed it itself, a ref its Auto's
// file allows, D939 A) isn't pushed again: the PR is opened for it as it is. On a worker the same
// runs there (worker-host `clonePush`), against that computer's own scratch folder.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { ghEnv } from "@ducter/protocol/src/tool-env.ts";
import { isInside } from "@ducter/protocol/src/os-env.ts";
import { git } from "./places.ts";
import { pushElsewhere, remoteSha, type ActionResult } from "./integrate.ts";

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
export function plainBranch(b: string): boolean {
  if (!/^[A-Za-z0-9._/-]+$/.test(b) || b.startsWith("-") || b.startsWith("/") || b.endsWith("/") || b.endsWith(".lock")) return false;
  if (b.includes("..") || b.includes("//") || b.split("/").some((s) => !s || s.startsWith("."))) return false;
  return !SHARED_BRANCHES.has(b.toLowerCase());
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

/**
 * Push the task's own clone's branch (and, with `pr`, open a draft PR for it), on the person's
 * Go. Refuses plainly, with nothing sent, when any check above fails.
 */
export async function pushFromClone(at: CloneAt, o: { scratch: string; pr?: { title?: string; body?: string }; gh?: string; /** D1272: only to this repository. */ to?: string }): Promise<ActionResult> {
  const branch = at.branch.trim();
  if (!plainBranch(branch)) return { ok: false, message: `${branch || "That branch"} isn't a branch of the task's own that Ducter pushes: nothing was pushed.` };
  const scratch = real(o.scratch);
  const dir = real(resolve(o.scratch, at.dir));
  if (!scratch || !dir || !isInside(dir, scratch)) return { ok: false, message: "That folder isn't inside this task's own scratch folder: nothing was pushed." };
  const top = await git(dir, ["rev-parse", "--show-toplevel"]);
  const gitDir = await git(dir, ["rev-parse", "--absolute-git-dir"]);
  const topReal = top.ok ? real(top.out) : undefined;
  const gitDirReal = gitDir.ok ? real(gitDir.out) : undefined;
  if (!topReal || !gitDirReal || !isInside(topReal, scratch) || !isInside(gitDirReal, topReal))
    return { ok: false, message: "That folder isn't a clone of the task's own (its repository must be inside the task's scratch folder): nothing was pushed." };
  const keys = await git(topReal, ["config", "--local", "--list", "--name-only"]);
  const risky = keys.ok ? keys.out.split("\n").map((k) => k.trim()).filter((k) => RISKY_CONFIG.test(k)) : ["(unreadable)"];
  if (risky.length) return { ok: false, message: `The clone's own git settings change how a push runs or where it goes (${risky.slice(0, 3).join(", ")}): nothing was pushed.` };
  const origin = await git(topReal, ["config", "--local", "--get", "remote.origin.url"]);
  const gh0 = origin.ok ? githubOrigin(origin.out) : undefined;
  if (!gh0) return { ok: false, message: "The clone's origin isn't a GitHub repository: nothing was pushed." };
  if (o.to && gh0.repo !== o.to) return pushElsewhere(branch, gh0.repo, o.to);
  const head = await git(topReal, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
  if (!head.ok || !head.out) return { ok: false, message: `The clone has no branch ${branch}: nothing was pushed. Commit on it first.` };
  // Never the remote's default branch, whatever it is called.
  const sym = await git(topReal, ["ls-remote", "--symref", gh0.address, "HEAD"]);
  if (!sym.ok) return { ok: false, message: `Ducter couldn't read ${gh0.repo} on GitHub (${sym.err.split("\n")[0] || "ls-remote failed"}): nothing was pushed.` };
  const def = sym.out.match(/^ref:\s+refs\/heads\/(\S+)\s+HEAD/m)?.[1];
  if (def && def === branch) return { ok: false, message: `${branch} is ${gh0.repo}'s own branch, not this task's: nothing was pushed.` };
  // The branch already on GitHub at the clone's commit (the task pushed a ref its Auto's file
  // allows, D939 A): nothing to push; the PR, when asked, is opened for it as it is.
  const sha = head.out.trim();
  const there = await git(topReal, ["ls-remote", gh0.address, `refs/heads/${branch}`]);
  const already = there.ok && there.out.split("\n").some((l) => l.trim() === `${sha}\trefs/heads/${branch}` || l.trim().split(/\s+/).join(" ") === `${sha} refs/heads/${branch}`);
  if (!already) {
    // Never --force, never a deletion or a tag; no hook of the clone's runs.
    const pushed = await git(topReal, ["-c", "core.hooksPath=/dev/null", "-c", "push.followTags=false", "push", "--no-verify", gh0.address, `refs/heads/${branch}:refs/heads/${branch}`]);
    if (!pushed.ok) return { ok: false, message: `Pushing ${branch} to ${gh0.repo} failed: ${pushed.err.split("\n").find((l) => l.trim()) ?? "git push failed"}` };
  }
  const on = already ? `${branch} is already on ${gh0.repo} at the task's commit` : `${branch} is pushed to ${gh0.repo}`;
  if (!o.pr) {
    // Pushed means GitHub holds the clone's commit now, read back from it (D973).
    const now = already ? sha : await remoteSha(topReal, gh0.address, branch);
    if (now !== sha) return { ok: false, message: `${branch} went to ${gh0.repo}, but GitHub doesn't show it at the task's commit${now ? ` (it has ${now.slice(0, 7)})` : ""}.` };
    return { ok: true, message: already ? `${on}; there was nothing more to push.` : `Pushed ${branch} to ${gh0.repo} on GitHub.`, ref: branch, sha, to: gh0.repo };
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
