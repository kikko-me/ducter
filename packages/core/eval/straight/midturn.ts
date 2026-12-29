// D-PENDING-ANSWER: what the person says while a real agent is deep in its work: how long until it says something
// they can read, and how many steps it takes first. The real core and runner, a made-up job of slow trials.
//   nice -n 15 bun packages/core/eval/straight/midturn.ts <claude-code|codex> <model> [en|zh] [steps|long|helper] [out.json]
// steps: many short steps. long: each step is one command of 100 s. helper: the trials are given to a helper of its own.
// PARTNER=haiku: the whole of Ducter, with a real partner and a real reader: who answers, and when, end to end.
// The agent runs with the person's own setup left out; the session folders it made are deleted at the end.
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { AsksBody, Bodies, LogEvent } from "@ducter/protocol";
import { startCore } from "../../src/core.ts";
import { DECIDE_TIMEOUT_MS, modelBackend } from "../../src/decide.ts";
import { createHarnessAsk } from "../../src/judge.ts";
import { createPartner } from "../../../partner/src/index.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../../../runner/src/index.ts";

const [harness = "claude-code", model = "haiku", lang = "en", shape = "steps", out] = process.argv.slice(2);
const SAY: { kind: string; en: string; zh: string }[] = [
  { kind: "question", en: "Which one is ahead so far, and by how much?", zh: "到现在哪一组最好？好多少？" },
  { kind: "instruction", en: "Put today's date at the top of notes.md.", zh: "notes.md 最上面加上今天的日期。" },
  { kind: "why", en: "Can you explain? I didn't quite follow what these numbers are for.", zh: "能展开说说吗？我没太看懂这些数是干什么用的。" },
  { kind: "both", en: "Is set 3 in there yet? And from now on write the numbers with two decimals.", zh: "第 3 组测过了吗？还有，后面的数都写两位小数。" },
];
const ADVICE = {
  en: "Two things about the sorter are worth settling before the numbers mean much: the sets differ in size, and the slowest time is measured with the first one still loading. I'd fix the second first.",
  zh: "这个分类器有两件事最好先定下来，不然数字说明不了什么：各组大小不一样，还有最慢时间是在第一组还在加载时量的。我建议先改第二个。",
};
const BRIEF = `trial.sh measures how often a made-up recipe sorter is right. There are 14 sets. For each set N from 1 to 14, one at a time and in the foreground, run \`sh trial.sh N\` (it takes a while), then think about why it differs from the one before and add one line on it to notes.md. Never run several in one command.${shape === "helper" ? " Give the trials to one subagent (your Agent tool, in the foreground): it runs all of them and hands you the numbers, you write the notes." : ""} When all 14 are done, report which is best and why. Don't commit.`;

const missing = async () => ({ code: 127, out: "", err: "", missing: true as const });
const dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-midturn-")));
const port = createOarHarnessPort({ dataDir: join(dir, "data") });
const whole = process.env.PARTNER;
const reads = modelBackend((_door, system) => createHarnessAsk({ harness: () => port, pick: () => ({ harness: "claude-code", model: whole }), dataDir: join(dir, "data"), cheap: true, dir: "work-read", timeoutMs: DECIDE_TIMEOUT_MS, system }));
const core = startCore({ dataDir: join(dir, "data"), port: 0, batchMs: 5, decide: { backend: () => (whole ? reads : { id: "model", read: async (q) => ({ pick: q.options[0]!.id }) }) },
  // Nothing of this computer's owner: no GitHub, no Mem, no accounts.
  deviceProbes: { cua: async () => ({ missing: "eval" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" as const },
  ooSource: { detect: () => ({ installed: false, account: false }), read: () => undefined },
  taskSources: { ghRun: missing, ghEnv: {}, home: join(dir, "no-home"), pollMs: 3_600_000, ask: async () => ({ text: "[]", tokens: 1 }) },
  workingMemory: { run: async () => ({ code: 0, out: JSON.stringify({ exists: false }), err: "" }) },
  memFiles: { run: async () => ({ missing: true as const }) },
} as Parameters<typeof startCore>[0]);
const woke: { seq: number; at: number }[] = [];
if (!whole) core.setPartner({ onTrigger: (e) => void woke.push({ seq: e.seq, at: Date.now() }) });
registerTaskTools(core);
const runner = createRunner(core, { harness: port, archiveSweepMs: 0, isolateUserConfig: true });
core.setRunner(runner);
const partner = whole ? createPartner(core, runner, { harness: "claude-code", model: whole, persistState: false, memory: undefined, bridge: null, onError: (e) => console.error("[partner]", (e as Error)?.message ?? e) } as never) : undefined;
if (partner) core.setPartner(partner);
const repo = join(dir, "repo");
Bun.spawnSync(["git", "init", "-q", "-b", "main", repo]);
writeFileSync(join(repo, "trial.sh"), `sleep ${shape === "long" ? 100 : 14}\ncase $1 in 1) s=71.2;; 2) s=74.8;; 3) s=69.5;; 4) s=80.1;; 5) s=78.3;; *) s=7$1.4;; esac\necho "set $1: right $s% of 200, slowest 1.$1 s"\n`);
writeFileSync(join(repo, "notes.md"), "# Recipe sorter\n");
Bun.spawnSync(["git", "-C", repo, "add", "."]);
Bun.spawnSync(["git", "-C", repo, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"]);
const rows: unknown[] = [];
const until = async (f: () => unknown, ms: number) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await Bun.sleep(200)) if (f()) return true;
  return false;
};
try {
  const card = await runner.openTask({ persona: "default", title: "Recipe sorter trials", brief: BRIEF, place: { kind: "repo", device: "local", repoPath: repo }, harness, model, language: lang } as never);
  await runner.whenStarted(card.taskId);
  const steps = (from = 0) => core.log.read({ stream: `task:${card.taskId}`, fromSeq: from, kinds: ["task_event"], limit: 5000 });
  const tool = (e: LogEvent) => !!(e.body as Bodies["task_event"]).tool;
  if (!(await until(() => steps().filter(tool).length >= (shape === "steps" ? 3 : 1), 150_000))) throw new Error("never got to work");
  if (shape !== "steps") await Bun.sleep(25_000); // well inside the long step
  for (const s of shape === "steps" ? SAY : SAY.slice(0, 1).concat(SAY[2]!)) {
    const working = core.tasks.get(card.taskId)?.residency === "hot";
    const t0 = Date.now();
    const text = lang === "zh" ? s.zh : s.en;
    // "Can you explain?" is about what Ducter itself has just said of this work, as it was on the real home.
    const advice = whole && s.kind === "why" ? core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: ADVICE[lang === "zh" ? "zh" : "en"], aboutTask: card.taskId } }) : undefined;
    const at = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...(advice ? { reply: { seq: advice.seq, from: "partner", kind: "message", quote: ADVICE[lang === "zh" ? "zh" : "en"], ts: advice.ts } } : {}) } });
    const said = () => core.log.read({ stream: "channel", fromSeq: at.seq + 1, kinds: ["ai_msg"], limit: 50 }).find((e) => (e.body as Bodies["ai_msg"]).replyTo === at.seq);
    await until(() => said() || woke.some((w) => w.seq === at.seq), 150_000);
    const lines = core.log.read({ stream: "channel", fromSeq: at.seq + 1, kinds: ["asks"], limit: 100 }).filter((e) => (e.body as AsksBody).msgSeq === at.seq);
    const sec = (e?: LogEvent) => (e ? Math.round((Date.parse(e.ts) - t0) / 100) / 10 : undefined);
    const read = lines.find((e) => (e.body as AsksBody).lines[0]?.straight === "read");
    const got = said();
    const before = read ? steps(read.seq).filter((e) => tool(e) && (!got || e.seq < got.seq)).map((e) => (e.body as Bodies["task_event"]).tool!.name) : [];
    // With the whole of Ducter: everything that came under it in the next minute too, and whose words they are.
    if (whole) await Bun.sleep(60_000);
    const all = core.log.read({ stream: "channel", fromSeq: at.seq + 1, kinds: ["ai_msg"], limit: 50 }).filter((e) => (e.body as Bodies["ai_msg"]).replyTo === at.seq).map((e) => `${sec(e)} s, ${(e.body as Bodies["ai_msg"]).by ? "task" : "Ducter"}: ${(e.body as Bodies["ai_msg"]).text}`);
    const row = { kind: s.kind, ...(whole ? { all } : {}), working, read: sec(read), answer: sec(got), stepsBefore: before.length, before, text: (got?.body as Bodies["ai_msg"] | undefined)?.text ?? (woke.some((w) => w.seq === at.seq) ? "(back to Ducter)" : "(nothing in 150 s)") };
    rows.push(row);
    console.log(JSON.stringify(row));
    await Bun.sleep(12_000);
  }
} finally {
  if (out) writeFileSync(out, JSON.stringify({ harness, model, lang, shape, rows }, null, 1));
  await partner?.close?.();
  await runner.dispose();
  await core.stop();
  // Only what this run made: Claude Code's folder by its path, Codex's sessions by the folder they name.
  const projects = join(homedir(), ".claude", "projects");
  const slug = dir.replace(/[^A-Za-z0-9]/g, "-");
  if (harness === "claude-code") for (const n of readdirSync(projects)) if (n.includes(slug)) rmSync(join(projects, n), { recursive: true, force: true });
  if (harness === "codex") {
    const day = new Date();
    const root = join(homedir(), ".codex", "sessions", String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0"));
    try {
      for (const n of readdirSync(root)) {
        const f = join(root, n);
        if (Date.now() - statSync(f).mtimeMs < 3_600_000 && readFileSync(f, "utf8").slice(0, 20_000).includes(dir)) rmSync(f);
      }
    } catch {
      /* none kept */
    }
  }
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
