import { expect, test } from "bun:test";
import { changedWords, markHtml, rowMarks } from "../src/word-marks.ts";

test("only the words that changed", () => {
  const m = changedWords("const KEEP = 30 * DAY;", "const KEEP = 30 * HOUR;")!;
  expect(m).toEqual({ a: [[18, 21]], b: [[18, 22]] });
});
test("two lines with little in common have no marks", () => {
  expect(changedWords("return a;", "for (const x of list) push(x.name)")).toBeUndefined();
});
test("each line that went is read with the likest that came, in order", () => {
  const r = [["del", "next(at: string) {"], ["add", "// in its zone"], ["add", "next(at: Zoned) {"], ["add", "}"]].map(([k, text]) => ({ k, text }) as never);
  expect([...rowMarks(r)]).toEqual([[0, [[9, 15]]], [2, [[9, 14]]]]);
});
test("as many as went came: line by line", () => {
  const rows = (k: string) => [...k].map((c, i) => ({ k: c === "-" ? "del" : c === "+" ? "add" : "ctx", text: `let a = b + ${i};` }) as never);
  expect([...rowMarks(rows("--++")).keys()].sort()).toEqual([0, 1, 2, 3]);
});
test("marks step over colour tags and count an entity as one character", () => {
  expect(markHtml(`<span class="tk-k">if</span> a &lt; b`, [[0, 2], [5, 6]])).toBe(`<span class="tk-k"><mark class="wd">if</mark></span> a <mark class="wd">&lt;</mark> b`);
});
