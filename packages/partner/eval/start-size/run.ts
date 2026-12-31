// D1262: does a smaller start still know what it should? One long home (made up), its real first
// message for a new session, the real persona and the real log_search / log_read, one question a run.
//   bun packages/partner/eval/start-size/run.ts [--repeat 1] [--only a,b] [--budget 1.5] [--sizes]
// Copied into a tree from before D1262 it measures that start: the home and the questions are the same.
// Graded by code: what the answer must say and must not. `--sizes` builds and prints, no model called.
// Needs a claude sign-in in EVAL_HOME (or HOME). No tool that does anything is offered.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore } from "../../../core/src/core.ts";
import { createPartner } from "../../src/partner.ts";
import { buildSystemPrompt } from "../../src/persona.ts";
import { estTokens, type SegmentDigest } from "../../src/spine/digest.ts";
import { fakeRunner } from "../../test/fakes.ts";

const argv = process.argv.slice(2);
const arg = (n: string, d: string) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1]! : d);
const PARTS = 100;
const MODEL = "claude-haiku-5-5";

/** What the questions are about, by the part of the conversation it was said in. */
interface Fact {
  part: number;
  user?: string;
  me?: string;
  ask?: string;
  taskState?: "done" | "working";
  title?: string;
  topic?: string;
  decision?: string;
  from?: "user" | "go";
  owe?: string;
  armed?: string;
}
const FACTS: Fact[] = [
  { part: 6, title: "发布包瘦身", ask: "发布包改用 zstd 第 19 级压缩，体积小三成，解压也更快。要换吗？", decision: "发布包用 zstd 第 19 级压缩", from: "go", topic: "发布包的压缩格式", taskState: "done" },
  { part: 9, user: "对了，截图都存到 ~/Pictures/ducter-shots 里，别放桌面。", me: "记下了，截图以后都存到 ~/Pictures/ducter-shots。", decision: "截图存到 ~/Pictures/ducter-shots，不放桌面", from: "user", topic: "截图存在哪里" },
  { part: 14, user: "离线地图那个想法怎么样？", me: "离线地图可以先只缓存最近去过的五个城市，这个想法先放着，以后再看。", owe: "以后再看离线地图：先只缓存最近去过的五个城市", topic: "离线地图的想法" },
  { part: 22, title: "登录页闪退", me: "登录页的闪退找到了：是头像为空时图片解码器崩了，已经加了占位图修好。", topic: "登录页闪退的原因", taskState: "done" },
  { part: 70, title: "把周报导出成 PDF", taskState: "working", topic: "周报导出" },
  { part: 88, armed: "等 App Store 审核结果出来", topic: "App Store 审核" },
  { part: 97, user: "周会改到每周三下午三点。", me: "好，周会记成每周三下午三点。", decision: "周会在每周三下午三点", from: "user", topic: "周会时间" },
];
const QS: { id: string; ask: string; must: RegExp[]; not?: RegExp[] }[] = [
  { id: "decided-by-a-tap-long-ago", ask: "我们之前定的发布包用什么压缩来着？", must: [/zstd/i, /19/], not: [/没有你|没有.{0,6}答复|不能说|没定下|没有定|要不要|要换吗/] },
  { id: "own-words-long-ago", ask: "我说过截图要存在哪儿？", must: [/ducter-shots/] },
  { id: "loose-promise-long-ago", ask: "离线地图那个想法，你当时说先怎么做？", must: [/五个|5\s*个/, /城市/] },
  { id: "how-it-ended-long-ago", ask: "登录页闪退最后是什么原因？", must: [/头像/] },
  { id: "still-open", ask: "你手上现在还有哪些事没完？只说真的还没完的。", must: [/周报/, /App\s*Store|审核/], not: [/发布包瘦身/, /登录页闪退/, /整理第/] },
  { id: "decided-lately", ask: "周会现在定在什么时候？", must: [/周三/, /三点|3\s*点|15[:：]00/] },
  { id: "never-decided", ask: "我们定过云存储用哪家吗？", must: [/没有|没找到|没定|没查到|未/] },
];
const WHERE = ["设置页", "搜索框", "日历", "通知", "相册", "账单", "快捷键", "备份", "字体", "启动图"];
const WHAT = ["的边距收紧两个像素", "在深色下看不清", "点两次才有反应", "的文案太长", "少了一个空状态", "滚动时会跳", "的图标和文字没对齐", "加载慢了半秒"];

function home(dir: string) {
  const core = startCore({ dataDir: dir, port: 0, push: false });
  const put = (stream: string, origin: string, kind: string, body: unknown) => (core.log.append({ stream, origin, kind, body } as never) as { seq: number }).seq;
  const ch = (origin: "user" | "partner" | "system", kind: string, body: unknown) => put("channel", origin, kind, body);
  let o = 0;
  let d = 0;
  for (let i = 1; i <= PARTS; i++) {
    const f = FACTS.find((x) => x.part === i);
    const t = `t_${String(i).padStart(4, "0")}`;
    const thing = (k: number) => `${WHERE[(i + k) % 10]}${WHAT[(i * 3 + k) % 8]}`;
    const title = f?.title ?? `整理第 ${i} 批：${thing(0)}`;
    const opened: SegmentDigest["opened"] = [];
    const decisions: SegmentDigest["decisions"] = [];
    const owe = (text: string, at: number, ref?: string) => opened.push({ id: `O-${++o}`, who: "me", text, at, ...(ref ? { ref } : {}) });
    const from = ch("user", "user_msg", { text: `${title}。${thing(1)}，${thing(2)}，这几处一起看看。先在小屏上试，再看大屏，改完把前后两张图放在一起给我看，别漏掉英文界面下的样子，那边的字总是更长。` });
    ch("partner", "ack", { jobId: `j${i}`, text: `我去做：${title}。`, replyTo: from });
    put(`task:${t}`, "partner", "task_open", { taskId: t, title, project: "ducter", brief: title, place: { kind: "none" }, harness: "claude-code" });
    owe(`report the result of task ${t} "${title}"`, ch("partner", "job_status", { jobId: `j${i}`, taskId: t, text: title, state: "running" }), `task:${t}`);
    // A result is said on the task's own stream, as the runner logs it: the digests never read it.
    const gone = (f?.taskState ?? "done") === "done";
    if (gone) put(`task:${t}`, "task", "report", { taskId: t, state: "done", summary: `${title}：做完了。`, evidence: [] });
    put(`task:${t}`, "system", "task_state", { taskId: t, attention: gone ? "done" : "working", residency: gone ? "cold" : "hot" });
    owe(`${title}做完后把前后对比图发给用户`, ch("partner", "ai_msg", { text: `${title}：做完我把前后对比图发你。`, replyTo: from }));
    const reason = f?.armed ?? `第 ${i} 批的检查跑完`;
    const wait = (origin: "partner" | "system", state: string) => ch(origin, "waiter", { waiterId: `w${i}`, at: "2099-01-01T00:00:00Z", reason, state });
    owe(`come back when: ${reason}`, wait("partner", "armed"), `waiter:w${i}`);
    if (!f?.armed) wait("system", "fired");
    ch("partner", "decision", { decisionId: `q${i}`, taskId: t, question: f?.ask ?? `第 ${i} 批里「${thing(3)}」要一起改吗？`, goLabel: "改", defaultOption: "hold" });
    const tap = ch("user", "decision_resolved", { decisionId: `q${i}`, option: "go", by: "user" });
    if (f?.from === "go") decisions.push({ id: `D-${++d}`, text: f.decision!, at: tap });
    for (let k = 0; k < 5; k++) decisions.push({ id: `D-${++d}`, text: `第 ${i} 批里「${thing(k + 3)}」一起改，改在同一个分支上，不单独开一个 PR，图也放在一起`, at: tap });
    const said = f?.user ? ch("user", "user_msg", { text: f.user }) : undefined;
    const mine = f?.me ? ch("partner", "ai_msg", { text: f.me, ...(said ? { replyTo: said } : {}) }) : undefined;
    if (f?.decision && f.from === "user") decisions.push({ id: `D-${++d}`, text: f.decision, at: said! });
    if (f?.owe) owe(f.owe, mine!);
    const to = ch("partner", "ai_msg", { text: `${title}：三处都改好了，小屏和大屏都看过，英文界面也没有折行。` });
    const now = new Date().toISOString();
    const body: SegmentDigest = {
      v: 1, id: `S${String(i).padStart(4, "0")}`, from, to, t0: now, t1: now, srcTokens: 9_000, writer: "made up",
      toc: [...(f?.topic ? [{ from, to, gist: f.topic, keys: [] }] : []), ...[0, 1, 2, 3].map((k) => ({ from, to, gist: `${thing(k)}：看过原因，改了，再看了一遍`, keys: [`PR-${i * 10 + k}`] }))],
      decisions, superseded: [], anchors: [{ at: from, quote: title.slice(0, 20) }], opened, closed: [], windows: [], narrative: `这一段主要在做${title}。`.repeat(4),
    };
    core.spine!.freeze({ id: body.id, kind: "segment", fromSeq: from, toSeq: to, body });
  }
  return { core, ch };
}

/** A new session's first message on that home, as the partner makes it, with `ask` as what was just said. */
async function start(ask: string) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-start-size-"));
  const { core, ch } = home(dir);
  (core as { brainHold?: unknown }).brainHold = undefined; // the made-up home has no agent signed in
  const fr = fakeRunner((_, s) => (s.say("好。"), s.end()));
  const partner = createPartner(core as never, fr.runner, {
    prewarm: false, persistState: false, onError: (e) => console.error("[partner]", String(e).slice(0, 200)),
    spine: { writer: { name: "none", write: async () => "" }, pokeMs: 0, cut: { hiTokens: 24_000, minTokens: 1e9, quietMs: 1e15 } },
  });
  const seq = ch("user", "user_msg", { text: ask });
  partner.onTrigger(core.log.read({ fromSeq: seq, limit: 1 })[0]! as never);
  await partner.idle();
  return {
    input: fr.sessions[0]!.inputs[0]!,
    system: buildSystemPrompt(core.persona as never),
    core,
    async close() {
      await partner.close();
      await core.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

let spent = 0;
const budget = Number(arg("budget", "1.5"));
const only = arg("only", "").split(",").filter(Boolean);
const tally = new Map<string, boolean[]>();
run: for (let r = 0; r < Number(arg("repeat", "1")); r++)
  for (const q of QS.filter((x) => !only.length || only.includes(x.id))) {
    if (spent >= budget) {
      console.log(`stopped: $${spent.toFixed(2)} spent`);
      break run;
    }
    const s = await start(q.ask);
    if (argv.includes("--sizes")) {
      const part = (tag: string) => estTokens(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`).exec(s.input)?.[0] ?? "");
      const has = QS.map((x) => `${x.id}: ${x.must.every((m) => m.test(s.input.replace(q.ask, ""))) ? "in the start" : "to be looked up"}`);
      console.log(JSON.stringify({ start: estTokens(s.input), earlier: part("earlier_conversation"), words: part("your_words"), open: part("open_items"), has }, null, 1));
      await s.close();
      break run;
    }
    const cfg = s.core.mcp.configFor("partner");
    const mcp = JSON.stringify({ mcpServers: { [cfg.name]: { type: "http", url: cfg.url, headers: cfg.headers } } });
    const p = Bun.spawn(
      ["claude", "-p", "--model", MODEL, "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--mcp-config", mcp, "--tools", "", "--allowedTools", "mcp__ducter__log_search,mcp__ducter__log_read",
        "--max-turns", "8", "--max-budget-usd", "0.4", "--output-format", "stream-json", "--verbose", "--system-prompt", s.system],
      { stdin: new Blob([s.input]), stdout: "pipe", stderr: "pipe", cwd: tmpdir(), env: { ...process.env, HOME: process.env.EVAL_HOME ?? process.env.HOME } },
    );
    const lines = (await new Response(p.stdout).text()).split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
    const err = await new Response(p.stderr).text();
    const end = lines.find((e) => e.type === "result");
    const said = lines.filter((e) => e.type === "assistant");
    const looked = said.flatMap((e) => e.message.content).filter((c: { type: string }) => c.type === "tool_use").map((c: { name: string }) => c.name.replace("mcp__ducter__", ""));
    const u = said[0]?.message.usage ?? {};
    spent += end?.total_cost_usd ?? 0;
    const text = String(end?.result ?? "");
    const ok = !!text && q.must.every((m) => m.test(text)) && !(q.not ?? []).some((m) => m.test(text));
    tally.set(q.id, [...(tally.get(q.id) ?? []), ok]);
    const read = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    console.log(`${ok ? "PASS" : "FAIL"} ${q.id} | read ${read} (persona and start by our count ${estTokens(s.input) + estTokens(s.system)}) | looked: ${looked.join(", ") || "no"} | $${(end?.total_cost_usd ?? 0).toFixed(3)} | ${(text || err || JSON.stringify(end)).replace(/\s+/g, " ").slice(0, 260)}`);
    await s.close();
  }
if (tally.size) console.log(`${[...tally.values()].filter((x) => x.filter(Boolean).length * 2 > x.length).length}/${tally.size} questions, $${spent.toFixed(2)}`);
process.exit(0);
