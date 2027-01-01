// D1292 (2): which of an ask's own sentences a short card shows. The Mac's asktext.go goes by the same cases.
import { expect, test } from "bun:test";
import { lastQuestion } from "../src/ask-text.ts";
import cases from "./ask-question-cases.json";

test("the last whole sentence that asks, word for word, and never a mark inside a link, code or quoted words", () => {
  for (const c of cases) {
    expect([c.text, lastQuestion(c.text)]).toEqual([c.text, c.asked]);
    expect(c.text).toContain(c.asked);
  }
});
