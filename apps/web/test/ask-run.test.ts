// D1276: Enter never answers a question that has just come: held, doubled, or not in sight.
import { expect, test } from "bun:test";
import { AskGate, SETTLE_MAX_MS, SETTLE_MIN_MS, settleMs } from "../src/ask-run.ts";

const Q = "把它合并进主分支？";

test("the moment is longer for more words, within bounds", () => {
  expect(settleMs("好？")).toBe(SETTLE_MIN_MS);
  expect(settleMs("字".repeat(25))).toBe(1000);
  expect(settleMs("字".repeat(400))).toBe(SETTLE_MAX_MS);
});

test("the answer is suggested only after the card stood in view for its moment", () => {
  const g = new AskGate();
  g.arrive(Q, true, 0);
  expect(g.due(SETTLE_MIN_MS - 1)).toBe(false);
  g.unseen(600); // scrolled away: the moment starts again
  expect(g.due(1200)).toBe(false);
  expect(g.due(600 + SETTLE_MIN_MS)).toBe(true);
  expect(g.press("Enter", false, 1400)).toBe(false); // now Enter answers
});

test("a held Enter answers one question, never the next", () => {
  const g = new AskGate();
  g.arrive(Q, true, 0);
  expect(g.due(800)).toBe(true);
  expect(g.press("Enter", false, 900)).toBe(false); // the answer
  g.arrive(Q, true, 900); // the next question, the key still down
  for (let at = 930; at < 6000; at += 30) {
    expect(g.press("Enter", true, at)).toBe(true);
    expect(g.due(at)).toBe(false);
  }
  g.lift("Enter");
  expect(g.due(6001)).toBe(true);
});

test("a doubled Enter answers one question, and starts the next one's moment again", () => {
  const g = new AskGate();
  g.arrive(Q, true, 0);
  g.due(800);
  g.press("Enter", false, 900);
  g.arrive(Q, true, 900);
  g.lift("Enter");
  expect(g.press("Enter", false, 1300)).toBe(true);
  g.lift("Enter");
  expect(g.due(1700)).toBe(false);
  expect(g.due(1300 + SETTLE_MIN_MS)).toBe(true);
});

test("one that can't be taken back never offers its answer by itself", () => {
  const g = new AskGate();
  g.arrive(Q, false, 0);
  expect(g.due(60_000)).toBe(false);
  expect(g.press("Enter", false, 60_000)).toBe(true);
  g.lift("Enter");
  g.chose(); // →
  expect(g.press("Enter", false, 61_000)).toBe(false);
});

test("a key let go in another window is not held for ever", () => {
  const g = new AskGate();
  g.arrive(Q, true, 0);
  g.press("Enter", false, 10);
  g.blur();
  expect(g.due(10 + SETTLE_MIN_MS)).toBe(true);
});
