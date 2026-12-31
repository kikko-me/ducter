// D1262: the person's older words condensed. Code holds the model to it: no line without an answer goes,
// what looked like one piece of work is read twice, and a line is replaced only by a later one of theirs.
import { expect, test } from "bun:test";
import { condense, dueToCondense, HELD_BATCH, holding, type HeldBlock } from "../src/held-words.ts";
import { estTokens } from "../src/spine/digest.ts";
import { renderYourWords, wordLine } from "../src/your-words.ts";

const lines = [
  { seq: 1, text: "以后回复里别用表格，一张都不要。" },
  { seq: 2, text: "看下 CI 为什么挂了" },
  { seq: 3, text: "修好它，对了，合并前一律先问我" },
  { seq: 4, text: "谢谢" },
];
const answers = (...xs: object[]) => {
  const asked: string[] = [];
  return { asked, ask: async (p: string) => (asked.push(p), JSON.stringify(xs[asked.length - 1] ?? { lines: [] })) };
};

test("a line called one piece of work is read again alone, and the second read can keep it", async () => {
  const m = answers({ lines: [{ n: 1, keep: "回复不用表格" }, { n: 2, once: true }, { n: 3, once: true }, { n: 4, once: true }] }, { lines: [{ n: 2, once: true }, { n: 3, keep: "合并前一律先问" }, { n: 4, once: true }] });
  const b = await condense(lines, [], m.ask);
  expect(b.held).toEqual([{ at: 1, text: "回复不用表格" }, { at: 3, text: "合并前一律先问" }]);
  expect(b.once).toEqual([2, 4]);
  expect(m.asked).toHaveLength(2);
  expect(m.asked[1]).not.toContain("#1 "); // only the doubtful ones
});

test("a line the model says nothing about, in either read, stays as they said it", async () => {
  const b = await condense(lines, [], answers({ lines: [{ n: 1, keep: "回复不用表格" }, { n: 2, once: true }, { n: 99, once: true }] }, { lines: [] }).ask);
  expect(b.held.map((h) => h.at)).toEqual([1, 2, 3, 4]);
  expect(b.held[2]!.text).toBe(lines[2]!.text);
  expect(b.once).toEqual([]);
});

test("an answer that is no JSON condenses nothing", async () => {
  await expect(condense(lines, [], async () => "sorry")).rejects.toThrow();
});

test("a longer rewriting is not taken: never more than what they said", async () => {
  const b = await condense([lines[3]!], [], answers({ lines: [{ n: 4, keep: "这个人对结果表示了非常诚恳的感谢，并且希望以后都这样" }] }).ask);
  expect(b.held).toEqual([{ at: 4, text: "谢谢" }]);
});

test("only a later line replaces an earlier one, and a line gone from the Log leaves nothing", async () => {
  const b = await condense(lines, [{ at: 0, text: "都用表格" }], answers({ lines: [{ n: 1, keep: "不用表格", replaces: [0, 3, 77] }, { n: 2, once: true }, { n: 3, keep: "先问", replaces: [3] }, { n: 4, once: true }] }, { lines: [{ n: 2, once: true }, { n: 4, once: true }] }).ask);
  expect(b.replaced).toEqual([0]);
  const old: HeldBlock = { from: 0, to: 0, held: [{ at: 0, text: "都用表格" }], once: [], replaced: [] };
  expect(holding([old, b], new Set([0, 1, 2, 3])).held.map((h) => h.at)).toEqual([1, 3]);
  expect(holding([old, b], new Set([0, 1, 2])).held.map((h) => h.at)).toEqual([1]);
  expect(holding([old, b], new Set([0, 1, 2])).once).toBe(1);
});

test("nothing is condensed while it fits; past it, the oldest until the exact ones are half, a batch at a time", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ seq: i + 1, text: `第 ${i + 1} 句 ${"词".repeat(90)}` }));
  expect(dueToCondense(many(100), [], 16_000, false)).toEqual([]);
  const all = many(300);
  const blocks: HeldBlock[] = [];
  for (let d = dueToCondense(all, blocks, 16_000, false); d.length; d = dueToCondense(all, blocks, 16_000, true)) {
    expect(d[0]!.seq).toBe((blocks.at(-1)?.to ?? 0) + 1);
    expect(d.reduce((n, l) => n + estTokens(wordLine(l)) + 1, 0)).toBeLessThanOrEqual(HELD_BATCH);
    blocks.push({ from: d[0]!.seq, to: d.at(-1)!.seq, held: [], once: [], replaced: [] });
  }
  const exact = all.slice(blocks.at(-1)!.to).reduce((n, l) => n + estTokens(wordLine(l)) + 1, 0);
  expect(exact).toBeLessThanOrEqual(8_000);
  expect(exact).toBeGreaterThan(7_000);
});

test("what holds for every reply is marked by the model, in either read, and shown first", async () => {
  const b = await condense(lines, [], answers({ lines: [{ n: 1, keep: "不用表格", always: true }, { n: 2, keep: "CI 挂过" }, { n: 3, once: true }, { n: 4, once: true }] }, { lines: [{ n: 3, keep: "合并前先问", always: true }, { n: 4, once: true }] }).ask);
  expect(b.held).toEqual([{ at: 1, text: "不用表格", always: true }, { at: 2, text: "CI 挂过" }, { at: 3, text: "合并前先问", always: true }]);
  const out = renderYourWords(lines, new Set(), holding([b], new Set([1, 2, 3, 4])));
  const at = (t: string) => out.indexOf(t);
  expect(at("How they want you to answer")).toBeLessThan(at("#1 不用表格"));
  expect(at("#3 合并前先问")).toBeLessThan(at("The rest of it"));
  expect(at("#2 CI 挂过")).toBeGreaterThan(at("The rest of it"));
});
