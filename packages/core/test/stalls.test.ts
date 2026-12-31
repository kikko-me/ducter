// D1164: a task that stops again and again without saying where it stands. The real core and the
// real runner over a scripted agent that works and never reports; the partner is played by hand.
// First the loop of one real home (2026-12-15: 115 such turns in a day, 114 of them opened by the
// task's own five-minute rounds, none by the partner), then the rule that bounds it.
import { afterEach, expect, test } from "bun:test";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, LogEvent, MendBody } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec } from "@ducter/protocol/src/internal.ts";
import { createRunner } from "../../runner/src/index.ts";
import { FakeClock } from "../src/clock.ts";
import { forwardText, plainShape } from "../src/decisions.ts";
import { startCore, triggersPartner } from "../src/core.ts";
import { openLog } from "../src/log.ts";
import { createTalk } from "../src/talk.ts";
import { defaultText } from "@ducter/protocol/src/by-default.ts";
import { tempDir } from "./helpers.ts";

const MIN = 60_000;
let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

/** Works on whatever it is told, says a line, ends its turn. `reports`: it calls report_to_main first. */
class Session implements HarnessSession {
  canSteer = true;
  sent: string[] = [];
  closed = false;
  private buf: HarnessEvent[] = [];
  private wake?: () => void;
  constructor(readonly id: string, private port: Port, readonly spec: SessionSpec) {}
  busy() {
    return false;
  }
  async send(text: string) {
    this.sent.push(text);
    this.port.heard.push(text);
    setTimeout(async () => {
      if (this.port.quiet) return;
      await this.port.onTurn?.();
      this.push({ role: "tool", tool: { name: this.port.tool, input: { command: "bun test" }, output: "ok", ok: true } });
      this.push({ role: "assistant", text: "Still looking at the release checks." });
      this.push({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } });
    }, 1);
  }
  async interrupt() {}
  async close() {
    this.closed = true;
    this.wake?.();
  }
  push(e: HarnessEvent) {
    this.buf.push(e);
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for (;;) {
          while (!self.buf.length && !self.closed) await new Promise<void>((r) => (self.wake = r));
          const v = self.buf.shift();
          if (!v) return;
          yield v;
        }
      },
    };
  }
}
class Port implements HarnessPort {
  sessions: Session[] = [];
  heard: string[] = [];
  /** It hears and does nothing (its turn never ends). */
  quiet = false;
  onTurn?: () => unknown;
  tool = "Bash";
  async start(spec: SessionSpec) {
    const s = new Session(`s${this.sessions.length + 1}`, this, spec);
    this.sessions.push(s);
    return s;
  }
  async available() {
    return [];
  }
}

const until = async (what: string, ok: () => unknown, ms = 4000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`never: ${what}`);
    await Bun.sleep(3);
  }
};

async function boot(o: { dir?: string; clock?: FakeClock; brief?: string } = {}) {
  const t = o.dir ? undefined : tempDir();
  if (t) stops.push(t.cleanup);
  const dir = o.dir ?? realpathSync(t!.dir);
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-15T05:12:00Z"));
  const core = startCore({ dataDir: join(dir, "data"), port: 0, push: false, clock, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" as const } });
  core.settings.set({ language: "zh" });
  /** What wakes the partner about a task, as it hears it. */
  const woke: LogEvent[] = [];
  core.setPartner({ onTrigger: (e: LogEvent) => void woke.push(e) } as never);
  const port = new Port();
  const runner = await createRunner(core, { harness: port, parkIdleMs: 60_000, backgroundSettleMs: 5 } as never);
  core.setRunner(runner);
  let up = true;
  const stop = async () => {
    if (!up) return;
    up = false;
    await runner.dispose?.();
    await core.stop();
  };
  stops.push(stop);
  const events = (id: string, kinds: string[] = ["task_event"]) => core.log.read({ stream: `task:${id}`, kinds: kinds as never, limit: 1000 });
  const stalls = (id: string) => events(id).filter((e) => ((e.body as Bodies["task_event"]).raw as { stall?: boolean } | undefined)?.stall === true).length;
  const cards = (id: string) => core.log.read({ stream: "channel", kinds: ["decision"], limit: 200 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === id);
  const open = (id: string) => cards(id).filter((d) => core.tasks.pendingDecisions(id).includes(d.decisionId));
  const mends = (id: string) => events(id, ["mend"]).filter((e) => triggersPartner(e)).map((e) => e.body as MendBody);
  const start = async (brief = o.brief ?? "Watch the release") => (await runner.openTask({ persona: core.persona.id, title: "Release 0.10.137", brief, place: { kind: "none" } as never, harness: "claude-code" })).taskId;
  return { core, runner, port, clock, woke, events, stalls, cards, open, mends, start, stop, dir };
}
type Boot = Awaited<ReturnType<typeof boot>>;

/** The partner answers each hand-over about it with more words, as task_send does. */
const answers = (b: Boot, id: string) => {
  let seen = 0;
  return async () => {
    const n = b.mends(id).length;
    if (n === seen) return false;
    seen = n;
    if (b.core.stalls!.paused(id)) return false; // the tool refuses then (partner.ts)
    await b.runner.send(id, `go on with the next step (${n})`, undefined, undefined, undefined, undefined, { conversation: true });
    return true;
  };
};
/** Stopped three times, the partner having answered twice: paused, with its card. */
const pausedTask = async (b: Boot, brief?: string) => {
  const id = await b.start(brief);
  const reply = answers(b, id);
  await until("the first stop is told", () => b.mends(id).length === 1);
  await reply();
  await until("the second is told", () => b.mends(id).length === 2);
  await reply();
  await until("its card", () => b.open(id).length === 1);
  return id;
};
const settle = () => Bun.sleep(60);

test("the partner answers each stop with more words: told at the second that it is the second, and at the third the person is asked, once", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  expect(b.mends(id).map((m) => m.inRow?.n)).toEqual([undefined, 2]);
  expect(b.mends(id)[1]!.inRow!.since).toBeTruthy();
  const d = b.open(id)[0]!;
  expect(d.question).toBe("「Release 0.10.137」连着停了 3 次，没说做完没有。让它再试一次吗？\n\n它最后说的是：「Still looking at the release checks.」");
  expect([d.goLabel, d.holdLabel, d.defaultAt, d.direct, d.stalled]).toEqual(["再试一次", "先停着", undefined, true, { n: 3, what: "连着停了 3 次，没说做完没有", ask: "连着停了 3 次，没说做完没有。让它再试一次吗？", said: "它最后说的是：「Still looking at the release checks.」" }]);
  expect(b.core.tasks.get(id)!.attention).toBe("needs_you");
  const heard = b.port.heard.length;
  // Ducter's own words: kept ones wait, the rest go back to whoever has another way.
  await b.runner.send(id, "your app was taken away", undefined, "ducter", undefined, undefined, { keep: true });
  await expect(b.runner.send(id, "the next round", undefined, "ducter", undefined, undefined, { keep: false })).rejects.toThrow("without a report");
  await settle();
  expect([b.port.heard.length, b.stalls(id), b.cards(id).length]).toEqual([heard, 3, 1]);
});

test("its own five-minute rounds: three, not a hundred", async () => {
  const b = await boot({ brief: "每 5 分钟看一轮发版进度" });
  let id = "";
  b.port.onTurn = () => {
    if (b.port.heard.length === 1) void b.core.mcp.call({ role: "task", taskId: (id = b.core.tasks.list()[0]!.taskId) } as never, "wait_for", { reason: "5 分钟后再看发版", afterMinutes: 5 });
  };
  await b.start();
  await until("its first round", () => b.port.heard.length);
  await settle();
  for (let i = 0; i < 40; i++) {
    b.clock.advance(MIN);
    await Bun.sleep(20);
  }
  expect([b.stalls(id), b.mends(id).length, b.open(id).length]).toEqual([3, 2, 1]);
  const heard = b.port.heard.length;
  // Not even the sparse wakes of a task that waits on a person (D982).
  for (let i = 0; i < 20; i++) {
    b.clock.advance(30 * MIN);
    await Bun.sleep(5);
  }
  expect(b.port.heard.length).toBe(heard);
  expect(b.cards(id).length).toBe(1);
  // Left stopped: its rounds rest, nobody asks again; Resume is the person's tap and starts the count over.
  b.core.decisions.decide(b.open(id)[0]!.decisionId, "hold");
  await settle();
  const k = b.core.keeps!.ofTask(id)!.id;
  expect(b.core.keeps!.get(k)!.life).toBe("paused");
  for (let i = 0; i < 20; i++) {
    b.clock.advance(30 * MIN);
    await Bun.sleep(5);
  }
  expect([b.port.heard.length, b.cards(id).length, b.core.stalls!.paused(id)]).toEqual([heard, 1, true]);
  await b.core.keeps!.act(k, { action: "resume" }, "tap");
  expect(b.core.stalls!.paused(id)).toBe(false);
  for (let i = 0; i < 12 && b.port.heard.length === heard; i++) {
    b.clock.advance(MIN);
    await Bun.sleep(20);
  }
  expect(b.port.heard.length).toBeGreaterThan(heard);
});

test("any word of the person's goes to it at once, with what waited; the count starts over", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  await b.runner.send(id, "your app was taken away", undefined, "ducter", undefined, undefined, { keep: true });
  b.core.decisions.decide(b.open(id)[0]!.decisionId, "reply", "just check the tag");
  await until("both heard", () => ["your app was taken away", "just check the tag"].every((x) => b.port.heard.some((h) => h.includes(x))));
  await until("it stopped again", () => b.stalls(id) >= 4);
  await settle();
  expect([b.open(id).length, b.core.stalls!.paused(id)]).toEqual([0, false]);
  expect(b.mends(id).at(-1)!.inRow?.n ?? 1).toBeLessThan(3);
});

test("typed into the task itself, or carried by the partner in the person's turn: the same", async () => {
  for (const how of ["typed", "carried"] as const) {
    const b = await boot();
    const id = await pausedTask(b);
    if (how === "carried") b.core.stalls!.asked(id);
    b.port.quiet = true;
    await b.runner.send(id, "only the tag", undefined, how === "typed" ? "user" : undefined, undefined, undefined, how === "typed" ? {} : { conversation: true });
    await until("heard", () => b.port.heard.at(-1)!.includes("only the tag"));
    expect([b.open(id).length, b.core.stalls!.run(id).n]).toEqual([0, 0]);
    expect(b.core.tasks.get(id)!.attention).toBe("working");
  }
});

test("a word of the person's or a report between two stops starts the row over; each first and second is told, any number a day", async () => {
  for (const between of ["word", "answer", "report"] as const) {
    const b = await boot();
    const id = await b.start();
    for (let i = 1; i <= 6; i++) {
      await until(`stop ${i}`, () => b.stalls(id) === i);
      await settle();
      expect(b.core.stalls!.run(id).n).toBe(i % 2 ? 1 : 2);
      if (i === 6) break;
      const go = (text: string, from: string | undefined, o: object) => b.runner.send(id, text, undefined, from as never, undefined, undefined, o);
      if (i % 2) await go("go on", undefined, { conversation: true });
      else if (between === "answer") await go("go on", "ducter", { cause: "answer" });
      else {
        // A turn the person opened there owes no report (research/108): the next one does.
        if (between === "report") b.core.log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "progress", summary: "Two checks are left.", questions: [], evidence: [] } });
        await go("what about the tag?", between === "word" ? "user" : undefined, between === "word" ? {} : { conversation: true });
        await until("its answer", () => b.port.heard.at(-1)!.includes("the tag?"));
        await settle();
        await go("go on", undefined, { conversation: true });
      }
    }
    // While the person is on it themselves the partner isn't told (mend.ts personOn).
    expect(b.mends(id).map((m) => m.inRow?.n ?? 1)).toEqual(between === "word" ? [1, 2] : [1, 2, 1, 2, 1, 2]);
    expect(b.cards(id).length).toBe(0);
  }
});

test("D1254: a default nobody answered is no word of the person's: the row goes on, and so does what two tasks may say to each other", async () => {
  const b = await boot();
  const id = await b.start();
  for (let i = 1; i <= 3; i++) {
    await until(`stop ${i}`, () => b.stalls(id) === i);
    await settle();
    expect(b.core.stalls!.run(id).n).toBe(i);
    if (i < 3) await b.runner.send(id, defaultText("Go on"), undefined, "ducter", undefined, undefined, { cause: "result", answer: true });
  }
  expect(b.open(id).length).toBe(1);
  // The two of them, held back after a dozen hand-overs with nothing made.
  const talk = createTalk({ log: b.core.log, clock: b.clock });
  stops.push(() => talk.stop());
  for (let i = 0; i < 12; i++) talk.out("other", id);
  expect(talk.due("other", id)).toBeGreaterThan(0);
  const said = (from: string, raw: object) => void b.core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from, text: "x", raw } } as never);
  said("partner", { cause: "result", answer: true });
  said("ducter", { cause: "result", answer: true });
  expect(talk.due("other", id)).toBeGreaterThan(0);
  said("partner", { cause: "answer", answer: true });
  expect(talk.due("other", id)).toBe(0);
});

test("its card gone, a quiet task says it stopped, not that it needs you", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  b.core.stalls!.asked(id);
  expect([b.open(id).length, b.core.tasks.get(id)!.attention]).toEqual([0, b.core.tasks.get(id)!.residency === "hot" ? "working" : "blocked"]);
});

test("a report ends it: its card goes, what waited is said, the next stop is the first again", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  await b.runner.send(id, "your app was taken away", undefined, "ducter", undefined, undefined, { keep: true });
  b.port.quiet = true;
  b.core.log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "progress", summary: "The tag is up; two checks are left.", questions: [], evidence: [] } });
  await until("said", () => b.port.heard.at(-1)!.includes("your app was taken away"));
  expect([b.open(id).length, b.core.stalls!.run(id).n]).toEqual([0, 0]);
  expect(b.core.tasks.get(id)!.attention).toBe("working");
});

test("Go: the agent its card names takes it over; when it can't, the task itself is told to go on", async () => {
  for (const works of [true, false]) {
    const t = tempDir();
    stops.push(t.cleanup);
    const b = await boot();
    const id = await b.start();
    b.port.quiet = true;
    const heard: string[] = [];
    const { createStalls } = await import("../src/stalls.ts");
    const s = createStalls({ log: b.core.log, tasks: b.core.tasks as never, decisions: b.core.decisions, lang: () => "en", clock: b.clock, other: async () => ({ harness: "codex", model: "gpt-6" }), hand: async (_, to) => (heard.push(`hand ${to.harness} ${to.model}`), works), tell: async (_, x) => void heard.push(x), goOn: () => void heard.push("goOn") });
    b.core.log.subscribe((e) => s.onEvent(e));
    s.pause(id, 3);
    s.pause(id, 4);
    await until("its card", () => b.open(id).length);
    s.pause(id, 5);
    await settle();
    expect(b.cards(id).length).toBe(1);
    const d = b.open(id)[0]!;
    expect([d.goLabel, d.holdLabel, d.stalled]).toEqual(["Hand it to Codex", "Leave it stopped", { n: 3, to: { harness: "codex", model: "gpt-6" }, what: "Stopped 3 times, never said if it's done", ask: "Stopped 3 times, never said if it's done. Hand it to Codex?" }]);
    expect(d.question).toBe("“Release 0.10.137” stopped 3 times and never said if it's done. Hand it to Codex?");
    b.core.decisions.decide(d.decisionId, "go");
    await until("carried out", () => heard.length === 2);
    expect(heard[0]).toBe("hand codex gpt-6");
    if (works) expect(heard[1]).toBe("goOn"); // what waited goes to the one who has it now
    else expect(heard[1]).toStartWith("The user saw that you stopped 3 times");
    expect(s.paused(id)).toBe(false);
  }
});

test("over a restart: the count, the pause, its one card and the words that wait", async () => {
  const a = await boot();
  const id = await a.start();
  await until("one stop", () => a.stalls(id) === 1);
  await a.stop();
  const b = await boot({ dir: a.dir, clock: a.clock });
  expect(b.core.stalls!.run(id).n).toBe(1);
  await b.runner.send(id, "go on", undefined, undefined, undefined, undefined, { conversation: true });
  await until("two", () => b.stalls(id) === 2);
  await b.runner.send(id, "go on", undefined, undefined, undefined, undefined, { conversation: true });
  await until("its card", () => b.open(id).length === 1);
  await b.runner.send(id, "your app was taken away", undefined, "ducter", undefined, undefined, { keep: true });
  await b.stop();
  const c = await boot({ dir: a.dir, clock: a.clock });
  await settle();
  expect([c.core.stalls!.paused(id), c.port.heard.length, c.cards(id).length, c.open(id).length]).toEqual([true, 0, 1, 1]);
  c.core.decisions.decide(c.open(id)[0]!.decisionId, "hold");
  await c.stop();
  const d = await boot({ dir: a.dir, clock: a.clock });
  await settle();
  expect([d.core.stalls!.paused(id), d.port.heard.length, d.open(id).length]).toEqual([true, 0, 0]);
  // Hours on it is still a rest, never "stopped, waiting for you" again (truth.ts).
  d.clock.advance(12 * 60 * MIN);
  const said = () => d.core.tasks.onHand().tasks.find((c) => c.taskId === id);
  expect([said()?.left, said()?.truth?.state, said()?.truth?.left]).toEqual([true, "stopped", true]); // the words every row reads
  await d.runner.send(id, "only the tag", undefined, "user");
  await until("both heard", () => ["your app was taken away", "only the tag"].every((x) => d.port.heard.some((h) => h.includes(x))));
});

test("the third stop with no card yet when the home went: asked at the next start", async () => {
  const a = await boot();
  const id = await a.start();
  await until("one stop", () => a.stalls(id) === 1);
  await a.stop();
  const log = openLog({ path: join(a.dir, "data", "ducter.db"), persona: "default", clock: a.clock });
  for (let i = 0; i < 2; i++) log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "system", raw: { stall: true } } });
  log.close?.();
  const b = await boot({ dir: a.dir, clock: a.clock });
  await until("its card", () => b.open(id).length === 1);
  expect(b.open(id)[0]!.question).toBe("「Release 0.10.137」连着停了 3 次，没说做完没有。让它再试一次吗？");
});

test("the work opened again elsewhere counts on, until the person speaks", async () => {
  const b = await boot();
  const id = await b.start();
  await until("one stop", () => b.stalls(id) === 1);
  const again = async (replaces: string) => (await b.runner.openTask({ persona: b.core.persona.id, title: "Release 0.10.137", brief: "Watch the release", place: { kind: "none" } as never, harness: "claude-code", replaces } as never)).taskId;
  const two = await again(id);
  await until("the second", () => b.mends(two).length === 1);
  expect(b.mends(two)[0]!.inRow!.n).toBe(2);
  const three = await again(two);
  await until("its card", () => b.open(three).length === 1);
  await b.runner.send(three, "only the tag", undefined, "user");
  const four = await again(three);
  await until("it stopped", () => b.stalls(four) === 1);
  expect(b.core.stalls!.run(four).n).toBeLessThan(3);
});

test("a wait of its own while it is paused: a time waits with it, open card or left stopped; what an event brings is heard when it goes on", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  await b.core.mcp.call({ role: "task", taskId: id } as never, "wait_for", { reason: "明早的构建", afterMinutes: 60 });
  const armed = () => b.core.log.read({ kinds: ["waiter"], limit: 50 }).map((e) => e.body as Bodies["waiter"]).filter((w) => w.reason === "明早的构建").at(-1)!.state;
  const hours = async () => {
    for (let i = 0; i < 10; i++) {
      b.clock.advance(30 * MIN);
      await Bun.sleep(5);
    }
  };
  const heard = b.port.heard.length;
  await hours();
  b.core.decisions.decide(b.open(id)[0]!.decisionId, "hold");
  await hours();
  expect([armed(), b.runner.waiting!(id), b.port.heard.length]).toEqual(["armed", 0, heard]);
  b.core.log.append({ stream: "channel", origin: "system", kind: "waiter", body: { waiterId: "w_ci", taskId: id, reason: "PR #12 的 CI 通过", wakes: "task", state: "fired", event: { source: "github" }, observed: "all green" } as never });
  await settle();
  expect([b.runner.waiting!(id), b.port.heard.length, b.core.tasks.get(id)!.attention]).toEqual([1, heard, "blocked"]);
  await b.runner.send(id, "only the tag", undefined, "user");
  await until("both heard", () => ["PR #12 的 CI 通过", "only the tag"].every((x) => b.port.heard.some((h) => h.includes(x))));
  b.clock.advance(MIN);
  await until("and its time", () => b.port.heard.some((h) => h.includes("明早的构建")));
});

test("Run now on its rounds is the person's word: the pause ends, its card goes", async () => {
  const b = await boot({ brief: "每 5 分钟看一轮发版进度" });
  let id = "";
  b.port.onTurn = () => {
    if (b.port.heard.length === 1) void b.core.mcp.call({ role: "task", taskId: (id = b.core.tasks.list()[0]!.taskId) } as never, "wait_for", { reason: "5 分钟后再看发版", afterMinutes: 5 });
  };
  await b.start();
  for (let i = 0; i < 40 && !(id && b.open(id).length); i++) {
    await Bun.sleep(20);
    b.clock.advance(MIN);
  }
  expect(b.open(id).length).toBe(1);
  const heard = b.port.heard.length;
  await b.core.keeps!.act(b.core.keeps!.ofTask(id)!.id, { action: "look_now" }, "tap");
  b.clock.advance(2_000);
  await until("a round", () => b.port.heard.length > heard);
  expect(b.cards(id).length).toBe(1);
  expect(b.open(id).length).toBe(0);
});

test("only the person answers its card: never their stand-in, a standing go, or words put to the task", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  const d = b.open(id)[0]!;
  expect([plainShape(d), forwardText(d, { decisionId: d.decisionId, option: "hold", by: "user" }), forwardText(d, { decisionId: d.decisionId, option: "go", by: "user" })]).toEqual([false, "", ""]);
});

const news = (b: Boot, id: string, text: string) => b.runner.send(id, text, undefined, "partner", undefined, undefined, { keep: true });

test("a turn that rests on its own wait, or whose report is on its way, breaks the row: a healthy watcher is never paused", async () => {
  for (const how of ["rest", "held"] as const) {
    const b = await boot();
    let honest = false;
    let id = "";
    b.port.onTurn = () => {
      id ||= b.core.tasks.list()[0]!.taskId;
      if (!honest) return;
      if (how === "rest") return b.core.mcp.call({ role: "task", taskId: id } as never, "wait_for", { reason: "CI", afterMinutes: 60 });
      // D437: its report goes to another AI's look first, so none is in the Log yet.
      else b.core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_event", body: { taskId: id, role: "system", raw: { freshLook: { phase: "looking" } } } });
    };
    await b.start();
    for (let n = 1; n <= 4; n++) {
      await until(`stop ${n}`, () => b.stalls(id) === n);
      await settle();
      expect([how, n, b.core.stalls!.run(id).n, b.mends(id).at(-1)!.inRow?.n]).toEqual([how, n, 1, undefined]);
      honest = true;
      await news(b, id, `news ${n}`);
      await until("heard", () => b.port.heard.at(-1)!.includes(`news ${n}`));
      await settle();
      expect(b.core.stalls!.run(id).n).toBe(0);
      honest = false;
      if (n < 4) await news(b, id, `odd ${n}`);
    }
    expect(b.cards(id).length).toBe(0);
  }
});

test("a background job that ends while it is paused opens no turn: it hears of it with the person's next word", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  const heard = b.port.heard.length;
  const job = (act: string) => b.port.sessions.at(-1)!.push({ role: "system", raw: { kind: "background", background: { id: "b1", act, type: "shell", what: "the WAL bench" } } });
  job("started");
  job("ended");
  await Bun.sleep(80);
  expect(b.port.heard.length).toBe(heard);
  await b.runner.send(id, "only the tag", undefined, "user");
  await until("both heard", () => ["the WAL bench", "only the tag"].every((x) => b.port.heard.slice(heard).some((h) => h.includes(x))));
});

const autoRound = async (b: Boot, hoursApart = 1) => {
  await b.core.work.routines.make({ name: "晨报", trigger: { kind: "time", every: "hours", hours: hoursApart, time: "10:00", zone: "world", tz: "Asia/Shanghai" }, brief: "Morning brief.", reports: "on_change", effect: "local" } as never);
  const hours = async (h: number) => {
    for (let i = 0; i < h * 4; i++) {
      b.clock.advance(15 * MIN);
      await Bun.sleep(10);
    }
  };
  const runs = (state: string) => b.core.log.read({ kinds: ["routine_run"], limit: 500 }).map((e) => e.body as Bodies["routine_run"]).filter((r) => r.state === state);
  /** The newest round, stopped until its card is up. */
  const stopped = async (n: number) => {
    for (let i = 0; i < 12 && b.core.tasks.list().length < n; i++) await hours(1);
    expect(b.core.tasks.list().length).toBe(n);
    const id = runs("started").at(-1)!.taskId!;
    const reply = answers(b, id);
    for (let i = 0; i < 300 && !b.open(id).length; i++) {
      await reply();
      await Bun.sleep(10);
    }
    return b.open(id)[0]!;
  };
  const life = () => b.core.work.routines.ever()[0]!;
  return { hours, runs, stopped, life };
};

test("an Auto's round left stopped is over: the next one runs, its card says so, and three in a row rest the Auto", async () => {
  const b = await boot();
  const a = await autoRound(b);
  for (let n = 1; n <= 3; n++) {
    const d = await a.stopped(n);
    const leave = n < 3 ? "先停着只停这一轮，下一轮照常跑。" : "先停着的话，这个 Auto 也会停下来：它已经连着 3 轮没做成了。";
    expect(d.stalled!.leave).toBe(leave);
    expect(d.question.split("\n\n")[1]).toBe(leave);
    b.core.decisions.decide(d.decisionId, "hold");
    await settle();
    expect([a.runs("failed").length, a.runs("failed").at(-1)!.retryAt, b.core.stalls!.paused(d.taskId!)]).toEqual([n, undefined, true]);
  }
  expect([a.life().state, a.life().pauseReason]).toEqual(["paused", "failures"]);
  await a.hours(6);
  expect(b.core.tasks.list().length).toBe(3);
}, 30_000);

test("an Auto's round: left stopped, it is never tried again by itself; after Go, one that runs long is looked at like any other", async () => {
  const b = await boot();
  const a = await autoRound(b, 12);
  b.port.tool = "Read"; // nothing it did stands in the way of a second try
  const d = await a.stopped(1);
  b.core.decisions.decide(d.decisionId, "hold");
  await settle();
  expect(a.runs("failed").map((r) => r.retryAt)).toEqual([undefined]);
  const c = await boot();
  const e = await autoRound(c);
  const asked = await e.stopped(1);
  c.port.quiet = true;
  c.core.decisions.decide(asked.decisionId, "go");
  await e.hours(12);
  expect(c.events(asked.taskId!, ["mend"]).filter((x) => (x.body as MendBody).cls === "round").length).toBeGreaterThan(0);
}, 30_000);

test("an Auto's round after Go and three more stops: left stopped then, the next round runs too; over a restart as well", async () => {
  const b = await boot();
  const a = await autoRound(b);
  const first = await a.stopped(1);
  b.core.decisions.decide(first.decisionId, "go");
  await until("it goes on", () => b.stalls(first.taskId!) > 3 || b.port.heard.at(-1)!.includes("go on"));
  const again = await a.stopped(1);
  expect(again.decisionId).not.toBe(first.decisionId);
  await b.stop();
  const c = await boot({ dir: b.dir, clock: b.clock });
  await settle();
  c.core.decisions.decide(again.decisionId, "hold");
  await settle();
  for (let i = 0; i < 12 && c.core.tasks.list().length < 2; i++) {
    c.clock.advance(15 * MIN);
    await Bun.sleep(10);
  }
  expect(c.core.tasks.list().length).toBe(2);
}, 30_000);

test("Continue, one or many at once, is the person's word: a task left stopped goes on", async () => {
  for (const how of ["open", "left"] as const)
    for (const door of ["continue", "bulk", "past"] as const) {
      const b = await boot();
      const id = await pausedTask(b);
      if (how === "left") b.core.decisions.decide(b.open(id)[0]!.decisionId, "hold");
      await news(b, id, "WAITED");
      b.port.quiet = true;
      const heard = b.port.heard.length;
      if (door === "continue") await b.runner.reopen!(id);
      else if (door === "past") {
        const ws = new WebSocket(`ws://127.0.0.1:${b.core.port}/ws`);
        await new Promise((r) => (ws.onopen = r));
        ws.send(JSON.stringify({ t: "hello", client: "web", protocol: 1, sinceSeq: 0 }));
        ws.send(JSON.stringify({ t: "past_continue", taskId: id }));
        stops.push(() => ws.close());
      } else expect((await b.core.bulk!({ op: "continue", taskIds: [id] })).done).toBe(1);
      await until("both are said", () => ["WAITED", "reopened"].every((x) => b.port.heard.slice(heard).some((h) => h.includes(x))));
      expect([b.core.stalls!.paused(id), b.open(id).length, b.core.stalls!.run(id).n]).toEqual([false, 0, 0]);
    }
});

test("left stopped is over with its pause, though nothing can start yet (its computer is away); over a restart too", async () => {
  const b = await boot();
  const id = await pausedTask(b);
  b.core.decisions.decide(b.open(id)[0]!.decisionId, "hold");
  const left = (x: Boot) => x.core.tasks.get(id)?.left;
  expect(left(b)).toBe(true);
  b.core.tasks.setState(id, "blocked", "parked", "device:unreachable:vps-2");
  expect(left(b)).toBe(true);
  b.core.stalls!.asked(id);
  expect([b.core.tasks.get(id)?.attention, left(b)]).toEqual(["blocked", undefined]);
  await b.stop();
  expect(left(await boot({ dir: b.dir, clock: b.clock }))).toBeUndefined();
});

test("cancelled or put down while its card is open: the card goes, and it is not paused any more", async () => {
  for (const how of ["cancel", "done"] as const) {
    const b = await boot();
    const id = await pausedTask(b);
    if (how === "cancel") await b.runner.drop(id);
    else b.core.tasks.setState(id, "done", "parked");
    await settle();
    expect([how, b.open(id).length, b.core.stalls!.paused(id), b.core.tasks.get(id)!.attention]).toEqual([how, 0, false, how === "cancel" ? "dropped" : "done"]);
  }
});

test("a home's start asks nothing about a task that is over, and says every stop of one that isn't", async () => {
  for (const st of ["done", "done_claimed", "failed", "dropped", "blocked", "archived"] as const) {
    const a = await boot();
    a.port.quiet = true;
    const id = await a.start();
    await settle();
    await a.stop();
    const log = openLog({ path: join(a.dir, "data", "ducter.db"), persona: "default", clock: a.clock });
    for (let i = 0; i < 60; i++) log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "system", raw: { stall: true } } });
    log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: st === "archived" ? "blocked" : st, residency: st === "archived" ? "archived" : "parked" } });
    log.close?.();
    const b = await boot({ dir: a.dir, clock: a.clock });
    if (st === "blocked") await until("its card", () => b.open(id).length === 1);
    else await Bun.sleep(100);
    expect([st, b.cards(id).length]).toEqual([st, st === "blocked" ? 1 : 0]);
    if (st === "blocked") expect(b.open(id)[0]!.stalled!.n).toBe(60);
    await b.stop();
  }
});
