// D982: a task that waits on a person is not woken by its own clock.
//
// hel, 2026-12-09 18:07 → 22:19 UTC, mem-release's 0.10.135 run (task dvi3a8f4, research/314 D4):
// it asked 「请确认是否修好 HawDB 固定版本后再切一个 RC？」, the author was asleep, and its own
// 5-minute timer (task_loop 158132: everyMs 300000, no look) woke the model 48 times to report
// 「Docker 构建已取消……等待原线程回复」. On a fake clock with a stub runner: the same night, then the
// person's answer, a task that waits on nobody, and what is never held.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { createQuietWait, QUIET_STEPS_MS } from "../src/quiet-wait.ts";
import { tempDir, tick } from "./helpers.ts";

const MIN = 60_000;
const START = Date.parse("2026-12-09T18:07:54Z");
const TASK = "dvi3a8f4";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const flush = async () => {
  for (let i = 0; i < 30; i++) await tick();
};

function boot() {
  const t = tempDir();
  const clock = new FakeClock(START);
  const core: Core = startCore({ dataDir: t.dir, port: 0, push: false, clock, defaultDelayMs: 60_000 });
  stops.push(t.cleanup, () => core.stop());
  core.settings.set({ language: "zh" });
  core.setPartner({ onTrigger: () => {} });
  const woke: { at: number; text: string }[] = [];
  const runner = {
    async openTask(): Promise<TaskCard> {
      throw new Error("no");
    },
    send: async (taskId: string, text: string) => {
      woke.push({ at: clock.now(), text });
      core.tasks.setState(taskId, "working", "hot");
      core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "user", from: "partner", text } });
      return { delivered: "prompted" as const };
    },
    interrupt: async () => {},
    drop: async () => {},
  };
  core.setRunner(runner as unknown as Runner);
  core.log.append({ stream: `task:${TASK}`, origin: "partner", kind: "task_open", body: { taskId: TASK, title: "Mem 0.10.134 release", project: "", place: { kind: "none", device: "local" }, harness: "codex", brief: "再发一个 rc 一切 OK 就 GA" } });
  core.tasks.setState(TASK, "working", "hot");
  return { core, clock, woke };
}
type Boot = ReturnType<typeof boot>;

const report = (b: Boot, state: Bodies["report"]["state"], summary: string, more: Partial<Bodies["report"]> = {}) =>
  b.core.log.append({ stream: `task:${TASK}`, origin: "task", kind: "report", body: { taskId: TASK, state, summary, questions: [], evidence: [], ...more } });
/** The run's turn: it reports, arms its own 5-minute timer, and its turn ends. */
async function turn(b: Boot, summary: string) {
  report(b, "progress", summary);
  await flush();
  await b.core.mcp.call({ role: "task", taskId: TASK } as never, "wait_for", { reason: "复查 0.10.134 RC 的 Docker 构建取消结果", afterMinutes: 5 });
  await flush();
  b.core.tasks.setState(TASK, b.core.tasks.get(TASK)!.attention, "warm");
  await flush();
}
/** Minutes of the night on the fake clock, a round taken at each wake. */
async function night(b: Boot, minutes: number) {
  for (let m = 0; m < minutes; m++) {
    const n = b.woke.length;
    b.clock.advance(MIN);
    for (let i = 0; i < 4; i++) await tick();
    if (b.woke.length > n) await turn(b, "Docker 构建已取消，发布步骤未执行。RC 仍暂停，等待原线程回复。");
  }
}
/** 18:07:54: the run asks the person (its card in Ducter) and rests on its own timer. */
async function asks(b: Boot) {
  report(b, "needs_input", "0.10.134 RC 已暂停，等待确认是否修复 HawDB 依赖后再切 RC。", { questions: [{ id: "q1", text: "请确认是否修好 HawDB 固定版本后再切一个 RC？" }] });
  await flush();
  await b.core.mcp.call({ role: "task", taskId: TASK } as never, "wait_for", { reason: "复查 0.10.134 RC 的 Docker 构建取消结果", afterMinutes: 5 });
  await flush();
  b.core.tasks.setState(TASK, b.core.tasks.get(TASK)!.attention, "warm");
  await flush();
}

test("hel's night: while the run waits on the person, its 5-minute timer wakes it 3 times in 4 hours, not 48", async () => {
  const b = boot();
  await asks(b);
  expect(b.core.tasks.pendingDecisions(TASK).length).toBeGreaterThan(0);
  // 18:07 → 22:05 (238 minutes): the safety wakes after 35, 100 and 225 minutes.
  await night(b, 238);
  const at = b.woke.map((w) => Math.round((w.at - START) / MIN));
  expect(at).toEqual([5 + 30, 35 + 5 + 60, 100 + 5 + 120]);

  // 22:05 the person answers the card: the wait on them is over; the run's own rhythm is back.
  const card = b.core.tasks.pendingDecisions(TASK)[0]!;
  b.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: card, option: "reply", text: "能修一下么？", by: "user" } });
  await flush();
  expect(b.core.tasks.pendingDecisions(TASK)).toHaveLength(0);
  await turn(b, "收到，开始修 HawDB。");
  const before = b.woke.length;
  await night(b, 31);
  // Every 5 minutes again (each wake starts a round that re-arms 5 minutes on): 6 in 31 minutes.
  expect(b.woke.length - before).toBe(6);
}, 60_000);

test("while the person has the task's page, its timer never wakes it, however long; then what came due is told once", () => {
  let theirs = true;
  const q = createQuietWait({ waitsOnPerson: () => true, theirTurn: () => theirs });
  const w = { waiterId: "w_a", taskId: TASK, reason: "复查", at: new Date(START).toISOString(), wakes: "task", state: "armed" } as Bodies["waiter"];
  for (let m = 0; m < 600; m++) expect(q.hold(w, m > 0)).toBe(MIN);
  theirs = false;
  expect(q.hold(w, true)).toBeUndefined();
});

test("a sign-in card is open for five hours: no wake; the answer comes, and the held timer fires once", async () => {
  const b = boot();
  report(b, "needs_input", "要你登录。", { questions: [{ id: "sign_in", text: "Sign in to service.example", signIn: { site: "service.example" } }] as never });
  await flush();
  for (let i = 0; i < 2; i++) await b.core.mcp.call({ role: "task", taskId: TASK } as never, "wait_for", { reason: "再看看页面", afterMinutes: 5 + i });
  await flush();
  for (let m = 0; m < 300; m++) (b.clock.advance(MIN), await tick());
  expect(b.woke).toEqual([]);
  b.core.log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: b.core.tasks.pendingDecisions(TASK)[0]!, option: "hold", by: "ended", settled: true } });
  await flush();
  for (let m = 0; m < 10; m++) (b.clock.advance(MIN), await tick());
  expect(b.woke).toHaveLength(1);
}, 60_000);

test("an Auto's rounds with a sign-in card nobody saw: slowed as by any card (30, 60, 120 minutes), never held without end", async () => {
  const b = boot();
  b.core.work.loops.startFile(TASK, { atWords: "every few minutes" });
  expect(b.core.work.loops.get(TASK)?.state).toBe("on");
  report(b, "needs_input", "要你登录。", { questions: [{ id: "sign_in", text: "Sign in to service.example", signIn: { site: "service.example" } }] as never });
  await flush();
  await b.core.mcp.call({ role: "task", taskId: TASK } as never, "wait_for", { reason: "下一轮", afterMinutes: 5 });
  await flush();
  b.core.tasks.setState(TASK, b.core.tasks.get(TASK)!.attention, "warm");
  await night(b, 238);
  expect(b.core.tasks.pendingDecisions(TASK)).toHaveLength(1);
  expect(b.woke.map((w) => Math.round((w.at - START) / MIN))).toEqual([35, 100, 225]);
}, 60_000);

test("an Auto's rounds wait while the page is in the person's hands, however long; then go on", async () => {
  const b = boot();
  const live = b.core.ducterBrowser!.live;
  let theirs = true;
  live.has = (id) => theirs && id === TASK;
  b.core.work.loops.startFile(TASK, { atWords: "every few minutes" });
  report(b, "needs_input", "要你登录。", { questions: [{ id: "sign_in", text: "Sign in to service.example", signIn: { site: "service.example" } }] as never });
  await flush();
  await b.core.mcp.call({ role: "task", taskId: TASK } as never, "wait_for", { reason: "下一轮", afterMinutes: 5 });
  await flush();
  b.core.tasks.setState(TASK, b.core.tasks.get(TASK)!.attention, "warm");
  await night(b, 238);
  expect(b.woke).toEqual([]);
  theirs = false;
  await night(b, 125);
  expect(b.woke.length).toBeGreaterThan(0);
}, 60_000);

test("a task that waits on nobody keeps its rhythm: a timer is held only for a wait on a person", async () => {
  const b = boot();
  await turn(b, "等 #13193 的 CI 跑完。");
  await night(b, 31);
  expect(b.woke).toHaveLength(6);
}, 60_000);

test("the holds: 30, 60, 120, then 120; only a task's own plain timer; a wake someone asked for, a quota wait and a look are never held", () => {
  let waits = true;
  const forced = new Set(["w_runnow"]);
  const q = createQuietWait({ waitsOnPerson: () => waits, forced: (id) => forced.has(id) });
  const timer = (id = "w_a", more: Partial<Bodies["waiter"]> = {}) => ({ waiterId: id, taskId: TASK, reason: "复查", at: new Date(START).toISOString(), wakes: "task", state: "armed", ...more }) as Bodies["waiter"];
  expect([q.hold(timer()), q.hold(timer()), q.hold(timer()), q.hold(timer())]).toEqual([...QUIET_STEPS_MS, QUIET_STEPS_MS[2]]);
  // The wait on the person ends: the next one starts again from 30.
  waits = false;
  expect(q.hold(timer())).toBeUndefined();
  waits = true;
  expect(q.hold(timer())).toBe(30 * MIN);
  // Never held: Run now, a wait for a quota to reset, a timer that isn't the task's, a check (a machine).
  expect(q.hold(timer("w_runnow"))).toBeUndefined();
  expect(q.hold(timer("w_b", { limit: true } as never))).toBeUndefined();
  expect(q.hold(timer("w_c", { wakes: undefined }))).toBeUndefined();
  expect(q.hold(timer("w_d", { at: undefined, check: { argv: ["gh", "pr", "checks", "13193"], succeedWhen: { exitCode: 0 } } } as never))).toBeUndefined();
});
