// D1259 (design/tasks-page.md §4): which thing the person asked for each task belongs to, by record, and how
// each thing stands. Every home here is made up; the shapes are ones a real home had.
import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { TaskCard, ThingView } from "@ducter/protocol";
import type { TaskCause } from "@ducter/protocol/src/cause.ts";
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
type Opened = { title?: string; persona?: string; checks?: [string, "review" | "test"]; replaces?: string; from?: string; forAuto?: string; device?: string; goal?: string; cause?: TaskCause };

/** What a home's Log is told, a minute apart. */
function writes(log: SqliteLog, clock: FakeClock) {
  const add = (stream: string, kind: string, body: object, o: { origin?: string; persona?: string } = {}) => (clock.advance(60_000), log.append({ stream, origin: (o.origin ?? "system") as never, kind: kind as never, body: body as never, ...(o.persona ? { persona: o.persona } : {}) }));
  const at = () => new Date(clock.now()).toISOString();
  const h = {
    open: (taskId: string, x: Opened = {}) => add(`task:${taskId}`, "task_open", { taskId, title: x.title ?? taskId, brief: "", project: "", place: x.device ? { kind: "folder", path: "/w", device: x.device } : { kind: "none" }, harness: "codex", ...(x.checks ? { checks: { task: x.checks[0], as: x.checks[1] } } : {}), ...(x.replaces ? { replaces: x.replaces } : {}), ...(x.from ? { from: x.from } : {}), ...(x.forAuto ? { forAuto: x.forAuto } : {}), ...(x.goal ? { goal: x.goal } : {}), ...(x.cause ? { cause: x.cause } : {}) }, { persona: x.persona }),
    /** A hand-off to an Auto's helper, by a task or by nobody's task. */
    give: (id: string, helper: string, from?: string, more: object = {}) => (clock.advance(1000), add("channel", "handoff", { handoffId: id, key: id, from: from ? { task: from } : { agent: "Slack #team", name: "Mo" }, to: { helper, name: helper }, item: { kind: "text", ref: id }, said: "", state: "given", givenAt: at(), at: at(), ...more })),
    take: (id: string, taskId: string, more: object = {}) => {
      const was = log.read({ kinds: ["handoff"], fromSeq: 0, limit: 9999 }).findLast((e) => (e.body as { handoffId: string }).handoffId === id)!.body as object;
      add("channel", "handoff", { ...was, state: "taken", taskId, at: at(), ...more });
    },
    /** Given by a task, and a task of the Auto opened for it. */
    handed: (from: string | undefined, helper: string, taskId: string, x: Opened = {}) => (h.give(`ho_${taskId}`, helper, from), h.open(taskId, { forAuto: helper, ...x }), h.take(`ho_${taskId}`, taskId)),
    keep: (keepId: string, from: object, more: object = {}) => add(`keep:${keepId}`, "keep", { keepId, title: keepId, said: "", from, run: "one", wakes: [], life: "on", createdAt: at(), ...more }),
    round: (routineId: string, taskId: string) => (h.open(taskId, { title: `${routineId} 08:00` }), add(`routine:${routineId}`, "routine_run", { routineId, taskId, state: "started" })),
    own: (taskId: string, by: "user" | "partner" = "partner", request?: boolean) => add(`task:${taskId}`, "task_owner", { taskId, owner: "person", ...(request === undefined ? {} : { request }) }, { origin: by }),
    /** What the cheap model's two answers came to, or what the person said (单独放). */
    read: (taskId: string, part = true, by: "read" | "user" = "read") => add(`task:${taskId}`, "thing_link", { taskId, part, by }, { origin: by === "user" ? "user" : "system" }),
    /** The lines of a message of theirs, each with the task the partner opened for it. */
    asks: (...taskIds: string[]) => add("channel", "asks", { seq: 1, lines: taskIds.map((taskId, i) => ({ line: i, text: taskId, taskId })) }, { origin: "partner" }),
    owns: (taskId: string, ...prs: string[]) => add(`task:${taskId}`, "checkpoint", { taskId, owns: prs }),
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
  test("what started it is read from its record (D1266): their words make it their thing, a turn or a clock doesn't", () => {
    const x = home();
    x.open("a", { cause: { said: [1] } });
    x.handed("a", "rev", "theirs", { cause: { said: [2] } });
    x.handed("a", "rev", "carried", { cause: { said: [1] } });
    x.handed(undefined, "rev", "found", { cause: { turn: [3] } });
    x.handed(undefined, "rev", "typed", { cause: { own: true } });
    expect(x.of("theirs")).toBe("theirs");
    x.read("carried");
    expect(x.of("carried")).toBe("a");
    expect(x.of("found")).toBe("auto:reviews");
    expect(x.of("typed")).toBe("typed");
  });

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
    expect(x.of("a1")).toBe("auto:reviews"); // with the Auto that took it until it was read
    x.read("a1"), x.read("a2");
    expect(["a1", "a2", "m1", "a3", "a4", "a5"].map(x.of)).toEqual(["site", "site", "auto:morning", "auto:morning", "auto:reviews", "auto:reviews"]);
  });

  test("what it opens again comes first, then the work it checks, then who handed it over", () => {
    const x = home();
    for (const id of ["a", "b", "c"]) x.open(id);
    x.handed("b", "rev", "r", { checks: ["a", "review"], replaces: "c" });
    x.handed("b", "rev", "s", { replaces: "c" });
    x.open("q", { checks: ["a", "review"] });
    x.handed("b", "rev", "w", { checks: ["a", "review"] });
    x.open("u", { replaces: "c" });
    // Opened again is always the same thing, whoever handed it on.
    expect([x.of("r"), x.of("s"), x.of("q"), x.of("w"), x.of("u")]).toEqual(["c", "c", "a", "a", "c"]);
    expect(x.live.mainOf("c")).toBe("u");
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
    x.read("two"), x.read("one");
    expect([x.of("two"), x.of("one")]).toEqual(["auto:reviews", "a"]);
  });

  test("a hand-off that goes on with another task keeps the first one's link; one covered by the person's own has none", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    x.open("a2", { forAuto: "rev" });
    x.take("ho_a1", "a2");
    x.read("a1"), x.read("a2");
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
    x.open("r", { checks: ["elsewhere", "review"], device: "studio" });
    expect(x.of("r")).toBe("site");
    // With another title it may have become something else: read first.
    x.open("r", { title: "Look at it again", device: "studio" });
    expect(x.of("r")).toBe("r");
    x.read("r");
    expect(x.of("r")).toBe("site");
  });

  test("age is no matter", () => {
    const x = home();
    x.open("site");
    x.clock.advance(40 * 86_400_000);
    x.handed("site", "rev", "late");
    x.read("late");
    expect(x.of("late")).toBe("site");
  });
});

describe("D1259: nothing of theirs is hidden", () => {
  const under = () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "a1");
    return x;
  };
  test("what a thing of theirs handed over stands under the Auto that took it until two answers call it a part", () => {
    const x = under();
    expect(x.live.doubts(["site", "a1"])).toEqual([{ taskId: "a1", persona: "default", under: "site", titles: ["a1"], of: ["site"], how: "handed" }]);
    x.read("a1", false);
    expect([x.of("a1"), x.live.doubts(["a1"])]).toEqual(["auto:reviews", []]);
    const y = under();
    y.read("a1");
    expect([y.of("a1"), y.live.doubts(["a1"])]).toEqual(["site", []]);
  });
  test("its giver's own pull request, handed on to be followed, needs no reading; another's does", () => {
    const x = home();
    x.open("site");
    x.owns("site", "lin/shop#12");
    const pr = (ref: string) => ({ item: { kind: "pr", ref } });
    x.give("h1", "rev", "site", pr("https://github.com/lin/shop/pull/12")), x.open("a1", { forAuto: "rev" }), x.take("h1", "a1");
    x.give("h2", "rev", "site", pr("lin/shop#13")), x.open("a2", { forAuto: "rev" }), x.take("h2", "a2");
    expect([x.of("a1"), x.of("a2")]).toEqual(["site", "auto:reviews"]);
  });
  test("a join further up is read too, and what stands on it goes where it goes", () => {
    const x = under();
    x.open("r", { checks: ["a1", "review"] });
    expect(x.of("r")).toBe("auto:reviews");
    expect(x.live.doubts(["r"]).map((d) => d.taskId)).toEqual(["a1"]);
    x.read("a1");
    expect(x.of("r")).toBe("site");
  });
  test("a check given words of theirs is read first; one given another title for them too is theirs, whatever was read", () => {
    const x = home();
    x.open("site");
    x.open("r", { checks: ["site", "review"] });
    x.own("r");
    expect([x.of("r"), x.live.doubts(["r"])[0]?.how]).toEqual(["r", "check"]);
    x.read("r");
    expect(x.of("r")).toBe("site");
    x.open("r", { title: "Sort out the shop's builds" });
    expect([x.of("r"), x.live.doubts(["r"])]).toEqual(["r", []]);
  });
  test("a request of theirs takes it out from under its Auto for good; an answer or an instruction doesn't", () => {
    const x = home();
    for (const id of ["a", "b"]) x.handed(undefined, "rev", id), x.own(id);
    x.round("rt", "m1");
    x.own("b", "partner", false);
    expect(["a", "b", "m1"].map(x.of)).toEqual(["auto:reviews", "auto:reviews", "auto:morning"]);
    x.own("a", "partner", true), x.own("m1", "partner", true);
    x.own("a", "partner", false), x.own("a", "user");
    expect(["a", "b", "m1"].map(x.of)).toEqual(["a", "auto:reviews", "m1"]);
    // Its title changed by an instruction is still the Auto's; one from before this was recorded can't be told, so it is theirs.
    x.open("b", { title: "Review it, with care" });
    x.handed(undefined, "rev", "old"), x.own("old"), x.open("old", { title: "The blog's cards" });
    expect(["b", "old"].map(x.of)).toEqual(["auto:reviews", "old"]);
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
  test("opened from a message of theirs: its lines name it as it opens, not days after", () => {
    const x = home();
    x.open("site");
    x.handed("site", "rev", "new"), x.asks("new");
    x.handed("site", "rev", "old"), x.clock.advance(3 * 3_600_000), x.asks("old");
    x.read("new"), x.read("old");
    expect([x.of("new"), x.of("old")]).toEqual(["new", "site"]);
  });
  test("handed to an Auto by their own words, or by a post of an account known as theirs in any channel", () => {
    const x = home();
    const post = (messageId: string, whoId: string, owner?: true) => x.log.append({ stream: "channel", origin: "bridge" as never, kind: "bridge_msg", body: { messageId, direction: "in", binding: { via: { kind: "slack" }, whoId, ...(owner ? { owner } : {}) } } as never });
    const from = (id: string, taskId: string, more: object) => (x.give(id, "rev", undefined, more), x.open(taskId, { forAuto: "rev" }), x.take(id, taskId));
    from("h1", "asked", { asked: true });
    post("m1", "U1"), post("m2", "U2"), post("m3", "U1", true);
    from("h2", "mine", { messages: ["m1"] });
    from("h3", "lins", { messages: ["m2"] });
    expect(["asked", "mine", "lins"].map(x.of)).toEqual(["asked", "mine", "auto:reviews"]);
  });
  test("handed to an Auto by name in the conversation with their partner: their own card, which says who took it", () => {
    const x = home();
    const from = (id: string, taskId: string, more: object) => (x.give(id, "rev", undefined, more), x.open(taskId, { forAuto: "rev" }), x.take(id, taskId));
    from("h1", "told", { from: { name: "Ducter", messageId: "local-1" } }); // before D1252: no `asked`
    from("h2", "outside", { from: { name: "Ducter", messageId: "local-2" }, outside: [{ kind: "page" }] });
    from("h3", "agents", { from: { agent: "another agent", name: "another agent" } });
    x.round("rt", "m1");
    x.handed("m1", "rev", "rounds");
    expect(["told", "outside", "agents", "rounds"].map(x.of)).toEqual(["told", "auto:reviews", "auto:reviews", "auto:morning"]);
    expect(["told", "outside", "m1"].map(x.live.via)).toEqual(["reviews", undefined, undefined]);
  });
  test("a post nobody could name the author of is theirs once they went on in its thread; a colleague's never is", () => {
    const x = home();
    const post = (messageId: string, thread: string, whoId: string, owner?: true) => x.log.append({ stream: "channel", origin: "bridge" as never, kind: "bridge_msg", body: { messageId, direction: "in", binding: { conversation: thread, via: { kind: "slack" }, whoId, ...(owner ? { owner } : {}) } } as never });
    const from = (id: string, taskId: string, m: string) => (x.give(id, "rev", undefined, { messages: [m] }), x.open(taskId, { forAuto: "rev" }), x.take(id, taskId));
    post("m1", "T1", ""), post("m2", "T2", ""), post("m3", "T3", "U2");
    from("h1", "mine", "m1"), from("h2", "nobodys", "m2"), from("h3", "lins", "m3");
    post("m4", "T1", "U1"), post("m5", "T3", "U1");
    expect(x.of("mine")).toBe("auto:reviews"); // whose account U1 is isn't known yet
    post("m6", "T9", "U1", true);
    expect(["mine", "nobodys", "lins"].map(x.of)).toEqual(["mine", "auto:reviews", "auto:reviews"]);
  });
  test("a goal that starts at their words is a thing of its own, except the one its giver already carries", () => {
    const x = home();
    const goal = (goalId: string, root: object) => x.log.append({ stream: "channel", origin: "system", kind: "goal", body: { goalId, root } as never });
    goal("g1", { said: 1 }), goal("g2", { said: 2 }), goal("g3", { auto: "rev" });
    x.open("site", { goal: "g1" });
    for (const [id, g] of [["same", "g1"], ["other", "g2"], ["autos", "g3"]] as const) x.handed("site", "rev", id, { goal: g }), x.read(id);
    expect(["same", "other", "autos"].map(x.of)).toEqual(["site", "other", "site"]);
  });
  test("put on its own by the person: no reading and no record joins it again, until they undo it", () => {
    const x = home();
    x.open("site");
    x.open("r", { checks: ["site", "review"] });
    x.read("r", false, "user");
    x.read("r", true);
    expect([x.of("r"), x.live.apart("r"), x.live.doubts(["r"])]).toEqual(["r", true, []]);
    x.read("r", true, "user");
    expect([x.of("r"), x.live.apart("r")]).toEqual(["site", false]);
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
    x.handed("watch", "rev", "a1"); // from an Auto's own work: nothing of theirs to hide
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

function stand(cards: C[], links: Record<string, string> = {}, o: Partial<ThingLinks> & { keeps?: object[]; asks?: object[]; away?: Record<string, object>; left?: string[]; theirs?: string[]; said?: Record<string, { what: string; person?: true }>; sentences?: string[][] } = {}, waits: Record<string, object> = {}) {
  const full = cards.map(card);
  const owed = (id: string) => (o.theirs?.includes(id) && !o.left?.includes(id) ? "the header they like" : undefined);
  const truth = onHandTruth({ now: NOW, day: DAY, tasks: full, owedOf: owed, ...(o.keeps ? { keeps: o.keeps as never } : {}), ...(o.asks ? { asks: o.asks as never } : {}) });
  const l = { about: () => [] as string[], of: (id: string) => links[id] ?? id, mainOf: (id: string) => (id.startsWith("auto:") ? undefined : id), openedAt: (id: string) => full.find((c) => c.taskId === id)?.openedAt, auto: (id: string) => (id.startsWith("k") ? { title: `Auto ${id}` } : undefined), followed: () => undefined, apart: () => false, via: () => undefined, ...o };
  return thingsOf({ links: l, tasks: full.map((c) => ({ ...c, truth: truthOf({ now: NOW, card: c, ...(owed(c.taskId) ? { owed: owed(c.taskId)! } : {}), ...(waits[c.taskId] ? { waiter: waits[c.taskId] as never } : {}) }) })), truth, day: DAY, card: (id) => o.away?.[id] as never, aside: (id) => !!o.left?.includes(id), say: (w) => o.said?.[w], asks: () => o.sentences });
}
const only = (t: { list: ThingView[] }) => (expect(t.list).toHaveLength(1), t.list[0]!);
const UNDER = { r: "site", t: "site", a: "site" };

describe("D1259: how a thing stands", () => {
  test("a question of any part is the thing's, with its card; the first to ask first, all of them there", () => {
    const got = stand([{ taskId: "site" }, { taskId: "r", ...ASKS, pendingDecisionId: "d1", updatedAt: new Date(NOW - 120_000).toISOString() }, { taskId: "t", ...ASKS, updatedAt: new Date(NOW - 500_000).toISOString() }], UNDER);
    expect(only(got)).toMatchObject({ id: "site", main: "site", state: "needs_you", asks: [{ taskId: "t" }, { taskId: "r", decisionId: "d1" }], now: ["site"] });
    expect(got.counts).toEqual({ needs_you: 2, working: 0, waiting: 0, failed: 0, done_today: 0 });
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
    // A review of nobody's work here has a name of its own.
    expect(only(stand([{ taskId: "x", title: "Review the plumber's quote and say what is missing", name: "Plumber's quote", role: { as: "review", read: true } }])).name).toBe("Plumber's quote");
  });

  test("failed: the work's own, or the last try of a check; never one that was tried again", () => {
    const role = { as: "review" as const, of: "site" };
    const late = { openedAt: new Date(T0 + 60_000).toISOString() };
    expect(only(stand([{ taskId: "site", ...FAILED }, { taskId: "r", ...WAITS, role }], UNDER)).state).toBe("failed");
    expect(only(stand([{ taskId: "site", ...FAILED }, { taskId: "a", ...late }], UNDER)).state).toBe("working");
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...FAILED, role }], UNDER)).state).toBe("failed");
    expect(only(stand([{ taskId: "site", ...DONE }, { taskId: "r", ...FAILED, role }, { taskId: "t", ...DONE, ...late, role }], UNDER)).state).toBe("done");
  });

  test("a waiting thing says what for: the wait's own words, else its report's, else nothing; the card that says most", () => {
    const next = new Date(NOW + 3_600_000).toISOString();
    const quiet: C = { taskId: "site", ...WAITS };
    const reads: C = { taskId: "r", ...WAITS, gist: { text: "", waits: "Lin's word on the header" } as never };
    expect(only(stand([quiet])).wait).toEqual({ at: next });
    expect(only(stand([reads])).wait).toEqual({ what: "Lin's word on the header", at: next });
    expect(only(stand([quiet, reads], UNDER)).wait?.what).toBe("Lin's word on the header");
    expect(only(stand([reads], {}, { left: ["r"] })).wait?.aside).toBe(true);
    // With no timer it is stopped, and still says it; with nothing known, just stopped.
    const rest = { attention: "blocked", residency: "parked", rounds: undefined } as const;
    expect(only(stand([{ ...reads, ...rest }], {}, { left: ["r"] }))).toMatchObject({ state: "stopped", wait: { aside: true, what: "Lin's word on the header" } });
    expect(only(stand([{ ...quiet, ...rest }])).wait).toBeUndefined();
    // At work somewhere: it isn't waiting, and says no wait.
    expect(only(stand([reads, { taskId: "site" }], UNDER)).wait).toBeUndefined();
  });

  test("a wait's long words are said short, or as a wait that has words; its pull request and check stand apart", () => {
    const at = new Date(NOW + 60_000).toISOString();
    const long = "lin/shop#12's required check site/preview has ended on the newest commit";
    const rest = { attention: "blocked", residency: "parked" } as const;
    const prs = [{ pr: "lin/shop#12", url: "", state: "open", at: "", standing: { at: "", checks: { total: 3, passed: 2, failed: [], pending: ["site/preview"] } } }] as unknown as TaskCard["prs"];
    const say = (reason: string, o: object = {}, c: object = {}) => only(stand([{ taskId: "site", ...rest, prs, ...c }], {}, o, { site: { reason, at } })).wait;
    expect(say(long)).toEqual({ long: true, pr: "lin/shop#12", check: "site/preview", at });
    expect(say(long, { said: { [long]: { what: "the checks to finish" } } })).toEqual({ what: "the checks to finish", pr: "lin/shop#12", check: "site/preview", at });
    expect(say("等待供应商回信。", {}, { prs: undefined })).toEqual({ what: "供应商回信", at });
    // The next look at a check is no time it goes on.
    expect(only(stand([{ taskId: "site", ...rest }], {}, {}, { site: { reason: "their reply", nextLookAt: at } })).wait).toEqual({ what: "their reply" });
    expect(say("waiting for their reply", {}, { prs: undefined })).toEqual({ what: "their reply", at });
    // What its last report waits for stands in, when that is short; never the report's sentence.
    expect(say(long, {}, { gist: { text: "", waits: "Lin's answer" } })?.what).toBe("Lin's answer");
    expect(say(long, {}, { gist: { text: "", waits: "a long sentence of a report that nobody can read at a glance" } })?.what).toBeUndefined();
  });

  test("a wait for the person is a question, never a wait; left aside, it says so", () => {
    const got = stand([{ taskId: "site", ...WAITS }, { taskId: "visa", ...WAITS }], {}, { theirs: ["site"] });
    expect(got.list.find((v) => v.id === "site")).toMatchObject({ state: "needs_you", asks: [{ taskId: "site" }] });
    expect(got.list.find((v) => v.id === "site")!.wait).toBeUndefined();
    expect(got.counts).toMatchObject({ needs_you: 1, waiting: 1 });
    expect(only(stand([{ taskId: "site", ...WAITS }], {}, { theirs: ["site"], left: ["site"] }))).toMatchObject({ state: "waiting", wait: { aside: true } });
  });

  test("what waits for them says what they can do; a rewrite never stands with a decision", () => {
    const act = "Give the album access to the disk";
    const long = "read access to the disk";
    const ask = (c: object, o: object = {}, w: object = {}) => only(stand([{ taskId: "site", ...WAITS, ...c }], {}, { theirs: ["site"], ...o }, w)).asks;
    expect(ask({ gist: { text: "", act } })).toEqual([{ taskId: "site", act }]);
    expect(ask({ rounds: undefined }, { said: { [long]: { what: "", person: true, act } } }, { site: { reason: long } })).toEqual([{ taskId: "site", act }]);
    expect(only(stand([{ taskId: "site", ...ASKS, pendingDecisionId: "d1", gist: { text: "", act } as never }])).asks).toEqual([{ taskId: "site", decisionId: "d1" }]);
  });

  test("a time to go on has its reason beside it: the wait's words, the report's, or its checks still running", () => {
    const next = new Date(NOW + 3_600_000).toISOString();
    const wait = (c: object, w: object = {}) => only(stand([{ taskId: "site", ...WAITS, ...c }], {}, {}, w)).wait;
    expect(wait({}, { site: { reason: "Lin's answer" } })).toEqual({ what: "Lin's answer", at: next });
    expect(wait({ gist: { text: "", waits: "Lin's answer" } }, { site: { reason: "look at the page again" } })?.what).toBe("Lin's answer");
    const prs = [{ pr: "lin/shop#12", url: "", state: "open", at: "", standing: { at: "", checks: { total: 3, passed: 1, failed: [], pending: ["e2e", "lint"] } } }];
    expect(wait({ prs })).toEqual({ what: "the checks to finish", pr: "lin/shop#12", at: next });
    expect(wait({ prs, gist: { text: "", waits: "Lin's answer" } })?.what).toBe("Lin's answer");
    expect(wait({})).toEqual({ at: next });
  });

  test("a thing at work says what it does now, its own task's words first; one that isn't says none", () => {
    const says = (doing: string, at: string) => ({ gist: { text: "", at, doing } as never });
    expect(only(stand([{ taskId: "site", ...says("drawing the header", "1") }, { taskId: "t", ...says("trying it on a phone", "2") }], UNDER)).doing).toBe("drawing the header");
    expect(only(stand([{ taskId: "site" }, { taskId: "t", ...says("trying it on a phone", "2") }], UNDER)).doing).toBe("trying it on a phone");
    expect(only(stand([{ taskId: "site", ...WAITS, ...says("drawing the header", "1") }])).doing).toBeUndefined();
  });

  test("a long question stands in its own sentences, with what a yes is called", () => {
    const question = "I built the page, tested it on two phones and wrote the notes for it with great care. Publish it to the shop's visitors now? It can't be undone. The notes are in the task.";
    const ask = (o: object, d: object = {}) => only(stand([{ taskId: "site", ...ASKS, pendingDecisionId: "d1", pendingDecision: { question, goLabel: "Publish", ...d } as never }], {}, o)).asks![0]!;
    expect(ask({ sentences: [["Publish it to the shop's visitors now?", "It can't be undone."]] })).toEqual({ taskId: "site", decisionId: "d1", short: "Publish it to the shop's visitors now? It can't be undone.", yes: "Publish" });
    expect(ask({ sentences: [["Shall I publish it?"]] }).short).toBeUndefined(); // no words of its own
    expect(ask({}, { goLabel: "Publish it to everybody who visits" })).toEqual({ taskId: "site", decisionId: "d1" });
  });

  test("a reminder of no task is no waiting card", () => {
    const full = onHandTruth({ now: NOW, day: DAY, tasks: [], waiters: [{ waiterId: "w", reason: "tea", state: "armed" }] } as never);
    expect(full.waiting).toHaveLength(1);
    expect(thingsOf({ links: { about: () => [], of: (i) => i, mainOf: (i) => i, openedAt: () => "", auto: () => undefined, followed: () => undefined, apart: () => false, via: () => undefined }, tasks: [], truth: full, day: DAY, card: () => undefined }).counts.waiting).toBe(0);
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

describe("D1259: over the socket", () => {
  test("a thing whose task checks other work is still named where its name is a bare number, once, with the old one kept and no row moved", async () => {
    const t = tempDir();
    const clock = new FakeClock(T0);
    let asked = 0;
    const bare = "Review #12";
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock, things: { names: async () => (asked++, JSON.stringify({ rows: { r: "What went missing" } })), settleMs: 0 } });
    stops.push(t.cleanup, () => core.stop());
    const x = writes(core.log as SqliteLog, clock);
    const work = (id: string) => core.log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "working", residency: "hot" } as never });
    x.open("site", { title: "Redo the first page" }), work("site");
    core.log.append({ stream: "task:site", origin: "partner", kind: "task_named", body: { taskId: "site", name: "First page", by: "ducter" } as never });
    clock.advance(60_000);
    x.open("r", { title: bare, checks: ["site", "review"] }), work("r");
    clock.advance(60_000);
    x.open("later", { title: "Visa papers" }), work("later");
    x.read("r", false, "user"); // its own card, and its row wears the work's name
    const card = () => core.tasks.onHand().things!.list.find((v) => v.id === "r")!;
    const rows = () => {
      const o = core.tasks.onHand();
      return [o.tasks.map((c) => [c.taskId, c.updatedAt]), o.things!.list.map((v) => v.id)];
    };
    const before = rows();
    expect(card().name).toBe(bare);
    clock.advance(11 * 60_000);
    for (let i = 0; i < 100 && card().name === bare; i++) await Bun.sleep(5);
    expect(card()).toMatchObject({ name: "What went missing", was: [bare] });
    await Bun.sleep(20);
    card();
    await Bun.sleep(20);
    expect(asked).toBe(1);
    expect(rows()).toEqual(before);
  });
  test("put on its own and back; a look that ends when its device goes; who did it is the person", async () => {
    const t = tempDir();
    const clock = new FakeClock(T0);
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock });
    stops.push(t.cleanup, () => core.stop());
    core.setPartner({ onTrigger: () => {} });
    const x = writes(core.log as SqliteLog, clock);
    x.open("site"), x.open("r", { checks: ["site", "review"] });
    const ws = new WebSocket(core.url);
    const got: { things?: { list: ThingView[]; back?: { done: object[] } } }[] = [];
    ws.onmessage = (m) => ((f) => f.t === "on_hand" && got.push(f.onHand ?? f))(JSON.parse(String(m.data)));
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ t: "hello", client: "web" }));
    const until = async (f: () => unknown) => {
      for (let i = 0; i < 400 && !f(); i++) await Bun.sleep(5);
      expect(f()).toBeTruthy();
    };
    const say = (f: object) => ws.send(JSON.stringify(f));
    const things = () => core.tasks.onHand().things!;
    expect(things().list.map((v) => v.id)).toEqual(["site"]);
    say({ t: "thing_apart", taskId: "r", on: true });
    await until(() => got.at(-1)?.things?.list.length === 2); // every client is told
    expect(things().list.find((v) => v.id === "r")?.apart).toBe(true);
    say({ t: "thing_apart", taskId: "r", on: true }); // twice is once
    say({ t: "thing_apart", taskId: "never", on: true });
    say({ t: "thing_apart", taskId: "r", on: false });
    await until(() => things().list.length === 1);
    expect(core.log.read({ kinds: ["thing_link"], limit: 9 }).map((e) => [e.origin, (e.body as { part: boolean }).part])).toEqual([["user", false], ["user", true]]);

    say({ t: "things_look", on: true });
    await Bun.sleep(30);
    expect(core.log.read({ kinds: ["things_seen"], limit: 9 })).toHaveLength(0);
    ws.close();
    await until(() => core.log.read({ kinds: ["things_seen"], limit: 9 }).length === 1);
    clock.advance(3_600_000);
    for (const taskId of ["site", "r"]) core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_state", body: { taskId, attention: "done", residency: "parked" } as never });
    expect(things().back?.done).toEqual([{ id: "site", name: "site" }]);
  });
});

describe("D1259: where a thing stands", () => {
  const place = (o: { group?: string; key?: string; prs?: string[]; about?: string[]; via?: string }) => {
    const c = card({ taskId: "a", ...(o.key ? { projectKey: o.key, projectName: "shop" } : {}), ...(o.prs ? { prs: o.prs.map((pr) => ({ pr, state: "open" })) } : {}) } as never);
    const truth = onHandTruth({ now: NOW, day: DAY, tasks: [c] });
    const links = { about: () => o.about ?? [], of: (i: string) => i, mainOf: (i: string) => i, openedAt: () => "", auto: () => ({ title: "Reviews" }), followed: () => undefined, apart: () => false, via: () => o.via };
    return thingsOf({ links, tasks: [{ ...c, truth: truthOf({ now: NOW, card: c }) }], truth, day: DAY, card: () => undefined, groupOf: () => (o.group ? { id: "g", name: o.group } : undefined), projectOf: (repo) => ({ key: `github.com/${repo}`, name: repo.split("/")[1]! }) }).list[0]!.place;
  };
  test("its group, then the Auto that took it, then its folder's repository, then its pull request's; else nothing", () => {
    const all = { group: "Spring sale", key: "github.com/lin/shop", prs: ["lin/api#3"], about: ["lin/blog#9"], via: "k1" };
    expect(place(all)).toEqual({ kind: "group", id: "g", name: "Spring sale" });
    expect(place({ ...all, group: undefined })).toEqual({ kind: "auto", id: "k1", name: "Reviews" });
    expect(place({ ...all, group: undefined, via: undefined })).toEqual({ kind: "project", id: "github.com/lin/shop", name: "shop" });
    expect(place({ ...all, group: undefined, via: undefined, key: undefined })).toEqual({ kind: "project", id: "github.com/lin/blog", name: "blog" });
    expect(place({ prs: ["https://github.com/lin/api/pull/3"] })).toEqual({ kind: "project", id: "github.com/lin/api", name: "api" });
    expect(place({})).toBeUndefined();
  });
  test("what belongs to a big work stands with it, in its group when it has one; the person's own group before their partner's", () => {
    const shop = { projectKey: "github.com/lin/shop", projectName: "shop" };
    const board = (groupOf: (id: string) => { id: string; name: string; own?: boolean } | undefined) => {
      const cards = [card({ taskId: "app", title: "The new app", ...shop } as never), card({ taskId: "icons", ...shop, heldUnder: { ref: "", taskId: "app" } } as never), card({ taskId: "fix", ...shop, heldUnder: { ref: "lin/shop#3", taskId: "app" } } as never)];
      const links = { about: () => [], of: (i: string) => i, mainOf: (i: string) => i, openedAt: () => "", auto: () => undefined, followed: () => undefined, apart: () => false, via: () => undefined };
      const list = thingsOf({ links, tasks: cards.map((c) => ({ ...c, truth: truthOf({ now: NOW, card: c }) })), truth: onHandTruth({ now: NOW, day: DAY, tasks: cards }), day: DAY, card: () => undefined, groupOf }).list;
      return Object.fromEntries(list.map((t) => [t.id, `${t.place!.kind} ${t.place!.name}`]));
    };
    expect(board(() => undefined)).toEqual({ app: "work The new app", icons: "work The new app", fix: "project shop" });
    expect(board((id) => (id === "app" ? { id: "g", name: "App", own: true } : undefined))).toEqual({ app: "group App", icons: "group App", fix: "project shop" });
    expect(board((id) => (id === "icons" ? { id: "p", name: "Today" } : id === "app" ? { id: "g", name: "App", own: true } : undefined)).icons).toBe("group App");
  });
  test("put in a group by the person: the whole of it stands there, out from under its Auto, and stays out", async () => {
    const t = tempDir();
    const clock = new FakeClock(T0);
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, clock });
    stops.push(t.cleanup, () => core.stop());
    core.setPartner({ onTrigger: () => {} });
    const x = writes(core.log as SqliteLog, clock);
    x.keep("reviews", { kind: "helper", helperId: "rev" });
    for (const id of ["a", "b"]) x.handed(undefined, "rev", id);
    x.open("r", { checks: ["a", "review"] });
    const list = () => core.tasks.onHand().things!.list;
    expect(list().map((v) => v.id)).toEqual(["auto:reviews"]);
    const ws = new WebSocket(core.url);
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ t: "hello", client: "web" }));
    const until = async (f: () => unknown) => {
      for (let i = 0; i < 400 && !f(); i++) await Bun.sleep(5);
      expect(f()).toBeTruthy();
    };
    const mine = () => list().find((v) => v.id === "a");
    ws.send(JSON.stringify({ t: "task_group", op: "make", name: "Spring sale", taskIds: ["a"] }));
    await until(() => mine()?.place?.name === "Spring sale");
    expect(mine()!.tasks).toEqual(["a", "r"]);
    const id = mine()!.place!.id;
    ws.send(JSON.stringify({ t: "task_group", op: "dissolve", groupId: id }));
    await until(() => mine() && mine()!.place?.kind !== "group");
    expect(list().map((v) => v.id).sort()).toEqual(["a", "auto:reviews"]);
    ws.close();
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
