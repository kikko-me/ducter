// Work with a list (pieces.ts) never rests without a next step and somebody who takes it (design/one-work.md §14).
//
// The check is code in the home's core, no session: it lives as long as Ducter does, the system starts that
// again when it dies, and its first act then is to look over all such work. It reads the record and what is
// really there, and must find one of three: somebody at work on it; a wait for something that comes, and when;
// one question in front of the person. None of them is a stop, and it acts: it hands over the next thing by
// name; when that isn't heard, a new session of the same agent takes over; and when that one doesn't move
// either, the person is asked once, while it goes on trying.
//
// Two things come before all of it. Whether the person wants it to go on is one answer (pieces.wants), whatever
// door it came by. And while something they or a checking task said can't be read, no thing is named and nothing ends.
//
// It is the only one that starts such work again. A stop's reading (next-step.ts), a goal's next try
// (until.ts) and the task's own timers (quiet-wait.ts) stand back, and what they would have cost is one budget:
// WAKES_HOUR starts an hour, WAKES_ALL until something is finished that never was before.
//
// Not the engine any more (design/work-engine.md §6: the door says whether a turn may start, a decider comes later).
// `state`, how the work stands, is also the list's line and its row (core.ts listViewOf).
import { fill, isOpen, readyPieces, words, type Bodies, type LangTag, type LogEvent, type Piece, type Residency } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Decisions } from "./decisions.ts";
import { langOfText } from "./lang.ts";
import { eachOf, type GiveWay, type Pieces } from "./pieces.ts";
import type { CoreRegistry } from "./registry.ts";

const MIN = 60_000;
/** After it stopped: its last report, a hand-over or a card may still be on their way. */
export const SETTLE_MS = 30_000;
/** A stop is one after this long: what it waited for, a hand-over or the next words often come in between, and each look costs a reading. */
export const STOP_MS = 3 * MIN;
/** The clock's own look, whatever events came or didn't. */
export const EVERY_MS = 5 * MIN;
/** Told, and this long after nothing has begun: it was not heard. */
export const UNHEARD_MS = 10 * MIN;
/** Its own timer may hold it this long. */
export const WAIT_OK_MS = 30 * MIN;
/** Any wait, while something else on the list could be done: a wait holds what it is about, not the work. */
export const OTHER_OK_MS = 5 * MIN;
/** Starts in an hour, and altogether, while nothing gets closed. */
export const WAKES_HOUR = 4;
export const WAKES_ALL = 12;
/** Between two works started again: a home that comes back to many that stand gets them going one after the other. */
export const APART_MS = 2 * MIN;
/** Work that stood this long is started by nobody's clock: an update after a holiday wakes nothing. */
export const OLD_MS = 24 * 60 * MIN;
/** Asked because its session couldn't be reached: it is tried again this often while the question stands. */
export const AGAIN_MS = 60 * MIN;
/** Its starts used up, it must have stood this long before anybody is asked: news may start it any minute, and then there is nothing to ask. */
export const ASK_STOOD_MS = 60 * MIN;
/** At rest this long over words of theirs that can't be read: only they can say whether it goes on. */
export const UNREAD_MS = 60 * MIN;
/** At work all the time and nothing closed: said to it once each, then asked. */
export const ROUND_MS = 6 * 60 * MIN;
/** Somebody looks at a thing, and nothing at all came from that session for this long: it hangs, and is let go. */
export const LOOK_STILL_MS = 90 * MIN;
/** Asked this often to look at a thing as it is now: then its maker is told that nobody did. */
export const LOOKS_MOST = 2;
/** Its computer is away this long: the person hears it once. */
export const AWAY_MS = 2 * 60 * MIN;
const ALL = Number.MAX_SAFE_INTEGER;

const W = {
  zh: {
    head: "这件事还没做完：做完 {done}，还剩 {left}。",
    quote: "「」",
    sep: "、",
    last: "你报告说都做完了，可是清单上这些还开着：{names}。还没做的现在一样一样做完，全部做完了再报告 done。不用做的、本来就不归这件事的，在 done 报告里说一句就行；这件事只会这样问你一次。",
    rest: "用户看过清单，要你把剩下的做了：{names}。一样一样做完，全部做完了再报告 done；做不了的，在报告里说清为什么。",
    doing: "接着把「{name}」做完。",
    made: "「{name}」你说做完了，还没有别人看过。交给另一个 AI 检查，或者让用户看一眼；同时可以往下做。",
    open: "接下来做「{name}」。",
    failed: "「{name}」上次没做成（{why}）。换一种做法再试；要是缺什么、只有用户能给，就用 report_to_main 问一个能直接回答的问题。",
    blocked: "剩下的都在等别的先做完：{names}。看看是哪一样卡住了，先把它做成。",
    waits: "剩下的都在等「{name}」要的东西。只有用户能给的，用 report_to_main 问一个能直接回答的问题；会自己来的，设一个等它的 wait；都不是，就换一条不用等的路。",
    found: "现在的情况：{note}",
    whole: "整件事要做到：{goal}",
    counts: "做到这样才算完：{what}",
    next: "做完就在报告里点名说是哪一样、拿什么看得出来，然后接着做下一样，不用等人叫；换到别的一样时，先用 checkpoint 的 thing 说一声是哪一样。",
    round: "已经 {hours} 小时没有做完任何一样，现在是「{name}」。先别再打磨：直接把它做到算完；做不到就在报告里说清缺什么。",
    changed: "「{name}」检查过以后又改了。按现在的样子再让另一个 AI 检查一遍；同时可以往下做。",
    unread: "还没归到清单里的新消息，比清单优先：{text}",
    q: "「{title}」停住了：叫了它几次，也换过新的会话，都没有动。",
    qOther: "要不要换 {agent} 接着做？",
    qSelf: "看看它用的 AI 是不是还登录着、额度够不够；弄好了点「再试一次」。",
    qSkip: "也可以回一句先不做「{name}」，它就做别的。",
    qSkipLast: "不想等的话，回一句先不做「{name}」，这件事就算做完了。",
    qRound: "「{title}」一直在做，可是 {hours} 小时没有做完任何一样。让它换个做法接着做，还是先停下？",
    qAway: "「{title}」所在的电脑连不上，已经 {hours} 小时了。把那台电脑打开、连上网，它就自己接着做。",
    qUnread: "「{title}」停着。你后来说的话我这边一直没读成，不知道你想不想让它接着做：「{text}」",
    qWaits: "「{title}」剩下的都在等一样东西，它自己拿不到：「{name}」，{note}。东西有了，回一句或者点「接着做」。",
    at: "卡在「{name}」。",
    safe: "做完的 {done} 样都还在。",
    go: "接着做",
    goOther: "换 {agent} 接着做",
    goAgain: "再试一次",
    goAway: "等它回来",
    hold: "先停着",
    alone: "这是「{title}」里的一样：「{name}」。原来做这件事的会话现在做不了，所以由你来做这一样，只做这一样。做到这样才算完：{what}\n\n用户要它时说的原话和说好的每一条，会跟着送到你这里，以它们为准。{base}做完就报告 done，点名说「{name}」做完了、东西在哪里（分支或完整路径）、拿什么看得出来。",
    base: "你的分支是从这件事已经提交的东西（{branch}）开始的；改动提交在你自己的分支上。",
    meanwhile: "你停着的时候，「{name}」由另一个会话做了，在 {where}。它的报告：「{report}」接着做之前，先把它并进你这边。",
    over: "清单上的 {done} 样都做完了。",
    overAway: "清单上的 {done} 样都做完了。它所在的电脑现在连不上，做出来的东西在那台电脑上。",
    again: "用户看到这件事停住了，说接着做。",
    look: "「{name}」报告说做完了，还没有别人看过。请你按它现在的样子检查，不要只听做的人说：对照算完的标准（{what}）、上面用户要它时说的原话，还有说好的每一条。发现问题不要自己改。看完报告 done，点名说「{name}」是好的，还是哪里不对。",
  },
  en: {
    head: "This work isn't finished: {done} done, {left} left.",
    quote: "“”",
    sep: ", ",
    last: "You reported all of it done, but these are still open on the list: {names}. Do the ones that aren't done now, one after another, and report done when all of them are. If one needn't be done or isn't part of this, say so in that report; you are asked about this only once.",
    rest: "The user looked at the list and wants the rest done: {names}. Do them one after another, and report done when all of them are; for one that can't be done, say why in that report.",
    doing: "Carry on with “{name}” until it is done.",
    made: "You said “{name}” is done, and nobody else has looked at it. Have another agent check it, or show the user; you can go on with the next thing meanwhile.",
    open: "Next is “{name}”.",
    failed: "“{name}” didn't work last time ({why}). Try it another way; if something is missing that only the user can give, ask one question they can answer with report_to_main.",
    blocked: "Everything left waits for something else on the list: {names}. Find which one holds it up and get that done first.",
    waits: "Everything left waits for what “{name}” is missing. If only the user can give it, ask one question they can answer with report_to_main; if it comes by itself, set a wait for it; if neither, find a way that doesn't need it.",
    found: "Where it stands: {note}",
    whole: "What all of it is for: {goal}",
    counts: "It counts as done when: {what}",
    next: "When it is done, name it in your report with what shows it, and go on with the next one without waiting to be called; before you begin another one, say which with checkpoint, as `thing`.",
    round: "Nothing has been finished for {hours} hours; it is on “{name}” now. Stop polishing and get it to done, or say in your report what is missing.",
    changed: "“{name}” was changed after it was checked. Have another agent check it as it is now; you can go on with the next thing meanwhile.",
    unread: "Said since and not on the list yet; it goes before the list: {text}",
    q: "“{title}” has stopped: calling it a few times changed nothing, and neither did a new session.",
    qOther: "Let {agent} carry on with it?",
    qSelf: "See whether its AI is still signed in and has usage left, then choose “Try again”.",
    qSkip: "Or answer that “{name}” can wait, and it does the rest.",
    qSkipLast: "Or answer that “{name}” can wait, and the work is done without it.",
    qRound: "“{title}” is being worked on, but nothing was finished for {hours} hours. Let it go on another way, or stop here?",
    qAway: "The computer “{title}” runs on has been away for {hours} hours. Turn it on and connect it, and the work goes on by itself.",
    qUnread: "“{title}” is standing still. I couldn't read what you said last, so I can't tell whether you want it to go on: “{text}”",
    qWaits: "Everything left of “{title}” waits for something it can't get by itself: “{name}”, {note}. Once it is there, say so or choose “Go on”.",
    at: "It is held up at “{name}”.",
    safe: "What is done so far ({done}) is safe.",
    go: "Go on",
    goOther: "Go on with {agent}",
    goAgain: "Try again",
    goAway: "Wait for it",
    hold: "Leave it stopped",
    alone: "This is one thing of “{title}”: “{name}”. The session doing that work can't go on now, so you make this one, and only this one. It counts as done when: {what}\n\nWhat the person said when they asked for it, and every line that was agreed, comes to you with this: go by those. {base}When it is made, report done and name “{name}”: where it is (the branch or full path) and what shows it.",
    base: "Your branch starts from what that work has committed ({branch}); commit on your own. ",
    meanwhile: "While you were stopped, “{name}” was made by another session, at {where}. It reported: “{report}” Bring that into yours before you go on.",
    over: "All {done} things on the list are done.",
    overAway: "All {done} things on the list are done. The computer it ran on can't be reached now; what it made is there.",
    again: "The user saw that this work had stopped and says: go on.",
    look: "“{name}” was reported finished, and nobody else has looked at it. Check it as it is now, not by its maker's word: against what counts as done ({what}), what the person said when they asked for it, and every line that was agreed above. Change nothing in it yourself. Then report done and name “{name}”: that it is good, or what is wrong with it.",
  },
};

export interface PieceCheckDeps {
  log: LogStore;
  /** An until set on it: what all of it works toward. */
  goal?: (taskId: string) => string | undefined;
  tasks: Pick<CoreRegistry, "get" | "setState" | "pendingDecisions" | "asideOnly">;
  pieces: Pieces;
  runner: () => Pick<Runner, "send"> | undefined;
  decisions: Pick<Decisions, "isPending" | "resolution" | "close">;
  clock?: Clock;
  /** False: it says how the work stands and starts, asks and ends nothing (work-engine.md §6 takes its place). */
  acts?: boolean;
  /** With `acts` false: told what it would do at this moment, and nothing of it is done: how it is measured on what has been (scripts/pieces-replay.ts). */
  would?: (b: Bodies["piece_shadow"]) => void;
  /** With `would`: nothing can be read for now, so what it would do can't be told. */
  blind?: () => boolean;
  /** It goes through all lists piece by piece, and everything else in the home goes first. */
  giveWay?: GiveWay;
  lang: () => LangTag;
  waits: (taskId: string) => { id: string; kind: string; limit?: boolean; at?: string; until?: string; since?: string }[];
  /** The computer it runs on is there. */
  online: (taskId: string) => boolean;
  /** The person is in it, or was asked elsewhere (a pause, its chat thread): nobody pushes it on. */
  held: (taskId: string) => boolean;
  /** The person stopped that task: nobody gives it anything to look at. */
  stopped?: (taskId: string) => boolean;
  /** Everything on the list is done and it said so: the work is done, and a goal set on it with it. */
  finish: (taskId: string, say?: string) => void;
  /** Its next turn begins in a new session of the same agent, from the record. False: it can't. */
  renew: (taskId: string) => Promise<boolean>;
  /** Another agent that can take it over on its computer, by name. */
  other?: (taskId: string) => Promise<{ name: string; take(): Promise<boolean> } | undefined>;
  /** Opens one thing as a task of its own, by the person's settings for any new task. None: nobody else fits, or it can only be made where the work is. */
  start?: (taskId: string, p: Piece, brief: (branch?: string) => string) => Promise<string | undefined>;
  /** Where that task's work is, in a few words. */
  where?: (taskId: string) => string;
}

/** Why it is all right that nobody acts. "stopped" and "round" are not. */
export type PieceRest = "over" | "given" | "held" | "asked" | "working" | "waiting" | "limit" | "away" | "stopped" | "round";

export interface PieceCheck {
  /** How it stands now: the one line a page says. */
  state(taskId: string): { rest: PieceRest; piece?: Piece; until?: number };
  /** The check decides this task's next turn, and no other part of Ducter does. */
  drives(taskId: string): boolean;
  /** Something is left, or somebody spoke and it isn't known yet what that leaves. */
  unfinished(taskId: string): boolean;
  /** Its own timer came: how long to hold it, because the starts of this hour are used up. */
  spent(taskId: string): number | undefined;
  /** The person wants what its maker left undone: it starts again for exactly those, whatever was tried before. False: nothing of that kind is there. */
  rest(taskId: string): boolean;
  /** One look at all of it now. */
  sweep(): void;
  /** Told whenever how a work stands has changed, also when only time or a computer changed it. */
  onRest(fn: (taskId: string) => void): () => void;
  stop(): void;
}

export const atWork = (x: { attention: string; residency: Residency }) => x.attention === "queued" || (x.attention === "working" && x.residency !== "warm" && x.residency !== "parked");
const hours = (ms: number) => String(Math.max(1, Math.round(ms / (60 * MIN))));

export function createPieceCheck(o: PieceCheckDeps): PieceCheck {
  const { log, tasks, pieces, decisions } = o;
  const clock = o.clock ?? realClock;
  let stopped = false;
  const would = o.acts === false ? o.would : undefined;
  type Why = Bodies["piece_check"]["why"];
  type Unread = Awaited<ReturnType<Pieces["fresh"]>>;
  /** heard: a turn of it began after it was told. */
  type Act = { at: number; act: Bodies["piece_check"]["act"]; why: Why; moved: string; piece?: string; heard?: true; last?: true; /** look: who was asked. */ by?: string };
  const acts = new Map<string, Act[]>();
  /** Its one question, and what it was asked for. */
  const cards = new Map<string, { id: string; asked: Act }>();
  /** Its own timers that woke it. */
  const rang = new Map<string, number[]>();
  const awaySince = new Map<string, number>();
  const timers = new Map<string, { t: unknown; due: number }>();
  const looking = new Set<string>();
  /** The last time a turn of it began, and when its last one ended. */
  const began = new Map<string, number>();
  const wasAtWork = new Map<string, boolean>();
  const rested = new Map<string, number>();
  /** Its turns, begin and end: how long it was at it, for hours it waited for an answer or a file aren't hours without a result. */
  const turns = new Map<string, { from: number; to?: number }[]>();
  /** When its maker reported all of it done, with no turn begun since. */
  const claimed = new Map<string, number>();
  /** When its maker last reported all of it done, whatever turns came since. */
  const doneAt = new Map<string, number>();
  /** When anything last happened to it that isn't Ducter's own doing: a report, a change on its list, a wait that ended. */
  const happened = new Map<string, number>();
  /** When anything last came from a session: how it is known to move. Unknown after a start: from then on. */
  const sign = new Map<string, number>();
  const upSince = clock.now();
  /** Words were just said to it: they are on their way in, and open its turn themselves. */
  const spoke = new Map<string, number>();
  /** When a thing was last said to be made. */
  const madeAt = new Map<string, number>();
  /** When a thing was last opened by somebody other than its maker, or its maker went on with it. Ducter naming it is neither, nor is its maker saying that it is open. */
  const openAt = new Map<string, number>();

  /** The count starts over when a thing is made or finished that never was before, or the person says whether it goes on. */
  const movedOf = (taskId: string) => `${pieces.of(taskId).movedAt ?? ""}:${pieces.wants(taskId).seq}`;
  const movedAt = (taskId: string) => Math.max(Date.parse(pieces.of(taskId).movedAt ?? "") || 0, Date.parse(pieces.wants(taskId).at) || 0);
  /** How long it was at work since then. */
  const workedSince = (taskId: string, from: number) => (turns.get(taskId) ?? []).reduce((n, t) => n + Math.max(0, (t.to ?? clock.now()) - Math.max(t.from, from)), 0);
  /** What was done about it since then; begun again after a question, what was tried before says nothing any more. */
  const since = (taskId: string) => {
    const all = (acts.get(taskId) ?? []).filter((a) => a.moved === movedOf(taskId));
    const asked = all.findLastIndex((a) => a.act === "asked");
    const back = all.findIndex((a, i) => i > asked && a.act === "again");
    return asked >= 0 && back > 0 ? all.slice(back) : all;
  };
  /** Every turn Ducter or its own timer opened since then. One nobody heard cost nothing. */
  const starts = (taskId: string) => [...(acts.get(taskId) ?? []).filter((a) => a.heard && a.moved === movedOf(taskId)).map((a) => a.at), ...(rang.get(taskId) ?? []).filter((at) => at > movedAt(taskId))].sort((a, b) => a - b);
  /** When the next start is allowed; undefined: now. */
  const budget = (taskId: string): number | undefined => {
    const hour = starts(taskId).filter((at) => clock.now() - at < 60 * MIN);
    return hour.length >= WAKES_HOUR ? hour[hour.length - WAKES_HOUR]! + 60 * MIN - clock.now() : undefined;
  };
  const pending = (taskId: string) => ((c) => (c && decisions.isPending(c.id) ? c : undefined))(cards.get(taskId));

  const take = (e: LogEvent) => {
    if (e.kind === "piece_check") {
      const b = e.body as Bodies["piece_check"];
      const a: Act = { at: Date.parse(e.ts), act: b.act, why: b.why, moved: b.moved, ...(b.piece ? { piece: b.piece } : {}), ...(b.by ? { by: b.by } : {}), ...(b.last ? { last: true as const } : {}), ...(b.act === "opened" ? { heard: true as const } : {}) };
      acts.set(b.taskId, [...(acts.get(b.taskId) ?? []).slice(-60), a]);
      if (b.decisionId) cards.set(b.taskId, { id: b.decisionId, asked: a });
    } else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      if (atWork(b) && !wasAtWork.get(b.taskId)) {
        began.set(b.taskId, Date.parse(e.ts));
        claimed.delete(b.taskId);
        turns.set(b.taskId, [...(turns.get(b.taskId) ?? []).slice(-200), { from: Date.parse(e.ts) }]);
        const told = acts.get(b.taskId)?.findLast((a) => a.act === "told");
        if (told) told.heard = true;
      }
      if (!atWork(b) && wasAtWork.get(b.taskId) !== false) {
        rested.set(b.taskId, Date.parse(e.ts));
        const t = turns.get(b.taskId)?.at(-1);
        if (t) t.to ??= Date.parse(e.ts);
      }
      wasAtWork.set(b.taskId, atWork(b));
    } else if (e.kind === "report") {
      const b = e.body as Bodies["report"];
      happened.set(b.taskId, Date.parse(e.ts));
      if (b.state === "done") claimed.set(b.taskId, Date.parse(e.ts)), doneAt.set(b.taskId, Date.parse(e.ts));
      else claimed.delete(b.taskId);
    } else if (e.kind === "pieces") {
      const b = e.body as Bodies["pieces"];
      for (const c of b.changes) {
        const key = `${b.taskId}:${c.id}`;
        if (c.state === "made") madeAt.set(key, Date.parse(e.ts));
        if (b.by === "ducter" || (c.state && !["open", "doing", "failed"].includes(c.state))) continue;
        const others = b.by === "person" || e.origin === "user" || !!c.said?.length || (!!c.state && !!c.looked?.length);
        // Its maker's word is as old as the line that says it, not as its reading: a done report never opens anything.
        if (others || c.state === "doing") openAt.set(key, others ? Date.parse(e.ts) : Date.parse(c.heard ?? e.ts));
      }
      if (b.changes.length && b.by !== "ducter") happened.set(b.taskId, Date.parse(e.ts));
    } else if (e.kind === "waiter") {
      const b = e.body as Bodies["waiter"];
      if (b.state === "fired" && b.taskId) happened.set(b.taskId, Date.parse(e.ts));
      if (b.state === "fired" && b.taskId && b.wakes === "task" && !b.check && !b.event) rang.set(b.taskId, [...(rang.get(b.taskId) ?? []).slice(-20), Date.parse(e.ts)]);
    }
  };
  // Only what such work needs of the Log, at a start or when a list appears.
  const load = (taskId: string) => {
    for (const m of [acts, rang, wasAtWork, claimed, doneAt, happened, turns]) m.delete(taskId);
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["piece_check", "task_state", "pieces", "report"], limit: ALL })) take(e);
    for (const e of log.read({ kinds: ["waiter"], text: taskId, limit: 200 })) if ((e.body as Bodies["waiter"]).taskId === taskId) take(e);
  };

  const open = (taskId: string) => pieces.of(taskId).pieces.filter(isOpen);
  /** A helper's turn that moves. One that hangs holds nothing. */
  const moves = (id: string) => ((h) => !!h && atWork(h) && o.online(id) && clock.now() - Math.max(sign.get(id) ?? 0, upSince) < LOOK_STILL_MS)(tasks.get(id));
  /** Who can look at it: helps with this work, made none of it, and nobody stopped it or waits for an answer there. */
  const lookers = (taskId: string, p: Piece) => {
    const all = pieces.of(taskId).pieces;
    return pieces.helpers(taskId).filter((id) => !p.makers.includes(id) && !all.some((x) => x.makers.includes(id)) && o.online(id) && !o.stopped?.(id) && !["needs_you", "queued"].includes(tasks.get(id)?.attention ?? "needs_you"));
  };
  const looks = (taskId: string, p: Piece) => (acts.get(taskId) ?? []).filter((a) => a.act === "look" && a.piece === p.id && a.at >= (madeAt.get(`${taskId}:${p.id}`) ?? 0));
  /** Made, and somebody else looks at it or is about to: nothing its maker has to do. */
  const lookedAfter = (taskId: string, p: Piece) => p.state === "made" && lookers(taskId, p).length > 0 && ((l) => l.length < LOOKS_MOST || clock.now() - l.at(-1)!.at < UNHEARD_MS || lookers(taskId, p).some(moves))(looks(taskId, p));
  /** What its maker can go on with while somebody else looks at something. */
  const meanwhile = (taskId: string) => ((all) => all.some((p) => (p.state === "doing" && !elsewhere(taskId, p)) || p.state === "failed") || readyPieces(all).length > 0)(pieces.of(taskId).pieces);
  /** The task of its own that makes a thing: no other than the one it was opened for. */
  const opened = (taskId: string, p: Piece) => (acts.get(taskId) ?? []).findLast((a) => a.act === "opened" && a.piece === p.id)?.by;
  /** It is being made there now. */
  const elsewhere = (taskId: string, p: Piece) => p.state === "doing" && ((by) => !!by && pieces.of(taskId).on[by]?.id === p.id && moves(by))(opened(taskId, p));

  /** What is left waits for something from outside, by its maker's word, or for a thing that does: nothing here can be begun. */
  const allWait = (taskId: string) => ((all) => all.some((p) => p.waits && isOpen(p)) && !all.some((p) => !p.waits && (p.state === "doing" || p.state === "failed")) && !readyPieces(all).some((p) => !p.waits) && !all.some((p) => p.state === "made" && !lookedAfter(taskId, p)))(pieces.of(taskId).pieces);

  /** The one to name: what is under way, what can be started, what nobody has looked at, what failed. */
  const nextPiece = (taskId: string): Piece | undefined => {
    const all = pieces.of(taskId).pieces;
    const by = (s: Piece["state"]) => all.filter((p) => p.state === s);
    const list = [...by("doing").filter((p) => !elsewhere(taskId, p)).sort((a, b) => (b.heard ?? "").localeCompare(a.heard ?? "")), ...readyPieces(all), ...by("made").filter((p) => !lookedAfter(taskId, p)), ...by("failed").sort((a, b) => a.tries - b.tries)];
    // One that waits for something from outside comes after all that don't, and what nobody has to be started for after what somebody has.
    for (const last of [(p: Piece) => !!p.waits, (p: Piece) => doneAt.has(taskId) && !owes(taskId, p)]) list.sort((a, b) => Number(last(a)) - Number(last(b)));
    // Told once already and still there: another one that can go on comes first. What nothing could start comes last.
    const { told, stuck } = tried(taskId);
    // It waits for something: what it was on is what waits.
    const on = o.waits(taskId).length ? pieces.of(taskId).on[taskId]?.id : undefined;
    if (on && list.some((p) => p.id !== on && !stuck.has(p.id))) list.push(...list.splice(0).sort((a, b) => Number(a.id === on) - Number(b.id === on)));
    return list.find((p) => !told.has(p.id) && !stuck.has(p.id)) ?? list.find((p) => !stuck.has(p.id)) ?? list[0] ?? open(taskId)[0];
  };
  const tried = (taskId: string) => {
    const from = Date.parse(pieces.wants(taskId).at) || 0;
    const asked = pending(taskId)?.asked.at ?? Infinity;
    return {
      told: new Set(since(taskId).flatMap((a) => (a.act === "told" && (a.heard || a.at >= asked) ? (a.piece ?? []) : []))),
      stuck: new Set((acts.get(taskId) ?? []).flatMap((a) => (a.act === "stuck" && a.at > from ? (a.piece ?? []) : []))),
    };
  };

  /**
   * Whether anybody has to be started for a thing. Its maker reported all of it done: then only for what was opened by
   * somebody else since, what the maker itself went on with, or what no call has named yet. After a done report there is
   * one call that names all that is open; what stays open after it lies with the person, whatever the maker says of it
   * (done, optional, not mine). What was made once before that report is covered by it.
   */
  const owes = (taskId: string, p: Piece) => {
    if (!isOpen(p) || p.state === "made") return false;
    const done = doneAt.get(taskId);
    const key = `${taskId}:${p.id}`;
    const left = openAt.get(key) ?? 0;
    if (done === undefined || left > done) return true;
    if (p.state === "open" && madeAt.has(key)) return false;
    return !(acts.get(taskId) ?? []).some((a) => a.last && a.at >= left);
  };
  /** Reported done, and nobody has to be started for anything: it lies with the person. */
  const given = (taskId: string) => doneAt.has(taskId) && !open(taskId).some((p) => owes(taskId, p));
  /** It stood for so long that only somebody's word or something that comes starts it again: neither the clock nor a start of this home. */
  const old = (taskId: string) => clock.now() - Math.max(rested.get(taskId) ?? 0, spoke.get(taskId) ?? 0, happened.get(taskId) ?? 0, Date.parse(pieces.wants(taskId).at) || 0) >= OLD_MS;

  function stand(taskId: string): ReturnType<PieceCheck["state"]> {
    const c = tasks.get(taskId);
    if (!c || !pieces.isShown(taskId)) return { rest: "over" };
    const will = pieces.wants(taskId);
    if (!will.go) return { rest: "held", ...(will.until ? { until: Date.parse(will.until) } : {}) };
    if (o.held(taskId)) return { rest: "held" };
    const now = clock.now();
    // A look holds the thing it is at, never the rest of the work.
    const helper = pieces.helpers(taskId).some(moves) && !meanwhile(taskId);
    const busy = (atWork(c) || helper) && o.online(taskId);
    // A question stands on its own; while something is worked on, the work isn't at rest for it.
    if (!busy && (pending(taskId) || ((c.attention === "needs_you" || tasks.pendingDecisions(taskId).length) && !tasks.asideOnly(taskId)))) return { rest: "asked" };
    const waits = o.waits(taskId);
    const piece = nextPiece(taskId);
    const p = piece ? { piece } : {};
    // It said all of it is done, and nobody has to be started for anything: it lies with the person, looked at by somebody
    // else or not, its computer there or not. Eight of eight such stops were theirs when this was replayed on real work (one-work.md §21).
    if (!busy && !waits.length && given(taskId)) return { rest: "given", ...p };
    if (!busy && !waits.length && old(taskId)) return { rest: "held", ...p };
    if (!o.online(taskId)) return { rest: "away", ...p };
    if (busy) {
      const from = Math.max(movedAt(taskId), ...since(taskId).filter((a) => a.why === "round").map((a) => a.at));
      const worked = atWork(c) ? workedSince(taskId, from) : now - from; // somebody else is at it
      return { rest: worked >= ROUND_MS ? "round" : "working", ...p, until: now + ROUND_MS - worked };
    }
    if (waits.some((w) => w.limit && Date.parse(w.at ?? "") > now)) return { rest: "limit", ...p };
    // A wait is one when something ends it. While something else could be done it holds for a few minutes only, and
    // its own timer is none any more once its starts are used up.
    const all = pieces.of(taskId).pieces;
    // Its maker said which can't go on: then every other one can. Otherwise what it is on is taken for the one that waits.
    const other = readyPieces(all).some((x) => !x.waits) || all.filter((x) => !x.waits && (x.state === "doing" || x.state === "failed")).length > (all.some((x) => x.waits && isOpen(x)) ? 0 : 1);
    const none = allWait(taskId);
    const spent = starts(taskId).length >= WAKES_ALL;
    const ends = waits.flatMap((w) => {
      if (w.kind === "timer" && spent) return [];
      const end = Date.parse((w.kind === "timer" ? w.at : w.until) ?? "") || (w.kind === "timer" ? 0 : ALL);
      const from = Date.parse(w.since ?? "") || now;
      const most = none ? end : other ? from + OTHER_OK_MS : w.kind === "timer" ? from + WAIT_OK_MS : end;
      return Math.min(end, most) + MIN > now ? [Math.min(end, most) + MIN] : [];
    });
    if (ends.length) return { rest: "waiting", ...p, until: Math.min(...ends) };
    if (given(taskId)) return { rest: "given", ...p };
    if (old(taskId)) return { rest: "held", ...p };
    return { rest: "stopped", ...p };
  }
  const state = (taskId: string) => ((s) => (s.rest === "asked" || open(taskId).length ? s : { rest: "over" as const }))(stand(taskId));

  /** With giveWay: one work after another, for many come due in the same moment. */
  let turn: Promise<unknown> = Promise.resolve();
  const plan = (taskId: string, ms: number) => {
    const due = clock.now() + ms;
    const had = timers.get(taskId);
    if (stopped || (had && had.due <= due)) return;
    clock.clearTimeout(had?.t);
    const t = clock.setTimeout(() => {
      timers.delete(taskId);
      const failed = (err: unknown) => console.warn(`[pieces] ${taskId}: ${(err as Error).message}`);
      if (o.giveWay) turn = turn.then(o.giveWay).then(() => look(taskId)).catch(failed);
      else void look(taskId).catch(failed);
    }, ms);
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, { t, due });
  };

  const note = (b: Bodies["piece_check"]) => log.append({ stream: `task:${b.taskId}`, origin: "system", kind: "piece_check", body: b, ...((p) => (p ? { persona: p } : {}))(tasks.get(b.taskId)?.persona) } as never);

  const heard = new Set<(taskId: string) => void>();
  const was = new Map<string, string>();
  const tellRest = (taskId: string) => {
    const now = state(taskId).rest;
    if (was.get(taskId) !== now) was.set(taskId, now), heard.forEach((fn) => fn(taskId));
  };

  async function look(taskId: string): Promise<void> {
    if (stopped || looking.has(taskId)) return;
    looking.add(taskId);
    try {
      if (o.acts !== false || (would && !o.blind?.())) await act(taskId);
    } finally {
      looking.delete(taskId);
      if (!stopped) tellRest(taskId);
    }
  }
  /** Each once for one stop: until a turn begins, or something moves. A look: once for what was made. Known again after a restart from its own record. */
  const foretold = new Map<string, Set<string>>();
  function foretell(taskId: string, b: Omit<Bodies["piece_shadow"], "taskId" | "moved">): void {
    const moved = movedOf(taskId);
    const key = b.act === "look" ? `look:${b.piece}:${madeAt.get(`${taskId}:${b.piece}`)}` : `${b.act}:${b.why ?? b.rest}:${b.piece ?? ""}:${moved}:${began.get(taskId) ?? 0}`;
    const had = foretold.get(taskId) ?? new Set(log.read({ stream: `shadow:${taskId}`, kinds: ["piece_shadow"], limit: ALL }).flatMap((e) => (e.body as Bodies["piece_shadow"]).once ?? []));
    foretold.set(taskId, had);
    if (had.has(key)) return;
    had.add(key);
    would!({ taskId, ...b, moved, once: key });
  }
  async function act(taskId: string): Promise<void> {
    settle(taskId);
    const c = tasks.get(taskId);
    if (!c || !pieces.isShown(taskId)) return;
    // It was over, and somebody's words opened something on its list again.
    if (c.attention === "done" && !would && stand(taskId).rest !== "given") tasks.setState(taskId, "blocked", c.residency);
    // However it stands meanwhile: told to go on, they hear at once that its computer has long been gone.
    if (o.online(taskId)) awaySince.delete(taskId);
    else if (!awaySince.has(taskId)) awaySince.set(taskId, clock.now());
    let s = stand(taskId);
    if (s.rest !== "asked" && (await over(taskId))) return;
    // It isn't standing, it waits for this: when that ends, something happened to it.
    if (["asked", "waiting", "limit"].includes(s.rest)) happened.set(taskId, clock.now());
    if (would && s.rest !== "stopped" && s.rest !== "working" && s.rest !== "round") foretell(taskId, { act: "rest", rest: s.rest, ...(s.piece ? { piece: s.piece.id } : {}), ...(s.until && Number.isFinite(s.until) ? { until: new Date(s.until).toISOString() } : {}) });
    if (s.rest === "limit" || s.rest === "away") {
      if (await seat(taskId, s.rest === "away")) return plan(taskId, UNHEARD_MS);
      if (stopped) return;
    }
    if (s.rest === "away") return away(taskId);
    if (s.rest === "asked") return again(taskId);
    // It rests because of what they said, and they said something since that nobody could read: it may be "go on".
    const mute = s.rest === "held" && !pieces.wants(taskId).go;
    if (s.rest !== "held") await askLook(taskId);
    if (s.rest === "given") return give(taskId);
    if (mute && pieces.unread(taskId)) {
      // read below
    } else if (s.rest !== "stopped" && s.rest !== "round") return (s.rest === "waiting" || s.rest === "held") && s.until ? plan(taskId, Math.max(MIN, s.until - clock.now())) : undefined;
    const stood = clock.now() - Math.max(rested.get(taskId) ?? 0, spoke.get(taskId) ?? 0);
    // It says it is done: whether that is all of it is read at once, so that a finished work is seen to be one.
    const early = s.rest === "stopped" && stood < STOP_MS;
    if (early && !claimed.has(taskId)) return plan(taskId, STOP_MS - stood);
    // The record first: what it said when it stopped may close a thing, or name the next.
    const unread = await pieces.fresh(taskId);
    if (stopped) return;
    settle(taskId);
    s = stand(taskId);
    if (mute && s.rest === "held" && !unread.some((u) => u.theirs && u.seq > pieces.wants(taskId).seq)) return;
    if (s.rest === "given") return give(taskId);
    if (s.rest !== "stopped" && s.rest !== "round" && !(mute && s.rest === "held")) return;
    if (early) return plan(taskId, STOP_MS - stood);
    const why = s.rest === "round" ? "round" : "stopped";
    if (unread.length) {
      // Whether they want it to go on can't be told, or somebody's words aren't on the list: a while for the reading to work.
      const unsure = unread.some((u) => u.theirs && u.seq > pieces.wants(taskId).seq);
      if (why === "round") return;
      const still = clock.now() - Math.max(rested.get(taskId) ?? movedAt(taskId), Date.parse(unread[0]!.at));
      const most = unsure ? UNREAD_MS : WAIT_OK_MS;
      if (still < most) return plan(taskId, most - still);
      if (unsure) return ask(taskId, "unread", undefined, unread);
    } else if (!open(taskId).length) return finish(taskId);
    const p = unread.length || !open(taskId).length ? undefined : s.piece;
    // All that is left is being looked at, or about to be: its maker has nothing to do.
    if (why === "stopped" && !unread.length && p && (lookedAfter(taskId, p) || elsewhere(taskId, p))) return plan(taskId, UNHEARD_MS);
    const done = since(taskId);
    if (why === "round" ? done.filter((a) => a.why === "round").length >= 2 : starts(taskId).length >= WAKES_ALL) return why === "stopped" && stood < ASK_STOOD_MS ? plan(taskId, ASK_STOOD_MS - stood) : ask(taskId, "round", p);
    const last = done.findLast((a) => a.act === "told");
    // Told once that everything waits, and it neither asked nor set a wait: only the person can bring it.
    if (why === "stopped" && !unread.length && last?.heard && last.piece && allWait(taskId) && pieces.of(taskId).pieces.some((x) => x.id === last.piece && x.waits)) return ask(taskId, "waits", p);
    if (why === "stopped" && last && !last.heard) {
      // Told, and no turn has begun since: it wasn't heard. Twice, and a new session is told; that neither, and the person is.
      if (clock.now() - last.at < UNHEARD_MS) return plan(taskId, last.at + UNHEARD_MS - clock.now());
      if (!done.slice(done.lastIndexOf(last)).some((a) => a.act === "unheard")) note({ taskId, act: "unheard", why, moved: last.moved });
      const calls = done.slice(done.findLastIndex((a) => a.heard) + 1).filter((a) => a.act === "told").length;
      const id = p?.id;
      if (calls >= 2) {
        const from = Date.parse(pieces.wants(taskId).at) || 0;
        if (calls > 2 || acts.get(taskId)!.some((a) => a.act === "renewed" && a.piece === id && a.at > from) || !(await o.renew(taskId).catch(() => false))) {
          // Not on this thing. One other thing is tried before anybody is asked: while the rest goes on, there is nothing to ask.
          if (p && !tried(taskId).stuck.has(p.id) && (await seat(taskId, false, p))) return plan(taskId, UNHEARD_MS);
          if (id && !tried(taskId).stuck.has(id)) note({ taskId, act: "stuck", why, moved: movedOf(taskId), piece: id });
          const other = nextPiece(taskId);
          if (calls > 3 || !other || other.id === id || tried(taskId).stuck.has(other.id)) return ask(taskId, "stopped", p);
          return tell(taskId, why, other, { unread, still: rested.get(taskId) });
        }
        note({ taskId, act: "renewed", why, moved: movedOf(taskId), ...(p ? { piece: p.id, name: p.name } : {}) });
      }
    }
    const wait = budget(taskId);
    if (wait !== undefined) return plan(taskId, wait);
    const other = lastTold && lastTold.taskId !== taskId ? lastTold.at + APART_MS - clock.now() : 0;
    if (other > 0) return plan(taskId, other);
    await tell(taskId, why, p, { unread, ...(why === "stopped" ? { still: rested.get(taskId) } : {}) });
  }

  /** Its own question goes once what it asks about isn't so any more. */
  function settle(taskId: string) {
    const card = pending(taskId);
    if (!card || would) return;
    const { asked } = card;
    const c = tasks.get(taskId);
    const gone = !pieces.isShown(taskId) || asked.moved !== movedOf(taskId) || (asked.why === "away" && o.online(taskId)) || (asked.why === "unread" && !pieces.unread(taskId)) || (asked.why === "waits" && !allWait(taskId)) || ((asked.why === "stopped" || asked.why === "waits") && !!c && atWork(c) && (began.get(taskId) ?? 0) >= asked.at);
    if (gone) decisions.close(card.id);
  }

  /**
   * What was said to be made goes to somebody who made none of it, by name, one thing at a time: its maker isn't
   * woken to pass it on. Right after it was made the maker may still do that itself. A look that hangs is let go first.
   */
  async function askLook(taskId: string): Promise<void> {
    if (!would) for (const id of pieces.helpers(taskId)) if (atWork(tasks.get(id)!) && o.online(id) && !moves(id)) (await o.renew(id).catch(() => false)) && sign.set(id, clock.now());
    if (stopped || pieces.unread(taskId) || !pieces.wants(taskId).go) return;
    const c = tasks.get(taskId)!;
    const taken = new Set<string>();
    // Just asked, and its turn may not have begun yet: one thing at a time.
    const just = (id: string) => (acts.get(taskId) ?? []).some((x) => x.act === "look" && x.by === id && clock.now() - x.at < 2 * SETTLE_MS);
    for (const p of pieces.of(taskId).pieces) {
      if (p.state !== "made" || (atWork(c) && clock.now() - (madeAt.get(`${taskId}:${p.id}`) ?? 0) < UNHEARD_MS)) continue;
      const l = looks(taskId, p);
      if (l.length >= LOOKS_MOST || (l.length && clock.now() - l.at(-1)!.at < UNHEARD_MS)) continue;
      const by = lookers(taskId, p).find((id) => !atWork(tasks.get(id)!) && !taken.has(id) && !just(id));
      if (!by) continue;
      taken.add(by);
      if (would) {
        foretell(taskId, { act: "look", why: "stopped", piece: p.id, by });
        continue;
      }
      const w = words(W, langOfText(p.name));
      note({ taskId, act: "look", why: "stopped", moved: movedOf(taskId), piece: p.id, by });
      pieces.looksAt(taskId, p.id, by); // the text of the thing goes to it with this
      await o.runner()?.send(by, fill(w.look, { name: p.name, what: p.done || p.name }), "queue", "ducter", undefined, undefined, { cause: "handover" }).catch((err) => console.warn(`[pieces] could not ask ${by} to look: ${(err as Error).message}`));
    }
  }

  /** It ends as any task that reports done does; what is made and not ticked waits for whoever looks, and holds nothing. */
  const give = (taskId: string) => void (would || tasks.get(taskId)!.attention === "done" || pieces.unread(taskId) || tasks.setState(taskId, "done", tasks.get(taskId)!.residency));

  /** All of it is ticked, and nothing was said that isn't read: over, by that fact. Whoever is at work ends its turn first. */
  async function over(taskId: string): Promise<boolean> {
    const c = tasks.get(taskId)!;
    if (open(taskId).length || (atWork(c) && o.online(taskId)) || !pieces.wants(taskId).go || o.held(taskId) || c.attention === "needs_you") return false;
    if ((await pieces.fresh(taskId)).length || stopped || open(taskId).length || (atWork(tasks.get(taskId)!) && o.online(taskId))) return false;
    finish(taskId);
    return true;
  }

  /**
   * Its maker can't go on (its AI is out, its computer is away, no session opens): one thing nobody has begun is
   * opened as a task of its own, who and where as for any new task. What is under way there waits, as the person set
   * it for a limit. True: somebody is making a thing meanwhile. With its computer away only a thing that builds on
   * nothing made there can go. `given`: this one, whatever was tried on it.
   */
  async function seat(taskId: string, away: boolean, given?: Piece): Promise<boolean> {
    if (!o.start || !pieces.wants(taskId).go || o.held(taskId) || pieces.unread(taskId)) return false;
    const all = pieces.of(taskId).pieces;
    if (all.some((p) => elsewhere(taskId, p))) return true;
    // One that ended its turn and never said it was made is asked to go on, once.
    for (const p of all) {
      const by = p.state === "doing" ? opened(taskId, p) : undefined;
      const c = by && tasks.get(by);
      if (!by || !c || !o.online(by) || o.stopped?.(by) || !["blocked", "done"].includes(c.attention) || o.waits(by).length || would || (acts.get(taskId) ?? []).some((a) => a.act === "look" && a.piece === p.id && a.by === by)) continue;
      const w = words(W, langOfText(p.name));
      note({ taskId, act: "look", why: "stopped", moved: movedOf(taskId), piece: p.id, by });
      await o.runner()?.send(by, [fill(w.doing, { name: p.name }), ...(p.done ? [fill(w.counts, { what: p.done })] : [])].join("\n"), "queue", "ducter", undefined, undefined, { cause: "next" }).catch((err) => console.warn(`[pieces] ${by}: ${(err as Error).message}`));
      return true;
    }
    const p = given ?? readyPieces(all).find((x) => !x.makers.length && !opened(taskId, x) && (!away || !x.after.length));
    if (!p || opened(taskId, p) || budget(taskId) !== undefined) return false;
    if (would) return foretell(taskId, { act: "opened", why: "stopped", piece: p.id }), true;
    const w = words(W, langOfText(p.name));
    const by = await o.start(taskId, p, (branch) => fill(w.alone, { title: tasks.get(taskId)!.title, name: p.name, what: p.done || p.name, base: branch ? fill(w.base, { branch }) : "" })).catch((err) => void console.warn(`[pieces] could not open “${p.id}” of ${taskId}: ${(err as Error).message}`));
    if (!by) return false;
    note({ taskId, act: "opened", why: "stopped", moved: movedOf(taskId), piece: p.id, by });
    pieces.hands(taskId, p.id, by);
    return true;
  }

  /** Over. Its own done report has told everybody already; without one, Ducter says it. */
  function finish(taskId: string) {
    if (would) return foretell(taskId, { act: "over" });
    const last = lastReport(taskId);
    const of = pieces.of(taskId).pieces.filter((x) => x.state === "closed").length;
    const own = (last?.body as Bodies["report"] | undefined)?.state === "done" && last!.seq > pieces.tickedAt(taskId);
    o.finish(taskId, own ? undefined : fill(words(W, o.lang())[o.online(taskId) ? "over" : "overAway"], { done: String(of) }));
  }
  const lastReport = (taskId: string) => log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: ALL }).at(-1);

  function said(taskId: string, why: Why, p: Piece | undefined, unread: Unread, lead?: string, every?: "last" | "rest"): string {
    const all = pieces.of(taskId).pieces;
    const w = words(W, langOfText(all.map((x) => x.name).join(" ")));
    const done = all.filter((x) => x.state === "closed").length;
    const stuck = p?.state === "open" && !readyPieces(all).includes(p);
    const line = !p ? "" : why === "stopped" && allWait(taskId) ? fill(w.waits, { name: p.name }) : why === "round" ? fill(w.round, { hours: hours(workedSince(taskId, movedAt(taskId))), name: p.name }) : stuck ? fill(w.blocked, { names: open(taskId).map((x) => x.name).slice(0, 5).join(", ") }) : fill(p.state === "failed" ? w.failed : p.state === "made" ? (p.ticks ? w.changed : w.made) : p.state === "doing" ? w.doing : w.open, { name: p.name, why: p.note ?? "" }).replace(/ ?(\(\)|（）)/, "");
    const whole = ((g) => (g ? [fill(w.whole, { goal: g })] : []))(o.goal?.(taskId));
    const news = unread.length ? [fill(w.unread, { text: unread.map((u) => `“${u.text}”`).join("\n").slice(-6_000) })] : [];
    if (every) return [fill(w.head, { done: String(all.filter((x) => x.state === "closed" || x.state === "made").length), left: String(all.filter((x) => isOpen(x) && x.state !== "made").length) }), ...news, fill(w[every], { names: all.filter((x) => isOpen(x) && x.state !== "made").map((x) => `${w.quote[0]}${x.name}${w.quote[1]}`).join(w.sep) }), ...whole].join("\n");
    // What others made while it stood, since it was last told anything.
    const told = (acts.get(taskId) ?? []).filter((a) => a.act === "told" && a.heard).at(-1)?.at ?? 0;
    const mean = all.flatMap((x) => ((by) => (by && x.makers.includes(by) && ["made", "closed"].includes(x.state) && (madeAt.get(`${taskId}:${x.id}`) ?? 0) > told ? [fill(w.meanwhile, { name: x.name, where: o.where?.(by) ?? by, report: String((lastReport(by)?.body as Bodies["report"] | undefined)?.summary ?? "").slice(0, 600) })] : []))(opened(taskId, x)));
    return [...(lead ? [lead] : []), fill(w.head, { done: String(done), left: String(open(taskId).length) }), ...news, ...mean, line, ...(p?.note && p.state !== "failed" && !stuck ? [fill(w.found, { note: p.note })] : []), ...((g) => (g ? [fill(w.whole, { goal: g })] : []))(o.goal?.(taskId)), ...(p?.done && !stuck ? [fill(w.counts, { what: p.done })] : []), w.next].filter(Boolean).join("\n");
  }

  /** Its question stands because nothing starts: a start is tried every hour. Once one moves the question is gone, and the talk says how long it stood. */
  async function again(taskId: string): Promise<void> {
    const asked = pending(taskId)?.asked;
    if (asked?.why !== "stopped" || !o.online(taskId)) return;
    const due = Math.max(asked.at, acts.get(taskId)!.findLast((a) => a.act === "told")?.at ?? 0) + AGAIN_MS;
    if (clock.now() - asked.at >= OLD_MS) return;
    if (due > clock.now()) return plan(taskId, due - clock.now());
    const unread = await pieces.fresh(taskId);
    if (stopped || !pending(taskId) || stand(taskId).rest !== "asked" || unread.some((u) => u.theirs && u.seq > pieces.wants(taskId).seq)) return;
    await tell(taskId, "stopped", unread.length ? undefined : nextPiece(taskId), { unread, still: rested.get(taskId) });
  }

  let lastTold: { taskId: string; at: number } | undefined;
  /** Handed over and not yet seen to begin. */
  const handed = new Map<string, { at: number; p?: Piece; still?: number }>();
  async function tell(taskId: string, why: "stopped" | "round", p: Piece | undefined, x: { unread: Unread; still?: number | undefined; lead?: string; rest?: true }) {
    if (would) return foretell(taskId, { act: "told", why, ...(p ? { piece: p.id } : {}) });
    // The one call after its done report: it names all that is open, and nothing counts as begun by it.
    // The person's word for the rest names them all just so: said done again after it, what is still open lies with them once more.
    const last = !!x.rest || why === "stopped" && !!p && !x.unread.length && !x.lead && doneAt.has(taskId) && p.state !== "made" && !((openAt.get(`${taskId}:${p.id}`) ?? 0) > doneAt.get(taskId)!);
    const text = said(taskId, why, p, x.unread, x.lead, x.rest ? "rest" : last ? "last" : undefined);
    note({ taskId, act: "told", why, moved: movedOf(taskId), ...(p ? { piece: p.id } : {}), ...(last ? { last } : {}) });
    lastTold = { taskId, at: clock.now() };
    handed.set(taskId, { at: clock.now(), ...(p && !last ? { p } : {}), ...(x.still ? { still: x.still } : {}) });
    try {
      await o.runner()?.send(taskId, text, "queue", "ducter", undefined, undefined, { cause: "next" });
      moving(taskId);
    } catch (err) {
      handed.delete(taskId);
      console.warn(`[pieces] could not tell ${taskId}: ${(err as Error).message}`);
    }
    plan(taskId, pending(taskId) ? AGAIN_MS : UNHEARD_MS);
  }
  /** Only a turn that has begun is "going again", and on that thing: said then, never when it was asked to. And a
   *  question about it standing still has nothing left to ask. */
  function moving(taskId: string) {
    const h = handed.get(taskId);
    if (!h || (began.get(taskId) ?? 0) < h.at) return;
    handed.delete(taskId);
    if (h.p && !h.p.waits) pieces.begun(taskId, h.p.id); // told what one is missing, it hasn't begun that one
    const card = pending(taskId);
    if (card && card.asked.why === "stopped") decisions.close(card.id);
    if (h.still) note({ taskId, act: "again", why: "stopped", moved: movedOf(taskId), ...(h.p ? { name: h.p.name } : {}), still: h.at - h.still });
  }

  async function away(taskId: string) {
    const from = awaySince.get(taskId)!;
    if (clock.now() - from >= AWAY_MS && !(acts.get(taskId) ?? []).some((a) => a.act === "asked" && a.why === "away" && a.at >= from)) return ask(taskId, "away", undefined);
  }

  /** The one question: what is wrong, and what the person can really change about it. */
  async function ask(taskId: string, why: Why, p: Piece | undefined, unread: Unread = []) {
    if (would) return foretell(taskId, { act: "asked", why, ...(p ? { piece: p.id } : {}) });
    const other = why === "stopped" ? await o.other?.(taskId).catch(() => undefined) : undefined;
    const c = tasks.get(taskId);
    if (!c || stopped || pending(taskId) || (why !== "unread" && !pieces.wants(taskId).go)) return;
    const w = words(W, o.lang());
    const decisionId = `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const of = pieces.of(taskId);
    const done = of.pieces.filter((x) => x.state === "closed").length;
    // What it is held up at is what a line says it was on, or what no session began while it began others: never a guess of the list's order.
    const stuck = p && acts.get(taskId)?.findLast((a) => a.act === "stuck" && a.piece === p.id);
    const alone = stuck && acts.get(taskId)!.some((a) => a.act === "told" && a.heard && a.at > stuck.at);
    const on = alone ? p : of.pieces.find((x) => x.id === of.on[taskId]?.id && isOpen(x));
    const text = unread.filter((u) => u.theirs).map((u) => u.text).join("\n").slice(-400);
    const q = { stopped: w.q, round: w.qRound, away: w.qAway, unread: w.qUnread, waits: w.qWaits }[why];
    const ways = why !== "stopped" ? [] : [other ? fill(w.qOther, { agent: other.name }) : w.qSelf, ...(on && on.id === p?.id ? [fill(open(taskId).length > 1 ? w.qSkip : w.qSkipLast, { name: on.name })] : [])];
    const stands = [...(on && why !== "unread" && why !== "away" && why !== "waits" ? [fill(w.at, { name: on.name })] : []), ...(done ? [fill(w.safe, { done: String(done) })] : [])];
    const join = o.lang().startsWith("zh") ? "" : " ";
    note({ taskId, act: "asked", why, moved: movedOf(taskId), decisionId, ...(p ? { piece: p.id } : {}) });
    const body: Bodies["decision"] = {
      decisionId, taskId, reversible: true, direct: true, defaultOption: "hold", holdLabel: w.hold,
      goLabel: why === "away" ? w.goAway : why !== "stopped" ? w.go : other ? fill(w.goOther, { agent: other.name }) : w.goAgain,
      pieces: { taskId, ...(why === "stopped" ? { tries: "hour" as const } : why === "away" ? { tries: "back" as const } : {}) },
      question: [fill(q, { title: c.title, text, name: p?.name ?? "", note: p?.note ?? "", hours: hours(why === "away" ? clock.now() - awaySince.get(taskId)! : workedSince(taskId, movedAt(taskId))) }), ways.join(join), stands.join(join)].filter(Boolean).join("\n\n"),
    };
    log.append({ stream: "channel", origin: "system", kind: "decision", body, ...(c.persona ? { persona: c.persona } : {}) } as never);
    tasks.setState(taskId, "needs_you", c.residency);
    if (why === "stopped") plan(taskId, AGAIN_MS);
  }

  async function answered(taskId: string, go: boolean, e: LogEvent) {
    const c = tasks.get(taskId);
    const { asked } = cards.get(taskId)!;
    if (c?.attention === "needs_you" && !tasks.pendingDecisions(taskId).length) tasks.setState(taskId, "blocked", c.residency);
    const { by, option } = e.body as Bodies["decision_resolved"];
    if (by !== "user") return;
    // Words instead of a button are read as their words are, neither a yes nor a no.
    if (option !== "go" && option !== "hold") return plan(taskId, SETTLE_MS);
    looking.add(taskId); // finding who can take it takes a while, and a look meanwhile would start it too
    try {
      pieces.answer(taskId, { go, seq: e.seq, at: e.ts });
      if (!go || !pieces.isShown(taskId) || !o.online(taskId)) return;
      // Only work that couldn't be started changes hands, and its question said so.
      if (asked.why === "stopped") await o.other?.(taskId).then((x) => x?.take()).catch(() => false);
      const unread = await pieces.fresh(taskId);
      if (stopped || !pieces.wants(taskId).go || (asked.why === "round" && atWork(tasks.get(taskId)!))) return;
      await tell(taskId, "stopped", unread.length ? undefined : nextPiece(taskId), { unread, still: rested.get(taskId), lead: words(W, langOfText(pieces.of(taskId).pieces.map((x) => x.name).join(" "))).again });
    } finally {
      looking.delete(taskId);
    }
  }

  /** Their word, not the clock's: no pause between two works, no count of starts and no age holds it. */
  function rest(taskId: string): boolean {
    const c = tasks.get(taskId);
    if (!c || would || stand(taskId).rest !== "given" || !pieces.wantRest(taskId)) return false;
    if (c.attention === "done") tasks.setState(taskId, "blocked", c.residency);
    // Its computer away, the list says that, and it starts once that is back.
    if (o.online(taskId)) void tell(taskId, "stopped", nextPiece(taskId), { unread: [], rest: true });
    return true;
  }

  const sweep = () => eachOf(pieces.shown(), (id) => (tellRest(id), plan(id, SETTLE_MS)), o.giveWay);
  const tick = () => {
    if (stopped) return;
    sweep();
    beat = clock.setTimeout(tick, EVERY_MS);
    (beat as { unref?: () => void } | undefined)?.unref?.();
  };
  let beat: unknown;

  const unsubscribe = log.subscribe((e) => {
    if (e.kind === "decision_resolved") {
      const b = e.body as Bodies["decision_resolved"];
      const id = [...cards].find(([, c]) => c.id === b.decisionId)?.[0];
      if (id) void answered(id, b.option === "go", e);
      return;
    }
    const taskId = (e.body as { taskId?: string } | undefined)?.taskId;
    if (!taskId) return;
    if (e.origin === "task" || e.kind === "task_event" || e.kind === "task_state") sign.set(taskId, clock.now());
    if (e.kind === "task_event" && (e.body as Bodies["task_event"]).role === "user") spoke.set(taskId, clock.now());
    if (e.kind === "pieces" && (e.body as Bodies["pieces"]).list === "shown") load(taskId);
    if (e.kind === "pieces") settle(taskId);
    const whole = pieces.isShown(taskId) ? taskId : pieces.under(taskId)?.taskId;
    if (!whole) return;
    if (whole === taskId) take(e);
    if (whole === taskId) moving(taskId);
    // Whatever ends a turn, a wait, a card or a thing on the list may have been the last one moving.
    if (["task_state", "waiter", "pieces", "report"].includes(e.kind)) plan(whole, SETTLE_MS);
  });
  eachOf(pieces.shown(), load, o.giveWay, tick);

  const drives = (taskId: string) => o.acts !== false && pieces.isShown(taskId);
  return {
    state,
    drives,
    unfinished: (taskId) => drives(taskId) && ((open(taskId).length > 0 && stand(taskId).rest !== "given") || pieces.unread(taskId)),
    spent(taskId) {
      // One thing opened as a task of its own rests with the work: they stopped all of it, or let that thing go.
      const [whole, one] = [...acts].flatMap(([id, l]) => l.flatMap((x) => (x.act === "opened" && x.by === taskId ? [[id, x.piece] as const] : []))).at(-1) ?? [];
      if (whole && drives(whole) && (!pieces.wants(whole).go || pieces.unread(whole, true) || !pieces.of(whole).pieces.some((x) => x.id === one && isOpen(x)))) return WAIT_OK_MS;
      if (!drives(taskId)) return undefined;
      // They said something it isn't known yet whether that was "stop": neither its timer nor a limit's reset goes ahead of that.
      if (pieces.unread(taskId, true)) return OTHER_OK_MS;
      const will = pieces.wants(taskId);
      if (!will.go || starts(taskId).length >= WAKES_ALL) return will.go || !will.until ? WAIT_OK_MS : Math.max(MIN, Math.min(WAIT_OK_MS, Date.parse(will.until) - clock.now()));
      return budget(taskId);
    },
    rest,
    sweep,
    onRest: (fn) => (heard.add(fn), () => heard.delete(fn)),
    stop() {
      stopped = true;
      unsubscribe();
      clock.clearTimeout(beat);
      for (const { t } of timers.values()) clock.clearTimeout(t);
    },
  };
}
