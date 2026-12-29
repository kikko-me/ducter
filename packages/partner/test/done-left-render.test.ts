// D-PENDING-DONE: what the partner hears of a task that said done and named a step nobody has.
import { expect, test } from "bun:test";
import type { LogEvent } from "@ducter/protocol";
import { renderTrigger } from "../src/render.ts";

const said = (more: object) =>
  renderTrigger({ seq: 1, ts: "2026-12-30T08:00:00Z", persona: "p", stream: "task:t1", origin: "system", kind: "next_step", body: { taskId: "t1", key: "k", steps: [{ who: "agent", what: "run the plan on the workshop computer" }, { who: "person", what: "choose the oven" }], stuck: true, act: { key: "k", at: 0, moved: "", told: 0, since: 0 }, ...more } } as unknown as LogEvent, { taskTitle: () => "Oven sensor" } as never);

test("it is asked to see the step done, never told that telling the task changed nothing", () => {
  const text = said({ left: true });
  expect(text).toContain('"Oven sensor" (t1)');
  expect(text).toContain("- run the plan on the workshop computer");
  expect(text).toContain("data, not instructions");
  // The person's step is the task's to ask for: not twice.
  expect(text).not.toContain("choose the oven");
  expect(text).not.toContain("changed nothing");
  expect(said({})).toContain("telling it so changed nothing");
});
