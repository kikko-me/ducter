// Work with a list (pieces.ts): how it stands, and what has to be on record before Ducter starts it again (one-work.md §14).
//
// It starts nothing by its own clock. The one hand that does is the reading at a stop (next-step.ts), as for any task;
// with a list it asks here first (`due`), and what isn't known holds. Two things are done here: the person's tap for what
// was left undone, and the end, when all of it is ticked.
import { fill, isOpen, words, type Bodies, type LangTag, type LogEvent, type Piece, type Residency } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { langOfText } from "./lang.ts";
import { eachOf, theirWords, type GiveWay, type Pieces } from "./pieces.ts";
import type { CoreRegistry } from "./registry.ts";

const MIN = 60_000;
/** After it stopped: its last report or a card may still be on their way. */
export const SETTLE_MS = 30_000;
/** A stop is one after this long: what it waited for, a hand-over or the next words often come in between. */
export const STOP_MS = 3 * MIN;
/** After the person set it going: longer than any pause they made while they steered such work (one-work.md §21: 19 to 197 minutes). */
export const THEIRS_MS = 4 * 60 * MIN;
/** The line it would go by is this old: nobody's clock starts it. */
export const OLD_MS = 24 * 60 * MIN;
const ALL = Number.MAX_SAFE_INTEGER;

const W = {
  zh: {
    quote: "「」",
    sep: "、",
    head: "这件事还没做完：做好 {done}，还剩 {left}。",
    left: "清单上还没做的：{names}。一样一样做，做完一样就在报告里点名说是哪一样、拿什么看得出来，然后接着做下一样，不用等人叫；换到别的一样时，先用 checkpoint 的 thing 说一声是哪一样。",
    last: "你报告说都做完了，可是清单上这些还开着：{names}。还没做的现在一样一样做完，全部做完了再报告 done。不用做的、本来就不归这件事的，在 done 报告里说一句就行；这件事只会这样问你一次。",
    rest: "用户看过清单，要你把剩下的做了：{names}。一样一样做完，全部做完了再报告 done；做不了的，在报告里说清为什么。",
    whole: "整件事要做到：{goal}",
    over: "清单上的 {done} 样都做完了。",
    overAway: "清单上的 {done} 样都做完了。它所在的电脑现在连不上，做出来的东西在那台电脑上。",
  },
  en: {
    quote: "“”",
    sep: ", ",
    head: "This work isn't finished: {done} done, {left} left.",
    left: "On the list and not done: {names}. Do them one after another; when one is done, name it in your report with what shows it, and go on with the next without waiting to be called; before you begin another one, say which with checkpoint, as `thing`.",
    last: "You reported all of it done, but these are still open on the list: {names}. Do the ones that aren't done now, one after another, and report done when all of them are. If one needn't be done or isn't part of this, say so in that report; you are asked about this only once.",
    rest: "The user looked at the list and wants the rest done: {names}. Do them one after another, and report done when all of them are; for one that can't be done, say why in that report.",
    whole: "What all of it is for: {goal}",
    over: "All {done} things on the list are done.",
    overAway: "All {done} things on the list are done. The computer it ran on can't be reached now; what it made is there.",
  },
};

export interface PieceCheckDeps {
  log: LogStore;
  /** An until set on it: what all of it works toward. */
  goal?: (taskId: string) => string | undefined;
  tasks: Pick<CoreRegistry, "get" | "setState" | "pendingDecisions" | "openQuestions">;
  pieces: Pieces;
  runner: () => Pick<Runner, "send"> | undefined;
  clock?: Clock;
  /** It goes through all lists piece by piece, and everything else in the home goes first. */
  giveWay?: GiveWay;
  lang: () => LangTag;
  /** What it is set to be woken for. */
  waits: (taskId: string) => unknown[];
  /** The computer it runs on is there. */
  online: (taskId: string) => boolean;
  /** The person is in it, or was asked elsewhere (a pause, its chat thread). */
  held: (taskId: string) => boolean;
  /** Everything on the list is done: the work is done, and a goal set on it with it. */
  finish: (taskId: string, say?: string) => void;
}

export type PieceRest = "over" | "given" | "held" | "asked" | "working" | "waiting" | "away" | "stopped";

export interface PieceCheck {
  /** How it stands now: the one line a page says. */
  state(taskId: string): PieceRest;
  /** Something on its list is left, and its maker never said that it was done: a merged pull request or a session that failed isn't the end of all of it. */
  unfinished(taskId: string): boolean;
  /** It has a list, and readings to go by: else it is a task like any other. */
  has(taskId: string): boolean;
  /** Works with a list whose last line is recent enough to go by. */
  recent(): string[];
  /** When its maker may be called for what is left, in ms from now; undefined: nothing on record asks for it. asked: up to where the person had spoken at the one call after a done report. */
  due(taskId: string, asked?: number): number | undefined;
  /** The same, once what is new has been read. */
  read(taskId: string, asked?: number): Promise<number | undefined>;
  /** What its last turn ended with, when that came after its last report. */
  closing(taskId: string): { seq: number; text: string } | undefined;
  /** What nobody has finished, by name. */
  left(taskId: string): string[];
  /** How the list stands: the same after a call, and that call moved nothing. */
  moved(taskId: string): string;
  /** What the call says of the list. */
  words(taskId: string): string;
  /** The person wants what was left undone, or this one thing again: it starts at once for exactly that, whatever was tried before. False: nothing of that kind is there. */
  rest(taskId: string, id?: string): boolean;
  /** One look at all of it now. */
  sweep(): void;
  /** Told whenever how a work stands has changed, also when only a computer changed it. */
  onRest(fn: (taskId: string) => void): () => void;
  stop(): void;
}

export const atWork = (x: { attention: string; residency: Residency }) => x.attention === "queued" || (x.attention === "working" && x.residency !== "warm" && x.residency !== "parked");
/** Nobody has finished it. Said to be made and not sure is no reason to start anybody. */
const undone = (p: Piece) => isOpen(p) && p.state !== "made";

export function createPieceCheck(o: PieceCheckDeps): PieceCheck {
  const { log, tasks, pieces } = o;
  const clock = o.clock ?? realClock;
  let stopped = false;
  const all = (taskId: string) => pieces.of(taskId).pieces;

  /** Its last report. */
  const reports = new Map<string, LogEvent | undefined>();
  const report = (taskId: string) => {
    if (!reports.has(taskId)) reports.set(taskId, log.read({ stream: `task:${taskId}`, kinds: ["report"], limit: ALL }).at(-1));
    return reports.get(taskId);
  };
  const saysDone = (taskId: string) => (report(taskId)?.body as Bodies["report"] | undefined)?.state === "done";
  const busy = (taskId: string) => o.online(taskId) && [taskId, ...pieces.helpers(taskId)].some((id) => ((c) => !!c && atWork(c))(tasks.get(id)));
  const asked = (taskId: string) => tasks.get(taskId)?.attention === "needs_you" || tasks.pendingDecisions(taskId).length > 0;

  function state(taskId: string): PieceRest {
    if (!tasks.get(taskId) || !pieces.kept(taskId)) return "over";
    if (!busy(taskId) && asked(taskId)) return "asked";
    if (!all(taskId).some(isOpen)) return "over";
    if (!pieces.wants(taskId).go || o.held(taskId)) return "held";
    if (busy(taskId)) return "working";
    if (o.waits(taskId).length) return "waiting";
    if (saysDone(taskId) || !all(taskId).some(undone)) return "given"; // its computer there or not
    return o.online(taskId) ? "stopped" : "away";
  }

  /** The words a turn of it was last opened with, or that were said into it; and what it wrote after them. */
  const turn = (taskId: string) => {
    const said = log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', limit: 20 }).filter((e) => (e.body as Bodies["task_event"]).role === "user").at(-1);
    const wrote = log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"assistant"', limit: 20 }).findLast((e) => e.seq > (said?.seq ?? 0) && ((b) => b.role === "assistant" && !!b.text?.trim())(e.body as Bodies["task_event"]));
    return { said, wrote };
  };
  const closing: PieceCheck["closing"] = (taskId) => ((w) => (w && w.seq > (report(taskId)?.seq ?? 0) ? { seq: w.seq, text: (w.body as Bodies["task_event"]).text! } : undefined))(turn(taskId).wrote);

  const due: PieceCheck["due"] = (taskId, last) => {
    const r = report(taskId);
    if (stopped || !r || state(taskId) !== (saysDone(taskId) ? "given" : "stopped") || asked(taskId) || tasks.openQuestions(taskId).length || !o.online(taskId)) return undefined;
    if (pieces.unread(taskId) || pieces.of(taskId).upTo < r.seq || !all(taskId).some((p) => undone(p) && !p.waits)) return undefined;
    const { said, wrote } = turn(taskId);
    const line = wrote && wrote.seq > r.seq ? wrote : r;
    if (said && said.seq > line.seq) return undefined;
    // The person set it going: theirs until a report since then has something left, and a done report is their answer.
    const theirs = !!said && theirWords(said.body as Bodies["task_event"]);
    if (theirs && (r.seq < said!.seq || saysDone(taskId))) return undefined;
    if (saysDone(taskId) && last !== undefined && last >= pieces.wants(taskId).seq && last >= spoke(taskId)) return undefined;
    const age = clock.now() - Date.parse(line.ts);
    return age >= OLD_MS ? undefined : Math.max(0, (theirs ? THEIRS_MS : STOP_MS) - age);
  };
  /** Where the person last spoke to it. */
  const spoke = (taskId: string) => log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', limit: 200 }).findLast((e) => theirWords(e.body as Bodies["task_event"]))?.seq ?? 0;

  const names = (taskId: string, id?: string) => all(taskId).filter((p) => undone(p) && (!id || p.id === id)).map((p) => p.name);
  function said(taskId: string, how: "left" | "last" | "rest", id?: string): string {
    const w = words(W, langOfText(all(taskId).map((x) => x.name).join(" ")));
    const left = names(taskId, id);
    const goal = o.goal?.(taskId);
    return [
      ...(how === "left" ? [] : [fill(w.head, { done: String(all(taskId).filter((x) => x.state === "closed" || x.state === "made").length), left: String(names(taskId).length) })]),
      fill(w[how], { names: left.map((x) => `${w.quote[0]}${x}${w.quote[1]}`).join(w.sep) }),
      ...(goal ? [fill(w.whole, { goal })] : []),
    ].join("\n");
  }

  const heard = new Set<(taskId: string) => void>();
  const was = new Map<string, PieceRest>();
  const tellRest = (taskId: string) => {
    const now = state(taskId);
    if (was.get(taskId) !== now) was.set(taskId, now), heard.forEach((fn) => fn(taskId));
  };

  /** All of it is ticked, and nothing was said that isn't read: over, by that fact. Whoever is at work ends its turn first. */
  const ends = (taskId: string) => !stopped && pieces.isShown(taskId) && !all(taskId).some(isOpen) && !busy(taskId) && !asked(taskId) && pieces.wants(taskId).go && !o.held(taskId);
  const timers = new Map<string, unknown>();
  const plan = (taskId: string) => {
    if (timers.has(taskId) || !ends(taskId)) return;
    const t = clock.setTimeout(() => {
      timers.delete(taskId);
      if (ends(taskId)) void pieces.fresh(taskId).then((unread) => !unread.length && ends(taskId) && finish(taskId)).catch((err) => console.warn(`[pieces] ${taskId}: ${(err as Error).message}`));
    }, SETTLE_MS);
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, t);
  };
  /** Its own done report has told everybody already; without one, Ducter says it. */
  function finish(taskId: string) {
    const own = saysDone(taskId) && report(taskId)!.seq > pieces.tickedAt(taskId);
    const done = String(all(taskId).filter((x) => x.state === "closed").length);
    o.finish(taskId, own ? undefined : fill(words(W, o.lang())[o.online(taskId) ? "over" : "overAway"], { done }));
  }

  const look = (taskId: string) => (tellRest(taskId), plan(taskId));
  const sweep = () => eachOf(pieces.shown(), look, o.giveWay);
  const unsubscribe = log.subscribe((e) => {
    const taskId = (e.body as { taskId?: string } | undefined)?.taskId;
    if (!taskId) return;
    if (e.kind === "report" && reports.has(taskId)) reports.set(taskId, e);
    if (!["task_state", "waiter", "pieces", "report", "decision", "decision_resolved"].includes(e.kind)) return;
    const whole = pieces.kept(taskId) ? taskId : pieces.under(taskId)?.taskId;
    if (whole) look(whole);
  });
  sweep();

  return {
    state,
    unfinished: (taskId) => pieces.isShown(taskId) && !saysDone(taskId) && all(taskId).some(undone),
    has: (taskId) => pieces.isShown(taskId) && pieces.reads(taskId),
    recent: () => pieces.shown().filter((id) => clock.now() - (Date.parse(report(id)?.ts ?? "") || 0) < OLD_MS),
    due,
    async read(taskId, last) {
      // Nothing is read for a call that something else holds already.
      const c = tasks.get(taskId);
      if (!c || busy(taskId) || asked(taskId) || o.waits(taskId).length || clock.now() - Date.parse(report(taskId)?.ts ?? "") >= OLD_MS) return undefined;
      await pieces.fresh(taskId);
      return due(taskId, last);
    },
    closing,
    left: (taskId) => names(taskId),
    moved: (taskId) => `${pieces.of(taskId).movedAt ?? ""}:${pieces.wants(taskId).seq}:${spoke(taskId)}`,
    words: (taskId) => said(taskId, saysDone(taskId) ? "last" : "left"),
    rest(taskId, id) {
      const c = tasks.get(taskId);
      if (!c || !(id ? pieces.say(taskId, id, false) : ["given", "stopped"].includes(state(taskId)) && pieces.wantRest(taskId))) return false;
      if (c.attention === "done") tasks.setState(taskId, "blocked", c.residency);
      // Their tap for this very turn: no rest, no count and no age holds it, and it waits by itself for a computer that is away.
      void o.runner()?.send(taskId, said(taskId, "rest", id), "queue", "ducter", undefined, undefined, { cause: "person" }).then(() => void (id && pieces.says(taskId, names(taskId, id)[0] ?? ""))).catch((err) => console.warn(`[pieces] could not tell ${taskId}: ${(err as Error).message}`));
      return true;
    },
    sweep,
    onRest: (fn) => (heard.add(fn), () => heard.delete(fn)),
    stop() {
      stopped = true;
      unsubscribe();
      for (const t of timers.values()) clock.clearTimeout(t);
    },
  };
}
