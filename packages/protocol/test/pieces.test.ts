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
test("only what somebody said is under Now; the rest is begun, and a look is one only at what is made", () => {
  const r = foldPieces(emptyPieces(), { taskId: "t", by: "read", list: "shown", changes: [{ id: "p1", name: "a", state: "doing" }, { id: "p2", name: "b", state: "doing" }, { id: "p3", name: "c", state: "made" }, { id: "p4", name: "d", state: "failed" }, { id: "p5", name: "e" }] }, "2026-12-29T00:00:00Z");
  const now = (...x: { id: string; checking?: boolean }[]) => taskListView("t", r, { rest: "working", now: x }).items.filter((i) => i.at === "now").map((i) => [i.name, !!i.checking]);
  expect([now(), now({ id: "p2" }, { id: "p3", checking: true }), now({ id: "p1", checking: true })]).toEqual([[], [["b", false], ["c", true]], [["a", false]]]);
  expect(taskListView("t", r, { rest: "working" })).toMatchObject({ begun: 4, items: [{ at: "begun" }, { at: "begun" }, { at: "begun" }, { at: "begun" }, { name: "e", at: "next" }] });
});
test("ticked again after it was taken back is no step on; the newest word on whether it goes on holds", () => {
  const at = (n: number) => `2026-12-29T0${n}:00:00Z`;
  const step = (r: ReturnType<typeof emptyPieces>, n: number, e: object) => foldPieces(r, { taskId: "t", by: "read", changes: [], ...e }, at(n));
  let r = step(emptyPieces(), 1, { changes: [{ id: "p1", name: "a", state: "closed" }], will: { go: false, seq: 9, at: at(1) } });
  r = step(step(r, 2, { changes: [{ id: "p1", state: "doing" }], will: { go: true, seq: 5, at: at(0) } }), 3, { changes: [{ id: "p1", state: "closed" }] });
  expect([r.movedAt, r.pieces[0]!.ticks, r.will!.go]).toEqual([at(1), 2, false]);
});
