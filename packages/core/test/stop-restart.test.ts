// D1229: what a restart believes about a Stop is what was true before it. Start and live go through one reading
// (stands.ts, next-step.ts): first each way they once differed, and the ends that once left a task quiet; then
// anything at all, with a restart after every step.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { TURN_CAUSES } from "@ducter/protocol/src/turn-door.ts";
import { openLog } from "../src/log.ts";
import { boot, flush, ID, MIN, news, ongoing, own, OUT, real, rests, screen, start, waits, type Home } from "./stop-home.ts";

const said = (h: Home, text: string) => h.runner.send(ID, text, undefined, "user", undefined, undefined, { cause: "person" });
const over = async (h: Home, a: { last: { turn: boolean; end(o?: string): void } }) => { if (a.last.turn) a.last.end(), await real(); };
const inside = (h: Home) => h.core as unknown as { stoppedByThem(id: string): boolean; saidSinceStop(id: string, seq: number): boolean; stalls: { pause(id: string, n: number): void; paused(id: string): boolean } };
/** Every answer anybody is given about a Stop there. */
const stands = (h: Home, head: number, id = ID) => ({
  stop: h.core.tasks.stopOf(id),
  place: h.core.tasks.stoppedAt(id),
  byThem: inside(h).stoppedByThem(id),
  since: Array.from({ length: head + 1 }, (_, i) => i + 1).find((seq) => inside(h).saidSinceStop(id, seq)),
  paused: inside(h).stalls.paused(id),
  door: TURN_CAUSES.map((c) => h.runner.atDoor?.(id, c)),
});
const leave = async (h: Home) => {
  inside(h).stalls.pause(ID, 3); await flush(); await real();
  const id = h.core.tasks.get(ID)?.pendingDecisionId;
  if (id) h.say("decision_resolved", { decisionId: id, option: "hold", by: "user" }, "user", "channel"), await flush();
};

const ways: Record<string, (h: Home) => Promise<unknown>> = {
  "Continue": async (h) => (await screen(h)).go({ t: "past_continue", taskId: ID, words: "Continue", tap: true, clientId: "c1" }),
  "Continue with no words": async (h) => (await screen(h)).go({ t: "past_continue", taskId: ID, clientId: "c1" }),
  "Continue on several at once": async (h) => (await screen(h)).go({ t: "task_bulk", op: "continue", taskIds: [ID], clientId: "b1" }),
  "Resume": async (h) => (await ongoing(h).act("task", ID, { action: "resume" }, "tap"), await real()),
};
for (const [way, goOn] of Object.entries(ways))
  test(`stopped at work with a wait of its own, then ${way}, then a restart: news reaches it`, async () => {
    const s = await start(); let h = s.h; const a = s.world.agent;
    await own(h); await h.runner.interrupt(ID); await real();
    await goOn(h); await real(); await over(h, a);
    expect(inside(h).stoppedByThem(ID)).toBe(false);
    h = await s.again(h);
    expect(inside(h).stoppedByThem(ID)).toBe(false);
    await real(); await real(); await over(h, a);
    const n = a.read.length;
    await news(h, "CI failed on PR 1"); await h.minutes(3); await real();
    expect(a.read.slice(n).join("\n")).toContain("CI failed on PR 1");
  }, 60_000);

test("left stopped on its card, a word, a Stop, a restart, Continue: the old card holds nothing", async () => {
  const s = await start(); let h = s.h; const a = s.world.agent;
  await over(h, a); await leave(h);
  expect(h.core.tasks.stopOf(ID)?.why).toBe("left");
  await said(h, "try the other way"); await real();
  await h.runner.interrupt(ID); await real();
  h = await s.again(h); await real();
  await ways.Continue!(h);
  expect(h.core.tasks.stopOf(ID)).toBeUndefined();
  await over(h, a); await rests(h, a);
});

test("left stopped on its card and stopped as well: one Continue ends both", async () => {
  const s = await start(); let h = s.h; const a = s.world.agent;
  await over(h, a); await leave(h);
  h = await s.again(h); await real(); // nothing runs there: the Stop only holds its wait
  await own(h); await h.runner.interrupt(ID); await real();
  expect(h.core.tasks.stopOf(ID)).toMatchObject({ why: "stop", rested: true });
  const n = a.read.length;
  await ways.Continue!(h);
  expect(h.core.tasks.stopOf(ID)).toBeUndefined();
  expect(inside(h).stalls.paused(ID)).toBe(false);
  expect(a.read.length).toBe(n + 1);
}, 60_000);

test("cancelled, its wait stopped, then continued with no words: news reaches it, over a restart too", async () => {
  const s = await start(); let h = s.h; const a = s.world.agent;
  await h.core.work.endTask(ID); await real();
  await own(h); await h.runner.interrupt(ID); await real();
  await ways["Continue with no words"]!(h); await real(); await over(h, a);
  expect(inside(h).stoppedByThem(ID)).toBe(false);
  h = await s.again(h); await real(); await real(); await over(h, a);
  expect(inside(h).stoppedByThem(ID)).toBe(false);
  const n = a.read.length;
  await news(h, "CI failed on PR 1"); await h.minutes(3); await real();
  expect(a.read.slice(n).join("\n")).toContain("CI failed on PR 1");
}, 60_000);

for (const how of ["Pause", "Stop"])
  test(`${how} while a round's session opens, which then fails, and Resume: the rounds come back`, async () => {
    const s = await start(); let h = s.h; const a = s.world.agent;
    const loops = (h.core.work as unknown as { loops: { startFile(id: string, o: object): boolean } }).loops;
    loops.startFile(ID, { everyMs: 10 * MIN });
    h.say("report", { taskId: ID, state: "progress", summary: "ok", questions: [], evidence: [] }); await over(h, a); await h.minutes(2);
    h = await s.again(h); await real(); await h.minutes(1); // its session is gone: the round has to open one
    a.opening = 300; a.fails = "spawn failed";
    for (let i = 0; i < 12 && waits(h).length; i++) h.clock.advance(MIN), await flush(5);
    await Bun.sleep(100);
    how === "Pause" ? await ongoing(h).act("task", ID, { action: "pause" }, "tap") : await h.runner.interrupt(ID).catch(() => {});
    await Bun.sleep(900); a.opening = 0; a.fails = undefined;
    await h.minutes(15); await real();
    expect(await ongoing(h).act("task", ID, { action: "resume" }, "tap")).toMatchObject({ ok: true }); await real();
    let rounds = 0;
    for (let i = 0; i < 12; i++) {
      const n = a.read.length;
      await h.minutes(10); await Bun.sleep(15);
      if (a.read.length === n) continue;
      rounds++;
      h.say("report", { taskId: ID, state: "progress", summary: `r${i}`, questions: [], evidence: [] }); a.last.end(); await Bun.sleep(15);
    }
    expect(rounds).toBeGreaterThan(6);
  }, 60_000);

// ---------- an Auto's goal ----------
const hop = async (h: Home, n: number) => { for (let i = 0; i < n; i++) h.clock.advance(5 * MIN), await flush(15); };
const others = (h: Home) => h.core.tasks.list().filter((c) => c.taskId !== ID).map((c) => c.taskId);
async function auto() {
  const s = await start(); const h = s.h;
  h.core.work.setKeepGoal(() => "every assigned bug is fixed");
  s.world.ids = ["r_1", "r_2", "r_3", "r_4"];
  await h.core.work.routines.make({ name: "Mem upkeep", trigger: { kind: "time", every: "hours", hours: 1, time: "10:00", zone: "world", tz: "Asia/Shanghai" }, brief: "Work through #12701.", reports: "on_change", effect: "local" } as never);
  for (let i = 0; i < 200 && !others(h).length; i++) await hop(h, 1);
  await real();
  h.core.log.append({ stream: "task:r_1", origin: "task", kind: "report", body: { taskId: "r_1", state: "done", summary: "One bug fixed.", questions: [], evidence: [] } } as never); s.world.agent.last.end(); await real();
  await h.runner.interrupt("r_1"); await real();
  return { ...s, id: h.core.work.routines.views()[0]!.routineId };
}
test("an Auto with a goal: its finished task stopped, then ended: the next round is a task of its own", async () => {
  const { h, again } = await auto();
  await h.core.work.endTask("r_1"); await real();
  expect(h.core.tasks.stopOf("r_1")).toMatchObject({ why: "stop", ended: true }); // nothing starts in that one
  expect(h.core.tasks.onHand().tasks.find((c) => c.taskId === "r_1")?.truth?.held?.round).toBeUndefined();
  await hop(h, 14); await real();
  expect(others(h)).toEqual(["r_1", "r_2"]);
  const next = await again(h);
  expect(next.core.tasks.stopOf("r_1")).toMatchObject({ ended: true });
  await real();
}, 60_000);
for (const door of ["its page", "an app from before"])
  test(`an Auto with a goal: its task stopped, then Pause and Resume on ${door}: the rounds go on in that task`, async () => {
    const { h, id, world } = await auto(); const a = world.agent;
    const x = await screen(h);
    const press = async (action: "pause" | "resume") => (door === "its page" ? expect(await ongoing(h).act("routine", id, { action }, "tap")).toMatchObject({ ok: true }) : await x.go({ t: "routine_action", routineId: id, action }));
    await press("pause");
    expect(h.core.tasks.stopOf("r_1")?.why).toBe("stop");
    await press("resume"); await real();
    expect(h.core.tasks.stopOf("r_1")).toBeUndefined();
    const n = a.read.length;
    await hop(h, 14); await real();
    expect(a.read.length).toBeGreaterThan(n);
    expect(others(h)).toEqual(["r_1"]);
  }, 60_000);
test("an Auto brought back by a timer, not by them: their Stop on its task stands", async () => {
  const { h, id } = await auto();
  await ongoing(h).act("routine", id, { action: "pause" }, "tap");
  expect(await ongoing(h).act("routine", id, { action: "resume" }, false)).toMatchObject({ ok: true });
  expect(h.core.tasks.stopOf("r_1")?.why).toBe("stop");
}, 60_000);

test("the home goes down between the end of a Stop and its waits coming back: they come back as it starts", async () => {
  const s = await start(); const a = s.world.agent;
  await rests(s.h, a); await s.h.runner.interrupt(ID); await real();
  expect(waits(s.h)).toEqual([]);
  const at = s.h.clock.now();
  await s.h.stop();
  const log = openLog({ path: join(s.dir, "ducter.db"), persona: "default" });
  log.append({ stream: `task:${ID}`, origin: "system", kind: "task_event", body: { taskId: ID, role: "system", from: "runner", raw: { stands: false } } } as never);
  log.close?.();
  const h = boot(s.dir, at, s.world); await real();
  expect(waits(h)).toEqual(["CI is green"]);
  s.world.out = true; await h.minutes(12); await real();
  expect(a.read.at(-1)).toContain("CI is green");
}, 60_000);

// ---------- anything, with a restart after every step ----------
const dice = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), seed / 2 ** 32);
const SEEDS = (process.env.DUCTER_STOP_SEEDS ?? "1-10").split("-").map(Number);
const STEPS = Number(process.env.DUCTER_STOP_STEPS ?? 14);
for (let seed = SEEDS[0]!; seed <= (SEEDS[1] ?? SEEDS[0]!); seed++)
  test(`what stands before a restart stands after it, whatever was done (${seed})`, async () => {
    const roll = dice(seed * 7919 + 13); for (let i = 0; i < 5; i++) roll();
    const s = await start(); let h = s.h; const a = s.world.agent; a.steer = roll() < 0.6;
    const did: string[] = [];
    let k = 0;
    const press = async (f: object) => (await screen(h)).go({ taskId: ID, clientId: `c${k++}`, ...f });
    const steps: Record<string, () => unknown> = {
      stop: () => h.runner.interrupt(ID),
      "stop ": () => h.runner.interrupt(ID),
      continue: () => press({ t: "past_continue", words: "Continue", tap: true }),
      "no words": () => press({ t: "past_continue" }),
      several: () => press({ t: "task_bulk", op: "continue", taskIds: [ID] }),
      resume: () => ongoing(h).act("task", ID, { action: "resume" }, "tap"),
      pause: () => ongoing(h).act("task", ID, { action: "pause" }, "tap"),
      word: () => said(h, `W${k++}`),
      news: () => news(h, `N${k++}`),
      result: () => h.runner.send(ID, `R${k++}`, undefined, "partner", undefined, undefined, { cause: "result", keep: true }),
      wait: () => own(h, { reason: `L${k++}`, check: OUT }),
      "asked for": () => (h.turn(h.word("go on when the build is out")), h.wait()),
      true: async () => ((s.world.out = true), await h.minutes(6), (s.world.out = false)),
      report: () => (h.say("report", { taskId: ID, state: "progress", summary: `s${k++}`, questions: [], evidence: [] }), over(h, a)),
      silent: () => over(h, a),
      left: () => leave(h),
      end: () => roll() < 0.3 && h.core.work.endTask(ID),
    };
    const names = Object.keys(steps);
    const goes = new Set(["continue", "no words", "several"]);
    for (let i = 0; i < STEPS; i++) {
      const name = names[Math.floor(roll() * names.length)]!;
      did.push(name);
      await Promise.resolve(steps[name]!()).catch(() => {}); await real(); await flush();
      const why = `seed ${seed}: ${did.join(", ")}`;
      const c = h.card().attention;
      // A wait they paused rests until they resume it, whatever else goes on.
      if (goes.has(name) && !did.includes("pause") && c !== "dropped" && c !== "done") expect({ why, stop: h.core.tasks.stopOf(ID), byThem: inside(h).stoppedByThem(ID) }).toEqual({ why, stop: undefined, byThem: false });
      const head = h.core.log.head();
      const before = stands(h, head);
      h = await s.again(h);
      expect({ why, ...stands(h, head) }).toEqual({ why, ...before });
      await real(); await flush();
    }
  }, 120_000);
