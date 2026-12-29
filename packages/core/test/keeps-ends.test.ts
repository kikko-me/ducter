// D650 (private research, 2026-11-27 §3.8): a Keep says when it ends, how long it has gone, and ends. Replays hel's
// five Keeps with their real `until` texts (fixtures/keeps-ends.ts), and a consumer's second shape:
// each end is read once into a testable sentence + look or noEnd; a rule, a no-end and a this-round
// ask are never an end; a task in rounds that says done ends by itself (D1141); stop is an end; a budget pause is an
// ask in words with its number; the head's line is the newest round's, never an older one; a review
// standing dies with its round; and a scanned loop follows its current rhythm.
import { afterAll, afterEach, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, KeepBody, TaskLoopBody } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { startCore, type Core } from "../src/core.ts";
import { cleanTokensUp } from "../src/routines.ts";
import { keepEndAsk, keepRoundAsk, type KeepEndAsk, type KeepRoundAsk } from "../src/keeps.ts";
import type { NextAsk, NextFacts } from "../src/next-ask.ts";
import { tempDir, tick } from "./helpers.ts";
import { HEL_ENDS, NOW, seedEnds, seedHeldLoop, seedStall } from "./fixtures/keeps-ends.ts";

// The fixtures are hel's Keeps as they stood on NOW (2026-11-27), with fixed created and review dates:
// run the file on that day, or from 2026-12-18 on their review dates pause them and the asks change.
beforeAll(() => setSystemTime(new Date(NOW + 30 * 60_000)));
afterAll(() => setSystemTime());


let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const flush = async () => {
  for (let i = 0; i < 60; i++) await tick();
};
const lookState = new Map<string, "open" | "merged" | "closed">();

/** The fake cheap model: each fixture's end as the real one would answer it (a rule is none). */
const fakeEnd: KeepEndAsk = async (w) => {
  const f = HEL_ENDS.find((x) => x.title === w.title);
  if (!f || f.expected.none || !f.expected.sentence || !f.expected.look) return { none: true };
  return { sentence: f.expected.sentence, look: f.expected.look as { kind: "pr"; ref: string; what: "merged" } };
};

function boot(dir: string, extra: { roundAsk?: KeepRoundAsk; endAsk?: KeepEndAsk; nextAsk?: NextAsk } = {}) {
  // The seeded Log is written with the real clock; start from now so a round appended later is newer.
  const clock = new FakeClock(Math.max(NOW, Date.now()));
  const core: Core = startCore({
    dataDir: dir,
    port: 0,
    batchMs: 5,
    clock,
    keeps: {
      endAsk: extra.endAsk ?? fakeEnd,
      endLook: async (ref) => lookState.get(ref) ?? "open",
      ...(extra.roundAsk ? { roundAsk: extra.roundAsk } : {}),
    },
    ...(extra.nextAsk ? { nextAsk: extra.nextAsk } : {}),
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger: () => {} });
  stops.push(() => core.stop());
  return { core, clock };
}

const decisions = (core: Core) => core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]);
const keepOf = (core: Core, kind: "loop" | "routine" | "helper", id: string): KeepBody => {
  const k = core.keeps.all().find((x) => (kind === "loop" ? x.from.kind === "loop" && x.from.taskId === id : kind === "routine" ? x.from.kind === "routine" && x.from.routineId === id : x.from.kind === "helper" && x.from.helperId === id));
  if (!k) throw new Error(`no Keep for ${kind}:${id}`);
  return k;
};

describe("D650: ends are testable, or none", () => {
  test("hel's five real until texts and a consumer's shape are each classified; a rule is never an end", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const { core } = boot(t.dir);
    await flush();
    for (const f of HEL_ENDS) {
      const k = keepOf(core, f.kind, f.id);
      if (f.expected.none) {
        expect(k.end?.said).toBe("none");
        expect(k.until).toBeUndefined();
        const sheet = core.keeps.sheets("default").find((x) => x.id === k.keepId)!;
        expect(sheet.noEnd).toBe(true);
        expect(sheet.end).toBeUndefined();
      } else {
        expect(k.end?.said).toBe("until");
        expect(k.until).toBe(f.expected.sentence);
        expect(k.end?.sentence).toBe(f.expected.sentence);
        expect(k.end?.look).toEqual(f.expected.look as never);
        const sheet = core.keeps.sheets("default").find((x) => x.id === k.keepId)!;
        expect(sheet.end).toEqual({ sentence: f.expected.sentence!, look: f.expected.look as never });
        expect(sheet.noEnd).toBeUndefined();
        expect(sheet.roundsRun).toBeGreaterThanOrEqual(0);
      }
    }
    // The 403 rule stays in the person's words (`said`), where every round reads it; it is not its end.
    expect(keepOf(core, "loop", "t_403").said).toContain("仅 Tide 批量合并");
    // The head's three facts: the end, the rounds, and since (the client draws 跑了 … from since).
    const k = keepOf(core, "loop", "t_11230");
    const sheet = core.keeps.sheets("default").find((x) => x.id === k.keepId)!;
    expect(sheet.end?.sentence).toBe("#11230 合并时结束");
    expect(typeof sheet.roundsRun).toBe("number");
    expect(sheet.since).toBe(k.createdAt);
  });

  test("the minute its look holds it ends, and the loop inside ends too", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const { core } = boot(t.dir);
    await flush();
    const k = keepOf(core, "loop", "t_11230");
    lookState.set("nowledge-co/mem#11230", "merged");
    await core.keeps.checkEnds();
    await flush();
    expect(core.keeps.get(k.keepId)!.life).toBe("done");
    expect(core.keeps.get(k.keepId)!.met?.evidence).toBe("#11230 合并时结束");
    expect(core.work.loops.get("t_11230")!.state).toBe("ended");
    lookState.clear();
  });

  test("the prompt and parse: a rule or a one-round ask is none, an untestable sentence is none, a real ref is kept", async () => {
    const ask = (answer: unknown) => keepEndAsk(async () => ({ text: JSON.stringify(answer) }));
    expect(await ask({ none: true })({ title: "t", said: "仅 Tide 批量合并", brief: "" })).toEqual({ none: true, work: null });
    expect(await ask({ sentence: "每封邮件回完" })({ title: "t", said: "每封邮件回完", brief: "" })).toEqual({ none: true, work: null });
    expect(await ask({ sentence: "#11230 合并时结束", look: { kind: "pr", ref: "nowledge-co/mem#11230", what: "merged" } })({ title: "t", said: "", brief: "" })).toEqual({
      sentence: "#11230 合并时结束",
      look: { kind: "pr", ref: "nowledge-co/mem#11230", what: "merged" },
      work: null,
    });
    expect(await ask({ sentence: "到 12 月 20 日结束", look: { kind: "date", at: "2026-12-20" }, stop: true })({ title: "t", said: "", brief: "", zone: "Asia/Shanghai" })).toEqual({ sentence: "到 12 月 20 日结束", look: { kind: "date", at: "2026-12-20T16:00:00.000Z" } , work: null });
    // D1225: a day it isn't told to stop on is one it should be ready by.
    expect(await ask({ sentence: "周五前做完", look: { kind: "date", at: "2026-12-20" }, work: "都修好" })({ title: "t", said: "", brief: "" })).toMatchObject({ by: true, work: "都修好" });
  });
});

describe("D650: the stall ask, and six more rounds", () => {
  test("rounds with nothing new are no question, and an old one still open closes", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir, { loops: false });
    seedStall(t.dir, "t_stall", Array(6).fill("没有新变化。"));
    const first = boot(t.dir);
    await flush();
    expect(decisions(first.core).filter((x) => x.keep?.ask === "stall")).toHaveLength(0);
    // A card of before: 「结束它吗？」, whose default ended it a day later.
    const id = keepOf(first.core, "loop", "t_stall").keepId;
    first.core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d_old", question: "结束它吗？", goLabel: "结束", defaultOption: "go", reversible: true, defaultAt: new Date(first.clock.now() + 60_000).toISOString(), keep: { id, title: "x", ask: "stall" } } as Bodies["decision"] });
    await stops.pop()!();
    const { core, clock } = boot(t.dir);
    await flush();
    const how = core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["decision_resolved"] }).map((e) => e.body as Bodies["decision_resolved"]).filter((x) => x.decisionId === "d_old");
    expect(how).toEqual([expect.objectContaining({ option: "hold", by: "ended", settled: true })]);
    clock.advance(24 * 3_600_000);
    await flush();
    expect(core.keeps.get(id)!.life).toBe("on");
  });

  test("a consumer's daily digest with nothing in it six days running is never asked to end", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    for (let n = 1; n <= 6; n++) {
      const id = `t_digest_${n}`;
      log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "早上的邮件摘要", project: "", place: { kind: "none" }, harness: "codex", brief: "读邮件，写摘要。", language: "zh" } });
      log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "done", residency: "cold" } });
      log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "done", summary: "今天没有要你看的邮件。", questions: [], evidence: [] } });
      log.append({ stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { routineId: "rt_digest", runId: `d${n}`, scheduledFor: new Date(Date.now() - (7 - n) * 86_400_000).toISOString(), state: "started", taskId: id } });
      log.append({ stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { routineId: "rt_digest", runId: `d${n}`, scheduledFor: new Date(Date.now() - (7 - n) * 86_400_000).toISOString(), state: "done", taskId: id } });
    }
    log.close?.();
    const { core } = boot(t.dir);
    await flush();
    const id = keepOf(core, "routine", "rt_digest").keepId;
    const d = decisions(core).find((x) => x.keep?.ask === "stall" && x.keep.id === id);
    expect(d).toBeUndefined();
    expect(core.keeps.get(id)!.life).toBe("on");
  });

  test("D1113: rounds that went on in one task each say their own report; work is never offered an end", async () => {
    for (const work of [undefined, "分给我的都修好并合并"]) {
      const t = tempDir();
      stops.push(t.cleanup);
      seedEnds(t.dir);
      const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
      const id = "t_work";
      log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: "维护", project: "", place: { kind: "none" }, harness: "codex", brief: "修。", language: "zh" } } as never);
      for (let n = 1; n <= 7; n++) {
        const run = { routineId: "rt_digest", runId: `w${n}`, scheduledFor: new Date(Date.now() - (8 - n) * 3_600_000).toISOString(), taskId: id };
        log.append({ stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "started" } });
        log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "done", summary: work ? "还在等 nightly。" : `第 ${n} 个合并了。`, questions: [], evidence: [] } });
        log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: "done", residency: "cold" } });
        log.append({ stream: "routine:rt_digest", origin: "schedule", kind: "routine_run", body: { ...run, state: "done" } });
      }
      log.close?.();
      const { core } = boot(t.dir, { endAsk: async () => ({ none: true, work: work ?? null }) });
      await flush();
      const k = keepOf(core, "routine", "rt_digest");
      const rounds = core.keeps.page(k.keepId)!.rounds.filter((r) => r.taskId === id);
      expect(rounds).toHaveLength(7);
      if (!work) expect(rounds.map((r) => r.report)).toEqual([7, 6, 5, 4, 3, 2, 1].map((n) => `第 ${n} 个合并了。`));
      expect(decisions(core).filter((x) => x.keep?.ask === "stall" && x.keep.id === k.keepId)).toHaveLength(0);
    }
  });

});

describe("D650: stop, the head's line, reviews and the rhythm", () => {
  test("stop is an end: the Keep is stopped, not paused", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const { core } = boot(t.dir);
    await flush();
    const k = keepOf(core, "loop", "t_403");
    const r = await core.keeps.change(k.keepId, { act: { action: "stop" } }, { by: "you" });
    expect(r.ok).toBe(true);
    expect(core.keeps.get(k.keepId)!.life).toBe("stopped");
    expect(core.work.loops.get("t_403")!.state).toBe("ended");
    expect(core.keeps.get(k.keepId)!.pausedUntil).toBeUndefined();
  });

  // D1141: found on hel: a release task said done 319 times, a minute apart, until the person pressed End.
  test("a task in rounds that says done is finished by itself: no card, no more rounds", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_done", ["看过 #11230，还在等 CI。"]);
    let say: "over" | "more" | "none" | "standing" | "throw" = "throw";
    const heard: NextFacts[] = [];
    const nextAsk: NextAsk = async (w) => {
      heard.push(w);
      if (say === "throw") throw new Error("no answer");
      return say === "standing" ? { steps: [], standing: true } : say === "over" ? { steps: [], over: true } : { steps: say === "none" ? [] : [{ who: "outside", what: "#11230 合并" }] };
    };
    const { core } = boot(t.dir, { nextAsk });
    await flush();
    const id = keepOf(core, "loop", "t_done").keepId;
    const done = async (summary: string) => {
      core.log.append({ stream: "task:t_done", origin: "task", kind: "report", body: { taskId: "t_done", state: "done", summary, questions: [], evidence: [] } });
      await flush();
    };
    const going = () => [core.keeps.get(id)!.life, core.work.loops.get("t_done")!.state];
    await done("等 #11230 合并。"); // no answer
    expect(going()).toEqual(["on", "on"]);
    say = "more";
    await done("这一步好了，#11230 还没合并。");
    expect(going()).toEqual(["on", "on"]);
    say = "none"; // no step named, and not said to be over: that alone ends nothing
    await done("看过了。");
    expect(going()).toEqual(["on", "on"]);
    // Words of the person's while it is read: the round they start says for itself.
    say = "over";
    core.log.append({ stream: "task:t_done", origin: "task", kind: "report", body: { taskId: "t_done", state: "done", summary: "#11230 已合并。", questions: [], evidence: [] } });
    core.log.append({ stream: "task:t_done", origin: "user", kind: "task_event", body: { taskId: "t_done", role: "user", from: "user", text: "再看一眼 nightly。" } });
    await flush();
    expect(going()).toEqual(["on", "on"]);
    await done("#11230 已合并到 main，nightly 也好了。\n不用再看了。");
    expect(going()).toEqual(["done", "ended"]);
    expect(core.tasks.get("t_done")!.attention).toBe("done");
    expect(core.keeps.get(id)!.met!.evidence).toBe("#11230 已合并到 main，nightly 也好了。");
    expect(heard.at(-1)!.said.map((x) => x.text)).toContain("再看一眼 nightly。");
    expect(new Set(heard.map((x) => x.when))).toEqual(new Set(["over"]));
    expect(heard.at(-1)!.reports.at(-1)).toMatchObject({ state: "done", text: "#11230 已合并到 main，nightly 也好了。\n不用再看了。" });
    expect(decisions(core).filter((x) => x.keep)).toHaveLength(0);
  });

  test("asked to keep going: read once, and no done report of it ends it; a done from before the start is read at the start", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_every", ["今天的看完了。"]);
    seedStall(t.dir, "t_left", ["都做完了，请停止提醒。"]);
    const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    log.append({ stream: "task:t_left", origin: "task", kind: "report", body: { taskId: "t_left", state: "done", summary: "都做完了，请停止提醒。", questions: [], evidence: [] } });
    log.close?.();
    let n = 0;
    const { core } = boot(t.dir, { nextAsk: async (w) => (w.reports.at(-1)!.text.includes("停止提醒") ? { steps: [], over: true } : (n++, { steps: [], standing: true })) });
    await flush();
    expect(keepOf(core, "loop", "t_left").life).toBe("done");
    for (const s of ["第二天的看完了。", "第三天的看完了。"]) {
      core.log.append({ stream: "task:t_every", origin: "task", kind: "report", body: { taskId: "t_every", state: "done", summary: s, questions: [], evidence: [] } });
      await flush();
    }
    expect(n).toBe(1);
    expect(keepOf(core, "loop", "t_every").life).toBe("on");
  });

  test("the head's line is the newest round's own or its report's first sentence, never an older one", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_line", ["没有新变化。", "还是没变化。"]);
    const { core } = boot(t.dir);
    await flush();
    const id = keepOf(core, "loop", "t_line").keepId;
    const page = core.keeps.page(id)!;
    expect(page.line?.text).toBe("还是没变化。");
    expect(page.line?.at).toBe(page.rounds[0]!.at);
    // A newer silent round: the head has no older line to borrow (hel's 22-hour-old 上一轮).
    core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w_silent_new", taskId: "t_line", wakes: "task", reason: "#11230", state: "fired", at: new Date().toISOString() } as Bodies["waiter"] });
    core.keeps.sync();
    expect(core.keeps.page(id)!.line).toBeUndefined();
  });

  test("a round's line is read from a fenced or noisy answer, even a raw newline in its JSON", async () => {
    const ask = (text: string) => keepRoundAsk(async () => ({ text }));
    expect(await ask('Here it is:\n```json\n{"line": "新增 1 个产品。"}\n```')({ title: "t", said: "", report: "r", lang: "zh" })).toEqual({ line: "新增 1 个产品。" });
    expect(await ask('{"note":{"a":1}}\n{"line":"读好了"}')({ title: "t", said: "", report: "r", lang: "zh" })).toEqual({ line: "读好了" });
    expect(await ask('{"line":"第一行\n第二行"}')({ title: "t", said: "", report: "r", lang: "zh" })).toEqual({ line: "第一行 第二行" });
    // The plain line is the answer too (hel, 2026-12-26: two in three came so, and were thrown away).
    expect(await ask("8 个 PR 均已合入，未改动 GitHub。\n")({ title: "t", said: "", report: "r", lang: "zh" })).toEqual({ line: "8 个 PR 均已合入，未改动 GitHub。" });
    for (const no of ["", "Sure.\nHere is what happened:\nit went well", '{"line":""}', '{"line": "cut', "x".repeat(200)]) await expect(ask(no)({ title: "t", said: "", report: "r", lang: "zh" })).rejects.toThrow("no answer");
  });

  test("a failed reading is retried in memory; a done round writes one line, never a failed row", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_retry", ["第一次报告。"]);
    let calls = 0;
    const fakeRound: KeepRoundAsk = async () => {
      calls++;
      if (calls <= 2) throw new Error("the cheap model timed out");
      return { line: "读好了" };
    };
    const { core, clock } = boot(t.dir, { roundAsk: fakeRound });
    await flush();
    const id = keepOf(core, "loop", "t_retry").keepId;
    core.keeps.page(id);
    await flush();
    clock.advance(31_000);
    core.keeps.page(id);
    await flush();
    clock.advance(2 * 60_000);
    core.keeps.page(id);
    await flush();
    const lines = core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["keep_round"] }).filter((e) => (e.body as Bodies["keep_round"]).keepId === id);
    expect(lines.filter((e) => (e.body as Bodies["keep_round"]).line).length).toBe(1);
    // A reader that couldn't answer is not the round's failure: no failed row for it, ever.
    expect(lines.filter((e) => (e.body as Bodies["keep_round"]).failed).length).toBe(0);
    expect(core.keeps.page(id)!.rounds[0]!.did).toBe("读好了");
    expect(calls).toBe(3);
  });

  test("a done round whose reader never answers still writes one line, never a failed round", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_noread", ["新增 1 个产品和 3 篇论文。"]);
    let calls = 0;
    const fakeRound: KeepRoundAsk = async () => {
      calls++;
      throw new Error("the cheap model timed out");
    };
    const { core, clock } = boot(t.dir, { roundAsk: fakeRound });
    await flush();
    const id = keepOf(core, "loop", "t_noread").keepId;
    core.keeps.page(id);
    await flush();
    clock.advance(31_000);
    core.keeps.page(id);
    await flush();
    clock.advance(2 * 60_000);
    core.keeps.page(id);
    await flush();
    const rows = core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["keep_round"] }).filter((e) => (e.body as Bodies["keep_round"]).keepId === id).map((e) => e.body as Bodies["keep_round"]);
    expect(calls).toBe(3);
    expect(rows.filter((b) => b.line).length).toBe(1);
    expect(rows.filter((b) => b.failed).length).toBe(0);
    expect(rows[0]!.line).toBe("新增 1 个产品和 3 篇论文。");
    expect(core.keeps.page(id)!.rounds[0]!.did).toBe("新增 1 个产品和 3 篇论文。");
  });

  test("a routine run ending done writes exactly one keep_round with a line", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    log.append({ stream: "task:t_done_run", origin: "partner", kind: "task_open", body: { taskId: "t_done_run", title: "早报", project: "", place: { kind: "none" }, harness: "codex", brief: "读邮件。", language: "zh" } as never });
    log.append({ stream: "task:t_done_run", origin: "system", kind: "task_state", body: { taskId: "t_done_run", attention: "done", residency: "cold" } });
    log.append({ stream: "task:t_done_run", origin: "task", kind: "report", body: { taskId: "t_done_run", state: "done", summary: "新增 1 个产品和 3 篇论文；arXiv 尚有未发布内容待下次补查。", questions: [], evidence: [] } });
    log.append({ stream: "routine:rt_digest", origin: "system", kind: "routine_run", body: { routineId: "rt_digest", runId: "run_done", scheduledFor: new Date(Date.now() - 60 * 60_000).toISOString(), state: "started", taskId: "t_done_run" } });
    log.append({ stream: "routine:rt_digest", origin: "system", kind: "routine_run", body: { routineId: "rt_digest", runId: "run_done", scheduledFor: new Date(Date.now() - 60 * 60_000).toISOString(), state: "done", taskId: "t_done_run", tokens: 1200 } });
    log.close?.();
    const fakeRound: KeepRoundAsk = async () => ({ line: "新增 1 个产品和 3 篇论文；arXiv 尚有未发布内容待下次补查。" });
    const { core } = boot(t.dir, { roundAsk: fakeRound });
    await flush();
    const id = keepOf(core, "routine", "rt_digest").keepId;
    core.keeps.page(id);
    await flush();
    core.keeps.page(id);
    await flush();
    const rows = core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["keep_round"] }).filter((e) => (e.body as Bodies["keep_round"]).keepId === id).map((e) => e.body as Bodies["keep_round"]).filter((b) => b.round === "run:run_done");
    expect(rows.length).toBe(1);
    expect(rows[0]!.line).toBe("新增 1 个产品和 3 篇论文；arXiv 尚有未发布内容待下次补查。");
    expect(rows[0]!.failed).toBeUndefined();
  });

  test("a round that really failed writes one failed row, never a line", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    log.append({ stream: "task:t_failed_run", origin: "partner", kind: "task_open", body: { taskId: "t_failed_run", title: "早报", project: "", place: { kind: "none" }, harness: "codex", brief: "读邮件。", language: "zh" } as never });
    log.append({ stream: "task:t_failed_run", origin: "system", kind: "task_state", body: { taskId: "t_failed_run", attention: "failed", residency: "cold" } });
    log.append({ stream: "task:t_failed_run", origin: "task", kind: "report", body: { taskId: "t_failed_run", state: "failed", summary: "GitHub 未登录，评审没做成。", questions: [], evidence: [] } });
    log.append({ stream: "routine:rt_digest", origin: "system", kind: "routine_run", body: { routineId: "rt_digest", runId: "run_failed", scheduledFor: new Date(Date.now() - 60 * 60_000).toISOString(), state: "started", taskId: "t_failed_run" } });
    log.append({ stream: "routine:rt_digest", origin: "system", kind: "routine_run", body: { routineId: "rt_digest", runId: "run_failed", scheduledFor: new Date(Date.now() - 60 * 60_000).toISOString(), state: "failed", taskId: "t_failed_run", reason: "GitHub 未登录" } });
    log.close?.();
    let calls = 0;
    const fakeRound: KeepRoundAsk = async () => {
      calls++;
      return { line: "读好了" };
    };
    const { core } = boot(t.dir, { roundAsk: fakeRound });
    await flush();
    const id = keepOf(core, "routine", "rt_digest").keepId;
    core.keeps.page(id);
    await flush();
    core.keeps.page(id);
    await flush();
    const rows = core.log.read({ fromSeq: 0, limit: 100_000, kinds: ["keep_round"] }).filter((e) => (e.body as Bodies["keep_round"]).keepId === id).map((e) => e.body as Bodies["keep_round"]).filter((b) => b.round === "run:run_failed");
    expect(calls).toBe(0);
    expect(rows.length).toBe(1);
    expect(rows[0]!.failed).toBe(true);
    expect(rows[0]!.line).toBeUndefined();
    expect(core.keeps.page(id)!.rounds.some((r) => r.state === "failed" && r.taskId === "t_failed_run")).toBe(true);
  });

  test("a review standing belongs only to a review Keep and expires with its round", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    // A review task: the partner said needs.reviews at open, its round called review_report, then it woke again.
    const log = (await import("../src/log.ts")).openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    log.append({ stream: "task:t_rev2", origin: "partner", kind: "task_open", body: { taskId: "t_rev2", title: "Review the queue", project: "", place: { kind: "none" }, harness: "codex", brief: "每 30 分钟 review 一轮。", needs: { reviews: true } } as never });
    log.append({ stream: "task:t_rev2", origin: "system", kind: "task_state", body: { taskId: "t_rev2", attention: "blocked", residency: "cold" } });
    log.append({ stream: "task:t_rev2", origin: "system", kind: "task_loop", body: { taskId: "t_rev2", state: "on", reason: "review", everyMs: 30 * 60_000, rhythmBy: "task", since: new Date(Date.now() - 600_000).toISOString(), by: "brief" } as TaskLoopBody });
    log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w_rev2_1", taskId: "t_rev2", wakes: "task", reason: "review", state: "fired", at: new Date().toISOString() } as Bodies["waiter"] });
    log.append({ stream: "task:t_rev2", origin: "task", kind: "task_event", body: { taskId: "t_rev2", role: "tool", tool: { name: "review_report", input: { prs: [{ ref: "nowledge-co/mem#1", changed: true }] } } } as never });
    log.append({ stream: "task:t_rev2", origin: "task", kind: "report", body: { taskId: "t_rev2", state: "done", summary: "1 个请求在等你看。", questions: [], evidence: [] } });
    log.close?.();
    const { core, clock } = boot(t.dir);
    await flush();
    const sheet = core.keeps.sheets("default").find((x) => x.id === keepOf(core, "loop", "t_rev2").keepId)!;
    expect(sheet.reviews?.waiting).toBe(1);
    // A new round: the old standing expires (it belonged to the last round).
    clock.advance(60_000);
    core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w_rev2_2", taskId: "t_rev2", wakes: "task", reason: "review", state: "fired", at: new Date().toISOString() } as Bodies["waiter"] });
    core.keeps.sync();
    expect(core.keeps.sheets("default").find((x) => x.id === keepOf(core, "loop", "t_rev2").keepId)!.reviews).toBeUndefined();
    // A reviewed PR is never owned, even when a report names it.
    core.work.owned.reviewed("t_rev2", ["nowledge-co/mem#1"]);
    await flush();
    expect(core.work.owned.of("t_rev2")).not.toContain("nowledge-co/mem#1");
  });

  test("a loop's Keep follows its current rhythm, not the first one", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedStall(t.dir, "t_rhythm", ["看过。"]);
    const { core } = boot(t.dir);
    await flush();
    const id = keepOf(core, "loop", "t_rhythm").keepId;
    expect(core.keeps.get(id)!.wakes).toEqual([{ kind: "every", everyMs: 10 * 60_000 }]);
    core.work.loops.every("t_rhythm", 60, "user");
    await flush();
    expect(core.keeps.get(id)!.wakes).toEqual([{ kind: "every", everyMs: 60 * 60_000 }]);
  });

  test("a helper's held task never gets its own loop Keep (B6)", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    seedHeldLoop(t.dir, "t_held", "nowledge-mem-pr-babysitter");
    const { core } = boot(t.dir);
    await flush();
    expect(core.keeps.all().some((k) => k.from.kind === "loop" && k.from.taskId === "t_held")).toBe(false);
    const held = core.keeps.ofTask("t_held");
    expect(held).toBeTruthy();
    expect(core.keeps.get(held!.id)!.from.kind).toBe("helper");
  });
});

describe("D650: the budget pause is an ask in words, with its number", () => {
  test("an offered budget is a clean two-significant-figure number, up", () => {
    expect(cleanTokensUp(10_538_604)).toBe(11_000_000);
    expect(cleanTokensUp(1_200_000)).toBe(1_200_000);
    expect(cleanTokensUp(950_000)).toBe(950_000);
    expect(cleanTokensUp(2_000_000)).toBe(2_000_000);
  });

  test("a routine paused for the month asks once, counts as needs-you, and Go raises the cap", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    seedEnds(t.dir);
    const { core } = boot(t.dir);
    await flush();
    const d = decisions(core).find((x) => x.budget);
    expect(d).toBeTruthy();
    expect(d!.question).toMatch(/used|usage|用量/);
    expect(d!.question).toContain("自动 PR 评审");
    expect(d!.question).toContain("2M");
    expect(d!.question).toContain("11M");
    expect(d!.question).not.toContain("budget");
    expect(d!.goLabel).toMatch(/Raise it to 11M|放宽到 11M/);
    expect(d!.holdLabel).toBe("先这样");
    expect(d!.defaultOption).toBe("hold");
    // Counted needs-you through the one open list, and the Keep's sheet says why in words.
    expect(core.tasks.onHand().openAsks!.ids).toContain(d!.decisionId);
    const k = keepOf(core, "routine", "rt_review");
    const sheet = core.keeps.sheets("default").find((x) => x.id === k.keepId)!;
    expect(sheet.asks).toBeGreaterThanOrEqual(1);
    expect(sheet.pausedWhy).toMatch(/used up|用量/);
    // No raw reason code reaches a card: not the sheet, not the page, not a skipped round's line.
    const page = core.keeps.page(k.keepId)!;
    expect(JSON.stringify({ sheet, page })).not.toContain("budget");
    expect(page.rounds.some((r) => /used up|用量/.test(r.did ?? ""))).toBe(true);
    // Go: the month is raised, the per-run cap stays within it, and it runs on its usual times again.
    core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: d!.decisionId, option: "go", by: "user" } });
    await flush();
    const r = core.work.routines.get("rt_review")!;
    expect(r.state).toBe("active");
    expect(r.budget.monthTokens).toBeGreaterThan(2_000_000);
    expect(r.budget.perRunTokens ?? 0).toBeLessThanOrEqual(r.budget.monthTokens);
  });
});
