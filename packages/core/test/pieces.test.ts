// Work with a list (one-work.md §13): what a reading may and may not write down, how the work stands and where it ends.
// What starts it is in pieces-start.test.ts.
import { afterEach, expect, test } from "bun:test";
import { listSaid, type Bodies } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { STOP_MS } from "../src/piece-check.ts";
import { parsePieces, type PieceRead, type PiecesFacts } from "../src/pieces-ask.ts";
import { LASTS_MS, READ_EVERY_MS, ROOM } from "../src/pieces.ts";
import { tempDir, tick } from "./helpers.ts";
import { all, att, boot, flush, HOUR, line, listed, MIN, NAMES, partner, person, stops, tickAll, type H, type Read } from "./pieces-boot.ts";

afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
const good = (name: string, see: number[]): PieceRead => ({ n: NAMES.indexOf(name) + 1, state: "checked", see });

test("off: no record, no reading, nothing sent, and what wakes a task is as it was", async () => {
  const h = await boot({ on: false, next: () => ({ steps: [] }) });
  h.open("t1");
  h.report("t1", "still going");
  await h.go(LASTS_MS + 20 * MIN);
  h.rest("t1");
  await h.go(20 * MIN);
  expect([h.core.pieces, h.core.pieceCheck, h.facts.length]).toEqual([undefined, undefined, 0]);
  // Nothing about a list: only the one ask any rest with nothing left gets (D1286).
  expect(h.sent.length).toBe(1);
  expect(h.core.log.read({ kinds: ["next_step"], limit: 20 }).map((e) => (e.body as Bodies["next_step"]).said).filter(Boolean)).toEqual(["rest"]);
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

test("work whose reading found no list is read again when as much came as was there, or thirty lines, not at each report", async () => {
  const h = await boot();
  h.open("t1");
  h.report("t1", "begun");
  await h.go(LASTS_MS + MIN);
  const first = h.facts.length;
  const until = async (max: number) => {
    const had = h.facts.length;
    for (let n = 1; n <= max; n++) {
      h.report("t1", `step ${n}`);
      await h.go(READ_EVERY_MS, 5 * MIN);
      if (h.facts.length > had) return n;
    }
    return Infinity;
  };
  const gaps = [await until(80), await until(80), await until(80), await until(80), await until(80), await until(80)];
  expect(first).toBe(1);
  expect(gaps).toEqual([2, 4, 8, 16, 30, 30]);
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
  h.read = (f) => [good("Search", [f.lines.findIndex((l) => l.text.includes("Search")) + 1])];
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
  h.read = (f) => [good("Search", [f.lines.length])];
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

test("between two reports a session says which thing it went on to; a name that isn't there is refused", async () => {
  const h = await boot();
  await listed(h);
  expect(h.core.onThing!("t1", "Pictures")).toBe(true);
  expect([h.pieces.of("t1").on["t1"]?.id, h.piece("t1", "Pictures").state]).toEqual(["p4", "doing"]);
  expect(h.core.onThing!("t1", "Printing")).toBe(false);
  const off = await boot({ on: false });
  expect(off.core.onThing).toBeUndefined(); // and the tool's words are as they were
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

test("while its maker hasn't said done, a merge or a session that failed isn't the end of work with things left; a done report is, as for any task", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "the first is in");
  await flush();
  for (const state of ["done", "failed"] as const) {
    h.core.tasks.setState("t1", state, "hot", "one thing of it");
    expect(att(h)).toBe("working");
  }
  h.rest("t1");
  h.core.tasks.setState("t1", "failed", "parked", "its session ended");
  expect(att(h)).toBe("blocked");
  h.report("t1", "all of it is there", "done");
  await flush();
  h.core.tasks.setState("t1", "done", "warm");
  expect(att(h)).toBe("done");
  expect(h.core.taskListOf!("t1")).toMatchObject({ left: 6, given: true, rest: "over" });
});

test("a goal and rounds go on as for any task: a list neither ends nor holds them", async () => {
  const h = await boot();
  await listed(h);
  h.core.work.loops.startFile("t1", { everyMs: 30 * MIN });
  expect([h.core.work.loops.end("t1", "condition"), h.core.work.loops.get("t1")?.state]).toEqual([true, "ended"]);
  await listed(h, "t2");
  h.core.work.untils.start({ taskId: "t2", condition: "it is as fast as the old one" });
  h.rest("t2");
  await h.go(HOUR);
  expect([h.nexts.length, h.sent.some((x) => x.text.includes("isn't finished"))]).toEqual([0, false]); // the goal opens its turns, nobody else
});

test("the person ends it with things left: it is put down, not done", async () => {
  const h = await boot();
  await listed(h);
  h.report("t1", "the first is in");
  await flush();
  h.rest("t1");
  await h.core.endTask("t1");
  expect(att(h)).toBe("dropped");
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

test("an answer's shape: numbers that aren't there name nothing, prose is no answer", () => {
  const f = { list: [{ name: "a", done: "", state: "open" as const }], lines: [{ who: "maker" as const, text: "x" }] };
  expect(parsePieces('Sure: {"things":[{"n":9,"state":"made","see":[1]},{"n":1,"state":"built","see":[1,7]},{"name":"b","see":[1],}]}', f)).toEqual({ things: [{ n: 1, see: [1] }, { name: "b", see: [1] }] });
  const g = parsePieces('{"go":{"on":false,"until":"Tue 2026-12-29T14:00+08:00","see":1},"things":[{"n":1,"now":true,"pr":"#7","see":[1]}]}', f);
  expect(g).toEqual({ go: { on: false, until: "2026-12-29T06:00:00.000Z", see: 1 }, things: [{ n: 1, see: [1], now: true, pr: "#7" }] });
  expect(() => parsePieces("I can't", f)).toThrow();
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
  expect([got[0], got.at(-1)]).toEqual(["waiting", "stopped"]);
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
  expect(h.pieces.isShown("t2")).toBe(false);
});

test("two that hand things to each other: the elder is the work, and the younger never gets a list beside it", async () => {
  const h = await boot({ read: (f) => (f.list.length ? [] : all()) });
  h.open("t1");
  h.open("r1");
  h.pass("t1", "r1");
  await h.go(LASTS_MS + READ_EVERY_MS);
  expect([h.pieces.isShown("t1"), h.pieces.isShown("r1"), h.pieces.under("r1")?.taskId]).toEqual([true, false, "t1"]);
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

test("everything is ticked and they want one more thing: not over before that was read, and over work has it on its list when they speak", async () => {
  const h: H = await boot();
  await listed(h);
  h.read = (f) => (line(f, "dark mode") ? [{ name: "Dark mode", state: "open", see: [line(f, "dark mode")] }] : line(f, "print") ? [{ name: "Printing", state: "open", see: [line(f, "print")] }] : []);
  h.report("t1", "something");
  await h.go(MIN);
  tickAll(h);
  person(h, "Good. Also add dark mode");
  h.rest("t1");
  await h.go(9 * MIN);
  expect([att(h) === "done", h.piece("t1", "Dark mode").state]).toEqual([false, "open"]);
  h.run("t1");
  h.pieces.say("t1", "p7", true);
  h.report("t1", "dark mode too", "done");
  h.rest("t1");
  await h.go(20 * MIN);
  expect(att(h)).toBe("done");
  h.run("t1");
  partner(h, "They also want to print");
  h.rest("t1");
  await h.go(20 * MIN);
  expect([att(h) === "done", h.piece("t1", "Printing").state]).toEqual([false, "open"]);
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
  expect([h.check.state("t1"), h.pieces.of("t1").pieces.length, h.core.taskListOf!("t1")!.left]).toEqual(["given", 7, 1]);
});

test("a reviewer's finding not read yet and the last tick by the person: not over; one after the end stands on the list as not done", async () => {
  const h = await boot();
  await listed(h);
  h.open("r1");
  h.pass("t1", "r1");
  h.read = (f) => f.lines.flatMap((l, i): PieceRead[] => (l.text.includes("loses notes") ? [{ n: 2, state: "failed", note: "loses notes", see: [i + 1] }] : l.text.includes("hangs") ? [{ n: 3, state: "doing", note: "hangs", see: [i + 1] }] : []));
  h.report("t1", "Search is there");
  await h.go(MIN);
  tickAll(h);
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
  expect([h.piece("t1", "Settings").state, h.core.taskListOf!("t1")!.left]).toEqual(["doing", 1]);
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
  h.run("t1");
  h.core.onThing!("t1", "Sidebar");
  expect([now(), h.core.taskListOf("t1")!.rest]).toEqual([[["Sidebar", false]], "working"]);
  h.pieces.say("t1", "p1", true); // no older thing is put in its place
  expect(now()).toEqual([]);
  h.core.onThing!("t1", "Settings");
  await h.go(MIN);
  h.rest("t1");
  h.run("t1"); // a new turn: what the last one was on says nothing about it
  expect(now()).toEqual([]);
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

test("a home updated with long work under way: nothing is read, shown or started until something happens to a work, and then only there", async () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-20T08:00:00Z"));
  stops.unshift(t.cleanup);
  const ids = ["t1", "t2", "t3", "t4", "t5", "t6"];
  const old = await boot({ dir: t.dir, clock, on: false, next: () => ({ steps: [] }) });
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
  await h.go(STOP_MS + 2 * MIN);
  expect([h.pieces.shown(), h.facts.length]).toEqual([["t2"], 2]);
  await h.go(10 * HOUR, 10 * MIN);
  expect(h.sent.every((s) => s.taskId === "t2")).toBe(true);
});

test("eight things that are done in one sitting never meet a list, a reading or a word of it", async () => {
  const h = await boot();
  h.open("t1");
  h.say("checkpoint", "t1", { text: `Eight things: ${NAMES.join(", ")}, Print, Fonts.` });
  await h.go(5 * MIN);
  h.report("t1", "all eight are there", "done");
  h.core.tasks.setState("t1", "done", "warm");
  await h.go(24 * HOUR, 30 * MIN);
  expect([h.facts.length, h.sent.length, h.core.log.read({ kinds: ["pieces"], limit: 5 }).length]).toEqual([0, 0, 0]);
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
  expect(h.sent.length).toBe(1);
  expect(h.core.taskListOf!("t1")).toMatchObject({ made: 5, left: 1, given: true });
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
  expect([h.sent.length, h.cards().length]).toEqual([1, 0]);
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
  expect([h.facts.length, h.core.taskListOf!("t1"), h.core.log.read({ kinds: ["pieces"], limit: 5 }).length]).toEqual([0, undefined, 0]);
});

test("D1286: its pull requests merged and nothing new to say, a list with something open is not done", async () => {
  let merged = false;
  const exec = async (argv: string[]) => ({ exitCode: 0, stdout: JSON.stringify(/pulls\/\d+$/.test(argv[2] ?? "") ? { head: "aaa", ref: "fix", base: "main", state: merged ? "closed" : "open", merged, merge: "clean", draft: false } : /\/status$/.test(argv[2] ?? "") ? { state: "success", n: 0, failed: [], pending: [] } : []) });
  const h = await boot({ exec: exec as never, read: () => all(), next: () => ({ steps: [] }) });
  h.open("t1");
  h.say("checkpoint", "t1", { text: "opened the PR", owns: ["acme/app#42"] });
  h.report("t1", "begun");
  await h.go(LASTS_MS + MIN);
  h.report("t1", "going on");
  await h.go(READ_EVERY_MS);
  expect(h.pieces.of("t1").pieces.length).toBe(NAMES.length);
  h.report("t1", "Fixed; the pull request is ready.", "done");
  h.rest("t1");
  await h.core.work.owned.sweep();
  merged = true;
  h.clock.advance(MIN);
  await h.core.work.owned.sweep();
  for (let i = 0; i < 4; i++) {
    h.run("t1");
    h.report("t1", "Saw that it merged; nothing new here.");
    h.rest("t1");
    await h.go(12 * MIN);
  }
  expect(h.core.tasks.get("t1")!.prs![0]!.state).toBe("merged");
  expect(h.core.tasks.get("t1")!.attention).not.toBe("done");
});
