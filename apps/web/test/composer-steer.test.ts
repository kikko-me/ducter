// D677 (research/249): an opened task's composer shows how it is steered. The chip names the agent,
// model and effort even before the agent's live list came; the box names the agent in its words'
// place; quiet caps say / and ⌘L; the context ring warms at 70% and offers 压缩 / Compact where a
// /compact reaches the agent, else 快满了 / Almost full and a new task that carries on.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { LogEvent, TaskCard } from "@ducter/protocol";
import { COMPACTS, compactReaches, contextMeter } from "@ducter/protocol";
import { strings } from "../src/i18n.ts";

const card = (over: Partial<TaskCard> = {}): TaskCard =>
  ({ taskId: "t1", persona: "p", title: "Ship it", project: "", place: { kind: "repo", device: "local", repoPath: "/r" }, harness: "claude-code", attention: "needs_you", residency: "hot", openedAt: "2026-11-18T10:00:00Z", updatedAt: "2026-11-18T10:00:00Z", ...over }) as TaskCard;

async function setup(c: TaskCard, lang: "zh" | "en" = "zh") {
  const { A } = await import("../src/app.ts");
  const sent: any[] = [];
  A.send = ((f: object) => void sent.push(f)) as typeof A.send;
  A.L = strings(lang);
  A.newTaskOptions = undefined;
  A.S.apply({ t: "on_hand", onHand: { tasks: [c], counts: { needs_you: 1, working: 0, waiting: 0, done_today: 0 }, waiters: [] } });
  return { A, sent, task: () => A.S.tasks.get(c.taskId)! };
}

const ev = (seq: number, tokens: number): LogEvent => ({ seq, ts: "2026-11-16T10:00:00.000Z", persona: "p", stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "system", raw: { kind: "context", contextTokens: tokens, contextWindow: 200_000, compactAt: 190_000 } } });

describe("the composer shows how it is steered (D677)", () => {
  test("the placeholder names the agent, in both languages", () => {
    expect(strings("zh").t("composer.task.agent", "Claude Code")).toBe("跟 Claude Code 说…");
    expect(strings("en").t("composer.task.agent", "Claude Code")).toBe("Tell Claude Code…");
    const views = readFileSync(new URL("../src/views.tsx", import.meta.url), "utf8");
    // issue #343: an ACP plugin agent is named by its plugin's own name on the card.
    expect(views).toContain('task?.card?.harnessName ?? harnessName(agent)');
    expect(views).toContain('t("composer.task.agent", agentShown)');
  });

  test("the chip is there before the live list: the agent, its model, its effort", async () => {
    const { tune, ...s } = { ...(await setup(card({ model: "opus", effort: "high" }))), tune: await import("../src/composer-tune.tsx") };
    expect(tune.composerTune(s.task())).toBeUndefined();
    // The model's display name follows the model catalog where the test runs ("Opus" or "Opus 5.5"): the chip names it, whichever.
    const still = tune.tuneStill(s.task())!;
    expect({ agent: still.agent, effort: still.effort }).toEqual({ agent: "Claude Code", effort: "高" });
    expect(still.model).toMatch(/^Opus\b/);
    const bare = await setup(card({ harness: "codex" }), "en");
    expect(tune.tuneStill(bare.task())).toEqual({ agent: "Codex", model: "Default", effort: "" });
    const gone = await setup(card({ attention: "dropped" }));
    expect(tune.tuneStill(gone.task())).toBeUndefined();
  });

  test("the caps: / and ⌘L while empty; ⌘L is a key in Keyboard and focuses the box", async () => {
    const { A } = await setup(card());
    const { ComposerHints } = await import("../src/composer.tsx");
    const v = ComposerHints({ value: "" }) as any;
    expect(v.props.class).toBe("cmp-hints");
    expect(ComposerHints({ value: "fix it" })).toBeNull();
    expect(A.L.t("composer.hint.slash")).toBe("能做的");
    const { KEYMAP } = await import("../src/keymap.tsx");
    expect(KEYMAP.flatMap(([, rows]) => rows).some(([w, k]) => w === "keys.compose" && k === "⌘L")).toBe(true);
    for (const l of ["zh", "en"] as const) for (const k of ["composer.hint.slash", "composer.hint.focus", "keys.compose", "ctx.warm.compact", "ctx.full", "ctx.fresh", "ctx.fresh.what"]) expect(strings(l).t(k, "x")).not.toBe(k);
  });

  test("the ring warms at 70%, not before, and only while the task can go on", async () => {
    const { warmOf, WARM_AT } = await import("../src/context-meter.tsx");
    expect(WARM_AT).toBe(70);
    const s = await setup(card());
    expect(warmOf(s.task(), contextMeter([ev(1, 138_000)]))).toBe(false); // 69%
    expect(warmOf(s.task(), contextMeter([ev(1, 140_000)]))).toBe(true); // 70%
    const done = await setup(card({ attention: "done" }));
    expect(warmOf(done.task(), contextMeter([ev(1, 160_000)]))).toBe(false);
  });

  test("压缩 where /compact reaches the agent; else a new task that carries this one's findings", async () => {
    expect(compactReaches("claude-code")).toBe(true);
    expect(compactReaches("codex")).toBe(true);
    expect(compactReaches("antigravity")).toBe(false);
    const { compactTask, carryOn } = await import("../src/context-meter.tsx");
    const s = await setup(card());
    compactTask(s.task());
    expect(s.sent.at(-1)).toMatchObject({ t: "task_send", taskId: "t1", text: "/compact" });
    const g = await setup(card({ harness: "antigravity" }));
    carryOn(g.task());
    expect(g.A.nt.from).toEqual({ taskId: "t1", title: "Ship it" });
  });

  test("the Mac reaches the same agents with /compact", () => {
    const go = readFileSync(new URL("../../desktop/internal/protocol/protocol.go", import.meta.url), "utf8");
    const m = /var CompactReaches = map\[string\]bool\{([^}]*)\}/.exec(go);
    expect(m).toBeTruthy();
    const ids = [...m![1]!.matchAll(/"([\w-]+)": true/g)].map((x) => x[1]).sort();
    expect(ids).toEqual([...COMPACTS].sort());
  });
});

// D1229: a task that rests on its own wait can be stopped like one at work: the composer's square, and Pause on several.
test("Pause is there for a task that waits, and not for one left stopped", async () => {
  const { waitStands } = await import("../src/work.tsx");
  const { bulkCounts } = await import("../src/onhand-list.tsx");
  const rest = (c: TaskCard, waiters: object[]) => setup(c).then((s) => (s.A.S.apply({ t: "on_hand", onHand: { tasks: [c], counts: { needs_you: 0, working: 0, waiting: 1, done_today: 0 }, waiters } } as never), s.task()));
  const w = { waiterId: "w1", taskId: "t1", reason: "CI is green", state: "armed", kind: "check", at: "2026-12-29T10:00:00.000Z" };
  const waiting = await rest(card({ attention: "blocked" }), [w]);
  expect([waitStands(waiting), bulkCounts([waiting]).pause, bulkCounts([waiting]).skippedPause]).toEqual([true, 1, 0]);
  const stopped = await rest(card({ attention: "blocked", left: true }), []);
  expect([waitStands(stopped), bulkCounts([stopped]).pause]).toEqual([false, 0]);
  // A reminder about it that wakes the person isn't what it rests on: the page keeps Continue. Its own wait, set later, is.
  const reminder = { waiterId: "w2", taskId: "t1", reason: "ask Kay", state: "armed", at: "2026-12-29T09:00:00.000Z" };
  const left = card({ attention: "blocked", left: true, truth: { state: "stopped", left: true, held: {} } } as never);
  expect(waitStands(await rest(left, [reminder]))).toBe(false);
  expect(waitStands(await rest(left, [reminder, { ...reminder, waiterId: "w3", wakes: "task" }]))).toBe(true);
  expect(waitStands(await rest(card({ attention: "blocked" }), [reminder]))).toBe(true);
  const views = readFileSync(new URL("../src/views.tsx", import.meta.url), "utf8");
  expect(views).toContain("{(busy || waits) && (");
});

// D1229: after a Stop the page keeps what it waited for, from the card alone, and Continue there is its row's own button.
test("a stopped task's page says what it waited for, and why nothing comes", async () => {
  const { heldFor, heldStands, heldWhy } = await import("../src/work.tsx");
  const soon = new Date(Date.now() + 3_600_000).toISOString(), gone = new Date(Date.now() - 3_600_000).toISOString();
  for (const lang of ["zh", "en"] as const)
    for (const [held, why] of [
      [{ name: "PR #1592's CI passes", kind: "look", until: soon }, "held.look"],
      [{ name: "PR #1592's CI passes", kind: "look", until: gone }, "held.passed.until"],
      [{ name: "the event ends", kind: "time", at: soon }, "held.time"],
      [{ name: "the event ends", kind: "time", at: gone }, "held.passed"],
      [{ name: "new feedback", kind: "rounds" }, "held.rounds"],
      [{}, "held.rest"],
      [{ name: "PR #1592's CI passes", kind: "look", until: gone, away: "MacBook Pro" }, "held.away"],
    ] as const) {
      const s = await setup(card({ attention: "blocked", left: true, truth: { state: "stopped", left: true, held } } as never), lang);
      const x = s.task();
      expect(heldStands(x)).toBe(true);
      expect(heldFor(x).toLowerCase().includes("name" in held ? held.name.toLowerCase() : "")).toBe(true);
      if (why === "held.rounds") expect(heldFor(x)).toBe("New feedback"); // what a round does: nothing waits for it
      expect(heldWhy(x)).toContain(s.A.L.t(why, "|").split("|").find(Boolean)!);
      const none = await setup(card({ attention: "blocked", truth: { state: "waiting", wait: { name: "CI" } } } as never), lang);
      expect([heldStands(none.task()), heldFor(none.task())]).toEqual([false, ""]);
    }
});

// D1229: finished or asking, it keeps its own state and title; one block says the Stop stands and what came in.
test("a Stop on finished or asking work, and on an Auto's round, says what comes next", async () => {
  const { heldFor, heldStands, heldRound, heldSays } = await import("../src/work.tsx");
  const { againTurn, relayWaits } = await import("../src/task-result.tsx");
  const next = new Date(Date.now() + 26 * 3_600_000).toISOString();
  const auto = { id: "r1", name: "Mem upkeep" };
  for (const lang of ["zh", "en"] as const)
    for (const [attention, state, held, why, pause] of [
      ["done", "done", { stop: 41, came: 3, name: "CI" }, "held.over", false],
      ["failed", "failed", { stop: 41, came: 1 }, "held.over", false],
      ["needs_you", "needs_you", { stop: 41 }, "held.asks", false],
      ["blocked", "stopped", { stop: 41, round: { ...auto, goal: true } }, "held.goal", false],
      ["blocked", "stopped", { stop: 41, round: { ...auto, next } }, "held.round.day", true],
      ["blocked", "stopped", { stop: 41, round: auto }, "held.round", true],
    ] as const) {
      const s = await setup(card({ attention, truth: { state, held, ...(attention === "blocked" ? { left: true } : {}) } } as never), lang);
      const x = s.task(), t = s.A.L.t.bind(s.A.L), came = "came" in held ? held.came : 0;
      expect(heldStands(x)).toBe(attention === "blocked");
      expect(heldFor(x)).toBe("");
      const first = t(why, "|", "|").split("|")[0]!;
      const [says, more] = heldSays(x);
      expect(says!.startsWith(first)).toBe(true);
      expect(more).toBe(came ? (came === 1 ? t("held.came.one") : t("held.came", came)) : undefined);
      expect(!!heldRound(x)).toBe(pause);
      // What waits for it is never said as told.
      expect([relayWaits(x, 40), relayWaits(x, 42)]).toEqual([false, true]);
      // Nor as a look that found nothing new: two came before the Stop and were heard, two wait.
      const e = (seq: number, kind: string, body: object) => ({ seq, ts: `2026-12-29T10:00:${seq}.000Z`, persona: "default", stream: "task:t1", origin: "system", kind, body: { taskId: "t1", ...body } });
      const told = (seq: number) => e(seq, "task_event", { role: "user", from: "partner", text: "news" });
      x.events = [e(10, "task_open", { brief: "b", title: "T", harness: "codex" }), e(11, "report", { state: "done", summary: "Done.", questions: [], evidence: [] }), told(12), told(13), told(42), told(43)] as never;
      expect([12, 13, 42, 43].map((q) => againTurn(x, q)?.n)).toEqual([2, 2, 2, 2]);
      expect([13, 42, 43].map((q) => [againTurn(x, q)!.waits, againTurn(x, q)!.first])).toEqual([[undefined, false], [true, true], [true, false]]); // those that wait are one row, with their count
      x.events = [...x.events.slice(0, -1), e(43, "task_event", { role: "assistant", text: "Mine." }), told(44)] as never;
      expect([42, 44].map((q) => againTurn(x, q))).toEqual([undefined, undefined]); // not neighbours
      s.A.continueTask(`k-${lang}-${why}-${attention}`, "t1", t("onhand.quiet.go"));
      expect(s.sent.at(-1)).toMatchObject({ t: "past_continue", tap: true, stop: 41 });
    }
});

test("a task between rounds says what a round does; a wait keeps its waiting words", async () => {
  const { waitSaid } = await import("../src/work.tsx");
  await setup(card({ attention: "blocked" }), "en");
  expect([waitSaid({ reason: "look at new feedback", round: true }), waitSaid({ reason: "CI is green" })]).toEqual(["Look at new feedback", "Waiting until CI is green"]);
  await setup(card({ attention: "blocked" }), "zh");
  expect([waitSaid({ reason: "看一遍新的反馈", round: true }), waitSaid({ reason: "场地确认" })]).toEqual(["看一遍新的反馈", "等场地确认"]);
});

test("Continue as it stands goes as a tap; other words are said to the task", async () => {
  const { A, sent } = await setup(card({ attention: "blocked" }), "en");
  A.continueTask("k1", "t1", "Continue");
  A.continueTask("k2", "t1", "CI for PR 12 has finished; go on");
  expect(sent.map((f) => [f.t, f.tap, f.words])).toEqual([["past_continue", true, "Continue"], ["past_continue", undefined, "CI for PR 12 has finished; go on"]]);
});

describe("a finished task they stopped has one row of actions (D1229)", () => {
  /** The labels a row draws, in order; go and rest are the strings given. */
  const labels = (n: any): string[] => {
    if (n == null || typeof n === "boolean") return [];
    if (Array.isArray(n)) return n.flatMap(labels);
    if (typeof n === "string") return [n];
    if (typeof n.type === "function" && n.type.name === "MergePrBtn") return labels(n.type(n.props));
    return n.props?.label ? [`${n.props.label}${n.props.size ? "/" + n.props.size : ""}`] : labels(n.props?.children);
  };
  test("Continue first, the result's steps, then the quiet rest, all one size", async () => {
    const { ResultActions } = await import("../src/views.tsx");
    const place = { kind: "repo", device: "local", repoPath: "/r", branch: "ducter/x", baseBranch: "main" };
    const x = await setup(card({ attention: "done", place, lastReport: { taskId: "t1", state: "done", summary: "s", questions: [], evidence: [], branch: { commits: 2 } } } as never), "en");
    const row = (over: object) => labels(ResultActions({ task: x.task(), ...over }));
    expect(row({})).toEqual(["Open draft PR", "Merge into main"]);
    expect(row({ go: "Continue", rest: "Pause" })).toEqual(["Continue", "Open draft PR/sm", "Merge into main/sm", "Pause"]);
    const none = await setup(card({ attention: "done", place: { kind: "none" } } as never), "en");
    expect(labels(ResultActions({ task: none.task(), go: "Continue", rest: "Pause" }))).toEqual(["Continue", "Pause"]);
    expect(ResultActions({ task: none.task() })).toBeNull();
  });
});
