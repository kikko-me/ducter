// D1301 (#1054): a phone shows the pause's last sentence alone, so each way of asking stands by itself there.
import { expect, test } from "bun:test";
import { lastQuestion } from "../src/ask-text.ts";
import { moreAsk } from "../src/write-told.ts";

test("the last sentence of each pause is read whole, and says where, how many and that they had stopped it", () => {
  for (const lang of ["zh", "en"] as const)
    for (const where of [lang === "zh" ? "读书清单" : "Reading list", "这是一个特别长的页面名字里面还有问号？和句号。后面还有很多很多很多很多字", "A very long page name that goes on? and on. for ever and ever", undefined])
      for (const held of [undefined, true] as const)
        for (const items of [undefined, 7, 30]) {
          const q = moreAsk(lang, { more: { standing: "s", run: 1, done: 0, upTo: 20, ...(items ? { items } : {}), ...(held ? { held } : {}) }, where, wrote: [], next: "Add a page?" }).question;
          const last = q.split("\n\n").at(-1)!;
          expect(lastQuestion(q)).toBe(last);
          expect(last).toContain(where ? (lang === "zh" ? "「" : "“") : lang === "zh" ? "同一个地方" : "the same place");
          if (items) expect(last).toContain(String(items));
          expect(/停下|told me to stop/.test(last)).toBe(!!held);
        }
});
