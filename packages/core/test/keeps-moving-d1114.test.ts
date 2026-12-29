// D1114: hel, 2026-12-21 to 12-23: the Mem maintenance Auto reported every hour in new words that it
// waited for a nightly build with its fix, which only a merged fix gets. The stall ask compares words,
// so it never fired, and the person found out by asking. Now a model reads the reports.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { startCore, type Core } from "../src/core.ts";
import { FakeClock } from "../src/clock.ts";
import { keepMovingAsk, type KeepMovingAnswer } from "../src/keeps.ts";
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

function round(log: { append: (e: never) => unknown }, n: number, text: string) {
  const id = `t_m_${n}`;
  const run = { routineId: "rt_digest", runId: `m${n}`, scheduledFor: new Date().toISOString(), taskId: id };
  for (const e of [
    { stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "维护", project: "", place: { kind: "none" }, harness: "codex", brief: "修。", language: "zh" } },
    { stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "started" } },
    { stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "done", summary: text, questions: [], evidence: [] } },
    { stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "done", residency: "cold" } },
    { stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "done" } },
  ]) log.append(e as never);
}

async function boot(work: string | null, answer: () => Promise<KeepMovingAnswer>) {
  const t = tempDir();
  stops.push(t.cleanup);
  seedEnds(t.dir, { loops: false });
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  for (let n = 1; n <= 6; n++) round(log as never, n, `第 ${n} 个修好了，等 nightly。`);
  const last = log.read({ fromSeq: 0, limit: 100_000, kinds: ["routine_run"] }).filter((e) => (e.body as Bodies["routine_run"]).state === "started").at(-1)!.ts;
  log.close?.();
  const asked: { text: string }[][] = [];
  // The new rounds start in the very millisecond the last seeded one did, as they do on a fast disk.
  const clock = new FakeClock(Date.parse(last));
  const core: Core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    clock,
    keeps: { endAsk: async () => ({ none: true, work }), movingAsk: async (w) => (asked.push(w.rounds), answer()) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  stops.push(() => core.stop());
  await flush();
  const keep = () => core.keeps.all().find((k) => k.from.kind === "routine" && k.from.routineId === "rt_digest")!;
  // Six results nobody opened paused the seeded one; the person lets it go on.
  await core.keeps.act(keep().keepId, { action: "resume" }, "tap");
  // One question of an Auto at a time: whether to keep it at all is answered first.
  for (const id of core.tasks.onHand().openAsks!.ids) core.decisions.decide(id, "go");
  await flush();
  core.keeps.sync();
  await flush();
  const cards = () => core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]).filter((d) => d.keep?.ask === "rule");
  const answerCard = (option: "go" | "hold") => core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: cards().at(-1)!.decisionId, option, by: "user" } } as never);
  return { core, clock, asked, keep, cards, answerCard };
}
const STUCK: KeepMovingAnswer = { moving: false, held: "nightly 要等合并后才有", rule: "本地测试过了就开 PR，nightly 放到合并后补验。" };

test("six rounds that say one wait in new words: one card with the rule, and its Go adds it to the words", async () => {
  const h = await boot("分给我的都修好并合并", async () => STUCK);
  expect(h.asked).toHaveLength(1);
  expect(h.asked[0]!.map((r) => r.text)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `第 ${n} 个修好了，等 nightly。`));
  expect(h.cards()).toHaveLength(1);
  const d = h.cards()[0]!;
  expect(d.question).toContain("nightly 要等合并后才有");
  expect(d.question).toContain("本地测试过了就开 PR");
  // It stands in 待你处理 beside anything else this Auto asks.
  expect(h.core.tasks.onHand().openAsks!.ids).toContain(d.decisionId);
  // Never by itself: no time runs out on it, and what stands if nobody answers is no change.
  expect(d).toMatchObject({ defaultOption: "hold", keep: { ask: "rule" } });
  expect(d.defaultAt).toBeUndefined();
  h.answerCard("go");
  await flush();
  expect(h.keep().said).toEndWith("本地测试过了就开 PR，nightly 放到合并后补验。");
  // The new words get their own six rounds before anything is read again.
  h.core.keeps.sync();
  await flush();
  expect(h.asked).toHaveLength(1);
});

test("Not now changes nothing and isn't asked again that day", async () => {
  const h = await boot("分给我的都修好并合并", async () => STUCK);
  const said = h.keep().said;
  h.answerCard("hold");
  for (let n = 7; n <= 13; n++) round(h.core.log as never, n, `第 ${n} 个，还在等。`);
  h.core.keeps.sync();
  await flush();
  expect(h.keep().said).toBe(said);
  expect(h.cards()).toHaveLength(1);
  h.clock.advance(25 * HOUR);
  h.core.keeps.sync();
  await flush();
  expect(h.cards()).toHaveLength(2);
});

test("work that moves, an answer that never came and an Auto that only looks ask nothing", async () => {
  for (const [work, answer, reads] of [
    ["修好", async () => ({ moving: true }) as KeepMovingAnswer, 1],
    ["修好", async () => Promise.reject(new Error("no answer")), 1],
    [null, async () => STUCK, 0],
  ] as const) {
    const h = await boot(work, answer);
    h.core.keeps.sync();
    await flush();
    expect(h.cards()).toHaveLength(0);
    expect(h.asked).toHaveLength(reads);
  }
});

test("a reading with no rule, or one too long to read, is no answer", async () => {
  const w = { title: "t", rules: [], words: [], work: "w", rounds: [], lang: "zh" as const };
  const f = (text: string) => keepMovingAsk(async () => ({ text }))(w);
  expect(await f('{"moving":true}')).toEqual({ moving: true });
  expect(await f('{"moving":false,"held":"等。","rule":"先开 PR。"}')).toEqual({ moving: false, held: "等", rule: "先开 PR。" });
  await expect(f('{"moving":false,"held":"等","why":"rule"}')).rejects.toThrow();
  await expect(f(JSON.stringify({ moving: false, held: "等", rule: "长".repeat(401) }))).rejects.toThrow();
});
