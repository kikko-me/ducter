// A real core with a scripted agent on its own clock, told what happens by one JSON line at a time and
// answering each with what it holds. For pieces_live_test.go: the Mac's own client, store and views on it.
import { startCore } from "../../../../../packages/core/src/core.ts";
import { FakeClock } from "../../../../../packages/core/src/clock.ts";

const MIN = 60_000;
const clock = new FakeClock(Date.now() - 24 * 60 * MIN);
const NAMES = ["笔记列表", "编辑器", "搜索", "标签页", "导入别的笔记", "打印", "历史版本", "附件预览"];
const AFTER: Record<string, string[]> = { 打印: ["编辑器"], 历史版本: ["编辑器", "搜索"] };
const port = Number(process.argv[2]);
let core: ReturnType<typeof startCore>;
let dead = false;
/** What the agent is on, and what the other one looks at: the script knows, whatever the core made of it. */
let cur = "";
/** What its last words said it is on: it named something else since, and nobody can tell. */
let says = "";
/** The same as of the last reading: the core knows no more than what it has read. */
let heardOn = "";
/** The one thing Ducter just called it on: it stands under Now before anybody says it is begun. */
let calledOn = "";
let eyed = "";
const sent: string[] = [];
const seen: unknown[] = [];

const read = async (f: { list: { name: string }[]; lines: { text: string }[] }) => {
  heardOn = says;
  calledOn = "";
  const out: Record<string, unknown>[] = [];
  if (!f.list.length) for (const name of NAMES) out.push({ name, done: `「${name}」跟旧版一样能用`, state: "open", see: [1], ...(AFTER[name] ? { after: AFTER[name] } : {}) });
  f.lines.forEach((l, i) => {
    const m = /(开始|做好|检查过|没做成|坏了|加上|正在看)「(.+?)」/.exec(l.text);
    if (!m) return;
    const n = f.list.findIndex((p) => p.name === m[2]) + 1;
    const state = { 开始: "doing", 做好: "made", 检查过: "checked", 没做成: "failed", 坏了: "failed", 加上: "open", 正在看: undefined }[m[1]!];
    const now = m[1] === "开始" || m[1] === "正在看";
    const had = out.find((x) => x.name === m[2]);
    if (had) Object.assign(had, { ...(state ? { state } : {}), now, see: [...(had.see as number[]), i + 1] });
    else out.push({ ...(n ? { n } : { name: m[2], done: `「${m[2]}」能用` }), ...(state ? { state } : {}), now, see: [i + 1] });
  });
  return { things: out } as never;
};

const log = (id: string, kind: string, body: object, origin = "task") => core.log.append({ stream: `task:${id}`, origin, kind, body: { taskId: id, ...body } } as never);
const say = (id: string, text: string) => log(id, "task_event", { role: "assistant", text });
const report = (id: string, state: string, summary: string) => log(id, "report", { state, summary, questions: [], evidence: [] });
const begin = (name: string) => {
  cur = says = name;
  core.tasks.setState("w", "working", "hot");
  say("w", `好，做「${name}」。`);
  report("w", "progress", `开始「${name}」`);
};

/** What the core holds of it now, worked out from its records and not from the frame. */
const truth = () => {
  const r = core.pieces!.of("w");
  const c = core.tasks.get("w")!;
  const shown = core.pieces!.isShown("w");
  const rest = core.pieceCheck!.state("w");
  const is = (name: string, state: string) => r.pieces.some((p) => p.name === name && p.state === state);
  return {
    shown,
    rest,
    attention: c.attention,
    things: r.pieces.filter((p) => p.state !== "gone").map((p) => ({ id: p.id, name: p.name, state: p.state, after: p.after.map((id) => r.pieces.find((x) => x.id === id)!).filter((x) => x.state !== "closed" && x.state !== "gone").map((x) => x.name), heard: p.heard ?? "", proof: p.proof?.kind ?? "" })),
    on: [...(c.attention === "working" && (is(heardOn, "doing") || (heardOn && heardOn === calledOn)) ? [heardOn] : []), ...(eyed && is(eyed, "made") ? [eyed] : [])],
    asks: core.tasks.pendingDecisions("w").map((d) => (d as { question: string }).question),
  };
};
const note = () => {
  const s = JSON.stringify(truth());
  if (s !== JSON.stringify(seen.at(-1))) seen.push(JSON.parse(s));
};
const boot = () => {
  core = startCore({
    dataDir: process.env.DUCTER_DATA_DIR!, port, batchMs: 1, push: false, clock, pieces: { ask: read }, nextAsk: async () => ({ steps: [{ who: "own", what: "接着做" }] }),
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" },
  } as never);
  core.settings.set({ language: "zh" } as never);
  core.setPartner({ onTrigger() {} } as never);
  core.setRunner({
    async send(id: string, text: string) {
      if (id !== "w") return { delivered: "queued" };
      if (dead) throw new Error("no session");
      sent.push(text);
      const on = NAMES.filter((n) => text.includes(`「${n}」`));
      heardOn = calledOn = on.length === 1 ? on[0]! : ""; // called for all that is left, nobody knows which it is on
      log("w", "task_event", { role: "user", from: "ducter", text }, "system");
      log("w", "task_event", { role: "system", from: "runner", raw: { read: [core.log.head()] } }, "system"); // as the runner notes that its session has them
      begin(NAMES.find((n) => text.includes(`「${n}」`) || text.includes(n)) ?? cur);
      return { delivered: "prompted" };
    },
    async openTask() { return {}; }, async interrupt() {}, async drop() {},
  } as never);
  core.log.subscribe(() => queueMicrotask(note));
};
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 1)); };
const advance = async (min: number) => { for (let i = 0; i < min; i++) { clock.advance(MIN); await flush(); note(); } };

const acts: Record<string, (a: { name?: string; min?: number; on?: boolean }) => unknown> = {
  begin: (a) => begin(a.name!),
  made: (a) => ((says = ""), (say("w", `「${a.name}」能用了，跟旧版一样。`), report("w", "progress", `做好「${a.name}」`))),
  failed: (a) => ((says = ""), report("w", "progress", `没做成「${a.name}」`)),
  add: (a) => ((says = ""), report("w", "progress", `加上「${a.name}」`)),
  looks: (a) => ((eyed = a.name ?? ""), core.tasks.setState("r", eyed ? "working" : "done", eyed ? "hot" : "warm"), eyed && report("r", "progress", `正在看「${eyed}」`)),
  checked: (a) => report("r", "done", `检查过「${a.name}」，没问题`),
  broken: (a) => report("r", "done", `坏了「${a.name}」，打开就退出`),
  rests: () => core.tasks.setState("w", "blocked", "warm"),
  dead: (a) => void (dead = !!a.on),
  advance: (a) => advance(a.min!),
  // The home goes away for a while: its clock goes on.
  down: async (a) => (await core.stop(), clock.advance((a.min ?? 0) * MIN)),
  up: async () => (boot(), await flush()),
  over: () => (report("w", "done", "都做完了。"), core.tasks.setState("w", "done", "warm")),
  truth: () => {},
};

boot();
log("w", "task_open", { title: "苔藓笔记换成原生界面", brief: "整个用原生界面重写一遍，旧版有的都要有。", place: { kind: "none", device: "local" }, harness: "claude-code", origin: "you" }, "partner");
log("r", "task_open", { title: "检查", brief: "检查", place: { kind: "none", device: "local" }, harness: "codex", origin: "you" }, "partner");
core!.tasks.setState("r", "done", "warm");
log("r", "bring", { bringId: "b1", by: { taskId: "w", title: "w" }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date(clock.now()).toISOString() });
core!.tasks.setState("w", "working", "hot");
await flush();
let gone = 0;
const answer = (down: boolean) => { if (!down) note(); console.log(`@${JSON.stringify({ port, token: core.token, now: clock.now(), truth: down ? seen.at(-1) : truth(), seen: seen.slice(gone), sent: sent.length })}`); gone = seen.length; };
answer(false);
for await (const line of console) {
  const a = JSON.parse(line) as { op: string; name?: string; min?: number; on?: boolean };
  await acts[a.op]!(a);
  await flush();
  answer(a.op === "down");
}
await core!.stop();
process.exit(0);
