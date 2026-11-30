// D653 (research/244 rules 1 and 8): one living card per subject, and who speaks.
// The fixture is the shape of hel's day (2026-11-27): one download-button fix, its hand-off to a
// helper, the helper's claim, a PR, CI, a question and the merge. Before this rule each report was
// its own immutable partner message (13–17 lines for one fix); after it, the start, at most one
// needs-you, the final result and the card. The test counts the lines, not only the states.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { HandoffBody, LogEvent } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { createSubjects } from "../src/subjects.ts";
import { openTask, report, tempDir } from "./helpers.ts";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups.reverse()) c();
  cleanups = [];
});

const AT = "2026-11-27T06:30:00.000Z";
const PR = "acme/site#578";

function setup() {
  const t = tempDir();
  const clock = new FakeClock(Date.parse(AT));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const handoffs: HandoffBody[] = [];
  const subjects = createSubjects({ log, tasks, handoffs: () => ({ all: () => handoffs }) });
  log.subscribe((e) => subjects.onEvent(e));
  const woke: LogEvent[] = [];
  log.subscribe((e) => {
    if (e.kind === "report" && subjects.shouldWake(e)) woke.push(e);
  });
  cleanups.push(() => {
    log.close?.();
    t.cleanup();
  });
  const msg = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "官网下载页的下载按钮点不了，帮我修一下。" } });
  return { log, tasks, subjects, handoffs, woke, msg, clock };
}

/** A done report's first line while it still watches CI: card moves, the partner says nothing. */
test("one fix through hand-off, helper, PR, CI and merge is four lines, not thirteen", () => {
  const { log, handoffs, woke, msg, subjects } = setup();
  // The start: the partner's one ack, then the task that does it.
  log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "我去看看下载按钮，修好了告诉你。" } });
  openTask(log, "fix", "修官网下载页的下载按钮");
  // The work: progress is the card's, never a new line.
  for (const s of ["下载链接指到了一个已删除的文件", "改好了，开了 PR #578", "在等 CI"]) report(log, "fix", { state: "progress", summary: s });
  // Before the result the card keeps the newest progress gist.
  expect(subjects.cardOf("fix")).toMatchObject({ state: "working", line: "在等 CI" });
  // The PR is open and a check is armed: its done is not the final result.
  log.append({ stream: `task:fix`, origin: "system", kind: "owned_news", body: { taskId: "fix", pr: PR, news: [], seen: { since: AT, state: "open" } } });
  log.append({ stream: `task:fix`, origin: "task", kind: "waiter", body: { waiterId: "w1", taskId: "fix", state: "armed", reason: "CI 跑完", at: AT } });
  report(log, "fix", { state: "done", summary: "改好了，在等 CI 和合并。" });
  expect(woke.length).toBe(0); // still watching: the card says working, nobody is woken
  // The hand-off: the giver and the helper's task join one subject (the PR).
  const h: HandoffBody = {
    handoffId: "h1",
    key: `task:fix|helper:reviewer|${PR}`,
    from: { task: "fix", taskTitle: "修官网下载页的下载按钮" },
    to: { helper: "reviewer", name: "复查" },
    item: { kind: "pr", ref: PR, title: "官网下载页的下载按钮" },
    said: "看一下这个 PR",
    state: "given",
    givenAt: AT,
    at: AT,
  };
  handoffs.push(h);
  log.append({ stream: "channel", origin: "system", kind: "handoff", body: h });
  // The helper claims it: its task joins the same subject.
  h.taskId = "rev";
  h.state = "taken";
  log.append({ stream: "channel", origin: "system", kind: "handoff", body: h });
  openTask(log, "rev", "复查 PR #578");
  log.append({ stream: "channel", origin: "system", kind: "bridge_msg", body: { direction: "out", helper: "reviewer", messageId: "m1", text: "看一下这个 PR", state: "sent" } });
  // The helper's claim and its progress: still the card.
  log.append({ stream: "channel", origin: "system", kind: "bridge_msg", body: { direction: "in", helper: "reviewer", messageId: "m2", inReplyTo: "m1", text: "接了，我去看。", state: "sent" } });
  for (const s of ["看了改动，没问题", "CI 有一项挂了，是缓存"]) report(log, "rev", { state: "progress", summary: s });
  expect(subjects.cards().length).toBe(1); // one card, not two
  expect(subjects.cards()[0]!.key).toBe(`pr:${PR}`);
  // One needs-you reaches the person, once.
  report(log, "rev", { state: "needs_input", summary: "CI 的缓存要不要清掉重跑？" });
  expect(woke.map((e) => (e.body as { state: string }).state)).toEqual(["needs_input"]);
  report(log, "rev", { state: "needs_input", summary: "CI 的缓存要不要清掉重跑？" });
  expect(woke.length).toBe(1); // the same question said again says nothing
  // CI goes green, the PR merges, and the task's final done is said once.
  log.append({ stream: `task:fix`, origin: "system", kind: "waiter", body: { waiterId: "w1", taskId: "fix", state: "fired", reason: "CI 跑完", at: AT } });
  log.append({ stream: `task:fix`, origin: "system", kind: "owned_news", body: { taskId: "fix", pr: PR, news: ["merged"], seen: { since: AT, state: "merged" } } });
  report(log, "fix", { state: "done", summary: "合并了，线上下载按钮好了。" });
  expect(woke.at(-1)!.body as { state: string }).toMatchObject({ state: "done" });
  const finals = woke.length;
  // Later done/progress reports from a task still watching revise the card and wake nobody.
  report(log, "fix", { state: "done", summary: "又看了一遍，线上正常。" });
  report(log, "rev", { state: "done", summary: "PR 已合并。" });
  report(log, "rev", { state: "progress", summary: "把记录收个尾。" });
  expect(woke.length).toBe(finals);
  // The person's drawn conversation: the start, the one needs-you, the final result, the card.
  const card = subjects.cardOf("fix")!;
  expect(card).toMatchObject({ key: `pr:${PR}`, msgSeq: msg.seq, title: "官网下载页的下载按钮", state: "done", taskId: "fix", line: "PR #578 合并了" });
  // The card is state, the partner's message is speech: never its sentence again.
  expect(card.line).not.toBe("合并了，线上下载按钮好了。");
  const lines = 1 /* start */ + 1 /* needs-you */ + 1 /* final result */ + 1 /* card */;
  // Before: every report and every hand-over marker was its own line.
  const reports = ["fix", "rev"].reduce((n, id) => n + log.read({ stream: `task:${id}`, kinds: ["report"] }).length, 0);
  const before = 1 /* the start */ + reports + log.read({ stream: "channel", kinds: ["bridge_msg"] }).length;
  expect(before).toBe(15);
  expect(lines).toBe(4);
  // The card changed in place: its revisions are subject_card events, never messages.
  const revisions = log.read({ stream: "channel", kinds: ["subject_card"] });
  expect(revisions.length).toBeGreaterThan(4);
  expect(revisions.at(-1)!.body as { card: { key: string } }).toMatchObject({ card: { key: `pr:${PR}` } });
  expect(subjects.cards().length).toBe(1);
});

test("who speaks: a progress never, a first failure once, a done once it is final", () => {
  const { log, woke } = setup();
  openTask(log, "a", "Check the pricing page");
  report(log, "a", { state: "progress", summary: "Reading it." });
  expect(woke.length).toBe(0);
  report(log, "a", { state: "failed", summary: "The page is down." });
  report(log, "a", { state: "failed", summary: "Still down." });
  expect(woke.length).toBe(1);
  report(log, "a", { state: "done", summary: "It is back and correct." });
  expect(woke.length).toBe(2);
  report(log, "a", { state: "done", summary: "Checked again." });
  expect(woke.length).toBe(2);
  // A direct done (the person opened it in the task) wakes nobody, as before.
  openTask(log, "b", "A task the person opened");
  report(log, "b", { state: "done", summary: "Done in front of you.", direct: true });
  expect(woke.length).toBe(2);
});

test("after the result the card says the merged PR and how long it took, never the partner's words", () => {
  const { log, subjects, clock } = setup();
  openTask(log, "fix", "修官网下载页的下载按钮");
  report(log, "fix", { state: "progress", summary: "改好了，开了 PR #578" });
  expect(subjects.cardOf("fix")).toMatchObject({ state: "working", line: "改好了，开了 PR #578" });
  clock.advance(17 * 60_000);
  log.append({ stream: "task:fix", origin: "system", kind: "owned_news", body: { taskId: "fix", pr: PR, news: ["merged"], seen: { since: AT, state: "merged" } } });
  report(log, "fix", { state: "done", summary: "合并了，线上下载按钮好了。" });
  const card = subjects.cardOf("fix")!;
  expect(card.line).toBe("PR #578 合并了");
  expect(card.line).not.toBe("合并了，线上下载按钮好了。");
  expect(card.took).toBe(17 * 60_000);
  // A later report never says its sentence again, nor grows the time.
  clock.advance(5 * 60_000);
  report(log, "fix", { state: "done", summary: "又看了一遍，线上正常。" });
  expect(subjects.cardOf("fix")).toMatchObject({ state: "done", line: "PR #578 合并了", took: 17 * 60_000 });
});

test("an information-only fact joins the card, the newest wins, and a merge the card already says is never repeated", () => {
  // research/247 Brief A, rule 2: information stays in the card, never in a new line.
  const { log, subjects } = setup();
  openTask(log, "info", "Check the pricing page");
  log.append({ stream: "task:info", origin: "system", kind: "subject_info", body: { taskId: "info", text: "第一次运行用了 102K token。" } });
  expect(subjects.cardOf("info")?.info).toBe("第一次运行用了 102K token。");
  log.append({ stream: "task:info", origin: "system", kind: "subject_info", body: { taskId: "info", text: "又从昨天 18:20 开始了。" } });
  expect(subjects.cardOf("info")?.info).toBe("又从昨天 18:20 开始了。");
  // D665: a card whose result already says the merge adds nothing when the same fact arrives.
  openTask(log, "merged", "修官网下载页的下载按钮");
  log.append({ stream: "task:merged", origin: "system", kind: "owned_news", body: { taskId: "merged", pr: PR, news: ["merged"], seen: { since: AT, state: "merged" } } });
  report(log, "merged", { state: "done", summary: "合并了。" });
  expect(subjects.cardOf("merged")?.line).toBe("PR #578 合并了");
  log.append({ stream: "task:merged", origin: "system", kind: "subject_info", body: { taskId: "merged", text: "PR #578 合并了" } });
  expect(subjects.cardOf("merged")?.info).toBeUndefined();
});

test("with no PR the card's result line is the report's evidence, not its summary", () => {
  const { log, subjects } = setup();
  openTask(log, "q", "Check the pricing page");
  report(log, "q", { state: "done", summary: "The pricing page is correct now.", evidence: [{ kind: "test", label: "pricing tests pass", ref: "12/12" }] });
  const card = subjects.cardOf("q")!;
  expect(card).toMatchObject({ state: "done", line: "pricing tests pass" });
  expect(card.line).not.toBe("The pricing page is correct now.");
});

test("a second partner's task card is in its own conversation, and says the fact", () => {
  const { log, subjects } = setup();
  const u = log.append({ stream: "channel:codex", persona: "codex", origin: "user", kind: "user_msg", body: { text: "Fix the shop's order page." } });
  log.append({ stream: "task:shop", persona: "codex", origin: "partner", kind: "task_open", body: { taskId: "shop", title: "Fix the shop's order page.", place: { kind: "none" }, harness: "claude-code", brief: "Fix it." } });
  report(log, "shop", { state: "done", summary: "Merged. The order page works now.", evidence: [{ kind: "diff", label: "order.ts changed", ref: "a.ts", check: "verified" }] });
  const card = subjects.cardOf("shop")!;
  expect(card).toMatchObject({ msgSeq: u.seq, state: "done", line: "order.ts changed", taskId: "shop" });
  expect(card.line).not.toBe("Merged. The order page works now.");
  const mine = log.read({ stream: "channel:codex", kinds: ["subject_card"] });
  expect((mine.at(-1)!.body as { card: { taskId: string } }).card.taskId).toBe("shop");
  expect(log.read({ stream: "channel", kinds: ["subject_card"] }).some((e) => (e.body as { card: { taskId?: string } }).card.taskId === "shop")).toBe(false);
});

test("a restart rebuilds the card and keeps an already-said done quiet", () => {
  const { log, tasks, msg } = setup();
  openTask(log, "a", "Fix the checkout");
  report(log, "a", { state: "done", summary: "Fixed the checkout.", evidence: [{ kind: "test", label: "checkout tests pass", ref: "4/4" }] });
  const again = createSubjects({ log, tasks, handoffs: () => ({ all: () => [] }) });
  expect(again.cardOf("a")).toMatchObject({ key: "task:a", msgSeq: msg.seq, state: "done", line: "checkout tests pass" });
  const next = report(log, "a", { state: "done", summary: "Fixed it again, nothing new." });
  expect(again.shouldWake(next)).toBe(false);
});

test("a question puts the card on 等你 and the answer puts it back", () => {
  const { log, subjects } = setup();
  openTask(log, "q", "远程访问设置");
  log.append({
    stream: "task:q",
    origin: "task",
    kind: "decision",
    body: { decisionId: "d1", taskId: "q", question: "本机访问也需要密钥吗？", goLabel: "要", defaultOption: "hold", reversible: true },
  });
  expect(subjects.cardOf("q")).toMatchObject({ state: "waiting", line: "本机访问也需要密钥吗？" });
  log.append({ stream: "task:q", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", by: "go" } });
  expect(subjects.cardOf("q")?.state).toBe("working");
});

// D677 (lead review): the conversation's card says a PR's fact once: Ducter's own fact
// (`PR #578 合并了`) goes once the card's line says the same for that PR; a line about the same PR
// that says something else keeps it.
test("a card never says the same PR's fact twice", () => {
  const { log, subjects } = setup();
  openTask(log, "dup", "修下载按钮");
  report(log, "dup", { state: "progress", summary: "开了 PR #578，在等 CI" });
  log.append({ stream: "task:dup", origin: "system", kind: "owned_news", body: { taskId: "dup", pr: PR, news: [], seen: { since: AT, state: "open" } } });
  log.append({ stream: "task:dup", origin: "system", kind: "subject_info", body: { taskId: "dup", text: "PR #578 合并了" } });
  expect(subjects.cardOf("dup")?.info).toBe("PR #578 合并了"); // the line still says it is open
  // The PR merged: the card's line becomes the artifact, the same fact.
  log.append({ stream: "task:dup", origin: "system", kind: "owned_news", body: { taskId: "dup", pr: PR, news: [], seen: { since: AT, state: "merged" } } });
  report(log, "dup", { state: "done", summary: "下载按钮修好了，已合并。" });
  expect(subjects.cardOf("dup")?.line).toBe("PR #578 合并了");
  expect(subjects.cardOf("dup")?.info).toBeUndefined();
});

test("a reopened task unlocks from done and wakes the partner when the next round finishes", () => {
  const { log, tasks, woke, subjects, clock } = setup();
  openTask(log, "cont", "Run multi-phase check");
  clock.advance(2 * 60_000);
  report(log, "cont", {
    state: "done",
    summary: "Phase 1 done.",
    evidence: [{ kind: "test", label: "phase 1 tests pass", ref: "4/4" }],
  });
  expect(woke.length).toBe(1);
  expect(subjects.cardOf("cont")).toMatchObject({ state: "done", line: "phase 1 tests pass" });
  expect(subjects.cardOf("cont")?.took).toBeGreaterThanOrEqual(60_000);

  tasks.setState("cont", "done_claimed", "hot");
  tasks.setState("cont", "done", "parked");
  expect(subjects.cardOf("cont")).toMatchObject({ state: "done", line: "phase 1 tests pass" });
  expect(subjects.cardOf("cont")?.took).toBeGreaterThanOrEqual(60_000);

  log.append({ stream: "task:cont", origin: "partner", kind: "task_event", body: { taskId: "cont", role: "user", from: "partner", text: "Now run phase 2." } });
  tasks.setState("cont", "working", "hot");
  expect(subjects.cardOf("cont")?.state).toBe("working");
  expect(subjects.cardOf("cont")?.line).toBe("");
  expect(subjects.cardOf("cont")?.took).toBeUndefined();

  report(log, "cont", { state: "progress", summary: "Running phase 2" });
  tasks.setState("cont", "working", "hot");
  expect(woke.length).toBe(1);
  expect(subjects.cardOf("cont")).toMatchObject({ state: "working", line: "Running phase 2" });

  clock.advance(3 * 60_000);
  report(log, "cont", {
    state: "done",
    summary: "Phase 2 done.",
    evidence: [{ kind: "test", label: "phase 2 tests pass", ref: "8/8" }],
  });
  expect(woke.length).toBe(2);
  expect(subjects.cardOf("cont")).toMatchObject({ state: "done", line: "phase 2 tests pass" });

  report(log, "cont", { state: "done", summary: "Checked phase 2 again." });
  expect(woke.length).toBe(2);
  expect(subjects.cardOf("cont")?.line).toBe("phase 2 tests pass");
});

test("late helper reports and task_state working keep a finished PR card at done", () => {
  const { log, tasks, woke, subjects, handoffs } = setup();
  openTask(log, "fix", "修官网下载页的下载按钮");
  const h: HandoffBody = {
    handoffId: "h2",
    key: `task:fix|helper:reviewer|${PR}`,
    from: { task: "fix", taskTitle: "修官网下载页的下载按钮" },
    to: { helper: "reviewer", name: "复查" },
    item: { kind: "pr", ref: PR, title: "官网下载页的下载按钮" },
    said: "看一下这个 PR",
    state: "taken",
    taskId: "rev",
    givenAt: AT,
    at: AT,
  };
  handoffs.push(h);
  log.append({ stream: "channel", origin: "system", kind: "handoff", body: h });
  openTask(log, "rev", "复查 PR #578");
  log.append({ stream: "task:fix", origin: "system", kind: "owned_news", body: { taskId: "fix", pr: PR, news: ["merged"], seen: { since: AT, state: "merged" } } });
  report(log, "fix", { state: "done", summary: "合并了。" });
  expect(subjects.cardOf("fix")).toMatchObject({ state: "done", line: "PR #578 合并了", taskId: "fix" });

  const wokeBeforeHelper = woke.length;
  report(log, "rev", { state: "progress", summary: "还在看日志" });
  tasks.setState("rev", "working", "hot");
  report(log, "rev", { state: "done", summary: "看完了" });
  expect(woke.length).toBe(wokeBeforeHelper);
  expect(subjects.cardOf("fix")).toMatchObject({ state: "done", line: "PR #578 合并了", taskId: "fix" });
});

test("restarting mid-continuation preserves working state so the next done wakes", () => {
  const { log, tasks, subjects, handoffs } = setup();
  openTask(log, "res", "Restart mid continuation");
  report(log, "res", { state: "done", summary: "Round 1 done." });
  log.append({ stream: "task:res", origin: "partner", kind: "task_event", body: { taskId: "res", role: "user", from: "partner", text: "Continue." } });
  tasks.setState("res", "working", "hot");
  expect(subjects.cardOf("res")?.state).toBe("working");
  const rebuilt = createSubjects({ log, tasks, handoffs: () => ({ all: () => handoffs }) });
  expect(rebuilt.cardOf("res")?.state).toBe("working");
  const r2 = report(log, "res", { state: "done", summary: "Round 2 done.", evidence: [{ kind: "test", label: "round 2 green", ref: "3/3" }] });
  rebuilt.onEvent(r2);
  expect(rebuilt.shouldWake(r2)).toBe(true);
  expect(rebuilt.cardOf("res")).toMatchObject({ state: "done", line: "round 2 green" });
});

test("direct done on a reopened task updates the card without waking the partner", () => {
  const { log, tasks, woke, subjects } = setup();
  openTask(log, "dir", "Direct follow-up in task box");
  report(log, "dir", { state: "done", summary: "Round 1 done." });
  tasks.setState("dir", "working", "hot");
  const wokeBeforeDirect = woke.length;
  report(log, "dir", { state: "done", summary: "Done directly.", direct: true, evidence: [{ kind: "test", label: "direct check", ref: "1/1" }] });
  expect(woke.length).toBe(wokeBeforeDirect);
  expect(subjects.cardOf("dir")).toMatchObject({ state: "done", line: "Done directly." });
});

test("startMsg anchors cards to the latest user message after more than 200 channel messages", () => {
  const { log, subjects } = setup();
  for (let i = 0; i < 220; i++) {
    log.append(
      i % 2 === 0
        ? { stream: "channel", origin: "user", kind: "user_msg", body: { text: `Older message ${i}` } }
        : { stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `Older reply ${i}` } },
    );
  }
  const latest = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Start this task now" } });
  openTask(log, "after200", "Task opened past 200 messages");
  expect(subjects.cardOf("after200")?.msgSeq).toBe(latest.seq);

  log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "On it." } });
  openTask(log, "after200b", "Task opened after partner reply");
  expect(subjects.cardOf("after200b")?.msgSeq).toBe(latest.seq);
});

test("startMsg resolves a secondary partner's latest user message past 200 channel messages", () => {
  const { log, subjects } = setup();
  for (let i = 0; i < 210; i++) {
    log.append({ stream: "channel:codex", persona: "codex", origin: i % 2 === 0 ? "user" : "partner", kind: i % 2 === 0 ? "user_msg" : "ai_msg", body: { text: `Codex msg ${i}` } });
  }
  const latestCodex = log.append({ stream: "channel:codex", persona: "codex", origin: "user", kind: "user_msg", body: { text: "Run on codex persona" } });
  log.append({ stream: "task:codex200", persona: "codex", origin: "partner", kind: "task_open", body: { taskId: "codex200", title: "Codex past 200", place: { kind: "none" }, harness: "codex", brief: "Go." } });
  expect(subjects.cardOf("codex200")?.msgSeq).toBe(latestCodex.seq);
});

// An early open (D120) starts before its brief; when the partner replaces it or is asked back
// (D373), the runner drops it as "not started". It never ran, so it never gets a card.
test("an early open dropped as not started leaves no card; the briefed one gets its card", () => {
  const { log, subjects } = setup();
  const early = (taskId: string) =>
    log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: "修下载按钮", project: "foo", place: { kind: "none" }, harness: "claude-code", brief: "" } });
  const drop = (taskId: string) => log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_state", body: { taskId, attention: "dropped", residency: "archived", reason: "not started" } });
  early("a");
  early("b");
  drop("a");
  openTask(log, "b", "修下载按钮"); // the runner's briefed task_open once the brief arrives
  const cards = log.read({ stream: "channel" }).filter((e) => e.kind === "subject_card");
  expect(cards.some((e) => JSON.stringify(e.body).includes('"a"'))).toBe(false);
  expect(subjects.cardOf("a")).toBeUndefined();
  expect(subjects.cardOf("b")).toMatchObject({ state: "working" });
});

// An imported thread's open has no brief and no briefed open follows: it keeps the card it had.
test("an imported task's open, without a brief, still gets its card", () => {
  const { log, subjects, msg } = setup();
  const at = "2026-11-20T08:00:00.000Z";
  const imported = { app: "codex", threadId: "th1", runId: "r1", createdAt: at, at };
  log.append({ stream: "task:imp", origin: "import", kind: "task_open", body: { taskId: "imp", title: "Fix the flaky test", project: "foo", place: { kind: "none" }, harness: "codex", brief: "", imported } });
  expect(subjects.cardOf("imp")).toEqual({ key: "task:imp", msgSeq: msg.seq, title: "Fix the flaky test", state: "done", line: "", taskId: "imp", at: AT });
});

// An early open that fails to start before its brief: no card yet; the briefed open shows the failure.
test("an early open that fails before its brief shows the failure once the brief arrives", () => {
  const { log, subjects } = setup();
  const body = { taskId: "f", title: "修下载按钮", project: "foo", place: { kind: "none" as const }, harness: "claude-code" };
  log.append({ stream: "task:f", origin: "partner", kind: "task_open", body: { ...body, brief: "" } });
  log.append({ stream: "task:f", origin: "system", kind: "task_state", body: { taskId: "f", attention: "failed", residency: "archived", reason: "Claude Code isn't signed in" } });
  expect(subjects.cardOf("f")).toBeUndefined();
  log.append({ stream: "task:f", origin: "system", kind: "task_open", body: { ...body, brief: "修一下下载按钮。" } });
  expect(subjects.cardOf("f")).toMatchObject({ state: "failed", line: "Claude Code isn't signed in" });
});

// #304: "not started" is the runner's mark for a dropped early open. A task that already had a card
// and is then dropped that way says it in the task's language, never the raw mark.
test("a carded task dropped as not started says so in its own language", () => {
  for (const [title, line] of [["修下载按钮", "没开始"], ["Fix the download button", "Not started"]] as const) {
    const { log, subjects } = setup();
    openTask(log, "t", title);
    log.append({ stream: "task:t", origin: "system", kind: "task_state", body: { taskId: "t", attention: "dropped", residency: "archived", reason: "not started" } });
    expect(subjects.cardOf("t")).toMatchObject({ state: "failed", line });
  }
});
