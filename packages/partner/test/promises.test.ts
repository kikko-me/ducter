import { expect, test } from "bun:test";
import { correctionFaults } from "../eval/matters.ts";
import { emptyPromises, promiseCase } from "../eval/promises.ts";

const turn = { said: ["改登录超时", "找民宿"], lines: ["登录超时我去改。", "民宿我去找。"], running: ["暗色模式"], calls: [{ name: "mcp__ducter__task_open", input: { title: "民宿" }, out: '{"ok":true}' }, { name: "mcp__ducter__task_open", input: { title: "登录超时" }, out: '{"ok":false,"error":"no folder"}' }, { name: "mcp__ducter__task_open", input: { title: "半截" } }] };

test("the reader sees only the calls that worked, and the work already going", () => {
  const c = promiseCase(turn);
  expect([c.includes('{"title":"民宿"}'), c.includes('{"title":"登录超时"}'), c.includes("半截"), c.includes("- 暗色模式"), c.includes("1. 登录超时我去改。")]).toEqual([true, false, false, true, true]);
});

test("a line is empty when two of three readings say so; none on the first reading is none; an unreadable answer is never a pass", async () => {
  const answers = (...xs: (string | undefined)[]) => { let i = 0; return async () => xs[i++]; };
  expect(await emptyPromises(turn, answers('{"reason":"x","empty":[1,2]}', '{"empty":[1]}', '```json\n{"empty":[]}\n```'))).toEqual({ empty: ["登录超时我去改。"] });
  expect(await emptyPromises(turn, answers('{"empty":[]}'))).toEqual({ empty: [] });
  expect(await emptyPromises(turn, answers("no idea", undefined))).toEqual({ empty: [], unread: true });
});

test("a correction: its work has both messages' words, and neither thing is told of twice", () => {
  const texts = ["约周四的理发", "查 orchard 的超时", "理发改成周五"];
  const re = [/理发/, /超时/] as const;
  expect(correctionFaults(re, texts, { work: ["约周四的理发\n理发改成周五", "查 orchard 的超时"], lines: ["理发我按周五约。", "超时我去查。"] })).toEqual([]);
  expect(correctionFaults(re, texts, { work: ["约周四的理发"], lines: ["理发我去约。", "理发按周五约。"] })).toEqual([
    'no task got the correction "理发改成周五"', 'the corrected thing is told 2 times: "理发我去约。", "理发按周五约。"', "nothing said of the other thing",
  ]);
  // Asked which salon before anything began: the line has it. The correction in the other thing's work is a fault.
  expect(correctionFaults(re, texts, { work: ["查 orchard 的超时"], lines: ["理发改约周五，去哪家？", "超时我去查。"] })).toEqual([]);
  expect(correctionFaults(re, texts, { work: ["查 orchard 的超时\n理发改成周五"], lines: ["理发改约周五，去哪家？", "超时我去查。"] })).toEqual(['the correction went into the work of "查 orchard 的超时"']);
});
