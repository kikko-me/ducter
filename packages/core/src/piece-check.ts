// Work with a list (pieces.ts): how it stands, and what has to be on record before Ducter starts it again (one-work.md §14).
//
// It starts nothing by its own clock. The one hand that does is the reading at a stop (next-step.ts), as for any task;
// with a list it asks here first (`due`), and what isn't known holds. Two things are done here: the person's tap for what
// was left undone, and the end, when all of it is ticked.
import { everMade, fill, isOpen, words, type Bodies, type LangTag, type LogEvent, type Piece, type Residency } from "@ducter/protocol";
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
/** Two taps this close are one. */
const TWICE_MS = 10_000;
const ALL = Number.MAX_SAFE_INTEGER;

const W = {
  zh: {
    quote: "「」",
    sep: "、",
    head: "这件事还没做完：做好 {done}，还剩 {left}。",
    left: "清单上还没做的：{names}。一样一样做，做完一样就在报告里点名说是哪一样、拿什么看得出来，然后接着做下一样，不用等人叫；换到别的一样时，先用 checkpoint 的 thing 说一声是哪一样。",
    last: "你报告说都做完了，可是清单上这些还开着：{names}。还没做的现在一样一样做完，全部做完了再报告 done。不用做的、本来就不归这件事的，在 done 报告里说一句就行；这件事只会这样问你一次。",
    rest: "用户看过清单，要你把剩下的做了：{names}。一样一样做完，全部做完了再报告 done；做不了的，在报告里说清为什么。",
    none: "用户看过清单，想把剩下的都做完。",
    waits: "这些在等别的东西，等到了再做，现在别动手：{names}。没有什么会叫醒你的话，用 wait_for 或 wait_until 等。",
    why: "（{why}）",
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
    none: "The user looked at the list and wants the rest done.",
    waits: "These wait for something else; don't start them before it has come: {names}. If nothing is set to wake you then, set a wait (wait_for or wait_until).",
    why: " ({why})",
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
  /** It has a list: it starts by what that asks for, and never by the rule of a task without one, also when nothing can be read. */
  has(taskId: string): boolean;
  /** Works with a list whose last line is recent enough to go by. */
  recent(): string[];
  /**
   * When its maker may be spoken to of what is left, in ms from now; undefined: nothing on record asks for it. last: up to
   * where the person had spoken at the one call after a done report. starts false: for what starts no work (to set a wait).
   */
  due(taskId: string, last?: number, starts?: boolean): number | undefined;
  /** The same for what starts no work, once what is new has been read. */
  read(taskId: string, last?: number): Promise<number | undefined>;
  /** What its last turn ended with, when that came after its last report. */
  closing(taskId: string): { seq: number; text: string } | undefined;
  /** What nobody has finished, by name. */
  left(taskId: string): string[];
  /** How the list stands: the same after a call, and that call moved nothing. */
  moved(taskId: string): string;
  /** How many of its things were ever made, among as many as it had then. */
  made(taskId: string, among?: number): { among: number; n: number };
  /** What the call says of the list. */
  words(taskId: string): string;
  /** The person wants what was left undone, or this one thing again: it starts at once for exactly that, whatever was tried before. False: nothing of that kind is there, or it couldn't be told; then the tap is there still. */
  rest(taskId: string, id?: string): Promise<boolean>;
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
  const busy = (taskId: string) => o.online(taskId) && [taskId, ...pieces.asked(taskId)].some((id) => ((c) => !!c && atWork(c))(tasks.get(id)));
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

  /**
   * The words a turn of it was last opened with, or that were said into it, and what it wrote once it had heard them:
   * words that waited are on the Log before the last ones of the turn they waited for. failed: that turn did not get through.
   */
  const turn = (taskId: string) => {
    const read = (text: string, fromSeq = 0, limit = 20) => log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text, ...(fromSeq ? { fromSeq } : {}), limit });
    const body = (e: LogEvent) => e.body as Bodies["task_event"];
    const raw = (e: LogEvent) => body(e).raw as { cause?: unknown; settled?: number[]; read?: number[]; kind?: string; outcome?: string } | undefined;
    // What the runner puts before a turn waits for nobody, and is nobody's word.
    const said = read('"role":"user"', 0, 60).filter((e) => body(e).role === "user" && (body(e).from !== "runner" || raw(e)?.cause === "brief")).at(-1);
    const from = (said?.seq ?? 0) + 1;
    const ends = read('"turn_ended"', from, ALL).filter((e) => raw(e)?.kind === "turn_ended");
    const heard = said && body(said).from !== "runner" && [...read('"settled":[', from, ALL), ...read('"read":[', from, ALL)].find((e) => [...(raw(e)?.settled ?? []), ...(raw(e)?.read ?? [])].includes(said.seq));
    const since = !said || body(said).from === "runner" ? 0 : !heard ? Infinity : raw(heard)!.read ? heard.seq : (ends.findLast((e) => e.seq < heard.seq)?.seq ?? said.seq);
    const wrote = read('"role":"assistant"').findLast((e) => e.seq > since && body(e).role === "assistant" && !!body(e).text?.trim());
    return { since, wrote, failed: ((e) => !!e && raw(e)?.outcome === "failed")(ends.at(-1)) };
  };
  const closing: PieceCheck["closing"] = (taskId) => ((w) => (w && w.seq > (report(taskId)?.seq ?? 0) ? { seq: w.seq, text: (w.body as Bodies["task_event"]).text! } : undefined))(turn(taskId).wrote);

  /** The last thing of its own on record, once it had heard what was last said to it: a report, or the words its turn ended with. */
  const lineOf = (taskId: string, t = turn(taskId)) => ((r, w) => (w && w.seq > (r?.seq ?? 0) ? w : r && r.seq > t.since ? r : undefined))(report(taskId), t.wrote);
  /**
   * Whose turn it is. Their words make it theirs, and only new work given to it ends that: a call of Ducter's own (on record
   * as `said: own`) or a brief. Whatever else opens a turn (a result, news, a reminder, a round, a note) leaves it theirs.
   */
  const turns = new Map<string, { theirs: number; next: number; given: number }>();
  const turnOf = (taskId: string) => {
    let t = turns.get(taskId);
    if (!t) {
      turns.set(taskId, (t = { theirs: 0, next: 0, given: 0 }));
      const stream = `task:${taskId}`;
      for (const e of [...log.read({ stream, kinds: ["task_event"], text: '"role":"user"', limit: ALL }), ...log.read({ stream, kinds: ["next_step"], limit: ALL })].sort((a, b) => a.seq - b.seq)) turned(t, e);
    }
    return t;
  };
  const turned = (t: { theirs: number; next: number; given: number }, e: LogEvent) => {
    if (e.kind === "next_step") return void ((e.body as Bodies["next_step"]).said === "own" && (t.given = Math.max(t.given, t.next)));
    const b = e.body as Bodies["task_event"];
    if (b.role !== "user") return;
    const cause = (b.raw as { cause?: unknown } | undefined)?.cause;
    if (theirWords(b)) t.theirs = e.seq;
    else if (cause === "brief") t.given = e.seq;
    else if (cause === "next") t.next = e.seq;
  };

  const due: PieceCheck["due"] = (taskId, last, starts = true) => {
    const r = report(taskId);
    if (stopped || !["given", "stopped"].includes(state(taskId)) || asked(taskId) || tasks.openQuestions(taskId).length || tasks.get(taskId)!.held?.length || !o.online(taskId)) return undefined;
    // No reading to be had: how it stands isn't known, and that holds it.
    if (!pieces.reads(taskId) || pieces.unread(taskId) || pieces.of(taskId).upTo < (r?.seq ?? 0) || !all(taskId).some((p) => undone(p) && !(starts && held(taskId, p)))) return undefined;
    const t = turn(taskId);
    const line = lineOf(taskId, t);
    if (!line || t.failed) return undefined;
    const { theirs: spoke, given } = turnOf(taskId);
    // A done report is their answer.
    if (saysDone(taskId) && (spoke > given || (last !== undefined && last >= pieces.wants(taskId).seq && last >= spoke))) return undefined;
    const age = clock.now() - Date.parse(line.ts);
    return age >= OLD_MS ? undefined : Math.max(0, (starts && spoke > given ? THEIRS_MS : STOP_MS) - age);
  };

  /** It can't go on now: its maker said that it waits for something, or it comes after one that does. */
  const held = (taskId: string, p: Piece, seen: string[] = []): boolean => !!p.waits || p.after.some((id) => !seen.includes(id) && all(taskId).some((x) => x.id === id && isOpen(x) && held(taskId, x, [...seen, p.id])));
  const names = (taskId: string) => all(taskId).filter(undone).map((p) => p.name);
  function said(taskId: string, how: "left" | "last" | "rest", id?: string): string {
    const w = words(W, langOfText(all(taskId).map((x) => x.name).join(" ")));
    const q = (x: string) => `${w.quote[0]}${x}${w.quote[1]}`;
    const left = all(taskId).filter((p) => (id ? p.id === id : undone(p)));
    const free = left.filter((p) => id || !held(taskId, p));
    // What waits is no next step: only their own tap for all of it names it, and as waiting for what.
    const waits = how === "rest" ? left.filter((p) => !free.includes(p)).map((p) => `${q(p.name)}${p.waits && p.note ? fill(w.why, { why: p.note }) : ""}`) : [];
    const goal = o.goal?.(taskId);
    return [
      ...(how === "left" ? [] : [fill(w.head, { done: String(all(taskId).filter((x) => x.state === "closed" || x.state === "made").length), left: String(names(taskId).length) })]),
      ...(free.length ? [fill(w[how], { names: free.map((p) => q(p.name)).join(w.sep) })] : [w.none]),
      ...(waits.length ? [fill(w.waits, { names: waits.join(w.sep) })] : []),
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
  /** Their taps for all that is left: the second of a double tap is the same one. */
  const taps = new Map<string, { at: number; got: Promise<boolean> }>();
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
    const t = e.kind === "task_event" || e.kind === "next_step" ? turns.get(taskId) : undefined;
    if (t) turned(t, e);
    if (e.kind === "report" && reports.has(taskId)) reports.set(taskId, e);
    if (!["task_state", "waiter", "pieces", "report", "decision", "decision_resolved"].includes(e.kind)) return;
    const whole = pieces.kept(taskId) ? taskId : pieces.under(taskId)?.taskId;
    if (whole) look(whole);
  });
  sweep();

  return {
    state,
    unfinished: (taskId) => pieces.isShown(taskId) && !saysDone(taskId) && all(taskId).some(undone),
    has: pieces.isShown,
    recent: () => pieces.shown().filter((id) => clock.now() - (Date.parse(lineOf(id)?.ts ?? "") || 0) < OLD_MS),
    due,
    async read(taskId, last) {
      // Nothing is read for a call that something else holds already.
      const c = tasks.get(taskId);
      if (!c || busy(taskId) || asked(taskId) || o.waits(taskId).length || clock.now() - (Date.parse(lineOf(taskId)?.ts ?? "") || 0) >= OLD_MS) return undefined;
      await pieces.fresh(taskId);
      return due(taskId, last, false);
    },
    closing,
    left: names,
    moved: (taskId) => `${pieces.of(taskId).movedAt ?? ""}:${pieces.wants(taskId).seq}:${turnOf(taskId).theirs}`,
    made: (taskId, among = all(taskId).length) => ({ among, n: everMade(all(taskId), among) }),
    words: (taskId) => said(taskId, saysDone(taskId) ? "last" : "left"),
    rest(taskId, id) {
      const before = id ? undefined : taps.get(taskId);
      if (before && clock.now() - before.at < TWICE_MS) return before.got;
      const c = tasks.get(taskId);
      if (!c || !(id ? pieces.say(taskId, id, false) : ["given", "stopped"].includes(state(taskId)) && pieces.wantRest(taskId))) return Promise.resolve(false);
      if (c.attention === "done") tasks.setState(taskId, "blocked", c.residency);
      // Their tap for this very turn: no rest, no count and no age holds it, and it waits by itself for a computer that is away.
      const got = (async () => {
        try {
          const r = o.runner();
          if (!r) throw new Error("no runner");
          await r.send(taskId, said(taskId, "rest", id), "queue", "ducter", undefined, undefined, { cause: "person" });
          if (id) pieces.says(taskId, all(taskId).find((p) => p.id === id)?.name ?? "");
          return true;
        } catch (err) {
          if (!id) taps.delete(taskId);
          console.warn(`[pieces] could not tell ${taskId}: ${(err as Error).message}`);
          return false;
        }
      })();
      if (!id) taps.set(taskId, { at: clock.now(), got });
      return got;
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
