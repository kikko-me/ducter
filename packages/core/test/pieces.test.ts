// Work with a list (one-work.md §13, §14): what a reading may and may not write down, and the check that such
// work never rests without a next step. A real core, fake readings and sessions, its own clock; names are made up.
// The nights over 1 s run every five-minute look: only that shows work left standing between two looks or started twice
// (twelve faults put in one at a time, each caught here).
import { afterEach, expect, test } from "bun:test";
import { listSaid, type Bodies, type TaskCard } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { createPieceCheck, type PieceCheckDeps, AWAY_MS, EVERY_MS, LOOK_STILL_MS, LOOKS_MOST, OTHER_OK_MS, ROUND_MS, SETTLE_MS, STOP_MS, UNHEARD_MS, WAKES_ALL, WAKES_HOUR } from "../src/piece-check.ts";
import { parsePieces, type PieceRead, type PiecesFacts, type PiecesRead } from "../src/pieces-ask.ts";
import { LASTS_MS, READ_EVERY_MS, ROOM } from "../src/pieces.ts";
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

type Read = (f: PiecesFacts) => PieceRead[] | PiecesRead;
async function boot(o: { read?: Read; on?: boolean; dir?: string; clock?: FakeClock; send?: (taskId: string, text: string) => void } = {}) {
  const t = o.dir ? { dir: o.dir, cleanup: () => {} } : tempDir();
  const clock = o.clock ?? new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const facts: PiecesFacts[] = [];
  const h = { read: o.read ?? (() => []), refuse: false, online: true };
  const core = startCore({
    dataDir: t.dir, port: 0, batchMs: 5, clock,
    pieces: { on: o.on ?? true, check: true, ask: async (f: PiecesFacts) => (facts.push(f), ((r) => (Array.isArray(r) ? { things: r } : r))(h.read(f))) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.setPartner({ onTrigger: () => {} });
  const sent: { taskId: string; text: string; at: number }[] = [];
  const renewed: string[] = [];
  core.setRunner({
    async send(taskId: string, text: string) {
      if (h.refuse) throw new Error("no session");
      sent.push({ taskId, text, at: clock.now() });
      o.send?.(taskId, text);
      return { delivered: "prompted" as const };
    },
    async renew(id: string) { renewed.push(id); return { ok: true }; },
    async openTask() { return {} as TaskCard; }, async interrupt() {}, async drop() {},
  } as never);
  stops.push(t.cleanup, () => core.stop());
  const say = (kind: string, taskId: string, body: object, origin = "task") => core.log.append({ stream: `task:${taskId}`, origin, kind, body: { taskId, ...body } } as never);
  return Object.assign(h, {
    core, clock, facts, sent, renewed, say, dir: t.dir,
    pieces: core.pieces!, check: core.pieceCheck!,
    open: (id: string, title = `work ${id}`) => {
      say("task_open", id, { title, brief: "Rewrite the notes app", place: { kind: "none", device: "local" }, harness: "codex" }, "partner");
      core.tasks.setState(id, "working", "hot");
    },
    report: (id: string, summary: string, state: Bodies["report"]["state"] = "progress") => say("report", id, { state, summary, questions: [], evidence: [] }),
    rest: (id: string) => core.tasks.setState(id, "blocked", "warm"),
    run: (id: string) => core.tasks.setState(id, "working", "hot"),
    pass: (from: string, to: string) => say("bring", to, { bringId: `b_${from}_${to}`, by: { taskId: from, title: from }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(clock.now()).toISOString() }),
    go: async (ms: number, step = ms >= READ_EVERY_MS ? 2 * MIN : MIN) => {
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
  h.report("t1", "still going");
  await h.go(LASTS_MS + 20 * MIN);
  h.rest("t1");
  await h.go(20 * MIN);
  expect([h.core.pieces, h.core.pieceCheck, h.facts.length, h.sent.length]).toEqual([undefined, undefined, 0, 0]);
});

test("work of less than half an hour is never read, however much it reports; once it lasts, its list is there once, by itself, also when it has hardly reported", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : all()) });
  h.open("t1");
  for (let i = 0; i < 12; i++) h.report("t1", "still going");
  await h.go(15 * MIN);
  h.rest("t1");
  await h.go(5 * 60 * MIN); // at rest is not at work
  h.report("t1", "one word more");
  await h.go(MIN);
  expect(h.facts.length).toBe(0);
  h.run("t1");
  h.say("task_event", "t1", { role: "assistant", text: "Next is the sidebar." });
  await h.go(16 * MIN);
  expect(h.facts[0]!.lines.at(-1)).toMatchObject({ who: "maker", text: "progress: Next is the sidebar." });
  expect(h.pieces.isShown("t1")).toBe(true);
  expect(h.facts.length).toBe(2); // the second is the same lines once more: two readings in a row must find enough
  expect(h.core.log.read({ kinds: ["pieces"], limit: 50 }).filter((e) => (e.body as Bodies["pieces"]).list).length).toBe(1);
});

test("four things are no list; five with one left are none either; and a list stays when few are left", async () => {
  let give: PieceRead[] = all().slice(0, 4);
  const h = await boot({ read: (f) => (f.list.length ? [] : give) });
  h.open("t1");
  await h.go(LASTS_MS + MIN);
  expect([h.facts.length, h.pieces.of("t1").list]).toEqual([1, undefined]);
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

test("done and then found broken by somebody's later look: the tick is taken back and the talk says so; its maker speaking of it changes nothing", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => [{ n: 2, state: "made", see: [f.lines.length] }];
  h.report("t1", "Search is there");
  await h.go(READ_EVERY_MS);
  h.read = (f) => [good("t1", "Search", [f.lines.length])];
  h.report("r1", "Search: looked at it, it is good", "done");
  await h.go(READ_EVERY_MS);
  expect(h.piece("t1", "Search").state).toBe("closed");
  h.read = (f) => [{ n: 2, state: "made", see: [f.lines.length], note: "went into the app" }];
  h.report("t1", "Search went into the app");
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
  h.clock.advance(LASTS_MS);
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
  await h.go(STOP_MS - MIN);
  expect(h.sent.length).toBe(0); // what it waited for often comes in between
  await h.go(2 * MIN);
  expect(h.sent.length).toBe(1);
  expect(h.sent[0]!.text).toContain("Search");
  expect(h.sent[0]!.text).toContain("1 done, 5 left");
});

test("all that is left is with a task that helps: no stop; the helper's end is one", async () => {
  const h = await boot({ read: (f) => (line(f, "began") ? NAMES.map((_, i) => ({ n: i + 1, state: i ? "made" as const : "doing" as const, see: [line(f, "began")] })) : []) });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.report("t1", "began and made", "done");
  await h.go(MIN);
  h.pieces.say("t1", "p1", true);
  h.rest("t1");
  await h.go(20 * MIN);
  expect(h.sent.length).toBe(0);
  h.core.tasks.setState("r1", "done", "warm");
  await h.go(SETTLE_MS + MIN);
  expect(h.sent.map((s) => s.taskId)).toEqual(["r1"]); // and is asked about the next one, not its maker
});

test("somebody looks at one thing: its maker goes on with the others meanwhile", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.rest("t1");
  await h.go(STOP_MS + MIN);
  expect(h.sent.map((s) => s.taskId)).toEqual(["t1"]);
});

const madeSearch: Read = (f) => (line(f, "I made") ? [{ n: 2, state: "made", see: [line(f, "I made")] }] : []);
test("a thing said to be made goes to somebody who made none of it, by name, a set number of times, and not under their Stop", async () => {
  const h = await boot({ read: madeSearch });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.core.tasks.setState("r1", "done", "warm");
  h.report("t1", "I made Search", "done");
  h.rest("t1");
  await h.go(MIN + SETTLE_MS);
  const looks = () => h.sent.filter((s) => s.taskId === "r1");
  expect(looks().map((s) => [s.text.includes("“Search”"), s.text.includes("Search works as before")])).toEqual([[true, true]]);
  await h.go(3 * 60 * MIN, 5 * MIN);
  expect(looks().length).toBe(LOOKS_MOST);
});

test("they stopped the one that looks: it is asked nothing", async () => {
  const h = await boot({ read: madeSearch });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.say("task_event", "r1", { role: "system", from: "runner", raw: { stands: true } }, "system");
  h.core.tasks.setState("r1", "done", "warm");
  h.report("t1", "I made Search", "done");
  h.rest("t1");
  await h.go(60 * MIN, 5 * MIN);
  expect(h.sent.filter((s) => s.taskId === "r1")).toEqual([]);
});

test("a look that hangs is let go, and the thing is given to look at again", async () => {
  const h: H = await boot({ read: madeSearch, send: (id) => id === "t1" && h.run(id) });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.report("t1", "I made Search", "done");
  h.rest("t1");
  await h.go(LOOK_STILL_MS - 10 * MIN, 5 * MIN);
  expect(h.renewed).not.toContain("r1");
  await h.go(20 * MIN, 5 * MIN);
  expect(h.renewed.filter((id) => id === "r1")).toEqual(["r1"]);
});

test("between two reports a session says which thing it went on to; a name that isn't there is refused", async () => {
  const h = await boot();
  await listed(h);
  expect(h.core.onThing!("t1", "Pictures")).toBe(true);
  expect([h.pieces.of("t1").on["t1"]?.id, h.piece("t1", "Pictures").state]).toEqual(["p4", "doing"]);
  expect(h.core.onThing!("t1", "Printing")).toBe(false);
  const off = await boot({ on: false });
  expect(off.core.onThing).toBeUndefined(); // and the tool's words are as they were
});

test("a wait holds what it is about: with something else to do, the work goes on after a few minutes", async () => {
  const h = await boot();
  await listed(h);
  h.core.log.append({ stream: "waiters", origin: "task", kind: "waiter", body: { waiterId: "w1", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 5 * 60 * MIN).toISOString(), reason: "look again", state: "armed" } } as never);
  h.rest("t1");
  // The Log alone arms nothing: the wait is put in through the door a task uses.
  const armed = h.core.work.waiters.arm({ reason: "the review", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 5 * 60 * MIN).toISOString() } as never);
  expect(armed).toBeTruthy();
  await h.go(OTHER_OK_MS - MIN);
  expect(h.sent.length).toBe(0);
  await h.go(EVERY_MS + 2 * MIN);
  expect(h.sent.length).toBe(1);
});

test("nobody hears it, twice: the person is asked once, and their Go starts it again", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(4 * UNHEARD_MS); // twice the old session, once the new one, and then one other thing
  expect([h.cards().length, h.renewed]).toEqual([0, ["t1"]]);
  await h.go(UNHEARD_MS);
  expect([h.cards().length, h.renewed]).toEqual([1, ["t1"]]);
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
  const said = () => h.core.log.read({ kinds: ["piece_check"], limit: 200 }).flatMap((e) => listSaid(e) ?? []).filter((s) => s.say === "again");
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
  await h.go(HOUR);
  h.core.decisions.decide(h.cards()[0]!.decisionId, "hold");
  h.refuse = false;
  await h.go(5 * 60 * MIN, 5 * MIN);
  expect(h.sent.length).toBe(0);
});

test("a question while all that is left is with a helper: the work isn't at rest for it; with nothing live it is", async () => {
  const h = await boot({ read: (f) => (line(f, "all six") ? NAMES.map((_, i) => ({ n: i + 1, state: "made" as const, see: [line(f, "all six")] })) : []) });
  await listed(h);
  h.report("t1", "made all six", "done");
  await h.go(MIN);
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
  await h.go(STOP_MS + MIN);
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

test("the person ends it with things left: it is put down, not done", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "done for now", "done");
  await flush();
  h.rest("t1");
  await h.core.endTask("t1");
  expect(h.core.tasks.get("t1")!.attention).toBe("dropped");
});

test("somebody's look finds two things broken while it still looks at others: the one who made them hears it at the next reading", async () => {
  const h = await boot();
  await listed(h);
  for (const p of ["p1", "p3", "p4", "p5", "p6"]) h.pieces.say("t1", p, true);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("two fail") ? [{ n: 2, state: "doing", note: "two searches still fail", see: [i + 1] }] : l.text.includes("I made") ? [{ n: 2, state: "made", see: [i + 1] }] : []));
  h.report("t1", "I made Search", "done");
  h.rest("t1");
  await h.go(12 * MIN);
  expect(h.sent.length).toBe(0); // it is being looked at: no reason to call anybody
  h.report("r1", "looking at Settings");
  await h.go(MIN); // read just now: the next reading by the clock is a while away
  h.report("r1", "Search: two fail, still testing the rest");
  await h.go(READ_EVERY_MS - 11 * MIN);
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
  expect(parsePieces('Sure: {"things":[{"n":9,"state":"made","see":[1]},{"n":1,"state":"built","see":[1,7]},{"name":"b","see":[1],}]}', f)).toEqual({ things: [{ n: 1, see: [1] }, { name: "b", see: [1] }] });
  const g = parsePieces('{"go":{"on":false,"until":"Tue 2026-12-29T14:00+08:00","see":1},"things":[{"n":1,"now":true,"pr":"#7","see":[1]}]}', f);
  expect(g).toEqual({ go: { on: false, until: "2026-12-29T06:00:00.000Z", see: 1 }, things: [{ n: 1, see: [1], now: true, pr: "#7" }] });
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
    // It said it is done: right only when somebody made each thing that is left, now or once, or it was called about what is open.
    const called = h.core.log.read({ kinds: ["piece_check"], limit: 500 }).some((e) => !!(e.body as Bodies["piece_check"]).last);
    if (s.rest === "given" && !called) expect(h.pieces.of("t1").pieces.filter((p) => p.state !== "closed" && !p.once)).toEqual([]);
    if (s.rest === "given" && x > 0.8) break; // the person takes it from here
    still = turn || s.rest === "asked" || s.rest === "given" || h.pieces.of("t1").pieces.every((p) => p.state === "closed") ? 0 : still + step;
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

test("a wait runs out with no line of the Log: who looks at the list gets it again", async () => {
  const h = await boot({ read: () => { throw new Error("away"); } }); // a reading that works would write a line
  await listed(h);
  await h.go(MIN);
  const at = h.clock.now() + 20 * MIN;
  // Four starts this hour already: nothing is told when the wait ends, so nothing is written either.
  for (let i = 0; i < WAKES_HOUR; i++) h.say("waiter", "t1", { waiterId: `f${i}`, wakes: "task", at: new Date(h.clock.now()).toISOString(), reason: "again", state: "fired" }, "waiter");
  h.say("waiter", "t1", { waiterId: "w1", wakes: "task", at: new Date(at).toISOString(), reason: "the build", state: "armed" }, "waiter");
  h.rest("t1");
  await h.go(2 * MIN);
  const ws = new WebSocket(`ws://127.0.0.1:${h.core.port}/ws`, { headers: { Authorization: `Bearer ${h.core.token}` } } as never);
  stops.push(() => ws.close());
  const got: string[] = [];
  ws.onmessage = (m) => ((f) => void (f.t === "task_list" && got.push(f.list?.rest)))(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello", client: "web", cursors: {} }));
  ws.send(JSON.stringify({ t: "task_list", taskId: "t1" }));
  while (!got.length) await tick();
  await h.go(30 * MIN);
  expect([h.sent.filter((x) => x.text.includes("isn't finished")).length, got]).toEqual([0, ["waiting", "stopped"]]);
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
  await h.go(LASTS_MS + READ_EVERY_MS);
  for (const id of ["t1", "t2"]) h.report(id, "round done", "progress");
  await h.go(READ_EVERY_MS);
  expect([h.pieces.isShown("t1"), h.pieces.isShown("t2")]).toEqual([true, false]);
  h.say("checkpoint", "t2", { text: "Looked.", things: NAMES }); // nor when it names things itself
  expect(h.pieces.isShown("t2")).toBe(false);
});

test("two that hand things to each other: the elder is the work, and the younger never gets a list beside it", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : all()) });
  h.open("t1");
  h.open("r1");
  h.pass("t1", "r1");
  await h.go(LASTS_MS + READ_EVERY_MS);
  h.say("checkpoint", "r1", { text: "Looked.", things: NAMES });
  expect([h.pieces.isShown("t1"), h.pieces.isShown("r1"), h.pieces.under("r1")?.taskId]).toEqual([true, false, "t1"]);
});

// What an independent look found (one-work.md §14, §15): each of these ended, started or named something wrongly.
const HOUR = 60 * MIN;
const line = (f: PiecesFacts, text: string) => f.lines.findIndex((l) => l.text.includes(text)) + 1;
const person = (h: H, text: string, id = "t1") => h.say("task_event", id, { role: "user", from: "user", text }, "user");
const partner = (h: H, text: string) => h.say("task_event", "t1", { role: "user", from: "partner", conversation: true, text }, "partner");
/** A session that takes what it gets, reports and stops. */
const brief = (h: H, text = "went on") => (id: string) => (h.run(id), h.report(id, text), h.rest(id));
const asks = (h: H) => h.cards().filter((c) => h.core.decisions.isPending(c.decisionId));
const att = (h: H) => h.core.tasks.get("t1")!.attention;
const tickAll = (h: H) => h.pieces.of("t1").pieces.forEach((p) => h.pieces.say("t1", p.id, true));
/** The check alone, over what the test says is there. */
async function checkWith(h: H, o: Partial<PieceCheckDeps>) {
  h.check.stop();
  const check = createPieceCheck({
    log: h.core.log, tasks: h.core.tasks, pieces: h.pieces, decisions: h.core.decisions, clock: h.clock, lang: () => "en", waits: () => [], held: () => false, finish: () => {}, renew: async () => false, online: () => true,
    runner: () => ({ send: async (taskId: string, text: string) => (h.sent.push({ taskId, text, at: h.clock.now() }), h.run(taskId), { delivered: "prompted" as const }) }) as never, ...o,
  });
  stops.push(() => check.stop());
  return check;
}

test("the reader is away for five hours: nothing is named meanwhile, and what they said is read after it", async () => {
  let down = true;
  const h: H = await boot({ send: (id) => brief(h)(id) });
  await listed(h);
  h.read = (f) => {
    if (down) throw new Error("limit");
    return line(f, "not do Tabs") ? [{ n: 6, state: "gone", see: [line(f, "not do Tabs")] }] : [];
  };
  person(h, "Do not do Tabs any more");
  h.report("t1", "ok, without Tabs");
  h.rest("t1");
  await h.go(5 * HOUR, 5 * MIN);
  expect(h.sent.filter((s) => NAMES.some((n) => s.text.includes(`“${n}”`)))).toEqual([]);
  expect(asks(h).map((c) => c.question.includes("Do not do Tabs any more"))).toEqual([true]); // it stands still for one thing only, and says which
  down = false;
  await h.go(HOUR, 5 * MIN);
  expect([h.piece("t1", "Tabs").state, asks(h).length, h.sent.length > 0]).toEqual(["gone", 0, true]);
});

test("words just said to work that has long stood still: an hour for the reading before they are asked about them", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(2 * HOUR, 5 * MIN);
  expect(asks(h).length).toBe(1);
  h.read = () => { throw new Error("limit"); };
  h.pieces.say("t1", h.piece("t1", "Tabs").id, true);
  person(h, "And make it dark");
  await h.go(50 * MIN);
  expect(asks(h).length).toBe(0);
  await h.go(20 * MIN);
  expect(asks(h).map((c) => c.question.includes("And make it dark"))).toEqual([true]);
});

test("a reviewer's words can't be read: the maker goes on, with those words and without a name", async () => {
  const h: H = await boot({ send: (id) => brief(h)(id) });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = () => { throw new Error("limit"); };
  h.report("r1", "Search loses notes when offline", "done");
  h.core.tasks.setState("r1", "done", "warm");
  h.rest("t1");
  await h.go(HOUR, 5 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
  expect(h.sent.every((s) => s.text.includes("loses notes when offline") && !s.text.includes("“Search”"))).toBe(true);
});

test("lines of its own that no reading gets through are passed over once a reading without them works; long words of theirs are read to their end", async () => {
  const seen: string[] = [];
  const h = await boot({ read: (f) => {
    if (line(f, "poison")) throw new Error("no answer");
    seen.push(...f.lines.map((l) => l.text));
    return [];
  } });
  await listed(h);
  h.report("t1", "poison");
  person(h, `${"x".repeat(7000)} and keep the old icons`);
  await h.go(2 * HOUR, 5 * MIN);
  expect([seen.some((t) => t.includes("keep the old icons")), h.pieces.of("t1").upTo > 0]).toEqual([true, true]);
});

test("everything is ticked and they want one more thing: not over before that was read, and over work comes back when they speak", async () => {
  const h: H = await boot();
  await listed(h);
  h.read = (f) => (line(f, "dark mode") ? [{ name: "Dark mode", state: "open", see: [line(f, "dark mode")] }] : line(f, "print") ? [{ name: "Printing", state: "open", see: [line(f, "print")] }] : []);
  h.report("t1", "something");
  await h.go(MIN);
  tickAll(h);
  person(h, "Good. Also add dark mode");
  h.report("t1", "all of it is there", "done");
  h.rest("t1");
  await h.go(9 * MIN);
  expect([att(h) === "done", h.sent.at(-1)?.text.includes("Dark mode")]).toEqual([false, true]);
  h.run("t1");
  h.pieces.say("t1", "p7", true);
  h.report("t1", "dark mode too", "done");
  h.rest("t1");
  await h.go(20 * MIN);
  expect(att(h)).toBe("done");
  partner(h, "They also want to print");
  await h.go(5 * MIN);
  expect([att(h) === "done", h.sent.at(-1)!.text.includes("Printing")]).toEqual([false, true]);
});

test("all ticked just after a reading, one more wish, said to be made and reported done: it is theirs to look at, and not ticked", async () => {
  const h = await boot({ read: (f) => (line(f, "dark mode") ? [{ name: "Dark mode", state: "made", see: [line(f, "dark mode")] }] : []) });
  await listed(h);
  h.report("t1", "something");
  await h.go(MIN);
  tickAll(h);
  person(h, "Good. Also add dark mode");
  h.run("t1");
  await h.go(3 * MIN);
  h.report("t1", "dark mode is half there");
  h.report("t1", "first half of dark mode done", "done");
  h.rest("t1");
  await h.go(20 * MIN);
  expect([h.check.state("t1").rest, h.pieces.of("t1").pieces.length, h.core.taskListOf!("t1")!.left]).toEqual(["given", 7, 1]);
});

test("a reviewer's finding not read yet and the last tick by the person: not over; and a finding after the end brings it back", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("loses notes") ? [{ n: 2, state: "failed", note: "loses notes", see: [i + 1] }] : l.text.includes("hangs") ? [{ n: 3, state: "doing", note: "hangs", see: [i + 1] }] : []));
  h.report("t1", "Search done", "done");
  await h.go(MIN);
  tickAll(h);
  h.report("t1", "all done", "done");
  h.report("r1", "Search loses notes when offline", "done");
  h.core.tasks.setState("r1", "done", "warm");
  h.rest("t1");
  await h.go(9 * MIN);
  expect([att(h) === "done", h.piece("t1", "Search").state]).toEqual([false, "failed"]);
  h.run("t1");
  h.pieces.say("t1", "p2", true);
  h.report("t1", "mended", "done");
  h.rest("t1");
  await h.go(20 * MIN);
  expect(att(h)).toBe("done");
  h.report("r1", "Settings hangs", "done");
  await h.go(5 * MIN);
  await h.go(READ_EVERY_MS);
  expect([att(h) === "done", h.piece("t1", "Settings").state]).toEqual([false, "doing"]);
});

const wills: Read = (f) => (line(f, "Stop here") ? { things: [{ n: 2, state: "doing", note: "stopped for today", see: [line(f, "Stop here")] }], go: { on: false, see: line(f, "Stop here") } } : line(f, "go on with it now") ? { things: [], go: { on: true, see: line(f, "go on with it now") } } : []);
test("they write to stop: nobody starts it, its own timer neither, and no note says it later; told through the partner to go on, it goes on", async () => {
  const h = await boot({ read: wills });
  await listed(h);
  person(h, "Stop here for today, I will look at it tomorrow. Don't go on.");
  await h.go(MIN);
  h.report("t1", "Stopped, as you asked.");
  h.rest("t1");
  h.core.work.waiters.arm({ reason: "look again", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 10 * MIN).toISOString() } as never);
  person(h, "What did it cost so far?"); // says nothing about going on
  await h.go(12 * HOUR, 5 * MIN);
  expect([h.sent.length, h.cards().length, h.check.state("t1").rest, h.piece("t1", "Search").note, h.piece("t1", "Search").state]).toEqual([0, 0, "held", undefined, "open"]);
  partner(h, "Please go on with it now");
  await h.go(10 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
});

test("stopped until a time they said: it goes on by itself then", async () => {
  const h = await boot({ read: (f) => (line(f, "until two") ? { things: [], go: { on: false, until: "2026-12-29T14:00:00Z", see: line(f, "until two") } } : []) });
  await listed(h);
  person(h, "Hold it until two");
  await h.go(MIN);
  h.rest("t1");
  await h.go(5 * HOUR + 30 * MIN, 5 * MIN);
  expect(h.sent.length).toBe(0);
  await h.go(HOUR, 5 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
});

test("the Stop button, their card and their words are one answer, the newest first", async () => {
  const h: H = await boot({ read: wills });
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(HOUR);
  h.core.decisions.decide(asks(h)[0]!.decisionId, "hold");
  h.refuse = false;
  await h.go(HOUR, 5 * MIN);
  expect([h.sent.length, h.check.state("t1").rest]).toEqual([0, "held"]);
  partner(h, "Please go on with it now");
  await h.go(2 * HOUR, 5 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
  h.say("task_event", "t1", { role: "system", from: "ducter", raw: { stands: true } }, "system");
  const n = h.sent.length;
  await h.go(2 * HOUR, 5 * MIN);
  expect([h.sent.length - n, h.check.state("t1").rest]).toEqual([0, "held"]);
  partner(h, "Please go on with it now");
  await h.go(2 * HOUR, 5 * MIN);
  expect(h.sent.length).toBeGreaterThan(n);
});

test("words in answer to its card are read as words, not as a no", async () => {
  const h: H = await boot({ read: wills, send: (id) => brief(h)(id) });
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(2 * HOUR, 5 * MIN);
  h.refuse = false;
  person(h, "Please go on with it now");
  h.core.log.append({ stream: "channel", origin: "partner", kind: "decision_resolved", body: { decisionId: asks(h)[0]!.decisionId, option: "reply", text: "Please go on with it now", by: "user" } } as never);
  await h.go(20 * MIN);
  expect([h.sent.length > 0, h.pieces.wants("t1").go]).toEqual([true, true]);
});

test("words to a stopped work that can't be read: an hour, then they are asked, for it may be a go on", async () => {
  const h = await boot({ read: wills });
  await listed(h);
  person(h, "Stop here for today");
  await h.go(MIN);
  h.rest("t1");
  h.read = () => { throw new Error("limit"); };
  await h.go(5 * HOUR, 5 * MIN);
  expect(asks(h).length).toBe(0);
  partner(h, "Please go on with it now");
  await h.go(70 * MIN);
  expect(asks(h).map((c) => c.question.includes("go on with it now"))).toEqual([true]);
});

test("they ask something while its card is open and nothing can start: the card stays, and it is still tried", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(HOUR);
  person(h, "what is going on?");
  await h.go(3 * HOUR, 5 * MIN);
  expect(asks(h).length).toBe(1);
  h.refuse = false;
  await h.go(2 * HOUR, 5 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
});

test("their Go, then Ducter starts again: no new question at once", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-29T08:00:00Z"));
  const a: H = await boot({ dir: t.dir, clock, send: (id) => brief(a)(id) });
  stops.unshift(t.cleanup);
  await listed(a);
  a.rest("t1");
  await a.go(6 * HOUR, 3 * MIN);
  expect(a.cards().length).toBe(1);
  a.core.decisions.decide(a.cards()[0]!.decisionId, "go");
  await a.go(5 * MIN);
  await a.core.stop();
  const h: H = await boot({ dir: t.dir, clock, send: (id) => brief(h)(id) });
  h.rest("t1");
  await h.go(20 * MIN);
  expect(h.cards().length).toBe(1);
});

test("it goes away a second time: the person hears that too; all of it ticked meanwhile, it is over and said so", async () => {
  const h = await boot();
  await listed(h);
  let online = false;
  const over: (string | undefined)[] = [];
  await checkWith(h, { online: () => online, finish: (id, say) => (over.push(say), h.core.tasks.setState(id, "done", "warm")) });
  h.rest("t1");
  await h.go(3 * HOUR, 5 * MIN);
  expect(h.cards().length).toBe(1);
  online = true;
  await h.go(30 * MIN);
  h.rest("t1");
  online = false;
  await h.go(3 * HOUR, 5 * MIN);
  expect([h.cards().length, asks(h).length, over.length]).toEqual([2, 1, 0]);
  tickAll(h);
  await h.go(10 * MIN);
  expect([asks(h).length, over.length, over[0]?.includes("All 6 things"), att(h)]).toEqual([0, 1, true, "done"]);
});

test("what they let go stays gone, whoever still speaks of it, until they bring it back", async () => {
  const h = await boot({ read: (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("No Tabs") ? [{ n: 6, state: "gone", see: [i + 1] }] : l.text.includes("Tabs ready") ? [{ n: 6, state: l.who === "other" ? "checked" : "made", see: [i + 1] }] : l.text.includes("Tabs after all") ? [{ n: 6, state: "open", see: [i + 1] }] : [])) });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  person(h, "No Tabs, please");
  await h.go(15 * MIN);
  expect(h.core.log.read({ kinds: ["pieces"], limit: 50 }).flatMap((e) => listSaid(e) ?? []).at(-1)).toEqual({ say: "dropped", names: ["Tabs"] });
  for (const who of ["t1", "r1"]) {
    h.report(who, "Tabs ready", "done");
    await h.go(15 * MIN);
    expect(h.piece("t1", "Tabs").state).toBe("gone");
  }
  person(h, "Tabs after all");
  await h.go(15 * MIN);
  expect(h.piece("t1", "Tabs").state).toBe("open");
});

test("they stopped it: a limit's reset starts it no more than its own timer does, and counts as a start like any other", async () => {
  const h: H = await boot({ read: wills, send: (id) => brief(h)(id) });
  await listed(h);
  const reset = (ms: number) => h.core.work.waiters.arm({ reason: "limit", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + ms).toISOString(), limit: { harness: "codex" } } as never);
  person(h, "Stop here for today");
  await h.go(MIN);
  h.rest("t1");
  reset(HOUR);
  await h.go(6 * HOUR, 5 * MIN);
  expect(h.sent.length).toBe(0);
  partner(h, "Please go on with it now");
  await h.go(40 * MIN);
  expect(h.sent.length).toBeGreaterThan(0);
  for (let i = 0; i < 30; i++) {
    if (!h.core.work.waiters.views().some((w) => w.taskId === "t1" && w.state === "armed")) reset(5 * MIN);
    await h.go(20 * MIN, 5 * MIN);
  }
  expect(h.sent.length).toBeLessThanOrEqual(WAKES_ALL);
  expect(asks(h).length).toBe(1);
});

test("its computer is back while the question about it is open: the question goes and the work goes on", async () => {
  const h = await boot();
  await listed(h);
  let online = false;
  await checkWith(h, { online: () => online });
  h.rest("t1");
  await h.go(3 * HOUR, 5 * MIN);
  expect(asks(h).length).toBe(1);
  online = true;
  await h.go(10 * MIN);
  expect([asks(h).length, h.sent.length]).toEqual([0, 1]);
});

test("a list that grows, or a tick that comes and goes, gives no new starts", async () => {
  let n = 0;
  const h: H = await boot({ send: (id) => (n++, h.run(id), h.report(id, `extra ${n}`), h.report("r1", n % 2 ? "Sidebar good" : "Sidebar broken", "done"), h.rest(id)) });
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.core.tasks.setState("r1", "done", "warm");
  h.read = (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("made it") ? [{ n: 1, state: "made", see: [i + 1] }] : l.text.includes("extra") ? [{ name: `Extra ${l.text.split(" ").at(-1)}`, state: "open", see: [i + 1] }] : l.text.includes("good") ? [{ n: 1, state: "checked", see: [i + 1] }] : l.text.includes("broken") ? [{ n: 1, state: "doing", see: [i + 1] }] : []));
  h.report("t1", "made it");
  await h.go(MIN);
  h.rest("t1");
  await h.go(12 * HOUR, 3 * MIN);
  expect(h.sent.length).toBeLessThanOrEqual(2 * WAKES_ALL); // the first tick is a real step, and starts the count over once
  expect(h.cards().length).toBe(1);
});

test("they said something nobody could read yet: neither its own timer nor a limit's reset starts it ahead of that", async () => {
  const h = await boot({ read: () => { throw new Error("away"); } });
  await listed(h);
  h.rest("t1");
  h.core.work.waiters.arm({ reason: "limit", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 10 * MIN).toISOString(), limit: { harness: "codex" } } as never);
  person(h, "Stop here for today");
  await h.go(40 * MIN);
  expect(h.sent).toEqual([]);
});

test("starts by its own timer use the budget up too", async () => {
  const h = await boot();
  await listed(h);
  h.rest("t1");
  const arm = () => h.core.work.waiters.arm({ reason: "look again", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 14 * MIN).toISOString() } as never);
  let fired = 0;
  stops.push(h.core.log.subscribe((e) => {
    const b = e.body as Bodies["waiter"];
    if (e.kind === "waiter" && b.state === "fired" && b.taskId === "t1") fired++, queueMicrotask(() => (h.run("t1"), h.rest("t1"), arm()));
  }));
  arm();
  await h.go(9 * HOUR, 2 * MIN);
  expect([h.cards().length, fired <= WAKES_ALL + 1]).toEqual([1, true]);
});

test("a list has an upper size for what the person didn't ask for themself", async () => {
  const h = await boot({ read: (f) => (line(f, "plan") ? Array.from({ length: 200 }, (_, i): PieceRead => ({ name: `Thing ${i}`, state: "open", see: [line(f, "plan")] })) : line(f, "also") ? [{ name: "Theirs", state: "open", see: [line(f, "also")] }] : []) });
  await listed(h);
  h.report("t1", "plan");
  await h.go(MIN);
  expect(h.pieces.of("t1").pieces.length).toBe(60);
  person(h, "also Theirs");
  await h.go(READ_EVERY_MS + MIN);
  expect(h.piece("t1", "Theirs")).toBeTruthy();
});

test("all of it begun and one review nobody writes: it holds the others for a few minutes", async () => {
  const h = await boot();
  await listed(h);
  h.read = (f) => NAMES.map((_, i) => ({ n: i + 1, state: "doing", see: [f.lines.length] }));
  h.report("t1", "began all six");
  await h.go(MIN);
  await checkWith(h, { waits: () => [{ id: "w", kind: "check", since: "2026-12-29T08:01:00Z", until: "2026-12-30T08:01:00Z" }] });
  h.rest("t1");
  await h.go(MIN);
  expect(h.sent.length).toBe(0);
  await h.go(20 * MIN);
  expect(h.sent.length).toBe(1);
});

test("the last tick is the end: nothing has to be reported or heard for it, and whoever is at work ends its turn first", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "not there yet");
  await h.go(MIN);
  h.run("t1");
  tickAll(h);
  await h.go(10 * MIN);
  expect(att(h)).toBe("working");
  h.refuse = true; // no session could be told anything
  h.rest("t1");
  await h.go(5 * MIN);
  expect([att(h), h.sent.length]).toEqual(["done", 0]);
  await h.go(3 * HOUR, 5 * MIN);
  expect([att(h), h.sent.length]).toEqual(["done", 0]);
  person(h, "One more: pictures should open full size");
  h.read = (f) => (line(f, "full size") ? [{ name: "Full size", state: "open", see: [line(f, "full size")] }] : []);
  h.refuse = false;
  h.rest("t1");
  await h.go(20 * MIN);
  expect(att(h)).not.toBe("done");
});

/** Two AIs signed in here, and what the runner opens goes the real way of a new task (loadout.choose). */
async function seats(h: H) {
  const room = { "claude-code": 0.9, codex: 0.9 } as Record<string, number>;
  const opened: { id: string; harness: string; brief: string; place: unknown }[] = [];
  const row = (harness: string) => ({ harness, installed: true, loggedIn: true, billing: "plan", allowance: { left: room[harness]! } });
  h.core.devicesView.frame = (async () => ({ t: "devices", devices: [{ id: "home", name: "Home", home: true, kind: "laptop", state: "awake", abilities: [], harnesses: ["claude-code", "codex"].map(row) }] })) as never;
  const runner = {
    harness: {},
    async send(taskId: string, text: string) { h.sent.push({ taskId, text, at: h.clock.now() }); h.run(taskId); return { delivered: "prompted" as const }; },
    async openTask(i: { title: string; brief: string; place: unknown }) {
      const to = (await h.core.loadout.choose(i as never)) as { harness: string };
      const id = `n${opened.length + 1}`;
      opened.push({ id, harness: to.harness, brief: i.brief, place: i.place });
      h.say("task_open", id, { title: i.title, brief: i.brief, place: { kind: "none", device: "local" }, harness: to.harness }, "partner");
      h.run(id);
      return h.core.tasks.get(id)!;
    },
    async renew() { return { ok: true }; }, async interrupt() {}, async drop() {},
  };
  h.core.setRunner(runner as never);
  const hit = async (id: string, ms: number) => {
    h.say("task_event", id, { role: "system", from: "runner", text: "limit", raw: { limit: { harness: "codex", failure: "quota", resetsAt: new Date(h.clock.now() + ms).toISOString() } } }, "system");
    for (let i = 0; i < 100 && !h.core.work.waiters.views().some((w) => w.limit && w.state === "armed"); i++) await tick();
  };
  return { room, opened, hit };
}

test("its AI is out: a thing nobody has begun goes to the other one, as any new task would; what is under way waits, as the person set it", async () => {
  const h = await boot();
  await listed(h);
  const x = await seats(h);
  h.pieces.begun("t1", h.piece("t1", "Sidebar").id);
  x.room.codex = 0;
  await x.hit("t1", 5 * HOUR);
  h.rest("t1");
  await h.go(20 * MIN);
  expect(x.opened.map((o) => [o.harness, o.brief.includes("“Search”"), o.brief.includes("Search works as before")])).toEqual([["claude-code", true, true]]);
  expect(h.piece("t1", "Search")).toMatchObject({ state: "doing", makers: ["n1"] });
  expect(h.core.tasks.get("t1")!.harness).toBe("codex");
  expect(h.sent.filter((s) => s.taskId === "t1")).toEqual([]);
  // Made there: the next one goes, and the maker hears about it when its AI is back.
  h.read = (f) => (line(f, "I made Search") ? [{ n: 2, state: "made", see: [line(f, "I made Search")] }] : []);
  h.report("n1", "I made Search", "done");
  h.core.tasks.setState("n1", "done", "warm");
  await h.go(30 * MIN);
  expect(x.opened.length).toBe(2);
  x.room.codex = 0.9;
  h.rest("n2");
  await h.go(6 * HOUR, 5 * MIN);
  h.rest("t1"); // its AI came back meanwhile, and it ends a turn
  await h.go(20 * MIN);
  const back = h.sent.find((s) => s.taskId === "t1" && s.text.includes("made by another session"));
  expect(back?.text).toContain("“Search”");
});

test("they stop the work: what was opened for one of its things isn't woken either, until they go on", async () => {
  const h = await boot({ read: wills });
  await listed(h);
  const x = await seats(h);
  x.room.codex = 0;
  await x.hit("t1", 20 * HOUR);
  h.rest("t1");
  await h.go(10 * MIN);
  expect(x.opened.length).toBe(1);
  x.room["claude-code"] = 0;
  await x.hit("n1", HOUR);
  h.rest("n1");
  person(h, "Stop here for today");
  await h.go(4 * HOUR, 5 * MIN);
  expect([x.opened.length, h.sent.filter((s) => s.taskId === "n1").length]).toEqual([1, 0]);
  person(h, "Please go on with it now");
  await h.go(2 * HOUR, 5 * MIN);
  expect(h.sent.filter((s) => s.taskId === "n1").length).toBeGreaterThan(0);
});

test("nobody else has room: nothing is opened and the work waits for its AI", async () => {
  const h = await boot();
  await listed(h);
  const x = await seats(h);
  x.room.codex = x.room["claude-code"] = 0;
  await x.hit("t1", 3 * HOUR);
  h.rest("t1");
  await h.go(2 * HOUR, 5 * MIN);
  expect([x.opened.length, h.sent.length, h.cards().length]).toEqual([0, 0, 0]);
});

test("its computer is away: only what builds on nothing made there is begun elsewhere, and files or a repository stay where they are", async () => {
  const h = await boot();
  await listed(h);
  let online = false;
  const asked: string[] = [];
  await checkWith(h, { online: (id) => id !== "t1" || online, start: async (_id, p) => (asked.push(p.name), undefined) });
  h.rest("t1");
  await h.go(30 * MIN);
  expect(new Set(asked)).toEqual(new Set(["Sidebar"]));
  online = true;
});

test("no session opens: a new one of the same AI once, and then that thing goes the way of a new task", async () => {
  const h = await boot();
  await listed(h);
  let renewed = 0;
  const started: string[] = [];
  await checkWith(h, {
    renew: async () => !!++renewed,
    runner: () => ({ send: async (taskId: string, text: string) => (h.sent.push({ taskId, text, at: h.clock.now() }), { delivered: "prompted" as const }) }) as never,
    start: async (_id, p) => {
      started.push(`${p.name} after ${renewed}`);
      h.open("n1");
      return "n1";
    },
  });
  h.rest("t1");
  await h.go(40 * MIN);
  expect([renewed, started, h.cards().length]).toEqual([1, ["Sidebar after 1"], 0]);
});

test("the list put away while its question is open: the question goes with it", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(HOUR);
  expect(asks(h).length).toBe(1);
  h.pieces.setList("t1", false);
  await h.go(MIN);
  expect([asks(h).length, att(h)]).toEqual([0, "blocked"]);
});

test("a session that doesn't move: a new one of the same agent, once, then the person, with what they can change; the rest goes on meanwhile", async () => {
  const h = await boot();
  await listed(h);
  let renewed = 0;
  let moved = 0;
  // Whatever is told about the sidebar kills its session, old or new.
  await checkWith(h, {
    renew: async () => !!++renewed,
    other: async () => ({ name: "Codex", take: async () => !!++moved }),
    runner: () => ({ send: async (taskId: string, text: string) => {
      h.sent.push({ taskId, text, at: h.clock.now() });
      if (text.includes("“Sidebar”")) return { delivered: "prompted" as const };
      h.run(taskId);
      const name = NAMES.find((n) => text.includes(`“${n}”`));
      if (name) h.pieces.say(taskId, h.piece(taskId, name).id, true);
      h.rest(taskId);
      return { delivered: "prompted" as const };
    } }) as never,
  });
  h.report("t1", "on Sidebar");
  h.rest("t1");
  await h.go(25 * MIN);
  expect([renewed, h.cards().length, moved]).toEqual([1, 0, 0]);
  await h.go(10 * MIN);
  // Another thing goes on: there is nothing to ask yet, and all the others get done first.
  expect([h.cards().length, h.piece("t1", "Search").state]).toEqual([0, "closed"]);
  await h.go(2 * HOUR, 5 * MIN);
  expect(h.cards().length).toBe(1);
  expect(h.cards()[0]).toMatchObject({ goLabel: "Go on with Codex", pieces: { tries: "hour" } });
  expect(h.cards()[0]!.question).not.toContain("0 thing");
  expect(h.cards()[0]!.question).toContain("“Sidebar” can wait, and the work is done without it"); // the others began, this one never did
  await h.go(10 * HOUR, 5 * MIN);
  expect([h.pieces.of("t1").pieces.filter((p) => p.state !== "closed").map((p) => p.name), renewed]).toEqual([["Sidebar"], 1]);
  expect(asks(h).length).toBe(1);
  h.core.decisions.decide(asks(h)[0]!.decisionId, "go");
  await h.go(MIN);
  expect(moved).toBe(1);
});

test("at work all the time and nothing finished: its question moves it nowhere", async () => {
  const h = await boot();
  await listed(h);
  let moved = 0;
  await checkWith(h, { other: async () => ({ name: "Codex", take: async () => !!++moved }) });
  await h.go(3 * ROUND_MS + HOUR, 10 * MIN);
  expect([h.cards().length, h.cards()[0]!.goLabel, !!h.cards()[0]!.pieces!.tries]).toEqual([1, "Go on", false]);
  h.core.decisions.decide(h.cards()[0]!.decisionId, "go");
  await h.go(MIN);
  expect(moved).toBe(0);
});

test("a tick needs somebody who didn't make it, the merge of the pull request it is in, and work not changed since", async () => {
  const h = await boot();
  await listed(h);
  for (const id of ["r1", "r2"]) h.open(id), h.pass("t1", id);
  const read = async (id: string, text: string, r: Omit<PieceRead, "see">, state: Bodies["report"]["state"] = "done") => {
    h.read = (f) => (line(f, text) ? [{ ...r, see: [line(f, text)] }] : []);
    h.report(id, text, state);
    await h.go(READ_EVERY_MS + MIN);
  };
  const at = (name: string) => [h.piece("t1", name).state, !!h.piece("t1", name).changed];
  await read("r1", "Tabs is built", { n: 6, state: "made" });
  await read("r1", "Tabs: looked, good", { n: 6, state: "checked" });
  expect(at("Tabs")).toEqual(["made", false]);
  await read("r2", "Tabs is good", { n: 6, state: "checked" });
  expect(at("Tabs")).toEqual(["closed", false]);
  await read("r2", "Pictures built and fine", { n: 4, state: "checked" }); // nobody else is known to have made it
  expect(at("Pictures")).toEqual(["made", false]);

  await read("t1", "Search is in acme/notes#7", { n: 2, state: "made", pr: "acme/notes#7" });
  const merge = async (pr: string) => {
    h.read = (f) => (line(f, pr) ? [{ n: 2, state: "checked", see: [line(f, pr)] }] : []);
    h.say("pr_merge", "t1", { pr, state: "merged" });
    await h.go(READ_EVERY_MS + MIN);
  };
  await merge("acme/notes#12");
  expect(at("Search")).toEqual(["made", false]);
  await merge("acme/notes#7");
  expect(at("Search")).toEqual(["closed", false]);

  // Changed after the tick: checked again, by a look that began after the change, and not for ever.
  await read("t1", "rewrote Search", { n: 2, state: "made", changed: true });
  expect(at("Search")).toEqual(["made", true]);
  await read("r1", "old Search is good", { n: 2, state: "checked" }); // it has been at it since before the change
  expect(at("Search")).toEqual(["made", true]);
  for (let i = 0; i < 4 && h.piece("t1", "Search").state === "made"; i++) {
    h.pass("t1", "r1");
    await read("r1", `Search good ${i}`, { n: 2, state: "checked" });
    expect(at("Search")).toEqual(["closed", false]);
    await read("t1", `polished Search ${i}`, { n: 2, state: "made", changed: true });
  }
  expect(at("Search")).toEqual(["closed", true]);
});

test("under Now stands what the one at work says, or what Ducter started it on; else it is working and nothing is named", async () => {
  const h = await boot();
  await listed(h);
  for (const id of ["r1", "r2"]) h.open(id), h.pass("t1", id);
  const now = () => h.core.taskListOf("t1")!.items.filter((i) => i.at === "now").map((i) => [i.name, !!i.checking]).sort();
  const read = async (id: string, text: string, r: Omit<PieceRead, "see">[], state: Bodies["report"]["state"] = "progress") => {
    h.read = (f) => (line(f, text) ? r.map((x) => ({ ...x, see: [line(f, text)] })) : []);
    h.report(id, text, state);
    await h.go(READ_EVERY_MS + MIN);
  };
  await read("t1", "began three", [1, 2, 3].map((n) => ({ n, state: "doing" })));
  expect(now()).toEqual([]);
  await read("t1", "began two at once", [1, 2].map((n) => ({ n, state: "doing", now: true })));
  expect(now()).toEqual([]);
  await read("t1", "on Search now", [{ n: 2, state: "doing", now: true }]);
  expect(now()).toEqual([["Search", false]]);
  await read("r1", "Settings breaks", [{ n: 3, state: "doing", note: "breaks" }]); // a finding
  expect(now()).toEqual([["Search", false]]);
  await read("t1", "Tabs is there", [{ n: 6, state: "made" }]);
  expect(now()).toEqual([]); // it spoke of something else since; r1 and r2 are at work and say nothing
  await read("r1", "looking at Tabs", [{ n: 6, now: true }]);
  await read("r2", "building Pictures", [{ n: 4, state: "doing", now: true }]);
  expect(now()).toEqual([["Pictures", false], ["Tabs", true]]);
  h.core.tasks.setState("r1", "queued", "hot");
  h.core.tasks.setState("r2", "done", "warm");
  expect(now()).toEqual([]);
  h.rest("t1");
  h.pieces.begun("t1", "p1");
  h.run("t1");
  expect([now(), h.core.taskListOf("t1")!.rest]).toEqual([[["Sidebar", false]], "working"]);
  h.pieces.say("t1", "p1", true); // no older thing is put in its place
  expect(now()).toEqual([]);
  h.pieces.begun("t1", "p3");
  await h.go(MIN);
  h.rest("t1");
  h.run("t1"); // a new turn: what the last one was on says nothing about it
  expect(now()).toEqual([]);
});

test("the stop card names what a line says it was on, else nothing", async () => {
  const h = await boot();
  await listed(h);
  h.refuse = true;
  h.rest("t1");
  await h.go(HOUR);
  expect(NAMES.filter((n) => h.cards()[0]!.question.includes(n))).toEqual([]);
  await listed(h, "t2");
  h.read = (f) => (line(f, "on Search") ? [{ n: 2, state: "doing", now: true, see: [line(f, "on Search")] }] : []);
  h.report("t2", "on Search");
  await h.go(MIN);
  h.rest("t2");
  await h.go(HOUR);
  expect(NAMES.filter((n) => h.cards().find((c) => c.taskId === "t2")!.question.includes(n))).toEqual(["Search"]);
});

test("its list is done: the rounds it gave itself end with it, and no timer of its own takes that end back; the person's rounds stay", async () => {
  for (const theirs of [false, true]) {
    const h = await boot();
    await listed(h);
    for (let i = 0; i < 2; i++) {
      h.core.work.waiters.arm({ reason: "look at the build", taskId: "t1", wakes: "task", at: new Date(h.clock.now() + 3 * MIN).toISOString() } as never);
      h.rest("t1");
      await h.go(4 * MIN);
      h.run("t1");
    }
    expect(h.core.work.loops.get("t1")).toMatchObject({ state: "on", by: "rounds", rhythmBy: "task" });
    if (theirs) h.core.work.loops.every("t1", 30, "user");
    for (const p of h.pieces.of("t1").pieces) h.pieces.say("t1", p.id, true);
    h.report("t1", "All of it is there.", "done");
    h.rest("t1");
    await h.go(10 * MIN);
    if (theirs) {
      expect(h.core.work.loops.get("t1")!.state).toBe("on");
      continue;
    }
    const n = h.sent.length;
    await h.go(3 * HOUR, 5 * MIN);
    expect([h.core.tasks.get("t1")!.attention, h.core.work.loops.get("t1")!.state, h.sent.length - n]).toEqual(["done", "ended", 0]);
  }
});

test("the one who does it names its things: they are the list once the work lasts, and at once from then on; it keeps its ids through a new name, and its word ticks nothing", async () => {
  const h = await boot({ read: (f) => (f.list.some((p) => !p.done) ? f.list.map((_, i) => ({ n: i + 1, done: "it works", see: [] })) : []) });
  h.open("t1");
  const name = (...things: string[]) => h.say("checkpoint", "t1", { text: "Looked at all of it.", things });
  name("Tabs", "Search", "Menu", "Sync", "Paper", "Ink");
  expect(h.pieces.isShown("t1")).toBe(false); // it may all be there in five minutes
  name("Tabs", "Search", "Menu", "Sync"); // the newest holds
  await h.go(LASTS_MS + MIN);
  name("Tabs", "Search", "Menu", "Sync"); // four are no list
  expect(h.pieces.of("t1").list).toBeUndefined();
  name("Tabs", "Search", "Menu", "Sync", "Print");
  expect(h.pieces.isShown("t1")).toBe(true);
  expect(h.pieces.of("t1").pieces.map((p) => [p.id, p.name, p.state])).toEqual([["p1", "Tabs", "open"], ["p2", "Search", "open"], ["p3", "Menu", "open"], ["p4", "Sync", "open"], ["p5", "Print", "open"]]);
  h.report("t1", "Tabs first");
  await h.go(READ_EVERY_MS + MIN);
  expect(h.pieces.of("t1").pieces.map((p) => p.done)).toEqual(Array(5).fill("it works")); // the reading after it says when each is done
  const events = () => h.core.log.read({ kinds: ["pieces"], limit: 100 }).length;
  const n = events();
  name("Tabs", "Search", "Menu", "Sync", "Print");
  expect(events()).toBe(n); // the same again says nothing
  h.pieces.begun("t1", "p2");
  name("Tabs", "Find in page", "Menu", "Sync", "Print");
  expect(h.piece("t1", "Find in page")).toMatchObject({ id: "p2", state: "doing" });
  h.pieces.say("t1", "p1", true);
  // Two become one, one is new, and one that is done isn't named any more: it stays done.
  name("Find in page", "Menu and tabs", "Sync", "Import");
  expect(h.pieces.of("t1").pieces.map((p) => [p.name, p.state])).toEqual([["Tabs", "closed"], ["Find in page", "doing"], ["Menu", "gone"], ["Sync", "open"], ["Print", "gone"], ["Menu and tabs", "open"], ["Import", "open"]]);
  name("Find in page", "Menu and tabs", "Sync", "Import", "Print"); // it thought again
  expect(h.piece("t1", "Print").state).toBe("open");
});

test("what the person said of a thing goes before the maker's word on it, and a list they put away stays away", async () => {
  const h = await boot({ read: (f) => [...(line(f, "keep the old shortcuts") ? [{ n: 2, note: "old shortcuts stay", state: "open" as const, see: [line(f, "keep the old shortcuts")] }] : []), ...(line(f, "no printing") ? [{ n: 5, state: "gone" as const, see: [line(f, "no printing")] }] : [])] });
  h.open("t1");
  await h.go(LASTS_MS);
  const name = (...things: string[]) => h.say("checkpoint", "t1", { text: "So it stands.", things });
  name("Tabs", "Search", "Menu", "Sync", "Print");
  person(h, "In Search keep the old shortcuts.");
  person(h, "And no printing.");
  await h.go(12 * MIN);
  name("Tabs", "Find", "Menu", "Sync", "Print");
  expect([h.pieces.of("t1").pieces[1]!.name, h.pieces.of("t1").pieces[4]!.state]).toEqual(["Search", "gone"]);
  name("Tabs", "Menu", "Sync", "Print");
  expect(h.piece("t1", "Search").state).toBe("open");
  h.pieces.setList("t1", false);
  name("Tabs", "Menu", "Sync", "Print", "Fonts", "Colours");
  expect(h.pieces.isShown("t1")).toBe(false);
});

test("a home updated with long work under way: nothing is read, shown or started until something happens to a work, and then only there", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-20T08:00:00Z"));
  stops.unshift(t.cleanup);
  const ids = ["t1", "t2", "t3", "t4", "t5", "t6"];
  const old = await boot({ dir: t.dir, clock, on: false });
  for (const id of ids) old.open(id);
  await old.go(2 * HOUR);
  for (const id of ids) {
    for (let i = 0; i < 30; i++) old.report(id, `step ${i} is in`);
    old.rest(id);
  }
  await old.go(3 * 24 * HOUR, HOUR);
  await old.core.stop();
  const h = await boot({ dir: t.dir, clock, read: (f) => (f.list.length ? [] : all()) });
  await h.go(24 * HOUR, 10 * MIN);
  expect([h.facts.length, h.sent.length, h.pieces.shown()]).toEqual([0, 0, []]);
  h.report("t2", "one more is in");
  h.rest("t2");
  await h.go(STOP_MS + MIN);
  expect([h.pieces.shown(), h.facts.length, h.sent.map((s) => s.taskId)]).toEqual([["t2"], 2, ["t2"]]);
  await h.go(10 * HOUR, 10 * MIN);
  expect(new Set(h.sent.map((s) => s.taskId))).toEqual(new Set(["t2"]));
});

test("a home that comes back to many works that stand starts them one after the other, not all at once", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-20T08:00:00Z"));
  stops.unshift(t.cleanup);
  const ids = ["t1", "t2", "t3", "t4"];
  const old = await boot({ dir: t.dir, clock });
  for (const id of ids) await listed(old, id), old.rest(id);
  await old.core.stop();
  clock.advance(3 * HOUR);
  const h = await boot({ dir: t.dir, clock });
  await h.go(MIN);
  expect(h.sent.length).toBe(1);
  await h.go(2 * MIN);
  expect(h.sent.length).toBe(2);
  await h.go(6 * MIN);
  expect(new Set(h.sent.map((s) => s.taskId))).toEqual(new Set(ids));
});

const OUT = "the prices from the supplier";
test("what is left waits for something from outside: its maker is told so once, then the person is asked for it, and what can go on goes first", async () => {
  const h = await boot({ read: (f) => (line(f, "need the prices") ? f.list.flatMap((p, i) => (p.done && i < 4 ? [{ n: i + 1, waits: true, note: OUT, see: [line(f, "need the prices")] }] : [])) : []) });
  await listed(h);
  h.report("t1", "I need the prices for the first four.");
  h.rest("t1");
  await h.go(STOP_MS + MIN);
  // Two are left that wait for nothing: one of these is named, not one that waits.
  expect(h.pieces.of("t1").pieces.filter((p) => p.waits).length).toBe(4);
  expect([h.sent.length, NAMES.slice(4).some((n) => h.sent[0]!.text.includes(`“${n}”`))]).toEqual([1, true]);
  h.run("t1");
  for (const p of h.pieces.of("t1").pieces.slice(4)) h.pieces.say("t1", p.id, true);
  h.rest("t1");
  await h.go(STOP_MS + 2 * MIN);
  expect([h.sent.length, h.sent[1]?.text.includes("Everything left waits for what"), h.cards().length]).toEqual([2, true, 0]);
  h.run("t1");
  await h.go(MIN);
  h.rest("t1");
  await h.go(STOP_MS + 2 * MIN);
  expect([h.sent.length, h.cards().length]).toEqual([2, 1]);
  expect(h.cards()[0]!.question).toContain(OUT);
  await h.go(6 * HOUR, 10 * MIN);
  expect([h.sent.length, h.cards().length]).toEqual([2, 1]); // asked once, and nobody is called for nothing
});

test("all of it made and reported done: it lies with the person and nobody starts it, whoever looked at it; with one thing left it is a stop", async () => {
  const h = await boot({ read: (f) => (line(f, "all six are there") ? NAMES.map((_, i) => ({ n: i + 1, state: "made" as const, see: [line(f, "all six are there")] })) : line(f, "the menu is wrong") ? [{ n: 3, state: "open" as const, see: [line(f, "the menu is wrong")] }] : []) });
  await listed(h);
  h.report("t1", "all six are there", "done");
  h.rest("t1");
  await h.go(24 * HOUR, 10 * MIN);
  expect([h.pieces.of("t1").pieces.every((p) => p.state === "made"), h.check.state("t1").rest, h.core.taskListOf?.("t1")?.rest]).toEqual([true, "given", "over"]);
  expect([h.sent.length, h.cards().length, h.core.tasks.get("t1")!.attention]).toEqual([0, 0, "done"]);
  expect(h.core.taskListOf!("t1")).toMatchObject({ given: true, alone: true, left: 6 });
  // The same after Ducter starts again.
  await h.core.stop();
  const again = await boot({ dir: h.dir, clock: h.clock });
  await again.go(HOUR, 10 * MIN);
  expect([again.check.state("t1").rest, again.sent.length]).toEqual(["given", 0]);
  // It is taken up again and ends without a word: that is a stop.
  again.pieces.give("t1", [{ name: "Print" }]);
  again.run("t1");
  again.report("t1", "all of it is there", "done");
  again.rest("t1");
  await again.go(STOP_MS + 2 * MIN);
  expect(again.sent.length).toBe(1);
  expect(again.sent[0]!.text).toContain("Print");
});

test("a trip of eight: the list is there once it stops with things left, a card and a wait hold it, the person's no takes one off, and at the end it is theirs", async () => {
  const things = ["Flights", "Hotel in Kyoto", "Hotel in Osaka", "Rail pass", "Museum tickets", "Dinner with Ana", "Travel insurance", "A plan for rain"];
  const h = await boot({
    read: (f) => {
      const no = line(f, "no insurance");
      const all = line(f, "everything is planned");
      return [...(no ? [{ n: 7, state: "gone" as const, see: [no] }] : []), ...(all ? things.flatMap((_, i) => (i === 6 ? [] : [{ n: i + 1, state: "made" as const, see: [all] }])) : [])];
    },
  });
  h.open("t1", "Ten days in Japan");
  h.say("checkpoint", "t1", { text: "Eight things to arrange.", things });
  expect(h.pieces.isShown("t1")).toBe(false);
  // It asks which flight: nobody starts it over that, however long the answer takes.
  h.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "The morning flight or the evening one?", reversible: true } } as never);
  h.core.tasks.setState("t1", "needs_you", "warm");
  expect([h.pieces.isShown("t1"), h.core.taskListOf!("t1")!.left]).toEqual([true, 8]);
  await h.go(10 * HOUR, 10 * MIN);
  expect([h.sent.length, h.core.taskListOf!("t1")!.rest]).toEqual([0, "asked"]);
  h.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "The morning one" } } as never);
  h.run("t1");
  person(h, "The morning one, and no insurance.");
  await h.go(12 * MIN);
  expect(h.core.taskListOf!("t1")!.left).toBe(7);
  // It ends a turn halfway and says nothing: that is what the check is for.
  h.rest("t1");
  await h.go(STOP_MS + 2 * MIN);
  expect(h.sent.length).toBe(1);
  h.run("t1");
  h.report("t1", "everything is planned", "done");
  h.rest("t1");
  await h.go(3 * 24 * HOUR, 30 * MIN);
  expect([h.sent.length, h.cards().length, h.check.state("t1").rest, h.core.tasks.get("t1")!.attention]).toEqual([1, 0, "given", "done"]);
  // The person comes back a few days later with one more wish.
  h.run("t1");
  person(h, "Add a day in Nara.");
  expect(h.check.state("t1").rest).toBe("working");
});

test("eight things that are done in one sitting never meet a list, a reading or a word of it", async () => {
  const h = await boot();
  h.open("t1");
  h.say("checkpoint", "t1", { text: "Eight things.", things: [...NAMES, "Print", "Fonts"] });
  await h.go(5 * MIN);
  h.report("t1", "all eight are there", "done");
  h.core.tasks.setState("t1", "done", "warm");
  await h.go(24 * HOUR, 30 * MIN);
  expect([h.facts.length, h.sent.length, h.core.log.read({ kinds: ["pieces"], limit: 5 }).length]).toEqual([0, 0, 0]);
});

test("its starts used up, it is asked about only after it has stood for an hour: news may start it before", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "going");
  for (let i = 0; i < 60 && h.sent.length < 12; i++) h.rest("t1"), await h.go(5 * MIN), h.run("t1"), await h.go(15 * MIN);
  expect(h.sent.length).toBe(12);
  h.rest("t1");
  await h.go(50 * MIN);
  expect(asks(h).map((c) => c.question)).toEqual([]);
  await h.go(15 * MIN);
  expect([asks(h).length, h.sent.length]).toEqual([1, 12]);
});

test("after a done report its maker is called once, about all that is open; what it says then holds, also over a restart; only what somebody else opens is called for again", async () => {
  const h = await boot();
  await listed(h);
  const set = (n: number, state: "open" | "made", more: object = {}, x = h) => x.say("pieces", "t1", { by: "read", changes: [{ id: `p${n}`, state, ...more }] }, "system");
  const done = async (x = h) => (x.report("t1", "all of it is there", "done"), x.rest("t1"), await x.go(STOP_MS + 2 * MIN));
  for (let n = 1; n <= 4; n++) set(n, "made");
  set(2, "open"); // made once, and opened again before its done report
  await h.go(MIN);
  await done();
  expect(h.sent.length).toBe(1);
  expect(["Shortcuts", "Tabs", "Search", "Sidebar"].map((n) => h.sent[0]!.text.includes(`“${n}”`))).toEqual([true, true, true, false]);
  h.run("t1");
  h.report("t1", "Tabs is optional, I left it out"); // no done report, and nothing begun
  set(6, "open", { heard: new Date(h.clock.now()).toISOString() }); // the reading puts that on the list as open
  h.rest("t1");
  await h.go(20 * HOUR, 20 * MIN);
  expect([h.sent.length, h.cards().length, h.check.state("t1").rest]).toEqual([1, 0, "given"]);
  h.run("t1");
  await done();
  await h.core.stop();
  const again = await boot({ dir: h.dir, clock: h.clock });
  await again.go(5 * HOUR, 20 * MIN);
  expect([again.sent.length, again.check.state("t1").rest]).toEqual([0, "given"]);
  again.open("r1");
  again.pass("t1", "r1");
  again.core.tasks.setState("r1", "done", "warm");
  set(3, "open", { looked: ["r1"] }, again); // another task found it broken
  await again.go(STOP_MS + 2 * MIN);
  const to = again.sent.filter((x) => x.taskId === "t1");
  expect([to.length, to[0]?.text.includes(NAMES[2]!), to[0]?.text.includes("Tabs")]).toEqual([1, true, false]);
});

/** Five of six made and a done report; called once about the sixth, it is over with that one not done. */
async function partly(h: Awaited<ReturnType<typeof boot>>) {
  await listed(h);
  for (let n = 1; n <= 5; n++) h.say("pieces", "t1", { by: "read", changes: [{ id: `p${n}`, state: "made" }] }, "system");
  h.report("t1", "all of it is there", "done");
  h.rest("t1");
  await h.go(STOP_MS + 2 * MIN);
  expect(h.core.taskListOf!("t1")).toMatchObject({ made: 5, left: 6, given: true, rest: "over" });
}

test("their one yes takes all that was made, only when all of it was, and nothing starts after it", async () => {
  const h = await boot();
  await partly(h);
  const act = () => h.pieces.allGood("t1");
  expect([act(), h.piece("t1", "Tabs").state]).toEqual([false, "open"]); // one nobody made is never taken away by it
  h.say("pieces", "t1", { by: "read", changes: [{ id: "p6", state: "made" }] }, "system");
  expect(act()).toBe(true);
  expect(h.pieces.of("t1").pieces.map((p) => p.state)).toEqual(Array(6).fill("closed"));
  await h.go(HOUR);
  expect(h.core.tasks.get("t1")!.attention).toBe("done");
  expect(h.core.taskListOf!("t1")).toMatchObject({ made: 6, done: 6, left: 0, rest: "over" }); // still there to look at
  expect([h.sent.length, act()]).toEqual([1, false]);
});

test("words like \"all fine\" accept what was made: one nobody made stays not done, whatever the reading says of it", async () => {
  const h = await boot({ read: (f) => ((n) => (n ? f.list.map((_, i) => ({ n: i + 1, state: "checked" as const, see: [n] })) : []))(line(f, "all fine")) });
  await partly(h);
  h.run("t1");
  person(h, "all fine");
  h.rest("t1");
  await h.go(3 * HOUR, 10 * MIN);
  expect(h.pieces.of("t1").pieces.map((p) => p.state)).toEqual([...Array(5).fill("closed"), "open"]);
  expect([h.sent.length, h.cards().length, h.core.tasks.get("t1")!.attention]).toEqual([1, 0, "done"]);
  expect(h.core.taskListOf!("t1")).toMatchObject({ made: 5, left: 1, given: true });
});

test("\"do the rest\" starts it again at once for exactly what was not done, days later too; said done again, it is over again", async () => {
  const h = await boot();
  await partly(h);
  await h.go(5 * 24 * HOUR, HOUR);
  expect([h.sent.length, h.cards().length, h.core.tasks.get("t1")!.attention]).toEqual([1, 0, "done"]); // nothing nags
  expect([h.check.rest("t1"), h.check.rest("t1")]).toEqual([true, false]); // tapped twice: once
  await h.go(MIN);
  expect([h.sent.length, h.sent[1]!.text.includes("“Tabs”"), NAMES.filter((n) => n !== "Tabs" && h.sent[1]!.text.includes(`“${n}”`))]).toEqual([2, true, []]);
  expect(h.core.tasks.get("t1")!.attention).not.toBe("done");
  h.run("t1");
  h.report("t1", "Tabs can't be done here", "done");
  h.rest("t1");
  await h.go(2 * 24 * HOUR, HOUR);
  expect([h.sent.length, h.cards().length, h.core.tasks.get("t1")!.attention, h.check.state("t1").rest]).toEqual([2, 0, "done", "given"]);
  // Nobody hears it: it is their word, so it is told again as any work is.
  expect(h.check.rest("t1")).toBe(true);
  await h.go(12 * MIN);
  expect(h.sent.length).toBeGreaterThan(3);
});

test("work that stood for more than a day is started by no clock and no start of the home, and asks nothing; a word or news is what starts it", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-20T08:00:00Z"));
  stops.unshift(t.cleanup);
  const old = await boot({ dir: t.dir, clock });
  for (const id of ["t1", "t2", "t3"]) await listed(old, id), old.rest(id);
  await old.core.stop();
  clock.advance(10 * 24 * HOUR);
  const h = await boot({ dir: t.dir, clock });
  h.online = false; // and its computer comes after the home
  await h.go(10 * MIN);
  h.online = true;
  await h.go(3 * 24 * HOUR, 30 * MIN);
  expect([h.sent.length, h.cards().length, h.check.state("t1").rest, h.core.taskListOf!("t1")!.rest]).toEqual([0, 0, "held", "held"]);
  h.report("t2", "the file came");
  await h.go(STOP_MS + 2 * MIN);
  h.run("t3");
  person(h, "go on", "t3");
  h.rest("t3");
  await h.go(STOP_MS + 4 * MIN);
  expect(new Set(h.sent.map((x) => x.taskId))).toEqual(new Set(["t2", "t3"]));
});

test("research with several questions: answers are its things, what it couldn't find is said in its done report, and that is the end of it", async () => {
  const questions = ["Which one is cheapest", "Who runs it today", "What moving over costs", "What breaks without it", "How long support lasts", "What others chose"];
  const h = await boot({ read: (f) => {
    if (!f.list.length) return questions.map((name) => ({ name, done: "an answer with its source", state: "open" as const, see: [1] }));
    return f.lines.flatMap((l, i) => ((m) => (m ? [{ n: Number(m[1]), state: "made" as const, see: [i + 1] }] : []))(/answered (\d)/.exec(l.text)));
  } });
  h.open("t1", "Which store to move to");
  await h.go(LASTS_MS + MIN);
  expect(h.core.taskListOf!("t1")).toMatchObject({ left: 6, rest: "working" });
  for (let n = 1; n <= 5; n++) h.report("t1", `answered ${n}`), await h.go(READ_EVERY_MS);
  h.report("t1", "All of it is in the note. How long support lasts and what others chose is as far as anybody has written.", "done");
  h.rest("t1");
  await h.go(STOP_MS + 2 * MIN);
  expect([h.sent.length, h.sent[0]?.text.includes("What others chose")]).toEqual([1, true]);
  h.run("t1");
  h.report("t1", "Nobody has written what others chose. That is all there is to find.", "done");
  h.rest("t1");
  await h.go(5 * 24 * HOUR, HOUR);
  expect([h.sent.length, h.cards().length, h.core.tasks.get("t1")!.attention]).toEqual([1, 0, "done"]);
  expect(h.core.taskListOf!("t1")).toMatchObject({ made: 5, left: 6, given: true });
});

test("an errand never gets a list, however long it waits at the checkout for the person", async () => {
  const h = await boot();
  h.open("t1", "Order the filter for the coffee machine");
  h.report("t1", "Found it, it is in the basket.");
  await h.go(6 * MIN);
  h.core.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Pay 24 euros?", reversible: false } } as never);
  h.core.tasks.setState("t1", "needs_you", "warm");
  await h.go(26 * HOUR, 30 * MIN);
  h.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "go" } } as never);
  h.run("t1");
  await h.go(4 * MIN);
  h.report("t1", "Paid. It comes on Friday.", "done");
  h.core.tasks.setState("t1", "done", "warm");
  await h.go(24 * HOUR, 30 * MIN);
  expect(h.sent.map((x) => x.text.startsWith("User says Go"))).toEqual([true]); // their own Go, and nothing after it
  expect([h.facts.length, h.core.taskListOf!("t1"), h.core.log.read({ kinds: ["pieces", "piece_check"], limit: 5 }).length]).toEqual([0, undefined, 0]);
});
