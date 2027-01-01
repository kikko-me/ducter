// D1288: Tasks as a map, over a real core with a made-up board: three pieces of work, a loose errand or two, two Autos and what
// was finished today. Nobody's own work, and never this machine's gh, oo or Mem.
//   DUCTER_PORT=7971 DUCTER_DATA_DIR=$(mktemp -d) DEMO_LANG=zh bun apps/web/demo-land.ts
// DEMO_STATE: full (default) | calm (nothing asks) | none | one | sixty | asks (everything waits for the person) | old (a home that knows no land) | long (a task with everything at its longest)
import { join } from "node:path";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import type { Bodies, MediaRef, Place } from "@ducter/protocol";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const w = (z: string, e: string) => (zh ? z : e);
const dataDir = process.env.DUCTER_DATA_DIR!;
const state = process.env.DEMO_STATE ?? "full";
const persona = { id: "default", name: "Ducter", identity: "" };
const MIN = 60_000, HOUR = 60 * MIN;
const now = Date.now();
const iso = (ms: number) => new Date(now + ms).toISOString();
let shift = 0;
const clock = { now: () => Date.now() + shift, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const seed = startCore({ dataDir, port: 0, push: false, persona, ooSource: noOo, clock });
seed.setRunner(stubRunner(seed));
seed.setPartner({ onTrigger() {} });
const log = seed.log;
const tick = () => Bun.sleep(25); // the Log writes after a beat, at the clock as it stands then

const repo = (name: string): Place => ({ kind: "repo", device: "local", repoPath: `/Users/me/dev/${name}`, baseBranch: "main" });
const none: Place = { kind: "none" };
type How = "work" | "ask" | "wait" | "fail" | "done";
let n = 0;
const waits: [string, string][] = []; // armed on the core that runs, on its own clock
async function thing(how: How, title: string, project = "", place: Place = none, more: { ago?: number; ask?: string; or?: string; wait?: string } = {}) {
  const id = `d${n++}`, ago = more.ago ?? n * 7 * MIN;
  shift = -ago - 20 * MIN;
  await tick();
  log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project, place, harness: "claude-code", model: "opus", brief: title } });
  seed.tasks.setState(id, "working", "hot");
  shift = -ago;
  await tick();
  const report = (r: Partial<Bodies["report"]> & Pick<Bodies["report"], "state" | "summary">) => log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, questions: [], evidence: [], ...r } });
  if (how === "ask") {
    const text = more.ask ?? w("两种做法都行，用哪一种？", "Either way works. Which one?");
    report({ state: "needs_input", summary: text, questions: [{ id: "q1", text, blocking: true, default: more.or ?? w("用第一种。", "The first one."), reversible: true }] });
    // The home recommends one that can be undone: its own words are the button, on the row and on the card.
    log.append({ stream: `task:${id}`, origin: "partner", kind: "decision", body: { decisionId: `q_${id}`, taskId: id, question: text, goLabel: more.or ?? w("用第一种", "The first one"), defaultOption: "go", reversible: true } });
    seed.tasks.setState(id, "needs_you", "hot");
  } else if (how === "wait") {
    report({ state: "blocked", summary: more.wait ?? "" });
waits.push([id, more.wait ?? w("回信", "a reply")]);
    seed.tasks.setState(id, "blocked", "parked");
  } else if (how === "done") {
    report({ state: "done", summary: w("做完了。", "Done.") });
    seed.tasks.setState(id, "done", "parked");
  } else if (how === "fail") {
    report({ state: "failed", summary: w("没做成。", "It didn't work out.") });
    seed.tasks.setState(id, "failed", "parked");
  }
  await tick();
  shift = 0;
  return id;
}
function auto(id: string, name: string, time: string, words: string) {
  shift = -240 * HOUR;
  log.append({ stream: `routine:${id}`, origin: "system", kind: "routine", body: { routineId: id, name, trigger: { kind: "time", every: "day", time, zone: "world", tz: "Asia/Shanghai" }, triggerWords: words, brief: name, reports: "on_change", effect: "read_only", budget: { monthTokens: 1_000_000 }, state: "active", createdAt: iso(-240 * HOUR), reviewAt: iso(20 * 24 * HOUR) } });
  shift = 0;
}

const lights: Place = { kind: "folder", device: "local", path: `/Users/me/${zh ? "灯塔文档" : "Lighthouse docs"}` };
const TIT = w("山雀编辑器", "Titmouse editor"), LIGHT = w("灯塔文档", "Lighthouse docs"), RIVER = w("小河同步", "River sync");
const ALL: [How, string, string?, Place?, Parameters<typeof thing>[4]?][] = [
  ["work", w("长文章打开时先显示第一屏", "Show the first screen first when a long article opens"), TIT, repo("titmouse"), { ago: 6 * MIN }],
  ["ask", w("换掉旧的拼写检查", "Replace the old spell checker"), TIT, repo("titmouse"), { ago: 18 * MIN, ask: w("新词典要多占 14 MB，跟安装包一起发，还是第一次用时再下载？", "The new dictionary adds 14 MB. Ship it in the installer, or fetch it on first use?"), or: w("第一次用时再下载", "Fetch it on first use") }],
  ["wait", w("合并撤销记录的改动", "Merge the undo history change"), TIT, repo("titmouse"), { wait: w("评审", "the review") }],
  ["work", w("修好深色下的选中颜色", "Fix the selection colour in the dark"), TIT, repo("titmouse"), {}],
  ["fail", w("把测试搬到新机器上", "Move the tests to the new machine"), TIT, repo("titmouse"), {}],
  ["work", w("重写安装说明", "Rewrite the install guide"), LIGHT, lights, {}],
  ["wait", w("翻译成日文", "Translate it into Japanese"), LIGHT, lights, { wait: w("译者回信", "the translator's reply") }],
  ["work", w("断网以后接着同步", "Go on syncing after a drop"), RIVER, repo("river"), {}],
  ["wait", w("看看新接口能不能用", "See whether the new API works"), RIVER, repo("river"), { wait: w("对方开通", "their sign-up") }],
  ["ask", w("订周六晚上的家庭晚饭", "Book Saturday's family dinner"), "", none, { ago: 9 * MIN, ask: w("六点半满了，七点一刻还有一张靠窗的桌子，订吗？", "6:30 is full; there's a window table at 7:15. Book it?"), or: w("订七点一刻", "Book the table") }],
  ["wait", w("续签证件照", "Renew the passport photo"), "", none, { wait: w("照相馆开门", "the studio to open") }],
  ["work", w("比较三款儿童自行车", "Compare three children's bikes"), "", none, {}],
  ["done", w("给老师回信", "Answer the teacher"), "", none, { ago: 60 * MIN }],
  ["done", w("整理九月的账单", "Sort September's bills"), "", none, { ago: 80 * MIN }],
  ["done", w("修好首页的错字", "Fix the typo on the home page"), LIGHT, lights, { ago: 95 * MIN }],
];
if (state === "one") await thing(...ALL[0]!);
if (state === "asks") for (const [, t, p, pl, m] of ALL.slice(0, 12)) await thing("ask", t, p, pl, { ago: m?.ago, ask: m?.ask, or: m?.or });
if (["full", "calm", "sixty", "old", "long"].includes(state)) {
  for (const a of ALL) if (state !== "calm" || a[0] !== "ask") await thing(...a);
  auto("rt_news", w("每天早上看一眼竞品更新", "Look at rivals' news every morning"), "08:30", w("每天 08:30", "Every day at 08:30"));
  auto("rt_back", w("夜里备份照片", "Back up photos at night"), "02:00", w("每天 02:00", "Every day at 02:00"));
}
if (state === "sixty") {
  const more: [string, string][] = [[w("果园商店", "Orchard shop"), "orchard"], [w("风车看板", "Windmill board"), "windmill"], [w("纸船通知", "Paper boat"), "paperboat"], [w("石桥账号", "Stone bridge accounts"), "bridge"]];
  const do_ = zh ? ["改结账页的说明", "换新的图标", "查清楚慢在哪里", "补上缺的测试", "升级依赖", "写发版说明", "收拾旧的设置", "加一个导出按钮"] : ["Reword the checkout page", "Swap in the new icons", "Find out what is slow", "Add the missing tests", "Upgrade the dependencies", "Write the release notes", "Tidy the old settings", "Add an export button"];
  const hows: How[] = ["work", "wait", "work", "wait", "wait", "ask", "wait", "work"];
  for (let i = 0; i < 45; i++) {
    const [p, r] = i % 6 === 5 ? ["", ""] : more[i % 4]!;
    await thing(hows[(i * 3) % 8]!, `${do_[(i * 5) % 8]!}${p ? "" : w("（自己的）", " (own)")}`, p, r ? repo(r) : none, { ago: (30 + i * 4) * MIN });
  }
}
// "long": everything an opened task can hold at its longest, for a narrow panel.
if (state === "long") {
  const id = await thing("work", w("把旧编辑器里所有还在用的导出格式一个一个搬到新的导出面板，并且保留每一种原来的默认设置", "Move every export format still in use from the old editor to the new export panel, keeping each one's own defaults"), TIT, repo("titmouse-editor-with-a-long-folder-name"), { ago: 2 * MIN });
  const ev = (b: object) => log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, ...b } } as never);
  ev({ role: "user", text: w("先把 PDF 和 EPUB 搬过去，其他的列个表给我看。", "Move PDF and EPUB first, and show me the rest as a table.") });
  ev({ role: "tool", tool: { name: "Bash", input: { command: "bun test packages/export/test/pdf-with-embedded-fonts-and-very-long-name.test.ts --timeout 60000" }, ok: true, output: "42 pass" } });
  ev({ role: "assistant", text: w("PDF 和 EPUB 已经搬到新面板，旧的入口还留着。其他格式我按使用次数排了一下，建议前两个这周搬，最后一个可以不搬。", "PDF and EPUB are in the new panel, and the old entry still works. I sorted the rest by how often they are used; I would move the first two this week and leave the last one behind.") + "\n\n" + w("| 格式 | 上个月用过 | 默认设置 | 建议 | 在哪个文件 |\n|---|---|---|---|---|\n| Markdown | 1,204 次 | 带图片，一份文件 | 这周搬 | packages/export/src/markdown.ts |\n| Word | 318 次 | A4，1.5 倍行距 | 这周搬 | packages/export/src/word.ts |\n| 纯文本 | 12 次 | 无 | 不搬 | packages/export/src/plain.ts |", "| Format | Used last month | Defaults | Suggestion | In which file |\n|---|---|---|---|---|\n| Markdown | 1,204 times | With pictures, one file | This week | packages/export/src/markdown.ts |\n| Word | 318 times | A4, 1.5 line spacing | This week | packages/export/src/word.ts |\n| Plain text | 12 times | None | Leave it | packages/export/src/plain.ts |") + "\n\n```ts\nexport const defaults = { paper: \"A4\", lineSpacing: 1.5, embedFonts: true, pictures: \"inline\", oneFile: true, tableOfContents: \"auto\" };\n```" });
  const shot = new Uint8Array(await Bun.file(join(import.meta.dir, "../../design/art/assets/alpha/ab_computer.png")).arrayBuffer().catch(() => new ArrayBuffer(0)));
  const media = shot.length ? [(seed as unknown as { media: { put(b: Uint8Array, o?: object): MediaRef } }).media.put(shot, { name: "export-panel.png" })] : [];
  const two = await thing("done", w("画一张新面板的图", "Draw the new panel"), TIT, repo("titmouse"), { ago: 1 * MIN });
  log.append({ stream: `task:${two}`, origin: "task", kind: "report", body: { taskId: two, state: "done", summary: w("图画好了，深色的也有一张。", "The picture is ready, and there is one for the dark."), questions: [], evidence: [], media } });
}
// Somebody who has talked with their partner before, so that nothing on hand isn't a first day.
shift = -26 * HOUR;
log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: w("早上好", "Good morning") } as Bodies["user_msg"] });
log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: w("早上好，今天没有等你的事。", "Good morning. Nothing needs you today.") } as Bodies["ai_msg"] });
await Bun.sleep(150);
await seed.stop();

const core = startCore({ dataDir, persona, push: false, ooSource: noOo, hostname: process.env.DUCTER_HOST || "127.0.0.1" });
core.setRunner(stubRunner(core));
core.setPartner({ onTrigger() {} });
core.keeps?.sync();
for (const [taskId, reason] of waits) core.work.waiters.arm({ reason, taskId, check: { argv: ["test", "-f", join(dataDir, `never-${taskId}`)], succeedWhen: { exitCode: 0 } }, everyMs: 10 * MIN, until: iso(24 * HOUR) });
console.log(`[demo] land demo (${state}, ${zh ? "zh" : "en"}) at http://127.0.0.1:${core.port}/app#onhand/full (data: ${dataDir})`);
// What happens while somebody looks, over the real home: a line on stdin with DEMO_PLAY=1, "done d0 d3", "ask d3", or a new
// question as JSON: { id, ask, go, title? (a new errand), floor? (one that can't be taken back), v? (another one of the same task) }.
if (process.env.DEMO_PLAY) void (async () => {
  for await (const line of console) {
    if (line.startsWith("{")) {
      const q = JSON.parse(line) as { id: string; ask: string; go: string; title?: string; floor?: boolean; v?: string };
      if (q.title) core.log.append({ stream: `task:${q.id}`, origin: "partner", kind: "task_open", body: { taskId: q.id, title: q.title, place: none, harness: "claude-code", model: "opus", brief: q.title } });
      core.log.append({ stream: `task:${q.id}`, origin: "task", kind: "report", body: { taskId: q.id, state: "needs_input", summary: q.ask, evidence: [], questions: [{ id: `q${q.v ?? 1}`, text: q.ask, blocking: true, default: q.go, reversible: !q.floor }] } });
      core.log.append({ stream: `task:${q.id}`, origin: "partner", kind: "decision", body: { decisionId: `q_${q.id}${q.v ?? ""}`, taskId: q.id, question: q.ask, goLabel: q.go, defaultOption: q.floor ? "hold" : "go", reversible: !q.floor } });
      core.tasks.setState(q.id, "needs_you", "hot");
      continue;
    }
    const [how, ...ids] = line.trim().split(" ");
    for (const id of ids) {
      const report = (r: Partial<Bodies["report"]> & Pick<Bodies["report"], "state" | "summary">) => core.log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, questions: [], evidence: [], ...r } });
      if (how === "ask") {
        const text = w("选中的颜色用蓝色还是绿色？", "Blue or green for the selection?");
        report({ state: "needs_input", summary: text, questions: [{ id: "q1", text, blocking: true, default: w("用蓝色", "Blue"), reversible: true }] });
        core.log.append({ stream: `task:${id}`, origin: "partner", kind: "decision", body: { decisionId: `q_${id}`, taskId: id, question: text, goLabel: w("用蓝色", "Blue"), defaultOption: "go", reversible: true } });
        core.tasks.setState(id, "needs_you", "hot");
      } else if (how === "done") {
        report({ state: "done", summary: w("做完了。", "Done.") });
        core.tasks.setState(id, "done", "parked");
      }
    }
  }
})();
process.on("SIGINT", async () => {
  await core.stop();
  process.exit(0);
});
