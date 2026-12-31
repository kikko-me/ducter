// D1280: what three or more tasks wait for is one group with what is being done about it; a task at work that has
// been quiet for five minutes says so; Tasks opened is told once each time, and only to a home that keeps it.
import { afterAll, expect, test } from "bun:test";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { causeWords, groupCauses, headLine, headSay, storyOf, waitNext } from "../src/onhand.tsx";
import { rowSays } from "../src/row-says.ts";
import { waitLine } from "../src/work.tsx";
import { Store } from "../src/store.ts";

const g = globalThis as never as { scrollTo?: unknown };
const hadScroll = g.scrollTo;
g.scrollTo = () => {};
const had = { S: A.S, L: A.L, route: A.route, send: A.send, homeCan: A.homeCan };
afterAll(() => {
  Object.assign(A, had);
  g.scrollTo = hadScroll;
});
const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const card = (id: string, truth: object, more: object = {}) => ({ taskId: id, title: id, persona: "default", project: "", harness: "claude-code", attention: "blocked", residency: "parked", openedAt: at(600), updatedAt: at(40), place: { kind: "none", device: "local" }, truth: { since: at(40), ...truth }, ...more });
let sent: { t: string; face?: string }[] = [];
function home(tasks: object[], causes: object[] = [], waiters: object[] = []) {
  sent = [];
  A.S = new Store();
  A.L = strings("en");
  A.send = ((f: never) => (sent.push(f), true)) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  const truth = { needsYou: [], working: [], waiting: [], stopped: [], done: [], failed: [], causes, asOf: 1, at: at(0) };
  A.receive({ t: "on_hand", onHand: { tasks, counts: {}, waiters, truth } } as never);
}
const waits = { state: "waiting", wait: { name: "", key: "pr:acme/app#482" } };

test("three on one thing are a group, two are not, and the limit keeps its own", () => {
  const ids = ["a", "b", "c"];
  home(ids.map((x) => card(x, waits)), [
    { key: "pr:acme/app#482", kind: "pr", what: "Fix the build", tasks: [...ids, "gone"], mend: "on" },
    { key: "limit:codex:local", kind: "limit", what: "codex", tasks: ids },
  ]);
  const tasks = ids.map((x) => A.S.tasks.get(x)!);
  const g = groupCauses(tasks);
  expect(g.map((x) => [x.cause.key, x.tasks.length])).toEqual([["pr:acme/app#482", 3]]);
  expect(causeWords(g[0]!.cause)).toBe("All waiting for #482: Fix the build");
  expect(groupCauses(tasks.slice(1))).toEqual([]);
});

test("what is left is theirs, and the row says so", () => {
  home([card("a", { state: "waiting", wait: { name: "", key: "person", yours: "send the build to the store" } })]);
  expect(storyOf(A.S.tasks.get("a")!).words).toBe("Waiting for you: send the build to the store");
});

test("its last words stand for five minutes", () => {
  home([card("a", { state: "working" }, { attention: "working", residency: "hot", turnAt: at(90) })]);
  const says = (min: number, seq: number) => A.S.tasks.get("a")!.events.push({ seq, ts: at(min), stream: "task:a", origin: "task", kind: "task_event", body: { taskId: "a", role: "assistant", text: "Writing the price page." } } as never);
  says(80, 1);
  expect(storyOf(A.S.tasks.get("a")!).words).toBe("Working, nothing new for 1 h");
  says(12, 2);
  expect(storyOf(A.S.tasks.get("a")!).words).toBe("Working, nothing new for 12 min");
  says(2, 3);
  expect(storyOf(A.S.tasks.get("a")!).words).toBe("Writing the price page.");
});

test("Tasks opened is told once each time, to a home that keeps it", () => {
  home([]);
  const n = () => sent.filter((f) => f.t === "tasks_opened" && f.face === "list").length;
  A.homeCan = [];
  A.applyRoute({ name: "onhand" } as never);
  expect(n()).toBe(0);
  A.applyRoute({ name: "conv" } as never);
  A.homeCan = ["tasks_opened"];
  A.applyRoute({ name: "onhand" } as never);
  A.applyRoute({ name: "onhand" } as never);
  expect(n()).toBe(1);
  A.applyRoute({ name: "conv" } as never);
  A.applyRoute({ name: "onhand" } as never);
  expect(n()).toBe(2);
});

const pr = (n: number, more: object = {}) => ({ pr: `acme/app#${n}`, url: "", state: "open", at: "", standing: { at: "", title: "x", head: "a", checks: { total: 2, passed: 1, failed: ["unit"], pending: [] } }, ...more });
const waiter = (id: string, more: object = {}) => ({ waiterId: `w-${id}`, taskId: id, state: "armed", reason: "acme/app#482 to merge", check: { argv: ["x"] }, armedAt: at(20), nextLookAt: at(-5), ...more });
const under = (id: string) => rowSays(A.S.tasks.get(id)!, { room: "board", wide: true, cause: "pr:acme/app#482" });

test("under the shared line a row says only what is its own", () => {
  home(
    [
      card("own", waits, { prs: [pr(471, { next: "again" })] }),
      card("alone", waits),
      card("nobody", waits, { prs: [pr(472)], truth: { state: "waiting", wait: { name: "", key: "device:x" } } }),
      card("clash", waits, { prs: [pr(473, { standing: { at: "", title: "x", head: "a", mergeable: "conflicting", checks: { total: 1, passed: 1, failed: [], pending: [] } } })] }),
      card("more", { state: "waiting", wait: { name: "", key: "pr:acme/app#482", besides: true } }),
    ],
    [],
    [waiter("own"), waiter("alone"), waiter("clash"), waiter("more", { reason: "the bank to answer" })],
  );
  expect([under("own").sentence, under("own").facts.map((f) => f.words)]).toEqual(["", ["#471"]]);
  expect(under("alone").sentence).toBe(""); // never its title again, nor "no news"
  expect(under("nobody").sentence).toContain("nobody is on it yet");
  expect(under("more").sentence).toContain("the bank to answer");
  expect(rowSays(A.S.tasks.get("own")!, { room: "board" }).sentence).not.toBe(""); // on its own it still says it
});

test("a next look is never said as a time it comes back; how long it has waited is", () => {
  home([card("a", waits), card("b", waits), card("c", waits)], [], [waiter("a"), waiter("b", { waitedFrom: at(3 * 1440 + 5) }), waiter("c", { armedAt: undefined })]);
  const row = (id: string) => rowSays(A.S.tasks.get(id)!, { room: "board" });
  expect([row("a").time, !!row("a").long]).toEqual(["waiting 20 min", false]);
  expect([row("b").time, !!row("b").long]).toEqual(["waiting 3 days", true]);
  expect(row("c").time).toBe(""); // the records don't say
  for (const words of [headSay(""), headLine("")]) expect(words).not.toMatch(/back/);
});

test("a time somebody set is still said", () => {
  home([card("a", { state: "waiting", wait: { name: "" } })], [], [{ waiterId: "w", taskId: "a", state: "armed", reason: "Friday's price", at: at(-60), wakes: "task", armedAt: at(3000) }]);
  expect(waitNext(A.S.waiterFor("a")).text).toMatch(/^back /);
  expect(rowSays(A.S.tasks.get("a")!, { room: "board" }).long).toBeUndefined();
});

test("a thing is waited for, a clause until; Chinese has one way", () => {
  A.L = strings("en");
  expect([waitLine("a new commit"), waitLine("acme/app#7 to merge"), waitLine("CI is green")]).toEqual(["Waiting for a new commit", "Waiting for acme/app#7 to merge", "Waiting until CI is green"]);
  A.L = strings("zh");
  expect([waitLine("新的提交"), waitLine("acme/app#482")]).toEqual(["等新的提交", "等 acme/app#482"]);
});
