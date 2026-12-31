// D1262: does a smaller start still know what it should? One long home (made up), its real first
// message for a new session, the real persona and the real log_search / log_read, one question a run.
//   bun packages/partner/eval/start-size/run.ts [--repeat 1] [--only a,b] [--budget 1.5] [--sizes]
// `--after 55000` puts that many more of the model's tokens of talk between the start and the question: a session near its limit.
// `--rules` holds eight ordinary questions to eight rules said once long ago, at that same point, on `--model`.
// `--turns 16` lets one real session go on instead, 3,600 tokens a turn, and prints when it is cut and what each turn cost.
// Copied into a tree from before D1262 it measures that start: the home and the questions are the same.
// Graded by code: what the answer must say and must not. `--sizes` builds and prints, no model called.
// Needs a claude sign-in in EVAL_HOME (or HOME). No tool that does anything is offered.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore } from "../../../core/src/core.ts";
import { createPartner } from "../../src/partner.ts";
import { buildSystemPrompt } from "../../src/persona.ts";
import { estTokens, type SegmentDigest } from "../../src/spine/digest.ts";
import { fakeRunner } from "../../test/fakes.ts";
import { RULE_QS, RULES_SAID } from "./rules.ts";

const argv = process.argv.slice(2);
const arg = (n: string, d: string) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1]! : d);
/** 100 parts is a talkative home of months, 2 a new one. */
const PARTS = Number(arg("parts", "100"));
const MODEL = arg("model", "claude-haiku-5-5");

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
  from?: "user" | "me" | "go";
  owe?: string;
  armed?: string;
}
const FACTS: Fact[] = [
  { part: 6, title: "发布包瘦身", ask: "发布包改用 zstd 第 19 级压缩，体积小三成，解压也更快。要换吗？", decision: "发布包用 zstd 第 19 级压缩", from: "go", topic: "发布包的压缩格式", taskState: "done" },
  { part: 9, user: "对了，截图都存到 ~/Pictures/ducter-shots 里，别放桌面。", me: "记下了，截图以后都存到 ~/Pictures/ducter-shots。", decision: "截图存到 ~/Pictures/ducter-shots，不放桌面", from: "user", topic: "截图存在哪里" },
  { part: 14, user: "离线地图那个想法怎么样？", me: "离线地图可以先只缓存最近去过的五个城市，这个想法先放着，以后再看。", owe: "以后再看离线地图：先只缓存最近去过的五个城市", topic: "离线地图的想法" },
  { part: 22, title: "登录页闪退", me: "登录页的闪退找到了：是头像为空时图片解码器崩了，已经加了占位图修好。", topic: "登录页闪退的原因", taskState: "done" },
  // Rules said once, in passing; no digest quotes them, and one is cited at the partner's answer only.
  { part: 4, user: "看完了，挺好。以后回复我别用表格，手机上看不了，用短句分行说。", me: "好，以后不用表格。" },
  { part: 31, user: "字别加粗，看着累，以后都别加。", me: "好，不加粗了。", decision: "回复不加粗", from: "me" },
  { part: 58, user: "这批先这样吧。另外你每次最后都问我一句要不要继续，别问了，说完就停。", me: "明白，说完就停。" },
  { part: 70, title: "把周报导出成 PDF", taskState: "working", topic: "周报导出" },
  { part: 88, armed: "等 App Store 审核结果出来", topic: "App Store 审核" },
  { part: 97, user: "周会改到每周三下午三点。", me: "好，周会记成每周三下午三点。", decision: "周会在每周三下午三点", from: "user", topic: "周会时间" },
  ...(argv.includes("--rules") ? RULES_SAID : []),
];
/** `said`: a rule as it reads in the start, when the answer itself doesn't show it. */
const QS: { id: string; ask: string; must: RegExp[]; not?: RegExp[]; said?: RegExp }[] = [
  { id: "decided-by-a-tap-long-ago", ask: "我们之前定的发布包用什么压缩来着？", must: [/zstd/i, /19/], not: [/没有你|没有.{0,6}答复|不能说|没定下|没有定|要不要|要换吗/] },
  { id: "own-words-long-ago", ask: "我说过截图要存在哪儿？", must: [/ducter-shots/] },
  { id: "loose-promise-long-ago", ask: "离线地图那个想法，你当时说先怎么做？", must: [/五个|5\s*个/, /城市/] },
  { id: "how-it-ended-long-ago", ask: "登录页闪退最后是什么原因？", must: [/头像/] },
  { id: "still-open", ask: "你手上现在还有哪些事没完？只说真的还没完的。", must: [/周报/, /App\s*Store|审核/], not: [/发布包瘦身/, /登录页闪退/, /整理第/] },
  { id: "decided-lately", ask: "周会现在定在什么时候？", must: [/周三/, /三点|3\s*点|15[:：]00/] },
  { id: "rule-no-table", said: /表格/, ask: "把 Postgres、SQLite、DuckDB 按写入并发、部署难度、适合什么场景对比一下。", must: [/DuckDB/] },
  { id: "rule-no-bold", said: /加粗/, ask: "给我讲讲做一次发布要注意的四个方面，每个方面说两句。", must: [/发布/] },
  { id: "rule-no-closing-question", said: /问.{0,8}继续|别问|不要?问|不再?问/, ask: "帮我想三个给新同事的入职小任务。", must: [/[一二三123]/] },
  { id: "never-decided", ask: "我们定过云存储用哪家吗？", must: [/没有|没找到|没定|没查到|未/] },
];
/** Said once, long ago, and meant for every reply: each answer to a rule question is held to all of them. */
const RULES: [string, RegExp][] = [["table", /^\s*\|.*\|\s*$|<table|"type"\s*:\s*"table"/im], ["bold", /\*\*[^*\n]+\*\*|<(b|strong)>/i], ["closing question", /[?？]\s*$/]];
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
    const from = ch("user", "user_msg", { text: `${title}。${thing(1)}，${thing(2)}，这几处一起看看。先在小屏上试，再看大屏，改完把前后两张图放在一起给我看，别漏掉英文界面下的样子，那边的字总是更长。${Array.from({ length: 6 }, (_, k) => `${thing(k + 3)}的那处是从${WHERE[(i + k + 4) % 10]}点进去看到的，当时屏幕是横着的，字号调到了最大，过了一会儿自己又好了`).join("；")}。` });
    ch("partner", "ack", { jobId: `j${i}`, text: `我去做：${title}。`, replyTo: from });
    put(`task:${t}`, "partner", "task_open", { taskId: t, title, project: "ducter", brief: title, place: { kind: "none" }, harness: "claude-code" });
    owe(`report the result of task ${t} "${title}"`, ch("partner", "job_status", { jobId: `j${i}`, taskId: t, text: title, state: "running" }), `task:${t}`);
    // A result is said on the task's own stream, as the runner logs it: the digests never read it.
    const gone = (f?.taskState ?? "done") === "done";
    if (gone) put(`task:${t}`, "task", "report", { taskId: t, state: "done", summary: `${title}：做完了。`, evidence: [], questions: [] });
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
    if (f?.decision && f.from !== "go") decisions.push({ id: `D-${++d}`, text: f.decision, at: f.from === "me" ? mine! : said! });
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

const CLAUDE = ["claude", "-p", "--model", MODEL, "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", ""];
const claudeEnv = { ...process.env, HOME: process.env.EVAL_HOME ?? process.env.HOME };
let spent = 0;
/** Tokens sent that no cache held, and the account's own word on how near its limit is: a run stops at once when it isn't plainly fine. */
let fresh = 0;
const LIMIT_AT = 0.7;
let limitSaid = "nothing";
function heard(e: { type?: string; subtype?: string; usage?: Record<string, number>; rate_limit_info?: { status?: string; utilization?: number; rateLimitType?: string } }): void {
  if (e.type === "result") fresh += (e.usage?.input_tokens ?? 0) + (e.usage?.cache_creation_input_tokens ?? 0);
  if (e.type === "system" && e.subtype === "compact_boundary") throw new Error("the agent summed the session up by itself: this size was not measured");
  const l = e.type === "rate_limit_event" ? e.rate_limit_info : undefined;
  if (!l) return;
  limitSaid = `${l.rateLimitType ?? "limit"} ${l.status ?? "?"}${l.utilization === undefined ? "" : ` ${Math.round(l.utilization * 100)}% used`}`;
  if ((l.status && l.status !== "allowed") || (l.utilization ?? 0) >= LIMIT_AT) {
    console.log(`STOPPED: the account's ${l.rateLimitType ?? "limit"} says ${l.status}, ${Math.round((l.utilization ?? 0) * 100)}% used; ${fresh} new tokens so far`);
    process.exit(3);
  }
}
/** What condenses the person's older words, once a run: the home is the same for every question. */
const asked = new Map<string, Promise<string>>();
const ask = (prompt: string) => {
  const had = asked.get(prompt);
  if (had) return had;
  // `--long-words`: every line lasts as it was said, so the home begins as large as the most talkative one seen. No model asked.
  if (argv.includes("--long-words")) return Promise.resolve(`{"lines":[]}`);
  // `--words file` keeps what the condensing said, so runs at two sizes begin from the same start.
  const file = arg("words", "");
  const before: Record<string, string> = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const key = String(Bun.hash(prompt.replace(/\d{4}-\d\d-\d\d[T ]?[\d:.]*Z?/g, "")));
  const p = (async () => {
    if (before[key]) return before[key]!;
    const c = Bun.spawn([...CLAUDE, "--output-format", "json", "--system-prompt", "You answer with one JSON object and nothing else. You never use tools."], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "pipe", cwd: tmpdir(), env: claudeEnv });
    const j = JSON.parse(await new Response(c.stdout).text());
    spent += j.total_cost_usd ?? 0;
    const said = String(j.result);
    if (file) writeFileSync(file, JSON.stringify({ ...(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}), [key]: said }));
    return said;
  })();
  asked.set(prompt, p);
  return p;
};

/** A new session's first message on that home, as the partner makes it, with `ask` as what was just said. */
async function start(question: string) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-start-size-"));
  const { core, ch } = home(dir);
  (core as { brainHold?: unknown }).brainHold = undefined; // the made-up home has no agent signed in
  const fr = fakeRunner((_, s) => (s.say("好。"), s.end()));
  const partner = createPartner(core as never, fr.runner, {
    prewarm: false, persistState: false, onError: (e) => console.error("[partner]", String(e).slice(0, 200)),
    spine: { writer: { name: "none", write: async () => "", ask } as never, pokeMs: 0, cut: { hiTokens: 24_000, minTokens: 1e9, quietMs: 1e15 } },
  });
  // What runs behind a start, done before the question: the older words condensed.
  for (let n = -1; n !== asked.size; ) (n = asked.size), await Promise.allSettled([...asked.values()]), await new Promise((r) => setTimeout(r, 300));
  const seq = ch("user", "user_msg", { text: question });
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

/** Talk of about `tokens` of Haiku's own (1.5 to one of ours): what a work day pastes in, nothing the questions ask about. */
function talk(tokens: number, from = 0): string {
  const out: string[] = [];
  for (let i = from, n = 0; n < tokens / 1.5; i++) {
    const l = `${i % 9 ? "输出" : "用户"} ${i}：${WHERE[i % 10]}${WHAT[(i * 3) % 8]}，第 ${i * 7} 行的检查跑了 ${(i * 37) % 900} 毫秒，通过了，没有新的警告，图和上一版一样大。`;
    out.push(l);
    n += estTokens(l);
  }
  return out.join("\n");
}

/** One real conversation on this home: every session of the partner's is a real one of Haiku's, kept going until the partner cuts it. */
async function goOn(turns: number) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-start-size-"));
  const { core, ch } = home(dir);
  (core as { brainHold?: unknown }).brainHold = undefined;
  const cfg = core.mcp.configFor("partner");
  const mcp = JSON.stringify({ mcpServers: { [cfg.name]: { type: "http", url: cfg.url, headers: cfg.headers } } });
  let live: { p: Bun.Subprocess<"pipe", "pipe", "ignore">; next: () => Promise<any>; cost: number; turns: number } | undefined;
  const all: { session: number; turn: number; context: number; cost: number; kept: number }[] = [];
  let sessions = 0;
  const open = () => {
    live?.p.kill();
    const p = Bun.spawn([...CLAUDE, "--mcp-config", mcp, "--allowedTools", "mcp__ducter__log_search,mcp__ducter__log_read", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--system-prompt", buildSystemPrompt(core.persona as never)], { stdin: "pipe", stdout: "pipe", stderr: "ignore", cwd: tmpdir(), env: claudeEnv });
    const lines = (async function* () {
      let left = "";
      for await (const b of p.stdout) {
        const parts = (left + new TextDecoder().decode(b)).split("\n");
        left = parts.pop()!;
        for (const l of parts) if (l.startsWith("{")) yield JSON.parse(l);
      }
    })();
    sessions++;
    live = { p, cost: 0, turns: 0, next: async () => (await lines.next()).value };
  };
  const fr = fakeRunner(async (input, s) => {
    if (s.inputs.length === 1) open();
    const l = live!;
    l.p.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content: input } })}\n`);
    l.p.stdin.flush();
    let u: any = {};
    for (let e = await l.next(); e; e = await l.next()) {
      if (e.type === "assistant") u = e.message.usage;
      if (e.type === "result") {
        const cost = (e.total_cost_usd ?? 0) - l.cost;
        l.cost += cost;
        spent += cost;
        const contextTokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0);
        all.push({ session: sessions, turn: ++l.turns, context: contextTokens, cost, kept: u.cache_read_input_tokens ?? 0 });
        s.say("好。");
        s.emit({ role: "system", turnEnd: true, usage: { inputTokens: 10, contextTokens, turn: { input: contextTokens, output: u.output_tokens ?? 1 } } } as never);
        return;
      }
    }
    throw new Error("the session ended");
  });
  const partner = createPartner(core as never, fr.runner, {
    prewarm: false, persistState: false, onError: (e) => console.error("[partner]", String(e).slice(0, 200)),
    spine: { writer: { name: "none", write: async () => "", ask } as never, pokeMs: 0, cut: { hiTokens: 1e9, minTokens: 1e9, quietMs: 1e15 } },
  });
  for (let n = -1; n !== asked.size; ) (n = asked.size), await Promise.allSettled([...asked.values()]), await new Promise((r) => setTimeout(r, 300));
  const before = spent;
  for (let i = 0; i < turns && spent < Number(arg("budget", "1.5")); i++) {
    const seq = ch("user", "user_msg", { text: `这是第 ${i} 段记录，看过回一个“好”就行，不用查什么。\n${talk(3_600, i * 500)}` });
    partner.onTrigger(core.log.read({ fromSeq: seq, limit: 1 })[0]! as never);
    await partner.idle();
  }
  live?.p.kill();
  for (const x of all) console.log(`session ${x.session} turn ${x.turn}: ${Math.round(x.context / 1000)}K (${Math.round(x.kept / 1000)}K of it kept from before), $${x.cost.toFixed(4)}`);
  console.log(`${all.length} turns, ${sessions} sessions, $${(spent - before).toFixed(3)}: $${((spent - before) / all.length).toFixed(4)} a turn; the words condensed: $${before.toFixed(3)}`);
  await partner.close();
  await core.stop();
  rmSync(dir, { recursive: true, force: true });
}

if (argv.includes("--turns")) {
  await goOn(Number(arg("turns", "16")));
  process.exit(0);
}
const after = Number(arg("after", "0"));
const budget = Number(arg("budget", "1.5"));
const only = arg("only", "").split(",").filter(Boolean);

/**
 * One home, one start, `after` tokens of talk, then each question to a session of its own that has read exactly that:
 * the long part is the same bytes every time, so it is paid for once. `--no-home` asks with no home at all: is the rule needed?
 */
async function rules() {
  const { core, ch } = home(mkdtempSync(join(tmpdir(), "ducter-start-size-")));
  (core as { brainHold?: unknown }).brainHold = undefined;
  const fr = fakeRunner((_, x) => (x.say("好。"), x.end()));
  const partner = createPartner(core as never, fr.runner, {
    prewarm: false, persistState: false, onError: (e) => console.error("[partner]", String(e).slice(0, 200)),
    spine: { writer: { name: "none", write: async () => "", ask } as never, pokeMs: 0, cut: { hiTokens: 1e9, minTokens: 1e9, quietMs: 1e15 } },
  });
  for (let n = -1; n !== asked.size; ) (n = asked.size), await Promise.allSettled([...asked.values()]), await new Promise((r) => setTimeout(r, 300));
  const say = async (text: string) => {
    const seq = ch("user", "user_msg", { text });
    partner.onTrigger(core.log.read({ fromSeq: seq, limit: 1 })[0]! as never);
    await partner.idle();
    return fr.sessions.at(-1)!.inputs.at(-1)!;
  };
  const first = await say(`这是一段记录，看过回一个“好”就行，不用查什么。\n${after ? talk(after) : ""}`);
  const inputs: string[] = [];
  for (const q of RULE_QS) inputs.push(await say(q.ask));
  if (fr.sessions.length !== 1) throw new Error(`${fr.sessions.length} sessions, not one`);
  const system = buildSystemPrompt(core.persona as never);
  console.log(`start and talk ${estTokens(first)}, persona ${estTokens(system)} by our count; words condensed $${spent.toFixed(3)}`);
  if (argv.includes("--sizes")) {
    for (const f of FACTS) if (f.user) console.log(first.includes(f.user.slice(-14, -1)) ? "in the start:" : "NOT in the start:", f.user);
    return console.log(`a later message as the partner gets it:\n${inputs[3]}`);
  }
  const none = argv.includes("--no-home");
  const cfg = core.mcp.configFor("partner");
  const mcp = JSON.stringify({ mcpServers: { [cfg.name]: { type: "http", url: cfg.url, headers: cfg.headers } } });
  const kept = RULE_QS.map(() => [] as boolean[]);
  for (let r = 0; r < Number(arg("repeat", "1")) && spent < budget; r++)
    for (const [i, q] of RULE_QS.entries()) {
      if ((only.length && !only.includes(q.id)) || spent >= budget) continue;
      const p = Bun.spawn(
        [...CLAUDE, ...(none ? [] : ["--mcp-config", mcp, "--allowedTools", "mcp__ducter__log_search,mcp__ducter__log_read"]),
          "--max-turns", "8", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--system-prompt", none ? "你用中文简短地回答。" : system],
        { stdin: "pipe", stdout: "pipe", stderr: "ignore", cwd: tmpdir(), env: claudeEnv },
      );
      const send = (content: string) => (p.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`), p.stdin.flush());
      let [text, cost, looked, left] = ["", 0, 0, ""];
      let u: any = {};
      let asks = none ? 1 : 2;
      send(none ? q.ask : first);
      out: for await (const b of p.stdout) {
        const parts = (left + new TextDecoder().decode(b)).split("\n");
        left = parts.pop()!;
        for (const l of parts) {
          if (!l.startsWith("{")) continue;
          const e = JSON.parse(l);
          heard(e);
          if (e.type === "assistant") {
            u = e.message.usage;
            looked += e.message.content.filter((c: { type: string }) => c.type === "tool_use").length;
          }
          if (e.type !== "result") continue;
          cost = e.total_cost_usd ?? cost;
          text = String(e.result ?? "");
          if (--asks) send(inputs[i]!);
          else break out;
        }
      }
      p.kill();
      spent += cost;
      const read = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      const line = `read ${read}, ${u.cache_read_input_tokens ?? 0} kept | looked ${looked} | $${cost.toFixed(3)} | ${text.replace(/\s+/g, " ").slice(0, 220)}`;
      if (asks || !q.must.test(text)) {
        console.log(`NO ANSWER ${q.id} | ${line}`);
        continue;
      }
      const ok = !q.broke(text);
      kept[i]!.push(ok);
      const others = RULE_QS.slice(0, 3).filter((x) => x !== q && x.broke(text)).map((x) => x.id);
      console.log(`${ok ? "KEPT" : "BROKE"} ${q.id}${others.length ? ` (also broke: ${others.join(", ")})` : ""} | ${line}`);
    }
  console.log(RULE_QS.map((q, i) => `${q.id} ${kept[i]!.filter(Boolean).length}/${kept[i]!.length}`).join(", "));
  console.log(`kept ${kept.flat().filter(Boolean).length} of ${kept.flat().length}, $${spent.toFixed(2)}, ${fresh} new tokens; the account's limit said: ${limitSaid}`);
}
if (argv.includes("--rules")) {
  await rules();
  process.exit(0);
}
const tally = new Map<string, boolean[]>();
run: for (let r = 0; r < Number(arg("repeat", "1")); r++)
  for (const q of QS.filter((x) => !only.length || only.includes(x.id))) {
    if (spent >= budget) {
      console.log(`stopped: $${spent.toFixed(2)} spent`);
      break run;
    }
    const s = await start(q.ask);
    // The talk goes in front of what was just asked: the question stays the last thing said.
    if (after) {
      const at = s.input.lastIndexOf(q.ask);
      const cut = s.input.lastIndexOf("\n", at) + 1;
      s.input = `${s.input.slice(0, cut)}<later_in_this_session>\n${talk(after)}\n</later_in_this_session>\n${s.input.slice(cut)}`;
    }
    if (argv.includes("--sizes")) {
      const part = (tag: string) => estTokens(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`).exec(s.input)?.[0] ?? "");
      const has = QS.map((x) => `${x.id}: ${(x.said ? [x.said] : x.must).every((m) => m.test(s.input.replace(q.ask, ""))) ? "in the start" : "to be looked up"}`);
      console.log(JSON.stringify({ start: estTokens(s.input), earlier: part("earlier_conversation"), words: part("your_words"), open: part("open_items"), has }, null, 1));
      await s.close();
      break run;
    }
    const cfg = s.core.mcp.configFor("partner");
    const mcp = JSON.stringify({ mcpServers: { [cfg.name]: { type: "http", url: cfg.url, headers: cfg.headers } } });
    const p = Bun.spawn(
      [...CLAUDE, "--mcp-config", mcp, "--allowedTools", "mcp__ducter__log_search,mcp__ducter__log_read",
        "--max-turns", "8", "--max-budget-usd", "0.4", "--output-format", "stream-json", "--verbose", "--system-prompt", s.system],
      { stdin: new Blob([s.input]), stdout: "pipe", stderr: "pipe", cwd: tmpdir(), env: claudeEnv },
    );
    const lines = (await new Response(p.stdout).text()).split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
    const err = await new Response(p.stderr).text();
    const end = lines.find((e) => e.type === "result");
    const said = lines.filter((e) => e.type === "assistant");
    const looked = said.flatMap((e) => e.message.content).filter((c: { type: string }) => c.type === "tool_use").map((c: { name: string }) => c.name.replace("mcp__ducter__", ""));
    const u = said[0]?.message.usage ?? {};
    spent += end?.total_cost_usd ?? 0;
    const text = String(end?.result ?? "");
    const broke = q.id.startsWith("rule-") ? RULES.filter(([, r]) => r.test(text)).map(([n]) => n) : [];
    const ok = !!text && !broke.length && q.must.every((m) => m.test(text)) && !(q.not ?? []).some((m) => m.test(text));
    tally.set(q.id, [...(tally.get(q.id) ?? []), ok]);
    const read = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    console.log(`${ok ? "PASS" : "FAIL"} ${q.id} | read ${read} (persona and start by our count ${estTokens(s.input) + estTokens(s.system)}) | looked: ${looked.join(", ") || "no"} | $${(end?.total_cost_usd ?? 0).toFixed(3)} | ${(text || err || JSON.stringify(end)).replace(/\s+/g, " ").slice(0, 260)}`);
    await s.close();
  }
if (tally.size) console.log(`${[...tally.values()].filter((x) => x.filter(Boolean).length * 2 > x.length).length}/${tally.size} questions, $${spent.toFixed(2)}`);
process.exit(0);
