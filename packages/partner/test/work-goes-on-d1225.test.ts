// D1225: what the partner reads when a goal gets nowhere, or a day somebody named for work has come:
// look into it and change something first; the person is asked only when it can't go on without them.
import { expect, test } from "bun:test";
import type { LogEvent } from "@ducter/protocol";
import { renderTrigger, type RenderCtx } from "../src/render.ts";

const say = (kind: string, body: object) => renderTrigger({ seq: 9, ts: "2026-12-29T10:00:00.000Z", persona: "p", stream: "task:t1", origin: "system", kind, body } as LogEvent, { taskTitle: () => "the app" } as unknown as RenderCtx);

test("a goal with no progress is the partner's to change; the cap still goes to the person", () => {
  const stuck = say("until", { taskId: "t1", condition: "it can go out", maxTries: 20, state: "stopped", stop: "no_progress" });
  expect(stuck).toContain("find what holds it");
  expect(stuck).toContain("Only when it can't go on without the user");
  expect(stuck).not.toContain("It now needs the user");
  expect(say("until", { taskId: "t1", condition: "it can go out", maxTries: 20, state: "stopped", stop: "max" })).toContain("It now needs the user");
});

test("a day that came is said as a reading that may be wrong, and as no end", () => {
  const day = say("keep_stuck", { keepId: "kp1", title: "the app", held: "", due: { at: "2026-12-29T00:00:00.000Z", sentence: "ends on Dec 29" }, n: 2, since: "2026-12-28T00:00:00.000Z", taskId: "t1", wakes: [], reports: [{ at: "2026-12-29T09:00:00.000Z", text: "Six screens of eleven." }] });
  expect(day).toContain("It may have read wrong");
  expect(day).toContain("goes on; nothing was stopped");
  expect(day).toContain("Six screens of eleven.");
});

test("a goal stuck for the third time is asked about, with what holds it", () => {
  const e = say("until", { taskId: "t1", condition: "it can go out", maxTries: 20, state: "stopped", stop: "no_progress", asks: "the signing key is missing" });
  for (const x of ["the signing key is missing", "Ask them once", "what they can do about it"]) expect(e).toContain(x);
});

test("a day that came brings the person's own words, and lets it stop the work when they say so", () => {
  const e = say("keep_stuck", { keepId: "kp1", title: "the app", held: "", due: { at: "2026-12-29T00:00:00.000Z", sentence: "ends on Dec 29", said: "Stop on Dec 29, whatever is left." }, n: 0, since: "2026-12-28T00:00:00.000Z", wakes: [], reports: [] });
  expect(e).toContain("Stop on Dec 29, whatever is left.");
  expect(e).toContain("stop it");
});
