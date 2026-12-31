// D1153: which Keeps are Autos. A standing job outlives any one result; a task that comes back in
// rounds until its one thing is done is that task. The shapes are the ones the real Log holds.
import { afterEach, expect, test } from "bun:test";
import type { KeepBody } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { dutyOf } from "../src/keeps.ts";
import { truthOf } from "../src/truth.ts";
import { seedEnds, NOW } from "./fixtures/keeps-ends.ts";
import { tempDir, tick } from "./helpers.ts";

type In = Parameters<typeof dutyOf>[0];
const loop: In = { from: { kind: "loop", taskId: "t" }, wakes: [{ kind: "every", everyMs: 900_000 }] };
const at = "2026-12-20T00:00:00.000Z";
const cases: [string, In, "standing" | "following"][] = [
  ["a routine", { from: { kind: "routine", routineId: "r" }, wakes: [{ kind: "at", words: "9:00" }] }, "standing"],
  ["a routine about one pull request has no task of its own to stand as", { from: { kind: "routine", routineId: "r" }, wakes: [{ kind: "changes" }], pr: "a/b#1" }, "standing"],
  ["a helper, even one whose items end", { from: { kind: "helper", helperId: "h" }, wakes: [{ kind: "arrives" }], end: { at, said: "none", work: "Every pull request to merge" } }, "standing"],
  ["rounds until a pull request merges", { ...loop, end: { at, said: "until", sentence: "Ends when #1 merges", look: { kind: "pr", ref: "a/b#1", what: "merged" }, work: null } }, "following"],
  ["rounds with an end in the person's words only", { ...loop, until: "until it can merge" }, "following"],
  ["rounds on one pull request", { ...loop, pr: "a/b#1" }, "following"],
  ["rounds that carry one piece of work on: over when it says done (D1141)", { ...loop, end: { at, said: "none", work: "Review #1 to #9 and follow them to merge" } }, "following"],
  ["the same, its words read as work to keep going with", { ...loop, end: { at, said: "none", work: "Review what comes in" }, standing: at }, "standing"],
  ["its words changed since that reading", { ...loop, end: { at, said: "none", work: "Review #1" }, standing: at, editedAt: "2026-12-21T00:00:00.000Z" }, "following"],
  ["rounds that only look and tell, with no end", { ...loop, end: { at, said: "none", work: null } }, "standing"],
  ["rounds on a clock", { ...loop, wakes: [{ kind: "at", words: "9:00" }] }, "standing"],
  ["rounds from a file", { ...loop, spec: { repo: "a/b", path: "autos/x.md" } as KeepBody["spec"] }, "standing"],
  ["nobody read it yet", loop, "following"],
];
for (const [name, k, want] of cases) test(`duty: ${name}`, () => expect(dutyOf(k)).toBe(want));

const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

test("the home says it on every sheet, and a follower's task is its own row", async () => {
  const { dir } = tempDir();
  seedEnds(dir);
  const core = startCore({
    dataDir: dir,
    port: 0,
    batchMs: 5,
    clock: new FakeClock(Math.max(NOW, Date.now())),
    keeps: { endAsk: async (w) => (w.title.includes("#11230") ? { sentence: "#11230 合并时结束", look: { kind: "pr", ref: "nowledge-co/mem#11230", what: "merged" } } : { none: true }), endLook: async () => "open" },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  stops.push(() => core.stop());
  for (let i = 0; i < 60; i++) await tick();
  const sheets = core.keeps!.sheets(core.persona.id);
  const follow = sheets.find((k) => k.title.includes("#11230"))!;
  const auto = sheets.find((k) => k.title === "nowledge-co 自动 PR 评审")!;
  expect(follow.duty).toBe("following");
  expect(follow.purpose).toBeUndefined();
  expect(auto.duty).toBe("standing");
  expect(auto.purpose).toBeTruthy();
});

test("a follower the person paused waits for them to resume it: it never asks as a stop", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const card = { taskId: "t", title: "跟进 #12", attention: "blocked", residency: "parked", openedAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", place: { kind: "none" }, rounds: { everyMs: 900_000, paused: true } };
  expect(truthOf({ now, card: card as never }).state).toBe("waiting");
  expect(truthOf({ now, card: { ...card, rounds: undefined } as never }).state).toBe("stopped"); // D1286: it said nothing, so it asks nothing either
});
