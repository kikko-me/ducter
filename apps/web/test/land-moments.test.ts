// D1288: what the land says and plays when something happened. The rule is here, without a page: one moment, one line.
import { expect, test } from "bun:test";
import type { ThingState, ThingView } from "@ducter/protocol";
import { happened, leads, looks, told } from "../src/land/moments.ts";

const x = (id: string, state: ThingState, auto = false) => ({ id, name: `N${id}`, state, tasks: [id], persona: "default", ...(auto ? { auto: id } : {}) }) as unknown as ThingView;
const say = (l: Parameters<typeof told>[0], away = false) => told(l, (k, ...a) => (k === "land.told.and" ? "; " : `${k.slice(10)}(${a.join()})`), away);

test("only what matters is told: finished, new, asking; an Auto's rounds are not", () => {
  const was = looks([x("a", "working"), x("b", "waiting"), x("c", "working"), x("m", "working", true), x("n", "waiting", true)]);
  const l = happened(was, [x("a", "done"), x("b", "working"), x("c", "needs_you"), x("d", "working"), x("m", "done", true), x("n", "needs_you", true)]);
  expect(l.map((e) => `${e.kind} ${e.id}`)).toEqual(["done a", "ask c", "come d", "ask n"]);
  expect(happened(was, [x("a", "working")])).toEqual([]); // one that is gone is not finished
});

test("ten at once are one moment and one line", () => {
  const was = looks(Array.from({ length: 10 }, (_, i) => x(`${i}`, "working"))), l = happened(was, Array.from({ length: 10 }, (_, i) => x(`${i}`, "done")));
  expect(leads(l, { asked: false, quiet: true, stands: () => true })?.id).toBe("0");
  expect(say(l)).toBe("dones(10)");
  expect(leads(l, { asked: false, quiet: false, stands: () => true })).toBeUndefined(); // a hand on the page: it only settles
});

test("the first question outranks, its card says it, and the next ones wait their turn", () => {
  const l = happened({ a: "working", b: "working" }, [x("a", "done"), x("b", "needs_you")]);
  expect(leads(l, { asked: false, first: "b", quiet: false, stands: () => true })?.kind).toBe("ask");
  expect(leads(l, { asked: true, first: "b", quiet: false, stands: () => true })).toBeUndefined();
  expect(leads(l, { asked: true, quiet: true, stands: () => true })?.id).toBe("a");
  const one = happened({ b: "working" }, [x("b", "needs_you")]);
  expect([say(one), say(one, true), say(l)]).toEqual(["", "away(ask(Nb))", "done(Na); ask(Nb)"]);
  expect(say([])).toBe("");
});
