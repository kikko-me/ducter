// D965 (design/stand-in.md, research/307): the stand-in, phase 1. A task's plain question
// (an Auto's run asking in its thread is one) goes first to the person's own partner in a role, apart
// from the task that wants to finish. It answers only what the person already answered, quoting their
// own words; everything else stays on the card as before.
//
// The model judges whether their words settle this exact question (no phrase list); code holds the
// invariants (protocol/src/stand-in.ts): the person's document (on by default, already_answered only),
// the never-list by structure (D499's plainAsk, an Auto's gate stop, an untrusted task's step) and by
// the verdict's own `touches`, the quote found verbatim in what it was given, the card still open, and
// the guard: when the person takes back too many of its answers, it stops by itself.
//
// Undo (撤回 / Take back): the task hears that the answer is withdrawn, and the same question is asked
// again as a new card (`again`), now the person's.
//
// D967: the stand-in is its own agent. Each question is one fresh session on the person's harness
// (isolateUserConfig, never captured into Mem) with only Ducter's read-only stand-in tools (the hub's
// "standin" role, its token bound to this question): it may pull more of the person's words, their
// rules, their memory and the task's trail, then gives its verdict. Code keeps per answer a why
// record (every ground's id, the prompt's hash, the model, the tools it called) and per kind of
// question a rung (D967's ladder): already-answered kinds start at 2 and act; a take-back drops the
// kind a rung, so that kind stops acting by itself while the others go on.
import { createHash } from "node:crypto";
import type { Bodies, LogEvent, StandInGround, StandInSettings, StandInVerdict, StandingView, TaskCard } from "@ducter/protocol";
import type { StandInKindView, StandInNever, StandInPrepared, StandInOutcome, StandInRecordEntry, StandInRung } from "@ducter/protocol";
import { inTables } from "@ducter/protocol/src/said-in.ts";
import { parseStandIn, runThreadWords, STAND_IN_REVEAL, standInRevealWords, type StandInReveal, STAND_IN_TOOL_CALLS, standInActs, standInHolds, standInKind, standInMoves, standInNarrowed, standInOffers, standInPrompt, standInRung, standInSystem, standInMemQueries, STAND_IN_DEFAULT_MIN } from "@ducter/protocol";
import type { LogStore, MemLookPort, WorkingMemoryView } from "@ducter/protocol/src/internal.ts";
import type { Clock } from "./clock.ts";
import { plainAsk, plainShape, type Decisions } from "./decisions.ts";
import type { CoreMcpHub } from "./mcp.ts";
import type { Past } from "./past.ts";
import { personLine, type SomeoneElse } from "./person-lines.ts";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";

/**
 * D987: an Auto a task is a run of, as the stand-in reads it: its words, limits and
 * rules as they are now (the person's), its recent rounds (its own lines, context), and its file's
 * owner, policy and backup (facts: a policy's named OK never reaches the stand-in).
 */
export interface StandInAuto {
  title: string;
  said: string;
  limits?: string;
  speaks?: string;
  until?: string;
  rules?: string;
  rounds: { at: string; did?: string; spoke?: string }[];
  owner?: string;
  policy?: string[];
  backup?: string;
}

/**
 * One stand-in session: the system words and the prompt in; its final text out (a JSON verdict when
 * it had no tools), and which model and harness ran it. `questionId` binds the session's tools to
 * this question (the hub's standin token).
 */
export type StandInAsk = (system: string, prompt: string, call?: { questionId: string }) => Promise<string | { text: string; model?: string; harness?: string }>;

export interface StandIn {
  /** 撤回 / Take back: the person withdraws the answer it gave on this card. */
  undo(decisionId: string): { ok: true; again: string } | { ok: false; error: string };
  /** Whether the guard stopped it (too many of its answers taken back since they turned it on). */
  narrowed(): boolean;
  /** D967: every kind of question it has met, with its rung and record (你交给它的 / What you've handed it). */
  kinds(): StandInKindView[];
  /** D967: open questions its kind has ready (备好 / Prepared). */
  prepared(): StandInPrepared[];
  /** D967: the person's tap: a kind up a rung (only after its record earned the offer) or down. */
  move(kind: string, dir: "up" | "down"): { ok: true; rung: StandInRung } | { ok: false; error: string };
  /** Settles what is in flight (tests). */
  idle(): Promise<void>;
  stop(): void;
}

export interface StandInDeps {
  log: LogStore;
  decisions: Decisions;
  clock: Clock;
  /** The model turn (absent: no agent to think with yet; nothing is answered). */
  ask: () => StandInAsk | undefined;
  settings: () => StandInSettings | undefined;
  /** How the stand-in names the person to itself ("the user" when no name is known). */
  name: () => string;
  /** The person's language, for the answer. */
  lang: () => string;
  /** A task's title, and whether it is still open (an ended task's answer can't be taken back). */
  task: (taskId: string) => { title: string; open: boolean } | undefined;
  /** D413/D499: what the person said goes without asking (their words), for this task. */
  standing?: (taskId: string) => StandingView[];
  /** The person's Mem, read-only (absent: memory off or not connected). */
  mem?: () => MemLookPort | undefined;
  /** D1003: their Working Memory now (focus, what waits on them), as background. */
  workingMemory?: () => WorkingMemoryView | undefined;
  /** Tell a task something in Ducter's words (the take-back). */
  tell: (taskId: string, text: string) => Promise<void> | void;
  /** The task waits for the person again (its card is back). */
  needsYou: (taskId: string) => void;
  /** Questions a task asks that never reach the stand-in, by structure (an Auto's gate, a marked task). */
  skip?: (d: Bodies["decision"]) => boolean;
  /** D1222: "ask me first" stands for this task or everything: it answers nothing. */
  asksFirst?: (taskId?: string) => boolean;
  /**
   * D967 (谁在跟它说话): this conversation belongs to a partner someone else talks to: what was said
   * there is that person's, never the owner's words (absent: every conversation is the person's).
   */
  someoneElse?: SomeoneElse;
  /** D967 phase 2: whether the person is here now (a client seen lately): a default doesn't count down then. */
  present?: () => boolean;
  /** D967: the hub its read-only tools are served on (absent: it judges from what it is given). */
  mcp?: CoreMcpHub;
  /**
   * D967: whether its shadow answer and the person's own agree (a model judges the words; absent:
   * shadows are kept unscored).
   */
  agree?: () => ((o: { question: string; would: string; said: string }) => Promise<boolean>) | undefined;
  /**
   * D987: 做过的事 / Past tasks' own search (the one behind ⌘K and the partner's
   * task_find): other tasks on the subject, and the person's own steps in each (absent: not read).
   */
  past?: () => Pick<Past, "query" | "steps"> | undefined;
  /** A task's card: its partner, state, and how it ended (absent: only titles are known). */
  card?: (taskId: string) => TaskCard | undefined;
  /** A partner's name, to say where the person's words were said ("to Home"). */
  partnerName?: (persona: string) => string | undefined;
  /** D987: the Auto a task is a run of (absent: not an Auto's run, or not read). */
  auto?: (taskId: string) => StandInAuto | undefined;
}

/** How many of the person's own messages it reads, and how far back. */
const SAID_MAX = 40;
const SAID_DAYS = 14;
const MEM_MAX = 10;
/** D1003: per ask of their memory (standInMemQueries), merged up to MEM_MAX. */
const MEM_EACH = 4;
const CONV_MAX = 3;
const ASK_TIMEOUT_MS = 240_000; // D1003: quality over speed (was 90 s)
/** What one pull may return (characters), and how far back said_find looks. */
const PULL_MAX = 6_000;
const FIND_DAYS = 90;
/** D987: how many of the person's own lines to the asking task are pushed. */
const TASK_SAID_MAX = 10;

/** One question being decided: what it was given and pulled, the tools it called, its verdict. */
interface Case {
  q: Bodies["decision"];
  grounds: StandInGround[];
  calls: string[];
  verdict?: StandInVerdict;
}

export const STAND_IN_TOLD_UNDO = (answer: string) =>
  `The user took back the answer Ducter gave for them on your question ("${answer.slice(0, 200)}"). Don't act on it; if you already did something on it that can be undone in your own place, undo it. Their own answer is on its way: wait for it.`;

export function createStandIn(d: StandInDeps): StandIn {
  const inFlight = new Set<Promise<void>>();
  let stopped = false;

  /** Every stand-in answer, in order, and whether it was taken back (the Log is the record). */
  function history(): { decisionId: string; at: string; undone: boolean; kind: string }[] {
    const out: { decisionId: string; at: string; undone: boolean; kind: string }[] = [];
    const again = new Set<string>();
    for (const e of d.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["decision", "decision_resolved"] })) {
      if (e.kind === "decision") {
        const a = (e.body as Bodies["decision"]).again;
        if (a) again.add(a);
      } else if ((e.body as Bodies["decision_resolved"]).by === "standin") {
        const b = e.body as Bodies["decision_resolved"];
        out.push({ decisionId: b.decisionId, at: e.ts, undone: false, kind: standInKind(b.standin?.kind) });
      }
    }
    for (const h of out) h.undone = again.has(h.decisionId);
    return out;
  }

  function narrowed(): boolean {
    const since = d.settings()?.since;
    const h = history().filter((x) => !since || x.at >= since);
    return standInNarrowed(h);
  }

  // D967: the ladder's record, per kind, from the Log (since the person last turned it on).
  type Shadow = Bodies["standin_shadow"] & { at: string };
  function shadows(): Shadow[] {
    return d.log.read({ stream: "standin", kinds: ["standin_shadow"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER }).map((e) => ({ ...(e.body as Bodies["standin_shadow"]), at: e.ts }));
  }
  function records(): Map<string, { entries: StandInRecordEntry[]; outcome?: StandInOutcome; touches?: StandInNever[]; last: string; examples: StandInKindView["examples"]; answered: number; takenBack: number }> {
    const since = d.settings()?.since;
    const out = new Map<string, ReturnType<typeof records> extends Map<string, infer V> ? V : never>();
    const of = (kind: string, at: string) => {
      let r = out.get(kind);
      if (!r) out.set(kind, (r = { entries: [], last: at, examples: [], answered: 0, takenBack: 0 }));
      if (at > r.last) r.last = at;
      return r;
    };
    const fresh = (at: string) => !since || at >= since;
    for (const h of history()) {
      if (!fresh(h.at)) continue;
      const r = of(h.kind, h.at);
      r.entries.push({ at: h.at, answered: true, undone: h.undone });
      r.outcome = "already_answered";
      r.answered++;
      if (h.undone) r.takenBack++;
    }
    const sh = new Map(shadows().map((x) => [x.decisionId, x]));
    for (const x of sh.values()) {
      const r = of(x.kind, x.at);
      r.outcome ??= x.outcome;
      if (x.touches?.length) r.touches = x.touches;
    }
    for (const e of d.log.read({ stream: "standin", kinds: ["standin_scored", "standin_rung"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) {
      if (!fresh(e.ts)) continue;
      if (e.kind === "standin_scored") {
        const b = e.body as Bodies["standin_scored"];
        const r = of(b.kind, e.ts);
        r.entries.push({ at: e.ts, scored: true, matched: b.matched, rung: b.rung });
        const x = sh.get(b.decisionId);
        const q = d.decisions.get(b.decisionId);
        const said = d.decisions.resolution(b.decisionId);
        if (x && q) r.examples.unshift({ question: q.question, would: x.answer ?? x.recommend ?? "", said: said?.text ?? said?.option ?? "", matched: b.matched, at: e.ts });
      } else {
        const b = e.body as Bodies["standin_rung"];
        of(b.kind, e.ts).entries.push(b.up ? { at: e.ts, up: true } : { at: e.ts, down: true });
      }
    }
    for (const r of out.values()) r.entries.sort((a, b) => a.at.localeCompare(b.at));
    return out;
  }
  function rungOf(kind: string, outcome: StandInOutcome, touches?: readonly StandInNever[]): StandInRung {
    const r = records().get(kind);
    return standInRung({ outcome, touches: touches ?? r?.touches, record: standInMoves(r?.entries ?? []) });
  }

  // D987: whose a line is. A conversation's partner is its stream's ("channel:<id>"),
  // else the event's own; a task's is its card's. A partner someone else talks to is never the person's.
  const partnerOf = (e: LogEvent): string | undefined => (e.stream.startsWith("channel:") ? e.stream.slice("channel:".length) : e.persona);
  const taskOf = (e: LogEvent): string | undefined => (e.stream.startsWith("task:") ? e.stream.slice("task:".length) : undefined);
  const titleOf = (taskId: string) => d.card?.(taskId)?.title ?? d.task(taskId)?.title ?? taskId;
  const othersTask = (taskId: string) => !!d.someoneElse?.(d.card?.(taskId)?.persona);
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  /**
   * One of the person's own lines, or undefined: their message to any of their partners (never relayed
   * through the CLI, passed on from another partner, forwarded, or the shared part of a share), their
   * reply on a card, their own words to a task, or a brief they wrote themselves. Never a partner's,
   * a task's or anyone else's words.
   */
  function ownLine(e: LogEvent): StandInGround | undefined {
    const said = personLine(e);
    if (!said) return undefined;
    const g: StandInGround = { source: "said", text: said.text, at: said.at, where: "ducter", id: `log:${e.seq}` };
    if (e.kind === "user_msg") {
      const p = partnerOf(e);
      if (d.someoneElse?.(p, e.seq)) return undefined;
      const name = p && p !== DEFAULT_PARTNER ? d.partnerName?.(p) ?? p : undefined;
      return { ...g, ...(name ? { label: `to ${name}` } : {}) };
    }
    if (e.kind === "decision_resolved") return d.someoneElse?.(e.persona, e.seq) ? undefined : g;
    const taskId = taskOf(e);
    if (!taskId || d.someoneElse?.(d.card?.(taskId)?.persona, e.seq)) return undefined;
    return { ...g, label: e.kind === "task_open" ? `the brief they wrote for the task "${cut(titleOf(taskId), 60)}"` : `to the task "${cut(titleOf(taskId), 60)}"` };
  }
  /** The person's own lines in one task, oldest first (its brief when they wrote it, what they typed into it). */
  function taskSaid(taskId: string): StandInGround[] {
    if (othersTask(taskId)) return [];
    const out: StandInGround[] = [];
    for (const e of d.log.read({ stream: `task:${taskId}`, kinds: ["task_open", "task_event"], limit: 4000 })) {
      const g = ownLine(e);
      if (g && !out.some((x) => x.text === g.text)) out.push(g);
    }
    return out;
  }

  /** What the person said, kept and remembered that may bear on this question. */
  async function grounds(q: Bodies["decision"]): Promise<StandInGround[]> {
    const out: StandInGround[] = [];
    const from = d.clock.now() - SAID_DAYS * 86_400_000;
    // Their own messages to any of their partners (never a report's, never another agent's; D499 (4)),
    // and their replies on cards. D987: every conversation of theirs, not only the default's.
    const said: StandInGround[] = [];
    for (const e of d.log.read({ kinds: ["user_msg", "decision_resolved"], limit: 4000 })) {
      if (Date.parse(e.ts) < from) continue;
      const g = ownLine(e);
      if (g) said.push(g);
    }
    out.push(...said.slice(-SAID_MAX));
    // D987: their own words to the asking task itself (its brief when they wrote it,
    // what they typed into it): the person often settles a thing there, not in the conversation.
    if (q.taskId) out.push(...taskSaid(q.taskId).slice(-TASK_SAID_MAX));
    // In an Auto's thread, their own linked account's words (D939 G): the run's thread, after its first ask.
    if (q.taskId) {
      const bridge = d.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 });
      for (const w of runThreadWords(bridge, q.taskId, 20)) if (w.owner && w.text.trim()) out.push({ source: "said", text: w.text.trim(), at: w.at, where: "thread", id: `thread-line:${w.at}` });
    }
    // Rules they kept: what goes without asking, in their words.
    for (const s of q.taskId ? d.standing?.(q.taskId) ?? [] : []) if (s.text?.trim()) out.push({ source: "rule", text: s.text.trim(), at: s.createdAt, id: `rule:${s.id}` });
    // Their memory: decisions and preferences that match the question.
    const mem = d.mem?.();
    if (mem) {
      // D1003: several asks of their memory, not one: the question, the task's title and the names in
      // them (standInMemQueries), and their decisions and preferences on it; merged, each memory once.
      const title = q.taskId ? d.task(q.taskId)?.title : undefined;
      const asks = standInMemQueries(q.question, title);
      const found = await Promise.all([
        ...asks.map((x) => mem.search(x, MEM_EACH).catch(() => undefined)),
        mem.search(q.question, MEM_EACH, { unitType: "decision" }).catch(() => undefined),
        mem.search(q.question, MEM_EACH, { unitType: "preference" }).catch(() => undefined),
      ]);
      const seen = new Set<string>();
      const hits = found.flatMap((h) => h ?? []).filter((h) => {
        const k = h.id ?? `${h.title}|${h.content.slice(0, 80)}`;
        return seen.has(k) ? false : (seen.add(k), true);
      });
      out.push(...memGrounds(hits.slice(0, MEM_MAX)));
      // Their past conversations with other AI tools: their own lines only (research/307: the layer that carries their words).
      const th = mem.threads ? (await Promise.all(asks.slice(0, 2).map((x) => mem.threads!(x, CONV_MAX).catch(() => undefined)))).flatMap((x) => x ?? []).filter((t, i, all) => all.findIndex((u) => (u.id ?? u.title) === (t.id ?? t.title)) === i) : undefined;
      out.push(...convGrounds(th));
    }
    // D1003: what their memory says they are on now and waiting on (Working Memory), as background.
    const wm = d.workingMemory?.();
    if (wm) {
      const text = [wm.focus.map((f) => `${f.name}${f.about ? `: ${f.about}` : ""}`).join("; "), wm.awaiting.length ? `Waiting on them: ${wm.awaiting.join("; ")}` : ""].filter(Boolean).join(". ");
      if (text) out.push({ source: "memory", text: text.slice(0, 1200), at: wm.date, label: "Working Memory: what they are on now" });
    }
    return out;
  }

  const memGrounds = (hits: Awaited<ReturnType<NonNullable<ReturnType<NonNullable<StandInDeps["mem"]>>>["search"]>>): StandInGround[] =>
    (hits ?? []).filter((h) => h.title || h.content).map((h) => ({ source: "memory" as const, text: `${h.title ?? ""}: ${h.content ?? ""}`.trim(), ...(h.date ? { at: h.date } : {}), ...(h.kind || h.source ? { label: [h.kind, h.source].filter(Boolean).join(", ") } : {}), ...(h.id ? { id: `mem:${h.id}` } : {}) }));
  // Their past conversations with other AI tools: their own lines only (research/307: the layer that carries their words).
  const convGrounds = (th: { id?: string; title: string; date?: string; lines: { who: string; text: string }[] }[] | undefined): StandInGround[] =>
    (th ?? []).flatMap((t) => t.lines.filter((l) => l.who === "user" && l.text.trim()).map((l) => ({ source: "conversation" as const, text: l.text.trim().slice(0, 600), ...(t.date ? { at: t.date } : {}), label: t.title.slice(0, 60), ...(t.id ? { id: `thread:${t.id}` } : {}) })));

  // D967: the questions being decided now, by decision id (the stand-in's tools find theirs by token).
  const cases = new Map<string, Case>();
  const words = (s: string) => new Set((s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}|\p{Script=Han}/gu) ?? []));
  const lineOf = (g: StandInGround) => ({ ...(g.id ? { id: g.id } : {}), ...(g.at ? { at: g.at } : {}), ...(g.where ? { where: g.where } : {}), ...(g.label ? { label: g.label } : {}), source: g.source, text: g.text.slice(0, 600) });
  const capped = <T>(xs: T[]): T[] => {
    const out: T[] = [];
    let n = 0;
    for (const x of xs) {
      n += JSON.stringify(x).length;
      if (n > PULL_MAX) break;
      out.push(x);
    }
    return out;
  };
  /** A pulled ground joins what its quote may be checked against. */
  const keep = (c: Case, gs: StandInGround[]) => {
    for (const g of gs) if (!c.grounds.some((x) => x.text === g.text && x.source === g.source)) c.grounds.push(g);
    return gs;
  };

  function serveTools(hub: CoreMcpHub) {
    const tool = (name: string, description: string, schema: object, run: (c: Case, args: Record<string, unknown>) => unknown | Promise<unknown>, counted = true) =>
      hub.registerStandIn(name, description, schema, async (args, ctx) => {
        const c = ctx.questionId ? cases.get(ctx.questionId) : undefined;
        if (!c) return { ok: false, error: "This question is no longer being decided." };
        if (counted && c.calls.filter((x) => x !== "verdict").length >= STAND_IN_TOOL_CALLS) return { ok: false, error: `That is ${STAND_IN_TOOL_CALLS} looks already: decide from what you have, with verdict.` };
        c.calls.push(name);
        return run(c, (args ?? {}) as Record<string, unknown>);
      });
    const query = { type: "object", properties: { query: { type: "string", description: "Words to look for" } }, required: ["query"] };
    const none = { type: "object", properties: {} };
    const str = (x: unknown) => (typeof x === "string" ? x.trim().slice(0, 200) : "");
    const overlap = (want: Set<string>, text: string) => {
      const have = words(text);
      return [...want].filter((w) => have.has(w)).length;
    };
    // D987: the person's own words wherever they said them to Ducter: any of their
    // partners, their replies on cards, and what they told a task or wrote as its brief. Their
    // conversations are scanned (few, small events); task streams are reached through the Log's own
    // search (the one log_search uses), never a new index.
    tool("said_find", "Find the person's own words that match, last 90 days: their messages to any of their partners, their replies on cards, and what they typed into a task or wrote as its brief (each line says where). Only their words, never an agent's or a partner's.", query, (c, a) => {
      const q = str(a.query);
      const want = words(q);
      const from = d.clock.now() - FIND_DAYS * 86_400_000;
      const hits: { g: StandInGround; n: number }[] = [];
      const seen = new Set<number>();
      const take = (e: LogEvent) => {
        if (seen.has(e.seq) || Date.parse(e.ts) < from) return;
        seen.add(e.seq);
        const g = ownLine(e);
        const n = g ? overlap(want, g.text) : 0;
        if (g && n) hits.push({ g, n });
      };
      for (const e of d.log.read({ kinds: ["user_msg", "decision_resolved"], limit: 20_000 })) take(e);
      for (const e of q ? d.log.search(q, { limit: 100 }) : []) if (e.kind === "task_event" || e.kind === "task_open") take(e);
      const top = hits.sort((x, y) => y.n - x.n || (y.g.at ?? "").localeCompare(x.g.at ?? "")).slice(0, 12).map((h) => h.g);
      return { lines: capped(keep(c, top).map(lineOf)) };
    });
    tool("thread_read", "Read the person's own lines in the thread this question was asked in (an Auto's run), oldest first.", none, (c) => {
      if (!c.q.taskId) return { lines: [] };
      const bridge = d.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 });
      const gs = runThreadWords(bridge, c.q.taskId, 60).filter((w) => w.owner && w.text.trim()).map((w): StandInGround => ({ source: "said", text: w.text.trim(), at: w.at, where: "thread", id: `thread-line:${w.at}` }));
      return { lines: capped(keep(c, gs).map(lineOf)) };
    });
    /** How a task stands now, in plain facts: its state, and whether its work was merged or a PR opened. */
    const endOf = (taskId: string) => {
      const k = d.card?.(taskId);
      if (!k) return {};
      return { state: k.attention, ...(k.integrated ? { integrated: k.integrated.act === "merge" ? "merged" : "PR opened" } : {}) };
    };
    tool(
      "task_trail",
      "Read a task's trail: its reports and checkpoints (newest last; the task's words, context, never a quote), how it stands now, and the person's own words to it (quotable). No task: the asking task. A task id from tasks_find or decisions_find: that task.",
      { type: "object", properties: { task: { type: "string", description: "A task id from tasks_find or decisions_find; empty for the asking task" } } },
      (c, a) => {
        const id = str(a.task) || c.q.taskId;
        if (!id) return { steps: [] };
        if (id !== c.q.taskId && (!d.card?.(id) || othersTask(id))) return { ok: false, error: "No such task of the person's." };
        const steps = d.log
          .read({ stream: `task:${id}`, kinds: ["report", "checkpoint"], limit: 200 })
          .map((e) => ({ at: e.ts, kind: e.kind, text: String((e.body as { summary?: string; text?: string; note?: string }).summary ?? (e.body as { text?: string }).text ?? (e.body as { note?: string }).note ?? "").slice(0, 800) }))
          .filter((x) => x.text);
        const said = id === c.q.taskId ? [] : taskSaid(id).slice(-8);
        // Another run of an Auto: the owner's own lines in its thread (words for that run, unless they said "from now on").
        const thread = id === c.q.taskId ? [] : runThreadWords(d.log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 }), id, 20).filter((w) => w.owner && w.text.trim()).map((w): StandInGround => ({ source: "said", text: w.text.trim(), at: w.at, where: "thread", id: `thread-line:${w.at}`, label: `in the thread of the task "${cut(titleOf(id), 60)}"` }));
        return { task: id, title: titleOf(id), ...endOf(id), saidThere: capped(keep(c, [...said, ...thread]).map(lineOf)), steps: capped(steps.slice(-12)) };
      },
    );
    // D987: other tasks on the same subject, through Past tasks' own search (⌘K, task_find).
    tool("tasks_find", "Find the person's other tasks on this subject (the same repo, PR, Auto or errand), by words: each with how it ended and the person's own last words to it. Read one further with task_trail.", query, (c, a) => {
      const past = d.past?.();
      if (!past) return { tasks: [], note: "past tasks aren't readable here" };
      const found = past.query("", { q: str(a.query), limit: 12 }).items.filter((it) => it.taskId !== c.q.taskId && !othersTask(it.taskId)).slice(0, 5);
      const tasks = found.map((it) => {
        const mine = past.steps(it.taskId).filter((x) => x.who === "you").slice(-3);
        const gs = keep(
          c,
          mine.map((x): StandInGround => ({ source: "said", text: x.text, at: x.at, where: "ducter", id: `log:${x.seq}`, label: `to the task "${cut(it.title, 60)}"` })),
        );
        return {
          task: it.taskId,
          title: it.title,
          ...(it.project ? { project: it.project } : {}),
          ...(it.branch ? { branch: it.branch } : {}),
          ...endOf(it.taskId),
          ...(it.outcome ? { outcome: it.outcome } : {}),
          ...(it.hit ? { matched: cut(it.hit.text, 160) } : {}),
          updated: it.updatedAt,
          saidThere: gs.map(lineOf),
        };
      });
      return { tasks: capped(tasks) };
    });
    // D987: a past question's whole story: what was asked, what the person chose, what came after.
    tool("decisions_find", "Find earlier questions put to the person that match: what was asked, who answered (the person, you for them, or its default) and how, and what came after (taken back, asked again, how the task ended, its next report). The person's typed answer is quotable; a tap (Go, Hold) and what came after are reasons, never a quote.", query, (c, a) => {
      const want = words(str(a.query));
      const res = new Map<string, LogEvent>();
      const again = new Set<string>();
      for (const e of d.log.read({ kinds: ["decision", "decision_resolved"], limit: 20_000 })) {
        if (e.kind === "decision_resolved") res.set((e.body as Bodies["decision_resolved"]).decisionId, e);
        else if ((e.body as Bodies["decision"]).again) again.add((e.body as Bodies["decision"]).again!);
      }
      const fold = (x: string) => x.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
      const all = d.log.read({ kinds: ["decision"], limit: 5000 });
      const hits: { e: LogEvent; n: number }[] = [];
      for (const e of all) {
        const b = e.body as Bodies["decision"];
        if (b.decisionId === c.q.decisionId || !b.taskId || !res.has(b.decisionId) || othersTask(b.taskId)) continue;
        const n = overlap(want, b.question);
        if (n) hits.push({ e, n });
      }
      const top = hits.sort((x, y) => y.n - x.n || y.e.seq - x.e.seq).slice(0, 6);
      const out = top.map(({ e }) => {
        const b = e.body as Bodies["decision"];
        const taskId = b.taskId!;
        const re = res.get(b.decisionId)!;
        const r = re.body as Bodies["decision_resolved"];
        const by = r.by === "user" ? "the person" : r.by === "standin" ? "you, for them" : r.by === "default" ? "its default" : r.by;
        const chose = r.option === "reply" ? (r.text ?? "").slice(0, 300) : r.option === "go" ? `Go${b.goLabel ? ` (${b.goLabel})` : ""}` : `Hold${b.holdLabel ? ` (${b.holdLabel})` : ""}`;
        const typed = ownLine(re);
        if (typed) keep(c, [{ ...typed, label: `answering "${cut(b.question, 80)}"` }]);
        const next = d.log.read({ stream: `task:${taskId}`, kinds: ["report"], fromSeq: re.seq, limit: 1 })[0];
        const askedAgain = all.some((x) => x.seq > re.seq && (x.body as Bodies["decision"]).taskId === b.taskId && fold((x.body as Bodies["decision"]).question) === fold(b.question) && !(x.body as Bodies["decision"]).again);
        return {
          at: e.ts,
          task: taskId,
          title: titleOf(taskId),
          question: cut(b.question, 300),
          answeredBy: by,
          chose,
          ...(typed ? { quotable: true } : {}),
          after: {
            ...(again.has(b.decisionId) ? { takenBack: true } : {}),
            ...(askedAgain ? { askedAgain: true } : {}),
            ...endOf(taskId),
            ...(next ? { nextReport: cut(((next.body as Bodies["report"]).summary ?? "").split("\n")[0] ?? "", 200) } : {}),
          },
        };
      });
      return { decisions: capped(out) };
    });
    // D987: the asking task's Auto: its words and rules as they are now, its recent rounds, its file's facts.
    tool("auto_read", "When the asking task is a run of an Auto: its words, limits and rules as they are now (the person's, quotable), its recent rounds (context), and its file's owner, policy and backup (facts). A policy's named OK never comes to you; what the owner allowed for this run only is in thread_read.", none, (c) => {
      const au = c.q.taskId ? d.auto?.(c.q.taskId) : undefined;
      if (!au) return { auto: null, note: "The asking task is not a run of an Auto." };
      const label = `the Auto "${cut(au.title, 60)}"`;
      const rule = (text: string | undefined, what: string): StandInGround[] => (text?.trim() ? [{ source: "rule", text: text.trim(), label: `${label}: ${what}` }] : []);
      const gs = keep(c, [...rule(au.said, "its words"), ...rule(au.limits, "its limits"), ...rule(au.until, "when it ends"), ...rule(au.speaks, "when it speaks"), ...rule(au.rules, "its rules now")]);
      return {
        title: au.title,
        words: gs.map(lineOf),
        rounds: capped(au.rounds.slice(0, 6).map((r) => ({ at: r.at, ...(r.did ? { did: cut(r.did, 200) } : {}), ...(r.spoke ? { spoke: r.spoke } : {}) }))),
        file: { ...(au.owner ? { owner: au.owner } : {}), ...(au.policy?.length ? { policy: au.policy } : {}), ...(au.backup ? { backup: au.backup } : {}) },
      };
    });
    tool("rules_list", "List what the person said goes without asking (their kept rules), in their words.", none, (c) => {
      const gs = (c.q.taskId ? d.standing?.(c.q.taskId) ?? [] : []).filter((s) => s.text?.trim()).map((s): StandInGround => ({ source: "rule", text: s.text!.trim(), at: s.createdAt, id: `rule:${s.id}` }));
      return { rules: capped(keep(c, gs).map(lineOf)) };
    });
    tool("mem_search", "Search the person's memory (decisions, preferences, facts). A memory is a reason, never a quote.", query, async (c, a) => {
      const mem = d.mem?.();
      if (!mem) return { memories: [], note: "memory is off" };
      return { memories: capped(keep(c, memGrounds(await mem.search(str(a.query), 6).catch(() => undefined))).map(lineOf)) };
    });
    tool("mem_threads", "Search the person's past conversations with other AI tools; returns only their own lines.", query, async (c, a) => {
      const mem = d.mem?.();
      if (!mem?.threads) return { lines: [], note: "memory is off" };
      return { lines: capped(keep(c, convGrounds(await mem.threads(str(a.query), 3).catch(() => undefined))).map(lineOf)) };
    });
    tool("own_record", "Your own past answers for the person (newest last): the kind, and whether they took it back.", none, () => {
      const res = new Map(d.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["decision_resolved"] }).map((e) => [(e.body as Bodies["decision_resolved"]).decisionId, e.body as Bodies["decision_resolved"]]));
      return { answers: history().slice(-20).map((h) => ({ at: h.at, kind: h.kind, answer: (res.get(h.decisionId)?.text ?? "").slice(0, 200), takenBack: h.undone })) };
    });
    tool(
      "verdict",
      "Give your decision for this question (once; a second call replaces the first). Code checks it: the quote must be found verbatim in the person's words you were given or pulled.",
      {
        type: "object",
        properties: {
          outcome: { type: "string", enum: ["already_answered", "reversible_default", "only_owner"] },
          kind: { type: "string", description: "The kind of question, a few words in the person's language" },
          touches: { type: "array", items: { type: "string" } },
          answer: { type: "string" },
          quote: { type: "string" },
          recommend: { type: "string" },
        },
        required: ["outcome", "kind"],
      },
      (c, a) => {
        const v = parseStandIn(JSON.stringify(a));
        if (!v) return { ok: false, error: "Not a verdict: outcome must be already_answered, reversible_default or only_owner." };
        c.verdict = v;
        const held = standInHolds(v, c.grounds, standInActs(d.settings()), c.q.question);
        return held.ok ? { ok: true } : { ok: true, note: held.why === "quote" ? "Kept, but the quote isn't found verbatim in the person's own words or rules: it won't be posted unless you correct it." : "Kept." };
      },
      false,
    );
  }
  if (d.mcp) serveTools(d.mcp);

  /** D1007: the partner's own plain question, in one of the person's own conversations. */
  function partnerAsk(q: Bodies["decision"], persona: string | undefined): boolean {
    if (q.taskId || !plainShape(q)) return false;
    if (q.keep || q.auto || q.afterGo || q.defaultAt) return false;
    return !d.someoneElse?.(persona);
  }

  async function consider(q: Bodies["decision"], persona?: string) {
    if (stopped) return;
    const acts = standInActs(d.settings());
    if (!acts.length || narrowed()) return;
    // The never-list by structure: only a task's plain question (D499), never an Auto's gate stop,
    // a marked task's step, a record, or a question asked again after a take-back (it is the person's now).
    // D1007: or the partner's own plain question (no task): never an offer, a round's end, an Auto's
    // start or rule change, a write in their name, someone else's hand-over (plainShape and the keys below).
    const own = !q.taskId;
    if (!(own ? partnerAsk(q, persona) : plainAsk(q)) || q.stop || q.record || q.again || q.rulePr || d.asksFirst?.(q.taskId) || d.skip?.(q)) return;
    const ask = d.ask();
    const t = q.taskId ? d.task(q.taskId) : undefined;
    if (!ask || (!own && !t?.open)) return;
    const g = await grounds(q);
    if (!g.some((x) => x.source !== "memory")) return; // nothing they said or kept: nothing to stand on
    const name = d.name();
    const system = standInSystem({ name, lang: d.lang() });
    const prompt = standInPrompt({ name, question: q.question, asker: t ? `the task "${t.title}"` : "their partner (you speak for them to it)", grounds: g, askedAt: new Date(d.clock.now()).toISOString() });
    const c: Case = { q, grounds: [...g], calls: [] };
    cases.set(q.decisionId, c);
    let out: Awaited<ReturnType<StandInAsk>>;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      out = await Promise.race([
        ask(system, prompt, { questionId: q.decisionId }),
        new Promise<string>((_, no) => (timer = setTimeout(() => no(new Error("the stand-in took too long")), ASK_TIMEOUT_MS))),
      ]);
    } catch (err) {
      console.warn(`[stand-in] no verdict for ${q.decisionId}: ${(err as Error).message}`);
      return;
    } finally {
      clearTimeout(timer);
      cases.delete(q.decisionId);
    }
    const text = typeof out === "string" ? out : out.text;
    // Its verdict tool wins; a session without tools answers in its text.
    const verdict = c.verdict ?? parseStandIn(text);
    if (!verdict) return;
    const held = standInHolds(verdict, c.grounds, acts, c.q.question);
    // D967: the kind's rung. Already-answered starts at 2 (answers); every other kind watches first.
    const kind = standInKind(verdict.kind);
    const rung = rungOf(kind, verdict.outcome, verdict.touches);
    const why = {
      grounds: c.grounds.map((x) => x.id).filter((x): x is string => !!x),
      prompt: createHash("sha256").update(system).update("\n\n").update(prompt).digest("hex").slice(0, 16),
      ...(typeof out !== "string" && out.model ? { model: out.model } : {}),
      ...(typeof out !== "string" && out.harness ? { harness: out.harness } : {}),
      ...(c.calls.length ? { calls: c.calls } : {}),
    };
    if (!held.ok || rung < 2) {
      // Not answered: kept silently (看着 / Watching), or the card comes with it ready (备好 / Prepared).
      if (stopped || !d.decisions.isPending(q.decisionId)) return;
      const ready = rung >= 1 && !!(verdict.answer || verdict.recommend);
      d.log.append({
        stream: "standin",
        origin: "system",
        kind: "standin_shadow",
        body: { decisionId: q.decisionId, taskId: q.taskId, kind, outcome: verdict.outcome, ...(verdict.answer ? { answer: verdict.answer } : {}), ...(verdict.quote ? { quote: verdict.quote } : {}), ...(verdict.recommend ? { recommend: verdict.recommend } : {}), ...(verdict.touches.length ? { touches: verdict.touches } : {}), rung, ...(ready ? { prepared: true as const } : {}), why },
      });
      return;
    }
    // Still open, still on, still not narrowed: the person may have answered while it thought.
    if (stopped || d.decisions.stands(q.decisionId) !== "asks" || !standInActs(d.settings()).length || narrowed() || d.asksFirst?.(q.taskId)) return;
    // D967 phase 2: an undoable default waits first (while the person is there, it doesn't count down).
    // D1007: the partner's own question is answered only from what they already said, never by a default.
    if (own && held.undo !== undefined) return;
    if (held.undo !== undefined) {
      // A question the task already gave its own default to keeps that default's own clock (decisions.ts).
      if (q.defaultAt) return;
      // D1254: silence is an answer only to a card that was read and sends nothing, with an answer that sends nothing.
      if (!d.decisions.silenceMay(q.decisionId, held.answer)) return;
      d.log.append({ stream: "standin", origin: "system", kind: "standin_default", body: { decisionId: q.decisionId, kind, answer: held.answer, undo: held.undo, why } });
      wait(q.decisionId);
      return;
    }
    if (!held.on) return;
    d.log.append({
      stream: "channel",
      origin: "system",
      kind: "decision_resolved",
      body: { decisionId: q.decisionId, option: "reply", text: held.answer, by: "standin", standin: { ...(firstAnswer() ? { first: true as const } : {}), quote: held.quote, source: held.on.source, ...(held.on.at ? { at: held.on.at } : {}), ...(held.on.where ? { where: held.on.where } : {}), ...(kind ? { kind } : {}), ...(held.on.id ? { ground: held.on.id } : {}), why } },
    });
  }

  /** D967: the person answered a question it decided silently: were they of one mind? */
  async function score(r: Bodies["decision_resolved"]) {
    const x = shadows().find((s) => s.decisionId === r.decisionId);
    const q = d.decisions.get(r.decisionId);
    if (!x || !q) return;
    let matched: boolean | undefined;
    // Left to them, and they held it or answered it themselves: of one mind, by structure.
    if (x.outcome === "only_owner") matched = true;
    else {
      const would = x.answer ?? "";
      const said = r.text?.trim() || (r.option === "go" ? "Go" : r.option === "hold" ? "Hold" : "");
      const agree = d.agree?.();
      if (!would || !said || !agree) return;
      matched = await agree({ question: q.question, would, said }).catch(() => undefined);
    }
    if (matched === undefined || stopped) return;
    d.log.append({ stream: "standin", origin: "system", kind: "standin_scored", body: { decisionId: r.decisionId, kind: x.kind, matched, rung: x.rung } });
    reveal();
  }

  /** D967 (the first meeting): no answer was ever given for them on this home. */
  function firstAnswer(): boolean {
    return !d.log.read({ stream: "channel", kinds: ["decision_resolved"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER }).some((e) => (e.body as Bodies["decision_resolved"]).by === "standin");
  }

  /**
   * D967 (the shadow reveal): at most once a week, and only with something true to say (enough
   * verdicts scored since the last one), the partner says what the silent verdicts showed, with an
   * offer per kind that earned one. Code's words, in every table.
   */
  function reveal() {
    const all = d.log.read({ stream: "standin", kinds: ["standin_scored", "standin_revealed"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER });
    const lastAt = all.reduce((i, e, j) => (e.kind === "standin_revealed" ? j : i), -1);
    if (lastAt >= 0 && d.clock.now() - Date.parse(all[lastAt]!.ts) < STAND_IN_REVEAL.everyMs) return;
    const scored = all.slice(lastAt + 1).map((e) => e.body as Bodies["standin_scored"]);
    if (scored.length < STAND_IN_REVEAL.scored) return;
    const view = new Map(api.kinds().map((k) => [k.kind, k]));
    const count = (m: boolean) => {
      const c = new Map<string, number>();
      for (const x of scored) if (x.matched === m && x.kind) c.set(x.kind, (c.get(x.kind) ?? 0) + 1);
      return [...c].sort((a, b) => b[1] - a[1]);
    };
    const r: StandInReveal = {
      kinds: count(true).map(([kind, matched]) => ({ kind, matched, ...(view.get(kind)?.offer ? { offer: true as const } : {}) })),
      ...(count(false).length ? { missed: count(false).map(([kind, n]) => ({ kind, n })) } : {}),
    };
    const lang = d.lang() || "zh";
    d.log.append({ stream: "standin", origin: "system", kind: "standin_revealed", body: { scored: scored.length } });
    d.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: standInRevealWords(r, lang), inLang: inTables((l) => ({ text: standInRevealWords(r, l) })), standinReveal: r } });
  }

  // D967 phase 2: the defaults waiting, by question: the timer that looks again.
  const waiting = new Map<string, unknown>();
  const CHECK_MS = 60_000;
  const lastDefault = (id: string) => d.log.read({ stream: "standin", kinds: ["standin_default"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER }).filter((e) => (e.body as Bodies["standin_default"]).decisionId === id).at(-1);
  function wait(id: string) {
    const h = waiting.get(id);
    if (h !== undefined) d.clock.clearTimeout(h);
    waiting.set(id, d.clock.setTimeout(() => look(id), 0));
  }
  function look(id: string) {
    waiting.delete(id);
    if (stopped) return;
    const e = lastDefault(id);
    if (!e || !d.decisions.isPending(id)) return;
    const b = e.body as Bodies["standin_default"];
    const again = () => waiting.set(id, d.clock.setTimeout(() => look(id), CHECK_MS));
    if (d.decisions.stands(id) !== "asks") return again(); // D1292: put off, or put down with its task: nothing is answered for them meanwhile
    // Off, or stopped by the guard: it waits for the person, as any question does.
    if (!standInActs(d.settings()).length || narrowed() || d.asksFirst?.(d.decisions.get(id)?.taskId)) return;
    if (!d.decisions.silenceMay(id, b.answer)) return; // D1254: one waiting since before this rule too
    if (d.present?.()) {
      // Where the person is, they answer: no countdown (the card says what it would do if they were away).
      if (b.goesAt) d.log.append({ stream: "standin", origin: "system", kind: "standin_default", body: { ...b, goesAt: undefined } });
      return again();
    }
    if (!b.goesAt) {
      const goesAt = new Date(d.clock.now() + STAND_IN_DEFAULT_MIN * 60_000).toISOString();
      d.log.append({ stream: "standin", origin: "system", kind: "standin_default", body: { ...b, goesAt } });
      return again();
    }
    if (Date.parse(b.goesAt) > d.clock.now()) return again();
    const first = d.log.read({ stream: "standin", kinds: ["standin_default"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER }).find((x) => (x.body as Bodies["standin_default"]).decisionId === id)!;
    d.log.append({
      stream: "channel",
      origin: "system",
      kind: "decision_resolved",
      body: { decisionId: id, option: "reply", text: b.answer, by: "standin", standin: { quote: "", source: "memory", ...(b.kind ? { kind: b.kind } : {}), why: b.why, default: { undo: b.undo, waited: d.clock.now() - Date.parse(first.ts) } } },
    });
  }
  // A home that restarted: the defaults still waiting are looked at again.
  for (const e of d.log.read({ stream: "standin", kinds: ["standin_default"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) {
    const id = (e.body as Bodies["standin_default"]).decisionId;
    if (d.decisions.isPending(id) && !waiting.has(id)) wait(id);
  }

  /** D967 phase 2: after a default went, the task asking the same question again means it didn't move the work. */
  function stalledBy(r: Bodies["report"] | undefined, taskId: string) {
    if (!r?.questions?.length) return;
    const fold = (s: string) => s.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
    for (const h of history().filter((x) => !x.undone)) {
      const res = d.decisions.resolution(h.decisionId);
      const q = d.decisions.get(h.decisionId);
      if (!q || q.taskId !== taskId || !res?.standin?.default) continue;
      if (!r.questions.some((x) => fold(x.text) === fold(q.question))) continue;
      d.log.append({ stream: "standin", origin: "system", kind: "standin_stalled", body: { decisionId: h.decisionId } });
      this_undo(h.decisionId);
    }
  }
  let this_undo: (id: string) => void = () => {};

  const track = (p: Promise<void>) => {
    inFlight.add(p);
    void p.finally(() => inFlight.delete(p));
  };
  const off = d.log.subscribe((e: LogEvent) => {
    if (e.kind === "decision") return track(consider(e.body as Bodies["decision"], e.persona).catch((err) => console.warn(`[stand-in] ${(err as Error).message}`)));
    if (e.kind === "report") return stalledBy(e.body as Bodies["report"], (e.body as Bodies["report"]).taskId);
    if (e.kind === "decision_resolved" && (e.body as Bodies["decision_resolved"]).by === "user") track(score(e.body as Bodies["decision_resolved"]).catch((err) => console.warn(`[stand-in] ${(err as Error).message}`)));
  });

  const api: StandIn = {
    undo(decisionId) {
      const r = d.decisions.resolution(decisionId);
      const q = d.decisions.get(decisionId);
      if (!q || r?.by !== "standin") return { ok: false, error: "That wasn't answered for you." };
      if (history().find((h) => h.decisionId === decisionId)?.undone) return { ok: false, error: "That answer was already taken back." };
      if (q.taskId && !d.task(q.taskId)?.open) return { ok: false, error: "That task has finished; its answer can't be taken back now." };
      const again = "d_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
      const { defaultAt: _a, backstory: _b, ...rest } = q;
      // The same question, now the person's: no default, never answered for them again.
      d.log.append({ stream: "channel", origin: "system", kind: "decision", body: { ...rest, decisionId: again, defaultOption: "hold", reversible: false, again: decisionId } });
      // D1007: the partner's own question: the card asked again is the person's, and its answer
      // reaches the partner as the one that replaces the answer given for them (render.ts).
      if (!q.taskId) return { ok: true, again };
      const taskId = q.taskId;
      const told = STAND_IN_TOLD_UNDO(r.text ?? "") + (r.standin?.default ? ` It was a default; how it is undone: ${r.standin.default.undo}` : "");
      void Promise.resolve(d.tell(taskId, told)).catch((err) => console.warn(`[stand-in] the take-back didn't reach ${taskId}: ${(err as Error).message}`));
      d.needsYou(taskId);
      return { ok: true, again };
    },
    narrowed,
    kinds() {
      const out: StandInKindView[] = [];
      for (const [kind, r] of records()) {
        if (!kind) continue;
        const outcome = r.outcome ?? "only_owner";
        const rung = standInRung({ outcome, touches: r.touches, record: standInMoves(r.entries) });
        const capped = !!r.touches?.length;
        const scored = r.entries.filter((e): e is Extract<StandInRecordEntry, { scored: true }> => "scored" in e);
        out.push({
          kind,
          rung,
          answered: r.answered,
          takenBack: r.takenBack,
          matched: scored.filter((e) => e.matched).length,
          differed: scored.filter((e) => !e.matched).length,
          ...(capped ? { capped: true as const } : {}),
          ...(standInOffers({ rung, capped, record: r.entries }) ? { offer: true as const } : {}),
          examples: r.examples.slice(0, 3),
          last: r.last,
        });
      }
      return out.sort((a, b) => b.last.localeCompare(a.last));
    },
    prepared() {
      const ready: StandInPrepared[] = shadows()
        .filter((x) => x.prepared && d.decisions.isPending(x.decisionId))
        .map((x) => ({ decisionId: x.decisionId, kind: x.kind, answer: x.answer || x.recommend || "", ...(x.outcome === "only_owner" ? { only: true as const } : {}) }))
        .filter((x) => x.answer);
      // D967 phase 2: a default waiting, the latest word on it per question.
      const dflt = new Map<string, Bodies["standin_default"]>();
      for (const e of d.log.read({ stream: "standin", kinds: ["standin_default"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) dflt.set((e.body as Bodies["standin_default"]).decisionId, e.body as Bodies["standin_default"]);
      for (const b of dflt.values()) if (d.decisions.isPending(b.decisionId)) ready.push({ decisionId: b.decisionId, kind: b.kind, answer: b.answer, default: { undo: b.undo, ...(b.goesAt ? { goesAt: b.goesAt } : {}) } });
      return ready;
    },
    move(kind, dir) {
      const k = standInKind(kind);
      const v = this.kinds().find((x) => x.kind === k);
      if (!v) return { ok: false, error: "It hasn't met that kind of question." };
      if (dir === "up") {
        if (v.capped) return { ok: false, error: "This kind touches what it never answers: it can only prepare." };
        if (v.rung >= 3) return { ok: false, error: "That kind is as far up as it goes." };
        // Up only from the person's tap on an offer its record earned (or from Answers to Answers, tells you later).
        if (v.rung < 2 && !v.offer) return { ok: false, error: "Not yet: it needs a few more of these where you'd have said the same." };
      } else if (v.rung <= 0) return { ok: false, error: "That kind is only watched already." };
      d.log.append({ stream: "standin", origin: "user", kind: "standin_rung", body: dir === "up" ? { kind: k, up: true } : { kind: k, down: true } });
      return { ok: true, rung: (dir === "up" ? v.rung + 1 : v.rung - 1) as StandInRung };
    },
    async idle() {
      while (inFlight.size) await Promise.all([...inFlight]);
    },
    stop() {
      stopped = true;
      off();
      for (const h of waiting.values()) d.clock.clearTimeout(h);
      waiting.clear();
    },
  };
  this_undo = (id) => void api.undo(id);
  return api;
}
