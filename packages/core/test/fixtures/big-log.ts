// A made-up Log of the size and shape of a real one (D1242): how many events of each kind, how long their
// bodies are and how often one thing is said again were counted on a home that had been in use for two months. Every
// word is made up. `scale` 1 is that home (750,000 events); a test uses a small part of it.
import { existsSync } from "node:fs";
import { Database } from "bun:sqlite";
import { indexText } from "@ducter/protocol/src/search.ts";
import { forwardText } from "../../src/decisions.ts";
import { openLog, textOf } from "../../src/log.ts";

export interface BigLog {
  path: string;
  scale?: number;
  /** D1273: the same home after that many times the use: more ended work and longer tasks, and as much open work as at 1. */
  past?: number;
  /** D1273: that many Autos still on, each one task in rounds with a long stream, 30 rounds each whatever `past` is. */
  autos?: number;
  /** D1279: the 20 Autos of a home in use (9 loops, 9 routines, 2 with an inbox), with the rounds, runs, letters and
   *  tasks counted there on 2026-12-31, each number times this. */
  live?: number;
  seed?: number;
  /** The search text too: most of the file, none of what a start reads. */
  search?: boolean;
  /** When the last event was, ms. */
  now?: number;
  say?(line: string): void;
}

/** A small seeded generator, so one seed is one Log. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;
/** Counted on a home in use: each loop's steps, reports, looks, states and wakes; each routine's runs and the tasks they
 *  ran in; each inbox's letters and the tasks they became. And how often its Keep was written and its rounds read. */
const LIVE = {
  loops: [[5713, 191, 25, 2071, 287, 50, 173], [1092, 26, 0, 489, 67, 26, 22], [1544, 48, 0, 428, 58, 17, 33], [1476, 66, 0, 452, 35, 27, 61], [4333, 146, 140, 960, 106, 5, 92], [740, 17, 0, 108, 4, 12, 16], [4086, 77, 9, 509, 15, 12, 47], [393, 13, 0, 98, 2, 5, 6], [900, 24, 4, 200, 20, 10, 20]],
  routines: [[669, 446, 71, 693], [42, 30, 14, 55], [33, 22, 18, 33], [22, 22, 3, 22], [285, 59, 77, 257], [14, 2, 5, 14], [9, 1, 3, 9], [675, 1, 24, 551], [1, 1, 5, 1]],
  inboxes: [[1877, 211, 32, 4774], [1085, 23, 115, 385]],
};
const WORDS = "the build passes on every branch 看一下 this change keeps older rows 已经合并 and reads them in order 明天早上 with one test per case while nothing else moves 没有别的 so it can go out today".split(" ");

interface Row {
  at: number; // where in the home's life, 0..1
  stream: string;
  origin: string;
  kind: string;
  body: () => Record<string, unknown>;
}

export function makeBigLog(o: BigLog): { events: number; tasks: number } {
  if (existsSync(o.path)) throw new Error(`${o.path} is there already`);
  const past = o.past ?? 1;
  const scale = (o.scale ?? 1) * past;
  const r = rng(o.seed ?? 1);
  const n = (x: number) => Math.max(1, Math.round(x * scale));
  const int = (x: number) => Math.floor(r() * x);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  const id = (p: string) => `${p}${int(2 ** 32).toString(36).padStart(7, "0")}${int(36 ** 3).toString(36).padStart(3, "0")}`;
  /** About `len` characters of words, longer and shorter ones around it. */
  const text = (len: number) => {
    const want = Math.max(2, Math.round(len * (0.3 + 1.4 * r())));
    let s = "";
    while (s.length < want) s += (s ? " " : "") + pick(WORDS);
    return s.slice(0, want);
  };
  const end = o.now ?? Date.now();
  const begin = end - 55 * DAY;
  const iso = (at: number) => new Date(begin + at * (end - begin)).toISOString();
  const rows: Row[] = [];
  const add = (at: number, stream: string, origin: string, kind: string, body: () => Record<string, unknown>) => void rows.push({ at: Math.min(at, 0.999999), stream, origin, kind, body });
  /** `total` moments, each some task's while it was under way (big tasks take more). */
  const tasks = Array.from({ length: Math.max(6, n(1047)) }, (_, i, all = Math.max(6, n(1047))) => {
    const from = (i / all) * 0.985;
    return { id: id("t"), title: text(32), from, to: Math.min(0.999, from + 0.002 + 0.05 * r() ** 3), weight: 0.1 + 6 * r() ** 4, pr: `acme/app#${100 + int(4000)}`, open: i >= all - Math.max(3, n(22 / past)) };
  });
  let sum = 0;
  const cum = tasks.map((t) => (sum += t.weight));
  const someTask = () => {
    const x = r() * sum;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return tasks[lo]!;
  };
  const inTask = (total: number, kind: string, body: (t: (typeof tasks)[0], at: number) => Record<string, unknown>, origin = "system", stream = (t: (typeof tasks)[0]) => `task:${t.id}`) => {
    for (let i = n(total); i > 0; i--) {
      const t = someTask();
      const at = t.from + (t.to - t.from) * (0.001 + 0.99 * r());
      add(at, stream(t), origin, kind, () => body(t, at));
    }
  };
  const any = (total: number, stream: string, kind: string, body: (at: number) => Record<string, unknown>, origin = "system") => {
    for (let i = n(total); i > 0; i--) {
      const at = r();
      add(at, stream, origin, kind, () => body(at));
    }
  };

  // ---- tasks ----
  for (const t of tasks) {
    add(t.from, `task:${t.id}`, "partner", "task_open", () => ({ taskId: t.id, title: t.title, project: "", place: r() < 0.6 ? { kind: "repo", device: "local", repoPath: `/home/ada/${pick(["app", "site", "notes"])}`, branch: `ducter/${t.id}` } : { kind: "none" }, harness: pick(["claude-code", "codex"]), brief: text(3500), needs: { net: true }, language: "en" }));
    add(t.from, `task:${t.id}`, "system", "body_selected", () => ({ taskId: t.id, harness: "claude-code", why: { kind: "default" } }));
    add(t.from + (t.to - t.from) * 0.0005, `task:${t.id}`, "system", "task_state", () => ({ taskId: t.id, attention: "working", residency: "hot" }));
    if (!t.open) add(t.to, `task:${t.id}`, "system", "task_state", () => ({ taskId: t.id, attention: "done", residency: "archived" }));
    else add(t.to, `task:${t.id}`, "system", "task_state", () => ({ taskId: t.id, attention: tasks.indexOf(t) % 4 ? "blocked" : "working", residency: "parked" }));
  }
  inTask(79800, "task_state", (t) => ({ taskId: t.id, attention: pick(["working", "working", "needs_you", "blocked", "done_claimed"]), residency: pick(["hot", "warm", "parked"]), ...(r() < 0.1 ? { reason: text(31) } : {}) }));
  inTask(12389, "report", (t) => ({ taskId: t.id, state: pick(["progress", "progress", "progress", "done", "done", "blocked", "needs_input"]), summary: text(167), questions: [], evidence: [{ kind: "url", label: t.title, ref: `https://github.com/${t.pr.replace("#", "/pull/")}` }, { kind: "test", label: text(80), ref: text(100) }] }), "task");
  inTask(17325, "checkpoint", (t) => ({ taskId: t.id, text: text(330), ...(r() < 0.1 ? { owns: [t.pr] } : {}) }), "task");
  inTask(7707, "owned_news", (t, at) => ({ taskId: t.id, pr: t.pr, news: r() < 0.7 ? [] : [text(70)], seen: { since: iso(t.from), head: id("h"), state: at > t.from + (t.to - t.from) * 0.8 ? "merged" : "open", from: "report", ids: Array.from({ length: 14 }, () => id("c") + id("x")) } }));
  const news = new Set(rows.filter((x) => x.kind === "owned_news").map((x) => x.stream));
  for (const t of tasks) if (!t.open && news.has(`task:${t.id}`)) add(t.to, `task:${t.id}`, "system", "owned_news", () => ({ taskId: t.id, pr: t.pr, news: [], seen: { since: iso(t.from), head: id("h"), state: "merged", from: "report" } }));
  inTask(10472, "task_gist", (t) => ({ taskId: t.id, reportSeq: 1, text: text(30) }));
  inTask(4811, "waiter_look", (t) => ({ waiterId: id("w_"), taskId: t.id, ok: true, met: false, summary: text(15) }));
  inTask(5057, "task_loop", (t) => ({ taskId: t.id, state: pick(["on", "on", "paused"]), reason: text(31), everyMs: 600_000, since: iso(t.from), by: "rounds", rhythmBy: "task", look: { judge: text(60) } }));
  for (const t of tasks) if (!t.open) add(t.to, `task:${t.id}`, "system", "task_loop", () => ({ taskId: t.id, state: "ended", reason: "", since: iso(t.from), by: "rounds", endedBy: "condition" }));
  inTask(710, "next_step", (t) => ({ taskId: t.id, key: "next", steps: [{ who: "own", what: text(60) }], act: { key: "next", at: 1, moved: iso(t.from), told: 0, since: 1 } }));
  inTask(784, "copy_tidied", (t) => ({ taskId: t.id, device: "local", path: `/home/ada/.ducter/worktrees/${t.id}`, bytes: 20_000_000, why: "finished", own: true }));
  inTask(603, "commits_made", (t) => ({ taskId: t.id, commits: [id("c")], from: 1 }));
  inTask(296, "said_read", (t, at) => ({ taskId: t.id, word: text(12), at: iso(at), holds: [[0, 9]] }));
  inTask(688, "subject_info", (t) => ({ taskId: t.id, text: text(17) }));
  // What a task did: most of the Log, and all but a few thousand rows are never looked at by a start.
  const marks: ((t: (typeof tasks)[0]) => Record<string, unknown>)[] = [
    (t) => ({ sessionId: id("s"), harness: "claude-code", cwd: `/home/ada/${t.id}` }),
    () => ({ line: [] }),
    () => ({ stands: false }),
    () => ({ open: { ms: 900, resume: true, harness: "claude-code", steps: [] } }),
    () => ({ background: [], sessionId: id("s") }),
  ];
  inTask(355905, "task_event", (t) => {
    const x = r();
    if (x < 0.61) return { taskId: t.id, role: "tool", tool: { name: pick(["Bash", "Read", "Edit"]), input: { command: text(200) }, output: r() < 0.5 ? text(2500) : text(160), ok: true } };
    if (x < 0.8) return { taskId: t.id, role: "system", from: "runner", ...(r() < 0.5 ? { text: text(150) } : {}), raw: r() < 0.36 ? pick(marks)(t) : { note: text(107) } };
    if (x < 0.93) return { taskId: t.id, role: "assistant", text: text(120) };
    return { taskId: t.id, role: "user", from: "ducter", text: text(800) };
  }, "task");

  // ---- the conversation ----
  const channel = (total: number, kind: string, body: (t: (typeof tasks)[0], at: number) => Record<string, unknown>, origin = "system") => inTask(total, kind, body, origin, () => "channel");
  channel(28309, "living_msg", (t) => ({ items: Array.from({ length: 1 + int(6) }, () => ({ taskId: r() < 0.5 ? t.id : pick(tasks).id, kind: pick(["done", "progress", "blocked", "answered"]), title: text(32), text: text(110) })) }));
  channel(49007, "subject_card", (t, at) => ({ card: { key: t.id, msgSeq: 1, title: t.title, state: at > t.from + (t.to - t.from) * 0.9 ? "done" : "working", line: text(60), taskId: t.id, at: iso(at) } }));
  any(708, "channel", "user_msg", () => ({ text: text(150), clientId: id("c") + id("c") }), "user");
  any(3810, "channel", "ai_msg", () => ({ text: text(213), replyTo: 1, ...(r() < 0.12 ? { ui: [{ kind: "table", rows: [[text(1200)]] }] } : {}) }), "partner");
  any(490, "channel", "ack", () => ({ jobId: id("j"), text: text(62), replyTo: 1 }), "partner");
  any(9235, "channel", "read_receipt", (at) => ({ upToSeq: Math.floor(at * 700_000 * scale) }), "user");
  channel(1292, "job_status", (t) => ({ jobId: id("j"), text: text(63), state: pick(["running", "done"]), taskId: t.id }), "partner");
  any(707, "asks", "asks", () => ({ msgSeq: 1 + int(1000), lines: [{ words: text(90), taskId: pick(tasks).id, state: "done" }] }));
  for (let i = n(1139); i > 0; i--) {
    const d = id("d_");
    const t = r() < 0.6 ? someTask() : undefined;
    const at = t ? t.from + (t.to - t.from) * 0.7 * r() : r() * 0.99;
    const story = r() < 0.27;
    const goLabel = text(18);
    add(at, "channel", "partner", "decision", () => ({ decisionId: d, ...(t ? { taskId: t.id } : {}), question: text(128), goLabel, defaultOption: "hold", reversible: false, ...(story ? { backstory: { parts: Array.from({ length: 12 }, () => ({ words: text(1000) })) } } : {}) }));
    if (at >= 1 - 0.03 / past) continue; // still open
    const answered = t ? at + (t.to - at) * 0.4 : at + 0.01 * r();
    const reply = r() < 0.25 ? text(85) : undefined;
    const said = { decisionId: d, option: reply ? "reply" : pick(["go", "hold"]), by: "user", ...(reply ? { text: reply } : {}) };
    add(answered, "channel", "user", "decision_resolved", () => said);
    // The task heard it: the runner logs every input it gives a task.
    if (t) add(answered + (t.to - answered) * 0.01, `task:${t.id}`, "task", "task_event", () => ({ taskId: t.id, role: "user", from: "user", text: forwardText({ decisionId: d, goLabel } as never, said as never) }));
  }
  for (let i = n(10950); i > 0; i--) {
    const w = id("w_");
    const t = r() < 0.84 ? someTask() : undefined;
    const from = t ? t.from + (t.to - t.from) * r() : r();
    const body = (state: string) => () => ({ waiterId: w, ...(t ? { taskId: t.id, wakes: "task" } : {}), reason: text(30), state, at: iso(from + 0.01), ...(r() < 0.3 ? { kind: "check", check: { argv: ["gh", "pr", "view", text(60)], succeedWhen: { exit: 0 } }, everyMs: 300_000 } : { kind: "timer" }) });
    add(from, "channel", "system", "waiter", body("armed"));
    add(from + 0.0005 + 0.002 * r(), "channel", "system", "waiter", body(pick(["fired", "fired", "cancelled"])));
  }

  // ---- looks, calls, Autos ----
  any(35662, "looks", "look_used", () => ({ harness: "codex", model: "gpt-mini", turn: { input: 4000 + int(9000), output: int(400), cached: 0 }, what: text(9) }));
  const conns = Array.from({ length: 12 }, () => id("cn"));
  const calls = n(61723);
  for (let i = 0; i < calls; i++) {
    const t = someTask();
    add(t.from + (t.to - t.from) * r(), r() < 0.5 ? "channel" : `connection:${pick(conns)}`, "system", "connection_call", () => ({ callId: id("cc_"), connectionId: pick(conns), connection: "Mail", action: text(24), op: "read", state: "done", summary: text(37) }));
  }
  any(4830, "partner", "partner_session", () => ({ event: "turn_used", harness: "claude-code", model: "sonnet", contextTokens: 40_000 + int(50_000), turn: { input: 900, output: 200, cached: 40_000 }, blocks: { rules: 4000, tools: 9000, window: 12_000, digest: 7000 } }));
  const keeps = Array.from({ length: Math.max(3, n(91)) }, () => ({ id: id("kp_"), title: text(27), at: r() * 0.9 }));
  const keepBody = (k: (typeof keeps)[0], life: string, at: number) => () => ({ keepId: k.id, title: k.title, said: text(1100), from: { kind: "loop", taskId: pick(tasks).id }, run: "fresh", wakes: [{ kind: "every", everyMs: 3_600_000 }], life, made: "keep_make", createdAt: iso(k.at), end: { at: iso(k.at), said: "none", sentence: text(80) }, ...(life === "on" ? { moving: { at: iso(at), round: id("r"), looked: true, told: [{ at: iso(at), text: text(180) }] } } : { endedAt: iso(at) }) });
  for (const k of keeps) add(k.at, "keeps", "system", "keep", keepBody(k, "on", k.at));
  for (let i = n(2013) - 2 * keeps.length; i > 0; i--) {
    const k = pick(keeps);
    const at = k.at + (0.98 - k.at) * r();
    add(at, `keep:${k.id}`, "system", "keep", keepBody(k, "on", at));
  }
  for (const k of keeps) add(0.985 + 0.01 * r(), `keep:${k.id}`, "system", "keep", keepBody(k, "stopped", 0.99));
  for (let i = n(10767); i > 0; i--) {
    const k = pick(keeps);
    add(k.at + (0.98 - k.at) * r(), `keep:${k.id}`, "system", "keep_round", () => ({ keepId: k.id, round: id("r") + id("r"), line: text(35) }));
  }
  for (let i = n(972); i > 0; i--) {
    const h = id("ho_");
    const at = r() * 0.97;
    const t = pick(tasks);
    const key = `pr:${t.pr}:${h}`;
    const body = (state: string) => () => ({ handoffId: h, key, from: { task: t.id, agent: "ada@home", taskTitle: t.title }, to: { helper: keeps[0]!.id, name: keeps[0]!.title }, item: { kind: "pr", ref: t.pr, title: t.title }, said: text(1050), state, givenAt: iso(at), at: iso(at), messages: [id("m") + id("m")] });
    add(at, "handoffs", "system", "handoff", body("given"));
    if (r() < 0.5) add(at + 0.001, "handoffs", "system", "handoff", body("taken"));
    add(at + 0.01, "handoffs", "system", "handoff", body("done"));
  }
  any(2865, "channel", "bridge_msg", () => ({ direction: r() < 0.7 ? "out" : "in", messageId: id("m") + id("m"), text: text(330), agent: "ada@home", helper: keeps[0]!.id, mine: true, state: "sent", taskId: pick(tasks).id }));
  inTask(1066, "bring", (t, at) => ({ bringId: id("br_"), taskId: t.id, ask: { from: { device: "local", name: "home" }, to: { device: "local", name: "home" }, items: [{ path: text(300) }], why: text(200) }, state: "here", got: [], since: iso(at) }));
  inTask(663, "source_write", (t) => ({ source: "github", item: { source: "github", id: t.pr, title: t.title, url: `https://github.com/${t.pr.replace("#", "/issues/")}` }, op: "comment", state: "done", by: "rule", taskId: t.id, text: text(449), said: text(23), standing: id("st") }));
  const routines = Array.from({ length: Math.max(2, n(15)) }, () => ({ id: id("r_"), at: r() * 0.5 }));
  const routineBody = (x: (typeof routines)[0], state: string) => () => ({ routineId: x.id, name: text(17), trigger: { kind: "time", every: "day", time: "08:00", tz: "Asia/Singapore" }, triggerWords: "every day 08:00", brief: text(1845), reports: "every", effect: "read_only", budget: { monthTokens: 1_000_000 }, state, createdAt: iso(x.at), reviewAt: iso(1) });
  for (const x of routines) {
    add(x.at, `routine:${x.id}`, "system", "routine", routineBody(x, "active"));
    for (let i = 0; i < 7; i++) add(x.at + (0.98 - x.at) * r(), `routine:${x.id}`, "system", "routine", routineBody(x, "active"));
    add(0.99, `routine:${x.id}`, "system", "routine", routineBody(x, "ended"));
  }
  for (let i = n(2977); i > 0; i--) {
    const x = pick(routines);
    const at = x.at + (0.98 - x.at) * r();
    add(at, `routine:${x.id}`, "system", "routine_run", () => ({ routineId: x.id, runId: id("rr_"), scheduledFor: iso(at), state: "done", taskId: pick(tasks).id, tokens: 40_000 }));
  }
  any(4106, "devices", "device_update", () => ({ device: "d1", name: "mac", phase: pick(["downloading", "verifying", "done"]), from: "0.1.300", to: "0.1.301" }));
  any(641, "devices", "agent_update", () => ({ device: "d1", name: "mac", harness: "codex", phase: "done", from: "1.0", to: "1.1", by: "night" }));
  any(556, "push", "push_sent", () => ({ why: "ask", count: 1, via: "push", devices: 2 }));
  any(80, "tasks", "task_owner", () => ({ taskId: pick(tasks).id, owner: "person" }));

  for (let a = 0; a < (o.autos ?? 0); a++) {
    const taskId = `tauto${a}`;
    const stream = `task:${taskId}`;
    const from = 0.3;
    add(from, stream, "partner", "task_open", () => ({ taskId, title: `Auto ${a}`, project: "", place: { kind: "none" }, harness: "claude-code", brief: text(600) }));
    add(from + 0.0001, stream, "system", "task_state", () => ({ taskId, attention: "working", residency: "hot" }));
    add(from + 0.0002, stream, "system", "task_loop", () => ({ taskId, state: "on", reason: text(31), everyMs: 3_600_000, since: iso(from), by: "rounds", rhythmBy: "task" }));
    add(from + 0.0003, "keeps", "system", "keep", () => ({ keepId: `kauto${a}`, title: `Auto ${a}`, said: text(300), from: { kind: "loop", taskId }, run: "same", wakes: [{ kind: "every", everyMs: 3_600_000 }], life: "on", made: "keep_make", createdAt: iso(from), end: { at: iso(from), said: "none" } }));
    for (let i = 0; i < 400 * past; i++) add(from + 0.68 * r(), stream, "task", "task_event", () => ({ taskId, role: "tool", tool: { name: "Bash", input: { command: text(200) }, output: text(900), ok: true } }));
    for (let i = 0; i < 30; i++) {
      const at = from + 0.01 + (0.67 * i) / 30;
      add(at, "channel", "system", "waiter", () => ({ waiterId: `wauto${a}_${i}`, taskId, wakes: "task", reason: text(30), state: "fired", at: iso(at), kind: "timer" }));
      if (i % 3 === 0) add(at + 0.001, stream, "task", "task_event", () => ({ taskId, role: "tool", tool: { name: "mcp__ducter__review_report", input: { prs: [{ ref: `acme/app#${i}`, changed: i % 2 === 0 }] }, output: "{}", ok: true } }));
      if (i % 5 === 1) add(at + 0.002, stream, "system", "task_event", () => ({ taskId, role: "system", from: "ducter", text: text(60), raw: { settled: { ref: `acme/app#${i}`, state: "merged", text: text(40) } } }));
      if (i % 7 !== 2) add(at + 0.003, stream, "task", "report", () => ({ taskId, state: i % 4 ? "done" : "progress", summary: `Round ${i}: ${text(60)}`, questions: [], evidence: [] }));
    }
    add(0.985, stream, "system", "task_state", () => ({ taskId, attention: "blocked", residency: "parked" }));
  }

  if (o.live) {
    const m = (x: number) => (x ? Math.max(1, Math.round(x * o.live!)) : 0);
    const from = 0.45;
    const some = () => from + 0.53 * r();
    const kept = (i: string, title: string, k: Record<string, unknown>, writes: number, read: number, keyOf: (n: number) => string) => {
      const body = { keepId: `klive_${i}`, title, said: text(1100), from: k, run: "same", wakes: [{ kind: "every", everyMs: 3_600_000 }], life: "on", made: "keep_make", createdAt: iso(from), end: { at: iso(from), said: "none" } };
      add(from + 0.0003, "keeps", "system", "keep", () => body);
      for (let j = 1; j < m(writes); j++) add(some(), `keep:klive_${i}`, "system", "keep", () => body);
      for (let j = 0; j < m(read); j++) add(some(), `keep:klive_${i}`, "system", "keep_round", () => ({ keepId: `klive_${i}`, round: keyOf(j), line: text(35) }));
    };
    LIVE.loops.forEach(([steps, reports, looks, states, wakes, writes, read], i) => {
      const taskId = `tlive${i}`;
      const stream = `task:${taskId}`;
      add(from, stream, "partner", "task_open", () => ({ taskId, title: text(32), project: "", place: { kind: "none" }, harness: "claude-code", brief: text(3500) }));
      add(from + 0.0002, stream, "system", "task_loop", () => ({ taskId, state: "on", reason: text(31), everyMs: 3_600_000, since: iso(from), by: "rounds", rhythmBy: "task" }));
      kept(`l${i}`, text(27), { kind: "loop", taskId }, writes!, read!, (j) => `${taskId}:${j}`);
      for (let j = m(steps!); j > 0; j--) {
        const x = r();
        add(some(), stream, "task", "task_event", () => (x < 0.8 ? { taskId, role: "tool", tool: { name: "Bash", input: { command: text(200) }, output: text(900), ok: true } } : x < 0.93 ? { taskId, role: "assistant", text: text(120) } : { taskId, role: "user", from: x < 0.935 ? "user" : "ducter", text: text(800) }));
      }
      for (let j = m(states!); j > 0; j--) add(some(), stream, "system", "task_state", () => ({ taskId, attention: pick(["working", "blocked"]), residency: pick(["hot", "parked"]) }));
      for (let j = m(looks!); j > 0; j--) add(some(), stream, "system", "waiter_look", () => ({ waiterId: id("w_"), taskId, ok: true, met: false, summary: text(15) }));
      for (let j = m(reports!); j > 0; j--) add(some(), stream, "task", "report", () => ({ taskId, state: "progress", summary: text(400), questions: [], evidence: [] }));
      for (let j = m(wakes!); j > 0; j--) {
        const at = some();
        add(at, "channel", "system", "waiter", () => ({ waiterId: `wlive${i}_${j}`, taskId, wakes: "task", reason: text(30), state: "fired", at: iso(at), kind: "timer" }));
      }
      add(0.9999, stream, "task", "report", () => ({ taskId, state: "progress", summary: text(200), questions: [], evidence: [] }));
      add(0.99991, "channel", "system", "waiter", () => ({ waiterId: `wlive${i}`, taskId, wakes: "task", reason: text(30), state: "armed", at: new Date(end + 20 * DAY).toISOString(), kind: "timer" }));
      add(0.99992, stream, "system", "task_state", () => ({ taskId, attention: i % 3 ? "blocked" : "working", residency: "parked" }));
    });
    LIVE.routines.forEach(([runs, ran, writes, read], i) => {
      const routineId = `rlive${i}`;
      const in_ = tasks.filter((t) => t.from > from && !t.open).slice(0, m(ran!)).map((t) => t.id);
      add(from, `routine:${routineId}`, "system", "routine", () => ({ routineId, name: text(17), trigger: { kind: "time", every: "month", dayOfMonth: new Date(end + 2 * DAY).getUTCDate(), time: "08:00", tz: "UTC" }, triggerWords: "every month 08:00", brief: text(1845), reports: "exceptions", effect: "read_only", budget: { monthTokens: 1_000_000 }, state: "active", createdAt: iso(from), reviewAt: new Date(end + 60 * DAY).toISOString() }));
      kept(`r${i}`, text(27), { kind: "routine", routineId }, writes!, read!, (j) => `run:run${i}_${j}`);
      for (let j = 0; j < m(runs!); j++) {
        const at = some();
        const run = { routineId, runId: `run${i}_${j}`, scheduledFor: iso(at), taskId: in_[j % in_.length]! };
        add(at, `routine:${routineId}`, "system", "routine_run", () => ({ ...run, state: "started" }));
        add(at + 0.0005, `routine:${routineId}`, "system", "routine_run", () => ({ ...run, state: "done", tokens: 40_000 }));
      }
    });
    LIVE.inboxes.forEach(([letters, took, writes, read], i) => {
      const helper = `hlive${i}`;
      kept(`h${i}`, text(27), { kind: "helper", helperId: helper }, writes!, read!, (j) => `${pick(tasks).id}:${j}`);
      const by = tasks.filter((t) => t.from > from && !t.open);
      const held = Array.from({ length: Math.min(by.length, m(took!)) }, (_, j) => by[Math.floor((j * by.length) / m(took!))]!);
      for (let j = 0; j < m(letters!) / 2; j++) {
        const at = some();
        const t = held[j % held.length]!;
        add(at, "channel", "system", "bridge_msg", () => ({ direction: "in", messageId: `mlive${i}_${j}`, text: text(330), agent: "ada@home", helper }));
        add(at + 0.0002, "channel", "system", "bridge_msg", () => ({ direction: "out", messageId: `olive${i}_${j}`, inReplyTo: `mlive${i}_${j}`, text: text(200), agent: "ada@home", helper, mine: true, state: "sent", taskId: t.id }));
      }
    });
  }

  // ---- written in the order it happened ----
  o.say?.(`${rows.length} events to write`);
  rows.sort((a, b) => a.at - b.at);
  openLog({ path: o.path, persona: "default" }).close(); // this version's tables and indexes
  const db = new Database(o.path);
  db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -400000;");
  const put = db.prepare("INSERT INTO events (seq, ts, persona, stream, origin, kind, body, supersedes) VALUES (?, ?, 'default', ?, ?, ?, ?, NULL)");
  const fts = db.prepare("INSERT INTO events_fts (rowid, text) VALUES (?, ?)");
  const bg = db.prepare("INSERT INTO events_bg (rowid, text) VALUES (?, ?)");
  const STEP = 20_000;
  for (let i = 0; i < rows.length; i += STEP) {
    db.transaction(() => {
      for (let j = i; j < Math.min(i + STEP, rows.length); j++) {
        const x = rows[j]!;
        const body = x.body();
        put.run(j + 1, iso(x.at), x.stream, x.origin, x.kind, JSON.stringify(body));
        if (o.search) {
          const t = textOf(body);
          if (t) (fts.run(j + 1, t), bg.run(j + 1, indexText(t)));
        }
      }
    })();
    o.say?.(`${Math.min(i + STEP, rows.length)} written`);
  }
  // The conversation's digests, up to the last day or so: a session's window starts after the newest.
  const digest = db.prepare("INSERT INTO spine (id, kind, from_seq, to_seq, created, body) VALUES (?, 'segment', ?, ?, ?, ?)");
  const segments = Math.max(2, n(88));
  const upTo = Math.floor(rows.length * 0.983);
  for (let i = 0; i < segments; i++) {
    const from = Math.floor((i * upTo) / segments) + 1;
    const to = Math.floor(((i + 1) * upTo) / segments);
    const name = `S${String(i + 1).padStart(4, "0")}`;
    const body = { v: 1, id: name, from, to, t0: iso(i / segments), t1: iso((i + 1) / segments), srcTokens: 8000, writer: "mechanical", toc: [], decisions: [], superseded: [], anchors: [], opened: [], closed: [], windows: [], narrative: text(5500) };
    digest.run(name, from, to, iso((i + 1) / segments), JSON.stringify(body));
  }
  db.close();
  return { events: rows.length, tasks: tasks.length };
}
