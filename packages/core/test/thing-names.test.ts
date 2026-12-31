// D1259 (design/tasks-page.md §6): a name they have seen stays; only one that says nothing is replaced, once.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, ThingView } from "@ducter/protocol";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { askNames, createThingNames, saysNothing, thingNamesPrompt } from "../src/thing-names.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => void)[] = [];
afterEach(() => (stops.reverse().forEach((f) => f()), (stops = [])));

function boot(answers: Record<string, unknown>[], during?: (name: (id: string, n: string) => void) => void) {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default" });
  const tasks = createRegistry(log);
  const prompts: string[] = [];
  const name = (taskId: string, n: string) => void log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_named", body: { taskId, name: n, by: "partner" } });
  let n = 0;
  const open = (taskId: string, called: string) => {
    log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: `Work on ${taskId}`, project: "", place: { kind: "none" }, harness: "codex", brief: "" } as never });
    name(taskId, called);
    order.set(taskId, `2026-12-30T08:0${n++}:00Z`);
  };
  const order = new Map<string, string>();
  const done = new Set<string>();
  const today = new Set<string>();
  const names = createThingNames({ log, settleMs: 0, now: () => Date.parse("2026-12-30T08:30:00Z"), work: (id) => (tasks.mayRename(id) ? { id, title: tasks.titleOf(id)!, name: tasks.get(id)!.name!, project: "lin/shop" } : undefined), ask: async (p) => (prompts.push(p), during?.(name), JSON.stringify({ rows: answers[prompts.length - 1] ?? {} })) });
  const list = () => [...order].map(([id, askedAt]) => ({ id, main: id, persona: "default", name: tasks.get(id)!.name!, askedAt, tasks: [id], state: done.has(id) ? "done" : "working", ...(today.has(id) ? { doneToday: true } : {}), ...(tasks.get(id)!.was ? { was: tasks.get(id)!.was } : {}) }) as unknown as ThingView);
  stops.push(t.cleanup, () => log.close?.(), () => names.stop());
  return { open, order, done, today, name, log, tasks, prompts, see: async () => (names.see(list()), await names.whenIdle()), card: (id: string) => ((c) => [c.name, c.was])(tasks.get(id)!) };
}

test("what says nothing: a number or a repository, with at most a verb beside it", () => {
  for (const n of ["#16642", "lin/shop#12", "PR 12", "接手 #12", "lin/shop", "shop", "Shop #12", "Mem #12返工", "Mem #15217–15221"]) expect([n, saysNothing(n, "lin/shop")]).toEqual([n, true]);
  for (const n of ["草稿覆盖", "Sign-in page", "设置页箭头 #12", "shop checkout", "Visa"]) expect([n, saysNothing(n, "lin/shop")]).toEqual([n, false]);
});

test("a bare number and the newer of two alike get a name; the others are left, and the old one is kept", async () => {
  const x = boot([{ num: "Header arrow", two: "Refund email" }]);
  x.open("num", "#12"), x.open("one", "Checkout"), x.open("two", "Checkout"), x.open("fine", "Visa papers");
  await x.see();
  expect(["num", "one", "two", "fine"].map(x.card)).toEqual([["Header arrow", ["#12"]], ["Checkout", undefined], ["Refund email", ["Checkout"]], ["Visa papers", undefined]]);
  expect(x.prompts[0]).not.toContain("Work on fine");
  expect(x.prompts[0]).toContain("TAKEN: #12, Checkout, Checkout, Visa papers");
});

test("a whole instruction no row has room for gets a short name; one just opened is left to get its own", async () => {
  const x = boot([{ long: "Header arrow" }]);
  x.open("long", "Review shop #12, mend what is found and take it to the merge");
  x.open("new", "Look into why the shop is slow on phones"), x.order.set("new", "2026-12-30T08:25:00Z");
  await x.see();
  expect(x.card("long")).toEqual(["Header arrow", ["Review shop #12, mend what is found and take it to the merge"]]);
  expect(x.card("new")[1]).toBeUndefined();
});

test("one that is done takes nobody's name; a whole instruction is asked for again when no name came", async () => {
  const x = boot([{ long: null }, { long: "#12" }, { long: "Header arrow" }]);
  x.open("was", "Checkout"), x.done.add("was"), x.open("now", "Checkout"), x.open("long", "Review shop #12, mend what is found and take it to the merge");
  await x.see();
  expect([x.card("now"), x.card("long")[0], x.prompts.length]).toEqual([["Checkout", undefined], "Header arrow", 3]);
  expect(x.prompts[1]).toContain("REFUSED: null");
});

test("done today with a name that says nothing: it gets one, once; done before that, or only long, it is left", async () => {
  const x = boot([{ today: "Header arrow" }]);
  x.open("today", "Shop #12"), x.open("old", "Shop #13"), x.open("long", "Review the shop, mend what is found and take it to the merge");
  for (const id of ["today", "old", "long"]) x.done.add(id);
  x.today.add("today"), x.today.add("long");
  await x.see();
  await x.see();
  expect([x.card("today"), x.card("old")[1], x.card("long")[1], x.prompts.length]).toEqual([["Header arrow", ["Shop #12"]], undefined, undefined, 1]);
});

test("no name for a number is asked for again only when something says what it is about", async () => {
  const prompts: string[] = [];
  const ask = async (p: string) => (prompts.push(p), JSON.stringify({ rows: prompts.length === 1 ? { a: null, b: null } : { a: "Header arrow" } }));
  const got = await askNames([{ id: "a", title: "Take #12", does: "The arrow in the header points the right way again" }, { id: "b", title: "Take #13" }], [], ask);
  expect([[...got], prompts.length]).toEqual([[["a", "Header arrow"]], 2]);
  expect(prompts[1]).not.toContain("Take #13");
});

test("once: a name given in place of one is never replaced again, whatever it is later", async () => {
  const x = boot([{ num: "Header arrow" }, { num: "Never" }]);
  x.open("num", "#12");
  await x.see();
  x.open("late", "Header arrow");
  x.name("num", "#13"); // the partner's own later name stands, bad as it is
  await x.see();
  expect(x.card("num")).toEqual(["#13", ["Header arrow", "#12"]]);
  expect(x.prompts).toHaveLength(1);
});

test("what can't be kept is asked once more with why; nothing better leaves it as it is, and isn't asked again for nothing", async () => {
  const x = boot([{ a: "PR 12 arrow", b: null }, { a: "Header arrow" }, { b: "Never" }]);
  x.open("a", "#12"), x.open("b", "#13");
  await x.see();
  expect([x.card("a")[0], x.card("b")[0], x.prompts.length]).toEqual(["Header arrow", "#13", 2]);
  expect(x.prompts[1]).toContain("REFUSED:");
  await x.see();
  expect(x.prompts).toHaveLength(2);
});

test("named by the person or anyone else while it was asked: that stands", async () => {
  const x = boot([{ a: "Header arrow" }], (name) => name("a", "Lin's arrow"));
  x.open("a", "#12");
  await x.see();
  expect(x.card("a")[0]).toBe("Lin's arrow");
  expect(x.log.read({ kinds: ["task_named"], limit: 9 }).some((e) => (e.body as Bodies["task_named"]).was)).toBe(false);
});

test("the prompt holds their sentence and what the work does, and nothing else of it", () => {
  const p = thingNamesPrompt([{ id: "a", title: "Take over #12", said: "the arrow\nis invisible", does: "Fix arrow" }]);
  expect(p.split("\n").slice(-4)).toEqual(["a", "  TITLE: Take over #12", "  SAID: the arrow is invisible", "  DOES: Fix arrow"]);
});
