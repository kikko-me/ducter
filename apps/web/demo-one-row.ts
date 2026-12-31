// D1152 (one row, one budget): the Tasks screens at real counts: ten on their way, six the person asked
// for and four an Auto carries, three pinned, seventeen Autos (one with eight rounds), a goal of twelve
// parts, PRs in every state, a hand-off on a PR, long titles in both languages. Every name is made up.
//   DUCTER_PORT=7990 DUCTER_DATA_DIR=$(mktemp -d) DEMO_LANG=zh bun apps/web/demo-one-row.ts
// DEMO_ASKS=1 adds two questions (one its row can answer, one that merges), one stop and one that didn't work out; DEMO_FEW=1 is a person with three tasks.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import { cardMark } from "../../packages/core/src/silent-go.ts";
import type { Bodies, Place } from "@ducter/protocol";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const w = (z: string, e: string) => (zh ? z : e);
const dataDir = process.env.DUCTER_DATA_DIR!;
mkdirSync(dataDir, { recursive: true });
const asks = process.env.DEMO_ASKS === "1";
const few = process.env.DEMO_FEW === "1";
const persona = { id: "default", name: "Ducter", identity: "" };
const MIN = 60_000;
const HOUR = 60 * MIN;
const now = Date.now();
const iso = (ms: number) => new Date(now + ms).toISOString();
const SPACE = "personal-demo";
const KEEPER = w("合并前盯着", "Merge watch");
const helper = {
  id: "merge-watch", name: KEEPER, about: w("盯着交给它的 PR，修检查和评审意见，做到能合并。", "Watches the pull requests handed to it until they can merge."), brief: "Never merge.", persona: "default", agentId: "ducter-helper-merge-watch", state: "on",
  createdAt: iso(-90 * HOUR), link: { context: "ducter-helper-merge-watch-on-home", connectionId: "c-demo", spaceId: SPACE }, mem: "ready", said: "ready",
};
if (!few) writeFileSync(join(dataDir, "helpers.json"), JSON.stringify({ helpers: [helper] }, null, 2));

let shift = 0;
const clock = { now: () => Date.now() + shift, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const work = { exec: async () => ({ exitCode: 1, stdout: "" }), ownedEveryMs: HOUR, holdingsEveryMs: 0, judge: async () => ({ met: false, reason: "", progress: "same" as const, done: 0, left: 12 }) };
const seed = startCore({ dataDir, port: 0, push: false, persona, ooSource: noOo, clock, work: work as never });
seed.setRunner(stubRunner(seed));
seed.setPartner({ onTrigger() {} });
seed.settings.set({ language: zh ? "zh" : "en" });
const log = seed.log;
const at = async (ago: number) => {
  await Bun.sleep(30);
  shift = -ago;
};
const repo = (name: string, branch: string): Place => ({ kind: "repo", device: "local", repoPath: `/Users/demo/code/${name}`, branch: `ducter/${branch}`, baseBranch: "main" });
const say = (id: string, text: string) => log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "assistant", text } });
const report = (id: string, r: Omit<Bodies["report"], "taskId" | "questions"> & { questions?: Bodies["report"]["questions"] }) => log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, questions: [], ...r } });
async function open(id: string, title: string, project: string, branch: string, ago: number) {
  await at(ago);
  log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project, place: project ? repo(project, branch) : { kind: "none" }, harness: "claude-code", model: "opus", brief: title, ...(project ? { projectKey: `github.com/orchard/${project}`, projectName: project } : {}) } });
  seed.tasks.setState(id, "working", "hot");
}
type Pr = { n: number; state?: "open" | "merged" | "closed"; draft?: boolean; total?: number; passed?: number; failed?: string[]; pending?: string[]; waitsOn?: string[]; approvedBy?: string[] };
function pr(id: string, project: string, p: Pr) {
  const ref = `orchard/${project}#${p.n}`;
  const stamp = new Date(clock.now()).toISOString();
  log.append({ stream: `task:${id}`, origin: "task", kind: "checkpoint", body: { taskId: id, text: `${ref} open`, owns: [ref] } });
  log.append({ stream: `task:${id}`, origin: "system", kind: "owned_news", body: { taskId: id, pr: ref, news: [], seen: { since: stamp, state: p.state ?? "open", standing: { at: stamp, title: ref, head: "352a5bf1", ...(p.draft ? { draft: true } : {}), ...(p.waitsOn ? { awaiting: p.waitsOn } : {}), ...(p.approvedBy ? { approvedBy: p.approvedBy } : {}), checks: { total: p.total ?? 14, passed: p.passed ?? 14, failed: p.failed ?? [], pending: p.pending ?? [] } } } } as never });
}
/** It waits on a check that never comes true; its next look is `next` from now. */
async function wait(id: string, reason: string, next: number, every = 30 * MIN) {
  await at(every - next);
  seed.work.waiters.arm({ reason, taskId: id, check: { argv: ["test", "-f", `/nonexistent/${id}`], succeedWhen: { exitCode: 0 } }, everyMs: every, until: iso(48 * HOUR) });
  seed.tasks.setState(id, "blocked", "parked");
}
let n = 0;
const handed = (id: string, ref: string, ago: number) => {
  n++;
  const from = { from: "another agent", mine: true, agent: "Codex", selfNamed: true, space: SPACE, helper: helper.id };
  log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: `m-h${n}`, ...from, sentAt: iso(-ago), text: `https://github.com/${ref.replace("#", "/pull/")}`, linked: true } as never });
  log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: `m-hc${n}`, to: "another agent", ...from, text: "On it.", inReplyTo: `m-h${n}`, taskId: id, opId: `hc${n}`, state: "sent" } as never });
};

// ---- finished ----
async function done(id: string, title: string, project: string, ago: number, said: string, p?: Pr) {
  await open(id, title, project, id, ago + 50 * MIN);
  await at(ago);
  if (p) pr(id, project, { state: "merged", ...p });
  report(id, { state: "done", summary: said, evidence: [] });
  seed.tasks.setState(id, "done", "parked");
}
await done("d1", w("把 Orchard 0.9.41 的发布说明按新功能和修复分两段", "Split Orchard 0.9.41's release notes into what's new and what's fixed"), "", 95 * MIN, w("写好了，两段一共 14 条，放在 notes/0.9.41.md。", "Written: 14 items in two parts, in notes/0.9.41.md."));
await done("d2", w("窄窗口下导出按钮被底栏盖住（#2204）", "The Export button hides under the footer in a narrow window (#2204)"), "orchard", 2 * HOUR, w("按钮挪到了底栏上面，320 宽也能点到。", "The button sits above the footer now and is reachable at 320."), { n: 2217 });
await done("d3", w("给搜索补一组中文样例", "Add a set of Chinese samples to search"), "orchard", 3 * HOUR, w("加了 12 条，其中 2 条现在搜不到，记在 #2219。", "Added 12; two of them aren't found yet, noted in #2219."), { n: 2212 });
await done("d4", "Read the three papers on tree layouts and say which one fits", "", 4 * HOUR, w("第二篇最合适：增量重排只动一条路径，代码量也最小。", "The second one: its relayout only touches one path, and it is the least code."));
if (!few) {
  await done("d5", w("比较三家托管数据库的价格", "Compare the prices of three hosted databases"), "", 27 * HOUR, w("按现在的用量，第一家最便宜，每月差 40 美元。", "At today's usage the first is cheapest, by $40 a month."));
  await done("d6", w("官网定价页的暗色对比度", "The pricing page's contrast in the dark"), "website", 29 * HOUR, w("改了 6 处，都过了 4.5:1。", "Six places changed; all pass 4.5:1."), { n: 418 });

  // ---- Autos: sixteen routines and the helper ----
  const names: [string, string, string, string][] = [
    ["评审 Orchard 开着的 PR", "Review Orchard's open pull requests", "每小时 20 分", "Every hour at :20"],
    ["每天早上的数据库备份检查", "Morning check of the database backups", "每天 7:00", "Every day at 7:00"],
    ["依赖有安全更新就提 PR", "Open a pull request for security updates", "每天 6:30", "Every day at 6:30"],
    ["周一整理上周合并了什么", "What merged last week, on Mondays", "每周一 9:00", "Mondays at 9:00"],
    ["官网死链", "Dead links on the website", "每周三 8:00", "Wednesdays at 8:00"],
    ["Orchard nightly", "Orchard nightly", "每天 2:00", "Every day at 2:00"],
    ["上海飞东京的机票", "Shanghai to Tokyo fares", "每天 8:00", "Every day at 8:00"],
    ["把会议记录里的待办记下来", "To-dos out of the meeting notes", "每天 18:00", "Every day at 18:00"],
    ["月初对账", "Books on the 1st", "每月 1 号 8:30", "The 1st at 8:30"],
    ["证书快到期提醒", "Certificates about to expire", "每周日 10:00", "Sundays at 10:00"],
    ["用量和账单", "Usage and the bill", "每天 21:00", "Every day at 21:00"],
    ["竞品更新日志", "Other products' changelogs", "每周五 9:00", "Fridays at 9:00"],
    ["文档里过时的截图", "Stale screenshots in the docs", "每周二 9:00", "Tuesdays at 9:00"],
    ["不稳定测试排行", "The flakiest tests", "每周四 9:00", "Thursdays at 9:00"],
    ["给家里的电脑清理磁盘", "Tidy the home server's disk", "每周六 4:00", "Saturdays at 4:00"],
    ["新 issue 分类", "Sort new issues", "每天 9:30", "Every day at 9:30"],
  ];
  await at(240 * HOUR);
  for (const [i, [z, e, tz, te]] of names.entries())
    log.append({ stream: `routine:rt_${i}`, origin: "system", kind: "routine", body: { routineId: `rt_${i}`, name: w(z, e), trigger: { kind: "time", every: i ? "day" : "hours", ...(i ? {} : { hours: 1 }), time: i ? `0${(i % 9) + 1}:00` : "00:20", zone: "world", tz: "Asia/Shanghai" }, triggerWords: w(tz, te), brief: z, reports: "on_change", effect: "read_only", budget: { monthTokens: 20_000_000 }, state: "active", createdAt: iso(-240 * HOUR), reviewAt: iso(480 * HOUR) } as never });
  for (let i = 0; i < 8; i++) {
    const ago = i * HOUR + 24 * MIN;
    await done(`r${i}`, w(names[0]![0], names[0]![1]), "", ago, w("看了 5 个开着的 PR，2 个有新提交，都已经重新评过。", "Read 5 open pull requests; 2 had new commits and were reviewed again."));
    log.append({ stream: "routine:rt_0", origin: "system", kind: "routine_run", body: { routineId: "rt_0", runId: `rr${i}`, scheduledFor: iso(-ago), state: "done", taskId: `r${i}` } });
  }
}

// ---- what the person asked for ----
const T = {
  w1: w("重写导出向导：先选范围，再选格式，最后一步能看到文件长什么样", "Rewrite the export wizard: pick the range, then the format, and see the file before it is written"),
  w2: w("把 Orchard 0.9.42 发出去：候选版过了验证再打正式 tag，发布说明中英都要", "Ship Orchard 0.9.42: tag it once the candidate is verified, with release notes in both languages"),
  w3: "Move the canvas renderer off the main thread without dropping a frame on a 4K display",
  w4: w("设置页十二个分区逐个对齐新的间距和控件", "Bring all twelve settings sections to the new spacing and controls"),
  w5: w("Bug: 从 Linear 导入的 issue 在 Safari 里丢了 checklist，Chrome 正常", "Bug: issues imported from Linear lose their checklist in Safari, Chrome is fine"),
  w6: w("研究一次粘贴就能连上所有本地工具的做法", "Can one pasted line connect every local tool"),
};
await open("w1", T.w1, "orchard", "export-wizard", 5 * HOUR);
await open("w2", T.w2, "orchard", "release-0942", 9 * HOUR);
await open("w3", T.w3, "orchard", "offscreen", 7 * HOUR);
if (!few) {
  await open("w4", T.w4, "orchard", "settings-pass", 26 * HOUR);
  await open("w5", T.w5, "orchard", "linear-checklist", 3 * HOUR);
  await open("w6", T.w6, "website", "one-line", 4 * HOUR);
}
await at(2 * MIN);
pr("w1", "orchard", { n: 2231, draft: true, total: 14, passed: 9, pending: ["e2e-mac"] });
say("w1", w("第三步的预览接上了真实文件，正在补 CSV 里带换行的那种情况。", "The third step previews the real file now; adding the case of a CSV with line breaks in a cell."));
await at(40 * MIN);
await wait("w2", w("Orchard 0.9.42-rc.1 的构建结束", "the build of Orchard 0.9.42-rc.1 finishes"), 14 * MIN);
await at(55 * MIN);
pr("w3", "orchard", { n: 2226, total: 14, passed: 14, waitsOn: ["lina"] });
report("w3", { state: "blocked", summary: w("在等 lina 评审 #2226。", "Waiting for lina to review #2226."), evidence: [] });
await wait("w3", w("lina 评审 #2226", "lina reviews #2226"), 5 * MIN, 10 * MIN);
if (!few) {
  await at(26 * HOUR);
  seed.work.untils.start({ taskId: "w4", condition: w("十二个分区都对齐了", "all twelve sections match") });
  await at(80 * MIN);
  report("w4", { state: "done", summary: w("量完了十二个分区，还没有一个完全对齐。", "Measured all twelve sections; none matches yet."), evidence: [] });
  await Bun.sleep(120);
  await at(6 * MIN);
  say("w4", w("先改「通用」这一页，表单行高统一到 44。", "Starting with General: every form row goes to 44."));
  await at(70 * MIN);
  pr("w5", "orchard", { n: 2229, total: 14, passed: 11, pending: ["e2e-mac", "e2e-linux"] });
  report("w5", { state: "done", summary: w("Safari 的剪贴板少给了一层列表，补上了，测试也加了。", "Safari's clipboard drops one list level; handled, with a test."), evidence: [] });
  seed.tasks.setState("w5", "done", "parked");
  await at(2 * HOUR);
  seed.work.waiters.arm({ reason: w("你明早 9 点看完草稿", "you read the draft tomorrow at 9:00"), taskId: "w6", at: iso(11 * HOUR) });
  seed.tasks.setState("w6", "blocked", "parked");

  // ---- what the Auto carries ----
  const carried: [string, string, number, Pr][] = [
    ["c1", w("跟进 #2198：同步冲突时保留两边的改动", "Follow #2198: keep both sides when a sync conflicts"), 2198, { n: 2198, total: 14, passed: 12, failed: ["lint", "e2e-linux"] }],
    ["c2", w("跟进 #2205：键盘能走完整个导出流程", "Follow #2205: the whole export by keyboard"), 2205, { n: 2205, total: 14, passed: 8, pending: ["e2e-mac"] }],
    ["c3", w("跟进 #2190：更新 Rust 工具链并去掉两个旧依赖", "Follow #2190: a newer Rust toolchain, two old dependencies gone"), 2190, { n: 2190, total: 14, passed: 14, waitsOn: ["marc"] }],
    ["c4", w("跟进 #2183：首次启动少读一遍索引", "Follow #2183: one index read less on first launch"), 2183, { n: 2183, total: 14, passed: 14, waitsOn: ["lina"] }],
  ];
  for (const [i, [id, title, num, p]] of carried.entries()) {
    await open(id, title, "orchard", id, (14 - i) * HOUR);
    handed(id, `orchard/orchard#${num}`, (14 - i) * HOUR);
    await at((i + 1) * 20 * MIN);
    pr(id, "orchard", p);
    if (id === "c1") say(id, w("lint 挂在没用到的 import 上，删掉了，正在重跑 e2e-linux。", "Lint failed on an unused import; removed it, running e2e-linux again."));
    else await wait(id, i === 1 ? w("#2205 的检查跑完", "#2205's checks finish") : w(`${p.waitsOn![0]} 评审 #${num}`, `${p.waitsOn![0]} reviews #${num}`), (i + 2) * 4 * MIN);
  }
}
// ---- a round done, the work still going (D1099) ----
if (!few) {
  await done("g1", w("给导出记录建索引，慢查询从 2.1 秒降到 0.3 秒以内", "Index the export log so the slow query drops from 2.1 s to under 0.3 s"), "orchard", 100 * MIN, w("索引上线了，慢查询现在 0.18 秒。", "The index is live; the slow query takes 0.18 s now."), { n: 2209 });
  await done("g2", w("十二月分享的讲稿", "The December talk"), "", 80 * MIN, w("第三部分重写了，全文读一遍 20 分钟。", "The third part is rewritten; a full read is 20 minutes."));
}
if (asks) {
  await open("n1", w("把演示数据换成新的一批", "Replace the demo data with a new set"), "orchard", "demo-data", 90 * MIN);
  await at(12 * MIN);
  // Read, and nothing in it goes out: only then has it a time (D1254).
  seed.log.append({ stream: "asks", origin: "system", kind: "ask_read", body: { id: "a_n1", question: w("演示里先用中文名还是英文名？", "English names first in the demo, or Chinese ones?"), of: cardMark(w("演示里先用中文名还是英文名？", "English names first in the demo, or Chinese ones?")), would: "ask", why: "silence", acts: ["own_work"], inside: true } });
  report("n1", { state: "needs_input", summary: w("新数据做好了，有中英文两套名字。", "The new set is ready, with names in both languages."), evidence: [], questions: [{ id: "q1", text: w("演示里先用中文名还是英文名？", "English names first in the demo, or Chinese ones?"), blocking: true, default: w("先用中文名。", "English first."), reversible: true, askRead: "a_n1" }] });
  seed.tasks.setState("n1", "needs_you", "hot");
  await open("n4", w("给导出加上断点续传", "Let an export pick up where it stopped"), "orchard", "resume-export", 70 * MIN);
  await at(26 * MIN);
  report("n4", { state: "needs_input", summary: w("改好了，测试都过了。", "Done, and the tests pass."), evidence: [], questions: [{ id: "q1", text: w("现在合并 #2231 吗？", "Merge #2231 now?"), blocking: true, reversible: false }] });
  seed.tasks.setState("n4", "needs_you", "hot");
  await open("n2", w("整理旧的设计稿", "Sort the old design files"), "", "x", 5 * HOUR);
  await at(3 * HOUR);
  seed.tasks.setState("n2", "blocked", "parked");
  await open("n3", w("在备用机上装好录屏工具", "Install the screen recorder on the spare Mac"), "", "x", 80 * MIN);
  await at(70 * MIN);
  report("n3", { state: "failed", summary: w("没装上：这台电脑的磁盘只剩 200 MB。", "Not installed: that computer has only 200 MB left."), evidence: [] });
  seed.tasks.setState("n3", "failed", "parked");
}
shift = 0;
await Bun.sleep(300);
await seed.stop();

// The Autos' ids come from the migration on a start: a core in between makes them.
const mid = startCore({ dataDir, persona, push: false, ooSource: noOo, work: work as never });
mid.setRunner(stubRunner(mid));
mid.setPartner({ onTrigger() {} });
mid.keeps?.sync();
const auto = mid.keeps?.all().find((k) => k.from.kind === "routine" && k.from.routineId === "rt_0")?.keepId;
await Bun.sleep(150);
await mid.stop();
if (!few) writeFileSync(join(dataDir, "going.json"), JSON.stringify({ version: 1, tasks: Object.fromEntries(["g1", "g2"].map((id) => [id, { rounds: 3, at: now, set: true }])) }));
// DEMO_GROUPS=1 (D1154): two pinned groups with their layouts, three columns with tabs and two, over two repositories.
const groups = process.env.DEMO_GROUPS === "1" && !few;
if (groups)
  writeFileSync(join(dataDir, "task-groups.json"), JSON.stringify({ version: 1, groups: [
    { id: "gr1", name: w("导出这条线", "The export work"), order: "together", by: "you", persona: "default", createdAt: iso(-5 * HOUR), members: ["w1", "g1", "w3", "w6"].map((taskId) => ({ taskId })) },
    { id: "gr2", name: w("设置和导入", "Settings and imports"), order: "together", by: "you", persona: "default", createdAt: iso(-3 * HOUR), members: ["w4", "w5"].map((taskId) => ({ taskId })) },
  ] }));
const pins = [...(groups ? ["gr1", "gr2"].map((id) => ({ kind: "group", id })) : []), { kind: "task", id: "w2" }, { kind: "task", id: "d4" }, ...(auto ? [{ kind: "keep", id: auto }] : [])];
if (!few) writeFileSync(join(dataDir, "sidebar.json"), JSON.stringify({ pins, order: {}, folded: [], ...(groups ? { layouts: { gr1: [["w1", "g1"], ["w3"], ["w6"]], gr2: [["w4"], ["w5"]] } } : {}), todos: [{ id: "td1", text: w("周五前把价格页的文案定下来", "Settle the pricing page's words before Friday"), at: iso(-HOUR) }] }));

const core = startCore({ dataDir, persona, push: false, ooSource: noOo, hostname: process.env.DUCTER_HOST || "127.0.0.1", work: work as never });
core.setRunner(stubRunner(core));
core.setPartner({ onTrigger() {} });
console.log(`[demo] one row (${zh ? "zh" : "en"}) at http://127.0.0.1:${core.port}/app#onhand/full`);
process.on("SIGINT", async () => {
  await core.stop();
  process.exit(0);
});
