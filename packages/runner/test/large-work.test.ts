// D1250: a task that says what its work is made of is told, once, how to go about work of that size.
import { expect, test } from "bun:test";
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { CoreApi } from "@ducter/protocol/src/internal.ts";
import { isLarge, LARGE_WORK, largeWorkAgain, lastThings, thingsOf } from "@ducter/protocol/src/large-work.ts";
import { registerTaskTools } from "../src/tools.ts";

type Tool = (args: unknown, ctx: { taskId: string }) => Promise<string>;
function setup() {
  const log: LogEvent[] = [];
  const tools = new Map<string, Tool>();
  const core = {
    tasks: { get: () => undefined },
    log: {
      append: (e: object) => log.push({ seq: log.length + 1, ts: "", ...e } as LogEvent),
      read: (q: { stream: string; kinds: string[] }) => log.filter((e) => e.stream === q.stream && q.kinds.includes(e.kind)),
    },
    mcp: { register: (_: string, name: string, _d: string, _s: unknown, run: Tool) => tools.set(name, run) },
  };
  registerTaskTools(core as unknown as CoreApi);
  return { log, save: (args: object, taskId = "t1") => tools.get("checkpoint")!(args, { taskId }) };
}

const FIVE = ["add", "list", "edit", "budget", "csv"];

test("the first large list is answered with how to go about it, later ones and other notes are not", async () => {
  const { save, log } = setup();
  expect(await save({ text: "begun" })).toBe("Checkpoint saved.");
  expect(await save({ text: "one", things: ["the flag"] })).toBe("Checkpoint saved."); // one thing is no list
  expect(await save({ text: "seen", things: FIVE })).toBe(`Checkpoint saved.\n\n${LARGE_WORK}`);
  expect(await save({ text: "more", things: [...FIVE, "import"] })).toBe("Checkpoint saved.");
  expect(await save({ text: "less", things: ["add"] })).toBe("Checkpoint saved.");
  expect(await save({ text: "again", things: FIVE })).toBe("Checkpoint saved."); // told once
  expect(await save({ text: "another task", things: ["a", "b", "c", "d", "e"] }, "t2")).toContain(LARGE_WORK);
  // Naming says nothing about done: checkpoints are all that was written.
  expect(new Set(log.map((e) => e.kind))).toEqual(new Set(["checkpoint"]));
});

test("the last list holds: added, merged and dropped by giving the whole list again", async () => {
  const { save, log } = setup();
  await save({ text: "a", things: ["add", "list", "csv"] });
  await save({ text: "b", things: ["add and list", "csv"] });
  await save({ text: "c" }); // a note without a list changes nothing
  expect(lastThings(log)).toEqual(["add and list", "csv"]);
  expect((log[2]!.body as Bodies["checkpoint"]).things).toBeUndefined();
});

test("what isn't a list of names is left out", () => {
  expect(thingsOf("add, list")).toEqual([]);
  expect(thingsOf([" add ", "add", 3, "", "list\n all"])).toEqual(["add", "list all"]);
});

test("work of a few things gets nothing heavier: the names are kept, the answer is any checkpoint's, a new session is told nothing more", async () => {
  const { save, log } = setup();
  for (const things of [["fix the crash", "update the page"], ["a", "b", "c", "d"]]) expect(await save({ text: "x", things })).toBe("Checkpoint saved.");
  expect(lastThings(log)).toEqual(["a", "b", "c", "d"]);
  expect(largeWorkAgain(log)).toBe("");
  expect([isLarge(["a", "b", "c", "d"]), isLarge(FIVE)]).toEqual([false, true]);
  await save({ text: "y", things: FIVE });
  await save({ text: "z", things: ["add and list", "edit", "budget and csv"] }); // merged: it was told, and is told again
  expect(largeWorkAgain(log)).toBe(`${LARGE_WORK}\nThe things, as you last named them: add and list; edit; budget and csv.`);
});
