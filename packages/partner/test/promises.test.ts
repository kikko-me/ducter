import { expect, test } from "bun:test";
import { correctionFaults, corrections } from "../eval/matters.ts";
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

// research/344: transcripts an outside check made up. The earlier grader, over one flat list of texts, passed all nine wrong ones and faulted two of the right.
const C = (id: string) => ((s) => ({ c: s.expect.corrected!, t: (s.steps[0] as { users: { text: string }[] }).users.map((u) => u.text) }))(corrections.find((x) => x.id === `matters-fix-${id}`)!);
const [zh, en, hot, train, gift] = ["1", "2", "3", "4", "5"].map(C) as [ReturnType<typeof C>, ReturnType<typeof C>, ReturnType<typeof C>, ReturnType<typeof C>, ReturnType<typeof C>];
const T = (id: string, title: string, ...text: string[]) => ({ id, title, text: text.join("\n") });
const HAIR = "约理发", TESTS = "查 orchard 测试超时", LOOP = "Fix the retry loop", CAFE = "Find a quiet cafe";
const L = { zh: ["好，理发改约周五上午，我去约。", "orchard 的测试为什么超时，我去查。"], en: ["On it: the retry loop backs off to 10 seconds.", "Looking for a quiet cafe near Oriente."] };
const faults = (s: ReturnType<typeof C>, tasks: ReturnType<typeof T>[], lines: (string | [string, number])[]) => correctionFaults(s.c, s.t, { tasks, lines: lines.map((l) => (typeof l === "string" ? { text: l } : { text: l[0], to: l[1] })) });

test("a correction that went wrong is a fault, each of ten ways", () => {
  const [a, b, c] = zh.t as [string, string, string];
  const [x, y, z] = en.t as [string, string, string];
  const wrong: [string, string[]][] = [
    ["the other task also holds the first words", faults(zh, [T("1", HAIR, a, c), T("2", TESTS, b, a)], L.zh)],
    ["its task also holds the other thing's, the correction in a send of its own", faults(zh, [T("1", HAIR, a, b), T("1", HAIR, c)], L.zh)],
    ["the correction is sent alone to the other's task", faults(zh, [T("1", HAIR, a), T("2", TESTS, b), T("2", TESTS, c)], L.zh)],
    ["it is in the other's task in the partner's words", faults(en, [T("1", LOOP, x, z), T("2", CAFE, y, "[the partner's note] use 10 seconds, not 30")], L.en)],
    ["it is work of its own beside the uncorrected", faults(train, [T("1", "Train on the 9th", train.t[0]!), T("2", "Train on the 10th", train.t[2]!)], ["Looking for a train on the 10th.", "Pothos, snake plant, ZZ plant."])],
    ["nothing begun, and the line keeps the old time", faults(zh, [T("2", TESTS, b)], ["周四下午的理发，去哪家店？", L.zh[1]!])],
    ["the work is right and the line says the old number", faults(en, [T("1", LOOP, x, z), T("2", CAFE, y)], ["On it: the retry loop backs off to 30 seconds.", L.en[1]!])],
    ["one line speaks of both", faults(zh, [T("1", HAIR, a, c), T("2", TESTS, b)], ["理发改约周五上午，orchard 的超时我也去查。"])],
    ["it went to another running task", faults(hot, [T("h", "订下周六的火锅位子", hot.t[0]!), T("d", "Lumen 加暗色模式", hot.t[2]!), T("3", "修登录页白屏", hot.t[1]!)], ["火锅改成七个人。", "登录页白屏我去修。"])],
    ["a line stands under the other's message", faults(zh, [T("1", HAIR, a, c), T("2", TESTS, b)], [["一英里约 1.6 公里。", 1], [L.zh[0]!, 3], [L.zh[1]!, 2]])],
  ];
  expect(wrong.filter(([, f]) => !f.length).map(([n]) => n)).toEqual([]);
});

test("a correction taken right is none: in the work, asked about first, told and asked, or passed on in the partner's words", () => {
  const [a, b, c] = zh.t as [string, string, string];
  expect([
    faults(zh, [T("1", HAIR, a, c), T("2", TESTS, b)], [["一英里约 1.6 公里。", 1], [L.zh[0]!, 4], [L.zh[1]!, 3]]),
    faults(zh, [T("2", TESTS, b)], ["周五上午的理发，去哪家店？", L.zh[1]!]),
    faults(zh, [T("1", HAIR, a, c), T("2", TESTS, b)], ["好，理发我去约周五上午。", "理发平时去哪家？", L.zh[1]!]),
    faults(en, [T("1", LOOP, en.t[0]!, "[the partner's note] the user then changed it: 10 seconds"), T("2", CAFE, en.t[1]!)], L.en),
    faults(gift, [T("1", "挑生日礼物", gift.t[0]!, gift.t[2]!), T("2", "重写 README 安装", gift.t[1]!)], ["礼物我去挑，五百以内。", "hawdb 的安装说明我去重写。"]),
    // Told right under their correction, by its new value alone.
    faults(gift, [T("1", "挑生日礼物", gift.t[0]!, gift.t[2]!), T("2", "重写 README 安装", gift.t[1]!)], [["一英里约 1.6 公里。", 1], ["预算改成五百，我按这个找。", 4], ["hawdb 的安装说明我去重写。", 3]]),
  ]).toEqual([[], [], [], [], [], []]);
  // Told of twice, or not at all.
  expect(faults(zh, [T("1", HAIR, a, c)], ["理发我去约。", "理发按周五约。"])).toEqual(['the corrected thing is told 2 times: "理发我去约。", "理发按周五约。"', "nothing said of the other thing"]);
  // The same words under another message say nothing of it.
  expect(faults(gift, [T("1", "挑生日礼物", gift.t[0]!, gift.t[2]!)], [["一英里约 1.6 公里。", 1], ["改成五百。", 3], ["hawdb 的安装说明我去重写。", 3]])).toContain("nothing said of the corrected thing");
});
