// D1164: a task paused after stopping three times without a report. The partner's own words and
// switches don't reach it; what the user says in the conversation does, and ends the pause. The real
// core, runner and tools; an agent that ends every turn and says nothing.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../../core/src/core.ts";
import { createRunner } from "../../runner/src/index.ts";
import { wordFor } from "../src/own-words.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

class Mum implements HarnessSession {
  canSteer = true;
  private buf: HarnessEvent[] = [];
  private done = false;
  private wake?: () => void;
  constructor(readonly id: string, private heard: string[]) {}
  busy() {
    return false;
  }
  async send(text: string) {
    this.heard.push(text);
    setTimeout(() => (this.buf.push({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } }), this.wake?.()), 1);
  }
  async interrupt() {}
  async close() {
    this.done = true;
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (!self.buf.length && !self.done) await new Promise<void>((r) => (self.wake = r));
          const v = self.buf.shift();
          if (!v) return;
          yield v;
        }
      },
    };
  }
}

const until = async (label: string, fn: () => unknown, ms = 4000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${label}`);
    await Bun.sleep(5);
  }
};

test("the partner's own words and switch are turned back while it is paused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-1164-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const heard: string[] = [];
  let n = 0;
  const harness: HarnessPort = { start: async () => new Mum(`m${++n}`, heard), available: async () => [] };
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, platform: "darwin", push: false, deviceProbes: { cua: async () => ({ missing: "test" }), native: async () => undefined, harnesses: async () => [], kind: async () => "laptop" } });
  const runner = createRunner(core, { harness, parkIdleMs: 60_000 });
  core.setRunner(runner);
  const partner = createPartner(core as never, runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  stops.push(async () => (await partner.close(), await runner.dispose(), await core.stop()));
  const id = (await runner.openTask({ persona: core.persona.id, title: "Release", brief: "Watch it", harness: "claude-code", place: { kind: "none" } as never, language: "en" })).taskId;
  const stalls = () => core.log.read({ stream: `task:${id}`, kinds: ["task_event"], has: ["stall"], limit: 50 }).filter((e) => (e.body as { raw?: { stall?: boolean } }).raw?.stall === true).length;
  for (let i = 1; i <= 2; i++) {
    await until(`stop ${i}`, () => stalls() === i);
    await runner.send(id, "go on", undefined, undefined, undefined, undefined, { conversation: true });
  }
  await until("paused, asked", () => core.stalls!.paused(id) && core.tasks.pendingDecisions(id).length === 1);
  const said = heard.length;
  const call = (name: string, a: object) => core.mcp.call({ role: "partner" } as never, name, a) as Promise<{ ok: boolean; error?: string }>;
  expect(await call("task_send", { taskId: id, text: "go on once more" })).toMatchObject({ ok: false, error: expect.stringContaining("paused it and asked the user") });
  core.mcp.setTurnPersonSaid!("", false);
  expect(await call("task_switch", { taskId: id, harness: "codex" })).toMatchObject({ ok: false, error: expect.stringContaining("paused this task") });
  await Bun.sleep(30);
  expect([heard.length, core.stalls!.paused(id)]).toEqual([said, true]);
});

test("what the user says in the conversation goes to it, and the count hears that it was their word", async () => {
  const clock = new FakeClock();
  const dir = mkdtempSync(join(tmpdir(), "ducter-1164-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const fc = fakeCore(clock, dir);
  let paused = true;
  const order: string[] = [];
  fc.core.stalls = { paused: () => paused, asked: (t) => ((paused = false), void order.push(`asked ${t}`)) };
  let answer: unknown;
  const fr = fakeRunner(async (_i, s) => {
    answer = await fc.callTool("task_send", { taskId: "t_rel", text: "just check the tag" });
    s.say("OK.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const at = new Date(clock.now()).toISOString();
  fc.cards.set("t_rel", { taskId: "t_rel", title: "Release", project: "", place: { kind: "none" }, harness: "codex", attention: "needs_you", residency: "parked", openedAt: at, updatedAt: at } as never);
  const send = fr.runner.send.bind(fr.runner);
  fr.runner.send = (async (...a: Parameters<typeof send>) => (order.push(`sent ${a[1]}`), send(...a))) as never;
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  stops.push(() => partner.close());
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "tell the release one to just check the tag" } }));
  await partner.idle();
  expect(answer).toMatchObject({ ok: true });
  expect(order[0]).toBe("asked t_rel");
  expect(order.some((x) => x.startsWith("sent ") && x.includes("just check the tag"))).toBe(true);
});

test("D1229: under the person's Stop the partner's own idea is turned back; what the person says goes, and lifts it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-door-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const said: string[] = [];
  const answers: { ok: boolean; error?: string }[] = [];
  const fr = fakeRunner(async (i, s) => {
    if (i.includes("came back and")) return s.end(); // asked once whether they know (D1266)
    answers.push((await fc.callTool("task_send", { taskId: "t_rel", text: "go on" })) as { ok: boolean });
    s.say("OK.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const at = new Date(clock.now()).toISOString();
  fc.cards.set("t_rel", { taskId: "t_rel", title: "Release", project: "", place: { kind: "none" }, harness: "codex", attention: "blocked", residency: "parked", openedAt: at, updatedAt: at } as never);
  fr.runner.atDoor = (_id, cause) => (cause === "person" ? undefined : "stop");
  const send = fr.runner.send.bind(fr.runner);
  fr.runner.send = (async (...a: Parameters<typeof send>) => (said.push(a[6].cause), send(...a))) as never;
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  stops.push(() => partner.close());
  partner.onTrigger(fc.core.log.append({ stream: "task:t_x", origin: "task", kind: "report", body: { taskId: "t_x", state: "done", summary: "Done.", questions: [], evidence: [] } } as never));
  await partner.idle();
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "let the release one go on" } }));
  await partner.idle();
  expect(answers.map((a) => a.ok)).toEqual([false, true]);
  expect(answers[0]!.error).toContain("the user stopped task t_rel");
  expect(said).toEqual(["person"]);
});

test("D1229: what they asked for after their Stop goes when it comes, in a turn of the partner's own; what they said before it, or a wait of its own idea, doesn't", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-door-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const said: string[] = [];
  let args: object = {};
  let answer: { ok: boolean; error?: string } | undefined;
  const fr = fakeRunner(async (i, s) => {
    if (i.includes("came back and")) return s.end(); // asked once whether they know (D1266)
    answer = (await fc.callTool("task_send", { taskId: "t_rel", text: "go on", ...args })) as never;
    s.say("OK.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const at = new Date(clock.now()).toISOString();
  fc.cards.set("t_rel", { taskId: "t_rel", title: "Release", project: "", place: { kind: "none" }, harness: "codex", attention: "blocked", residency: "parked", openedAt: at, updatedAt: at } as never);
  const log = (kind: string, body: object, origin: string, stream = "channel") => fc.core.log.append({ stream, origin, kind, body } as never);
  const before = log("user_msg", { text: "go on once the icons are in" }, "user").seq;
  const stop = fc.core.log.head();
  const after = log("user_msg", { text: "carry on with the release when the site is done" }, "user").seq;
  fr.runner.atDoor = (_id, cause) => (cause === "person" ? undefined : "stop");
  (fc.core as { saidSinceStop?: unknown }).saidSinceStop = (_id: string, seq: number) => seq > stop;
  const send = fr.runner.send.bind(fr.runner);
  fr.runner.send = (async (...a: Parameters<typeof send>) => (said.push(a[6].cause), send(...a))) as never;
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  stops.push(() => partner.close());
  const comes = async (e: ReturnType<typeof log>, more: object = {}) => ((args = more), (answer = undefined), partner.onTrigger(e), await partner.idle(), answer?.ok);
  const timer = (more: object) => log("waiter", { waiterId: `w_${fc.core.log.head()}`, reason: "the site is done", state: "fired", at, ...more }, "waiter");
  const report = () => log("report", { taskId: "t_x", state: "done", summary: "Done.", questions: [], evidence: [] }, "task", "task:t_x");
  // A time they asked for, on this task.
  expect(await comes(timer({ taskId: "t_rel", said: after }))).toBe(true);
  expect(await comes(timer({ taskId: "t_rel", said: before }))).toBe(false);
  expect(await comes(timer({ taskId: "t_rel" }))).toBe(false);
  expect(await comes(timer({ taskId: "t_x", said: after }))).toBe(false); // about something else
  // Another task is done, which they said this one waits for: their message, named.
  expect(await comes(report())).toBe(false);
  expect(answer!.error).toContain("in earlier");
  expect(await comes(report(), { earlier: ["carry on with the release"] })).toBe(true);
  expect(await comes(report(), { earlier: ["go on once the icons"] })).toBe(false);
  expect(await comes(report(), { earlier: ["never said"] })).toBe(false);
  expect(said).toEqual(["result", "result"]); // it came by itself: none of their words
  // Whatever it comes as, their message named lets it go.
  for (const [kind, body, stream] of [
    ["bridge_msg", { messageId: "m1", direction: "in", text: "The API is deployed.", peer: { name: "Bob's agent" }, from: "bob", thread: "th1" }],
    ["web_look", { lookId: "l1", state: "done", url: "https://x.test", question: "is it out", answer: "yes" }],
    ["until", { taskId: "t_y", condition: "tests pass", maxTries: 5, state: "met", stop: "met" }, "task:t_y"],
  ] as [string, object, string?][])
    expect(await comes(log(kind, body, "system", stream), { earlier: ["carry on with the release"] })).toBe(true);
  // Their word in this turn: any message of theirs, but not a reply on another task's words, until it is named.
  expect(await comes(log("user_msg", { text: "go on with it" }, "user"))).toBe(true);
  expect(said.at(-1)).toBe("person");
  const reply = () => log("user_msg", { text: "good, and the release too", reply: { seq: 1, from: "partner", kind: "message", quote: "The site is done.", taskIds: ["t_x"] } }, "user");
  expect(await comes(reply())).toBe(false);
  expect(await comes(reply(), { earlier: ["good, and the release too"] })).toBe(true);
});

test("D1229: a time set in a turn their words opened says where those are; one of the partner's own doesn't", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-door-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  let n = 0;
  const fr = fakeRunner(async (_i, s) => {
    await fc.callTool("wait_until", { at: new Date(clock.now() + 3_600_000).toISOString(), reason: `the release goes on ${++n}` });
    s.say("OK.");
    s.end();
  });
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  stops.push(() => partner.close());
  const word = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "go on with it in an hour" } });
  partner.onTrigger(word);
  await partner.idle();
  partner.onTrigger(fc.core.log.append({ stream: "task:t_x", origin: "task", kind: "report", body: { taskId: "t_x", state: "done", summary: "Done.", questions: [], evidence: [] } } as never));
  await partner.idle();
  expect(fc.events.filter((e) => e.kind === "waiter").map((e) => (e.body as { said?: number }).said)).toEqual([word.seq, undefined]);
});

test("D1229: which of a turn's events are the person's word for a task", () => {
  const cards: Record<string, object> = { mine: { taskId: "t_rel" }, other: { taskId: "t_x" }, partners: {} };
  const word = (kind: string, body: object, origin = "user", strict = false) => wordFor([{ seq: 7, kind, body, origin } as never], (id) => cards[id] as never, "t_rel", strict) === 7;
  const tap = (decisionId: string, option: string, by = "user") => word("decision_resolved", { decisionId, option, by });
  expect([tap("mine", "go"), tap("partners", "go"), tap("other", "go"), tap("mine", "hold"), tap("partners", "hold"), tap("mine", "go", "ended")]).toEqual([true, true, false, false, false, false]);
  expect([word("user_msg", { text: "go on" }), word("user_msg", { text: "news", forwarded: {} }), word("user_msg", { text: "go on" }, "system")]).toEqual([true, false, false]);
  const on = (taskIds: string[]) => ({ text: "ok", reply: { taskIds } });
  expect([word("user_msg", on(["t_x"])), word("user_msg", on(["t_x"]), "user", true), word("user_msg", on(["t_rel"]), "user", true)]).toEqual([true, false, true]);
});

test("D1229: the partner stops a task on the person's word, and the Stop says where that word is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-door-"));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const asked: unknown[] = [];
  let answer: { ok: boolean; error?: string; note?: string } | undefined;
  const fr = fakeRunner(async (i, s) => {
    if (i.includes("came back and")) return s.end(); // asked once whether they know (D1266)
    answer = (await fc.callTool("task_send", { taskId: "t_rel", mode: "pause" })) as never;
    s.end();
  });
  fr.bindCards(fc.cards);
  const card = { taskId: "t_rel", title: "The release", project: "", place: { kind: "none" }, harness: "codex", attention: "blocked", residency: "warm", openedAt: "", updatedAt: "" };
  fc.cards.set("t_rel", card as never);
  let stands = true;
  let there: string | undefined;
  fr.runner.interrupt = async (id, o) => void asked.push([id, o]);
  fr.runner.atDoor = () => (stands ? "stop" : undefined);
  fr.runner.runsThere = () => there;
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  stops.push(() => partner.close());
  const word = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "stop the release, and go on when the build is out" } });
  partner.onTrigger(word);
  await partner.idle();
  expect(answer).toMatchObject({ ok: true, paused: true });
  expect(asked).toEqual([["t_rel", { said: word.seq }]]);
  expect(fr.sent).toEqual([]); // no words to its agent: those would end the Stop
  // Never by its own idea, and never one that is over.
  partner.onTrigger(fc.core.log.append({ stream: "task:t_x", origin: "task", kind: "report", body: { taskId: "t_x", state: "done", summary: "Done.", questions: [], evidence: [] } } as never));
  await partner.idle();
  expect(answer).toMatchObject({ ok: false });
  fc.cards.set("t_rel", { ...card, attention: "done" } as never);
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "stop it" } }));
  await partner.idle();
  expect(answer).toMatchObject({ ok: true, paused: true, was: "done" }); // over or not, they don't want it to move
  // It says what was recorded, and where the work may still go on.
  const again = async () => (partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "stop it" } })), await partner.idle(), answer!);
  fc.cards.set("t_rel", card as never);
  there = "vps-2";
  expect(await again()).toMatchObject({ ok: true, stillRunsOn: "vps-2", note: expect.stringContaining("may go on until it is back") });
  stands = false;
  expect(await again()).toMatchObject({ ok: false, error: expect.stringContaining("didn't hold") });
  fc.cards.set("t_rel", { ...card, attention: "dropped" } as never);
  expect((await again()).error).toContain("Nothing to pause");
  expect(asked.length).toBe(4);
});
