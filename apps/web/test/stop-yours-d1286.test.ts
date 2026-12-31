// D1286: a stop needs the person only when the home says there is something in it to answer or do. Any other is
// said as stopped, stands with what waits, and lends its colour, its count and its tag to nothing.
import { expect, test } from "bun:test";
import { strings } from "../src/i18n.ts";

const at = new Date(Date.now() - 3 * 3_600_000).toISOString();
const card = (id: string, truth: object, summary: string, state = "progress") => ({
  taskId: id, persona: "default", title: `Task ${id}`, project: "", place: { kind: "none" as const }, harness: "claude-code", attention: "blocked", residency: "parked", openedAt: at, updatedAt: at,
  lastReport: { taskId: id, state, summary, questions: [], evidence: [] }, truth: { since: at, ...truth },
});

for (const lang of ["zh", "en"] as const)
  test(`a stop that asks nothing is only stopped; one with a step of theirs needs them (${lang})`, async () => {
    const { A } = await import("../src/app.ts");
    const o = await import("../src/onhand.tsx");
    const { rowSays, signOf } = await import("../src/row-says.ts");
    const { Store } = await import("../src/store.ts");
    const had = [A.S, A.L, A.send] as const;
    try {
      A.S = new Store();
      A.L = strings(lang);
      A.send = () => {};
      A.S.welcomed = true;
      const step = lang === "zh" ? "同意合并 #42" : "Say yes to merging #42";
      const tasks = [card("quiet", { state: "stopped" }, lang === "zh" ? "看到 #41 合并了。" : "Saw that #41 merged."), card("yours", { state: "needs_you", needs: "stopped", waitsFor: step }, "x", "blocked")];
      const truth = { needsYou: [{ ...tasks[1]!.truth, taskId: "yours" }], working: [], waiting: [], stopped: [{ ...tasks[0]!.truth, taskId: "quiet" }], done: [], failed: [], asOf: 1, at };
      A.receive({ t: "on_hand", onHand: { tasks, counts: { needs_you: 1, working: 0, waiting: 0, done_today: 0 }, waiters: [], truth } } as any);
      const [quiet, yours] = [A.S.tasks.get("quiet")!, A.S.tasks.get("yours")!];
      expect([o.stoppedWait(quiet), o.stopIsYours(quiet), o.waitsForYou(quiet), signOf(quiet)]).toEqual([true, false, false, "stopped"]);
      expect([o.stoppedWait(yours), o.stopIsYours(yours), o.waitsForYou(yours), signOf(yours)]).toEqual([true, true, true, "needs"]);
      const says = (x: typeof quiet) => ((s) => [s.sentence, s.ink])(rowSays(x, { room: "board" }));
      expect(says(quiet)).toEqual([lang === "zh" ? "停下了。它说：看到 #41 合并了。" : "Stopped. It said: Saw that #41 merged.", ""]);
      const last = lang === "zh" ? "等设计那边定大小。" : "Design has yet to settle it.";
      // Whatever its last report was, and whatever state it was left in: stopped, with its own last words.
      for (const [attention, state] of [["needs_you", "blocked"], ["blocked", "blocked"], ["blocked", "progress"]] as const) {
        const x = { ...card("other", { state: "stopped" }, last, state), attention };
        A.receive({ t: "task_card", card: x } as any);
        A.receive({ t: "on_hand", onHand: { tasks: [...tasks, x], counts: { needs_you: 1, working: 0, waiting: 0, done_today: 0 }, waiters: [], truth: { ...truth, stopped: [...truth.stopped, { ...x.truth, taskId: "other" }] } } } as any);
        const other = A.S.tasks.get("other")!;
        expect([signOf(other), o.waitsForYou(other), says(other)]).toEqual(["stopped", false, [lang === "zh" ? `停下了。它说：${last}` : `Stopped. It said: ${last}`, ""]]);
      }
      A.receive({ t: "on_hand", onHand: { tasks, counts: { needs_you: 1, working: 0, waiting: 0, done_today: 0 }, waiters: [], truth } } as any);
      A.S.tasks.delete("other");
      expect(says(yours)).toEqual([step, "needs"]);
      expect(o.headLine("")).toBe(lang === "zh" ? "1 个停下了。有一个待你处理。" : "1 stopped. One thing needs you.");
      const parts = o.boardParts(o.lensLanes(""));
      expect([parts.stopped.map((x) => x.id), parts.waiting.map((x) => x.id)]).toEqual([["yours"], ["quiet"]]);
    } finally {
      [A.S, A.L, A.send] = had;
    }
  });
