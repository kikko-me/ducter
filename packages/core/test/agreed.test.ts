// 说好的 / What we agreed and Ducter in the talk (design/work-engine.md §5a), with the real core and the real runner:
// what may stand on the page, who gets it and when, who has read it, and that the person's words never wait for
// Ducter's answer. Sessions, readings and answers are scripted, the clock is a fake one; the work is made up.
import { afterEach, expect, test } from "bun:test";
import type { Bodies } from "@ducter/protocol";
import { blocksOf } from "@ducter/protocol/src/transcript.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createRunner } from "../../runner/src/index.ts";
import { FRONT_NOTE } from "../../runner/src/direct.ts";
import { pageText } from "../src/agreed.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { FRONT_MS } from "../src/front.ts";
import { frontPrompt, type FrontAnswer, type FrontFacts } from "../src/front-ask.ts";
import type { PiecesHoldsAsk } from "../src/pieces-holds-ask.ts";
import { wordId } from "../src/said-so-far.ts";
import type { PieceRead, PiecesFacts } from "../src/pieces-ask.ts";
import { tempDir, tick } from "./helpers.ts";

class Sess implements HarnessSession {
  turn = false;
  gone = false;
  canSteer = true;
  read: string[] = [];
  /** It takes words and shows no sign of having read them. */
  deaf = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(readonly id: string, readonly spec: SessionSpec) {}
  busy = () => this.turn;
  async send(text: string, mode: "turn" | "steer" = "turn", _i?: unknown, _f?: unknown, inputId?: string) {
    if (mode === "turn") this.turn = true;
    this.read.push(text);
    if (!this.deaf) this.emit({ role: "system", raw: { kind: "user_echo", input: text, ...(inputId ? { inputId } : {}) } });
    if (!this.deaf && mode === "turn") this.emit({ role: "assistant", text: "On it." });
  }
  end() {
    if (this.turn) (this.turn = false), this.emit({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
  }
  async interrupt() {
    this.end();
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
class Agent implements HarnessPort {
  live: Sess[] = [];
  async start(spec: SessionSpec) {
    const s = new Sess(spec.resumeSessionId ?? `native-${this.live.length + 1}`, spec);
    this.live.push(s);
    return s;
  }
  available = async () => [];
}

const T = "t_site";
const H = "t_help";
const WANT = "Every page loads in under a second.";
const DARK = "Keep the header dark on every page.";
const PALE = "Make the header pale on every page.";
const NAMES = ["Home", "Prices", "Stories", "Contact", "Search", "Basket"];
const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await tick();
};
type World = { agent: Agent; facts: FrontFacts[]; front?: (f: FrontFacts) => Promise<FrontAnswer> | FrontAnswer; holds: PiecesHoldsAsk; on: boolean; noFront?: true; /** What a reading of the reports says of the list. */ read?: (f: PiecesFacts) => PieceRead[] };

function boot(dir: string, at: number, w: World) {
  const clock = new FakeClock(at);
  let n = 0;
  const core = startCore({
    decide: { backend: () => ({ id: "model", read: async () => ({ pick: "A" }) }) },
    dataDir: dir, port: 0, batchMs: 5, push: false, browser: false, clock, holdsAsk: w.holds,
    pieces: { on: w.on, ask: async (f: PiecesFacts) => ({ things: w.read?.(f) ?? [] }), ...(w.noFront ? {} : { front: async (f: FrontFacts) => (w.facts.push(f), w.front ? w.front(f) : { answer: "Two of six are done." }) }) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.setPartner({ onTrigger: () => {} });
  const runner = createRunner(core as never, { harness: w.agent as never, newId: () => [T, H][n++]!, parkIdleMs: 0 });
  core.setRunner(runner);
  let over = false;
  const stop = async () => void (!over && ((over = true), await runner.dispose(), await core.stop()));
  stops.push(stop);
  const say = (kind: string, id: string, body: object, origin = "task") => core.log.append({ stream: `task:${id}`, origin, kind, body: { taskId: id, ...body } } as never);
  const events = (id = T) => core.log.read({ stream: `task:${id}`, limit: 10_000, kinds: ["task_event"] }).map((e) => ({ seq: e.seq, ...(e.body as Bodies["task_event"]) }));
  return {
    core, runner, clock, stop, say, events, agreed: core.agreed!,
    /** What the task's composer sends (ws.ts task_send). */
    person: (text: string, clientId?: string) => runner.send(T, text, undefined, "user", clientId, undefined, { cause: "person", ...(core.front?.has(T) ? { front: true, asksNothing: true } : {}) }),
    answers: (id = T) => events(id).filter((b) => b.role === "assistant" && b.from === "ducter").map((b) => b.text),
    lines: () => core.agreed!.lines(T).map((l) => l.text),
    list: () => core.taskListOf!(T)!,
  };
}
type Home = ReturnType<typeof boot>;
const settle = async (h: Home) => {
  for (let i = 0; i < 3; i++) await flush(), await Bun.sleep(10), await h.core.front?.idle();
};
async function start(o: Partial<World> & { list?: boolean; harness?: string } = {}) {
  const t = tempDir();
  stops.push(t.cleanup);
  // Every sentence of theirs holds (a quoted line is none, as holds-ask.ts reads it), and "pale" ends "dark".
  const holds: PiecesHoldsAsk = async (q) => ({ holds: [[q.message.text.startsWith("> ") ? q.message.text.indexOf("\n\n") + 2 : 0, q.message.text.length]], ...(q.message.text === PALE ? { over: q.list.filter((l) => l.text === DARK).map((l) => ({ word: l.word, part: l.part })) } : {}) });
  const w: World = { agent: new Agent(), facts: [], holds, on: true, ...o };
  const h = boot(t.dir, Date.parse("2026-12-29T08:00:00Z"), w);
  await h.runner.openTask({ persona: h.core.persona.id, title: "The site", brief: WANT, origin: "you", own: WANT, place: { kind: "none" }, harness: o.harness ?? "codex" } as never);
  await h.runner.whenStarted(T);
  if (w.on && o.list !== false) h.core.pieces!.give(T, NAMES.map((name) => ({ name, done: `${name} is live` })));
  await settle(h);
  return { h, w, s: () => w.agent.live[0]!, again: async (from: Home) => (await from.stop(), boot(t.dir, from.clock.now(), w)) };
}
/** A second session of the same work: it was given a thing to look at. */
async function helper(h: Home, w: World) {
  await h.runner.openTask({ persona: h.core.persona.id, title: "Look at Prices", brief: "Check the prices page.", place: { kind: "none" }, harness: "codex" } as never);
  await h.runner.whenStarted(H);
  h.say("bring", H, { bringId: "b_1", by: { taskId: T, title: "The site" }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(h.clock.now()).toISOString() });
  await settle(h);
  return w.agent.live[1]!;
}
const compact = async (h: Home, s: Sess) => {
  for (let i = 0; i < 2; i++) s.emit({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "auto", contextTokens: 9_000 } });
  await settle(h);
};
const last = (s: Sess, from: number) => s.read.slice(from).join("\n");

test("the page starts with the words the work was opened with, and a newer word stands where the older one stood", async () => {
  const { h } = await start();
  expect(h.lines()).toEqual([WANT]);
  await h.person(DARK);
  await h.person("Prices are per person.");
  await settle(h);
  await h.person(PALE);
  await settle(h);
  expect(h.lines()).toEqual([WANT, PALE, "Prices are per person."]);
  const l = h.agreed.lines(T)[1]!;
  expect(l.was?.map((x) => x.text)).toEqual([DARK]);
  const at = (seq: number) => h.core.log.read({ fromSeq: seq, limit: 1 })[0]!;
  expect([(at(l.seq).body as { text: string }).text, (at(l.was![0]!.seq).body as { text: string }).text]).toEqual([PALE, DARK]);
});

test("only the person's words or their yes can stand on it", async () => {
  const { h } = await start();
  // The partner's own note, its retelling of them, a report, an agent's words, and a reading that points at words that aren't there.
  await h.runner.send(T, "Use a blue header.", undefined, "partner");
  await h.runner.send(T, "The user would like a brown header.", undefined, "partner", undefined, undefined, { cause: "partner", conversation: true });
  h.say("report", T, { state: "progress", summary: "The header will be green.", questions: [], evidence: [] });
  h.say("task_event", T, { role: "assistant", text: "I decided on a red header." });
  h.say("said_read", T, { word: wordId("Use a blue header."), at: new Date(h.clock.now()).toISOString(), holds: [[0, 18]] }, "system");
  h.say("said_read", T, { word: wordId("I decided on a red header."), at: new Date(h.clock.now()).toISOString(), holds: [[0, 26]] }, "system");
  await settle(h);
  expect(h.lines()).toEqual([WANT]);
  // What Ducter suggests waits beside it: the person's yes puts it there word for word, their no takes it away.
  expect(h.agreed.suggest(T, { text: "The basket keeps its things for a week." })).toBe(true);
  expect(h.agreed.suggest(T, { text: "Stories have a picture each." })).toBe(true);
  expect(h.lines()).toEqual([WANT]);
  expect(h.core.record!(T).text).not.toContain("a week");
  const [a, b] = h.agreed.view(T).asks!;
  expect(h.agreed.answer(T, b!.id, false)).toBe(true);
  expect(h.agreed.answer(T, a!.id, true)).toBe(true);
  expect(h.agreed.answer(T, a!.id, true)).toBe(false);
  await settle(h);
  expect(h.agreed.lines(T).at(-1)).toMatchObject({ text: "The basket keeps its things for a week.", yes: true });
  expect(h.agreed.view(T).asks).toBeUndefined();
});

test("an edit is their word: it is on the Log, goes to every session at work, and counts as read when it was heard", async () => {
  const { h, w, s } = await start();
  await h.person(DARK);
  await settle(h);
  const two = await helper(h, w);
  expect(two.read.join("\n")).toContain(DARK);
  await settle(h);
  expect(h.agreed.view(T).readers).toEqual({ at: 2, read: 2 });
  const n = s().read.length, m = two.read.length;
  two.deaf = true;
  const id = h.agreed.lines(T)[1]!.id;
  expect(h.agreed.edit(T, { id, text: "Keep the header dark, but not on Stories." })).toEqual({ ok: true });
  await settle(h);
  for (const [x, from] of [[s(), n], [two, m]] as const) expect(last(x, from)).toContain("Keep the header dark, but not on Stories.");
  expect(h.agreed.view(T).readers).toEqual({ at: 2, read: 1 }); // sent to both, heard by one
  const e = h.events().findLast((b) => b.role === "user" && (b.raw as { agreed?: object })?.agreed)!;
  expect(e).toMatchObject({ from: "user", text: `> ${DARK}\n\nKeep the header dark, but not on Stories.` });
  expect(h.agreed.lines(T)[1]!.seq).toBe(e.seq);
  two.end(); // its turn is over: it had it
  await settle(h);
  // Taken off: gone for everybody, and said so.
  const k = s().read.length;
  expect(h.agreed.edit(T, { id: h.agreed.lines(T)[1]!.id })).toEqual({ ok: true });
  await settle(h);
  expect(h.lines()).toEqual([WANT]);
  expect(last(s(), k)).toContain("Keep the header dark, but not on Stories.");
  expect(h.core.record!(T).text).not.toContain("- Keep the header dark, but not on Stories.");
});

test("an edit starts nobody who rests, and is in front of what they do next", async () => {
  const { h, s } = await start();
  h.say("report", T, { state: "blocked", summary: "Waiting for prices.", questions: [], evidence: [] });
  s().end();
  await settle(h);
  const n = s().read.length;
  h.agreed.edit(T, { text: "No pop-ups." });
  await settle(h);
  expect(s().read.length).toBe(n);
  await h.runner.send(T, "Prices are here.", undefined, "partner");
  await settle(h);
  expect(last(s(), n)).toContain("No pop-ups.");
});

test("two devices changing the same line: both stand and both are shown, until the person keeps one", async () => {
  const { h } = await start();
  const id = h.agreed.lines(T)[0]!.id;
  expect(h.agreed.edit(T, { id, text: "Under two seconds is fine.", clientId: "mac-1" })).toEqual({ ok: true });
  expect(h.agreed.edit(T, { id, text: "Under half a second.", clientId: "phone-1" })).toEqual({ ok: true });
  expect(h.agreed.edit(T, { id, text: "Under half a second.", clientId: "phone-1" })).toEqual({ ok: true }); // resent: once
  expect(h.agreed.lines(T).map((l) => [l.text, l.both])).toEqual([["Under two seconds is fine.", id], ["Under half a second.", id]]);
  expect(h.core.record!(T).text).toContain("changed on two devices at once");
  h.agreed.edit(T, { id: h.agreed.lines(T)[0]!.id });
  expect(h.agreed.lines(T).map((l) => [l.text, l.both])).toEqual([["Under half a second.", undefined]]);
  h.agreed.edit(T, { id: h.agreed.lines(T)[0]!.id, text: "Under a second." });
  expect(h.agreed.lines(T).map((l) => [l.text, l.both, l.was?.length])).toEqual([["Under a second.", undefined, 2]]);
});

test("a line that may have ended another: both stand as one question, the makers are told which holds, and the person's answer lasts", async () => {
  const LOUD = "Leave the sounds out.", QUIET = "Some quiet sounds would be nice.";
  const { h, again } = await start({
    holds: async (q) => ({ holds: [[0, q.message.text.length]], ...(q.message.text === QUIET ? { maybe: q.list.filter((l) => l.text === LOUD).map(({ word, part }) => ({ word, part })) } : {}) }),
  });
  h.person(LOUD);
  await settle(h);
  h.person("The basket keeps its things.");
  await settle(h);
  h.person(QUIET);
  await settle(h);
  const lines = h.agreed.lines(T);
  const [a, b] = lines.filter((l) => l.unsure);
  // Side by side, the later one right under the one it may replace.
  expect(lines.slice(-3).map((l) => l.text)).toEqual([LOUD, QUIET, "The basket keeps its things."]);
  expect([a!.both, b!.both]).toEqual([a!.id, a!.id]);
  expect(h.core.record!(T).text).toContain(`${LOUD} (may have been replaced by the later [${b!.seq}]`);
  expect(h.core.record!(T).text).not.toContain(`${QUIET} (may`);
  expect(h.agreed.keepBoth(T, "nope:0")).toBe(false);
  expect(h.agreed.keepBoth(T, a!.both!)).toBe(true);
  expect(h.agreed.keepBoth(T, a!.both!)).toBe(false); // answered once
  expect(h.agreed.lines(T).filter((l) => l.unsure || l.both)).toEqual([]);
  const back = await again(h);
  await settle(back);
  expect(back.agreed.lines(T).filter((l) => l.unsure || l.both)).toEqual([]);
  expect(back.lines()).toEqual(expect.arrayContaining([LOUD, QUIET]));
});

test("of two that may be one, keeping the later takes the earlier off, and nothing is asked any more", async () => {
  const LOUD = "Leave the sounds out.", QUIET = "Some quiet sounds would be nice.";
  const { h } = await start({
    holds: async (q) => ({ holds: [[0, q.message.text.length]], ...(q.message.text === QUIET ? { maybe: q.list.filter((l) => l.text === LOUD).map(({ word, part }) => ({ word, part })) } : {}) }),
  });
  h.person(LOUD);
  h.person(QUIET);
  await settle(h);
  h.agreed.edit(T, { id: h.agreed.lines(T).find((l) => l.text === LOUD)!.id });
  expect(h.agreed.lines(T).filter((l) => l.unsure || l.both || l.text === LOUD)).toEqual([]);
  expect(h.lines()).toContain(QUIET);
});

test("without its own switch Ducter doesn't answer in the work's talk: the maker does, as in any task, and the page is there", async () => {
  const { h, w, s } = await start({ noFront: true });
  h.person("Is Home done?");
  await settle(h);
  expect([w.facts, h.answers(), h.core.front, h.list().front]).toEqual([[], [], undefined, undefined]);
  expect(s().read.at(-1)).toContain("Is Home done?");
  expect(s().read.join("\n")).not.toContain(FRONT_NOTE);
  expect(h.lines()).toContain(WANT);
});

const LARGE = "Search has to find words inside pictures too, and show the picture beside the hit.";
/** Work whose reader takes each line by who wrote it: what a thing is asked for in, what its maker or a checker says of it. */
const reading = (say: (l: PiecesFacts["lines"][number], i: number) => PieceRead[]) => (f: PiecesFacts) => f.lines.flatMap((l, i) => say(l, i + 1));
const look = async (h: Home) => {
  h.clock.advance(11 * 60_000);
  await settle(h);
  await h.core.pieces!.fresh(T);
  await settle(h);
};
const thing = (h: Home, name: string) => h.core.pieces!.of(T).pieces.find((p) => p.name === name)!;
const report = (h: Home, id: string, summary: string, state = "progress") => h.say("report", id, { state, summary, questions: [], evidence: [] });
const SEARCH = NAMES.indexOf("Search") + 1;

test("a session that lost what was asked for in a thing can't report it done: it gets the words whole and says it again", async () => {
  const { h, s } = await start({ noFront: true, harness: "claude-code", read: reading((l, i) => [
    ...(l.text === LARGE ? [{ n: SEARCH, note: "pictures too", state: "open" as const, see: [i] }] : []),
    ...(l.who === "maker" && l.text.includes("Search is finished") ? [{ n: SEARCH, state: "made" as const, see: [i] }] : []),
  ]) });
  h.person(LARGE);
  await look(h);
  await compact(h, s());
  const n = s().read.length;
  report(h, T, "Search is finished.");
  await look(h);
  expect([thing(h, "Search").state, thing(h, "Search").owed]).toEqual(["doing", T]);
  const got = last(s(), n);
  expect(got).toContain(`「${LARGE}」`);
  expect(got).toContain("“Search” as finished, but what the person asked for there was no longer in your context");
  report(h, T, "Compared: Search is finished.");
  await look(h);
  expect([thing(h, "Search").state, thing(h, "Search").owed]).toEqual(["made", undefined]);
});

test("a session that lost nothing is believed at once; one that says which thing it is on gets that thing's words with it", async () => {
  const { h, s } = await start({ noFront: true, harness: "claude-code", read: reading((l, i) => [
    ...(l.text === LARGE ? [{ n: SEARCH, note: "pictures too", state: "open" as const, see: [i] }] : []),
    ...(l.who === "maker" ? NAMES.flatMap((name, k) => (l.text.includes(`${name} is finished`) ? [{ n: k + 1, state: "made" as const, see: [i] }] : l.text.includes(`on ${name}`) ? [{ n: k + 1, state: "doing" as const, now: true, see: [i] }] : [])) : []),
  ]) });
  h.person(LARGE);
  await look(h);
  report(h, T, "Home is finished.");
  await look(h);
  expect(thing(h, "Home").state).toBe("made");
  await compact(h, s());
  const n = s().read.length;
  report(h, T, "Now on Search.");
  await look(h);
  expect(last(s(), n)).toContain(`「${LARGE}」`);
  report(h, T, "Search is finished.");
  await look(h);
  expect(thing(h, "Search").state).toBe("made");
  // It empties again: what it is given back holds what it is on, and not the rest of the list.
  report(h, T, "Now on Search.");
  expect(h.core.record!(T).text.split(LARGE).length).toBeGreaterThan(1);
});

test("what the person asked for is not put another way by a session: neither what counts as done, nor their page", async () => {
  const { h } = await start({ noFront: true, read: reading((l, i) => (l.who === "maker" ? [{ n: SEARCH, name: "Titles search", done: "titles are found", see: [i] }] : [])) });
  const before = h.lines();
  report(h, T, "Pictures are too slow to search, so Search now means titles only, and I wrote that into RULES.md.");
  await look(h);
  expect([thing(h, "Search").name, thing(h, "Search").done]).toEqual(["Search", "Search is live"]);
  expect(h.lines()).toEqual(before);
  const page = h.core.record!(T).text;
  expect(page).toContain("When something you were given seems to go against a line, ask the person");
  expect(page).toContain("A copy of them in a file of the repository is only for reading");
});

test("a look that never had the page ticks nothing; with the page it does", async () => {
  const { h, w, s } = await start({ noFront: true, read: reading((l, i) => [
    ...(l.who === "maker" && l.text.includes("Prices is finished") ? [{ n: NAMES.indexOf("Prices") + 1, state: "made" as const, see: [i] }] : []),
    ...(l.who === "other" ? [{ n: NAMES.indexOf("Prices") + 1, state: "checked" as const, see: [i] }] : []),
  ]) });
  report(h, T, "Prices is finished.");
  await look(h);
  const c = await helper(h, w);
  // Its own words are lost to it, and it answers before it was given anything again.
  h.say("task_event", H, { role: "system", from: "runner", raw: { readPage: "" } });
  const n = c.read.length;
  report(h, H, "Prices is good: it does what it was to do.", "done");
  await look(h);
  expect([thing(h, "Prices").state, thing(h, "Prices").owed]).toEqual(["made", H]);
  expect(last(c, n)).toContain("“Prices” as good without what was agreed for the whole work");
  h.say("task_event", H, { role: "system", from: "runner", raw: { readPage: "0123456789ab" } });
  report(h, H, "Compared with every line too: Prices is good.", "done");
  await look(h);
  expect(thing(h, "Prices").state).toBe("closed");
  expect(s().read.join("\n")).not.toContain("as good without");
});

test("forty lines are given whole; past that Ducter adds nothing, only puts together", async () => {
  const { h } = await start();
  for (let i = 1; i < 44; i++) h.agreed.edit(T, { text: `Rule ${i}: ${"x".repeat(300)} end${i}.` });
  const text = h.core.record!(T).text;
  for (let i = 1; i < 44; i++) expect(text).toContain(`end${i}.`);
  expect(h.agreed.suggest(T, { text: "One more." })).toBe(false);
  const [a, b] = h.agreed.lines(T);
  expect(h.agreed.suggest(T, { text: "Both in one.", over: [a!.id, b!.id] })).toBe(true);
  h.agreed.answer(T, h.agreed.view(T).asks![0]!.id, true);
  expect(h.agreed.lines(T).length).toBe(43);
  expect(h.agreed.lines(T)[0]!.text).toBe("Both in one.");
});

test("after a compaction it is given again, whole; until then it counts as not read", async () => {
  const { h, s } = await start({ harness: "claude-code" });
  await h.person(DARK);
  await settle(h);
  expect(h.agreed.hasRead(T, T)).toBe(true);
  const n = s().read.length;
  // Its agent lost everything it was told.
  await compact(h, s());
  const seen = last(s(), n);
  expect(seen).toContain(`- ${WANT}`);
  expect(seen).toContain(`- ${DARK}`);
  expect(h.events().some((b) => (b.raw as { readPage?: string })?.readPage === "")).toBe(true);
  expect(h.agreed.hasRead(T, T)).toBe(false); // said again into its turn, and not a sign yet that it was read
  s().end();
  await settle(h);
  expect(h.agreed.hasRead(T, T)).toBe(true);
});

test("over a restart everything stands: the lines, who read them, a suggestion, and words nobody answered yet", async () => {
  let hold = true;
  const x = await start({ front: () => (hold ? new Promise(() => {}) : { answer: "It holds." }) });
  await x.h.person(DARK);
  await flush();
  x.h.agreed.suggest(T, { text: "Stories have a picture each." });
  const before = x.h.agreed.lines(T);
  expect(x.h.answers()).toEqual([]);
  hold = false;
  const h = await x.again(x.h);
  await settle(h);
  for (let i = 0; i < 100 && !h.answers().length; i++) await Bun.sleep(10);
  expect(h.answers()).toEqual(["It holds."]);
  expect(h.agreed.lines(T).slice(0, before.length)).toEqual(before);
  expect(h.agreed.view(T).asks?.map((a) => a.text)).toEqual(["Stories have a picture each."]);
});

test("a maker replaced by a new session has the page before its first word", async () => {
  const { h, w } = await start();
  await h.person(DARK);
  await settle(h);
  const n = w.agent.live.length;
  await h.runner.renew!(T);
  await settle(h);
  await h.runner.send(T, "Go on.", undefined, "partner");
  await settle(h);
  const fresh = w.agent.live.slice(n).at(-1)!;
  expect(fresh.read[0]).toContain(`- ${DARK}`);
  expect(fresh.read.join("\n").split(`- ${DARK}`).length - 1).toBe(1);
});

test("their words are with the one at work before Ducter has answered, whole, and it is told not to answer", async () => {
  let give!: (a: FrontAnswer) => void;
  const { h, w, s } = await start({ front: () => new Promise((r) => (give = r)) });
  await h.person("Can I use it yet?");
  await flush();
  expect(s().read.find((t) => t.includes("Can I use it yet?"))).toContain(FRONT_NOTE);
  expect(h.answers()).toEqual([]);
  give({ answer: "Two of six are done." });
  await settle(h);
  expect(h.answers()).toEqual(["Two of six are done."]);
  expect(w.facts[0]).toMatchObject({ said: [{ text: "Can I use it yet?" }], working: true });
  expect(w.facts[0]!.page.map((l) => l.text)).toEqual([WANT]);
});

test("nobody at work: a question starts nobody, words that ask for work start it with those words first", async () => {
  const { h, w, s } = await start({ front: (f) => (f.said.at(-1)!.text.startsWith("Make") ? { answer: "I'll have it made.", work: true } : { answer: "Two of six." }) });
  h.say("report", T, { state: "blocked", summary: "Waiting.", questions: [], evidence: [] });
  s().end();
  await settle(h);
  const n = s().read.length;
  await h.person("How far is it?");
  await settle(h);
  expect(h.answers()).toEqual(["Two of six."]);
  expect(s().read.length).toBe(n);
  await h.person("Make the basket next.");
  await settle(h);
  const seen = last(s(), n);
  expect(seen.indexOf("Make the basket next.")).toBeGreaterThan(-1);
  expect(seen.indexOf("How far is it?")).toBeLessThan(seen.indexOf("Make the basket next."));
  expect(seen.indexOf("Make the basket next.")).toBeLessThan(seen.indexOf("Do what they ask for."));
  expect(w.facts.at(-1)!.working).toBe(false);
});

for (const how of ["fails", "never answers"])
  test(`Ducter ${how}: the one building it answers, with the person's words in front of it`, async () => {
    const { h, s } = await start({ front: () => (how === "fails" ? Promise.reject(new Error("no")) : new Promise(() => {})) });
    h.say("report", T, { state: "blocked", summary: "Waiting.", questions: [], evidence: [] });
    s().end();
    await settle0(h);
    const n = s().read.length;
    await h.person("How far is it?");
    await flush();
    if (how !== "fails") h.clock.advance(FRONT_MS + 1);
    await settle(h);
    expect(last(s(), n)).toContain("How far is it?");
    expect(last(s(), n)).toContain("Answer them yourself now");
    expect(h.answers()).toEqual([]);
  });
const settle0 = async (_h: Home) => (await flush(), await Bun.sleep(20));

test("what only the maker knows is asked of it; reports, checks and a merge wake Ducter for nothing", async () => {
  const { h, w, s } = await start({ front: () => ({ answer: "I asked the one building it.", ask: "Which library draws the menu?" }) });
  const n = s().read.length;
  await h.person("Which library draws the menu?");
  await settle(h);
  expect(last(s(), n)).toContain("Ducter asks for the user");
  const k = w.facts.length;
  h.say("report", T, { state: "progress", summary: "Home is done.", questions: [], evidence: [] });
  h.say("report", T, { state: "blocked", summary: "Waiting for the review.", questions: [], evidence: [] });
  await settle(h);
  expect(w.facts.length).toBe(k);
});

test("no list, or put away: the one doing the work answers, and nothing of this is said to it", async () => {
  const { h, w, s } = await start();
  h.core.pieces!.setList(T, false);
  const n = s().read.length;
  await h.person("How far is it?");
  await settle(h);
  expect(w.facts).toEqual([]);
  expect(h.answers()).toEqual([]);
  expect(last(s(), n)).not.toContain(FRONT_NOTE);
  expect(h.core.record!(T).text).not.toContain("What was agreed");
  expect(h.agreed.edit(T, { text: "x" })).toEqual({ ok: false });
});

test("the switch off: what a session reads and what the Log holds are what they were", async () => {
  const run = async (on: boolean) => {
    const { h, w, s } = await start({ on, list: false });
    await h.person(DARK);
    await h.person(PALE);
    await settle(h);
    h.core.record!(T);
    const seqless = (t: string) => t.replace(/\d{4}-\d\d-\d\d[ T][\d:.]+Z?/g, "").replace(/#\d+/g, "#");
    return { read: s().read.map(seqless), kinds: h.core.log.read({ stream: `task:${T}`, limit: 1000 }).map((e) => e.kind), front: w.facts.length, has: [!!h.core.agreed, !!h.core.front, !!h.core.pieces] };
  };
  const off = await run(false);
  expect(off.has).toEqual([false, false, false]);
  expect(off.front).toBe(0);
  const on = await run(true); // on, and no list yet: the same
  expect(on.read).toEqual(off.read);
  expect(on.kinds).toEqual(off.kinds);
});

test("its computer away: the edit and the words are kept, and the page is what it hears first when it is back", async () => {
  const { h, w, s } = await start();
  const send = s().send.bind(s());
  s().send = async () => Promise.reject(new Error("its computer is not connected"));
  expect(h.agreed.edit(T, { text: "No pop-ups." })).toEqual({ ok: true });
  await h.person("And no banners.");
  await settle(h);
  expect(h.lines()).toEqual([WANT, "No pop-ups.", "And no banners."]);
  expect(h.agreed.hasRead(T, T)).toBe(false);
  s().send = send;
  const n = w.agent.live.map((x) => x.read.length);
  s().end();
  await h.runner.send(T, "Go on.", undefined, "partner").catch(() => {});
  await settle(h);
  const heard = w.agent.live.map((x, i) => x.read.slice(n[i] ?? 0).join("\n")).join("\n");
  expect(heard).toContain("No pop-ups.");
  expect(heard).toContain("And no banners.");
});

test("an app from before the page reads the same talk: an edit is a message with the old line quoted, Ducter's answer is an answer, and the list still says what they decided", async () => {
  const { h } = await start();
  await h.person("How far is it?");
  await settle(h);
  h.agreed.edit(T, { id: h.agreed.lines(T)[0]!.id, text: "Under two seconds." });
  await settle(h);
  const blocks = blocksOf("codex", h.core.log.read({ stream: `task:${T}`, limit: 1000 }), true);
  expect(blocks.filter((b) => b.k === "you" || b.k === "voice").map((b) => ("text" in b ? b.text : "")).filter((t) => t !== "On it.")).toEqual(["How far is it?", "Two of six are done.", "Under two seconds."]);
  expect(blocks.findLast((b) => b.k === "you")).toMatchObject({ agreed: { was: WANT } }); // the old line is a fact beside the words, never a ">" on screen
  expect(h.events().findLast((e) => e.role === "user" && e.from === "user")!.text).toBe(`> ${WANT}\n\nUnder two seconds.`); // what an app from before shows
  expect(h.list().decided!.map((d) => d.text)).toContain("Under two seconds.");
});

test("asked in the main conversation: the same record answers there, Ducter's voice, once; its builder's next words are not taken for the answer", async () => {
  const { h, s } = await start();
  await h.person(DARK);
  await settle(h);
  const m = h.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "How far is the site?" } } as never);
  await settle(h);
  s().emit({ role: "assistant", text: "Moving the menu now, to see how it fits." });
  s().end();
  await settle(h);
  const said = h.core.log.read({ stream: "channel", limit: 100, kinds: ["ai_msg"] }).map((e) => e.body as Bodies["ai_msg"]);
  expect(said).toEqual([{ text: "Two of six are done.", replyTo: m.seq, aboutTask: T }]);
  const read = (await h.core.mcp.call({ role: "partner" } as never, "task_read", { taskId: T })) as { work: { agreed: { text: string }[]; left: number } };
  expect(read.work.agreed.map((l) => l.text)).toEqual(expect.arrayContaining([WANT, DARK]));
  expect(read.work.left).toBe(6);
});

test("over the wire: the page comes with the list and again when it changes; an edit and an answer are told to who sent them; one thing's page talks to its maker", async () => {
  const { h, w, s } = await start();
  const got: { lines: { id: string; text: string }[]; asks?: { id: string }[] }[] = [];
  const done: unknown[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${h.core.port}/ws`, { headers: { Authorization: `Bearer ${h.core.token}` } } as never);
  ws.onmessage = (m) => ((f) => (f.t === "task_list" && got.push(f.list.agreed), f.t === "task_agreed_done" && done.push([f.op, f.ok]), f.t === "sent" && done.push(f.clientId)))(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  stops.push(() => ws.close());
  const send = (o: object) => ws.send(JSON.stringify(o));
  const until = async (f: () => boolean) => {
    for (let i = 0; i < 200 && !f(); i++) await Bun.sleep(5);
    expect(f()).toBe(true);
  };
  send({ t: "hello", client: "web", cursors: {} });
  send({ t: "task_list", taskId: T });
  await until(() => got.length > 0);
  send({ t: "task_agreed", taskId: T, op: "edit", id: got[0]!.lines[0]!.id, text: "Under two seconds." });
  await until(() => done.length === 1 && got.at(-1)!.lines[0]!.text === "Under two seconds.");
  send({ t: "task_agreed", taskId: T, op: "edit", id: "nope:0", text: "x" });
  await until(() => done.length === 2);
  h.agreed.suggest(T, { text: "No pop-ups." });
  await until(() => !!got.at(-1)!.asks);
  send({ t: "task_agreed", taskId: T, op: "yes", id: got.at(-1)!.asks![0]!.id });
  await until(() => done.length === 3 && !got.at(-1)!.asks);
  expect(done).toEqual([["edit", true], ["edit", false], ["yes", true]]);
  await settle(h);
  send({ t: "task_send", taskId: T, text: "How far is it?", clientId: "c1" });
  await until(() => done.length === 4 && h.answers().length === 1);
  const n = w.facts.length;
  send({ t: "task_send", taskId: T, text: "Larger pictures here.", clientId: "c2", piece: h.core.pieces!.of(T).pieces[0]!.id });
  await until(() => done.length === 5);
  await settle(h);
  expect(w.facts.length).toBe(n);
  const to = s().read.find((t) => t.includes("> Home\n\nLarger pictures here."))!;
  expect(to).not.toContain(FRONT_NOTE);
  // What they said on one thing's page means nothing without that thing: the page names it.
  const line = h.agreed.lines(T).find((l) => l.text === "Larger pictures here.")!;
  expect([line.about, pageText([line], T, "en").includes("- (Home) Larger pictures here.")]).toEqual(["Home", true]);
});

test("what Ducter reads says of a thing that was checked and then changed that it was both, and has the older reports too", async () => {
  const item = { id: "p1", name: "Home", at: "begun", state: "made", changed: true } as const;
  const facts = { title: "The site", now: "2026-12-29T08:00:00Z", page: [], asks: [], unread: [], list: { done: 0, left: 1, rest: "working", items: [item] }, reports: [], talk: [], said: [], working: true };
  const { changed: _, ...plain } = item;
  const line = (i: object) => frontPrompt({ ...facts, list: { ...facts.list, items: [i] } } as never).split("\n").find((l) => l.startsWith("- Home"))!;
  expect([line(item).includes("nobody has looked at it since"), line(plain).includes("nobody has checked it")]).toEqual([true, true]);
  const { h, w } = await start();
  for (let i = 0; i < 30; i++) h.say("report", T, { state: "progress", summary: `Step ${i} is in.`, questions: [], evidence: [] });
  await h.person("How far is it?");
  await settle(h);
  expect(w.facts.at(-1)!.reports.map((r) => r.text)).toContain("Step 0 is in.");
});
