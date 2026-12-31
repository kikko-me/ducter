// D1229: one Stop and one Continue, read in one place, with the real core and the real runner. Five faults that were one:
// each place kept or read its own idea of "stopped", so some door was always missed.
import { expect, test } from "bun:test";
import { flush, held, ID, MIN, news, ongoing, own, OUT, real, rests, screen, start, truth, waits, type Home } from "./stop-home.ts";
import { quietRead } from "./helpers.ts";

const stop = async (h: Home, id = ID) => (await h.runner.interrupt(id), await real());
const tap = (c = "c1", more: object = {}) => ({ t: "past_continue", taskId: ID, words: "Continue", tap: true, clientId: c, ...more });
const resolved = (h: Home) => h.core.log.read({ kinds: ["decision_resolved"], limit: 50 } as never).map((e) => (e.body as { by?: string }).by);
const ask = (h: Home) => h.say("report", { taskId: ID, state: "needs_input", summary: "Blue or red?", evidence: [], questions: [{ id: "q", text: "Blue or red?", blocking: true, default: "Blue", reversible: true, askRead: quietRead(h.core.log, "Blue or red?") }] });

// ---------- 1. a question's default ----------
for (const restart of [false, true])
  test(`a question they stopped the task on: its default rests, and the question stays open until they go on${restart ? ", over a restart" : ""}`, async () => {
    const s = await start(); let h = s.h; const a = s.world.agent;
    ask(h); a.last.end(); await real();
    await stop(h);
    if (restart) { h = await s.again(h); await real(); }
    const n = a.read.length;
    await h.minutes(180); await real();
    expect(resolved(h)).toEqual([]);
    expect(a.read.length).toBe(n);
    expect(h.card().pendingDecision).toMatchObject({ question: expect.stringContaining("Blue or red?") });
    expect(h.card().pendingDecision!.defaultAt).toBeFalsy(); // no countdown is shown that doesn't run
    expect(truth(h)).toMatchObject({ state: "needs_you", needs: "question" });
    // Continue: it asks again, with its whole countdown.
    const x = await screen(h);
    await x.go(tap());
    expect(h.card().pendingDecision!.defaultAt).toBeTruthy();
    expect(a.read.length).toBe(n);
    await h.minutes(180); await real();
    expect(resolved(h)).toEqual(["default"]);
    expect(a.read.length).toBe(n + 1);
    expect(truth(h)).toMatchObject({ state: "working" });
  }, 60_000);

// ---------- 2. an Auto's rounds ----------
const hop = async (h: Home, n: number) => { for (let i = 0; i < n; i++) h.clock.advance(5 * MIN), await flush(15); };
const others = (h: Home) => h.core.tasks.list().filter((c) => c.taskId !== ID);
const runs = (h: Home) => h.core.log.read({ kinds: ["routine_run"], limit: 50 } as never).map((e) => e.body as { state: string; taskId?: string; reason?: string });
async function auto(goal: boolean) {
  const s = await start(); const h = s.h;
  if (goal) h.core.work.setKeepGoal(() => "every assigned bug is fixed");
  s.world.ids = ["r_1", "r_2", "r_3", "r_4", "r_5", "r_6"];
  await h.core.work.routines.make({ name: "Mem upkeep", trigger: { kind: "time", every: "hours", hours: 1, time: "10:00", zone: "world", tz: "Asia/Shanghai" }, brief: "Work through #12701.", reports: "on_change", effect: "local" } as never);
  for (let i = 0; i < 200 && !others(h).length; i++) await hop(h, 1);
  await real();
  expect(others(h).map((c) => c.taskId)).toEqual(["r_1"]);
  return s;
}
for (const how of ["in the middle of a round", "between two rounds"])
  test(`an Auto with a goal, stopped ${how}: no round starts until Continue, in that task or beside it`, async () => {
    const s = await auto(true); const h = s.h, a = s.world.agent;
    if (how.startsWith("between")) { h.core.log.append({ stream: "task:r_1", origin: "task", kind: "report", body: { taskId: "r_1", state: "done", summary: "One bug fixed.", questions: [], evidence: [] } } as never); a.last.end(); await real(); }
    const n = a.read.length;
    await stop(h, "r_1");
    await hop(h, 26); await real();
    expect(others(h).map((c) => c.taskId)).toEqual(["r_1"]);
    expect(a.read.length).toBe(n);
    const held = runs(h).filter((r) => r.reason === "stopped");
    expect(held.length).toBe(1); // said once, however many rounds it holds
    expect(h.core.tasks.onHand().tasks.find((c) => c.taskId === "r_1")?.truth?.held).toMatchObject({ round: { goal: true, name: "Mem upkeep" } });
    const x = await screen(h);
    await x.go({ ...tap(), taskId: "r_1" });
    if (how.startsWith("in")) { h.core.log.append({ stream: "task:r_1", origin: "task", kind: "report", body: { taskId: "r_1", state: "done", summary: "One bug fixed.", questions: [], evidence: [] } } as never); a.last.end(); await real(); }
    const m = a.read.length;
    await hop(h, 14); await real();
    expect(a.read.length).toBeGreaterThan(m); // the next round, in the same task
    expect(others(h).map((c) => c.taskId)).toEqual(["r_1"]);
  }, 60_000);

test("an Auto without a goal: a Stop ends this round only; what it says names the next one, and that one runs", async () => {
  const s = await auto(false); const h = s.h;
  await stop(h, "r_1");
  const t = h.core.tasks.onHand().tasks.find((c) => c.taskId === "r_1")?.truth;
  expect(t).toMatchObject({ state: "stopped", held: { round: { name: "Mem upkeep", next: expect.any(String) } } });
  expect(t!.held!.round!.goal).toBeUndefined();
  await hop(h, 14); await real();
  expect(others(h).map((c) => c.taskId).sort()).toEqual(["r_1", "r_2"]);
  expect(h.core.tasks.get("r_1")!.attention).toBe("blocked"); // their Stop on it stands
}, 60_000);

// ---------- 3. one Continue ----------
const doors: [string, (h: Home) => Promise<void>][] = [
  ["the tap", async (h) => (await screen(h)).go(tap())],
  ["an app from before, with the button's words", async (h) => (await screen(h)).go({ t: "past_continue", taskId: ID, words: "接着做", clientId: "c1" })],
  ["Past tasks' Continue, without words", async (h) => (await screen(h)).go({ t: "past_continue", taskId: ID, clientId: "c1" })],
  ["several at once", async (h) => (await screen(h)).go({ t: "task_bulk", op: "continue", taskIds: [ID], clientId: "b1" })],
  ["Resume", async (h) => void (await ongoing(h).act("task", ID, { action: "resume" }, "tap"), await real())],
  ["two devices", async (h) => { const x = await screen(h), y = await screen(h); await Promise.all([x.go(tap("c1")), y.go(tap("c2"))]); }],
  ["one device, then the other", async (h) => { const x = await screen(h), y = await screen(h); await x.go(tap("c1")); await y.go(tap("c2")); }],
  ["one device, then several at once on the other", async (h) => { const x = await screen(h), y = await screen(h); await x.go(tap("c1")); await y.go({ t: "task_bulk", op: "continue", taskIds: [ID], clientId: "b1" }); }],
];
for (const [door, go] of doors)
  test(`Continue on a task that only rested on its wait: ${door}`, async () => {
    const s = await start(); const h = s.h, a = s.world.agent;
    await rests(h, a); const before = truth(h);
    await stop(h);
    const n = a.read.length;
    await go(h);
    expect(a.read.length).toBe(n); // it waits again, and hears nothing
    expect(waits(h)).toEqual(["CI is green"]);
    expect(held(h)).toBeUndefined();
    expect(truth(h)).toMatchObject({ state: "waiting", wait: { name: before!.wait!.name } });
    expect(await h.runner.atDoor!(ID, "result")).toBeUndefined();
  });

for (const door of doors.filter(([d]) => /tap|before|once|devices/.test(d)))
  test(`Continue on a task they cut off: it hears one Continue: ${door[0]}`, async () => {
    const s = await start(); const h = s.h, a = s.world.agent;
    await own(h); await stop(h);
    const n = a.read.length;
    await door[1](h);
    expect(a.read.length).toBe(n + 1);
    expect(waits(h)).toEqual(["CI is green"]);
    expect(h.card().attention).toBe("working");
  });

test("several stopped at once, then Undo: as it was, and the agent hears nothing", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); const n = a.read.length;
  const x = await screen(h);
  await x.go({ t: "task_bulk", op: "pause", taskIds: [ID], clientId: "b1" });
  expect(truth(h)).toMatchObject({ state: "stopped" });
  const r = x.got.find((g) => typeof g.batchId === "string")!;
  await x.go({ t: "task_bulk_undo", batchId: r.batchId, clientId: "b2" });
  expect(a.read.length).toBe(n);
  expect(truth(h)).toMatchObject({ state: "waiting" });
  expect(waits(h)).toEqual(["CI is green"]);
});

test("several continued at once, then Undo: stopped again", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); await stop(h);
  const x = await screen(h);
  await x.go({ t: "task_bulk", op: "continue", taskIds: [ID], clientId: "b1" });
  const r = x.got.find((g) => typeof g.batchId === "string")!;
  await x.go({ t: "task_bulk_undo", batchId: r.batchId, clientId: "b2" });
  expect(truth(h)).toMatchObject({ state: "stopped" });
  expect(waits(h)).toEqual([]);
});

test("several stopped at once, one of them already: Undo leaves that one stopped", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); await stop(h);
  const x = await screen(h);
  await x.go({ t: "task_bulk", op: "pause", taskIds: [ID], clientId: "b1" });
  const r = x.got.find((g) => typeof g.batchId === "string")!;
  await x.go({ t: "task_bulk_undo", batchId: r.batchId, clientId: "b2" });
  expect(truth(h)).toMatchObject({ state: "stopped" });
});

for (const door of ["Resume", "Continue"])
  test(`a wait they paused, the task stopped, then ${door}: it waits again, and goes on when it comes`, async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); const n = a.read.length;
  expect(await ongoing(h).act("task", ID, { action: "pause" }, "tap")).toEqual({ ok: true });
  await stop(h);
  if (door === "Resume") expect(await ongoing(h).act("task", ID, { action: "resume" }, "tap")).toEqual({ ok: true });
  else await (await screen(h)).go(tap());
  await real();
  expect([a.read.length, waits(h)]).toEqual([n, ["CI is green"]]);
  s.world.out = true;
  await h.minutes(12); await real();
  expect(a.read.length).toBe(n + 1);
});

test("Stop pressed twice is one Stop", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); await stop(h); const at = h.core.tasks.stopOf(ID)!.seq;
  await stop(h);
  expect(h.core.tasks.stopOf(ID)!.seq).toBe(at);
  expect(held(h)).toMatchObject({ name: "CI is green" });
  await (await screen(h)).go(tap());
  expect(waits(h)).toEqual(["CI is green"]);
});

// ---------- 5. a Stop on finished work, and what came in meanwhile ----------
for (const at of ["done", "failed"] as const)
  test(`a Stop on a task that is ${at}: it still reads so, says it is stopped and what came in, and Continue gives it that`, async () => {
    const s = await start(); let h = s.h; const a = s.world.agent;
    h.say("report", { taskId: ID, state: at, summary: "PR 1 is open.", questions: [], evidence: [] });
    a.last.end(); await real(); h.core.tasks.setState(ID, at, "warm"); await real();
    await stop(h);
    expect(truth(h)).toMatchObject({ state: at, held: {} });
    expect(held(h)!.came).toBeUndefined();
    const n = a.read.length;
    for (const cause of ["news", "result", "handover"] as const) await h.runner.send(ID, `X ${cause}`, undefined, "partner", undefined, undefined, { cause, keep: true });
    await real();
    expect(a.read.length).toBe(n);
    expect(held(h)).toMatchObject({ came: 3 });
    h = await s.again(h); await real();
    expect(held(h)).toMatchObject({ came: 3 });
    await (await screen(h)).go(tap());
    expect(held(h)).toBeUndefined();
    const heard = a.read.slice(n).join("\n");
    for (const cause of ["news", "result", "handover"]) expect(heard).toContain(`X ${cause}`);
    expect(heard).not.toContain("Continue"); // what came in is what it goes on with
  });

test("a Stop on a finished task with nothing since: Continue only takes the Stop back", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  h.say("report", { taskId: ID, state: "done", summary: "Done.", questions: [], evidence: [] });
  a.last.end(); await real(); h.core.tasks.setState(ID, "done", "warm"); await real();
  await stop(h); const n = a.read.length;
  const seen = held(h)!.stop;
  const x = await screen(h), y = await screen(h);
  await x.go(tap("c1", { stop: seen }));
  expect(truth(h)).toMatchObject({ state: "done" });
  expect(held(h)).toBeUndefined();
  await y.go(tap("c2", { stop: seen })); // the other device's page, a moment behind
  expect(a.read.length).toBe(n);
  expect(truth(h)).toMatchObject({ state: "done" });
});

test("what comes in under a Stop is counted on a task that rests, too, and never the person's own words", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a); await stop(h);
  await news(h); await news(h, "CI passed on PR 1"); await real();
  expect(held(h)).toMatchObject({ name: "CI is green", came: 2 });
  await h.runner.send(ID, "go on", undefined, "user", undefined, undefined, { cause: "person" }); await real();
  expect(held(h)).toBeUndefined();
  expect(h.card().attention).toBe("working");
});
