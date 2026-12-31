// D1285: 你看过之后: what is worth reading again, when there is a choice to make, and when all of it was seen.
import { expect, test } from "bun:test";
import type { WbChange, WbLook } from "@ducter/protocol/src/workbench.ts";
import { movedOn, notReached, toRead } from "../src/changes-since.ts";

const f = (path: string, more: Partial<WbChange> = {}): WbChange => ({ path, status: "modified", version: `v-${path}`, ...more });
const look = (l: Partial<WbLook> = {}): WbLook => ({ at: "2027-01-01T20:58:00Z", changed: [], fresh: [], unseen: [], gone: [], ...l });

test("a choice only when the change moved on; files never got to are not it", () => {
  expect(movedOn(undefined)).toBe(false);
  expect(movedOn(look({ unseen: ["a"] }))).toBe(false);
  for (const k of ["changed", "fresh", "gone"] as const) expect(movedOn(look({ [k]: ["a"] }))).toBe(true);
});

test("since: what changed, what is new and what was never read, in the order to read; closed files only when they changed", () => {
  const files = [f("a"), f("b"), f("c"), f("bun.lock", { made: "lock" }), f("x", { alike: 0 }), f("gone", { status: "deleted" })];
  const { read, same } = toRead(files, look({ changed: ["c", "x"], unseen: ["a", "bun.lock", "gone"] }));
  expect(read.map((x) => x.path)).toEqual(["a", "c", "x"]);
  expect(same.map((x) => x.path)).toEqual(["b", "bun.lock", "gone"]);
});

test("not reached: files read by hand whose end was never on the screen as they are now, on this visit or before it", () => {
  const files = [f("a"), f("b"), f("bun.lock", { made: "lock" })];
  const left = (...x: Parameters<typeof notReached>) => notReached(...x)?.map((v) => v.path);
  expect(left(files, 0, undefined, new Map([["a", "v-a"]]))).toEqual(["b"]);
  expect(left(files, 0, undefined, new Map([["a", "v-a"], ["b", "v-b"]]))).toEqual([]);
  expect(left(files, 0, undefined, new Map([["a", "v-a"], ["b", "older"]]))).toEqual(["b"]);
  expect(left(files, 0, look({ changed: ["b"] }), new Map())).toEqual(["b"]);
  expect(left(files, 0, look({ changed: ["b"] }), new Map([["b", "v-b"]]))).toEqual([]);
  expect(left(files, 0, look({ unseen: ["bun.lock"] }), new Map(), () => false)).toEqual(["bun.lock"]); // they opened it
});

test("what can't be told is never said: a list cut short, an older computer, only closed files", () => {
  expect(notReached([f("a")], 3, look(), new Map())).toBeUndefined();
  expect(notReached([f("bun.lock", { made: "lock" })], 0, look(), new Map())).toBeUndefined();
  expect(notReached([f("a", { version: undefined })], 0, look(), new Map())).toBeUndefined();
  // One file without a version among others is shown, not called the same.
  expect(toRead([f("a"), f("b", { version: undefined })], look({ changed: ["a"] })).read.map((x) => x.path)).toEqual(["a", "b"]);
});
