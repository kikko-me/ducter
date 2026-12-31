import { expect, test } from "bun:test";
import type { PatchLine } from "@ducter/protocol";
import { endOf, longRuns } from "../src/long-runs.ts";
import { tellApart } from "../src/changes-page.tsx";

const run = (k: PatchLine["k"], n: number): PatchLine[] => Array.from({ length: n }, (_, i) => ({ k, text: `${k} ${i}` }));

test("a file rewritten whole shows the start of the old text and of the new, each saying what is left", () => {
  const rows = [...run("del", 400), ...run("add", 900)];
  const cuts = longRuns(rows);
  expect(cuts).toEqual([{ run: 0, from: 40, to: 400, k: "del" }, { run: 400, from: 480, to: 1300, k: "add" }]);
  // Its first screenful of rows reaches the end: nothing is behind a second button.
  expect(endOf(rows.length, cuts, 120)).toBe(1300);
  expect(longRuns(rows, { 400: 600 })[1]).toEqual({ run: 400, from: 1080, to: 1300, k: "add" });
  expect(longRuns(rows, { 0: 600, 400: 900 })).toEqual([]);
});

test("a new file, a short one and small blocks are cut by nothing but the page", () => {
  expect(longRuns(run("add", 5000))).toEqual([]);
  expect(longRuns([...run("del", 100), ...run("add", 100)])).toEqual([]);
  const many = Array.from({ length: 60 }, () => [...run("ctx", 6), ...run("del", 3), ...run("add", 3)]).flat();
  expect(longRuns(many)).toEqual([]);
  expect(endOf(many.length, [], 120)).toBe(120);
});

test("files of one name are told apart by the shortest folder that does it", () => {
  const f = (...p: string[]) => tellApart(p.map((path) => ({ path })));
  expect([...f("api/users/index.ts", "web/users/index.ts", "web/main.ts")]).toEqual([["api/users/index.ts", "api/users"], ["web/users/index.ts", "web/users"]]);
  expect([...f("src/net/mod.rs", "src/disk/mod.rs", "mod.rs")]).toEqual([["src/net/mod.rs", "net"], ["src/disk/mod.rs", "disk"]]);
  expect([...f("a/index.ts", "b/a/index.ts")]).toEqual([["a/index.ts", "a"], ["b/a/index.ts", "b/a"]]);
});
