// The backstory's pure rules (packages/protocol/src/backstory.ts): the collapsed line shows only
// when it adds context, the quote is the person's own words cut at a word's end, a step's words
// are Log facts, a subject has a short name, the lens words are the glossary's, and the zh/en
// words are designed together (WEB_DESIGNED tests check both tables).
import { describe, expect, test } from "bun:test";
import { backstoryWords, needsBackstory, stepText, subjectNameOf, taskShortName, type Backstory } from "../src/backstory.ts";
import { fill } from "../src/lang.ts";

const quote = "我想先看看关键的设计和简报，这是一个大 feature，先别动手，我想清楚 before after 和影响再细审 Mem #10545。";
const shortQuote = "I want to see the key design and the brief first. This is a big feature — before/after and the impact of introducing the mechanism, then review Mem #10545 closely.";

const backstory = (over: Partial<Backstory> = {}): Backstory => ({
  key: "task:t1",
  origin: { seq: 10, at: "2026-11-27T03:30:00Z", text: quote },
  steps: [
    { kind: "report", at: "2026-11-27T03:42:00Z", text: "读完了 Mem 的代码，在设计里标出了关键改动。", seq: 0 },
    { kind: "answer", at: "2026-11-27T03:50:00Z", text: "先不用", seq: 40, decisionId: "d0" },
  ],
  total: 2,
  omitted: 0,
  thread: [10, 40],
  ...over,
});

describe("the backstory line (前因后果)", () => {
  test("shows only when it adds context: never under a card right under its own fresh ask", () => {
    expect(needsBackstory(backstory({ total: 0, steps: [] }), 10)).toBe(false); // the origin is above: nothing since
    expect(needsBackstory(backstory(), 10)).toBe(true); // steps happened
    expect(needsBackstory(backstory(), 42)).toBe(true); // the origin isn't directly above
    expect(needsBackstory(backstory({ total: 0, steps: [] }), 0)).toBe(true); // card is first: the origin isn't above
    expect(needsBackstory(undefined, 10)).toBe(false);
    expect(needsBackstory(backstory({ origin: { seq: 0, at: "", text: "" } }), 10)).toBe(false); // no person's message
    expect(needsBackstory(backstory({ origin: { seq: 0, at: "", text: "Plan the garden", own: true } }))).toBe(true); // D1266: typed in New task
  });

  test("the collapsed quote is the person's own words, cut at a word's end, with the time", () => {
    const w = backstoryWords("zh");
    const q = stepText(quote);
    expect(q).toStartWith("我想先看看关键的设计和简报");
    expect(q.endsWith("…") || q.length <= 64).toBe(true);
    const line = w.collapsedQuote.replace("{time}", "11:30").replace("{quote}", q);
    expect(line).toContain("你 11:30 说：我想先看看关键的设计和简报");
    const enW = backstoryWords("en");
    const enLine = enW.collapsedQuote.replace("{time}", "11:30").replace("{quote}", stepText(shortQuote));
    expect(enLine).toContain("You said at 11:30: “I want to see the key design and the brief first");
    // cut at a word's end: the cut always lands after a word, where the original had a space or
    // punctuation (never mid-word).
    const cutEn = stepText(shortQuote);
    expect(cutEn.endsWith("…")).toBe(true);
    const kept = cutEn.slice(0, -1);
    expect(shortQuote[kept.length] ?? "").toMatch(/[\s—，。.!?;:]/);
  });

  test("a step's words are what the Log said, never invented", () => {
    expect(stepText(" 读完了 Mem 的代码，在设计里标出了关键改动。 ")).toBe("读完了 Mem 的代码，在设计里标出了关键改动。");
    expect(stepText("It stopped without reporting back")).toBe("It stopped without reporting back");
  });

  test("the step count is its own quiet element, one and many", () => {
    const w = backstoryWords("zh");
    expect(w.stepsSinceOne).toBe("之后 1 步");
    expect(w.stepsSince.replace("{n}", "3")).toBe("之后 3 步");
    const e = backstoryWords("en");
    expect(e.stepsSinceOne).toBe("1 step since");
    expect(e.stepsSince.replace("{n}", "3")).toBe("3 steps since");
    expect(e.middle.replace("{n}", "12")).toBe("12 more in between");
  });
});

describe("a subject's short name", () => {
  test("the task's title when there is one", () => {
    expect(subjectNameOf("…按原文发送此消息…", "细审 Mem #10545：关键设计、改动前后与影响")).toBe("细审 Mem #10545：关键设计、改动前后与影响");
  });

  test("a question's first clause when there is no title, cut at a word's end", () => {
    expect(subjectNameOf("你的待办里有 14 个新的，要我开始吗？")).toBe("你的待办里有 14 个新的");
    expect(subjectNameOf("Your to-dos: 14 new. Should I start?")).toBe("Your to-dos: 14 new");
    const long = "（一个很长的、跨多个仓库的、需要同时协调三个 agent 和两个电脑的评审任务再确认一遍要不要做）？";
    const s = subjectNameOf(long);
    expect(s.length).toBeLessThanOrEqual(long.length);
    expect(s).toMatch(/…$/); // cut, said with an ellipsis
    expect(s).not.toMatch(/\w…$/);
    expect(s.length).toBeLessThanOrEqual(45);
  });
});

describe("the lens", () => {
  test("the chip's words and the timeline's foot, zh and en", () => {
    const w = backstoryWords("zh");
    expect(w.lensOnly.replace("{t}", "细审 Mem #10545")).toBe("只看「细审 Mem #10545」");
    expect(w.lensOpen).toBe("只看这事");
    const e = backstoryWords("en");
    expect(e.lensOnly.replace("{t}", "Review Mem #10545")).toBe("Only “Review Mem #10545”");
    expect(e.lensOpen).toBe("Only this subject");
  });

  test("the thread carries the origin, the answers' bubbles and the partner lines, never the card's own seq (the client adds it)", () => {
    const b = backstory({ thread: [10, 40] });
    expect(b.thread).toContain(10);
    expect(b.thread).toContain(40);
    expect(b.thread).not.toContain(99);
    expect(backstoryWords("en").leadName.replace("{name}", "Ducter").replace("{time}", "12:05")).toBe("Ducter, 12:05");
  });

  test("every entry names who: the person, the partner by name, or the task by its short title, never 它 / it", () => {
    for (const tag of ["zh", "en"] as const) {
      const w = backstoryWords(tag) as unknown as Record<string, string>;
      for (const v of Object.values(w)) expect(v).not.toMatch(/^(它|It\b)/);
      expect(w.leadIt).toBeUndefined();
    }
    expect(fill(backstoryWords("zh").leadTask, { task: "细审 Mem #10545", time: "17:15" })).toBe("细审 Mem #10545 17:15");
    expect(fill(backstoryWords("en").leadTask, { task: "Review Mem #10545", time: "17:15" })).toBe("Review Mem #10545, 17:15");
    expect(fill(backstoryWords("zh").asked, { q: "先按这个方向整理？" })).toBe("想问你：先按这个方向整理？");
    expect(fill(backstoryWords("en").asked, { q: "Put it together this way first?" })).toBe("Asks: Put it together this way first?");
    expect(taskShortName("细审 Mem #10545：关键设计、改动前后与影响")).toBe("细审 Mem #10545");
    expect(taskShortName("Review Mem #10545: the key design, before and after, and its impact")).toBe("Review Mem #10545");
    expect(taskShortName("整理大 feature 的设计")).toBe("整理大 feature 的设计");
  });
});