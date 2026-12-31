// D1280: a wait promises a time only where one is really known. The Mac reads the same cases (waittime_test.go).
import { expect, test } from "bun:test";
import cases from "../fixtures/wait-time.json";
import { comesAt, waitForm, waitsSince } from "../src/wait-time.ts";

for (const c of cases.cases) test(c.why, () => expect(comesAt(c.wait as never, c.key) ?? "").toBe(c.comes));
test("it waits since it began to wait for the same thing, else since this wait, else nobody knows", () => {
  expect(waitsSince({ armedAt: "b", waitedFrom: "a" })).toBe("a");
  expect(waitsSince({ armedAt: "b" })).toBe("b");
  expect(waitsSince({})).toBeUndefined();
});
for (const [form, reasons] of Object.entries(cases.forms))
  test(`what is awaited, said as a ${form}`, () => {
    for (const r of reasons) expect([r, waitForm(r) as string]).toEqual([r, form]);
  });
