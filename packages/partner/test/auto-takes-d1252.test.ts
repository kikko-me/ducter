// D1252, the partner's side: work the person's own task hands to an Auto of theirs needs no partner turn,
// and what the partner still does about hand-overs is right: every one that handed an item hears its
// outcome, an answer in words ties the task to the hand-over, no offer that would promise nothing, and a
// wait is said with its reason. The Auto's own side is core/test/auto-takes-d1252.test.ts.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, TaskCard } from "../../protocol/src/index.ts";
import { createAutoTake, type AutoTake } from "../../core/src/auto-take.ts";
import { createHandoffs, type Handoffs } from "../../core/src/handoffs.ts";
import { createHelpers } from "../../core/src/helpers.ts";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner, type Script } from "./fakes.ts";

const NAME = "PR Babysitter";
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops) s();
  stops = [];
});

async function setup(script: Script, o: { takes?: boolean; daily?: number; life?: () => "on" | "paused" | "stopped"; bridge?: boolean } = {}) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-d1252-")));
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  const helpers = createHelpers({ dataDir: fc.core.dataDir, partnerName: () => "Ducter", home: () => "home", link: () => ({ connectAs: async (id) => ({ ok: true, context: id, connectionId: `c-${id}`, spaceId: "s" }), revokeConnection: async () => true }) });
  (fc.core as { helpers?: unknown }).helpers = helpers;
  const made = helpers.make({ name: NAME, about: "PRs", brief: "Own each PR to the end." });
  if (!made.ok) throw new Error("not made");
  await helpers.tick();
  if (o.daily) helpers.set(made.helper.id, { daily: o.daily });
  let take: AutoTake | undefined;
  if (o.takes !== false) {
    const handoffs: Handoffs = createHandoffs({
      log: fc.core.log,
      helper: (id) => helpers.get(id),
      now: clock.now,
      take: () => take,
      backfill: false,
      tellTask: async (taskId, text) => (await fr.runner.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }), true),
    });
    take = createAutoTake({
      log: fc.core.log,
      clock: { now: clock.now, setTimeout: () => 0, clearTimeout: () => {} },
      lang: () => "zh",
      handoffs: () => handoffs,
      helper: (id) => helpers.get(id),
      life: () => o.life?.() ?? "on",
      where: async () => undefined,
      runner: () => fr.runner,
      task: (id) => fc.cards.get(id),
      shared: () => false,
    });
    (fc.core as { handoffs?: unknown }).handoffs = handoffs;
  }
  const peers = { reach: "own", trusted: [] as string[], muted: [] as string[] };
  (fc.core as { settings?: unknown }).settings = { get: () => ({ peers }), setPeers: (x: object) => Object.assign(peers, x), setForgetter() {}, setMemState() {} };
  const card = (taskId: string, title: string, more: Partial<TaskCard> = {}) => fc.cards.set(taskId, { taskId, persona: "p1", title, project: "", place: { kind: "none" }, harness: "codex", attention: "working", residency: "hot", openedAt: "", updatedAt: new Date(clock.now()).toISOString(), ...more } as TaskCard);
  card("dev1", "修登录页");
  card("dev2", "修结账页");
  fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "修好后开 PR" } });
  const none = { check: async () => ({ ok: true as const, messages: [] }), reply: async () => ({ ok: true as const, messageId: "r", operation: "o" }), send: async () => ({ ok: true as const, messageId: "s" }) };
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: (e: unknown) => console.error(e), memory: fakeMemory([]).memory, ...(o.bridge === false ? {} : { bridge: none, helperBridge: () => none }), bridgeIntervalMs: 0, bridgeRecoverMs: 0, bridgeStartMark: false, stallEveryMs: 10 } as never);
  stops.push(() => take?.stop(), () => void partner.close?.());
  // With no Bridge a task has no agent_message: it hands over by open_pr's hand_to, the same record.
  const give = async (taskId: string, text: string): Promise<any> => {
    const tool = fc.tools.get("task:agent_message");
    if (tool) return tool.handler({ to: NAME, text }, { role: "task", taskId });
    const r = fc.core.handoffs!.giveLocal({ helper: helpers.get(made.helper.id)!, text, fromTask: taskId, fromName: fc.cards.get(taskId)!.title });
    return r.took ? { ok: true, sent: true, note: r.took } : { ok: true, handed: true, taken: false };
  };
  const said = () => fc.events.filter((e) => e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text);
  const report = (taskId: string, state: "done", summary: string) => {
    fc.cards.get(taskId)!.attention = state;
    partner.onTrigger(fc.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary, evidence: [], questions: [] } } as never));
  };
  const cards = () => fc.events.filter((e) => e.kind === "decision").map((e) => e.body as Bodies["decision"]);
  return { fc, fr, partner, helpers, clock, take: take!, card, give, said, report, cards, helperId: made.helper.id, handoffs: () => fc.core.handoffs! };
}

describe("D1252: what the partner does about hand-overs", () => {
  for (const bridge of [true, false])
    test(`own work takes no partner turn, and each task that handed the item hears the outcome (Bridge ${bridge ? "on" : "off"})`, async () => {
      const inputs: string[] = [];
      const t = await setup(async (input, s) => (inputs.push(input), s.end()), { bridge });
      expect(await t.give("dev1", "take acme/site#1")).toMatchObject({ ok: true, handed: true, taken: false });
      await t.take.idle();
      await t.partner.idle();
      expect(inputs).toHaveLength(0);
      expect(t.fr.opened).toHaveLength(1);
      const id = t.handoffs().open()[0]!.taskId!;
      expect(await t.give("dev2", "take acme/site#1 too")).toMatchObject({ ok: true, sent: true, note: expect.stringContaining(id) });
      expect(t.fr.opened).toHaveLength(1);
      t.fr.sent.length = 0;
      t.report(id, "done", "Merged after a fix.");
      await t.partner.idle();
      await settle();
      expect(t.fr.sent.filter((x) => x.text.includes("Merged after a fix.")).map((x) => x.taskId).sort()).toEqual(["dev1", "dev2"]);
      expect(t.handoffs().open()).toHaveLength(0);
      // Handed again after it was done: the same task, and its second outcome is told too.
      t.fr.sent.length = 0;
      await t.give("dev1", "acme/site#1 has a new head");
      await t.take.idle();
      expect(t.fr.opened).toHaveLength(1);
      expect(t.fr.sent.some((x) => x.taskId === id && x.text.includes("new head"))).toBe(true);
      t.report(id, "done", "Approved the new head.");
      await t.partner.idle();
      await settle();
      expect(t.fr.sent.filter((x) => x.text.includes("Approved the new head.")).map((x) => x.taskId)).toEqual(["dev1"]);
    }, 20_000);

  test("a wait is said once, with its reason, and asks nothing", async () => {
    for (const lost of [false, true]) {
      const t = await setup(async (_i, s) => s.end(), lost ? {} : { life: () => "paused" as const });
      if (lost) t.fr.runner.openTask = async () => Promise.reject(new Error("no agent signed in"));
      await t.give("dev1", "take acme/site#1");
      await t.take.idle();
      t.clock.advance(11 * 60_000);
      await settle(60);
      const lines = t.said().filter((x) => x.includes(NAME));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(lost ? "no agent signed in" : "停着");
      expect(lines[0]).not.toContain("？");
      expect(t.cards()).toHaveLength(0);
    }
  }, 20_000);

  test("past a cap the person set it still asks; an answer in words ties the task to the hand-over; no standing go is offered", async () => {
    let asked: any;
    let answered = false;
    const t = await setup(async (_i, s) => {
      if (!asked) asked = await t.fc.callTool("ask", { question: "接手 acme/site#2 吗？", goLabel: "接手", defaultOption: "hold", reversible: false });
      else if (answered && t.fr.opened.length === 1) await t.fc.callTool("task_open", { title: "看 #2", brief: "Review it." });
      s.end();
    }, { daily: 1 });
    await t.give("dev1", "take acme/site#1");
    await t.take.idle();
    await t.give("dev1", "take acme/site#2");
    await t.partner.idle();
    expect(asked).toMatchObject({ ok: true });
    expect(t.fr.opened).toHaveLength(1);
    answered = true;
    t.partner.onTrigger(t.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: asked.decisionId, option: "reply", text: "可以，直接做", by: "standin" } } as never));
    await t.partner.idle();
    await settle();
    expect(t.fr.opened).toHaveLength(2);
    expect(t.handoffs().all().find((h) => h.item.ref === "acme/site#2")).toMatchObject({ state: "taken" });
    expect(t.cards().filter((d) => d.trust)).toHaveLength(0);
    t.clock.advance(11 * 60_000);
    await settle(60);
    expect(t.said().filter((x) => x.includes("没有任务接手") || x.includes("还没有任务"))).toHaveLength(0);
  }, 20_000);
});
