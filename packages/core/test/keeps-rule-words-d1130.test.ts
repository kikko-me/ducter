// D1130: hel, 2026-12-23 to 12-24: eight cards offered a rule in two days. None was both new and right:
// three wrote a rule already in force again, five went against the person's own words, some said
// minutes earlier. The writer saw neither those words nor when each rule was given, and always had to
// offer one. A weekly shop and a mail digest here, on purpose: nothing in it is about code.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { startCore, triggersPartner, type Core } from "../src/core.ts";
import { FakeClock } from "../src/clock.ts";
import { keepMovingAsk, type KeepMovingAnswer, type KeepMovingAsk } from "../src/keeps.ts";
import { openLog } from "../src/log.ts";
import { seedEnds } from "./fixtures/keeps-ends.ts";
import { tempDir, tick } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const flush = async () => {
  for (let i = 0; i < 80; i++) await tick();
};
const HOUR = 3_600_000;
type In = Parameters<KeepMovingAsk>[0];
type Append = { append: (e: never) => unknown };

function round(log: Append, n: number, text: string) {
  const id = `t_s_${n}`;
  const run = { routineId: "rt_digest", runId: `s${n}`, scheduledFor: new Date().toISOString(), taskId: id };
  for (const e of [
    { stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "买菜", project: "", place: { kind: "none" }, harness: "codex", brief: "买菜。", language: "zh" } },
    { stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "started" } },
    { stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "done", summary: text, questions: [], evidence: [] } },
    { stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "done", residency: "cold" } },
    { stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "done" } },
  ]) log.append(e as never);
}
const say = (log: Append, text: string, more: object = {}) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never);

async function boot(answer: (w: In, n: number) => KeepMovingAnswer | Promise<KeepMovingAnswer>, before: (log: Append) => void = () => {}) {
  const t = tempDir();
  stops.push(t.cleanup);
  seedEnds(t.dir, { loops: false });
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  before(log as never);
  for (let n = 1; n <= 6; n++) round(log as never, n, `第 ${n} 周的菜列好了，等你看过。`);
  log.close?.();
  const asked: In[] = [];
  const clock = new FakeClock(Date.now());
  const core: Core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    clock,
    keeps: { endAsk: async () => ({ none: true, work: "把每周的菜下单" }), movingAsk: async (w) => answer(w, asked.push(w)) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  stops.push(() => core.stop());
  await flush();
  const keep = () => core.keeps.all().find((k) => k.from.kind === "routine" && k.from.routineId === "rt_digest")!;
  await core.keeps.act(keep().keepId, { action: "resume" }, "tap");
  for (const id of core.tasks.onHand().openAsks!.ids) if (!cards().some((d) => d.decisionId === id)) core.decisions.decide(id, "go");
  await flush();
  const look = async () => {
    core.keeps.sync();
    await flush();
  };
  await look();
  function all<K extends "decision" | "decision_resolved">(kind: K) {
    return core.log.read({ fromSeq: 0, limit: 100_000, kinds: [kind] }).map((e) => e.body as Bodies[K]);
  }
  function cards() {
    return all("decision").filter((d) => d.keep?.ask === "rule");
  }
  const stuck = () => core.log.read({ kinds: ["keep_stuck"], limit: 100 });
  const back = () => all("decision_resolved").find((r) => r.decisionId === cards().at(-1)?.decisionId);
  const go = async () => {
    core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: cards().at(-1)!.decisionId, option: "go", by: "user" } } as never);
    await flush();
  };
  const hears = () => core.keeps.rulesFor({ routineId: "rt_digest" }) ?? "";
  const more = async (from: number) => {
    for (let n = from; n < from + 6; n++) round(core.log as never, n, `第 ${n} 周，还在等你看过。`);
    await look();
  };
  return { core, clock, asked, keep, cards, stuck, back, go, hears, look, more };
}
const NEW: KeepMovingAnswer = { moving: false, held: "每次都等你看过", rule: "两百块以内的直接下单。" };
const FREE = "以后买菜两百块以内的直接下单，不用给我看。";

test("the writer sees the rules in force and the person's own words, each with its time, and no one else's", async () => {
  const h = await boot(
    () => ({ moving: true }),
    (log) => {
      say(log, FREE);
      say(log, "同事说的：全部停掉", { forwarded: { from: "小王" } });
      say(log, "替别人转来的话", { relayed: "cli" });
    },
  );
  const w = h.asked[0]!;
  expect(w.rules.map((r) => r.text)).toContain(h.keep().said.split("\n\n")[0]!);
  expect(w.words.map((x) => x.text)).toEqual([FREE]);
  for (const x of [...w.rules, ...w.words]) expect(Date.parse(x.at)).toBeGreaterThan(0);
  await h.core.keeps.change(h.keep().keepId, { also: "不买海鲜。" }, { by: "you" });
  await flush();
  h.clock.advance(HOUR);
  await h.more(7);
  const added = h.asked.at(-1)!.rules.find((r) => r.text === "不买海鲜。")!;
  expect(added.at > h.keep().createdAt).toBe(true);
});

test("what somebody else types to a partner of theirs is no word of the person's here either (D967)", async () => {
  const h = await boot(() => ({ moving: true }), (log) => say(log, FREE));
  const id = (h.core as unknown as { partners: { add(i: object): { partner: { id: string } } } }).partners.add({ name: "Home", talks: "other" }).partner.id;
  const to = (text: string, more: object = {}) => h.core.log.append({ stream: "task:t_s_6", origin: "user", kind: "task_event", body: { taskId: "t_s_6", role: "user", from: "user", text }, ...more } as never);
  to("鱼也可以买");
  to("什么都直接下单", { persona: id });
  h.clock.advance(HOUR);
  await h.more(7);
  const words = h.asked.at(-1)!.words.map((x) => x.text);
  expect(words).toContain("鱼也可以买");
  expect(words).not.toContain("什么都直接下单");
});

test("what they already said is told to each round, in their words with the time, and no card is made", async () => {
  const h = await boot((w) => ({ moving: false, held: "每次都等你看过", said: [w.words.find((x) => x.text === FREE)!.id] }), (log) => say(log, FREE));
  expect(h.cards()).toHaveLength(0);
  expect(h.hears()).toContain(FREE);
  expect(h.hears()).toMatch(/已经说过（.*\d+.*）/);
  expect(h.keep().said).not.toContain(FREE); // told, never added to what they asked for
});

test("D1182: told twice over and still nothing finishes: the partner looks into it, and the person is asked nothing", async () => {
  const h = await boot((w) => ({ moving: false, held: "每次都等你看过", said: [w.words[0]!.id] }), (log) => say(log, FREE));
  expect(h.stuck()).toHaveLength(0);
  await h.more(7);
  expect(h.cards()).toHaveLength(0);
  expect(h.stuck()).toHaveLength(1);
  const b = h.stuck()[0]!.body as Bodies["keep_stuck"];
  expect(b).toMatchObject({ keepId: h.keep().keepId, held: "每次都等你看过", n: 6, told: [FREE], taskId: "t_s_12" });
  expect(b.reports.map((r) => r.text)).toEqual([12, 11, 10].map((n) => `第 ${n} 周，还在等你看过。`));
  expect(triggersPartner(h.stuck()[0]!)).toBe(true);
  expect(h.keep().life).toBe("on");
  // Looked into once: the same standstill isn't handed over again the next day, only after three.
  await h.more(13);
  h.clock.advance(25 * HOUR);
  await h.more(19);
  expect(h.stuck()).toHaveLength(1);
  h.clock.advance(48 * HOUR);
  await h.more(25);
  await h.more(31);
  expect(h.stuck()).toHaveLength(2);
  expect(h.cards()).toHaveLength(0);
});

test("D1182: a wait that can never come, with no rule to offer, goes to the partner at once with why", async () => {
  const h = await boot(() => ({ moving: false, held: "等到货日期", end: "这家店已经关了" }));
  expect(h.cards()).toHaveLength(0);
  expect(h.stuck().map((e) => e.body)).toMatchObject([{ held: "等到货日期", end: "这家店已经关了" }]);
});

test("D1182: a Pause it? card from before closes at the start, and the partner looks instead", async () => {
  const h = await boot(
    () => ({ moving: true }),
    (log) => {
      const keepId = "kp_old";
      const at = new Date().toISOString();
      log.append({ stream: `keep:${keepId}`, origin: "system", kind: "keep", body: { keepId, persona: "default", title: "买菜", said: "每周把菜买了", from: { kind: "routine", routineId: "rt_digest" }, run: "fresh", wakes: [{ kind: "at", words: "每周五" }], life: "on", createdAt: at, made: "keep_make", moving: { at, round: "run:s6", held: "等你看过", asked: at } } } as never);
      log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_old", question: "先让它停下？", goLabel: "先停下", holdLabel: "接着跑", defaultOption: "hold", reversible: true, keep: { id: keepId, title: "买菜", ask: "rule", pause: true } } } as never);
    },
  );
  expect(h.core.log.read({ kinds: ["decision_resolved"], limit: 100 }).map((e) => e.body)).toContainEqual({ decisionId: "d_old", option: "hold", by: "ended", settled: true });
  expect(h.stuck().map((e) => (e.body as Bodies["keep_stuck"]).held)).toEqual(["等你看过"]);
});

test("a wait that can't come true is named on the card", async () => {
  const h = await boot(() => ({ moving: false, held: "等到货日期", end: "店家下单后才给日期", rule: "先下单，再记到货日期。" }));
  expect(h.cards()[0]!.question).toContain("店家下单后才给日期");
  expect(h.cards()[0]!.question).toContain("先下单，再记到货日期。");
});

test("a rule that takes an older one's place shows both, and Go replaces it in their words", async () => {
  let old = "";
  const h = await boot((w) => ({ ...(NEW as { moving: false; held: string; rule: string }), old: (old = w.rules[0]!.text) }));
  const d = h.cards()[0]!;
  expect(d.question).toContain(old);
  expect(d.question).toContain("两百块以内的直接下单。");
  expect(d.keep).toMatchObject({ old, rule: "两百块以内的直接下单。" });
  await h.go();
  expect(h.keep().said).toContain("两百块以内的直接下单。");
  expect(h.keep().said).not.toContain(old);
});

test("words said while it was being drafted: the draft is dropped and it is read again with them", async () => {
  let core: Core | undefined;
  let release = () => {};
  const waiting = new Promise<void>((r) => (release = r));
  const booting = boot(async (_w, n) => {
    if (n === 1) await waiting;
    return n === 1 ? NEW : { moving: true };
  });
  const h = await booting;
  core = h.core;
  say(core.log as never, FREE);
  release();
  await flush();
  expect(h.cards()).toHaveLength(0);
  expect(h.asked).toHaveLength(2);
  expect(h.asked[1]!.words.map((x) => x.text)).toContain(FREE);
});

test("a newer word that settles it takes the open card back; one about something else leaves it", async () => {
  const h = await boot((w) => (w.words.some((x) => x.text === FREE) ? { moving: false, held: "每次都等你看过", said: [w.words.find((x) => x.text === FREE)!.id] } : NEW));
  expect(h.cards()).toHaveLength(1);
  h.clock.advance(HOUR);
  await Bun.sleep(5);
  say(h.core.log as never, "明天天气怎么样？");
  await flush();
  expect(h.back()).toBeUndefined();
  say(h.core.log as never, FREE);
  await flush();
  expect(h.back()).toMatchObject({ by: "ended", settled: true });
  expect(h.hears()).toContain(FREE);
  expect(h.keep().said).not.toContain("两百块以内的直接下单。");
});

test("changing its rules takes the open card back at once", async () => {
  const h = await boot(() => NEW);
  expect(await h.core.keeps.change(h.keep().keepId, { also: "三百块以内都直接买。" }, { by: "partner" })).toMatchObject({ ok: true });
  await flush();
  expect(h.back()).toMatchObject({ by: "ended", settled: true });
});

test("the reading: code checks what it points at is there, and never offers a rule already in force", async () => {
  const w = {
    title: "t",
    rules: [{ id: "R1", at: "2026-12-01T00:00:00Z", text: "先给我看过再下单。不买海鲜。" }],
    words: [{ id: "W1", at: "2026-12-20T00:00:00Z", text: FREE }],
    work: "w",
    rounds: [],
    lang: "zh" as const,
  };
  let prompt = "";
  const f = (j: object) => keepMovingAsk(async (p) => ((prompt = p), { text: JSON.stringify({ moving: false, held: "等看过", ...j }) }))(w);
  expect(await f({ why: "said", ids: ["W1", "W9"] })).toEqual({ moving: false, held: "等看过", said: ["W1"] });
  expect(prompt).toContain(`<word id="W1" at="2026-12-20T00:00:00Z">${FREE}</word>`);
  expect(await f({ why: "waiting" })).toEqual({ moving: false, held: "等看过" });
  expect(await f({ why: "rule", rule: "小单直接买。", old: "先给我看过再下单。" })).toEqual({ moving: false, held: "等看过", rule: "小单直接买。", old: "先给我看过再下单。" });
  expect(await f({ why: "dead_end", why_never: "没人会看" })).toEqual({ moving: false, held: "等看过", end: "没人会看" });
  for (const bad of [{ why: "said", ids: ["W9"] }, { why: "rule" }, { why: "dead_end" }, { why: "rule", rule: "不买海鲜。" }, { why: "rule", rule: "小单直接买。", old: "从没说过的话。" }, { why: "rule", rule: "照 W1 做。" }]) await expect(f(bad)).rejects.toThrow();
  // Nothing in it leans on one kind of work.
  expect(prompt).not.toMatch(/\bPRs?\b|pull request|issue|nightly|\bRC\b|draft/i);
});
