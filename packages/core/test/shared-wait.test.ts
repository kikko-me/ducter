// D1277: what a waiting task waits for, as a key, and the things three or more wait for: records alone.
import { describe, expect, test } from "bun:test";
import type { OnHand, TaskCard, WaiterView } from "@ducter/protocol";
import type { NextStep } from "../src/next-ask.ts";
import { withSharedWaits } from "../src/shared-wait.ts";

const card = (taskId: string, more: Partial<TaskCard> = {}): TaskCard =>
  ({ taskId, title: taskId, attention: "blocked", residency: "warm", place: { kind: "repo", device: "local" }, truth: { state: "waiting", wait: { name: `wait of ${taskId}` } }, ...more }) as unknown as TaskCard;
const pr = (ref: string, more: object = {}) => ({ pr: ref, url: "", state: "open", at: "", ...more }) as NonNullable<TaskCard["prs"]>[number];
const wait = (taskId: string, more: Partial<WaiterView>): WaiterView => ({ waiterId: `w-${taskId}`, taskId, state: "armed", reason: "", ...more }) as WaiterView;
function run(tasks: TaskCard[], waits: WaiterView[] = [], steps: Record<string, NextStep> = {}) {
  const o = { tasks, counts: {}, waiters: waits, truth: { needsYou: [], working: [], waiting: [], stopped: [], done: [], failed: [], asOf: 0, at: "" } } as unknown as OnHand;
  const out = withSharedWaits(o, { waiterOf: (id) => waits.find((w) => w.taskId === id), stepOf: (id) => steps[id] });
  return { causes: out.truth!.causes ?? [], key: (id: string) => out.tasks.find((c) => c.taskId === id)?.truth?.wait?.key, card: (id: string) => out.tasks.find((c) => c.taskId === id)! };
}
const three = ["a", "b", "c"];

describe("the key", () => {
  test("a wait's own check names its pull request, whatever its words say", () => {
    const r = run([card("a")], [wait("a", { reason: "the parser lands", check: { argv: ["gh", "pr", "view", "71", "--repo", "Acme/app", "--json", "state"] } })]);
    expect(r.key("a")).toBe("pr:acme/app#71");
  });
  test("a bare number counts only when the task holds that pull request; two named are no one thing", () => {
    expect(run([card("a")], [wait("a", { reason: "#71 is merged" })]).key("a")).toBeUndefined();
    expect(run([card("a", { prs: [pr("acme/app#71")] })], [wait("a", { reason: "#71 is merged" })]).key("a")).toBe("pr:acme/app#71");
    expect(run([card("a")], [wait("a", { reason: "acme/app#7 and acme/app#71 merge" })]).key("a")).toBeUndefined();
  });
  test("the next step that stands comes before the wait, and the limit before both", () => {
    const steps = { a: { who: "outside", what: "review", pr: "Acme/app#9" } } as Record<string, NextStep>;
    const w = wait("a", { reason: "acme/app#71 merges" });
    expect(run([card("a")], [w], steps).key("a")).toBe("pr:acme/app#9");
    expect(run([card("a")], [{ ...w, limit: { harness: "codex", resetKnown: false } }], steps).key("a")).toBe("limit:codex:local");
  });
  test("the person's step says so, with the step; it is never a shared cause", () => {
    const steps = Object.fromEntries(three.map((id) => [id, { who: "person", what: "pick the date" } as NextStep]));
    const r = run(three.map((id) => card(id)), [], steps);
    expect(r.card("a").truth?.wait).toEqual({ name: "wait of a", key: "person", yours: "pick the date" });
    expect(r.causes).toEqual([]);
  });
  test("only what waits has one: not at work, stopped by the person, paused rounds or in their terminal", () => {
    const prs = [pr("acme/app#1")];
    for (const more of [{ truth: { state: "working" } }, { truth: { state: "waiting", held: {} } }, { rounds: { paused: {} } }, { terminal: { at: "" } }]) expect(run([card("a", { prs, ...(more as object) })]).key("a")).toBeUndefined();
  });
});

describe("the shared cause", () => {
  const on71 = (id: string) => wait(id, { reason: "acme/app#71 merges" });
  test("from three up; the one that holds the most first", () => {
    expect(run([card("a"), card("b")], ["a", "b"].map(on71)).causes).toEqual([]);
    const away = ["d", "e", "f", "g"].map((id) => card(id, { reason: "device:asleep:studio" }));
    const r = run([...three.map((id) => card(id)), ...away], three.map(on71));
    expect(r.causes.map((c) => [c.key, c.tasks.length])).toEqual([["device:studio", 4], ["pr:acme/app#71", 3]]);
  });
  test("a pull request known to be merged or closed holds nobody", () => {
    const r = run([...three.map((id) => card(id)), card("z", { prs: [pr("Acme/app#71", { state: "merged" })], truth: { state: "done" } })], three.map(on71));
    expect(r.causes).toEqual([]);
    expect(r.key("a")).toBeUndefined();
  });
  test("whether anyone is on it is said only when the home knows", () => {
    const failed = { title: "Parser", at: "", checks: { total: 2, passed: 1, failed: ["unit"], pending: [] } };
    const with71 = (z: Partial<TaskCard>) => run([...three.map((id) => card(id)), card("z", z)], three.map(on71)).causes[0]!;
    expect(with71({ truth: { state: "working" }, prs: [pr("acme/app#71", { standing: failed })] })).toMatchObject({ what: "Parser", mend: "on" });
    expect(with71({ truth: { state: "stopped" }, prs: [pr("acme/app#71", { standing: failed })] }).mend).toBe("none");
    expect(with71({ truth: { state: "stopped" }, prs: [pr("acme/app#71", { standing: failed, next: "look" })] }).mend).toBeUndefined();
    expect(with71({ truth: { state: "stopped" }, prs: [pr("acme/app#71", { standing: { ...failed, checks: { ...failed.checks, failed: [], pending: ["unit"] } } })] }).mend).toBe("checks");
    expect(with71({}).mend).toBeUndefined();
  });
  test("the same check joins, words that only read alike never do; a row under another isn't counted", () => {
    const argv = ["curl", "-sf", "https://example.com/up"];
    expect(run(three.map((id) => card(id)), three.map((id) => wait(id, { reason: `site ${id}`, check: { argv } }))).causes).toMatchObject([{ kind: "check", what: "site a" }]);
    expect(run(three.map((id) => card(id)), three.map((id) => wait(id, { reason: "the site is up" }))).causes).toEqual([]);
    expect(run([card("a"), card("b"), card("c", { heldUnder: { ref: "", taskId: "a" } })], three.map(on71)).causes).toEqual([]);
  });
});
