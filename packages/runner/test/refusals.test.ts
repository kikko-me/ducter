// D1159 through the real core, the real runner and a real client socket, with git remotes on this
// disk and a gh that is a script (opening a PR) or a small GitHub in memory (merging one): the same
// taps for a task here and for one on a worker. Nothing here reaches GitHub.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place, ServerFrame } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, WorkerLink } from "@ducter/protocol/src/internal.ts";
import type { GhRun } from "@ducter/protocol/src/git-login.ts";
import { startCore, type Core } from "../../core/src/core.ts";
import { FakeClock } from "../../core/src/clock.ts";
import { createRunner, createWorkerHost, registerTaskTools } from "../src/index.ts";
import { mergePr } from "@ducter/protocol/src/pr-merge.ts";
import { mergeTaskBranch, openDraftPr } from "../src/integrate.ts";
import { LIMITS } from "../src/long-git.ts";

type Res = Extract<ServerFrame, { t: "action_result" }>;
type Repo = Extract<Place, { kind: "repo" }>;

let dir: string;
let stops: (() => unknown)[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "ducter-refusals-"))));
const limits = { ...LIMITS };
afterEach(async () => {
  Object.assign(LIMITS, limits);
  for (const s of stops.splice(0).reverse()) await s();
  rmSync(dir, { recursive: true, force: true });
});

const sh = (cwd: string, ...args: string[]) => {
  const r = Bun.spawnSync(["git", "-C", cwd, "-c", "user.email=t@t", "-c", "user.name=t", ...args]);
  return r.stdout.toString().trim();
};
const put = (cwd: string, name: string, text: string) => writeFileSync(join(cwd, name), text);

/** A repository with an origin on this disk, and a task's branch with one commit in its worktree. */
function repo(): Repo & { worktree: string; origin: string } {
  const at = join(dir, "repo");
  const origin = join(dir, "origin.git");
  Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", origin]);
  Bun.spawnSync(["git", "init", "-q", "-b", "main", at]);
  sh(at, "config", "user.name", "t");
  sh(at, "config", "user.email", "t@t");
  put(at, "a.txt", "a\n");
  put(at, "c.txt", "c\n");
  sh(at, "add", ".");
  sh(at, "commit", "-qm", "init");
  sh(at, "remote", "add", "origin", origin);
  sh(at, "push", "-q", "origin", "main");
  const worktree = join(dir, "wt");
  sh(at, "worktree", "add", "-q", worktree, "-b", "ducter/fix", "main");
  put(worktree, "b.txt", "b\n");
  sh(worktree, "add", ".");
  sh(worktree, "commit", "-qm", "fix");
  return { kind: "repo", device: "local", repoPath: at, worktree, branch: "ducter/fix", baseBranch: "main", origin };
}

/** A gh that is signed in and opens PR 7; `create` replaces what `pr create` does. */
function ghScript(create = "echo https://github.com/me/repo/pull/7"): string {
  const gh = join(dir, "gh");
  writeFileSync(gh, `#!/bin/sh\necho "$@" >> ${join(dir, "gh.log")}\nif [ "$1" = auth ]; then exit 0; fi\nif [ "$1" = api ]; then printf 'Wey\\twey\\t42\\n'; exit 0; fi\n${create}\n`);
  chmodSync(gh, 0o755);
  return gh;
}
const ghLog = () => (existsSync(join(dir, "gh.log")) ? readFileSync(join(dir, "gh.log"), "utf8") : "");

function idle(over: { busy?: () => boolean; send?: (text: string) => void; ends?: boolean } = {}): HarnessPort {
  return {
    async start(): Promise<HarnessSession> {
      let wake: (() => void) | undefined;
      let done = false;
      let turns = 0; // `ends`: each turn is over as it begins
      return {
        id: "s1", canSteer: true, busy: over.busy ?? (() => false), send: async (text) => (over.send?.(typeof text === "string" ? text : JSON.stringify(text)), over.ends && (turns++, wake?.()), undefined), interrupt: async () => {},
        close: async () => void ((done = true), wake?.()),
        events: () => ({ async *[Symbol.asyncIterator](): AsyncGenerator<HarnessEvent> {
          while (!done) {
            for (; turns > 0; turns--) yield { role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } };
            if (!done) await new Promise<void>((r) => (wake = r));
          }
        } }),
      };
    },
    available: async () => [],
  };
}

interface Boot { on?: "home" | "worker"; gh?: string; homeGh?: GhRun; workerGh?: GhRun; clock?: FakeClock; report?: boolean; old?: string[]; harness?: Parameters<typeof idle>[0] }

/** The real core and runner with one task on `place`, here or on a worker, and a client that taps. */
async function boot(place: Place, o: Boot = {}) {
  const core: Core = startCore({
    dataDir: join(dir, "data"), port: 0, batchMs: 5,
    ...(o.clock ? { clock: o.clock } : {}),
    prMergeGh: { ...(o.homeGh ? { run: o.homeGh } : { run: async () => ({ code: 127, out: "", err: "", missing: true as const }) }), sleep: async () => {} },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" },
  });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  registerTaskTools(core);
  let online = true;
  if (o.on === "worker") {
    const pending = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
    let n = 0;
    const host = createWorkerHost({ dataDir: join(dir, "worker"), harness: idle(o.harness), mainBase: "https://ducter.example.com", deviceToken: "t", gh: o.gh, ...(o.workerGh ? { ghRun: o.workerGh } : {}), send: (f: any) => {
      if (f.t !== "res") return;
      f.ok ? pending.get(f.id)?.ok(f.result) : pending.get(f.id)?.no(new Error(f.error));
    } });
    const link: WorkerLink = {
      id: "w1", name: "vps-2", online: () => online, onSession: () => () => {}, onOnline: () => () => {},
      call: (op, args) => !online ? Promise.reject(Object.assign(new Error("vps-2 is not connected"), { offline: true })) : o.old?.includes(op) ? Promise.reject(new Error(`unknown op ${op}`)) : new Promise((ok, no) => (pending.set(++n, { ok: ok as never, no }), void host.handle({ t: "req", id: n, op, args: JSON.parse(JSON.stringify(args)) }))),
    };
    Object.assign(core.workers!, { link: (d) => (d === "w1" || d === "vps-2" ? link : undefined), list: () => [] }); // the one object core and the runner both read
  }
  const runner = createRunner(core, { harness: idle(o.harness), gh: o.gh, newId: () => "t1", archiveSweepMs: 0 });
  core.setRunner(runner);
  await runner.openTask({ persona: "default", title: "Fix the thing", brief: "b", harness: "claude-code", place: { ...place, device: o.on === "worker" ? "w1" : "local" } as Place });
  await runner.whenStarted("t1");
  if (o.report !== false) await core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "done", summary: "Done." });
  const frames: ServerFrame[] = [];
  const ws = new WebSocket(core.url);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise<void>((ok) => (ws.onopen = () => ok()));
  stops.push(() => ws.close());
  ws.send(JSON.stringify({ t: "hello" }));
  let n = 0;
  const until = async <T,>(find: () => T | undefined): Promise<T> => {
    for (let i = 0; i < 1000; i++) {
      const hit = find();
      if (hit) return hit;
      await Bun.sleep(10);
    }
    throw new Error("timeout");
  };
  const tap = async (action: string, more: object = {}): Promise<Res> => {
    const clientId = `c${++n}`;
    ws.send(JSON.stringify({ t: "task_action", taskId: "t1", action, clientId, ...more }));
    return until(() => frames.find((f): f is Res => f.t === "action_result" && f.clientId === clientId));
  };
  return { core, runner, tap, frames, until, ws, away: () => (online = false) };
}

describe.each(["home", "worker"] as const)("a task on the %s", (on) => {
  test("Open draft PR with work nobody committed: committed under the task's title, new files too, pushed, opened", async () => {
    const p = repo();
    put(p.worktree, "b.txt", "b2\n");
    put(p.worktree, "new.txt", "new\n");
    const { core, tap } = await boot(p, { on, gh: ghScript() });
    expect(await tap("open_pr")).toMatchObject({ ok: true, ref: "https://github.com/me/repo/pull/7" });
    expect(sh(p.origin, "log", "-1", "--format=%s", "ducter/fix")).toBe("Fix the thing");
    expect(sh(p.origin, "show", "ducter/fix:new.txt")).toBe("new");
    expect(sh(p.origin, "show", "ducter/fix:b.txt")).toBe("b2");
    expect(ghLog()).toContain("pr create --draft");
    expect(core.tasks.get("t1")!.integrated).toMatchObject({ act: "open_pr", ref: "https://github.com/me/repo/pull/7" });
  });

  test("a new file that looks like a key stops it with nothing committed or pushed; without it, the rest goes", async () => {
    const p = repo();
    put(p.worktree, ".env", "A=1\n");
    put(p.worktree, "new.txt", "new\n");
    const { tap } = await boot(p, { on, gh: ghScript() });
    const head = sh(p.worktree, "rev-parse", "HEAD");
    const no = await tap("open_pr");
    expect(no).toMatchObject({ ok: false, message: "Some new files look like keys: .env. Nothing was committed or pushed.", refusal: { code: "key_files", facts: { files: [".env"] } } });
    expect(no.refusal!.ways).toContainEqual({ do: "act", action: "open_pr", how: "without" });
    expect(sh(p.worktree, "rev-parse", "HEAD")).toBe(head);
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
    expect(await tap("open_pr", { how: "without" })).toMatchObject({ ok: true });
    expect(sh(p.origin, "ls-tree", "--name-only", "ducter/fix").split("\n")).toEqual(["a.txt", "b.txt", "c.txt", "new.txt"]);
    expect(sh(p.worktree, "status", "--porcelain")).toBe("?? .env");
  });

  test("GitHub's branch has commits this copy doesn't: merged in and pushed, never forced; the same lines are refused", async () => {
    const p = repo();
    sh(p.worktree, "push", "-q", "origin", "ducter/fix");
    const other = join(dir, "other");
    Bun.spawnSync(["git", "clone", "-q", "-b", "ducter/fix", p.origin, other]);
    const theirs = (name: string, text: string) => (put(other, name, text), sh(other, "add", "."), sh(other, "commit", "-qm", `theirs ${name}`), sh(other, "push", "-q", "origin", "ducter/fix"), sh(other, "rev-parse", "HEAD"));
    const first = theirs("d.txt", "d\n");
    put(p.worktree, "b.txt", "mine\n");
    const { tap } = await boot(p, { on, gh: ghScript() });
    expect(await tap("open_pr")).toMatchObject({ ok: true });
    expect(sh(p.origin, "merge-base", first, "ducter/fix")).toBe(first); // theirs is still in it
    expect(sh(p.origin, "show", "ducter/fix:b.txt")).toBe("mine");
    sh(other, "pull", "-q");
    const second = theirs("b.txt", "theirs\n");
    put(p.worktree, "b.txt", "mine again\n");
    expect(await tap("open_pr")).toMatchObject({ ok: false, refusal: { code: "push_conflict", ways: [{ do: "ask" }] } });
    expect(sh(p.origin, "rev-parse", "ducter/fix")).toBe(second);
    expect(sh(p.worktree, "status", "--porcelain")).toBe(""); // the merge that didn't fit is taken back
    expect(readFileSync(join(p.worktree, "b.txt"), "utf8")).toBe("mine again\n");
  });

  test("a repository without draft PRs offers an ordinary one", async () => {
    const p = repo();
    const gh = ghScript('case "$*" in *--draft*) echo "GraphQL: Draft pull requests are not supported in this repository. (createPullRequest)" >&2; exit 1;; esac\necho https://github.com/me/repo/pull/8');
    const { tap } = await boot(p, { on, gh });
    expect(await tap("open_pr")).toMatchObject({ ok: false, refusal: { code: "no_drafts", ways: [{ do: "act", action: "open_pr", how: "not_draft" }] } });
    expect(await tap("open_pr", { how: "not_draft" })).toMatchObject({ ok: true, ref: "https://github.com/me/repo/pull/8" });
  });

  test("no gh sign-in: which computer, and its own sign-in as the way on; nothing is committed", async () => {
    const p = repo();
    put(p.worktree, "new.txt", "new\n");
    const gh = join(dir, "gh");
    writeFileSync(gh, "#!/bin/sh\necho 'You are not logged into any GitHub hosts.' >&2\nexit 1\n", { mode: 0o755 });
    const { tap } = await boot(p, { on, gh });
    expect((await tap("open_pr")).refusal).toEqual(
      on === "home"
        ? { code: "gh_signed_out_here", ways: [{ do: "sign_in" }, { do: "act", action: "open_pr" }] }
        : { code: "gh_signed_out", facts: { device: "vps-2" }, ways: [{ do: "sign_in", device: "w1" }, { do: "act", action: "open_pr" }] },
    );
    expect(sh(p.worktree, "status", "--porcelain")).toBe("?? new.txt");
  });

  test("Merge into the person's checkout: their other edits stay, the task's leftovers go in, theirs in the way are named", async () => {
    const p = repo();
    put(p.worktree, "b.txt", "left over\n");
    put(p.repoPath, "c.txt", "the person's edit\n");
    const { tap } = await boot(p, { on });
    expect(await tap("merge")).toMatchObject({ ok: true });
    expect(sh(p.repoPath, "show", "main:b.txt")).toBe("left over");
    expect(readFileSync(join(p.repoPath, "c.txt"), "utf8")).toBe("the person's edit\n");
    expect(sh(p.repoPath, "status", "--porcelain")).toBe("M c.txt");
  });

  test("Merge with the person on another branch: the base moves by itself, their branch and files don't", async () => {
    const p = repo();
    sh(p.repoPath, "switch", "-q", "-c", "mine");
    const { tap } = await boot(p, { on });
    const r = await tap("merge");
    expect(r).toMatchObject({ ok: true });
    expect(sh(p.repoPath, "rev-parse", "main")).toBe(r.ref!);
    expect(sh(p.repoPath, "log", "-1", "--format=%P", "main").split(" ")).toHaveLength(2);
    expect(sh(p.repoPath, "branch", "--show-current")).toBe("mine");
    expect(existsSync(join(p.repoPath, "b.txt"))).toBe(false);
  });

  test("Merge that conflicts names the files and offers the task to fix it", async () => {
    const p = repo();
    put(p.worktree, "a.txt", "theirs\n");
    sh(p.worktree, "commit", "-qam", "theirs");
    put(p.repoPath, "a.txt", "ours\n");
    sh(p.repoPath, "commit", "-qam", "ours");
    const { tap } = await boot(p, { on });
    expect(await tap("merge")).toMatchObject({ ok: false, refusal: { code: "conflict", facts: { files: ["a.txt"], base: "main", branch: "ducter/fix" }, ways: [{ do: "ask" }, { do: "changes" }] } });
    expect(sh(p.repoPath, "status", "--porcelain")).toBe("");
  });
});

test("a task whose computer is away, or runs an older Ducter, says which and what to do", async () => {
  const p = repo();
  const a = await boot(p, { on: "worker", gh: ghScript(), old: ["openPr"] });
  expect((await a.tap("open_pr")).refusal).toEqual({ code: "device_old", facts: { device: "vps-2" }, ways: [{ do: "update", device: "w1" }] });
  a.away();
  expect((await a.tap("open_pr")).refusal).toEqual({ code: "device_away", facts: { device: "vps-2" } });
});

test("while the task works, or once it is put down, a merge and a PR wait; so does a message to one put down", async () => {
  const p = repo();
  const { core, tap, ws, frames, until } = await boot(p, { gh: ghScript(), report: false });
  core.tasks.setState("t1", "working", "hot");
  expect((await tap("open_pr")).refusal).toEqual({ code: "still_working" });
  expect((await tap("merge")).refusal).toEqual({ code: "still_working" });
  await tap("drop");
  const back = { code: "task_dropped", ways: [{ do: "act", action: "undrop" }] };
  expect((await tap("open_pr")).refusal as unknown).toEqual(back);
  ws.send(JSON.stringify({ t: "task_send", taskId: "t1", text: "hi", clientId: "m1" }));
  const e = await until(() => frames.find((f): f is Extract<ServerFrame, { t: "error" }> => f.t === "error"));
  expect(e as unknown).toEqual({ t: "error", message: "task_send: That task was put down. Put it back first.", taskId: "t1", clientId: "m1", refusal: back });
});

test("a merge of the person's own, halfway, is never touched", async () => {
  const p = repo();
  sh(p.repoPath, "switch", "-q", "-c", "side");
  put(p.repoPath, "a.txt", "side\n");
  sh(p.repoPath, "commit", "-qam", "side");
  sh(p.repoPath, "switch", "-q", "main");
  put(p.repoPath, "a.txt", "main\n");
  sh(p.repoPath, "commit", "-qam", "main");
  sh(p.repoPath, "merge", "side");
  expect(sh(p.repoPath, "rev-parse", "-q", "--verify", "MERGE_HEAD")).not.toBe("");
  expect(await mergeTaskBranch(p)).toMatchObject({ ok: false, refusal: { code: "git_busy" } });
  expect(sh(p.repoPath, "rev-parse", "-q", "--verify", "MERGE_HEAD")).not.toBe("");
});

test("an agent's own PR (no commit asked for) still leaves uncommitted work to the task; a hook that says no is heard", async () => {
  const p = repo();
  put(p.worktree, "b.txt", "b2\n");
  expect(await openDraftPr(p, { gh: ghScript() })).toMatchObject({ ok: false, message: "The task still has uncommitted changes on ducter/fix. Ask it to commit first.", refusal: { code: "uncommitted" } });
  writeFileSync(join(p.repoPath, ".git/hooks/pre-commit"), "#!/bin/sh\necho 'error: lint failed in b.txt' >&2\nexit 1\n", { mode: 0o755 });
  expect(await openDraftPr(p, { gh: ghScript(), commit: "x" })).toMatchObject({ ok: false, refusal: { code: "commit_failed", facts: { said: "lint failed in b.txt" }, ways: [{ do: "ask" }] } });
  expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
});

// ---------- merging a PR on GitHub ----------

/** The commit and base the person saw. */
const SAW = { head: "h1", base: "main" };
/** One PR in memory, answering the gh calls pr-merge.ts makes. */
function gitHub(over: Record<string, any> = {}) {
  const g = {
    state: "OPEN", draft: false, head: "h1", mergeable: "MERGEABLE", status: "CLEAN", review: null as string | null,
    checks: [] as { name: string; status: string; conclusion?: string }[],
    base: "main", awaiting: [] as string[], parents: "h1 m1", onBase: "behind", queue: false, queued: false, permission: "WRITE", canUpdate: true, method: "SQUASH", ...over,
  };
  const calls: string[] = [];
  const ok = (out = "") => ({ code: 0, out, err: "" });
  const merge = () => ((g.state = "MERGED"), (g.queued = false));
  const run: GhRun = async (args) => {
    const a = args.join(" ");
    if (!a.startsWith("api graphql -f query=query")) calls.push(a);
    if (a.startsWith("api graphql -f query=query"))
      return ok(JSON.stringify({ data: { repository: {
        mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: false, viewerDefaultMergeMethod: g.method, viewerPermission: g.permission,
        pullRequest: { id: "PR_1", url: "https://github.com/me/repo/pull/7", state: g.state, isDraft: g.draft, headRefOid: g.head, baseRefName: g.base, mergeable: g.mergeable, mergeStateStatus: g.status, reviewDecision: g.review, viewerCanUpdateBranch: g.canUpdate, isInMergeQueue: g.queued, isMergeQueueEnabled: g.queue, reviewRequests: { nodes: g.awaiting.map((login) => ({ requestedReviewer: { login } })) }, mergeCommit: g.state === "MERGED" ? { oid: "c".repeat(40) } : null,
          commits: { nodes: [{ commit: { statusCheckRollup: g.checks.length ? { state: "PENDING_IS_PER_CHECK", contexts: { totalCount: g.checks.length, nodes: g.checks.map((c) => ({ __typename: "CheckRun", ...c })) } } : null } }] } } } } }));
    const at = /head=(\S+)/.exec(a)?.[1];
    if (a.includes("dequeuePullRequest")) return (g.queued = false), ok("{}");
    if (a.includes("enqueuePullRequest")) return at === g.head ? ((g.queued = true), ok("{}")) : { code: 1, out: "", err: "gh: expected head oid does not match" };
    if (a.includes("updatePullRequestBranch")) return at === g.head ? ((g.head = "h2"), (g.status = "BLOCKED"), (g.checks = [{ name: "test", status: "QUEUED" }]), ok("{}")) : { code: 1, out: "", err: "gh: expected head sha didn't match current head ref." };
    if (a.startsWith("pr ready")) return (g.draft = false), ok();
    if (a.startsWith("api repos/me/repo/commits/")) return ok(g.head === "h2" ? g.parents : "m0");
    if (a.startsWith("api repos/me/repo/compare/main...")) return ok(g.onBase);
    if (a.startsWith("pr merge")) {
      if (!a.includes(`--match-head-commit ${g.head}`)) return { code: 1, out: "", err: "GraphQL: Head branch was modified. Review and try the merge again." };
      if (g.queue || a.includes("--auto")) return { code: 1, out: "", err: "never asked for" };
      if (g.status !== "CLEAN" && g.status !== "HAS_HOOKS") return { code: 1, out: "", err: "X Pull request me/repo#7 is not mergeable: the base branch policy prohibits the merge." };
      return merge(), ok();
    }
    return { code: 1, out: "", err: `unexpected ${a}` };
  };
  return { g, run, calls, merge };
}

const seen = (core: Core, standing?: object) =>
  core.log.append({ stream: "task:t1", origin: "system", kind: "owned_news", body: { taskId: "t1", pr: "me/repo#7", quiet: true, facts: [], seen: { state: "open", ...(standing ? { standing } : {}) }, at: new Date().toISOString() } as never });
const BUSY = { status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] };
const GREEN = { status: "CLEAN", checks: [{ name: "t", status: "COMPLETED", conclusion: "SUCCESS" }] };
const card = (core: Core) => core.tasks.get("t1")!.prs!.find((x) => x.pr === "me/repo#7")!;

describe.each(["home", "worker"] as const)("Merge on a PR, with the gh of the %s", (on) => {
  const start = async (over: Record<string, any> = {}, o: Partial<Boot> = {}) => {
    const hub = gitHub(over);
    const clock = new FakeClock(Date.now());
    const b = await boot(repo(), { on, clock, ...(on === "home" ? { homeGh: hub.run } : { workerGh: hub.run }), ...o });
    seen(b.core);
    return { ...b, ...hub, clock };
  };

  test("a PR that can merge is merged at the commit it had, the repository's own way, and read back", async () => {
    const { core, tap, calls } = await start();
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: true, ref: "c".repeat(40) });
    expect(calls).toEqual(["pr merge 7 -R me/repo --squash --match-head-commit h1"]);
    expect(card(core)).toMatchObject({ state: "merged" });
    expect(core.tasks.get("t1")!.integrated).toMatchObject({ act: "merge" });
  });

  test("what only a person can clear is refused with its way on, and nothing is asked of GitHub", async () => {
    const { tap, g, calls } = await start();
    const says = async (over: object) => {
      const was = { ...g };
      Object.assign(g, over);
      const r = (await tap("merge_pr", SAW)).refusal!;
      Object.assign(g, was);
      return [r.code, r.ways?.map((w) => w.how ?? w.do)];
    };
    expect(await says({ mergeable: "CONFLICTING", status: "DIRTY" })).toEqual(["pr_conflict", ["ask", "open"]]);
    expect(await says({ draft: true, status: "DRAFT" })).toEqual(["pr_draft", ["ready", "open"]]);
    expect(await says({ review: "CHANGES_REQUESTED", status: "BLOCKED" })).toEqual(["pr_changes", ["ask", "open"]]);
    expect(await says({ status: "UNSTABLE", checks: [{ name: "lint", status: "COMPLETED", conclusion: "FAILURE" }] })).toEqual(["pr_failing", ["ask", "open"]]);
    expect(await says({ status: "BLOCKED", review: "REVIEW_REQUIRED" })).toEqual(["pr_review", ["when_ready", "open"]]);
    expect(await says({ status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }, { name: "l", status: "COMPLETED", conclusion: "SUCCESS" }] })).toEqual(["pr_checks", ["when_ready", "open"]]);
    expect(await says({ status: "BLOCKED" })).toEqual(["pr_blocked", ["when_ready", "open"]]);
    expect(await says({ permission: "READ" })).toEqual(["pr_denied", ["open"]]);
    expect(await says({ state: "CLOSED" })).toEqual(["pr_closed", ["open"]]);
    expect(calls).toEqual([]);
  });

  test("a draft: marked ready and merged on one tap", async () => {
    const { tap, calls } = await start({ draft: true });
    expect(await tap("merge_pr", { how: "ready", ...SAW })).toMatchObject({ ok: true, ref: "c".repeat(40) });
    expect(calls).toEqual(["pr ready 7 -R me/repo", "pr merge 7 -R me/repo --squash --match-head-commit h1"]);
  });

  test("checks running: Ducter waits, survives a look with nothing new, and merges the same commit", async () => {
    const { core, tap, g, calls, clock, until } = await start({ status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] });
    expect(await tap("merge_pr", { how: "when_ready", ...SAW })).toMatchObject({ ok: true, waiting: true });
    expect(card(core).merge).toMatchObject({ state: "waiting" });
    clock.advance(60_000);
    await Bun.sleep(50);
    expect(calls).toEqual([]);
    Object.assign(g, { status: "CLEAN", checks: [{ name: "t", status: "COMPLETED", conclusion: "SUCCESS" }] });
    clock.advance(60_000);
    await until(() => card(core).state === "merged" || undefined);
    expect(calls).toEqual(["pr merge 7 -R me/repo --squash --match-head-commit h1"]);
    expect(card(core).merge).toBeUndefined();
  });

  test("lent to the person's terminal, a merge that waits goes on: it touches neither the session nor the folder (D1161)", async () => {
    const { core, runner, tap, g, calls, clock, until } = await start(BUSY, { harness: { ends: true } });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    core.lent = () => true;
    if (on === "home") expect(await runner.letGo!("t1")).toEqual({ ok: true }); // this worker's sessions say nothing of their turns
    Object.assign(g, GREEN);
    clock.advance(60_000);
    await until(() => card(core).state === "merged" || undefined);
    expect(calls).toEqual(["pr merge 7 -R me/repo --squash --match-head-commit h1"]);
    if (on === "home") expect(core.tasks.get("t1")!.residency).toBe("parked");
    // A tap that commits its folder is refused, in the person's language.
    for (const action of ["merge", "open_pr"]) expect(await tap(action)).toMatchObject({ ok: false, refusal: { code: "in_terminal" } });
  });

  test("a commit pushed after the tap ends the wait and is not merged; so does a failed check", async () => {
    const { core, tap, g, calls, clock, until } = await start({ status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, { head: "h9", status: "CLEAN", checks: [] });
    clock.advance(60_000);
    await until(() => card(core).merge?.state === "stopped" || undefined);
    expect(card(core).merge).toMatchObject({ refusal: { code: "pr_moved" } });
    Object.assign(g, { status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] });
    await tap("merge_pr", { how: "when_ready", head: "h9", base: "main" });
    Object.assign(g, { checks: [{ name: "t", status: "COMPLETED", conclusion: "FAILURE" }] });
    clock.advance(60_000);
    await until(() => (card(core).merge as { refusal?: { code: string } })?.refusal?.code === "pr_failing" || undefined);
    expect(calls).toEqual([]);
  });

  test("a merge queue is asked once, only when everything is ready, at that commit; out of it without merging ends the wait", async () => {
    const { core, tap, g, calls, clock, merge, until } = await start({ queue: true, status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] });
    expect(await tap("merge_pr", { how: "when_ready", ...SAW })).toMatchObject({ ok: true, waiting: true });
    expect(calls).toEqual([]);
    Object.assign(g, GREEN);
    clock.advance(60_000);
    await until(() => g.queued || undefined);
    await Bun.sleep(30);
    clock.advance(60_000);
    await Bun.sleep(30);
    expect(calls.filter((c) => c.includes("enqueuePullRequest"))).toHaveLength(1);
    expect(calls.join("\n")).toContain("head=h1");
    g.queued = false; // GitHub took it out
    clock.advance(60_000);
    await until(() => card(core).merge?.state === "stopped" || undefined);
    expect(card(core).merge).toMatchObject({ refusal: { code: "pr_unqueued" } });
    clock.advance(60_000);
    await Bun.sleep(30);
    expect(calls.filter((c) => c.includes("enqueuePullRequest"))).toHaveLength(1);
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: true, waiting: true });
    merge();
    clock.advance(60_000);
    await until(() => card(core).state === "merged" || undefined);
    expect(calls.join("\n")).not.toMatch(/--auto|AutoMerge/);
  });

  test("Stop waiting in the middle of a look: the computer doing it hears it too, and merges nothing", async () => {
    let hold: Promise<void> | undefined;
    let go!: () => void;
    const hub = gitHub(BUSY);
    const run: GhRun = async (a, o) => (await hold, hub.run(a, o));
    const { core, tap, clock } = await start({}, on === "home" ? { homeGh: run } : { workerGh: run });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    hold = new Promise((r) => (go = r));
    Object.assign(hub.g, GREEN);
    clock.advance(60_000);
    await Bun.sleep(40);
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    go();
    hold = undefined;
    await Bun.sleep(80);
    expect(hub.calls).toEqual([]);
    expect(card(core).state).toBe("open");
  });

  test("Stop waiting takes it out of the merge queue as well", async () => {
    const { core, tap, g, until } = await start({ queue: true });
    await tap("merge_pr", SAW);
    expect(g.queued).toBe(true);
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    expect(card(core).merge).toBeUndefined();
    await until(() => !g.queued || undefined);
  });

  test("behind its base: brought up to date by GitHub, never merged in the same breath, and waited for on the next tap", async () => {
    const { tap, g, calls, clock, core, until } = await start({ status: "BEHIND" });
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: false, refusal: { code: "pr_updated", ways: [{ do: "act", action: "merge_pr", how: "when_ready" }, { do: "open" }] } });
    expect(await tap("merge_pr", { how: "when_ready", head: "h2", base: "main" })).toMatchObject({ ok: true, waiting: true });
    Object.assign(g, { status: "CLEAN", checks: [{ name: "test", status: "COMPLETED", conclusion: "SUCCESS" }] });
    clock.advance(60_000);
    await until(() => card(core).state === "merged" || undefined);
    expect(calls.filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 7 -R me/repo --squash --match-head-commit h2"]);
    expect(calls.join("\n")).not.toMatch(/force|admin|rebase|--auto/);
    expect(calls[0]).toContain("head=h1");
  });

  test("a waiting merge is still waited for after Ducter restarts", async () => {
    const { core, tap, g, merge } = await start({ status: "BLOCKED", checks: [{ name: "t", status: "IN_PROGRESS" }] });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    const { createPrMerges } = await import("../../core/src/pr-merges.ts");
    const again = createPrMerges({ log: core.log, tasks: core.tasks as never, clock: new FakeClock(), gh: { run: gitHub({ state: g.state }).run, sleep: async () => {} } });
    stops.push(() => again.stop());
    await again.look();
    expect(card(core).state).toBe("merged");
    merge();
  });
});

test("a PR that is let go, or isn't this task's, is never merged", async () => {
  const hub = gitHub();
  const { core, tap } = await boot(repo(), { homeGh: hub.run });
  expect((await tap("merge_pr", { pr: "me/repo#7" })).refusal).toEqual({ code: "pr_none" });
  seen(core);
  expect((await tap("merge_pr", { pr: "you/other#1" })).refusal).toEqual({ code: "pr_none" });
  expect(hub.calls).toEqual([]);
});

test("no gh sign-in on the home nor on the task's computer: the task's computer is named, with its sign-in", async () => {
  const signedOut: GhRun = async () => ({ code: 4, out: "", err: "To get started with GitHub CLI, please run:  gh auth login" });
  const { core, tap } = await boot(repo(), { on: "worker", workerGh: signedOut });
  seen(core);
  expect((await tap("merge_pr", SAW)).refusal).toMatchObject({ code: "gh_signed_out", facts: { device: "vps-2" }, ways: [{ do: "sign_in", device: "w1" }, { do: "act", action: "merge_pr" }] });
});

// ---------- D1159's review: each of these did the wrong thing before ----------

describe("merging what the person saw, and only while they want it", () => {
  const start = async (over: Record<string, any> = {}, wrap?: (run: GhRun, g: ReturnType<typeof gitHub>["g"]) => GhRun) => {
    const hub = gitHub(over);
    const clock = new FakeClock(Date.now());
    const b = await boot(repo(), { clock, homeGh: wrap ? wrap(hub.run, hub.g) : hub.run });
    seen(b.core, { ...SAW, approvedBy: ["ann"] });
    const tick = async () => (clock.advance(60_000), await Bun.sleep(60));
    return { ...b, ...hub, clock, tick };
  };

  test("a commit or a base they didn't see is refused, and the sentence's own button covers what is there now", async () => {
    const { tap, g, calls } = await start();
    g.head = "h9";
    const no = await tap("merge_pr", SAW);
    expect(no.refusal).toMatchObject({ code: "pr_moved", facts: { head: "h9", base: "main" }, ways: [{ do: "act", action: "merge_pr", head: "h9", base: "main" }, { do: "open" }] });
    Object.assign(g, { head: "h1", base: "release" });
    expect((await tap("merge_pr", SAW)).refusal).toMatchObject({ code: "pr_moved", facts: { base: "release" } });
    // Nothing on their screen said which commit: asked, never guessed.
    expect((await tap("merge_pr")).refusal).toMatchObject({ code: "pr_unseen", facts: { head: "h1", base: "release" } });
    expect(calls).toEqual([]);
    expect(await tap("merge_pr", { head: "h1", base: "release" })).toMatchObject({ ok: true });
  });

  test("sent to another base while it waits: the wait ends, nothing is merged", async () => {
    const { core, tap, g, calls, tick } = await start(BUSY);
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, GREEN, { base: "release" });
    await tick();
    expect(card(core).merge).toMatchObject({ state: "stopped", refusal: { code: "pr_moved", facts: { base: "release" } } });
    expect(calls).toEqual([]);
  });

  test("Stop waiting holds while GitHub can't be reached", async () => {
    let down = false;
    const { core, tap, g, calls, tick } = await start(BUSY, (run) => async (a, o) => (down ? { code: 1, out: "", err: "dial tcp: lookup api.github.com: no such host" } : run(a, o)));
    await tap("merge_pr", { how: "when_ready", ...SAW });
    down = true;
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    expect(card(core).merge).toBeUndefined();
    down = false;
    Object.assign(g, GREEN);
    await tick();
    expect(card(core).state).toBe("open");
    expect(calls).toEqual([]);
  });

  test("Stop waiting in the middle of a look, or of the tap itself: answered at once, nothing merged", async () => {
    let hold: Promise<void> | undefined;
    let go!: () => void;
    const { core, tap, g, calls, clock } = await start(BUSY, (run) => async (a, o) => (await hold, run(a, o)));
    await tap("merge_pr", { how: "when_ready", ...SAW });
    hold = new Promise((r) => (go = r));
    Object.assign(g, GREEN);
    clock.advance(60_000);
    await Bun.sleep(20);
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    const again = tap("merge_pr", SAW);
    await Bun.sleep(20);
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    go();
    hold = undefined;
    expect((await again).ref).toBeUndefined();
    await Bun.sleep(60);
    expect(calls).toEqual([]);
    expect(card(core)).toMatchObject({ state: "open" });
    expect(card(core).merge).toBeUndefined();
  });

  test("Merge when it's ready waits for the review somebody was asked for", async () => {
    const { core, tap, g, calls, tick } = await start({ ...GREEN, awaiting: ["ann"] });
    expect(await tap("merge_pr", { how: "when_ready", ...SAW })).toMatchObject({ ok: true, waiting: true });
    expect(calls).toEqual([]);
    g.awaiting = [];
    await tick();
    expect(card(core).state).toBe("merged");
  });

  test("why it stopped goes once its cause is over, and with the next tap", async () => {
    const { core, tap, g, tick } = await start(BUSY);
    const fail = { checks: [{ name: "t", status: "COMPLETED", conclusion: "FAILURE" }] };
    const checks = (failed: string[]) => ({ passed: 1 - failed.length, total: 1, failed, pending: [] });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, fail);
    await tick();
    expect(card(core).merge).toMatchObject({ state: "stopped", refusal: { code: "pr_failing" } });
    seen(core, { ...SAW, checks: checks(["t"]) }); // the next look sees the same failure
    expect(card(core).merge).toMatchObject({ state: "stopped" });
    seen(core, { ...SAW, head: "h2", checks: checks([]) });
    expect(card(core).merge).toBeUndefined();
    Object.assign(g, BUSY);
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, fail);
    await tick();
    expect(card(core).merge).toMatchObject({ state: "stopped" });
    g.head = "h3";
    await tap("merge_pr", SAW); // refused for its own reason
    expect(card(core).merge).toBeUndefined();
  });

  test("a moment's trouble at GitHub is tried again, never the end of a wait", async () => {
    let n = 0;
    const { core, tap, g, tick } = await start(BUSY, (run) => async (a, o) => (a[1] === "merge" && !n++ ? { code: 1, out: "", err: "GraphQL: Base branch was modified. Review and try the merge again. (mergePullRequest)" } : run(a, o)));
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, GREEN);
    await tick();
    expect(card(core).state).toBe("merged");
  });

  test("an update of the branch that brought in anything but the base is not merged", async () => {
    for (const evil of [{ onBase: "diverged" }, { parents: "h1 m1 x1" }, { parents: "x1 m1" }]) {
      const hub = gitHub({ status: "BEHIND", ...evil });
      expect(await mergePr({ pr: "me/repo#7", how: "when_ready", ...SAW }, { run: hub.run, sleep: async () => {} })).toMatchObject({ ok: false, refusal: { code: "pr_moved" } });
    }
  });

  test("merged but not read back says that, and a wait finds it merged", async () => {
    let dark = false;
    const { core, tap, g, tick } = await start(BUSY, (run) => async (a, o) => {
      if (dark) return { code: 1, out: "", err: "HTTP 502" };
      const r = await run(a, o);
      if (a[1] === "merge") dark = true;
      return r;
    });
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, GREEN);
    await tick();
    expect(g.state).toBe("MERGED");
    expect(card(core).merge).toMatchObject({ state: "waiting" });
    dark = false;
    await tick();
    expect(card(core).state).toBe("merged");
    expect(core.tasks.get("t1")!.integrated).toMatchObject({ act: "merge" });
    const hub = gitHub();
    let gone = false;
    const run: GhRun = async (a, o) => (gone ? { code: 1, out: "", err: "HTTP 502" } : ((gone = a[1] === "merge"), hub.run(a, o)));
    expect(await mergePr({ pr: "me/repo#7", ...SAW }, { run, sleep: async () => {} })).toMatchObject({ refusal: { code: "pr_unread_after" } });
  });

  test("merged by somebody else, at another commit: never told as the person's merge", async () => {
    const { core, tap, g, merge, tick } = await start(BUSY);
    await tap("merge_pr", { how: "when_ready", ...SAW });
    g.head = "h9";
    merge();
    await tick();
    expect(card(core).state).toBe("merged");
    expect(core.tasks.get("t1")!.integrated).toBeUndefined();
  });

  test("tapped again, the seven days start over", async () => {
    const { core, tap, clock } = await start(BUSY);
    await tap("merge_pr", { how: "when_ready", ...SAW });
    const first = card(core).merge!.at;
    clock.advance(3_600_000);
    await Bun.sleep(30);
    await tap("merge_pr", { how: "when_ready", ...SAW });
    expect(Date.parse(card(core).merge!.at) - Date.parse(first)).toBeGreaterThanOrEqual(3_600_000);
  });
});

describe("what goes into a commit, and where it goes", () => {
  const index = (p: Repo & { worktree: string }) => sh(p.worktree, "status", "--porcelain");
  const both = (p: Repo) => [["open_pr", () => openDraftPr(p, { gh: ghScript(), commit: "T" })], ["merge", () => mergeTaskBranch(p)]] as const;

  test("a key the task staged itself, or under a name a tool gives it, stops both; the index is as it was", async () => {
    const p = repo();
    put(p.worktree, ".env", "KEY=1\n");
    sh(p.worktree, "add", ".env");
    mkdirSync(join(p.worktree, ".aws"));
    for (const f of [".aws/credentials", ".envrc", ".dev.vars", "prod.tfvars"]) put(p.worktree, f, "k");
    const was = index(p);
    for (const [action, go] of both(p)) {
      expect(await go()).toMatchObject({ ok: false, refusal: { code: "key_files", facts: { files: [".aws/credentials", ".dev.vars", ".env", ".envrc", "prod.tfvars"] }, ways: [{ do: "act", action, how: "without" }, { do: "ask" }, { do: "changes" }] } });
      expect(index(p)).toBe(was);
    }
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T", without: true })).toMatchObject({ ok: true });
    expect(sh(p.origin, "ls-tree", "-r", "--name-only", "ducter/fix").split("\n")).toEqual(["a.txt", "b.txt", "c.txt"]);
  });

  test("a file GitHub doesn't take, and a repository inside this one, are named before anything is committed", async () => {
    const p = repo();
    writeFileSync(join(p.worktree, "dump.sql"), "");
    truncateSync(join(p.worktree, "dump.sql"), 101 * 1024 * 1024);
    const head = sh(p.worktree, "rev-parse", "HEAD");
    for (const [, go] of both(p)) expect(await go()).toMatchObject({ refusal: { code: "too_large", facts: { files: ["dump.sql"] } } });
    rmSync(join(p.worktree, "dump.sql"));
    const inner = join(p.worktree, "vendor");
    Bun.spawnSync(["git", "init", "-q", inner]);
    for (const [, go] of both(p)) expect(await go()).toMatchObject({ refusal: { code: "nested_repo", facts: { files: ["vendor"] } } }); // no commit in it yet
    put(inner, "x", "x");
    sh(inner, "add", ".");
    sh(inner, "commit", "-qm", "n");
    for (const [, go] of both(p)) expect(await go()).toMatchObject({ refusal: { code: "nested_repo", facts: { files: ["vendor"] } } });
    expect(sh(p.worktree, "rev-parse", "HEAD")).toBe(head);
    expect(index(p)).toBe("?? vendor/");
  }, 30_000);

  test("a conflict left in a file by a stash is never committed", async () => {
    const p = repo();
    put(p.worktree, "a.txt", "stashed\n");
    sh(p.worktree, "stash", "push", "-m", "x");
    put(p.worktree, "a.txt", "other\n");
    sh(p.worktree, "commit", "-qam", "o");
    sh(p.worktree, "stash", "apply");
    for (const [, go] of both(p)) expect(await go()).toMatchObject({ refusal: { code: "unmerged", facts: { files: ["a.txt"] } } });
    expect(sh(p.repoPath, "show", "main:a.txt")).toBe("a");
  });

  test("HEAD on no branch: refused, never a PR without the work", async () => {
    const p = repo();
    sh(p.worktree, "checkout", "-q", "--detach");
    put(p.worktree, "late.txt", "late\n");
    for (const [, go] of both(p)) expect(await go()).toMatchObject({ refusal: { code: "detached" } });
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
  });

  test("a hook that says no without a word leaves nothing staged; one that watches merges isn't called a conflict", async () => {
    const p = repo();
    put(p.worktree, "b.txt", "x\n");
    put(p.worktree, "n.txt", "n\n");
    const was = index(p);
    const hook = (name: string, text: string) => writeFileSync(join(p.repoPath, ".git/hooks", name), `#!/bin/sh\n${text}\nexit 1\n`, { mode: 0o755 });
    hook("pre-commit", "");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ refusal: { code: "hook_silent" } });
    expect(index(p)).toBe(was);
    rmSync(join(p.repoPath, ".git/hooks/pre-commit"));
    hook("pre-merge-commit", "echo 'tests failed' >&2");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "hook_refused", facts: { said: "tests failed" } } });
    expect(sh(p.repoPath, "status", "--porcelain")).toBe("");
  });

  test("Merge takes the new files too, as a PR does", async () => {
    const p = repo();
    put(p.worktree, "new.txt", "new\n");
    expect(await mergeTaskBranch(p)).toMatchObject({ ok: true });
    expect(sh(p.repoPath, "show", "main:new.txt")).toBe("new");
  });

  test("commits the task rewrote away don't come back from GitHub", async () => {
    const p = repo();
    put(p.worktree, "secret.txt", "s\n");
    sh(p.worktree, "add", ".");
    sh(p.worktree, "commit", "-qm", "with secret");
    sh(p.worktree, "push", "-q", "origin", "ducter/fix");
    sh(p.worktree, "reset", "-q", "--hard", "HEAD~1");
    put(p.worktree, "ok.txt", "ok\n");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ refusal: { code: "push_conflict" } });
    expect(sh(p.worktree, "ls-files").split("\n")).not.toContain("secret.txt");
  });

  test("the person's edits are left alone though their git autostashes", async () => {
    const p = repo();
    put(p.worktree, "a.txt", "theirs\n");
    sh(p.worktree, "commit", "-qam", "x");
    sh(p.repoPath, "config", "merge.autoStash", "true");
    put(p.repoPath, "a.txt", "the person's edit\n");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "checkout_dirty", facts: { files: ["a.txt"] } } });
    expect(readFileSync(join(p.repoPath, "a.txt"), "utf8")).toBe("the person's edit\n");
    expect(sh(p.repoPath, "stash", "list")).toBe("");
  });

  test("the base moved after the merge was worked out: worked out again, nothing undone", async () => {
    const p = repo();
    sh(p.repoPath, "switch", "-q", "-c", "mine");
    const wt2 = join(dir, "wt2");
    sh(p.repoPath, "worktree", "add", "-q", wt2, "-b", "two", "main");
    put(wt2, "two.txt", "two\n");
    sh(wt2, "add", ".");
    sh(wt2, "commit", "-qm", "two");
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const real = Bun.which("git")!;
    // Another merge lands right after git worked this one out.
    writeFileSync(join(bin, "git"), `#!/bin/sh\ncase "$*" in *merge-tree*) ${real} "$@"; c=$?; [ -f ${dir}/once ] || { touch ${dir}/once; ${real} -C ${p.repoPath} update-ref refs/heads/main two; }; exit $c;; esac\nexec ${real} "$@"\n`, { mode: 0o755 });
    const was = process.env.PATH;
    process.env.PATH = `${bin}:${was}`;
    try {
      expect(await mergeTaskBranch(p)).toMatchObject({ ok: true });
    } finally {
      process.env.PATH = was;
    }
    expect(existsSync(join(dir, "once"))).toBe(true);
    expect(sh(p.repoPath, "ls-tree", "--name-only", "main").split("\n")).toEqual(["a.txt", "b.txt", "c.txt", "two.txt"]);
  });

  test("the base being rebased, its folder gone, or its index held: each said as it is, the base not moved", async () => {
    const p = repo();
    sh(p.repoPath, "switch", "-q", "-c", "up");
    put(p.repoPath, "a.txt", "up\n");
    sh(p.repoPath, "commit", "-qam", "up");
    sh(p.repoPath, "switch", "-q", "main");
    put(p.repoPath, "a.txt", "main\n");
    sh(p.repoPath, "commit", "-qam", "mine");
    sh(p.repoPath, "rebase", "up");
    const main = sh(p.repoPath, "rev-parse", "main");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "base_busy", facts: { base: "main" } } });
    expect(sh(p.repoPath, "rev-parse", "main")).toBe(main);
    sh(p.repoPath, "rebase", "--abort");
    writeFileSync(join(p.repoPath, ".git/index.lock"), "");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "index_locked" } });
    rmSync(join(p.repoPath, ".git/index.lock"));
    sh(p.repoPath, "switch", "-q", "up");
    const gone = join(dir, "gone");
    sh(p.repoPath, "worktree", "add", "-q", gone, "main");
    rmSync(gone, { recursive: true });
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "checkout_gone", facts: { path: expect.stringContaining("gone") } } });
    expect(sh(p.repoPath, "rev-parse", "main")).toBe(main);
  });

  test("another task at work in the checkout it would merge into is named", async () => {
    const p = repo();
    expect(await mergeTaskBranch(p, { others: [{ cwd: `${p.repoPath}/`, title: "Tidy the docs" }] })).toMatchObject({ refusal: { code: "checkout_in_use", facts: { task: "Tidy the docs", base: "main" } } });
    expect(await mergeTaskBranch(p, { others: [{ cwd: p.worktree, title: "x" }] })).toMatchObject({ ok: true });
  });

  test("a turn under way behind a question is still a turn; one asked for while its work is committed starts after", async () => {
    const p = repo();
    put(p.worktree, "half.txt", "half\n");
    let busy = true;
    const sent: string[] = [];
    const { core, runner, tap } = await boot(p, { gh: ghScript('sleep 0.4; echo done >> "$(dirname "$0")/pr.done"; echo https://github.com/me/repo/pull/7'), report: false, harness: { busy: () => busy, send: (t) => void sent.push(`${existsSync(join(dir, "pr.done"))} ${t}`) } });
    core.tasks.setState("t1", "needs_you", "hot");
    expect((await tap("open_pr")).refusal).toEqual({ code: "still_working" });
    expect((await tap("merge")).refusal).toEqual({ code: "still_working" });
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
    busy = false;
    sent.length = 0;
    const pr = tap("open_pr");
    await Bun.sleep(100);
    await runner.send("t1", "one more thing", undefined, "user");
    expect(await pr).toMatchObject({ ok: true });
    expect(sent.filter((x) => x.includes("one more thing"))).toHaveLength(1);
    expect(sent.find((x) => x.includes("one more thing"))).toStartWith("true ");
  });
});

test("merged with a message waiting: said after it, and the task isn't archived under it", async () => {
  const p = repo();
  put(p.worktree, "half.txt", "half\n");
  writeFileSync(join(p.repoPath, ".git/hooks/pre-commit"), "#!/bin/sh\nsleep 0.5\n", { mode: 0o755 });
  const sent: string[] = [];
  const { core, runner, tap, until } = await boot(p, { harness: { send: (x) => void sent.push(x) } });
  sent.length = 0;
  const merged = tap("merge");
  await Bun.sleep(200);
  expect(await runner.send("t1", "and the tests", undefined, "user")).toEqual({ delivered: "queued" });
  expect(sent).toEqual([]);
  expect(await merged).toMatchObject({ ok: true });
  await until(() => sent.some((x) => x.includes("and the tests")));
  expect(sent).toHaveLength(1);
  expect(core.tasks.get("t1")!).toMatchObject({ attention: "working", residency: "hot" });
  expect(existsSync(p.worktree)).toBe(true);
});

test("lent to the person's terminal in the middle of a merge: theirs once it is over, and archived only when it is back (D1161)", async () => {
  const p = repo();
  put(p.worktree, "half.txt", "half\n");
  writeFileSync(join(p.repoPath, ".git/hooks/pre-commit"), "#!/bin/sh\nsleep 0.5\n", { mode: 0o755 });
  const { core, runner, tap, until } = await boot(p, { harness: { ends: true } });
  let on = false;
  core.lent = () => on;
  const merged = tap("merge");
  await Bun.sleep(200);
  on = true;
  expect(await runner.letGo!("t1")).toEqual({ ok: false, why: "turn" });
  expect(await merged).toMatchObject({ ok: true });
  expect(await runner.letGo!("t1")).toEqual({ ok: true });
  await Bun.sleep(30);
  expect(existsSync(p.worktree)).toBe(true);
  on = false;
  runner.goOn!("t1");
  await until(() => core.tasks.get("t1")!.residency === "archived" || undefined);
});

// ---------- its second check ----------

describe("a tap that can't be kept waiting for ever, or by the wrong one", () => {
  const hook = (p: Repo, name: string, text: string) => writeFileSync(join(p.repoPath, ".git/hooks", name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  const start = async (over: Record<string, any> = {}, wrap?: (run: GhRun, g: ReturnType<typeof gitHub>["g"]) => GhRun) => {
    const hub = gitHub(over);
    const clock = new FakeClock(Date.now());
    const b = await boot(repo(), { clock, homeGh: wrap ? wrap(hub.run, hub.g) : hub.run });
    seen(b.core, { ...SAW, approvedBy: ["ann"] });
    const tick = async () => (clock.advance(60_000), await Bun.sleep(60));
    return { ...b, ...hub, clock, tick };
  };
  /** The processes a hook wrote down, still running. */
  const left = (file: string) =>
    readFileSync(join(dir, file), "utf8").trim().split("\n").filter((pid) => {
      try {
        return process.kill(Number(pid), 0);
      } catch {
        return false;
      }
    });

  test("a task put down while a message waits for its commit stays down, and hears nothing", async () => {
    const p = repo();
    put(p.worktree, "n.txt", "n\n");
    const sent: string[] = [];
    const { core, runner, tap } = await boot(p, { gh: ghScript("sleep 1; echo https://github.com/me/repo/pull/7"), harness: { send: (x) => void sent.push(x) } });
    sent.length = 0;
    const pr = tap("open_pr");
    await Bun.sleep(200);
    const said = runner.send("t1", "one more", undefined, "user").catch(() => {});
    await Bun.sleep(100);
    await tap("drop");
    await Promise.all([pr, said]);
    await Bun.sleep(100);
    expect(core.tasks.get("t1")!.attention).toBe("dropped");
    expect(sent).toEqual([]);
  });

  test.each(["home", "worker"] as const)("on the %s, a hook that never ends is stopped with all it started; then the message goes", async (on) => {
    Object.assign(LIMITS, on === "home" ? { home: 1500 } : { worker: 1500 });
    const p = repo();
    put(p.worktree, "n.txt", "n\n");
    sh(p.worktree, "add", "n.txt");
    put(p.worktree, "n.txt", "n2\n");
    hook(p, "pre-commit", `sleep 60 & echo $! >> ${join(dir, "pids")}; echo $$ >> ${join(dir, "pids")}; wait`);
    const sent: string[] = [];
    const { runner, tap, until } = await boot(p, { on, gh: ghScript(), harness: { send: (x) => void sent.push(x) } });
    sent.length = 0;
    const was = sh(p.worktree, "status", "--porcelain");
    const pr = tap("open_pr");
    await Bun.sleep(200);
    expect(await runner.send("t1", "stop and look", undefined, "user")).toEqual({ delivered: "queued" });
    expect(sent).toEqual([]);
    expect(await pr).toMatchObject({ ok: false, refusal: { code: "commit_too_long", ways: [{ do: "ask" }, { do: "act", action: "open_pr" }] } });
    await until(() => sent.length > 0);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("stop and look");
    expect(left("pids")).toEqual([]);
    expect(runner.critical()).toEqual([]);
    expect(sh(p.worktree, "status", "--porcelain")).toBe(was);
    expect(existsSync(sh(p.worktree, "rev-parse", "--path-format=absolute", "--git-path", "index.lock"))).toBe(false);
  }, 20_000);

  test("a merge and a push are stopped the same way: the checkout is as it was, their edits too; one already made is said made", async () => {
    LIMITS.home = 1500;
    const p = repo();
    put(p.repoPath, "c.txt", "the person's edit\n");
    const main = sh(p.repoPath, "rev-parse", "main");
    hook(p, "pre-merge-commit", "exec sleep 60");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "merge_too_long", facts: { base: "main" }, ways: [{ do: "act", action: "merge" }] } });
    expect([sh(p.repoPath, "rev-parse", "main"), sh(p.repoPath, "status", "--porcelain")]).toEqual([main, "M c.txt"]);
    expect(existsSync(join(p.repoPath, "b.txt"))).toBe(false);
    rmSync(join(p.repoPath, ".git/hooks/pre-merge-commit"));
    hook(p, "pre-push", "exec sleep 60");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ refusal: { code: "push_too_long", ways: [{ do: "act", action: "open_pr" }] } });
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
    hook(p, "post-merge", "exec sleep 60");
    hook(p, "post-commit", "exec sleep 60");
    put(p.worktree, "n.txt", "n\n");
    const done = await mergeTaskBranch(p);
    expect(done).toMatchObject({ ok: true, ref: sh(p.repoPath, "rev-parse", "main") });
    expect(sh(p.repoPath, "show", "main:n.txt")).toBe("n");
    expect(sh(p.worktree, "status", "--porcelain")).toBe("");
  }, 30_000);

  test("git has no terminal to ask on, and a hook's background work doesn't hold the answer", async () => {
    const p = repo();
    put(p.worktree, "n.txt", "n\n");
    hook(p, "pre-commit", `(sleep 20 &) ; { echo "[$GIT_TERMINAL_PROMPT]"; (: </dev/tty) 2>/dev/null && echo tty || echo none; } > ${join(dir, "asked")}`);
    const at = Date.now();
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ ok: true });
    expect(Date.now() - at).toBeLessThan(15_000);
    expect(readFileSync(join(dir, "asked"), "utf8")).toBe("[0]\nnone\n");
  }, 30_000);

  test("pointed at another branch in the moment it merged: said on the task for good, never as the person's merge", async () => {
    const { core, tap, frames, tick } = await start({}, (run, g) => async (a, o) => (a[1] === "merge" && (g.base = "release"), run(a, o)));
    const line = { code: "pr_merged_elsewhere", facts: { pr: "me/repo#7", base: "release", saw: "main" }, ways: [{ do: "open", url: "https://github.com/me/repo/pull/7" }] };
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: false, message: "me/repo#7 was pointed at release just before it merged, so it went into release, not main.", refusal: line });
    expect(card(core)).toMatchObject({ state: "merged", merge: { state: "stopped", refusal: line } });
    // The watch's own look finds it merged; the line stays.
    core.log.append({ stream: "task:t1", origin: "system", kind: "owned_news", body: { taskId: "t1", pr: "me/repo#7", news: [], seen: { state: "merged" } } as never });
    await tick();
    expect(card(core)).toMatchObject({ state: "merged", merge: { refusal: { code: "pr_merged_elsewhere" } } });
    expect(core.tasks.get("t1")!.integrated).toBeUndefined();
    expect(JSON.stringify(frames)).not.toContain("the user merged");
    const told = core.log.read({ stream: "channel", kinds: ["job_status"], limit: 100 }).filter((e) => e.origin === "user").map((e) => (e.body as { text: string }).text);
    expect(told).toEqual([expect.stringContaining("so it went into release, not main")]);
  });

  test("two tasks with the same PR: Stop on either ends the wait, and the one it was taken from says so", async () => {
    const { createPrMerges } = await import("../../core/src/pr-merges.ts");
    for (const from of ["t1", "t2"]) {
      const hub = gitHub(BUSY);
      const of = (taskId: string) => ({ taskId, place: { device: "local" }, attention: "done", prs: [{ pr: "me/repo#7", state: "open", at: "1" }] });
      const said: { taskId: string; state: string }[] = [];
      const m = createPrMerges({ log: { read: () => [], append: (e: any) => void said.push(e.body) } as never, tasks: { get: of } as never, clock: new FakeClock(), gh: { run: hub.run, sleep: async () => {} } });
      stops.push(() => m.stop());
      const states = () => said.map((b) => `${b.taskId} ${b.state}`);
      await m.act("t1", { pr: "me/repo#7", how: "when_ready", ...SAW });
      await m.act("t2", { pr: "me/repo#7", how: "when_ready", ...SAW });
      expect(states()).toEqual(["t1 waiting", "t1 stopped", "t2 waiting"]);
      expect(await m.act(from, { pr: "me/repo#7", how: "stop" })).toMatchObject({ ok: true });
      expect(states().at(-1)).toBe("t2 stopped");
      Object.assign(hub.g, GREEN);
      await m.look();
      expect(hub.calls).toEqual([]);
    }
  });

  test("Ducter's own update of the branch, shown late or not read back, doesn't end its wait; anyone else's commit does", async () => {
    for (const how of ["late", "unread", "lost"] as const) {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
      let went = false;
      let blind = 0;
      const { core, tap, g, tick, calls } = await start({ status: "BEHIND" }, (run) => async (a, o) => {
        if (a.join(" ").includes("updatePullRequestBranch") && !went) {
          went = true;
          if (how === "late") return { code: 0, out: "{}", err: "" };
          blind = how === "unread" ? 4 : 0;
          await run(a, o);
          return how === "lost" ? { code: 1, out: "", err: "HTTP 502" } : { code: 0, out: "{}", err: "" };
        }
        return blind-- > 0 ? { code: 1, out: "", err: "HTTP 502" } : run(a, o);
      });
      expect(await tap("merge_pr", { how: "when_ready", ...SAW })).toMatchObject({ ok: true, waiting: true });
      Object.assign(g, GREEN, { head: "h2" });
      await tick();
      expect([how, card(core).merge?.state]).toEqual([how, "waiting"]);
      await tick();
      expect([how, card(core).state]).toEqual([how, "merged"]);
      expect(calls.filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 7 -R me/repo --squash --match-head-commit h2"]);
      for (const s of stops.splice(0).reverse()) await s();
    }
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    const { core, tap, g, tick } = await start({ status: "BEHIND", parents: "x1 m1" }, (run) => async (a, o) => (a.join(" ").includes("updatePullRequestBranch") ? { code: 0, out: "{}", err: "" } : run(a, o)));
    await tap("merge_pr", { how: "when_ready", ...SAW });
    Object.assign(g, GREEN, { head: "h2" });
    await tick();
    expect(card(core).merge).toMatchObject({ state: "stopped", refusal: { code: "pr_moved" } });
  }, 30_000);

  test("Stop in the queue, then Merge again at once: out, then in again, and still waiting", async () => {
    let slow = false;
    const { core, tap, g, tick } = await start({ queue: true }, (run) => async (a, o) => (slow && a.join(" ").includes("dequeue") && (await Bun.sleep(200)), run(a, o)));
    await tap("merge_pr", SAW);
    slow = true;
    await tap("merge_pr", { how: "stop" });
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: true, waiting: true });
    await Bun.sleep(300);
    expect(g.queued).toBe(true);
    await tick();
    expect(card(core).merge).toMatchObject({ state: "waiting" });
  });

  test("a place in the queue somebody else gave it is left there, and Stop says it may still merge", async () => {
    const { core, tap, g, calls } = await start({ queue: true, queued: true });
    expect(await tap("merge_pr", SAW)).toMatchObject({ ok: true, waiting: true });
    expect(await tap("merge_pr", { how: "stop" })).toMatchObject({ ok: true });
    await Bun.sleep(50);
    expect([g.queued, calls]).toEqual([true, []]);
    expect(card(core).merge).toMatchObject({ state: "stopped", refusal: { code: "pr_others_queue", ways: [{ do: "open" }] } });
  });

  test("a submodule at a commit nobody can get isn't pushed for others to miss", async () => {
    const p = repo();
    const lib = join(dir, "lib");
    Bun.spawnSync(["git", "init", "-q", "-b", "main", lib]);
    put(lib, "s", "1");
    sh(lib, "add", ".");
    sh(lib, "commit", "-qm", "s1");
    sh(p.worktree, "-c", "protocol.file.allow=always", "submodule", "add", "-q", lib, "lib");
    sh(p.worktree, "commit", "-qm", "sub");
    const inside = join(p.worktree, "lib");
    put(inside, "s", "2");
    sh(inside, "commit", "-qam", "s2");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ refusal: { code: "submodule_unpushed", facts: { files: ["lib"] }, ways: [{ do: "ask" }, { do: "changes" }] } });
    expect(sh(p.origin, "branch", "--list", "ducter/*")).toBe("");
    sh(inside, "push", "-q", "origin", "HEAD:refs/heads/s2");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject({ ok: true });
  });

  test("another task at work in a folder of the checkout holds the merge; one in a worktree kept inside it doesn't", async () => {
    const p = repo();
    mkdirSync(join(p.repoPath, "pkg"));
    expect(await mergeTaskBranch(p, { others: [{ cwd: join(p.repoPath, "pkg"), title: "Other" }] })).toMatchObject({ refusal: { code: "checkout_in_use", facts: { task: "Other" } } });
    const nested = join(p.repoPath, ".worktrees", "x");
    sh(p.repoPath, "worktree", "add", "-q", nested, "-b", "x", "main");
    expect(await mergeTaskBranch(p, { others: [{ cwd: nested, title: "Other" }] })).toMatchObject({ ok: true });
  });

  test("a commit that couldn't be signed says so, however it is made, and leaves nothing behind", async () => {
    const p = repo();
    sh(p.repoPath, "config", "commit.gpgsign", "true");
    sh(p.repoPath, "config", "gpg.program", "/usr/bin/false");
    const no = { refusal: { code: "sign_failed", facts: { said: "gpg failed to sign the data" } } };
    expect(await mergeTaskBranch(p)).toMatchObject(no);
    expect(sh(p.repoPath, "status", "--porcelain")).toBe("");
    sh(p.repoPath, "switch", "-q", "-c", "mine");
    expect(await mergeTaskBranch(p)).toMatchObject(no); // the base checked out nowhere
    put(p.worktree, "n.txt", "n\n");
    expect(await openDraftPr(p, { gh: ghScript(), commit: "T" })).toMatchObject(no);
    expect(sh(p.worktree, "status", "--porcelain")).toBe("?? n.txt");
  });

  test("a git from before --no-autostash merges; an autostash asked for on the branch itself is still off", async () => {
    const p = repo();
    const real = Bun.which("git", { PATH: process.env.PATH! })!;
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "git"), `#!/bin/sh\ncase " $* " in *" --no-autostash "*) echo "error: unknown option" >&2; exit 129;; esac\nexec ${real} "$@"\n`, { mode: 0o755 });
    const was = process.env.PATH;
    process.env.PATH = `${bin}:${was}`;
    try {
      expect(await mergeTaskBranch(p)).toMatchObject({ ok: true });
    } finally {
      process.env.PATH = was;
    }
    put(p.worktree, "a.txt", "theirs\n");
    sh(p.worktree, "commit", "-qam", "x");
    sh(p.repoPath, "config", "branch.main.mergeOptions", "--autostash");
    put(p.repoPath, "a.txt", "the person's edit\n");
    expect(await mergeTaskBranch(p)).toMatchObject({ refusal: { code: "checkout_dirty" } });
    expect(readFileSync(join(p.repoPath, "a.txt"), "utf8")).toBe("the person's edit\n");
  });
});

// ---------- D1285: what the person wrote in the change themselves, and every way it is merged ----------

describe.each(["home", "worker"] as const)("their own edit, saved in a task's working copy on the %s", (on) => {
  const start = async (over: Record<string, any> = {}, text = "b\n") => {
    const hub = gitHub(over);
    const clock = new FakeClock(Date.now());
    const p = repo();
    if (text !== "b\n") put(p.worktree, "b.txt", text), sh(p.worktree, "commit", "-qam", "more");
    sh(p.worktree, "push", "-q", "origin", "ducter/fix");
    hub.g.head = sh(p.worktree, "rev-parse", "HEAD");
    const told: string[] = [];
    const b = await boot(p, { on, clock, gh: ghScript(), harness: { send: (x) => void told.push(x) }, ...(on === "home" ? { homeGh: hub.run } : { workerGh: hub.run }) });
    let n = 0;
    const file = () => readFileSync(join(p.worktree, "b.txt"), "utf8");
    /** As their page sends it. */
    const send = (req: object, taskId = "t1") => {
      const id = `w${++n}`;
      b.ws.send(JSON.stringify({ t: "wb", id, taskId, req }));
      return b.until(() => b.frames.find((f): f is Extract<ServerFrame, { t: "wb" }> => f.t === "wb" && f.id === id));
    };
    /** Lines of b.txt (line 1, unless said). */
    const edit = (text: string | null, o: { from?: number; to?: number; id?: string; undo?: true; was?: string; task?: string } = {}) =>
      send({ op: "edit", path: "b.txt", was: o.was ?? file(), from: o.from ?? 1, to: o.to ?? o.from ?? 1, text, id: o.id ?? `e${n}`, ...(o.undo ? { undo: true } : {}) }, o.task);
    const pushed = () => {
      sh(p.worktree, "commit", "-qam", "their edit"), sh(p.worktree, "push", "-q", "origin", "ducter/fix");
      hub.g.head = sh(p.worktree, "rev-parse", "HEAD");
    };
    /** The commit and base they see as they tap. */
    const saw = () => ({ head: hub.g.head as string, base: "main" });
    return { ...b, ...hub, p, clock, send, edit, pushed, saw, file, told };
  };
  const OUT = { ok: false, refusal: { code: "edit_out", facts: { files: ["b.txt"] } } };

  test("Merge into main and Open draft PR take it along", async () => {
    const { p, tap, edit } = await start();
    expect(await edit("mine")).toMatchObject({ ok: true });
    expect(await tap("open_pr")).toMatchObject({ ok: true });
    expect(sh(p.origin, "show", "ducter/fix:b.txt")).toBe("mine");
    expect(await edit("mine too")).toMatchObject({ ok: true });
    expect(await tap("merge")).toMatchObject({ ok: true });
    expect(sh(p.repoPath, "show", "main:b.txt")).toBe("mine too");
  });

  test("an open PR it isn't in is not merged: said, with both ways on; in it, or left out by their word, it goes", async () => {
    const a = await start();
    seen(a.core);
    await a.edit("mine");
    const no = await a.tap("merge_pr", a.saw());
    expect([no.ok, a.calls, a.g.state]).toEqual([false, [], "OPEN"]);
    expect(no.refusal).toEqual({ code: "edit_out", facts: { pr: "me/repo#7", files: ["b.txt"] }, ways: [{ do: "ask" }, { do: "act", action: "merge_pr", how: "as_is", ...a.saw() }] });
    a.pushed();
    expect(await a.tap("merge_pr", a.saw())).toMatchObject({ ok: true, ref: "c".repeat(40) });
  });

  test("a line taken out, one more among equal ones, one taken back after it went in, one the task wrote over in part, a file given another name", async () => {
    const a = await start({}, "a {\n}\n}\n}\nend\n");
    seen(a.core);
    const refused = async () => (expect(await a.tap("merge_pr", a.saw())).toMatchObject(OUT), a.pushed());
    await a.edit(null, { from: 3 });
    await refused();
    await a.edit("}\n}", { from: 2 });
    await refused();
    await a.edit("mine", { from: 5, id: "x" });
    a.pushed();
    await a.edit("end", { from: 5, id: "x", undo: true });
    await refused();
    await a.edit("one", { from: 5 });
    await a.edit("two", { from: 5, id: "y" });
    await a.edit("one", { from: 5, id: "y", undo: true });
    await refused();
    await a.edit("p\nq\nr", { from: 2, to: 4 });
    put(a.p.worktree, "b.txt", a.file().replace("q", "agent"));
    await refused();
    await a.edit("last", { from: 1 });
    sh(a.p.worktree, "mv", "b.txt", "z.txt");
    await refused();
    expect([a.calls, a.g.state]).toEqual([[], "OPEN"]);
    // Committed under its new name, it is in.
    expect(await a.tap("merge_pr", a.saw())).toMatchObject({ ok: true });
  });

  test("edited in another task's page, merged from this one: that task is named, and asked to put it in", async () => {
    const a = await start();
    seen(a.core);
    a.core.log.append({ stream: "task:t2", origin: "user", kind: "task_open", body: { taskId: "t2", title: "Go on with it", project: "", place: a.core.tasks.get("t1")!.place, harness: "claude-code", brief: "x" } } as never);
    expect(await a.edit("mine", { task: "t2" })).toMatchObject({ ok: true, answer: { saved: true } });
    const no = await a.tap("merge_pr", a.saw());
    expect(no.refusal).toMatchObject({ code: "edit_out_there", facts: { task: "Go on with it", files: ["b.txt"] }, ways: [{ do: "ask", task: "t2" }, { how: "as_is" }] });
    expect(await a.tap("merge_pr", { how: "as_is", ...a.saw() })).toMatchObject({ ok: true, ref: "c".repeat(40) });
  });

  test("put aside by the task: said, and its words ask for it back; use mine puts it into the copy again", async () => {
    const a = await start();
    seen(a.core);
    await a.edit("mine");
    sh(a.p.worktree, "stash");
    const no = await a.tap("merge_pr", a.saw());
    expect(no.refusal).toMatchObject({ code: "edit_over", facts: { files: ["b.txt"] }, ways: [{ do: "ask" }, { how: "as_is" }] });
    expect(a.calls).toEqual([]);
    await a.edit("mine");
    expect(await a.tap("merge_pr", a.saw())).toMatchObject(OUT);
    a.pushed();
    expect(await a.tap("merge_pr", a.saw())).toMatchObject({ ok: true });
  });

  test("the notes of what they edited are damaged: that is said, by the file's name where the Log has it", async () => {
    const a = await start();
    seen(a.core);
    await a.edit("mine");
    a.pushed();
    writeFileSync(join(a.core.dataDir, "edits/t1/edits.json"), "{");
    expect((await a.tap("merge_pr", a.saw())).refusal).toMatchObject({ code: "edit_untold", facts: { files: ["b.txt"] } });
    expect(await a.tap("merge_pr", { how: "as_is", ...a.saw() })).toMatchObject({ ok: true });
  });

  test("a task put down for days and put back: its copy is there, and so is what they wrote in it", async () => {
    const a = await start();
    a.core.log.append({ stream: "task:t2", origin: "user", kind: "task_open", body: { taskId: "t2", title: "Another", project: "", place: { ...a.core.tasks.get("t1")!.place, branch: "ducter/other" }, harness: "claude-code", brief: "x" } } as never);
    await a.edit("mine");
    await a.tap("drop");
    expect(a.core.tasks.get("t1")!.attention).toBe("dropped");
    a.clock.advance(3 * 86_400_000);
    // Another edit is when what is over is cleared away.
    await a.edit("two", { task: "t2", id: "other" });
    expect(existsSync(join(a.core.dataDir, "edits/t1/edits.json"))).toBe(true);
    await a.tap("reopen");
    seen(a.core);
    expect(await a.tap("merge_pr", a.saw())).toMatchObject(OUT);
  });

  test("the whole-file editor and Undo of a file are theirs, too; neither goes into a merge under way", async () => {
    const a = await start();
    seen(a.core);
    const version = async () => ((await a.send({ op: "read", path: "b.txt" })) as { answer: { version: string } }).answer.version;
    expect(await a.send({ op: "write", path: "b.txt", text: "all mine\n", base: await version() })).toMatchObject({ ok: true });
    expect(await a.tap("merge_pr", a.saw())).toMatchObject(OUT);
    a.pushed();
    expect(await a.send({ op: "revert", path: "b.txt" })).toMatchObject({ ok: true });
    expect(await a.tap("merge_pr", a.saw())).toMatchObject(OUT);
    put(a.p.worktree, "b.txt", "again\n");
    writeFileSync(join(a.p.repoPath, ".git/hooks/pre-commit"), "#!/bin/sh\nsleep 1\n", { mode: 0o755 });
    const base = await version(), merging = a.tap("merge");
    await Bun.sleep(400);
    expect(await a.send({ op: "write", path: "b.txt", text: "too late\n", base })).toMatchObject({ ok: false, error: "merging" });
    await merging;
  });

  test("the edit and Merge at one moment; the same save sent again after its answer was lost", async () => {
    const a = await start();
    seen(a.core);
    const was = a.file(), saved = a.edit("b\nadded", { id: "same" });
    const no = await a.tap("merge_pr", a.saw());
    expect(await saved).toMatchObject({ ok: true, answer: { saved: true } });
    expect(no).toMatchObject(OUT);
    expect(await a.edit("b\nadded", { id: "same", was })).toMatchObject({ ok: true, answer: { saved: true, from: 1, to: 2 } });
    expect(a.file()).toBe("b\nadded\n");
  });

  test("without it: the merge they chose goes on, also when it has to wait; the next edit is asked about anew", async () => {
    const a = await start(BUSY);
    seen(a.core);
    await a.edit("mine");
    expect((await a.tap("merge_pr", { how: "when_ready", ...a.saw() })).refusal?.code).toBe("edit_out");
    // Going on covers what was said, not an edit from after.
    await a.edit("mine, and more");
    expect((await a.tap("merge_pr", { how: "as_is", ...a.saw() })).refusal?.code).toBe("edit_out");
    a.clock.advance(1000);
    expect(await a.tap("merge_pr", { how: "as_is", ...a.saw() })).toMatchObject({ ok: true });
    expect(await a.tap("merge_pr", { how: "when_ready", ...a.saw() })).toMatchObject({ ok: true, waiting: true });
    a.clock.advance(60_000);
    await Bun.sleep(100);
    expect(card(a.core).merge?.state).toBe("waiting");
    await a.edit("mine again");
    Object.assign(a.g, GREEN);
    a.clock.advance(60_000);
    await a.until(() => card(a.core).merge?.state === "stopped" || undefined);
    expect(card(a.core).merge).toMatchObject({ state: "stopped", refusal: { code: "edit_out", facts: { files: ["b.txt"] } } });
    expect(a.calls).toEqual([]);
    expect((await a.tap("merge_pr", a.saw())).refusal?.code).toBe("edit_out");
    expect(await a.tap("merge_pr", { how: "as_is", ...a.saw() })).toMatchObject({ ok: true, ref: "c".repeat(40) });
  });

  test("edited while it waits, and GitHub merged it before the next look: said, never as if it were in", async () => {
    const a = await start(BUSY);
    seen(a.core);
    expect(await a.tap("merge_pr", { how: "when_ready", ...a.saw() })).toMatchObject({ ok: true, waiting: true });
    a.clock.advance(1000);
    await a.edit("mine");
    a.merge();
    a.clock.advance(60_000);
    await a.until(() => card(a.core).state === "merged" || undefined);
    expect(card(a.core).merge).toMatchObject({ refusal: { code: "edit_late", facts: { files: ["b.txt"] }, ways: [{ do: "ask" }] } });
  });

  test("while it is being merged nothing more is saved into it, and what was being saved goes along", async () => {
    const a = await start();
    writeFileSync(join(a.p.repoPath, ".git/hooks/pre-commit"), "#!/bin/sh\nsleep 1\n", { mode: 0o755 });
    const first = a.edit("mine");
    const merging = a.tap("merge");
    expect(await first).toMatchObject({ ok: true });
    await Bun.sleep(400);
    expect(await a.edit("too late")).toMatchObject({ ok: false, error: "merging" });
    expect(await merging).toMatchObject({ ok: true });
    expect(sh(a.p.repoPath, "show", "main:b.txt")).toBe("mine");
  });

  test("their edit is told against the commit they merge, whatever this copy last heard of the branch; an app that names none, against the one last read", async () => {
    const a = await start();
    const was = a.saw();
    await a.edit("mine");
    a.pushed();
    // GitHub's branch was put back to before their edit: this copy still thinks it is there.
    a.g.head = was.head;
    seen(a.core, was);
    expect((await a.tap("merge_pr", was)).refusal?.code).toBe("edit_out");
    expect((await a.tap("merge_pr")).refusal?.code).toBe("edit_out");
    // A commit nobody can get: that can't be told, and is said.
    expect((await a.tap("merge_pr", { head: "f".repeat(40), base: "main" })).refusal?.code).toBe("edit_untold");
    expect(a.calls).toEqual([]);
  });

  test("the task hears of an edit, and of its being taken back once it had heard", async () => {
    const a = await start();
    const note = async () => {
      const said = a.told.length;
      a.ws.send(JSON.stringify({ t: "task_send", taskId: "t1", text: "go on", clientId: `s${said}` }));
      return a.until(() => a.told[said]);
    };
    await a.edit("mine", { id: "x" });
    expect(await note()).toContain("the user edited b.txt themselves");
    await a.edit("b", { id: "x", undo: true });
    expect(await note()).toContain("took back an edit of their own in b.txt");
    // Made and taken back between two of its turns: nothing to hear.
    await a.edit("mine", { id: "z" });
    await a.edit("b", { id: "z", undo: true });
    expect(await note()).not.toContain("the user");
  });
});

test("their edit on a computer that can't be reached: a merge says it can't tell, until they go on without it", async () => {
  const hub = gitHub();
  const p = repo();
  sh(p.worktree, "push", "-q", "origin", "ducter/fix");
  const b = await boot(p, { on: "worker", homeGh: hub.run });
  seen(b.core);
  const wb = async (id: string, req: object) => (b.ws.send(JSON.stringify({ t: "wb", id, taskId: "t1", req })), b.until(() => b.frames.find((f): f is Extract<ServerFrame, { t: "wb" }> => f.t === "wb" && f.id === id)));
  await wb("w1", { op: "edit", path: "b.txt", was: "b\n", from: 1, to: 1, text: "mine", id: "e1" });
  b.away();
  const no = await b.tap("merge_pr", SAW);
  expect(no.refusal).toEqual({ code: "edit_unsure", facts: { pr: "me/repo#7", device: "vps-2", files: ["b.txt"] }, ways: [{ do: "act", action: "merge_pr" }, { do: "act", action: "merge_pr", how: "as_is", head: "h1", base: "main" }] });
  expect(hub.calls).toEqual([]);
  expect(await b.tap("merge_pr", { how: "as_is", ...SAW })).toMatchObject({ ok: true });
});
