// D-PENDING-ANSWER, the partner's side: woken for a question its task can't get to. It answers from what it knows,
// never sends the words on, says nothing where nothing was asked, and a restart in the middle loses none of it.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "../../protocol/src/index.ts";
import { createPartner } from "../src/index.ts";
import { helpLine } from "../src/render.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner } from "./fakes.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

function home(answer: string | undefined) {
  const fc = fakeCore(new FakeClock(), mkdtempSync(join(tmpdir(), "ducter-question-helped-")));
  const log = fc.core.log;
  fc.cards.set("t1", { taskId: "t1", persona: fc.core.persona.id, title: "Booking page", project: "", place: { kind: "none" }, harness: "claude-code", attention: "working", residency: "hot", openedAt: "", updatedAt: "" });
  const heard: string[] = [];
  const state = { cut: false };
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const fr = fakeRunner(async (input, s) => {
    if (state.cut) await gate;
    heard.push(input);
    if (answer) s.say(answer);
    s.end();
  });
  const done: [number, boolean][] = [];
  fc.core.straightHelps = (seq) => {
    const b = log.read({ stream: "channel", kinds: ["straight"], limit: 100 }).map((e) => e.body as Bodies["straight"]).findLast((x) => x.msgSeq === seq);
    return !b?.helps ? undefined : b.taskId ? { taskId: b.taskId, title: b.title ?? "" } : { unheard: true };
  };
  fc.core.straightHelped = (seq, said) => void done.push([seq, said]);
  const boot = () => {
    const p = createPartner(fc.core, fr.runner, { persistState: true, prewarm: false, settleMs: 0, onError: () => {}, memory: fakeMemory().memory, bridge: null });
    stops.push(() => p.close());
    return p;
  };
  const say = (text: string) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
  const who = (msgSeq: number, b: Partial<Bodies["straight"]>) => log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq, by: "read", ...b } });
  return { fc, log, heard, done, boot, say, who, state, release: () => release() };
}
const page = { taskId: "t1", title: "Booking page" };

test("it hears why it is asked, answers under the message, and says that its turn is over", async () => {
  const h = home("It is still measuring the third one.");
  const p = h.boot();
  const m = h.say("Is the third one in?");
  h.who(m.seq, page);
  h.who(m.seq, { ...page, helps: true });
  p.onTrigger(m);
  await p.idle();
  expect(h.heard).toHaveLength(1);
  expect(h.heard[0]).toContain("Is the third one in?");
  expect(h.heard[0]).toContain('These words went to task t1 "Booking page", which is in the middle of a long step');
  expect(h.done).toEqual([[m.seq, true]]);
  expect(h.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 9 }).map((e) => e.body)).toMatchObject([{ text: "It is still measuring the third one.", replyTo: m.seq }]);
  // The task ended before it heard them: they come once more, for what they asked to have done.
  h.who(m.seq, { helps: true });
  p.onTrigger(m);
  await p.idle();
  expect(h.heard).toHaveLength(2);
  expect(h.heard[1]).toContain("ended before it heard them");
});

test("nothing was asked: no words, and its turn is over all the same", async () => {
  const h = home(undefined);
  const p = h.boot();
  const m = h.say("Two decimals, please.");
  h.who(m.seq, { ...page, helps: true });
  p.onTrigger(m);
  await p.idle();
  expect(h.done).toEqual([[m.seq, true]]);
});

test("the task said it itself before the partner came to it: no turn", async () => {
  const h = home("The second.");
  const p = h.boot();
  const m = h.say("Which one is ahead?");
  h.fc.core.straightStill = (seq) => seq !== m.seq;
  p.onTrigger(m);
  await p.idle();
  expect(h.heard).toEqual([]);
});

test("the words are never sent to the task that has them", async () => {
  const h = home(undefined);
  let got: unknown;
  const fr = fakeRunner(async (_i, s) => {
    got = await h.fc.callTool("task_send", { taskId: "t1" });
    s.end();
  });
  const p = createPartner(h.fc.core, fr.runner, { prewarm: false, settleMs: 0, onError: () => {}, memory: fakeMemory().memory, bridge: null });
  stops.push(() => p.close());
  const m = h.say("Is the third one in?");
  h.who(m.seq, { ...page, helps: true });
  p.onTrigger(m);
  await p.idle();
  expect(JSON.stringify(got)).toContain("has the user's words already");
});

test("a restart while it is owed: found again by the Log, once, however old the message; an answered one isn't", async () => {
  const h = home("It is still measuring.");
  const p = h.boot();
  p.onTrigger(h.say("hello"));
  await p.idle();
  const m = h.say("Is the third one in?");
  const old = h.say("And the first?");
  h.who(m.seq, page);
  h.who(old.seq, page);
  p.onTrigger(h.say("newer"));
  await p.idle();
  h.who(old.seq, { ...page, helps: true });
  h.who(old.seq, { ...page, helps: true, answered: true });
  h.who(m.seq, { ...page, helps: true }); // and the home stops before the partner hears of it
  await p.close();
  h.heard.length = 0;
  const q = h.boot();
  await q.idle();
  expect(h.heard).toHaveLength(1);
  expect(h.heard[0]).toContain("Is the third one in?");
  expect(h.heard[0]!.match(/These words went to task/g)).toHaveLength(1);
  h.who(m.seq, { ...page, helps: true, answered: true });
  await q.close();
  h.heard.length = 0;
  const r = h.boot();
  await r.idle();
  expect(h.heard).toEqual([]);
  h.release();
});

test("what it is told is true of the task: busy, ended, stopped by them", () => {
  const line = (state: string, stopped?: boolean) => helpLine({ ...page, ...(stopped ? { stopped } : {}) }, () => state);
  expect(line("working")).toContain("in the middle of a long step");
  expect(line("failed")).toContain("which failed without answering");
  expect(line("dropped")).toContain("which is over without answering");
  for (const l of [line("failed"), line("dropped")]) expect(l).toContain("What they ask to have done, if anything, is yours to take up now.");
  expect(line("done_claimed")).toContain("ended its turn without answering");
  // Its own words count only when they were to this message; and what it was told before no longer holds once the person moved it.
  expect(helpLine({ unheard: true }, () => undefined)).not.toContain("You have answered");
  expect(helpLine({ unheard: true, answered: true, moved: true }, () => undefined)).toMatch(/gave you this message themselves.*yours to take up now.*don't answer it again/);
  expect(line("working", true)).toContain("which the user has stopped. A question is no word to go on: it stays stopped");
  for (const l of [line("working"), line("failed"), line("done", true)]) expect(l).toContain("say plainly that it isn't known yet; never guess it");
  expect(helpLine({ ...page, said: "Looking now." }, () => "working")).toContain('All they have seen from it is "Looking now."');
  expect(helpLine(undefined, () => undefined)).toBe("");
});

test("'Go on' misread as a question about a stopped task: Ducter can still pass it on", async () => {
  const h = home(undefined);
  let got: unknown;
  const fr = fakeRunner(async (_i, s) => {
    got = await h.fc.callTool("task_send", { taskId: "t1", text: "go on" });
    s.end();
  });
  h.fc.core.straightHelps = () => ({ ...page, stopped: true });
  const p = createPartner(h.fc.core, fr.runner, { prewarm: false, settleMs: 0, onError: () => {}, memory: fakeMemory().memory, bridge: null });
  stops.push(() => p.close());
  p.onTrigger(h.say("Go on with the rest, please."));
  await p.idle();
  expect(JSON.stringify(got)).toContain('"ok":true');
});
