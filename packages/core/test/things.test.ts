// D1259 (design/tasks-page.md §4): which thing the person asked for each task belongs to, by record, and how
// each thing stands. Every home here is made up; the shapes are ones a real home had.
import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { TaskCard, ThingView } from "@ducter/protocol";
import type { SqliteLog } from "../src/log.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { openLog } from "../src/log.ts";
import { createThingLinks, thingsOf, type ThingLinks } from "../src/things.ts";
import { onHandTruth, truthOf } from "../src/truth.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const T0 = Date.parse("2026-12-20T09:00:00Z");
type Opened = { title?: string; persona?: string; checks?: [string, "review" | "test"]; replaces?: string; from?: string; forAuto?: string; device?: string };

/** What a home's Log is told, a minute apart. */
function writes(log: SqliteLog, clock: FakeClock) {
  const add = (stream: string, kind: string, body: object, o: { origin?: string; persona?: string } = {}) => (clock.advance(60_000), log.append({ stream, origin: (o.origin ?? "system") as never, kind: kind as never, body: body as never, ...(o.persona ? { persona: o.persona } : {}) }));
  const at = () => new Date(clock.now()).toISOString();
  const h = {
    open: (taskId: string, x: Opened = {}) => add(`task:${taskId}`, "task_open", { taskId, title: x.title ?? taskId, brief: "", project: "", place: x.device ? { kind: "folder", path: "/w", device: x.device } : { kind: "none" }, harness: "codex", ...(x.checks ? { checks: { task: x.checks[0], as: x.checks[1] } } : {}), ...(x.replaces ? { replaces: x.replaces } : {}), ...(x.from ? { from: x.from } : {}), ...(x.forAuto ? { forAuto: x.forAuto } : {}) }, { persona: x.persona }),
    /** A hand-off to an Auto's helper, by a task or by nobody's task. */
    give: (id: string, helper: string, from?: string) => (clock.advance(1000), add("channel", "handoff", { handoffId: id, key: id, from: from ? { task: from } : { name: "Lin" }, to: { helper, name: helper }, item: { kind: "text", ref: id }, said: "", state: "given", givenAt: at(), at: at() })),
    take: (id: string, taskId: string, more: object = {}) => {
      const was = log.read({ kinds: ["handoff"], fromSeq: 0, limit: 9999 }).findLast((e) => (e.body as { handoffId: string }).handoffId === id)!.body as object;
      add("channel", "handoff", { ...was, state: "taken", taskId, at: at(), ...more });
    },
    /** Given by a task, and a task of the Auto opened for it. */
    handed: (from: string | undefined, helper: string, taskId: string, x: Opened = {}) => (h.give(`ho_${taskId}`, helper, from), h.open(taskId, { forAuto: helper, ...x }), h.take(`ho_${taskId}`, taskId)),
    keep: (keepId: string, from: object, more: object = {}) => add(`keep:${keepId}`, "keep", { keepId, title: keepId, said: "", from, run: "one", wakes: [], life: "on", createdAt: at(), ...more }),
    round: (routineId: string, taskId: string) => (h.open(taskId, { title: `${routineId} 08:00` }), add(`routine:${routineId}`, "routine_run", { routineId, taskId, state: "started" })),
    own: (taskId: string, by: "user" | "partner" = "partner") => add(`task:${taskId}`, "task_owner", { taskId, owner: "person" }, { origin: by }),
    says: (taskId: string, text: string) => add(`task:${taskId}`, "task_event", { taskId, role: "user", from: "user", text }, { origin: "user" }),
  };
  return h;
}

function home() {
  const t = tempDir();
  const clock = new FakeClock(T0);
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default", clock });
  stops.push(t.cleanup, () => log.close());
  const h = writes(log, clock);
  h.keep("reviews", { kind: "helper", helperId: "rev" });
  h.keep("morning", { kind: "routine", routineId: "rt" });
  const live = createThingLinks({ log });
  /** What a home that was there all along says, and one that starts now: always the same. */
  const of = (taskId: string) => {
    const said = live.of(taskId);
    expect(createThingLinks({ log }).of(taskId)).toBe(said);
    return said;
  };
  return { ...h, log, clock, live, of };
}

describe("D1259: a task belongs to the work that caused it, by record", () => {
  test("a task nobody opened for another is a thing of its own", () => {
    const x = home();
    x.open("site");
    x.open("visa", { from: "site" }); // New task from this: a new ask
    expect([x.of("site"), x.of("visa"), x.of("never-heard-of")]).toEqual(["site", "visa", "never-heard-of"]);
  });

  test("a review of a review, and a test, are the first work's", () => {
    const x = home();
    x.open("site");
    x.open("r1", { checks: ["site", "review"] });
    x.open("r2", { checks: ["r1", "review"] });
    x.open("t1", { checks: ["site", "test"] });
    expect(["r1", "r2", "t1"].map(x.of)).toEqual(["site", "site", "site"]);
  });

  test("what an Auto took from a thing of the person's stays with that thing; from its own round, with the Auto", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.handed("a1", "rev", "a2");
    x.round("rt", "m1");
    x.handed("m1", "rev", "a3");
    x.handed(undefined, "rev", "a4");
    x.open("a5", { forAuto: "rev" });
    expect(["a1", "a2", "m1", "a3", "a4", "a5"].map(x.of)).toEqual(["site", "site", "auto:morning", "auto:morning", "auto:reviews", "auto:reviews"]);
  });

  test("the work it checks comes before who handed it over, and that before what it opens again", () => {
    const x = home();
    for (const id of ["a", "b", "c"]) x.open(id);
    x.handed("b", "rev", "r", { checks: ["a", "review"], replaces: "c" });
    x.handed("b", "rev", "s", { replaces: "c" });
    x.open("u", { replaces: "c" });
    expect([x.of("r"), x.of("s"), x.of("u")]).toEqual(["a", "b", "c"]);
    expect(x.live.mainOf("c")).toBe("u"); // s went another way
  });

  test("opened again and again is one thing, done by the last", () => {
    const x = home();
    x.open("v1");
    x.open("v2", { replaces: "v1" });
    x.open("v3", { replaces: "v2" });
    expect([x.of("v3"), x.live.mainOf("v1")]).toEqual(["v1", "v3"]);
  });

  test("a task that was there before the hand-off wasn't opened for it", () => {
    const x = home();
    x.open("site");
    x.open("a1", { forAuto: "rev" });
    x.give("ho", "rev", "site");
    x.take("ho", "a1");
    expect(x.of("a1")).toBe("auto:reviews");
  });

  test("hand-offs of two things in one task: neither's; of one thing by two of its tasks: that thing's", () => {
    const x = home();
    for (const id of ["a", "b"]) x.open(id);
    x.open("a-r", { checks: ["a", "review"] });
    x.give("h1", "rev", "a"), x.give("h2", "rev", "b"), x.give("h3", "rev", "a"), x.give("h4", "rev", "a-r");
    x.open("two", { forAuto: "rev" }), x.take("h1", "two"), x.take("h2", "two");
    x.open("one", { forAuto: "rev" }), x.take("h3", "one"), x.take("h4", "one");
    expect([x.of("two"), x.of("one")]).toEqual(["auto:reviews", "a"]);
  });

  test("a hand-off that goes on with another task keeps the first one's link; one covered by the person's own has none", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.open("a2", { forAuto: "rev" });
    x.take("ho_a1", "a2");
    expect([x.of("a1"), x.of("a2")]).toEqual(["site", "site"]);
    x.take("ho_a1", "a2", { settledBy: "covered" });
    expect(x.of("a2")).toBe("auto:reviews");
  });

  test("tasks that lead to each other are one thing, the first opened's, whichever is asked", () => {
    const x = home();
    x.open("a", { checks: ["c", "review"] });
    x.open("b", { checks: ["a", "review"] });
    x.open("c", { checks: ["b", "review"] });
    x.open("d", { checks: ["c", "test"] });
    expect(["a", "b", "c", "d"].map(x.of)).toEqual(["a", "a", "a", "a"]);
  });

  test("givers that lead back to each other come to an end", () => {
    const x = home();
    for (const id of ["p", "q"]) x.open(id);
    for (const id of ["h1", "h2"]) x.give(id, "rev", "y"), x.give(`${id}p`, "rev", "p");
    x.open("x", { forAuto: "rev" }), x.take("h1", "x"), x.take("h1p", "x");
    x.give("h3", "rev", "x"), x.give("h4", "rev", "q");
    x.open("y", { forAuto: "rev" }), x.take("h3", "y"), x.take("h4", "y");
    expect([x.of("x"), x.of("y")]).toEqual(["auto:reviews", "auto:reviews"]);
  });

  test("a parent that isn't in the Log, itself, or another partner's is none", () => {
    const x = home();
    x.open("lost", { checks: ["gone", "review"] });
    x.open("self", { checks: ["self", "review"] });
    x.open("hers", { persona: "p2" });
    x.open("mine", { checks: ["hers", "review"] });
    x.handed("hers", "rev", "a1");
    expect(["lost", "self", "mine", "a1"].map(x.of)).toEqual(["lost", "self", "mine", "auto:reviews"]);
  });

  test("a link that came later, or a parent that did, counts from then on", () => {
    const x = home();
    x.open("r", { checks: ["site", "review"] });
    expect(x.of("r")).toBe("r");
    x.open("site");
    expect(x.of("r")).toBe("site");
  });

  test("moved to another computer, given to another agent or called something else: the same thing", () => {
    const x = home();
    x.open("site");
    x.open("r", { checks: ["site", "review"] });
    x.open("r", { title: "Look at it again", device: "studio" });
    x.open("r", { checks: ["elsewhere", "review"], device: "studio" });
    expect(x.of("r")).toBe("site");
  });

  test("age is no matter", () => {
    const x = home();
    x.open("site");
    x.clock.advance(40 * 86_400_000);
    x.handed("site", "rev", "late");
    expect(x.of("late")).toBe("site");
  });
});

describe("D1259: an owned task", () => {
  const owned = () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.own("a1");
    return x;
  };
  test("only told to go on stays where it is", () => {
    const x = owned();
    x.says("a1", "接着做");
    x.says("a1", " Continue ");
    expect(x.of("a1")).toBe("site");
  });
  test("the person wrote to is its own thing, with what comes of it", () => {
    const x = owned();
    x.handed("a1", "rev", "a2");
    expect(x.of("a2")).toBe("site");
    x.says("a1", "And do the same for the shop, please.");
    expect([x.of("a1"), x.of("a2")]).toEqual(["a1", "a1"]);
  });
  test("written to before the mark counts too", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.says("a1", "Do the shop too.");
    expect(x.of("a1")).toBe("site");
    x.own("a1", "user");
    expect(x.of("a1")).toBe("a1");
  });
  test("given another title since is another piece of work", () => {
    const x = owned();
    x.open("a1", { title: "a1" }); // logged again, as a move does
    expect(x.of("a1")).toBe("site");
    x.open("a1", { title: "Review the site, and sort out the shop's builds" });
    expect(x.of("a1")).toBe("a1");
  });
  test("a retitle before it was theirs says nothing", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.open("a1", { title: "Review the site's header" });
    x.own("a1");
    expect(x.of("a1")).toBe("site");
  });
  test("a round they wrote to is still its Auto's round; one that became other work isn't", () => {
    const x = home();
    x.round("rt", "m1");
    x.own("m1", "user");
    x.says("m1", "Leave that one, I'm on it.");
    expect(x.of("m1")).toBe("auto:morning");
    x.open("m1", { title: "Fix the three oldest ones first" });
    expect(x.of("m1")).toBe("m1");
  });
});

describe("D1259: Autos", () => {
  test("a routine or a helper with no Keep is no Auto; one unmade never was; the live one answers for one made again", () => {
    const x = home();
    x.round("other", "o1");
    x.handed(undefined, "nobody", "n1");
    expect([x.of("o1"), x.of("n1")]).toEqual(["o1", "n1"]);
    x.keep("k1", { kind: "routine", routineId: "other" }, { life: "on" });
    expect(x.of("o1")).toBe("auto:k1");
    x.keep("k2", { kind: "routine", routineId: "other" }, { life: "on" });
    x.keep("k1", { kind: "routine", routineId: "other" }, { life: "stopped" });
    expect(x.of("o1")).toBe("auto:k2");
    x.keep("k2", { kind: "routine", routineId: "other" }, { unmade: new Date().toISOString() });
    expect(x.of("o1")).toBe("auto:k1");
  });
  test("a standing task is its Auto; one that follows one thing until it is done is the person's thing", () => {
    const x = home();
    x.open("watch");
    x.keep("k3", { kind: "loop", taskId: "watch" }, { wakes: [{ kind: "at", at: "09:00" }] });
    x.open("pr");
    x.keep("k4", { kind: "loop", taskId: "pr" }, { end: { said: "until", sentence: "until it is merged" } });
    x.handed("watch", "rev", "a1");
    expect([x.of("watch"), x.of("a1"), x.of("pr")]).toEqual(["auto:k3", "auto:k3", "pr"]);
    expect([x.live.auto("k4"), x.live.followed("k4")]).toEqual([undefined, "pr"]);
  });
});

// ---------- how a thing stands ----------

type C = Partial<TaskCard> & { taskId: string };
const NOW = T0 + 5 * 3_600_000;
const DAY = "2026-12-20";
const card = (c: C): TaskCard => ({ persona: "default", title: c.taskId, project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: new Date(T0).toISOString(), updatedAt: new Date(NOW - 60_000).toISOString(), ...c }) as TaskCard;
const DONE = { attention: "done", residency: "parked" } as const;
const ASKS = { attention: "needs_you", residency: "parked", waitsFor: "Which of the two headers should it be?" } as const;
const WAITS = { attention: "blocked", residency: "parked", rounds: { nextAt: new Date(NOW + 3_600_000).toISOString() } } as unknown as Partial<TaskCard>;
const FAILED = { attention: "failed", residency: "parked" } as const;
const PR = (failed: string[], more: object = {}) => [{ pr: "lin/shop#12", url: "", state: "open", at: "", standing: { at: "", checks: { total: 3, passed: 3 - failed.length, failed, pending: [] } }, ...more }] as unknown as TaskCard["prs"];

function stand(cards: C[], links: Record<string, string> = {}, o: Partial<ThingLinks> & { keeps?: object[]; asks?: object[]; away?: Record<string, object> } = {}) {
  const full = cards.map(card);
  const truth = onHandTruth({ now: NOW, day: DAY, tasks: full, ...(o.keeps ? { keeps: o.keeps as never } : {}), ...(o.asks ? { asks: o.asks as never } : {}) });
  const l = { of: (id: string) => links[id] ?? id, mainOf: (id: string) => (id.startsWith("auto:") ? undefined : id), openedAt: (id: string) => full.find((c) => c.taskId === id)?.openedAt, auto: (id: string) => (id.startsWith("k") ? { title: `Auto ${id}` } : undefined), followed: () => undefined, ...o };
  return thingsOf({ links: l, tasks: full.map((c) => ({ ...c, truth: truthOf({ now: NOW, card: c }) })), truth, day: DAY, card: (id) => o.away?.[id] as never });
}
const only = (t: { list: ThingView[] }) => (expect(t.list).toHaveLength(1), t.list[0]!);
const UNDER = { r: "site", t: "site", a: "site" };

describe("D1259: how a thing stands", () => {
  test("a question of any part is the thing's, with its card; the first to ask first, all of them there", () => {
    const got = stand([{ taskId: "site" }, { taskId: "r", ...ASKS, pendingDecisionId: "d1", updatedAt: new Date(NOW - 120_000).toISOString() }, { taskId: "t", ...ASKS, updatedAt: new Date(NOW - 500_000).toISOString() }], UNDER);
    expect(only(got)).toMatchObject({ id: "site", main: "site", state: "needs_you", asks: [{ taskId: "t" }, { taskId: "r", decisionId: "d1" }], now: ["site"] });
    expect(got.counts).toEqual({ needs_you: 1, working: 0, waiting: 0, failed: 0, done_today: 0 });
  });

  test("done with a check open is not done", () => {
    const role = { as: "review" as const, of: "site" };
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...WAITS, role }], UNDER))).toMatchObject({ state: "waiting", workDone: true, checking: true });
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", role }], UNDER))).toMatchObject({ state: "working", workDone: true, checking: true, now: ["r"] });
    // Handed on, or only read as a review: open, and nobody said it checks.
    for (const c of [{ taskId: "r", ...WAITS }, { taskId: "r", ...WAITS, role: { ...role, read: true as const } }]) {
      const v = only(stand([{ taskId: "site", ...DONE }, c], UNDER));
      expect([v.state, v.workDone, v.checking]).toEqual(["waiting", true, undefined]);
    }
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...DONE, role }], UNDER))).toMatchObject({ state: "done", doneToday: true });
  });

  test("work finished long ago is off the board, and its open check still wears its name", () => {
    const v = only(stand([{ taskId: "r", ...WAITS, name: "site", role: { as: "review", of: "site" } }], UNDER, { away: { site: { persona: "default", title: "Redo the site's first page", name: "First page", attention: "done" } } }));
    expect(v).toMatchObject({ id: "site", main: "site", name: "First page", tasks: ["r"], state: "waiting", workDone: true });
    const put = only(stand([{ taskId: "r", ...WAITS }], UNDER, { away: { site: { persona: "default", title: "x", attention: "dropped" } } }));
    expect(put.workDone).toBeUndefined();
  });

  test("a thing never wears a name that is another work's", () => {
    const names = stand([{ taskId: "x", title: "Compare it with the old page", name: "First page", role: { as: "review", of: "y", read: true } }, { taskId: "z", title: "Long title", name: "Short" }]).list.map((v) => v.name).sort();
    expect(names).toEqual(["Compare it with the old page", "Short"]);
  });

  test("failed: the work's own, or the last try of a check; never one that was tried again", () => {
    const role = { as: "review" as const, of: "site" };
    const late = { openedAt: new Date(T0 + 60_000).toISOString() };
    expect(only(stand([{ taskId: "site", ...FAILED }, { taskId: "r", ...WAITS, role }], UNDER)).state).toBe("failed");
    expect(only(stand([{ taskId: "site", ...FAILED }, { taskId: "a", ...late }], UNDER)).state).toBe("working");
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...FAILED, role }], UNDER)).state).toBe("failed");
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...FAILED, role }, { taskId: "t", ...DONE, ...late, role }], UNDER)).state).toBe("done");
  });

  test("left stopped by the person is neither open nor done, and a check they left holds nothing", () => {
    const left = { attention: "blocked", residency: "parked", left: true } as const;
    const got = stand([{ taskId: "site", ...left }]);
    expect([only(got).state, only(got).left, got.counts.waiting]).toEqual(["stopped", true, 0]);
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...left }], UNDER)).state).toBe("done");
  });

  test("a failed check is being fixed only with a task at work on that pull request", () => {
    const failing = (cards: C[]) => only(stand(cards, UNDER)).failing;
    const none = [{ pr: "lin/shop#12", failed: ["e2e", "lint"] }];
    const prs = PR(["e2e", "lint"]);
    expect(failing([{ taskId: "site", prs }])).toEqual([{ ...none[0]!, on: "site" }]);
    expect(failing([{ taskId: "site", ...DONE, prs }])).toEqual(none);
    expect(failing([{ taskId: "site", ...DONE, prs }, { taskId: "a", prs }])).toEqual([{ ...none[0]!, on: "a" }]);
    // At work, on something else, or only looking at it.
    expect(failing([{ taskId: "site", ...DONE, prs }, { taskId: "a" }])).toEqual(none);
    expect(failing([{ taskId: "site", ...DONE, prs }, { taskId: "r", prs, role: { as: "review", of: "site" } }])).toEqual(none);
    expect(failing([{ taskId: "site", residency: "warm", prs }])).toEqual(none);
    for (const over of [PR([]), PR(["e2e"], { state: "merged" }), PR(["e2e"], { letGo: { why: "duplicate" } })]) expect(failing([{ taskId: "site", prs: over }])).toBeUndefined();
  });

  test("an Auto is one card while something of it is open or asks, and none at rest", () => {
    const of = { m1: "auto:k1", m2: "auto:k1", m3: "auto:k2" };
    const got = stand([{ taskId: "m1", ...WAITS }, { taskId: "m2" }, { taskId: "m3", ...DONE }], of);
    expect(only(got)).toMatchObject({ id: "auto:k1", auto: "k1", name: "Auto k1", tasks: ["m1", "m2"], state: "working" });
    expect(only(got).main).toBeUndefined();
    const asks = stand([], {}, { asks: [{ persona: "default", decisionId: "d9", question: "Shall it go on?", at: new Date(NOW).toISOString(), keepId: "k3" }] });
    expect(only(asks)).toMatchObject({ id: "auto:k3", tasks: [], state: "needs_you", asks: [{ decisionId: "d9" }] });
    expect(asks.counts.needs_you).toBe(1);
  });

  test("what a Keep that follows one thing asks is that thing's; the partner's own question is one by itself", () => {
    const got = stand([{ taskId: "site" }], {}, { auto: () => undefined, followed: () => "site", asks: [{ persona: "default", decisionId: "d1", question: "Shall it go on?", at: "", keepId: "f" }, { persona: "default", decisionId: "d2", question: "Tea or coffee?", at: "" }] });
    expect(only(got)).toMatchObject({ state: "needs_you", asks: [{ decisionId: "d1" }] });
    expect(got.counts.needs_you).toBe(2);
  });

  test("the numbers count cards, newest asked for first; what is pinned only, put down or brought in is none", () => {
    const at = (m: number) => ({ openedAt: new Date(T0 + m * 60_000).toISOString() });
    const got = stand([{ taskId: "site" }, { taskId: "r", ...at(9) }, { taskId: "t", ...WAITS, ...at(10) }, { taskId: "visa", ...at(5), ...WAITS }, { taskId: "cv", ...at(2), ...DONE }, { taskId: "old", ...at(1), ...DONE, updatedAt: "2026-12-18T09:00:00Z" }, { taskId: "pin", ...DONE, aside: true }, { taskId: "put", attention: "dropped" }], UNDER);
    expect(got.list.map((v) => v.id)).toEqual(["visa", "cv", "old", "site"]);
    expect(got.counts).toEqual({ needs_you: 0, working: 1, waiting: 1, failed: 0, done_today: 1 });
  });
});

describe("D1259: what the home sends", () => {
  test("things is there with nothing on hand; each card says its thing; a group joins nothing", async () => {
    const t = tempDir();
    const clock = new FakeClock(T0);
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock });
    stops.push(t.cleanup, () => core.stop());
    expect(core.tasks.onHand().things).toEqual({ list: [], counts: { needs_you: 0, working: 0, waiting: 0, failed: 0, done_today: 0 } });
    const x = writes(core.log as SqliteLog, clock);
    const state = (taskId: string, attention: string, residency: string) => core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_state", body: { taskId, attention, residency } as never });
    x.open("site", { title: "Redo the site's first page" });
    state("site", "done", "parked");
    x.open("r", { title: "Review the first page", checks: ["site", "review"] });
    state("r", "working", "hot");
    x.open("visa", { title: "Papers for the visa" });
    state("visa", "working", "hot");
    // Three to-dos handed over together: a heading over things, never one of them.
    await core.taskGroups.frame({ t: "task_group", op: "make", name: "This week", taskIds: ["site", "visa"] });
    const o = core.tasks.onHand();
    expect(Object.fromEntries(o.tasks.map((c) => [c.taskId, c.thing]))).toEqual({ site: "site", r: "site", visa: "visa" });
    expect(o.things!.list).toMatchObject([{ id: "visa", state: "working" }, { id: "site", state: "working", workDone: true, checking: true, tasks: ["site", "r"], now: ["r"] }]);
    expect(o.things!.counts).toMatchObject({ working: 2, done_today: 0 });
    expect(o.groups).toHaveLength(1);
  });
});

describe("D1259: what it costs", () => {
  test("the Log is read once at the start and never for an event; 500 tasks on hand stay cheap", () => {
    const x = home();
    for (let i = 0; i < 2000; i++) i % 5 ? x.open(`t${i}`, { checks: [`t${i - (i % 5)}`, "review"] }) : x.open(`t${i}`);
    let reads = 0;
    const log = { read: (q: never) => (reads++, x.log.read(q)), subscribe: (fn: never) => x.log.subscribe(fn) };
    const links = createThingLinks({ log: log as never });
    const cards = Array.from({ length: 500 }, (_, i) => card({ taskId: `t${1500 + i}` })).map((c) => ({ ...c, truth: truthOf({ now: NOW, card: c }) }));
    const truth = onHandTruth({ now: NOW, day: DAY, tasks: cards });
    const run = () => thingsOf({ links, tasks: cards, truth, day: DAY, card: () => undefined });
    expect(run().list).toHaveLength(100);
    for (let i = 0; i < 50; i++) x.says("t1999", `words ${i}`), run();
    x.open("t2000", { checks: ["t1990", "review"] });
    expect(links.of("t2000")).toBe("t1990");
    expect(reads).toBe(1);
  });
});
