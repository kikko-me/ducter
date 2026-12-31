// D1262: a rebuilt session starts well under the limit however old the home is, says what it left
// out, carries only what still stands, and is never cut in a loop. The fake model counts as real ones
// did on the author's home: the persona and tools, then so many of its tokens to one of our estimate's.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, TaskCard } from "../../protocol/src/index.ts";
import { createPartner } from "../src/partner.ts";
import { cutLimit, learned, mayCut, ratioNow, turnEnded, type CutState } from "../src/start-size.ts";
import { estTokens, type SegmentDigest } from "../src/spine/digest.ts";
import { memorySpineStore } from "../src/spine/spine.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

const dirs: string[] = [];
const lines: string[] = [];
const log = console.log;
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  lines.length = 0;
  console.log = log;
  delete process.env.DUCTER_PARTNER_WINDOW;
  delete process.env.DUCTER_PARTNER_RECUT_AT;
});

/** Seven weeks of talk: 90 parts, each with tasks that finished on their own stream, waits, promises and decisions. */
function months(w: { ratio: number; perTurn?: number; window: number; recutAt?: number; parts?: number; pin?: number; /** The window its agent says it has. */ says?: number }) {
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  const dir = mkdtempSync(join(tmpdir(), "ducter-start-"));
  dirs.push(dir);
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const tools = "a tool's words and its schema. ".repeat(3_600); // about 28K of our tokens, as the partner's are
  (fc.core.mcp as { described?: () => string }).described = () => tools;
  const store = memorySpineStore();
  const put = (id: string, attention: TaskCard["attention"], title = id) =>
    fc.cards.set(id, { taskId: id, persona: "p1", title, project: "", place: { kind: "none" }, harness: "claude-code", attention, residency: "warm", openedAt: new Date(clock.now()).toISOString(), updatedAt: new Date(clock.now()).toISOString() } as TaskCard);
  const ch = (e: { origin: "user" | "partner" | "system"; kind: string; body: unknown }) => fc.core.log.append({ stream: "channel", ...e } as never) as { seq: number };
  let o = 0;
  let d = 0;
  for (let i = 1; i <= (w.parts ?? 90); i++) {
    clock.advance(12 * 3_600_000);
    const t = `t_done${String(i).padStart(3, "0")}`;
    put(t, i % 7 ? "done" : "dropped");
    const said = ch({ origin: "user", kind: "user_msg", body: { text: `第 ${i} 天：更新说明一律用中文写，第 ${i} 条规矩。${"这件事做得差不多了，边角也看过。".repeat(14)}` } }).seq;
    ch({ origin: "partner", kind: "ack", body: { jobId: `j${i}`, text: "我去做。", replyTo: said } });
    const run = ch({ origin: "partner", kind: "job_status", body: { jobId: `j${i}`, taskId: t, text: `做第 ${i} 件事`, state: "running" } }).seq;
    // Its result is on the task's own stream, as the runner logs it: the conversation never sees it.
    fc.core.log.append({ stream: `task:${t}`, origin: "task", kind: "report", body: { taskId: t, state: "done", summary: "好了" } } as never);
    const wait = ch({ origin: "partner", kind: "waiter", body: { waiterId: `w${i}`, at: "2026-12-01T00:00:00Z", reason: "CI 绿了再说", state: "armed" } }).seq;
    const promise = ch({ origin: "partner", kind: "ai_msg", body: { text: `做完第 ${i} 件我来告诉你。`, replyTo: said } }).seq;
    const loose = ch({ origin: "partner", kind: "ai_msg", body: { text: `第 ${i} 个想法以后再看。` } }).seq;
    ch({ origin: "partner", kind: "decision", body: { decisionId: `q${i}`, taskId: t, question: `合并第 ${i} 个改动？`, goLabel: "合并", defaultOption: "hold" } });
    const go = ch({ origin: "user", kind: "decision_resolved", body: { decisionId: `q${i}`, option: "go", by: "user" } }).seq;
    const body: SegmentDigest = {
      v: 1, id: `S${String(i).padStart(4, "0")}`, from: said, to: go, t0: new Date(clock.now()).toISOString(), t1: new Date(clock.now()).toISOString(), srcTokens: 9_000, writer: "fake",
      toc: Array.from({ length: 5 }, (_, k) => ({ from: said, to: go, gist: `第 ${i} 天的第 ${k} 件事，说清楚了怎么做和为什么这么做`, keys: ["发布", `PR-${i * 10 + k}`] })),
      decisions: [
        { id: `D-${++d}`, text: `发布说明用中文写，第 ${i} 条规矩`, at: said },
        ...Array.from({ length: 5 }, (_, k) => ({ id: `D-${++d}`, text: `合并第 ${i} 个改动的第 ${k} 部分，按现在这版直接进主干，不再另外开一个分支`, at: go })),
      ],
      superseded: [],
      anchors: [{ at: said, quote: `第 ${i} 条规矩` }],
      opened: [
        { id: `O-${++o}`, who: "me", text: `report the result of task ${t} "做第 ${i} 件事"`, at: run, ref: `task:${t}` },
        { id: `O-${++o}`, who: "me", text: "come back when: CI 绿了再说", at: wait, ref: `waiter:w${i}` },
        { id: `O-${++o}`, who: "me", text: `做完第 ${i} 件告诉用户结果`, at: promise },
        { id: `O-${++o}`, who: "me", text: `以后再看第 ${i} 个想法`, at: loose },
      ],
      closed: [], windows: [], narrative: "做了很多事。".repeat(20),
    };
    store.freeze({ id: body.id, kind: "segment", fromSeq: body.from, toSeq: body.to, body });
  }
  // The last part's wait fired after its digest was frozen; every older one had too.
  for (let i = 1; i < (w.parts ?? 90); i++) ch({ origin: "system", kind: "waiter", body: { waiterId: `w${i}`, at: "2026-12-01T00:00:00Z", reason: "CI 绿了再说", state: "fired" } });
  const base = 28_000 + 9_000;
  let held = 0;
  const sizes: number[] = [];
  let sessions = 0;
  const fr = fakeRunner((input, s) => {
    if (s.inputs.length === 1) (held = base), sessions++;
    held += estTokens(input) + (w.perTurn ?? 1_500);
    s.say("好。");
    const contextTokens = Math.round(held * w.ratio);
    sizes.push(contextTokens);
    s.emit({ role: "system", turnEnd: true, usage: { inputTokens: 10, contextTokens, ...(w.says ? { contextWindow: w.says } : {}), turn: { input: contextTokens, output: 5 } } } as never);
  });
  if (w.pin) (fc.core as { said?: unknown }).said = { keptFrom: (seq: number) => (seq === w.pin ? [{}] : []) };
  Object.assign(process.env, { DUCTER_PARTNER_WINDOW: String(w.window), ...(w.recutAt ? { DUCTER_PARTNER_RECUT_AT: String(w.recutAt) } : {}) });
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, persistState: false, onError: (e) => log(String((e as Error)?.stack ?? e).slice(0, 400)), spine: { store, writer: {
    name: "fake", write: async () => "",
    // Shortens as a model does.
    ask: async (p: string) => JSON.stringify({ lines: [...p.slice(p.lastIndexOf("LINES\n")).matchAll(/^#(\d+) (.*)$/gm)].map((m) => ({ n: +m[1]!, short: m[2]!.slice(0, 40) })) }),
  }, pokeMs: 0, cut: { hiTokens: 24_000, minTokens: 1e9, quietMs: 1e15 } } });
  const say = async (text: string) => {
    await new Promise((r) => setTimeout(r, 20)); // what runs behind a start: the words condensed
    clock.advance(60_000);
    partner.onTrigger(ch({ origin: "user", kind: "user_msg", body: { text } }) as never);
    await partner.idle();
  };
  return { fc, fr, partner, say, sizes, put, store, sessions: () => sessions, seed: () => fr.sessions.at(-1)!.inputs[0]! };
}

for (const [name, w] of Object.entries({
  "Codex, cut at 160K": { ratio: 1.2, window: 200_000, recutAt: 160_000 },
  "Opus, cut at 160K": { ratio: 1.6, window: 200_000, recutAt: 160_000 },
  "Opus, cut at 120K (the default)": { ratio: 1.6, window: 200_000, recutAt: 120_000 },
  "a small window": { ratio: 1.2, window: 100_000, recutAt: 80_000 },
  "a million": { ratio: 1.6, window: 1_000_000, recutAt: 400_000 },
}))
  test(`a home of months, ${name}: the session it starts lasts`, async () => {
    const h = months(w);
    const turns = 24;
    for (let i = 0; i < turns; i++) await h.say(`第 ${i} 句`);
    expect(h.sizes[0]!).toBeLessThan(w.recutAt); // the first start, before its model ever said a size
    expect(h.sessions()).toBeLessThanOrEqual(1 + Math.ceil(turns / 5)); // one a turn before
    await h.partner.close();
  });

test("what is over is gone from the start, what stands is in it, and what was left out is named", async () => {
  const h = months({ ratio: 1.6, window: 200_000, recutAt: 160_000, pin: 1 });
  h.put("t_done090", "working");
  await h.say("在吗");
  const items = /<open_items>([\s\S]*?)<\/open_items>/.exec(h.seed())![1]!;
  expect(items).toContain("t_done090"); // its task is at work
  expect(items).toContain("O-358"); // its wait is still armed
  expect(items).not.toMatch(/report the result of task t_done0[0-8]/); // finished, said only on the task's own stream
  expect(items).toContain("做完第 1 件告诉用户结果"); // a promise with no id is never called over
  expect(items).toContain("第 1 条规矩"); // a rule was kept from it: the oldest line of all, and never left out
  expect(items).toMatch(/of them a tap on a question from a task now done/);
  expect(items).toContain("log_search");
  for (let i = 1; i <= 90; i++) expect(h.seed()).toContain(`第 ${i} 条规矩`); // every rule of theirs, the oldest too
  await h.partner.close();
});

test("a session over its limit at once is made smaller, then left; it never goes on being cut, and says so", async () => {
  // A model that reads 90K at every turn: no start can be small enough.
  const h = months({ ratio: 1.6, perTurn: 90_000, window: 200_000, recutAt: 120_000 });
  for (let i = 0; i < 12; i++) await h.say(`第 ${i} 句`);
  expect(h.sessions()).toBe(3); // the first, one at its real size, one with half as much
  expect(estTokens(h.fr.sessions[1]!.inputs[0]!)).toBeLessThan(estTokens(h.fr.sessions[0]!.inputs[0]!));
  expect(lines.filter((l) => l.startsWith("[partner] the conversation's session"))).toHaveLength(3);
  expect(lines.filter((l) => l.startsWith("[partner] the conversation's session")).at(-1)).toContain("is left as it is"); // a reply's own time line comes after it (D1261)
  await h.partner.close();
});

test("one odd turn doesn't shrink the next start, and output its agent may have cut teaches nothing", async () => {
  expect(ratioNow(undefined)).toBe(1.5);
  expect(ratioNow([2.5])).toBe(1.5);
  expect(ratioNow([1.2, 1.2, 2.5, 1.2, 1.2])).toBe(1.2);
  expect(ratioNow([1.2, 1.2, 1.2])).toBeCloseTo(1.2);
  expect(learned([1.2], 1e6, 30_000)).toEqual([1.2, 2.5]);
  expect(learned([1.2], 5_000, 100)).toEqual([1.2]);
});

test("a session left as it is gets another try a dozen turns on, never sooner", () => {
  let s: CutState = { turns: 1, soon: 2 };
  let n = 0;
  for (; !mayCut(s).cut; n++) s = turnEnded(mayCut(s).next, true);
  expect(n).toBe(11);
});

test("a home of a day starts as it did: nothing left out, nothing said about it", async () => {
  const h = months({ ratio: 1.6, window: 200_000, recutAt: 120_000, parts: 2 });
  await h.say("在吗");
  expect(h.seed()).not.toContain("not listed: nothing shows");
  expect(h.seed()).toContain("第 2 条规矩");
  expect((h.fc.events.filter((e) => e.kind === "partner_session") as { body: Bodies["partner_session"] }[]).filter((e) => e.body.event === "recut")).toHaveLength(0);
  await h.partner.close();
});

test("the limit: room after a large start, the window over both, and the person's own number over all (D1269)", () => {
  const at = (start: number, window = 200_000, set?: number) => cutLimit({ floor: 120_000, window, start, ...(set ? { set } : {}) });
  expect(at(50_000)).toBe(120_000); // a new home: principle 2's budget, as before
  expect(at(100_000)).toBe(155_000);
  expect(at(140_000)).toBe(160_000); // never past four fifths of the window
  expect(at(50_000, 128_000)).toBe(102_400); // a small window: its four fifths, though that is under 120K
  expect(at(100_000, 128_000)).toBe(102_400);
  expect(at(100_000, 128_000, 90_000)).toBe(90_000);
  expect(at(50_000, 200_000, 160_000)).toBe(160_000);
});

/** Turns each session lasted, and the largest one got, over 60 turns that add 3,600 of the model's tokens each. */
async function lasts(w: { ratio: number; window: number; parts?: number; recutAt?: number; says?: number }) {
  const h = months({ ...w, perTurn: Math.round(3_600 / w.ratio) });
  for (let i = 0; i < 60; i++) await h.say(`第 ${i} 句`);
  const turns = h.fr.sessions.map((x) => x.inputs.length);
  await h.partner.close();
  return { turns, start: h.sizes[0]!, start2: h.sizes[turns[0]!], most: Math.max(...h.sizes) };
}
for (const [name, w, least, most] of [
  ["Claude, talkative", { ratio: 1.6, window: 200_000 }, 12, 165_000],
  ["Claude, talkative, the person set 120K", { ratio: 1.6, window: 200_000, recutAt: 120_000 }, 1, 125_000],
  ["Claude, new", { ratio: 1.6, window: 200_000, parts: 2 }, 12, 125_000],
  ["Codex, talkative", { ratio: 1.2, window: 200_000, says: 190_000 }, 12, 157_000],
  ["Codex, new", { ratio: 1.2, window: 200_000, parts: 2, says: 190_000 }, 15, 125_000],
  ["a model with 128K, talkative", { ratio: 1.2, window: 200_000, says: 128_000 }, 1, 128_000],
  ["a model with 128K, new", { ratio: 1.2, window: 200_000, parts: 2, says: 128_000 }, 8, 107_000],
] as const)
  test(`turns between cuts: ${name}`, async () => {
    const got = await lasts(w);
    if (process.env.DUCTER_BUDGET_PRINT) log(name, JSON.stringify(got));
    const whole = got.turns.slice(0, -1); // the last one was still going
    for (const n of whole) expect(n).toBeGreaterThanOrEqual(least);
    expect(got.most).toBeLessThan(most);
  });
