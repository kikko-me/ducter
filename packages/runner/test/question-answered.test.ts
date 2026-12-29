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
import { DECIDE_BUDGET, type DecideQuestion } from "../../core/src/decide.ts";
import { ANSWER_MS, OPENER_MS } from "../../core/src/straight-answer.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { helpLine } from "../../partner/src/render.ts";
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

type Pick = (q: DecideQuestion) => string | Promise<string>;
/** The answers in these tests have "point" in them; "Looking now." and the like don't. */
const settles = (q: DecideQuestion) => {
  const [asked, said] = [q.state.split("SHOWN:")[0]!, q.state.split("SHOWN:")[1]!.split(/\n\n(?=p\d)/)];
  if (!/\?|explain/.test(asked)) return "no";
  const at = said.findIndex((t) => /point|NEW|69\.50/.test(t));
  return at < 0 ? "open" : at === 0 ? "shown" : `p${at}`;
};
const meaning = (q: DecideQuestion): string => (q.id.startsWith("settles") ? settles(q) : q.id.startsWith("asks") ? (/\?|？|explain/.test(q.state) ? "asks" : "no") : q.options[0]!.id);

function open(clock: FakeClock, script: (t: ScriptedTurn, n: number) => Promise<void> | void, pick: Pick, again = false) {
  const woke: LogEvent[] = [];
  const asked: DecideQuestion[] = [];
  const core: Core = startCore({
    dataDir: join(dir, "data"),
    port: 0,
    batchMs: 5,
    clock,
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" },
    decide: { backend: () => ({ id: "model", read: async (q) => (asked.push(q), { pick: await pick(q) }) }) },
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
  const starts: HarnessPort = { ...port, start: async (o) => (hang ? new Promise<never>(() => {}) : port.start(o)) };
  const runner = createRunner(core, { harness: echoing(starts), newId: () => "t1", archiveSweepMs: 0 });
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
  // The task's own answer is shown when it comes, also where it says the same; its end is told as any other.
  turn.say("As for the question: it reads every file twice and sorts before it filters.");
  await Bun.sleep(60);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "its turn is over");
  await pass(clock, 3_600_000);
  expect(h.answers(m.seq)).toEqual(["ducter: Two things: it reads every file twice, and it sorts before it filters.", "task: As for the question: it reads every file twice and sorts before it filters."]);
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
  // What only the task knew comes from it when its turn ends, as it always did.
  turn.say("Now I'm reading the fourth.");
  await Bun.sleep(40);
  turn.say("NEW: the third is in, 69.50.");
  await Bun.sleep(60);
  expect(h.answers(m.seq)).toHaveLength(1);
  turn.end();
  await waitFor(() => h.answers(m.seq).length === 2, "the rest of the answer");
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
  expect(h.asked.filter((q) => q.door === "reply").map((q) => q.id)).toEqual(["settles.v4"]);
  turn.end();
});

/** Asked mid-turn, and its first words are out. */
async function heard(h: Home, turn: ReturnType<typeof longTurn>, text: string, first: string) {
  const m = h.say(text);
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  turn.say(first);
  await waitFor(() => h.answers(m.seq).length === 1, "its first words");
  return m;
}
const looks = (h: Home) => h.asked.filter((q) => q.id.startsWith("settles")).length;

test("\"Looking now.\" and then nothing: shown at once, stays, and Ducter answers when the time is up", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  expect(h.line(m.seq)).toMatchObject({ straight: "answered" });
  turn.say("Running the next set.");
  await Bun.sleep(60);
  await pass(clock, ANSWER_MS - 1000);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([0, 0]);
  await pass(clock, 2000);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([1, 1]);
  expect(h.line(m.seq)).toMatchObject({ straight: "read", helps: true });
  expect(h.core.straightHelps!(m.seq)).toMatchObject({ taskId: "t1", said: "Looking now." });
  h.partnerSays(m.seq, "Not known yet: it is on the third of five.");
  turn.say("NEW: the second, by three points.");
  turn.end();
  await waitFor(() => h.answers(m.seq).length === 3, "what only it knew");
  expect(h.answers(m.seq)).toEqual(["task: Looking now.", "ducter: Not known yet: it is on the third of five.", "task: NEW: the second, by three points."]);
  turn.end();
});

test("\"Looking now.\" and the answer half a minute later: that piece is shown, and Ducter has no turn", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  await pass(clock, 30_000);
  turn.say("The second, by three points.");
  await Bun.sleep(60);
  turn.say("Going on with the fourth.");
  await Bun.sleep(60);
  await pass(clock, 16_000);
  expect(h.answers(m.seq)).toEqual(["task: Looking now.", "task: The second, by three points."]);
  await pass(clock, ANSWER_MS * 4);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([0, 1]);
  turn.end();
});

test("its turn ends before the time is up: looked at then, once", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  turn.say("The numbers are in the notes.");
  await Bun.sleep(60);
  turn.end();
  await waitFor(() => h.wokeFor(m.seq) === 1, "Ducter's");
  await pass(clock, ANSWER_MS * 2);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([1, 1]);
  expect(h.answers(m.seq)[0]).toBe("task: Looking now.");
});

test("an instruction and \"On it.\": looked at once, nobody is woken", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await heard(h, turn, "Use two decimals from now on.", "On it.");
  await pass(clock, ANSWER_MS * 3);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([0, 1]);
  expect(h.answers(m.seq)).toEqual(["task: On it."]);
  turn.end();
});

test("a polite instruction taken for a question with no answer yet: read once more by itself, nobody is woken", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn, (q) => (q.id.startsWith("settles") ? "open" : q.id.startsWith("asks") ? "no" : meaning(q)));
  const m = await heard(h, turn, "Could you make the prices a bit bigger?", "On it.");
  await pass(clock, ANSWER_MS * 3);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([0, 1]);
  turn.end();
});

test("nobody can read whether the first words answer: Ducter does, and they stay", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn, (q) => {
    if (q.id.startsWith("settles")) throw new Error("limit reached");
    return meaning(q);
  });
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  await pass(clock, ANSWER_MS + 1);
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([0, 1]);
  await pass(clock, 15_000); // tried once more
  expect([h.wokeFor(m.seq), looks(h)]).toEqual([1, 2]);
  expect(h.answers(m.seq)).toEqual(["task: Looking now."]);
  // It finds nothing to say: the first words are what they have.
  h.core.straightHelped!(m.seq, true);
  expect(h.line(m.seq)).toMatchObject({ straight: "answered" });
  await pass(clock, ANSWER_MS * 3);
  expect(h.wokeFor(m.seq)).toBe(1);
  turn.end();
});

test("the first words come while it is being looked at: they are read too, before anyone is woken", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  let go!: () => void;
  const slow = new Promise<void>((r) => (go = r));
  const h = await atWork(clock, turn, ((q: DecideQuestion) => (q.id.startsWith("asks") ? slow.then(() => "asks") : meaning(q))) as unknown as Pick);
  const m = h.say("Which one is ahead?");
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  turn.say("The second, by three points.");
  await Bun.sleep(60);
  expect(h.answers(m.seq)).toEqual([]); // one thing after another: it waits behind the reading
  go();
  await waitFor(() => h.answers(m.seq).length === 1, "its answer");
  await Bun.sleep(60);
  await pass(clock, ANSWER_MS);
  expect([h.wokeFor(m.seq), h.answers(m.seq)]).toEqual([0, ["task: The second, by three points."]]);
  turn.end();
});

test("a restart between the first words and the look: looked at by the new home", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  clock.advance(1000);
  await h.stop();
  stops.length = 0;
  const again = open(clock, (t) => longTurn().run(t), meaning, true);
  await pass(clock, ANSWER_MS);
  expect([again.wokeFor(m.seq), again.answers(m.seq)]).toEqual([1, ["task: Looking now."]]);
  expect(again.core.straightHelps!(m.seq)).toMatchObject({ said: "Looking now." });
});

test("the task answers after Ducter was asked: before Ducter begins, while it writes, after it had nothing to say: shown at once", async () => {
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
    return m;
  };
  const a = await ask("Which one is ahead?");
  turn.say("The second one, by three points.");
  await Bun.sleep(60);
  expect(h.answers(a.seq)).toEqual(["task: The second one, by three points."]);
  expect(h.core.straightStill!(a.seq)).toBe(false); // no turn of Ducter's
  const b = await ask("And which one is ahead now?");
  expect(h.core.straightStill!(b.seq)).toBe(true);
  turn.say("Still the second, by three points.");
  await Bun.sleep(60);
  expect(h.answers(b.seq)).toEqual(["task: Still the second, by three points."]);
  h.core.straightHelped!(b.seq, false); // that turn broke off: nothing is left for another
  expect(h.core.straightStill!(b.seq)).toBe(false);
  // Ducter finds nothing to say.
  const c = await ask("Which one is it by now?");
  expect(h.core.straightStill!(c.seq)).toBe(true);
  h.core.straightHelped!(c.seq, true);
  turn.say("The first, by a point.");
  await Bun.sleep(60);
  expect(h.answers(c.seq)).toEqual(["task: The first, by a point."]);
  await finish(h, turn);
  expect(h.answers(c.seq)).toHaveLength(1);
});

test("a correction of what Ducter said, short, and nobody can read it: shown", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn, (q) => {
    if (q.id.startsWith("settles")) throw new Error("timed out");
    return meaning(q);
  });
  const m = h.say("Which one is ahead?");
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  h.partnerSays(m.seq, "The second.");
  turn.say("No, the first.");
  await waitFor(() => h.answers(m.seq).length === 2, "the correction");
  expect(h.answers(m.seq)).toEqual(["ducter: The second.", "task: No, the first."]);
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
  expect(h.core.straightHelps!(m.seq)).toEqual({ unheard: true, answered: true });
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

// ---------- Words never swallowed, one thing after another (the independent check of the first rule) ----------

/** No first words are ever taken for an answer here. */
const plain = (q: DecideQuestion): string => (q.id.startsWith("settles") ? q.options[0]!.id : meaning(q));
const heardBy = (h: Home) => h.core.log.read({ stream: "task:t1", kinds: ["task_event"], limit: 300 }).filter((e) => (e.body as Bodies["task_event"]).clientId?.startsWith("straight:")).length;
/** Asked, read by the task, 45 s gone, Ducter woken. */
async function owed(h: Home, clock: FakeClock, turn: ReturnType<typeof longTurn>, text: string) {
  const m = h.say(text);
  await sent(h, m.seq, "sent");
  turn.step();
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  expect(h.wokeFor(m.seq)).toBe(1);
  return m;
}

test("A short answer after 'not known yet' is shown", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, plain);
  const m = await owed(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "That isn't known yet; it is still measuring.");
  turn.say("Yes, it's in: 69.50.");
  await Bun.sleep(80);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await pass(clock, 600_000);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("A short answer while Ducter can't answer (its AI is out) is shown", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await owed(h, clock, turn, "Is the third one in?");
  turn.say("Yes, it's in: 69.50.");
  await Bun.sleep(60);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await pass(clock, 600_000);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("Two questions, one late answer to both: said once", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const a = h.say("Is the third one in?"), b = h.say("And how long still?");
  await sent(h, a.seq, "sent"); await sent(h, b.seq, "sent");
  turn.step();
  await sent(h, b.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  h.partnerSays(b.seq, "Neither is known yet."); h.core.straightHelped!(a.seq, true);
  turn.say("NEW: the third is in, 69.50, and it is ten more minutes.");
  await Bun.sleep(80);
  turn.end();
  await Bun.sleep(120);
  const all = [...h.answers(a.seq), ...h.answers(b.seq)].filter((x) => x.startsWith("task"));
  expect(all).toHaveLength(1);
});
test("One answered by Ducter, a later one still the task's: its one piece is said once", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const a = await owed(h, clock, turn, "Is the third one in?");
  h.partnerSays(a.seq, "Not known yet.");
  const b = h.say("And how long still?");
  await sent(h, b.seq, "sent");
  turn.step();
  await sent(h, b.seq, "read");
  turn.say("NEW: the third is in, 69.50, and it is ten more minutes.");
  await Bun.sleep(80);
  const all = [...h.answers(a.seq), ...h.answers(b.seq)].filter((x) => x.startsWith("task"));
  turn.end();
  expect(all).toHaveLength(1);
});
test("Two questions, the task answers while Ducter is busy elsewhere: said once", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const a = h.say("Is the third one in?"), b = h.say("And how long still?");
  await sent(h, a.seq, "sent"); await sent(h, b.seq, "sent");
  turn.step();
  await sent(h, b.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  turn.say("The third is in, 69.50, and it is ten more minutes.");
  await Bun.sleep(60);
  h.core.straightStill!(a.seq); h.core.straightStill!(b.seq);
  const all = [...h.answers(a.seq), ...h.answers(b.seq)];
  turn.end();
  expect(all).toHaveLength(1);
});
test("The result, then the turn ends while it is still being read (2 s for a real model)", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, async (q) => (q.id.startsWith("settles") ? (await Bun.sleep(150), plain(q)) : plain(q)));
  const m = await owed(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "That isn't known yet.");
  turn.say("NEW: the third is in, 69.50, slower than the second.");
  await Bun.sleep(30);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await Bun.sleep(400);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("The task says two pieces while Ducter answers: the second one is the result", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await owed(h, clock, turn, "Is the third one in?");
  turn.say("I'm looking at the third one now, one moment.");
  await Bun.sleep(40);
  turn.say("NEW: the third is in, 69.50, slower than the second.");
  await Bun.sleep(40);
  h.partnerSays(m.seq, "That isn't known yet.");
  await Bun.sleep(40);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await Bun.sleep(80);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("Four remarks about the work, then the result", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await owed(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "That isn't known yet.");
  for (const n of ["first", "second", "next", "last"]) { turn.say(`Now I'm reading the ${n} file of the sorter.`); await Bun.sleep(30); }
  turn.say("NEW: the third is in, 69.50, slower than the second.");
  await Bun.sleep(60);
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await Bun.sleep(60);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("Let go of unheard BEFORE Ducter answered (it was busy): it isn't told it has answered", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Is the third one in?");
  await sent(h, m.seq, "sent");
  await pass(clock, ANSWER_MS + 1);
  void h.runner.drop("t1");
  turn.end();
  await waitFor(() => h.wokeFor(m.seq) === 2, "given back");
  expect(h.answers(m.seq)).toEqual([]);
  expect(helpLine(h.core.straightHelps!(m.seq), () => "dropped")).not.toContain("You have answered");
});
test("A stopped task, 'go on', and the second read times out: it goes on", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, (q) => { if (q.id.startsWith("asks")) throw new Error("timed out"); return plain(q); });
  await h.runner.interrupt("t1");
  turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency !== "hot" && !!h.core.tasks.stopOf("t1"), "stopped");
  const m = h.say("Go on with the rest, please.");
  await Bun.sleep(150);
  const helps = h.core.straightHelps!(m.seq);
  expect({ heard: heardBy(h), refusedToPartner: !!helps?.stopped }).not.toEqual({ heard: 0, refusedToPartner: true });
});
test("Its own turn ends with the answer and the read times out", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, (q) => { if (q.id.startsWith("settles")) throw new Error("timed out"); return plain(q); });
  const m = await owed(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "That isn't known yet.");
  turn.say("NEW: the third is in, 69.50, slower than the second."); turn.end();
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over");
  await Bun.sleep(80);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
});
test("'both', moved to Ducter by hand while it answers: somebody has the instruction", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await owed(h, clock, turn, "Is the third one in? And add a table to the weekly note.");
  await h.core.straightMove!(m.seq); // Ducter's turn is under way, told the task does it
  h.partnerSays(m.seq, "Not known yet.");
  await Bun.sleep(40);
  turn.end();
  expect(h.wokeFor(m.seq)).toBe(2);
});
test("An instruction with the reader out (limits): nobody woken", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, (q) => { if (q.id.startsWith("asks")) throw new Error("limit"); return plain(q); });
  const m = h.say("Use two decimals from now on.");
  await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  const n = h.wokeFor(m.seq); turn.end();
  expect(n).toBe(0);
});
test("'both', and the task fails: Ducter isn't told the task still does it", async () => {
  expect(helpLine({ taskId: "t1", title: "x" }, () => "failed")).not.toContain("does what they ask to have done");
});
test("A finished task asked to look into something for a minute: no extra Ducter turn", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = open(clock, (t) => turn.run(t), plain);
  await h.runner.openTask({ persona: "default", title: "Why the sorter is slow", brief: "Find the slow part", harness: "claude-code" });
  await h.runner.whenStarted("t1");
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm" && !!h.core.tasks.get("t1")?.lastReport, "done");
  h.woke.length = 0;
  const m = h.say("Can you check why the third one is slower?");
  await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  const n = h.wokeFor(m.seq); turn.end();
  expect(n).toBe(0);
});

test("It failed, or was let go of, before it answered: Ducter has the question at once, not when the time is up", async () => {
  for (const as of ["failed", "dropped"] as const) {
    const turn = longTurn();
    const h = await atWork(new FakeClock(), turn, plain);
    const m = h.say("Which one is ahead?");
    await sent(h, m.seq, "sent");
    turn.step();
    await sent(h, m.seq, "read");
    h.core.tasks.setState("t1", as, "parked", "gone");
    await waitFor(() => h.wokeFor(m.seq) === 1, `Ducter's, ${as}`);
    turn.end();
    await Promise.all(stops.splice(0).map((s) => s()));
    rmSync(dir, { recursive: true, force: true });
    dir = mkdtempSync(join(tmpdir(), "ducter-answered-"));
  }
});

test("A turn's end that waits behind a slow read is about that turn, not the next one", async () => {
  const clock = new FakeClock();
  const [first, second, third] = [longTurn(), longTurn(), longTurn()];
  let on = first;
  let go!: () => void;
  const slow = new Promise<void>((r) => (go = r));
  const h = await atWork(clock, { ...first, run: (t) => on.run(t) }, async (q) => (q.id.startsWith("settles") && (await slow), meaning(q)));
  const idle = () => waitFor(() => h.core.tasks.get("t1")?.residency !== "hot", "its turn over");
  first.end();
  await idle();
  on = second;
  const a = h.say("Which one is ahead?");
  await sent(h, a.seq, "read");
  second.say("Looking now.");
  await waitFor(() => h.answers(a.seq).length === 1, "its first words");
  await pass(clock, OPENER_MS + 1); // being read, and that takes long
  second.say("The second one, by three points.");
  await Bun.sleep(40);
  second.end();
  await idle();
  on = third; // says nothing at all
  const b = h.say("And which one is last?");
  await waitFor(() => !!h.core.tasks.get("t1") && h.line(b.seq)?.straight === "read", "read");
  go();
  await waitFor(() => h.answers(a.seq).length === 2, "the first one's answer");
  await Bun.sleep(80);
  expect([h.line(b.seq)?.straight, h.wokeFor(b.seq)]).toEqual(["read", 0]); // its own turn is still on
  third.end();
  await idle();
  await waitFor(() => h.wokeFor(b.seq) === 1, "Ducter's: nobody answered the second");
  expect(h.answers(a.seq)).toEqual(["task: Looking now.", "task: The second one, by three points."]);
  expect(h.answers(b.seq)).toEqual([]);
});

test("What it says between its first words and the answer stays on its card, whatever a reading would say", async () => {
  const clock = new FakeClock();
  const turn = longTurn();
  const h = await atWork(clock, turn, meaning);
  const m = await heard(h, turn, "Which one is ahead?", "Looking now.");
  turn.say("Reading the third set.");
  await Bun.sleep(40);
  turn.say("The second one, by three points.");
  await Bun.sleep(40);
  turn.say("Starting the fourth.");
  await Bun.sleep(40);
  await pass(clock, ANSWER_MS + 1);
  await finish(h, turn);
  expect(h.answers(m.seq)).toEqual(["task: Looking now.", "task: The second one, by three points."]);
  expect(h.wokeFor(m.seq)).toBe(0);
});

// ---------- On a clock that moves by itself, over long turns (the second independent check) ----------

async function ask1(h: Home, clock: FakeClock, turn: ReturnType<typeof longTurn>, text: string) {
  const m = h.say(text);
  await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  expect(h.wokeFor(m.seq)).toBe(1);
  return m;
}
const finish = async (h: Home, turn: ReturnType<typeof longTurn>) => { turn.end(); await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "over"); await Bun.sleep(80); };
/** Time passes by itself, as at home; `advance` jumps. */
class Running extends FakeClock {
  set = 0; private from = Date.now();
  override now() { return super.now() + Date.now() - (this.from ?? Date.now()); }
  override setTimeout(fn: () => void, ms: number) { this.set++; const id = super.setTimeout(fn, ms); if (ms < 5) setTimeout(() => this.advance(0), 1); return id; }
}
test("An hour of remarks after Ducter's answer isn't poured into the conversation", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  await Bun.sleep(30);
  clock.advance(1); 
  for (let i = 0; i < 45; i++) { turn.say(`Now I'm reading part ${i} of the sorter, then I run its small test once more to see.`); await Bun.sleep(12); }
  await pass(clock, 3_600_000);
  expect(h.answers(m.seq)).toEqual(["ducter: Not known yet."]);
  turn.say("All parts are measured."); await finish(h, turn); // what came of it is said, that alone
  expect(h.answers(m.seq)).toEqual(["ducter: Not known yet.", "task: All parts are measured."]);
});
test("One result among them: that is shown, not every remark with it", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  for (let i = 0; i < 20; i++) { turn.say(`Now I'm reading part ${i} of the sorter.`); await Bun.sleep(12); }
  turn.say("NEW: the third is in, 69.50.");
  await Bun.sleep(30);
  h.core.straightStill!(m.seq); h.partnerSays(m.seq, "Not known yet.");
  await Bun.sleep(60); await pass(clock, 60_000); await finish(h, turn);
  const t = h.answers(m.seq).filter((a) => a.startsWith("task")).join("\n");
  expect((t.match(/reading part/g) ?? []).length).toBeLessThan(3);
});
test("The task speaks while Ducter's turn is under way: nothing spins", async () => {
  const clock = new Running(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  expect(h.core.straightStill!(m.seq)).toBe(true);
  turn.say("I'm looking at the third one now, one moment."); await Bun.sleep(50);
  const a = clock.set; const cpu = process.cpuUsage(); await Bun.sleep(1000); const n = clock.set - a; const c = process.cpuUsage(cpu);
  h.partnerSays(m.seq, "Not known yet."); await finish(h, turn);
  expect(n).toBeLessThan(20);
});
test("The same, and the task is let go of unheard: Ducter knows it answered both", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const a = h.say("Is the third one in?"), b = h.say("And how long still?");
  await sent(h, a.seq, "sent"); await sent(h, b.seq, "sent");
  await pass(clock, ANSWER_MS + 1);
  h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "It is measuring the third; ten minutes.", replyTo: b.seq } });
  h.core.straightHelped!(a.seq, true); h.core.straightHelped!(b.seq, true);
  void h.runner.drop("t1"); turn.end();
  await waitFor(() => h.wokeFor(a.seq) === 2, "back");
  expect(h.core.straightHelps!(a.seq)).toMatchObject({ unheard: true, answered: true });
});
for (const helped of [false, true]) test(`A long silent stretch (5,000 steps), then the answer${helped ? ", after Ducter's" : ""}`, async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Is the third one in?");
  await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  if (helped) await pass(clock, ANSWER_MS + 1), h.partnerSays(m.seq, "Not known yet.");
  for (let i = 0; i < 5001; i++) h.core.log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "tool", tool: { name: "Bash", input: "x", ok: true } } as never });
  turn.say("NEW: the third is in, 69.50."); await Bun.sleep(100); await pass(clock, 600_000);
  await finish(h, turn); await pass(clock, 600_000);
  expect(h.answers(m.seq).join("|")).toContain("69.50");
}, 30000);
test("An answer in two pieces after 'Looking now.': both are shown", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn, (q) => (q.id.startsWith("settles") ? q.options.findLast((o) => o.id.startsWith("p1"))!.id : meaning(q)));
  const m = h.say("Is the third one in, and why is it slower?");
  await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  turn.say("Looking now."); await Bun.sleep(40);
  turn.say("The third is in, three points down."); await Bun.sleep(40);
  turn.say("It is slower because it sorts before it filters; RESULT."); await Bun.sleep(40);
  await pass(clock, ANSWER_MS + 1); await finish(h, turn);
  expect(h.answers(m.seq).join("|")).toMatch(/points down\.[^|]*RESULT/s);
});
test("Two hours, a remark every 20 s, every reading right", async () => {
  const clock = new FakeClock(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet."); await Bun.sleep(20);
  for (let i = 0; i < 360; i++) { turn.say(`Now I'm reading part ${i} of the sorter, then I run its small test once more to see.`); await Bun.sleep(9); clock.advance(20_000); }
  await Bun.sleep(100);
  expect(h.answers(m.seq)).toEqual(["ducter: Not known yet."]);
  expect(h.asked.length).toBeLessThan(16); // a day has a limit on readings, for the whole home
  await finish(h, turn);
}, 40000);
test("Nothing spins while Ducter answers, on a task with 4000 steps since the question", async () => {
  const clock = new Running(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  for (let i = 0; i < 4000; i++) h.core.log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "tool", tool: { name: "Bash", input: "x", ok: true } } as never });
  h.core.straightStill!(m.seq);
  turn.say("I'm looking at the third one now, one moment."); await Bun.sleep(100);
  const cpu = process.cpuUsage(); const t0 = Date.now(); await Bun.sleep(1000); const c = process.cpuUsage(cpu); const ms = Date.now() - t0;
  expect((c.user + c.system) / 1000 / ms).toBeLessThan(0.3);
  h.partnerSays(m.seq, "Not known yet."); await finish(h, turn);
}, 40000);
test("a minute with a question, remarks, Ducter's long turn and a late answer: few timers, few readings", async () => {
  const clock = new Running(), turn = longTurn();
  const h = await atWork(clock, turn);
  const m = h.say("Is the third one in?");
  await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  const timers = clock.set, readings = h.asked.length;
  turn.say("Looking now.");
  for (let s = 0; s < 60; s++) {
    if (s % 3 === 0) turn.say(`Reading part ${s}.`);
    if (s === 48) h.core.straightStill!(m.seq);
    clock.advance(1_000);
    await Bun.sleep(12);
  }
  expect(clock.set - timers).toBeLessThan(40); // the home's own among them: one a second and a few
  expect(h.asked.length - readings).toBeLessThan(6); // once Ducter was asked, 15 s apart, then more
  h.partnerSays(m.seq, "Not known yet.");
  await finish(h, turn);
}, 20_000);

test("the turn's end closes a question Ducter has answered: what the next turn says isn't put under it", async () => {
  const clock = new FakeClock();
  const [first, second] = [longTurn(), longTurn()];
  let on = first;
  const h = await atWork(clock, { ...first, run: (t) => on.run(t) });
  const m = await ask1(h, clock, first, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  await finish(h, first);
  expect(h.core.log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0 }).at(-1)!.body).toMatchObject({ msgSeq: m.seq, answered: true });
  expect((h.core.log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0 }).at(-1)!.body as Bodies["straight"]).helps).toBeUndefined();
  on = second;
  await h.runner.send("t1", "Now tidy the notes.", "steer", "ducter", undefined, undefined, { cause: "partner" });
  await waitFor(() => h.core.tasks.get("t1")?.residency === "hot", "at work again");
  second.say("NEW: the notes are tidy.");
  await Bun.sleep(40);
  await finish(h, second);
  expect(h.answers(m.seq)).toEqual(["ducter: Not known yet."]);
});

// ---------- Ducter's word fills the silence, the task's answer still comes (the third independent check) ----------

let hang = false; // an agent that never starts
const all = (h: Home, from: number) => h.core.log.read({ stream: "channel", fromSeq: from + 1, limit: 200, kinds: ["ai_msg"] }).map((e) => e.body as Bodies["ai_msg"]).map((a) => `${a.by ? "task" : "ducter"}: ${a.text}`);
test("Ducter: not known yet; the task's real answer, then an hour more, ending on other words", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  const helps = h.wokeFor(m.seq) === 1 && !!h.core.straightHelped;
  if (helps) { h.core.straightStill!(m.seq); h.partnerSays(m.seq, "Not known yet, it is measuring."); }
  await pass(clock, 30_000);
  turn.say("To your question: the third one is in, 69.50 points."); await Bun.sleep(60);
  expect(all(h, m.seq).join("|")).toContain("69.50"); // at once
  await pass(clock, 3_600_000);
  turn.say("All five parts are measured and the table is written."); await finish(h, turn);
  expect(all(h, m.seq).join("|")).toContain("69.50");
});
test("The task answers while Ducter is writing", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.core.straightStill?.(m.seq);
  turn.say("To your question: the third one is in, 69.50 points."); await Bun.sleep(60);
  if (h.core.straightHelped) h.partnerSays(m.seq, "Not known yet, it is measuring.");
  await pass(clock, 600_000);
  turn.say("All five parts are measured and the table is written."); await finish(h, turn);
  expect(all(h, m.seq).join("|")).toContain("69.50");
});
test("Ducter was wrong, the task corrects it and goes on", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Which one is ahead?");
  if (h.core.straightStill) { h.core.straightStill(m.seq); h.partnerSays(m.seq, "The second."); }
  await Bun.sleep(30);
  turn.say("No, the first one is ahead since this run, by a point."); await Bun.sleep(60);
  expect(all(h, m.seq).join("|")).toContain("first one is ahead");
  await pass(clock, 600_000); turn.say("All five parts are measured and the table is written."); await finish(h, turn);
  expect(all(h, m.seq).join("|")).toContain("first one is ahead");
});
test("Ducter had nothing to say, then the task answers and goes on", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.core.straightStill?.(m.seq); h.core.straightHelped?.(m.seq, true); await Bun.sleep(30);
  turn.say("To your question: the third one is in, 69.50 points."); await Bun.sleep(60);
  await pass(clock, 600_000); turn.say("All five parts are measured and the table is written."); await finish(h, turn);
  expect(all(h, m.seq).join("|")).toContain("69.50");
});
test("A finished task whose agent never starts: somebody answers, no loop", async () => {
  const clock = new FakeClock(), turn = longTurn(); let h = open(clock, (t) => turn.run(t), meaning);
  await h.runner.openTask({ persona: "default", title: "Why the sorter is slow", brief: "Find the slow part", harness: "claude-code" });
  await h.runner.whenStarted("t1"); await waitFor(() => h.core.tasks.get("t1")?.residency === "warm" && !!h.core.tasks.get("t1")?.lastReport, "done");
  await Bun.sleep(50); await h.stop(); stops.length = 0;
  h = open(clock, (t) => turn.run(t), meaning, true); hang = true;
  try {
    const m = h.say("Why is the third one slower?"); await Bun.sleep(100);
    for (let i = 0; i < 70; i++) { clock.advance(10_000); await Bun.sleep(3); }
    let timers = 0; const st = clock.setTimeout.bind(clock); clock.setTimeout = (f, ms) => { if (ms <= 1000) timers++; return st(f, ms); };
    for (let i = 0; i < 20; i++) { clock.advance(1_000); await Bun.sleep(3); }
    expect(h.wokeFor(m.seq)).toBe(1);
    expect(timers).toBe(0);
  } finally { hang = false; }
}, 20000);
test("A second question answered while Ducter is at the first: shown at once", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.core.straightStill?.(m.seq);
  const b = h.say("Which file is it in?"); await sent(h, b.seq, "sent"); turn.step(); await sent(h, b.seq, "read");
  turn.say("It is in sort.ts, at the top."); await Bun.sleep(60); await pass(clock, 120_000);
  const before = all(h, m.seq).join("|").includes("sort.ts"); 
  if (h.core.straightHelped) h.partnerSays(m.seq, "Not known yet.");
  await finish(h, turn);
  expect([before, all(h, m.seq).join("|").includes("sort.ts")]).toEqual([true, true]);
});

for (const at of ["Ducter asked", "Ducter answered"] as const)
  test(`a restart after ${at}: the new home still knows, and doesn't ask it again by itself`, async () => {
    const clock = new FakeClock(), turn = longTurn();
    let h = await atWork(clock, turn);
    const m = await ask1(h, clock, turn, "Is the third one in?");
    if (at === "Ducter answered") h.partnerSays(m.seq, "Not known yet.");
    await h.stop(); stops.length = 0;
    h = open(clock, (t) => longTurn().run(t), meaning, true);
    await Bun.sleep(80);
    for (let i = 0; i < 30; i++) { clock.advance(10_000); await Bun.sleep(4); }
    expect(h.wokeFor(m.seq)).toBe(0); // the partner finds what it owes in the Log (partner.ts)
    expect(h.core.straightHelps!(m.seq)).toMatchObject({ taskId: "t1", ...(at === "Ducter answered" ? { answered: true } : {}) });
    expect(h.core.straightHelps!(m.seq)?.answered).toBe(at === "Ducter answered" ? true : undefined);
  }, 20000);
test("one message of Ducter's answers two questions, and a restart before its turn is over: neither is owed any more", async () => {
  const clock = new FakeClock(), turn = longTurn();
  let h = await atWork(clock, turn);
  const a = h.say("Is the third one in?"), b = h.say("And how long still?");
  await sent(h, a.seq, "sent"); await sent(h, b.seq, "sent"); turn.step(); await sent(h, b.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  h.core.straightStill!(a.seq); h.core.straightStill!(b.seq);
  h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Neither is known yet.", replyTo: b.seq } });
  await h.stop(); stops.length = 0;
  h = open(clock, (t) => longTurn().run(t), meaning, true);
  await Bun.sleep(80);
  for (const m of [a, b]) expect(h.core.straightHelps!(m.seq)).toMatchObject({ answered: true });
});
for (const over of [false, true]) test(`Ducter busy for 20 minutes with something else${over ? ", the task's turn over" : ""}: no timers, no readings`, async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn, (q) => (q.id.startsWith("settles") ? "open" : meaning(q)));
  const m = h.say("Is the third one in?"); await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  turn.say("Looking now."); await Bun.sleep(40); turn.say("Reading the third part of it now."); await Bun.sleep(40);
  await pass(clock, ANSWER_MS + 1);
  if (over) await finish(h, turn);
  await pass(clock, 20_000);
  const a = h.asked.length; let timers = 0; const st = clock.setTimeout.bind(clock); clock.setTimeout = (f, ms) => { if (ms <= 1000) timers++; return st(f, ms); };
  for (let i = 0; i < 400; i++) { clock.advance(3_000); await Bun.sleep(2); }
  expect([h.wokeFor(m.seq), timers, h.asked.length - a]).toEqual([1, 0, 0]);
  if (!over) turn.end();
}, 20000);
test("the answer waits to be read when Ducter's home restarts: the new home reads it", async () => {
  const clock = new FakeClock(), turn = longTurn();
  let h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  turn.say("Reading the third part."); await Bun.sleep(40); // read at once, so the next waits its 15 s
  turn.say("NEW: the third is in, 69.50."); await Bun.sleep(40);
  expect(h.answers(m.seq)).toEqual(["ducter: Not known yet."]);
  await h.stop(); stops.length = 0;
  h = open(clock, (t) => longTurn().run(t), meaning, true);
  await Bun.sleep(80); await pass(clock, 20_000);
  expect(h.answers(m.seq).filter((a) => a.includes("69.50"))).toHaveLength(1);
}, 20000);

// ---------- When readings run out, and when the task is gone (the fourth independent check) ----------

for (const how of ["dropped", "failed"] as const) test(`"Looking now.", then the task is ${how} before Ducter has answered: nothing spins`, async () => {
  const clock = new Running(), turn = longTurn(), h = await atWork(clock, turn);
  const m = h.say("Is the third one in?"); await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  turn.say("Looking now."); await Bun.sleep(60);
  if (how === "dropped") void h.runner.drop("t1");
  else h.core.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "failed", residency: "cold" } } as never);
  await waitFor(() => h.wokeFor(m.seq) === 1, "Ducter's"); await Bun.sleep(100);
  const [timers, readings] = [clock.set, h.asked.length];
  await Bun.sleep(1000);
  expect(clock.set - timers).toBeLessThan(20);
  expect(h.asked.length - readings).toBeLessThan(2);
  h.core.straightStill!(m.seq); h.partnerSays(m.seq, "It ended."); turn.end();
}, 15_000);
test("a chatty task with three open questions for two hours leaves the day's readings to the others", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const ms = ["Is the third one in?", "How long still?", "Which is ahead?"].map((t) => h.say(t));
  for (const m of ms) await sent(h, m.seq, "sent");
  turn.step(); for (const m of ms) await sent(h, m.seq, "read");
  await pass(clock, ANSWER_MS + 1);
  for (const m of ms) h.core.straightStill!(m.seq);
  for (const m of ms) h.partnerSays(m.seq, "Not known yet.");
  for (let i = 0; i < 360; i++) { turn.say(`Now I'm reading part ${i} of the sorter, and then its test.`); await Bun.sleep(9); clock.advance(20_000); }
  expect(h.asked.filter((q) => q.door === "reply").length).toBeLessThan(45);
  turn.end();
}, 40_000);
test("the day's readings are used up: an instruction wakes nobody, and a question has the first words, then the result", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const day = DECIDE_BUDGET.reply;
  DECIDE_BUDGET.reply = 0;
  stops.push(() => (DECIDE_BUDGET.reply = day));
  const k = h.say("Use two decimals from now on."), m = h.say("Is the third one in?");
  await sent(h, k.seq, "sent"); await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  for (let i = 0; i < 10; i++) await pass(clock, ANSWER_MS);
  expect([h.wokeFor(k.seq), h.wokeFor(m.seq)]).toEqual([0, 0]);
  turn.say("Looking now."); await Bun.sleep(40);
  turn.say("The third is in, 69.50 points."); await finish(h, turn); await pass(clock, 600_000);
  expect([h.wokeFor(k.seq), h.wokeFor(m.seq)]).toEqual([0, 0]);
  expect(all(h, k.seq)[0]).toBe("task: Looking now.");
}, 20_000);
test("words Ducter helped with that never got to the task's record: after a restart they are Ducter's, whole", async () => {
  const clock = new FakeClock(), turn = longTurn();
  let h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  const lost = h.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "And make it green. How long will it take?", forwarded: true } as never });
  h.core.log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq: lost.seq, taskId: "t1", by: "read", helps: true } });
  await h.stop(); stops.length = 0;
  h = open(clock, (t) => longTurn().run(t), meaning, true);
  await Bun.sleep(80);
  const now = (seq: number) => h.core.log.read({ stream: "channel", kinds: ["straight"], fromSeq: 0, limit: 500 }).map((e) => e.body as Bodies["straight"]).findLast((b) => b.msgSeq === seq);
  expect(now(lost.seq)).toEqual({ msgSeq: lost.seq, by: "read", reading: true, helps: true });
  expect(h.core.straightHelps!(lost.seq)).toMatchObject({ unheard: true }); // and it is told so // the partner takes these up as it starts
  expect(now(m.seq)).toMatchObject({ taskId: "t1", helps: true }); // the task has these
}, 20_000);

// ---------- Nothing said is dropped before it is read (the fifth independent check) ----------

const chat = async (h: Home, clock: FakeClock, turn: ReturnType<typeof longTurn>, n: number, every: number) => { for (let i = 0; i < n; i++) { turn.say(`Now I'm reading part ${h.core.log.head()} of the sorter.`); await Bun.sleep(9); clock.advance(every); } };
for (const [min, every] of [[5, 20], [10, 20], [20, 30], [20, 60]] as const)
  for (const ends of [false, true]) test(`the answer ${min} minutes on, a remark every ${every} s${ends ? ", and the turn ends soon after" : ""}: shown`, async () => {
    const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
    const m = await ask1(h, clock, turn, "Is the third one in?");
    h.core.straightStill!(m.seq); h.partnerSays(m.seq, "Not known yet.");
    await chat(h, clock, turn, (min * 60) / every, every * 1000);
    turn.say("To your question: the third is in, 69.50 points."); await Bun.sleep(30);
    await chat(h, clock, turn, ends ? 3 : 5400 / every, every * 1000);
    if (ends) await finish(h, turn);
    expect(all(h, m.seq).filter((x) => x.includes("69.50"))).toHaveLength(1);
    turn.end();
  }, 30_000);
test("the readings of a question are used up: its turn's end reads what is left, and shows the answer in it", async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn);
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  await chat(h, clock, turn, 30, 1_200_000);
  turn.say("To your question: the third is in, 69.50 points."); await Bun.sleep(30);
  await chat(h, clock, turn, 40, 20_000);
  turn.say("All parts are measured."); await finish(h, turn);
  expect(all(h, m.seq).filter((x) => x.includes("69.50"))).toHaveLength(1);
}, 30_000);
test("the Log can't be written when the time is up: tried again later, not all the time", async () => {
  const clock = new Running(), turn = longTurn(), h = await atWork(clock, turn);
  const m = h.say("Is the third one in?"); await sent(h, m.seq, "sent"); turn.step(); await sent(h, m.seq, "read");
  const was = h.core.log.append;
  h.core.log.append = ((e: { kind: string }) => { if (e.kind === "straight") throw new Error("disk full"); return was.call(h.core.log, e as never); }) as never;
  clock.advance(ANSWER_MS + 1); await Bun.sleep(500);
  expect(h.asked.filter((q) => q.door === "reply").length).toBeLessThan(3);
  h.core.log.append = was;
  clock.advance(60_000); await waitFor(() => h.wokeFor(m.seq) === 1, "Ducter's after all");
  turn.end();
}, 15_000);
for (const said of [false, true]) test(`the answer inside a long piece${said ? ", after first words" : ""}: shown at once, nothing is read in part`, async () => {
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn, (q) => (q.id.startsWith("settles") ? "open" : meaning(q)));
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  if (said) await chat(h, clock, turn, 6, 20_000);
  turn.say(`${"I looked at the notes. ".repeat(70)}The third is in, 69.50 points.${" More of it.".repeat(100)}`); await Bun.sleep(60);
  expect(all(h, m.seq).filter((x) => x.includes("69.50"))).toHaveLength(1);
  turn.say("All parts are measured."); await finish(h, turn);
  expect(all(h, m.seq).filter((x) => x.includes("69.50"))).toHaveLength(1);
}, 15_000);
test("nobody can read at the turn's end: what it said just before its last words is shown with them", async () => {
  let out = false;
  const clock = new FakeClock(), turn = longTurn(), h = await atWork(clock, turn, (q) => { if (out && q.door === "reply") throw new Error("limit"); return meaning(q); });
  const m = await ask1(h, clock, turn, "Is the third one in?");
  h.partnerSays(m.seq, "Not known yet.");
  await chat(h, clock, turn, 6, 20_000);
  out = true;
  turn.say("The third is in, 69.50 points."); await Bun.sleep(30);
  turn.say("All parts are measured."); await finish(h, turn);
  expect(all(h, m.seq).join("|")).toContain("69.50");
}, 15_000);
