// One case per screen of design/prototypes/big-work.html, made by the code the home runs (foldPieces, taskListView),
// for the web and the Mac to draw and test from. `bun packages/protocol/fixtures/pieces-cases.ts` writes pieces.json.
import { emptyPieces, foldPieces, taskListLine, taskListView, type ListRest, type PieceChange, type PiecesEvent, type PiecesRecord } from "../src/pieces.ts";

const T: [string, string][] = [["笔记列表", "旧版的笔记都在"], ["编辑器", "十万字的一篇打字不卡"], ["中文输入", "用拼音打一整篇不丢字"], ["侧边栏", "文件夹在上，标签在下，都在一个列表里"], ["快捷键", "旧版的快捷键都能用"], ["深色", "每个窗口都跟着系统变"], ["图片显示", "贴进来的图片能看能放大"], ["代码块", "有颜色，能复制"], ["同步状态", "断网和恢复都看得见"], ["多窗口", "两篇笔记能并排开"], ["编辑器工具栏", "旧版工具栏上的都有"], ["搜索", "十万条笔记半秒内出结果"], ["标签页", "能拖动排序"], ["设置", "旧版的每一项都能改"], ["附件预览", "PDF 不用离开就能看"], ["导入别的笔记", "三种格式都能带图片进来"], ["打印", "分页不切断图片"], ["历史版本", "能看能恢复"], ["表格", "能加行加列"], ["回收站", "三十天内能找回来"], ["菜单栏小窗", "不开主窗口也能记一条"], ["分享", "能导出成 PDF 和网页"], ["自动更新", "旧版本能自己升上来"], ["加锁的笔记", "没有密码打不开"], ["提醒", "到点会响"], ["拖文件进来", "放手就进到笔记里"], ["朗读", "能读选中的一段"], ["迁移旧数据", "两千多条一条不少"]];
const at = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00.000Z`;
const id = (i: number) => `p${i + 1}`;
const list = (n: number): PieceChange[] => T.slice(0, n).map(([name, done], i) => ({ id: id(i), name, done, ...(name === "设置" ? { after: ["p12"] } : name === "附件预览" ? { after: ["p11"] } : {}) }));
const closed = (is: number[]): PieceChange[] => is.map((i) => (i % 3 ? { id: id(i), state: "closed", proof: { kind: "check", seq: 4000 + i, by: "t_check" }, looked: ["t_check"] } : { id: id(i), state: "closed", proof: { kind: "person", seq: 4000 + i } }));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const run = (steps: [string, Omit<PiecesEvent, "taskId" | "by">][]): PiecesRecord => steps.reduce((r, [t, e]) => foldPieces(r, { taskId: "t_moss", by: "read", ...e }, t), emptyPieces());
const DECIDED = [{ at: at(26, "02:20"), text: "侧边栏别分栏了，都放在一个列表里。" }, { at: at(25, "03:00"), text: "就照这个做" }, { at: at(25, "01:12"), text: "把苔藓笔记的桌面版整个用原生界面重写一遍，不要网页壳子了。" }];
const doing = (i: number, note: string): PieceChange => ({ id: id(i), state: "doing", note });
const day4: [string, Omit<PiecesEvent, "taskId" | "by">][] = [
  [at(25, "03:01"), { changes: list(26), list: "shown", n: 26 }],
  [at(27, "05:00"), { changes: closed(range(8)) }],
  [at(28, "09:40"), { changes: [...list(28).slice(26), ...closed([8, 9])], grew: T.slice(26).map(([n]) => n) }],
  [at(28, "10:00"), { changes: [{ id: id(10), state: "made" }, doing(11, "十万条笔记时还有点卡"), doing(12, "拖动排序还没有")] }],
];

const TITLE = "苔藓笔记换成原生界面";
type Seen = { rest: ListRest; seen?: string; /** What is said to be worked on, and what is looked at. */ on?: number; looked?: number; ask?: { question: string; go: string; hold: string } };
const card = (title: string, attention: string, line?: object, ask?: Seen["ask"]) => ({
  taskId: title === TITLE ? "t_moss" : "t_bill", persona: "default", title, project: "", place: { kind: "none" }, harness: "claude-code", attention, residency: attention === "blocked" ? "warm" : "hot", openedAt: at(25, "01:12"), updatedAt: at(28, "10:05"),
  ...(line ? { list: line } : {}),
  ...(ask ? { pendingDecisionId: "d_1", pendingDecision: { decisionId: "d_1", taskId: "t_moss", question: ask.question, goLabel: ask.go, holdLabel: ask.hold, defaultOption: "hold", reversible: true, direct: true, pieces: { taskId: "t_moss", tries: "hour" }, askedAt: at(28, "23:30") } } : {}),
});
const screen = (steps: [string, Omit<PiecesEvent, "taskId" | "by">][], o: Seen, events: { ts: string; kind: "pieces" | "piece_check"; body: object }[] = []) => {
  const view = taskListView("t_moss", run(steps), { rest: o.rest, ...(o.seen ? { seen: o.seen } : {}), decided: DECIDED, who: () => "Codex", now: [...(o.on === undefined ? [] : [{ id: id(o.on) }]), ...(o.looked === undefined ? [] : [{ id: id(o.looked), checking: true }])] });
  return { card: card(TITLE, o.ask ? "needs_you" : o.rest === "over" ? "done" : "working", taskListLine(view), o.ask), list: view, events: events.map((e, i) => ({ seq: 9001 + i, ts: e.ts, stream: "task:t_moss", origin: "system", kind: e.kind, body: { taskId: "t_moss", ...e.body } })) };
};

export const screens = {
  small: { card: card("核对 11 月的云账单", "working"), events: [] },
  first: screen([[at(25, "03:01"), { changes: [...list(28), ...closed([0, 1, 9]), doing(2, "在新编辑器里用拼音打一整篇试")], list: "shown", n: 28 }]], { rest: "working", on: 2 }, [{ ts: at(25, "03:01"), kind: "pieces", body: { by: "ducter", changes: [], list: "shown", n: 28 } }]),
  // Days of work and nothing finished: what is begun leads, not a zero.
  begun: screen([[at(25, "03:01"), { changes: list(12), list: "shown", n: 12 }], [at(26, "05:00"), { changes: [0, 1, 2, 3].map((i) => ({ id: id(i), state: "doing" as const })) }], [at(27, "05:00"), { changes: [{ id: id(0), state: "made" }, { id: id(4), state: "doing" }, { id: id(5), state: "doing" }] }]], { rest: "working", seen: at(26, "09:00"), on: 5 }),
  day4: screen(day4, { rest: "working", seen: at(27, "22:00"), on: 11, looked: 10 }, [{ ts: at(28, "09:40"), kind: "pieces", body: { by: "read", changes: [], grew: T.slice(26).map(([n]) => n) } }]),
  change: screen([...day4, [at(29, "02:20"), { changes: [{ id: id(3), state: "open", note: "改成一个列表，要重做" }] }]], { rest: "working", on: 11, looked: 10 }),
  // Changed after somebody checked it, and nobody says what is worked on this moment.
  changed: screen([...day4, [at(29, "03:10"), { changes: [{ id: id(1), state: "made", changed: at(29, "03:05") }, { id: id(4), changed: at(29, "03:05") }] }]], { rest: "working" }, [{ ts: at(29, "03:10"), kind: "pieces", body: { by: "read", changes: [], changed: ["编辑器"] } }]),
  fail: screen([...day4, [at(29, "07:40"), { changes: [...closed([10, 12]), { id: id(15), state: "failed", note: "图片一多就卡死" }] }], [at(29, "07:41"), { changes: [{ id: id(15), state: "doing", note: "先导文字，图片单独补" }, { id: id(16), state: "made", unsure: true }] }]], { rest: "working", on: 15 }),
  stopped: screen(day4, { rest: "working", on: 11 }, [{ ts: at(28, "19:21"), kind: "piece_check", body: { act: "again", why: "stopped", piece: "p12", name: "搜索", still: 9 * 60_000, moved: "x" } }]),
  ask: screen(day4, { rest: "asked", ask: { question: "「苔藓笔记换成原生界面」停住了：叫了它几次，也换过新的会话，都没有动。\n\n要不要换 Codex 接着做？也可以回一句先不做「搜索」，它就做别的。\n\n卡在「搜索」。做完的 10 样都还在。", go: "换 Codex 接着做", hold: "先停着" } }),
  end: screen([...day4, [at(31, "08:48"), { changes: closed(range(28).slice(10)) }]], { rest: "over" }),
};

export const said = [
  { kind: "pieces", body: { list: "shown", n: 28, changes: [] }, want: { say: "list", n: 28 } },
  { kind: "pieces", body: { list: "off", changes: [] }, want: { say: "off" } },
  { kind: "pieces", body: { changes: [], grew: ["表格", "回收站"] }, want: { say: "grew", names: ["表格", "回收站"] } },
  { kind: "pieces", body: { changes: [], grew: ["表格"], back: ["搜索"] }, want: { say: "grew", names: ["表格"], back: ["搜索"] } },
  { kind: "pieces", body: { changes: [{ id: "p12", state: "doing" }], back: ["搜索"] }, want: { say: "back", names: ["搜索"] } },
  { kind: "pieces", body: { changes: [{ id: "p12", state: "open" }], back: ["搜索"], yours: true }, want: { say: "back", names: ["搜索"], yours: true } },
  { kind: "pieces", body: { changes: [{ id: "p2", state: "made" }], changed: ["编辑器"] }, want: { say: "changed", names: ["编辑器"] } },
  { kind: "pieces", body: { changes: [], dropped: ["打印"] }, want: { say: "dropped", names: ["打印"] } },
  { kind: "piece_check", body: { act: "renewed", why: "stopped", name: "搜索" }, want: { say: "renewed", name: "搜索" } },
  { kind: "pieces", body: { changes: [], theirs: ["侧边栏"] }, want: { say: "theirs", names: ["侧边栏"] } },
  { kind: "pieces", body: { changes: [{ id: "p1", state: "closed" }] } },
  { kind: "piece_check", body: { act: "again", why: "stopped", still: 540_000, name: "搜索" }, want: { say: "again", ms: 540_000, name: "搜索" } },
  { kind: "piece_check", body: { act: "again", why: "stopped", still: 60_000, name: "搜索" } },
  { kind: "piece_check", body: { act: "told", why: "stopped", still: 540_000, name: "搜索" } },
  { kind: "piece_check", body: { act: "asked", why: "stopped" } },
];
export const text = () => `${JSON.stringify({ screens, said }, null, 1)}\n`;
if (import.meta.main) await Bun.write(new URL("./pieces.json", import.meta.url), text());
