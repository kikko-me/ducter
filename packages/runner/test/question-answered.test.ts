// D-PENDING-ANSWER: a question put to a task that is deep in its work. The real core and runner over a scripted
// agent and a fake clock: who answers it, when, once; over a compaction, a restart and an answer that comes late.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime, type ScriptedTurn } from "@botiverse/oar/testing";
import type { AsksBody, Bodies, LogEvent } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort } from "@ducter/protocol/src/internal.ts";
import { FakeClock } from "../../core/src/clock.ts";
import { startCore, type Core } from "../../core/src/core.ts";
import type { DecideQuestion } from "../../core/src/decide.ts";
import { ANSWER_MS } from "../../core/src/straight-answer.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { waitFor } from "./fake-core.ts";

let dir: string;
let stops: (() => unknown)[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "ducter-answered-"))));
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
  rmSync(dir, { recursive: true, force: true });
});

/** As real agents do: what they were told mid-turn is said back at the step they read it, and they may compact. */
const extra: HarnessEvent[] = [];
const echoing = (port: HarnessPort): HarnessPort => ({
  ...port,
  start: async (o) => {
    const s = await port.start(o);
    const told: { input: string; inputId?: string }[] = [];
    return new Proxy(s, {
      get(x, k) {
        if (k === "send") return (text: string, mode: "turn" | "steer", a?: never, b?: never, inputId?: string, c?: never) => (mode === "steer" && told.push({ input: text, ...(inputId ? { inputId } : {}) }), x.send(text, mode, a, b, inputId, c));
        if (k === "events")
          return async function* () {
            for await (const e of x.events()) {
              yield e;
              if (e.tool) for (const w of told.splice(0)) yield { role: "system", raw: { kind: "user_echo", ...w } } as HarnessEvent;
              if (e.tool) yield* extra.splice(0);
            }
          };
        const v = Reflect.get(x, k, x);
        return typeof v === "function" ? v.bind(x) : v;
      },
    });
  },
});

/** One step of the task's long turn at a time: `step()` ends it, `say()` is a piece of its own words. */
function longTurn() {
  let next!: () => void;
  let gate = new Promise<void>((r) => (next = r));
  const says: string[] = [];
  let over = false;
  return {
    step: () => next(),
    say: (text: string) => (says.push(text), next()),
    end: () => ((over = true), next()),
    async run(t: ScriptedTurn) {
      while (!over) {
        await t.tool("Bash", "{}", () => gate);
        gate = new Promise<void>((r) => (next = r));
        await Bun.sleep(5);
        for (const s of says.splice(0)) {
          t.say(s);
          await t.tool("Read", "{}", () => "ok");
        }
      }
      for (const s of says.splice(0)) t.say(s);
    },
  };
}

type Pick = (q: DecideQuestion) => string;
const meaning: Pick = (q) => (q.id.startsWith("asks") ? (/\?|？|explain/.test(q.state) ? "asks" : "no") : q.id.startsWith("adds") ? (q.state.includes("NEW") ? "adds" : "no") : q.options[0]!.id);

function open(clock: FakeClock, script: (t: ScriptedTurn, n: number) => Promise<void> | void, pick: Pick, again = false) {
  const woke: LogEvent[] = [];
  const asked: DecideQuestion[] = [];
  const core: Core = startCore({
    dataDir: join(dir, "data"),
    port: 0,
    batchMs: 5,
    clock,
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" },
    decide: { backend: () => ({ id: "model", read: async (q) => (asked.push(q), { pick: pick(q) }) }) },
  });
  core.setPartner({ onTrigger: (e) => void woke.push(e) });
  registerTaskTools(core);
  let n = 0;
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          if (++n === 1 && !again && JSON.stringify([t.input, t.options]).includes("Find the slow")) return void (await t.tool("mcp__ducter__report_to_main", "{}", () => core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "done", summary: "Read the notes." }) as Promise<unknown>));
          return script(t, n);
        },
      }),
  });
  const runner = createRunner(core, { harness: echoing(port), newId: () => "t1", archiveSweepMs: 0 });
  core.setRunner(runner);
  const stop = async () => {
    await runner.dispose();
    await core.stop();
  };
  stops.push(stop);
  const mine = (seq: number, kinds: string[]) => core.log.read({ stream: "channel", fromSeq: seq + 1, limit: 200, kinds: kinds as never });
  return {
    core, runner, woke, asked, stop,
    say: (text: string, more: Partial<Bodies["user_msg"]> = {}) => core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } }),
    /** Ducter's own words, as the partner says them in the turn it was woken for. */
    partnerSays: (seq: number, text: string) => (core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text, replyTo: seq } }), core.straightHelped!(seq, true)),
    answers: (seq: number) => mine(seq, ["ai_msg"]).map((e) => e.body as Bodies["ai_msg"]).filter((a) => a.replyTo === seq).map((a) => `${a.by ? "task" : "ducter"}: ${a.text}`),
    line: (seq: number) => (mine(seq, ["asks"]).filter((e) => (e.body as AsksBody).msgSeq === seq).at(-1)?.body as AsksBody | undefined)?.lines[0],
    wokeFor: (seq: number) => woke.filter((e) => e.seq === seq).length,
  };
}
type Home = ReturnType<typeof open>;

/** A task in the middle of a long turn of its own. */
async function atWork(clock: FakeClock, turn: ReturnType<typeof longTurn>, pick: Pick = meaning): Promise<Home> {
  const h = open(clock, (t) => turn.run(t), pick);
  await h.runner.openTask({ persona: "default", title: "Why the sorter is slow", brief: "Find the slow part", harness: "claude-code" });
  await h.runner.whenStarted("t1");
  await waitFor(() => !!h.core.tasks.get("t1")?.lastReport, "its first turn");
  await Bun.sleep(20);
  await h.runner.send("t1", "Now measure each part.", "steer", "ducter", undefined, undefined, { cause: "partner" });
  await waitFor(() => h.core.tasks.get("t1")?.residency === "hot", "at work");
  await Bun.sleep(40); // inside its first step, which reads nothing
  h.woke.length = 0;
  return h;
}
const sent = (h: Home, seq: number, as: string) => waitFor(() => h.line(seq)?.straight === as, as);
/** The clock moves past the time, and what that sets off settles. */
const pass = async (clock: FakeClock, ms: number) => (clock.advance(ms), Bun.sleep(30));

test("the shape of 28 December: asked in the middle of a long turn, read at once, and no word for minutes: Ducter answers, once", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Can you explain? I didn't fully get what the problems are.");
  await sent(h, m.seq, "sent");
  extra.push({ role: "system", raw: { kind: "compaction_ended", outcome: "completed" } } as HarnessEvent);
  turn.step(); // it reads them, is compacted at once, and works on without a word
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS - 1000);
  expect(h.wokeFor(m.seq)).toBe(0);
  await pass(clock, 2000);
  expect(h.wokeFor(m.seq)).toBe(1);
  expect(h.line(m.seq)).toMatchObject({ straight: "read", helps: true, taskId: "t1" });
  expect(h.core.straightHelps!(m.seq)).toMatchObject({ taskId: "t1" });
  h.partnerSays(m.seq, "Two things: it reads every file twice, and it sorts before it filters.");
  expect(h.line(m.seq)).toEqual({ words: "Why the sorter is slow", taskId: "t1", state: "done", straight: "answered" });
  // What the task says later on the same is not said again, and its own end is told as any other.
  turn.say("As for the question: it reads every file twice and sorts before it filters.");
  await Bun.sleep(60);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "its turn is over");
  await pass(clock, 3_600_000);
  expect(h.answers(m.seq)).toEqual(["ducter: Two things: it reads every file twice, and it sorts before it filters."]);
  expect(h.wokeFor(m.seq)).toBe(1);
});

test("still in one long command, the words not even read: Ducter answers all the same, and the line says they aren't seen yet", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Is the third one in? And use two decimals from now on.");
  await sent(h, m.seq, "sent");
  await pass(clock, ANSWER_MS + 1);
  expect(h.wokeFor(m.seq)).toBe(1);
  h.partnerSays(m.seq, "It is measuring that one now.");
  expect(h.line(m.seq)).toMatchObject({ straight: "sent" });
  expect(h.line(m.seq)!.helps).toBeUndefined();
  turn.step();
  await sent(h, m.seq, "answered");
  // What only the task knew comes from it, once.
  turn.say("NEW: the third is in, 69.50.");
  await waitFor(() => h.answers(m.seq).length === 2, "the rest of the answer");
  turn.say("NEW: and the fourth is 80.10.");
  await Bun.sleep(60);
  expect(h.answers(m.seq)).toEqual(["ducter: It is measuring that one now.", "task: NEW: the third is in, 69.50."]);
  turn.end();
});

test("an instruction is owed doing, not an answer: nobody is woken, however long it takes", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Use two decimals from now on.");
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS * 20);
  expect(h.wokeFor(m.seq)).toBe(0);
  expect(h.asked.filter((q) => q.id.startsWith("asks"))).toHaveLength(1);
  expect(h.line(m.seq)).toMatchObject({ straight: "read" });
  turn.end();
});

test("answered in time by the task: nothing else happens", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Which one is ahead?");
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  turn.say("The second, by three points.");
  await sent(h, m.seq, "answered");
  await pass(clock, ANSWER_MS * 3);
  expect(h.answers(m.seq)).toEqual(["task: The second, by three points."]);
  expect(h.wokeFor(m.seq)).toBe(0);
  expect(h.asked.some((q) => q.id.startsWith("asks"))).toBe(false);
  turn.end();
});

test("the task answers while Ducter is about to: its words wait, and one of the two is shown", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const ask = async (text: string) => {
    const m = h.say(text);
    await sent(h, m.seq, "sent");
    turn.step();
    await sent(h, m.seq, "read");
    await pass(clock, ANSWER_MS + 1);
    expect(h.wokeFor(m.seq)).toBe(1);
    turn.say("The second one, by three points."); // before Ducter's words are out
    await Bun.sleep(60);
    expect(h.answers(m.seq)).toEqual([]);
    return m;
  };
  const a = await ask("Which one is ahead?");
  h.partnerSays(a.seq, "The second, three points up.");
  await Bun.sleep(30);
  expect(h.answers(a.seq)).toEqual(["ducter: The second, three points up."]);
  // Ducter was busy with something else and only now comes to it: the task's words are the answer, and it has no turn.
  const b = await ask("And which one is ahead now?");
  expect(h.core.straightStill!(b.seq)).toBe(false);
  expect(h.answers(b.seq)).toEqual(["task: The second one, by three points."]);
  // Ducter can't answer at all (its AI is out): the task's words don't wait for it for ever.
  const c = await ask("Which one is it by now?");
  await pass(clock, 90_001);
  expect(h.answers(c.seq)).toEqual(["task: The second one, by three points."]);
  expect(h.core.straightStill!(c.seq)).toBe(false);
  // Ducter finds nothing to answer: the message stays the task's, and what it says is the answer.
  const d = await ask("Who is ahead?");
  h.core.straightHelped!(d.seq, false);
  expect(h.answers(d.seq)).toEqual(["task: The second one, by three points."]);
  turn.end();
});

test("a restart in the middle: still owed, asked for once by the new home; one from last week isn't dug out", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const old = h.say("Which one was first?");
  await sent(h, old.seq, "sent");
  turn.step();
  await sent(h, old.seq, "read");
  clock.advance(1000);
  await h.stop(); // in the middle of its turn
  stops.length = 0;
  const again = open(clock, (t) => longTurn().run(t), meaning, true);
  await pass(clock, 14_000);
  expect(again.wokeFor(old.seq)).toBe(0);
  await pass(clock, ANSWER_MS);
  expect(again.wokeFor(old.seq)).toBe(1);
  await again.stop();
  stops.length = 0;
  // Ducter owes it by the Log now: its own start finds it (partner/test/question-helped.test.ts), core asks no second time.
  const third = open(clock, (t) => longTurn().run(t), meaning, true);
  await pass(clock, ANSWER_MS * 2);
  expect(third.wokeFor(old.seq)).toBe(0);
  expect(third.core.straightHelps!(old.seq)).toMatchObject({ taskId: "t1" });
  // Taken back to before it was asked for, and a week goes by.
  third.core.log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq: old.seq, taskId: "t1", title: "Why the sorter is slow", by: "read" } });
  await third.stop();
  stops.length = 0;
  clock.advance(7 * 86_400_000);
  const late = open(clock, (t) => longTurn().run(t), meaning, true);
  await pass(clock, ANSWER_MS * 2);
  expect(late.wokeFor(old.seq)).toBe(0);
});

test("let go of before it heard them: what they asked to have done comes to Ducter, with the question marked answered", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Is the third one in? And use two decimals from now on.");
  await sent(h, m.seq, "sent");
  await pass(clock, ANSWER_MS + 1);
  h.partnerSays(m.seq, "It is measuring that one now.");
  void h.runner.drop("t1");
  turn.end();
  await waitFor(() => h.wokeFor(m.seq) === 2, "given back");
  expect(h.core.straightHelps!(m.seq)).toEqual({ unheard: true });
});

test("a question about a task they stopped: Ducter answers it and the task stays stopped; an instruction starts it", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn, (q) => (q.id.startsWith("asks") && q.state.includes("go on") ? "both" : meaning(q)));
  await h.runner.interrupt("t1");
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency !== "hot" && !!h.core.tasks.stopOf("t1"), "stopped");
  const starts = () => h.core.log.read({ stream: "task:t1", kinds: ["task_state"], limit: 200 }).filter((e) => (e.body as Bodies["task_state"]).residency === "hot").length;
  const before = starts();
  const heard = () => h.core.log.read({ stream: "task:t1", kinds: ["task_event"], limit: 200 }).filter((e) => (e.body as Bodies["task_event"]).clientId?.startsWith("straight:")).length;
  const m = h.say("Which one was ahead when it stopped?");
  await waitFor(() => h.wokeFor(m.seq) === 1, "Ducter's");
  expect(h.core.straightHelps!(m.seq)).toMatchObject({ taskId: "t1", stopped: true });
  h.partnerSays(m.seq, "The second.");
  await pass(clock, ANSWER_MS * 3);
  expect([heard(), starts(), h.wokeFor(m.seq), h.core.tasks.stopOf("t1")?.why]).toEqual([0, before, 1, "stop"]);
  turn.say("The second. Going on.");
  const g = h.say("Which was it? And go on with the rest.");
  await waitFor(() => heard() === 1, "the task has it");
  await waitFor(() => h.core.log.read({ stream: "channel", fromSeq: g.seq + 1, limit: 50, kinds: ["ai_msg"] }).length === 1, "its own answer");
  expect([h.wokeFor(g.seq), h.core.tasks.stopOf("t1")]).toEqual([0, undefined]);
});

test("whose words they are asked about is told to the reader as a fact of the Log", async () => {
  const clock = new FakeClock();
  const h = await atWork(clock, longTurn(), (q) => (q.door === "work" ? "ducter" : meaning(q)));
  const advice = h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "I'd fix the double read first.", aboutTask: "t1" } });
  const own = h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "The filter runs last.", by: { taskId: "t1" } } });
  const reply = (seq: number, quote: string) => ({ seq, from: "partner" as const, kind: "message" as const, quote, ts: new Date(clock.now()).toISOString() });
  const a = h.say("Can you explain?", { reply: reply(advice.seq, "I'd fix the double read first.") });
  await waitFor(() => h.wokeFor(a.seq) === 1, "Ducter's");
  h.say("Why last?", { reply: reply(own.seq, "The filter runs last.") });
  await waitFor(() => h.asked.length === 2, "read");
  expect(h.asked[0]!.state).toContain(`They pressed Reply on what Ducter itself said: "I'd fix the double read first."`);
  expect(h.asked[0]!.state).toContain("- Ducter, about A: I'd fix the double read first.");
  expect(h.asked[0]!.state).toContain("- A itself said: The filter runs last.");
  expect(h.asked[1]!.state).toContain(`They pressed Reply on what A itself said: "The filter runs last."`);
});
