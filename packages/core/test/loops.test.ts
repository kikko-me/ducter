// D427: a task in rounds is a promise Ducter keeps (research/177). On a fake clock with a stub
// runner (no model, no network): hel's round 185 replayed (a round's "done" with its next timer
// armed right after), a round that forgets to re-arm, failed rounds, a crashed harness, a restart
// mid-round, an upgrade that finds a loop already stopped by mistake, a quota wait, a computer
// asleep, the person's rhythm, an end condition, and only the person's word ending it.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, OngoingItem, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { repeatsIn, saysStop, SETTLE_MS, SWEEP_MS, untilIn } from "../src/loops.ts";
import { wakeOf } from "@ducter/protocol/src/transcript.ts";
import { join } from "node:path";
import { openLog } from "../src/log.ts";
import { createWaiters } from "../src/waiters.ts";
import { tempDir, tick } from "./helpers.ts";

const MIN = 60_000;
const START = Date.parse("2026-11-20T05:12:00Z");
const BRIEF = "你能帮我准备好能 review nowledge-co 这个 org 下的 repo 么？你大概每 45 分钟查看一轮就好，每一轮仔细 review，结束之前，要再看一次有没有新的请求";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const flush = async () => {
  for (let i = 0; i < 30; i++) await tick();
};

function boot(o: { dir?: string; clock?: FakeClock; sendFails?: () => string | undefined; door?: "stop"; core?: Partial<Parameters<typeof startCore>[0]> } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(START);
  const core: Core = startCore({ dataDir: t.dir, port: 0, push: false, clock, defaultDelayMs: 60_000, ...o.core });
  stops.push(t.cleanup, () => core.stop());
  core.settings.set({ language: "zh" });
  core.setPartner({ onTrigger: () => {} });
  const woke: { taskId: string; text: string }[] = [];
  const runner = {
    async openTask(): Promise<TaskCard> {
      throw new Error("no");
    },
    send: async (taskId: string, text: string) => {
      const err = o.sendFails?.();
      if (err) throw new Error(err);
      woke.push({ taskId, text });
      core.tasks.setState(taskId, "working", "hot"); // its turn starts
      core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "user", from: "partner", text } });
      return { delivered: "prompted" as const };
    },
    interrupt: async () => {},
    ...(o.door ? { atDoor: () => o.door } : {}),
    drop: async () => {},
  };
  core.setRunner(runner as unknown as Runner);
  return { core, clock, woke, dir: t.dir };
}

type Boot = ReturnType<typeof boot>;
const HOURS = 60 * MIN;
const open = (b: Boot, taskId = "swj3zc4w", brief = BRIEF, title = "review nowledge-co") => {
  b.core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title, project: "", place: { kind: "none", device: "local" }, harness: "codex", brief } });
  b.core.tasks.setState(taskId, "working", "hot");
};
const waitFor = (b: Boot, taskId: string, minutes = 45) => b.core.mcp.call({ role: "task", taskId } as never, "wait_for", { reason: "约 45 分钟后继续检查 nowledge-co 的审查请求与提及", afterMinutes: minutes }) as Promise<{ ok: boolean; at?: string; note?: string }>;
const report = (b: Boot, taskId: string, state: Bodies["report"]["state"], summary = "队列现有 9 个 PR。") =>
  b.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary, questions: [], evidence: [] } });
const turnEnd = (b: Boot, taskId: string) => b.core.tasks.setState(taskId, b.core.tasks.get(taskId)!.attention, "warm");
const armed = (b: Boot, taskId: string) => b.core.work.waiters.views().filter((w) => w.taskId === taskId && w.state === "armed");
const loop = (b: Boot, taskId = "swj3zc4w") => b.core.work.loops.get(taskId);
const cards = (b: Boot) => b.core.log.read({ stream: "channel", kinds: ["decision"], limit: 100 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.loop);
const og = (b: Boot, id = "swj3zc4w") => b.core.ongoing.list(b.core.persona.id).find((i) => i.id === id) as OngoingItem | undefined;
/** One round: woken by its timer, it works, reports, re-arms (or not), its turn ends. */
async function round(b: Boot, taskId: string, o: { state?: Bodies["report"]["state"]; rearm?: boolean; reportFirst?: boolean } = {}) {
  b.core.tasks.setState(taskId, b.core.tasks.get(taskId)!.attention, "hot");
  if (o.reportFirst !== false) report(b, taskId, o.state ?? "progress");
  await flush();
  if (o.rearm !== false) await waitFor(b, taskId);
  await flush();
  if (o.reportFirst === false) report(b, taskId, o.state ?? "progress"), await flush();
  turnEnd(b, taskId);
  await flush();
}

test("the words: a rhythm or 一直 in the brief repeats; 直到 is an end condition; 别跑了 is a stop", () => {
  expect(repeatsIn(BRIEF)).toBe(true);
  expect(repeatsIn("每天早上 9 点看一下机票价格")).toBe(true);
  expect(repeatsIn("keep an eye on the fare every morning")).toBe(true);
  expect(repeatsIn("Fix the flaky test in auth.")).toBe(false);
  expect(untilIn("每 30 分钟看一次 CI，直到 #10473 合并为止")).toBe("#10473 合并");
  expect(untilIn("check the deploy every 10 minutes until it is green.")).toBe("it is green");
  expect(untilIn(BRIEF)).toBeUndefined();
  expect(saysStop("别跑了")).toBe(true);
  expect(saysStop("这个循环先停掉吧")).toBe(true);
  expect(saysStop("stop the loop")).toBe(true);
  expect(saysStop("到时间了：「约 45 分钟后继续检查」。接着做。")).toBe(false);
});

test("hel's round 185: a round's done with its next timer armed after it never ends the loop", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  await flush();
  expect(loop(b)).toMatchObject({ state: "on", by: "brief", everyMs: 45 * MIN });
  b.clock.advance(45 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1);
  // 06:01:13 report done, 06:01:17 wait_for 45, 06:01:21 the turn ends (warm).
  await round(b, "swj3zc4w", { state: "done" });
  expect(b.core.tasks.get("swj3zc4w")!.attention).toBe("blocked");
  expect(armed(b, "swj3zc4w")).toHaveLength(1);
  b.clock.advance(SETTLE_MS + 46 * MIN);
  await flush();
  expect(b.woke).toHaveLength(2); // round 186 came, on time
  expect(b.core.log.read({ kinds: ["waiter"], limit: 100 }).some((e) => (e.body as Bodies["waiter"]).state === "cancelled" && !(e.body as Bodies["waiter"]).replacedBy)).toBe(false);
  // D498: its On hand card carries its rhythm and its last round (On hand says 一直在跑的, never
  // "at work for 182 hours"); a round at work says when this turn began.
  const card = () => b.core.tasks.onHand().tasks.find((c) => c.taskId === "swj3zc4w")!;
  expect(card().rounds).toMatchObject({ everyMs: 45 * MIN, last: { state: "done" } });
  b.core.tasks.setState("swj3zc4w", "working", "hot");
  const turnAt = card().turnAt!;
  // round 186's wake set it working; setting it working again is the same turn
  expect(Date.parse(turnAt)).toBeLessThan(Date.parse(b.core.log.read({ stream: "task:swj3zc4w", kinds: ["task_state"], limit: 1 })[0]!.ts));
  b.core.tasks.setState("swj3zc4w", "blocked", "parked");
  expect(card().turnAt).toBeUndefined();
});

test("the very first round reporting done before its first timer: the arm brings it back to its rounds", async () => {
  const b = boot();
  open(b);
  report(b, "swj3zc4w", "done");
  await flush();
  expect(b.core.tasks.get("swj3zc4w")!.attention).toMatch(/^done/);
  await waitFor(b, "swj3zc4w");
  await flush();
  turnEnd(b, "swj3zc4w");
  await flush();
  expect(b.core.tasks.get("swj3zc4w")!.attention).toBe("blocked");
  expect(armed(b, "swj3zc4w")).toHaveLength(1);
  b.clock.advance(46 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1);
});

test("a round that forgets to re-arm: Ducter arms the next one at its rhythm, from its last wake", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  await round(b, "swj3zc4w", { rearm: false });
  b.clock.advance(SETTLE_MS);
  await flush();
  const w = armed(b, "swj3zc4w");
  expect(w).toHaveLength(1);
  expect(w[0]!.at).toBe(new Date(START + 90 * MIN).toISOString());
  b.clock.advance(45 * MIN);
  await flush();
  expect(b.woke).toHaveLength(2);
});

test("failed rounds keep the loop; the third in a row is said once, and Go runs a round now", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  for (let i = 0; i < 3; i++) {
    b.clock.advance(45 * MIN);
    await flush();
    await round(b, "swj3zc4w", { state: "failed" });
    expect(b.core.tasks.get("swj3zc4w")!.attention).toBe("blocked");
  }
  b.clock.advance(SWEEP_MS + SETTLE_MS);
  await flush();
  expect(og(b)?.health).toMatchObject({ state: "failing", fails: 3, fix: "run_now" });
  expect(cards(b)).toHaveLength(1);
  expect(cards(b)[0]!.question).toContain("最近 3 轮都没做成");
  b.clock.advance(5 * SWEEP_MS);
  await flush();
  expect(cards(b)).toHaveLength(1); // once
  const before = b.woke.length;
  b.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: cards(b)[0]!.decisionId, option: "go", by: "user" } });
  await flush();
  b.clock.advance(2000);
  await flush();
  expect(b.woke.length).toBe(before + 1);
});

test("a crashed harness (the card goes failed): its waits end with it, and the next round comes back", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  b.core.tasks.setState("swj3zc4w", "failed", "warm", "codex exited 1");
  await flush();
  expect(b.core.tasks.get("swj3zc4w")!.attention).toBe("blocked");
  expect(armed(b, "swj3zc4w")).toHaveLength(1);
  expect(loop(b)?.back).toMatchObject({ from: "failed" });
});

test("a restart mid-round, and one far past its time: one catch-up round, never a burst", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  b.core.tasks.setState("swj3zc4w", "working", "hot");
  await flush();
  await b.core.stop();
  // Down for five hours (an upgrade that took long): the round in flight never re-armed.
  const clock = new FakeClock(START + 45 * MIN + 5 * 60 * MIN);
  const b2 = boot({ dir: b.dir, clock });
  b2.core.tasks.setState("swj3zc4w", "blocked", "parked");
  await flush();
  clock.advance(SETTLE_MS + 1000);
  await flush();
  expect(armed(b2, "swj3zc4w")).toHaveLength(1);
  clock.advance(2 * MIN);
  await flush();
  expect(b2.woke).toHaveLength(1);
  clock.advance(10 * MIN);
  await flush();
  expect(b2.woke).toHaveLength(1);
});

test("upgrading onto a loop a round's done already stopped (hel at 14:01): brought back, said once", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  // Before D427: 184 rounds the old way, then round 185's done; no task_loop record.
  {
    const clock = new FakeClock(START);
    const core = { log: openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock }) }; // a Log written before D427: no keeper
    core.log.append({ stream: "task:swj3zc4w", origin: "partner", kind: "task_open", body: { taskId: "swj3zc4w", title: "review nowledge-co", project: "", place: { kind: "none" }, harness: "codex", brief: BRIEF } });
    for (let i = 0; i < 3; i++) {
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: `w${i}`, reason: "约 45 分钟后继续检查", state: "armed", taskId: "swj3zc4w", wakes: "task", at: new Date(START + i * 45 * MIN).toISOString() } });
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: `w${i}`, reason: "约 45 分钟后继续检查", state: "fired", taskId: "swj3zc4w", wakes: "task", at: new Date(START + i * 45 * MIN).toISOString() } });
    }
    core.log.append({ stream: "task:swj3zc4w", origin: "system", kind: "task_state", body: { taskId: "swj3zc4w", attention: "done", residency: "hot" } });
    core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w9", reason: "约 45 分钟后继续检查", state: "cancelled", taskId: "swj3zc4w", wakes: "task", at: new Date(START + 4 * 45 * MIN).toISOString() } });
    core.log.close();
  }
  const clock = new FakeClock(START + 4 * 60 * MIN);
  const b = boot({ dir: t.dir, clock });
  clock.advance(SETTLE_MS + 1000);
  await flush();
  expect(loop(b)).toMatchObject({ state: "on", by: "rounds" });
  expect(loop(b)?.back).toMatchObject({ from: "restart" });
  expect(b.core.tasks.get("swj3zc4w")!.attention).toBe("blocked");
  expect(armed(b, "swj3zc4w")).toHaveLength(1);
  // research/247 Brief A: the revived loop is one fact on the task's card, not a partner line.
  const said = b.core.log.read({ kinds: ["subject_info"], limit: 20 }).map((e) => (e.body as Bodies["subject_info"]).text);
  expect(said.filter((s) => s.includes("被误停了"))).toHaveLength(1);
  expect(b.core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 20 }).some((e) => (e.body as Bodies["ai_msg"]).text.includes("被误停了"))).toBe(false);
  expect(og(b)?.health?.state).toBe("back");
  // Another restart: said nothing again.
  await b.core.stop();
  const b2 = boot({ dir: t.dir, clock });
  clock.advance(SETTLE_MS + 1000);
  await flush();
  const said2 = b2.core.log.read({ kinds: ["subject_info"], limit: 20 }).map((e) => (e.body as Bodies["subject_info"]).text);
  expect(said2.filter((s) => s.includes("被误停了"))).toHaveLength(1);
});

test("a computer asleep: the round is tried again, and once late past its grace it is said once with Run now", async () => {
  let asleep = false;
  const b = boot({ sendFails: () => (asleep ? "MacBook is asleep" : undefined) });
  open(b);
  await waitFor(b, "swj3zc4w");
  asleep = true;
  b.clock.advance(45 * MIN);
  await flush();
  expect(armed(b, "swj3zc4w")).toHaveLength(1); // the retry
  b.clock.advance(25 * MIN);
  await flush();
  expect(og(b)?.health).toMatchObject({ state: "late", why: "asleep", fix: "run_now" });
  expect(cards(b)).toHaveLength(1);
  expect(cards(b)[0]!.question).toContain("晚了");
  asleep = false;
  b.clock.advance(10 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1); // one catch-up once it can
  expect(og(b)?.health).toBeUndefined();
  // D481: its card closes by itself once its moment passed, on every window (openAsks).
  b.clock.advance(SWEEP_MS);
  await flush();
  const id = cards(b)[0]!.decisionId;
  expect(b.core.decisions.resolution(id)).toMatchObject({ by: "ended", settled: true });
  expect(b.core.tasks.onHand().openAsks?.ids).not.toContain(id);
});

test("D1292: Not now on the late card is the end of it while no round came since, across a restart too; a round that is late anew is said", async () => {
  let asleep = false;
  let b = boot({ sendFails: () => (asleep ? "MacBook is asleep" : undefined) });
  open(b);
  await waitFor(b, "swj3zc4w");
  turnEnd(b, "swj3zc4w");
  await flush();
  asleep = true;
  b.clock.advance(45 * MIN);
  await flush();
  b.clock.advance(25 * MIN);
  await flush();
  expect(cards(b)).toHaveLength(1);
  b.core.decisions.decide(cards(b)[0]!.decisionId, "hold");
  await flush();
  for (let i = 0; i < 30; i++) b.clock.advance(HOURS), await flush();
  expect(cards(b)).toHaveLength(1); // nothing new in 30 hours: still late, and still left so
  await b.core.stop();
  b = boot({ dir: b.dir, clock: b.clock, sendFails: () => (asleep ? "MacBook is asleep" : undefined) });
  for (let i = 0; i < 14; i++) b.clock.advance(HOURS), await flush();
  expect(cards(b)).toHaveLength(1);
  asleep = false;
  b.clock.advance(HOURS);
  await flush();
  expect(b.woke.length).toBeGreaterThan(0);
  await round(b, "swj3zc4w");
  asleep = true;
  for (let i = 0; i < 14; i++) b.clock.advance(HOURS), await flush();
  expect(cards(b)).toHaveLength(2);
});

test("D1292: an Auto's own task asks: Pause stops its rounds and leaves the question theirs; Stop takes the question with it", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_round", taskId: "swj3zc4w", question: "Post the review?", goLabel: "Post it", defaultOption: "hold", reversible: false } });
  b.core.tasks.setState("swj3zc4w", "needs_you", "warm");
  await flush();
  await b.core.ongoing.act("task", "swj3zc4w", { action: "pause" });
  await flush();
  expect(b.core.decisions.stands("d_round")).toBe("asks");
  await b.core.ongoing.act("task", "swj3zc4w", { action: "end" });
  await flush();
  expect(b.core.decisions.stands("d_round")).not.toBe("asks");
  expect(b.core.tasks.onHand().counts.needs_you).toBe(0);
});

test("a quota wait: late with when it resets, and no card (the limit's own line says it)", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  b.core.work.waiters.arm({ reason: "等 Codex 额度恢复", taskId: "swj3zc4w", at: new Date(b.clock.now() + 3 * 60 * MIN).toISOString(), wakes: "task", limit: { harness: "codex" } as never });
  await flush();
  turnEnd(b, "swj3zc4w");
  b.clock.advance(SETTLE_MS + SWEEP_MS);
  await flush();
  expect(og(b)?.health).toMatchObject({ state: "late", why: "quota" });
  expect(cards(b)).toHaveLength(0);
});

test("the person's rhythm: 改成每小时 moves the waiting round, and the task's own 45 follows it", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  turnEnd(b, "swj3zc4w");
  await flush();
  const r = await b.core.mcp.call({ role: "partner" } as never, "keep_change", { id: "swj3zc4w", action: "every", minutes: 60 });
  expect(r).toMatchObject({ ok: true });
  expect(armed(b, "swj3zc4w").map((w) => w.at)).toEqual([new Date(START + 60 * MIN).toISOString()]);
  b.clock.advance(60 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1);
  const w = await waitFor(b, "swj3zc4w", 45);
  expect(w.at).toBe(new Date(START + 120 * MIN).toISOString());
  expect(og(b)?.everyMs).toBe(60 * MIN);
});

test("only the person ends it: End on its card, or 别跑了 said to the task, then its done is the end", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  turnEnd(b, "swj3zc4w");
  await flush();
  expect((await b.core.ongoing.act("task", "swj3zc4w", { action: "end" })).ok).toBe(true);
  b.clock.advance(SETTLE_MS + 2 * SWEEP_MS + 60 * MIN);
  await flush();
  expect(loop(b)).toMatchObject({ state: "ended", endedBy: "user" });
  expect(armed(b, "swj3zc4w")).toHaveLength(0);
  expect(b.woke).toHaveLength(0);

  open(b, "t2");
  await waitFor(b, "t2");
  b.clock.advance(45 * MIN);
  await flush();
  b.core.log.append({ stream: "task:t2", origin: "user", kind: "task_event", body: { taskId: "t2", role: "user", from: "user", text: "别跑了，这个循环停掉" } });
  report(b, "t2", "done", "好，停了。");
  await flush();
  turnEnd(b, "t2");
  b.clock.advance(SETTLE_MS + SWEEP_MS);
  await flush();
  expect(loop(b, "t2")).toMatchObject({ state: "ended", endedBy: "user" });
  expect(b.core.tasks.get("t2")!.attention).toMatch(/^done/);
  expect(armed(b, "t2")).toHaveLength(0);
});

test("an end condition the person gave: the round that says it holds ends it", async () => {
  const b = boot();
  open(b, "ci", "每 30 分钟看一下 #10473 的 CI，直到它合并为止。", "盯 #10473");
  await waitFor(b, "ci", 30);
  b.clock.advance(30 * MIN);
  await flush();
  report(b, "ci", "done", "#10473 合并了。");
  await flush();
  expect(loop(b, "ci")).toMatchObject({ state: "ended", endedBy: "condition" });
  expect(b.core.tasks.get("ci")!.attention).toMatch(/^done/);
});

test("keep_list: a task in rounds with its rhythm, next, last line and where; pause and resume", async () => {
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  await round(b, "swj3zc4w", { state: "progress" });
  const l = (await b.core.mcp.call({ role: "partner" } as never, "keep_list", {})) as { from: string; kind: string; say: string; health: unknown; lastRound?: string }[];
  // D429: its ready line in the person's language: the rhythm, the next round, on time.
  expect(l[0]).toMatchObject({ from: "swj3zc4w", kind: "task in rounds", health: "on time", lastRound: "队列现有 9 个 PR。" });
  expect(l[0]!.say).toMatch(/^「review nowledge-co」在跑，每 45 分钟一轮，下一轮 \d\d:\d\d，按时。$/);
  expect((await b.core.mcp.call({ role: "partner" } as never, "keep_change", { id: "swj3zc4w", action: "pause" })) as { ok: boolean }).toMatchObject({ ok: true });
  b.clock.advance(3 * 60 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1);
  expect(og(b)?.state).toBe("paused");
  await b.core.mcp.call({ role: "partner" } as never, "keep_change", { id: "swj3zc4w", action: "resume" });
  b.clock.advance(SETTLE_MS + 2 * MIN);
  await flush();
  expect(b.woke).toHaveLength(2); // the paused round, once
});

// ---------- D429: the wake says a round ends with progress; the late line names the computer and offers an awake one ----------

test("D429: a round's wake says it ends with progress, never done (or done only once the person's until holds); the transcript still reads it as a wake", async () => {
  const { wakeOf } = await import("@ducter/protocol/src/transcript.ts");
  const b = boot();
  open(b);
  await waitFor(b, "swj3zc4w");
  b.clock.advance(45 * MIN);
  await flush();
  const text = b.woke[0]!.text;
  // D593: its first line names the Keep, then the Keep as it stands; the task's own reason is its note after them.
  expect(text).toStartWith("到时间了：「review nowledge-co」。接着做。\n\n「review nowledge-co」现在的要求：就是最初交代的那些。");
  expect(text).toContain("这是循环里的一轮");
  // D650: a round may report done with evidence the whole thing is over.
  expect(text).toContain("整件事确实已经做完时，报 done，并在第一句写明凭什么");
  expect(text).toContain("上一轮你给自己记下要查的：「约 45 分钟后继续检查 nowledge-co 的审查请求与提及」");
  expect(wakeOf(text)).toMatchObject({ reason: "review nowledge-co", timer: true });
  // With the person's end condition: done only once it holds.
  open(b, "ci_w", "每 30 分钟看一次 CI，直到 #10473 合并为止", "CI");
  await waitFor(b, "ci_w", 30);
  b.clock.advance(30 * MIN);
  await flush();
  const ci = b.woke.find((w) => w.taskId === "ci_w")!.text;
  expect(b.core.record!("ci_w").text).toContain("整件事做到：#10473 合并。只有它成立、这件事从此不用再做时才报 done");
  expect(ci).toContain("整件事确实已经做完时，报 done，并在第一句写明凭什么");
  // A one-off wait (no rounds) hears the wake alone.
  open(b, "once", "PR 合并了告诉我", "once");
  await waitFor(b, "once", 10);
  b.clock.advance(10 * MIN);
  await flush();
  expect(b.woke.find((w) => w.taskId === "once")!.text).toBe("到时间了：「约 45 分钟后继续检查 nowledge-co 的审查请求与提及」。接着做。");
});

test("D429: asleep on a worker: the late line names it, offers the awake home, and the tap moves it and runs a round there", async () => {
  let asleep = false;
  const moved: { taskId: string; device: string }[] = [];
  const b = boot({
    sendFails: () => (asleep ? "Ada's MacBook Pro is asleep" : undefined),
    core: {
      newTaskComputers: { nameOf: (d: string) => (d === "mbp" ? "Ada's MacBook Pro" : undefined), homeName: () => "Mac mini", folderInfo: async () => "offline" as const },
      work: { loopsMove: async (taskId: string, device: string) => (moved.push({ taskId, device }), { ok: true }) },
    },
  });
  b.core.log.append({ stream: "task:fare", origin: "partner", kind: "task_open", body: { taskId: "fare", title: "盯北京往返机票", project: "", place: { kind: "none", device: "mbp" }, harness: "claude-code", brief: "每天早上看一下上海到北京往返的机票价格" } });
  b.core.tasks.setState("fare", "working", "hot");
  await waitFor(b, "fare", 60);
  asleep = true;
  b.clock.advance(60 * MIN);
  await flush();
  b.clock.advance(35 * MIN);
  await flush();
  const h = og(b, "fare")?.health;
  expect(h).toMatchObject({ state: "late", why: "asleep", detail: "Ada's MacBook Pro", fix: "move", moveTo: { device: "local", name: "Mac mini" } });
  const card = cards(b).find((d) => d.loop?.taskId === "fare")!;
  expect(card.question).toContain("Ada's MacBook Pro 睡着了或连不上。Mac mini 醒着");
  expect(card.goLabel).toBe("换到醒着的电脑上跑");
  expect(card.loop).toMatchObject({ taskId: "fare", move: "local" });
  // The keep_list line says it too.
  const l = (await b.core.mcp.call({ role: "partner" } as never, "keep_list", {})) as { from: string; say: string; fix?: string }[];
  expect(l.find((x) => x.from === "fare")).toMatchObject({ fix: "move" });
  expect(l.find((x) => x.from === "fare")!.say).toContain("Ada's MacBook Pro 睡着了，醒了马上补一轮；Mac mini 醒着，可以换到它上面跑");
  // The person's tap: moved there, and a round runs now (on the home, awake).
  asleep = false;
  const before = b.woke.length;
  b.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: card.decisionId, option: "go", by: "user" } });
  await flush();
  expect(moved).toEqual([{ taskId: "fare", device: "local" }]);
  b.clock.advance(2000);
  await flush();
  expect(b.woke.length).toBe(before + 1);
  expect(og(b, "fare")?.health).toBeUndefined();
});

test("D429: 换到醒着的电脑上跑 is an ongoing action too; a home task asleep with no other computer keeps Run now", async () => {
  let asleep = false;
  const moved: string[] = [];
  const b = boot({ sendFails: () => (asleep ? "MacBook is asleep" : undefined), core: { work: { loopsMove: async (_t: string, d: string) => (moved.push(d), { ok: true }) } } });
  open(b);
  await waitFor(b, "swj3zc4w");
  asleep = true;
  b.clock.advance(70 * MIN);
  await flush();
  const h = og(b)?.health;
  expect(h).toMatchObject({ state: "late", why: "asleep", fix: "run_now" });
  expect(h?.detail).toBeTruthy(); // the home's own name
  expect(h?.moveTo).toBeUndefined();
  expect(await b.core.ongoing.act("task", "swj3zc4w", { action: "move", device: "w1" }, "tap")).toMatchObject({ ok: true });
  expect(moved).toEqual(["w1"]);
});

test("D429: routine_list's ready lines, zh and en", async () => {
  const { sayOngoing } = await import("../src/ongoing.ts");
  const now = Date.parse("2026-11-20T06:00:00Z");
  const base: OngoingItem = { kind: "task", id: "r", title: "Review requests on nowledge-co", state: "resting", loop: true, everyMs: 45 * MIN, nextAt: "2026-11-20T06:44:00Z", runs: [], startedAt: "2026-11-20T00:00:00Z" };
  expect(sayOngoing(base, "en", now, "UTC")).toBe("“Review requests on nowledge-co” is running, a round every 45 minutes; the next is at 06:44, on time.");
  expect(sayOngoing({ ...base, title: "看评审请求" }, "zh", now, "UTC")).toBe("「看评审请求」在跑，每 45 分钟一轮，下一轮 06:44，按时。");
  expect(sayOngoing({ ...base, everyMs: 60 * MIN, nextAt: "2026-11-21T01:00:00Z" }, "en", now, "UTC")).toBe("“Review requests on nowledge-co” is running, a round every hour; the next is tomorrow at 01:00, on time.");
  expect(sayOngoing({ ...base, health: { state: "failing", why: "failed", fails: 3, detail: "gh can't read the repo." } }, "en", now, "UTC")).toBe("“Review requests on nowledge-co” (a round every 45 minutes) hasn't worked for its last 3 rounds: gh can't read the repo.");
  expect(sayOngoing({ ...base, title: "盯机票", health: { state: "late", why: "asleep", lateMin: 75, detail: "Ada's MacBook Pro" } }, "zh", now, "UTC")).toBe("「盯机票」每 45 分钟一轮，这一轮晚了 1 小时 15 分钟：Ada's MacBook Pro 睡着了，醒了马上补一轮。");
  expect(sayOngoing({ ...base, health: { state: "late", why: "quota", resetsAt: "2026-11-20T07:35:00Z" } }, "en", now, "UTC")).toBe("“Review requests on nowledge-co” (a round every 45 minutes) is out of allowance and carries on at 07:35.");
  expect(sayOngoing({ ...base, state: "paused" }, "zh", now, "UTC")).toBe("「Review requests on nowledge-co」暂停了。");
  expect(sayOngoing({ kind: "routine", id: "w", title: "整理上周的周报", state: "resting", cadence: "每周一 10:00（跟着你的时区）", nextAt: "2026-11-23T02:00:00Z", runs: [], startedAt: "2026-11-01T00:00:00Z" }, "zh", now, "Asia/Shanghai")).toBe("「整理上周的周报」在跑，每周一 10:00，下次 周一 10:00，按时。");
});

// D481: hel, 2026-11-23: a healthy loop waiting on Prow CI was asked about as "比平时久太多，可能卡住了"
// from the time alone. Now a long round is never a card or a health of its own: the partner gets its facts.
test("D481: a round that runs long is handed to the partner with its facts (a mend of class round), never a card", async () => {
  const b = boot();
  const woke: string[] = [];
  b.core.setPartner({ onTrigger: (e) => void woke.push(e.kind) });
  open(b);
  await waitFor(b, "swj3zc4w");
  await flush();
  b.clock.advance(45 * MIN);
  await flush();
  expect(b.woke).toHaveLength(1);
  // The round goes on for hours, working and waiting on CI, with steps all along.
  for (let i = 0; i < 8; i++) {
    b.core.tasks.setState("swj3zc4w", "working", "hot", "PR #10932 最新提交的三项 Prow CI 检查还在跑");
    b.core.log.append({ stream: "task:swj3zc4w", origin: "task", kind: "task_event", body: { taskId: "swj3zc4w", role: "assistant", text: `CI 第 ${i + 1} 次查看：还在跑` } });
    b.clock.advance(30 * MIN);
    await flush();
  }
  expect(cards(b)).toHaveLength(0); // never "可能卡住了" from the time alone
  expect(og(b)?.health).toBeUndefined(); // nor "这一轮跑得太久了" on its Ongoing card
  const looks = b.core.log.read({ stream: "task:swj3zc4w", kinds: ["mend"], limit: 10 }).map((e) => e.body as Bodies["mend"]);
  expect(looks).toHaveLength(1); // once a round
  expect(looks[0]).toMatchObject({ cls: "round", rung: "rethink", round: { everyMs: 45 * MIN } });
  expect(looks[0]!.round!.steps.some((s) => s.text.includes("Prow CI"))).toBe(true);
  expect(looks[0]!.round!.steps.some((s) => s.text.startsWith("said: CI"))).toBe(true);
  expect(woke).toContain("mend"); // the partner looks
  expect(b.core.tasks.onHand().tasks.find((c) => c.taskId === "swj3zc4w")?.mending).toBeUndefined();
});

// D483: hel, 2026-11-22 19:30. A task in rounds whose round is a look (check-runs at its head),
// armed with an until; the look ran out at 19:30:00, and 20 s later the keeper armed the same look
// again with no until, which idled 5.5 h. Now the task is told what its looks saw and decides; the
// keeper never arms that look again by itself; a round at its rhythm wakes the task.
test("D483: a look that ran out goes to the task with its facts; the keeper never re-arms it blindly", async () => {
  const pending = JSON.stringify({ total_count: 3, check_runs: [{ name: "ci/mem-bazel", status: "in_progress" }] });
  const b = boot({ core: { work: { exec: async () => ({ exitCode: 0, stdout: pending }), minEveryMs: 1000, restartLookMs: 10 } } });
  const id = "pr10932";
  // D970: a look re-armed after a wake is rounds only when the person said it repeats.
  open(b, id, "在 hel 上审改 mem 长文案并开 PR，一直盯着 CI，过了再告诉我");
  const look = { argv: ["gh", "api", "repos/o/r/commits/e2b8b625ff/check-runs"], succeedWhen: { path: "check_runs[].status", equals: "completed" } };
  const call = (until?: string) => b.core.mcp.call({ role: "task", taskId: id } as never, "wait_for", { reason: "PR #10932 最新提交的三项 CI 检查全部完成", check: look, everyMinutes: 3, ...(until ? { untilISO: until } : {}) }) as Promise<{ ok: boolean }>;
  // Rounds: it rests on its look, is woken once, and arms it again (a loop: its brief repeats).
  expect((await call()).ok).toBe(true);
  turnEnd(b, id);
  await flush();
  const first = armed(b, id)[0]!;
  b.core.work.waiters.cancel(first.waiterId, { by: "system" });
  b.core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...first, state: "fired" } });
  await flush();
  b.core.tasks.setState(id, "working", "hot");
  expect((await call(new Date(b.clock.now() + 50 * MIN).toISOString())).ok).toBe(true);
  turnEnd(b, id);
  await flush();
  expect(loop(b, id)?.look?.check?.argv).toEqual(look.argv);
  const before = b.woke.length;
  for (let i = 0; i < 50; i++) {
    b.clock.advance(MIN);
    await flush();
  }
  const told = b.woke.slice(before).at(-1);
  expect(told?.text).toStartWith("没等到：「PR #10932 最新提交的三项 CI 检查全部完成」到 ");
  expect(told?.text).toContain("0 of 1 match (1 in_progress)");
  expect(b.core.tasks.get(id)!.attention).not.toBe("needs_you");
  // Its turn ends without arming anything: the keeper brings a round at its rhythm, never the look.
  turnEnd(b, id);
  b.clock.advance(SETTLE_MS + 1000);
  await flush();
  const next = armed(b, id);
  expect(next.length).toBe(1);
  expect(next[0]!.check).toBeUndefined();
  expect(next[0]!.at).toBeDefined();
  // The task arms a new look of its own: its choice, and it carries an until.
  b.core.tasks.setState(id, "working", "hot");
  expect((await call()).ok).toBe(true);
  expect(armed(b, id).find((w) => w.check)?.until).toBeDefined();
});

// ---------- D528: a round's times are the person's, never the server's UTC ----------

test("D528: wait_for gives the next round in the person's time and a round's wake says their clock, on a home whose clock is UTC", async () => {
  const b = boot({ core: { proactive: { zone: "Asia/Shanghai" } } });
  open(b);
  const a = (await waitFor(b, "swj3zc4w")) as { ok: boolean; at?: string; atLocal?: string; note?: string };
  const local = (ms: number) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai" }).format(new Date(ms));
  expect(a.atLocal).toBe(`${local(Date.parse(a.at!))} (Asia/Shanghai)`);
  expect(a.note).toContain("say atLocal (their time)");
  b.clock.advance(45 * MIN);
  await flush();
  expect(b.woke[0]!.text).toContain(`对方那里现在是 ${local(b.clock.now())}。`);
});

// D999 (hel, 2026-12-11 02:26): a round late for no known reason, its computer awake, was a card with
// Run now (default hold) on the owner while a colleague waited in the release thread. Ducter now
// starts it once by itself; only a round still late after that is said with the card.
test("D999: a round that didn't start for no known reason is started once by Ducter, and said only if still late", async () => {
  let fail: string | undefined;
  const b = boot({ sendFails: () => fail });
  open(b);
  await waitFor(b, "swj3zc4w");
  fail = "the session didn't answer";
  b.clock.advance(45 * MIN);
  await flush();
  fail = undefined; // the next try can start
  b.clock.advance(25 * MIN);
  await flush();
  b.clock.advance(SWEEP_MS);
  await flush();
  expect(cards(b)).toHaveLength(0);
  expect(b.woke.length).toBeGreaterThanOrEqual(1);
  // A round that still can't start after Ducter's own try is said, with Run now.
  const c = boot({ sendFails: () => "the session didn't answer" });
  open(c);
  await waitFor(c, "swj3zc4w");
  for (let i = 0; i < 8; i++) {
    c.clock.advance(15 * MIN);
    await flush();
  }
  expect(cards(c)).toHaveLength(1);
  expect(cards(c)[0]!.question).toContain("晚了");
});

// hel, 2026-12-29 14:54: Ducter restarted for an update, a round came due 3 s before its computer had
// reconnected, and the computer was back at once. Two rounds woken by other things ran there, and 15
// minutes later the person was still asked whether to move the task: "haswell is asleep".
function onWorker(o: { failing: () => boolean; online: () => boolean }) {
  const link = { name: "haswell", online: o.online };
  const b = boot({
    sendFails: () => (o.failing() ? "haswell is not connected" : undefined),
    core: {
      newTaskComputers: { nameOf: (d: string) => (d === "has" ? "haswell" : undefined), homeName: () => "hel", folderInfo: async () => "offline" as const },
    },
  });
  b.core.workers.link = ((id: string) => (id === "has" ? link : undefined)) as never;
  b.core.log.append({ stream: "task:pr", origin: "partner", kind: "task_open", body: { taskId: "pr", title: "跟到合并", project: "", place: { kind: "none", device: "has" }, harness: "codex", brief: BRIEF } });
  b.core.tasks.setState("pr", "working", "hot");
  return b;
}

test("a round that ran, whoever woke it, is not late any more", async () => {
  let failing = false;
  const b = onWorker({ failing: () => failing, online: () => false });
  await waitFor(b, "pr", 30);
  turnEnd(b, "pr");
  failing = true;
  b.clock.advance(30 * MIN);
  await flush();
  expect(b.woke).toHaveLength(0);
  // Its own next step starts it: not one of its rounds, but its work.
  b.clock.advance(MIN);
  b.core.tasks.setState("pr", "working", "hot");
  await waitFor(b, "pr", 30);
  turnEnd(b, "pr");
  await flush();
  b.clock.advance(25 * MIN);
  await flush();
  expect(og(b, "pr")?.health).toBeUndefined();
  expect(cards(b)).toEqual([]);
});

test("its computer is back: the round is caught up at once, not ten minutes later, and nobody is asked", async () => {
  let up = true;
  const b = onWorker({ failing: () => !up, online: () => up });
  await waitFor(b, "pr", 30);
  turnEnd(b, "pr");
  up = false;
  b.clock.advance(30 * MIN);
  await flush();
  expect(b.woke).toHaveLength(0);
  up = true;
  b.clock.advance(SWEEP_MS);
  await flush();
  b.clock.advance(2000);
  await flush();
  expect(b.woke.map((w) => w.taskId)).toEqual(["pr"]);
  expect(cards(b)).toEqual([]);
});

test("a computer that is connected is never said to be asleep, and a round that won't start there isn't tried every minute", async () => {
  let up = true;
  const b = onWorker({ failing: () => true, online: () => up });
  await waitFor(b, "pr", 30);
  turnEnd(b, "pr");
  up = false;
  b.clock.advance(30 * MIN);
  await flush();
  up = true;
  const tries = () => b.core.log.read({ stream: "channel", kinds: ["waiter"], limit: 1000 }).filter((e) => (e.body as Bodies["waiter"]).state === "fired").length;
  const before = tries();
  for (let i = 0; i < 60; i++) b.clock.advance(MIN), await flush();
  expect(tries() - before).toBeLessThanOrEqual(8);
  for (const c of cards(b)) expect(c.question).not.toContain("睡着");
  expect(cards(b).length).toBeLessThanOrEqual(1);
  expect(og(b, "pr")?.health?.why).not.toBe("asleep");
});

// What an independent look found in the first version of the above: a blink of the link made the failure
// forgotten, so a computer that was really away was never said; and a task that asks was woken.
const step = async (b: Boot, ms: number, each = 1000) => {
  for (let t = 0; t < ms; t += each) {
    b.clock.advance(Math.min(each, ms - t));
    for (let i = 0; i < 6; i++) await tick();
  }
};
const open1 = (b: Boot) => cards(b).filter((c) => b.core.decisions.isPending(c.decisionId));
async function missed() {
  const s = { up: true, forceFail: undefined as boolean | undefined };
  const b = onWorker({ failing: () => s.forceFail ?? !s.up, online: () => s.up });
  await waitFor(b, "pr", 30);
  turnEnd(b, "pr");
  await flush();
  return { b, s };
}

test("a card stays through one blink of the link", async () => {
  const { b, s } = await missed();
  s.up = false;
  await step(b, 60 * MIN, MIN / 2);
  expect(open1(b)).toHaveLength(1);
  s.up = true; s.forceFail = true;
  await step(b, MIN, 10_000);
  s.up = false;
  await step(b, 3 * 60 * MIN, MIN);
  expect(open1(b)).toHaveLength(1);
});

test("a round at a fixed time is owed until it runs, whatever other turns do", async () => {
  const { b, s } = await missed();
  // daily at a time 1h from start (05:12Z -> 07:00Z)
  b.core.work.loops.startFile("pr", { at: { kind: "time", time: "07:00", zone: "world", tz: "UTC", every: "day" } as never, atWords: "daily 7" });
  await flush();
  for (const w of armed(b, "pr")) if (!w.at!.includes("T07:00")) b.core.work.waiters.cancel(w.waiterId, { by: "system", replacedBy: "x" });
  s.up = false;
  const at = Date.parse(armed(b, "pr").at(0)!.at!);
  await step(b, at - b.clock.now() + 3000, MIN);
  s.up = true; // back within 3 s, before the sweep a chat turn runs
  const n = b.woke.length;
  b.core.tasks.setState("pr", "working", "hot"); await flush();
  await waitFor(b, "pr", 600); turnEnd(b, "pr"); await flush();
  await step(b, 5 * 60 * MIN, MIN);
  expect(b.woke.length - n + cards(b).length).toBeGreaterThan(0);
});

test("a task that asks the person is not woken because its computer is back", async () => {
  const { b, s } = await missed();
  s.up = false; await step(b, 30 * MIN + 2000, MIN / 2);
  b.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d_q", taskId: "pr", question: "A or B?", goLabel: "A", defaultOption: "hold", reversible: true } as never });
  b.core.tasks.setState("pr", "needs_you", "parked"); await flush();
  s.up = true; await step(b, 2 * MIN, 10_000);
  expect(b.woke.length).toBe(0);
  expect(b.core.tasks.get("pr")!.attention).toBe("needs_you");
});

test("a wake that begins and then fails makes up for nothing", async () => {
  const { b } = await missed();
  const r = (b.core as any);
  r.setRunner({ send: async (id: string) => { r.tasks.setState(id, "working", "hot"); r.tasks.setState(id, "working", "warm"); throw new Error("session ended before it took the message"); }, interrupt: async () => {}, drop: async () => {} });
  await step(b, 3 * 60 * MIN, MIN);
  expect(cards(b).length).toBe(1);
});

test("a link that blinks makes a task hot and cold: that is no round made up for, and it is still said", async () => {
  const { b, s } = await missed();
  b.core.tasks.setState("pr", "working", "hot");
  await flush();
  s.up = false;
  b.core.tasks.setState("pr", "working", "offline");
  await flush();
  for (let i = 0; i < 120; i++) {
    if (i % 8 === 5) {
      b.core.tasks.setState("pr", b.core.tasks.get("pr")!.attention, "hot");
      await step(b, 10_000, 5000);
      b.core.tasks.setState("pr", b.core.tasks.get("pr")!.attention, "offline");
    }
    await step(b, MIN, MIN / 2);
  }
  expect(cards(b).length).toBeGreaterThan(0);
});

test("a wake already on its way to a computer that is back isn't sent a second time", async () => {
  const { b, s } = await missed();
  s.up = false;
  await step(b, 31 * MIN, MIN / 2);
  let sent = 0;
  b.core.setRunner({
    send: () => {
      if (!s.up) return Promise.reject(new Error("haswell is not connected"));
      sent++;
      return new Promise((ok) => b.clock.setTimeout(() => ok({ delivered: "prompted" }), 90_000));
    },
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  // Back 3 s before the ordinary retry fires, between two sweeps.
  await step(b, Date.parse(armed(b, "pr").find((w) => w.at)!.at!) - b.clock.now() - 3000, MIN / 2);
  s.up = true;
  await step(b, 80_000, 1000);
  expect(sent).toBe(1);
});

test("a wake that never answers is sent once, not every minute, and the round is still said to be late (D1229)", async () => {
  const { b, s } = await missed();
  s.up = false;
  await step(b, 30 * MIN + 2000, 30_000);
  let sent = 0;
  b.core.setRunner({ send: () => (sent++, new Promise(() => {})), interrupt: async () => {}, drop: async () => {} } as unknown as Runner);
  s.up = true;
  await step(b, 100 * MIN, 30_000);
  expect([sent, cards(b).length]).toEqual([1, 1]);
}, 30_000);

test("a round missed on a task they then stopped isn't caught up because its computer is back (D1229)", async () => {
  const { b, s } = await missed();
  s.up = false;
  await step(b, 31 * MIN, 5000);
  const stands = (on: boolean) => b.core.log.append({ stream: "task:pr", origin: "system", kind: "task_event", body: { taskId: "pr", role: "system", from: "runner", raw: { stands: on } } } as never);
  stands(true);
  const n = armed(b, "pr").length;
  s.up = true;
  await step(b, 60_000, 1000);
  expect([b.woke.length, armed(b, "pr").length <= n]).toEqual([0, true]);
}, 30_000);

// D1253: two checks for a program that had failed kept a task's rounds from coming for ten hours.
/** On its rhythm, then resting on a check of its own at the end of a round. `ex.saw`: what each look sees. */
async function onACheck(b: Boot, taskId = "swj3zc4w", brief = BRIEF) {
  open(b, taskId, brief);
  await waitFor(b, taskId);
  await flush();
  turnEnd(b, taskId);
  await go(b, 46);
  const c = b.core.work.waiters.arm({ reason: "构建结束", taskId, check: { argv: ["cat", "/tmp/build.output"], succeedWhen: { contains: "server=" } }, everyMs: 3 * MIN, setBy: "task" });
  await round(b, taskId, { rearm: false });
  return c.waiterId;
}
const go = async (b: Boot, minutes: number) => {
  for (let left = minutes; left > 0; left -= 5) {
    await b.clock.advance(Math.min(left, 5) * MIN);
    for (let i = 0; i < 4; i++) await tick();
  }
};
const looks = (ex: { saw: string }) => ({ work: { exec: async () => ({ exitCode: 0, stdout: ex.saw }) } });
const stillThere = (b: Boot, id: string, taskId = "swj3zc4w") => armed(b, taskId).some((w) => w.waiterId === id);

test("a check stands for the next round; one that has seen the same for three hours gets one round that names it, and goes on", async () => {
  const ex = { saw: "[exited with code 144]" };
  const b = boot({ core: looks(ex) });
  const id = await onACheck(b);
  await go(b, 175);
  expect(b.woke.length).toBe(1);
  await go(b, 15);
  expect(b.woke.length).toBe(2);
  const said = b.woke[1]!.text;
  expect(said).toContain(`- 构建结束（${id}）：3 小时里看到的都一样，最后一次是「[exited with code 144]」`);
  expect(wakeOf(said)).toMatchObject({ timer: true });
  expect(stillThere(b, id)).toBe(true);
  // It leaves it: counted again from this round, however long the check has seen the same.
  await round(b, "swj3zc4w", { rearm: false });
  await go(b, 170);
  expect(b.woke.length).toBe(2);
  await go(b, 15);
  expect(b.woke.length).toBe(3);
  await round(b, "swj3zc4w", { rearm: false });
  // And when it does come true, that wakes it.
  ex.saw = "server=101";
  await go(b, 4);
  expect(b.woke.length).toBe(4);
  expect(b.woke[3]!.text).toStartWith("等到了：「构建结束」");
});

test("a check that sees something new now and then stands for its rounds all night", async () => {
  const ex = { saw: "0 of 9" };
  const b = boot({ core: looks(ex) });
  await onACheck(b);
  for (let i = 1; i <= 6; i++) (ex.saw = `${i} of 9`), await go(b, 120);
  expect(b.woke.length).toBe(1);
});

test("the task ends the check its round named: its rhythm comes back, and another task's wait isn't its to end", async () => {
  const b = boot({ core: looks({ saw: "no" }) });
  const id = await onACheck(b);
  await go(b, 190);
  expect(b.woke.length).toBe(2);
  const end = (taskId: string) => b.core.mcp.call({ role: "task", taskId } as never, "wait_cancel", { waiterId: id });
  open(b, "tother01");
  expect(await end("tother01")).toMatchObject({ ok: false });
  expect(await end("swj3zc4w")).toEqual({ ok: true, note: expect.stringContaining("构建结束") });
  await round(b, "swj3zc4w", { rearm: false });
  await go(b, 1);
  expect(armed(b, "swj3zc4w").map((w) => !!w.at)).toEqual([true]); // a timer, never that look again
  await go(b, 50);
  expect(b.woke.length).toBe(3);
});

test("a check the task ended stays ended after a restart, with rounds on its rhythm since", async () => {
  const first = boot({ core: looks({ saw: "no" }) });
  const id = await onACheck(first);
  await first.core.mcp.call({ role: "task", taskId: "swj3zc4w" } as never, "wait_cancel", { waiterId: id });
  await go(first, 1);
  await go(first, 50);
  expect(first.woke.length).toBe(2); // a round on its timer
  first.core.tasks.setState("swj3zc4w", "working", "hot");
  await first.core.stop();
  const b = boot({ dir: first.dir, clock: new FakeClock(first.clock.now()), core: looks({ saw: "no" }) });
  await round(b, "swj3zc4w", { rearm: false });
  await go(b, 1);
  expect(armed(b, "swj3zc4w").map((w) => !!w.at)).toEqual([true]);
  await go(b, 50);
  expect(b.woke.length).toBe(1);
});

test("a task ends only a wait it set itself, and hears why not", async () => {
  const b = boot({ core: looks({ saw: "no" }) });
  open(b);
  const w = b.core.work.waiters;
  const taskId = "swj3zc4w";
  const at = new Date(START + 60 * MIN).toISOString();
  const end = (waiterId: string) => b.core.mcp.call({ role: "task", taskId } as never, "wait_cancel", { waiterId }) as Promise<{ ok: boolean; error?: string }>;
  const check = { argv: ["cat", "x"], succeedWhen: { contains: "y" } };
  const theirs = (await b.core.mcp.call({ role: "partner" } as never, "wait_for", { reason: "等构建结束", taskId, check })) as { waiterId: string };
  const refused: [string, string][] = [
    [w.arm({ reason: "Codex", taskId, at, wakes: "task", limit: { harness: "codex" } as never, setBy: "task" }).waiterId, "usage limit"],
    [w.arm({ reason: "等回答", taskId, at, decisionId: "d_1", setBy: "task" }).waiterId, "question"],
    [theirs.waiterId, "didn't set"],
    ["w_nothing", "No wait"],
  ];
  for (const [id, why] of refused) {
    const r = await end(id);
    expect(r.ok).toBe(false);
    expect(r.error).toContain(why);
    expect(r.error).toContain("Nothing was ended.");
  }
  expect(armed(b, taskId).length).toBe(3);
  const own = (await b.core.mcp.call({ role: "task", taskId } as never, "wait_for", { reason: "等检查跑完", check: { ...check, argv: ["cat", "z"] } })) as { waiterId: string };
  expect(await end(own.waiterId)).toMatchObject({ ok: true });
  expect(armed(b, taskId).length).toBe(3);
});

test("while it asks the person no round comes about its check", async () => {
  const b = boot({ core: looks({ saw: "no" }) });
  await onACheck(b);
  await onACheck(b, "tcard001");
  const n = b.woke.length;
  b.core.tasks.setState("swj3zc4w", "needs_you", "warm");
  b.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d_ask1", taskId: "tcard001", question: "A or B?", goLabel: "Go", defaultOption: "hold", reversible: true } as never });
  await go(b, 200);
  expect(b.core.tasks.pendingDecisions("tcard001").length).toBe(1);
  expect(b.woke.length).toBe(n);
  for (const id of ["swj3zc4w", "tcard001"]) expect(armed(b, id).filter((w) => w.at)).toEqual([]); // nor is one waiting for their answer
});

test("the same check set again in place of the first is still its promise: after a round it comes back", async () => {
  const b = boot({ core: looks({ saw: "no" }) });
  open(b);
  await waitFor(b, "swj3zc4w");
  await flush();
  const set = () => b.core.mcp.call({ role: "task", taskId: "swj3zc4w" } as never, "wait_for", { reason: "构建结束", check: { argv: ["cat", "/tmp/build.output"], succeedWhen: { contains: "server=" } } });
  await set();
  await set();
  turnEnd(b, "swj3zc4w");
  await flush();
  expect(armed(b, "swj3zc4w").filter((w) => w.check).length).toBe(1);
  b.core.work.loops.runNow("swj3zc4w");
  await go(b, 1);
  await round(b, "swj3zc4w", { rearm: false });
  await go(b, 1);
  expect(armed(b, "swj3zc4w").filter((w) => w.check).length).toBe(1);
});

test("a look whose computer is away has seen nothing: that is not the same answer for long", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const clock = new FakeClock(START);
  const log = openLog({ path: join(t.dir, "x.db"), persona: "default", clock });
  let away = true;
  const w = createWaiters({ log, clock, check: async () => (away ? { ok: false, met: false, away: true, summary: "studio is not connected" } : { ok: true, met: false, summary: "no" }) });
  stops.push(() => w.stop());
  const { waiterId } = w.arm({ reason: "构建结束", taskId: "t1", check: { argv: ["cat", "x"], succeedWhen: { contains: "y" } }, everyMs: 3 * MIN });
  const hours = async (n: number) => {
    for (let i = 0; i < n * 4; i++) await clock.advance(15 * MIN), await tick();
  };
  await hours(4);
  expect(w.views().find((v) => v.waiterId === waiterId)?.state).toBe("armed");
  expect(w.stuck("t1", 180 * MIN)).toEqual([]);
  away = false;
  await hours(4);
  expect(w.stuck("t1", 180 * MIN).map((x) => x.id)).toEqual([waiterId]);
});

test("a task they stopped gets no round about its check", async () => {
  const b = boot({ core: looks({ saw: "no" }), door: "stop" });
  await onACheck(b);
  const armedIn = () => b.core.log.read({ stream: "channel", kinds: ["waiter"], limit: 500 }).length;
  const n = armedIn();
  await go(b, 200);
  expect(armedIn()).toBe(n);
});

test("a round about a check that can't start is tried again, and the check goes on beside it", async () => {
  let asleep = false;
  const ex = { saw: "no" };
  const b = boot({ sendFails: () => (asleep ? "studio is asleep" : undefined), core: looks(ex) });
  const id = await onACheck(b);
  asleep = true;
  await go(b, 200);
  expect(b.woke.length).toBe(1);
  expect(stillThere(b, id)).toBe(true);
  asleep = false;
  await go(b, 11);
  expect(b.woke.length).toBe(2);
  await round(b, "swj3zc4w", { rearm: false });
  ex.saw = "server=1";
  await go(b, 4);
  expect(b.woke.length).toBe(3);
});

test("Run now beside a check: what it waits for still wakes it", async () => {
  const ex = { saw: "no" };
  const b = boot({ core: looks(ex) });
  await onACheck(b);
  b.core.work.loops.runNow("swj3zc4w");
  await go(b, 1);
  expect(b.woke.length).toBe(2);
  await round(b, "swj3zc4w", { rearm: false });
  await go(b, 5);
  ex.saw = "server=1";
  await go(b, 4);
  expect(b.woke.length).toBe(3);
});

test("a home that was away for a night: the rounds about their checks come one after another", async () => {
  const ex = { saw: "no" };
  const first = boot({ core: looks(ex) });
  const ids = ["tstuck01", "tstuck02", "tstuck03", "tstuck04"];
  for (const id of ids) await onACheck(first, id);
  await go(first, 5);
  const { dir, clock } = first;
  await first.core.stop();
  clock.now = ((from) => () => from() + 600 * MIN)(clock.now.bind(clock));
  const b = boot({ dir, clock: new FakeClock(clock.now()), core: looks(ex) });
  for (let i = 1; i <= 5; i++) {
    const n = b.woke.length;
    await go(b, 1);
    expect(b.woke.length - n).toBeLessThanOrEqual(1);
  }
  await go(b, 1);
  expect(new Set(b.woke.map((w) => w.taskId)).size).toBe(4);
});

test("a rhythm the person set, and a schedule from a file, are left as they are beside such a check", async () => {
  const ex = { saw: "no" };
  const b = boot({ core: looks(ex) });
  await onACheck(b);
  await onACheck(b, "tuser001");
  const n = b.woke.length;
  const own = b.core.work.loops.get("tuser001")!;
  b.core.log.append({ stream: "task:tuser001", origin: "system", kind: "task_loop", body: { ...own, rhythmBy: "user" } });
  Object.assign(own, { rhythmBy: "user" });
  Object.assign(b.core.work.loops.get("swj3zc4w")!, { at: { kind: "time", every: "day", time: "09:00", zone: "fixed", tz: "UTC" } });
  await go(b, 400);
  expect(b.woke.length).toBe(n);
});
