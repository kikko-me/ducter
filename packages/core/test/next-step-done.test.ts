// D-PENDING-DONE: a report that says done and names a step nobody has. A real core, a fake reading, a fake
// line, a fake clock, a fake runner; every name is made up.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { taskGistAsk, type TaskGistAsk } from "../src/gists.ts";
import { nextPrompt, parseNext, type NextFacts, type NextRead } from "../src/next-ask.ts";
import { SETTLE_MS } from "../src/next-step.ts";
import { tempDir, tick } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const flush = async () => {
  for (let i = 0; i < 25; i++) await tick();
};
const MOVE = "take the test plan to the workshop computer and run it";
const elsewhere: NextRead = { steps: [{ who: "agent", what: MOVE }] };
type Line = Awaited<ReturnType<TaskGistAsk>>;

function boot(o: { left?: string | ((report: string) => string | undefined); read?: NextRead; dir?: string; at?: number; line?: TaskGistAsk } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = new FakeClock(o.at ?? Date.parse("2026-12-30T08:00:00Z"));
  const facts: NextFacts[] = [];
  const lines: Parameters<TaskGistAsk>[0][] = [];
  const left = (r: string) => (typeof o.left === "function" ? o.left(r) : o.left);
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    clock,
    nextAsk: async (f) => (facts.push(f), o.read ?? { steps: [] }),
    // As the real one: it is asked for a step only when it is given what was handed over.
    gists: { ask: o.line ?? (async (w): Promise<Line> => (lines.push(w), { line: "Written.", ...(w.asked && left(w.report) ? { left: left(w.report)! } : {}) })) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  const sent: { taskId: string; text: string; from?: string }[] = [];
  core.setRunner({ async send(taskId: string, text: string, _m?: string, from?: string) { sent.push({ taskId, text, from }); return { delivered: "prompted" as const }; }, async openTask() { return {} as TaskCard; }, async interrupt() {}, async onlyHere() { return undefined; } } as unknown as Runner);
  let stopped = false;
  const stop = async () => void (!stopped && ((stopped = true), await core.stop()));
  stops.push(t.cleanup, stop);
  const say = (kind: string, taskId: string, body: object) => core.log.append({ stream: `task:${taskId}`, origin: kind === "task_open" ? "system" : "task", kind, body: { taskId, ...body } } as never);
  return {
    core, clock, facts, lines, sent, dir: t.dir, stop,
    steps: () => core.log.read({ kinds: ["next_step"], limit: 100 }),
    open: (id: string, brief = "Write the test plan for the oven sensor and run it", more: object = {}) => say("task_open", id, { title: `task ${id}`, brief, place: { kind: "none", device: "local" }, harness: "codex", ...more }),
    turn: async (id: string, summary: string, wait = SETTLE_MS, state: Bodies["report"]["state"] = "done") => {
      core.tasks.setState(id, "working", "hot");
      say("report", id, { state, summary, questions: [], evidence: [] });
      await flush();
      core.tasks.setState(id, state === "done" ? "done" : "blocked", "warm");
      clock.advance(wait);
      await flush();
    },
  };
}
const handed = (h: ReturnType<typeof boot>) => h.steps().filter((e) => triggersPartner(e)).map((e) => (e.body as Bodies["next_step"]).left);

test("done, its report names a step for another computer and nothing is open: the partner has it at that stop, once", async () => {
  const h = boot({ left: MOVE, read: elsewhere });
  h.open("t1");
  await h.turn("t1", "The plan is written and checked; the test itself has not run. Next it has to go to the workshop computer to run.");
  expect(h.lines[0]!.asked!.asked).toContain("oven sensor");
  expect(h.facts.map((f) => f.when)).toEqual(["done"]);
  expect(handed(h)).toEqual([true]);
  // The task can't do it where it is: it is told nothing.
  expect(h.sent).toEqual([]);
  // The same again: read, and the partner isn't told a second time.
  await h.turn("t1", "The plan is written. It still has to be run on the workshop computer.");
  h.clock.advance(3 * 3_600_000);
  await flush();
  expect(handed(h)).toEqual([true]);
});

test("a step of its own that it left: the task goes on", async () => {
  const h = boot({ left: "run the plan", read: { steps: [{ who: "own", what: "run the plan" }] } });
  h.open("t1");
  await h.turn("t1", "The plan is written. Next is running it.");
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0]!.text).toContain("run the plan");
  expect(handed(h)).toEqual([]);
});

test("finished with suggestions only: one line, no other reading, nobody told", async () => {
  const h = boot({ read: elsewhere });
  h.open("t1");
  await h.turn("t1", "The plan is written and the test passed. You could also try a second sensor.");
  expect([h.lines.length, h.facts.length, h.sent.length, h.steps().length]).toEqual([1, 0, 0, 0]);
});

test("the line names one and the whole record says it is none, or somebody else's: nobody is told", async () => {
  for (const read of [{ steps: [] }, { steps: [{ who: "outside" as const, what: "the next release" }] }]) {
    const h = boot({ left: "check it in the next release", read });
    h.open("t1");
    await h.turn("t1", "Done. To be checked in the next release.");
    expect([h.facts.length, h.sent.length, handed(h).length]).toEqual([1, 0, 0]);
  }
});

test("an Auto's round that says done every hour, and a Ready check: no reading more, whatever the report names", async () => {
  const h = boot({ left: MOVE, read: elsewhere });
  h.open("t1");
  h.core.log.append({ stream: "routine:r1", origin: "schedule", kind: "routine_run", body: { routineId: "r1", runId: "x1", scheduledFor: "2026-12-30T08:00:00Z", state: "started", taskId: "t1" } } as never);
  h.core.work.routines.ofTask = ((was) => (id: string) => (id === "t1" ? "r1" : was(id)))(h.core.work.routines.ofTask);
  h.open("t2", "Say what a round would need", { readyCheck: true });
  for (let i = 0; i < 4; i++) {
    await h.turn("t1", `Round ${i}: looked. Next it has to go to the workshop computer.`, 3_600_000);
    await h.turn("t2", `Check ${i}: the workshop computer is still to be tried.`, 3_600_000);
  }
  expect(h.lines).toHaveLength(8); // the row's own line, as before
  expect(h.lines.every((l) => !l.asked)).toBe(true);
  expect([h.facts.length, h.sent.length, h.steps().length]).toEqual([0, 0, 0]);
});

test("the person stopped it: nothing", async () => {
  const h = boot({ left: MOVE, read: elsewhere });
  h.open("t1");
  // Their Stop, as the runner writes it.
  h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_event", body: { taskId: "t1", role: "system", from: "runner", raw: { stands: true } } } as never);
  await h.turn("t1", "The plan is written; it still has to run on the workshop computer.", SETTLE_MS * 2);
  expect([h.lines.length, h.facts.length, h.sent.length, h.steps().length]).toEqual([1, 0, 0, 0]);
  // Their next words, and it counts again.
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "go on" } } as never);
  await h.turn("t1", "Checked again; it still has to run on the workshop computer.");
  expect(handed(h)).toEqual([true]);
});

test("a restart in between: read after it and told once, also when its line was lost; not again after the next", async () => {
  for (const lost of [false, true]) {
    const a = boot({ left: MOVE, read: elsewhere, ...(lost ? { line: () => new Promise<Line>(() => {}) } : {}) });
    a.open("t1");
    await a.turn("t1", "Written; it still has to run on the workshop computer.", 0);
    expect(handed(a)).toEqual([]);
    await a.stop();
    const b = boot({ left: MOVE, read: elsewhere, dir: a.dir, at: a.clock.now() + 60_000 });
    await flush();
    b.clock.advance(SETTLE_MS * 2);
    await flush();
    expect([lost, handed(b)]).toEqual([lost, [true]]);
    await b.stop();
    const c = boot({ left: MOVE, read: elsewhere, dir: a.dir, at: b.clock.now() + 60_000 });
    await flush();
    c.clock.advance(3_600_000);
    await flush();
    expect(handed(c)).toEqual([true]);
    await c.stop();
  }
});

test("a line that comes after the look at that stop is looked at then", async () => {
  let give: (l: Line) => void = () => {};
  const h = boot({ read: elsewhere, line: () => new Promise((ok) => (give = ok)) });
  h.open("t1");
  await h.turn("t1", "Written; it still has to run on the workshop computer.");
  expect(h.facts).toHaveLength(0);
  give({ line: "Written.", left: MOVE });
  await flush();
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(handed(h)).toEqual([true]);
});

test("the reading knows what the partner said and opened since", async () => {
  const h = boot({ left: MOVE });
  h.open("t1");
  h.core.tasks.setState("t1", "working", "hot");
  const r = h.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "done", summary: "Written.", questions: [], evidence: [] } } as never);
  await flush();
  h.core.tasks.setState("t1", "done", "warm");
  h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "The plan is ready; I'm having it run now.", replyTo: r.seq } } as never);
  h.open("t9");
  h.clock.advance(SETTLE_MS);
  await flush();
  expect(h.facts[0]).toMatchObject({ when: "done", maybe: MOVE, told: ["The plan is ready; I'm having it run now."], opened: ["task t9"] });
  const p = nextPrompt(h.facts[0]!);
  expect(p).toContain("<opened_since>task t9</opened_since>");
  expect(p).toContain("I'm having it run now.");
});

test("what the reading goes by is looked up: words of the person's that ask for it, words of the report that say it isn't done", () => {
  const w: Parameters<typeof parseNext>[1] = { when: "done", prs: [], waits: [], asked: "Write the plan, then run it", said: [{ at: "", text: "and send me the numbers" }], reports: [{ at: "", state: "done", text: "The plan is written. It has not run yet." }], maybe: MOVE };
  const say = (over: object) => parseNext(JSON.stringify({ asked: "then run it", undone: "has not run yet", has: "nobody", steps: [{ who: "outside", what: MOVE }], ...over }), w).steps;
  // Nobody has it: no step of someone outside either.
  expect(say({})).toEqual([{ who: "agent", what: MOVE }]);
  expect(say({ asked: "Send me the numbers!" })).toHaveLength(1);
  expect(say({ steps: [] })).toEqual([{ who: "agent", what: MOVE }]);
  expect(say({ has: "person", steps: [] })).toEqual([{ who: "person", what: MOVE }]);
  for (const over of [{ asked: "publish the plan" }, { asked: "" }, { undone: "it failed" }, { undone: "" }, { has: "someone" }, { has: "leave" }, { has: undefined }]) expect(say(over)).toEqual([]);
});

test("the line is asked for a step only with what was handed over; an answer without one is none", async () => {
  const prompts: string[] = [];
  const answers = ['{"line":"Written.","left":"run it"}', '{"line":"Written.","left":""}', "Written.", '{"line":"Written.","left":"run it"}'];
  const ask = taskGistAsk(async (p) => (prompts.push(p), { text: answers[prompts.length - 1]! }));
  const w = { title: "Plan", report: "Written.", lang: "en" as const, asked: { asked: "Write and run it", said: ["today"] } };
  expect([await ask(w), await ask(w), await ask(w)]).toEqual([{ line: "Written.", left: "run it" }, { line: "Written." }, { line: "Written." }]);
  expect(await ask({ title: "Plan", report: "Written.", lang: "en" })).toEqual({ line: "Written." });
  expect(prompts.map((p) => p.includes("handed_over"))).toEqual([true, true, true, false]);
  expect(prompts[3]).not.toContain('"left"');
});
