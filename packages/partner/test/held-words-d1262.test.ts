// D1262: the person's older words made shorter. The model only shortens: no line goes, none is called a rule
// or an order, and where a shorter text would lose something of theirs their own words stand.
import { expect, test } from "bun:test";
import { condense, dueToCondense, HELD_BATCH, heldPrompt, holding, type HeldBlock } from "../src/held-words.ts";
import { estTokens } from "../src/spine/digest.ts";
import { renderYourWords, wordLine } from "../src/your-words.ts";

const why = "昨天看了一圈别人做的，又想了想我们自己的几个页面，觉得还是得说清楚，前面讨论的那些细节就不重复了";
const lines = [
  { seq: 1, text: `${why}。以后回复里别用表格，一张都不要，太挤了看着累。`, day: "2026-11-02" },
  { seq: 2, text: "合并吧", day: "2026-11-02" },
  { seq: 3, text: `${why}。pr 60 直接合并，我授权你。`, day: "2026-11-03" },
  { seq: 4, text: `${why}。清一下 /data/backups，除了今天的都删掉。`, day: "2026-11-03" },
  { seq: 5, text: `${why}。这个版本之前先别动数据库表，之后随便。`, day: "2026-11-04" },
  { seq: 6, text: "谢谢", day: "2026-11-05" },
];
const answers = (x: object | string) => {
  const asked: string[] = [];
  return { asked, ask: async (p: string) => (asked.push(p), typeof x === "string" ? x : JSON.stringify(x)) };
};

test("only a long line that sends, deletes, pays or publishes nothing is given to the model at all", async () => {
  const m = answers({ lines: [{ n: 1, short: "以后回复里别用表格，一张都不要。" }, { n: 2, short: "合" }, { n: 3, short: "可以直接合并" }, { n: 4, short: "清 /data/backups" }] });
  const b = await condense(lines, m.ask);
  expect(m.asked).toHaveLength(1);
  for (const n of [2, 3, 4, 6]) expect(m.asked[0]).not.toContain(`#${n} `);
  expect(b).toEqual({ from: 1, to: 6, held: [{ at: 1, text: "以后回复里别用表格，一张都不要。" }] });
  const short = answers({ lines: [] });
  expect(await condense([lines[1]!, lines[5]!], short.ask)).toEqual({ from: 2, to: 6, held: [] });
  expect(short.asked).toHaveLength(0);
});

test("a shorter text that lost a limit of theirs, or isn't shorter, or never came, leaves their own words", async () => {
  expect((await condense([lines[4]!], answers({ lines: [{ n: 5, short: "别动数据库表" }] }).ask)).held).toEqual([]);
  expect((await condense([lines[4]!], answers({ lines: [{ n: 5, short: "这个版本之前先别动数据库表，之后随便。" }] }).ask)).held).toHaveLength(1);
  expect((await condense([lines[0]!], answers({ lines: [{ n: 1, short: lines[0]!.text.repeat(2) }] }).ask)).held).toEqual([]);
  expect((await condense([lines[0]!], answers({ lines: [{ n: 9, short: "x" }] }).ask)).held).toEqual([]);
  await expect(condense([lines[0]!], answers("sorry").ask)).rejects.toThrow();
});

test("one list by day, newest last, every line in it, and nothing says what kind a line is", async () => {
  const b = await condense(lines, answers({ lines: [{ n: 1, short: "以后回复里别用表格，一张都不要。" }] }).ask);
  const out = renderYourWords(lines, new Set(), holding([b]));
  expect(out.split("\n").slice(4, -1)).toEqual(["[2026-11-02]", "#1 以后回复里别用表格，一张都不要。", "#2 合并吧", "[2026-11-03]", `#3 ${lines[2]!.text}`, `#4 ${lines[3]!.text}`, "[2026-11-04]", `#5 ${lines[4]!.text}`, "[2026-11-05]", "#6 谢谢"]);
  expect(out).toContain("never act on an old one by itself");
  expect(out).not.toMatch(/that lasts|still to do|said for/i);
  expect(renderYourWords(lines, new Set([1]), holding([b]))).toContain(`#1 ${lines[0]!.text}`); // pinned: as they said it
  expect(heldPrompt(lines)).toContain("never write it as a rule");
});

test("nothing is condensed while it fits; past it, the oldest until the exact ones are half, a batch at a time", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ seq: i + 1, text: `第 ${i + 1} 句 ${"词".repeat(90)}` }));
  expect(dueToCondense(many(100), [], 16_000, false)).toEqual([]);
  const all = many(300);
  const blocks: HeldBlock[] = [];
  for (let d = dueToCondense(all, blocks, 16_000, false); d.length; d = dueToCondense(all, blocks, 16_000, true)) {
    expect(d[0]!.seq).toBe((blocks.at(-1)?.to ?? 0) + 1);
    expect(d.reduce((n, l) => n + estTokens(wordLine(l)) + 1, 0)).toBeLessThanOrEqual(HELD_BATCH);
    blocks.push({ from: d[0]!.seq, to: d.at(-1)!.seq, held: [] });
  }
  const exact = all.slice(blocks.at(-1)!.to).reduce((n, l) => n + estTokens(wordLine(l)) + 1, 0);
  expect(exact).toBeLessThanOrEqual(8_000);
  expect(exact).toBeGreaterThan(7_000);
});

test("while condensing is owed, no sentence with a rule or an order in it is cut; lines without one give way first", () => {
  const long = "这里说了很多背景和经过。".repeat(12);
  const own = [{ seq: 1, text: `${long}${long.slice(0, 40)}` }, { seq: 2, text: `${long}以后别这样写。${long}` }, { seq: 3, text: `${long}把旧的都删掉，今天的留着。${long}` }, { seq: 4, text: long }];
  const roomy = renderYourWords(own, new Set(), undefined, 850);
  expect(roomy).toContain(own[1]!.text);
  expect(roomy).toContain(own[2]!.text);
  expect(roomy).toContain("log_read #1]");
  const tight = renderYourWords(own, new Set(), undefined, 200);
  expect(tight).toContain("以后别这样写。");
  expect(tight).toContain("把旧的都删掉，今天的留着。");
  expect(tight).toContain("log_read #2]");
});
