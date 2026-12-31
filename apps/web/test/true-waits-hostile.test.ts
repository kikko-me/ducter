// D1280, hostile cases: what a row says of its wait, and under a shared line.
import { afterAll, describe, expect, test } from "bun:test";
import { waitShown } from "@ducter/core/src/waiters.ts";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { causeWords, groupCauses, headLine, headSay, waitNext } from "../src/onhand.tsx";
import { rowSays } from "../src/row-says.ts";
import { Store } from "../src/store.ts";
import { backWords, waitedWords } from "../src/work.tsx";

const had = { S: A.S, L: A.L, route: A.route, send: A.send, homeCan: A.homeCan };
afterAll(() => void Object.assign(A, had));
const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const KEY = "pr:acme/app#482";
const waits = (more: object = {}) => ({ state: "waiting", wait: { name: "", key: KEY, ...more } });
const card = (id: string, truth: object = waits(), more: object = {}) => ({ taskId: id, title: id, persona: "default", project: "", harness: "claude-code", attention: "blocked", residency: "parked", openedAt: at(600), updatedAt: at(40), place: { kind: "none", device: "local" }, truth: { since: at(40), ...truth }, ...more });
const waiter = (id: string, more: object = {}) => ({ waiterId: `w-${id}`, taskId: id, state: "armed", reason: "acme/app#482 to merge", armedAt: at(20), ...more });
const timer = { kind: "timer", wakes: "task" };
const check = { kind: "check", check: { argv: ["x"], succeedWhen: { exitCode: 0 } } };
function home(tasks: object[], waiters: object[] = [], causes: object[] = [], lang: "en" | "zh" = "en") {
  A.S = new Store();
  A.L = strings(lang);
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  A.receive({ t: "on_hand", onHand: { tasks, counts: {}, waiters, truth: { needsYou: [], working: [], waiting: [], stopped: [], done: [], failed: [], causes, asOf: 1, at: at(0) } } } as never);
}
const task = (id: string) => A.S.tasks.get(id)!;
const under = (id: string) => rowSays(task(id), { room: "board", wide: true, cause: KEY });
const alone = (id: string) => rowSays(task(id), { room: "board" });

describe("what a row says", () => {
  test("a question put off stays said under the shared line", () => {
    home([card("a", waits(), { pendingDecision: { decisionId: "d", taskId: "a", question: "Blue or green?", askedAt: at(60), later: at(-180) } })]);
    expect(alone("a").sentence).toContain("Blue or green?");
    expect(under("a").sentence).toContain("Blue or green?");
  });
  test("a row whose words echo its title promises no time for a pull request", () => {
    home([card("a", waits(), { title: "Wait for acme/app#482 to merge" })], [waiter("a", { ...timer, at: at(-90) })]);
    expect(alone("a").time).toBe("waiting 20 min");
    expect(alone("a").sentence).not.toMatch(/back/);
  });
  test("the row and the home speak of the same wait when a task has two", () => {
    const two = [waiter("a", { waiterId: "w-9", ...check }), waiter("a", { waiterId: "w-1", ...check, reason: "the bank to answer", armedAt: at(3 * 1440) })];
    home([card("a")], two);
    // The home reads the key from the wait it shows, so it must be the one the row speaks of.
    for (const ws of [two, [...two].reverse()]) expect(waitShown(ws as never[], "a", () => false)?.["waiterId" as never]).toBe(A.S.waiterFor("a")!.waiterId as never);
  });
  test("a time the task set for something else is still said beside the shared cause", () => {
    home([card("a", waits({ besides: true }))], [waiter("a", { ...timer, at: at(-90), reason: "Friday's price is out" })]);
    expect(under("a").sentence).toMatch(/friday's price/i);
    expect(under("a").time).toMatch(/^back /);
  });
  test("a wait past its time and two days old stands out as any other does", () => {
    home([card("a", { state: "waiting", wait: { name: "" } })], [waiter("a", { ...timer, at: at(5), armedAt: at(3 * 1440), reason: "Friday's price is out" })]);
    expect(alone("a").time).toBe("waiting 3 days");
    expect(alone("a").long).toBe(true);
  });
});

describe("the rest", () => {
  test("a title with signs of its own is said as it is, in both languages", () => {
    for (const what of ["100% %s %d $& $1", "\u202egnirtS\u202c", "🧵".repeat(500)]) {
      const c = { key: KEY, kind: "pr", what, tasks: [] } as never;
      home([]);
      expect(causeWords(c)).toBe(`All waiting for #482: ${what}`);
      home([], [], [], "zh");
      expect(causeWords(c)).toContain(what);
    }
  });
  test("times that are no time, or still to come, are never said as waited", () => {
    home([card("a")], []);
    for (const armedAt of [undefined, "", "soon", at(-5), at(0)]) expect([waitedWords(waiter("a", { armedAt }) as never), waitNext(waiter("a", { armedAt }) as never).text]).toEqual(["", ""]);
    expect(waitedWords(waiter("a", { armedAt: at(47 * 60 + 59) }) as never)).toBe("waiting 47 h");
    expect(waitedWords(waiter("a", { armedAt: at(48 * 60) }) as never)).toBe("waiting 2 days");
  });
  test("daylight saving moves no hour", () => {
    const w = waiter("a", { armedAt: "2026-10-24T22:00:00.000Z" }) as never;
    expect(waitedWords(w, Date.parse("2026-10-25T04:00:00.000Z"))).toBe("waiting 6 h");
  });
  test("a cause that lost a task between two frames is no group, and its rows speak for themselves again", () => {
    const ids = ["a", "b", "c"];
    const cause = { key: KEY, kind: "pr", what: "", tasks: ids };
    home(ids.map((id) => card(id)), ids.map((id) => waiter(id, check)), [cause]);
    expect(groupCauses(ids.map(task)).length).toBe(1);
    home([card("a"), card("b"), card("c", { state: "done" }, { attention: "done" })], ["a", "b"].map((id) => waiter(id, check)), []);
    expect(groupCauses(ids.map(task))).toEqual([]);
    expect(alone("a").sentence).toContain("#482");
  });
  test("a next look is said as a time nowhere", () => {
    home([card("a")], [waiter("a", { ...check, nextLookAt: at(-30) })]);
    for (const words of [headSay(""), headLine(""), alone("a").time, backWords(A.S.waiterFor("a"))]) expect(words).not.toMatch(/back/i);
  });
});
