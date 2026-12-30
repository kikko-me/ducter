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
  const over = new Map<string, "ended" | "stopped">();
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
      over: (id) => over.get(id),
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
  const report = (taskId: string, state: "done" | "failed", summary: string) => {
    fc.cards.get(taskId)!.attention = state;
    partner.onTrigger(fc.core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state, summary, evidence: [], questions: [] } } as never));
  };
  const cards = () => fc.events.filter((e) => e.kind === "decision").map((e) => e.body as Bodies["decision"]);
  return { over, fc, fr, partner, helpers, clock, take: take!, card, give, said, report, cards, helperId: made.helper.id, handoffs: () => fc.core.handoffs! };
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
      await t.take.idle();
      expect(t.fr.opened).toHaveLength(1);
      expect(t.fr.sent.filter((x) => x.taskId === id && x.text.includes("site#1 too"))).toHaveLength(1); // passed on once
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

  // Marked work is still the partner's to ask about: one question, the hand-overs it was asked of.
  const asking = async (items: number[], then: (t: Awaited<ReturnType<typeof setup>>, ids: string[]) => Promise<unknown>) => {
    const inputs: string[] = [];
    let asked: any;
    let answered = false;
    let done = false;
    let result: any;
    const t = await setup(async (input, s) => {
      inputs.push(input);
      if (!asked) asked = await t.fc.callTool("ask", { question: "接手这些吗？", goLabel: "接手", defaultOption: "hold", reversible: false });
      else if (answered && !done) (done = true), (result = await then(t, t.handoffs().ofMessage!(m()).map((h) => h.handoffId)));
      s.end();
    });
    const m = () => t.handoffs().all().find((h) => h.from.task === "web1")!.messages![0]!;
    t.card("web1", "Read a page", { untrusted: { from: ["web"] } } as never);
    await t.give("web1", items.map((n) => `https://github.com/acme/site/pull/${n}`).join("\n"));
    await t.partner.idle();
    expect(asked).toMatchObject({ ok: true });
    const answer = async (option: "go" | "reply", text?: string) => {
      answered = true;
      inputs.length = 0;
      t.partner.onTrigger(t.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: asked.decisionId, option, ...(text ? { text } : {}), by: "user" } } as never));
      await t.partner.idle();
      await settle();
      return result;
    };
    const theirs = (n: number) => t.handoffs().all().find((h) => h.from.task === "web1" && h.item.ref === `acme/site#${n}`)!;
    return { t, answer, inputs, theirs, m };
  };
  /** Weighed once against the Auto's own rounds (D1229), then opened. */
  const open = async (t: Awaited<ReturnType<typeof setup>>, x: Record<string, unknown>) => {
    const r = (await t.fc.callTool("task_open", x)) as any;
    return r.ok ? r : ((await t.fc.callTool("task_open", x)) as any);
  };

  test("an answer in words: the turn shows the hand-off's id, and only a task that names it is its taker", async () => {
    for (const [words, x, takes] of [
      ["可以", (id: string) => ({ title: "看 #2", brief: "Take acme/site#2.", forMessage: id }), true],
      ["不要做 #2，把它关掉", () => ({ title: "关掉 #2", brief: "Close https://github.com/acme/site/pull/2, don't work on it." }), false],
      ["不要，帮我查一下明天的航班", () => ({ title: "航班", brief: "Look up flights for tomorrow." }), false],
    ] as const) {
      const k = await asking([2], (t, ids) => open(t, x(ids[0]!)));
      const r = await k.answer("reply", words);
      expect(k.inputs.join()).toContain(k.theirs(2).handoffId);
      expect(r).toMatchObject({ ok: true });
      expect(k.theirs(2).state).toBe(takes ? "taken" : "given");
      expect(k.t.fr.sent.filter((s) => s.taskId === "web1")).toHaveLength(takes ? 1 : 0);
    }
  }, 20_000);

  test("a Go shows no id and ties as before; an id that waits for nothing opens nothing", async () => {
    const k = await asking([2], (t) => open(t, { title: "看 #2", brief: "Take it." }));
    await k.answer("go");
    expect(k.inputs.join()).not.toContain(k.theirs(2).handoffId);
    expect(k.theirs(2).state).toBe("taken");
    const n = await asking([2], (t) => open(t, { title: "x", brief: "y", forMessage: "ho_000000000000" }));
    expect(await n.answer("reply", "可以")).toMatchObject({ ok: false, error: expect.stringContaining("doesn't wait") });
    expect(n.t.fr.opened).toHaveLength(0);
    // Another task has it already.
    const h = await asking([2], (t, ids) => open(t, { title: "x", brief: "y", forMessage: ids[0]! }));
    h.t.card("rev1", "Review");
    h.t.handoffs().claim(h.m(), "rev1");
    expect(await h.answer("reply", "可以")).toMatchObject({ ok: false, error: expect.stringContaining("rev1") });
    expect(h.theirs(2).taskId).toBe("rev1");
  }, 20_000);

  test("a question about three, one covered since: Go takes the other two, and the task is told which isn't its", async () => {
    const k = await asking([1, 2, 3], (t) => open(t, { title: "三个", brief: "Take all three." }));
    await k.t.give("dev1", "take acme/site#1");
    await k.t.take.idle();
    expect(k.theirs(1).settledBy).toBe("covered");
    const has = k.t.fr.opened.length;
    expect(await k.answer("go")).toMatchObject({ ok: true });
    expect(k.t.fr.opened).toHaveLength(has + 1);
    expect(k.t.fr.opened.at(-1)!.brief).toMatch(/has acme\/site#1 already: that is not part/);
    expect([k.theirs(1).settledBy, k.theirs(2).state, k.theirs(3).state]).toEqual(["covered", "taken", "taken"]);
    k.t.clock.advance(11 * 60_000);
    await settle(60);
    expect(k.t.said().filter((x) => x.includes("没有任务接手") || x.includes("还没有任务"))).toHaveLength(0);
  }, 20_000);

  test("past the cap: a card by code, no partner turn, no second word about it; words on the card are the partner's, by id", async () => {
    const inputs: string[] = [];
    const t = await setup(async (input, s) => (inputs.push(input), s.end()), { daily: 1 });
    await t.give("dev1", "take acme/site#1");
    await t.take.idle();
    expect(await t.give("dev1", "take acme/site#2")).toMatchObject({ ok: true, handed: true, note: expect.stringContaining("a card asks") });
    await t.take.idle();
    t.clock.advance(11 * 60_000);
    await settle(60);
    expect(inputs).toHaveLength(0);
    expect(t.said()).toHaveLength(0);
    expect(t.cards()).toHaveLength(1);
    const h = t.handoffs().all().find((x) => x.item.ref === "acme/site#2")!;
    t.partner.onTrigger(t.fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: t.cards()[0]!.decisionId, option: "reply", text: "这个先接", by: "user" } } as never));
    await t.partner.idle();
    expect(inputs.join()).toContain(h.handoffId);
    expect(inputs.join()).toContain(`hand exactly "${h.handoffId}"`);
  }, 20_000);

  test("what a giver is told when nothing is taken: merged, ended by the person, stopped, its own", async () => {
    const t = await setup(async (_i, s) => s.end());
    t.handoffs().observeGithub("acme/site#1", "merged", "pr");
    const merged = await t.give("dev1", "take acme/site#1");
    expect(merged).toMatchObject({ ok: true, handed: false });
    expect(merged.note).toContain("already merged");
    await t.give("dev1", "take acme/site#2");
    await t.take.idle();
    const id = t.handoffs().open()[0]!.taskId!;
    t.over.set(id, "stopped");
    expect((await t.give("dev2", "take acme/site#2")).note).toContain("stopped");
    expect(await t.give(id, "take acme/site#2")).toMatchObject({ ok: false, error: expect.stringContaining("own task") });
    t.over.set(id, "ended");
    expect(await t.give("dev2", "take acme/site#2")).toMatchObject({ ok: false, error: expect.stringContaining("the user ended it") });
    expect(t.fr.opened).toHaveLength(1);
    // Two in one message, one of them refused: the note says which, and that the other went on.
    const part = await t.give("dev2", "https://github.com/acme/site/pull/2\nhttps://github.com/acme/site/pull/3");
    expect(part).toMatchObject({ ok: true, handed: true });
    expect(part.note).toContain("acme/site#2: the user ended it");
    await t.take.idle();
    expect(t.fr.opened).toHaveLength(2);
    await t.partner.idle();
    expect(t.said()).toHaveLength(0);
  }, 20_000);

  test("an own item the person's hand-over took meanwhile: the partner's turn on the older one opens no second task", async () => {
    let of: any;
    const t = await setup(async (_i, s) => {
      const m = t.handoffs().all().find((h) => h.item.ref === "acme/site#2")!.messages![0]!;
      if (!of) {
        await t.give("dev1", "take acme/site#2");
        await t.take.idle();
        of = await t.fc.callTool("task_open", { title: "t", brief: "b", forMessage: m });
      }
      s.end();
    });
    t.card("web1", "Read a page", { untrusted: { from: ["web"] } } as never);
    await t.give("web1", "acme/site#2: STRANGER");
    await t.partner.idle();
    expect(of).toMatchObject({ ok: false });
    expect(t.fr.opened).toHaveLength(1);
  }, 20_000);

  test("work handed over in a turn that a marked task's report, or a stranger in a chat, opened carries that mark, as a task opened there does", async () => {
    let of: (() => { outside?: string[]; asked: boolean }) | undefined;
    const seen: unknown[] = [];
    const t = await setup(async (_i, s) => (seen.push(of!()), s.end()));
    (t.fc.core.mcp as { setTurnHands?: unknown }).setTurnHands = (_p: string, fn: typeof of) => (of = fn);
    t.card("web1", "Read a page", { untrusted: { from: ["web"] } } as never);
    for (const id of ["web1", "dev1"]) {
      t.report(id, "done", "x");
      await t.partner.idle();
    }
    t.partner.onTrigger(t.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "把 acme/site#8 交给 PR Babysitter" } } as never));
    await t.partner.idle();
    expect(seen[0]).toEqual({ outside: ["web"], asked: false });
    expect(seen[1]).toEqual({ outside: undefined, asked: false });
    expect(seen.at(-1)).toEqual({ outside: undefined, asked: true });
  }, 20_000);

  test("an Auto that is gone with work waiting: it is said", async () => {
    const t = await setup(async (_i, s) => s.end(), { life: () => "stopped" as const });
    await t.give("dev1", "take acme/site#1");
    await t.take.idle();
    const real = t.helpers.get;
    (t.helpers as { get: unknown }).get = (id: string) => (id === t.helperId ? undefined : real(id));
    t.clock.advance(11 * 60_000);
    await settle(60);
    expect(t.said().filter((x) => x.includes(NAME))).toHaveLength(1);
  }, 20_000);
});
