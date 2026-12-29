// Work with a list (one-work.md §13, §14): what a reading may and may not write down, and the check that such
// work never rests without a next step. A real core, fake readings and sessions, its own clock; names are made up.
// The nights over 1 s run every five-minute look: only that shows work left standing between two looks or started twice
// (twelve faults put in one at a time, each caught here).
import { afterEach, expect, test } from "bun:test";
import { listSaid, type Bodies, type TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { AWAY_MS, EVERY_MS, ROUND_MS, SETTLE_MS, UNHEARD_MS, WAIT_OK_MS, WAKES_ALL, WAKES_HOUR } from "../src/piece-check.ts";
import { parsePieces, type PieceRead, type PiecesFacts } from "../src/pieces-ask.ts";
import { READ_EVERY_MS, READ_FROM, ROOM } from "../src/pieces.ts";
import { tempDir, tick } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const flush = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const MIN = 60_000;
const NAMES = ["Sidebar", "Search", "Settings", "Pictures", "Shortcuts", "Tabs"];
const all = (state: PieceRead["state"] = "open"): PieceRead[] => NAMES.map((name) => ({ name, done: `${name} works as before`, state, see: [1] }));

type Read = (f: PiecesFacts) => PieceRead[];
async function boot(o: { read?: Read; on?: boolean; dir?: string; clock?: FakeClock; send?: (taskId: string, text: string) => void } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const facts: PiecesFacts[] = [];
  const h = { read: o.read ?? (() => []), refuse: false, online: true };
  const core = startCore({
    dataDir: t.dir, port: 0, batchMs: 5, clock,
    pieces: { on: o.on ?? true, ask: async (f: PiecesFacts) => (facts.push(f), h.read(f)) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.setPartner({ onTrigger: () => {} });
  const sent: { taskId: string; text: string; at: number }[] = [];
  core.setRunner({
    async send(taskId: string, text: string) {
      if (h.refuse) throw new Error("no session");
      sent.push({ taskId, text, at: clock.now() });
      o.send?.(taskId, text);
      return { delivered: "prompted" as const };
    },
    async openTask() { return {} as TaskCard; }, async interrupt() {}, async drop() {},
  } as never);
  stops.push(t.cleanup, () => core.stop());
  const say = (kind: string, taskId: string, body: object, origin = "task") => core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  return Object.assign(h, {
    core, clock, facts, sent, say, dir: t.dir,
    pieces: core.pieces!, check: core.pieceCheck!,
    open: (id: string, title = `work ${id}`) => {
      say("task_open", id, { title, brief: "Rewrite the notes app", place: { kind: "none", device: "local" }, harness: "codex" }, "partner");
      core.tasks.setState(id, "working", "hot");
    },
    report: (id: string, summary: string, state: Bodies["report"]["state"] = "progress") => say("report", id, { state, summary, questions: [], evidence: [] }),
    rest: (id: string) => core.tasks.setState(id, "blocked", "warm"),
    run: (id: string) => core.tasks.setState(id, "working", "hot"),
    pass: (from: string, to: string) => say("bring", to, { bringId: `b_${from}_${to}`, by: { taskId: from, title: from }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(clock.now()).toISOString() }),
    go: async (ms: number, step = MIN) => {
      for (let left = ms; left > 0; left -= step) {
        clock.advance(Math.min(step, left));
        await flush();
      }
    },
    cards: () => core.log.read({ kinds: ["decision"], limit: 100 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.pieces),
    piece: (id: string, name: string) => core.pieces!.of(id).pieces.find((p) => p.name === name)!,
  });
}
type H = Awaited<ReturnType<typeof boot>>;
/** Work with a list and nothing under way. */
async function listed(h: H, id = "t1") {
  h.open(id);
  h.pieces.give(id, NAMES.map((name) => ({ name, done: `${name} works as before` })));
}
const good = (id: string, name: string, see: number[]): PieceRead => ({ n: NAMES.indexOf(name) + 1, state: "checked", see });

test("off: no record, no reading, nothing sent, and what wakes a task is as it was", async () => {
  const h = await boot({ on: false });
  h.open("t1");
  for (let i = 0; i < READ_FROM + 2; i++) h.report("t1", "still going");
  h.rest("t1");
  await h.go(20 * MIN);
  expect([h.core.pieces, h.core.pieceCheck, h.facts.length, h.sent.length]).toEqual([undefined, undefined, 0, 0]);
});

test("a small task is never read; one with many things gets its list once, by itself, also when it has stopped", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : all()) });
  h.open("t1");
  for (let i = 0; i < READ_FROM - 1; i++) h.report("t1", "still going");
  await h.go(15 * MIN);
  expect(h.facts.length).toBe(0);
  h.report("t1", "here is the plan");
  h.rest("t1");
  await h.go(MIN);
  expect(h.pieces.isShown("t1")).toBe(true);
  expect(h.facts.length).toBe(2); // the second is the same lines once more: two readings in a row must find enough
  expect(h.core.log.read({ kinds: ["pieces"], limit: 50 }).filter((e) => (e.body as Bodies["pieces"]).list).length).toBe(1);
});

test("four things are no list; five with one left are none either; and a list stays when few are left", async () => {
  let give: PieceRead[] = all().slice(0, 4);
  const h = await boot({ read: (f) => (f.list.length ? [] : give) });
  h.open("t1");
  for (let i = 0; i < READ_FROM; i++) h.report("t1", "going");
  await h.go(MIN);
  expect(h.pieces.of("t1").list).toBeUndefined();
  give = [];
  await listed(h, "t2");
  for (const p of h.pieces.of("t2").pieces.slice(0, 5)) h.pieces.say("t2", p.id, true);
  expect(h.pieces.isShown("t2")).toBe(true);
});

test("the one who made it can't close it; another task's look can, and the person can", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => [good("t1", "Search", [f.lines.findIndex((l) => l.text.includes("Search")) + 1])];
  h.report("t1", "Search is finished and checked", "done");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search").state).toBe("made");
  h.report("r1", "Search: looked at it, it is good", "done");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search")).toMatchObject({ state: "closed", proof: { kind: "check", by: "r1" }, looked: ["r1"] });
  expect(h.pieces.under("r1")).toEqual({ taskId: "t1", pieces: ["p2"] });
  h.pieces.say("t1", "p2", false, "not like this");
  expect(h.piece("t1", "Search")).toMatchObject({ state: "open", note: "not like this" });
  expect(h.piece("t1", "Search").proof).toBeUndefined();
});

test("done and then found broken by somebody's later look: the tick is taken back and the talk says so; its maker going on with it changes nothing", async () => {
  const h = await boot();
  await listed(h);
  h.pieces.of("t1");
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => [good("t1", "Search", [f.lines.length])];
  h.report("r1", "Search: looked at it, it is good", "done");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search").state).toBe("closed");
  h.read = (f) => [{ n: 2, state: "doing", see: [f.lines.length], note: "making it faster still" }];
  h.report("t1", "Search: making it faster still");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search")).toMatchObject({ state: "closed", proof: { by: "r1" } });
  expect(h.piece("t1", "Search").note).toBeUndefined(); // never "not good yet" under a tick
  h.read = (f) => [{ n: 2, state: "doing", see: [f.lines.length], note: "finds nothing offline" }];
  h.report("r1", "Search finds nothing offline", "done");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search")).toMatchObject({ state: "doing", note: "finds nothing offline" });
  expect(h.piece("t1", "Search").proof).toBeUndefined();
  const last = h.core.log.read({ kinds: ["pieces"], limit: 100 }).at(-1)!;
  expect(listSaid(last)).toEqual({ say: "back", names: ["Search"] });
});

test("a reading reopens nothing and lets nothing go without the person's own words, and says so when it can't tell", async () => {
  const h = await boot();
  await listed(h);
  h.pieces.say("t1", "p1", true);
  h.read = () => [{ n: 1, state: "open", see: [1] }, { n: 2, state: "gone", see: [1] }, { n: 3, state: "made", see: [], unsure: true }];
  h.report("t1", "hm");
  await h.go(READ_EVERY_MS);
  expect(h.pieces.of("t1").pieces.slice(0, 3).map((p) => [p.state, !!p.unsure])).toEqual([["closed", false], ["open", false], ["made", true]]);
});

test("long work is caught up in readings of a bounded size, their words kept, and nothing goes to its session", async () => {
  const h = await boot({ read: () => [] });
  h.open("t1");
  h.say("task_event", "t1", { role: "user", from: "user", text: "Never drop the old shortcuts." }, "user");
  for (let i = 0; i < 420; i++) h.report("t1", `round ${i} ${"x".repeat(700)}`);
  await h.pieces.fresh("t1");
  const size = (f: PiecesFacts) => f.lines.reduce((n, l) => n + l.text.length + 30, 0);
  expect(h.facts.length).toBeLessThanOrEqual(11);
  expect(Math.max(...h.facts.map(size))).toBeLessThanOrEqual(ROOM);
  expect(h.facts.some((f) => f.lines.some((l) => l.who === "person" && l.text.includes("shortcuts")))).toBe(true);
  expect(h.sent.length).toBe(0);
  const n = h.facts.length;
  await h.pieces.fresh("t1");
  expect(h.facts.length).toBe(n); // read once
});

test("it stops: the next thing is named to the one doing it, once", async () => {
  const h = await boot();
  await listed(h);
  h.pieces.say("t1", "p1", true);
  h.rest("t1");
  await h.go(SETTLE_MS + MIN);
  expect(h.sent.length).toBe(1);
  expect(h.sent[0]!.text).toContain("Search");
  expect(h.sent[0]!.text).toContain("1 done, 5 left");
});

test("work, or a task that helps it, under way is no stop; the helper's end is one", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.rest("t1");
  await h.go(20 * MIN);
  expect(h.sent.length).toBe(0);
  h.core.tasks.setState("r1", "done", "warm");
  await h.go(SETTLE_MS + MIN);
  expect(h.sent.map((s) => s.taskId)).toEqual(["t1"]);
});

test("a wait holds it for half an hour while something else could be done", async () => {
  const h = await boot();
  await listed(h);
  h.core.log.append({ stream: "waiters", origin: "task", kind: "waiter", body: { waiterId: "w1", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 5 * 60 * MIN).toISOString(), reason: "look again", state: "armed" } } as never);
  h.rest("t1");
  // The Log alone arms nothing: the wait is put in through the door a task uses.
  const armed = h.core.work.waiters.arm({ reason: "the review", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 5 * 60 * MIN).toISOString() } as never);
  expect(armed).toBeTruthy();
  await h.go(WAIT_OK_MS - 2 * MIN);
  expect(h.sent.length).toBe(0);
  await h.go(EVERY_MS + 5 * MIN);
  expect(h.sent.length).toBe(1);
});

test("nobody hears it, twice: the person is asked once, and their Go starts it again", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(3 * UNHEARD_MS);
  expect(h.cards().length).toBe(1);
  expect(h.cards()[0]!.defaultOption).toBe("hold");
  await h.go(3 * 60 * MIN);
  expect(h.cards().length).toBe(1);
  h.refuse = false;
  h.core.decisions.decide(h.cards()[0]!.decisionId, "go");
  await h.go(MIN);
  expect(h.sent.map((x) => x.text.split("\n")[0])).toEqual(["The user saw that this work had stopped and says: go on."]);
});

test("a session that is dead at night: asked once, tried again every hour, and the talk says it goes on only when it does", async () => {
  const h = await boot();
  await listed(h);
  const said = () => h.core.log.read({ kinds: ["piece_check"], limit: 200 }).flatMap((e) => listSaid(e) ?? []);
  h.refuse = true;
  h.rest("t1");
  await h.go(4 * 60 * MIN, 5 * MIN);
  expect([h.cards().length, h.sent.length, said().length]).toEqual([1, 0, 0]);
  h.refuse = false;
  const until = h.sent.length;
  for (let i = 0; i < 13 && h.sent.length === until; i++) await h.go(5 * MIN);
  expect(h.sent.length).toBe(1);
  expect(h.core.decisions.isPending(h.cards()[0]!.decisionId)).toBe(true); // sent is not begun
  h.run("t1");
  await h.go(MIN);
  expect(h.core.decisions.isPending(h.cards()[0]!.decisionId)).toBe(false);
  expect(h.check.state("t1").rest).toBe("working");
  expect(h.pieces.of("t1").pieces.filter((p) => p.state === "doing").length).toBe(1);
  expect(said()).toMatchObject([{ say: "again" }]);
  expect((said()[0] as { ms: number }).ms).toBeGreaterThan(4 * 60 * MIN);
  h.rest("t1"); // and its next stop is one like any other, not a question at once
  await h.go(8 * MIN);
  expect([h.cards().length, h.sent.length]).toEqual([1, 2]);
});

test("leave it stopped means nobody tries again", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(40 * MIN);
  h.core.decisions.decide(h.cards()[0]!.decisionId, "hold");
  h.refuse = false;
  await h.go(5 * 60 * MIN, 5 * MIN);
  expect(h.sent.length).toBe(0);
});

test("a question while a helper goes on: the work isn't at rest for it; with nothing live it is", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_x", taskId: "t1", question: "Blue or green?", reversible: true, defaultOption: "hold" } } as never);
  h.core.tasks.setState("t1", "needs_you", "warm");
  expect(h.check.state("t1").rest).toBe("working");
  h.core.tasks.setState("r1", "done", "warm");
  expect(h.check.state("t1").rest).toBe("asked");
});

test("the person wants something there changed: the talk says on what it is noted", async () => {
  const h = await boot();
  await listed(h);
  h.read = (f) => (f.lines.some((l) => l.who === "person") ? [{ n: 2, state: "open", note: "one list, no columns", see: [f.lines.findIndex((l) => l.who === "person") + 1] }] : []);
  h.say("task_event", "t1", { role: "user", from: "user", text: "Put search in one list, no columns" }, "user");
  h.report("t1", "on it");
  await h.go(READ_EVERY_MS);
  const lines = h.core.log.read({ kinds: ["pieces"], limit: 50 }).flatMap((e) => listSaid(e) ?? []);
  expect(lines.at(-1)).toEqual({ say: "theirs", names: ["Search"] });
});

test("work with a list ends when its list does: no report, loop, goal or failure ends it before, and its goal is what all of it is for", async () => {
  const h = await boot();
  await listed(h);
  h.core.work.untils.start({ taskId: "t1", condition: "it is as fast as the old one" });
  const at = () => h.core.tasks.get("t1")!.attention;
  for (let i = 0; i < 5; i++) {
    h.run("t1");
    h.report("t1", "the same as before", "done");
    await flush();
    h.rest("t1");
    await flush();
  }
  h.core.tasks.setState("t1", "done", "warm");
  h.core.tasks.setState("t1", "failed", "parked", "its session ended");
  expect(at()).toBe("blocked");
  expect(h.core.work.untils.goal("t1")).toBe("it is as fast as the old one");
  await h.go(MIN);
  expect(h.sent.map((s) => [s.text.includes("Sidebar"), s.text.includes("as fast as the old one")])).toEqual([[true, true]]);
  h.run("t1");
  for (const p of h.pieces.of("t1").pieces) h.pieces.say("t1", p.id, true);
  h.report("t1", "all of it is there", "done");
  h.rest("t1");
  await h.go(2 * EVERY_MS);
  expect([at(), h.core.work.untils.active("t1"), h.sent.length]).toEqual(["done", false, 1]);
});

test("rounds of its own on a timer: their condition ends them only once the list is done, the person whenever they say", async () => {
  const h = await boot();
  await listed(h);
  h.core.work.loops.startFile("t1", { everyMs: 30 * MIN });
  expect([h.core.work.loops.end("t1", "condition"), h.core.work.loops.get("t1")?.state]).toEqual([false, "on"]);
  for (const p of h.pieces.of("t1").pieces) h.pieces.say("t1", p.id, true);
  expect(h.core.work.loops.end("t1", "condition")).toBe(true);
  await listed(h, "t2");
  h.core.work.loops.startFile("t2", { everyMs: 30 * MIN });
  expect(h.core.work.loops.end("t2", "user")).toBe(true);
});

test("everything is done and it never said so: told once to finish up", async () => {
  const h = await boot();
  await listed(h);
  for (const p of h.pieces.of("t1").pieces) h.pieces.say("t1", p.id, true);
  h.rest("t1");
  await h.go(60 * MIN, 5 * MIN);
  expect(h.sent.map((s) => s.text.includes("Everything on the list is done"))).toEqual([true]);
  expect(h.cards().length).toBe(0);
});

test("the person ends it with things left: it is put down, not done", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "done for now", "done");
  await flush();
  h.rest("t1");
  await h.core.endTask("t1");
  expect(h.core.tasks.get("t1")!.attention).toBe("dropped");
});

test("somebody's look finds two things broken while it still looks at others: the one who made them hears it at the next look", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("two fail") ? [{ n: 2, state: "doing", note: "two searches still fail", see: [i + 1] }] : l.text.includes("I made") ? [{ n: 2, state: "made", see: [i + 1] }] : []));
  h.report("t1", "I made Search", "done");
  h.rest("t1");
  await h.go(12 * MIN);
  expect(h.sent.length).toBe(0); // it is being looked at: no reason to call anybody
  h.report("r1", "looking at Settings");
  await h.go(MIN); // read just now: the next reading by the clock is ten minutes away
  h.report("r1", "Search: two fail, still testing the rest");
  await h.go(EVERY_MS + MIN);
  expect(h.sent.map((s) => [s.taskId, s.text.includes("“Search”"), s.text.includes("two searches still fail")])).toEqual([["t1", true, true]]);
  h.run("t1");
  await h.go(20 * MIN);
  expect(h.sent.length).toBe(1);
});

test("what moved is counted from the look before this one", async () => {
  const h = await boot();
  await listed(h);
  h.pieces.visit("t1");
  expect(h.pieces.seen("t1")).toBeUndefined();
  await h.go(10 * MIN);
  h.pieces.visit("t1"); // the same look
  await h.go(60 * MIN, 5 * MIN);
  h.pieces.visit("t1");
  expect(h.pieces.seen("t1")).toBe("2026-12-29T08:00:00.000Z");
});

test("starts have a budget: four an hour, twelve while nothing gets done, then the person", async () => {
  const h: H = await boot({ send: (id) => (h.run(id), h.report(id, "looked at it again"), h.rest(id)) });
  await listed(h);
  h.rest("t1");
  await h.go(58 * MIN);
  expect(h.sent.length).toBe(WAKES_HOUR);
  await h.go(5 * 60 * MIN, 3 * MIN);
  expect(h.sent.length).toBe(WAKES_ALL);
  expect(h.cards().length).toBe(1);
});

test("busy for six hours and nothing done: it hears so, then the person is asked", async () => {
  const h = await boot();
  await listed(h);
  await h.go(ROUND_MS + 10 * MIN, 10 * MIN);
  expect(h.sent.length).toBe(1);
  await h.go(2 * ROUND_MS + 30 * MIN, 10 * MIN);
  expect(h.sent.length).toBe(2);
  expect(h.cards().length).toBe(1);
});

test("the person stopped it: nobody starts it again until they say something", async () => {
  const h = await boot();
  await listed(h);
  h.say("task_event", "t1", { role: "system", from: "ducter", raw: { stands: true } }, "system");
  h.rest("t1");
  await h.go(2 * 60 * MIN, 5 * MIN);
  expect([h.sent.length, h.cards().length]).toEqual([0, 0]);
});

test("the list put away: the check lets go of it, and it can come back", async () => {
  const h = await boot();
  await listed(h);
  h.pieces.setList("t1", false);
  h.rest("t1");
  await h.go(20 * MIN);
  expect([h.check.drives("t1"), h.sent.length]).toEqual([false, 0]);
  h.pieces.setList("t1", true);
  await h.go(MIN);
  expect(h.sent.length).toBe(1);
});

test("an answer's shape: numbers that aren't there name nothing, prose is no answer", () => {
  const f = { list: [{ name: "a", done: "", state: "open" as const }], lines: [{ who: "maker" as const, text: "x" }] };
  expect(parsePieces('Sure: {"things":[{"n":9,"state":"made","see":[1]},{"n":1,"state":"built","see":[1,7]},{"name":"b","see":[1],}]}', f)).toEqual([{ n: 1, see: [1] }, { name: "b", see: [1] }]);
  expect(() => parsePieces("I can't", f)).toThrow();
});

/**
 * A life at random: sessions finish, fail, say nothing, die, their computer leaves and Ducter itself restarts, at any
 * time. Whatever happens, no such work stands still for longer than the check allows without a wait or a question.
 */
async function life(seed: number) {
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const { dir, cleanup } = tempDir();
  stops.push(cleanup);
  const clock = new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  let h!: H;
  let turn = false; // a session's turn is under way
  let dead = false;
  const start = async () => {
    h = await boot({ dir, clock, send: () => void (dead || ((turn = true), h.run("t1"))) });
    h.read = (f) => f.lines.flatMap((l): PieceRead[] => {
      const m = /^(?:done|blocked): (made|good|failed) (\w+)/.exec(l.text);
      const n = m ? f.list.findIndex((p) => p.name === m[2]) + 1 : 0;
      return n ? [{ n, state: m![1] === "good" ? "checked" : m![1] === "made" ? "made" : "failed", see: [f.lines.indexOf(l) + 1] }] : [];
    });
  };
  await start();
  h.open("t1");
  h.open("r1");
  h.pass("t1", "r1");
  h.core.tasks.setState("r1", "done", "warm");
  h.pieces.give("t1", NAMES.map((name) => ({ name })));
  turn = true;
  let still = 0;
  let worst = 0;
  const step = 5 * MIN;
  for (let i = 0; i < 150; i++) {
    const open = h.pieces.of("t1").pieces.filter((p) => p.state !== "closed");
    if (!open.length) break;
    const x = rnd();
    if (turn && x < 0.6) {
      const p = open[Math.floor(rnd() * open.length)]!;
      if (x < 0.25) h.report("t1", `made ${p.name}`, "done"), h.report("r1", `good ${p.name}`, "done");
      else if (x < 0.35) h.report("t1", `failed ${p.name}`, "blocked");
      if (x < 0.5) (turn = false), h.rest("t1"); // some stop without a word
    } else if (x > 0.96) {
      await h.core.stop();
      stops.splice(stops.findIndex((s) => s === stops.at(-1)), 1);
      if (rnd() < 0.5) turn = false;
      await start();
      if (!turn) h.rest("t1");
    } else if (x > 0.92) dead = !dead;
    clock.advance(step);
    await flush();
    const s = h.check.state("t1");
    for (const c of h.cards()) if (h.core.decisions.isPending(c.decisionId) && rnd() < 0.3) (dead = false), h.core.decisions.decide(c.decisionId, "go");
    still = turn || s.rest === "asked" || h.pieces.of("t1").pieces.every((p) => p.state === "closed") ? 0 : still + step;
    worst = Math.max(worst, still);
  }
  return { worst, left: h.pieces.of("t1").pieces.filter((p) => p.state !== "closed").length, cards: h.cards().length, sent: h.sent.length };
}

test("a life at random never stands still past an hour without a question", async () => {
  for (const seed of [3, 11, 29, 57]) {
    const r = await life(seed);
    expect({ seed, still: r.worst <= 65 * MIN, ...r }).toMatchObject({ seed, still: true });
  }
});

test("its computer leaves: nothing is sent, the person hears it once after two hours, and it goes on when it is back", async () => {
  const h = await boot();
  const { createPieceCheck } = await import("../src/piece-check.ts");
  await listed(h);
  h.check.stop(); // the same check, with a computer that can go
  let online = true;
  const check = createPieceCheck({
    log: h.core.log, tasks: h.core.tasks, pieces: h.pieces, decisions: h.core.decisions, clock: h.clock, lang: () => "en", waits: () => [], held: () => false, anew: async () => false, online: () => online,
    runner: () => ({ send: async (taskId: string, text: string) => (h.sent.push({ taskId, text, at: h.clock.now() }), h.run(taskId), { delivered: "prompted" as const }) }) as never,
  });
  stops.push(() => check.stop());
  online = false;
  h.rest("t1");
  await h.go(AWAY_MS - 10 * MIN, 5 * MIN);
  expect([h.sent.length, h.cards().length]).toEqual([0, 0]);
  await h.go(6 * 60 * MIN, 5 * MIN);
  expect([h.sent.length, h.cards().length]).toEqual([0, 1]);
  h.core.decisions.decide(h.cards()[0]!.decisionId, "go");
  await h.go(5 * MIN);
  expect(h.sent.length).toBe(0);
  online = true;
  await h.go(EVERY_MS + 2 * MIN);
  expect(h.sent.length).toBe(1);
});

test("what a client gets: how far on the card, the helper under the work, the whole list on asking and on each change", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  const on = () => h.core.tasks.onHand();
  expect(on().tasks.find((c) => c.taskId === "t1")?.list).toMatchObject({ done: 0, left: 6 });
  expect(on().tasks.find((c) => c.taskId === "r1")?.heldUnder?.taskId).toBe("t1");
  expect(on().counts.working).toBe(1);
  const ws = new WebSocket(`ws://127.0.0.1:${h.core.port}/ws`, { headers: { Authorization: `Bearer ${h.core.token}` } } as never);
  stops.push(() => ws.close());
  const got: { list?: { done: number } }[] = [];
  const answers: unknown[] = [];
  ws.onmessage = (m) => ((f) => (f.t === "task_list" && got.push(f), f.t === "task_list_done" && answers.push([f.op, f.id, f.ok])))(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello", client: "web", cursors: {} }));
  ws.send(JSON.stringify({ t: "task_list", taskId: "t1" }));
  const until = async (n: number) => { while (got.length < n) await tick(); };
  await until(1);
  ws.send(JSON.stringify({ t: "task_list_act", taskId: "t1", op: "good", id: "p1" }));
  await until(2);
  ws.send(JSON.stringify({ t: "task_list_act", taskId: "t1", op: "off" }));
  await until(3);
  ws.send(JSON.stringify({ t: "task_list_act", taskId: "t1", op: "good", id: "p99" }));
  while (answers.length < 3) await tick();
  expect(answers).toEqual([["good", "p1", true], ["off", undefined, true], ["good", "p99", false]]);
  expect(got.map((f) => f.list?.done)).toEqual([0, 1, undefined]);
});

test("work that goes on in rounds gets its list; a standing job, with no end to count to, never does", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const a = await boot({ dir: t.dir, clock });
  stops.unshift(t.cleanup);
  for (const [id, work] of [["t1", "Rewrite the notes app"], ["t2", null]] as const) {
    a.open(id);
    const now = new Date(clock.now()).toISOString();
    a.say("task_loop", id, { state: "on", reason: "the next round", everyMs: 30 * MIN, since: now, by: "rounds" });
    a.core.log.append({ stream: `keep:k_${id}`, origin: "system", kind: "keep", body: { keepId: `k_${id}`, title: id, said: "Go on", wakes: [{ kind: "every", everyMs: 30 * MIN }], run: "same", life: "on", createdAt: now, from: { kind: "loop", taskId: id }, made: "task_loop", end: { at: now, said: "none", work } } } as never);
  }
  await a.core.stop();
  const h = await boot({ dir: t.dir, clock, read: (f) => (f.list.length ? [] : all()) });
  for (const id of ["t1", "t2"]) for (let i = 0; i < READ_FROM; i++) h.report(id, "round done", "progress");
  await h.go(READ_EVERY_MS);
  expect([h.pieces.isShown("t1"), h.pieces.isShown("t2")]).toEqual([true, false]);
});

test("two that hand things to each other: the elder is the work, and the younger never gets a list beside it", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : all()) });
  h.open("t1");
  h.open("r1");
  h.pass("t1", "r1");
  for (let i = 0; i < READ_FROM; i++) h.report("r1", "looked at one"); // it has enough to be read first
  for (let i = 0; i < READ_FROM; i++) h.report("t1", "going");
  await h.go(READ_EVERY_MS);
  expect([h.pieces.isShown("t1"), h.pieces.isShown("r1"), h.pieces.under("r1")?.taskId]).toEqual([true, false, "t1"]);
});
