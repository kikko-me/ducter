// D1292 (2): when a question is said short, and where one that is gone to stands.
import { expect, test } from "bun:test";
import { foldsAsk, linesFor, mostFor, seatOf } from "../src/ask-fold.tsx";
import { askMark } from "../src/ask-guard.ts";
import { TABLES } from "../src/i18n.ts";

test("a question that fits is drawn as it always was; one that takes over is said short", () => {
  const at = { most: mostFor(844), lines: 4, extras: false };
  expect(foldsAsk({ ...at, height: 187 })).toBe(false); // a short one
  expect(foldsAsk({ ...at, height: 320 })).toBe(false); // four lines: nothing would be won by three
  expect(foldsAsk({ ...at, height: 431, lines: 8 })).toBe(true);
  expect(foldsAsk({ ...at, height: 555, lines: 1, extras: true })).toBe(true); // its words are short, what goes out isn't
  expect(foldsAsk({ ...at, height: 200, lines: 1, extras: true })).toBe(false);
  // The same card on a big screen is whole.
  expect(foldsAsk({ most: mostFor(1300), lines: 8, extras: false, height: 431 })).toBe(false);
  expect([568, 640, 844].map((h) => linesFor(mostFor(h)))).toEqual([2, 3, 3]);
  // A holder of its own says how much: a tray of 240.
  expect(foldsAsk({ ...at, height: 260, lines: 8, most: 240 })).toBe(true);
});

test("gone to, it stands low with what was said before it above; a tall one leaves a fifth", () => {
  expect(seatOf(700, 290)).toBe(700 - 290 - 16);
  expect(seatOf(400, 390)).toBe(80);
});

test("opened whole it is another card to the answer guard, so a finger can't land on a Go that moved", () => {
  const d = { decisionId: "d", goLabel: "Publish" };
  expect(askMark(d, true)).not.toEqual(askMark(d, false));
  expect(askMark(d, false)).toEqual(askMark(d));
});

test("every kind the row can name is there in both languages", () => {
  for (const l of [TABLES.zh, TABLES.en]) for (const k of ["web", "account", "forwarded", "shared", "chat", "agent"]) expect(l[`ask.rest.from.${k}`]).toBeTruthy();
});
