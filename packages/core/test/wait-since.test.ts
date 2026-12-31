// D1280: how long a task has waited for the same thing, from the Log's own waits.
import { expect, test } from "bun:test";
import type { Bodies } from "@ducter/protocol";
import { createWaitSince } from "../src/wait-since.ts";

const T0 = Date.parse("2026-12-29T08:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const w = (id: string, more: Partial<Bodies["waiter"]> = {}): Bodies["waiter"] => ({ waiterId: id, taskId: "t", reason: "acme/app#7 merges", state: "armed", ...more });
const check = { argv: ["gh", "pr", "view", "7", "--repo", "acme/app"] } as Bodies["waiter"]["check"];
/** [minute, id, how it goes, what it is] in order; what the last wait says it waits since, in minutes. */
function since(...es: [number, string, Bodies["waiter"]["state"], Partial<Bodies["waiter"]>?][]): number | undefined {
  const s = createWaitSince();
  for (const [m, id, state, more] of es) s.event(w(id, { ...more, state }), at(m));
  const [, id, , more] = es.at(-1)!;
  const from = s.from(w(id, more));
  return from === undefined ? undefined : (Date.parse(from) - T0) / 60_000;
}

test("one wait: since it began", () => expect(since([5, "a", "armed"])).toBe(5));
test("a time that ran out, a look, and the same wait again: still the first", () => {
  expect(since([0, "a", "armed", { at: at(60) }], [60, "a", "fired", { at: at(60) }], [63, "b", "armed", { at: at(120) }], [120, "b", "fired", { at: at(120) }], [121, "c", "armed", { at: at(180) }])).toBe(0);
});
test("the same pull request in other words and by another look is the same wait", () => {
  expect(since([0, "a", "armed", { check, reason: "the checks" }], [30, "a", "expired", { check, reason: "the checks" }], [31, "b", "armed", { reason: "Waiting for acme/app#7" }])).toBe(0);
});
test("what it waited for came: the next wait is a new one", () => expect(since([0, "a", "armed", { check }], [30, "a", "fired", { check }], [31, "b", "armed", { check }])).toBe(31));
test("it went back to work in between: a new one", () => expect(since([0, "a", "armed", { check }], [30, "a", "cancelled", { check }], [90, "b", "armed", { check }])).toBe(90));
test("something else: its own time", () => expect(since([0, "a", "armed"], [10, "b", "armed", { reason: "acme/app#71 merges" }])).toBe(10));
test("a second wait beside the first keeps the first's time until both are over", () => {
  expect(since([0, "a", "armed"], [500, "b", "armed"])).toBe(0);
  expect(since([0, "a", "armed"], [500, "b", "armed"], [501, "a", "cancelled"], [900, "c", "armed"])).toBe(0);
});
test("an end nobody began, twice over, and a wait of no task say nothing", () => {
  expect(since([0, "a", "fired"], [1, "a", "fired"])).toBeUndefined();
  expect(since([0, "a", "armed", { taskId: undefined }])).toBeUndefined();
});
