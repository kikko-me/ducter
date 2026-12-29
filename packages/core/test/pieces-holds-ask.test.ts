// What a new word ends, as work with a list reads it (pieces-holds-ask.ts): what is left of each line named, and a doubt kept as one.
import { expect, test } from "bun:test";
import { holdsPrompt, type HoldsFacts } from "../src/holds-ask.ts";
import { piecesHoldsAsk } from "../src/pieces-holds-ask.ts";

const WANT = "住的地方都要离火车站走路十分钟以内。";
const WALK = "每天最多走一万步。";
const SEA = "第三天加一个能看海的地方。";
/** The cheap model's three questions, answered by hand; which were asked, in order. `left`: what is left of each line named, the same twice or one after the other. */
const left = (...xs: string[]) => JSON.stringify({ lines: xs.map((x, i) => ({ n: i + 1, asks: "a", later: "b", left: x })) });
const three = (o: { belong?: string; over?: string; left?: string | string[] }) => {
  const asked: string[] = [];
  let n = 0;
  const ask = piecesHoldsAsk(async (p) => {
    const q = p.includes("<earlier n=") ? "left" : p.includes("<list>") ? "over" : "belong";
    asked.push(q);
    const text = q === "left" && Array.isArray(o.left) ? o.left[n++] : (o[q] as string | undefined);
    if (text === undefined) throw new Error("no agent");
    return { text };
  });
  return { ask, asked };
};

test("the person's own words are never put up to be ended by words passed on, which end nothing unless they hold", async () => {
  const list = [{ word: "own", part: 0, text: WANT, own: true }, { word: "passed", part: 0, text: WALK, own: false }];
  const f = (own: boolean): HoldsFacts => ({ title: "t", list, message: { text: SEA, own } });
  const a = { belong: '{"belong":[1]}', over: '{"over":[1]}', left: left("gone") };
  expect((await three(a).ask(f(true))).over).toEqual([{ word: "own", part: 0 }]);
  expect((await three(a).ask(f(false))).over).toEqual([{ word: "passed", part: 0 }]);
  const none = three({ ...a, belong: '{"belong":[]}' });
  expect(await none.ask(f(false))).toEqual({ holds: [] });
  expect(none.asked).toEqual(["belong", "belong"]);
  for (const bad of ["", "nothing", '{"belong":[3]}', '{"belong":"1"}', "{}"]) expect(three({ belong: bad }).ask(f(true))).rejects.toThrow();
});

test("two readings that agree end an older want; one alone is never dropped in silence, it is a question; no clear answer ends nothing", async () => {
  const list = [WANT, WALK].map((text, i) => ({ word: `w${i}`, part: 0, text, own: false }));
  const f: HoldsFacts = { title: "t", list, message: { text: SEA, own: false } };
  const o = { belong: '{"belong":[1]}', over: '{"over":[1,2]}' };
  const whole = { holds: [[0, SEA.length]] } as never;
  expect(await three({ ...o, left: left("stands", "gone") }).ask(f)).toEqual({ ...(whole as object), over: [{ word: "w1", part: 0 }] } as never);
  // The fault this replaces: the two agreed on a real replacement every other time, and the split was lost.
  expect(await three({ ...o, left: [left("gone", "gone"), left("stands", "gone")] }).ask(f)).toEqual({ ...(whole as object), over: [{ word: "w1", part: 0 }], maybe: [{ word: "w0", part: 0 }] } as never);
  // Changed in part, both say: the page must not hold "3,000 each" beside "up to 4,500" as if nothing were the matter.
  expect(await three({ ...o, left: left("part", "stands") }).ask(f)).toEqual({ ...(whole as object), maybe: [{ word: "w0", part: 0 }] } as never);
  for (const x of [[left("part", "stands"), left("stands", "part")], left("stands", "stands"), "not sure", left("gone"), left("gone", "perhaps")]) expect(await three({ ...o, left: x }).ask(f)).toEqual(whole);
  expect(three(o).ask(f)).rejects.toThrow("no agent"); // the agent went, so the whole message waits
  expect(await three({ ...o, over: "not sure", left: left("gone") }).ask(f)).toEqual(whole);
  const usual = three({ ...o, over: '{"over":[]}' });
  await usual.ask(f);
  expect(usual.asked).toEqual(["belong", "over"]);
  expect(holdsPrompt(f)).not.toContain(WALK);
});

test("a message that is over once done still ends the line it goes against, and is kept because it does", async () => {
  const f: HoldsFacts = { title: "t", list: [{ word: "w", part: 0, text: "No photos.", own: true }], message: { text: "Put her old photos in.", own: true } };
  const o = { belong: '{"belong":[]}', over: '{"over":[1]}' };
  expect(await three({ ...o, left: left("gone") }).ask(f)).toEqual({ holds: [[0, f.message.text.length]], over: [{ word: "w", part: 0 }] });
  expect(await three({ ...o, left: [left("gone"), left("part")] }).ask(f)).toEqual({ holds: [[0, f.message.text.length]], maybe: [{ word: "w", part: 0 }] });
  expect(await three({ ...o, left: left("stands") }).ask(f)).toEqual({ holds: [] });
});
