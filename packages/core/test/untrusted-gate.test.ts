// D780: a task that started from untrusted content carries the mark, and its push asks.
// Its step card is the person's own (no default, no Always do this, no standing go answers it, never
// by voice), says why, and on their own Go Ducter pushes the branch itself; a task from the
// person's own words behaves as before; the mark survives a restart and a switch of agent.
// Fakes only (a stub runner, no model, no git).
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { untrustedLine } from "@ducter/protocol";
import { talkFloor } from "@ducter/protocol/src/talk.ts";
import { startCore } from "../src/core.ts";
import { plainAsk } from "../src/decisions.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
};

function boot(dir?: string) {
  const t = dir ? undefined : tempDir();
  const dataDir = dir ?? join(t!.dir, "data");
  const core = startCore({ dataDir, port: 0, push: false, batchMs: 5 });
  const stop = () => core.stop();
  stops.push(stop);
  if (t) stops.unshift(t.cleanup);
  core.settings.set({ language: "zh" });
  core.setPartner({ onTrigger: () => {} });
  const told: { taskId: string; text: string }[] = [];
  const pushed: string[] = [];
  const prs: string[] = [];
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async (taskId: string, text: string) => (told.push({ taskId, text }), { delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch: async (taskId: string) => {
      pushed.push(taskId);
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "runner", raw: { effect: "outside", what: "push", ref: "ducter/fix", readBack: "4f1c2d9", to: "nowledge-co/mem" } } }); // as the runner notes it (D1272)
      return { ok: true, message: "Pushed ducter/fix to GitHub.", ref: "ducter/fix", sha: "4f1c2d9e8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e" };
    },
    openPr: async (taskId: string) => (prs.push(taskId), { ok: true, message: "Opened a draft PR for ducter/fix.", ref: "https://github.com/nowledge-co/mem/pull/7" }),
  } as unknown as Runner);
  return { core, told, pushed, prs, dataDir, stop };
}

const MARK = { from: ["web" as const, "account" as const] };

function task(core: ReturnType<typeof startCore>, taskId: string, untrusted?: typeof MARK) {
  core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: "按邮件修复登录页", project: "", place: { kind: "repo", device: "local", repoPath: "/r/mem", clone: "nowledge-co/mem", branch: "ducter/fix" }, harness: "codex", brief: "修复邮件里说的问题", ...(untrusted ? { untrusted } : {}) } });
  core.tasks.setState(taskId, "working", "hot");
}

function ask(core: ReturnType<typeof startCore>, taskId: string, step: "branch_push" | "pr_open" | "ci_rerun") {
  core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "needs_input", summary: "修好了，测试通过。", evidence: [], questions: [{ id: "q", text: "把 ducter/fix 推到 GitHub？", blocking: true, default: "推送", reversible: true, step, to: "nowledge-co/mem" }] } });
  return core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).map((e) => e.body as Bodies["decision"]).at(-1)!;
}

test("an untrusted-sourced task's push asks: the person's own Go only, the why on the card, and Ducter pushes", async () => {
  const { core, told, pushed } = boot();
  task(core, "t1", MARK);
  expect(core.tasks.get("t1")?.untrusted).toEqual(MARK);
  const d = ask(core, "t1", "branch_push");
  expect(d.untrusted).toEqual({ ...MARK, step: "branch_push", branch: "ducter/fix", to: "nowledge-co/mem" });
  // The floor: no default, no countdown, no Always do this, no answer for the person, never by voice.
  expect(d.defaultOption).toBe("hold");
  expect(d.defaultAt).toBeUndefined();
  expect(d.always).toBeUndefined();
  expect(plainAsk(d)).toBe(false);
  expect(talkFloor(d)).toBe("untrusted");
  expect(untrustedLine(d.untrusted!, "zh")).toBe("这事是从一个网页和一封邮件或文档来的，内容不是你写的，所以推送之前先问你一声。");
  expect(untrustedLine(d.untrusted!, "en")).toBe("This one came from a web page you didn't write and an email or document you didn't write, so it asks before anything goes out.");

  core.decisions.decide(d.decisionId, "go");
  await until(() => told.length === 2);
  expect(pushed).toEqual(["t1"]);
  expect(told[0]!.text).toContain("Ducter is pushing your branch now");
  expect(told[1]!.text).toContain("Pushed ducter/fix to GitHub.");
});

test("pr_open: Go opens a draft PR through Ducter; Hold pushes nothing", async () => {
  const { core, told, pushed, prs } = boot();
  task(core, "t1", MARK);
  const held = ask(core, "t1", "branch_push");
  core.decisions.decide(held.decisionId, "hold");
  await new Promise((r) => setTimeout(r, 50));
  expect(pushed).toEqual([]);
  const d = ask(core, "t1", "pr_open");
  core.decisions.decide(d.decisionId, "go");
  await until(() => prs.length === 1 && told.some((x) => x.text.includes("pull/7")));
  expect(pushed).toEqual([]);
  const job = core.log.read({ stream: "channel", kinds: ["job_status"], limit: 50 }).map((e) => e.body as Bodies["job_status"]).find((b) => b.taskId === "t1" && b.act === "open_pr");
  expect(job?.ref).toBe("https://github.com/nowledge-co/mem/pull/7");
});

test("a standing go doesn't waive it: the person's kept go for pushes covers their own tasks, never a marked one", async () => {
  const { core, pushed } = boot();
  core.standing.tap("branch_push", ["nowledge-co"], new Date().toISOString(), "以后这类直接做");
  // A task from the person's own words: as before, their kept go answers it.
  task(core, "mine");
  const own = ask(core, "mine", "branch_push");
  expect(own.untrusted).toBeUndefined();
  await until(() => !core.decisions.isPending(own.decisionId));
  expect(core.decisions.resolution(own.decisionId)).toMatchObject({ option: "go", by: "said", action: "branch_push" });
  // A marked task: it waits for the person.
  task(core, "t1", MARK);
  const d = ask(core, "t1", "branch_push");
  await new Promise((r) => setTimeout(r, 80));
  expect(core.decisions.isPending(d.decisionId)).toBe(true);
  expect(core.answerFor?.(d.decisionId, "branch_push").ok).toBe(false);
  expect(core.always!.tap(d.decisionId).ok).toBe(false);
  expect(pushed).toEqual([]);
});

test("a person-sourced task's step card: Always do this offered, Go forwarded, Ducter pushes nothing; the outward step has no default (D984)", async () => {
  const { core, told, pushed } = boot();
  task(core, "mine");
  const d = ask(core, "mine", "branch_push");
  expect(d.untrusted).toBeUndefined();
  expect(d.always).toEqual({ action: "branch_push", where: ["nowledge-co"] });
  // D984: a Go that would reach other people has no default, whoever the task came from: it waits for the person's own tap.
  expect(d.defaultOption).toBe("hold");
  expect(d.defaultAt).toBeUndefined();
  await Bun.sleep(120);
  expect(core.log.read({ kinds: ["decision_resolved"] })).toHaveLength(0);
  expect(pushed).toEqual([]);
  core.decisions.decide(d.decisionId, "go");
  await until(() => told.length === 1);
  expect(told[0]!.text).toContain("Go: 推送");
  expect(pushed).toEqual([]);
});

test("the mark survives a switch of agent (a later task_open without it) and a restart", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const dir = join(t.dir, "data");
  const a = boot(dir);
  task(a.core, "t1", MARK);
  // A switch rewrites task_open with another harness; even one that forgot the mark keeps it.
  a.core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "按邮件修复登录页", project: "", place: { kind: "repo", device: "local", repoPath: "/r/mem", clone: "nowledge-co/mem", branch: "ducter/fix" }, harness: "claude-code", brief: "修复邮件里说的问题" } });
  expect(a.core.tasks.get("t1")?.harness).toBe("claude-code");
  expect(a.core.tasks.get("t1")?.untrusted).toEqual(MARK);
  await a.stop();
  stops.splice(stops.indexOf(a.stop), 1);
  const b = boot(dir);
  expect(b.core.tasks.get("t1")?.untrusted).toEqual(MARK);
  const d = ask(b.core, "t1", "branch_push");
  expect(d.untrusted?.step).toBe("branch_push");
});

test("D939 (research/304 row 6): a push from the task's own clone in its scratch folder carries the folder and branch to the Go", async () => {
  const { core, told, dataDir } = boot();
  const calls: unknown[] = [];
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async (taskId: string, text: string) => (told.push({ taskId, text }), { delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch: async (taskId: string, clone?: unknown) => (calls.push({ taskId, clone }), { ok: true, message: "Opened a draft PR for release/0.10.133 on nowledge-co/mem.", ref: "https://github.com/nowledge-co/mem/pull/13200" }),
    openPr: async () => ({ ok: false, message: "not this way" }),
  } as unknown as Runner);
  // An Auto's run: no repo place of Ducter's, a fresh clone in its scratch folder.
  core.log.append({ stream: "task:t9", origin: "system", kind: "task_open", body: { taskId: "t9", title: "发个 rc", project: "", place: { kind: "none" }, harness: "codex", brief: "按 mem-release 发 rc", untrusted: { from: ["chat"] } } });
  core.tasks.setState("t9", "working", "hot");
  const dir = join(dataDir, "scratch", "t9", "mem");
  const question = { id: "q", text: "把 release/0.10.133 推到 nowledge-co/mem 并开 PR？", blocking: true, default: "推送", reversible: true, step: "pr_open" as const, repoDir: dir, branch: "release/0.10.133", to: "nowledge-co/mem" };
  core.log.append({ stream: "task:t9", origin: "task", kind: "report", body: { taskId: "t9", state: "needs_input", summary: "rc 分支好了。", evidence: [], questions: [question] } });
  const d = core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).map((e) => e.body as Bodies["decision"]).at(-1)!;
  expect(d.untrusted).toEqual({ from: ["chat"], step: "pr_open", at: { dir, branch: "release/0.10.133" }, to: "nowledge-co/mem" });
  core.decisions.decide(d.decisionId, "go");
  await until(() => calls.length === 1 && told.length === 2);
  expect(calls).toEqual([{ taskId: "t9", clone: { at: { dir, branch: "release/0.10.133" }, pr: true } }]);
  expect(told[1]!.text).toContain("pull/13200");
});

// hel 2026-12-10 (e3hcw6by): a Codex task with its own branch asked pr_open and also named a clone;
// the Go pushed the branch only, and Ducter logged "opened this task's draft PR: ducter/task-…".
test("pr_open on a task that names its own copy opens the PR through openPr; the card says draft", async () => {
  const { core, told, pushed, prs } = boot();
  task(core, "t5", MARK);
  core.log.append({ stream: "task:t5", origin: "task", kind: "report", body: { taskId: "t5", state: "needs_input", summary: "修好了。", evidence: [], questions: [{ id: "q", text: "修好了，测试都过了，现在开 PR 吗？", blocking: true, default: "Ready PR", reversible: true, step: "pr_open", branch: "ducter/fix", to: "nowledge-co/mem" }] } });
  const d = core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).map((e) => e.body as Bodies["decision"]).at(-1)!;
  expect(d.goLabel).toBe("开草稿 PR");
  core.decisions.decide(d.decisionId, "go");
  await until(() => prs.length === 1 && told.some((x) => x.text.includes("pull/7")));
  expect([pushed, prs]).toEqual([[], ["t5"]]);
});

test("a PR is said opened only with its link read back: a push that came back with only a branch is told truthfully, and nothing is logged as opened", async () => {
  const { core, told } = boot();
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async (taskId: string, text: string) => (told.push({ taskId, text }), { delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch: async () => ({ ok: true, message: "Pushed ducter/fix to GitHub.", ref: "ducter/fix" }),
    openPr: async () => ({ ok: true, message: "Pushed ducter/fix.", ref: "ducter/fix" }),
  } as unknown as Runner);
  task(core, "t6", MARK);
  const d = ask(core, "t6", "pr_open");
  core.decisions.decide(d.decisionId, "go");
  await until(() => told.length === 2);
  expect(told[1]!.text).toContain("No PR link came back from GitHub");
  expect(told[1]!.text).not.toContain("Done on the user's Go");
  const jobs = core.log.read({ stream: "channel", kinds: ["job_status"], limit: 50 }).map((e) => e.body as Bodies["job_status"]).filter((b) => b.taskId === "t6" && b.act === "open_pr");
  expect(jobs).toEqual([]);
});

// D973: a Go'd step that didn't go out is mended by Ducter before anyone is asked
// again; the person's Go stands for the same step and target; no second card.
function bootWith(pushBranch: (taskId: string, clone?: unknown) => Promise<unknown>, openPr: (taskId: string) => Promise<unknown>) {
  const b = boot();
  b.core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async (taskId: string, text: string) => (b.told.push({ taskId, text }), { delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch,
    openPr,
  } as unknown as Runner);
  return b;
}
const decisionsOf = (core: ReturnType<typeof startCore>, taskId: string) => core.log.read({ stream: "channel", kinds: ["decision"], limit: 500 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === taskId);
const jobsOf = (core: ReturnType<typeof startCore>, taskId: string) => core.log.read({ stream: "channel", kinds: ["job_status"], limit: 500 }).map((e) => e.body as Bodies["job_status"]).filter((b) => b.taskId === taskId);

test("a PR that didn't open on the first try is tried again by Ducter, and the task hears it went", async () => {
  let n = 0;
  const { core, told } = bootWith(
    async () => ({ ok: false, message: "not this way" }),
    async () => (++n === 1 ? { ok: false, message: "Pushed ducter/fix, but the PR didn't open: gh said HTTP 502" } : { ok: true, message: "Opened a draft PR for ducter/fix.", ref: "https://github.com/nowledge-co/mem/pull/8" }),
  );
  task(core, "t7", MARK);
  core.decisions.decide(ask(core, "t7", "pr_open").decisionId, "go");
  await until(() => told.length === 2);
  expect(n).toBe(2);
  expect(told[1]!.text).toContain("Done on the user's Go");
  expect(told[1]!.text).toContain("tried again");
  expect(jobsOf(core, "t7").map((j) => [j.state, j.ref])).toEqual([["done", "https://github.com/nowledge-co/mem/pull/8"]]);
});

test("a PR asked for from a clone opens from that clone, never from the task's own branch in its place (D1277)", async () => {
  const clones: unknown[] = [];
  const { core, told } = bootWith(
    async (_t, clone) => (clones.push(clone), { ok: true, message: "Opened a draft PR for ducter/fix on nowledge-co/mem.", ref: "https://github.com/nowledge-co/mem/pull/9" }),
    async () => Promise.reject(new Error("never the other one")),
  );
  task(core, "t8", MARK);
  core.log.append({ stream: "task:t8", origin: "task", kind: "report", body: { taskId: "t8", state: "needs_input", summary: "修好了。", evidence: [], questions: [{ id: "q", text: "开 PR 吗？", blocking: true, default: "开", reversible: true, step: "pr_open", repoDir: "/s/t8/mem", branch: "ducter/fix", to: "nowledge-co/mem" }] } });
  core.decisions.decide(decisionsOf(core, "t8").at(-1)!.decisionId, "go");
  await until(() => told.length === 2);
  expect(clones).toEqual([{ at: { dir: "/s/t8/mem", branch: "ducter/fix" }, pr: true, fromClone: true }]);
  expect(told[1]!.text).toContain("pull/9");
});

test("nothing went out after every way: one honest failed line, the task told it is Ducter's; asked again, it goes on the same Go with no new card", async () => {
  let n = 0;
  const { core, told } = bootWith(
    async () => ({ ok: false, message: "not this way" }),
    async () => (++n, n <= 2 ? { ok: false, message: "The task still has uncommitted changes on ducter/fix. Ask it to commit first." } : { ok: true, message: "Opened a draft PR for ducter/fix.", ref: "https://github.com/nowledge-co/mem/pull/10" }),
  );
  task(core, "t9", MARK);
  core.decisions.decide(ask(core, "t9", "pr_open").decisionId, "go");
  await until(() => told.length === 2);
  expect(told[1]!.text).toContain("Ducter's to mend");
  expect(told[1]!.text).toContain("never ask the user for another Go");
  expect(jobsOf(core, "t9").map((j) => j.state)).toEqual(["failed"]);
  expect(jobsOf(core, "t9").some((j) => j.act === "open_pr")).toBe(false);
  // The task commits and asks the same step again: no second card, Ducter takes it on the earlier Go.
  const cards = decisionsOf(core, "t9").length;
  core.log.append({ stream: "task:t9", origin: "task", kind: "report", body: { taskId: "t9", state: "needs_input", summary: "提交了。", evidence: [], questions: [{ id: "q", text: "再开一次 PR？", blocking: true, default: "开", reversible: true, step: "pr_open", to: "nowledge-co/mem" }] } });
  await until(() => told.some((x) => x.text.includes("pull/10")));
  expect(decisionsOf(core, "t9").length).toBe(cards);
  expect(n).toBe(3);
  expect(jobsOf(core, "t9").filter((j) => j.state === "done").map((j) => j.ref)).toEqual(["https://github.com/nowledge-co/mem/pull/10"]);
});

test("D1004: a Go that the task asked to cover its later pushes to the branch takes the next push with no new card; another branch, another task, a PR still ask", async () => {
  const { core, told, pushed } = boot();
  task(core, "t20", MARK);
  task(core, "t21", MARK);
  const later = (taskId: string, extra: Record<string, unknown> = {}) => {
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "needs_input", summary: "修了评审意见。", evidence: [], questions: [{ id: "q", text: "把修复推到 ducter/fix？", blocking: true, default: "推送", reversible: true, step: "branch_push", to: "nowledge-co/mem", ...extra }] } });
    return core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === taskId);
  };
  const first = later("t20", { laterPushes: true }).at(-1)!;
  // The card says exactly what this Go covers, in Ducter's words, and keeps the floor.
  expect(first.untrusted).toEqual({ ...MARK, step: "branch_push", branch: "ducter/fix", to: "nowledge-co/mem", laterPushes: "ducter/fix" });
  expect(first.question).toContain("这次 Go 也包括这个任务之后往 ducter/fix 的普通推送");
  expect(first.question).toContain("/lgtm");
  expect(first.defaultOption).toBe("hold");
  expect(plainAsk(first)).toBe(false);
  core.decisions.decide(first.decisionId, "go");
  await until(() => pushed.length === 1);

  // The next push to the same branch in the same task: taken on that Go, no new card.
  const n = later("t20").length;
  await until(() => pushed.length === 2);
  expect(n).toBe(1);
  expect(told.some((t) => t.taskId === "t20" && t.text.includes("earlier Go, which covers this task's later plain pushes to ducter/fix"))).toBe(true);

  // Another branch (a clone it named) asks again; so does a PR; so does another task.
  expect(later("t20", { repoDir: "/s/t20/mem", branch: "other" }).length).toBe(2);
  core.log.append({ stream: "task:t20", origin: "task", kind: "report", body: { taskId: "t20", state: "needs_input", summary: "开 PR？", evidence: [], questions: [{ id: "q", text: "开 PR？", blocking: true, default: "开", reversible: true, step: "pr_open" }] } });
  expect(core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).filter((e) => (e.body as Bodies["decision"]).taskId === "t20").length).toBe(3);
  expect(later("t21").length).toBe(1);
  expect(pushed).toEqual(["t20", "t20"]);
});

test("D1004: a Go on a card that didn't ask to cover later pushes covers only that push", async () => {
  const { core, pushed } = boot();
  task(core, "t22", MARK);
  const d = ask(core, "t22", "branch_push");
  expect(d.untrusted?.laterPushes).toBeUndefined();
  core.decisions.decide(d.decisionId, "go");
  await until(() => pushed.length === 1);
  ask(core, "t22", "branch_push");
  expect(core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).filter((e) => (e.body as Bodies["decision"]).taskId === "t22").length).toBe(2);
  expect(pushed).toEqual(["t22"]);
});
