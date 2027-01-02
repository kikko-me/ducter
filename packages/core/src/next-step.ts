// D1214: work that isn't finished never rests without a next step and someone who takes it.
//
// hel, 2026-12-25..28 (research/337): tasks said done with a pull request open that only waited for the
// person's yes, and asked nobody; a task woke itself every few minutes to look at a pull request Ducter
// already watches for it. Each piece worked as built and none looked at where the work stands.
//
// When a task that still holds open work stops, one cheap reading (next-ask.ts) says what comes next and
// whose step it is, once for the same facts. Then:
//   its own      it is told to carry on now, whatever timer it set for itself (only a check or an event the step
//                needs holds it); a finished piece that only has to go out goes first, alone
//   the person's it is told to ask them now (its own question, so every card, gate and mark stays as it is)
//   another's    nothing is said when news of a pull request Ducter watches will wake it, and its own timer
//                that would only look again is held (quiet-wait.ts); with nothing to wake it, it is told once
//                to set a wait, or to name who has it
//   nobody's     nothing is said when its report said it's done. When it didn't, and nothing is set to wake it, it is
//                asked once to say done, or what it waits for (D1286). Resting so again, it is done when every pull
//                request it had is merged; otherwise the partner looks, once
// The task knows more than the reading: it may find it wrong and stop again. Told twice with nothing
// moved, the partner looks, once; after some hours it counts from the start. What the person stopped, paused
// or ended stays so, whoever asks, until their next words. Nothing here gives a permission, asks to end or
// pause anything, or passes one task's words to another.
//
// A reading (`reads`) and what was done about it (`acts`) are two records: an Auto's done is read by its
// Keep first (keeps.ts), and that reading is still to be acted on.
import type { Bodies, LangTag, LogEvent, OwnedStanding } from "@ducter/protocol";
import { fill, words } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { langOfText } from "./lang.ts";
import { refsIn } from "./ask-gate.ts";
import { prStands, SAID_LIST, type NextAsk, type NextFacts, type NextRead, type NextStep, type StepAct } from "./next-ask.ts";
import { mergedEnds } from "./holdings.ts";
import type { Kept as KeptViews } from "./kept.ts";
import type { PieceCheck } from "./piece-check.ts";
import type { CoreRegistry } from "./registry.ts";

/** Most stops go on by themselves within seconds (words that waited, a check that came): those are never read. */
export const SETTLE_MS = 30_000;
/** With no new report since the last reading, one task is read at most this often. A reading that failed is tried again after it. */
export const AGAIN_MS = 10 * 60_000;
/** A stop with a new report is read at that stop, up to so many in an hour for one task. */
export const HOUR_MAX = 12;
const HOUR_MS = 3_600_000;
/** A timer it set for itself holds nothing: only one that comes within this is left to come. */
export const SOON_MS = 2 * 60_000;
/** Told this often with nothing moved: the partner looks. */
export const HEARD_MAX = 2;
/** The count starts again after this, and each time nothing moved in between after twice as long: 4, 8, 16 hours, then a day. */
export const HEARD_FOR_MS = 4 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
/**
 * However much its own files and commits move, it is told at most this often in a day while nothing of it
 * leaves its computer, nobody reviews it and the person says nothing; then the partner looks.
 */
export const DAY_TOLD_MAX = 12;
export const quietFor = (times: number) => Math.min(DAY_MS, HEARD_FOR_MS * 2 ** Math.min(times, 8));
/** A reading that hasn't answered by then has failed: its place is free again, and what it says later counts for nothing. */
export const READ_MAX_MS = 2 * 60_000;
/** D1312: how long a report's one line waits for the reading with the whole record before it calls the person itself. */
export const SOON_READ_MS = SETTLE_MS + READ_MAX_MS;
/** Readings of the same facts, failed ones included. */
export const TRIES_MAX = 3;
/** Readings side by side, over all tasks. */
export const READS_MAX = 3;
/** A stop this old that nobody read before a restart is planned again; one after the other. */
const LEFT_MS = 3_600_000;
const APART_MS = 20_000;

/** Words of the person's own, and when they said them. */
export interface OwnSaid {
  at: number;
  text: string;
}

export interface NextStepDeps {
  log: LogStore;
  /** Keeps what every drawing of Tasks asks of the Log; absent: read each time. */
  kept?: Pick<KeptViews, "view">;
  tasks: Pick<CoreRegistry, "get" | "pendingDecisions" | "openQuestions" | "asideOnly" | "stoppedAt" | "wentOnAt" | "setState">;
  runner: () => Pick<Runner, "send"> | undefined;
  clock?: Clock;
  /** The open pull requests it looks after, as last seen. */
  prs: (taskId: string) => { ref: string; standing?: OwnedStanding }[];
  /** Other live tasks on that pull request. */
  onPr: (ref: string) => string[];
  /** D1259: the words of its own wait, when what they wait for is the person's (wait-words.ts). */
  waitsForThem?: (taskId: string) => string | undefined;
  /** D1312: how a task stands may read otherwise now, with nothing new on the Log. */
  changed?: () => void;
  /** What it is set to be woken for. */
  waits: (taskId: string) => { id: string; kind: string; reason: string; limit?: boolean; /** When its own timer comes. */ at?: string }[];
  said: (taskId: string) => { at: string; text: string; seq: number }[];
  /** Commits and files only in its own working copy; undefined: none of its own, or its computer can't say. */
  local?: (taskId: string) => Promise<NextFacts["local"] | undefined>;
  /** Something else already decides its next turn: a goal, a pause, the person in it, a question in its chat thread. */
  held?: (taskId: string) => boolean;
  /** Its last report is with another reader for a moment (the fresh look): looked at again when that is over. */
  busy?: (taskId: string) => boolean;
  /** D1227: Ducter finishes this pull request itself at this commit, on the person's kept permission: nobody is told to ask for it. */
  finishes?: (pr: string, head: string | undefined) => boolean;
  /** D1237: what the person was told, which tasks were opened since that event, and what they said in that conversation. */
  since?: (taskId: string, seq: number) => Pick<NextFacts, "told" | "opened" | "chat">;
  /** D1237: the newest message of theirs in the conversation the task belongs to. */
  chatAt?: (taskId: string) => number;
  /** D1237: the person's own words to it (what it opened with, what came since), each with when they said it (ms), however often it was passed on. */
  own?: (taskId: string) => OwnSaid[];
  /** The person's own words in an event of that task's, or none (person-lines.ts). */
  line?: (e: LogEvent, taskId: string) => { text: string; at: string } | undefined;
  /** D1237: its whole work is to say what is missing (a Ready check, D890): that is its answer, not a step left. */
  looksOnly?: (taskId: string) => boolean;
  /** The routine whose round it is: whether that goes on is its clock's (D1115). */
  round?: (taskId: string) => string | undefined;
  /** It gave or took a hand-off that is still open: that has an end of its own (holdings.ts). */
  handing?: (taskId: string) => boolean;
  /** Work with a list (one-work.md §14): a step of its own is called for only with every reason on record, and once until something moved. */
  list?: Pick<PieceCheck, "has" | "recent" | "read" | "due" | "closing" | "left" | "moved" | "made" | "words">;
}

export interface NextSteps {
  setAsk(a: NextAsk | undefined): void;
  /** The question itself, at most READS_MAX side by side with every other reading. */
  ask: NextAsk;
  /** The facts of a task's record now, for whoever reads it (a stop, a done report). */
  facts(taskId: string): Promise<NextFacts | undefined>;
  /** One reading of a task as it stands: the same facts are read once, whoever asks. more: what its caller knows better, or asks besides. */
  read(taskId: string, more?: Partial<NextFacts>): Promise<NextRead | undefined>;
  /** The person stopped, paused or ended it, and has said nothing to it since: nobody pushes it on. */
  stoppedByThem(taskId: string): boolean;
  /** Whether what they said there came after the Stop that stands, or after it was paused (D1229). */
  saidSinceStop(taskId: string, seq: number): boolean;
  /** Where in the Log they last did so and didn't take it back; 0: nowhere. */
  stoppedAt(taskId: string): number;
  /** Something outside its record changed whose step it is: looked at again, when it rests. */
  again(taskId: string): void;
  /** D1237: a done report of it is read for a step it names: not a round, whose clock reads that itself, nor work that is open anyway. */
  readsDone(taskId: string): boolean;
  /** D1259: they said to leave what it waits for from them, and nothing since. */
  aside(taskId: string): boolean;
  /** D1259: what it waits for, in words, while that is theirs by its report or its wait, nothing of it is in front of them and they didn't say to leave it. Once that was read again with the whole record, the reading decides. */
  theirs(taskId: string): string | undefined;
  /** Every step left is another's, and news Ducter watches for will say it came: its own timer adds nothing. */
  waitsElsewhere(taskId: string): boolean;
  /** D1260: it has a next step for that pull request that comes by itself: its own, just told to take it, or another's, whose coming Ducter watches for. */
  comes(taskId: string, pr: string): boolean;
  /** D1280: the first step left, while its reading stands; the person's only once nothing but theirs is left. */
  first(taskId: string): NextStep | undefined;
  /** D1286: whether a step is the person's, by the reading of its last report; `yours` says it. undefined: nobody has read that report. */
  turn(taskId: string): { yours?: string } | undefined;
  stop(): void;
}

const W = {
  zh: {
    head: "Ducter 看了一遍这件事的记录：还没到用户要的结果。",
    ready: "有一块已经做完、只差送出去：{what}。先单独把它送出去，别等其他改动；在你本来就能做的范围内做，不让你做的就问用户。要是你有意先留着（等测试结果，或用户说过先放着），就继续留着。",
    own: "下一步在你手里，也没有别的在等：{what}。现在接着做。",
    then: "送出去以后接着做：{what}。这一步也在你手里。",
    person: "有一步只有用户能做，现在就可以做了：{what}。还没问过的话，现在用 report_to_main 报 needs_input 问一个问题：说清已经做好了什么、点了 Go 会发生什么，带上链接。其他能做的照常做。",
    wait: "剩下的在别人手里：{what}。可现在没有什么会在它来的时候叫醒你。用 wait_for 或 wait_until 等它；已经有人接着看的话，在报告里写明是谁。",
    rest: "Ducter 看了一遍这件事的记录：看不出还剩什么要做，可你停下来没说做完，也没说在等什么。都做完了，现在就用 report_to_main 报 done，写上结果。还没完，就说清在等什么、等谁，用 wait_for 或 wait_until 等它。要用户回答或动手的，用 report_to_main 报 needs_input 问一个问题。别的都不用做。",
    tail: "这是照记录读出来的，可能不准。要是用户已经答过或说过先放着，或者事情不是这样，就照实际情况来，报告里说一句就行。",
  },
  en: {
    head: "Ducter read the record of this work: it hasn't reached what the user asked for.",
    ready: "One piece is finished and only has to go out: {what}. Send it on its own first, before your other changes; do it within what you may already do, and ask the user where you may not. If you are holding it on purpose (for a test's result, or because the user said so), keep holding it.",
    own: "The next step is yours and nothing is being waited for: {what}. Carry on with it now.",
    then: "Once it is out, go on with this, which is yours too: {what}.",
    person: "One step only the user can take, and it is ready for them: {what}. If you haven't asked, ask now with report_to_main needs_input, one question: what is done, what Go will do, and the link. Go on with whatever else you can do.",
    wait: "What is left is someone else's: {what}. But nothing is set to wake you when it comes. Set a wait for it (wait_for or wait_until); if someone else has it from here, say who in your report.",
    rest: "Ducter read the record of this work and sees nothing left to do, but you stopped without saying it is done or what you wait for. If it is all done, report done now with report_to_main, with the result. If it isn't, say what you wait for and from whom, and set a wait for it (wait_for or wait_until). If the user has to answer or do something, ask now with report_to_main needs_input, one question. Nothing else is needed.",
    tail: "This was read from the record and may be off. If the user already answered or said to leave it, or things stand otherwise, go by how they stand and say so in your report, in one line.",
  },
};

/** What the task hears, or undefined when nothing is left to say to it. */
export function nextWords(r: NextRead, may: { own: boolean; ready: boolean; person: boolean; wait?: boolean; /** What its list says is left. */ list?: string }, lang: LangTag): string | undefined {
  const w = words(W, lang);
  const now = r.steps.filter((s) => s.who === "own" && !s.after);
  const ready = may.ready ? now.find((s) => s.ready) : undefined;
  const own = may.own ? now.find((s) => !s.ready) : undefined;
  const person = may.person ? r.steps.find((s) => s.who === "person") : undefined;
  const wait = may.wait ? (r.steps.find((s) => !s.pr) ?? r.steps[0]) : undefined; // the one no pull request's news will bring
  if (!ready && !own && !person && !wait) return undefined;
  return [w.head, ...(ready ? [fill(w.ready, { what: ready.what })] : []), ...(own ? [fill(ready ? w.then : w.own, { what: own.what })] : []), ...(person ? [fill(w.person, { what: person.what })] : []), ...(wait ? [fill(w.wait, { what: wait.what })] : []), ...(may.list && (ready || own) ? [may.list] : []), w.tail].join("\n");
}

/** D1222: how a task goes on from a question that was kept from the person. */
const GO_BY = {
  asked: "go on within what they answered, with nothing loosened: ",
  elsewhere: "find who can do this, or report plainly that it can't be done: ",
} as const;

/** D1222: why a question was kept from the person, for the reading. */
const WHY_KEPT = {
  go: "inside what they handed over: the agent was told to go on",
  answer: "they answered it already: the agent was told to go on by their words",
  own: "a choice of method: the agent was told to take its own way",
  waiting: "the same matter is in front of them already, or Ducter is on it",
  asked: "they answered it already and nothing is new; it gives no new permission",
  elsewhere: "a yes couldn't be carried out by the agent or by Ducter: it was told to find who can, or to say what can't be done",
} as const;

const WHY_NO = "they answered it already, and it was no: that is not to be done, and not to be asked again";
const WHY_DONE = "inside what they handed over: Ducter did it itself";
/** What a kept question's yes was for, as a step names it. */
const ACT_OF: Record<string, StepAct> = { approve_or_merge_by_hand: "merge", mark_ready: "ready", push_own_branch: "push", open_pr: "open_pr", progress_comment: "comment" };

/** A turn runs or is about to (truth.ts, D661): "working" kept by a session that is only warm is a rest. */
const atWork = (x: { attention: string; residency: string }) => x.attention === "queued" || (x.attention === "working" && x.residency !== "warm" && x.residency !== "parked");
const OVER = new Set(["dropped", "superseded", "failed"]);
const ALL = Number.MAX_SAFE_INTEGER;
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const short = (v: unknown) => Bun.hash(JSON.stringify(v)).toString(36);

export function createNextSteps(o: NextStepDeps): NextSteps {
  const { log, tasks } = o;
  const clock = o.clock ?? realClock;
  let ask: NextAsk | undefined;
  let stopped = false;
  /** Each task's last reading. over: it was asked whether it is finished too. */
  const reads = new Map<string, { key: string; read: NextRead; over: boolean }>();
  /** What was done about it. moved: how the work stood; told, since: how often it was told while it stood so; asked: the person's step it was told to ask for; times: how often that count started again; handed: what the partner was told of, and when. */
  type Act = Bodies["next_step"]["act"];
  const acts = new Map<string, Act>();
  /** D1259: they said to leave it: where their last word stood when that was read. Any later one opens it again. */
  const asides = new Map<string, number>();
  /** The stop at which it was told to go on by itself; its turn is on the way. */
  const goingOn = new Map<string, string>();
  const reading = new Map<string, { key: string; over: boolean; got: Promise<NextRead | undefined> }>();
  const tries = new Map<string, { key: string; n: number }>();
  /** Calls of work with a list that couldn't be sent, in a row. */
  const unsent = new Map<string, number>();
  /** When each task was read in the last hour. */
  const lately = new Map<string, number[]>();
  const timers = new Map<string, unknown>();
  const wasAtWork = new Map<string, boolean>();
  /** Its newest commit that is only in its own copy, as last seen: a computer that is away says nothing about it. */
  const copy = new Map<string, string>();

  // ---- What the Log is asked for at every key, kept as it comes: a task's stream can hold tens of thousands of events.
  const questions = new Map<string, { taskId: string; question: string }>();
  const answered = new Map<string, { seq: number; own: boolean; at: string; asked: string; answer: string }[]>();
  /** The person's last pause or end of a part of it: its wait, its rounds, its goal. A Stop of the whole is the registry's (`stoppedAt`, D1229). */
  const stops = new Map<string, Map<string, number>>();
  const ofRoutine = new Map<string, number>();
  /** When it was last paused for stopping again and again, or left so on that card (D1164). */
  const pausedAt = new Map<string, number>();
  /** What they had asked for and came: at `seq`, asked for at `said`. Whether that was after their Stop is read, never kept. */
  const brought = new Map<string, { seq: number; said: number }[]>();
  /** D1237: what they typed as an answer to its questions. */
  const typed = new Map<string, OwnSaid[]>();
  /** The person's last answer to a question of it: `answered` keeps only the last three, whoever gave them. */
  const theirs = new Map<string, number>();
  /** D1222: cards the person hasn't answered, and each task's questions that were kept from them (step: how the work stood then). */
  const cards = new Map<string, { taskId?: string; text: string; /** D1221: the task whose text this Auto card puts in. */ wrote?: string; stalled?: true }>();
  type Kept = { seq: number; b: Bodies["ask_read"]; step?: string };
  const kept = new Map<string, Kept[]>();
  let live = false;
  const FOLDED = ["decision", "decision_resolved", "task_loop", "until", "routine", "ask_read"] as const;
  /** Where a Stop stands: where it is, or just before the message that asked for it, so what else that message asked for comes after it (D1229). */
  const placeOf = (e: LogEvent, said: unknown): number => (typeof said === "number" ? said - 0.5 : e.seq);
  const stop = (taskId: string, by: string, seq: number | undefined) => {
    const m = stops.get(taskId) ?? new Map<string, number>();
    seq === undefined ? m.delete(by) : m.set(by, Math.max(seq, m.get(by) ?? 0)); // one asked for before another that stands moves nothing back
    stops.set(taskId, m);
  };
  const lastStop = (taskId: string): number => {
    const routine = o.round?.(taskId);
    return Math.max(tasks.stoppedAt(taskId), ...(stops.get(taskId)?.values() ?? []), (routine && ofRoutine.get(routine)) || 0);
  };
  const saidSinceStop = (taskId: string, seq: number): boolean => seq > Math.max(lastStop(taskId), pausedAt.get(taskId) ?? 0);
  const fold = (e: LogEvent) => {
    if (e.kind === "decision") {
      const b = e.body as Bodies["decision"];
      cards.set(b.decisionId, { ...(b.taskId ? { taskId: b.taskId } : {}), text: `${b.question}\n${b.goLabel}`, ...(b.keep?.words?.task ? { wrote: b.keep.words.task } : {}), ...(b.stalled ? { stalled: true as const } : {}) });
      if (b.stalled && b.taskId) pausedAt.set(b.taskId, e.seq);
      if (b.taskId) questions.set(b.decisionId, { taskId: b.taskId, question: b.question.slice(0, 400) });
    } else if (e.kind === "decision_resolved") {
      const b = e.body as Bodies["decision_resolved"];
      const q = questions.get(b.decisionId);
      const card = cards.get(b.decisionId);
      if (card?.stalled && card.taskId) pausedAt.set(card.taskId, e.seq);
      cards.delete(b.decisionId);
      // Closed without their answer: whoever else rests on that pull request may have to ask now.
      if (live && card?.taskId && b.by !== "user") for (const { ref } of o.prs(card.taskId)) for (const id of o.onPr(ref)) if (id !== card.taskId) again(id);
      if (q && b.by === "user") theirs.set(q.taskId, e.seq);
      const line = q && o.line?.(e, q.taskId);
      if (line) typed.set(q.taskId, [...(typed.get(q.taskId) ?? []), { at: Date.parse(line.at), text: line.text }].slice(-6));
      if (q) answered.set(q.taskId, [...(answered.get(q.taskId) ?? []), { seq: e.seq, own: b.by === "user", at: e.ts.slice(0, 16), asked: q.question, answer: `${b.option}${b.text ? `: ${b.text.slice(0, 400)}` : ""}${b.by === "user" ? "" : ` (${b.by}, not the person)`}` }].slice(-3));
    } else if (e.kind === "ask_read") {
      const b = e.body as Bodies["ask_read"];
      // Each question by itself: one that is asked after all is kept no more, and says nothing about the others.
      if (b.taskId) kept.set(b.taskId, [...(kept.get(b.taskId) ?? []).filter((k) => k.b.question !== b.question), ...(b.would === "ask" ? [] : [{ seq: e.seq, b, ...(live ? { step: askOf(b.taskId) } : {}) }])].slice(-6));
    } else if (e.kind === "task_loop") {
      const b = e.body as Bodies["task_loop"];
      stop(b.taskId, "rounds", b.state === "paused" || (b.state === "ended" && (b.endedBy === "user" || b.endedBy === "partner")) ? placeOf(e, b.stop) : undefined);
    } else if (e.kind === "until") {
      const b = e.body as Bodies["until"];
      stop(b.taskId, "goal", b.state === "stopped" && b.stop === "user" ? e.seq : undefined);
    } else if (e.kind === "routine") {
      const b = e.body as Bodies["routine"];
      const off = (b.state === "paused" && b.pausedBy !== "system") || (b.state === "ended" && !(b.trigger.kind === "time" && b.trigger.every === "once"));
      off ? ofRoutine.has(b.routineId) || ofRoutine.set(b.routineId, placeOf(e, b.state === "paused" ? b.stop : undefined)) : ofRoutine.delete(b.routineId);
    } else if (e.kind === "waiter") {
      // The person paused what it waits for (ongoing.ts), or told it not to wait. A limit's wait has its own two ways on.
      // One that another took the place of (Run now, How often) goes on: that is no stop.
      const b = e.body as Bodies["waiter"];
      if (b.state === "cancelled" && b.replacedBy) return;
      if (!b.taskId || b.limit || b.wakes === undefined && b.routineId) return;
      // What they asked for after it came: from there it goes on, as with a word of theirs.
      if (b.state === "fired" && b.said) {
        const { said } = b;
        brought.set(b.taskId, [...(brought.get(b.taskId) ?? []).filter((x) => x.said > said), { seq: e.seq, said }]); // an older one asked for no later adds nothing
      }
      if (e.origin === "user") stop(b.taskId, "wait", b.state === "cancelled" ? placeOf(e, b.stop) : undefined);
    }
  };
  // The same events the home heard, through the same `fold`, in the Log's order. Of the waits (the most of them by far)
  // only those it acts on: the person's own, and what they had asked for.
  const past = new Map<number, LogEvent>();
  for (const q of [{ kinds: [...FOLDED] }, { kinds: ["waiter" as const], origin: "user" as const }, { kinds: ["waiter" as const], has: ["said"] }])
    for (const e of log.read({ fromSeq: 0, limit: ALL, ...q })) past.set(e.seq, e);
  for (const e of [...past.values()].sort((a, b) => a.seq - b.seq)) fold(e);

  /** Their last words to it, or their last answer to a question of its. */
  const lastWord = (taskId: string) => Math.max(o.said(taskId).reduce((n, x) => Math.max(n, x.seq), 0), theirs.get(taskId) ?? 0, ...(brought.get(taskId) ?? []).flatMap((x) => (saidSinceStop(taskId, x.said) ? x.seq : [])));
  /** The person stopped, paused or ended it and has said nothing to it since. */
  const stoppedAt = (taskId: string): number => {
    const at = lastStop(taskId);
    // What a Stop held of it (its wait, its rounds) was stopped with it, and went on with it, brought back or not.
    return at > tasks.wentOnAt(taskId) ? at : 0;
  };
  const stoppedByThem = (taskId: string): boolean => ((at) => at > 0 && at > lastWord(taskId))(stoppedAt(taskId));

  /** D1222: those questions stay kept until they say something. */
  const keptOf = (taskId: string): Kept[] => ((from) => (kept.get(taskId) ?? []).filter((k) => k.seq > from))(lastWord(taskId));
  /** Somebody else has this pull request in front of the person, or was told to put it there. */
  const askedBy = (taskId: string, ref: string, head: string | undefined): string | undefined => {
    const on = new Set(o.onPr(ref));
    for (const c of cards.values()) if (c.taskId !== taskId && refsIn(c.text, c.taskId && on.has(c.taskId) ? [ref] : []).includes(ref.toLowerCase())) return c.taskId ?? "";
    for (const id of on) {
      const a = id !== taskId ? acts.get(id) : undefined;
      if (a?.pr === `${ref}@${head ?? ""}` && clock.now() - a.at < DAY_MS && !OVER.has(tasks.get(id)?.attention ?? "dropped") && !stoppedByThem(id)) return id;
    }
    return undefined;
  };
  /** A merge that is Ducter's own, on the person's kept permission. */
  const finishing = (ref: string, s: OwnedStanding | undefined) => !s?.draft && !!o.finishes?.(ref, s?.head);
  /**
   * The reading, held to what Ducter knows: a merge it does by itself, a yes the person was already asked
   * for by another task, or a question kept from them, is no step of theirs to be told of again.
   */
  const settled = (taskId: string, r: NextRead): NextRead => {
    if (!r.steps.some((s) => s.who === "person" && s.pr)) return r;
    // "waiting" is looked up as it is now (below): what it waited for may be gone.
    const had = keptOf(taskId).filter((k) => k.b.would !== "waiting" && k.step === askOf(taskId));
    /** The question that was this very step: the same act on the same pull request, each known. An answer to anything else ends no wait. */
    const same = (s: NextStep) =>
      had.findLast((k) => {
        const acts = (k.b.acts ?? []).flatMap((a) => ACT_OF[a] ?? []);
        return refsIn(`${k.b.question}\n${k.b.does ?? ""}`, o.prs(taskId).map((p) => p.ref)).includes(s.pr!.toLowerCase()) && !!s.act && acts.includes(s.act);
      });
    const steps = r.steps.flatMap((s): NextStep[] => {
      if (s.who !== "person" || !s.pr) return [s];
      const head = o.prs(taskId).find((p) => p.ref === s.pr)?.standing;
      if (s.act === "merge" && finishing(s.pr, head)) return [{ who: "outside", what: s.what, pr: s.pr }];
      // It has its answer already, and rests all the same: that answer is what it goes on by.
      // Their no is no step of anybody's, and what Ducter did is done.
      const k = same(s);
      if (k) return k.b.no || k.b.done || k.b.ref ? [] : [{ who: "own", what: `${GO_BY[k.b.would as keyof typeof GO_BY] ?? ""}${(k.b.answer || k.b.does || k.b.question).slice(0, 200)}` }];
      const by = askedBy(taskId, s.pr, head?.head);
      return by === undefined ? [s] : [{ who: "agent", what: s.what, pr: s.pr, ...(by ? { on: by } : {}) }];
    });
    return { ...r, steps };
  };

  /** An Auto's card that puts in what this task wrote: it is in front of the person already, though the task never asked. */
  const autoCards = (taskId: string) => [...cards].filter(([, c]) => c.wrote === taskId);

  /** What was in the Log when this start began: a report of the last hour from before it, whose line never came, is read itself. */
  const before = log.head();
  const ownOf = (taskId: string): OwnSaid[] => [...(o.own?.(taskId) ?? []), ...(typed.get(taskId) ?? [])];
  /**
   * D1237: a step left is told once for one piece of work, to whoever takes it, and only the person's own
   * words open that again: no new report, file, wording or passing on of what they said before. A task opened after
   * that, for the same words, is the same piece. With no words of theirs on record there is nothing to go by.
   */
  const toldOnce = (taskId: string): boolean => {
    const own = ownOf(taskId);
    if (!own.length) return true;
    const at = Math.max(...own.map((x) => x.at));
    if (at <= (acts.get(taskId)?.done?.at ?? -1)) return true;
    const texts = new Set(own.map((x) => flat(x.text)));
    let opened: number | undefined;
    for (const [id, { done }] of acts) {
      if (id === taskId || !done || at > done.at) continue;
      opened ??= log.read({ stream: `task:${taskId}`, kinds: ["task_open"], fromSeq: 0, limit: 1 })[0]?.seq ?? 0;
      if (opened > done.seq && ownOf(id).some((x) => texts.has(flat(x.text)))) return true;
    }
    return false;
  };
  const readsDone = (taskId: string) => !o.looksOnly?.(taskId) && !o.round?.(taskId) && !o.prs(taskId).length && !o.waits(taskId).length && !toldOnce(taskId);
  /** Its done report names a step still to do (gists.ts), as far as the cheap line can tell. */
  const names = (taskId: string, report: LogEvent): Pick<NextFacts, "maybe"> | undefined => {
    if (!readsDone(taskId)) return undefined;
    const line = log.read({ stream: `task:${taskId}`, kinds: ["task_gist"], limit: 1 }).map((e) => e.body as Bodies["task_gist"]).find((b) => b.reportSeq === report.seq);
    return line ? (line.left ? { maybe: line.left } : undefined) : report.seq <= before && clock.now() - Date.parse(report.ts) < LEFT_MS ? {} : undefined;
  };

  const listOf = (taskId: string) => (o.list?.has(taskId) ? o.list : undefined);
  const reportsOf = (taskId: string) => log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: 3 });
  const lastReport = o.kept?.view("its last reports", reportsOf) ?? reportsOf;
  /** D1259: what its last report waits for from the person (gists.ts), while nothing of it is in front of them. */
  const readGistWaits = (taskId: string): string | undefined => {
    const g = log.read({ stream: `task:${taskId}`, kinds: ["task_gist"], limit: 1 })[0]?.body as Bodies["task_gist"] | undefined;
    return g?.person && g.waits && g.reportSeq === lastReport(taskId).at(-1)?.seq ? g.waits : undefined;
  };
  const gistWaits = o.kept?.view("what a task's last line waits for from them", readGistWaits) ?? readGistWaits;
  const awaitsOf = (taskId: string): string | undefined => {
    if (tasks.openQuestions(taskId).length) return undefined;
    return gistWaits(taskId) ?? o.waitsForThem?.(taskId);
  };
  /** Every fact a reading rests on, its waits by their ids: any of them new, and an old reading says nothing. */
  const keyOf = (taskId: string) => {
    const more = o.prs(taskId).flatMap(({ ref, standing: s }) => [...(finishing(ref, s) ? [`f:${ref}`] : []), ...(askedBy(taskId, ref, s?.head) !== undefined ? [`a:${ref}`] : [])]).sort();
    const k = keptOf(taskId);
    if (k.length) more.push(`k:${k.at(-1)!.seq}`);
    for (const [id] of autoCards(taskId)) more.push(`w:${id}`);
    if (awaitsOf(taskId)) more.push("p");
    const l = listOf(taskId);
    if (l) more.push(`l:${l.moved(taskId)}:${l.closing(taskId)?.seq ?? 0}:${short(l.left(taskId))}`);
    return short([
      o.prs(taskId).map(({ ref, standing: s }) => [ref, s?.head, !!s?.draft, s?.merge === "dirty", s?.changes?.length ?? 0, s?.approvedBy ?? [], s?.checks?.failed ?? [], (s?.checks?.pending ?? []).length > 0]).sort(),
      lastWord(taskId),
      lastReport(taskId).at(-1)?.seq ?? 0,
      o.waits(taskId).map((w) => w.id).sort(),
      ...(more.length ? [more] : []), // only when there is one: a task read before D1222 isn't read again for it
    ]);
  };
  /**
   * D1312: the reading of its last report. Whose step a report leaves is read once and stands until it reports again
   * or they speak: a check, a wait or a first look at a pull request that came since changes nothing about it.
   */
  const standsOf = (taskId: string) => {
    const l = reads.get(taskId);
    if (!l || l.key === keyOf(taskId)) return l;
    const a = acts.get(taskId);
    return a?.key === l.key && a.report === (lastReport(taskId).at(-1)?.seq ?? 0) ? l : undefined;
  };
  /** D1312: its last report is about to be read: for these first minutes one line's guess calls nobody. */
  const beingRead = (taskId: string) => !!ask && (timers.has(taskId) || reading.has(taskId)) && clock.now() - Date.parse(lastReport(taskId).at(-1)?.ts ?? "") < SOON_READ_MS;
  /** The person's step it would be: the pull requests by their commit, never by what flips on it (a check, a conflict that comes and goes). */
  const askOf = (taskId: string) => short([o.prs(taskId).map(({ ref, standing: s }) => [ref, s?.head, !!s?.draft]).sort(), lastWord(taskId)]);
  /** What of it anyone but its own computer has seen: a pushed commit, a review, the person's words. */
  const outOf = (taskId: string) => short([o.prs(taskId).map(({ ref, standing: s }) => [ref, s?.head, !!s?.draft, (s?.changes ?? []).map((c) => c.id), s?.approvedBy ?? []]).sort(), lastWord(taskId)]);
  /** The rest it was asked about (D1286). */
  const restOf = (taskId: string) => `rest:${outOf(taskId)}`;
  /**
   * How the work stands: a commit (pushed, or only in its copy), a review, the person's words, a result or a
   * file its reports hadn't named before. Another report of the same things is no move.
   */
  const movedOf = (taskId: string) => {
    const made = new Set<string>();
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: 200 })) {
      const b = e.body as Bodies["report"];
      for (const x of b.evidence ?? []) if (x.ref) made.add(x.ref);
      for (const m of b.media ?? []) made.add(m.id);
    }
    return short([outOf(taskId), copy.get(taskId) ?? "", made.size]);
  };

  async function facts(taskId: string): Promise<NextFacts | undefined> {
    const c = tasks.get(taskId);
    if (!c) return undefined;
    const reports = lastReport(taskId);
    const open = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0]?.body as Bodies["task_open"] | undefined;
    const prs = o.prs(taskId);
    const answers = answered.get(taskId) ?? [];
    const asking = [...tasks.openQuestions(taskId), ...autoCards(taskId).map(([, c]) => c.text)];
    const others = prs.flatMap(({ ref }) => o.onPr(ref).filter((id) => id !== taskId).map((id) => ({ id, pr: ref, title: tasks.get(id)?.title ?? id, state: tasks.get(id)?.attention ?? "" })));
    const local = await o.local?.(taskId).catch(() => undefined);
    const k = keptOf(taskId);
    if (local) copy.set(taskId, String(local.commits?.[0] ?? local.unpushed));
    return {
      title: c.title,
      asked: open?.brief ?? c.title,
      said: o.said(taskId).slice(listOf(taskId) ? -SAID_LIST : -4).map(({ at, text }) => ({ at: at.slice(0, 16), text })),
      ...(answers.length ? { answers: answers.map(({ at, asked, answer }) => ({ at, asked, answer })) } : {}),
      ...(asking.length ? { asking } : {}),
      ...((x) => (x ? { awaits: x } : {}))(awaitsOf(taskId)),
      reports: reports.map((e) => ({ at: e.ts.slice(0, 16), state: (e.body as Bodies["report"]).state, text: (e.body as Bodies["report"]).summary })),
      prs: prs.map((p) => ({ ref: p.ref, stands: `${prStands(p.standing)}${finishing(p.ref, p.standing) ? "; Ducter merges it by itself on the person's standing permission, so nobody is asked for a yes: the merge is outside" : ""}` })),
      ...(k.length ? { notAsked: k.map(({ b }) => ({ asked: b.question, why: b.no ? WHY_NO : b.done ? WHY_DONE : (WHY_KEPT[b.would as keyof typeof WHY_KEPT] ?? b.why) })) } : {}),
      ...(local ? { local } : {}),
      ...(others.length ? { others } : {}),
      waits: o.waits(taskId).map((w) => `${w.kind}: ${w.reason}`),
      ...((l) => (l ? { left: l.left(taskId), ...((c) => (c ? { closing: c.text } : {}))(l.closing(taskId)) } : {}))(listOf(taskId)),
    };
  }

  // ---- Readings side by side: a start, or many tasks stopping at once, never opens them all.
  let going = 0;
  const line: (() => void)[] = [];
  const limited: NextAsk = async (f) => {
    const a = ask;
    if (!a) throw new Error("no reader");
    if (going >= READS_MAX) await new Promise<void>((go) => line.push(go));
    else going++;
    let late: unknown;
    try {
      return await Promise.race([a(f), new Promise<never>((_, no) => (late = clock.setTimeout(() => no(new Error("no answer in time")), READ_MAX_MS)))]);
    } finally {
      clock.clearTimeout(late);
      const next = line.shift();
      next ? next() : going--;
    }
  };

  function read(taskId: string, had?: NextFacts): Promise<NextRead | undefined> {
    const key = keyOf(taskId);
    const over = had?.when === "over";
    const l = reads.get(taskId);
    if (l?.key === key && (l.over || !over)) return Promise.resolve(l.read);
    const now = reading.get(taskId);
    if (now?.key === key && (now.over || !over)) return now.got;
    if (!ask) return Promise.resolve(undefined);
    const got = (async () => {
      const f = had ?? (await facts(taskId));
      if (!f?.reports.length && !f?.closing) return undefined;
      const r = await limited(f);
      reads.set(taskId, { key, read: r, over });
      return r;
    })().catch(() => undefined); // no answer: look() tries again
    const entry = { key, over, got };
    reading.set(taskId, entry);
    void got.finally(() => reading.get(taskId) === entry && reading.delete(taskId));
    return got;
  }

  /** Whether it stopped with work still open, and nobody else decides its next turn. */
  const rests = (taskId: string): boolean => {
    const c = tasks.get(taskId);
    if (!c || OVER.has(c.attention) || atWork(c)) return false;
    // A question that holds one item only (D1117) leaves the rest to go on with.
    if ((c.attention === "needs_you" || tasks.pendingDecisions(taskId).length) && !tasks.asideOnly(taskId)) return false;
    return !o.waits(taskId).some((w) => w.limit) && !stoppedByThem(taskId) && !o.held?.(taskId); // its agent's limit: nothing can move before it
  };

  const plan = (taskId: string, ms: number) => {
    clock.clearTimeout(timers.get(taskId));
    const t = clock.setTimeout(() => {
      timers.delete(taskId);
      void look(taskId).catch((err) => console.warn(`[next] ${taskId}: ${(err as Error).message}`));
    }, ms);
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, t);
  };

  async function look(taskId: string): Promise<void> {
    if (stopped || !ask) return;
    if (o.busy?.(taskId)) return plan(taskId, SETTLE_MS);
    if (!rests(taskId)) return;
    const act = acts.get(taskId);
    const list = listOf(taskId);
    // With a list, only what is on record asks for a call, and never before its time; a pull request of its may need the person all the same.
    if (list) {
      const at = await list.read(taskId, act?.last);
      if (stopped || !rests(taskId) || (!at && at !== 0 && !o.prs(taskId).length)) return;
      if (at && !o.prs(taskId).length) return plan(taskId, at);
    }
    const key = keyOf(taskId);
    const report = lastReport(taskId).at(-1);
    // D1286: asked, it stopped again and reported nothing: the same record, and an answer all the same.
    const mute = !list && !!act && act.key === key && act.waited === restOf(taskId) && !act.handed?.[act.moved];
    if ((!report && !list) || (act?.key === key && !mute)) return;
    const read1h = (lately.get(taskId) ?? []).filter((at) => clock.now() - at < HOUR_MS);
    const due = Math.max(act && (report?.seq ?? 0) <= (act.report ?? 0) ? act.at + AGAIN_MS - clock.now() : 0, read1h.length >= HOUR_MAX ? read1h[0]! + HOUR_MS - clock.now() : 0);
    if (due > 0) return plan(taskId, due);
    const waits = o.waits(taskId);
    const f = await facts(taskId);
    // Open work, from facts: a pull request, a wait, commits nobody has, or a report that isn't done.
    const open = !!f && !!(list || f.prs.length || waits.length || f.local?.unpushed || (report!.body as Bodies["report"]).state !== "done");
    // Nothing is open, and it said done: only a step its report names is left to look at (D1237).
    const named = open ? undefined : names(taskId, report!);
    const over = !!named;
    if (!f || !(open || over)) return;
    if (over) Object.assign(f, { when: "done", own: ownOf(taskId).sort((a, b) => a.at - b.at).map((x) => x.text) }, named, o.since?.(taskId, report!.seq));
    const chat = over ? o.chatAt?.(taskId) : undefined;
    lately.set(taskId, [...read1h, clock.now()]);
    const raw = await read(taskId, f);
    const r = raw && settled(taskId, raw);
    if (stopped || !rests(taskId)) return; // whatever happened while it was read wins
    if (over && o.chatAt?.(taskId) !== chat) return reads.delete(taskId), plan(taskId, SETTLE_MS); // they said something there meanwhile: read with it
    if (!r) {
      const n = (tries.get(taskId)?.key === key ? tries.get(taskId)!.n : 0) + 1;
      tries.set(taskId, { key, n });
      return n < TRIES_MAX ? plan(taskId, AGAIN_MS) : undefined;
    }
    tries.delete(taskId);
    if (keyOf(taskId) !== key) return plan(taskId, AGAIN_MS); // what is new is read, not what it was
    // Only steps it can take now, each of them: one that waits for something is a reason to leave it alone.
    const mine = !!list && r.steps.length > 0 && r.steps.every((s) => s.who === "own" && !s.after);
    const done = (report?.body as Bodies["report"] | undefined)?.state === "done";
    // All that is left is someone else's: it may have to set a wait. That starts no work, so whose turn it was holds nothing.
    const theirsNow = r.steps.length > 0 && r.steps.every((s) => s.who === "agent" || s.who === "outside") && !watched(taskId, r);
    const at = !list ? undefined : mine ? list.due(taskId, act?.last) : theirsNow && !done && !waits.length ? list.due(taskId, act?.last, false) : undefined;
    if (at) return plan(taskId, at);
    const moved = list ? list.moved(taskId) : movedOf(taskId);
    const most = list ? 1 : HEARD_MAX;
    const now = clock.now();
    const still = act?.moved === moved;
    const same = still && (!!list || now - act.since < quietFor(act.times ?? 0));
    const times = !still ? 0 : same ? (act.times ?? 0) : (act.times ?? 0) + 1;
    const out = outOf(taskId);
    const day = act?.day?.out === out && now - act.day.since < DAY_MS ? { ...act.day } : { out, told: 0, since: now };
    // A call after which a thing on the list was made doesn't count: 28 things take 28 calls, and only calls that make nothing come to an end.
    if (list && day.was && list.made(taskId, day.was.among).n > day.was.n) day.told--, delete day.was;
    const full = day.told >= DAY_TOLD_MAX;
    const handed = Object.fromEntries(Object.entries(act?.handed ?? {}).filter(([, at]) => now - at < DAY_MS)); // the same is said to the partner once a day
    const next: Act = { key, at: now, moved, told: same ? act.told : 0, since: same ? act.since : now, report: report?.seq ?? 0, ...(times ? { times } : {}), ...(act?.asked ? { asked: act.asked } : {}), ...(act?.pr ? { pr: act.pr } : {}), ...(act?.done ? { done: act.done } : {}), ...(act?.last !== undefined ? { last: act.last } : {}), ...(act?.waited ? { waited: act.waited } : {}), day: { ...day }, handed };
    acts.set(taskId, next);
    r.aside ? asides.set(taskId, lastWord(taskId)) : asides.delete(taskId);
    const soon = waits.some((w) => w.kind === "timer" && !!w.at && Date.parse(w.at) - now <= SOON_MS);
    const round = !!o.round?.(taskId);
    const step = askOf(taskId);
    const person = r.steps.some((s) => s.who === "person" && (!list || !!s.pr));
    // One door: told to ask the person, or asked what it waits for, it was asked. Until they say something or the work moves, neither is asked again.
    const asked = next.asked === step || (!list && act?.waited === restOf(taskId));
    const again = person && asked; // and it stopped without asking them
    const alone = theirsNow && !over && (!list || (at === 0 && act?.waited !== moved)) && !waits.length && !round && !r.standing;
    // Done, and what is left is no step of its own: whoever comes first has it, and nobody may (D1237). The partner finds who.
    const nobodys = over && r.steps.some((s) => s.who === "agent");
    // D1286: nothing is left as far as anyone can read, it didn't say done, and nothing will wake it.
    const last = report?.body as Bodies["report"] | undefined;
    const rest = !list && !r.steps.length && !r.aside && !!last && !done && !over && !r.standing && !round && !waits.length && !f.prs.length && !f.local?.unpushed;
    const quiet = rest && asked; // and it rests again just so
    const ends = quiet && act?.waited === restOf(taskId) && !raw!.steps.length && !f.local?.dirty && allDone(taskId);
    const text = rest ? (quiet ? undefined : words(W, langOfText(last!.summary)).rest) : nextWords(r, { ...(list ? { own: mine && at === 0 && !round, ready: mine && at === 0 && !round, list: list.words(taskId) } : { own: !soon && (over || !r.standing) && !round, ready: !soon }), person: person && !again, wait: alone }, langOfText((report?.body as Bodies["report"] | undefined)?.summary ?? f.closing ?? ""));
    const heard = () => !!handed[moved] || (again && !!handed[step]) || (full && !!handed[out]);
    const hand = () => ((handed[moved] = now), again && (handed[step] = now), full && (handed[out] = now));
    // A call that moved nothing on a list has no second one, and nobody else is sent after it: its line says how it stands.
    const tell = (nobodys || (text ? !list && (next.told >= most || full) : again || (quiet && !ends))) && !heard();
    const said = text && (next.told < most || (list && alone)) && !full ? (rest ? "rest" : person && !again ? "person" : alone ? "wait" : "own") : undefined;
    said === "own" ? goingOn.set(taskId, key) : goingOn.delete(taskId);
    if (said) next.day!.told++;
    if (list && said === "own") next.day!.was = list.made(taskId);
    if (list && said === "wait") next.waited = moved;
    else if (said) next.told++;
    if (said === "rest") next.waited = restOf(taskId);
    if (said === "person") {
      next.asked = step;
      const pr = r.steps.find((s) => s.who === "person")?.pr;
      if (pr) next.pr = `${pr}@${o.prs(taskId).find((p) => p.ref === pr)?.standing?.head ?? ""}`;
      else delete next.pr;
    }
    if (list && said === "own" && done) next.last = log.head();
    if (tell) hand();
    if (over && (said || tell)) next.done = { at: Math.max(...ownOf(taskId).map((x) => x.at)), seq: report!.seq };
    const note = (more: Partial<Bodies["next_step"]>) => {
      const c = tasks.get(taskId);
      log.append({ stream: `task:${taskId}`, origin: "system", kind: "next_step", body: { taskId, key, steps: r.steps, ...(r.standing ? { standing: true } : {}), ...(r.aside ? { aside: lastWord(taskId) } : {}), act: next, ...more }, ...(c?.persona ? { persona: c.persona } : {}) } as never);
    };
    // Of a list, a call is on record once it was taken: one that failed is tried again, and then somebody is told.
    if (!list || !said) note({ ...(said ? { said } : {}), ...(tell ? { stuck: true, ...(nobodys ? { left: true } : {}) } : {}) });
    if (ends) return endsMerged(taskId);
    if (!said) return;
    try {
      await o.runner()?.send(taskId, text!, "queue", "ducter", undefined, undefined, { cause: "next" });
      if (list) unsent.delete(taskId), note({ said });
    } catch (err) {
      const n = (unsent.get(taskId) ?? 0) + 1;
      if (list && n < TRIES_MAX && !stopped) {
        unsent.set(taskId, n);
        act ? acts.set(taskId, act) : acts.delete(taskId);
        return plan(taskId, AGAIN_MS);
      }
      unsent.delete(taskId);
      // It can't hear it: the partner has it, once.
      goingOn.delete(taskId);
      console.warn(`[next] could not tell ${taskId}: ${(err as Error).message}`);
      if (stopped || heard() || !rests(taskId)) return;
      hand();
      note({ stuck: true });
    }
  }

  /**
   * D1286: that every pull request it had is merged doesn't say that all they asked for is done. The task said so
   * itself since the person's last words, to it or in the conversation it belongs to, and no report since names
   * anything left. No hand-off of its is open.
   */
  const allDone = (taskId: string): boolean => {
    const prs = tasks.get(taskId)?.prs ?? [];
    if (!prs.length || prs.some((p) => p.state !== "merged") || o.handing?.(taskId)) return false;
    const reports = log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: 200 });
    const said = reports.findLast((e) => (e.body as Bodies["report"]).state === "done");
    if (!said || Math.max(lastWord(taskId), o.chatAt?.(taskId) ?? 0) > said.seq || ownOf(taskId).some((x) => x.at > Date.parse(said.ts))) return false;
    return !log.read({ stream: `task:${taskId}`, kinds: ["task_gist"], limit: 200 }).some((e) => ((b) => !!b.left && (b.reportSeq ?? 0) >= said.seq)(e.body as Bodies["task_gist"]));
  };
  /** D1286: nothing is left of it but the word "done", and it was asked for that: it is done, and says what ended it. */
  function endsMerged(taskId: string) {
    const c = tasks.get(taskId)!;
    tasks.setState(taskId, "done", c.residency);
    if (tasks.get(taskId)?.attention !== "done") return; // a list with something open (registry.ts)
    const raw = mergedEnds(c.prs!.at(-1)!.pr, langOfText(c.title));
    log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", text: raw.settled.text, raw }, ...(c.persona ? { persona: c.persona } : {}) } as never);
  }

  function again(taskId: string) {
    if (ask && !timers.has(taskId) && rests(taskId)) plan(taskId, SETTLE_MS);
  }

  /** News of a pull request it looks after says each of these steps came. */
  const watched = (taskId: string, r: Pick<NextRead, "steps">) => {
    const open = new Set(o.prs(taskId).map((p) => p.ref.toLowerCase()));
    return r.steps.every((s) => (s.who === "agent" || s.who === "outside") && !!s.pr && open.has(s.pr.toLowerCase()));
  };

  const onEvent = (e: LogEvent) => {
    // Its line came after the look at that stop: looked at again.
    if (e.kind === "task_gist") {
      const g = e.body as Bodies["task_gist"];
      if (g.left || g.person) again(g.taskId);
      if (g.person && o.changed) (clock.setTimeout(() => !stopped && o.changed?.(), SOON_READ_MS) as { unref?: () => void } | undefined)?.unref?.(); // no reading came: its line says it then
      return;
    }
    if (e.kind === "wait_said") return void ((e.body as Bodies["wait_said"]).person && again((e.body as Bodies["wait_said"]).taskId));
    if ((FOLDED as readonly string[]).includes(e.kind) || e.kind === "waiter" || e.kind === "task_event") return fold(e);
    // What was read of it, or ticked, may be the reason that was missing.
    if (e.kind === "pieces") return again((e.body as Bodies["pieces"]).taskId);
    if (e.kind !== "task_state") return;
    const b = e.body as Bodies["task_state"];
    // It was the one to ask: another on the same pull request may have to now.
    const pr = OVER.has(b.attention) ? acts.get(b.taskId)?.pr?.split("@")[0] : undefined;
    if (pr) for (const id of o.onPr(pr)) if (id !== b.taskId) again(id);
    const was = wasAtWork.get(b.taskId);
    const at = atWork(b);
    wasAtWork.set(b.taskId, at);
    if (at) {
      clock.clearTimeout(timers.get(b.taskId));
      timers.delete(b.taskId);
    } else if (was !== false && ask) plan(b.taskId, SETTLE_MS);
  };
  // What was read before a restart isn't read, or said, again.
  for (const e of log.read({ fromSeq: 0, limit: ALL, kinds: ["next_step"] })) {
    const b = e.body as Bodies["next_step"];
    reads.set(b.taskId, { key: b.key, read: { steps: b.steps, ...(b.standing ? { standing: true } : {}), ...(b.aside !== undefined ? { aside: true } : {}) }, over: false });
    b.aside === undefined ? asides.delete(b.taskId) : asides.set(b.taskId, b.aside);
    acts.set(b.taskId, { ...b.act });
    b.said === "own" ? goingOn.set(b.taskId, b.key) : goingOn.delete(b.taskId);
    if (clock.now() - b.act.at < HOUR_MS) lately.set(b.taskId, [...(lately.get(b.taskId) ?? []), b.act.at]);
  }
  /** What stopped shortly before this start and wasn't read: planned again, one after the other. */
  const left = () => {
    const since = clock.now() - LEFT_MS;
    const owed = new Set<string>();
    for (const e of log.read({ kinds: ["report", "next_step"], limit: 500 })) {
      const { taskId } = e.body as { taskId: string };
      owed.delete(taskId);
      if (e.kind === "report" && Date.parse(e.ts) > since) owed.add(taskId);
    }
    for (const [id, a] of acts) if (clock.now() - a.at < LEFT_MS && a.key !== keyOf(id)) owed.add(id);
    // Work with a list that rests, its last line less than a day old: a wait for its time was cut off, or it stopped while this home was down.
    for (const id of o.list?.recent() ?? []) if (acts.get(id)?.key !== keyOf(id)) owed.add(id);
    let n = 0;
    for (const id of owed) if (!timers.has(id)) plan(id, SETTLE_MS + n++ * APART_MS);
  };
  live = true;
  const unsubscribe = log.subscribe(onEvent);

  return {
    setAsk(a) {
      const first = !ask && !!a;
      ask = a;
      if (first) left();
    },
    ask: limited,
    facts,
    read: async (taskId, more) => (more ? ((f) => f && read(taskId, { ...f, ...more }))(await facts(taskId)) : read(taskId)),
    stoppedByThem,
    saidSinceStop,
    stoppedAt,
    again,
    readsDone,
    aside: (taskId) => asides.has(taskId) && asides.get(taskId) === lastWord(taskId),
    waitsElsewhere(taskId) {
      const l = reads.get(taskId);
      if (!l || l.read.standing || l.key !== keyOf(taskId)) return false;
      const r = settled(taskId, l.read);
      return r.steps.length > 0 && watched(taskId, r);
    },
    theirs(taskId) {
      const what = awaitsOf(taskId);
      if (!what || (asides.has(taskId) && asides.get(taskId) === lastWord(taskId))) return undefined;
      const held = (l: { read: NextRead } | undefined) => !l || (!l.read.aside && settled(taskId, l.read).steps.some((s) => s.who === "person"));
      const l = reads.get(taskId);
      // The words of its report: what the reading of that same report says. A wait's own words may be newer than it.
      if (gistWaits(taskId)) {
        const stands = standsOf(taskId);
        if (stands ? held(stands) : !beingRead(taskId)) return what;
      }
      const waits = o.waitsForThem?.(taskId);
      return waits && held(l?.key === keyOf(taskId) ? l : undefined) ? waits : undefined;
    },
    comes(taskId, pr) {
      const l = reads.get(taskId);
      if (!l || l.key !== keyOf(taskId)) return false;
      const only = o.prs(taskId).length === 1;
      return settled(taskId, l.read).steps.some((s) => (s.pr ? s.pr.toLowerCase() === pr.toLowerCase() : only) && (s.who === "own" ? goingOn.get(taskId) === l.key : watched(taskId, { steps: [s] })));
    },
    turn(taskId) {
      const l = standsOf(taskId);
      if (!l) return undefined;
      const yours = settled(taskId, l.read).steps.find((s) => s.who === "person")?.what;
      return yours ? { yours } : {};
    },
    first(taskId) {
      const l = reads.get(taskId);
      if (!l || l.key !== keyOf(taskId)) return undefined;
      const { steps } = settled(taskId, l.read);
      return steps[0]?.who === "person" && steps.some((s) => s.who !== "person") ? steps.find((s) => s.who !== "person") : steps[0];
    },
    stop() {
      stopped = true;
      unsubscribe();
      for (const t of timers.values()) clock.clearTimeout(t);
    },
  };
}
