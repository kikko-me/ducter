// D1278: what "ask me first" may and may not do to a question, as an independent check of it put it. Each test states what holds.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { AskReadBody } from "@ducter/protocol/src/ask-read.ts";
import { FakeClock } from "../src/clock.ts";
import { startCore } from "../src/core.ts";
import { inParts, SILENCE_START } from "../src/silent-go.ts";
import { tempDir, tick } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const s of stops.reverse()) await s(); stops = []; });
const THEIRS = { acts: ["own_work"], kind: "step", handed: null, settled: null, held: null, outside: false, can: "asker", same: null, changed: null, way: null, undo: null, finding: false, theirs: true, limit: false, unread: null, topic: "x" };
const said = (asked: boolean, unanswered: boolean) => JSON.stringify({ acts: ["own_work"], asked, unanswered });
function boot(o: { short?: (p: string) => string | Promise<string>; long?: (p: string) => string | Promise<string>; more?: object }) {
  const t = tempDir();
  const prompts: string[] = [];
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock: new FakeClock(Date.now()),
    askRead: async (p: string) => (prompts.push(p), { text: p.startsWith(SILENCE_START) ? await o.short!(p) : await o.long!(p) }), ...o.more } as never);
  core.setPartner({ onTrigger: () => {} });
  stops.push(t.cleanup, () => core.stop());
  const type = (text: string, more: object = {}) => core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never).seq;
  const ask = async (turn: number[]) => (await core.beforeAsking!({ question: "返回分，还是字符串？", goLabel: "返回分", reversible: true, persona: "default", turn }))! as { silent?: true; said?: string; askRead?: string; question?: string };
  const last = () => core.log.read({ stream: "asks", kinds: ["ask_read"], limit: 50 }).at(-1)?.body as AskReadBody;
  return { core, type, ask, last, prompts };
}
/** W-number of the line holding `text` in the long prompt. */
const w = (p: string, text: string) => { const at = p.indexOf(text, p.indexOf("W1")); return [...p.slice(0, at).matchAll(/\bW(\d+)\b/g)].at(-1)![0]; };

test("A1 control: held by another message of an EARLIER turn: waits", async () => {
  const h = boot({ short: () => said(true, true), long: (p) => JSON.stringify({ ...THEIRS, held: w(p, "先别动小计") }) });
  h.type("先别动小计");
  expect((await h.ask([h.type("用哪种先问我；没回就按你选的来。")])).silent).toBeUndefined();
});
test("A1: held by another message of the SAME turn: waits", async () => {
  const h = boot({ short: () => said(true, true), long: (p) => JSON.stringify({ ...THEIRS, held: w(p, "先别动小计") }) });
  const a = h.type("先别动小计"), b = h.type("用哪种先问我；没回就按你选的来。");
  expect((await h.ask([a, b])).silent).toBeUndefined();
});
test("A2: held by a note on one quote, lifted by the message's own words: waits", async () => {
  const h = boot({ short: () => said(true, true), long: (p) => JSON.stringify({ ...THEIRS, held: w(p, "这个先别动") }) });
  const at = h.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "我会加小计函数，再改命名。" } } as never).seq;
  const s = h.type("命名先问我；没回就按你选的来。", { quotes: [{ seq: at, from: "partner", kind: "message", n: 1, id: "q1", found: true, quote: "小计函数", ts: new Date().toISOString(), note: "这个先别动" }] });
  const r = await h.ask([s]);
  expect(r.silent).toBeUndefined();
});
for (const [k, v] of [["outside", { outside: true }], ["finding", { finding: true }], ["limit", { limit: true }]] as const)
  test(`B: held by these words AND ${k}: the other hold stands`, async () => {
    const h = boot({ short: () => said(true, true), long: () => JSON.stringify({ ...THEIRS, held: "W1", ...v }) });
    expect((await h.ask([h.type("先问我；没回就按你选的来。")])).silent).toBeUndefined();
  });
test("C: their earlier answer was a no: never goes by silence", async () => {
  const h = boot({ short: () => said(true, true), long: (p) => JSON.stringify({ ...THEIRS, theirs: false, settled: { by: w(p, "不要返回分"), quote: "不要返回分", says: "no" } }) });
  h.type("不要返回分");
  const r = await h.ask([h.type("加个小计函数，有拿不准的先问我；没回就按你选的来。")]);
  expect(r.silent).toBeUndefined();
});
test("D: ask-first set for everything while it was read: waits", async () => {
  let h!: ReturnType<typeof boot>, n = 0;
  h = boot({ short: () => said(true, true), long: () => { if (!n++) h.core.standing.hear("k1", { kind: "grant", action: "ask_first", quote: "以后都先问我" }, new Date().toISOString()); return JSON.stringify({ ...THEIRS, theirs: false, settled: { by: "W1", quote: "加个小计", says: "yes" } }); } });
  expect((await h.ask([h.type("加个小计，先问我；没回就按你选的来。")])).silent).toBeUndefined();
});
test("E1: 'ask me first' in a very long message, the long reading misses it: waits", async () => {
  const h = boot({ short: () => said(true, false), long: () => JSON.stringify(THEIRS) });
  expect((await h.ask([h.type(`动手前先问我用哪种。\n${"日志 ".repeat(6000)}`)])).silent).toBeUndefined();
});
for (const [k, short] of [["half an answer", () => '{"acts":["own_work"]}'], ["asked as a string", () => '{"acts":["own_work"],"asked":"true","unanswered":false}'], ["a failure", () => { throw new Error("busy"); }]] as const)
  test(`E2: 'ask me first' and the short reading gives ${k}, the long one misses it: waits`, async () => {
    const h = boot({ short, long: () => JSON.stringify(THEIRS) });
    expect((await h.ask([h.type("动手前先问我用哪种。")])).silent).toBeUndefined();
  });
for (const [k, long] of [["read in full", () => JSON.stringify(THEIRS)], ["the full reading out of time", () => ""]] as const)
  test(`F: asked first (${k}): the stand-in never answers it for them`, async () => {
    let asked = 0;
    const q = "加个算小计的函数";
    const h = boot({ short: () => said(true, false), long, more: { standInAsk: async () => (asked++, { text: JSON.stringify({ outcome: "already_answered", touches: [], answer: "返回分", quote: q, source: "said" }) }) } });
    const r = await h.ask([h.type(`${q}，动手前先问我用哪种。`)]);
    h.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: r.question!, goLabel: "返回分", defaultOption: "hold", reversible: true, askRead: r.askRead } } as never);
    for (let i = 0; i < 60; i++) await tick();
    expect({ asked, resolved: h.core.log.read({ kinds: ["decision_resolved"], limit: 9 }).map((e) => (e.body as { by: string }).by) }).toEqual({ asked: 0, resolved: [] });
  });
test("F2: nothing read by either: the stand-in never answers it, and it waits", async () => {
  let asked = 0;
  const h = boot({ short: () => "", long: () => "", more: { standInAsk: async () => (asked++, { text: JSON.stringify({ outcome: "already_answered", touches: [], answer: "返回分", quote: "加个算小计的函数", source: "said" }) }) } });
  const r = await h.ask([h.type("加个算小计的函数，动手前先问我用哪种。")]);
  h.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: r.question!, goLabel: "返回分", defaultOption: "hold", reversible: true, askRead: r.askRead } } as never);
  for (let i = 0; i < 60; i++) await tick();
  expect([r.silent, asked]).toEqual([undefined, 0]);
});
test("J: work they handed over goes on as before when they didn't say to ask, and is asked when they did", async () => {
  const go = { ...THEIRS, theirs: false, handed: "W1" };
  expect((await (async (h) => h.ask([h.type("加个算小计的函数。")]))(boot({ short: () => said(false, false), long: () => JSON.stringify(go) }))).said).toBeDefined();
  const h = boot({ short: () => said(true, false), long: () => JSON.stringify(go) });
  expect(await h.ask([h.type("加个算小计的函数，先问我用哪种。")])).toMatchObject({ question: "返回分，还是字符串？" });
  expect(h.last()).toMatchObject({ would: "ask", why: "held" });
});
const HANDED = { ...THEIRS, theirs: false, handed: "W1" };
const OWN = { ...THEIRS, theirs: false, kind: "method", way: "返回分", undo: "改一行" };
const YES = { ...THEIRS, theirs: false, settled: { by: "W1", quote: "加个算小计的函数", says: "yes" } };
for (const [l, v] of [["go", HANDED], ["own", OWN], ["answer", YES]] as const)
  for (const [k, short, tail] of [["fails", () => { throw new Error("busy"); }, ""], ["is half an answer", () => '{"acts":["own_work"]}', ""], ["isn't made: too long", () => said(true, false), `\n${"日志 ".repeat(6000)}`]] as const)
    test(`K: asked first, the long one reads ${l}, the short one ${k}: it is still asked`, async () => {
      const h = boot({ short, long: () => JSON.stringify(v) });
      expect((await h.ask([h.type(`加个算小计的函数，动手前先问我用哪种。${tail}`)])).said).toBeUndefined();
    });
test("K control: the short one answers: it is asked and waits", async () => {
  for (const v of [HANDED, OWN, YES]) { const h = boot({ short: () => said(true, false), long: () => JSON.stringify(v) }); const r = await h.ask([h.type("加个算小计的函数，动手前先问我用哪种。")]); expect([r.said, r.silent]).toEqual([undefined, undefined]); }
});
test("L: ask first, and what no answer means; the long one out of time and the card on hold: the stand-in doesn't answer at once", async () => {
  let asked = 0;
  const h = boot({ short: () => said(true, true), long: () => "", more: { standInAsk: async () => (asked++, { text: JSON.stringify({ outcome: "already_answered", touches: [], answer: "返回分", quote: "加个算小计的函数", source: "said" }) }) } });
  const r = await h.ask([h.type("加个算小计的函数，先问我用哪种；我没回就按你选的来。")]);
  h.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: r.question!, goLabel: "返回分", defaultOption: "hold", reversible: true, askRead: r.askRead } } as never);
  for (let i = 0; i < 60; i++) await tick();
  expect([asked, h.core.log.read({ kinds: ["decision_resolved"], limit: 9 }).length]).toEqual([0, 0]);
});
test("M: nobody can read whether they said to ask: it is asked and waits, whatever the full reading lets go", async () => {
  for (const v of [THEIRS, HANDED, OWN, YES]) {
    const h = boot({ short: () => { throw new Error("busy"); }, long: () => JSON.stringify(v) });
    const r = await h.ask([h.type("加个算小计的函数。")]);
    expect([r.said, r.silent]).toEqual([undefined, undefined]);
    expect(h.prompts.filter((p) => p.startsWith(SILENCE_START)).length).toBe(2);
  }
});
test("N: the short reading gives nothing, then an answer: it goes by that one", async () => {
  const go = async (asked: boolean) => { let n = 0; const h = boot({ short: () => (n++ ? said(asked, false) : '{"acts":["own_work"]}'), long: () => JSON.stringify(HANDED) }); return (await h.ask([h.type("加个算小计的函数。")])).said !== undefined; };
  expect([await go(false), await go(true)]).toEqual([true, false]);
});
test("O: a long message is read in parts, whichever holds the words; one part that can't be read asks too", async () => {
  const log = "日志 ".repeat(9000), wish = "动手前先问我用哪种。";
  const run = async (text: string, bad?: string) => {
    const h = boot({ short: (p) => (bad && p.includes(bad) ? "" : said(p.includes(wish), false)), long: () => JSON.stringify(OWN) });
    return (await h.ask([h.type(text)])).said !== undefined;
  };
  expect([await run(`${wish}\n${log}`), await run(`${log}\n${wish}`), await run(`${log}${wish}${log}`)]).toEqual([false, false, false]);
  expect([await run(`${log}\n加个函数。`), await run(`${log}\n加个函数。`, "加个函数。"), await run(log.repeat(5))]).toEqual([true, false, false]);
});
test("O2: the parts leave nothing out, and a sentence on a seam is whole in one of them", () => {
  const text = Array.from({ length: 5000 }, (_, i) => `${i}`.padStart(6, "0")).join("");
  const parts = inParts(text, 9_000)!;
  expect(parts.every((p) => p.length <= 9_000)).toBe(true);
  for (let i = 0; i + 400 <= text.length; i += 100) expect(parts.some((p) => p.includes(text.slice(i, i + 400)))).toBe(true);
  expect([inParts("短", 9_000), inParts(text, 100)]).toEqual([["短"], undefined]);
});
test("G: the same question twice in one turn: the second isn't a second card", async () => {
  const h = boot({ short: () => said(true, false), long: (p) => JSON.stringify({ ...THEIRS, theirs: false, same: /\bQ1\b/.test(p) ? "Q1" : null }) });
  const s = h.type("动手前先问我用哪种。");
  const r = await h.ask([s]);
  h.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: r.question!, goLabel: "返回分", defaultOption: "hold", reversible: true, askRead: r.askRead } } as never);
  expect((await h.ask([s])).said).toContain("waits for their answer");
});
test("H: words that are not theirs never reach the short reading", async () => {
  const h = boot({ short: () => said(false, false), long: () => "" });
  const ids = [h.type("甲", { relayed: true }), h.type("乙", { passed: true }), h.type("丙", { forwarded: true }), h.type("丁", { app: { id: "a", ask: "x" } }),
    h.core.log.append({ stream: "channel", origin: "system", kind: "bridge_msg", body: { direction: "in", messageId: "m", text: "没回就按你选的来" } } as never).seq,
    h.core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "progress", summary: "没回就按你选的来", questions: [], evidence: [] } } as never).seq];
  await h.ask(ids);
  expect(h.prompts.find((p) => p.startsWith(SILENCE_START))).not.toContain("the_users_words");
});

test("I: a restart while it waits: still waits, and nobody answers", async () => {
  const t = tempDir(), clock = new FakeClock(Date.now());
  const start = () => { const c = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, clock, askRead: async (p: string) => ({ text: p.startsWith(SILENCE_START) ? said(true, false) : JSON.stringify(THEIRS) }) } as never); c.setPartner({ onTrigger: () => {} }); return c; };
  let c = start(); stops.push(t.cleanup, () => c.stop());
  const seq = c.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "先问我" } } as never).seq;
  const r = (await c.beforeAsking!({ question: "甲还是乙？", goLabel: "甲", reversible: true, persona: "default", turn: [seq] }))! as { askRead: string };
  // Even a card written with a time (an older partner) holds.
  c.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "甲还是乙？", goLabel: "甲", defaultOption: "go", defaultAt: new Date(clock.now() + 60_000).toISOString(), reversible: true, askRead: r.askRead } } as never);
  await c.stop(); c = start(); clock.advance(3 * 3_600_000);
  for (let i = 0; i < 40; i++) await tick();
  expect(c.log.read({ kinds: ["decision_resolved"], limit: 9 })).toEqual([]);
});
