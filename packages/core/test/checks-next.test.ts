// D1260: "nobody is on it yet" is only said of a pull request with failed checks when no task has a turn, a wait
// or a next step for it. Every name is made up.
import { expect, test } from "bun:test";
import type { OwnedStanding, TaskCard, WaiterView } from "@ducter/protocol";
import { checksNext } from "@ducter/protocol/src/failing-checks.ts";
import { withChecksNext } from "../src/checks-next.ts";

const PR = "acme/app#42";
const at = "2026-12-28T08:00:00Z";
type Checks = NonNullable<OwnedStanding["checks"]>;
const failing = (pr: string, checks: Partial<Checks> = {}) => ({ pr, url: "", state: "open", at, standing: { at, head: "aaa", checks: { total: 3, passed: 2, failed: ["lint"], pending: [], ...checks } } });
const card = (taskId: string, over: object = {}) => ({ taskId, attention: "blocked", truth: { state: "waiting" }, prs: [failing(PR)], ...over }) as unknown as TaskCard;
const wait = (taskId: string, reason: string, over: object = {}) => ({ waiterId: "w", taskId, reason, state: "armed", ...over }) as unknown as WaiterView;
const says = (cards: TaskCard[], waits: WaiterView[] = [], step: (id: string, pr: string) => boolean = () => false, pr = PR) => checksNext(pr, withChecksNext(cards, waits, step));

test("nobody: no turn, no wait, no next step", () => {
  expect(says([card("a")])).toBe("none");
  expect(says([card("a")], [wait("a", "CI ends", { state: "fired" })])).toBe("none");
  expect(says([card("a")], [wait("b", "CI ends")])).toBe("none"); // another task's wait
});

test("a wait of its own is a look to come, for the pull request it is about", () => {
  expect(says([card("a")], [wait("a", "CI ends")])).toBe("look");
  expect(says([card("a")], [wait("a", "checks", { check: { argv: ["gh", "pr", "checks", "42"] } })])).toBe("look");
  expect(says([card("a")], [wait("a", "#43 is merged")])).toBe("none");
  const two = card("a", { prs: [failing(PR), failing("acme/app#43")] });
  expect(says([two], [wait("a", "#43 is merged")])).toBe("none");
  expect(says([two], [wait("a", "#43 is merged")], undefined, "acme/app#43")).toBe("look");
  expect(says([two], [wait("a", "an hour is over")])).toBe("none"); // of two, it doesn't say which
});

test("a check that failed and runs once more is a rerun; one still to end for the first time is not", () => {
  expect(says([card("a", { prs: [failing(PR, { pending: ["unit"], again: ["unit"] })] })])).toBe("again");
  expect(says([card("a", { prs: [failing(PR, { pending: ["unit"] })] })])).toBe("look");
});

test("a next step for it, and rounds, count; a task at work comes first", () => {
  expect(says([card("a")], [], (id, pr) => id === "a" && pr === PR)).toBe("look");
  expect(says([card("a", { rounds: { nextAt: at } })])).toBe("look");
  expect(says([card("a", { prs: [failing(PR, { pending: ["unit"], again: ["unit"] })] }), card("b", { truth: { state: "working" }, attention: "working" })])).toBe("on");
});

test("a reviewer's wait, a stopped task's and a let-go pull request don't count", () => {
  expect(says([card("a"), card("r", { role: { as: "review" } })], [wait("r", "CI ends")])).toBe("none");
  expect(says([card("a", { truth: { state: "stopped", left: true } })], [wait("a", "CI ends")])).toBe("none");
  expect(says([card("a", { prs: [{ ...failing(PR), letGo: { why: "duplicate", at } }] })], [wait("a", "CI ends")])).toBe("none");
});
