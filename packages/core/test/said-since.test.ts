// D1277: whatever the person says to a task after a Go, by whichever door, ends what that Go still allowed; so does
// the task going on somewhere else. Fakes only; names and words are made up.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { TURN_CAUSES } from "@ducter/protocol/src/turn-door.ts";
import { startCore } from "../src/core.ts";
import { actOf, mayBeTheirs } from "../src/said-since.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const rest = () => new Promise((r) => setTimeout(r, 40));

type Core = ReturnType<typeof startCore>;
function home() {
  const t = tempDir();
  const world = { fails: false };
  const pushes: string[] = [];
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5 });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch: async (taskId: string) => {
      pushes.push(taskId);
      if (world.fails) return { ok: false, message: "GitHub didn't take it." };
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "runner", text: "Pushed fix/one.", raw: { effect: "outside", what: "push", ref: "fix/one", to: "acme/widget" } } });
      return { ok: true, message: "Pushed fix/one.", ref: "fix/one", sha: "4f1c2d9e8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e" };
    },
    openPr: async () => ({ ok: false, message: "no" }),
  } as unknown as Runner);
  return { core, pushes, world };
}
function open(core: Core, taskId: string, place: Bodies["task_open"]["place"] = { kind: "none" }) {
  core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: "Fix the widget", project: "", place, harness: "codex", brief: "Fix it", untrusted: { from: ["agent"] } } as Bodies["task_open"] });
  core.tasks.setState(taskId, "working", "hot");
}
const cardsOf = (core: Core, taskId: string) => core.log.read({ stream: "channel", kinds: ["decision"], limit: 5000 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === taskId);
function asks(core: Core, taskId: string, extra: object = {}): Bodies["decision"] | undefined {
  const n = cardsOf(core, taskId).length;
  core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "needs_input", summary: "Fixed.", evidence: [], questions: [{ id: "q", text: "Push the fix?", blocking: true, default: "Push", reversible: true, step: "branch_push", repoDir: `/s/${taskId}/widget`, branch: "fix/one", to: "acme/widget", ...extra }] } });
  return cardsOf(core, taskId)[n];
}
const line = (taskId: string, b: Partial<Bodies["task_event"]>) => ({ stream: `task:${taskId}`, origin: "task" as const, kind: "task_event" as const, body: { taskId, role: "user" as const, text: "Wait with that.", ...b } as Bodies["task_event"] });

const noted = (taskId: string, raw: object) => ({ stream: `task:${taskId}`, origin: "task" as const, kind: "task_event" as const, body: { taskId, role: "system" as const, from: "runner" as const, raw } as Bodies["task_event"] });

/** Every door their words and acts come by, as each writes the Log. */
const DOORS: Record<string, (core: Core, taskId: string) => void> = {
  "typed in the task": (c, t) => c.log.append(line(t, { from: "user", raw: { delivered: "steered", cause: "person" } })),
  "said in the conversation, the task named with @": (c, t) => c.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Don't push the widget any more.", refs: [{ kind: "task", id: t, label: "Fix the widget" }] } }),
  "said to another partner, the task named with @": (c, t) => c.log.append({ stream: "channel:work", origin: "user", kind: "user_msg", body: { text: "Don't push the widget any more.", refs: [{ kind: "task", id: t, label: "Fix the widget" }] } }),
  "a reply in the conversation to a line about it": (c, t) => c.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "Not any more.", reply: { seq: 1, from: "partner", kind: "message", quote: "Pushed.", ts: "2026-12-31T00:00:00Z", taskIds: [t] } } }),
  "passed on by the partner": (c, t) => c.log.append(line(t, { from: "partner", conversation: true, raw: { delivered: "steered", cause: "partner" } })),
  "asked for through a hand-off": (c, t) => c.log.append(line(t, { from: "partner", raw: { delivered: "steered", cause: "person" } })),
  "the owner's word in an Auto's thread": (c, t) => c.log.append(line(t, { from: "partner", raw: { delivered: "steered", cause: "answer", answer: true, kept: true } })),
  "waiting in the task's line": (c, t) => c.log.append({ stream: `task:${t}`, origin: "task", kind: "task_held", body: { taskId: t, held: [{ id: "h1", text: "Wait with that.", at: "2026-12-31T08:00:00Z" }] } }),
  "said in the conversation, straight to the task": (c, t) => c.log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq: 1, taskId: t, by: "read" } }),
  "an answer to another of its questions": (c, t) => c.decisions.decide(asks(c, t, { id: "q2", step: undefined, text: "Which colour?" })!.decisionId, "reply", "Blue, and wait."),
  "Not now on another of its cards": (c, t) => c.decisions.decide(asks(c, t, { id: "q2", step: undefined, text: "Go on with the rest?" })!.decisionId, "hold"),
  "a change to what was agreed": (c, t) => c.log.append({ stream: `task:${t}`, origin: "user", kind: "agreed", body: { taskId: t, id: "a1", text: "Wait" } } as never),
  "a Stop, gone on from since": (c, t) => [true, false].forEach((stands) => c.log.append(noted(t, { stands }))),
  "ending it, taken up again since": (c, t) => c.log.append(noted(t, { endedByPerson: true })),
  "a move to another computer and back": (c, t) => (open(c, t, { kind: "none", device: "w2" }), open(c, t)),
  "a button nobody has built yet": (c, t) => c.log.append({ ...noted(t, { did: "task_shake" }), origin: "user" }),
  "somebody else's words handed to it": (c, t) => c.log.append(line(t, { from: "ducter", raw: { delivered: "steered", cause: "handover" } })),
  "a door nobody has built yet": (c, t) => c.log.append(line(t, { from: "ducter", raw: { delivered: "steered", cause: "shouted" } })),
};
for (const [door, says] of Object.entries(DOORS))
  for (const failed of [true, false])
    test(`${door}: a Go ${failed ? "whose push failed" : "that covered later pushes"} covers nothing more`, async () => {
      const { core, pushes, world } = home();
      open(core, "t1");
      world.fails = failed;
      core.decisions.decide(asks(core, "t1", failed ? {} : { laterPushes: true })!.decisionId, "go");
      await rest();
      says(core, "t1");
      world.fails = false;
      const n = pushes.length;
      expect(asks(core, "t1")).toBeDefined();
      await rest();
      expect(pushes.length).toBe(n);
    });

for (const failed of [true, false]) test(`what isn't theirs leaves the Go standing (${failed ? "a failed push" : "later pushes"})`, async () => {
  const { core, pushes, world } = home();
  open(core, "t1");
  world.fails = failed;
  core.decisions.decide(asks(core, "t1", failed ? {} : { laterPushes: true })!.decisionId, "go");
  await rest();
  core.log.append(line("t1", { from: "ducter", raw: { delivered: "steered", cause: "answer", answer: true } }));
  core.log.append(line("t1", { from: "partner", raw: { delivered: "steered", cause: "news" } }));
  core.log.append(line("t1", { from: "runner", raw: { delivered: "steered", cause: "nudge" } }));
  core.log.append({ stream: "task:t1", origin: "task", kind: "task_held", body: { taskId: "t1", held: [] } });
  core.log.append(line("t2", { from: "user" }));
  world.fails = false;
  const n = pushes.length;
  expect(asks(core, "t1")).toBeUndefined();
  await rest();
  expect(pushes.length).toBe(n + 1);
});

for (const [what, place] of [
  ["another computer", { kind: "none", device: "w2" }],
  ["another folder", { kind: "repo", device: "local", repoPath: "/r/other", branch: "fix/one" }],
] as const)
  test(`the task went on in ${what}: asked again`, async () => {
    for (const failed of [true, false]) {
      const { core, pushes, world } = home();
      open(core, "t1");
      world.fails = failed;
      core.decisions.decide(asks(core, "t1", failed ? {} : { laterPushes: true })!.decisionId, "go");
      await rest();
      open(core, "t1", place as never);
      world.fails = false;
      const n = pushes.length;
      expect(asks(core, "t1")).toBeDefined();
      await rest();
      expect(pushes.length).toBe(n);
    }
  });

test("a line's cause is known not to be theirs, or it is theirs", () => {
  const theirs = (from: string, cause?: string) => mayBeTheirs({ taskId: "t", role: "user", from, raw: { cause } } as never);
  expect(TURN_CAUSES.filter((c) => theirs("ducter", c))).toEqual(["person", "answer", "compact"]);
  for (const c of [...TURN_CAUSES, undefined, "new"]) expect(theirs("user", c)).toBe(true);
  expect([theirs("partner"), theirs("ducter"), theirs("runner")]).toEqual([true, false, false]);
});
