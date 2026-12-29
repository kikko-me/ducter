// 说好的 / What we agreed, a long page: what was said last shows, and whatever waits for the person.
import { expect, test } from "bun:test";
import type { AgreedLine } from "@ducter/protocol";
import { openLines } from "../src/work-list.tsx";

test("the fold holds what was said first, never the newest lines nor two that wait for the person", () => {
  const lines: AgreedLine[] = Array.from({ length: 40 }, (_, i) => ({ id: `w${i}:0`, text: `Line ${i}`, seq: 100 + i, at: "2026-12-29T08:00:00Z" }));
  lines[4]!.both = lines[5]!.both = "w4:0";
  lines[2]!.seq = 900; // an early line put another way today
  expect(openLines(lines).map((l) => l.id)).toEqual(["w2:0", "w4:0", "w5:0", ...[33, 34, 35, 36, 37, 38, 39].map((i) => `w${i}:0`)]);
  expect(openLines(lines.slice(0, 9))).toHaveLength(9);
});
