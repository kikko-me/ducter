// What starts work with a list again (one-work.md §14): only with every reason on record, and one call until something
// moved. A real core; fake readings and sessions, its own clock. Each hold is one a start got past once, or would have.
// The days over 1 s run every look of the clock: only that shows a call that comes hours after it should have been over.
import { afterEach, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { OLD_MS, STOP_MS, THEIRS_MS } from "../src/piece-check.ts";
import type { NextFacts } from "../src/next-ask.ts";
import { DAY_TOLD_MAX } from "../src/next-step.ts";
import type { PieceRead, PiecesFacts } from "../src/pieces-ask.ts";
import { LASTS_MS, READS_DAY, READS_FAIL, READS_WORK } from "../src/pieces.ts";
import { att, boot, flush, HOUR, line, listed, MIN, NAMES, outside, own, partner, person, stops, type H } from "./pieces-boot.ts";

afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
/** "made N": thing N is there. */
const made = (f: PiecesFacts): PieceRead[] => f.lines.flatMap((l, i) => ((m) => (m ? [{ n: Number(m[1]), state: "made" as const, see: [i + 1] }] : []))(/made (\d)/.exec(l.text)));
const LONG = STOP_MS + 2 * MIN;
/** A list, one thing made, and it stopped with the others left: what is called for. */
async function stopped(o: Parameters<typeof boot>[0] = {}) {
  const h = await boot({ read: made, ...o });
  await listed(h);
  h.report("t1", "made 1. The search is next.");
  h.rest("t1");
  return h;
}
const turn = (h: H, text: string, state?: Bodies["report"]["state"]) => (h.run("t1"), h.report("t1", text, state), h.rest("t1"));

test("it stops with work of its own left and says so: called once, by name, after three minutes; a call that moved nothing has no second one", async () => {
  const h = await stopped();
  await h.go(STOP_MS - MIN);
  expect(h.sent.length).toBe(0);
  await h.go(3 * MIN);
  expect(h.sent.map((s) => [s.taskId, s.text.includes("“Search”"), s.text.includes("“Sidebar”")])).toEqual([["t1", true, false]]);
  expect(h.nexts.at(-1)!.left).toEqual(NAMES.slice(1));
  for (let i = 0; i < 6; i++) turn(h, `still at it ${i}`), await h.go(20 * MIN);
  await h.go(20 * HOUR, 10 * MIN);
  expect([h.sent.length, h.cards().length, h.core.taskListOf!("t1")!.rest]).toEqual([1, 0, "stopped"]); // it stands with its plain line
  turn(h, "made 2");
  await h.go(LONG);
  expect(h.sent.length).toBe(2); // something moved
});

test("what holds it: a question, a wait, a helper at work, words to leave it for now", async () => {
  const ask = (h: H, more = {}) => h.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "The blue one?", reversible: true, ...more } } as never);
  const holds: Record<string, (h: H) => unknown> = {
    card: (h) => ask(h),
    "a card about one thing": (h) => ask(h, { aside: true }),
    "questions in its report": (h) => h.say("report", "t1", { state: "needs_input", summary: "Which one?", questions: [{ id: "q", text: "Which one?" }], evidence: [] }),
    wait: (h) => h.core.work.waiters.arm({ reason: "the build", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 3 * HOUR).toISOString() } as never),
    helper: (h) => (h.open("r1"), h.pass("t1", "r1")),
    "leave it for now": (h) => h.say("pieces", "t1", { by: "read", changes: [], will: { go: false, seq: h.core.log.head(), at: new Date(h.clock.now()).toISOString() } }, "system"),
  };
  for (const [why, hold] of Object.entries(holds)) {
    const h = await stopped();
    hold(h);
    await h.go(2 * HOUR, 5 * MIN);
    expect([why, h.sent.filter((s) => s.taskId === "t1").length]).toEqual([why, 0]);
  }
});

test("a pause, its conversation in the person's terminal and a question asked in a chat hold it too", async () => {
  const at = "2026-12-29T08:00:00.000Z";
  const channel = (h: H, kind: string, body: object, origin = "task") => h.core.log.append({ stream: "channel", origin, kind, body: { taskId: "t1", ...body } } as never);
  const holds: Record<string, (h: H) => unknown> = {
    paused: (h) => (channel(h, "decision", { decisionId: "d1", question: "Go on?", reversible: true, stalled: { n: 3, what: "stopped", ask: "Go on?" } }), h.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "hold", by: "user" } } as never)),
    terminal: (h) => writeFileSync(join(h.dir, "in-terminal.json"), JSON.stringify({ version: 1, tasks: { t1: { at, state: "yours", agent: "codex", sessionId: "s1", device: "local", command: "codex resume s1", since: 0 } } })),
    chat: (h) => (channel(h, "bridge_msg", { direction: "in", state: "task", messageId: "m1", text: "Do it", helper: "x" }), channel(h, "bridge_msg", { direction: "out", state: "sent", messageId: "m2", inReplyTo: "bound-m1", helper: "x", text: "Which one?", ask: true })),
    nothing: () => {},
  };
  for (const [why, hold] of Object.entries(holds)) {
    const h = await stopped();
    hold(h);
    await h.core.stop();
    const again = await boot({ dir: h.dir, clock: h.clock, read: made });
    await again.go(2 * HOUR, 5 * MIN);
    expect([why, again.sent.some((s) => s.text.includes("On the list"))]).toEqual([why, why === "nothing"]);
  }
});

test("what somebody said there and no reading got through yet holds it; once it was read, the call goes", async () => {
  const h = await stopped({ read: () => { throw new Error("no answer"); } });
  await h.go(LONG);
  expect([h.facts.length > 0, h.sent.length]).toEqual([true, 0]);
  h.read = made;
  await h.go(20 * MIN);
  expect(h.sent.length).toBe(1);
});

test("its last words count, reported or not: a question in plain words, a review or a date they name is a step that isn't its own, and holds all of it", async () => {
  for (const words of ["Shall I go on with the search?", "It is with the reviewer.", "The numbers come on Friday."]) {
    const h = await stopped({ next: (f) => (f.closing?.includes(words) ? { steps: [...outside("wait").steps, ...own("the search").steps] } : own("the search")) });
    h.run("t1");
    h.say("task_event", "t1", { role: "assistant", text: words });
    h.rest("t1");
    await h.go(6 * HOUR, 10 * MIN);
    expect([h.sent.length, h.nexts.at(-1)!.closing]).toEqual([0, words]);
  }
});

test("a step of its own that waits for another is no reason either; a reading that finds nothing left to do calls nobody", async () => {
  for (const next of [{ steps: [{ who: "own" as const, what: "merge it", after: "the review" }] }, { steps: [] }]) {
    const h = await stopped({ next: () => next });
    await h.go(6 * HOUR, 10 * MIN);
    expect(h.sent.length).toBe(0);
  }
});

test("ten pauses of somebody steering it: none is started; what it leaves after its own report waits four hours for them", async () => {
  const h = await stopped();
  for (let i = 0; i < 10; i++) {
    h.run("t1");
    person(h, `Like this rather, ${i}`);
    // The runner's reminder and Ducter's news ask for no work: it is as much theirs as before.
    h.say("task_event", "t1", { role: "user", from: i % 3 ? "runner" : "ducter", text: "Report status", raw: { cause: i % 3 ? "nudge" : "news" } }, "system"), h.heard("t1");
    if (i % 2) h.report("t1", `changed ${i}`);
    else h.say("task_event", "t1", { role: "assistant", text: `Changed ${i}.` });
    h.rest("t1");
    await h.go([19, 40, 90, 150, 197][i % 5]! * MIN, 5 * MIN);
  }
  expect(h.sent.length).toBe(0);
  await h.go(THEIRS_MS - 3 * HOUR, 5 * MIN);
  expect(h.sent.length).toBe(1);
  // The words its turn ended with count as a report does; before the four hours it is still theirs.
  h.run("t1");
  partner(h, "They want it blue");
  h.say("task_event", "t1", { role: "assistant", text: "It is blue. The search is next." });
  h.rest("t1");
  await h.go(THEIRS_MS - 10 * MIN, 10 * MIN);
  expect(h.sent.length).toBe(1);
  await h.go(20 * HOUR, 10 * MIN);
  expect(h.sent.length).toBe(2);
});

const closing = (h: H, text: string) => (h.say("task_event", "t1", { role: "assistant", text }), h.rest("t1"));
test("words it had not heard, or a turn that did not get through, are no line of its own", async () => {
  for (const how of ["unheard", "failed"]) {
    const h = await stopped();
    h.run("t1");
    const text = "Go on.";
    how === "failed" ? person(h, text) : h.say("task_event", "t1", { role: "user", from: "user", text }, "user");
    h.say("task_event", "t1", { role: "assistant", text: how === "failed" ? "You've hit your limit" : "The first is in." });
    h.say("task_event", "t1", { role: "system", raw: { kind: "turn_ended", outcome: how === "failed" ? "failed" : "completed" } });
    h.rest("t1");
    await h.go(12 * HOUR, 10 * MIN);
    expect([how, h.sent.length]).toEqual([how, 0]);
  }
});

test("all that is left is someone else's and nothing would wake it: told once to set a wait, and whose turn it was stays so", async () => {
  let next = outside("the reviewer's answer");
  const h = await stopped({ next: () => next });
  h.run("t1");
  person(h, "Like this rather");
  closing(h, "Done so. It is with the reviewer.");
  await h.go(12 * HOUR, 10 * MIN);
  expect([h.sent.length, h.sent[0]!.text.includes("wait_for")]).toEqual([1, true]);
  // It names a step of its own after that: still theirs, for four hours.
  h.run("t1");
  next = own("the search");
  closing(h, "No wait to set. The search is next.");
  await h.go(THEIRS_MS - 10 * MIN, 10 * MIN);
  expect(h.sent.length).toBe(1);
  await h.go(HOUR, 10 * MIN);
  expect(h.sent.length).toBe(2);
  // With a wait set there is nothing to say.
  const w = await stopped({ next: () => outside("the reviewer's answer") });
  w.core.work.waiters.arm({ reason: "the review", taskId: "t1", wakes: "task", at: new Date(w.clock.now() + 20 * HOUR).toISOString() } as never);
  await w.go(12 * HOUR, 10 * MIN);
  expect(w.sent.length).toBe(0);
});

test("whose turn it is: what comes back, news, a reminder, a round, a note or another's work leaves it theirs, however many and over a restart; only a call of Ducter's own ends it", async () => {
  const opened = (h: H, cause: string, from = "ducter") => (h.run("t1"), h.say("task_event", "t1", { role: "user", from, text: `for ${cause}`, raw: { cause } }, "system"), h.heard("t1"), h.report("t1", `after ${cause}`), h.rest("t1"));
  for (const cause of ["result", "news", "nudge", "rhythm", "partner", "handover", "goes_on", "background", "next"]) { // that "next" is no call to go on: only to compare or to ask
    let h = await stopped();
    h.run("t1"), person(h, "Like this rather"), h.report("t1", "Done so. The search is next."), h.rest("t1");
    await h.go(5 * MIN);
    for (let i = 0; i < (cause === "result" ? 80 : 1); i++) opened(h, cause, cause === "nudge" ? "runner" : "ducter");
    if (cause === "result") await h.core.stop(), (h = await boot({ dir: h.dir, clock: h.clock, read: made }));
    await h.go(THEIRS_MS - 10 * MIN, 10 * MIN);
    expect([cause, h.sent.length]).toEqual([cause, 0]);
    await h.go(30 * MIN, 5 * MIN);
    expect([cause, h.sent.length]).toEqual([cause, 1]);
    if (cause !== "news") continue;
    turn(h, "made 2"); // after its call, three minutes
    await h.go(LONG);
    expect(h.sent.length).toBe(2);
  }
});

test("what waits is no next step: the call leaves it out with all that comes after it, Do the rest says what it waits for, and with nothing else left nobody is called", async () => {
  const h = await stopped();
  const wait = (name: string, more = {}) => ({ id: h.piece("t1", name).id, waits: true, ...more });
  h.say("pieces", "t1", { by: "read", changes: [wait("Settings", { note: "the reviewer's answer" }), { id: h.piece("t1", "Pictures").id, after: [h.piece("t1", "Settings").id] }] }, "system");
  await h.go(LONG);
  expect(h.sent.length).toBe(1);
  expect(["Search", "Shortcuts", "Settings", "Pictures"].map((x) => h.sent[0]!.text.includes(`“${x}”`))).toEqual([true, true, false, false]);
  await h.go(MIN);
  expect(await h.check.rest("t1")).toBe(true);
  const [next, waits] = h.sent[1]!.text.split("These wait for something else");
  expect(["Search", "Settings", "Pictures"].map((x) => [next!.includes(`“${x}”`), waits!.includes(`“${x}”`)])).toEqual([[true, false], [false, true], [false, true]]);
  expect(waits).toContain("“Settings” (the reviewer's answer)");

  const w = await stopped();
  await w.pieces.fresh("t1");
  w.say("pieces", "t1", { by: "read", changes: NAMES.slice(1).map((name) => ({ id: w.piece("t1", name).id, waits: true })) }, "system");
  expect([w.check.due("t1"), w.check.due("t1", undefined, false)]).toEqual([undefined, expect.any(Number)]); // to set a wait it may be told
  await w.go(6 * HOUR, 10 * MIN);
  expect(w.sent.length).toBe(0);
  expect(await w.check.rest("t1")).toBe(true);
  expect(w.sent[0]!.text).not.toContain("one after another");
});

test("words of theirs that no reading has read yet hold it, also when its own line came after them", async () => {
  const h = await stopped();
  await h.go(MIN);
  h.read = () => { throw new Error("no answer"); };
  h.run("t1"), person(h, "Leave the settings to me"), h.say("task_event", "t1", { role: "assistant", text: "All right. The search is next." }), h.rest("t1");
  expect([h.pieces.reads("t1"), h.pieces.unread("t1"), h.check.due("t1")]).toEqual([true, true, undefined]);
  h.read = made;
  await h.pieces.fresh("t1");
  expect(h.check.due("t1")).toBeGreaterThan(THEIRS_MS - 5 * MIN);
});

test("with no reading to be had, \"leave it for now\" stays so, and no other rule takes over", async () => {
  const h = await stopped({ read: () => { throw new Error("no answer"); } });
  h.say("pieces", "t1", { by: "read", changes: [], will: { go: false, seq: h.core.log.head(), at: new Date(h.clock.now()).toISOString() } }, "system");
  for (let i = 0; i < 10; i++) h.report("t1", `word ${i}`), await h.go(HOUR, 10 * MIN);
  expect([h.pieces.reads("t1"), h.sent.length, h.check.state("t1")]).toEqual([false, 0, "held"]);
});

test("the last reading there was took in all of it: with none left for what comes, nothing is started either", async () => {
  const h = await stopped(); // its first reading found a thing made: beside the forty
  for (let i = 0; h.facts.length < READS_WORK + 1; i++) h.report("t1", `word ${i}`), await h.pieces.fresh("t1");
  expect([h.pieces.unread("t1"), h.pieces.of("t1").upTo >= h.core.log.read({ stream: "task:t1", kinds: ["report"], limit: 1 })[0]!.seq, h.check.due("t1")]).toEqual([false, true, undefined]);
  await h.go(6 * HOUR, 10 * MIN);
  expect(h.sent.length).toBe(0);
});

test("their tap: twice is once; one that couldn't be told says so, and the next one goes", async () => {
  const h = await stopped({ next: () => ({ steps: [] }) });
  h.refuse = true;
  expect(await h.check.rest("t1")).toBe(false);
  expect(h.check.state("t1")).toBe("stopped"); // the button is there still
  h.refuse = false;
  expect(await Promise.all([h.check.rest("t1"), h.check.rest("t1")])).toEqual([true, true]);
  expect(h.sent.length).toBe(1);
});

/** Catches a big work that stands half made overnight (12 hours by the fake clock, so a few seconds). 28 things, and a maker that does what `turn` says each time it is called, ten minutes later. */
async function twentyEight(turn: (h: H, n: number) => void, o: { midway?: boolean; hours?: number } = {}) {
  const all = Array.from({ length: 28 }, (_, i) => `Part ${i + 1}`);
  const h = await boot({ read: (f) => f.lines.flatMap((l, i): PieceRead[] => ((m) => (m ? [{ ...(m[1] === "made" ? { n: Number(m[2]), state: "made" as const } : m[1] === "add" ? { name: `Extra ${m[2]}`, state: "open" as const } : { n: Number(m[2]), name: `Again ${l.seq}` }), see: [i + 1] }] : []))(/(made|add|rename) (\d+)/.exec(l.text))) });
  h.open("t1");
  h.pieces.give("t1", all.map((name) => ({ name, done: name })));
  h.report("t1", "Begun. The first is next.");
  h.rest("t1");
  let n = 0;
  for (let at = 0; at < (o.hours ?? 12) * HOUR; at += 5 * MIN) {
    if (h.sent.length > n) {
      h.run("t1");
      if (o.midway) h.report("t1", `Half of ${n + 1} is there.`), await h.pieces.fresh("t1");
      await h.go(10 * MIN, 10 * MIN), (at += 10 * MIN), turn(h, ++n), h.rest("t1");
    }
    await h.go(5 * MIN, 5 * MIN);
  }
  return h;
}
test("28 things and nobody there for twelve hours: all are made, for a call or a reading after which one was doesn't count", async () => {
  // It says something midway too, so each thing takes two readings: more than a work has in a day.
  const h = await twentyEight((h, n) => h.report("t1", `made ${n}. The next one is next.`), { midway: true });
  expect(h.facts.length).toBeGreaterThan(READS_WORK);
  expect([h.pieces.of("t1").pieces.filter((p) => p.state === "made").length, h.sent.length, h.pieces.reads("t1")]).toEqual([28, 28, true]);
});

test("a maker that only shuffles its list stops being called: renamed, added and taken back is no progress", async () => {
  const h = await twentyEight((h, n) => (n === 1 ? h.report("t1", "made 1") : h.report("t1", `${n % 2 ? "add" : "rename"} ${n}. The next one is next.`)), { hours: 6 });
  expect(h.sent.length).toBe(2);
});

test("what counts toward the twelve in a day is a call after which nothing was made, also when something else moved", async () => {
  // Each time the person's yes and their taking it back move the list; nothing is made.
  const h = await stopped();
  await h.go(LONG);
  for (let i = 0; i < 30; i++) {
    turn(h, `no luck ${i}`);
    h.say("pieces", "t1", { by: "read", changes: [], will: { go: true, seq: h.core.log.head(), at: new Date(h.clock.now()).toISOString() } }, "system");
    await h.go(20 * MIN);
  }
  expect(h.sent.length).toBe(DAY_TOLD_MAX);
});

test("the one who gave it the work holds nothing, whatever it is busy with: an Auto's giver or the person's other task; who was asked holds it until it is back", async () => {
  const handoff = (h: H, from: string, to: string, state: string) => h.core.log.append({ stream: "channel", origin: "system", kind: "handoff", body: { handoffId: `ho_${from}`, key: `${from}|a`, from: { task: from }, to: { helper: "a", name: "Reviews" }, item: { kind: "text", ref: "x" }, said: "do it", state, givenAt: "", at: "", taskId: to, own: true } } as never);
  const back = (h: H, from: string, to: string) => h.say("bring", to, { bringId: `b_${from}_again`, by: { taskId: from, title: from }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: "" });
  const ways: Record<string, [(h: H) => unknown, boolean]> = {
    "an Auto's giver": [(h) => handoff(h, "o1", "t1", "taken"), true],
    "the person's other task": [(h) => h.pass("o1", "t1"), true],
    "the giver, handed something back": [(h) => (h.pass("o1", "t1"), back(h, "t1", "o1")), true],
    "one it asked": [(h) => h.pass("t1", "o1"), false],
    "one it asked through an Auto": [(h) => handoff(h, "t1", "o1", "taken"), false],
    "one that said done, and is on something else now": [async (h) => (h.pass("t1", "o1"), h.report("o1", "Looked at it.", "done"), await h.go(1000, 1000), h.run("o1")), true],
    "one that handed its work back, and is on something else now": [(h) => (h.pass("t1", "o1"), back(h, "o1", "t1")), true],
    "one that handed it back and was asked again": [(h) => (h.pass("t1", "o1"), back(h, "o1", "t1"), back(h, "t1", "o1")), false],
    "an Auto's that gave it back": [(h) => (handoff(h, "t1", "o1", "taken"), handoff(h, "t1", "o1", "returned")), true],
  };
  for (const [why, [way, goes]] of Object.entries(ways)) {
    const h = await stopped();
    h.open("o1");
    await way(h);
    await h.go(MIN);
    expect([why, h.core.tasks.get("o1")!.attention]).toEqual([why, "working"]);
    expect([why, h.core.taskListOf!("t1")!.rest]).toEqual([why, goes ? "stopped" : "working"]);
    await h.go(HOUR, 5 * MIN);
    expect([why, h.sent.filter((s) => s.taskId === "t1").length]).toEqual([why, goes ? 1 : 0]);
  }
});

test("a line older than a day starts nothing, whenever it is read: a home that was down for two or ten days starts no old work", async () => {
  for (const days of [2, 10]) {
    const h = await stopped();
    await h.core.stop();
    h.clock.advance(days * 24 * HOUR);
    const again = await boot({ dir: h.dir, clock: h.clock, read: made });
    await again.go(3 * HOUR, 5 * MIN);
    expect([again.sent.length, again.nexts.length]).toEqual([0, 0]);
  }
  const h = await stopped();
  await h.core.stop();
  h.clock.advance(HOUR);
  const again = await boot({ dir: h.dir, clock: h.clock, read: made });
  await again.go(LONG);
  expect(again.sent.length).toBe(1); // an hour is no holiday
  expect(OLD_MS).toBe(24 * HOUR);
});

test("work out for review is no stop: its pull request is read as it stands now, nothing is started and no card says that nothing gets finished", async () => {
  const h = await stopped({ next: (f) => (f.prs.length ? { steps: [{ who: "outside", what: "the review", pr: f.prs[0]!.ref }] } : own("the search")) });
  h.say("checkpoint", "t1", { text: "opened it", owns: ["acme/notes#7"] });
  await h.core.work.owned.sweep();
  for (let i = 0; i < 6; i++) await h.go(20 * MIN), turn(h, `round ${i}`);
  await h.go(3 * HOUR, 10 * MIN);
  expect([h.nexts.length > 0, h.sent.length, h.cards().length]).toEqual([true, 0, 0]);
});

test("everything made and nothing left to make: nobody is called", async () => {
  const h = await boot({ read: (f) => (line(f, "all there") ? NAMES.map((_, i) => ({ n: i + 1, state: "made", see: [line(f, "all there")] })) : []) });
  await listed(h);
  turn(h, "all there");
  await h.go(24 * HOUR, 10 * MIN);
  expect([h.sent.length, h.cards().length, h.check.state("t1")]).toEqual([0, 0, "given"]);
});

test("after a done report: one call about all that is open, on record once it went; no other before the person speaks, also over a restart, however long its list is", async () => {
  const h = await stopped();
  h.pieces.give("t1", Array.from({ length: 40 }, (_, i) => ({ name: `Thing ${i}` }))); // more acts than any list keeps
  h.refuse = true;
  turn(h, "all of it is there", "done");
  await h.go(LONG);
  expect(h.core.log.read({ kinds: ["next_step"], limit: 20 }).filter((e) => (e.body as Bodies["next_step"]).said).length).toBe(0); // it never heard it
  h.refuse = false;
  await h.go(15 * MIN);
  expect([h.sent.length, h.sent[0]!.text.includes("only once"), h.sent[0]!.text.includes("“Search”")]).toEqual([1, true, true]);
  for (let n = 2; n < 6; n++) turn(h, `made ${n}, and that is all`, "done"), await h.go(HOUR, 5 * MIN);
  await h.core.stop();
  const again = await boot({ dir: h.dir, clock: h.clock, read: made });
  await again.go(12 * HOUR, 10 * MIN);
  expect([h.sent.length, again.sent.length, again.check.state("t1")]).toEqual([1, 0, "given"]);
});

test("a call nobody could hear is tried three times, and then the partner is told once", async () => {
  const h = await stopped();
  h.refuse = true;
  await h.go(6 * HOUR, 5 * MIN);
  const notes = h.core.log.read({ kinds: ["next_step"], limit: 20 }).map((e) => e.body as Bodies["next_step"]);
  expect(notes.filter((n) => n.said).length).toBe(0);
  expect(notes.filter((n) => n.stuck).length).toBe(1);
});

test("a done report to the person's own words is their answer: no call, but Do the rest starts it at once for exactly what is left; All good only once it is handed over", async () => {
  const h = await stopped();
  h.run("t1");
  person(h, "Finish the search");
  h.report("t1", "made 2", "done");
  h.rest("t1");
  await h.go(20 * HOUR, 10 * MIN);
  expect([h.sent.length, h.pieces.allGood("t1")]).toEqual([0, false]);
  expect(await h.check.rest("t1")).toBe(true);
  await flush();
  expect([h.sent.length, h.sent[0]!.text.includes("“Settings”"), h.sent[0]!.text.includes("“Search”")]).toEqual([1, true, false]);
});

test("their tap is there for work that only stopped, too, days later; All good isn't", async () => {
  const h = await stopped({ next: () => ({ steps: [] }) });
  await h.go(3 * 24 * HOUR, HOUR);
  const ws = new WebSocket(`ws://127.0.0.1:${h.core.port}/ws`, { headers: { Authorization: `Bearer ${h.core.token}` } } as never);
  stops.push(() => ws.close());
  const got: unknown[] = [];
  ws.onmessage = (m) => ((f) => void (f.t === "task_list_done" && got.push([f.op, f.ok])))(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello", client: "web", cursors: {} }));
  const tap = async (op: string, n: number) => {
    ws.send(JSON.stringify({ t: "task_list_act", taskId: "t1", op }));
    while (got.length < n) await flush();
  };
  await tap("good", 1);
  h.refuse = true; // its maker can't be told
  await tap("rest", 2);
  h.refuse = false;
  await tap("rest", 3);
  expect([got, h.sent.length]).toEqual([[["good", false], ["rest", false], ["rest", true]], 1]);
});

test("one thing they want done again starts at once for just that, and stands under Now", async () => {
  const h = await boot();
  await listed(h);
  const { id } = h.piece("t1", "Search");
  h.say("pieces", "t1", { by: "read", changes: [{ id, state: "made" }] }, "system");
  turn(h, "I need a rest.");
  expect(await h.check.rest("t1", id)).toBe(true);
  h.run("t1");
  await flush();
  expect([h.sent.length, h.sent[0]!.text.includes("Search"), h.sent[0]!.text.includes("Tabs")]).toEqual([1, true, false]);
  expect(h.core.taskListOf!("t1")!.items.filter((i) => i.at === "now").map((i) => i.name)).toEqual(["Search"]);
});

test("words like \"ok\" with nothing made tick nothing, whatever the reading says; to a done report they take it whole", async () => {
  const yes = (f: PiecesFacts): PieceRead[] => ((n) => (n ? f.list.map((_, i) => ({ n: i + 1, state: "checked" as const, see: [n] })) : made(f)))(line(f, "ok then"));
  const h = await stopped({ read: yes });
  await h.go(2 * MIN);
  h.run("t1");
  person(h, "ok then");
  h.report("t1", "going on");
  h.rest("t1");
  await h.go(30 * MIN, 5 * MIN);
  expect(h.pieces.of("t1").pieces.map((p) => p.state)).toEqual(["closed", ...Array(5).fill("open")]);
});

test("a day's readings have one end for the home and one for a work, those that failed too, and a start of Ducter gives no new ones; with none left nothing is started", async () => {
  const h = await stopped({ next: () => ({ steps: [] }) });
  const read = async (g: H, n: number) => {
    for (let i = 0; i < n; i++) g.report("t1", `word ${i}`), await g.pieces.fresh("t1");
  };
  await read(h, READS_WORK + 20);
  expect([h.facts.length, h.pieces.reads("t1"), h.check.has("t1")]).toEqual([READS_WORK + 1, false, true]); // the first found a thing made
  await h.core.stop();
  const again = await boot({ dir: h.dir, clock: h.clock, read: made });
  await read(again, 5);
  expect(again.facts.length).toBe(0);
  for (const id of ["t2", "t3", "t4"]) {
    await listed(again, id);
    for (let i = 0; i < READS_WORK; i++) again.report(id, `word ${i}`), await again.pieces.fresh(id);
  }
  expect(again.facts.length).toBe(READS_DAY - READS_WORK - 1);
  await again.go(25 * HOUR, HOUR);
  expect(again.pieces.reads("t1")).toBe(true);
});

test("no model that works: three tries, then none until some other cheap reading worked", async () => {
  const h = await stopped({ read: () => { throw new Error("no answer"); } });
  for (let i = 0; i < 40; i++) h.report("t1", `word ${i}`), await h.go(HOUR, 10 * MIN);
  expect([h.facts.length, h.sent.length, h.check.state("t1")]).toEqual([READS_FAIL, 0, "stopped"]); // it stands with its line and its tap
  h.core.log.append({ stream: "looks", origin: "system", kind: "look_used", body: { what: "gist", model: "small", n: 1, inTokens: 1, outTokens: 1 } } as never);
  h.read = made;
  h.report("t1", "made 2");
  await h.go(HOUR, 5 * MIN);
  expect(h.piece("t1", "Search").state).toBe("made");
});

test("finished for more than a day: a small question gives it no list, no reading and no call", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : NAMES.map((name) => ({ name, state: "open", see: [1] }))) , on: true });
  h.open("t1");
  await h.go(LASTS_MS - MIN);
  h.report("t1", "it is there", "done");
  h.core.tasks.setState("t1", "done", "warm");
  await h.go(3 * 24 * HOUR, HOUR);
  h.run("t1");
  person(h, "Which colour was it?");
  await h.go(3 * MIN);
  h.say("task_event", "t1", { role: "assistant", text: "Blue." });
  h.rest("t1");
  await h.go(5 * HOUR, 10 * MIN);
  expect([h.facts.length, h.sent.length, att(h)]).toEqual([0, 0, "blocked"]);
});
