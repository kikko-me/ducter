// D661 (private research, 2026-11-27 §3.3): the snapshot carries the one state. A home's OnHand has `truth`,
// its counts are the truth's, each card carries its derived state, and a gist from the cheap model
// lands on the card (one line per report).
import { afterEach, describe, expect, test } from "bun:test";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(extra: Partial<Parameters<typeof startCore>[0]> = {}): Core {
  const t = tempDir();
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, ...extra });
  stops.push(t.cleanup, () => core.stop());
  return core;
}

describe("D661: the snapshot ships the one truth", () => {
  test("the counts are the truth's and every card carries its state", () => {
    const core = boot();
    const log = core.log;
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "核对数据迁移设计", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "needs_you", residency: "warm", waitsFor: "先核对订单表，还是先核对用户表？" } });
    log.append({ stream: "task:t2", origin: "partner", kind: "task_open", body: { taskId: "t2", title: "Fix the login test", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t2", origin: "system", kind: "task_state", body: { taskId: "t2", attention: "working", residency: "hot" } });
    const oh = core.tasks.onHand();
    expect(oh.truth).toBeTruthy();
    expect(oh.counts).toEqual({ needs_you: 1, working: 1, waiting: 0, done_today: 0 });
    expect(oh.truth!.needsYou.map((x) => x.taskId)).toEqual(["t1"]);
    expect(oh.truth!.needsYou[0]!.needs).toBe("question");
    expect(oh.truth!.needsYou[0]!.waitsFor).toContain("先核对订单表");
    expect(oh.tasks.find((c) => c.taskId === "t1")?.truth).toMatchObject({ state: "needs_you", needs: "question" });
    expect(oh.tasks.find((c) => c.taskId === "t2")?.truth?.state).toBe("working");
  });

  test("a partner's word that it resumed is not a delivery: the task stays needs_you", () => {
    const core = boot();
    const log = core.log;
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "核对数据迁移设计", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "needs_you", residency: "warm", waitsFor: "先核对订单表，还是先核对用户表？" } });
    // The false claim: a partner's own line on the task's stream, with no answer delivered.
    log.append({ stream: "task:t1", origin: "partner", kind: "task_event", body: { taskId: "t1", role: "system", from: "partner", text: "任务已经恢复。" } });
    const oh = core.tasks.onHand();
    expect(oh.truth!.needsYou.map((x) => x.taskId)).toEqual(["t1"]);
    expect(oh.tasks[0]!.truth?.state).toBe("needs_you");
    expect(oh.tasks[0]!.truth?.waitsFor).toContain("先核对订单表");
  });

  test("a report's one line lands on the card, and the newest report's line wins", async () => {
    let n = 0;
    const core = boot({ gists: { ask: async () => ({ line: `第 ${++n} 行` }) } });
    const log = core.log;
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "修一下登录页", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "working", residency: "hot" } });
    log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "progress", summary: "Fixed the flaky login test.", questions: [], evidence: [] } });
    // The gist is asked off the stream; give it a tick.
    for (let i = 0; i < 50 && !core.tasks.onHand().tasks.find((c) => c.taskId === "t1")?.gist; i++) await Bun.sleep(20);
    const oh = core.tasks.onHand();
    expect(oh.tasks.find((c) => c.taskId === "t1")?.gist?.text).toBe("第 1 行");
  });

  test("issue #293: the snapshot's 24 h rule is unchanged, and an ended card is off every truth list", () => {
    const clock = new FakeClock(Date.parse("2026-11-27T15:18:00Z"));
    const core = boot({ clock });
    const log = core.log;
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "核对数据迁移设计", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "blocked", residency: "parked" } });
    log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "blocked", summary: "等 CI。", questions: [], evidence: [] } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "dropped", residency: "parked" } });
    let oh = core.tasks.onHand();
    // The server still sends the card for 24 h (registry's rule, untouched)...
    expect(oh.tasks.map((c) => c.taskId)).toContain("t1");
    expect(oh.tasks.find((c) => c.taskId === "t1")?.truth?.state).toBe("ended");
    // ...but the one truth puts it in no list and no count.
    expect(oh.truth!.needsYou).toEqual([]);
    expect(oh.truth!.working).toEqual([]);
    expect(oh.truth!.waiting).toEqual([]);
    expect(oh.truth!.stopped).toEqual([]);
    expect(oh.truth!.done).toEqual([]);
    expect(oh.truth!.failed).toEqual([]);
    expect(oh.counts).toEqual({ needs_you: 0, working: 0, waiting: 0, done_today: 0 });
    // A day later the server's own old rule leaves it out.
    clock.advance(25 * 3600_000);
    oh = core.tasks.onHand();
    expect(oh.tasks.map((c) => c.taskId)).not.toContain("t1");
  });

  test("resolving a needs_input decision clears needsYou, stale gist, and late gists while preserving reportAnswered across retitle until a fresh ask arrives", async () => {
    let releaseGist!: () => void;
    const lateGist = new Promise<void>((r) => (releaseGist = r));
    let gistCalls = 0;
    const core = boot({
      gists: {
        ask: async () => {
          gistCalls++;
          if (gistCalls === 1) return { line: "Waiting for confirmation to push." };
          await lateGist;
          return { line: "Late stale gist for answered report." };
        },
      },
    });
    const log = core.log;
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Fix scroll bug", brief: "", place: { kind: "none" }, harness: "codex" } });
    log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "working", residency: "hot" } });
    log.append({
      stream: "task:t1",
      origin: "task",
      kind: "report",
      body: { taskId: "t1", state: "needs_input", summary: "Ready to push.", questions: [{ id: "push", text: "Confirm force push?", blocking: true, default: "Push", reversible: false }], evidence: [] },
    });
    for (let i = 0; i < 50 && (core.decisions.openIds().length === 0 || !core.tasks.onHand().tasks.find((c) => c.taskId === "t1")?.gist); i++) await Bun.sleep(10);
    let oh = core.tasks.onHand();
    expect(oh.counts).toMatchObject({ needs_you: 1, working: 0 });
    expect(oh.truth!.needsYou[0]!.waitsFor).toContain("Confirm force push?");

    const [decisionId] = core.decisions.openIds();
    core.decisions.decide(decisionId!, "go");
    core.tasks.setState("t1", "working", "hot");
    oh = core.tasks.onHand();
    expect(oh.counts).toMatchObject({ needs_you: 0, working: 1 });
    expect(oh.truth!.needsYou).toEqual([]);
    const answeredCard = oh.tasks.find((c) => c.taskId === "t1")!;
    expect(answeredCard.truth?.state).toBe("working");
    expect(answeredCard.reportAnswered).toBe(true);
    expect(answeredCard.gist).toBeUndefined();

    // Retitling via task_open keeps reportAnswered so stale lastReport never resurfaces.
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Fix scroll bug (renamed)", brief: "", place: { kind: "none" }, harness: "codex" } });
    oh = core.tasks.onHand();
    expect(oh.tasks.find((c) => c.taskId === "t1")?.reportAnswered).toBe(true);
    expect(oh.counts).toMatchObject({ needs_you: 0, working: 1 });

    // A late task_gist arriving for the already-answered report does not bring back stale words.
    const reportSeq = log.read({ stream: "task:t1", kinds: ["report"] }).at(-1)!.seq;
    log.append({ stream: "task:t1", origin: "system", kind: "task_gist", body: { taskId: "t1", reportSeq, text: "Still waiting for confirmation." } });
    expect(core.tasks.get("t1")?.gist).toBeUndefined();

    // A subsequent needs_input report clears reportAnswered and surfaces the new ask.
    log.append({
      stream: "task:t1",
      origin: "task",
      kind: "report",
      body: { taskId: "t1", state: "needs_input", summary: "Need branch name.", questions: [{ id: "q2", text: "Which remote branch?", blocking: true, default: "main", reversible: true }], evidence: [] },
    });
    releaseGist();
    await Bun.sleep(30);
    oh = core.tasks.onHand();
    expect(oh.counts).toMatchObject({ needs_you: 1, working: 0 });
    expect(oh.tasks.find((c) => c.taskId === "t1")?.reportAnswered).toBeUndefined();
    expect(oh.truth!.needsYou[0]!.waitsFor).toContain("Which remote branch?");
  });
});
