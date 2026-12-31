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
  expect(b.held).toEqual([{ at: 1, text: "回复不用表格" }, { at: 3, text: lines[2]!.text }]); // merging: their own words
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
  expect(b.held).toEqual([{ at: 1, text: "不用表格", always: true }, { at: 2, text: "CI 挂过" }, { at: 3, text: lines[2]!.text, always: true }]);
  const out = renderYourWords(lines, new Set(), holding([b], new Set([1, 2, 3, 4])));
  const at = (t: string) => out.indexOf(t);
  expect(at("How they want you to answer")).toBeLessThan(at("#1 不用表格"));
  expect(at("#3 修好它")).toBeLessThan(at("The rest of what they said"));
  expect(at("#2 CI 挂过")).toBeGreaterThan(at("The rest of what they said"));
});

// The second check of D1262: "clean X, delete all but today's" lost its "this once" and stood as a rule.
const said = [
  { seq: 1, text: "清一下 /data/backups，除了今天的都删掉", day: "2026-11-02" },
  { seq: 2, text: "这个版本之前先别动数据库表，之后随便", day: "2026-11-03" },
  { seq: 3, text: "发给小李的周报只用中文", day: "2026-11-04" },
  { seq: 4, text: "回复里不要表格，太挤了，看着累，以后都这样", day: "2026-11-05" },
  { seq: 5, text: "今天先用备用机器跑", day: "2026-11-06" },
];
const there = new Set(said.map((l) => l.seq));

test("an order to delete stays word for word with its day, for that time only, whatever the model wrote", async () => {
  for (const x of [{ n: 1, keep: "/data/backups 只留今天的", when: "once", act: true }, { n: 1, keep: "/data/backups 只留今天的" }, { n: 1, act: true, when: "once" }]) {
    const b = await condense([said[0]!], [], answers({ lines: [x] }).ask);
    expect(b.held[0]!.text).toBe(said[0]!.text);
  }
  const b = await condense([said[0]!, said[3]!], [], answers({ lines: [{ n: 1, keep: "只留今天的", when: "once", act: true }, { n: 4, keep: "回复不用表格", always: true }] }).ask);
  const out = renderYourWords(said, new Set(), holding([{ ...b, to: 5 }], there));
  const [rules, then] = out.split("Said for that time only");
  expect(rules).toContain("#4 (2026-11-05) 回复不用表格");
  expect(rules).not.toContain("#1 ");
  expect(then).toContain(`#1 (2026-11-02) (said for: once) ${said[0]!.text}`);
  expect(then).toContain("None of these is a standing rule");
});

test("a shorter text that loses how long, for whom or except what gives way to their own words", async () => {
  const b = await condense(said.slice(1), [], answers({ lines: [{ n: 2, keep: "别动数据库表" }, { n: 3, keep: "周报只用中文" }, { n: 4, keep: "回复不用表格", always: true }, { n: 5, keep: "用备用机器跑", when: "now" }] }).ask);
  expect(b.held.map((h) => h.text)).toEqual([said[1]!.text, said[2]!.text, "回复不用表格", "用备用机器跑"]);
  expect(b.held[3]!.when).toBe("now");
  const kept = await condense([said[1]!], [], answers({ lines: [{ n: 2, keep: "这个版本之前先别动库表", when: "这个版本之前" }] }).ask);
  expect(kept.held).toEqual([{ at: 2, text: "这个版本之前先别动库表", when: "这个版本之前" }]);
});

test("a rule about what is sent or published lasts: in their own words, never among what was for that time only", async () => {
  const l = [{ seq: 1, text: "周报发给老板之前先给我看一眼", day: "2026-11-02" }, { seq: 2, text: "发版吧", day: "2026-11-03" }];
  const b = await condense(l, [], answers({ lines: [{ n: 1, keep: "先给他看", act: true }, { n: 2, keep: "发版", when: "once", act: true }] }).ask);
  const [lasts, then] = renderYourWords(l, new Set(), holding([b], new Set([1, 2]))).split("Said for that time only");
  expect(lasts).toContain(`#1 (2026-11-02) ${l[0]!.text}`);
  expect(then).toContain("#2 (2026-11-03) (said for: once) 发版吧");
});

test("what holds for a time is never one of the standing rules, even when the model calls it one", async () => {
  const b = await condense([said[4]!], [], answers({ lines: [{ n: 5, keep: "今天先用备用机器", when: "now", always: true }] }).ask);
  expect(b.held[0]!.always).toBeUndefined();
});

test("a longer text that says what \"it\" was is taken, and its mark survives when their own words are", async () => {
  const l = { seq: 9, text: "对，就按这个来", after: "回复都先说结论？" };
  const b = await condense([l], [], answers({ lines: [{ n: 9, keep: "每个回复先说结论，再说原因", always: true }] }).ask);
  expect(b.held).toEqual([{ at: 9, text: "每个回复先说结论，再说原因", always: true }]);
});

test("the heading doesn't claim that everything under it still holds: a newer line wins", () => {
  const out = renderYourWords(said, new Set(), { held: [{ at: 1, text: "旧的" }], once: 0, to: 1 });
  expect(out).not.toContain("all of it still holds");
  expect(out).toContain("A newer line wins over an older one");
  expect(out).toContain("[2026-11-03]\n#2 ");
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
