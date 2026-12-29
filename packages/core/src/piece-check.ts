// Work with a list (pieces.ts) never rests without a next step and somebody who takes it (design/one-work.md §14).
//
// The check is code in the home's core, no session: it lives as long as Ducter does, the system starts that
// again when it dies, and its first act then is to look over all such work. It reads the record and what is
// really there, and must find one of three: somebody at work on it; a wait for something that comes, and when;
// one question in front of the person. None of them is a stop, and it acts: it hands over the next thing by
// name, and when it was told and nothing came of it, the person is asked once, with an answer they can give.
//
// It is the only one that starts such work again. A stop's reading (next-step.ts), a goal's next try
// (until.ts) and the task's own timers (quiet-wait.ts) stand back, and what they would have cost is one budget:
// WAKES_HOUR starts an hour, WAKES_ALL until something is closed.
import { fill, isOpen, readyPieces, words, type Attention, type Bodies, type LangTag, type LogEvent, type Piece, type Residency } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Decisions } from "./decisions.ts";
import { langOfText } from "./lang.ts";
import type { Pieces } from "./pieces.ts";
import type { CoreRegistry } from "./registry.ts";

const MIN = 60_000;
/** After it stopped: its last report, a hand-over or a card may still be on their way. */
export const SETTLE_MS = 30_000;
/** The clock's own look, whatever events came or didn't. */
export const EVERY_MS = 5 * MIN;
/** Told, and this long after nothing has begun: it was not heard. */
export const UNHEARD_MS = 10 * MIN;
/** Its own timer may hold it this long, and any wait, while something else could be done. */
export const WAIT_OK_MS = 30 * MIN;
/** Starts in an hour, and altogether, while nothing gets closed. */
export const WAKES_HOUR = 4;
export const WAKES_ALL = 12;
/** Asked because its session couldn't be reached: it is tried again this often while the question stands, this many times. */
export const AGAIN_MS = 60 * MIN;
export const AGAIN_ALL = 24;
/** At work all the time and nothing closed: said to it once each, then asked. */
export const ROUND_MS = 6 * 60 * MIN;
/** Its computer is away this long: the person hears it once. */
export const AWAY_MS = 2 * 60 * MIN;
const ALL = Number.MAX_SAFE_INTEGER;
/** What the person or the list's own end does (registry.ts holds every other end off). A failure is a stop like any other. */
const ENDED = new Set<Attention>(["done", "dropped", "superseded"]);

const W = {
  zh: {
    head: "这件事还没做完：做完 {done}，还剩 {left}。",
    doing: "接着把「{name}」做完。",
    made: "「{name}」你说做完了，还没有别人看过。交给另一个 AI 检查，或者让用户看一眼；同时可以往下做。",
    open: "接下来做「{name}」。",
    failed: "「{name}」上次没做成（{why}）。换一种做法再试；要是缺什么、只有用户能给，就用 report_to_main 问一个能直接回答的问题。",
    blocked: "剩下的都在等别的先做完：{names}。看看是哪一样卡住了，先把它做成。",
    found: "现在的情况：{note}",
    whole: "整件事要做到：{goal}",
    counts: "做到这样才算完：{what}",
    next: "做完就在报告里点名说是哪一样、拿什么看得出来，然后接着做下一样，不用等人叫。",
    round: "已经 {hours} 小时没有做完任何一样，现在是「{name}」。先别再打磨：直接把它做到算完；做不到就在报告里说清缺什么。",
    q: "「{title}」停住了，叫了它几次都没有动。让它重新开始接着做吗？",
    qRound: "「{title}」一直在做，可是 {hours} 小时没有做完任何一样。让它换个做法接着做吗？",
    qAway: "「{title}」所在的电脑连不上，已经 {hours} 小时了。它回来以后接着做，好吗？",
    at: "卡在「{name}」。做完的 {done} 样都还在。",
    go: "接着做",
    hold: "先停着",
    last: "清单上的都做完了。还有收尾的就做掉，然后报告整件事做完了：做出了什么，用户在哪里能看到。",
    again: "用户看到这件事停住了，说接着做。",
  },
  en: {
    head: "This work isn't finished: {done} done, {left} left.",
    doing: "Carry on with “{name}” until it is done.",
    made: "You said “{name}” is done, and nobody else has looked at it. Have another agent check it, or show the user; you can go on with the next thing meanwhile.",
    open: "Next is “{name}”.",
    failed: "“{name}” didn't work last time ({why}). Try it another way; if something is missing that only the user can give, ask one question they can answer with report_to_main.",
    blocked: "Everything left waits for something else on the list: {names}. Find which one holds it up and get that done first.",
    found: "Where it stands: {note}",
    whole: "What all of it is for: {goal}",
    counts: "It counts as done when: {what}",
    next: "When it is done, name it in your report with what shows it, and go on with the next one without waiting to be called.",
    round: "Nothing has been finished for {hours} hours; it is on “{name}” now. Stop polishing and get it to done, or say in your report what is missing.",
    q: "“{title}” has stopped, and calling it a few times changed nothing. Start it again from where it is?",
    qRound: "“{title}” is being worked on, but nothing was finished for {hours} hours. Let it go on another way?",
    qAway: "The computer “{title}” runs on has been away for {hours} hours. Go on when it is back?",
    at: "It is held up at “{name}”. The {done} things done so far are safe.",
    go: "Go on",
    hold: "Leave it stopped",
    last: "Everything on the list is done. Finish what is left around it, then report the whole work done: what came out of it and where the user can see it.",
    again: "The user saw that this work had stopped and says: go on.",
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
  lang: () => LangTag;
  waits: (taskId: string) => { id: string; kind: string; limit?: boolean; at?: string; until?: string; since?: string }[];
  /** The computer it runs on is there. */
  online: (taskId: string) => boolean;
  /** The person stopped it, is in it, or was asked elsewhere (a pause, its chat thread): nobody pushes it on. */
  held: (taskId: string) => boolean;
  /** Everything on the list is done and it said so: the work is done, and a goal set on it with it. */
  finish: (taskId: string) => void;
  /** Hands it to a session that begins from the record: another agent, else this one anew. False: none can. */
  anew: (taskId: string) => Promise<boolean>;
}

/** Why it is all right that nobody acts. "stopped" and "round" are not. */
export type PieceRest = "over" | "held" | "asked" | "working" | "waiting" | "limit" | "away" | "stopped" | "round";

export interface PieceCheck {
  /** How it stands now: the one line a page says. */
  state(taskId: string): { rest: PieceRest; piece?: Piece; until?: number };
  /** The check decides this task's next turn, and no other part of Ducter does. */
  drives(taskId: string): boolean;
  /** Its own timer came: how long to hold it, because the starts of this hour are used up. */
  spent(taskId: string): number | undefined;
  /** One look at all of it now. */
  sweep(): void;
  stop(): void;
}

export const atWork = (x: { attention: string; residency: Residency }) => x.attention === "queued" || (x.attention === "working" && x.residency !== "warm" && x.residency !== "parked");
const hours = (ms: number) => String(Math.max(1, Math.round(ms / (60 * MIN))));

export function createPieceCheck(o: PieceCheckDeps): PieceCheck {
  const { log, tasks, pieces, decisions } = o;
  const clock = o.clock ?? realClock;
  let stopped = false;
  type Act = { at: number; act: Bodies["piece_check"]["act"]; why: Bodies["piece_check"]["why"]; moved: string; piece?: string };
  /** What was done about it since something last moved. */
  const acts = new Map<string, Act[]>();
  const cards = new Map<string, string>();
  /** Its own timers that woke it. */
  const rang = new Map<string, number[]>();
  const awaySince = new Map<string, number>();
  const timers = new Map<string, unknown>();
  const looking = new Set<string>();
  /** The last time a turn of it began. */
  const began = new Map<string, number>();
  const wasAtWork = new Map<string, boolean>();
  /** When its last turn ended. */
  const rested = new Map<string, number>();

  /** Something was closed, a thing was added or fell away, or the person spoke: the count starts over. */
  const word = new Map<string, number>();
  const movedOf = (taskId: string) => `${pieces.of(taskId).pieces.map((p) => (p.state === "closed" ? "c" : p.state === "gone" ? "g" : "-")).join("")}:${word.get(taskId) ?? 0}`;
  const since = (taskId: string) => {
    const all = acts.get(taskId) ?? [];
    // It began again after the question: what was tried before that says nothing about it now.
    const back = all.findIndex((a, i) => a.act === "again" && i > all.findLastIndex((x) => x.act === "asked"));
    return ((m) => (back > 0 && all.slice(0, back).some((a) => a.act === "asked") ? all.slice(back) : all).filter((a) => a.moved === m))(movedOf(taskId));
  };
  const movedAt = (taskId: string) => Math.max(Date.parse(pieces.of(taskId).movedAt ?? "") || 0, word.get(taskId) ?? 0);

  const take = (e: LogEvent) => {
    if (e.kind === "piece_check") {
      const b = e.body as Bodies["piece_check"];
      acts.set(b.taskId, [...(acts.get(b.taskId) ?? []).slice(-40), { at: Date.parse(e.ts), act: b.act, why: b.why, moved: b.moved, ...(b.piece ? { piece: b.piece } : {}) }]);
      if (b.decisionId) cards.set(b.taskId, b.decisionId);
    } else if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      if (b.role === "user" && (b.from ?? "user") === "user") word.set(b.taskId, Date.parse(e.ts));
    } else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      if (atWork(b)) wasAtWork.get(b.taskId) || began.set(b.taskId, Date.parse(e.ts));
      if (!atWork(b) && wasAtWork.get(b.taskId) !== false) rested.set(b.taskId, Date.parse(e.ts));
      wasAtWork.set(b.taskId, atWork(b));
    } else if (e.kind === "waiter") {
      const b = e.body as Bodies["waiter"];
      if (b.state === "fired" && b.taskId && b.wakes === "task" && !b.limit && !b.check && !b.event) rang.set(b.taskId, [...(rang.get(b.taskId) ?? []).slice(-20), Date.parse(e.ts)]);
    }
  };
  // Only what such work needs of the Log, at a start or when a list appears.
  const load = (taskId: string) => {
    for (const m of [acts, rang]) m.delete(taskId);
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["piece_check", "task_state"], limit: ALL })) take(e);
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', limit: 200 })) take(e);
    for (const e of log.read({ kinds: ["waiter"], text: taskId, limit: 200 })) if ((e.body as Bodies["waiter"]).taskId === taskId) take(e);
  };

  const open = (taskId: string) => pieces.of(taskId).pieces.filter(isOpen);
  /** The one to name: what is under way, what can be started, what nobody has looked at, what failed. */
  const nextPiece = (taskId: string): Piece | undefined => {
    const all = pieces.of(taskId).pieces;
    const by = (s: Piece["state"]) => all.filter((p) => p.state === s);
    const told = new Set(since(taskId).filter((a) => a.act === "told").map((a) => a.piece));
    const list = [...by("doing").sort((a, b) => (b.heard ?? "").localeCompare(a.heard ?? "")), ...readyPieces(all), ...by("made"), ...by("failed").sort((a, b) => a.tries - b.tries)];
    // Told once already and still there: another one that can go on comes first.
    return list.find((p) => !told.has(p.id)) ?? list[0] ?? open(taskId)[0];
  };

  function state(taskId: string): ReturnType<PieceCheck["state"]> {
    const c = tasks.get(taskId);
    if (!c || ENDED.has(c.attention) || !pieces.isShown(taskId) || !open(taskId).length) return { rest: "over" };
    if (o.held(taskId)) return { rest: "held" };
    const now = clock.now();
    const card = cards.get(taskId);
    const helper = pieces.helpers(taskId).some((id) => ((h) => !!h && atWork(h) && o.online(id))(tasks.get(id)));
    // A question stands on its own; while something is worked on, the work isn't at rest for it.
    if (!((atWork(c) || helper) && o.online(taskId)) && ((card && (decisions.isPending(card) || leftStopped(taskId, card))) || ((c.attention === "needs_you" || tasks.pendingDecisions(taskId).length) && !tasks.asideOnly(taskId)))) return { rest: "asked" };
    const waits = o.waits(taskId);
    const piece = nextPiece(taskId);
    const p = piece ? { piece } : {};
    if (!o.online(taskId)) return { rest: "away", ...p };
    if (atWork(c) || helper) {
      const from = Math.max(movedAt(taskId), ...since(taskId).filter((a) => a.why === "round").map((a) => a.at));
      return { rest: now - from >= ROUND_MS ? "round" : "working", ...p, until: from + ROUND_MS };
    }
    if (waits.some((w) => w.limit)) return { rest: "limit", ...p };
    // A wait is one when something ends it. While something else could be done it holds for half an hour only.
    const other = readyPieces(pieces.of(taskId).pieces).length > 0;
    const ends = waits.flatMap((w) => {
      const end = Date.parse((w.kind === "timer" ? w.at : w.until) ?? "") || (w.kind === "timer" ? 0 : ALL);
      const from = Date.parse(w.since ?? "") || now;
      const most = w.kind === "timer" || other ? from + WAIT_OK_MS : end;
      return Math.min(end, most) + MIN > now ? [Math.min(end, most) + MIN] : [];
    });
    if (ends.length) return { rest: "waiting", ...p, until: Math.min(...ends) };
    return { rest: "stopped", ...p };
  }
  /** The person said leave it stopped, and nothing since. */
  const leftStopped = (taskId: string, id: string) => ((r) => r?.option === "hold" && r.by === "user" && (word.get(taskId) ?? 0) <= (acts.get(taskId)?.findLast((a) => a.act === "asked")?.at ?? 0))(decisions.resolution(id));

  const plan = (taskId: string, ms: number) => {
    if (stopped || timers.has(taskId)) return;
    const t = clock.setTimeout(() => {
      timers.delete(taskId);
      void look(taskId).catch((err) => console.warn(`[pieces] ${taskId}: ${(err as Error).message}`));
    }, ms);
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, t);
  };
  /** When the next start is allowed; undefined: now. */
  const budget = (taskId: string): number | undefined => {
    const now = clock.now();
    const starts = [...(acts.get(taskId) ?? []).filter((a) => a.act === "told" && a.moved === movedOf(taskId)).map((a) => a.at), ...(rang.get(taskId) ?? []).filter((at) => at > movedAt(taskId))].filter((at) => now - at < 60 * MIN).sort((a, b) => a - b);
    return starts.length >= WAKES_HOUR ? starts[starts.length - WAKES_HOUR]! + 60 * MIN - now : undefined;
  };

  const note = (b: Bodies["piece_check"]) => log.append({ stream: `task:${b.taskId}`, origin: "system", kind: "piece_check", body: b, ...((p) => (p ? { persona: p } : {}))(tasks.get(b.taskId)?.persona) } as never);

  async function look(taskId: string): Promise<void> {
    if (stopped || looking.has(taskId)) return;
    looking.add(taskId);
    try {
      let s = state(taskId);
      if (s.rest === "away") return away(taskId);
      if (s.rest === "asked") return again(taskId);
      begunSince(taskId);
      awaySince.delete(taskId);
      if (s.rest === "over") return finish(taskId);
      const helped = s.rest === "working" && !atWork(tasks.get(taskId)!);
      if (helped) {
        // Only another task works, on looking at it: what it said since is read now, not when its look ends.
        if (!news.has(taskId) && !found(taskId)) return;
        const due = (newsAt.get(taskId) ?? -EVERY_MS) + EVERY_MS - clock.now();
        if (news.has(taskId) && due > 0) return plan(taskId, due);
        if (news.delete(taskId)) newsAt.set(taskId, clock.now());
      } else if (s.rest !== "stopped" && s.rest !== "round") return;
      // The record first: what it said when it stopped may close a thing, or name the next.
      await pieces.fresh(taskId);
      if (stopped) return;
      s = state(taskId);
      if (helped && s.rest === "working") s = { ...s, ...((p) => (p ? { rest: "stopped" as const, piece: p } : {}))(found(taskId)) };
      if (s.rest !== "stopped" && s.rest !== "round") return;
      const done = since(taskId);
      const last = done.findLast((a) => a.act === "told");
      const why = s.rest;
      // Told, and no turn has begun since: it wasn't heard. Twice, and the words don't reach it.
      const unheard = why === "stopped" && last && (began.get(taskId) ?? 0) < last.at;
      if (unheard && clock.now() - last.at < UNHEARD_MS) return plan(taskId, last.at + UNHEARD_MS - clock.now());
      if (unheard && !done.slice(done.lastIndexOf(last)).some((a) => a.act === "unheard")) {
        note({ taskId, act: "unheard", why, moved: last.moved });
        if (done.filter((a) => a.act === "unheard").length >= 1) return ask(taskId, why, s.piece);
      }
      if (why === "round" ? done.filter((a) => a.why === "round").length >= 2 : done.filter((a) => a.act === "told").length >= WAKES_ALL) return ask(taskId, why, s.piece);
      const wait = budget(taskId);
      if (wait !== undefined) return plan(taskId, wait);
      const text = said(taskId, why, s.piece);
      const still = rested.get(taskId);
      note({ taskId, act: "told", why, moved: movedOf(taskId), ...(s.piece ? { piece: s.piece.id } : {}) });
      try {
        await send(taskId, text, s.piece, why === "stopped" && !helped ? still : undefined);
      } catch (err) {
        console.warn(`[pieces] could not tell ${taskId}: ${(err as Error).message}`);
      }
      plan(taskId, UNHEARD_MS);
    } finally {
      looking.delete(taskId);
    }
  }

  /** What somebody's look found since its maker stopped: ready again, whatever else is still being looked at. */
  const found = (taskId: string): Piece | undefined => {
    const c = tasks.get(taskId);
    if (!c || atWork(c) || c.attention === "needs_you" || (tasks.pendingDecisions(taskId).length && !tasks.asideOnly(taskId)) || o.waits(taskId).some((w) => w.limit)) return undefined;
    const from = rested.get(taskId) ?? 0;
    return pieces.of(taskId).pieces.find((p) => (p.state === "doing" || p.state === "failed") && p.looked.length && Date.parse(p.heard ?? "") > from);
  };
  const news = new Set<string>();
  const newsAt = new Map<string, number>();

  /** Nothing is left on the list: the work ends here and nowhere else, once it said itself that it is done. */
  async function finish(taskId: string): Promise<void> {
    const c = tasks.get(taskId);
    if (!c || ENDED.has(c.attention) || atWork(c) || !pieces.isShown(taskId) || !pieces.of(taskId).pieces.length || o.held(taskId) || !o.online(taskId) || tasks.pendingDecisions(taskId).length || o.waits(taskId).length) return;
    const last = log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: ALL }).at(-1);
    if ((last?.body as Bodies["report"] | undefined)?.state === "done") return o.finish(taskId);
    if (since(taskId).some((a) => a.act === "told")) return; // told once
    note({ taskId, act: "told", why: "stopped", moved: movedOf(taskId) });
    await send(taskId, words(W, langOfText(pieces.of(taskId).pieces.map((x) => x.name).join(" "))).last).catch((err) => console.warn(`[pieces] could not tell ${taskId}: ${(err as Error).message}`));
  }

  function said(taskId: string, why: "stopped" | "round", p: Piece | undefined, lead?: string): string {
    const all = pieces.of(taskId).pieces;
    const w = words(W, langOfText(all.map((x) => x.name).join(" ")));
    const done = all.filter((x) => x.state === "closed").length;
    const stuck = p?.state === "open" && !readyPieces(all).includes(p);
    const line = !p ? "" : why === "round" ? fill(w.round, { hours: hours(clock.now() - movedAt(taskId)), name: p.name }) : stuck ? fill(w.blocked, { names: open(taskId).map((x) => x.name).slice(0, 5).join(", ") }) : fill(p.state === "failed" ? w.failed : p.state === "made" ? w.made : p.state === "doing" ? w.doing : w.open, { name: p.name, why: p.note ?? "?" });
    return [...(lead ? [lead] : []), fill(w.head, { done: String(done), left: String(open(taskId).length) }), line, ...(p?.note && p.state !== "failed" && !stuck ? [fill(w.found, { note: p.note })] : []), ...((g) => (g ? [fill(w.whole, { goal: g })] : []))(o.goal?.(taskId)), ...(p?.done && !stuck ? [fill(w.counts, { what: p.done })] : []), w.next].filter(Boolean).join("\n");
  }

  /** Nobody answers, at night say, and what kept it from starting may be over: it is tried again by itself. Once it
   *  moves the question is gone (moving), and the talk says how long it stood. Never after "leave it". */
  async function again(taskId: string): Promise<void> {
    const card = cards.get(taskId);
    const all = acts.get(taskId) ?? [];
    const at = all.findLastIndex((a) => a.act === "asked");
    if (!card || !decisions.isPending(card) || all[at]?.why !== "stopped" || all[at - 1]?.act !== "unheard" || !o.online(taskId)) return;
    const since = all.slice(at + 1).filter((a) => a.act === "told");
    const due = (since.at(-1) ?? all[at]!).at + AGAIN_MS - clock.now();
    if (since.length >= AGAIN_ALL) return;
    if (due > 0) return plan(taskId, due);
    const p = nextPiece(taskId);
    const still = rested.get(taskId);
    note({ taskId, act: "told", why: "stopped", moved: movedOf(taskId), ...(p ? { piece: p.id } : {}) });
    try {
      await send(taskId, said(taskId, "stopped", p), p, still);
    } catch (err) {
      console.warn(`[pieces] could not start ${taskId} again: ${(err as Error).message}`);
    }
    plan(taskId, AGAIN_MS);
  }
  /** Its own card says it stands still, and it doesn't: begun while this home was down, or started by something else. */
  function begunSince(taskId: string) {
    const card = cards.get(taskId);
    const asked = acts.get(taskId)?.findLast((a) => a.act === "asked");
    const c = tasks.get(taskId);
    if (card && asked?.why === "stopped" && c && atWork(c) && (began.get(taskId) ?? 0) > asked.at && decisions.isPending(card)) decisions.close(card);
  }
  /** Handed over and not yet seen to begin. */
  const handed = new Map<string, { at: number; name?: string; still?: number }>();
  async function send(taskId: string, text: string, p?: Piece, still?: number) {
    handed.set(taskId, { at: clock.now(), ...(p ? { name: p.name } : {}), ...(still ? { still } : {}) });
    try {
      await o.runner()?.send(taskId, text, "queue", "ducter");
    } catch (err) {
      handed.delete(taskId);
      throw err;
    }
    if (p) pieces.begun(taskId, p.id);
    moving(taskId);
  }
  /** Only a turn that has begun is "going again": said then, never when it was asked to. And a question about it
   *  standing still has nothing left to ask. */
  function moving(taskId: string) {
    const h = handed.get(taskId);
    if (!h || (began.get(taskId) ?? 0) < h.at) return;
    handed.delete(taskId);
    const card = cards.get(taskId);
    if (card && decisions.isPending(card)) decisions.close(card);
    if (h.still) note({ taskId, act: "again", why: "stopped", moved: movedOf(taskId), ...(h.name ? { name: h.name } : {}), still: h.at - h.still });
  }

  function away(taskId: string) {
    const from = awaySince.get(taskId) ?? clock.now();
    awaySince.set(taskId, from);
    if (clock.now() - from >= AWAY_MS && !since(taskId).some((a) => a.act === "asked" && a.why === "away")) ask(taskId, "away", nextPiece(taskId));
  }

  /** The one question. What is done is safe, and Go is something Ducter can do. */
  function ask(taskId: string, why: "stopped" | "round" | "away", p: Piece | undefined) {
    const c = tasks.get(taskId);
    if (!c) return;
    const w = words(W, o.lang());
    const decisionId = `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const from = why === "away" ? awaySince.get(taskId)! : movedAt(taskId);
    const done = pieces.of(taskId).pieces.filter((x) => x.state === "closed").length;
    note({ taskId, act: "asked", why, moved: movedOf(taskId), decisionId, ...(p ? { piece: p.id } : {}) });
    const body: Bodies["decision"] = {
      decisionId, taskId, reversible: true, direct: true, defaultOption: "hold", goLabel: w.go, holdLabel: w.hold, pieces: { taskId },
      question: [fill(why === "round" ? w.qRound : why === "away" ? w.qAway : w.q, { title: c.title, hours: hours(clock.now() - from) }), ...(p ? [fill(w.at, { name: p.name, done: String(done) })] : [])].join("\n\n"),
    };
    log.append({ stream: "channel", origin: "system", kind: "decision", body, ...(c.persona ? { persona: c.persona } : {}) } as never);
    tasks.setState(taskId, "needs_you", c.residency);
  }

  async function answered(taskId: string, go: boolean, by: string) {
    const c = tasks.get(taskId);
    if (c?.attention === "needs_you" && !tasks.pendingDecisions(taskId).length) tasks.setState(taskId, "blocked", c.residency);
    if (!go || by !== "user") return;
    word.set(taskId, clock.now()); // their Go is their word: the count starts over
    if (!o.online(taskId)) return void awaySince.delete(taskId);
    looking.add(taskId); // finding who can take it takes a while, and a look meanwhile would start it too
    await o.anew(taskId).catch(() => false);
    looking.delete(taskId);
    if (stopped) return;
    const w = words(W, langOfText(pieces.of(taskId).pieces.map((x) => x.name).join(" ")));
    const p = nextPiece(taskId);
    const text = said(taskId, "stopped", p, w.again);
    note({ taskId, act: "told", why: "stopped", moved: movedOf(taskId), ...(p ? { piece: p.id } : {}) });
    await send(taskId, text, p, rested.get(taskId)).catch((err) => console.warn(`[pieces] could not start ${taskId} again: ${(err as Error).message}`));
    plan(taskId, UNHEARD_MS);
  }

  const sweep = () => {
    for (const id of pieces.shown()) plan(id, SETTLE_MS);
  };
  const tick = () => {
    if (stopped) return;
    sweep();
    const t = clock.setTimeout(tick, EVERY_MS);
    (t as { unref?: () => void } | undefined)?.unref?.();
    beat = t;
  };
  let beat: unknown;

  const unsubscribe = log.subscribe((e) => {
    if (e.kind === "decision_resolved") {
      const b = e.body as Bodies["decision_resolved"];
      const id = [...cards].find(([, d]) => d === b.decisionId)?.[0];
      if (id) void answered(id, b.option === "go", b.by);
      return;
    }
    const taskId = (e.body as { taskId?: string } | undefined)?.taskId;
    if (!taskId) return;
    if (e.kind === "pieces" && (e.body as Bodies["pieces"]).list === "shown") load(taskId);
    const whole = pieces.isShown(taskId) ? taskId : pieces.under(taskId)?.taskId;
    if (!whole) return;
    if (whole === taskId && e.kind !== "pieces") take(e);
    if (whole === taskId) moving(taskId);
    else if (e.kind === "report") news.add(whole);
    // Whatever ends a turn, a wait, a card or a thing on the list may have been the last one moving.
    if (["task_state", "waiter", "pieces", "report"].includes(e.kind)) plan(whole, SETTLE_MS);
    // They spoke to it: a card about it standing still is over.
    const card = cards.get(whole);
    if (whole === taskId && e.kind === "task_event" && card && decisions.isPending(card) && word.get(whole) === Date.parse(e.ts)) decisions.close(card);
  });
  for (const id of pieces.shown()) load(id);
  tick();

  return {
    state,
    drives: (taskId) => pieces.isShown(taskId) && open(taskId).length > 0,
    spent: (taskId) => (pieces.isShown(taskId) && open(taskId).length ? budget(taskId) : undefined),
    sweep,
    stop() {
      stopped = true;
      unsubscribe();
      clock.clearTimeout(beat);
      for (const t of timers.values()) clock.clearTimeout(t);
    },
  };
}
