// The list as clients get it, and what its Log lines say; the Go twin reads the same file (protocol/pieces_test.go).
import { expect, test } from "bun:test";
import { said, screens, text } from "../fixtures/pieces-cases.ts";
import { emptyPieces, foldPieces, listSaid, taskListView } from "../src/pieces.ts";

test("pieces.json is what the code makes", async () => {
  expect(await Bun.file(new URL("../fixtures/pieces.json", import.meta.url)).text()).toBe(text());
});
test("the numbers on every screen are its things", () => {
  for (const [name, s] of Object.entries(screens)) if ("list" in s) expect([name, s.list.items.filter((i) => i.at === "done").length, s.list.items.length]).toEqual([name, s.list.done, s.list.done + s.list.left]);
  expect([screens.day4.list.done, screens.day4.list.left, screens.change.list.done, screens.end.list.left]).toEqual([10, 18, 9, 0]);
});
test("what a line says", () => {
  for (const c of said) expect(listSaid(c)).toEqual(c.want as never);
});
test("a thing let go leaves the list and the count, and what waited for it can start", () => {
  const r = foldPieces(emptyPieces(), { taskId: "t", by: "read", list: "shown", changes: [{ id: "p1", name: "a", state: "gone" }, { id: "p2", name: "b", after: ["p1"] }] }, "2026-12-29T00:00:00Z");
  expect(taskListView("t", r, { rest: "working" })).toMatchObject({ done: 0, left: 1, items: [{ name: "b", at: "next" }] });
  expect(taskListView("t", r, { rest: "working" }).items[0]!.after).toBeUndefined();
});
