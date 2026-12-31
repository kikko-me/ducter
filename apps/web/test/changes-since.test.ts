// D1285: 你看过之后: what is worth reading again, when there is a choice to make, and when all of it was seen.
import { expect, test } from "bun:test";
import type { WbChange, WbLook } from "@ducter/protocol/src/workbench.ts";
import { allSeen, movedOn, toRead } from "../src/changes-since.ts";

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

test("all seen: each file read by hand, as it is now, on this visit or before it", () => {
  const files = [f("a"), f("b"), f("bun.lock", { made: "lock" })];
  expect(allSeen(files, 0, undefined, new Map([["a", "v-a"]]))).toBe(false);
  expect(allSeen(files, 0, undefined, new Map([["a", "v-a"], ["b", "v-b"]]))).toBe(true);
  expect(allSeen(files, 0, undefined, new Map([["a", "v-a"], ["b", "older"]]))).toBe(false);
  expect(allSeen(files, 0, look({ changed: ["b"] }), new Map())).toBe(false);
  expect(allSeen(files, 0, look({ changed: ["b"] }), new Map([["b", "v-b"]]))).toBe(true);
  expect(allSeen(files, 3, look(), new Map())).toBe(false); // some aren't even listed
  expect(allSeen([f("bun.lock", { made: "lock" })], 0, look(), new Map())).toBe(false);
  expect(allSeen([f("a", { version: undefined })], 0, look(), new Map())).toBe(false); // an older computer can't say
});
