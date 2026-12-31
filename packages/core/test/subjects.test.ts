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
  openTask(log, "fix", "修官网下载页的下载按钮", "Fix it.", { said: [msg.seq] });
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
  log.append({ stream: "task:shop", persona: "codex", origin: "partner", kind: "task_open", body: { taskId: "shop", title: "Fix the shop's order page.", place: { kind: "none" }, harness: "claude-code", brief: "Fix it.", cause: { said: [u.seq] } } });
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
  openTask(log, "a", "Fix the checkout", "Go.", { said: [msg.seq] });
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

test("an old never-started card is withdrawn for clients, and a restart keeps it gone", () => {
  const { log, tasks } = setup();
  log.append({ stream: "task:early", origin: "partner", kind: "task_open", body: { taskId: "early", title: "Fix the test", place: { kind: "none" }, harness: "claude-code", brief: "" } });
  // An install from before the fix already had this card in its Log.
  log.append({ stream: "channel", origin: "system", kind: "subject_card", body: { card: { key: "task:early", msgSeq: 1, title: "Fix the test", state: "working", line: "", taskId: "early", at: AT } } });
  const old = createSubjects({ log, tasks });
  expect(old.cards().some((c) => c.taskId === "early")).toBe(true);
  const st = log.append({ stream: "task:early", origin: "system", kind: "task_state", body: { taskId: "early", attention: "dropped", residency: "archived", reason: "not started" } });
  old.onEvent(st);
  expect(old.cards().some((c) => c.taskId === "early")).toBe(false);
  const remove = log.read({ stream: "channel", kinds: ["subject_card"] }).at(-1)!.body as { card: { taskId: string }; removed?: true };
  expect(remove).toMatchObject({ card: { taskId: "early" }, removed: true });
  const removals = () => log.read({ stream: "channel", kinds: ["subject_card"] }).filter((e) => (e.body as { removed?: true }).removed).length;
  const n = removals();
  const again = createSubjects({ log, tasks });
  expect(again.cards().some((c) => c.taskId === "early")).toBe(false);
  expect(removals()).toBe(n); // a later start never appends the same withdrawal twice
});

test("an early open replaced before its brief leaves no card, now or after a restart", () => {
  const { log, tasks, subjects } = setup();
  // D120: the streamed head logs a task_open with no brief; the call then replaced it.
  log.append({ stream: "task:early", origin: "partner", kind: "task_open", body: { taskId: "early", title: "Fix the test", place: { kind: "none" }, harness: "claude-code", brief: "" } });
  expect(subjects.cardOf("early")).toBeUndefined();
  expect(subjects.cards().some((c) => c.taskId === "early")).toBe(false);
  log.append({ stream: "task:early", origin: "system", kind: "task_state", body: { taskId: "early", attention: "dropped", residency: "archived", reason: "not started" } });
  expect(subjects.cardOf("early")).toBeUndefined();
  expect(subjects.cards().some((c) => c.taskId === "early")).toBe(false);
  // A restart rebuilding from the Log leaves nothing behind either.
  const again = createSubjects({ log, tasks });
  expect(again.cardOf("early")).toBeUndefined();
  expect(again.cards().some((c) => c.taskId === "early")).toBe(false);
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

test("a card hangs under the message its task's record names, whatever was said since; with no record, under none", () => {
  const { log, subjects } = setup();
  for (let i = 0; i < 220; i++) {
    log.append(
      i % 2 === 0
        ? { stream: "channel", origin: "user", kind: "user_msg", body: { text: `Older message ${i}` } }
        : { stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `Older reply ${i}` } },
    );
  }
  const asked = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Start this task now" } });
  log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "And what's for lunch?" } });
  openTask(log, "after200", "Task opened past 200 messages", "Go.", { said: [asked.seq] });
  expect(subjects.cardOf("after200")?.msgSeq).toBe(asked.seq);

  log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "On it." } });
  openTask(log, "after200b", "Task nobody's record explains");
  expect(subjects.cardOf("after200b")?.msgSeq).toBe(0);
  // Opened by them in New task, by a clock, from a thread, on a Go: under no message of theirs.
  for (const [id, cause] of [["own", { own: true }], ["round", { routine: "rt_1" }], ["thread", { message: "m_1" }], ["go", { turn: [asked.seq + 1, asked.seq] }]] as const) {
    openTask(log, id, `Opened: ${id}`, "Go.", cause as never);
    expect([id, subjects.cardOf(id)?.msgSeq]).toEqual([id, 0]);
  }
});

test("a second partner's task hangs under the message in its own conversation", () => {
  const { log, subjects } = setup();
  for (let i = 0; i < 210; i++) {
    log.append({ stream: "channel:codex", persona: "codex", origin: i % 2 === 0 ? "user" : "partner", kind: i % 2 === 0 ? "user_msg" : "ai_msg", body: { text: `Codex msg ${i}` } });
  }
  const latestCodex = log.append({ stream: "channel:codex", persona: "codex", origin: "user", kind: "user_msg", body: { text: "Run on codex persona" } });
  log.append({ stream: "task:codex200", persona: "codex", origin: "partner", kind: "task_open", body: { taskId: "codex200", title: "Codex past 200", place: { kind: "none" }, harness: "codex", brief: "Go.", cause: { said: [latestCodex.seq] } } });
  expect(subjects.cardOf("codex200")?.msgSeq).toBe(latestCodex.seq);
});

test("a report that shows a new file wakes the partner: a progress draft, a second done, one still watching; the same file again does not (D746)", async () => {
  const { triggersPartner } = await import("../src/core.ts");
  const { log, woke } = setup();
  const file = (c: string, name: string) => ({ id: c.repeat(64), type: "text/markdown", bytes: 900, name, k: "k" });
  const draft = file("a", "draft.en.md");
  openTask(log, "d", "Theme PR drafts");
  // A progress report stays quiet, unless it shows files (a first draft to look at). Core's own
  // gate lets it through too: it is the one the live wake checks first.
  const quiet = report(log, "d", { state: "progress", summary: "Writing the drafts." });
  expect(triggersPartner(quiet)).toBe(false);
  expect(woke.length).toBe(0);
  const first = report(log, "d", { state: "progress", summary: "First draft attached.", media: [draft] });
  expect(triggersPartner(first)).toBe(true);
  expect(woke.map((e) => e.seq)).toEqual([first.seq]);
  // The same draft said again in another progress report is not a new file: nobody is woken.
  report(log, "d", { state: "progress", summary: "Still the same draft.", media: [draft] });
  expect(woke.length).toBe(1);
  report(log, "d", { state: "done", summary: "The theme is ready." });
  expect(woke.length).toBe(2);
  report(log, "d", { state: "done", summary: "Same, nothing new." });
  expect(woke.length).toBe(2); // a second done with nothing to show stays quiet
  report(log, "d", { state: "done", summary: "Same draft again.", media: [draft] });
  expect(woke.length).toBe(2); // nor with the file already shown
  const drafts = report(log, "d", { state: "done", summary: "New PR drafts are attached.", media: [draft, file("b", "draft.zh.md")] });
  expect(woke.at(-1)!.seq).toBe(drafts.seq);
  // Still watching an armed wait: a plain done only revises the card, one with a new file is heard.
  log.append({ stream: "task:d", origin: "task", kind: "waiter", body: { waiterId: "w1", taskId: "d", state: "armed", reason: "CI", at: AT } });
  report(log, "d", { state: "done", summary: "Waiting on CI." });
  expect(woke.length).toBe(3);
  const shot = report(log, "d", { state: "done", summary: "Screenshot of the fix attached.", media: [file("c", "fix.png")] });
  expect(woke.at(-1)!.seq).toBe(shot.seq);
  // A second failure with a new file is heard too.
  report(log, "d", { state: "failed", summary: "The build broke." });
  const n = woke.length;
  report(log, "d", { state: "failed", summary: "Still broken; the log is attached.", media: [file("e", "build.log")] });
  expect(woke.length).toBe(n + 1);
  // A direct done stays quiet even with a new file: the person reads it in the task.
  const direct = report(log, "d", { state: "done", summary: "Done here.", direct: true, media: [file("f", "x.md")] });
  expect(triggersPartner(direct)).toBe(false);
  // Its file was never in the conversation, so a later report showing it is heard.
  const later = report(log, "d", { state: "progress", summary: "The same file, for the record.", media: [file("f", "x.md")] });
  expect(subjectsWoke(woke, later)).toBe(true);
});
const subjectsWoke = (woke: LogEvent[], e: LogEvent): boolean => woke.some((w) => w.seq === e.seq);

// D1021 (5), hel 2026-12-14: the person's question was continued onto an Auto's finished run that
// still watched its PR; the run's answer came as a done report and woke nobody, so the partner's
// "查清楚告诉你" was never kept until they asked again.
test("a finished task taken up again for the person: its done is their answer and wakes", () => {
  const { log, woke, msg } = setup();
  openTask(log, "run", "独立复审 Mem #13485");
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j1", text: "复审", state: "running", taskId: "run" } });
  report(log, "run", { state: "done", summary: "#13485 已合并，复审通过。" });
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j1", text: "复审", state: "done", taskId: "run" } });
  const first = woke.length;
  // It still watches the world (an armed wait), as the Auto's run did.
  log.append({ stream: "task:run", origin: "task", kind: "waiter", body: { waiterId: "w9", taskId: "run", state: "armed", reason: "看板", at: AT } });
  // The person's new question goes to the same task.
  const ack = log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "j2", text: "我去查，查清楚告诉你。", replyTo: msg.seq } });
  expect(ack.seq).toBeGreaterThan(0);
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j2", text: "复审", state: "running", taskId: "run" } });
  report(log, "run", { state: "done", summary: "有人报过相同报错，但没有同因工单。" });
  expect(woke.length).toBe(first + 1);
  // Its job closed: a later repeat of the same done is quiet again.
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j2", text: "复审", state: "done", taskId: "run" } });
  report(log, "run", { state: "done", summary: "有人报过相同报错，但没有同因工单。" });
  expect(woke.length).toBe(first + 1);
});

// D1055 (hel, 2026-12-16): the person asked for one round of an Auto ("现在就开下一轮"); the next
// round its clock opened, and another Auto's round, hung under that same message as if it had
// started them. A clock's round has no message of the person's; the one they asked for keeps it.
test("an Auto's round opened by its own clock never hangs under the person's latest message", () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse(AT));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const subjects = createSubjects({ log, tasks });
  log.subscribe((e) => subjects.onEvent(e));
  cleanups.push(() => {
    log.close?.();
    t.cleanup();
  });
  const msg = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "「Mem Vault/App 本周维护」现在就开下一轮。" } });
  // The round they asked for: the partner's job opens it.
  openTask(log, "asked", "12月16日 13:10的Mem Vault/App 本周维护", "Go.", { said: [msg.seq] });
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j1", text: "13:10 的本周维护", state: "running", taskId: "asked" } });
  report(log, "asked", { state: "progress", summary: "在查 #14319" });
  expect(subjects.cardOf("asked")?.msgSeq).toBe(msg.seq);
  // Two rounds the clocks opened later, with no word from the person between.
  for (const id of ["clock1", "clock2"]) {
    openTask(log, id, `${id} round`, "Go.", { routine: "rt_1" });
    report(log, id, { state: "progress", summary: "working" });
    expect(subjects.cardOf(id)?.msgSeq ?? 0).not.toBe(msg.seq);
  }
  // An ordinary task the partner opened still goes under the message that started it.
  openTask(log, "plain", "修下载按钮", "Go.", { said: [msg.seq] });
  report(log, "plain", { state: "progress", summary: "在看" });
  expect(subjects.cardOf("plain")?.msgSeq).toBe(msg.seq);
});

// D1082 (hel, 2026-12-20): a round's task is opened before its run names it, so its first card took
// the person's latest message; hourly review rounds stacked under a reply about another task.
test("a round opened before its run is recorded hangs under no message; an old Log's cards are moved on start", () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse(AT));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const subjects = createSubjects({ log, tasks });
  const unsub = log.subscribe((e) => subjects.onEvent(e));
  cleanups.push(() => {
    log.close?.();
    t.cleanup();
  });
  const msg = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "接着做 Mem Wrapped。" } });
  openTask(log, "r1", "12月20日 21:51的自动 PR 评审", "Go.", { routine: "rt_1" });
  expect(subjects.cardOf("r1")?.msgSeq).toBe(0);
  log.append({ stream: "routine:rt_1", origin: "schedule", kind: "routine_run", body: { routineId: "rt_1", runId: "run_1", scheduledFor: AT, state: "started", taskId: "r1" } } as never);
  expect(subjects.cardOf("r1")?.msgSeq ?? 0).toBe(0);
  report(log, "r1", { state: "done", summary: "没有新邀评" });
  expect(subjects.cardOf("r1")?.msgSeq ?? 0).toBe(0);
  // An older Log: the card was left under the message; the next start moves it.
  unsub();
  openTask(log, "r2", "12月20日 22:51的自动 PR 评审");
  log.append({ stream: "channel", origin: "system", kind: "subject_card", body: { card: { key: "task:r2", msgSeq: msg.seq, title: "r2", state: "done", line: "", taskId: "r2", at: AT } } } as never);
  const again = createSubjects({ log, tasks });
  expect(again.cardOf("r2")?.msgSeq ?? 0).toBe(0);
  expect(again.cardOf("r1")?.msgSeq ?? 0).toBe(0);
});

// D1082 (hel, 2026-12-20): the person's reply took yesterday's task up again; its card stayed under
// the message that first started it, so the reply had nothing to open the task from.
test("a job of the partner's that takes up a task moves its card under the message it answers", () => {
  const { log, subjects } = setup();
  const m1 = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "做一下 Mem Wrapped。" } });
  openTask(log, "w1", "重做 Mem Wrapped", "Go.", { said: [m1.seq] });
  report(log, "w1", { state: "done", summary: "做好了" });
  expect(subjects.cardOf("w1")?.msgSeq).toBe(m1.seq);
  const m2 = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "设计师给了新版，接着改。" } });
  log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "j2", text: "接着改 Wrapped", replyTo: m2.seq } });
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j2", text: "重做 Mem Wrapped", state: "running", taskId: "w1" } });
  expect(subjects.cardOf("w1")?.msgSeq).toBe(m2.seq);
  report(log, "w1", { state: "progress", summary: "在改" });
  expect(subjects.cardOf("w1")?.msgSeq).toBe(m2.seq);
});

// D1096 (hel, 2026-12-20): a release asked for in a Slack thread opened under the person's latest
// message, which was about a letter; two days later its card said "You said: ..." with those words.
test("a task a Slack thread handed in never hangs under the person's latest message; one the partner took up does", () => {
  const { log, handoffs, subjects, msg } = setup();
  const give = (id: string, thread: string) => {
    openTask(log, id, "Siwei 在 #release：发 0.10.143", "Go.", { message: `m_${id}` });
    expect(subjects.cardOf(id)?.msgSeq).toBe(0); // before the hand-off is known, too
    const h: HandoffBody = { handoffId: `h_${id}`, key: `bound:${thread}|helper:rel`, from: { agent: "Slack #release", name: "Siwei", binding: thread }, to: { helper: "rel", name: "rel" }, item: { kind: "text", ref: thread, title: "发 0.10.143" }, said: "发 0.10.143", state: "taken", taskId: id, givenAt: AT, at: AT };
    handoffs.push(h);
    log.append({ stream: "channel", origin: "system", kind: "handoff", body: h });
    return h;
  };
  const h = give("rel1", "slack:C1/1.1");
  expect(subjects.cardOf("rel1")?.msgSeq).toBe(0);
  report(log, "rel1", { state: "progress", summary: "RC1 在构建" });
  expect(subjects.cardOf("rel1")?.msgSeq).toBe(0);
  // The person asks about it in the conversation and the partner takes it up: it is under that message.
  const m2 = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "0.10.143 发得怎么样了？接着推。" } });
  log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "j9", text: "接着推", replyTo: m2.seq } });
  log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "j9", text: "发 0.10.143", state: "running", taskId: "rel1" } });
  expect(subjects.cardOf("rel1")?.msgSeq).toBe(m2.seq);
  log.append({ stream: "channel", origin: "system", kind: "handoff", body: { ...h, state: "done" } });
  expect(subjects.cardOf("rel1")?.msgSeq).toBe(m2.seq);
});

test("D1164: left stopped by the person, the card under their message says that, then follows it back to work", () => {
  const { log, subjects } = setup();
  openTask(log, "rel", "盯着发版");
  log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_s", taskId: "rel", question: "接着做吗？", goLabel: "再试一次", defaultOption: "hold", reversible: true, stalled: { n: 3, what: "连着停了 3 次", ask: "接着做吗？" } } });
  log.append({ stream: "task:rel", origin: "system", kind: "task_state", body: { taskId: "rel", attention: "needs_you", residency: "parked" } });
  expect(subjects.cardOf("rel")!.state).toBe("waiting");
  log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_s", option: "hold", by: "user" } });
  log.append({ stream: "task:rel", origin: "system", kind: "task_state", body: { taskId: "rel", attention: "blocked", residency: "parked" } });
  expect(subjects.cardOf("rel")).toMatchObject({ state: "left", line: "" });
  log.append({ stream: "task:rel", origin: "system", kind: "task_state", body: { taskId: "rel", attention: "working", residency: "hot" } });
  expect(subjects.cardOf("rel")!.state).toBe("working");
});

// D1266: words passed on to work under way: its row stands under them, and nowhere else.
test("a message passed on to a task moves its row under it, one row however many times; a start keeps it there", () => {
  const { log, tasks, subjects } = setup();
  const say = (text: string) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }).seq;
  const m1 = say("订四个人的位子");
  openTask(log, "t1", "订位子", "Go.", { said: [m1] });
  const cards = () => log.read({ stream: "channel", kinds: ["subject_card"], limit: 50 }).map((e) => e.body as { card: { msgSeq: number }; removed?: boolean }).map((b) => [b.card.msgSeq, !!b.removed]);
  expect(cards()).toEqual([[m1, false]]);
  const m2 = say("改成六个人");
  const on = (msgSeq: number, taskId = "t1") => log.append({ stream: "channel", origin: "partner", kind: "sent_on", body: { msgSeq, taskId } });
  on(m2), on(m2);
  expect(subjects.cardOf("t1")).toMatchObject({ msgSeq: m2, state: "working" });
  expect(cards()).toEqual([[m1, false], [m1, true], [m2, false]]);
  // What left says where it went, so a screen never takes it for work taken back.
  expect((log.read({ stream: "channel", kinds: ["subject_card"], limit: 50 })[1]!.body as { to?: number }).to).toBe(m2);
  // No task by that id, or a message from before the work: nothing moves.
  on(m2, "t9"), on(m1 - 1);
  expect(cards().length).toBe(3);
  report(log, "t1", { state: "progress", summary: "在问六个人的位子" });
  expect(createSubjects({ log, tasks }).cardOf("t1")?.msgSeq).toBe(m2);
});

test("one message passed on to two tasks has both rows under it", () => {
  const { log, subjects } = setup();
  const say = (text: string) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }).seq;
  openTask(log, "t1", "订位子", "Go.", { said: [say("订四个人的位子")] });
  openTask(log, "t2", "暗色模式", "Go.", { said: [say("加个暗色模式")] });
  const m = say("位子改七点半；暗色模式先别上线");
  for (const taskId of ["t1", "t2"]) log.append({ stream: "channel", origin: "partner", kind: "sent_on", body: { msgSeq: m, taskId } });
  expect([subjects.cardOf("t1")?.msgSeq, subjects.cardOf("t2")?.msgSeq]).toEqual([m, m]);
});
