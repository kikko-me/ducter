// D1262: what a fresh start and a digest repeat of an answer typed on a card. Every key here is made up.
import { expect, test } from "bun:test";
import type { LogEvent } from "../../protocol/src/index.ts";
import { clearEvent, clearForm, clearTyped, TYPED } from "../src/kept.ts";

test("a bare word or number typed on a card is not repeated, whatever the card asked", () => {
  for (const t of ["giraffe", "blue-otter-9", "Tr0ub4dor&3", "482913", "482 913", "correct-horse-battery", "main", "v2", " hunter22 ", "p@ss/word"]) expect(clearTyped(t)).toBe(TYPED);
});

test("in a longer answer the code goes and the words stay", () => {
  expect(clearTyped("填 482913，快点")).toBe(`填 ${TYPED}，快点`);
  expect(clearTyped("用这个 hunter22 就行")).toBe(`用这个 ${TYPED} 就行`);
  expect(clearTyped("密码是giraffe")).toBe(`密码是${TYPED}`);
  expect(clearTyped("the wifi one is giraffe.")).toBe(`the wifi one is ${TYPED}.`);
  expect(clearTyped("ann / Tr0ub4dor&3 for the router")).toBe(`ann / ${TYPED} for the router`);
});

test("what they said on a card for good is there word for word", () => {
  for (const t of ["review 不用问我，请直接发。以后都是如此", "#14931 独立复审通过后就直接转为 Ready for review，无需再问。", "以后发布说明都放 docs/notes.md，周报 18:30 发", "See https://example.com/a/12345 and v0.10.136, by 2026-12-31", "不要，先问我", "用 agy 做，不行再换 codex"]) expect(clearTyped(t)).toBe(t);
});

test("a form's field typed in goes the same way, in the words and in the values; a tap has none", () => {
  expect(clearForm("名字：小王\nWi-Fi password: giraffe\nPort: 8443\n说明：周五之前都行")).toBe(`名字：小王\nWi-Fi password: ${TYPED}\nPort: ${TYPED}\n说明：周五之前都行`);
  const e = (body: object, origin = "user") => ({ seq: 1, ts: "", stream: "channel", origin, kind: "decision_resolved", body }) as unknown as LogEvent;
  const f = clearEvent(e({ decisionId: "d", option: "reply", by: "user", text: "Password: giraffe", form: { p: "giraffe" } }));
  expect(JSON.stringify(f)).not.toContain("giraffe");
  expect(JSON.stringify(clearEvent(e({ decisionId: "d", option: "reply", by: "user", text: "giraffe" })))).not.toContain("giraffe");
  const tap = e({ decisionId: "d", option: "go", by: "user" });
  expect(clearEvent(tap)).toBe(tap);
});
