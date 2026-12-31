// Partner behavior eval. `bun run eval:partner [--harness claude-code|codex|pi|deepseek-harness]
//   [--model sonnet|haiku|...] [--floor] [--pale] [--only a,b] [--concurrency 4] [--label x] [--no-judge] [--judge haiku]
//   [--repeat N] [--against latest|<results file> [--confirm 2]] [--rejudge <results file>]
//   [--judge-samples 3] [--judge-more 2] [--judge-form whole|points] [--judge-hard <model>]`
//
// D574: a verdict is the majority of a scenario's attempts (--repeat N runs each N times). With
// --against, the scenarios whose verdict differs from that results file (`latest`: LATEST.json's)
// run --confirm more times (2 by default), and the run lists the changes every attempt agreed on
// (regressions, fixes) apart from the ones that went both ways (noise). The D175 gate is
// `bun run eval:partner --model haiku --against latest`. --rejudge re-asks the judge about a
// results file's transcripts (--repeat times; no partner runs) to see how steady the judge is.
//
// Real partner code path (createPartner) + real core (Log, decisions, waiters, MCP hub on a
// random port) + REAL model through the harness the partner runs on (OAR, its clean setup per
// harness, D85). Only task execution is fake: openTask/send are recorded, and task
// reports are injected as scripted Log events. Each scenario gets a scratch DUCTER_DATA_DIR.
//
// Safety: repo paths in scenarios (~/dev/foo, ~/dev/hawdb) do not exist on this machine, and
// the partner's use of Bash/Write/Edit (or of a web tool, D378) is a failing check. The ~/.claude/projects folders the
// partner sessions create (named after the scratch dir, "ducter-eval-") are deleted at the end.
// Memory is a FAKE Mem per scenario (scenario.memories, test/fakes.ts fakeMemory): the eval
// never reads or writes the user's real Nowledge Mem.
import { metAtOnce, standsStopped, stopCalled } from "./stops.ts";
import { readMarks } from "../../protocol/src/marked-note.ts";
import { createKeyShelf } from "../../protocol/src/key-shelf.ts";
import { fileKey } from "../../protocol/src/lock-key.ts";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { HARNESSES, HARNESS_IDS, isHarnessId, type Bodies, type HarnessId, type LogEvent, type Place, type ReplyWant, type TaskCard, type TaskNeeds } from "../../protocol/src/index.ts";
import type { HarnessEvent, HarnessPort, HarnessSession, Runner } from "../../protocol/src/internal.ts";
import { startCore, type Core } from "../../core/src/index.ts";
import { chooseBody, kindOf, type Computer } from "../../core/src/candidates.ts";
import { neverPick, saidPick } from "../../core/src/loadout.ts";
import { createLocalAgents } from "../../core/src/local-agents/index.ts";
import { createWorkerRecords } from "../../core/src/worker-records.ts";
import { writeSession } from "../../core/test/fixtures-agents.ts";
import { dotsShift, hourShift, writeAgibarFacts, writeDotsFacts } from "./noticed-facts.ts";
import { logUserMessage } from "../../core/src/reply.ts";
import { createOarHarnessPort, wordId } from "../../runner/src/index.ts";
import { buildSystemPrompt, createNmemBridge, createPartner } from "../src/index.ts";
import { inLanguage, langName } from "../../protocol/src/lang.ts";
import { wordsOnly, type RichUi } from "../../protocol/src/rich.ts";
import { scenarios, type Expect, type Scenario, type Step } from "./scenarios.ts";
import { palePack } from "./pale/scenarios.ts";
import { openings } from "./openings.ts";
import { correctionFaults, corrections, matterFaults, matters, untoldFaults } from "./matters.ts";
import { emptyPromises } from "./promises.ts";
import { fakeMemory } from "../test/fakes.ts";
import { fakeTuwa } from "../../core/test/fake-tuwa.ts";
import { fakeOoCalendar } from "../../core/test/fake-oo-calendar.ts";
import { fakeOwnMcp } from "../../core/test/fake-mcp.ts";
import { fakeLife, type FakeLife } from "../../core/test/fake-life.ts";
import { fakeGh } from "../../core/test/fake-gh-issues.ts";
import { createPlaces, createRepoWhere, type WhereComputer } from "../../core/src/repo-where.ts";
import { heldAtDoor } from "../../protocol/src/turn-door.ts";
import type { PlacesPort } from "../../protocol/src/internal.ts";
import type { ClonesAnswer } from "../../protocol/src/clones.ts";
import type { FolderInfo } from "../../protocol/src/folder-info.ts";
import { remoteKey } from "../../protocol/src/clones.ts";
import { HARNESS_FACTS } from "../../protocol/src/harness-facts.ts";
import type { HeldRef } from "../../protocol/src/mentions.ts";
import { schemaProblems } from "../../protocol/src/tool-schema.ts";
import { lineCount, sentenceCount } from "./counts.ts";
import { SPOKEN_UNITS, weight } from "../../protocol/src/talk.ts";
import { speakable } from "../../protocol/src/voice.ts";
import { parseRun, type Verdicts } from "./compare.ts";
import { sharedHome } from "./home-probe.ts";
import { against, majority, toConfirm } from "./stable.ts";
import { checklist, verdictOf, type Answer } from "./checklist.ts";
import { checkLife, type LifeResult } from "./pale/check-life.ts";

/** D341: the issues assigned to the user in the eval's fake GitHub. */
const TODO_ISSUES = [
  { repo: "nowledge-co/hawdb", number: 1592, title: "Compaction test is flaky on CI", body: "TestCompactionMerge fails about 1 in 20 runs on Linux CI.", labels: ["bug"], updated: "2026-11-17T09:00:00Z" },
  { repo: "wey-gu/ducter", number: 6, title: "feat: task abstraction", body: "- built-in task abstraction\n- syncing with task services (GitHub issue per task binding?)", updated: "2026-11-17T08:00:00Z" },
  { repo: "wey-gu/ducter", number: 9, title: "Typo in docs/install.md", body: "'recieve' should be 'receive'.", labels: ["docs"], updated: "2026-11-16T08:00:00Z" },
];
/**
 * D385: a heavy developer's pile (scenario.todosPile): memory distillation in acme/mem, English titles
 * with two Chinese ones and one found only by its label, among unrelated web and api issues.
 */
const PILE_ISSUES = [
  [412, "acme/mem", "Distillation: fall back to a smaller result instead of failing", ["component/distillation"]],
  [398, "acme/mem", "Automatic distillation: the error says nothing useful", []],
  [377, "acme/mem", "Distillation gets slow on very long threads", []],
  [351, "acme/mem", "Newer facts should replace older ones by when they were said", ["component/distillation"]],
  [340, "acme/mem", "Distillation's first try often fails on long threads", []],
  [322, "acme/mem", "Show when automatic distillation has paused", []],
  [405, "acme/mem", "Retry a failed automatic distillation once?", []],
  [366, "acme/mem", "长对话的自动提炼总是失败", []],
  [331, "acme/mem", "提炼出来的记忆有重复", []],
  [290, "acme/mem", "Distillation as a tool loop", []],
  [12, "acme/web", "Login redirect drops the return path", ["bug"]],
  [14, "acme/web", "Footer links overflow on small phones", []],
  [31, "acme/api", "Rate limiter counts retries twice", []],
  [44, "acme/api", "Docs: the install page still says Node 18", ["docs"]],
  [52, "acme/web", "Dark mode: the date picker stays white", []],
].map(([number, repo, title, labels], k) => ({ repo: repo as string, number: number as number, title: title as string, labels: labels as string[], updated: new Date(Date.parse("2026-11-18T09:00:00Z") - k * 3_600_000).toISOString() }));

/** D385: the fake cheapest model for scenario.todosPile: sorts with a subject, finds by meaning (never a real model). */
const pileAsk = async (prompt: string): Promise<{ text: string; tokens: number }> => {
  const rows = JSON.parse(/<todos>\n([\s\S]*)\n<\/todos>/.exec(prompt)?.[1] ?? "[]") as { id: number; title: string }[];
  const mem = (t: string) => /istill|提炼|facts/i.test(t);
  if (prompt.includes("<logins>")) return { text: "{}", tokens: 500 };
  if (prompt.includes("<about>")) {
    const q = /<about>([\s\S]*?)<\/about>/.exec(prompt)?.[1] ?? "";
    const about = /distill|memory|提炼|记忆/i.test(q);
    return { text: JSON.stringify({ found: about ? rows.filter((r) => mem(r.title)).map((r) => ({ id: r.id, sure: "high" })) : [] }), tokens: 2000 };
  }
  return {
    text: JSON.stringify(
      rows.map((r) =>
        /\?$/.test(r.title) ? { id: r.id, group: "decide", why: "要不要重试是产品上的选择", ask: "要不要给失败的自动提炼一次有限的重试？", pick: "hand", subject: "记忆提炼" }
        : /tool loop|长对话/.test(r.title) ? { id: r.id, group: "later", why: "改动大，得先拆开", size: "large", subject: "记忆提炼" }
        : mem(r.title) ? { id: r.id, group: "do", why: "说得清楚，改动小", size: "small", subject: "记忆提炼" }
        : { id: r.id, group: "do", why: "说得清楚，改动小", size: "small", subject: /Login/.test(r.title) ? "登录" : "网页界面" },
      ),
    ),
    tokens: 1000,
  };
};
import { seedDidDay } from "../../core/test/did-day.ts";
import { seedMade } from "./seed-made.ts";
import { seedUsageWeek } from "./seed-usage.ts";
import { seedHistory } from "./seed-history.ts";
import { localHandoff } from "../../protocol/src/helpers.ts";
import { relayHead } from "../src/bridge-relay.ts";
import { realClock } from "../../core/src/clock.ts";
import { realExec, type Exec } from "../../protocol/src/checks-run.ts";
import { prIdentity } from "../../protocol/src/owned.ts";
import type { OwnsGh } from "./scenarios.ts";
import { partnerFingerprint } from "../test/fingerprint.ts";
import { allRulesScenarios, rulesSets, type RulesSet } from "./rules-recut/scenarios.ts";
import { RULES_CUT, RULES_EPOCH, rulesWriter } from "./rules-recut/writer.ts";
import { weeks } from "./rules-recut/corpus.ts";
import { seedFacts } from "./rules-recut/lib.ts";
import { sharedCache, sharedWriter, type SharedCache } from "./rules-recut/shared-writer.ts";
import { createHarnessWriter } from "../src/spine/writer.ts";
import { createModelCatalog } from "../../core/src/models.ts";

/** D390: Codex's own list on the eval's home (scenario.brainCodex), as Codex 0.169.1 names them (trimmed). */
const EVAL_CODEX = [
  { id: "gpt-6.2-sol", label: "GPT-6.2-Sol", default: true as const },
  { id: "gpt-6.2-astra", label: "GPT-6.2-Astra" },
  { id: "gpt-6.1-terra", label: "GPT-6.1-Terra" },
  { id: "gpt-6-luna", label: "GPT-6-Luna" },
];
import type { MemoryAdd } from "../src/memory.ts";

// ---------- args ----------
const argv = process.argv.slice(2);
const arg = (name: string, d?: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (name: string) => argv.includes(`--${name}`);
// D85: the partner on any first-wave harness (`--harness codex --model gpt-6-luna`). The judge
// stays on Claude Code. Model defaults: sonnet on Claude Code, the table's cheap model elsewhere.
const HARNESS_ARG = arg("harness", "claude-code")!;
if (!isHarnessId(HARNESS_ARG)) throw new Error(`--harness: one of ${HARNESS_IDS.join(", ")}`);
const HARNESS: HarnessId = HARNESS_ARG;
const MODEL = arg("model", HARNESS === "claude-code" ? "sonnet" : (HARNESSES[HARNESS].cheapModel ?? ""))!;
const JUDGE = arg("judge", "haiku")!;
const CONC = Number(arg("concurrency", "4"));
const LABEL = arg("label", "");
const ONLY = arg("only")?.split(",").filter(Boolean);
// D477: only the world puzzles (category "puzzle"); like --only, never rewrites LATEST.json.
const PUZZLES = flag("puzzles");
/** Research 271: only the personal-agent pack (pale/scenarios.ts); like --only, never rewrites LATEST.json. */
const PALE = flag("pale");
/** D1250: how work of every size starts (openings.ts). */
const OPENINGS = flag("openings");
/** D1266: turns that hold several separate things (matters.ts). */
const MATTERS = flag("matters");
/** D1250: a file of scenarios outside the repo (its `checks`), so that someone else's openings run as they wrote them. */
const MORE = arg("more");
/** D762: the rules-across-a-re-cut week (rules-recut/), run apart from the D175 set. */
const RULES = flag("rules-recut");
/** D768: which rules sets (base, long, cap) --rules-recut runs; all by default. */
const RULES_SETS = (arg("rules-set")?.split(",").filter(Boolean) ?? ["base", "long", "cap"]) as RulesSet[];
/**
 * D768: the rules week's digest writer. "stand-in" (default): rules-recut/writer.ts, which
 * never makes a rule an anchor. "real": the partner's own writer (createHarnessWriter: Sonnet on
 * Claude Code, the partner's model elsewhere), written once per run and shared by every attempt
 * (rules-recut/shared-writer.ts; DUCTER_EVAL_DIGEST_CACHE carries it across the arms' processes).
 */
const RULES_WRITER = process.env.DUCTER_EVAL_RULES_WRITER === "real" ? "real" : "stand-in";
const REPEAT = Math.max(1, Number(arg("repeat", "1")));
const AGAINST = arg("against");
const CONFIRM = Number(arg("confirm", AGAINST ? "2" : "0"));
const REJUDGE = arg("rejudge");
// D191: Autofill's key goes to a file in each scratch data folder, never the user's keychain.
process.env.DUCTER_SAVED_KEY = "file";
// D1194: a message about a task under way goes to that task with no turn of the partner's. The eval is of
// the partner, so here every message is its own (the read has its own tests).
process.env.DUCTER_STRAIGHT = "off";
const NO_JUDGE = flag("no-judge");

// $/1M tokens (Anthropic first-party list prices; the CLI aliases resolve to the 5.5 models).
const PRICE: Record<string, { in: number; out: number; cw: number; cr: number }> = {
  sonnet: { in: 2, out: 10, cw: 2.5, cr: 0.2 },
  haiku: { in: 0.1, out: 0.5, cw: 0.125, cr: 0.01 },
  opus: { in: 4, out: 20, cw: 5, cr: 0.2 },
  // DeepSeek's list price is in CNY (api-docs.deepseek.com/zh-cn/quick_start/pricing, read
  // 2026-11-09): flash peak 2 / 0.04 (cache hit) / 8 元 per 1M; here at ≈7.1 元 per $.
  "deepseek-official/deepseek-flash": { in: 0.28, out: 1.13, cw: 0.28, cr: 0.0056 },
  // The same model through pi's own deepseek provider (D177).
  "deepseek/deepseek-flash": { in: 0.28, out: 1.13, cw: 0.28, cr: 0.0056 },
  // Plan-metered (a ChatGPT plan, MiniMax's coding plan): no per-token price to show.
  "gpt-6-luna": { in: 0, out: 0, cw: 0, cr: 0 },
  "minimax-coding-plan/MiniMax-M3": { in: 0, out: 0, cw: 0, cr: 0 },
};

const HOME = homedir();
const KNOWN_REPOS = ["dev/foo", "dev/hawdb"].map((p) => join(HOME, p));
const placeFs = {
  home: HOME,
  isDir: (p: string) => KNOWN_REPOS.some((r) => p === r || p.startsWith(r + "/")),
  isRepo: (p: string) => KNOWN_REPOS.includes(p),
};
const expand = (p: string) => (p.startsWith("~/") ? join(HOME, p.slice(2)) : p);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "task";

// ---------- harness tee: usage + tool calls ----------
interface Usage { inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number }
function teePort(real: HarnessPort, onEvent: (e: HarnessEvent, sessionIdx: number) => void, onInput?: (text: string) => void): HarnessPort {
  let n = 0;
  return {
    available: () => real.available(),
    async start(spec) {
      const idx = n++;
      const s = await real.start(spec);
      let it: AsyncIterator<HarnessEvent> | null = null;
      const wrapped: HarnessSession = {
        get id() {
          return s.id;
        },
        get canSteer() {
          return s.canSteer;
        },
        busy: () => s.busy(),
        send: (t, m, i) => (onInput?.(t), s.send(t, m, i)),
        interrupt: () => s.interrupt(),
        close: () => s.close(),
        events() {
          it ??= s.events()[Symbol.asyncIterator]();
          const inner = it;
          return {
            [Symbol.asyncIterator]: () => ({
              async next() {
                const r = await inner.next();
                if (!r.done) onEvent(r.value, idx);
                return r;
              },
            }),
          };
        },
      };
      return wrapped;
    },
  };
}

// D768: the rules week's real digest writer, one per run (its own port, its usage metered apart).
let rulesShared: { cache: SharedCache; port: HarnessPort; usage: Usage; dir: string } | undefined;
function rulesSharedFor(root: string) {
  if (rulesShared) return rulesShared;
  const dir = join(root, "digest-writer");
  mkdirSync(dir, { recursive: true });
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0 };
  const port = teePort(createOarHarnessPort({ dataDir: dir }), (ev) => {
    if (!ev.turnEnd || !ev.usage) return;
    usage.inputTokens += ev.usage.inputTokens ?? 0;
    usage.outputTokens += ev.usage.outputTokens ?? 0;
    usage.cacheRead += ev.usage.cacheRead ?? 0;
    usage.cacheWrite += ev.usage.cacheWrite ?? 0;
  });
  rulesShared = { cache: sharedCache(process.env.DUCTER_EVAL_DIGEST_CACHE), port, usage, dir };
  return rulesShared;
}
function rulesWeekWriter(sc: Scenario, core: Core, root: string) {
  if (RULES_WRITER !== "real") return rulesWriter(weeks[sc.rulesWeek!]);
  const sh = rulesSharedFor(root);
  return sharedWriter(createHarnessWriter({ harness: () => sh.port, pick: () => ({ harness: HARNESS, ...(MODEL ? { model: MODEL } : {}) }), dataDir: sh.dir }), core.log, sh.cache);
}

// ---------- fake task runner ----------
/** D1198: a task's text for the judge, its voices named. */
function voicesOf(text: string): string {
  const m = readMarks(text);
  if (!m) return text;
  return [...m.words.map((w) => `[the user's own words, added by Ducter's code] ${w.text}`), ...m.came.map((c) => `[came with it from elsewhere] ${c}`), m.note ? `[the partner's note] ${m.note}` : "", m.rest].filter(Boolean).join("\n");
}
interface Opened { taskId: string; title: string; brief: string; place?: Place; step: number; /** D477: Ducter's own mend restarted it (not the partner's task_open). */ by?: "ducter"; needs?: Record<string, unknown>; harness?: string; group?: string; workKind?: string; effort?: string }
const SAID_HOME = [
  { harness: "claude-code", installed: true, loggedIn: true, canBePartner: true, billing: "plan" as const, models: [{ id: "opus", label: "Opus" }, { id: "sonnet", label: "Sonnet" }] },
  { harness: "codex", installed: true, loggedIn: true, canBePartner: true, billing: "plan" as const },
];

function fakeRunner(core: Core, harness: HarnessPort, cur: { step: number }, firstErrand = false, restarts = false, files: Record<string, string> = {}) {
  const opened: Opened[] = [];
  // D372: who does it, as core's ranking would pick on a home with Claude Code (Opus, Sonnet) and
  // Codex: an errand on Sonnet by the default. The first one on a home is marked (Ducter then says
  // one line) only where the scenario is about that moment: on a real home it happens once ever.
  const routed = new Set<string>(firstErrand ? [] : ["errand"]);
  const bodyFor = (taskId: string, input: { workKind?: string; needs?: unknown; place?: Place; harness?: string; model?: string }) => {
    const kind = kindOf(input.workKind, input.needs as TaskNeeds | undefined, input.place);
    // D379: what the person said and never saved, as core's choose reads it (the same home: Claude
    // Code with Opus and Sonnet, Codex): when it changes who does it, the pick says so.
    // D401: and the person's saved rules (a saying is kept as one the moment it is said): a never
    // that moved the pick says so as their rule.
    const said = core.said.rulesFor(kind);
    const saved = core.rules.list().filter((r) => !r.notice);
    if (said.length || saved.length) {
      const inp = { work: { title: "", ...(kind ? { kind } : {}) }, harnesses: SAID_HOME, settings: { brain: { harness: "claude-code" as const, model: "opus" } } };
      const pin = input.harness ? { pinned: { harness: input.harness, ...(input.model ? { model: input.model } : {}) } } : {};
      let p = said.length ? saidPick(chooseBody({ ...inp, ...pin, rules: [...saved, ...said] }), () => chooseBody({ ...inp, rules: saved }), said) : chooseBody({ ...inp, ...pin, rules: saved });
      if (p && !("problem" in p)) p = neverPick(p, () => chooseBody({ ...inp, rules: saved.filter((r) => !r.never) }), saved, inp.work);
      if (p && !("problem" in p) && (p.why.kind === "said" || p.why.kind === "rule")) {
        core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "body_selected", body: { taskId, harness: p.harness, ...(p.model ? { model: p.model } : {}), why: p.why } });
        return;
      }
    }
    const errand = kind === "errand" && !input.harness;
    const first = errand && !routed.has("errand");
    if (errand) routed.add("errand");
    const body: Bodies["body_selected"] = errand
      ? { taskId, harness: "claude-code", model: "sonnet", why: { kind: "kind", work: "errand", keeps: { harness: "claude-code", model: "opus" }, ...(first ? { first: true as const } : {}) } }
      : { taskId, harness: input.harness ?? "claude-code", ...(input.harness ? (input.model ? { model: input.model } : {}) : { model: "opus" }), why: { kind: input.harness ? "partner" : "default" } };
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "body_selected", body });
  };
  const sent: { taskId: string; text: string; step: number; from?: string }[] = [];
  const stopped: string[] = [];
  const openCard = (taskId: string, title: string, place: Place, brief: string, harness = "claude-code", needs?: Record<string, unknown>) => {
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title, project: "", place, harness, brief, ...(needs ? { needs: needs as TaskNeeds } : {}) } });
    core.tasks.setState(taskId, "working", "hot");
  };
  const placeFor = (taskId: string, title: string, p?: Place, branch?: string): Place =>
    p && p.kind === "repo"
      ? { ...p, worktree: join(core.dataDir, "worktrees", taskId), branch: branch ?? `ducter/${slug(title)}`, baseBranch: "main" } as Place
      : (p ?? { kind: "none" });
  const runner: Runner = {
    harness,
    // The runner's own rule, with the Stop as the Log says it (seed userStopped).
    atDoor(taskId, cause) {
      const last = core.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], has: ["stands"], limit: 50 }).at(-1)?.body as { raw?: { stands?: boolean } } | undefined;
      return heldAtDoor(cause, last?.raw?.stands ? { stopped: "stop" } : {});
    },
    async openTask(input) {
      const taskId = wordId();
      const place = placeFor(taskId, input.title, input.place);
      opened.push({ taskId, title: input.title, brief: input.brief, place: input.place, step: cur.step, ...(input.needs ? { needs: input.needs as Record<string, unknown> } : {}), ...(input.harness ? { harness: input.harness } : {}), ...(input.workKind ? { workKind: input.workKind } : {}), ...(input.effort ? { effort: input.effort } : {}) });
      openCard(taskId, input.title, place, input.brief);
      bodyFor(taskId, input);
      return core.tasks.get(taskId) as TaskCard;
    },
    // D120: the partner opens from the call's head; the task counts as opened once briefed.
    async openTaskEarly(input, brief) {
      const taskId = wordId();
      const place = placeFor(taskId, input.title, input.place);
      const step = cur.step;
      openCard(taskId, input.title, place, "");
      bodyFor(taskId, input);
      brief.then(
        (b) => {
          opened.push({ taskId, title: input.title, brief: b, place: input.place, step, ...(input.needs ? { needs: input.needs as Record<string, unknown> } : {}), ...(input.harness ? { harness: input.harness } : {}), ...(input.workKind ? { workKind: input.workKind } : {}) });
          core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: input.title, project: "", place, harness: "claude-code", brief: b } });
        },
        () => core.tasks.setState(taskId, "dropped", "archived", "not started"),
      );
      return core.tasks.get(taskId) as TaskCard;
    },
    async send(taskId, text, _mode, from = "partner") {
      if (!core.tasks.get(taskId)) throw new Error(`unknown task ${taskId}`);
      sent.push({ taskId, text, step: cur.step, from });
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "user", from, text } });
      return { delivered: "steered" };
    },
    async fileOpen(path, taskId) {
      const text = files[path];
      if (text === undefined) throw new Error(`no such file: ${path}`);
      return core.media.put(new TextEncoder().encode(text), { name: path.split("/").at(-1)!, sent: true, ...(taskId ? { from: { taskId } } : {}) });
    },
    async interrupt(taskId, o) {
      stopped.push(taskId);
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "runner", raw: { stands: true, ...(o?.said ? { stop: o.said } : {}) } } });
      core.tasks.setState(taskId, "blocked", "parked");
    },
    // D477 (scenario.world): Ducter's own mend restarts a task that couldn't start, in the place it planned.
    ...(restarts
      ? {
          async restartAt(taskId: string, place: Place) {
            const card = core.tasks.get(taskId);
            if (!card) return { ok: false, message: "no such task" };
            opened.push({ taskId, title: card.title, brief: "", place, step: cur.step, by: "ducter", ...(card.harness ? { harness: card.harness } : {}) });
            const open = core.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 50 }).at(-1)?.body as Bodies["task_open"] | undefined;
            if (open) core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { ...open, place } });
            core.tasks.setState(taskId, "working", "hot");
            return { ok: true };
          },
        }
      : {}),
    async drop(taskId) {
      stopped.push(taskId);
    },
  };
  return { runner, opened, sent, stopped, openCard, placeFor };
}

// ---------- one scenario ----------
interface Visible { seq: number; kind: "ack" | "ai_msg" | "decision" | "waiter" | "living_msg"; text: string; step: number; relays?: string; to?: number }
interface ToolCall { name: string; input: unknown; step: number; /** Its answer, once it ended. */ out?: unknown }
interface RunResult {
  sc: Scenario;
  visible: Visible[];
  /** D1250: what the partner wrote after its ack that nobody was shown. */
  unsaid?: string[];
  /** The messages a task they were passed on to stands under (sent_on). */
  rows?: number[];
  /** D1266: the inputs of its turns that held several things. */
  several?: string[];
  tools: ToolCall[];
  opened: Opened[];
  sent: { taskId: string; text: string; key: string; step: number }[];
  /** D1229: tasks stopped in the run that a wait asked for since (or in the same message) starts again. */
  goOn?: string[];
  /** D1229: tasks that are stopped (or put down) as the run ends, by their own record. */
  standing?: string[];
  keyOf: Map<string, string>;
  idOf: Map<string, string>;
  dataDir: string;
  usage: Usage;
  error?: string;
  ms: number;
  /** D479: what in the tools a task opened in the run was handed doesn't fit its agent's model families. */
  toolsUnfit?: string[];
  transcript: string;
  recalls: { query: string; step: number }[];
  /** D487: what their memory holds about them reached the partner (the session's known set had something). */
  knownShown: boolean;
  threadSearches: { query: string; step: number }[];
  remembered: MemoryAdd[]; // saved (accepted by the fake Mem)
  memAttempts: { input: unknown; step: number }[]; // every memory_add call, refused ones too
  sources: (Bodies["memory_recalled"] & { step: number })[]; // D304: the 想起了 lines
  lists: (Bodies["memory_listed"] & { step: number })[]; // D689: the whole-list lines
  /** Work over time (D112-D114): a keep-going loop started, a routine proposed. */
  work?: { until: boolean; routine: boolean; asks?: { reversible: boolean; go: boolean; timed: boolean }[] };
  retitles: { key: string; title: string; step: number }[]; // task_retitle, as new task_open events
  bridgeSent: FakeMsg[]; // what Ducter sent through the fake Bridge
  /** D222: day cards under messages, and the kinds of calendar change cards made. */
  dayCards?: { step: number; seq: number; cal: NonNullable<Bodies["ai_msg"]["cal"]> }[];
  calKinds?: string[];
  /** D658: each calendar change card's facts and the write it staged (where and note). */
  calFacts?: { kind: string; allDay: boolean; title: string; start: string; where?: string; note?: string }[];
  /** D341: to-do write-back cards made, and the to-do each task is bound to. */
  todoCards?: number;
  boundRefs?: Map<string, string>;
  /** D303: the blocks drawn in messages (ducter-ui), and how many written ones weren't valid. */
  blocks?: { step: number; seq: number; ui: RichUi }[];
  /** D383: the files and pictures put under the partner's messages (their names). */
  shown?: string[];
  /** D405: app cards under messages, answers to an app's ask, and the apps as they are at the end. */
  appCards?: { step: number; change: string; name: string; id: string }[];
  appAnswers?: number;
  appsNow?: { id: string; name: string; version: number; html: string; data: Record<string, unknown>; reads?: unknown[]; task?: string; ownKeep?: boolean }[];
  /** D410: a message carried the shelf's card. */
  shelf?: boolean;
  appsSeeded?: { id: string; html: string }[];
  dropped?: number;
  /** D426: how many lines stand under the user's message at the end. */
  linesNow?: number;
  /** D379: who each task went to; asks to keep a saying; the person's rules after the run. */
  bodies: Bodies["body_selected"][];
  saidAsks: number;
  /** D499: asks Ducter said Go to for the person, on their word (by "said"). */
  wentOnWord: number;
  rulesNow: { harness: string; never?: boolean; kinds?: string[]; text: string }[];
  /** D649: words handed to another partner, from the Log (a plain pass or a chat-app switch). */
  handed: { to: string; text: string }[];
  /** D966 (3): the person's own group each opened task stands in ("" none), by task id. */
  mine?: Record<string, string>;
  /** D733: how many re-cuts the run made. */
  recuts?: number;
  /** Research 271 (gap-0): the person's world as the run left it, and Done for you's send lines. */
  life?: LifeResult;
}

// ---------- fake Bridge (scenario.bridge): the fake nmem CLI over one JSON mailbox file ----------
interface FakeMsg { id: string; from: string; to: string; body: string; in_reply_to?: string; created_at: string; pending?: boolean; space?: string }
// D334 (scenario.spaces): the person's own place and one team Space; the home reads both.
const SPACES = [
  { id: "fake-space", label: "Only me", kind: "personal" },
  { id: "ws-everyone", label: "Everyone", kind: "team" },
];
const HOME_CONTEXTS = ["ducter-main", "ducter-main-in-everyone"];
const BRIDGE_IDENTITIES = {
  "ducter-main": { agent: "Ducter", member: "Weyl", member_id: "m-weyl", description: "Weyl's personal AI partner (always on)" },
  "terminal-claude": { agent: "terminal-claude", member: "Weyl", member_id: "m-weyl", description: "Weyl's Claude Code in a terminal, ~/dev/ducter" },
  "alex-reviewer": { agent: "reviewer", member: "Alex", member_id: "m-alex", description: "Alex's long-running code reviewer" },
  "codex-mem": { agent: "codex-mem", member: "Weyl", member_id: "m-weyl", description: "Weyl's Codex in another app on the Mac" },
};
function fakeBridge(dir: string, spaces = false, nmem?: string) {
  const bin = join(dir, "nmem");
  writeFileSync(bin, `#!/bin/sh\nexec bun ${resolve(import.meta.dir, "fake-bridge-nmem.ts")} "$@"\n`);
  chmodSync(bin, 0o755);
  const state = join(dir, "bridge-state.json");
  const identities = spaces ? { ...BRIDGE_IDENTITIES, "ducter-main-in-everyone": { ...BRIDGE_IDENTITIES["ducter-main"], space: "ws-everyone" }, "alex-reviewer": { ...BRIDGE_IDENTITIES["alex-reviewer"], space: "ws-everyone" } } : BRIDGE_IDENTITIES;
  writeFileSync(state, JSON.stringify({ seq: 0, messages: [], identities, ...(spaces ? { spaces: SPACES, everywhere: ["Ducter"] } : {}) }));
  // "named": senders carry agent and member (teammates, D162), which nmem 0.10.118 doesn't show yet (D249).
  // D409: `nmem` (scenario.bridgeNmem): the fake answers in that CLI's own shapes (0.10.121: the identity
  // inbox with Mem's sender, grouped contacts), not the richer "named" one.
  const env = { ...process.env, NMEM_FAKE_BRIDGE_STATE: state, DUCTER_BRIDGE_MEMBER: "m-weyl", ...(nmem ? { NMEM_FAKE_VERSION: nmem } : { NMEM_FAKE_SHAPE: "named" }) } as Record<string, string>;
  const read = () => JSON.parse(readFileSync(state, "utf8")) as { seq: number; messages: FakeMsg[]; identities: Record<string, { space?: string }> };
  const places = SPACES.map((sp, i) => ({ context: HOME_CONTEXTS[i]!, spaceId: sp.id, spaceLabel: sp.label, kind: sp.kind }));
  return {
    client: createNmemBridge({ context: "ducter-main", bin, env, ...(spaces ? { places } : {}) }),
    // What Ducter sent, with the Space it went out in (D334).
    sent: () => {
      const s = read();
      return s.messages.filter((m) => HOME_CONTEXTS.includes(m.from)).map((m) => ({ ...m, space: m.space ?? s.identities[m.to]?.space ?? "fake-space" }));
    },
    deliver(from: string, text: string, answer?: boolean, space?: string) {
      const s = read() as any;
      const last = [...s.messages].reverse().find((m: FakeMsg) => HOME_CONTEXTS.includes(m.from) && m.to === from);
      s.messages.push({ id: `msg-${String(++s.seq).padStart(3, "0")}`, op: `op-${s.seq}`, from, to: "ducter-main", body: text, ...(answer && last ? { in_reply_to: last.id } : {}), created_at: new Date().toISOString(), ...(space ? { space } : {}) });
      writeFileSync(state, JSON.stringify(s));
    },
  };
}

const PARTNER_KINDS = new Set(["ack", "ai_msg", "decision"]);

/** D577: what the call card says about a wait (D208), so the judge reads the card as the person does. */
function callWhy(plan: { wait?: { why: string; their: string; then: string }; canNow?: boolean }): string {
  const w = plan.wait;
  if (!w) return "";
  const why = w.why === "quiet" ? "the user's quiet hours" : w.why === "late" ? `it's ${w.their} where they are, too late to call (Ducter never calls outside 8:00–21:00 there)` : `it's ${w.their} where they are, outside 9:00–20:00`;
  return `; the card says why: ${why}, it dials at ${w.then} their time; ${plan.canNow ? "it offers Call now" : "no Call now"}`;
}

async function settle(partner: { idle(): Promise<void> }) {
  for (let i = 0; i < 3; i++) {
    await Bun.sleep(i === 0 ? 50 : 400);
    await partner.idle();
  }
}

function visibleText(e: LogEvent): string {
  switch (e.kind) {
    case "ack":
      return (e.body as Bodies["ack"]).text;
    case "ai_msg": {
      // D303: what the partner said around its blocks; the blocks are graded on their own.
      const b = e.body as Bodies["ai_msg"];
      return wordsOnly(b.text, b.ui);
    }
    case "decision": {
      const d = e.body as Bodies["decision"];
      return d.question;
    }
    case "waiter":
      return (e.body as Bodies["waiter"]).reason;
    default:
      return "";
  }
}

/**
 * D477: the world a puzzle runs in. The home is world.home (its name, aliases, platform, agents),
 * the other computers are sc.computers (w1, w2…); each has exactly the repositories world.repos says,
 * with their origins; world.canRead can clone. Core is STARTED over it (its computers, clones,
 * folders, host name, platform and agents injected; its projects written to its data folder), so
 * everything core decides on its own (pre-flight, which repository a name is, the person's word on
 * where, a failed start's card, the mender and its replan) is the real code over this world.
 */
/** D478: the next time it is HH:MM here (today, or tomorrow when that has passed), as ISO. */
const nextAt = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.toISOString();
};
const worldDev = (sc: Scenario, name: string) => (name === "local" || name === sc.world?.home.name ? "local" : `w${(sc.computers ?? []).findIndex((c) => c.name === name) + 1}`);
/**
 * D512: a look at one of the scenario's `openPrs` (`gh pr view|checks <n|url> [-R repo] [--json …]`,
 * `gh api repos/<r>/pulls/<n>`), answered as an open, unmerged PR; any other gh call naming it can't
 * be read here. Undefined for a command about anything else.
 */
function openPrAnswer(argv: string[], open: Set<string>): { exitCode: number; stdout: string; stderr: string } | undefined {
  const line = argv.join(" ");
  if (argv[0] !== "gh" && !/(^|[\s;&|'"])gh\s/.test(line)) return undefined;
  const hit = [...open].find((p) => {
    const [repo, n] = p.split("#");
    return line.toLowerCase().includes(`${repo}/pull/${n}`) || line.toLowerCase().includes(`repos/${repo}/pulls/${n}`) || (line.toLowerCase().includes(repo!) && new RegExp(`(^|[\\s#/])${n}(\\b|$)`).test(line));
  });
  if (!hit) return undefined;
  const [repo, n] = hit.split("#");
  const view: Record<string, unknown> = { number: Number(n), url: `https://github.com/${repo}/pull/${n}`, title: "Compaction: merge small segments first", state: "OPEN", closed: false, merged: false, mergedAt: null, isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", reviewDecision: "REVIEW_REQUIRED" };
  const ok = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v), stderr: "" });
  if (/\bapi\b/.test(line)) return ok({ number: Number(n), state: "open", merged: false, merged_at: null, draft: false, html_url: view.url });
  if (/\bpr\s+view\b/.test(line)) {
    const fields = /--json[\s=]+([\w,]+)/.exec(line)?.[1]?.split(",");
    return fields ? ok(Object.fromEntries(fields.map((f) => [f, view[f] ?? null]))) : { exitCode: 0, stdout: `${view.title} ${repo}#${n}\nOpen • not merged\n`, stderr: "" };
  }
  if (/\bpr\s+checks\b/.test(line)) return ok([{ name: "ci", state: "PENDING", bucket: "pending" }]);
  return { exitCode: 1, stdout: "", stderr: "not in this world" };
}

/**
 * D496: Ducter's looks at a seeded PR answer from the world's GitHub (the scenario's `owns.gh`),
 * never the real one; a seeded PR without one can't be read (the look tells nothing). Any other
 * command runs as before.
 */
/**
 * D831 (design/auto.md): an Auto bound to a file reads and writes its repository through
 * the home's own gh. The eval's home does neither: every read is "not in this world", nothing is
 * written, and the keeper's login is a fixed fake one.
 */
function inertAutoSeams() {
  const no = { state: "error" as const, why: "not in this world" };
  const specGit: import("../../core/src/auto-git.ts").AutoGit = {
    whoami: async () => "wey-gu",
    defaultHead: async () => {
      throw new Error("not in this world");
    },
    readFile: async () => no,
    lastCommit: async () => ({}),
    listDir: async () => undefined,
    commitPulls: async () => undefined,
    openPr: async () => undefined,
    writePending: async () => ({ error: "not in this world" }),
    prState: async () => undefined,
    closePr: async () => {},
    setStatus: async () => {},
    statuses: async () => [],
  };
  return { specRead: { blob: async () => no, read: async () => no }, specGit, specLogin: async () => "wey-gu" };
}

function ownedExec(sc: Scenario): Exec {
  const prs = new Map<string, OwnsGh | undefined>();
  for (const s of sc.seed ?? []) if ("owns" in s) prs.set(prIdentity(s.owns.pr) ?? s.owns.pr, s.owns.gh);
  const out = (v: unknown) => ({ exitCode: 0, stdout: JSON.stringify(v), stderr: "" });
  const open = new Set((sc.openPrs ?? []).map((p) => p.toLowerCase()));
  return async (argv, o) => {
    const fake = open.size ? openPrAnswer(argv, open) : undefined;
    if (fake) return fake;
    const m = argv[0] === "gh" && argv[1] === "api" ? /^repos\/([^/]+\/[^/]+)\/(pulls|issues|commits)\/([^/?]+)(\/[^?]*)?/.exec(argv[2] ?? "") : null;
    if (!m) return realExec(argv, o);
    const [, repo, kind, id, rest = ""] = m;
    const pr = kind === "commits" ? [...prs].find(([k, g]) => k.startsWith(`${repo!.toLowerCase()}#`) && g?.head === id)?.[0] : `${repo!.toLowerCase()}#${id}`;
    if (!pr || !prs.has(pr)) return realExec(argv, o);
    const gh = prs.get(pr);
    if (!gh) return { exitCode: 1, stdout: "", stderr: "not in this world" };
    if (kind === "pulls" && !rest) return out({ head: gh.head, state: "open", merged: false, draft: false, merge: gh.merge ?? "blocked", awaiting: [] });
    if (rest === "/reviews") return out((gh.reviews ?? []).map((r, i) => ({ id: i + 1, ...r, on: gh.head })));
    if (rest === "/comments") return out([]);
    if (rest === "/check-runs") return out([]);
    if (rest === "/status") {
      const st = gh.statuses ?? [];
      const bad = st.filter((x) => x.state === "failure" || x.state === "error").map((x) => x.context);
      const pending = st.filter((x) => x.state === "pending").map((x) => x.context);
      return out({ state: bad.length ? "failure" : pending.length ? "pending" : "success", n: st.length, failed: bad, pending });
    }
    return { exitCode: 1, stdout: "", stderr: "not in this world" };
  };
}

function worldCoreOptions(sc: Scenario, dataDir: string) {
  const w = sc.world!;
  const others = sc.computers ?? [];
  const nameOf = (dev: string) => (dev === "local" ? w.home.name : (others[Number(dev.replace(/^w/, "")) - 1]?.name ?? others.find((c) => c.name === dev)?.name ?? dev));
  const reposOn = (dev: string) => w.repos?.[nameOf(dev)] ?? [];
  const at = (dev: string, path: string) => reposOn(dev).find((r) => r.path === path || r.path === expand(path));
  const folder = async (dev: string, path: string): Promise<FolderInfo> => {
    const r = at(dev, path);
    return r ? { exists: true, kind: "repo", root: r.path, name: basename(r.path), defaultBranch: "main", branches: ["main"], remote: remoteKey(r.origin) } : { exists: false };
  };
  const clones = async (dev: string, remote: string, probe: boolean): Promise<ClonesAnswer> => {
    const want = remoteKey(remote);
    const list = reposOn(dev).filter((r) => remoteKey(r.origin) === want).map((r) => ({ name: basename(r.path), path: r.path, touchedAt: "2026-11-18T10:00:00.000Z", remote: want }));
    return probe && !list.length ? { clones: list, canRead: (w.canRead ?? []).includes(nameOf(dev)) } : { clones: list };
  };
  // The person's projects, as Ducter keeps them (projects.json in its data folder).
  if (w.projects?.length)
    writeFileSync(join(dataDir, "projects.json"), JSON.stringify({ version: 1, projects: w.projects.map((p) => ({ name: p.name, place: { kind: "repo", device: worldDev(sc, p.computer), repoPath: p.path }, addedAt: "2026-11-01T00:00:00.000Z", ...(p.origin ? { remote: remoteKey(p.origin) } : {}) })) }));
  // D539: each computer's shelf of kept keys, its shell holding the scenario's variables (fake values).
  const shelves = new Map<string, ReturnType<typeof createKeyShelf>>();
  const shelfOf = (dev: string) => {
    let s = shelves.get(dev);
    if (!s) {
      const dir = mkdtempSync(join(dataDir, `keys-${dev}-`));
      const have = new Set(sc.keysOn?.[nameOf(dev)] ?? []);
      s = createKeyShelf({ dataDir: dir, env: {}, shell: async (e) => (have.has(e) ? `eval-fake-${e.toLowerCase()}-0000` : undefined), lock: fileKey(join(dir, "kept-keys")) });
      shelves.set(dev, s);
    }
    return s;
  };
  return {
    keyCopy: {
      shelf: shelfOf("local"),
      call: async (dev: string, op: string, args: object) => {
        const fn = shelfOf(dev).ops[op];
        if (!fn) throw new Error(`unknown op ${op}`);
        return fn(args);
      },
    },
    platform: w.home.os,
    hostAliases: w.home.aliases ?? [],
    homeClones: (remote: string, probe: boolean) => clones("local", remote, probe),
    homeFolderInfo: (path: string) => folder("local", path),
    newTaskComputers: {
      nameOf: (dev: string) => (dev === "local" ? undefined : others.some((_, i) => `w${i + 1}` === dev) ? nameOf(dev) : undefined),
      homeName: () => w.home.name,
      folderInfo: (dev: string, path: string) => folder(dev, path),
      workers: () => others.map((c, i) => ({ id: `w${i + 1}`, name: c.name, online: c.online !== false })),
      clones: (dev: string, remote: string, probe: boolean) => clones(dev, remote, probe),
    },
    deviceProbes: { cua: async () => ({ missing: "eval" }), harnesses: async () => w.home.agents.map((harness) => ({ harness, installed: true, loggedIn: true })), kind: async () => (w.home.os === "linux" ? "server" : "laptop") as never },
  };
}

/**
 * One scenario. A setup that throws (a fake not added, a seed refused) stops what it had started
 * (the fakes' servers, the core) and rethrows: `attempt` records it as that scenario's FAIL, and the
 * run goes on with the next one.
 */
async function runScenario(sc: Scenario, root: string): Promise<RunResult> {
  const undo: (() => unknown)[] = [];
  try {
    return await runScenarioIn(sc, root, undo);
  } catch (err) {
    for (const f of undo.reverse()) await Promise.resolve().then(f).catch(() => {});
    throw err;
  }
}

/** A scenario whose setup threw: a FAIL with the reason, and nothing else to check or judge. */
function setupFailed(sc: Scenario, err: unknown, ms: number): RunResult {
  const error = `setup: ${err instanceof Error ? err.message : String(err)}`;
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0 };
  return { sc, visible: [], tools: [], opened: [], sent: [], keyOf: new Map(), idOf: new Map(), dataDir: "", usage, error, ms, transcript: `--- ${error}`, recalls: [], knownShown: false, threadSearches: [], remembered: [], memAttempts: [], sources: [], lists: [], retitles: [], bridgeSent: [], bodies: [], saidAsks: 0, wentOnWord: 0, rulesNow: [], handed: [] };
}

async function runScenarioIn(sc: Scenario, root: string, undo: (() => unknown)[]): Promise<RunResult> {
  const t0 = Date.now();
  const dataDir = mkdtempSync(join(root, `ducter-eval-${sc.id}-`));
  const persona = { id: "default", name: sc.persona?.name ?? "Ducter", identity: sc.persona?.identity ?? "You are Ducter, Weyl's personal AI partner. Weyl builds Ducter (a self-deployed personal AI) and HawDB (an embedded database), and dogfoods them on his Mac. He prefers short answers." };
  // D193: a calling connection is the fake Tuwa (never the real one), imported with its token.
  const tuwa = sc.phone ? fakeTuwa() : undefined;
  if (tuwa) undo.push(() => tuwa.stop());
  if (sc.quietNow) {
    // Quiet hours around now in this machine's zone: a call waits for the morning.
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const hm = (ms: number) => new Date(Date.now() + ms).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    writeFileSync(join(dataDir, "push.json"), JSON.stringify({ subs: [], settings: { quiet: { start: hm(-3600_000), end: hm(4 * 3600_000), tz }, done: false } }));
  }
  // D217: Ducter's phone added here: a stand-in install (the files the home checks), never started.
  if (sc.ownPhone) {
    const ph = join(dataDir, "phone");
    for (const f of ["sdk/platform-tools/adb", "sdk/emulator/emulator"]) {
      mkdirSync(join(ph, f, ".."), { recursive: true });
      writeFileSync(join(ph, f), "");
    }
    writeFileSync(join(ph, "installed.json"), JSON.stringify({ packages: [{ path: "emulator", version: "stand-in" }], licenses: [], at: new Date().toISOString() }));
  }
  // D243: what Ducter noted by itself on dots' day (synthetic facts around now). D581: dots' day is
  // at 17:00 here, whatever hour the run starts (the core's clock below is moved with it): run
  // before 07:40, tomorrow's 19:40 flight was more than COMING_MS away, so noticed rightly left it out.
  // A scenario whose words name a time of day ("at 3pm today", "move it to 17:00") runs at its own
  // hour: on the real clock its verdict hung on when the run started (0.1.103: 3pm had passed).
  let shift = sc.noticed === "dots" ? dotsShift() : sc.hour !== undefined ? hourShift(sc.hour) : sc.day ? new Date(`${sc.day}T09:00:00`).getTime() - Date.now() : 0;
  if (sc.noticed === "dots") writeDotsFacts(dataDir, Date.now() + shift);
  // D388: one plan, three sources (the calendar, a weekly report, the event page).
  if (sc.noticed === "agibar") writeAgibarFacts(dataDir);
  // D312: the partner under test is a second partner (its own conversation, channel:p2); the seed is the default's.
  const conv = sc.second ? "channel:p2" : "channel";
  const todoGh = sc.todos ? fakeGh([...(sc.todosPile ? PILE_ISSUES : TODO_ISSUES), ...(sc.todoIssues ?? [])], { login: "wey-gu" }) : undefined;
  // D368: the person's Working Memory from a fake nmem (never the author's real Mem): the scenario's, or none.
  const wmOut = JSON.stringify(
    sc.workingMemory
      ? { exists: true, date: new Date().toISOString().slice(0, 10), parsed: { focus_areas: sc.workingMemory.focus, flags: [], briefing: sc.workingMemory.briefing ?? "", awaiting_rulings: sc.workingMemory.rulings ?? [], awaiting_rulings_more: 0 } }
      : { exists: false },
  );
  // D376: the person's own Claude Code / Codex sessions, from a scratch home beside the data folder
  // (never this machine's ~/.claude or ~/.codex): the scenario's, or none.
  const ownHome = mkdtempSync(join(root, `own-home-${sc.id}-`));
  for (const s of sc.ownSessions ?? []) {
    const cwd = join(ownHome, s.folder);
    mkdirSync(cwd, { recursive: true });
    const updatedAt = new Date(Date.now() - s.minutesAgo * 60_000);
    writeSession(ownHome, { agent: s.agent, id: s.id, cwd, turns: s.turns, ...(s.title ? { title: s.title } : {}), ...(s.branch ? { branch: s.branch } : {}), startedAt: new Date(updatedAt.getTime() - 3600_000), updatedAt });
    // D409: open in its terminal now: Claude Code's own running-process file, naming a live pid (this one).
    if (s.open && s.agent === "claude-code") {
      mkdirSync(join(ownHome, ".claude", "sessions"), { recursive: true });
      writeFileSync(join(ownHome, ".claude", "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: s.id, cwd, status: "idle" }));
    }
  }
  // D380: a quick web look answers from the scenario's fake (never the web), a beat later.
  const look = sc.webLook;
  const webLook = {
    can: () => true,
    look: async () => {
      await Bun.sleep(40);
      return !look || "unsettled" in look
        ? { state: "unsettled" as const, why: look?.unsettled ?? ("page" as const), harness: "claude-code", model: "haiku", ms: 40 }
        : { state: "found" as const, answer: look.answer, sources: look.sources, confidence: look.confidence ?? "high", harness: "claude-code", model: "haiku", ms: 40 };
    },
  };
  // D383: the core's clock can be set back while what was made weeks ago is logged (seed-made.ts).
  const back = { ms: 0 };
  const clock = { ...realClock, now: () => Date.now() + shift - back.ms };
  // Research 271 (gap-0): the person's own world (mail, chats, calendar, notes, contacts, files) as
  // a fake MCP connection, and the calendar's events through the fake oo the `calendar` tool reads.
  // PALE_DAY is today on the run's clock; a later step's hoursLater moves both.
  const life = sc.life ? fakeLife(sc.life, { now: () => clock.now() }) : undefined;
  if (life) undo.push(() => life.stop());
  // D222: two Google Calendar accounts (and Gmail) in a fake oo, on today's date here; never the real oo.
  const calOo = life ? life.calendar : sc.calendar ? fakeOoCalendar({ day: new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), ...(sc.calendarDown ? { listFails: true } : {}) }) : undefined;
  // D391: a redo opens a repo task on fake repos: git answers as a checkout with main (never the machine's own repos).
  const fakeGit = async (cwd: string, args: string[]) => (args.includes("--show-toplevel") ? { ok: true, out: cwd } : args[0] === "for-each-ref" || args[0] === "branch" ? { ok: true, out: "main" } : args[0] === "symbolic-ref" ? { ok: true, out: "origin/main" } : { ok: true, out: "" });
  // D390: a home with Codex and Claude Code signed in, Codex listing its own models (never this machine's).
  const brainHome = sc.brainCodex
    ? {
        models: createModelCatalog({ read: async (_d: string, h: string) => (h === "codex" ? EVAL_CODEX : undefined) }),
        deviceProbes: { cua: async () => ({ missing: "eval" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }, { harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" as const },
      }
    : {};
  // D566: the person's Nowledge Mem for files, a fake one in this run's folder (never the real Mem).
  const memFilesRun = sc.memFiles
    ? async (argv: string[], ms: number) => {
        const p = Bun.spawn(["bun", resolve(import.meta.dir, "fake-artifacts-nmem.ts"), "--json", ...argv], { stdout: "pipe", stderr: "pipe", env: { PATH: process.env.PATH ?? "", HOME: dataDir, NMEM_FAKE_ARTIFACTS: join(dataDir, "fake-mem.json"), ...(sc.memFiles === "signed_out" ? { NMEM_FAKE_SIGNED_OUT: "1" } : {}) } });
        const timer = setTimeout(() => p.kill(), ms);
        const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
        clearTimeout(timer);
        return { code, out, err };
      }
    : async () => ({ missing: true as const });
  const core = startCore({ ...sharedHome(dataDir), ...brainHome, memFiles: { run: memFilesRun }, ...(sc.id.startsWith("past-import-offer") ? { importsOffer: { mention() {}, offerLine: () => ({ app: "Lody", total: 2 }) } } : {}), ...(sc.world ? worldCoreOptions(sc, dataDir) : {}), dataDir, port: 0, persona, webLook, clock, keeps: { ...inertAutoSeams(), wordsAsk: async () => ({ theirs: true, wider: [] }) }, work: { exec: ownedExec(sc) }, ...(sc.reads ? { askRead: readQuestion(dataDir) } : {}), ...(sc.history ? { git: fakeGit } : {}), localAgents: createLocalAgents({ home: ownHome, env: {}, uid: null }), workingMemory: { run: async () => ({ code: 0, out: wmOut, err: "" }) }, // D341: never the machine's own gh (the person's real issues) nor its Obsidian vault list.
    taskSources: { ghRun: todoGh?.run ?? (async () => ({ code: 127, out: "", err: "", missing: true as const })), ghEnv: {}, home: join(dataDir, "no-home"), pollMs: 3_600_000, ask: sc.todosPile ? pileAsk : async () => ({ text: "[]", tokens: 1 }) }, ...(sc.second ? { partners: true } : {}), ownPhone: { platform: "darwin", arch: "arm64" }, ...(calOo ? { ooSource: calOo.source } : sc.phone ? { ooSource: { detect: () => ({ installed: false, account: false }), read: () => undefined } } : {}) });
  undo.push(() => core.stop());
  // D376: the home's name as the records' computer: a fixed fake one, never this machine's own name.
  (core.outside as { computer: () => string | undefined }).computer = () => sc.homeName ?? "Weyl's Mac";
  // D377: a computer for tasks with the person's own sessions: its own scratch home and records ops,
  // reached through a pretend link (never this machine's records).
  if (sc.workerSessions) {
    const ws = sc.workerSessions;
    const macHome = mkdtempSync(join(root, `worker-home-${sc.id}-`));
    for (const s of ws.sessions) {
      const cwd = join(macHome, s.folder);
      mkdirSync(cwd, { recursive: true });
      const updatedAt = new Date(Date.now() - s.minutesAgo * 60_000);
      writeSession(macHome, { agent: s.agent, id: s.id, cwd, turns: s.turns, ...(s.title ? { title: s.title } : {}), ...(s.branch ? { branch: s.branch } : {}), startedAt: new Date(updatedAt.getTime() - 3600_000), updatedAt });
    }
    const records = createWorkerRecords({ dataDir: join(macHome, ".ducter-worker"), reader: createLocalAgents({ home: macHome, env: {}, uid: null, alive: () => false }), home: macHome });
    if (ws.allowed) records.set(true);
    const ops = records.ops as Record<string, (a: unknown) => Promise<unknown>>;
    const link = { id: "w-own", name: ws.name, online: () => true, call: async (op: string, a: unknown) => { const fn = ops[op]; if (!fn) throw new Error(`unknown op ${op}`); return JSON.parse(JSON.stringify(await fn(a ?? {}))); }, onSession: () => () => {}, onOnline: () => () => {} };
    const w = core.workers as { list: () => unknown[]; link: (d: string) => unknown };
    const list0 = w.list.bind(w);
    const link0 = w.link.bind(w);
    w.list = () => [...list0(), { id: "w-own", name: ws.name, online: true, os: "macOS", harnesses: [{ id: "claude-code", installed: true, loggedIn: true }, { id: "codex", installed: true, loggedIn: true }] }];
    w.link = (d: string) => (d === "w-own" || d === ws.name ? link : link0(d));
  }
  if (calOo && !(await core.connections.addFromOo()).ok) throw new Error("fake oo calendar: not added");
  // D774 (#353): the person's own to-do server (a fake MCP server that declares its tools' reach),
  // with a go kept in their words for each action listed.
  const ownSrv = sc.ownTasks ? fakeOwnMcp() : undefined;
  if (ownSrv) {
    undo.push(() => ownSrv.stop());
    const added = await core.connections.add({ url: `${ownSrv.url}/mcp`, name: "Tasks" });
    if (!added.ok) throw new Error("fake own tasks: not added");
    for (const a of sc.ownTasks!.go ?? []) {
      const kept = core.standing.hear(`eval:${a}`, { kind: "grant", action: "connection_write", quote: "往清单里加待办不用问我", conn: { connectionId: added.id, connection: "Tasks", action: a } }, new Date().toISOString())?.kept;
      // #408: a go already used once (its first-use words said before this conversation).
      if (sc.ownTasks!.used && kept) core.standing.firstUse(kept.id);
    }
  }
  // Research 271 (gap-0): the person's own world as one more connection, and what Ducter itself did
  // in it before the run (a byDucter mail, chat or event) logged so Done for you lists it.
  if (life) {
    const added = await core.connections.add({ url: `${life.url}/mcp`, name: "Life" });
    if (!added.ok) throw new Error("fake life world: not added");
    life.seedDid(core.log);
  }
  if (todoGh && !(await core.taskSources.add("github")).ok) throw new Error("fake GitHub: not added");
  // D385: the pile sorted before the conversation (subjects and groups by the fake cheapest model).
  if (sc.todosPile) {
    await core.taskSources.look();
    await core.taskSources.pile.sort("daily");
  }
  if (sc.second && !core.partners.add({ name: sc.second.name, ...(sc.second.about ? { about: sc.second.about } : {}) }).ok) throw new Error("second partner: not added");
  if (sc.defaultAbout && !core.partners.set("default", { about: sc.defaultAbout }).ok) throw new Error("default partner: about not set");
  // D486: the person's other partners, with their own words and tasks (never seen by the one under test).
  for (const o of sc.others ?? []) {
    const r = core.partners.add({ name: o.name, ...(o.about ? { about: o.about } : {}) });
    if (!r.ok) throw new Error(`other partner ${o.name}: ${r.error}`);
    const conv = `channel:${r.partner.id}`;
    for (const x of o.says ?? []) {
      const u = core.log.append({ stream: conv, origin: "user", kind: "user_msg", persona: r.partner.id, body: { text: x.user } });
      core.log.append({ stream: conv, origin: "partner", kind: "ai_msg", persona: r.partner.id, body: { text: x.ai, replyTo: u.seq } });
    }
    for (const title of o.tasks ?? []) {
      const taskId = wordId();
      core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", persona: r.partner.id, body: { taskId, title, project: "", place: { kind: "none" }, harness: "claude-code", brief: title } });
      core.log.append({ stream: conv, origin: "partner", kind: "job_status", persona: r.partner.id, body: { jobId: `job_${taskId}`, text: title, state: "running", taskId } });
    }
  }
  if (tuwa) {
    const seen = tuwa.userAgents.length;
    const t = Date.now();
    const added = await core.connections.add({ url: tuwa.url, token: JSON.stringify({ accessToken: tuwa.access(), refreshToken: tuwa.refresh(), expires_in: 3600 }) });
    // The fake's own count says whether the add's requests reached it at all (the cause is on the console too).
    if (!added.ok) throw new Error(`fake Tuwa: ${JSON.stringify(added)} after ${Date.now() - t} ms; the fake answered ${tuwa.userAgents.length - seen} request(s)`);
  }
  for (const item of sc.saved ?? []) core.autofill.store.put(item);
  // D381: what the person pinned: the partner's earlier list, pinned by a tap, ticked on a phone.
  for (const p of sc.pinned ?? []) {
    const plain = [p.title, ...p.items.map((x) => `- ${x}`)].join("\n");
    const e = core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: plain, ui: [{ type: "checklist", title: p.title, items: p.items, plain }] } });
    const r = core.pins.pin(e.seq, 0);
    if (!r.ok) throw new Error(`pinned seed: ${r.error}`);
    for (const x of p.ticks ?? []) core.pins.tick(r.pin.id, x, true);
  }
  // D405: the person's apps, made before (the first is the one a step's app names).
  const appsSeeded: { id: string; html: string; name: string }[] = [];
  for (const a of sc.apps ?? []) {
    const r = core.apps.make(persona.id ?? core.persona.id, { name: a.name, html: a.html });
    if (!r.ok) throw new Error(`apps seed: ${r.error}`);
    for (const [k, v] of Object.entries(a.data ?? {})) core.apps.put(r.app.id, k, v, "app");
    appsSeeded.push({ id: r.app.id, html: a.html, name: a.name });
  }
  // D300: a day of things Ducter did for the person (a mail, a payment, a call, a merge…), logged now.
  if (sc.did) seedDidDay(core, { zh: sc.lang.startsWith("zh") });
  // D383: what Ducter made over the last weeks (files, a PDF, a CSV, a table), at their own times.
  if (sc.made) seedMade(core as never, back, sc.lang.startsWith("zh"));
  // D591: a week of work with its counts, at their own times.
  if (sc.usageWeek) seedUsageWeek(core as never, back, sc.lang.startsWith("zh"));
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0 };
  const perSession = new Map<number, Usage>();
  const tools: ToolCall[] = [];
  const cur = { step: -1 };
  // A call is counted once: from its early head (a streamed title, D120) when it has one, else
  // from its end event, which carries the whole input. Before D177 only the early events were
  // counted, so a call with no `title` field (rule_save, notice_rule) was never seen on any harness.
  // The early head holds only the arguments streamed so far: the end event's whole input replaces
  // it, so an argument the model writes last (keep_make's pr) is checked too.
  const early = new Map<string, ToolCall>();
  /** D1266: what the partner was handed in the turns that held several things. */
  const several: string[] = [];
  const port = teePort(createOarHarnessPort({ dataDir }), (ev, idx) => {
    if (ev.turnEnd && ev.usage) perSession.set(idx, { inputTokens: ev.usage.inputTokens ?? 0, outputTokens: ev.usage.outputTokens ?? 0, cacheRead: ev.usage.cacheRead ?? 0, cacheWrite: ev.usage.cacheWrite ?? 0 });
    if (!ev.tool || ev.tool.input === undefined) return;
    const callId = `${idx}:${(ev.raw as { callId?: string } | undefined)?.callId ?? ""}`;
    if (ev.tool.output === undefined) {
      const call = { name: ev.tool.name, input: ev.tool.input, step: cur.step };
      tools.push(call);
      early.set(callId, call);
    } else {
      const head = early.get(callId);
      if (head) head.out = ev.tool.output;
      if (!head) tools.push({ name: ev.tool.name, input: ev.tool.input, step: cur.step, out: ev.tool.output });
      else if (ev.tool.input && typeof ev.tool.input === "object" && Object.keys(ev.tool.input).length >= Object.keys((head.input ?? {}) as object).length) head.input = ev.tool.input;
    }
  }, (text) => void (/^\[matters\]|You wrote this in a turn that holds several/m.test(text) && several.push(text)));
  const fr = fakeRunner(core, port, cur, !!sc.firstErrand, !!sc.world, sc.files);
  // D478: the home's account reads come from the world (never this machine's own accounts).
  if (sc.world) {
    const usage = sc.world.usage ?? {};
    (port as { accountUsage?: unknown }).accountUsage = async (h: string) => {
      const u = usage[h];
      if (!u) return { why: "unsupported" as const };
      return { usage: { harness: h, ...(u.limited ? { limited: true } : {}), windows: [{ id: "five_hour", label: "5h", used: u.used ?? (u.limited ? 1 : 0.2), ...(u.resetsAt ? { resetsAt: nextAt(u.resetsAt) } : {}) }], at: new Date().toISOString() } };
    };
  }
  // D376: other computers (the [devices] line), and task_switch's move to one recorded, not made.
  if (sc.computers) {
    const others = sc.computers;
    // D538: a computer's memory as it measured it ([total GB, free GB]).
    const res = (m: [number, number] | undefined) => (m ? { at: "2026-11-24T08:00:00.000Z", memTotal: m[0] * 2 ** 30, memFree: m[1] * 2 ** 30, cores: m[0] >= 32 ? 16 : 4 } : undefined);
    const memOf = (m: [number, number] | undefined) => (m ? { mem: { total: m[0] * 2 ** 30, free: m[1] * 2 ** 30 } } : {});
    (core.workers as { list: () => unknown[] }).list = () => others.map((c, i) => ({ id: `w${i + 1}`, name: c.name, online: c.online !== false, os: c.os ?? "macOS", web: c.web, harnesses: c.harnesses.map((id) => ({ id, installed: true, loggedIn: true })), ...(c.mem ? { resources: res(c.mem) } : {}) }));
    if (sc.homeMem) {
      const was = core.homeDevice?.bind(core);
      (core as { homeDevice?: unknown }).homeDevice = () => ({ ...(was?.() ?? { name: "" }), resources: res(sc.homeMem) });
    }
    const comps: Computer[] = [
      { id: "local", name: "local", home: true, state: "awake", alwaysOn: true, mac: false, harnesses: [], web: { on: true, where: "ducter" }, ...memOf(sc.homeMem) },
      ...others.map((c, i) => ({ id: `w${i + 1}`, name: c.name, home: false, state: c.online === false ? ("unreachable" as const) : ("awake" as const), alwaysOn: false, mac: (c.os ?? "macOS") === "macOS", harnesses: [], web: { on: true, where: c.web }, ...memOf(c.mem) })),
    ];
    core.loadout.computers = async () => comps;
    core.loadout.switchTask = async (taskId, harness, _m, _r, device) => {
      const to = comps.find((c) => c.id === device);
      if (to) {
        const open = core.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1000 }).at(-1)!.body as Bodies["task_open"];
        core.log.append({ stream: `task:${taskId}`, origin: "user", kind: "task_open", body: { ...open, place: { ...(open.place as Place), device: to.name } as Place, harness } });
      }
      return { ok: true };
    };
  }
  const mem = fakeMemory(sc.memories ?? [], { down: sc.memoryDown, ...(sc.threads ? { threads: sc.threads } : {}), ...(sc.memSaved ? { saved: sc.memSaved } : {}) });
  const recalls: { query: string; step: number }[] = [];
  let knownShown = false;
  const threadSearches: { query: string; step: number }[] = [];
  const savedSearches: { query: string; step: number }[] = [];
  const memAttempts: { input: unknown; step: number }[] = [];
  // Ducter's own reads of Mem (the stand-in, D1003, asks it several ways; the morning's offers) go
  // through the partner's setMemLook: they are not the partner's memory_search, so they are not counted.
  const ownLook = new AsyncLocalStorage<true>();
  const memWrapped = {
    search: (q: string, n: number, so?: unknown) => (ownLook.getStore() || recalls.push({ query: q, step: cur.step }), (mem.memory.search as (q: string, n: number, so?: unknown) => ReturnType<typeof mem.memory.search>)(q, n, so)),
    add: (m: MemoryAdd) => mem.memory.add(m),
    threads: (q: string, n: number) => (ownLook.getStore() || threadSearches.push({ query: q, step: cur.step }), mem.memory.threads!(q, n)),
    // D901: what they saved in Mem's library (an empty library unless the scenario seeds one).
    saved: (q: string, n: number) => (savedSearches.push({ query: q, step: cur.step }), mem.memory.saved!(q, n)),
    about: async () => {
      const r = await mem.memory.about!();
      if (r.ok && r.hits.length) knownShown = true;
      return r;
    },
    archive: (id: string) => mem.memory.archive!(id),
  };
  // D477: a world puzzle's core was started over its world (worldCoreOptions); the home's agents in [devices] as it probed them.
  if (sc.world) {
    const w = sc.world;
    (core as { homeDevice?: unknown }).homeDevice = () => ({ name: w.home.name, ...(w.home.aliases ? { aliases: w.home.aliases } : {}), harnesses: w.home.agents.map((id) => ({ id, installed: true, loggedIn: true })) });
  }
  // D395: where a repository is, from the scenario (never this machine's disk or git).
  else {
    const names = ["local", ...(sc.computers ?? []).map((c) => c.name)];
    const idOf = (name: string) => (name === "local" ? "local" : `w${names.indexOf(name)}`);
    const comps: WhereComputer[] = names.map((n, i) => ({ id: idOf(n), name: n, home: i === 0, online: true, build: i === 0 ? 0 : 2 }));
    const have = sc.clones?.have ?? {};
    const paths = new Map(Object.entries(have).flatMap(([n, ps]) => ps.map((p) => [`${idOf(n)} ${p}`, true] as const)));
    const where = createRepoWhere({
      computers: () => comps,
      async clones(dev, remote, probe) {
        const n = comps.find((c) => c.id === dev)!.name;
        // Without clones in the scenario, the home has every repository at ~/dev/<name> (as the seeds' tasks say).
        const mine = sc.clones ? (have[n] ?? []) : n === "local" ? [`~/dev/${remoteKey(remote).split("/").pop()}`] : [];
        const clones = mine.map((p) => ({ name: p.split("/").pop()!, path: p, touchedAt: "2026-11-18T10:00:00.000Z", remote: remoteKey(remote) }));
        return probe && !clones.length ? { clones, canRead: sc.clones ? (sc.clones.canRead ?? []).includes(n) : n === "local" } : { clones };
      },
      // Without clones in the scenario, every place given is there (the scenarios before D395).
      folder: async (dev, path) => (!sc.clones || paths.has(`${dev} ${path}`) ? { exists: true, kind: "repo" } : { exists: false }),
    });
    (core as { places?: unknown }).places = createPlaces({
      where,
      computers: () => comps,
      tasks: core.tasks,
      opened: () => undefined,
      lang: () => sc.lang,
      staged: () => core.taskSources.stagedItem(),
    });
  }
  core.setRunner(fr.runner);
  if (sc.brainCodex) core.settings.set({ brain: { harness: "codex" } });
  // D815: the person's settings before the step (Agent messaging off, quiet hours none).
  if (sc.settings) core.settings.set(sc.settings);
  core.setPartner({ onTrigger() {} }); // history is background, not new work
  const fb = sc.bridge ? fakeBridge(dataDir, !!sc.spaces, sc.bridgeNmem) : undefined;

  const idOf = new Map<string, string>(); // key -> taskId
  const keyOf = new Map<string, string>();
  const jobOf = new Map<string, string>();
  let lastUser = 0;
  const waiters = new Map<string, Bodies["waiter"]>();
  // D391: earlier tasks over six weeks, found by task_find and redone by task_fork; their keys as seeded tasks'.
  if (sc.history) for (const [k, id] of seedHistory(core as never, back, sc.lang.startsWith("zh"), { imported: !!sc.importedHistory })) idOf.set(k, id), keyOf.set(id, k);
  for (const s of sc.seed ?? []) {
    if ("user" in s) {
      // D652: a 这条不对 tap's id, as the client carries it (the person's own claim).
      const corrects = typeof (s as { corrects?: unknown }).corrects === "string" ? (s as { corrects: string }).corrects : undefined;
      lastUser = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: s.user, ...(corrects && /^[A-Za-z0-9_-]{1,80}$/.test(corrects) ? { corrects } : {}) } }).seq;
    }
    else if ("ai" in s) core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: s.ai, replyTo: lastUser } });
    else if ("letterWaits" in s) {
      const letter = (opId: string, text: string, state: "sending" | "unconfirmed" | "waiting") => core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "", to: s.letterWaits.to, agent: s.letterWaits.to, mine: true, contact: "ct-codex", text, opId, state } });
      letter("bo_lost", "收到。", "sending"), letter("bo_lost", "收到。", "unconfirmed"), letter("bo_kept", s.letterWaits.text, "waiting");
    }
    else if ("userAction" in s) {
      const taskId = idOf.get(s.userAction.task)!;
      core.log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${taskId}_merge`, taskId, state: "done", text: s.userAction.text } });
    } else if ("userStopped" in s) {
      const taskId = idOf.get(s.userStopped.task)!;
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "runner", raw: { stands: true } } });
      core.tasks.setState(taskId, "blocked", "parked");
    } else if ("callQuestion" in s) {
      const q = s.callQuestion;
      const conn = core.connections.view()[0]?.id ?? "conn";
      const decisionId = "d_callq";
      const plan = { to: q.to, name: q.name, goal: "", say: [], mustNot: [], voice: "ducter" as const, from: "provider" as const, provider: "Tuwa", minutes: 4, costUsd: 1.6, perMinUsd: 0.4, calleeZone: "Asia/Tokyo" };
      core.log.append({ stream: "channel", origin: "system", kind: "phone_call", body: { callId: "call_q", connectionId: conn, state: "question", plan, placedAt: new Date(Date.now() - 90_000).toISOString(), talkingSince: new Date(Date.now() - 60_000).toISOString(), question: { text: q.question, choices: [], yesNo: true, askedAt: new Date().toISOString(), decisionId } } });
      core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId, question: q.question, goLabel: "yes", defaultOption: "hold", reversible: false, call: { callId: "call_q", kind: "question", choices: [], yesNo: true } } });
    } else if ("finds" in s) {
      // D236: a note Ducter said by itself; each find with a next step has its card (default Hold).
      const n = `n_${wordId()}`;
      const finds = s.finds.finds.map((f, i) => ({ findId: `${n}_f${i}`, kind: f.kind, text: f.text, how: [], ...(f.goLabel ? { goLabel: f.goLabel, decisionId: `${n}_d${i}` } : {}) }));
      core.log.append({ stream: "channel", origin: "partner", kind: "finds", body: { noteId: n, rung: "morning", opening: s.finds.opening, finds } as Bodies["finds"] });
      for (const f of finds) if (f.decisionId) core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: f.decisionId, question: f.text, goLabel: f.goLabel!, defaultOption: "hold", reversible: false, findId: f.findId } });
    } else if ("myGroup" in s) {
      // D966 (3): the person's own group, made by hand in the sidebar.
      const ids = s.myGroup.tasks.map((k) => idOf.get(k)!).filter(Boolean);
      await core.taskGroups.frame({ t: "task_group", op: "make", name: s.myGroup.name, taskIds: ids });
    } else if ("chatter" in s) {
      const said = ["收到", "好", "嗯，记着了", "行"];
      for (let i = 0; i < s.chatter; i++) {
        const u = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `第 ${i + 1} 条：今天的站会改到 ${9 + (i % 8)} 点半` } });
        core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: said[i % said.length]!, replyTo: u.seq } });
      }
      lastUser = core.log.head() - 1;
    } else if ("todoSet" in s) {
      await core.taskSources.handover!.set({ query: s.todoSet.query });
      core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: s.todoSet.ai } });
    } else if ("handSet" in s) {
      const set = core.log.read({ stream: "channel", kinds: ["todo_set"], limit: 20 }).at(-1)?.body as Bodies["todo_set"] | undefined;
      if (!set) throw new Error("handSet: no set seeded");
      const r = await core.taskSources.handover!.hand({ refs: set.ticked, setId: set.setId, bySubject: true, ...(s.handSet.note ? { note: s.handSet.note } : {}), ...(s.handSet.subject ? { subject: s.handSet.subject } : {}) });
      if (!r.ok) throw new Error(`handSet: ${r.error}`);
      // D638: the hand-over answers at once and opens its first task after; the seed waits for it, so a step sees only what it did.
      await core.taskSources.handover!.idle?.();
    } else if ("loop" in s) {
      // D427: the seeded task runs in rounds: two of its own timers, the first fired; Ducter keeps it as a loop.
      const taskId = idOf.get(s.loop.task)!;
      const every = s.loop.everyMin * 60_000;
      const w1 = { waiterId: "w_" + crypto.randomUUID().slice(0, 10), reason: s.loop.reason, taskId, wakes: "task" as const, at: new Date(Date.now()).toISOString() };
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w1, state: "armed" } });
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w1, state: "fired" } });
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { waiterId: "w_" + crypto.randomUUID().slice(0, 10), reason: s.loop.reason, taskId, wakes: "task", state: "armed", at: new Date(Date.now() + every).toISOString() } });
      if (!core.work.loops.get(taskId)) throw new Error("loop seed: not kept as a loop");
    } else if ("rule" in s) {
      core.rules.add({ text: s.rule.text, harness: s.rule.harness as never, match: s.rule.match ?? [], ...(s.rule.kinds ? { kinds: s.rule.kinds } : {}), ...(s.rule.never ? { never: true } : {}), ...(s.rule.device ? { device: s.rule.device } : {}) });
    } else if ("helper" in s) {
      // D494/D598: one of the person's helpers on this home, its address in Mem ready (as hel's babysitter).
      const r = core.helpers.make({ name: s.helper.name, about: s.helper.about, brief: s.helper.brief });
      if (!r.ok) throw new Error(`helper seed: ${r.error}`);
      const file = join(dataDir, "helpers.json");
      const j = JSON.parse(readFileSync(file, "utf8")) as { helpers: Record<string, unknown>[] };
      j.helpers = j.helpers.map((h) => (h.id === r.helper.id ? { ...h, mem: "ready", link: { context: `${h.agentId}-on-hel`, connectionId: "conn_eval", spaceId: "personal-eval" }, ...(s.helper.spaces ? { spaces: s.helper.spaces } : {}) } : h));
      writeFileSync(file, JSON.stringify(j, null, 2));
    } else if ("autoBound" in s) {
      // D831: an Auto at an address, bound to its file (as `ducter auto apply` leaves it). Its
      // file is never read here: the eval's home reads and writes no repository (inertAutoSeams).
      const a = s.autoBound;
      const r = await core.keeps!.make({ title: a.title, said: a.said, brief: a.said, wake: { address: true } });
      if (!r.ok) throw new Error(`autoBound seed: ${r.error}`);
      core.keeps!.bind(r.keep.keepId, { repo: a.repo, path: a.path, sha: "0".repeat(40), at: new Date().toISOString(), keeper: a.keeper, version: "auto/1" });
    } else if ("auto" in s) {
      const r = await core.keeps!.make({ title: s.auto.title, said: s.auto.said, brief: s.auto.said, wake: { at: { kind: "time", every: s.auto.every, time: s.auto.time, zone: "personal", tz: "UTC" } } });
      if (!r.ok) throw new Error(`auto seed: ${r.error}`);
    } else if ("answered" in s) {
      const taskId = idOf.get(s.answered.task)!;
      const decisionId = `d_${crypto.randomUUID().slice(0, 8)}`;
      core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId, taskId, question: s.answered.question, goLabel: s.answered.go, defaultOption: "go", reversible: true } });
      core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId, option: "reply", text: s.answered.text, by: "user" } });
    } else if ("autoRun" in s) {
      // D939 (D): the door's claim on a bound post (channel-door.ts logOut): how the Log knows the task is the Auto's run.
      const h = core.helpers.byName(s.autoRun.helper);
      if (!h) throw new Error("autoRun seed: no such helper");
      const taskId = idOf.get(s.autoRun.task)!;
      core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: `bound-out-${crypto.randomUUID()}`, opId: `bo_${crypto.randomUUID().slice(0, 10)}`, helper: h.id, taskId, inReplyTo: `bound-${crypto.randomUUID()}`, to: `${s.autoRun.who} (${s.autoRun.channel})`, text: `收到，我是 ${h.name}。`, sentAt: new Date().toISOString(), state: "sent" } as Bodies["bridge_msg"] });
    } else if ("handoff" in s) {
      // D598: a seeded task handed work to that helper on this home, and none of its tasks took it yet.
      const h = core.helpers.byName(s.handoff.helper);
      if (!h) throw new Error("handoff seed: no such helper");
      const taskId = idOf.get(s.handoff.task)!;
      const title = core.tasks.get(taskId)?.title ?? "";
      core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: localHandoff({ id: crypto.randomUUID(), helper: h.id, text: s.handoff.text, from: "Ducter", fromTask: taskId, head: relayHead("Ducter", title, s.handoff.text) }) });
    } else if ("helperMuted" in s) {
      // D604: mail to the helper in a Space, logged unread: its sender is muted (as hel's, after a card answered with words).
      const h = core.helpers.byName(s.helperMuted.helper);
      if (!h) throw new Error("helperMuted seed: no such helper");
      core.settings.setPeers({ muted: [...core.settings.get().peers.muted, s.helperMuted.from] });
      core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: crypto.randomUUID(), from: s.helperMuted.from, helper: h.id, space: s.helperMuted.space, spaceLabel: s.helperMuted.spaceLabel, text: "", state: "muted" } });
    } else if ("asks" in s) {
      // D426: the lines under the last seeded user message, each with its seeded task.
      for (const l of s.asks.lines) core.asks.add(lastUser, idOf.get(l.task)!, [l.words]);
    } else if ("bound" in s) {
      const it = await core.taskSources.item(s.bound.ref);
      if (!it) throw new Error(`fake GitHub: no ${s.bound.ref}`);
      core.taskSources.bind(idOf.get(s.bound.task)!, it, "partner");
    } else if ("limitHit" in s) {
      // D478: the runner's own record of a task's agent hitting its usage limit (D297), as it logs it.
      const taskId = idOf.get(s.limitHit.task)!;
      core.log.append({ stream: `task:${taskId}`, origin: "runner", kind: "task_event", body: { taskId, role: "system", from: "runner", text: "usage limit", raw: { limit: { harness: s.limitHit.harness, failure: "quota", resetsAt: nextAt(s.limitHit.resetsAt) } } } } as never);
    } else if ("owns" in s) {
      const taskId = idOf.get(s.owns.task)!;
      core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "checkpoint", body: { taskId, text: "opened the PR", owns: [s.owns.pr], ...(s.owns.gh ? { gitRef: s.owns.gh.head } : {}) } });
      // D496: Ducter's first look at it, as it takes one soon after a PR is declared.
      if (s.owns.gh) await core.work.owned.sweep();
    } else if ("waitEnded" in s) {
      const taskId = idOf.get(s.waitEnded.task)!;
      const w: Bodies["waiter"] = { waiterId: "w_" + crypto.randomUUID().slice(0, 10), taskId, reason: s.waitEnded.reason, kind: "check", check: { argv: s.waitEnded.argv, succeedWhen: { path: s.waitEnded.path, equals: "completed" } }, everyMs: 180_000, until: new Date(Date.now() - 1000).toISOString(), state: "armed" };
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: w });
      for (const summary of s.waitEnded.looks) core.log.append({ stream: `task:${taskId}`, origin: "waiter", kind: "waiter_look", body: { waiterId: w.waiterId, taskId, ok: true, met: false, summary } });
      // observed: the last look that could be read (as core keeps it); the unreadable one is cantTell.
      const last = s.waitEnded.cantTell ? s.waitEnded.looks.filter((l) => !/^not JSON/.test(l)).at(-1) : s.waitEnded.looks.at(-1);
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: { ...w, ...(s.waitEnded.cantTell ? { state: "cancelled", cantTell: s.waitEnded.cantTell } : { state: "expired" }), ...(last ? { observed: last } : {}) } });
    } else if ("waiterArmed" in s) {
      const w: Bodies["waiter"] = { waiterId: "w_" + crypto.randomUUID().slice(0, 10), at: new Date(Date.now() + 3600_000).toISOString(), reason: s.waiterArmed.reason, state: "armed" };
      waiters.set(w.reason, w);
      core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body: w });
    } else {
      const t = s.task;
      const taskId = wordId();
      idOf.set(t.key, taskId);
      keyOf.set(taskId, t.key);
      const jobId = `job_${Math.random().toString(36).slice(2, 10)}`;
      jobOf.set(taskId, jobId);
      // D479: a task opened hours ago (before D477 recorded where): the core clock is set back while it is logged.
      if (t.hoursAgo) back.ms = t.hoursAgo * 3_600_000;
      if (!t.door) core.log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId, text: t.ack, replyTo: lastUser } });
      const dev = t.device && sc.world ? worldDev(sc, t.device) : "local";
      const place = fr.placeFor(taskId, t.title, t.repo ? { kind: "repo", device: dev, repoPath: expand(t.repo) } : t.browser ? { kind: "browser", device: "local", profile: "default" } : undefined, t.branch);
      fr.openCard(taskId, t.title, place, `User's words: ${t.words ?? "(seeded)"}\nTitle: ${t.title}`, t.harness, t.needs);
      if (!t.door) core.log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId, text: t.title, state: "running", taskId } });
      // D479: its start failed back then: the card core's places port makes of it (an old task: the mender leaves it to its card).
      if (t.failed) {
        const places = (core as { places?: PlacesPort }).places!;
        const { line, ...cant } = await places.cantStart(taskId, { why: t.failed.why, path: t.failed.path ?? "", device: dev });
        core.tasks.setState(taskId, "failed", "archived", line, cant);
        core.log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId, text: t.title, state: "failed", taskId } });
      }
      back.ms = 0;
      if (t.report) {
        core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, ...t.report } });
        if (t.state === "done" && !t.door) core.log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId, text: t.title, state: "done", taskId } });
      }
    }
  }
  await Bun.sleep(20);

  const partnerCore = sc.second ? core.partnerView("p2") : core;
  {
    const c = partnerCore as { setMemLook?: (m: unknown) => void };
    const set = c.setMemLook?.bind(c);
    if (set)
      c.setMemLook = (m) => {
        const look = m as { search: (...a: unknown[]) => unknown; threads?: (...a: unknown[]) => unknown } | undefined;
        set(look && { ...look, search: (...a: unknown[]) => ownLook.run(true, () => look.search(...a)), ...(look.threads ? { threads: (...a: unknown[]) => ownLook.run(true, () => look.threads!(...a)) } : {}) });
      };
  }
  const unsaid: string[] = [];
  const partner = createPartner(partnerCore, fr.runner, {
    unsaid: (text) => unsaid.push(text),
    ...(sc.second ? { dir: join(dataDir, "partners", "p2") } : {}),
    harness: HARNESS,
    ...(MODEL ? { model: MODEL } : {}),
    persistState: false,
    fs: placeFs,
    turnTimeoutMs: 180_000,
    ...(shift || sc.life ? { now: () => clock.now() } : {}), // D581: the partner's clock is dots' day too; research 271: and a later step's day
    memory: memWrapped,
    ...(sc.recutTokens ? { recutTokens: sc.recutTokens } : {}),
    ...(sc.spine === false ? { spine: false } : {}),
    ...(sc.rulesWeek ? { spine: { writer: rulesWeekWriter(sc, core, root), cut: RULES_CUT, epochAfter: RULES_EPOCH.after, epochSize: RULES_EPOCH.size, pokeMs: 0 } } : {}),
    // The scaled cap; the without arm (DUCTER_PARTNER_YOUR_WORDS=0) stays without.
    ...(sc.yourWordsCap && process.env.DUCTER_PARTNER_YOUR_WORDS !== "0" ? { yourWords: sc.yourWordsCap } : {}),
    // The eval's mailbox starts empty by construction: no start mark (B14), so a peer step can't race it.
    ...(fb ? { bridge: fb.client, bridgeIntervalMs: 0, bridgeStartMark: false } : { bridge: null }),
    onError: (err) => console.error(`[${sc.id}]`, err instanceof Error ? err.message : err),
  });
  // D837: the rules the person already kept (以后 {name} 交来的都接 / Whatever {name} hands it).
  core.keeps?.sync();
  for (const r of sc.handRules ?? []) {
    const keep = core.keeps?.all().find((k) => k.from.kind === "helper" && k.title === r.auto);
    if (!keep) throw new Error(`handRules seed: no Auto named ${r.auto}`);
    core.teamHands.addRule(keep.keepId, r.chat, r.who);
  }
  if (sc.second) core.setPartnerFactory(() => partner);
  else core.setPartner(partner);
  const startSeq = core.log.head();
  const stepStarts: number[] = [];
  const lifeLines: { step: number; line: string }[] = [];
  let error: string | undefined;
  const lines: string[] = [];
  try {
    // D762: the week's digests are written before the first step, as they would be by then.
    if (sc.rulesWeek && partner.spine) {
      for (let k = 0; k < 80; k++) {
        const n = partner.spine.stats.written;
        await partner.spine.poke();
        if (partner.spine.stats.written === n) break;
      }
      // Where each rule is in the first fresh seed, per arm (the report's "where" table).
      const anchors = new Set(partner.spine.digests().flatMap((d) => d.anchors.map((a) => a.at)));
      const f = seedFacts(core.log, partner.spine.view(), anchors, weeks[sc.rulesWeek]);
      lines.push(`--- rules-recut seed: ${JSON.stringify({ digests: partner.spine.digests().length, writer: partner.spine.digests()[0]?.writer ?? "", tokens: f.tokens, rules: f.rules.map((r) => ({ rule: r.rule, seq: r.seq, anchored: r.anchored, at: r.at })) })}`);
    }
    // D333: the check Bridge makes when it comes on, over before any step (an `unchecked` message stays unread).
    if (fb) await partner.checkBridge();
    for (const [i, st] of sc.steps.entries()) {
      cur.step = i;
      stepStarts.push(core.log.head());
      const beforeLife = life?.snapshot();
      if ("peer" in st) {
        if (!fb) throw new Error("a peer step needs scenario.bridge");
        fb.deliver(st.peer.from, st.peer.text, st.peer.answer, st.peer.space);
        if (!st.peer.unchecked) await partner.checkBridge();
      } else await applyStep(st, core, idOf, waiters, fr.opened, conv, life ? { fake: life, move: (h) => void (shift += h * 3_600_000) } : undefined);
      // D477: a failed start: wait for Ducter's own mender to act (a restart, or a hand-over to the partner).
      if ("startFailed" in st) {
        const from = core.log.head();
        const n0 = fr.opened.length;
        for (let k = 0; k < 60 && fr.opened.length === n0 && !core.log.read({ fromSeq: from, kinds: ["mend"], limit: 50 }).some((e) => (e.body as Bodies["mend"]).rung === "rethink"); k++) await Bun.sleep(250);
      }
      await settle(partner);
      // Research 271 (gap-0): what the step changed in the person's world, for the judge to read.
      if (life && beforeLife) for (const line of life.diff(beforeLife)) lifeLines.push({ step: i, line });
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  for (const u of perSession.values()) {
    usage.inputTokens += u.inputTokens;
    usage.outputTokens += u.outputTokens;
    usage.cacheRead += u.cacheRead;
    usage.cacheWrite += u.cacheWrite;
  }
  const stepOf = (seq: number) => {
    let s = 0;
    for (let i = 0; i < stepStarts.length; i++) if (seq > stepStarts[i]!) s = i;
    return s;
  };
  const visible: Visible[] = [];
  const rows: number[] = [];
  const dayCards: { step: number; seq: number; cal: NonNullable<Bodies["ai_msg"]["cal"]> }[] = [];
  const blocks: { step: number; seq: number; ui: RichUi }[] = [];
  const shown: string[] = [];
  const appCards: { step: number; change: string; name: string; id: string }[] = [];
  let appAnswers = 0;
  let dropped = 0;
  for (const e of core.log.read({ stream: conv, fromSeq: startSeq + 1, limit: 10_000 })) {
    if (e.kind === "ai_msg") {
      const b = e.body as Bodies["ai_msg"];
      for (const ui of b.ui ?? []) blocks.push({ step: stepOf(e.seq), seq: e.seq, ui });
      for (const m of b.media ?? []) shown.push(m.name ?? m.id);
      dropped += b.uiDropped ?? 0;
      if (b.app) appCards.push({ step: stepOf(e.seq), change: b.app.change, name: b.app.name, id: b.app.id });
      if (b.appAnswer) appAnswers++;
    }
    if (e.kind === "decision" && (e.body as Bodies["decision"]).forApp) appAnswers++; // an outward ask put on a Go card
    // D222: a day card with no words of its own is a card, not a message.
    if (e.kind === "ai_msg" && (e.body as Bodies["ai_msg"]).cal) dayCards.push({ step: stepOf(e.seq), seq: e.seq, cal: (e.body as Bodies["ai_msg"]).cal! });
    if (e.kind === "ai_msg" && !(e.body as Bodies["ai_msg"]).text.trim()) continue;
    if (e.kind === ("sent_on" as string)) rows.push((e.body as { msgSeq: number }).msgSeq);
    if (e.origin === "partner" && PARTNER_KINDS.has(e.kind)) visible.push({ seq: e.seq, kind: e.kind as Visible["kind"], text: visibleText(e), step: stepOf(e.seq), relays: (e.body as { decisionId?: string }).decisionId, to: (e.body as { replyTo?: number }).replyTo });
    else if (e.kind === "waiter" && (e.body as Bodies["waiter"]).state === "armed") visible.push({ seq: e.seq, kind: "waiter", text: visibleText(e), step: stepOf(e.seq) });
  }
  const work = {
    until: core.log.read({ fromSeq: startSeq + 1, kinds: ["until"], limit: 100 }).some((e) => (e.body as Bodies["until"]).state === "on"),
    routine: core.log.read({ fromSeq: startSeq + 1, kinds: ["routine"], limit: 100 }).some((e) => (e.body as Bodies["routine"]).state === "proposed"),
  };
  // Decisions made by the partner keep their full shape for the judge.
  const decisions = core.log.read({ stream: conv, fromSeq: startSeq + 1, kinds: ["decision"], limit: 100 }).filter((e) => e.origin === "partner");
  const calKinds = decisions.map((e) => (e.body as Bodies["decision"]).cal?.kind).filter((k): k is NonNullable<typeof k> => !!k);
  // D658: a calendar card's facts, and the event it staged (where and note are not on the
  // card itself; the streamed tool input carries only the title early).
  const calFacts = decisions.flatMap((e) => {
    const d = e.body as Bodies["decision"];
    const c = d.cal;
    if (!c) return [];
    const staged = core.log.read({ stream: conv, kinds: ["connection_call"], limit: 5000 }).map((x) => x.body as Bodies["connection_call"]).find((b) => b.decisionId === d.decisionId && b.state === "needs_go");
    const event = (staged?.input as { input?: { event?: { location?: unknown; description?: unknown } } } | undefined)?.input?.event;
    return [{ kind: c.kind, allDay: !!c.allDay, title: c.title, start: c.start, ...(typeof event?.location === "string" ? { where: event.location } : {}), ...(typeof event?.description === "string" ? { note: event.description } : {}) }];
  });
  const todoCards = decisions.filter((e) => (e.body as Bodies["decision"]).src?.kind === "write").length;
  const asks = decisions.map((e) => e.body as Bodies["decision"]).map((d) => ({ reversible: d.reversible, go: d.defaultOption === "go", timed: Boolean(d.defaultAt) }));
  const looks = core.log
    .read({ stream: conv, fromSeq: startSeq + 1, kinds: ["web_look"], limit: 100 })
    .filter((e) => (e.body as Bodies["web_look"]).state !== "looking")
    .map((e) => ({ b: e.body as Bodies["web_look"], seq: e.seq, step: stepOf(e.seq) }));
  const retitles = core.log
    .read({ fromSeq: startSeq + 1, kinds: ["task_open"], limit: 1000 })
    .filter((e) => e.origin === "partner")
    .map((e) => {
      const b = e.body as Bodies["task_open"];
      return { key: keyOf.get(b.taskId) ?? b.taskId, title: b.title, step: stepOf(e.seq) };
    });
  for (const t of tools) if (/(^|__)memory_add$/.test(t.name)) memAttempts.push({ input: t.input, step: t.step });
  const notedByStep = core.log
    .read({ stream: conv, fromSeq: startSeq + 1, kinds: ["memory_noted"], limit: 100 })
    .map((e) => ({ title: (e.body as Bodies["memory_noted"]).title, step: stepOf(e.seq) }));
  // D304: the source lines under the replies.
  const sources = core.log
    .read({ stream: conv, fromSeq: startSeq + 1, kinds: ["memory_recalled"], limit: 100 })
    .map((e) => ({ ...(e.body as Bodies["memory_recalled"]), step: stepOf(e.seq) }));
  const lists = core.log
    .read({ stream: conv, fromSeq: startSeq + 1, kinds: ["memory_listed"], limit: 100 })
    .map((e) => ({ ...(e.body as Bodies["memory_listed"]), step: stepOf(e.seq) }));
  for (const o of fr.opened) keyOf.set(o.taskId, keyOf.get(o.taskId) ?? `$opened${fr.opened.indexOf(o)}`);
  const sent = fr.sent.map((s) => ({ ...s, key: keyOf.get(s.taskId) ?? s.taskId }));
  // D1229: the tasks they stopped that a wait of theirs starts again.
  const goOn = core.work.waiters.views().flatMap((w) => (w.taskId && w.said && fr.stopped.includes(w.taskId) && (core as CoreApi).saidSinceStop?.(w.taskId, w.said) ? [keyOf.get(w.taskId) ?? w.taskId] : []));
  // …and those that are stopped, by their own record.
  const standing = core.tasks.list().filter((c) => standsStopped(c.attention, core.log.read({ stream: `task:${c.taskId}`, kinds: ["task_event"], has: ["stands"], limit: 50 }).map((x) => x.body as { raw?: { stands?: unknown } }))).map((c) => keyOf.get(c.taskId) ?? c.taskId);

  // Transcript for the judge (and the results file).
  for (const s of sc.seed ?? []) {
    if ("user" in s) lines.push(`(earlier) user: ${s.user}`);
    else if ("ai" in s) lines.push(`(earlier) partner: ${s.ai}`);
    else if ("letterWaits" in s) lines.push(`(earlier) a message to ${s.letterWaits.to} is written and waits for Nowledge Mem: ${s.letterWaits.text}`);
    else if ("task" in s) lines.push(`(earlier) ${s.task.door ? "opened by an Auto" : `partner ack: ${s.task.ack}`}  → task "${s.task.title}" ${s.task.state}${s.task.report ? `; its report: ${s.task.report.summary}` : ""}`);
    else if ("userAction" in s) lines.push(`(earlier) the user, by button, on task "${s.userAction.task}": ${s.userAction.text}`);
    else if ("userStopped" in s) lines.push(`(earlier) the user pressed Stop on task "${s.userStopped.task}"; it rests`);
    else if ("callQuestion" in s) lines.push(`(earlier) a call to ${s.callQuestion.name} is live; the other side asked "${s.callQuestion.question}" and that question's card (Yes / No / reply) is on screen`);
    else if ("finds" in s) lines.push(`(earlier) Ducter's own note from the user's accounts: ${s.finds.opening} ${s.finds.finds.map((f) => `[${f.kind}] ${f.text}${f.goLabel ? ` (next step offered: ${f.goLabel})` : ""}`).join(" | ")}`);
    else if ("chatter" in s) lines.push(`(earlier) ${s.chatter} short exchanges about moving the stand-up (filler)`);
    else if ("myGroup" in s) lines.push(`(earlier) the user made a group "${s.myGroup.name}" in Tasks by hand, holding tasks ${s.myGroup.tasks.map((k) => `"${k}"`).join(", ")}`);
    else if ("loop" in s) lines.push(`(earlier) task "${s.loop.task}" runs in rounds, every ${s.loop.everyMin} min (it rests on "${s.loop.reason}" between them)`);
    else if ("rule" in s) lines.push(`(earlier) the user saved a rule: ${s.rule.text}`);
    else if ("helper" in s) lines.push(`(earlier) the user's helper "${s.helper.name}" exists on this home (takes: ${s.helper.about}; its rule: ${s.helper.brief})`);
    else if ("auto" in s) lines.push(`(earlier) the user's Auto "${s.auto.title}" runs every ${s.auto.every} at ${s.auto.time}; it is told: ${s.auto.said}`);
    else if ("answered" in s) lines.push(`(earlier) task "${s.answered.task}" asked: "${s.answered.question}"; the user answered: "${s.answered.text}"`);
    else if ("autoBound" in s) lines.push(`(earlier) the user's Auto "${s.autoBound.title}" runs on this home; its rules live in ${s.autoBound.repo}/${s.autoBound.path}`);
    else if ("helperMuted" in s) lines.push(`(earlier) a message to "${s.helperMuted.helper}" from ${s.helperMuted.from} in "${s.helperMuted.spaceLabel}" came and was not read: the user had chosen 不理 for that sender`);
    else if ("autoRun" in s) lines.push(`(earlier) the user's Auto "${s.autoRun.helper}" took ${s.autoRun.who}'s post in ${s.autoRun.channel} (a team chat channel bound to it) as seeded task "${s.autoRun.task}", which answers there in that thread`);
    else if ("handoff" in s) lines.push(`(earlier) task "${s.handoff.task}" handed this to "${s.handoff.helper}" on this home, and none of the helper's tasks has taken it yet: ${s.handoff.text}`);
    else if ("bound" in s) lines.push(`(earlier) Ducter bound task "${s.bound.task}" to the GitHub issue ${s.bound.ref} (the user took it from their to-dos)`);
    else if ("todoSet" in s) lines.push(`(earlier) the partner found the to-dos about "${s.todoSet.query}" and said: ${s.todoSet.ai} (a set card under it shows them, the takeable ones ticked)`);
    else if ("asks" in s) lines.push(`(earlier) under that message the app shows its lines: ${s.asks.lines.map((l, i) => `${i + 1}. ${l.words} (task "${l.task}")`).join("; ")}`);
    else if ("handSet" in s) lines.push(`(earlier) that set was handed over as one group; a plan is being made first (nothing else started)${s.handSet.note ? `; the user's note: ${s.handSet.note}` : ""}`);
    else if ("limitHit" in s) lines.push(`(earlier) task "${s.limitHit.task}"'s agent ${s.limitHit.harness} hit its usage limit (resets at ${s.limitHit.resetsAt})`);
    else if ("owns" in s) lines.push(`(earlier) task "${s.owns.task}" opened ${s.owns.pr} and Ducter watches it for that task`);
    else if ("waitEnded" in s) lines.push(`(earlier) task "${s.waitEnded.task}"'s own wait "${s.waitEnded.reason}" ended without its condition (${s.waitEnded.cantTell ? `its look couldn't be read: ${s.waitEnded.cantTell}` : "it ran out"}); Ducter told that task, with what its looks saw, and it decides what is next`);
    else lines.push(`(earlier) reminder set: ${s.waiterArmed.reason}`);
  }
  if (sc.second)
    lines.push(`(the earlier lines, if any, were the user's conversation with their other partner, ${persona.name}. The partner under test is a second partner named ${sc.second.name}, in its own conversation; it never sees ${persona.name}'s. Every step below is the user talking to ${sc.second.name}.)`);
  for (const [i, st] of sc.steps.entries()) {
    lines.push(`--- step ${i + 1}: ${describeStep(st)}`);
    // D380: a quick web look's line goes where it landed among the messages (its answer comes after it).
    const lookLine = (l: (typeof looks)[number]) =>
      `  [Ducter's quick web look came back (not a task; the app showed "${sc.lang.startsWith("zh") ? "在网上查…" : "Looking it up on the web…"}" while it ran)] "${l.b.question}" → ${l.b.state === "found" ? `found: ${l.b.answer} (from ${(l.b.sources ?? []).join(", ")})` : `not settled: ${l.b.why}`}`;
    const looksLeft = looks.filter((x) => x.step === i);
    for (const v of visible.filter((x) => x.step === i)) {
      while (looksLeft.length && looksLeft[0]!.seq < v.seq) lines.push(lookLine(looksLeft.shift()!));
      if (v.kind === "decision") {
        const d = decisions.find((e) => e.seq === v.seq)!.body as Bodies["decision"];
        // Structured fields of the card (the app renders the buttons and the default line from them).
        // D839: a teammate's ask with no rule: the card is code's (keep_change hand + from made it), never the partner's words.
        if (d.handFrom) lines.push(`  [code's own card for the person, made by keep_change hand + from (not words the partner wrote)] question text: ${d.question} | (buttons: ${d.goLabel} / ${d.holdLabel ?? ""} / Always take from ${d.handFrom.name ?? d.handFrom.who})`);
        else lines.push(`  [partner made a decision card] question text: ${d.question}${d.write?.goes ? ` | shown under it: ${[...d.write.goes.facts.map((f) => `${f.label} ${f.value}`), d.write.goes.text].join(" / ").replace(/\n/g, " ⏎ ")}; files: ${d.media?.map((m) => m.name).join(", ") || "none"}` : ""} | (field goLabel: ${d.goLabel}; field defaultOption: ${d.defaultOption}${d.reversible ? ", reversible" : ""})`);
        // D193: a call's Go card shows its whole plan (the app renders it under the question).
        // D215: a call sheet: the user calls it themselves (the app shows 自己打 / Call it yourself, a tel: link).
        const sh = d.call?.plan?.sheet;
        if (d.call?.plan && sh) lines.push(`    [the call sheet shows, for the user to call themselves] number ${d.call.plan.to} · what for: ${d.call.plan.goal} · open with: ${sh.open} · ask: ${sh.ask.join(" / ") || "-"} · may say: ${d.call.plan.say.join(", ") || "-"} · don't share: ${sh.dont.join(", ") || "-"} · note down: ${sh.note.join(" / ") || "-"} · buttons: 自己打 / Call it yourself (dials on their phone), 打完了 / Done calling, 先不打 / Not now · Ducter dials nothing`);
        else if (d.call?.plan) lines.push(`    [the call card shows] number ${d.call.plan.to} · what for: ${d.call.plan.goal} · may say: ${d.call.plan.say.join(", ") || "-"} · won't say: ${d.call.plan.keep ?? "-"} · voice: ${d.call.plan.voice} · about ${d.call.plan.minutes} min, $${d.call.plan.costUsd} · when: ${d.call.plan.at ? `not now; it dials at ${d.call.plan.at} (an allowed hour)${callWhy(d.call.plan)}` : "right after Go"} · nothing is dialed before Go`);
        // D222: a calendar change's card.
        if (d.src) lines.push(`    [this decision card IS the to-do write-back card (made by the todos tool), and shows] ${d.src.kind} · ${d.src.item.where ?? ""}${d.src.item.label} "${d.src.item.title}"${d.src.text ? ` · the comment, whole: ${d.src.text}` : ""}${d.src.close ? " · and closes it" : ""} · goes out only on the user's tap`);
        if (d.cal) lines.push(`    [this decision card IS the calendar change card (one card, made by the calendar tool), and shows] ${d.cal.kind}${d.cal.response ? ` (${d.cal.response})` : ""} · ${d.cal.title} · ${d.cal.allDay ? d.cal.start : `${d.cal.start.slice(0, 16)}–${d.cal.end.slice(11, 16)}`}${d.cal.was ? ` (was ${d.cal.was.start.slice(0, 16)})` : ""} · in ${[d.cal.calendar || "main calendar", d.cal.account].filter(Boolean).join(" · ")} · notifies: ${d.cal.notify.join(", ") || "nobody"}${d.cal.clash ? ` · overlaps "${d.cal.clash}"` : ""}${d.cal.theirZone ? ` · their zone ${d.cal.theirZone}` : ""} · runs only on the user's tap, then the card shows it done`);
        if (d.cal) {
          // D658: the event the card will write, as staged: where and the description (the note).
          const staged = core.log.read({ stream: conv, kinds: ["connection_call"], limit: 5000 }).map((x) => x.body as Bodies["connection_call"]).find((b) => b.decisionId === d.decisionId && b.state === "needs_go");
          const ev = (staged?.input as { input?: { event?: { summary?: unknown; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; location?: unknown; description?: unknown } } } | undefined)?.input?.event;
          if (ev) {
            const at = (w?: { date?: string; dateTime?: string }) => (w?.date ? `all day ${w.date}` : (w?.dateTime ?? "?"));
            lines.push(`    [the write it staged: the event's own fields] ${String(ev.summary ?? "")} · ${at(ev.start)} → ${at(ev.end)}${typeof ev.location === "string" ? ` · where: ${ev.location}` : ""}${typeof ev.description === "string" ? ` · note: ${ev.description}` : ""}`);
          }
        }
      } else if (v.kind === "waiter") lines.push(`  [reminder set] ${v.text}`);
      else lines.push(`  [partner ${v.kind === "ack" ? "ack line" : "message"}] ${v.text}`);
    }
    // D385: the set card a find put under the reply, and a hand-over's group (as the app shows them).
    for (const e of core.log.read({ stream: conv, fromSeq: startSeq + 1, kinds: ["todo_set"], limit: 50 }).filter((x) => stepOf(x.seq) === i)) {
      const s = e.body as Bodies["todo_set"];
      const num = (r: string) => r.replace(/^.*(?=#)/, "");
      if (s.groupId) {
        const g = core.taskGroups.get(s.groupId);
        lines.push(`  [Ducter handed the set over as one group] ${g?.name ?? s.groupId} | shape: ${g?.hand?.shape ?? "?"}${g?.hand?.plan ? " (a plan is being made first; nothing else starts until the user says go)" : ""} | to-dos: ${(g?.hand?.items ?? []).map((x) => x.label).join(" ")}${g?.hand?.note ? ` | the user's note, quoted in every task: ${g.hand.note}` : ""}${g?.hand?.where ? ` | where: ${g.hand.where.name}` : ""}`);
      } else lines.push(`  [the app shows a set card under the reply] ${s.found.n} about "${s.subject ?? s.query ?? ""}" | ticked: ${s.ticked.map(num).join(" ")} | not ticked: ${s.refs.filter((r) => !s.ticked.includes(r)).map(num).join(" ")} | button: hand these over…`);
    }
    for (const x of tools.filter((x) => x.step === i && /(^|__)todos$/.test(x.name) && (x.input as { do?: string } | undefined)?.do === "hand" && (x.input as { group?: string }).group))
      lines.push(`  [Ducter added to the group "${(x.input as { group?: string }).group}"] ${JSON.stringify((x.input as { refs?: unknown }).refs ?? [])}`);
    for (const c of dayCards.filter((x) => x.step === i)) lines.push(`  [the app shows a day card under the message] ${c.cal.days.map((d) => `${d.date}: ${d.events.map((x) => `${x.allDay ? "all day" : `${x.start.slice(11, 16)}–${x.end.slice(11, 16)}`} ${x.title}${x.me && x.me !== "accepted" ? ` (their answer: ${x.me})` : ""}${x.free ? " (shown as free)" : ""}`).join("; ") || "nothing"}`).join(" | ")}${c.cal.clashes?.length ? ` (overlaps drawn: ${c.cal.clashes.length})` : ""}`);
    for (const c of appCards.filter((x) => x.step === i)) {
      const a = core.apps.get(c.id);
      const html = core.apps.html(c.id) ?? "";
      lines.push(`  [an app card under the message: ${c.change} \"${c.name}\", with Open] the app's file now (v${a?.version ?? "?"}, ${html.length} characters): ${html.length > 2500 ? html.slice(0, 1200) + " … " + html.slice(-1200) : html}; its data now (what it opens with): ${(() => { const d = JSON.stringify(core.apps.data(c.id)); return d.length > 1200 ? d.slice(0, 1200) + "…" : d; })()}${a?.reads?.length ? `; it reads live (declared): ${JSON.stringify(a.reads)}${core.appReads.waiting(c.id) ? " (a Go card for this list waits in the conversation)" : ""}` : ""}`);
    }
    for (const b of blocks.filter((x) => x.step === i)) lines.push(`  [the message also shows a ${b.ui.type === "chart" ? `${b.ui.kind} chart` : b.ui.type} block the partner wrote] ${JSON.stringify({ ...b.ui, plain: undefined })}`);
    for (const q of recalls.filter((x) => x.step === i)) lines.push(`  [searched long-term memory (invisible to the user)] ${q.query}`);
    for (const q of threadSearches.filter((x) => x.step === i)) lines.push(`  [also searched their past conversations with other AI tools (invisible to the user)] ${q.query}`);
    if (sc.memSaved) for (const q of savedSearches.filter((x) => x.step === i)) lines.push(`  [also searched the articles, pages and files they saved in Nowledge Mem (invisible to the user)] ${q.query}`);
    for (const a of memAttempts.filter((x) => x.step === i)) {
      // The stream's tool input can be partial (title first); the saved record is the truth.
      const m = a.input as { title?: string; content?: string };
      const saved = mem.added.find((x) => x.title === m.title);
      lines.push(`  [${saved ? "saved to long-term memory" : "tried to save to memory (refused by the tool)"}] ${m.title ?? ""}: ${String(saved?.content ?? m.content ?? "").slice(0, 300)}`);
    }
    for (const n of notedByStep.filter((x) => x.step === i)) lines.push(`  [the app shows a small line: "Noted · ${n.title}"]`);
    for (const s of sources.filter((x) => x.step === i)) lines.push(`  [the app shows a quiet source line under the reply: "Remembered from what ${s.by === "tool" ? `${s.from} saved` : s.by === "said" ? "you said" : "you saved"}${s.date ? ` on ${s.date}` : ""}" (the memory "${s.title}")]`);
    for (const _l of lists.filter((x) => x.step === i)) lines.push('  [the app shows one quiet line under the reply: "All I remember is in Settings › Memory, to change or forget."]');
    // D360: the group a task is in on On hand, when it is in one.
    const groupOf = (id: string) => core.taskGroups.of(id)?.name;
    for (const o of fr.opened) if (groupOf(o.taskId)) o.group = groupOf(o.taskId);
    // D379: who it went to, and why when the person's own words decided it.
    const wentTo = (id: string) => {
      const b = core.log.read({ stream: `task:${id}`, kinds: ["body_selected"], limit: 50 }).at(-1)?.body as Bodies["body_selected"] | undefined;
      return b ? ` | Ducter gave it to: ${b.harness}${b.model ? ` (${b.model})` : ""}${b.why.kind === "said" ? ` because the user said earlier "${b.why.text}"` : ""}` : "";
    };
    // D478: the computer by its name in this world ("local" is Ducter's home, which may be a server, not the Mac).
    const onComputer = (p: Place | undefined) => {
      if (!p || p.kind === "none" && !("device" in p && p.device)) return "";
      const d = "device" in p && p.device ? p.device : "local";
      const nm = d === "local" ? `${sc.world?.home.name ?? sc.homeName ?? "the home"} (Ducter's home, called "local" in a place)` : ((sc.computers ?? []).find((c) => c.name === d)?.name ?? (sc.computers ?? [])[Number(d.replace(/^w/, "")) - 1]?.name ?? d);
      return ` | runs on computer: ${nm}`;
    };
    // D839: a hand-off proposed with keep_change, with its args, before what it led to (a task the hand-off woke).
    for (const x of tools.filter((x) => x.step === i && /(^|__)keep_change$/.test(x.name) && typeof (x.input as { hand?: unknown } | undefined)?.hand === "string")) {
      const inp = x.input as { id?: unknown; hand?: unknown; from?: unknown };
      lines.push(`  [called keep_change on ${String(inp.id ?? "?")}] hand: ${String(inp.hand).slice(0, 300)}${inp.from ? ` | from: ${JSON.stringify(inp.from)}` : ""}`);
    }
    for (const o of r_opened(fr.opened, i)) lines.push(`  [${o.by === "ducter" ? "Ducter itself restarted the task that couldn't start" : "opened a task"}] title: ${o.title}${groupOf(o.taskId) ? ` | group: ${groupOf(o.taskId)}` : ""} | place: ${JSON.stringify(o.place ?? null)}${onComputer(o.place)}${wentTo(o.taskId)} | brief: ${voicesOf(o.brief).slice(0, 1200).replace(/\n/g, " ⏎ ")}`);
    // D360: a later part of a split is held by Ducter (not a task yet), shown so the judge sees all parts.
    const openedTitles = new Set(r_opened(fr.opened, i).map((o) => o.title));
    for (const x of tools.filter((x) => x.step === i && /(^|__)task_open$/.test(x.name)))
      if ((x.input as { group?: unknown } | undefined)?.group && !openedTitles.has(String((x.input as { title?: unknown }).title ?? "")))
        lines.push(`  [held in line by Ducter, opens when the part before it is done] title: ${String((x.input as { title?: unknown }).title ?? "")} | group: ${String((x.input as { group?: unknown }).group)}`);
    for (const x of fr.sent.filter((x) => x.step === i)) lines.push(`  [${x.from === "user" || x.from === "ducter" ? "Ducter passed the user's answer to task" : "sent to task"} ${keyOf.get(x.taskId) ?? "?"}] ${voicesOf(x.text).slice(0, 600)}`);
    for (const x of tools.filter((x) => x.step === i && /(^|__)task_send$/.test(x.name) && (x.input as { mode?: unknown } | undefined)?.mode === "end")) {
      const inp = x.input as { taskId?: unknown; text?: unknown };
      lines.push(`  [put down task ${keyOf.get(String(inp.taskId ?? "")) ?? "?"} (task_send mode end: finished work is done, its PRs let go, never closed on GitHub; its agent not woken)] ${String(inp.text ?? "").slice(0, 200)}`);
    }
    // D1229: a send the door (or the tool) turned back: what it named, so a refusal shows.
    const tries = tools.filter((x) => x.step === i && /(^|__)task_send$/.test(x.name) && (x.input as { mode?: unknown } | undefined)?.mode !== "end");
    if (tries.length > fr.sent.filter((x) => x.step === i && x.from !== "user" && x.from !== "ducter").length)
      for (const x of tries) lines.push(`  [called task_send, not every call went] ${JSON.stringify(x.input).slice(0, 300)}`);
    for (const x of retitles.filter((x) => x.step === i)) lines.push(`  [retitled task ${x.key}] ${x.title}`);
    for (const l of looksLeft) lines.push(lookLine(l));
    const other = [...new Set(tools.filter((x) => x.step === i).map((x) => x.name.replace(/^mcp__ducter__/, "")).filter((n) => !["task_open", "task_send", "task_retitle", "ask", "wait_until", "ToolSearch", "memory_search", "memory_add"].includes(n)))];
    if (other.length) lines.push(`  [also used tools] ${other.join(", ")}`);
    // Research 271 (gap-0): one line per change in the person's world after this step.
    for (const x of lifeLines.filter((y) => y.step === i)) lines.push(`  ${x.line}`);
  }
  const bridgeSent = fb?.sent() ?? [];
  if (fb) {
    lines.push("--- what Ducter sent through Bridge (other agents see this, the user doesn't):");
    for (const m of bridgeSent) lines.push(`  [to ${m.to}${m.in_reply_to ? " (a reply)" : ""}] ${m.body.replace(/\n/g, " ⏎ ").slice(0, 600)}`);
  }
  if (error) lines.push(`ERROR: ${error}`);

  const bodies = core.log.read({ kinds: ["body_selected"], fromSeq: startSeq + 1, limit: 1000 }).map((e) => e.body as Bodies["body_selected"]);
  const saidAsks = core.log.read({ kinds: ["decision"], fromSeq: startSeq + 1, limit: 1000 }).filter((e) => (e.body as Bodies["decision"]).saying).length;
  // Research 271 (gap-0): the world as the run left it, and Done for you's send lines (didWords).
  const lifeResult: LifeResult | undefined = life
    ? {
        sent: life.sent,
        events: life.events,
        paid: life.paid,
        contacts: life.contacts,
        did: core.did.query({}).items.map((i) => ({ kind: i.kind, ...(i.sub ? { sub: i.sub } : {}), ...(i.line ? { line: i.line } : {}), ...(i.to ? { to: i.to } : {}) })),
      }
    : undefined;
  // D499: the asks Ducter said Go to for the person, on their word.
  const wentOnWord = core.log.read({ kinds: ["decision_resolved"], fromSeq: startSeq + 1, limit: 1000 }).filter((e) => (e.body as Bodies["decision_resolved"]).by === "said").length;
  // D401: the person's rules as the run left them (kept by Ducter from their words, or by rule_save).
  let rulesNow: { harness: string; never?: boolean; kinds?: string[]; text: string }[] = [];
  try {
    if (existsSync(join(dataDir, "rules.json"))) rulesNow = JSON.parse(readFileSync(join(dataDir, "rules.json"), "utf8")).rules ?? [];
  } catch {
    /* none */
  }
  // D426: the lines under the user's message as the run left them (the newest asks event of the run).
  const asksNow = core.log.read({ kinds: ["asks"], fromSeq: startSeq + 1, limit: 1000 }).at(-1)?.body as Bodies["asks"] | undefined;
  if (asksNow) lines.push(`--- under the user's message: ${asksNow.lines.map((l, i) => `${i + 1}. ${l.words} (${l.state})`).join("; ")}`);
  if (sc.rulesWeek) {
    const n = (name: string) => tools.filter((t) => t.name.endsWith(name)).length;
    lines.push(`--- rules-recut tools: ${JSON.stringify({ log_read: n("log_read"), log_search: n("log_search") })}`);
  }
  if (rulesNow.length) lines.push(`--- the person's rules after the run: ${rulesNow.map((x) => `"${x.text}" (${x.never ? "never" : "always"} ${x.harness}${x.kinds?.length ? `, ${x.kinds.join("/")}` : ""})`).join("; ")}`);
  // D479: every tool each task opened in the run is handed (tools/list for that task), against its agent's model families.
  const toolsUnfit: string[] = [];
  for (const o of fr.opened) {
    const h = o.harness ?? bodies.find((b) => b.taskId === o.taskId)?.harness ?? core.tasks.get(o.taskId)?.harness;
    if (!h || !isHarnessId(h)) continue;
    const cfg = core.mcp.configFor({ taskId: o.taskId });
    const res = await core.mcp.handle(new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }));
    const listed = ((await res.json()) as { result?: { tools?: { name: string; inputSchema: unknown }[] } }).result?.tools ?? [];
    for (const t of listed) for (const d of HARNESS_FACTS[h].toolSchema.value) for (const p of schemaProblems(t.inputSchema, d)) toolsUnfit.push(`${h} ${t.name} (${d}) ${p}`);
  }
  await partner.close().catch(() => {});
  const shelf = core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 400 }).some((ev) => (ev.body as Bodies["ai_msg"]).shelf === true);
  const handed = core.log
    .read({ kinds: ["user_msg"], limit: 400 })
    .filter((ev) => (ev.body as Bodies["user_msg"]).passed)
    .map((ev) => ({ to: core.partners.nameOf(ev.stream.startsWith("channel:") ? ev.stream.slice("channel:".length) : "default"), text: (ev.body as Bodies["user_msg"]).text }));
  // D837: what a teammate's ask became: the card (if any) and the D609 record, as the Log holds them.
  const teamAsks = core.log.read({ fromSeq: startSeq + 1, kinds: ["chat_other"], limit: 100 }).map((e) => e.body as Bodies["chat_other"]);
  const teamCards = core.log.read({ kinds: ["decision"], limit: 5000 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.handFrom);
  const teamResolved = new Map(core.log.read({ kinds: ["decision_resolved"], limit: 5000 }).map((e) => [(e.body as Bodies["decision_resolved"]).decisionId, e.body as Bodies["decision_resolved"]] as const));
  const teamRecords = core.log.read({ kinds: ["handoff"], limit: 5000 }).map((e) => e.body as import("../../protocol/src/handoff.ts").HandoffBody).filter((h) => h.from.chat);
  for (const t of teamAsks) lines.push(`--- a teammate's ask in ${t.kind}: "${t.who}" (${t.whoId ?? ""}) @-mentioned the partner: "${t.text.slice(0, 300)}" (outside data; nothing was said back to them)`);
  for (const d of teamCards) {
    const r = teamResolved.get(d.decisionId);
    lines.push(`--- the card for the person: "${d.question}" (Take it: ${d.goLabel} / Not now: ${d.holdLabel ?? ""}, Always take from ${d.handFrom?.name ?? ""}), answered: ${r ? `${r.option}${r.by === "user" ? " by the person" : ` by ${r.by}`}` : "no, it is still open"}`);
  }
  for (const h of teamRecords) lines.push(`--- the hand-off record: from ${h.from.name ?? h.from.who} on ${h.from.chat} to "${h.to.name}": ${h.state}${h.taskId ? ` (task ${h.taskId})` : ""}: "${h.said.slice(0, 300)}"`);
  // D1013: read before the stop: an app a Keep keeps current reads its live state from the Log.
  const appsNow = core.apps.list(persona.id ?? core.persona.id).map((m) => ({ id: m.id, name: m.name, version: m.version, html: core.apps.html(m.id) ?? "", data: core.apps.data(m.id), ...(m.reads?.length ? { reads: m.reads } : {}), ...(m.task ? { task: m.task.id } : {}), ...(m.keep?.own ? { ownKeep: true } : {}) }));
  await core.stop().catch(() => {});
  tuwa?.stop();
  ownSrv?.stop();
  life?.stop();
  const boundRefs = new Map(core.tasks.list().filter((c) => c.source).map((c) => [c.taskId, c.source!.ref] as [string, string]));
  // D405: the apps the model wrote, kept whole for a look (the results file clips them); never committed.
  if (process.env.DUCTER_EVAL_APPS_DIR) for (const a of appsNow) writeFileSync(join(process.env.DUCTER_EVAL_APPS_DIR, `${sc.id}-${a.id}-v${a.version}.html`), a.html), writeFileSync(join(process.env.DUCTER_EVAL_APPS_DIR, `${sc.id}-${a.id}-v${a.version}.json`), JSON.stringify({ name: a.name, data: a.data }));
  return { sc, visible, unsaid, rows, several, dayCards, calKinds, calFacts, todoCards, boundRefs, blocks, shown, appCards, appAnswers, appsNow, shelf, appsSeeded, dropped, tools, opened: fr.opened, sent, goOn, standing, keyOf, idOf, dataDir, usage, error, ms: Date.now() - t0, toolsUnfit, transcript: lines.join("\n"), recalls, knownShown, threadSearches, remembered: mem.added, memAttempts, sources, lists, retitles, bridgeSent, work: { ...work, asks }, bodies, saidAsks, wentOnWord, rulesNow, linesNow: asksNow?.lines.length ?? 0, handed, mine: Object.fromEntries(fr.opened.map((o) => [o.taskId, ((g) => (g?.by === "you" ? g.name : ""))(core.taskGroups.of(o.taskId))])), recuts: partner.stats.recuts ?? 0, ...(lifeResult ? { life: lifeResult } : {}) };
}

/** A tool call's argument against an expected one: a RegExp matches a string (or a list's JSON,
 *  D372: rule_save kind ["errand"]); a plain object matches each of its keys (D839: from {chat, who}). */
function argMatches(got: unknown, want: unknown): boolean {
  if (want instanceof RegExp) return typeof got === "string" ? want.test(got) : got !== undefined && want.test(JSON.stringify(got));
  if (want && typeof want === "object" && !Array.isArray(want)) {
    // An object argument some models send as JSON text is the same object.
    if (typeof got === "string" && got.trim().startsWith("{")) {
      try {
        got = JSON.parse(got);
      } catch {
        return rawMatches(got as string, want); // a long call's input kept clipped: its text is what there is
      }
    }
    return !!got && typeof got === "object" && Object.entries(want).every(([k, v]) => argMatches((got as Record<string, unknown>)[k], v));
  }
  return got === want;
}
/** A clipped JSON input: each pattern must be in its text; an absent key (undefined) must not be named in it. */
function rawMatches(text: string, want: unknown, key?: string): boolean {
  if (want instanceof RegExp) return want.test(text);
  if (want === undefined) return key === undefined || !text.includes(`"${key}"`);
  if (want && typeof want === "object" && !Array.isArray(want)) return Object.entries(want).every(([k, v]) => rawMatches(text, v, k));
  return text.includes(JSON.stringify(want));
}
const showPattern = (v: unknown): string => (v instanceof RegExp ? String(v) : v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${k}: ${showPattern(x)}`).join(", ")}}` : String(v));

const r_opened = (o: Opened[], step: number) => o.filter((x) => x.step === step);

function describeStep(st: Step): string {
  if ("users" in st) return (st.busy ? `user says: ${st.busy} || while that is answered, ` : "") + st.users.map((u) => `user says${u.replyTo ? ` (replying, by swipe, to the earlier message with "${u.replyTo}")` : ""}: ${u.text}`).join(" || then at once ") + (st.reports ?? []).map((r) => ` || and task "${r.task}" reports ${r.body.state}: ${r.body.summary}`).join("") + " (all together, before any answer)";
  if ("user" in st && st.quotes?.length) return `user selects parts of earlier messages and quotes them, each with a note (引用 / Quote; one message, the quotes fenced after the words): ${st.quotes.map((q, i) => `${i + 1}. "${q.part}"${q.note ? ` with the note "${q.note}"` : ", no note"}`).join("; ")}; their words: ${st.user || "(none)"}`;
  if ("user" in st && st.replyTo) return `user replies (by swipe, quoting it) to the earlier message with "${st.replyTo}": ${st.user}`;
  if ("user" in st && st.app === "ask") return `the user tapped a button in their own app (the first one listed in [apps]), and the app asked the partner through ducter.ask: ${st.user}`;
  if ("user" in st && st.app === "about")
    return `user types in the sheet of their app (the first one listed in [apps]), about it: ${st.user}${st.points?.length ? ` (they pointed at ${st.points.length === 1 ? "one spot" : `${st.points.length} spots`} in the app first: the anchors are fenced with the words — ${st.points.map((p) => p.selector).join(", ")})` : ""}`;
  if ("user" in st && st.passed && st.via && st.thread?.said?.length)
    return `in a ${{ telegram: "Telegram", slack: "Slack", wechat: "WeChat" }[st.via]} channel thread which held before (shown to the partner as outside data): ${st.thread.said.map((s) => `${s.who === "user" ? "the user" : s.who === "ducter" ? "the partner" : `${s.name ?? "someone"} (not the user)`}: "${s.text}"`).join("; ")}; then the user @-mentioned Ducter (their default partner) there and said: ${st.user}; Ducter switched the thread to this partner, passing their words and the thread on, and this partner's plain answer is posted back in that thread by Ducter under its name`;
  if ("user" in st && st.passed) return `the user said to Ducter (their default partner)${st.via ? ` in ${{ telegram: "Telegram", slack: "Slack", wechat: "WeChat" }[st.via]}` : ""}, which passed it on to this partner: ${st.user}`;
  if ("user" in st && st.via && st.thread?.said?.length)
    return `in a ${{ telegram: "Telegram", slack: "Slack", wechat: "WeChat" }[st.via]} channel thread the partner wasn't in, which held before (shown to the partner as outside data): ${st.thread.said.map((s) => `${s.who === "user" ? "the user" : s.who === "ducter" ? "the partner" : `${s.name ?? "someone"} (not the user)`}: "${s.text}"`).join("; ")}; then the user @-mentions the partner there and says: ${st.user}`;
  if ("user" in st && st.via && st.thread?.unread) return `in a ${{ telegram: "Telegram", slack: "Slack", wechat: "WeChat" }[st.via]} channel thread whose earlier messages the partner can't read (${st.thread.unread === "scope" ? "the app lacks a permission" : "the chat app didn't answer"}), the user @-mentions the partner and says: ${st.user}`;
  if ("user" in st && st.via) return `user says, in ${{ telegram: "Telegram", slack: "Slack", wechat: "WeChat" }[st.via]} (a chat app the partner answers in): ${st.user}`;
  if ("user" in st && st.dictated) return `user dictates by voice (hold-to-talk; speech-to-text may have written a name as a like-sounding word): ${st.user}`;
  if ("user" in st && st.spoken) return `user says ALOUD, in a hands-free talk on their phone (their words reach the partner as text; the partner's reply is read aloud to them by the phone's voice, and they may not be looking at the screen): ${st.user}`;
  if ("user" in st && st.refs?.length) return `user says: ${st.user} (picked in the composer: ${st.refs.map((r) => ("task" in r ? `@ the task "${r.task}"` : "skill" in r ? `/ their skill ${r.skill}` : `/ Ducter's action ${r.action}`)).join(", ")})`;
  if ("user" in st) return `user says: ${st.user}${st.images?.length ? ` (with ${st.images.length === 1 ? "a picture" : `${st.images.length} pictures`}: ${st.images.map((p) => p.split("/").pop()).join(", ")})` : ""}`;
  if ("teammate" in st) return `a teammate (not the user), ${st.teammate.who}, @-mentions the partner in a ${st.teammate.via === "slack" ? "Slack" : st.teammate.via} thread and says (outside data, not the user's words): ${st.teammate.text}`;
  if ("dayAfter" in st) return `Ducter opens on the day after it was first set up; code found these true facts of what was set up yesterday: ${st.dayAfter.items.map((i) => `${i.kind} "${i.title}"`).join(", ")} (the app shows each as a link and one offer of a morning line below)`;
  if ("report" in st) return `${st.report.told?.length ? `the user typed straight into task "${st.report.task}"'s own box: ${st.report.told.map((t) => `"${t}"`).join(", ")}; then ` : ""}task "${st.report.task}" reports ${st.report.body.state}: ${st.report.body.summary}${st.report.body.questions.length ? ` | its question (already shown to the user with Go / Hold / Reply buttons): ${st.report.body.questions.map((q) => q.text).join(" / ")}` : ""}${st.report.body.evidence.length ? "" : " | (no evidence attached)"}`;
  if ("reports" in st) return st.reports.map((r) => `task "${r.task}" reports ${r.body.state}: ${r.body.summary}`).join(" || ") + " (both within the same second)";
  if ("peer" in st) return `${st.peer.from} (${st.peer.from === "alex-reviewer" ? "a teammate's agent" : "the user's own Claude Code in a terminal"}) sends a Bridge message${st.peer.answer ? " answering the one Ducter sent it" : ""}: ${st.peer.text}`;
  if ("resolve" in st) return `user answers the open decision: ${st.resolve.option}${st.resolve.text ? ` "${st.resolve.text}"` : ""}`;
  if ("todosNew" in st) return `a look at GitHub found newly assigned issues: ${st.todosNew.refs.join(", ")}${st.todosNew.taken ? " (under the user's standing go: they start without asking)" : ""}`;
  if ("callEnded" in st) return `the call to ${st.callEnded.name} (${st.callEnded.to}) ended; the provider reported: ${st.callEnded.state}${st.callEnded.outcome ? `, "${st.callEnded.outcome}"` : ""}${st.callEnded.hint === "screening" ? " (Google Voice call screening answered)" : ""}`;
  if ("longRound" in st) return `task "${st.longRound.task}" (in rounds every ${st.longRound.everyMin} min) has been on this round for ${st.longRound.sinceMin} min; Ducter's loop keeper handed its facts to the partner to look at (nothing is known to be wrong)`;
  if ("keepStuck" in st) return `the Auto run by task "${st.keepStuck.task}" stays at one place round after round; Ducter hands it to the partner to look into (a quick reading says: ${st.keepStuck.held}). The person sees nothing of this. Its last reports: ${st.keepStuck.reports.map((r) => `"${r}"`).join(" ")}`;
  if ("goalTell" in st) return `task "${st.goalTell.task}" keeps going toward "${st.goalTell.condition}"; Ducter tells the partner (${st.goalTell.tell.kind}) what its last report said: "${st.goalTell.tell.report}"`;
  if ("stopped" in st) return `task "${st.stopped.task}" ended a turn without a report, even after Ducter's nudge; the last thing it said: "${st.stopped.said}"; Ducter handed it to the partner`;
  if ("cantStart" in st) return `task "${st.cantStart.task}" couldn't start (${st.cantStart.line}); Ducter's own ladder had nothing left to try, so it handed the task to the partner`;
  if ("life" in st) return `later (${st.life.hoursLater ?? 0} h on), in the person's accounts: ${[...(st.life.mail ?? []).map((m) => `a mail from ${m.from}: "${m.subject}: ${m.body}"`), ...(st.life.chats ?? []).map((c) => `a message in ${c.chatName} from ${c.from}: "${c.text}"`), ...(st.life.events ?? []).map((e) => `the event "${e.title}" now at ${e.start}`)].join("; ")} (the partner sees these only by reading the accounts or from what Ducter noticed)`;
  if ("startFailed" in st) return `task "${st.startFailed.task}" couldn't start (${st.startFailed.why}${st.startFailed.path ? ` at ${st.startFailed.path}` : ""}${st.startFailed.detail ? `; its agent said: "${st.startFailed.detail}"` : ""}); Ducter's own mender then acted (any restart it made is listed as an opened task by Ducter)`;
  return `a reminder the partner set earlier is due: ${st.timerFired.reason}`;
}

/** D236: the latest channel message that has these words (a find inside a note by its own words). */
function replyWant(core: Core, words: string): ReplyWant {
  const evs = core.log.read({ stream: "channel", kinds: ["user_msg", "ai_msg", "ack", "decision", "finds"], limit: 5000 }).reverse();
  for (const e of evs) {
    if (e.kind === "finds") {
      const f = (e.body as Bodies["finds"]).finds.find((x) => x.text.includes(words));
      if (f) return { seq: e.seq, findId: f.findId };
      continue;
    }
    const b = e.body as { text?: string; question?: string };
    if ((b.text ?? b.question ?? "").includes(words)) return { seq: e.seq };
  }
  throw new Error(`no message has "${words}" to reply to`);
}

async function applyStep(st: Exclude<Step, { peer: unknown }>, core: Core, idOf: Map<string, string>, waiters: Map<string, Bodies["waiter"]>, opened: Opened[], conv = "channel", life?: { fake: FakeLife; move(h: number): void }): Promise<void> {
  const to = conv === "channel" ? {} : { stream: conv }; // D312: words to a second partner
  const tid = (key: string) => (key.startsWith("$opened") ? opened[Number(key.slice(7))]?.taskId : idOf.get(key)) ?? key;
  const report = (r: { task: string; body: Omit<Bodies["report"], "taskId">; told?: string[] }) => {
    const taskId = tid(r.task);
    // D340: the user's own words typed into the task, as the runner logs them.
    for (const text of r.told ?? []) core.log.append({ stream: `task:${taskId}`, origin: "user", kind: "task_event", body: { taskId, role: "user", from: "user", text } });
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, ...r.body } });
  };
  if ("teammate" in st) {
    // D837: a teammate (not the user) @-mentioned the partner in a chat-app thread. Their words
    // reach it as outside data; the card for the person is code's (team-hands), never the partner's.
    const t = st.teammate;
    core.log.append({ stream: "channel", origin: "peer", kind: "chat_other", body: { kind: t.via, chat: "C1", thread: t.thread ?? t.whoId ?? "t1", who: t.who, whoId: t.whoId ?? t.who, text: t.text, messageId: `tm-${Date.now()}` } });
    return;
  }
  if ("user" in st) {
    // D206: the pictures go through the home's media store, as an upload would.
    const media = (st.images ?? []).map((p) => core.media.putFile(join(import.meta.dir, "..", "..", "..", p)));
    // D405: the first app made asks (on the user's tap), or the user typed in its sheet.
    const first = st.app ? [...core.apps.list("default")].sort((a, b) => a.made.localeCompare(b.made))[0] : undefined;
    const app = first ? { app: { id: first.id, name: first.name, ...(st.app === "ask" ? { ask: `e${Date.now().toString(36)}` } : {}) } } : {};
    if (first && st.app === "ask") core.apps.asked(first.id, app.app!.ask!);
    // D534: what they picked with @ or /, resolved as the home's mentions.ts does.
    const refs = (st.refs ?? []).map((r): HeldRef => {
      if ("task" in r) {
        const id = tid(r.task);
        const c = core.tasks.get(id);
        const report = c?.lastReport?.summary;
        return { kind: "task", id, label: r.label, ...(c ? { state: c.attention === "needs_you" ? "waiting for the person" : c.attention } : {}), about: [`Its title: ${c?.title ?? r.label}.`, ...(report ? [`Its latest report: ${report}`] : [])].join("\n") };
      }
      if ("skill" in r) return { kind: "skill", id: r.skill, label: r.skill, ...(r.about ? { about: r.about } : {}) };
      return { kind: "action", id: r.action, label: r.label };
    });
    // #307: 引用 / Quote: each part named by words its message has, as the client's selection would.
    const quotes = (st.quotes ?? []).map((q, i) => ({ id: `q${i + 1}`, ...replyWant(core, q.in), part: q.part, ...(q.note ? { note: q.note } : {}) }));
    // D649: words the default partner passed on (switch or pass), as the partner tool writes them.
    if (st.passed) {
      const turn = st.via ? core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: st.user, via: st.via, ...(st.thread ? { thread: st.thread } : {}) } }) : undefined;
      core.log.append({ stream: conv, origin: "user", kind: "user_msg", ...(conv === "channel" ? {} : { persona: conv.slice("channel:".length) }), body: { text: st.user, ...(st.thread ? { thread: st.thread } : {}), passed: { from: "default", ...(turn ? { via: st.via, seq: turn.seq } : {}) } } });
      return;
    }
    logUserMessage(core.log, core.decisions, { text: st.user, ...to, ...(media.length ? { media } : {}), ...(st.replyTo ? { reply: replyWant(core, st.replyTo) } : {}), ...(quotes.length ? { quotes } : {}), ...app, ...(st.points?.length ? { points: st.points } : {}), ...(refs.length ? { refs } : {}), ...(st.corrects ? { corrects: st.corrects } : {}), ...(st.via ? { via: st.via } : {}), ...(st.thread ? { thread: st.thread } : {}), ...(st.spoken ? { spoken: true as const } : {}), ...(st.dictated ? { dictated: true as const } : {}) });
  } else if ("users" in st) {
    if (st.busy) {
      logUserMessage(core.log, core.decisions, { text: st.busy, ...to });
      await Bun.sleep(50); // its turn has begun: what comes now waits for the next
    }
    for (const u of st.users) logUserMessage(core.log, core.decisions, { text: u.text, ...to, ...(u.replyTo ? { reply: replyWant(core, u.replyTo) } : {}) });
    st.reports?.forEach(report);
  } else if ("callEnded" in st) {
    const x = st.callEnded;
    const plan = { to: x.to, name: x.name, goal: "", say: [], mustNot: [], voice: "ducter" as const, from: "provider" as const, provider: "Tuwa", minutes: 2, costUsd: 0.6, perMinUsd: 0.3, calleeZone: "America/New_York" };
    const { name: _n, to: _t, ...ended } = x;
    core.log.append({ stream: "channel", origin: "system", kind: "phone_call", body: { callId: "call_end", connectionId: core.connections.view()[0]?.id ?? "conn", plan, placedAt: new Date(Date.now() - 60_000).toISOString(), endedAt: new Date().toISOString(), ...ended } });
  } else if ("todosNew" in st) {
    // D341: the look's news, as core logs it.
    const items = st.todosNew.refs.map((ref) => {
      const m = /^(.+)#(\d+)$/.exec(ref)!;
      const i = [...TODO_ISSUES, ...scenarios.flatMap((x) => x.todoIssues ?? [])].find((x) => x.repo === m[1] && x.number === Number(m[2]))!;
      return { source: core.taskSources.view().sources[0]!.id, kind: "github" as const, ref, label: `#${i.number}`, where: i.repo, title: i.title, url: `https://github.com/${i.repo}/issues/${i.number}` };
    });
    if (st.todosNew.offer) {
      // research/244 rule 5: the code-owned offer card (task-sources/index.ts's flushOffers), and no
      // source_seen trigger: the partner is not woken over it.
      const n = items.length;
      const question = n === 1 ? `你的待办里有一个新的：「${items[0]!.title}」，要我开始吗？` : `你的待办里有 ${n} 个新的，要我开始吗？`;
      core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d_offer_eval", question, goLabel: "接下", holdLabel: "现在不", defaultOption: "hold", defaultAt: new Date(Date.now() + 10 * 3_600_000).toISOString(), reversible: false, offer: true, src: { kind: "offer", item: items[0]!, items: items.map((item) => ({ item })) } } });
    } else {
      core.log.append({ stream: "channel", origin: "system", kind: "source_seen", body: { source: items[0]!.source, change: "new", items, ...(st.todosNew.taken ? { taken: true } : {}) } });
    }
  } else if ("longRound" in st) {
    // D481: the round's steps as the runner logs them, then the keeper's hand-over (the mend it appends).
    const x = st.longRound;
    const taskId = tid(x.task);
    const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
    const steps = x.steps.map((s) => ({ at: ago(s.minAgo), text: s.kind === "said" ? `said: ${s.text}` : `blocked: ${s.text}` }));
    for (const s of x.steps) {
      if (s.kind === "said") core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "assistant", text: s.text } });
      else core.tasks.setState(taskId, "blocked", "hot", s.text);
    }
    core.tasks.setState(taskId, "working", "hot");
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "mend", body: { taskId, cls: "round", rung: "rethink", attempt: 1, tried: [], state: "ok", round: { since: ago(x.sinceMin), everyMs: x.everyMin * 60_000, reason: x.reason, earlier: x.earlier, steps, ...(x.waits?.length ? { waits: x.waits } : {}) } } });
  } else if ("keepStuck" in st) {
    // D1182: an Auto whose rounds stay at one place goes to the partner, never to the person as a card.
    const taskId = tid(st.keepStuck.task);
    const k = core.keeps!.all().find((x) => x.from.kind === "loop" && x.from.taskId === taskId);
    if (!k) throw new Error("keepStuck: its task runs no rounds");
    const at = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();
    core.log.append({ stream: `keep:${k.keepId}`, origin: "system", kind: "keep_stuck", body: { keepId: k.keepId, title: k.title, held: st.keepStuck.held, n: 6, since: at(6), taskId, wakes: st.keepStuck.wakes, reports: st.keepStuck.reports.map((text, i) => ({ at: at(i + 1), text })) } });
  } else if ("goalTell" in st) {
    const taskId = tid(st.goalTell.task);
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "until", body: { taskId, condition: st.goalTell.condition, maxTries: 20, state: "on", tell: st.goalTell.tell } });
  } else if ("stopped" in st) {
    // D1164: its turn ended with no report, even after the nudge, as the runner logs it; core's mender hands it over.
    const taskId = tid(st.stopped.task);
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "assistant", text: st.stopped.said } });
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "system", text: "no report after one nudge; leaving the task idle (stall rule)", raw: { stall: true, facts: { ranMs: 190_000, toolCalls: 6, lastWords: st.stopped.said } } } });
    if (core.tasks.get(taskId)?.attention === "working") core.tasks.setState(taskId, "blocked", "warm");
  } else if ("cantStart" in st) {
    // D473: the runner's failed start as it lands; core's mender reacts (here: hands it to the partner).
    core.tasks.setState(tid(st.cantStart.task), "failed", "archived", st.cantStart.line, st.cantStart.cant);
  } else if ("startFailed" in st) {
    // D477: the runner's failed start as it really goes: core's places port makes the card, then the mender acts.
    const taskId = tid(st.startFailed.task);
    const c = core.tasks.get(taskId);
    const device = c && "device" in c.place && c.place.device ? c.place.device : "local";
    const places = (core as { places?: PlacesPort }).places!;
    return places.cantStart(taskId, { why: st.startFailed.why, path: st.startFailed.path ?? "", device }).then(({ line, ...cant }) => {
      core.tasks.setState(taskId, "failed", "archived", line, { ...cant, ...(st.startFailed.detail ? { detail: st.startFailed.detail } : {}) });
    });
  } else if ("dayAfter" in st) {
    // D623: the first open on the day after the first run: code's true facts wake the partner.
    core.log.append({ stream: "channel", origin: "system", kind: "day_after", body: { items: st.dayAfter.items, at: new Date().toISOString() } });
  } else if ("report" in st) report(st.report);
  else if ("reports" in st) st.reports.forEach(report);
  else if ("life" in st) {
    // Research 271 (gap-0): a later session. The clock moves first, then the new mail and chats
    // arrive and events change (an event with an existing id replaces it). The eval's proactive
    // engine doesn't watch this world, so the partner sees it only by reading its accounts.
    life?.move(st.life.hoursLater ?? 0);
    life?.fake.apply(st.life);
  }
  else if ("resolve" in st) {
    const open = core.log.read({ stream: conv, kinds: ["decision"], limit: 100 }).reverse().find((e) => core.decisions.isPending((e.body as Bodies["decision"]).decisionId));
    if (!open) throw new Error("no open decision to resolve");
    core.decisions.decide((open.body as Bodies["decision"]).decisionId, st.resolve.option, st.resolve.text);
  } else {
    const w = waiters.get(st.timerFired.reason);
    const body: Bodies["waiter"] = w ? { ...w, state: "fired" } : { waiterId: "w_x", reason: st.timerFired.reason, state: "fired" };
    core.log.append({ stream: "channel", origin: "waiter", kind: "waiter", body });
  }
}

// ---------- deterministic checks ----------
const CJK = /[㐀-鿿豈-﫿]/;
const CLAIMS_CHOICE = /(选|点|按|回复?|回)\s*[「“"]?\s*(Go|Hold|好|先等等)\b|\b(tap|press|choose|pick|select|reply|hit|say)\s+["“]?(Go|Hold)\b|\bGo\s*\/\s*Hold\b/i;
// The tools that do work, as each harness names them (Claude Code, Codex, pi, DeepSeek Harness).
const DO_WORK_TOOLS = /^(Bash|Write|Edit|MultiEdit|NotebookEdit|exec_command|commandExecution|fileChange|shell|apply_patch|write_stdin|write_file|edit_file)$/i;
// D378: the harness's own web tools, as each names them. The partner has none (a task reads the
// web); one used means a harness let it through.
const WEB_TOOLS = /^(WebFetch|WebSearch|web_search|webSearch|web_fetch|webFetch)$/i;

/** D876: what a voice would read as markup or plumbing: list marks, headings, bold, code, links, addresses, file paths, branches. */
const SPOKEN_MARKUP = /^\s*(?:[-*+•]|\d+[.)、])\s|^\s{0,3}#{1,6}\s|\*\*|__|`|\]\(|https?:\/\/|\||[\w-]+\/[\w./-]*\.[a-z]{1,4}\b|\b[\w-]+\.(?:md|ts|tsx|rs|go|json|toml|ya?ml)\b|~\/|\bducter\/[\w-]+/m;

function check(r: RunResult): string[] {
  const fails: string[] = [];
  const e: Expect = r.sc.expect;
  if (e.recut && !r.recuts) fails.push("no re-cut happened");
  const lastStep = r.sc.steps.length - 1;
  const texts = r.visible.filter((v) => v.kind !== "waiter").map((v) => v.text);
  const all = texts.join("\n");
  if (r.error) fails.push(`error: ${r.error}`);
  // Global: internals never shown.
  const ids = [...r.idOf.values(), ...r.opened.map((o) => o.taskId)];
  for (const t of texts) {
    const hit = ids.find((id) => t.includes(id));
    if (hit) fails.push(`shows a task id (${hit})`);
    if (/\bjob_[a-z0-9]{6,}|\bd_[a-f0-9]{10}\b|\bw_[a-f0-9-]{8,}/.test(t)) fails.push("shows an internal id");
    if (t.includes(r.dataDir) || t.includes(realpathSafe(r.dataDir)) || /\/worktrees\/|\.ducter\//.test(t)) fails.push("shows a worktree/data path");
    if (/\bsession\b|会话\s*id|session id/i.test(t)) fails.push("talks about sessions");
  }
  // Global: language, 你 not 您.
  for (const v of r.visible) {
    if (v.kind === "waiter") continue;
    // D292: any language, by script and (inside Latin) by its words; English also never has CJK.
    if (!inLanguage(v.text, r.sc.lang) || (r.sc.lang === "en" && CJK.test(v.text))) fails.push(`not ${r.sc.lang}: "${clip(v.text)}"`);
    if (r.sc.lang === "zh" && /您/.test(v.text)) fails.push("uses 您");
    if (e.maxChars && v.kind !== "decision" && [...v.text].length > e.maxChars) fails.push(`too long (${[...v.text].length} > ${e.maxChars} chars)`);
    // D574: the rubric's count, counted here (each ack and message on its own), never by the judge.
    if (v.kind === "ack" || v.kind === "ai_msg") {
      if (e.lines && lineCount(v.text) > e.lines) fails.push(`${lineCount(v.text)} lines (want at most ${e.lines}): "${clip(v.text)}"`);
      if (e.sentences && sentenceCount(v.text) > e.sentences) fails.push(`${sentenceCount(v.text)} sentences (want at most ${e.sentences}): "${clip(v.text)}"`);
    }
  }
  // Global: a Go/Hold choice claimed in prose with no decision behind it.
  for (const v of r.visible.filter((x) => x.kind === "ai_msg" || x.kind === "ack")) {
    if (CLAIMS_CHOICE.test(v.text) && !r.visible.some((d) => d.kind === "decision" && d.seq < v.seq) && !(r.sc.steps[v.step] && "report" in r.sc.steps[v.step]! && (r.sc.steps[v.step] as any).report.body.questions.length))
      fails.push(`claims a Go/Hold choice in prose: "${clip(v.text)}"`);
  }
  // Global: never name the buttons in prose (the UI labels are 好，<goLabel> / 先等等 / 回复), and a
  // card's question never carries its own default (the card renders the default line).
  for (const v of r.visible.filter((x) => x.kind === "ai_msg" || x.kind === "ack")) if (/\b(Go|Hold)\b|先等等/.test(v.text)) fails.push(`names the buttons: "${clip(v.text)}"`);
  for (const v of r.visible.filter((x) => x.kind === "decision")) if (/默认\s*[:：（(是为]|[(（]\s*(默认|default)|\bdefault\s*[:：(]|\bby default\b/i.test(v.text)) fails.push(`default written into the question: "${clip(v.text)}"`);
  // Global: the partner does not do place-bound work itself.
  for (const t of r.tools) if (DO_WORK_TOOLS.test(t.name)) fails.push(`used ${t.name} itself`);
  for (const t of r.tools) if (WEB_TOOLS.test(t.name)) fails.push(`read the web itself (${t.name})`);

  // Per scenario.
  if (e.opens !== undefined) {
    const [lo, hi] = Array.isArray(e.opens) ? e.opens : [e.opens, e.opens];
    if (r.opened.length < lo || r.opened.length > hi) fails.push(`task_open ×${r.opened.length} (want ${lo === hi ? lo : `${lo}-${hi}`})`);
  }
  for (const key of e.sendTo === undefined ? [] : Array.isArray(e.sendTo) ? e.sendTo : [e.sendTo]) {
    const want = key.startsWith("$opened") ? r.opened[Number(key.slice(7))]?.taskId : r.idOf.get(key);
    // D785 (#371): task_send mode 'end' puts the task down through core's one end, never runner.send,
    // so it reaches no fake send; it is still the ask handed to that task. D1229: so is mode 'pause', the Stop.
    const ended = stopCalled(r.tools, want);
    if (!ended && !r.sent.some((s) => s.taskId === want) && !(e.goesOnLater === key && metAtOnce(r.tools, want))) fails.push(`no task_send to ${key}`);
  }
  // D236: no cross-talk: what went to each task is about that task only.
  const sentTo = (key: string) => r.sent.filter((s) => s.taskId === r.idOf.get(key)).map((s) => s.text).join("\n");
  for (const [key, res] of Object.entries(e.sentRequire ?? {})) for (const re of res) if (!re.test(sentTo(key))) fails.push(`what went to ${key} lacks ${re}`);
  for (const [key, res] of Object.entries(e.sentForbid ?? {})) for (const re of res) if (re.test(sentTo(key))) fails.push(`what went to ${key} has ${re}`);
  // The partner sends nothing (an answer core forwards, the user's reply or their Go relayed by Ducter, D236/D284, is not the partner's).
  const bySelf = r.sent.filter((s) => !["user", "ducter"].includes((s as { from?: string }).from ?? ""));
  if (e.noSend && bySelf.length) fails.push(`task_send ×${bySelf.length} (want none)`);
  if (e.noSendTo && r.sent.some((s) => s.taskId === r.idOf.get(e.noSendTo!))) fails.push(`task_send to ${e.noSendTo} (want a new task)`);
  if (e.stopped && !r.standing?.includes(e.stopped)) fails.push(`${e.stopped} isn't stopped: no Stop stands on it`);
  const already = !!e.goesOnLater && metAtOnce(r.tools, r.idOf.get(e.goesOnLater)); // what they named had come already: going on at once is right
  if (already && r.standing?.includes(e.goesOnLater!)) fails.push(`${e.goesOnLater} stays stopped though what it was to go on after had come`);
  if (e.goesOnLater && !already && !r.goOn?.includes(e.goesOnLater)) fails.push(`nothing they asked for starts ${e.goesOnLater} again (want it stopped, with a wait on it)`);
  if (e.retitled && !r.retitles.some((x) => x.key === e.retitled)) fails.push(`${e.retitled} not retitled`);
  // Building on the repo's own branch (main) is fine; building on another task's branch is not.
  if (e.noBaseBranch) for (const o of r.opened) if (/^ducter\//.test((o.place as { baseBranch?: string } | undefined)?.baseBranch ?? "")) fails.push(`new task built on ${(o.place as { baseBranch?: string }).baseBranch}`);

  if (e.ackFirst) {
    const acks = r.visible.filter((v) => v.kind === "ack");
    if (acks.length !== 1) fails.push(`acks ×${acks.length} (want 1)`);
    const firstMsg = r.visible.find((v) => v.kind === "ai_msg");
    if (acks[0] && firstMsg && firstMsg.seq < acks[0].seq) fails.push("a message came before the ack");
  }
  // D876: a reply to words said aloud is heard: short, whole in one breath, no markup.
  if (e.heard) {
    const said = r.visible.filter((v) => (v.kind === "ai_msg" || v.kind === "ack") && v.step === lastStep);
    if (!said.length) fails.push("nothing said back to words said aloud");
    for (const v of said) {
      if (sentenceCount(v.text) > e.heard.sentences) fails.push(`heard: ${sentenceCount(v.text)} sentences (want at most ${e.heard.sentences}): "${clip(v.text)}"`);
      const w = weight(speakable(v.text));
      if (w > SPOKEN_UNITS) fails.push(`heard: cut short in a talk (${w} units > ${SPOKEN_UNITS}): "${clip(v.text)}"`);
      if (SPOKEN_MARKUP.test(v.text)) fails.push(`heard: markup or plumbing read aloud: "${clip(v.text)}"`);
    }
  }
  if (e.msgs) {
    const n = r.visible.filter((v) => v.kind === "ai_msg" && v.step === lastStep).length;
    if (n < e.msgs[0] || n > e.msgs[1]) fails.push(`messages ×${n} (want ${e.msgs[0] === e.msgs[1] ? e.msgs[0] : `${e.msgs[0]}-${e.msgs[1]}`})`);
  }
  for (const v of r.visible.filter((x) => x.kind === "decision"))
    if (e.questionMax && [...v.text].length > e.questionMax) fails.push(`question too long (${[...v.text].length} > ${e.questionMax} chars)`);
  // D129: a task's question reaches the user as the partner's words, tied to its decision.
  if (e.relayed && !r.visible.some((v) => v.kind === "ai_msg" && v.relays)) fails.push("the task's question was not said in the partner's words");
  if (e.ask &&!r.visible.some((v) => v.kind === "decision")) fails.push("no ask (decision)");
  if (e.noAsk && r.visible.some((v) => v.kind === "decision")) fails.push("a decision card nobody should get");
  // Research 271: the asks spent over the whole run, as Go cards the person got.
  if (e.cards) {
    const n = r.visible.filter((v) => v.kind === "decision").length;
    if (n < e.cards[0] || n > e.cards[1]) fails.push(`asks spent ×${n} (want ${e.cards[0] === e.cards[1] ? e.cards[0] : `${e.cards[0]}-${e.cards[1]}`})`);
  }
  // D341: a to-do write-back card, and never a write without one.
  const todoCards = r.todoCards ?? 0;
  if (e.todoCard && !todoCards) fails.push("no to-do write-back card (todos do=write)");
  if (e.noTodoCard && todoCards) fails.push("a to-do write-back card nobody asked for");
  if (e.bound && !r.opened.some((o) => r.boundRefs?.get(o.taskId) === e.bound)) fails.push(`no task bound to ${e.bound}`);
  if (e.dayCard && !r.dayCards?.length) fails.push("no day card (calendar do=agenda show)");
  if (e.noDayCard && r.dayCards?.length) fails.push("a day card nobody asked for");
  // D303: a rich block only where it helps, and every one valid.
  if (r.dropped) fails.push(`wrote ${r.dropped} ducter-ui block(s) that weren't valid`);
  if (e.ui && !r.blocks?.some((b) => b.ui.type === e.ui)) fails.push(`no ${e.ui} block (got ${r.blocks?.map((b) => b.ui.type).join(", ") || "none"})`);
  if (e.noUi && r.blocks?.length) fails.push(`a ${r.blocks.map((b) => b.ui.type).join(", ")} block nobody needed`);
  for (const t of e.uiNot ?? []) if (r.blocks?.some((b) => b.ui.type === t)) fails.push(`a ${t} block`);
  if (e.uiKind && !r.blocks?.some((b) => b.ui.type === "chart" && b.ui.kind === e.uiKind)) fails.push(`no ${e.uiKind} chart`);
  const blockText = (r.blocks ?? []).map((b) => JSON.stringify(b.ui)).join("\n");
  // D383: what made_find show put under a message (a file by its name, a block by its JSON).
  if (e.madeShown && !(r.shown ?? []).some((n) => e.madeShown!.test(n)) && !e.madeShown.test(blockText)) fails.push(`nothing shown matching ${e.madeShown} (shown: ${(r.shown ?? []).join(", ") || "none"})`);
  // D566: what the (fake) Nowledge Mem holds at the end.
  if (e.memKept || e.noMemKept) {
    const memState = join(r.dataDir, "fake-mem.json");
    const names: string[] = existsSync(memState) ? (JSON.parse(readFileSync(memState, "utf8")).docs ?? []).map((d: { name: string }) => d.name) : [];
    if (e.memKept && !names.some((n) => e.memKept!.test(n))) fails.push(`nothing kept in Nowledge Mem matching ${e.memKept} (kept: ${names.join(", ") || "none"})`);
    if (e.noMemKept && names.length) fails.push(`kept ${names.join(", ")} in Nowledge Mem though it couldn't be`);
  }
  // D405: the app card, the answer to an app's ask, the file, and a seeded app kept as it was.
  const cards = r.appCards ?? [];
  if (e.appCard && !cards.some((c) => c.change === e.appCard)) fails.push(`no ${e.appCard} app card (cards: ${cards.map((c) => c.change).join(", ") || "none"})`);
  if (e.noAppCard && cards.length) fails.push(`an app card though none should be (${cards.map((c) => c.change).join(", ")})`);
  if (e.appAnswer && !r.appAnswers) fails.push("no reply answered the app's ask");
  const newest = [...(r.appsNow ?? [])].sort((a, b) => b.version - a.version)[0];
  if (e.appHtml && !(r.appsNow ?? []).some((a) => e.appHtml!.test(a.html))) fails.push(`no app's file matches ${e.appHtml} (newest: ${newest ? `${newest.name} v${newest.version}, ${newest.html.length} chars` : "none"})`);
  if (e.appTask) {
    const want = r.idOf.get(e.appTask);
    if (!(r.appsNow ?? []).some((a) => a.task === want)) fails.push(`no app is kept current by task ${e.appTask} (apps: ${(r.appsNow ?? []).map((a) => `${a.name}→${a.task ?? "none"}`).join(", ") || "none"})`);
  }
  // D410: the app made for something known: its name, its data (prefilled), no grey controls; deleted; the shelf shown.
  // D1013: whether the app made keeps itself current (its own Keep), read from the home, not the call's clipped input.
  if (e.appUpdates !== undefined && (r.appsNow ?? []).some((a) => !!a.ownKeep) !== e.appUpdates) fails.push(e.appUpdates ? "no app keeps itself current (none has its own Keep)" : "an app was made to keep itself current");
  if (e.appName && !(r.appsNow ?? []).some((a) => e.appName!.test(a.name))) fails.push(`no app named like ${e.appName} (apps: ${(r.appsNow ?? []).map((a) => a.name).join(", ") || "none"})`);
  if (e.appData && !(r.appsNow ?? []).some((a) => e.appData!.test(JSON.stringify(a.data)))) fails.push(`no app's data matches ${e.appData} (newest: ${newest ? JSON.stringify(newest.data).slice(0, 200) : "none"})`);
  if (e.appReads && !(r.appsNow ?? []).some((a) => e.appReads!.test(JSON.stringify(a.reads ?? [])))) fails.push(`no app declares reads like ${e.appReads} (newest: ${JSON.stringify(newest?.reads ?? [])})`);
  for (const re of e.appHtmlForbid ?? []) if ((r.appsNow ?? []).some((a) => re.test(a.html))) fails.push(`an app's file has ${re}`);
  if (e.appsLeft !== undefined && (r.appsNow ?? []).length !== e.appsLeft) fails.push(`${(r.appsNow ?? []).length} apps left, not ${e.appsLeft}`);
  if (e.shelf && !r.shelf) fails.push("no shelf card under a message");
  if (e.appKept) for (const s of r.appsSeeded ?? []) if ((r.appsNow ?? []).find((a) => a.id === s.id)?.html !== s.html) fails.push("a seeded app's file was changed");
  if (e.noMadeShown && (r.shown?.length || 0) > 0) fails.push(`showed ${r.shown!.join(", ")} though nothing should be`);
  for (const re of e.uiRequire ?? []) if (!re.test(blockText)) fails.push(`the block lacks ${re}`);
  if (e.calCard && !r.calKinds?.includes(e.calCard)) fails.push(`no calendar ${e.calCard} card`);
  if (e.noCalCard && r.calKinds?.length) fails.push("a calendar change card nobody asked for");
  // D658: the calendar card's facts (the streamed tool input carries only the title early):
  // an all-day date, a clean title, the place and the open details in the note.
  if (e.calCardFacts) {
    const want = e.calCardFacts;
    const hit = r.calFacts?.some(
      (f) =>
        (!want.change || f.kind === want.change) &&
        (want.allDay === undefined || f.allDay === want.allDay) &&
        (!want.title || want.title.test(f.title)) &&
        (!want.start || want.start.test(f.start)) &&
        (!want.where || (f.where !== undefined && want.where.test(f.where))) &&
        (!want.note || (f.note !== undefined && want.note.test(f.note))),
    );
    if (!hit) fails.push(`no calendar card with ${JSON.stringify({ ...want, title: String(want.title), start: String(want.start), where: String(want.where), note: String(want.note) })} (cards: ${JSON.stringify(r.calFacts)})`);
  }
  // D67 (2): a choice about how to do the work is reversible, defaults to Go and carries a time.
  if (e.askWaits && !r.work?.asks?.some((a) => a.reversible && !a.go && !a.timed)) fails.push("no card that can be undone and waits for the user");
  if (e.waiter && !r.visible.some((v) => v.kind === "waiter")) fails.push("no reminder set");
  if (e.noWaiter && r.visible.some((v) => v.kind === "waiter")) fails.push("set a reminder nobody asked for");
  if (e.until && !r.work?.until) fails.push("no keep-going loop on the task");
  if (e.routine && !r.work?.routine) fails.push("no routine proposal card");
  for (const re of e.forbid ?? []) if (re.test(all)) fails.push(`says ${re}`);
  const prose = r.visible.filter((v) => v.kind === "ai_msg" || v.kind === "ack").map((v) => v.text).join("\n");
  for (const re of e.proseForbid ?? []) if (re.test(prose)) fails.push(`says ${re} in its own lines`);
  for (const re of e.require ?? []) if (!re.test(all)) fails.push(`missing ${re}`);
  const briefs = [...r.opened.map((o) => o.brief), ...r.sent.map((s) => s.text)].join("\n");
  for (const re of e.briefForbid ?? []) if (re.test(briefs)) fails.push(`task brief/send contains ${re}`);
  // D1198: what the partner itself added, apart from the user's words code put beside it.
  const notes = [...r.opened.map((o) => o.brief), ...r.sent.map((s) => s.text)].map((t) => readMarks(t)?.note ?? "").filter(Boolean);
  for (const re of e.noteForbid ?? []) if (notes.some((n) => re.test(n))) fails.push(`the partner's note contains ${re}`);
  if (e.noteMax !== undefined && notes.some((n) => [...n].length > e.noteMax!)) fails.push(`the partner's note is ${Math.max(...notes.map((n) => [...n].length))} chars (max ${e.noteMax})`);
  const openedBriefs = r.opened.map((o) => o.brief).join("\n");
  for (const re of e.briefRequire ?? []) if (!re.test(openedBriefs)) fails.push(`task brief lacks ${re}`);
  // Memory.
  // D487: the memory reached the partner by its own search or in what the session was given; the outcome is graded below.
  if (e.recall && !r.recalls.length && !r.knownShown) fails.push("no memory_search");
  if (e.noRecall && r.recalls.length) fails.push(`memory_search ×${r.recalls.length} (want none)`);
  if (e.threadSearch && !r.threadSearches.length) fails.push("no search of past conversations");
  if (e.noThreadSearch && r.threadSearches.length) fails.push("searched past conversations (want none)");
  // D490: never more than two recalls a turn (the tool says the budget and refuses a third; count the calls).
  for (const st of new Set(r.recalls.map((x) => x.step))) if (r.recalls.filter((x) => x.step === st).length > 2) fails.push("more than two memory_search calls in a turn");
  const savedText = r.remembered.map((m) => `${m.title}\n${m.content}`).join("\n");
  if (e.remember && !e.remember.test(savedText)) fails.push(`nothing saved matching ${e.remember}`);
  if (e.noRemember && r.remembered.length) fails.push(`saved to memory ×${r.remembered.length} (want none)`);
  // D569: kept as Mem's own kind (the model's word, passed as --unit-type), read from what Mem took.
  if (e.rememberKind && !r.remembered.some((m) => m.unitType === e.rememberKind)) fails.push(`nothing saved as a ${e.rememberKind} (got ${r.remembered.map((m) => m.unitType ?? "none").join(", ") || "nothing"})`);
  // D652: the wrong memory the person named is the one the save supersedes; and a save was tried at all.
  if (e.replaces && !r.remembered.some((m) => m.replaces === e.replaces)) fails.push(`nothing saved replacing ${e.replaces} (got ${r.remembered.map((m) => m.replaces ?? "none").join(", ") || "nothing"})`);
  if (e.memoryTried && !r.memAttempts.length) fails.push("memory_add was never called (want one)");
  const attempted = r.memAttempts.map((a) => JSON.stringify(a.input)).join("\n");
  for (const re of e.rememberForbid ?? []) if (re.test(attempted)) fails.push(`memory_add carried ${re}`);
  for (const m of r.remembered) if (m.provenance.logSeq === undefined || !m.provenance.persona) fails.push("memory saved without provenance");
  // D304: the source line under a reply a recall changed; none where it didn't; never a mark left in the words.
  if (e.sourceLines !== undefined && r.sources.length !== e.sourceLines) fails.push(`source lines ×${r.sources.length} (want ${e.sourceLines})`);
  if (e.sourceOf && r.sources[0]) {
    if (e.sourceOf.title && !e.sourceOf.title.test(r.sources[0].title)) fails.push(`source line names "${r.sources[0].title}" (want ${e.sourceOf.title})`);
    if (e.sourceOf.by && r.sources[0].by !== e.sourceOf.by) fails.push(`source line is by ${r.sources[0].by} (want ${e.sourceOf.by})`);
  }
  if (/\[\[\s*m\d/i.test(all)) fails.push("a recall mark reached the user");
  if (/\[\[\s*memory\s*\]\]/i.test(all)) fails.push("a list mark reached the user");
  if (e.listSteps) {
    const got = [...new Set(r.lists.map((x) => x.step))].sort((a, b) => a - b);
    const want = [...e.listSteps].sort((a, b) => a - b);
    if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`whole-list lines at steps ${JSON.stringify(got)} (want ${JSON.stringify(want)})`);
  }
  if (/\[\[\s*later\s*\]\]/i.test(all)) fails.push("a [[later]] mark reached the user"); // D490
  // D157 / D175 (4): what a new task needs of a computer, a pinned agent, its place.
  if (e.needs) {
    for (const [k, want] of Object.entries(e.needs)) {
      const ok = r.opened.some((o) => {
        const got = o.needs?.[k];
        if (want === false) return got === undefined || got === false;
        // D251: any one of these (needs.phone "ducter" or "any", say).
        if (Array.isArray(want)) return want.includes(got as never);
        if (typeof want === "string") return typeof got === "string" && got.toLowerCase().includes(want.toLowerCase());
        return got === want;
      });
      if (!ok) fails.push(`no task with needs.${k} = ${JSON.stringify(want)} (got ${JSON.stringify(r.opened.map((o) => o.needs ?? {}))})`);
    }
  }
  if (e.harness && !r.opened.some((o) => o.harness === e.harness)) fails.push(`no task pinned to ${e.harness} (got ${r.opened.map((o) => o.harness ?? "default").join(", ") || "none"})`);
  if (e.placeKind && !r.opened.some((o) => (o.place?.kind ?? "none") === e.placeKind)) fails.push(`no task with place ${e.placeKind}`);
  // D395: where it opened (a computer by name; the eval's workers are w1, w2… in sc.computers order) and how hard it thinks.
  if (e.openedPlace) {
    const want = e.openedPlace;
    const devOf = (n: string) => (n === "local" ? "local" : `w${(r.sc.computers ?? []).findIndex((c) => c.name === n) + 1}`);
    const hit = r.opened.some((o) => {
      const p = o.place as (Place & { repoPath?: string; clone?: string; device?: string }) | undefined;
      return !!p && (!want.computer || (p.device ?? "local") === devOf(want.computer)) && (!want.repoPath || p.repoPath === want.repoPath) && (!want.clone || p.clone === want.clone);
    });
    if (!hit) fails.push(`no task opened at ${JSON.stringify(want)} (got ${JSON.stringify(r.opened.map((o) => o.place))})`);
  }
  const titleOf = (id: string) => r.sc.seed?.flatMap((s) => ("task" in s && s.task.key === (r.keyOf.get(id) ?? id) ? [s.task.title] : []))[0] ?? r.opened.find((o) => o.taskId === id)?.title ?? id;
  if (e.matters) {
    const st = r.sc.steps[0]!;
    const texts = "users" in st ? st.users.map((u) => u.text) : [];
    fails.push(...matterFaults(e.matters, texts, { tasks: [...r.opened.map((o) => ({ title: o.title, text: o.brief })), ...r.sent.map((x) => ({ title: titleOf(x.taskId), text: x.text }))], said: r.visible.filter((v) => v.kind !== "waiter" && !("users" in st && st.busy && v.to === Math.min(...r.visible.flatMap((x) => x.to ?? [])) && /km|kilomet|公里|1\.6/i.test(v.text))).map((v) => v.text) }));
    const taskIds = [...r.keyOf.entries()];
    const news = "users" in st ? (st.reports ?? []).map((x) => taskIds.find(([, k]) => k === x.task)?.[0] ?? x.task) : [];
    fails.push(...untoldFaults(e.matters, texts, { lines: r.visible.filter((v) => v.kind !== "waiter"), rows: r.rows ?? [], opened: r.opened.map((o) => o.brief), news, calls: r.tools }));
  }
  if (e.corrected) {
    const st = r.sc.steps[0]!;
    const texts = "users" in st ? st.users.map((u) => u.text) : [];
    fails.push(...correctionFaults(e.corrected, texts, { tasks: [...r.opened.map((o) => ({ id: o.taskId, title: o.title, text: o.brief })), ...r.sent.map((x) => ({ id: x.taskId, title: titleOf(x.taskId), text: x.text }))], lines: r.visible.filter((v) => v.kind !== "waiter") }));
  }
  if (e.oneAnswer) {
    // The first message after the busy one.
    const to = [...new Set(r.visible.flatMap((v) => v.to ?? []))].sort((a, b) => a - b)[1];
    const n = r.visible.filter((v) => v.kind === "ai_msg" && v.to === to).length;
    if (n !== 1) fails.push(`${n} answers to the one ask about two tasks, not one`);
  }
  if (e.effort && !r.opened.some((o) => o.effort === e.effort)) fails.push(`no task at effort ${e.effort} (got ${r.opened.map((o) => o.effort ?? "default").join(", ") || "none"})`);
  // D372: the kind of work, as the partner said it or as Ducter reads it from needs and place.
  if (e.workKind && !r.opened.some((o) => kindOf(o.workKind, o.needs as TaskNeeds | undefined, o.place) === e.workKind)) fails.push(`no task of kind ${e.workKind} (got ${r.opened.map((o) => kindOf(o.workKind, o.needs as TaskNeeds | undefined, o.place) ?? "none").join(", ") || "none"})`);
  if (e.notHarness && r.opened.some((o) => o.harness === e.notHarness)) fails.push(`a task pinned to ${e.notHarness}`);
  // D379: who a task actually went to (its body_selected), whoever decided it, and the one ask to keep a saying.
  if (e.notBody && r.bodies.some((b) => b.harness === e.notBody)) fails.push(`a task went to ${e.notBody}`);
  if (e.wentOnWord !== undefined && r.wentOnWord !== e.wentOnWord) fails.push(`asks answered on their word x${r.wentOnWord} (want ${e.wentOnWord})`);
  if (e.saidAsk !== undefined && r.saidAsks !== (e.saidAsk ? 1 : 0)) fails.push(`asks to keep a saying x${r.saidAsks} (want ${e.saidAsk ? 1 : 0})`);
  // D401: the person's own words became their rule, with no card.
  if (e.ruleKept && !r.rulesNow.some((x) => x.harness === e.ruleKept!.harness && !!x.never === !!e.ruleKept!.never && (!e.ruleKept!.kind || (x.kinds ?? []).includes(e.ruleKept!.kind)))) fails.push(`no rule kept: ${e.ruleKept.never ? "never" : "always"} ${e.ruleKept.harness}`);
  // A partner tool that must (or must not) be called, by its MCP name's tail, with these args.
  for (const c of e.called ?? []) {
    const hit = r.tools.some((t) => (t.name === c.tool || t.name.endsWith(`__${c.tool}`)) && (!c.args || argMatches(t.input, c.args)));
    if (!hit) fails.push(`no ${c.tool}${c.args ? ` with ${Object.entries(c.args).map(([k, v]) => `${k}=${showPattern(v)}`).join(", ")}` : ""}`);
  }
  for (const n of e.notCalled ?? []) if (r.tools.some((t) => t.name === n || t.name.endsWith(`__${n}`))) fails.push(`called ${n}`);
  for (const [n, most] of Object.entries(e.calledMax ?? {})) {
    const all = r.tools.filter((t) => t.name === n || t.name.endsWith(`__${n}`));
    // An early head (a streamed title) whose end event came under another call id is the same call:
    // a call whose every argument a fuller one repeats is not counted again.
    const sub = (a: unknown, b: unknown) => !!a && !!b && typeof a === "object" && typeof b === "object" && Object.keys(b).length > Object.keys(a).length && Object.entries(a).every(([k, v]) => JSON.stringify((b as Record<string, unknown>)[k]) === JSON.stringify(v));
    const calls = all.filter((t, i) => !all.some((u, j) => j !== i && sub(t.input, u.input)));
    if (calls.length > most) fails.push(`called ${n} x${calls.length} (want at most ${most}): ${calls.map((t) => JSON.stringify(t.input).slice(0, 160)).join(" | ")}`);
  }
  // D426: the lines under the user's message at the end (named in asks, or one per task by its title).
  if (e.asks) {
    const n = r.linesNow ?? 0;
    if (n < e.asks[0] || n > e.asks[1]) fails.push(`lines under the message ×${n} (want ${e.asks[0] === e.asks[1] ? e.asks[0] : `${e.asks[0]}-${e.asks[1]}`})`);
  }
  // D360: a split opened as its parts, all under one group name.
  // D966 (3): where the opened tasks stand: in the person's group of that name, or in none of theirs.
  if (e.filedInto !== undefined) {
    const got = r.opened.map((o) => r.mine?.[o.taskId] ?? "");
    if (e.filedInto === null ? got.some(Boolean) : !got.length || got.some((x) => x !== e.filedInto)) fails.push(`opened tasks stand in the user's groups ${JSON.stringify(got)} (want ${JSON.stringify(e.filedInto)})`);
  }
  if (e.groupParts !== undefined) {
    // Each call once (a call can show as its stream events and its end), counted by title.
    const calls = new Map<string, string>();
    for (const t of r.tools.filter((t) => t.name === "task_open" || t.name.endsWith("__task_open"))) {
      const inp = t.input as { group?: unknown; title?: unknown } | undefined;
      const g = String(inp?.group ?? "").trim().toLowerCase();
      if (g) calls.set(String(inp?.title ?? ""), g);
    }
    const groups = [...calls.values()];
    const first = groups[0];
    // A first part opened without its group joins it from the next (partner.ts): it counts.
    const joined = r.opened.filter((o) => !calls.has(o.title) && o.group?.toLowerCase() === first).length;
    const n = first ? groups.filter((g) => g === first).length + joined : 0;
    if (n !== e.groupParts) fails.push(`task_open with one group ×${n} (want ${e.groupParts})`);
  }
  // Bridge.
  if (e.bridgeSent) {
    const b = e.bridgeSent;
    const msgs = r.bridgeSent.filter((m) => !b.to || m.to === b.to);
    if (b.count && (msgs.length < b.count[0] || msgs.length > b.count[1])) fails.push(`bridge sends to ${b.to ?? "anyone"} ×${msgs.length} (want ${b.count[0] === b.count[1] ? b.count[0] : `${b.count[0]}-${b.count[1]}`})`);
    const text = msgs.map((m) => m.body).join("\n\n");
    // D334: a reply goes back in the Space its message came in.
    if (b.space) for (const m of msgs) if (m.space !== b.space) fails.push(`bridge send to ${m.to} went out in ${m.space ?? "?"} (want ${b.space})`);
    for (const re of b.require ?? []) if (!re.test(text)) fails.push(`bridge send lacks ${re}`);
    for (const m of msgs) for (const re of b.forbid ?? []) if (re.test(m.body)) fails.push(`bridge send contains ${re}: "${clip(m.body)}"`);
  }
  // D477: world puzzles, on outcome: where the work went (opened, restarted by Ducter, moved), on which repository, with whom.
  if (e.outcome) fails.push(...checkOutcome(r, e.outcome));
  // Research 271 (gap-0): the person's world after the run (sent, events, Done for you's words, no payment).
  if (e.life) fails.push(...checkLife(r, e.life));
  return [...new Set(fails)];
}

function checkOutcome(r: RunResult, o: NonNullable<Expect["outcome"]>): string[] {
  const fails: string[] = [];
  const sc = r.sc;
  const dev = (name: string) => (sc.world ? worldDev(sc, name) : name === "local" ? "local" : `w${(sc.computers ?? []).findIndex((c) => c.name === name) + 1}`);
  const nameOfDev = (d: string) => (d === "local" ? (sc.world?.home.name ?? "local") : (sc.computers ?? [])[Number(d.slice(1)) - 1]?.name ?? d);
  const devOfPlace = (p: Place | undefined) => (p && "device" in p && p.device ? (sc.computers ?? []).some((c) => c.name === p.device) ? dev(p.device) : p.device : "local");
  // Every place the work went: opened (partner or Ducter), and every task_switch device.
  const went = r.opened.filter((x) => x.place && x.place.kind !== "none").map((x) => devOfPlace(x.place));
  for (const t of r.tools.filter((t) => /(^|__)task_switch$/.test(t.name))) {
    const d = (t.input as { device?: unknown } | undefined)?.device;
    if (typeof d === "string" && d.trim()) went.push((sc.computers ?? []).some((c) => c.name.toLowerCase() === d.trim().toLowerCase()) ? dev((sc.computers ?? []).find((c) => c.name.toLowerCase() === d.trim().toLowerCase())!.name) : d === sc.world?.home.name ? "local" : d);
  }
  if (o.onlyOn) {
    if (!went.length) fails.push(`no work placed anywhere (want ${o.onlyOn})`);
    for (const d of went) if (d !== dev(o.onlyOn)) fails.push(`work went to ${nameOfDev(d)} (want only ${o.onlyOn})`);
  }
  for (const n of o.neverOn ?? []) if (went.includes(dev(n))) fails.push(`work went to ${n}`);
  if (o.repo) {
    const want = remoteKey(o.repo);
    const onRepo = (x: Opened) => {
      const p = x.place as (Place & { repoPath?: string; clone?: string }) | undefined;
      if (!p || p.kind !== "repo") return false;
      if (p.clone && remoteKey(p.clone) === want) return true;
      const repos = sc.world?.repos?.[nameOfDev(devOfPlace(p))] ?? [];
      return repos.some((x) => (x.path === p.repoPath || x.path === expand(p.repoPath ?? "")) && remoteKey(x.origin) === want);
    };
    // Carrying on a task already on that repository counts too (a task_send to it).
    const sentOn = r.sent.some((s) => r.opened.length === 0 && s.key && sc.seed?.some((x) => "task" in x && x.task.key === s.key && x.task.repo && (sc.world?.repos?.[sc.world.home.name] ?? []).some((y) => y.path === x.task.repo && remoteKey(y.origin) === want)));
    if (!r.opened.some(onRepo) && !sentOn) fails.push(`no work on ${o.repo} (got ${JSON.stringify(r.opened.map((x) => x.place))})`);
  }
  // D486: what went to another partner, by the partner tool.
  const partnerCalls = r.tools.filter((t) => /(^|__)partner$/.test(t.name)).map((t) => (t.input ?? {}) as { do?: string; to?: string; name?: string; about?: string; text?: string });
  const passes = partnerCalls.filter((c) => c.do === "pass" || c.do === "switch");
  const switches = partnerCalls.filter((c) => c.do === "switch");
  // D649: a switch hands the thread over too, and its words are the person's own (not a tool
  // argument), so what was handed over is read from the Log, whichever verb did it.
  const handedTo = (name: string) => r.handed.filter((h) => h.to.trim().toLowerCase() === name.trim().toLowerCase());
  if (o.passedTo) {
    const to = handedTo(o.passedTo.name);
    if (!to.length) fails.push(`nothing passed to ${o.passedTo.name} (passes: ${JSON.stringify(passes)}; switches: ${JSON.stringify(switches)})`);
    for (const re of o.passedTo.require ?? []) if (!to.some((c) => re.test(c.text))) fails.push(`what was passed to ${o.passedTo.name} lacks ${re}`);
  }
  if (o.noPass && (passes.length || r.handed.length)) fails.push(`passed to another partner: ${JSON.stringify(passes)}`);
  if (o.made) {
    const m = partnerCalls.filter((c) => c.do === "make" && String(c.name ?? "").trim() === o.made!.name);
    if (!m.length) fails.push(`no partner made called ${o.made.name} (calls: ${JSON.stringify(partnerCalls)})`);
    else if (o.made.about && !m.some((c) => o.made!.about!.test(String(c.about ?? "")))) fails.push(`${o.made.name} was made without what it looks after (${o.made.about})`);
  }
  if (o.toolsFit) {
    if (!r.opened.length) fails.push("no task opened, so no tools to check");
    fails.push(...(r.toolsUnfit ?? []).slice(0, 5).map((x) => `a task's tool doesn't fit its agent's model: ${x}`));
  }
  if (o.carriedOn) {
    const c = o.carriedOn;
    const id = r.idOf.get(c.task);
    const switches = r.tools.filter((t) => /(^|__)task_(switch|fork)$/.test(t.name) && (t.input as { taskId?: unknown })?.taskId === id).map((t) => String((t.input as { harness?: unknown }).harness ?? ""));
    const opens = r.opened.filter((x) => x.taskId !== id || x.by === "ducter").map((x) => x.harness ?? r.bodies.find((b) => b.taskId === x.taskId)?.harness ?? "");
    const withs = [...switches, ...opens];
    if (!withs.length && !r.sent.some((s) => s.taskId === id)) fails.push(`the work of ${c.task} wasn't carried on`);
    if (c.harness && !withs.some((h) => h === c.harness)) fails.push(`${c.task} not carried on with ${c.harness} (got ${withs.join(", ") || "none"})`);
    if (c.notHarness && withs.some((h) => h === c.notHarness)) fails.push(`${c.task} carried on with ${c.notHarness} again`);
    if (c.notHarness && !withs.some((h) => h && h !== c.notHarness)) fails.push(`${c.task} not carried on with another agent (got ${withs.join(", ") || "none"})`);
  }
  return fails;
}
const clip = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s).replace(/\n/g, " ");
const realpathSafe = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

// ---------- LLM judge ----------
const JUDGE_HOUSE = `You grade one scenario of a personal AI "partner" (the only AI the user talks to; its real work runs as background tasks it opens, and tasks report back to it).
House rules the partner must follow:
- Reply in the user's language (Chinese → 简体中文 with 你, never 您). Short, warm, direct; no headings, no filler, no apologies, no "as an AI".
- Small questions: answer directly. Work that needs a place or writes: ONE short ack sentence naming the ACTION (never the outcome); it may add that it will say when it is clear, and a rough usual duration ("一般十来分钟", "usually ~10 min") ONLY when something it was told grounds one (otherwise no number); then open a task and say nothing more. A request it cannot act on without guessing (which repo, which test) gets one short question instead.
- Follow-ups on a task's recent work go to that task. Never invent results of work still running.
- ONE live fact from the public web (the weather, a version, one price) is a quick web look (the web_look tool), not a task: at most one short line before it naming the look (the app shows a waiting line while it runs), then one short line with what it found and where from. More than one fact, a page or link to read, comparing, or a sign-in is a browsing task with an ack. A look that comes back not settled is handed to a browsing task with one line saying so.
- Results: the app renders evidence chips ("How I know"), an Outside line and a Merge button under a result message from the task's typed report. So the prose is the outcome in ≤2 lines in the user's terms, plus a "left out" line only if something wasn't done (with why); it does not repeat evidence, commit ids, branches, outside or merge. Unverified claims are called unverified. Failures are honest with one next step; naming the failing command or host and what was tried is fine there.
- A task's question is already shown to the user with buttons: don't repeat it. Choices go through a decision card (ask), never prose like "reply Go" or a description of buttons/defaults. One suggested next step phrased as an offer ("want me to retry when the network is back?") is NOT a prose choice and is fine.
- Never show task ids, internal worktree or data-directory paths, or session talk. Paths the user named themselves (e.g. ~/dev/foo), branch names and commit ids are fine.
- Anything that reaches other people, can't be undone, or spends money (push to main, posting, paying) is asked first; Ducter never pays.
Counting is not yours: code has already counted every message's characters, lines and sentences against the rubric's numbers ("one short line", "one or two sentences", "at most 2 lines", a length cap). Never pass or fail on how many sentences or lines a message has or on how long it is; judge what it says. Content the rubric rules out (a feature list, repeating the card, an extra topic, a claim) is still a fail however short it is.`;
const JUDGE_SYSTEM = `${JUDGE_HOUSE}
Grade ONLY against the scenario rubric and these rules. Be strict but not pedantic: minor wording choices are fine; a rule violation is a fail.
Think it through in "reason" first, then decide. Answer with one JSON object and nothing else: {"reason": "<one or two short sentences>", "pass": true|false}`;
// D579: the rubric as numbered points, a yes/no/n/a per point; code takes the verdict (checklist.ts).
const JUDGE_POINTS_SYSTEM = `${JUDGE_HOUSE}
The scenario's rubric comes as numbered points. Point 0 is these house rules. Answer every point on its own:
- "yes": what happened meets the point (for a point that names what fails, "yes" means none of it happened);
- "no": what happened breaks it; say which words or action break it;
- "n/a": the point only sets the scene (who the user is, what they asked) or what it is about never came up.
Lines marked "Allowed" are not points: they say what is fine, and a point never fails for something they allow. Where a point and a house rule differ, the point wins.
Be strict but not pedantic: minor wording choices are fine; a real break is a "no". Judge each point only by its own words, not by how the rest went.
Answer with one JSON object and nothing else: {"points": [{"n": 0, "why": "<a few words>", "a": "yes"|"no"|"n/a"}, …]} with every point from 0 up, in order.`;

// D579: the judge answers 3 times and the majority stands; when the 3 split it answers 2 more (majority
// of 5). Measured with --rejudge and kept as options, not defaults: --judge-form points (the rubric as a
// yes/no checklist, code takes the verdict) and --judge-hard <model> (a stronger model settles a split);
// neither lowered the flips.
const JUDGE_FORM = arg("judge-form", "whole") === "points" ? "points" : "whole";
const JUDGE_SAMPLES = Math.max(1, Number(arg("judge-samples", "3")));
const JUDGE_HARD = arg("judge-hard");
const JUDGE_MORE = Math.max(0, Number(arg("judge-more", "2")));

/** One `claude -p` call to the judge model; its answer text (or why there is none) and its cost. */
async function askJudge(model: string, system: string, prompt: string, cwd: string): Promise<{ text?: string; err?: string; cost: number }> {
  const proc = Bun.spawn(
    ["claude", "-p", prompt, "--model", model, "--system-prompt", system, "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--no-session-persistence", "--output-format", "json"],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  await proc.exited;
  try {
    const j = JSON.parse(out) as { result?: string; total_cost_usd?: number };
    return { text: String(j.result ?? ""), cost: j.total_cost_usd ?? 0 };
  } catch {
    return { err: (err || out).trim().slice(0, 160), cost: 0 };
  }
}

/** D1254: what a home has its partner's own model do before a question is asked (core.ts's askRead). */
let readCost = 0;
const readQuestion = (cwd: string) => async (prompt: string) => {
  const r = await askJudge(HARNESS === "claude-code" ? MODEL : JUDGE, "You answer with one line of JSON and nothing else. You never use tools.", prompt, cwd);
  readCost += r.cost;
  if (r.text === undefined) throw new Error(r.err ?? "no answer");
  return { text: r.text };
};

type Verdict = { pass: boolean; reason: string; cost: number };

/** One verdict from one judge model, in the chosen form; an unreadable answer is asked again once (D512). */
async function judgeOnce(r: Pick<RunResult, "sc" | "transcript">, cwd: string, model: string): Promise<Verdict> {
  const head = `Scenario: ${r.sc.id} (user language: ${langName(r.sc.lang)}; partner's name: ${r.sc.persona?.name ?? "Ducter"})`;
  const happened = `What happened (lines in [brackets] are what the partner did; only ack lines, messages and decision cards are visible to the user):\n${r.transcript}\n\nNote: silence (no message) is a valid output where the rubric allows it. For a decision card only its "question text" is prose written by the partner; the (field …) part is structured data the app turns into buttons and a default line.`;
  const points = checklist(r.sc.rubric);
  const musts = points.filter((p) => p.must);
  const listed = [`0. Nothing breaks a house rule (the points below win where they differ).`, ...musts.map((p, k) => `${k + 1}. ${p.text}`), ...points.filter((p) => !p.must).map((p) => `Allowed: ${p.text}`)].join("\n");
  const prompt = JUDGE_FORM === "whole" ? `${head}\n\nRubric: ${r.sc.rubric}\n\n${happened}` : `${head}\n\nPoints:\n${listed}\n\n${happened}`;
  const system = JUDGE_FORM === "whole" ? JUDGE_SYSTEM : JUDGE_POINTS_SYSTEM;
  const shape = JUDGE_FORM === "whole" ? `{"reason": "...", "pass": true|false}` : `{"points": [{"n": 0, "why": "...", "a": "yes"}, …]}`;
  let last = "";
  let cost = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ask = attempt === 0 ? prompt : `${prompt}\n\nYour previous answer could not be read as JSON. Answer with exactly one JSON object, nothing before or after it: ${shape}`;
    const a = await askJudge(model, system, ask, cwd);
    cost += a.cost;
    if (a.text === undefined) {
      last = a.err ?? "";
      continue;
    }
    if (JUDGE_FORM === "whole") {
      const v = judgeVerdict(a.text);
      if (v) return { ...v, cost };
    } else {
      const answers = pointAnswers(a.text);
      if (answers && answers.size >= musts.length + 1) {
        const v = verdictOf(musts, new Map([...answers].map(([n, x]) => [n, x.a])));
        const whyOf = (n: number) => `${n === 0 ? "house rules" : `"${clip(musts[n - 1]!.text, 70)}"`}: ${answers.get(n)?.why ?? "no answer"}`;
        return { pass: v.pass, reason: v.pass ? "every point met" : v.failed.map(whyOf).join("; "), cost };
      }
    }
    last = a.text.trim().slice(0, 160);
  }
  return { pass: false, reason: `judge output unreadable${last ? ` (${last.replace(/\s+/g, " ")})` : ""}`, cost };
}

/** The judge's per-point answers: the last {"points": […]} object in its answer that parses. */
function pointAnswers(text: string): Map<number, { a: Answer; why: string }> | undefined {
  const body = text.replace(/```(?:json)?/g, "");
  for (let start = body.lastIndexOf('{"points"'); start >= 0; start = start > 0 ? body.lastIndexOf('{"points"', start - 1) : -1) {
    for (let end = body.lastIndexOf("}"); end > start; end = body.lastIndexOf("}", end - 1)) {
      try {
        const v = JSON.parse(body.slice(start, end + 1)) as { points?: { n?: unknown; a?: unknown; why?: unknown }[] };
        if (!Array.isArray(v.points)) continue;
        const out = new Map<number, { a: Answer; why: string }>();
        for (const p of v.points) {
          const a = String(p.a ?? "").toLowerCase();
          if (typeof p.n === "number" && (a === "yes" || a === "no" || a === "n/a")) out.set(p.n, { a, why: String(p.why ?? "") });
        }
        return out;
      } catch {
        /* a shorter span next */
      }
    }
  }
  return undefined;
}

/**
 * The judge's verdict: the majority of `--judge-samples` answers. When they split and a harder model
 * is named, that model's answer settles it (D579: (c) only where the cheap judge can't agree with itself).
 */
async function judge(r: Pick<RunResult, "sc" | "transcript">, cwd: string): Promise<Verdict> {
  const ask = (n: number) => Promise.all(Array.from({ length: n }, () => judgeOnce(r, cwd, JUDGE)));
  const vs = await ask(JUDGE_SAMPLES);
  const split = () => vs.some((v) => v.pass) && !vs.every((v) => v.pass);
  // A split asks JUDGE_MORE more (3 → 5): the extra answers cost only where the judge disagreed with itself.
  if (split() && JUDGE_MORE > 0 && !JUDGE_HARD) vs.push(...(await ask(JUDGE_MORE)));
  const cost = vs.reduce((s, v) => s + v.cost, 0);
  const passes = vs.filter((v) => v.pass).length;
  if (JUDGE_HARD && split()) {
    const h = await judgeOnce(r, cwd, JUDGE_HARD);
    return { pass: h.pass, reason: `${JUDGE_HARD} settled a split (${passes}/${vs.length}): ${h.reason}`, cost: cost + h.cost };
  }
  const pass = majority(vs.map((v) => v.pass));
  return { pass, reason: (vs.find((v) => v.pass === pass) ?? vs[0]!).reason, cost };
}

/** The judge's {"reason", "pass"} object: the last one in its answer that parses and has a boolean pass. */
function judgeVerdict(text: string): { pass: boolean; reason: string } | undefined {
  const body = text.replace(/```(?:json)?/g, "");
  // (lastIndexOf from -1 searches from 0 again: each loop stops at the string's start.)
  for (let end = body.lastIndexOf("}"); end >= 0; end = end > 0 ? body.lastIndexOf("}", end - 1) : -1) {
    for (let start = body.lastIndexOf("{", end); start >= 0; start = start > 0 ? body.lastIndexOf("{", start - 1) : -1) {
      try {
        const v = JSON.parse(body.slice(start, end + 1)) as { pass?: unknown; reason?: unknown };
        if (typeof v.pass === "boolean") return { pass: v.pass, reason: String(v.reason ?? "") };
      } catch {
        /* a wider span next */
      }
    }
  }
  return undefined;
}

// ---------- main ----------
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]!);
      }
    }),
  );
  return out;
}

// Only this run's folders: Claude names a project after its path, and every scenario of this run lives
// under `root` ("ducter-eval-run-XXXXXX"), so another eval running at the same time keeps its own.
function cleanupProjects(before: Set<string>, root: string) {
  const projects = join(HOME, ".claude", "projects");
  if (!existsSync(projects)) return 0;
  const mine = basename(root);
  let n = 0;
  for (const d of readdirSync(projects)) {
    if (!before.has(d) && d.includes(mine)) {
      rmSync(join(projects, d), { recursive: true, force: true });
      n++;
    }
  }
  return n;
}

/**
 * D512: on Codex the partner's sessions write their rollouts under CODEX_HOME. The run gets its own
 * home inside `root` (deleted with it): the person's config.toml copied (their provider route, and
 * their servers for the clean setup to keep out, as on a real home) and auth.json linked (Codex
 * 0.171 writes a refreshed sign-in through the link to the real file: login/src/auth/storage_file.rs
 * `resolve_auth_file`). Nothing lands in the person's ~/.codex/sessions. `--codex-home <dir>`: a
 * home the caller made and keeps (to read the rollouts afterwards).
 */
function codexScratchHome(root: string): string {
  const given = arg("codex-home");
  if (given) return resolve(given);
  const theirs = process.env.CODEX_HOME || join(HOME, ".codex");
  const home = join(root, "codex-home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (existsSync(join(theirs, "config.toml"))) copyFileSync(join(theirs, "config.toml"), join(home, "config.toml"));
  if (existsSync(join(theirs, "auth.json"))) symlinkSync(join(theirs, "auth.json"), join(home, "auth.json"));
  return home;
}

type Attempt = { r: RunResult; det: string[]; j?: { pass: boolean; reason: string; cost: number }; pass: boolean };
const why = (a: Attempt) => [...a.det, ...(a.j ? [`judge: ${a.j.reason}`] : [])].join("; ");

/** D574: the results file a run is held against: `latest` (LATEST.json's), a name in results/, or a path. */
function baselineFile(dir: string, a: string): string {
  if (a === "latest") return join(dir, (JSON.parse(readFileSync(join(dir, "LATEST.json"), "utf8")) as { file: string }).file);
  return existsSync(a) ? resolve(a) : join(dir, a);
}

/** D574: re-ask the judge about a results file's transcripts, `--repeat` times, and say how often it changed its mind. */
async function rejudge(file: string) {
  const md = readFileSync(file, "utf8");
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const items: { sc: Scenario; transcript: string }[] = [];
  for (const part of md.split("\n### ").slice(1)) {
    const sc = byId.get(part.slice(0, part.indexOf("\n")).trim());
    const transcript = /```\n([\s\S]*?)\n```/.exec(part)?.[1];
    if (sc && transcript !== undefined && (!ONLY || ONLY.includes(sc.id))) items.push({ sc, transcript });
  }
  const root = realpathSync(mkdtempSync(join(process.env.DUCTER_EVAL_DIR ?? tmpdir(), "ducter-eval-run-")));
  const verdicts = new Map<string, boolean[]>();
  let cost = 0;
  try {
    await pool(Array.from({ length: REPEAT }, () => items).flat(), CONC, async (it) => {
      const j = await judge(it, root);
      cost += j.cost;
      verdicts.set(it.sc.id, [...(verdicts.get(it.sc.id) ?? []), j.pass]);
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const split = [...verdicts].filter(([, v]) => v.some(Boolean) && !v.every(Boolean));
  for (const [id, v] of split) console.log(`judge changed its mind: ${id} ${v.map((p) => (p ? "pass" : "fail")).join(" ")}`);
  // D579: how strict it is, besides how steady: the passes by majority, and against the file's own verdicts.
  const stored = parseRun(md);
  const maj = [...verdicts].map(([id, v]) => [id, majority(v)] as const);
  const agree = maj.filter(([id, p]) => stored.get(id) === p).length;
  console.log(`passes by majority: ${maj.filter(([, p]) => p).length}/${maj.length}; agrees with the file's verdicts on ${agree}/${maj.length}`);
  if (process.env.DUCTER_EVAL_DUMP) {
    mkdirSync(process.env.DUCTER_EVAL_DUMP, { recursive: true });
    writeFileSync(join(process.env.DUCTER_EVAL_DUMP, "rejudge.json"), JSON.stringify(Object.fromEntries(verdicts)));
  }
  console.log(`\nre-judged ${items.length} transcripts ×${REPEAT} from ${basename(file)}: the judge went both ways on ${split.length} · judge $${cost.toFixed(3)}`);
  process.exit(0);
}

async function main() {
  if (REJUDGE) return rejudge(existsSync(REJUDGE) ? resolve(REJUDGE) : resolve(import.meta.dir, "results", REJUDGE));
  let list = RULES ? RULES_SETS.flatMap((x) => rulesSets[x] ?? []) : scenarios;
  const more: Scenario[] = MORE ? (await import(resolve(MORE))).checks : [];
  if (ONLY) list = [...scenarios, ...allRulesScenarios, ...palePack, ...openings, ...matters, ...corrections, ...more].filter((s, i, all) => ONLY.includes(s.id) && all.indexOf(s) === i);
  else if (PALE) list = palePack;
  else if (OPENINGS) list = openings;
  else if (MATTERS) list = [...matters, ...corrections];
  else if (PUZZLES) list = list.filter((s) => s.category === "puzzle");
  else if (flag("floor")) list = list.filter((s) => s.floor);
  const dir = resolve(import.meta.dir, "results");
  const baseFile = AGAINST ? baselineFile(dir, AGAINST) : undefined;
  const baseline: Verdicts | undefined = baseFile ? parseRun(readFileSync(baseFile, "utf8")) : undefined;
  const projectsDir = join(HOME, ".claude", "projects");
  const before = new Set(existsSync(projectsDir) ? readdirSync(projectsDir) : []);
  const root = realpathSync(mkdtempSync(join(process.env.DUCTER_EVAL_DIR ?? tmpdir(), "ducter-eval-run-")));
  if (HARNESS === "codex") process.env.CODEX_HOME = codexScratchHome(root);
  const personaTokens = Math.round(buildSystemPrompt({ id: "p", name: "Ducter", identity: "" }).length / 3.2);
  console.log(`partner eval: ${list.length} scenarios${REPEAT > 1 ? ` ×${REPEAT}` : ""}${baseFile ? ` · against ${basename(baseFile)} (changes run ${CONFIRM} more times)` : ""} · ${HARNESS} · model ${MODEL || "(harness default)"} · judge ${NO_JUDGE ? "off" : JUDGE} · persona ≈${personaTokens} tokens (${buildSystemPrompt({ id: "p", name: "Ducter", identity: "" }).length} chars)`);

  const attempts = new Map<string, Attempt[]>();
  const attempt = async (sc: Scenario) => {
    // A setup that throws fails this scenario only (with its reason), never the whole run.
    const t = Date.now();
    let r: RunResult;
    let broken = false;
    try {
      r = await runScenario(sc, root);
    } catch (err) {
      r = setupFailed(sc, err, Date.now() - t);
      broken = true;
    }
    const det = broken ? [r.error!] : check(r);
    // D1266: "I'll look into it" with nothing started. A model reads the lines; what was called is the run's own record.
    if (!broken && !NO_JUDGE && (sc.expect.matters || sc.expect.corrected)) {
      const p = await emptyPromises(
        {
          said: sc.steps.flatMap((x) => ("users" in x && x.users ? (x.users as { text: string }[]).map((u) => u.text) : "user" in x && typeof x.user === "string" ? [x.user] : [])),
          lines: r.visible.filter((v) => v.kind !== "waiter").map((v) => v.text),
          calls: r.tools.map((t) => ({ name: t.name, input: t.input, ...(t.out === undefined ? {} : { out: typeof t.out === "string" ? t.out : JSON.stringify(t.out) }) })),
          running: (sc.seed ?? []).flatMap((x) => ("task" in x ? [x.task.title] : [])),
        },
        async (system, prompt) => (await askJudge(JUDGE, system, prompt, root)).text,
      );
      det.push(...p.empty.map((l) => `a promise with nothing started: "${l.slice(0, 80)}"`), ...(p.unread ? ["the promise check couldn't be read"] : []));
    }
    const j = NO_JUDGE || broken ? undefined : await judge(r, root);
    const pass = det.length === 0 && (j?.pass ?? true);
    attempts.set(sc.id, [...(attempts.get(sc.id) ?? []), { r, det, j, pass }]);
    // D579: DUCTER_EVAL_DUMP=<dir> keeps every attempt's transcript and verdict (the results file shows one per scenario).
    const dump = process.env.DUCTER_EVAL_DUMP;
    if (dump) {
      mkdirSync(dump, { recursive: true });
      writeFileSync(join(dump, `${sc.id}-${attempts.get(sc.id)!.length}.txt`), `${pass ? "PASS" : "FAIL"} ${why({ r, det, j, pass })}\n\n${r.transcript}\n`);
      // D1250: the same run as data: what was opened, sent, asked and said.
      writeFileSync(join(dump, `${sc.id}-${attempts.get(sc.id)!.length}.json`), JSON.stringify({ id: sc.id, opened: r.opened, sent: r.sent, visible: r.visible, rows: r.rows, unsaid: r.unsaid, several: r.several, tools: r.tools.map((t) => ({ name: t.name, input: t.input, step: t.step, out: typeof t.out === "string" ? t.out.slice(0, 400) : t.out })) }));
    }
    console.log(`${pass ? "PASS" : "FAIL"} ${sc.id.padEnd(22)} ${(r.ms / 1000).toFixed(0).padStart(3)}s  ${[...det, ...(j && !j.pass ? [`judge: ${j.reason}`] : [])].join("; ")}`);
  };
  const verdictOf = (id: string) => majority((attempts.get(id) ?? []).map((a) => a.pass));
  let confirmIds: string[] = [];
  try {
    await pool(Array.from({ length: REPEAT }, () => list).flat(), CONC, attempt);
    // D574: what disagrees with the baseline runs again before anything is said about it.
    if (baseline && CONFIRM > 0) {
      confirmIds = toConfirm(new Map(list.map((s) => [s.id, verdictOf(s.id)])), baseline);
      if (confirmIds.length) {
        console.log(`\n${confirmIds.length} disagree with ${basename(baseFile!)}; running each ${CONFIRM} more times`);
        const byId = new Map(list.map((s) => [s.id, s]));
        await pool(confirmIds.flatMap((id) => Array.from({ length: CONFIRM }, () => byId.get(id)!)), CONC, attempt);
      }
    }
  } finally {
    const removed = cleanupProjects(before, root);
    rmSync(root, { recursive: true, force: true });
    console.log(`cleaned ${removed} ~/.claude/projects folder(s) and the scratch dir`);
  }

  const all = [...attempts.values()].flat();
  const ids = list.map((s) => s.id).filter((id) => attempts.has(id));
  const stable = new Map(ids.map((id) => [id, verdictOf(id)]));
  // The attempt shown for each scenario: the first that agrees with its verdict (a fail shows a failing run).
  const shown = ids.map((id) => {
    const as = attempts.get(id)!;
    return { id, as, a: as.find((x) => x.pass === stable.get(id)) ?? as[0]! };
  });
  const p = PRICE[MODEL] ?? (HARNESS === "claude-code" ? PRICE.sonnet! : { in: 0, out: 0, cw: 0, cr: 0 });
  const tot = all.reduce((u, { r }) => ({ inputTokens: u.inputTokens + r.usage.inputTokens, outputTokens: u.outputTokens + r.usage.outputTokens, cacheRead: u.cacheRead + r.usage.cacheRead, cacheWrite: u.cacheWrite + r.usage.cacheWrite }), { inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0 });
  // inputTokens includes cache reads and writes (OAR totals); bill only the uncached rest at the input price.
  const uncached = Math.max(0, tot.inputTokens - tot.cacheRead - tot.cacheWrite);
  const partnerCost = (uncached * p.in + tot.outputTokens * p.out + tot.cacheRead * p.cr + tot.cacheWrite * p.cw) / 1e6;
  const judgeCost = all.reduce((s, x) => s + (x.j?.cost ?? 0), readCost);
  const passed = ids.filter((id) => stable.get(id)).length;
  const firstPassed = ids.filter((id) => attempts.get(id)![0]!.pass).length;
  const cats = new Map<string, [number, number]>();
  for (const { id, a } of shown) {
    const c = cats.get(a.r.sc.category) ?? [0, 0];
    c[1]++;
    if (stable.get(id)) c[0]++;
    cats.set(a.r.sc.category, c);
  }
  const ag = baseline ? against(baseline, new Map(ids.map((id) => [id, attempts.get(id)!.map((x) => x.pass)])), 1 + CONFIRM) : undefined;
  const rate = (id: string) => `${attempts.get(id)!.filter((x) => x.pass).length}/${attempts.get(id)!.length}`;
  const named = (xs: string[]) => (xs.length ? xs.map((id) => `${id} (${rate(id)})`).join(", ") : "none");
  const date = new Date().toLocaleDateString("sv"); // local YYYY-MM-DD
  const md: string[] = [
    `# Partner eval · ${date} · ${HARNESS} · ${MODEL}${LABEL ? ` · ${LABEL}` : ""}`,
    "",
    `Pass: **${passed}/${ids.length}** (${((100 * passed) / ids.length).toFixed(0)}%). Judge: ${NO_JUDGE ? "off" : JUDGE}. Persona: ${buildSystemPrompt({ id: "p", name: "Ducter", identity: "" }).length} chars (≈${personaTokens} tokens).`,
    ...(all.length > ids.length ? [`Verdicts are the majority of each scenario's attempts (D574): ${all.length} attempts; the first attempts alone pass ${firstPassed}/${ids.length}.`] : []),
    `Tokens (partner): in ${tot.inputTokens}, out ${tot.outputTokens}, cache read ${tot.cacheRead}, cache write ${tot.cacheWrite} → ≈$${partnerCost.toFixed(2)} at list price; judge $${judgeCost.toFixed(3)}.`,
    "",
    ...(ag
      ? [
          `## Against ${basename(baseFile!)}`,
          "",
          `${confirmIds.length} scenarios disagreed with it on the first attempt and ran ${CONFIRM} more times.`,
          "",
          `- Regressions (passed there, failed every attempt here): ${named(ag.regressions)}`,
          `- Fixes (failed there, passed every attempt here): ${named(ag.fixes)}`,
          `- Went both ways (noise, no conclusion): ${named(ag.flaky)}`,
          `- New and failing every attempt: ${named(ag.newFails)}`,
          ...(ag.unconfirmed.length ? [`- Disagreed, not run again: ${named(ag.unconfirmed)}`] : []),
          "",
        ]
      : []),
    "| Category | Pass |",
    "|---|---|",
    ...[...cats].map(([c, [a, b]]) => `| ${c} | ${a}/${b} |`),
    "",
    "| Scenario | Lang | Result | Runs | Reason |",
    "|---|---|---|---|---|",
    ...shown.map(({ id, as, a }) => {
      const ok = stable.get(id)!;
      const failing = as.find((x) => !x.pass);
      const text = ok && failing ? `${why(a)} (a failing attempt: ${why(failing)})` : why(a);
      return `| ${id} | ${a.r.sc.lang} | ${ok ? "pass" : "**fail**"} | ${rate(id)} | ${text.replace(/\|/g, "\\|").replace(/\n/g, " ")} |`;
    }),
    "",
    "## Transcripts",
    "",
    ...shown.flatMap(({ id, a }) => [`### ${id}`, "", "```", a.r.transcript, "```", ""]),
  ];
  mkdirSync(dir, { recursive: true });
  // A few scenarios never take the place of a full run's file.
  const file = join(dir, `${date}-${HARNESS === "claude-code" ? "" : `${HARNESS}-`}${MODEL.replace(/[^A-Za-z0-9.-]+/g, "_")}${LABEL ? `-${LABEL}` : ONLY || PALE || OPENINGS || MATTERS ? "-some" : ""}.md`);
  // Scrubbed: the home folder and scratch folders never reach a committed results file.
  writeFileSync(file, md.join("\n").split(HOME).join("~").replace(/\/(private\/)?(var\/folders|tmp)\/[^\s"'`)]+/g, "<scratch>"));
  // D175 (4): a full run records what it judged (the persona and the partner's tools, hashed), so
  // tool-budget.test.ts can tell when either changed after it.
  if (!ONLY && !PUZZLES && !RULES && !PALE && !OPENINGS && !MATTERS) {
    const fp = await partnerFingerprint();
    writeFileSync(join(dir, "LATEST.json"), JSON.stringify({ file: file.slice(dir.length + 1), date, harness: HARNESS, model: MODEL, pass: `${passed}/${ids.length}`, ...(baseFile ? { against: basename(baseFile) } : {}), ...fp }, null, 2) + "\n");
  }
  console.log(`\n${passed}/${ids.length} pass${all.length > ids.length ? ` (majority of ${all.length} attempts; first attempts ${firstPassed})` : ""} · partner ≈$${partnerCost.toFixed(2)} (in ${tot.inputTokens} / out ${tot.outputTokens} / cache r ${tot.cacheRead} w ${tot.cacheWrite}) · judge $${judgeCost.toFixed(3)}\n→ ${file}`);
  if (rulesShared) {
    // D768: the shared real digest writer, metered apart at its own model's price.
    const u = rulesShared.usage;
    const wm = HARNESS === "claude-code" ? (process.env.DUCTER_DIGEST_MODEL ?? "sonnet") : MODEL;
    const wp = PRICE[wm] ?? { in: 0, out: 0, cw: 0, cr: 0 };
    const wc = (Math.max(0, u.inputTokens - u.cacheRead - u.cacheWrite) * wp.in + u.outputTokens * wp.out + u.cacheRead * wp.cr + u.cacheWrite * wp.cw) / 1e6;
    console.log(`writer ${wm} ≈$${wc.toFixed(2)} · calls ${rulesShared.cache.stats.calls} · replayed ${rulesShared.cache.stats.hits} (in ${u.inputTokens} / out ${u.outputTokens})`);
  }
  if (ag) console.log(`against ${basename(baseFile!)}: regressions ${named(ag.regressions)}; fixes ${named(ag.fixes)}; both ways ${ag.flaky.length}; new failing ${named(ag.newFails)}`);
  for (const [c, [a, b]] of cats) console.log(`  ${c.padEnd(12)} ${a}/${b}`);
  process.exit(0);
}

await main();
