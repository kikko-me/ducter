// D1229, with the real core and the real runner together: a wait and the person's Stop (word-after-stop.test.ts
// has the rest, with a runner that only asks the door).
import { afterEach, expect, test } from "bun:test";
import type { Exec } from "@ducter/protocol/src/checks-run.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { tempDir, tick } from "./helpers.ts";

import { createRunner } from "../../runner/src/index.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
class Agent implements HarnessPort {
  read: string[] = [];
  live: Sess[] = [];
  steer = true;
  opening = 0;
  async start(spec: SessionSpec) {
    if (this.opening) await Bun.sleep(this.opening);
    const s = new Sess(this, spec.resumeSessionId ?? "native-1");
    this.live.push(s);
    return s;
  }
  available = async () => [];
  get last() {
    return this.live.at(-1)!;
  }
}
class Sess implements HarnessSession {
  turn = false;
  gone = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(private a: Agent, readonly id: string) {}
  get canSteer() {
    return this.a.steer;
  }
  busy = () => this.turn;
  async send(text: string, mode: "turn" | "steer" = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    if (mode === "turn") this.turn = true;
    this.a.read.push(text);
    this.emit({ role: "system", raw: { kind: "user_echo", input: text, ...(inputId ? { inputId } : {}) } });
  }
  end(outcome = "completed") {
    if (!this.turn) return;
    this.turn = false;
    this.emit({ role: "system", text: `turn ${outcome}`, turnEnd: true, raw: { kind: "turn_ended", outcome } });
  }
  async interrupt() {
    this.end("aborted");
  }
  async close() {
    this.gone = true;
    this.wake?.();
  }
  emit(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  async *events() {
    for (;;) {
      while (this.buf.length) yield this.buf.shift()!;
      if (this.gone) return;
      await new Promise<void>((r) => (this.wake = r));
    }
  }
}

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const MIN = 60_000;
const ID = "t_site";
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
const OUT = { argv: ["test", "-f", "/tmp/build.zip"], succeedWhen: { exitCode: 0 }, failWhen: { exitCode: 3 } };

function boot(dir: string, at: number, world: { out: boolean; code?: number; agent: Agent }) {
  const clock = new FakeClock(at);
  const exec: Exec = async () => ({ exitCode: world.out ? 0 : (world.code ?? 1), stdout: "" });
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, push: false, browser: false, clock, work: { exec }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  const say = (kind: string, body: object, origin = "task", stream = `task:${ID}`) => core.log.append({ stream, origin, kind, body } as never);
  const agent = world.agent;
  const runner = createRunner(core as never, { harness: agent as never, newId: () => ID, parkIdleMs: 0 });
  core.setRunner(runner);
  let over = false;
  const stop = async () => void (!over && ((over = true), (await runner.dispose(), await core.stop())));
  stops.push(stop);
  /** The partner is in a turn this word of the person's opened (none: one of its own). */
  const turn = (word?: number) => (core as unknown as { turnWords: Map<string, () => number | undefined> }).turnWords.set(core.persona.id, () => word);
  return {
    runner, core, clock, say, stop, turn,
    word: (text = "...") => say("user_msg", { text }, "user", "channel").seq,
    wait: () => core.mcp.call({ role: "partner" } as never, "wait_for", { reason: "the build is out", taskId: ID, check: OUT }) as Promise<{ ok: boolean; met?: boolean }>,
    minutes: async (n: number) => {
      for (let i = 0; i < n; i++) clock.advance(MIN), await flush(15);
    },
    card: () => core.tasks.get(ID)!,
  };
}
type Home = ReturnType<typeof boot>;
async function start() {
  const t = tempDir();
  stops.push(t.cleanup);
  const world: { out: boolean; code?: number; agent: Agent } = { out: false, agent: new Agent() };
  const h = boot(t.dir, Date.parse("2026-12-28T20:00:00Z"), world);
  await h.runner.openTask({ persona: h.core.persona.id, title: "The site", brief: "Build the site.", place: { kind: "none" }, harness: "codex" } as never);
  await h.runner.whenStarted(ID); await Bun.sleep(20);
  await flush();
  const again = async (from: Home) => (await from.stop(), boot(t.dir, from.clock.now(), world));
  return { h, world, again };
}

const real = () => Bun.sleep(40);
for (const restart of [false, true])
  for (const how of ["comes true", "turns out impossible", "from before the Stop"])
    test(`the person's Stop, and a wait that ${how}${restart ? ", over a restart" : ""}`, async () => {
      const s = await start(); let h = s.h; const a = s.world.agent;
      const early = how.startsWith("from");
      if (early) { h.turn(h.word("go on when the build is out")); await h.wait(); h.core.tasks.setState(ID, "working", "hot"); }
      await h.runner.interrupt(ID); await real();
      if (!early) { h.turn(h.word("go on when the build is out")); await h.wait(); }
      if (restart) { h = await s.again(h); await real(); }
      const n = a.read.length;
      if (how.includes("impossible")) s.world.code = 3; else s.world.out = true;
      await h.minutes(12); await real();
      expect(a.read.length - n).toBe(how === "comes true" ? 1 : 0);
      expect(h.card().attention).toBe(how === "comes true" ? "working" : early ? "blocked" : "needs_you");
    });

// D1229: a task that only rests on a wait it set itself is stopped like any other.
const own = (h: Home, spec: object = { reason: "CI is green", check: OUT }) => h.core.mcp.call({ role: "task", taskId: ID } as never, "wait_for", spec) as Promise<{ ok: boolean }>;
const waits = (h: Home) => h.core.work.waiters.views().filter((w) => w.taskId === ID).map((w) => w.reason);
const truth = (h: Home) => h.core.tasks.onHand().tasks.find((c) => c.taskId === ID)?.truth;
const ongoing = (h: Home) => (h.core as unknown as { ongoing: import("../src/ongoing.ts").Ongoing }).ongoing;
/** It set its wait, said so, and its turn ended. */
async function rests(h: Home, a: Agent, spec?: object) {
  expect(await own(h, spec)).toMatchObject({ ok: true });
  a.last.end(); await real();
  expect(h.card().attention).toBe("blocked");
  expect(truth(h)).toMatchObject({ state: "waiting" });
}
for (const restart of [false, true])
  for (const back of ["their next words", "Resume"])
    for (const meanwhile of [false, true])
      test(`Stop on a task that rests on its own wait; ${back} bring it back${meanwhile ? ", and it came true meanwhile" : ""}${restart ? ", over a restart" : ""}`, async () => {
        const s = await start(); let h = s.h; const a = s.world.agent;
        await rests(h, a);
        await h.runner.interrupt(ID); await real();
        const stopped = () => {
          expect(waits(h)).toEqual([]);
          expect(truth(h)).toMatchObject({ state: "stopped", left: true });
          expect(ongoing(h).list(h.core.persona.id)).toMatchObject([{ id: ID, state: "paused", reason: "CI is green" }]);
        };
        stopped();
        if (restart) { h = await s.again(h); await real(); stopped(); }
        const n = a.read.length;
        if (meanwhile) s.world.out = true;
        await h.minutes(60); await real();
        expect(a.read.length).toBe(n);
        stopped();
        if (back === "Resume") expect(await ongoing(h).act("task", ID, { action: "resume" })).toEqual({ ok: true });
        else await h.runner.send(ID, "and make the title red", undefined, "user", undefined, undefined, { cause: "person" });
        await real();
        expect(h.card().left).toBeUndefined();
        expect(waits(h)).toEqual(["CI is green"]);
        expect(a.read.length).toBe(back === "Resume" ? n : n + 1); // Resume wakes nobody: it waits again
        if (back !== "Resume") { expect(h.card().attention).toBe("working"); a.last.end(); await real(); }
        s.world.out = true;
        await h.minutes(meanwhile ? 1 : 12); await real(); // true already: said at once, not a look later
        expect(a.read.length).toBe(back === "Resume" ? n + 1 : n + 2);
        expect(a.read.at(-1)).toContain("CI is green");
      });

test("Continue on its row brings the wait back too, and the agent goes on", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  await h.runner.interrupt(ID); await real();
  const n = a.read.length;
  await h.runner.reopen!(ID); await real();
  expect(a.read.length).toBe(n + 1);
  expect(waits(h)).toEqual(["CI is green"]);
  expect(h.card()).toMatchObject({ attention: "working" });
  expect(h.card().left).toBeUndefined();
});

// What every screen reads: the card's truth. The tap is the frame the row and the page both send.
const held = (h: Home) => truth(h)?.held;
async function tapContinue(h: Home) {
  const ws = new WebSocket((h.core as unknown as { url: string }).url);
  const got: { t: string; ok?: boolean }[] = [];
  ws.onmessage = (m) => void got.push(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello", client: "web", protocol: 1, sinceSeq: 0 })); await real();
  ws.send(JSON.stringify({ t: "past_continue", taskId: ID, words: "Continue", tap: true, clientId: "c1" })); await real();
  ws.close();
  return got.find((g) => g.t === "action_result")?.ok;
}
const until = (h: Home, min: number) => new Date(h.clock.now() + min * MIN).toISOString();
for (const [what, spec, says] of [
  ["a look", () => ({ reason: "CI is green", check: OUT }), { name: "CI is green", kind: "look", until: expect.any(String) }],
  ["a time", (h: Home) => ({ reason: "the hour is over", atISO: until(h, 60) }), { name: "the hour is over", kind: "time", at: expect.any(String) }],
] as [string, (h: Home) => object, object][])
  for (const restart of [false, true])
    test(`its card says what the Stop holds (${what}), and a tap on Continue undoes the Stop without a turn${restart ? ", over a restart" : ""}`, async () => {
      const s = await start(); let h = s.h; const a = s.world.agent;
      await rests(h, a, spec(h));
      const before = truth(h);
      await h.runner.interrupt(ID); await real();
      if (restart) { h = await s.again(h); await real(); }
      expect(held(h)).toEqual(says as never);
      const n = a.read.length;
      expect(await tapContinue(h)).toBe(true); await real();
      expect(a.read.length).toBe(n); // it only waited: it waits again, and hears nothing
      expect(held(h)).toBeUndefined();
      expect(truth(h)).toMatchObject({ state: "waiting", wait: { name: before!.wait!.name } });
      s.world.out = true;
      await h.minutes(61); await real();
      expect(a.read.length).toBe(n + 1);
    });

test("a Stop that cut a turn off: Continue tells the agent to go on, and its wait is back", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await own(h); await h.runner.interrupt(ID); await real();
  expect(held(h)).toMatchObject({ name: "CI is green", kind: "look" });
  const n = a.read.length;
  expect(await tapContinue(h)).toBe(true); await real();
  expect(a.read.length).toBe(n + 1);
  expect(a.read.at(-1)).toContain("Continue");
  expect(waits(h)).toEqual(["CI is green"]);
});

test("a Stop with nothing to hold is on the card too, and goes with their Continue", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await h.runner.interrupt(ID); await real();
  expect(held(h)).toEqual({});
  expect(truth(h)).toMatchObject({ state: "stopped", left: true });
  const n = a.read.length;
  await tapContinue(h); await real();
  expect([held(h), a.read.length]).toEqual([undefined, n + 1]);
});

test("a task in rounds, stopped between two: left stopped, its rounds held, and Continue sets them again", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  h.say("report", { taskId: ID, state: "progress", summary: "One round.", questions: [], evidence: [] });
  expect(h.core.work.loops.startFile(ID, { everyMs: 60 * MIN })).toBeTruthy();
  a.last.end(); await real();
  expect(h.core.work.loops.get(ID)?.state).toBe("on");
  // The time of its next round is told from a wait: its words are what the round does.
  const round = () => h.core.tasks.onHand().waiters.filter((w) => w.taskId === ID).map((w) => w.round);
  expect(round()).toEqual([true]);
  await h.runner.interrupt(ID); await real();
  expect(truth(h)).toMatchObject({ state: "stopped", left: true, held: { kind: "rounds" } });
  const n = a.read.length;
  await h.minutes(70); await real();
  expect(a.read.length).toBe(n);
  expect(await tapContinue(h)).toBe(true); await real();
  expect([h.core.work.loops.get(ID)?.state, held(h)]).toEqual(["on", undefined]);
  expect(round()).toEqual([true]);
  await h.minutes(70); await real();
  expect(a.read.length).toBeGreaterThan(n);
});

test("nothing is held on a card once they asked for a new wait after the Stop", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  await h.runner.interrupt(ID); await real();
  h.turn(h.word("go on when the build is out")); await h.wait(); await real();
  expect(held(h)).toBeUndefined();
  expect(truth(h)).toMatchObject({ state: "waiting" });
});

test("Stop holds a wait for a time too: it doesn't come while it is stopped, and says so once they go on", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a, { reason: "the hour is over", atISO: new Date(h.clock.now() + 60 * MIN).toISOString() });
  await h.runner.interrupt(ID); await real();
  const n = a.read.length;
  await h.minutes(90); await real();
  expect(a.read.length).toBe(n);
  await ongoing(h).act("task", ID, { action: "resume" });
  await h.minutes(1); await real();
  expect(a.read.length).toBe(n + 1);
  expect(a.read.at(-1)).toContain("the hour is over");
});

// A Stop is what the person wants, not what it finds to hold.
const news = (h: Home) => h.runner.send(ID, "CI failed on PR 1", undefined, "partner", undefined, undefined, { cause: "news", keep: true });
for (const at of ["blocked", "needs_you", "done"] as const)
  test(`Stop on a task that rests as ${at} with nothing of its own stands: news starts nothing, their words do`, async () => {
    const s = await start(); const h = s.h, a = s.world.agent;
    h.say("report", { taskId: ID, state: at === "blocked" ? "blocked" : at === "done" ? "done" : "needs_input", summary: "PR 1 waits for a review.", questions: [], evidence: [] });
    a.last.end(); await real();
    h.core.tasks.setState(ID, at, "warm");
    await h.runner.interrupt(ID); await real();
    expect(h.runner.atDoor!(ID, "result")).toBe("stop");
    if (at === "blocked") expect(truth(h)).toMatchObject({ state: "stopped", left: true, held: {} });
    const n = a.read.length;
    await news(h); await real();
    expect(a.read.length).toBe(n);
    await h.runner.send(ID, "go on", undefined, "user", undefined, undefined, { cause: "person" }); await real();
    expect(a.read.length).toBe(n + 1);
    expect(h.card().left).toBeUndefined();
  });

test("a Stop that cut a turn off is theirs an hour later too: never something that needs them", async () => {
  const s = await start(); const h = s.h;
  await h.runner.interrupt(ID); await real();
  await h.minutes(90); await real();
  expect(truth(h)).toMatchObject({ state: "stopped", left: true });
});

for (const stop of [false, true])
  test(`a reminder for the person about the task comes at its time${stop ? ", though they stopped the task" : ""}`, async () => {
    const s = await start(); const h = s.h;
    h.core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "wait_rem", at: new Date(h.clock.now() + 30 * MIN).toISOString(), reason: "Look at the site", state: "armed", taskId: ID, said: h.word("remind me to look at the site") } } as never);
    if (stop) await h.runner.interrupt(ID); else s.world.agent.last.end();
    await real();
    expect(waits(h)).toEqual(["Look at the site"]);
    if (stop) expect(truth(h)).toMatchObject({ state: "stopped", left: true, held: {} }); // it isn't what the task waits for
    const n = s.world.agent.read.length;
    await h.minutes(31); await real();
    expect(h.core.log.read({ kinds: ["waiter"], limit: 20 } as never).map((e) => (e.body as { state: string }).state)).toEqual(["armed", "fired"]);
    expect(s.world.agent.read.length).toBe(n);
  });

test("paused until a time, then stopped: the time doesn't start it, and their words bring it back", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  expect(await ongoing(h).act("task", ID, { action: "pause", until: new Date(h.clock.now() + 60 * MIN).toISOString() } as never)).toEqual({ ok: true });
  await h.runner.send(ID, "the title meanwhile", undefined, "user", undefined, undefined, { cause: "person" }); await real();
  await h.runner.interrupt(ID); await real();
  const n = a.read.length;
  s.world.out = true;
  await h.minutes(80); ongoing(h).sweep(); await real(); await h.minutes(15); await real();
  expect(a.read.length).toBe(n);
  expect(truth(h)).toMatchObject({ state: "stopped", held: { name: "CI is green" } });
  await h.runner.send(ID, "go on", undefined, "user", undefined, undefined, { cause: "person" }); await real();
  expect(waits(h)).toEqual(["CI is green"]);
});

test("paused until a time with no Stop: it looks again then", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  await ongoing(h).act("task", ID, { action: "pause", until: new Date(h.clock.now() + 60 * MIN).toISOString() } as never);
  const n = a.read.length;
  s.world.out = true;
  await h.minutes(61); ongoing(h).sweep(); await real(); await h.minutes(6); await real();
  expect(a.read.length).toBe(n + 1);
});

test("a wait the partner sets on a stopped task by its own idea is kept, and it hears that nothing looks", async () => {
  const s = await start(); const h = s.h;
  await h.runner.interrupt(ID); await real();
  h.turn();
  expect(await h.wait()).toMatchObject({ ok: true, held: true, note: expect.stringContaining("not looking") });
  expect(waits(h)).toEqual([]);
  h.turn(h.word("and go on when the build is out"));
  expect(await h.wait()).toMatchObject({ ok: true, waiterId: expect.any(String) });
  expect(waits(h)).toEqual(["the build is out"]);
  expect(await h.core.mcp.call({ role: "partner" } as never, "keep_going", { taskId: ID, condition: "CI is green" })).toMatchObject({ ok: true, held: true });
});

test("nobody's word resumes nothing they stopped: a file's resume, a ring", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  const before = h.word("look at it now");
  await h.runner.interrupt(ID); await real();
  for (const said of [false, before] as const)
    for (const action of ["resume", "run_now"] as const) expect(await ongoing(h).act("task", ID, { action }, said)).toMatchObject({ ok: false, held: true });
  expect(waits(h)).toEqual([]);
  expect(await ongoing(h).act("task", ID, { action: "resume" }, h.word("resume it"))).toEqual({ ok: true });
  expect(waits(h)).toEqual(["CI is green"]);
});

test("their words bring its wait back and it sets the same one again: one wait, one wake", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  await rests(h, a);
  await h.runner.interrupt(ID); await real();
  await h.runner.send(ID, "go on", undefined, "user", undefined, undefined, { cause: "person" }); await real();
  expect(await own(h)).toMatchObject({ ok: true });
  expect(waits(h)).toEqual(["CI is green"]);
  await own(h, { reason: "the tag is there", check: { ...OUT, argv: ["test", "-f", "/tmp/tag"] } });
  expect(waits(h).sort()).toEqual(["CI is green", "the tag is there"]); // another thing is another wait
  a.last.end(); await real();
  h.core.work.waiters.cancel(h.core.work.waiters.views().find((w) => w.reason === "the tag is there")!.waiterId);
  const n = a.read.length;
  s.world.out = true;
  await h.minutes(12); await real();
  expect(a.read.length).toBe(n + 1);
});

test("an older Stop told after a newer one moves nothing back", async () => {
  const s = await start(); const h = s.h;
  const first = h.word("stop it");
  const then = h.word("go on when the build is out");
  await h.runner.interrupt(ID); await real(); // their own tap, after both
  await h.runner.interrupt(ID, { said: first }); await real(); // the partner gets to the first only now
  h.turn(then);
  expect(await h.wait()).toMatchObject({ held: true });
  expect(waits(h)).toEqual([]);
});

test("a default nobody chose doesn't start a task they stopped; their own answer does", async () => {
  const s = await start(); const h = s.h, a = s.world.agent;
  h.say("report", { taskId: ID, state: "needs_input", summary: "Blue or red?", evidence: [], questions: [{ id: "q", text: "Blue or red?", blocking: true, default: "Blue", reversible: true }] });
  a.last.end(); await real();
  await h.runner.interrupt(ID); await real();
  const n = a.read.length;
  await h.minutes(180); await real();
  expect(h.core.log.read({ kinds: ["decision_resolved"], limit: 5 } as never).map((e) => (e.body as { by: string }).by)).toEqual(["default"]);
  expect(a.read.length).toBe(n);
  await h.runner.send(ID, "red", undefined, "user", undefined, undefined, { cause: "person" }); await real();
  expect(a.read.length).toBe(n + 1);
});

// "Stop it, and go on when the build is out": one message, two things.
for (const restart of [false, true])
  for (const first of ["the Stop", "the wait"])
    for (const state of ["at work", "resting on its own wait"])
      test(`one message stops it and says what to go on for, ${first} first, ${state}${restart ? ", over a restart" : ""}`, async () => {
        const s = await start(); let h = s.h; const a = s.world.agent;
        if (state !== "at work") await rests(h, a, { reason: "the hour is over", atISO: new Date(h.clock.now() + 5 * MIN).toISOString() });
        const said = h.word("stop it, and go on when the build is out");
        h.turn(said);
        const stop = async () => { await h.runner.interrupt(ID, { said }); await real(); };
        if (first === "the Stop") await stop();
        expect(await h.wait()).toMatchObject({ ok: true });
        if (first !== "the Stop") await stop();
        if (restart) { h = await s.again(h); await real(); }
        expect(waits(h)).toEqual(["the build is out"]);
        expect(truth(h)).toMatchObject({ state: "waiting" });
        const n = a.read.length;
        await h.minutes(12); await real();
        expect(a.read.length).toBe(n); // the one from before stays held
        s.world.out = true;
        await h.minutes(12); await real();
        expect(a.read[n]).toContain("the build is out");
        expect(h.card().attention).toBe("working");
      });

test("a newer Stop holds what that message asked for too", async () => {
  const s = await start(); const h = s.h;
  const said = h.word("stop it, and go on when the build is out");
  h.turn(said);
  await h.runner.interrupt(ID, { said }); await h.wait(); await real();
  await h.runner.interrupt(ID); await real();
  const n = s.world.agent.read.length;
  s.world.out = true;
  await h.minutes(12); await real();
  expect(s.world.agent.read.length).toBe(n);
  expect(truth(h)).toMatchObject({ state: "stopped", left: true });
});
