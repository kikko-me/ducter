// D1259: what a wait says, in the few words a card has room for: once for the same words, guarded by code.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { bareWait, shortAsk, waitFits } from "@ducter/protocol/src/short.ts";
import { openLog } from "../src/log.ts";
import { createWaitWords } from "../src/wait-words.ts";
import { waitShown } from "../src/waiters.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => void)[] = [];
afterEach(() => (stops.reverse().forEach((f) => f()), (stops = [])));

test("no 等 before 等, and no full stop", () => {
  for (const [a, b] of [["等待作者回信。", "作者回信"], ["等作者回信", "作者回信"], ["等等作者", "作者"], ["正在等待审批", "审批"], ["Waiting for the tests.", "the tests"], ["it is still waiting on Lin", "Lin"], ["wait until noon", "noon"], ["等级评定结果", "等级评定结果"], ["检查跑完", "检查跑完"]]) expect(bareWait(a!)).toBe(b!);
});

test("short words hold no number, repository or link", () => {
  for (const s of ["检查跑完", "Lin's answer", "3 replies"]) expect([s, waitFits(s)]).toEqual([s, true]);
  for (const s of ["", "#12 的检查", "lin/shop to build", "a sentence that is far too long for it", "改好。再看"]) expect([s, waitFits(s)]).toEqual([s, false]);
});

test("a question is cut to whole sentences of its own, in their order, with every amount", () => {
  const q = "比了三家搬家公司，都写下来了。周五订第二家，付 4200 元定金吗？定金不退。回头我把合同发你。";
  expect(shortAsk(q, ["定金不退。", "周五订第二家，付 4200 元定金吗？"])).toBe("周五订第二家，付 4200 元定金吗？定金不退。");
  expect(shortAsk("第二家最合适，定金 4200 元。周五就订它吗？合同在任务里。", ["周五就订它吗？"])).toBeUndefined(); // the amount is gone
  expect(shortAsk(q, ["付 4200 元定金吗？"])).toBeUndefined(); // half a sentence
  expect(shortAsk(q, ["周五订第二家，付 4200 元吗？"])).toBeUndefined(); // other words
  expect(shortAsk(q, [])).toBeUndefined();
  // None of them asks: the sentence that does comes along.
  expect(shortAsk("比了三家。第二家周五能来，包打包。这样做吗？合同在任务里。", ["第二家周五能来，包打包。"])).toBe("第二家周五能来，包打包。这样做吗？");
  expect(shortAsk("I compared 3.5 kg bags. The blue one fits. Shall I order it? The list is in the task.", ["The blue one fits."])).toBe("The blue one fits. Shall I order it?");
  expect(shortAsk("Go?", ["Go?"])).toBeUndefined(); // it is the whole
});

test("read once for the same words, after a restart too; no answer is tried again, not for ever", async () => {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default" });
  stops.push(t.cleanup, () => log.close());
  let calls = 0;
  let answer = "{}";
  const boot = () => ((w) => (stops.push(() => w.stop()), w))(createWaitWords({ log, settleMs: 0, ask: async () => (calls++, answer) }));
  const a = boot();
  const waits = [{ taskId: "a", reason: "lin/shop#12's checks ended", persona: "default" }, { taskId: "b", reason: "your yes to merge", persona: "default" }];
  a.see(waits);
  await a.whenIdle();
  expect([calls, a.of(waits[0]!.reason)]).toEqual([3, undefined]);
  answer = JSON.stringify({ 1: { what: "等检查跑完。", person: false }, 2: { what: "a merge of lin/shop#12", person: true } });
  const b = boot();
  b.see(waits);
  await b.whenIdle();
  expect([b.of(waits[0]!.reason), b.of(waits[1]!.reason)]).toEqual([{ what: "检查跑完" }, { what: "", person: true }]);
  const c = boot();
  c.see(waits);
  await c.whenIdle();
  expect([calls, c.of(waits[1]!.reason)?.person]).toEqual([4, true]);
});

test("words that don't fit are asked for again, and kept as none only after the last try", async () => {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default" });
  stops.push(t.cleanup, () => log.close());
  let calls = 0;
  const says = ["lin/shop#12 to be built", "the shop's checks"];
  const w = createWaitWords({ log, settleMs: 0, ask: async () => JSON.stringify({ 1: { what: says[calls++] ?? "#12" } }) });
  stops.push(() => w.stop());
  w.see([{ taskId: "a", reason: "one", persona: "default" }]);
  await w.whenIdle();
  expect([calls, w.of("one")]).toEqual([2, { what: "the shop's checks" }]);
  w.see([{ taskId: "a", reason: "two", persona: "default" }]);
  await w.whenIdle();
  expect([calls, w.of("two")]).toEqual([5, { what: "" }]);
});

test("of several waits a task has, the first to come is the one shown, as on every screen (D1280)", () => {
  const w = (reason: string, at: string, more: object = {}) => ({ waiterId: reason, taskId: "a", state: "armed", kind: "check", check: { argv: ["x"] }, reason, at, ...more }) as never;
  expect(waitShown([w("late", "2026-12-03"), w("first", "2026-12-02"), w("over", "2026-12-01", { state: "fired" })], "a", () => false) as unknown as { reason: string }).toMatchObject({ reason: "first" });
});
