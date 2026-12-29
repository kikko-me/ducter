// D-PENDING-DOOR: what a week of the door says, read from the Log's own lines: counts, nothing else.
import { expect, test } from "bun:test";
import { readDoor, type DoorLine } from "../../../scripts/turn-door.ts";

const turn = (cause?: string, more: object = {}): DoorLine => ({ task: "t", kind: "task_event", role: "user", raw: { delivered: "turn", ...(cause ? { cause } : {}), ...more } });
const said: DoorLine = { task: "t", kind: "task_event", role: "assistant" };

test("starts by cause, what was held and why, turns begun with the last one not heard, and what a budget would have held", () => {
  const c = readDoor([
    turn(), said,
    turn("person"), said,
    ...[1, 2, 3].flatMap(() => [turn("news"), said]),
    turn("rhythm"), // the 4th in a row: over a budget of 3, and something came of it
    { task: "t", kind: "checkpoint" },
    turn("result"), said, // the one before said nothing
    { task: "t", kind: "task_event", role: "user", raw: { delivered: "turn", cause: "news", held: "asks_nothing" } },
    { task: "t", kind: "task_event", role: "system", raw: { waits: [4, 5], held: "stop" } },
    turn("answer"), said,
    turn("news"),
  ]);
  expect(c.started).toEqual({ none: 1, person: 1, news: 4, rhythm: 1, result: 1, answer: 1 });
  expect(c.held).toEqual({ asks_nothing: 1, stop: 2 });
  expect(c.notHeard).toEqual({ turns: 1, came: 0 });
  expect(c.budget).toEqual({ 3: { held: 2, came: 1 }, 6: { held: 0, came: 0 }, 10: { held: 0, came: 0 }, 20: { held: 0, came: 0 } });
});
