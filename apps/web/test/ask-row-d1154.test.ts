// D1154: a row that asks: what its button says, and what one press on all the defaults answers.
import { beforeEach, expect, test } from "bun:test";
import { A } from "../src/app.ts";
import { answersInRow, askGo, defaultable, goOnAllDefaults } from "../src/ask-row.ts";
import { strings } from "../src/i18n.ts";
import { Store, type DecisionState } from "../src/store.ts";

const ask = (id: string, more: Partial<DecisionState> = {}) => ({ decisionId: id, question: "Move the note to Friday?", goLabel: "Move it", defaultOption: "go", reversible: true, seq: 1, ...more }) as DecisionState;
beforeEach(() => {
  A.S = new Store();
  A.L = strings("en");
});

test("the button says the choice in its own words; a sentence is no button", () => {
  const says = (lang: "zh" | "en", goLabel: string) => ((A.L = strings(lang)), askGo(ask("d", { goLabel })));
  expect(says("en", "Keep it")).toBe("Keep it");
  expect(says("en", "Keep the old iterator for one more release")).toBe(""); // D1292: never a part of it
  for (const l of ["Go", "OK", "好"]) expect(says("zh", l)).toBe("");
  expect(says("en", "Wait for you to sign in, then continue.")).toBe("");
  expect(says("zh", "先留着")).toBe("好，先留着");
  expect(says("zh", "等待你完成登录后继续。")).toBe("");
});

test("an answer the stand-in has ready, a sentence, one put off: opened, not answered in the row", () => {
  expect(answersInRow(ask("a"))).toBe(true);
  expect(answersInRow(ask("s", { goLabel: "Wait for you to sign in, then continue." }))).toBe(false);
  expect(answersInRow(ask("l", { later: new Date(Date.now() + 3_600_000).toISOString() }))).toBe(false);
  A.standInReady.set("a", {} as never);
  expect(answersInRow(ask("a"))).toBe(false);
  A.standInReady.delete("a");
});

test("one press on all the defaults counts and answers only what a row would", () => {
  for (const d of [ask("a1"), ask("a2"), ask("hold", { defaultOption: "hold" }), ask("draft", { findId: "f1", draft: { first: "Hi" } }), ask("forever", { reversible: false })]) A.S.decisions.set(d.decisionId, d);
  expect(defaultable().map((d) => d.decisionId)).toEqual(["a1", "a2"]);
  const said: string[] = [];
  const was = A.decide;
  A.decide = ((id: string, o: string) => void said.push(`${id}:${o}`)) as never;
  goOnAllDefaults();
  A.decide = was;
  expect(said).toEqual(["a1:go", "a2:go"]);
});
