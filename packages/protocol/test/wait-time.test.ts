// D1280: a wait promises a time only where one is really known. The Mac reads the same cases (waittime_test.go).
import { expect, test } from "bun:test";
import cases from "../fixtures/wait-time.json";
import { awaitedThing, comesAt, waitsSince } from "../src/wait-time.ts";

for (const c of cases.cases) test(c.why, () => expect(comesAt(c.wait as never, c.key) ?? "").toBe(c.comes));
test("it waits since it began to wait for the same thing, else since this wait, else nobody knows", () => {
  expect(waitsSince({ armedAt: "b", waitedFrom: "a" })).toBe("a");
  expect(waitsSince({ armedAt: "b" })).toBe("b");
  expect(waitsSince({})).toBeUndefined();
});
test("a thing is waited for, a clause until; when the form doesn't show it, until", () => {
  for (const r of cases.things.for) expect([r, awaitedThing(r)]).toEqual([r, true]);
  for (const r of cases.things.until) expect([r, awaitedThing(r)]).toEqual([r, false]);
});
