// D1232: a turn that only waits for the person's answer to a permission question holds a night like any
// turn, for 12 hours. Its request ends with the agent's process, so after the restart the agent is told that nobody
// answered, and asks again: one card, never a yes by itself.
import { afterEach, expect, test } from "bun:test";
import type { Bodies } from "@ducter/protocol";
import type { HarnessPort, HarnessSession, Partner } from "@ducter/protocol/src/internal.ts";
import { createRunner } from "../../runner/src/index.ts";
import { startCore } from "../src/core.ts";
import { realSys } from "../src/update.ts";
import { fromNoon, tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const until = async (what: string, ok: () => unknown) => {
  for (let i = 0; i < 300 && !ok(); i++) await Bun.sleep(10);
  if (!ok()) throw new Error(`never: ${what}`);
};

/** An agent that asks before the step, each time it is given a turn. */
function agent() {
  const sent: string[] = [];
  const answers: string[] = [];
  let busy = false;
  let ask = (_: object) => {};
  let open: object | undefined;
  const session = {
    id: "s1", canSteer: true, busy: () => busy,
    send: async (x: string) => {
      sent.push(x), (busy = true);
      setTimeout(() => ask((open = { title: "Run the migration?", options: [{ id: "a", name: "Allow", kind: "allow_once" }] })), 10);
    },
    interrupt: async () => {}, close: async () => {},
    pendingPermission: () => open,
    onPermission: (f: (p: object) => void) => void (ask = f),
    answerPermission: async (w: string) => (answers.push(w), (open = undefined), true),
    async *events() {
      await new Promise(() => {});
    },
  } as unknown as HarnessSession;
  return { sent, answers, session };
}

test("held for 12 hours; after the restart the agent asks again, and the answer reaches it", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  let at = Date.now();
  let restarts = 0;
  const boot = async (version: string, a: ReturnType<typeof agent>) => {
    const core = startCore({
      dataDir: t.dir, port: 0, batchMs: 5,
      deviceProbes: { cua: async () => ({ missing: "test" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
      update: {
        sys: { ...realSys, now: fromNoon() },
        fetch: async () => new Response(JSON.stringify({ tag_name: "v0.0.32" })), how: "self", version, autoEveryMs: 0, graceMs: 20,
        run: async (i) => (await i.settle?.()) ?? (restarts++, { ok: true, restarting: true, target: "/x" }),
      },
      agents: { autoEveryMs: 0 },
      updateAll: { tickMs: 20, nightEveryMs: 40 },
    });
    core.setPartner({ onTrigger: () => {} } as Partner);
    const runner = createRunner(core, { harness: { start: async () => a.session, available: async () => [] } as unknown as HarnessPort, parkIdleMs: 0, now: () => new Date(at) });
    core.setRunner(runner);
    return { core, runner, stop: async () => (await runner.dispose(), await core.stop()) };
  };
  const one = agent();
  const a = await boot("0.0.31", one);
  const { taskId } = await a.runner.openTask({ persona: "default", title: "t", brief: "b", harness: "claude-code" });
  await until("it asks", () => a.core.tasks.get(taskId)?.pendingDecisionId);
  const first = a.core.tasks.get(taskId)!.pendingDecisionId!;
  expect(a.runner.cut!()).toEqual({ turn: [taskId], background: [], asking: [] });
  await a.core.release.check(true);
  a.core.settings.set({ autoUpdate: true, quiet: { start: "00:00", end: "23:59", tz: "UTC" } } as never);
  await Bun.sleep(250);
  expect(restarts).toBe(0);
  at += 12 * 3600_000;
  expect(a.runner.cut!()).toEqual({ turn: [], background: [], asking: ["local"] });
  await until("the night's update", () => restarts === 1);
  await a.stop();

  const two = agent();
  const b = await boot("0.0.32", two);
  stops.push(b.stop);
  await until("it asks again", () => ((d) => d && d !== first)(b.core.tasks.get(taskId)?.pendingDecisionId));
  expect(two.sent).toHaveLength(1);
  expect(two.sent[0]).toContain("Run the migration?");
  expect(two.sent[0]).toContain("Nobody answered it, so it is not granted");
  expect(b.core.tasks.get(taskId)!.attention).toBe("needs_you");
  const over = b.core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["decision_resolved"] }).map((e) => e.body as Bodies["decision_resolved"]);
  expect(over.filter((x) => x.decisionId === first)).toMatchObject([{ by: "ended", option: "hold" }]); // one card, not two
  await b.runner.send(taskId, "Allow", undefined, "user");
  expect(two.answers).toEqual(["Allow"]);
});
