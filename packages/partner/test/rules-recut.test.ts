// D762: the rules eval's week (eval/rules-recut) without a model. Today's seed has none of
// the three rules in view (outside the window, not a digest anchor or gist); the seed with
// <your_words> has every one; the trimmed window holds more of the person's lines in the same
// budget. The real-model arms are eval/rules-recut/run.ts.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seedsFor } from "../eval/rules-recut/lib.ts";
import { allRulesScenarios, rulesCapScenarios, rulesLongScenarios, rulesRecutScenarios } from "../eval/rules-recut/scenarios.ts";
import { CAP_WEEK_CAP, ruleSaid, weeks } from "../eval/rules-recut/corpus.ts";
import { sharedCache, sharedWriter } from "../eval/rules-recut/shared-writer.ts";
import { openLog } from "../../core/src/log.ts";
import type { DigestWriter, WriterInput } from "../src/spine/writer.ts";
import { YOUR_WORDS_LINE_CHARS } from "../src/your-words.ts";

const dir = mkdtempSync(join(tmpdir(), "ducter-rules-recut-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

for (const lang of ["zh", "en"] as const) {
  test(`${lang}: the rules are out of today's seed and in <your_words>`, async () => {
    const s = await seedsFor(dir, lang);
    expect(s.digests).toBeGreaterThanOrEqual(2);
    expect(s.rules.map((r) => r.rule).sort()).toEqual(["bold", "merge", "table"]);
    for (const r of s.rules) {
      expect(r.at.today).toBe("none");
      expect(r.at.words).toBe("words");
      expect(["words", "window"]).toContain(r.at.trim);
    }
    // Paid only at a cut: the block is the person's lines, bounded.
    expect(s.tokens.words).toBeGreaterThan(s.tokens.today);
    expect(s.tokens.words - s.tokens.today).toBeLessThan(16_000);
    // The trimmed window starts earlier (more of the person's lines verbatim) for about the same tokens.
    expect(s.windowStart.trim).toBeLessThanOrEqual(s.windowStart.words);
    expect(s.tokens.trim).toBeLessThanOrEqual(s.tokens.words + 50);
  });
}

test("the corpus is sound: anchors are exact, rules are never anchors, every scenario seeds its week", () => {
  for (const lang of ["zh", "en"] as const) {
    for (const l of weeks[lang]) {
      if (l.anchor) expect(l.user!.includes(l.anchor)).toBe(true);
      expect(!!(l.rule && l.anchor)).toBe(false);
    }
  }
  expect(rulesRecutScenarios).toHaveLength(6);
  for (const sc of rulesRecutScenarios) {
    expect(sc.recutTokens).toBe(1_000);
    expect(sc.steps.length).toBeGreaterThanOrEqual(3); // a cold start and two re-cuts before the probe
    expect(sc.seed!.length).toBe(weeks[sc.rulesWeek!].length);
  }
});

// ---------- D768: the two harder weeks and the shared real writer ----------

test("long week: the bold rule sits past the 600-character head, and the block's kept tail carries it", async () => {
  for (const lang of ["zh", "en"] as const) {
    const l = weeks[`long-${lang}`].find((x) => x.rule === "bold")!;
    expect(l.user!.endsWith(l.said!)).toBe(true);
    expect([...l.user!].indexOf([...l.said!][0]!)).toBeGreaterThanOrEqual(0);
    expect([...l.user!].length - [...l.said!].length).toBeGreaterThan(YOUR_WORDS_LINE_CHARS); // past the head
    const s = await seedsFor(dir, `long-${lang}`);
    for (const r of s.rules) expect(r.at.words).toBe("words");
  }
});

test("cap week: the person's lines pass the scaled cap, and every line is still there (D1262)", async () => {
  for (const lang of ["zh", "en"] as const) {
    const pastes = weeks[`cap-${lang}`].filter((x) => x.user && [...x.user].length > 200);
    expect(pastes.length).toBeGreaterThanOrEqual(20);
    const s = await seedsFor(dir, `cap-${lang}`);
    expect(s.tokens.words - s.tokens.today).toBeGreaterThan(CAP_WEEK_CAP); // nothing yields
    for (const r of s.rules) expect([r.rule, r.at.words]).toEqual([r.rule, "words"]);
    expect(s.rules.every((r) => r.text === ruleSaid(weeks[`cap-${lang}`].find((x) => x.rule === r.rule)!))).toBe(true);
  }
  for (const sc of rulesCapScenarios) expect(sc.yourWordsCap).toBe(CAP_WEEK_CAP);
  expect(rulesLongScenarios).toHaveLength(2);
  expect(new Set(allRulesScenarios.map((s) => s.id)).size).toBe(allRulesScenarios.length);
});

test("the shared writer: one model call per part, replayed to a Log that numbers the same week differently", async () => {
  let calls = 0;
  const real: DigestWriter = {
    name: "fake",
    async write(i: WriterInput) {
      calls++;
      const u = i.units[0]!.e.seq;
      return JSON.stringify({ toc: [{ from: i.from, to: i.to, gist: `starts at #${u}, see acme/web#12`, keys: [] }], decisions: [], superseded: [], anchors: [{ at: u, quote: "x" }], opened: [], closed: [], narrative: "" });
    },
  };
  const make = (name: string, offset: number) => {
    const log = openLog({ path: join(dir, `${name}.db`), persona: "t", clock: { now: () => 0 } });
    for (let k = 0; k < offset; k++) log.append({ stream: "task:x", origin: "system", kind: "task_event", body: { taskId: "x", role: "system", text: "noise" } as never });
    const a = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "hello" } });
    const b = log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "hi" } });
    const input = { id: "S1", from: a.seq, to: b.seq, units: [a, b].map((e) => ({ e, line: `#${e.seq} [${offset ? "09:14" : "09:02"} ] ${(e.body as { text: string }).text}`, tokens: 1 })), inForce: [], open: [], mustKeep: [] } as WriterInput;
    return { log, input, a: a.seq, b: b.seq };
  };
  const cache = sharedCache();
  const one = make("one", 0);
  const two = make("two", 5);
  const r1 = JSON.parse(await sharedWriter(real, one.log, cache).write(one.input));
  const r2 = JSON.parse(await sharedWriter(real, two.log, cache).write(two.input));
  expect(calls).toBe(1);
  expect(cache.stats).toEqual({ calls: 1, hits: 1 });
  expect(r1.toc[0]).toMatchObject({ from: one.a, to: one.b, gist: `starts at #${one.a}, see acme/web#12` });
  expect(r2.toc[0]).toMatchObject({ from: two.a, to: two.b, gist: `starts at #${two.a}, see acme/web#12` });
  expect(r2.anchors[0].at).toBe(two.a);
  one.log.close?.();
  two.log.close?.();
});
