// D965 (research/307, design/stand-in.md): the stand-in, phase 1. A task's plain question
// goes first to the person's own partner in a role; it answers only what the person already answered,
// in their own words, and everything else stays on the card. The model judges (a fake here); code
// guards: the mandate, the never-list by structure and by the verdict, the quote found verbatim, the
// card still open, take-back, and the guard that stops it when its answers keep being taken back.
// Fixture words are the shape of the 0.10.134 release run's (research/307 §1, case S2).
import type { MemLookPort } from "@ducter/protocol/src/internal.ts";
import { STAND_IN_TOOL_CALLS } from "@ducter/protocol";
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, StandInSettings } from "@ducter/protocol";
import { promptOf, toldOf } from "@ducter/protocol/src/transcript.ts";
import { FakeClock } from "../src/clock.ts";
import { createDecisions, forwardText, standInForward } from "../src/decisions.ts";
import { createDid } from "../src/did.ts";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { createMcpHub, type CoreMcpHub } from "../src/mcp.ts";
import { createStandIn, STAND_IN_TOLD_UNDO, type StandInAsk, type StandInAuto } from "../src/stand-in.ts";
import { createMarks, createPast } from "../src/past.ts";
import { openPartners } from "../src/partners.ts";
import { createLiving } from "../src/living.ts";
import { openTask, quietRead, report, tempDir, tick } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => cleanup());

const SAID = "这个 rc 别再等 Windows 了，macOS 验过就继续";
const QUESTION = "rc2 的 Windows 安装包还在排队，要等 Windows 验证完再继续，还是 macOS 验过就继续？";

function setup(o: { settings?: StandInSettings; verdict?: (prompt: string) => string | Promise<string>; agent?: (hub: CoreMcpHub) => StandInAsk; agree?: (o: { question: string; would: string; said: string }) => Promise<boolean>; present?: () => boolean; someoneElse?: (persona: string | undefined) => boolean; auto?: (taskId: string) => StandInAuto | undefined; mem?: MemLookPort } = {}) {
  const t = tempDir();
  cleanup = t.cleanup;
  const clock = new FakeClock(Date.parse("2026-12-09T14:00:00Z"));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const forwarded: [string, string][] = [];
  const decisions = createDecisions({ log, tasks, clock, onDecision: (id, text) => void forwarded.push([id, text]) });
  const told: [string, string][] = [];
  const prompts: string[] = [];
  let settings = o.settings;
  const verdict =
    o.verdict ??
    (() => JSON.stringify({ outcome: "already_answered", touches: [], answer: "macOS 验过就继续，不等 Windows。", quote: SAID, source: "said", recommend: "", confidence: "high" }));
  const mcp = createMcpHub({ secret: "test-not-a-secret" });
  const agent = o.agent?.(mcp);
  const past = createPast({ log, tasks, marks: createMarks({ dataDir: t.dir, now: () => clock.now() }), now: () => clock.now() });
  const standIn = createStandIn({
    log,
    decisions,
    clock,
    mcp,
    agree: () => o.agree,
    ...(o.present ? { present: o.present } : {}),
    ...(o.someoneElse ? { someoneElse: o.someoneElse } : {}),
    ...(o.auto ? { auto: o.auto } : {}),
    ...(o.mem ? { mem: () => o.mem } : {}),
    past: () => past,
    card: (id) => tasks.get(id),
    partnerName: (p) => ({ home: "家里", kid: "小宝" })[p],
    ask: () => async (system, prompt, call) => (prompts.push(prompt), agent ? await agent(system, prompt, call) : await verdict(prompt)),
    settings: () => settings,
    name: () => "the user",
    lang: () => "zh",
    task: (id) => ((c) => (c ? { title: c.title ?? id, open: !["done", "failed", "dropped"].includes(c.attention) } : undefined))(tasks.get(id)),
    tell: (id, text) => void told.push([id, text]),
    needsYou: (id) => tasks.setState(id, "needs_you", "hot"),
  });
  return { clock, log, tasks, decisions, standIn, forwarded, told, prompts, mcp, set: (s: StandInSettings | undefined) => (settings = s) };
}

function say(s: ReturnType<typeof setup>, text: string) {
  s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
}

async function ask(s: ReturnType<typeof setup>, taskId = "t_rel", q: Partial<{ text: string; default: string; reversible: boolean; read: object | false }> = {}) {
  if (!s.tasks.get(taskId)) {
    openTask(s.log, taskId);
    s.tasks.setState(taskId, "working", "hot");
  }
  report(s.log, taskId, { state: "needs_input", summary: "rc2", questions: [{ id: "q", text: q.text ?? QUESTION, blocking: true, ...(q.read === false ? {} : { askRead: quietRead(s.log, q.text ?? QUESTION, q.read) }), ...(q.default ? { default: q.default, reversible: q.reversible ?? true } : {}) }] });
  await tick();
  await s.standIn.idle();
  await tick();
  return s.log.read({}).filter((e) => e.kind === "decision").at(-1)!.body as Bodies["decision"];
}

const answerOf = (s: ReturnType<typeof setup>, id: string) => s.log.read({}).find((e) => e.kind === "decision_resolved" && (e.body as Bodies["decision_resolved"]).decisionId === id)?.body as Bodies["decision_resolved"] | undefined;

test("a question the person already answered is answered for them, in their words, and the task hears it so", async () => {
  const s = setup();
  say(s, SAID);
  const d = await ask(s);
  const r = answerOf(s, d.decisionId)!;
  expect(r.by).toBe("standin");
  expect(r.option).toBe("reply");
  expect(r.text).toBe("macOS 验过就继续，不等 Windows。");
  expect(r.standin).toMatchObject({ quote: SAID, source: "said", where: "ducter" });
  expect(s.prompts[0]).toContain(SAID);
  const [, sent] = s.forwarded.find(([taskId]) => taskId === "t_rel")!;
  expect(sent).toBe(forwardText(d, r));
  expect(sent).toContain("from what they already said");
  expect(sent).toContain("they can take it back");
});

test("nothing is answered when the quote isn't the person's own words", async () => {
  const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", touches: [], answer: "继续。", quote: "macOS 验过就继续吧，Windows 不用管", source: "said" }) });
  say(s, SAID);
  const d = await ask(s);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
  expect(s.decisions.isPending(d.decisionId)).toBe(true);
});

test("a verdict that touches the never-list is never acted on, whatever its outcome", async () => {
  for (const touches of [["named_ok"], ["money"], ["waive_or_risk"], ["delete"], ["outside_words"], ["something_new"]]) {
    const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", touches, answer: "继续。", quote: SAID, source: "said" }) });
    say(s, SAID);
    const d = await ask(s);
    expect(answerOf(s, d.decisionId)).toBeUndefined();
    cleanup();
  }
});

test("only_owner and reversible_default never act in phase 1", async () => {
  for (const outcome of ["only_owner", "reversible_default"]) {
    const s = setup({ verdict: () => JSON.stringify({ outcome, touches: [], answer: "继续。", quote: SAID, source: "said", recommend: "继续" }) });
    say(s, SAID);
    const d = await ask(s, "t_rel", { default: "继续", reversible: true });
    expect(answerOf(s, d.decisionId)).toBeUndefined();
    cleanup();
  }
});

test("turned off, it asks nothing and answers nothing", async () => {
  const s = setup({ settings: { off: true } });
  say(s, SAID);
  const d = await ask(s);
  expect(s.prompts).toHaveLength(0);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
});

test("with nothing the person said or kept, the model is never asked", async () => {
  const s = setup();
  const d = await ask(s);
  expect(s.prompts).toHaveLength(0);
  expect(s.decisions.isPending(d.decisionId)).toBe(true);
});

test("the person answering while it thinks wins: the stand-in never answers over them", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const s = setup({ verdict: async () => (await gate, JSON.stringify({ outcome: "already_answered", touches: [], answer: "继续。", quote: SAID, source: "said" })) });
  say(s, SAID);
  openTask(s.log, "t_rel");
  s.tasks.setState("t_rel", "working", "hot");
  report(s.log, "t_rel", { state: "needs_input", summary: "rc2", questions: [{ id: "q", text: QUESTION, blocking: true }] });
  await tick();
  const d = s.log.read({}).filter((e) => e.kind === "decision").at(-1)!.body as Bodies["decision"];
  expect(s.prompts).toHaveLength(1);
  s.decisions.decide(d.decisionId, "reply", "等 Windows");
  release();
  await s.standIn.idle();
  await tick();
  const all = s.log.read({}).filter((e) => e.kind === "decision_resolved" && (e.body as Bodies["decision_resolved"]).decisionId === d.decisionId);
  expect(all.map((e) => (e.body as Bodies["decision_resolved"]).by)).toEqual(["user"]);
});

test("take back: the task is told, the same question comes back as the person's, and it is never answered for them again", async () => {
  const s = setup();
  say(s, SAID);
  const d = await ask(s);
  const n = s.prompts.length;
  const r = s.standIn.undo(d.decisionId);
  expect(r.ok).toBe(true);
  await tick();
  await s.standIn.idle();
  const again = s.decisions.get((r as { again: string }).again)!;
  expect(again.again).toBe(d.decisionId);
  expect(again.question).toBe(d.question);
  expect(s.decisions.isPending(again.decisionId)).toBe(true);
  expect(s.prompts.length).toBe(n); // the question asked again is the person's
  expect(s.told).toEqual([["t_rel", STAND_IN_TOLD_UNDO("macOS 验过就继续，不等 Windows。")]]);
  expect(s.tasks.get("t_rel")!.attention).toBe("needs_you");
  expect(s.standIn.undo(d.decisionId)).toEqual({ ok: false, error: "That answer was already taken back." });
});

test("an answer the person gave themselves can't be taken back here", async () => {
  const s = setup({ settings: { off: true } });
  const d = await ask(s);
  s.decisions.decide(d.decisionId, "reply", "继续");
  expect(s.standIn.undo(d.decisionId).ok).toBe(false);
});

test("the guard: two of its last five answers taken back and it stops by itself, until the person turns it on again", async () => {
  // Each answer a different kind, so it is the guard that stops it, not one kind's rung (D967).
  let n = 0;
  const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", kind: `kind ${n++}`, touches: [], answer: "macOS 验过就继续，不等 Windows。", quote: SAID }) });
  say(s, SAID);
  for (let i = 0; i < 2; i++) {
    const d = await ask(s, `t_${i}`);
    expect(answerOf(s, d.decisionId)?.by).toBe("standin");
    expect(s.standIn.undo(d.decisionId).ok).toBe(true);
    await tick();
  }
  expect(s.standIn.narrowed()).toBe(true);
  const d3 = await ask(s, "t_3");
  expect(answerOf(s, d3.decisionId)).toBeUndefined();
  // Turning it on again counts afresh from then.
  s.clock.advance(1000);
  s.set({ since: new Date(s.clock.now()).toISOString() });
  expect(s.standIn.narrowed()).toBe(false);
  const d4 = await ask(s, "t_4");
  expect(answerOf(s, d4.decisionId)?.by).toBe("standin");
});

test("Done for you lists the answer with the person's words, and Take back while its task is open", async () => {
  const s = setup();
  say(s, SAID);
  const d = await ask(s);
  const did = createDid({ log: s.log, tasks: s.tasks, now: () => s.clock.now() + 60_000 });
  const it = did.query({}).items.find((x) => x.sub === "answer")!;
  expect(it).toMatchObject({ kind: "sent", sub: "answer", line: "macOS 验过就继续，不等 Windows。", asked: QUESTION, go: { by: "standin", words: SAID }, takeBack: { decisionId: d.decisionId } });
  s.standIn.undo(d.decisionId);
  await tick();
  const after = did.query({}).items.find((x) => x.sub === "answer")!;
  expect(after.undone).toBe(true);
  expect(after.takeBack).toBeUndefined();
});

// D967: the stand-in as its own agent.

test("its own agent pulls an older line of the person's with its tools, and the answer keeps a why record", async () => {
  const OLD = "Windows 安装包以后都不用等，macOS 验过就继续";
  const s = setup({
    agent: (hub) => async (_system, _prompt, call) => {
      const ctx = { role: "standin" as const, questionId: call!.questionId };
      const found = (await hub.call(ctx, "said_find", { query: "Windows 安装包 等" })) as { lines: { text: string; id: string }[] };
      expect(found.lines.map((l) => l.text)).toContain(OLD);
      await hub.call(ctx, "verdict", { outcome: "already_answered", kind: "发版里等不等某个平台", touches: [], answer: "不等 Windows，macOS 验过就继续。", quote: OLD });
      return { text: "done", model: "sonnet", harness: "claude-code" };
    },
  });
  say(s, OLD);
  // Older than what is pushed (14 days), inside what said_find reads (90).
  s.clock.advance(30 * 86_400_000);
  say(s, "今天先看 PR");
  const d = await ask(s);
  const r = answerOf(s, d.decisionId)!;
  expect(r.by).toBe("standin");
  expect(s.prompts[0]).not.toContain(OLD);
  const why = r.standin!.why!;
  expect(r.standin).toMatchObject({ quote: OLD, kind: "发版里等不等某个平台" });
  expect(r.standin!.ground).toMatch(/^log:\d+$/);
  expect(why.grounds).toContain(r.standin!.ground!);
  expect(why).toMatchObject({ model: "sonnet", harness: "claude-code", calls: ["said_find", "verdict"] });
  expect(why.prompt).toMatch(/^[0-9a-f]{16}$/);
});

test("its tools serve only the stand-in's token, and only for the question being decided", async () => {
  const hub = createMcpHub({ secret: "test-not-a-secret" });
  const token = hub.configForStandIn("d_x").headers.Authorization!.slice(7);
  expect(hub.verify(token)).toEqual({ role: "standin", questionId: "d_x" });
  const s = setup();
  expect(s.mcp.listed({ role: "standin" }).sort()).toEqual(["auto_read", "decisions_find", "mem_search", "mem_threads", "own_record", "rules_list", "said_find", "task_trail", "tasks_find", "thread_read", "verdict"]);
  expect(s.mcp.listed({ role: "partner" })).not.toContain("verdict");
  expect(s.mcp.listed({ role: "task", taskId: "t" })).not.toContain("said_find");
  expect(await s.mcp.call({ role: "standin", questionId: "d_none" }, "said_find", { query: "x" })).toEqual({ ok: false, error: "This question is no longer being decided." });
});

test("it may look at most STAND_IN_TOOL_CALLS times (D1003: 12); then it decides from what it has", async () => {
  const outs: unknown[] = [];
  const s = setup({
    agent: (hub) => async (_s, _p, call) => {
      const ctx = { role: "standin" as const, questionId: call!.questionId };
      for (let i = 0; i <= STAND_IN_TOOL_CALLS; i++) outs.push(await hub.call(ctx, "rules_list", {}));
      await hub.call(ctx, "verdict", { outcome: "already_answered", kind: "k", touches: [], answer: "macOS 验过就继续。", quote: SAID });
      return "";
    },
  });
  say(s, SAID);
  const d = await ask(s);
  expect((outs[STAND_IN_TOOL_CALLS - 1] as { ok: boolean }).ok).not.toBe(false);
  expect((outs[STAND_IN_TOOL_CALLS] as { ok: boolean }).ok).toBe(false);
  expect(answerOf(s, d.decisionId)?.standin?.why?.calls?.length).toBe(STAND_IN_TOOL_CALLS + 1);
});

test("a take-back drops that kind of question a rung: that kind waits for the person, other kinds are still answered", async () => {
  let kind = "发版里等不等某个平台";
  const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", kind, touches: [], answer: "macOS 验过就继续，不等 Windows。", quote: SAID }) });
  say(s, SAID);
  const d1 = await ask(s, "t_1");
  expect(s.standIn.undo(d1.decisionId).ok).toBe(true);
  await tick();
  const d2 = await ask(s, "t_2");
  expect(answerOf(s, d2.decisionId)).toBeUndefined();
  expect(s.decisions.isPending(d2.decisionId)).toBe(true);
  kind = "用哪个包管理器";
  const d3 = await ask(s, "t_3");
  expect(answerOf(s, d3.decisionId)?.by).toBe("standin");
  expect(s.standIn.narrowed()).toBe(false);
});

// D967 (b): the ladder. Shadow first, scored against the person's own answer, raised only by their tap.

const WOULD = (kind: string, outcome = "reversible_default", extra: Record<string, unknown> = {}) => () => JSON.stringify({ outcome, kind, touches: [], answer: "先跑完 macOS 再说。", quote: "", ...extra });

test("a kind it hasn't earned is decided silently: the card stays the person's, and their answer scores it", async () => {
  const judged: string[] = [];
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async (o) => (judged.push(`${o.would}|${o.said}`), true) });
  say(s, SAID);
  const d = await ask(s);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
  const sh = s.log.read({ stream: "standin" }).find((e) => e.kind === "standin_shadow")!.body as Bodies["standin_shadow"];
  expect(sh).toMatchObject({ decisionId: d.decisionId, kind: "rc 要不要先跑完 macos", outcome: "reversible_default", rung: 0 });
  expect(sh.prepared).toBeUndefined();
  s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
  await tick();
  await s.standIn.idle();
  expect(judged).toEqual(["先跑完 macOS 再说。|先跑 macOS"]);
  expect(s.standIn.kinds()[0]).toMatchObject({ kind: "rc 要不要先跑完 macos", rung: 0, matched: 1, differed: 0 });
  expect(s.standIn.kinds()[0]!.offer).toBeUndefined();
});

test("three agreeing in a row earn the offer; the person's tap raises the kind to Prepared, and the next card comes ready", async () => {
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async () => true });
  say(s, SAID);
  expect(s.standIn.move("rc 要不要先跑完 macOS", "up").ok).toBe(false); // never met
  for (let i = 0; i < 3; i++) {
    const d = await ask(s, `t_${i}`);
    if (i === 0) expect(s.standIn.move("rc 要不要先跑完 macOS", "up")).toEqual({ ok: false, error: "Not yet: it needs a few more of these where you'd have said the same." });
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  const k = s.standIn.kinds()[0]!;
  expect(k).toMatchObject({ rung: 0, matched: 3, offer: true });
  expect(k.examples[0]).toMatchObject({ would: "先跑完 macOS 再说。", said: "先跑 macOS", matched: true });
  expect(s.standIn.move("rc 要不要先跑完 macOS", "up")).toEqual({ ok: true, rung: 1 });
  expect(s.standIn.kinds()[0]!.offer).toBeUndefined(); // counted afresh from the tap
  const d = await ask(s, "t_next");
  const sh = s.log.read({ stream: "standin" }).filter((e) => e.kind === "standin_shadow").at(-1)!.body as Bodies["standin_shadow"];
  expect(sh).toMatchObject({ decisionId: d.decisionId, rung: 1, prepared: true });
});

test("at Prepared, the person answering otherwise drops the kind back to Watching", async () => {
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async (o) => o.said === "先跑 macOS" });
  say(s, SAID);
  for (let i = 0; i < 3; i++) {
    const d = await ask(s, `t_${i}`);
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  s.standIn.move("rc 要不要先跑完 macOS", "up");
  const d = await ask(s, "t_x");
  s.decisions.decide(d.decisionId, "reply", "两个平台都等");
  await tick();
  await s.standIn.idle();
  expect(s.standIn.kinds()[0]).toMatchObject({ rung: 0, differed: 1 });
});

test("a question left to the person, and they answered it themselves: of one mind without a model", async () => {
  const s = setup({ verdict: WOULD("要不要放过失败的 E2E", "only_owner", { answer: "", recommend: "等 Siwei" }) });
  say(s, SAID);
  const d = await ask(s);
  s.decisions.decide(d.decisionId, "hold");
  await tick();
  await s.standIn.idle();
  expect(s.standIn.kinds()[0]).toMatchObject({ kind: "要不要放过失败的 e2e", matched: 1 });
});

test("a kind that touches the never-list is never offered up, whatever its record", async () => {
  const s = setup({ verdict: WOULD("要不要付这笔钱", "reversible_default", { touches: ["money"] }), agree: async () => true });
  say(s, SAID);
  for (let i = 0; i < 4; i++) {
    const d = await ask(s, `t_${i}`);
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  const k = s.standIn.kinds()[0]!;
  expect(k).toMatchObject({ capped: true, matched: 4 });
  expect(k.offer).toBeUndefined();
  expect(s.standIn.move("要不要付这笔钱", "up").ok).toBe(false);
});

test("the person can lower a kind it answers: it then prepares instead", async () => {
  const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", kind: "发版等不等平台", touches: [], answer: "macOS 验过就继续，不等 Windows。", quote: SAID }) });
  say(s, SAID);
  const d1 = await ask(s, "t_1");
  expect(answerOf(s, d1.decisionId)?.by).toBe("standin");
  expect(s.standIn.move("发版等不等平台", "down")).toEqual({ ok: true, rung: 1 });
  const d2 = await ask(s, "t_2");
  expect(answerOf(s, d2.decisionId)).toBeUndefined();
  expect((s.log.read({ stream: "standin" }).filter((e) => e.kind === "standin_shadow").at(-1)!.body as Bodies["standin_shadow"]).prepared).toBe(true);
});

test("at Prepared, the open card's answer is listed ready until the person answers it", async () => {
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async () => true });
  say(s, SAID);
  for (let i = 0; i < 3; i++) {
    const d = await ask(s, `t_${i}`);
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  s.standIn.move("rc 要不要先跑完 macOS", "up");
  const d = await ask(s, "t_ready");
  expect(s.standIn.prepared()).toEqual([{ decisionId: d.decisionId, kind: "rc 要不要先跑完 macos", answer: "先跑完 macOS 再说。" }]);
  s.decisions.decide(d.decisionId, "reply", "先跑完 macOS 再说。");
  await tick();
  expect(s.standIn.prepared()).toEqual([]);
});

// D967 (e): the first meeting and the shadow reveal.

test("its first answer ever says so once; later ones don't", async () => {
  const s = setup();
  say(s, SAID);
  const d1 = await ask(s, "t_a");
  const d2 = await ask(s, "t_b");
  expect(answerOf(s, d1.decisionId)!.standin!.first).toBe(true);
  expect(answerOf(s, d2.decisionId)!.standin!.first).toBeUndefined();
});

test("the reveal: after three scored, the partner says what matched with an offer per kind; not again within the week", async () => {
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async () => true });
  say(s, SAID);
  const reveals = () => s.log.read({ stream: "channel", kinds: ["ai_msg"] }).filter((e) => (e.body as Bodies["ai_msg"]).standinReveal);
  for (let i = 0; i < 2; i++) {
    const d = await ask(s, `t_${i}`);
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  expect(reveals().length).toBe(0); // nothing true enough to say yet
  const d = await ask(s, "t_2");
  s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
  await tick();
  await s.standIn.idle();
  expect(reveals().length).toBe(1);
  const b = reveals()[0]!.body as Bodies["ai_msg"];
  expect(b.standinReveal).toEqual({ kinds: [{ kind: "rc 要不要先跑完 macos", matched: 3, offer: true }] });
  expect(b.text).toContain("这几天你答了 3\u00a0次「rc 要不要先跑完 macos」，3\u00a0次都跟我想的一样。");
  expect(b.inLang?.en?.text).toContain("You answered “rc 要不要先跑完 macos” 3 times lately, and all 3 matched what I had in mind.");
  for (let i = 3; i < 6; i++) {
    const x = await ask(s, `t_${i}`);
    s.decisions.decide(x.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  expect(reveals().length).toBe(1); // once a week at most
  s.clock.advance(8 * 24 * 3600_000);
  const y = await ask(s, "t_6");
  s.decisions.decide(y.decisionId, "reply", "先跑 macOS");
  await tick();
  await s.standIn.idle();
  expect(reveals().length).toBe(2);
});

test("a reveal says the misses too", async () => {
  let n = 0;
  const s = setup({ verdict: WOULD("rc 要不要先跑完 macOS"), agree: async () => n++ !== 1 });
  say(s, SAID);
  for (let i = 0; i < 3; i++) {
    const d = await ask(s, `t_${i}`);
    s.decisions.decide(d.decisionId, "reply", "先跑 macOS");
    await tick();
    await s.standIn.idle();
  }
  const b = s.log.read({ stream: "channel", kinds: ["ai_msg"] }).map((e) => e.body as Bodies["ai_msg"]).find((x) => x.standinReveal)!;
  expect(b.standinReveal).toEqual({ kinds: [{ kind: "rc 要不要先跑完 macos", matched: 2 }], missed: [{ kind: "rc 要不要先跑完 macos", n: 1 }] });
  expect(b.text).toContain("这几天你答了 3\u00a0次「rc 要不要先跑完 macos」，有 2\u00a0次跟我想的一样。"); // said once, not counted twice
  expect(b.inLang?.en?.text).toContain("; 2 matched what I had in mind.");
});

// D967 phase 2: an undoable default, only for a kind the person raised to Answers; a default moves forward.

const STEP = (extra: Record<string, unknown> = {}) => () => JSON.stringify({ outcome: "reversible_default", kind: "装依赖用哪个包管理器", touches: [], answer: "用 pnpm 装。", quote: "", step: "step", undo: "删掉新加的 lockfile 改动就回到原样", ...extra });
function raise(s: ReturnType<typeof setup>, kind: string, n = 2) {
  s.log.append({ stream: "standin", origin: "system", kind: "standin_shadow", body: { decisionId: "d_seed", kind, outcome: "reversible_default", answer: "x", rung: 0, why: { grounds: [], prompt: "0" } } });
  for (let i = 0; i < n; i++) s.log.append({ stream: "standin", origin: "user", kind: "standin_rung", body: { kind, up: true } });
}
async function later(s: ReturnType<typeof setup>, ms: number) {
  s.clock.advance(ms);
  await tick();
  await s.standIn.idle();
}

test("a raised kind's undoable step waits while the person is away, then goes, saying how it is undone", async () => {
  const s = setup({ verdict: STEP(), present: () => false });
  say(s, SAID);
  raise(s, "装依赖用哪个包管理器");
  const d = await ask(s);
  await later(s, 0);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
  const p = s.standIn.prepared()[0]!;
  expect(p).toMatchObject({ decisionId: d.decisionId, answer: "用 pnpm 装。", default: { undo: "删掉新加的 lockfile 改动就回到原样" } });
  expect(Date.parse(p.default!.goesAt!) - s.clock.now()).toBe(30 * 60_000);
  await later(s, 29 * 60_000);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
  await later(s, 2 * 60_000);
  const r = answerOf(s, d.decisionId)!;
  expect(r).toMatchObject({ by: "standin", text: "用 pnpm 装。", standin: { default: { undo: "删掉新加的 lockfile 改动就回到原样" } } });
  expect(s.standIn.undo(d.decisionId).ok).toBe(true);
  expect(s.told.at(-1)![1]).toContain("删掉新加的 lockfile 改动就回到原样");
});

test("while the person is there, a default doesn't count down", async () => {
  let here = true;
  const s = setup({ verdict: STEP(), present: () => here });
  say(s, SAID);
  raise(s, "装依赖用哪个包管理器");
  const d = await ask(s);
  await later(s, 3 * 60 * 60_000);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
  expect(s.standIn.prepared()[0]!.default!.goesAt).toBeUndefined();
  here = false;
  await later(s, 60_000);
  expect(s.standIn.prepared()[0]!.default!.goesAt).toBeDefined();
  await later(s, 31 * 60_000);
  expect(answerOf(s, d.decisionId)?.by).toBe("standin");
});

test("a default that only waits, asks someone or drafts never goes; nor one with no way back; nor one for a kind not raised", async () => {
  for (const [extra, raised] of [[{ step: "wait" }, true], [{ step: "ask_someone" }, true], [{ undo: "" }, true], [{}, false]] as const) {
    const s = setup({ verdict: STEP(extra), present: () => false });
    say(s, SAID);
    if (raised) raise(s, "装依赖用哪个包管理器");
    const d = await ask(s);
    await later(s, 2 * 60 * 60_000);
    expect(answerOf(s, d.decisionId)).toBeUndefined();
    s.standIn.stop();
  }
});

test("D1254: a default that would let something go out never goes: by the question's words, its answer's, or one left waiting by an older home", async () => {
  for (const [question, answer] of [["现在部署官网吗？", "先看一遍。"], [QUESTION, "把它发布出去。"]] as const) {
    const s = setup({ verdict: STEP({ answer }), present: () => false });
    say(s, SAID);
    raise(s, "装依赖用哪个包管理器");
    await ask(s, "t_rel", { text: question });
    await later(s, 0);
    expect(s.prompts).toHaveLength(1);
    const id = s.decisions.openIds()[0]!;
    expect(s.standIn.prepared()).toEqual([]);
    s.standIn.stop();
    s.log.append({ stream: "standin", origin: "system", kind: "standin_default", body: { decisionId: id, kind: "x", answer, undo: "u", goesAt: new Date(s.clock.now()).toISOString(), why: { grounds: [], prompt: "0" } } } as never);
    const again = createStandIn({ log: s.log, decisions: s.decisions, clock: s.clock, mcp: createMcpHub({ secret: "test-not-a-secret" }), past: () => ({}) as never, card: () => undefined, partnerName: () => undefined, ask: () => async () => "{}", settings: () => undefined, name: () => "the user", lang: () => "zh", task: () => ({ title: "x", open: true }), tell: () => {}, needsYou: () => {}, present: () => false } as never);
    s.clock.advance(2 * 60 * 60_000);
    await tick();
    expect(answerOf(s, id)).toBeUndefined();
    again.stop();
  }
});

test("D1254: a card nobody read, or one read of another question, takes no default of the stand-in's, however quiet its words", async () => {
  for (const read of [false, { question: "先看第一处还是第二处？" }, { inside: undefined, acts: ["other"] }] as const) {
    const s = setup({ verdict: STEP(), present: () => false });
    say(s, SAID);
    raise(s, "装依赖用哪个包管理器");
    const d = await ask(s, "t_rel", { text: "让大家都用新的那一版吗？", read });
    await later(s, 0);
    await later(s, 2 * 60 * 60_000);
    expect(s.prompts).toHaveLength(1);
    expect(answerOf(s, d.decisionId)).toBeUndefined();
  }
});

test("a default that didn't move the work (the task asks the same again) counts as taken back, and the question is the person's", async () => {
  const s = setup({ verdict: STEP(), present: () => false });
  say(s, SAID);
  raise(s, "装依赖用哪个包管理器");
  const d = await ask(s);
  await later(s, 0);
  await later(s, 31 * 60_000);
  expect(answerOf(s, d.decisionId)?.by).toBe("standin");
  report(s.log, "t_rel", { state: "needs_input", summary: "still", questions: [{ id: "q", text: QUESTION, blocking: true }] });
  await later(s, 0);
  expect(s.log.read({ stream: "standin" }).some((e) => e.kind === "standin_stalled")).toBe(true);
  const again = s.log.read({}).filter((e) => e.kind === "decision" && (e.body as Bodies["decision"]).again === d.decisionId);
  expect(again.length).toBe(1);
});

test("D967 the line in a task's 经过: the stand-in's answer and its take-back are Ducter's words, said as what happened", () => {
  const fwd = standInForward("Carry on once macOS checks out.", "don't wait for Windows");
  expect(toldOf(fwd, "ducter")).toEqual({ say: "standin", name: "Carry on once macOS checks out." });
  expect(toldOf(fwd, "user")).toEqual({ say: "standin", name: "Carry on once macOS checks out." }); // logged before it carried from ducter
  expect(toldOf(standInForward("用 pnpm 装。", ""), "ducter")).toEqual({ say: "standin_default", name: "用 pnpm 装。" });
  expect(toldOf(STAND_IN_TOLD_UNDO("Carry on once macOS checks out."), "ducter")).toEqual({ say: "standin_back", name: "Carry on once macOS checks out." });
  expect(promptOf({ seq: 9, ts: "2026-12-10T10:00:00Z", stream: "task:t", origin: "system", kind: "task_event", body: { taskId: "t", role: "user", from: "ducter", text: fwd } } as never, true)).toMatchObject({ k: "told", say: "standin" });
});

test("D967 谁在跟它说话: words said to a partner someone else talks to are never the owner's, so never quoted for them", async () => {
  const s = setup({ someoneElse: (p) => p === "home" });
  s.log.append({ persona: "home", stream: "channel", origin: "user", kind: "user_msg", body: { text: SAID } });
  const d = await ask(s);
  expect(answerOf(s, d.decisionId)).toBeUndefined(); // the quote isn't in the owner's own words
  expect(s.prompts[0] ?? "").not.toContain(SAID);
  const s2 = setup({ someoneElse: (p) => p === "home" });
  s2.log.append({ persona: "work", stream: "channel", origin: "user", kind: "user_msg", body: { text: SAID } });
  const d2 = await ask(s2);
  expect(answerOf(s2, d2.decisionId)?.by).toBe("standin"); // the person's own other partner: theirs
});

test("D967 谁在跟它说话 is kept per partner, across a restart; the default partner is always the person's own", () => {
  const t = tempDir();
  try {
    const log = { read: () => [], append: () => ({}) } as never;
    const ps = openPartners({ dataDir: t.dir, log, persona: { id: "default", name: "Ducter" }, on: true });
    const r = ps.add({ name: "家里", talks: "other" });
    const id = r.ok ? r.partner.id : "";
    expect(r.ok && r.partner.talks).toBe("other");
    const again = openPartners({ dataDir: t.dir, log, persona: { id: "default", name: "Ducter" }, on: true });
    expect(again.get(id)?.talks).toBe("other");
    expect(again.set(id, { talks: "me" }).ok).toBe(true);
    expect(again.get(id)?.talks).toBeUndefined();
    expect(again.set(id, { talks: "kids" })).toEqual({ ok: false, error: "unknown" });
    expect(again.set("default", { talks: "other" })).toEqual({ ok: false, error: "unknown" });
  } finally {
    t.cleanup();
  }
});

test("D967 the morning story: what was answered for them leads the living message, and a take-back leaves it", async () => {
  const s = setup();
  const living = createLiving({ log: s.log, tasks: s.tasks, decisions: s.decisions, clock: s.clock });
  say(s, SAID);
  const d = await ask(s);
  const latest = () => (living.render(), (s.log.read({ kinds: ["living_msg"] }).at(-1)?.body as Bodies["living_msg"] | undefined)?.items ?? []);
  const items = latest();
  expect(items[0]).toMatchObject({ kind: "answered", taskId: "t_rel", decisionId: d.decisionId, text: "macOS 验过就继续，不等 Windows。" });
  expect(s.standIn.undo(d.decisionId).ok).toBe(true);
  await tick();
  expect(latest().some((i) => i.kind === "answered")).toBe(false);
  living.stop();
});

// ---------- D987: Ducter's own history, read on demand ----------

/** A stand-in agent that looks with one tool, then quotes what it was told to (or nothing). */
function looks(tool: string, args: Record<string, unknown>, quote: string | ((out: unknown) => string), seen: unknown[] = []) {
  return (hub: CoreMcpHub): StandInAsk =>
    async (_s, _p, call) => {
      const ctx = { role: "standin" as const, questionId: call!.questionId };
      const out = await hub.call(ctx, tool, args);
      seen.push(out);
      const q = typeof quote === "string" ? quote : quote(out);
      await hub.call(ctx, "verdict", { outcome: "already_answered", kind: "发版里等不等某个平台", touches: [], answer: "macOS 验过就继续，不等 Windows。", quote: q });
      return { text: "done", model: "sonnet", harness: "claude-code" };
    };
}
const taskSays = (s: ReturnType<typeof setup>, taskId: string, text: string, from: "user" | "partner" = "user") => s.log.append({ stream: `task:${taskId}`, origin: from === "user" ? "user" : "partner", kind: "task_event", body: { taskId, role: "user", from, text } });
function otherTask(s: ReturnType<typeof setup>, taskId: string, title: string, persona?: string) {
  s.log.append({ ...(persona ? { persona } : {}), stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title, project: "mem", place: { kind: "none" }, harness: "claude-code", brief: `${title}.` } });
}
const SAID_ELSEWHERE = "发版的 rc 都不用等 Windows 安装包，macOS 验过就继续";

test("said_find reaches the person's words to another partner and to another task, each saying where", async () => {
  const seen: unknown[] = [];
  const s = setup({ agent: looks("said_find", { query: "rc Windows 安装包 macOS" }, SAID_ELSEWHERE, seen) });
  s.log.append({ persona: "home", stream: "channel:home", origin: "user", kind: "user_msg", body: { text: "周末去爬山" } });
  otherTask(s, "t_old", "0.10.133 发版");
  taskSays(s, "t_old", SAID_ELSEWHERE);
  say(s, "今天先看 PR"); // something of theirs, so the question is considered
  const d = await ask(s);
  const lines = (seen[0] as { lines: { text: string; label?: string; id: string }[] }).lines;
  expect(lines.find((l) => l.text === SAID_ELSEWHERE)).toMatchObject({ label: 'to the task "0.10.133 发版"' });
  const r = answerOf(s, d.decisionId)!;
  expect(r.by).toBe("standin");
  expect(r.standin!.ground).toBe(lines.find((l) => l.text === SAID_ELSEWHERE)!.id);
  // Words to another of the person's own partners are theirs, and say which partner.
  const s2 = setup({ agent: looks("said_find", { query: "rc Windows 安装包 macOS" }, SAID_ELSEWHERE, (seen.length = 0, seen)) });
  s2.log.append({ persona: "home", stream: "channel:home", origin: "user", kind: "user_msg", body: { text: SAID_ELSEWHERE } });
  const d2 = await ask(s2);
  expect((seen[0] as { lines: { label?: string }[] }).lines[0]).toMatchObject({ label: "to 家里" });
  expect(answerOf(s2, d2.decisionId)?.by).toBe("standin");
});

test("said_find never returns a partner someone else talks to, their tasks, a partner's words to a task, or words passed on, forwarded or relayed", async () => {
  const seen: unknown[] = [];
  const s = setup({ someoneElse: (p) => p === "kid", agent: looks("said_find", { query: "rc Windows 安装包 macOS" }, SAID_ELSEWHERE, seen) });
  s.log.append({ persona: "kid", stream: "channel:kid", origin: "user", kind: "user_msg", body: { text: SAID_ELSEWHERE } });
  otherTask(s, "t_kid", "作业", "kid");
  taskSays(s, "t_kid", SAID_ELSEWHERE);
  otherTask(s, "t_mine", "0.10.133 发版");
  taskSays(s, "t_mine", SAID_ELSEWHERE, "partner");
  s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: SAID_ELSEWHERE, passed: { from: "home" } } });
  s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: SAID_ELSEWHERE, forwarded: {} } });
  s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: SAID_ELSEWHERE, relayed: "cli" } });
  say(s, "今天先看 PR");
  const d = await ask(s);
  expect((seen[0] as { lines: { text: string }[] }).lines.map((l) => l.text)).not.toContain(SAID_ELSEWHERE);
  expect(answerOf(s, d.decisionId)).toBeUndefined();
});

test("the person's own words to the asking task are pushed: what they typed into it answers it without a look", async () => {
  const s = setup({ verdict: () => JSON.stringify({ outcome: "already_answered", kind: "k", touches: [], answer: "macOS 验过就继续。", quote: SAID }) });
  openTask(s.log, "t_rel");
  s.tasks.setState("t_rel", "working", "hot");
  taskSays(s, "t_rel", SAID);
  taskSays(s, "t_rel", "Windows 也要等", "partner"); // the partner's words for them: never theirs
  const d = await ask(s);
  expect(s.prompts[0]).toContain(`to the task "Fix the flaky test"`);
  expect(s.prompts[0]).not.toContain("Windows 也要等");
  expect(answerOf(s, d.decisionId)?.by).toBe("standin");
});

test("tasks_find: the person's other tasks on the subject through Past tasks' search, how each ended, their own words in it; never the asking task or someone else's", async () => {
  const seen: unknown[] = [];
  const s = setup({ someoneElse: (p) => p === "kid", agent: looks("tasks_find", { query: "发版" }, SAID_ELSEWHERE, seen) });
  otherTask(s, "t_133", "0.10.133 发版");
  taskSays(s, "t_133", SAID_ELSEWHERE);
  s.log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: "j1", text: "merged", state: "done", taskId: "t_133", act: "merge" } });
  s.tasks.setState("t_133", "done", "cold");
  otherTask(s, "t_kid", "发版 作业", "kid");
  taskSays(s, "t_kid", "要等 Windows");
  say(s, "今天先看 PR");
  openTask(s.log, "t_rel", "0.10.134 发版");
  s.tasks.setState("t_rel", "working", "hot");
  const d = await ask(s);
  const found = (seen[0] as { tasks: { task: string; state: string; integrated?: string; saidThere: { text: string; label: string }[] }[] }).tasks;
  expect(found.map((t) => t.task)).toEqual(["t_133"]);
  expect(found[0]).toMatchObject({ state: "done", integrated: "merged" });
  expect(found[0]!.saidThere[0]).toMatchObject({ text: SAID_ELSEWHERE, label: 'to the task "0.10.133 发版"' });
  expect(answerOf(s, d.decisionId)?.by).toBe("standin");
});

test("task_trail reads another task by id: its reports, its end, the person's words there; someone else's task is refused", async () => {
  const seen: unknown[] = [];
  const s = setup({
    someoneElse: (p) => p === "kid",
    agent: (hub) => async (_s, _p, call) => {
      const ctx = { role: "standin" as const, questionId: call!.questionId };
      seen.push(await hub.call(ctx, "task_trail", { task: "t_133" }), await hub.call(ctx, "task_trail", { task: "t_kid" }), await hub.call(ctx, "task_trail", {}));
      return "";
    },
  });
  otherTask(s, "t_133", "0.10.133 发版");
  taskSays(s, "t_133", SAID_ELSEWHERE);
  report(s.log, "t_133", { state: "done", summary: "macOS 验过后继续发了，Windows 第二天补验" });
  otherTask(s, "t_kid", "作业", "kid");
  say(s, "今天先看 PR");
  await ask(s);
  expect(seen[0]).toMatchObject({ task: "t_133", title: "0.10.133 发版", saidThere: [{ text: SAID_ELSEWHERE }] });
  expect(JSON.stringify(seen[0])).toContain("Windows 第二天补验");
  expect(seen[1]).toEqual({ ok: false, error: "No such task of the person's." });
  expect(seen[2]).toMatchObject({ steps: [{ text: "rc2" }] });
});

test("decisions_find tells a past question's story: the person's typed answer is quotable, a tap is not, a taken-back answer and what came next are said", async () => {
  const seen: unknown[] = [];
  const s = setup({ agent: looks("decisions_find", { query: "Windows 安装包 等 macOS" }, (out) => (out as { decisions: { chose: string; quotable?: boolean }[] }).decisions.find((x) => x.quotable)!.chose, seen) });
  s.set({ off: true }); // the earlier questions are the person's own to answer
  // An earlier release: the person typed their answer; the task went on and merged.
  otherTask(s, "t_133", "0.10.133 发版");
  s.tasks.setState("t_133", "working", "hot");
  report(s.log, "t_133", { state: "needs_input", summary: "rc1", questions: [{ id: "q", text: "rc1 的 Windows 安装包还没好，要等吗？还是 macOS 验过就继续？", blocking: true }] });
  await tick();
  const q1 = s.log.read({}).filter((e) => e.kind === "decision").at(-1)!.body as Bodies["decision"];
  s.decisions.decide(q1.decisionId, "reply", SAID_ELSEWHERE);
  report(s.log, "t_133", { state: "done", summary: "macOS 验过后继续，已合并" });
  await tick();
  // Another: only a Go tap.
  otherTask(s, "t_132", "0.10.132 发版");
  s.tasks.setState("t_132", "working", "hot");
  report(s.log, "t_132", { state: "needs_input", summary: "rc", questions: [{ id: "q", text: "Windows 安装包要等吗？", blocking: true }] });
  await tick();
  const q2 = s.log.read({}).filter((e) => e.kind === "decision").at(-1)!.body as Bodies["decision"];
  s.decisions.decide(q2.decisionId, "go");
  await tick();
  await s.standIn.idle();
  s.set(undefined);
  say(s, "今天先看 PR");
  const d = await ask(s);
  const out = (seen.at(-1) as { decisions: { task: string; chose: string; answeredBy: string; quotable?: boolean; after: { nextReport?: string; state?: string } }[] }).decisions;
  const typed = out.find((x) => x.task === "t_133")!;
  expect(typed).toMatchObject({ answeredBy: "the person", chose: SAID_ELSEWHERE, quotable: true, after: { nextReport: "macOS 验过后继续，已合并" } });
  const tap = out.find((x) => x.task === "t_132")!;
  expect(tap.chose).toMatch(/^Go/);
  expect(tap.quotable).toBeUndefined();
  expect(answerOf(s, d.decisionId)?.standin).toMatchObject({ quote: SAID_ELSEWHERE });
});

test("decisions_find: a tap is never a quote; an answer it gave that was taken back says so", async () => {
  const seen: unknown[] = [];
  let n = 0;
  const s = setup({
    agent: (hub) => async (_s, _p, call) => {
      const ctx = { role: "standin" as const, questionId: call!.questionId };
      if (n++ === 0) {
        await hub.call(ctx, "verdict", { outcome: "already_answered", kind: "k", touches: [], answer: "macOS 验过就继续。", quote: SAID });
        return "";
      }
      seen.push(await hub.call(ctx, "decisions_find", { query: "Windows 安装包" }));
      await hub.call(ctx, "verdict", { outcome: "already_answered", kind: "k", touches: [], answer: "继续。", quote: "Go" });
      return "";
    },
  });
  say(s, SAID);
  const d1 = await ask(s);
  expect(s.standIn.undo(d1.decisionId).ok).toBe(true);
  await tick();
  const d2 = await ask(s, "t_134", { text: "Windows 安装包这次也要等吗？" });
  const story = (seen[0] as { decisions: { answeredBy: string; after: { takenBack?: boolean } }[] }).decisions.find((x) => x.answeredBy === "you, for them");
  expect(story?.after.takenBack).toBe(true);
  expect(answerOf(s, d2.decisionId)).toBeUndefined(); // "Go" is no words of theirs
});

test("auto_read: the Auto's words and rules as they are now are quotable; its rounds and file are facts; a task that is no run says so", async () => {
  const seen: unknown[] = [];
  const AUTO: StandInAuto = { title: "Mem 发版", said: "每个 rc 只要 macOS 验过就继续，Windows 安装包第二天补验", limits: "每天最多一次", rounds: [{ at: "2026-12-08T10:00:00Z", did: "0.10.133 发了", spoke: "told" }], owner: "siwei", policy: ["mem:artifact/release-policy"] };
  const s = setup({ auto: (id) => (id === "t_rel" ? AUTO : undefined), agent: looks("auto_read", {}, "每个 rc 只要 macOS 验过就继续", seen) });
  say(s, "今天先看 PR");
  const d = await ask(s);
  expect(seen[0]).toMatchObject({ title: "Mem 发版", rounds: [{ did: "0.10.133 发了" }], file: { owner: "siwei", policy: ["mem:artifact/release-policy"] } });
  expect((seen[0] as { words: { label: string }[] }).words[0]!.label).toBe('the Auto "Mem 发版": its words');
  expect(answerOf(s, d.decisionId)?.by).toBe("standin");
  const seen2: unknown[] = [];
  const s2 = setup({ agent: looks("auto_read", {}, "x", seen2) });
  say(s2, "今天先看 PR");
  await ask(s2);
  expect(seen2[0]).toMatchObject({ auto: null });
});

test("a policy's gate stop never reaches the model, even when the answer is in another task", async () => {
  const s = setup();
  otherTask(s, "t_133", "0.10.133 发版");
  taskSays(s, "t_133", SAID_ELSEWHERE);
  say(s, SAID);
  openTask(s.log, "t_rel");
  s.tasks.setState("t_rel", "working", "hot");
  report(s.log, "t_rel", { state: "needs_input", summary: "rc2", stop: { kind: "push_gate", keepId: "k1", title: "Mem 发版" }, questions: [{ id: "q", text: QUESTION, blocking: true }] });
  await tick();
  await s.standIn.idle();
  expect(s.prompts).toHaveLength(0);
});

// The author's call (2026-12-11): what the person said before leaving needs no new permission; it
// only has to reach the stand-in, which reads it and reasons. After a long day of other messages,
// and said to another partner than the one that asks, the last words before they left are still
// in what it is given, saying where they were said.
test("words left before leaving reach it after a busy day, said to another partner", async () => {
  const s = setup();
  for (let i = 0; i < 80; i++) say(s, `白天的第 ${i} 句：别的事`);
  const LEFT = "我去睡了。今晚发版线程里要人确认的，按 rc 的计划走就行，Windows 等不到就别等";
  s.log.append({ stream: "channel:home", origin: "user", kind: "user_msg", body: { text: LEFT } });
  s.clock.advance(5 * 3600_000);
  await ask(s);
  expect(s.prompts[0]).toContain(LEFT);
  expect(s.prompts[0]).toContain("家里");
});

test("D1003: the person's last words before stepping away come first, and its memory is asked several ways", async () => {
  const asked: string[] = [];
  const s = setup({
    verdict: () => JSON.stringify({ outcome: "only_owner", kind: "k", touches: [], answer: "", quote: "", recommend: "等本人" }),
    mem: { search: async (q: string) => (asked.push(q), [{ id: `m-${asked.length}`, title: "发版习惯", content: "PR 范围要和实际修复对齐" }]) },
  });
  say(s, "#13286 只修 frontmatter，别扩大范围");
  s.clock.advance(2 * 60 * 60_000);
  await ask(s, "t_rel", { text: "是否扩大 #13286 的修复范围？" });
  const p = s.prompts.at(-1) ?? "";
  expect(p).toContain("JUST BEFORE STEPPING AWAY");
  expect(p).toContain("#13286 只修 frontmatter");
  expect(asked).toContain("#13286");
  expect(p).toContain("PR 范围要和实际修复对齐");
});

// D1007: the partner's own plain question (no task), as on hel 2026-12-11: "让 PR Babysitter 接手同事的
// Mem #12813…吗？" after the person had said how such hand-overs go. Only from their own words; never
// an offer, a round's end, an Auto's start, a write in their name, someone else's hand-over.
const PARTNER_Q = "让 PR Babysitter 接手同事的 Mem #12813，只把必要的修复推到原 PR，跟到可交给 Tide 吗？";
const PARTNER_SAID = "同事交给 Babysitter 的 PR 直接接手就行，只推必要修复，不用再问我";
function partnerAsks(s: ReturnType<typeof setup>, extra: Record<string, unknown> = {}, persona?: string) {
  const id = `d_p${Math.random().toString(36).slice(2, 8)}`;
  s.log.append({ stream: "channel", origin: "partner", kind: "decision", ...(persona ? { persona } : {}), body: { decisionId: id, question: PARTNER_Q, goLabel: "接手", defaultOption: "hold", reversible: true, ...extra } as Bodies["decision"] });
  return id;
}
const partnerVerdict = () => JSON.stringify({ outcome: "already_answered", kind: "接手同事 PR", touches: [], answer: "接手，只推必要修复。", quote: PARTNER_SAID, source: "said" });

test("D1007: the partner's own plain question is answered from what the person already said", async () => {
  const s = setup({ verdict: partnerVerdict });
  say(s, PARTNER_SAID);
  const id = partnerAsks(s);
  await tick();
  await s.standIn.idle();
  const r = answerOf(s, id)!;
  expect(r.by).toBe("standin");
  expect(r.text).toBe("接手，只推必要修复。");
  expect(r.standin).toMatchObject({ quote: PARTNER_SAID, source: "said" });
  expect(s.prompts[0]).toContain("their partner");
  // Take back: the same question comes back as the person's; no task to tell.
  const u = s.standIn.undo(id);
  expect(u.ok).toBe(true);
  expect(s.decisions.get((u as { again: string }).again)!.again).toBe(id);
  expect(s.told).toEqual([]);
});

test("D1007: the partner's offers, round ends, Auto starts, writes and hand-overs never reach it", async () => {
  const s = setup({ verdict: partnerVerdict, someoneElse: (p) => p === "kid" });
  say(s, PARTNER_SAID);
  const ids = [
    partnerAsks(s, { offer: { kind: "todos" } }),
    partnerAsks(s, { keep: { id: "kp_1", title: "x", ask: "stall" } }),
    partnerAsks(s, { auto: { kind: "start" } }),
    partnerAsks(s, { write: { connection: "slack", action: "post" } }),
    partnerAsks(s, { sender: { name: "colleague" } }),
    partnerAsks(s, { defaultAt: "2026-12-09T15:00:00Z" }),
    partnerAsks(s, {}, "kid"),
  ];
  await tick();
  await s.standIn.idle();
  for (const id of ids) expect(answerOf(s, id)).toBeUndefined();
  expect(s.prompts.length).toBe(0); // none of them is put to the model at all
});
