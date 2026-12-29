// D1194: what the person says in the conversation goes whole to the task that does that work, and that
// task answers it there. The real core and runner over a scripted agent: what the agent is handed, what
// reaches the conversation, who hears of it, and every way it goes back to being the partner's.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime, type ScriptedTurn } from "@botiverse/oar/testing";
import type { AsksBody, Bodies, LogEvent } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort } from "@ducter/protocol/src/internal.ts";
import { startCore, type Core } from "../../core/src/core.ts";
import type { DecideQuestion } from "../../core/src/decide.ts";
import { saidSoFar } from "../../core/src/said-so-far.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { DeviceOfflineError } from "../src/remote.ts";
import { TALK_NOTE } from "../src/direct.ts";
import { waitFor } from "./fake-core.ts";

let dir: string;
let stops: (() => unknown)[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "ducter-straight-"))));
afterEach(async () => {
  broken.queues = broken.dies = broken.loses = false;
  for (const s of stops.splice(0).reverse()) await s();
  rmSync(dir, { recursive: true, force: true });
});

/** Real agents say back what they were told mid-turn at the step they read it (research/116); the scripted one doesn't. */
const broken = { queues: false, dies: false, loses: false };
const echoing = (port: HarnessPort): HarnessPort => ({
  ...port,
  start: async (o) => {
    if (broken.dies) throw new Error("the agent can't start");
    const s = await port.start(o);
    const told: { input: string; inputId?: string }[] = [];
    return new Proxy(s, {
      get(x, k) {
        if (k === "send") return (text: string, mode: "turn" | "steer", a?: never, b?: never, inputId?: string, c?: never) => broken.loses && text.includes("Make it green") ? ((broken.loses = false), x.send(text, mode, a, b, inputId, c).then(() => Promise.reject(new DeviceOfflineError("the mini")))) : (mode === "steer" && told.push({ input: text, ...(inputId ? { inputId } : {}) }), x.send(text, mode, a, b, inputId, c));
        if (k === "events")
          return async function* () {
            for await (const e of x.events()) {
              yield e;
              if (broken.dies) return; // its process is gone
              if (e.tool) for (const w of told.splice(0)) yield { role: "system", raw: { kind: "user_echo", ...w } } as HarnessEvent;
            }
          };
        if (k === "canSteer" && broken.queues) return false;
        const v = Reflect.get(x, k, x);
        return typeof v === "function" ? v.bind(x) : v;
      },
    });
  },
});

type Script = (t: ScriptedTurn, n: number) => Promise<void> | void;
/** Two tasks (t1 the page, t2 the app), each done with its first turn; then `script` says what t1 does. */
async function home(script: Script, pick: (q: DecideQuestion) => string = () => "page") {
  const woke: LogEvent[] = [];
  const asked: DecideQuestion[] = [];
  const inputs: string[] = [];
  const core: Core = startCore({
    dataDir: join(dir, "data"),
    port: 0,
    batchMs: 5,
    // A computer with an agent on it, whatever the one running the tests has (a CI runner has none).
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" },
    decide: {
      backend: () => ({
        id: "model",
        read: async (q) => {
          asked.push(q);
          if (q.door === "reply") return { pick: q.id.startsWith("settles") ? "shown" : "no" }; // question-answered.test.ts
          const p = pick(q);
          const key = q.options.find((o) => o.says.includes(p === "page" ? "Booking page" : p === "app" ? "Phone app" : "assistant itself"))!.id;
          return { pick: key };
        },
      }),
    },
  });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: (e) => void woke.push(e) });
  registerTaskTools(core);
  const done = (taskId: string, t: ScriptedTurn, summary: string) =>
    t.tool("mcp__ducter__report_to_main", "{}", () => core.mcp.call({ role: "task", taskId }, "report_to_main", { state: "done", summary }) as Promise<unknown>);
  let id = "t1";
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          if (JSON.stringify([t.input, t.options]).includes("Make the app")) return t.input.includes(TALK_NOTE) ? t.say("Green here too.") : done("t2", t, "The app is made.");
          inputs.push(t.input);
          if (inputs.length === 1) return done("t1", t, "The page is made.");
          return script(t, inputs.length);
        },
      }),
  });
  const runner = createRunner(core, { harness: echoing(port), newId: () => id, archiveSweepMs: 0 });
  core.setRunner(runner);
  stops.push(() => runner.dispose());
  await runner.openTask({ persona: "default", title: "Booking page", brief: "Make the page", harness: "claude-code" });
  await runner.whenStarted("t1");
  await waitFor(() => core.tasks.get("t1")?.attention === "done_claimed" || core.tasks.get("t1")?.attention === "done", "the page");
  id = "t2";
  await runner.openTask({ persona: "default", title: "Phone app", brief: "Make the app", harness: "claude-code" });
  await waitFor(() => !!core.tasks.get("t2")?.lastReport, "the app");
  await Bun.sleep(20);
  woke.length = 0;
  const say = (text: string, more: Partial<Bodies["user_msg"]> = {}) => core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } });
  const answers = () => core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 50 }).map((e) => e.body as Bodies["ai_msg"]);
  const line = (seq: number) => (core.log.read({ stream: "channel", kinds: ["asks"], limit: 200 }).filter((e) => (e.body as AsksBody).msgSeq === seq).at(-1)?.body as AsksBody | undefined)?.lines;
  return { core, runner, woke, asked, inputs, say, answers, line, done };
}

test("it arrives as said, the task answers under it, and the partner has no turn", async () => {
  const h = await home(async (t) => {
    t.say("好，按钮换成深绿，标题不动。");
    await t.tool("Edit", "{}", () => "ok");
    t.say("换好了，按钮现在是深绿。");
  });
  const m = h.say("按钮换成深绿，标题别动");
  await waitFor(() => h.answers().filter((a) => a.by).length === 2, "both answers");
  expect(h.inputs[1]!.startsWith(`按钮换成深绿，标题别动\n\n${TALK_NOTE}`)).toBe(true);
  expect(h.answers().filter((a) => a.by)).toEqual([
    { text: "好，按钮换成深绿，标题不动。", replyTo: m.seq, by: { taskId: "t1", at: expect.any(Number) } },
    { text: "换好了，按钮现在是深绿。", replyTo: m.seq, by: { taskId: "t1", at: expect.any(Number) } },
  ]);
  expect(h.line(m.seq)).toEqual([{ words: "Booking page", taskId: "t1", state: "done", straight: "answered" }]);
  await Bun.sleep(30);
  expect(h.woke).toEqual([]);
  // It holds for the task from now on, as their own words.
  expect(saidSoFar(h.core.log, "t1").map((x) => [x.text, x.own])).toEqual([["按钮换成深绿，标题别动", true]]);
});

test("said while it works: it reads them at its next step, and only what it says after that is the answer", async () => {
  let go!: () => void;
  const gate = new Promise<void>((r) => (go = r));
  const h = await home(async (t, n) => {
    if (n > 2) return;
    t.say("Looking at the header first.");
    await t.tool("Bash", "{}", () => gate);
    await waitFor(() => t.steered.length > 0, "steered");
    t.say("明白，页脚也去掉。");
    await t.tool("Edit", "{}", () => "ok");
    await h.done("t1", t, "Header and footer are done.");
    t.say("Reported.");
  });
  await h.runner.send("t1", "Go on with the header.", "steer", "ducter");
  await waitFor(() => h.inputs.length === 2, "its own turn");
  const m = h.say("页脚也去掉");
  await waitFor(() => !!h.line(m.seq), "the line");
  expect(h.line(m.seq)![0]!.straight).toBe("sent");
  go();
  await waitFor(() => h.answers().some((a) => a.by), "the answer");
  await waitFor(() => h.woke.some((e) => e.kind === "report"), "its own end is the partner's to tell");
  await Bun.sleep(30);
  expect(h.answers().filter((a) => a.by).map((a) => a.text)).toEqual(["明白，页脚也去掉。"]);
});

test("unsure, more than one, or for Ducter: the partner's, in the order they were said", async () => {
  const h = await home((t) => t.say("ok"), (q) => (q.state.includes("everything") ? "ducter" : "page"));
  const a = h.say("How does everything stand?");
  const b = h.say("/status");
  await waitFor(() => h.woke.length === 2, "both");
  expect(h.woke.map((e) => e.seq)).toEqual([a.seq, b.seq]);
  expect(h.line(a.seq)).toBeUndefined();
});

test("never by facts: words that aren't theirs, and a task that waits for their answer", async () => {
  const h = await home((t) => t.say("ok"));
  h.say("Please pay this", { forwarded: { from: "Sam" } });
  h.say("make the page red", { relayed: "cli" });
  await waitFor(() => h.woke.length === 2, "the partner's");
  expect(h.asked).toEqual([]);
  await h.core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: "Which red?", questions: [{ id: "q", text: "Which red?", blocking: true, reversible: true }] });
  await waitFor(() => !!h.core.tasks.get("t1")?.pendingDecisionId, "its question");
  h.say("the darker one");
  await waitFor(() => h.woke.some((e) => (e.body as Bodies["user_msg"]).text === "the darker one"), "the partner's");
  expect(h.inputs).toHaveLength(1);
});

test("the reader knows who had the last ones, and what was said to each", async () => {
  const h = await home((t) => t.say("Done."));
  h.say("Make the booking button green");
  await waitFor(() => h.answers().some((a) => a.by), "answered");
  h.say("a little darker");
  await waitFor(() => h.asked.length === 2, "the second");
  const s = h.asked[1]!.state;
  const key = h.asked[1]!.options.find((o) => o.says.includes("Booking page"))!.id;
  expect(s).toContain(`- to ${key}: "Make the booking button green"`);
  expect(s).toContain(`- ${key} itself said: Done.`);
});

test("meant for the other one: that task has it, the first is told to leave it, and it no longer holds there", async () => {
  const h = await home((t) => t.say("Green it is."));
  const m = h.say("Make it green");
  await waitFor(() => h.answers().some((a) => a.by), "answered");
  await h.core.straightMove!(m.seq, "t2");
  await waitFor(() => h.inputs.some((i) => i.includes("meant for other work")), "told");
  expect(h.line(m.seq)![0]).toMatchObject({ words: "Phone app", taskId: "t2" });
  expect(saidSoFar(h.core.log, "t1")).toEqual([]);
  await waitFor(() => saidSoFar(h.core.log, "t2").length === 1, "it holds there");
  // Back to Ducter itself: a turn of the partner's, and no line under the message.
  await h.core.straightMove!(m.seq);
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  expect(h.line(m.seq)).toEqual([]);
});

test("an agent that can't take it: the partner has the message, nothing is lost", async () => {
  const h = await home((t) => t.say("ok"));
  h.core.setRunner({ ...h.runner, send: async () => Promise.reject(new Error("gone")) });
  const m = h.say("Make it green");
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  expect(h.line(m.seq)).toEqual([]);
});

test("given back to the task it was taken from: said again, and only what it says after that answers", async () => {
  const h = await home((t, n) => t.say(`Green, time ${n}.`));
  const m = h.say("Make it green");
  await waitFor(() => h.answers().some((a) => a.by), "answered");
  await h.core.straightMove!(m.seq, "t2");
  await waitFor(() => h.line(m.seq)?.[0]?.straight === "answered" && h.line(m.seq)![0]!.taskId === "t2", "the other answered");
  await waitFor(() => h.core.tasks.get("t1")?.residency === "warm", "told to leave it");
  const before = h.inputs.length;
  await h.core.straightMove!(m.seq, "t1");
  await waitFor(() => h.inputs.slice(before).some((i) => i.includes("Make it green")), "said again");
  await waitFor(() => h.line(m.seq)![0]!.taskId === "t1" && h.line(m.seq)![0]!.straight === "answered", "answered again");
  expect(saidSoFar(h.core.log, "t1").map((w) => w.text)).toEqual(["Make it green"]);
});

test("a turn that ends without a word to them: the partner has it, once", async () => {
  const h = await home(async (t) => void (await t.tool("Edit", "{}", () => "ok")));
  const m = h.say("Make it green");
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  await Bun.sleep(30);
  expect(h.woke.filter((e) => e.seq === m.seq)).toHaveLength(1);
  // The task has had the words: Ducter hears that, so nothing is done twice.
  expect(h.core.straightHelps!(m.seq)).toMatchObject({ taskId: "t1" });
  expect(h.line(m.seq)).toMatchObject([{ taskId: "t1", straight: "read" }]);
});

test("the words the task will never hear come back: it was let go of while they waited", async () => {
  const h = await home((t) => t.say("ok"));
  const m = h.say("Make it green");
  // Taken in its line, then the task ends before it could be told (runner letGo).
  h.core.setRunner({ ...h.runner, send: async (taskId, text, _m, from, clientId) => {
    const at = h.core.log.append({ stream: `task:${taskId}`, origin: "user", kind: "task_event", body: { taskId, role: "user", from: from as "user", text, clientId, conversation: true } });
    setTimeout(() => h.core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", raw: { letGo: [at.seq] } } }), 5);
    return { delivered: "queued" };
  } });
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  expect(h.line(m.seq)).toEqual([]);
});

test("by hand, never to a task that waits for an answer: words are no answer to its question", async () => {
  const h = await home((t) => t.say("ok"));
  const m = h.say("Make it green");
  await waitFor(() => h.answers().some((a) => a.by), "answered");
  await h.core.mcp.call({ role: "task", taskId: "t2" }, "report_to_main", { state: "needs_input", summary: "Which?", questions: [{ id: "q", text: "Which?", blocking: true, reversible: true }] });
  await waitFor(() => !!h.core.tasks.get("t2")?.pendingDecisionId, "its question");
  await expect(h.core.straightMove!(m.seq, "t2")).rejects.toThrow("can't take it now");
});

test("in its line behind a running turn, and then its agent dies and can't start: the partner has them, and the task doesn't say them later", async () => {
  let go = () => {};
  const h = await home(async (t) => {
    await new Promise<void>((r) => (go = r));
    await t.tool("Edit", "{}", () => "ok");
  });
  broken.queues = true;
  await h.runner.send("t1", "Go on", "turn", "user", "box1");
  await waitFor(() => h.inputs.length === 2, "at work");
  const m = h.say("Make it green");
  await waitFor(() => h.line(m.seq)?.[0]?.straight === "sent", "in its line");
  await Bun.sleep(20);
  expect(h.woke.some((e) => e.seq === m.seq)).toBe(false);
  broken.dies = true;
  go();
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  expect(h.line(m.seq)).toEqual([]);
  broken.dies = false;
  await h.runner.send("t1", "Try again", "turn", "user", "box2");
  await waitFor(() => h.inputs.length === 3, "started again");
  expect(h.inputs[2]).not.toContain("Make it green");
  go();
});

test("its computer goes as the words are sent, and they had arrived: they stay the task's, and the partner is told it may have them", async () => {
  const h = await home((t) => t.say("Green now."));
  broken.loses = true;
  const m = h.say("Make it green");
  await waitFor(() => h.woke.some((e) => e.seq === m.seq), "the partner's");
  expect(h.inputs.some((i) => i.includes("Make it green"))).toBe(true);
  expect(saidSoFar(h.core.log, "t1").map((w) => w.text)).toContain("Make it green");
  const went = h.core.log.read({ stream: "channel", kinds: ["straight"], limit: 50 }).map((e) => e.body as Bodies["straight"]).filter((b) => b.msgSeq === m.seq);
  expect(went.at(-1)).toMatchObject({ mayHave: { taskId: "t1", title: "Booking page" } });
  expect(h.woke.filter((e) => e.seq === m.seq)).toHaveLength(1);
});
