// Tasks in rounds (D427): "每 45 分钟 review 一轮", "keep an eye on the fare every morning". Such a
// task rests on its own wait between rounds (D267, D394). Before D427 the rounds were only the
// agent's habit of calling wait_for again, so anything that ended the task ended the promise: on
// hel, round 185's report said "done" (the round was done) and the task was marked done, which
// cancelled the timer it had just armed (research/177). A loop is a promise the person made with
// Ducter, so Ducter keeps it, here:
//
//   - It is its own record: `task_loop` on the task's stream (the rhythm or the wait it re-arms,
//     its state, who ended it), rebuilt on every start; the one source of truth for "it repeats".
//   - Known from the person's words in the brief (每 45 分钟, every morning, 一直, keep checking)
//     when the task first rests on its own wait, or from its rounds (it re-armed its timer after
//     one woke it). D970: a wait for something outside (a check, an event, a judge:
//     "#13279 合并或关闭") re-armed after a wake is still the task's wait, never rounds: the person
//     started a task, and waiting for its PR is 等结果 inside it, never an Auto.
//   - A round's done or failed report is that round's end, never the loop's (decisions.ts asks
//     keeps()). The task's attention stays with the rounds; its wait is never cancelled for it.
//   - Anything else that would end it (the harness crashed, a finished card, a lost wait, a turn
//     that forgot to re-arm, a restart) brings the next round back by itself: one round, at its
//     time or, when overdue, once soon after (never a burst).
//   - Only the person ends it: dropping the task, 不再跑 / End on its card, "别跑了" through the
//     partner (routine_change), or a stop said to the task itself; or the end condition they gave
//     ("直到 #10473 合并"), which the task's done report then means.
//   - A watchdog: a round overdue past its grace (its computer asleep, its wake lost) or three failed
//     rounds in a row is said once, plainly, on a card whose Go runs a round now; the card closes by
//     itself once that is no longer so (D481). A round that only runs long is never said from the
//     time alone (D481, principle 21): the partner gets its facts (its steps, what it waits on, how
//     long its earlier rounds took) on a `mend` hand-over of class "round", looks, and judges.
import { saidBySomeone } from "./said-so-far.ts";
import type { Bodies, LangTag, LogEvent, OngoingHealth, RoutineTrigger, TaskLoopBody, WaiterView } from "@ducter/protocol";
import { fill, words } from "@ducter/protocol";
import type { LogStore, Runner, WorkerLinks } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import { intlLocale } from "./lang.ts";
import { describeTrigger, nextFirings } from "./schedule.ts";
import type { CoreRegistry } from "./registry.ts";
import { kindOf, type StuckWait, type Waiters } from "./waiters.ts";
import { own, roundFacts } from "./round-facts.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** How often the keeper looks over every loop. */
export const SWEEP_MS = MIN;
/** D1253: a check that has seen the same for this long (or three rhythms) stands for the next round no more: one round comes and names it. */
export const STUCK_MS = 3 * HOUR;
/** After a turn ends, how long the task has to arm its own next round before Ducter does. */
export const SETTLE_MS = 20_000;
/** A round can't start (its computer asleep, the runner not up): try again this often. */
export const RETRY_WAKE_MS = 10 * MIN;
/** A round this overdue is late (and said once): half its rhythm, between 15 min and an hour. */
export const graceOf = (everyMs: number | undefined) => Math.min(HOUR, Math.max(15 * MIN, Math.round((everyMs ?? 30 * MIN) / 2)));
/**
 * D481: a round going this long is handed to the partner to look at (three rhythms, at least two
 * hours). A budget for when to look, never a verdict: how long CI or a review takes is the
 * partner's to judge from the facts; nothing is said to the person from the time alone.
 */
export const lookAfterOf = (everyMs: number | undefined) => Math.max(2 * HOUR, 3 * (everyMs ?? HOUR));
/** D481: a long round is looked at again only after this much more (one hand-over a round, then at most this often). */
export const LOOK_AGAIN_MS = 6 * HOUR;
/** Failed rounds in a row before it is said. */
export const FAILS_TO_TELL = 3;
/** How far back a loop stopped by mistake is brought back on start. */
export const REVIVE_WITHIN_MS = 7 * DAY;
/** How long the card shows that a loop was brought back. */
const BACK_SHOWN_MS = DAY;

const FINISHED = new Set(["done", "done_claimed", "failed"]);
const GONE = new Set(["dropped", "superseded"]);

/**
 * The person's words that make a task repeat (zh and en): a rhythm (每 45 分钟, 每天, every two
 * hours, every morning), or "一直/循环/keep checking". INFERRED from the author's briefs and the
 * consumer cases in D427; a miss still becomes a loop from its rounds.
 */
export function repeatsIn(brief: string): boolean {
  return /每\s*(隔\s*)?(\d+|[一二两三四五六十半])\s*(个\s*)?(分钟|分|小时|钟头|天|周|星期)|每(天|日|周|星期|个?小时|个?早上|晚上|个工作日)|一直(循环|盯|看|查|跑|跟)|循环(地|着)?(查|看|跑|review)|定期|every\s+(\d+|few|couple of|other|two|three|half an?)\s*(min|minute|hour|day|week)|every\s+(morning|evening|night|day|hour|week|weekday)|keep (checking|watching|an eye|looking|reviewing)|on a loop|in a loop/i.test(brief);
}

/** An end condition the person gave in the brief ("直到 #10473 合并", "until the PR merges"), in their words. INFERRED. */
export function untilIn(brief: string): string | undefined {
  const zh = brief.match(/(?:直到|一直到)\s*([^。；;\n，,]{2,40}?)\s*(?:为止|就停|再停|就不用|[。；;\n，,]|$)/);
  if (zh?.[1]) return zh[1].trim();
  const en = brief.match(/\buntil\s+([^.;\n,]{3,60}?)(?:[.;\n,]|$)/i);
  return en?.[1]?.trim() || undefined;
}

/** A stop said to the task ("别跑了", "停掉这个循环", "stop the loop"). INFERRED; the card and the partner's routine_change are exact. */
export function saysStop(text: string): boolean {
  return /(别|不要|不用|无需)\s*(再)?\s*(跑|查|看|循环|轮询|review|评审|盯)|停(掉|止|下来|了吧)|(结束|关掉|取消)(这个)?(循环|任务|轮询)|stop (the |this |your )?(loop|checking|watching|running|reviews?|rounds)|no more (rounds|checks|reviews)|that'?s enough/i.test(text);
}

// The keeper's words (D292: zh and en; any other language falls back to English).
const W = {
  zh: {
    late: "「{title}」该 {due} 跑一轮，已经晚了 {min} 分钟：{why}",
    failing: "「{title}」最近 {n} 轮都没做成：{why}。它还会照常再试。",
    back: "「{title}」{at} 被误停了，已经接着跑，下一轮 {next}。",
    asleep: "{dev} 睡着了或连不上。醒了会马上补跑一轮。",
    asleepAny: "它的电脑睡着了或连不上。醒了会马上补跑一轮。",
    asleepMove: "{dev} 睡着了或连不上。{to} 醒着，可以先换到它上面跑；不换的话，{dev} 醒了会马上补跑一轮。",
    unknown: "还没开始。",
    runNow: "立即运行",
    move: "换到醒着的电脑上跑",
  },
  en: {
    late: "“{title}” was due for a round at {due} and is {min} min late: {why}",
    failing: "“{title}” hasn't worked for its last {n} rounds: {why}. It will keep trying on its rhythm.",
    back: "“{title}” stopped by mistake at {at}. It's running again; next round {next}.",
    asleep: "{dev} is asleep or can't be reached. It catches up with one round as soon as it's back.",
    asleepAny: "its computer is asleep or can't be reached. It catches up with one round as soon as it's back.",
    asleepMove: "{dev} is asleep or can't be reached. {to} is awake and can run it there; otherwise it catches up with one round as soon as {dev} is back.",
    unknown: "it hasn't started yet.",
    runNow: "Run it now",
    move: "Run it on an awake computer",
  },
};

export interface Loops {
  /** A round's done or failed report is the round's end, not the task's (decisions.ts). */
  keeps(taskId: string): boolean;
  /** D1141: what the task set itself to be woken for and hasn't come, never the round Ducter armed. */
  waitsOwn(taskId: string): string[];
  /** Whether this is the time of a task's next round: its `reason` then says what the round does, not what is waited for (D1229). */
  isRound(w: Bodies["waiter"]): boolean;
  get(taskId: string): TaskLoopBody | undefined;
  /** Loops on or paused. */
  all(): TaskLoopBody[];
  /** D511: every loop ever kept, ended ones too (each is a Keep, the ended ones under 已结束). */
  ever(): TaskLoopBody[];
  health(taskId: string): OngoingHealth | undefined;
  /** The rhythm the person set ("改成每小时"); the task's own timers follow it. */
  rhythm(taskId: string): number | undefined;
  /** 多久跑一轮 / How often: every this many minutes, from the round now waiting. */
  /** said, here and below (D1229): where in the Log the person asked for it; left out: their tap now; false: nobody did just now (a file, a timer). */
  every(taskId: string, minutes: number, by: "user" | "partner", said?: number | false): { ok: boolean; message?: string; nextAt?: string };
  /** D533: its end in the person's words, as they changed it on its Keep (empty: none). */
  setUntil(taskId: string, until: string): boolean;
  /** D831 brief f: a file-driven Auto's full `when` (or a change of it): its rounds wake on its firings. */
  schedule(taskId: string, at: Extract<RoutineTrigger, { kind: "time" }>, atWords?: string): boolean;
  /** D831 brief f: start a task in rounds from its file (`when`'s rhythm, or its full `when`). */
  startFile(taskId: string, o: { at?: Extract<RoutineTrigger, { kind: "time" }>; atWords?: string; everyMs?: number }): boolean;
  /** stop (D1229): where in the Log the person said so, when a message of theirs did. */
  pause(taskId: string, stop?: number): boolean;
  resume(taskId: string, said?: number | false): boolean;
  end(taskId: string, by: "user" | "partner" | "condition"): boolean;
  /** A round now, outside the rhythm (the next one follows from it). */
  runNow(taskId: string, said?: number | false): boolean;
  /** D429: 换到醒着的电脑上跑: the task moves to that computer (task_switch's move), then a round now. */
  move(taskId: string, device: string, said?: number | false): Promise<{ ok: boolean; message?: string }>;
  /** work.ts: a round's wake reached the task: a round that couldn't start has started (its rhythm counts from now). */
  woke(taskId: string): void;
  /** work.ts: a round's wake couldn't be delivered (its computer asleep, the runner not up). */
  wakeFailed(taskId: string, error: string, said?: number): void;
  /** D854: its Auto's check said no round at this wake: rest on the next one, quietly. */
  skipped(taskId: string): void;
  /** D854: a wake someone asked for (a round now, a retry of one that couldn't start): no check before it. */
  forced(waiterId: string): boolean;
  /** D982: the same, without using it up (a wake someone asked for is never held). */
  isForced(waiterId: string): boolean;
  /** D1253: the checks a round came because of, which have seen the same for hours (undefined: an ordinary round). */
  stuckOf(waiterId: string): StuckWait[] | undefined;
  /** Tests: one pass of the keeper and the watchdog now. */
  sweep(): void;
  stop(): void;
}

/** D429: what the keeper knows of the computers (core.ts): names, an awake one for a task, the move. */
export interface LoopWhere {
  nameOf(device: string): string | undefined;
  /** Another computer, online now, that can take this task's rounds (never a folder's; a repo's only where its branch needn't move). */
  awake(taskId: string): { device: string; name: string } | undefined;
  move(taskId: string, device: string): Promise<{ ok: boolean; message?: string }>;
}

interface State {
  b: TaskLoopBody;
  lastFire?: number; // the latest own wait that fired (a round's wake)
  lastHot?: number; // the latest time a turn was going
  fails: number; // failed rounds in a row
  failWhy?: string;
  said?: number; // the person's Resume, for the round it arms (the wait's `said`)
  /** `caught`: when it was last tried because its computer is back; `away`: seen unconnected since. */
  wakeFail?: { at: number; error: string; asleep: boolean; dev?: string; caught?: number; away?: boolean };
  told?: number; // when the watchdog last said something about it
  left?: number; // D1292: when the person answered its card Not now: said again only once a round has run since
  hotSince?: number; // when the turn going now started
  sent?: number; // a wake fired and hasn't yet said whether it got through
  selfRan?: number; // D999: when the watchdog last started a late round by itself, instead of asking
  looked?: { round: number; at: number }; // D481: the round last handed to the partner to look at, and when
  endedAt?: number;
  settle?: unknown; // the timer after a turn's end
  /** D483: its own look ended without its condition (ran out, or its look can't be read): the task was told and decides; Ducter never arms that look again by itself. */
  spent?: boolean;
}

const iso = (ms: number) => new Date(ms).toISOString();

export function createLoops(o: {
  log: LogStore;
  tasks: CoreRegistry;
  waiters: Waiters;
  runner: () => Runner | undefined;
  workers?: () => WorkerLinks | undefined;
  clock?: Clock;
  /** The language the person talks in now (the keeper's cards). */
  lang?: () => LangTag;
  /** The person's zone, for times on the cards. */
  zone?: () => string | undefined;
  /** The server's own zone when no person or Settings zone is known (as routines read it). */
  defaultZone?: string;
  /** D805: whether the person's own zone is known (a `zone: mine` schedule never waits in another zone). */
  zoneKnown?: () => boolean;
  /** D429: the computers: a name by device id ("local" is the home), another one awake that can take a task's rounds, and the move itself. */
  where?: LoopWhere;
  /** D711: a task that is one round of a Keep Ducter already keeps on its own clock (a
   *  routine's run task): it is never a loop of its own. One owner of the cadence — the Keep's. */
  roundOf?: (taskId: string) => boolean;
  /** D1164: the person asked for a round, or for its rounds again. */
  asked?: (taskId: string) => void;
  /** Stopped or paused: the door holds its rounds (turn-door.ts). One that comes finds it so, which is no failure (D1214). */
  held?: (taskId: string) => boolean;
}): Loops {
  const { log, tasks, waiters } = o;
  const clock = o.clock ?? realClock;
  const loops = new Map<string, State>();
  const told = new Map<string, string>(); // decisionId -> taskId (the watchdog's open cards)
  const moveOf = new Map<string, string>(); // D429: decisionId -> the awake computer its Go moves the task to
  const toldAs = new Map<string, OngoingHealth["state"]>(); // D481: what each open card said (late or failing)
  const firedSeen = new Set<string>(); // tasks whose own wait fired at least once (rounds)
  const forcedWakes = new Set<string>(); // D854: waits armed for a round someone asked for
  const stuckRounds = new Map<string, StuckWait[]>(); // D1253: the round armed because its checks see nothing new
  let stopped = false;
  // The keeper's own arms (a lost round, a retry, Run now, a new rhythm): not the task's pace.
  // (The Log may deliver the arm after it returns: its id is kept too.)
  let arming = false;
  const mine = new Set<string>();
  const armOwn = (input: Parameters<Waiters["arm"]>[0]) => {
    arming = true;
    try {
      const w = waiters.arm(input);
      mine.add(w.waiterId);
      return w;
    } finally {
      arming = false;
    }
  };

  const write = (s: State, patch: Partial<TaskLoopBody>) => {
    const next = { ...s.b, ...patch } as TaskLoopBody;
    for (const k of Object.keys(patch) as (keyof TaskLoopBody)[]) if (patch[k] === undefined) delete next[k];
    s.b = next;
    log.append({ stream: `task:${next.taskId}`, origin: "system", kind: "task_loop", body: { ...next } });
  };

  const briefOf = (taskId: string): string => {
    const e = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0];
    return String((e?.body as Bodies["task_open"] | undefined)?.brief ?? "");
  };
  // D809: a conversation handed to Ducter that said, as it handed itself over, that it keeps
  // going on its own (its standing goal and rhythm, the session's own judgment): its first wait of
  // its own makes it a task in rounds, as a brief that says it repeats does. Never read from words here.
  const keepsGoing = (taskId: string): boolean => {
    const e = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0];
    return (e?.body as Bodies["task_open"] | undefined)?.outside?.ongoing === true;
  };
  const titleOf = (taskId: string) => tasks.get(taskId)?.title ?? taskId;
  /**
   * D1059: a loop read from rounds whose wait is now a look (the task moved from its timer to a wait
   * for something outside) is that task's wait, never rounds (D970), whatever rhythm it kept from
   * before. hel, 2026-12-16, qhdumntk: rounds every 15 min, then "预检修复 PR #13685 的 Tide 检查结束";
   * the PR merged, each done re-armed the look, which held at once: woken every 5 min for 6 hours.
   */
  const onlyAWait = (b: TaskLoopBody): boolean =>
    b.state !== "ended" && b.by === "rounds" && !b.at && !!b.look && b.rhythmBy !== "user" && !repeatsIn(briefOf(b.taskId)) && !keepsGoing(b.taskId);
  const lang = (): LangTag => o.lang?.() ?? "en";
  // D805, as routines read it: a 「跟着你的时区」 schedule is never read in the server's zone; it
  // waits for the person's zone (a client's or Settings'), and a home with no zone source keeps defaultZone.
  const zoneKnown = o.zoneKnown ?? (() => (o.zone ? (() => { try { return typeof o.zone?.() === "string"; } catch { return false; } })() : true));
  const personalZone = () => o.zone?.() ?? o.defaultZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(intlLocale(lang()), { hour: "2-digit", minute: "2-digit", hour12: false, ...(o.zone?.() ? { timeZone: o.zone() } : {}) });

  const ownWaits = (taskId: string): WaiterView[] => waiters.views().filter((v) => v.state === "armed" && own(v, taskId));
  const limitWait = (taskId: string) => waiters.views().find((v) => v.state === "armed" && v.taskId === taskId && v.limit);

  /** What the loop re-arms: its rhythm (a timer) or the condition it looks at. */
  const specOf = (w: Bodies["waiter"], at: number): Partial<TaskLoopBody> =>
    kindOf(w) === "timer"
      ? { everyMs: Math.max(MIN, Math.round((Date.parse(w.at ?? "") - at) / MIN) * MIN), look: undefined }
      : { look: { ...(w.check ? { check: w.check } : {}), ...(w.event ? { event: w.event } : {}), ...(w.judge ? { judge: w.judge } : {}), ...(w.everyMs ? { everyMs: w.everyMs } : {}), ...(w.setBy ? { setBy: w.setBy } : {}) } };

  function start(taskId: string, w: Bodies["waiter"], at: number, by: TaskLoopBody["by"]): State {
    const brief = briefOf(taskId);
    const until = untilIn(brief);
    // D633: where the task stood before its rounds took it: a loop that ends without a turn
    // falls back to this, never to the turn's "working".
    const a = tasks.get(taskId)?.attention;
    const before: TaskLoopBody["before"] = a && a !== "working" && a !== "queued" ? (a === "done_claimed" ? "done" : a) : undefined;
    const s: State = { b: { taskId, state: "on", reason: w.reason, since: iso(at), by, rhythmBy: "task", ...(before ? { before } : {}), ...(until ? { until } : {}) } as TaskLoopBody, fails: 0 };
    loops.set(taskId, s);
    write(s, specOf(w, at));
    return s;
  }

  /** Brings a task whose card ended back to resting on its rounds (never one the person dropped). */
  function rest(taskId: string, reason: string) {
    const c = tasks.get(taskId);
    if (!c || GONE.has(c.attention)) return;
    if (FINISHED.has(c.attention) || c.attention === "needs_you") tasks.setState(taskId, "blocked", c.residency, reason);
  }

  /** The next round, armed by Ducter: at its time, or soon when that is already behind. */
  function armNext(s: State, from?: NonNullable<TaskLoopBody["back"]>["from"], stoppedAt?: string): string | undefined {
    const b = s.b;
    const now = clock.now();
    const said = s.said ? { said: s.said } : {};
    s.said = undefined;
    rest(b.taskId, b.reason);
    let at: string | undefined;
    try {
      if (b.look && !s.spent) {
        armOwn({ reason: b.reason, taskId: b.taskId, ...b.look, ...said });
      } else if (b.at) {
        // D831 brief f: a file-driven `when` (days, window, clock, zone): the next firing after the
        // last wake (or now), on the person's wall clock. No firing in the year: the sweep looks again.
        if (b.at.zone === "personal" && !zoneKnown()) return;
        const tz = b.at.zone === "personal" ? personalZone() : b.at.tz;
        const next = nextFirings(b.at, Math.max(now, s.lastFire ?? now), 1, tz)[0];
        if (next === undefined) return;
        at = iso(Math.max(now + 1000, next));
        armOwn({ reason: b.reason, taskId: b.taskId, at, wakes: "task", ...said });
      } else {
        // D483: a look that ran out or couldn't be read is the task's to re-arm (it was told what its
        // looks saw); the promise of rounds is kept by a round at its rhythm, which wakes the task.
        const due = Math.max(now + MIN, (s.lastFire ?? now) + (b.everyMs ?? 45 * MIN));
        at = iso(due);
        armOwn({ reason: b.reason, taskId: b.taskId, at, wakes: "task", ...said });
      }
    } catch (err) {
      console.warn(`[loops] ${b.taskId}: could not arm its next round: ${(err as Error).message}`);
      return undefined;
    }
    // Kept: a real stop by mistake (when it stopped, shown on the card for a day), a done or failed card it came back from; a lost round or a restart's re-arm is quiet work.
    if (from && (stoppedAt || from === "done" || from === "failed")) write(s, { back: { at: iso(now), from, ...(stoppedAt ? { stoppedAt } : {}) } });
    return at;
  }

  /** A loop with nothing armed and no round going gets its next round. */
  function ensure(s: State, from: NonNullable<TaskLoopBody["back"]>["from"] = "lost") {
    if (stopped || s.b.state !== "on") return;
    // D711: a loop on a task that is one round of a Keep's own clock is retired at once:
    // whatever the state of its waits, it must never arm a second round beside the Keep.
    if (o.roundOf?.(s.b.taskId)) return void end(s.b.taskId, "condition");
    const c = tasks.get(s.b.taskId);
    if (!c) return;
    if (GONE.has(c.attention)) return void end(s.b.taskId, "user");
    if (ownWaits(s.b.taskId).length || limitWait(s.b.taskId)) return;
    if (s.sent) return; // its wake is still on its way: whoever sends it says how it went (`woke`, `wakeFailed`), however long that takes
    if (c.residency === "hot" && (c.attention === "working" || c.attention === "queued")) return; // a round is going
    if (c.attention === "needs_you" && tasks.pendingDecisions(s.b.taskId).length) return; // it asks the person
    armNext(s, from);
  }

  /**
   * D1253: a check of the task's own stands for its next round, but one that can't come true any more would
   * keep it silent for days. When all it waits on are checks that have seen the same for long, counted from its
   * last round, one round comes and names them. The checks stay armed. True when it armed one.
   */
  function roundForStuck(s: State): boolean {
    const { taskId } = s.b;
    const c = tasks.get(taskId);
    if (!c || GONE.has(c.attention) || s.b.at || s.b.rhythmBy === "user" || s.sent || o.held?.(taskId) || limitWait(taskId)) return false;
    if (c.residency === "hot" || c.attention === "needs_you" || tasks.pendingDecisions(taskId).length) return false;
    const after = Math.max(STUCK_MS, 3 * (s.b.everyMs ?? 0));
    if (clock.now() - (s.lastFire ?? 0) < after) return false;
    const stuck = waiters.stuck(taskId, after);
    if (!stuck.length || ownWaits(taskId).some((w) => !stuck.some((x) => x.id === w.waiterId))) return false;
    try {
      stuckRounds.set(armOwn({ reason: s.b.reason, taskId, at: iso(clock.now() + 1000), wakes: "task" }).waiterId, stuck);
      return true;
    } catch (err) {
      console.warn(`[loops] ${taskId}: could not arm a round about its checks: ${(err as Error).message}`);
      return false;
    }
  }

  function end(taskId: string, by: NonNullable<TaskLoopBody["endedBy"]>): boolean {
    const s = loops.get(taskId);
    if (!s || s.b.state === "ended") return false;
    if (s.settle !== undefined) clock.clearTimeout(s.settle);
    write(s, { state: "ended", endedBy: by });
    s.endedAt = clock.now();
    return true;
  }

  /**
   * It worked since (it reported, or set its own next look), whoever woke it: the round that couldn't start is
   * made up for. hel, 2026-12-29: two such turns ran, and it was still said to be late. A state alone is no
   * proof (a link that blinks makes a task hot and cold), and a round at a fixed time of day is owed until it runs.
   */
  function workedSince(s: State, at: number) {
    if (s.wakeFail && !s.b.at && at >= s.wakeFail.at) (s.wakeFail = undefined), (s.lastFire = at);
  }

  /**
   * How its wake went is known: nothing of it is on its way. The one place that says so, before anything else is
   * asked (is the loop on, is it held): paused meanwhile, it was never heard, and no round came again (D1229).
   */
  function arrived(taskId: string): State | undefined {
    const s = loops.get(taskId);
    if (s) s.sent = undefined;
    return s;
  }

  /** Someone's words reached the task after this (not a wake of its own). */
  function askedSince(taskId: string, at: number): boolean {
    return log
      .read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', limit: 400 }) // its own steps, however many, hide none
      .some((e) => Date.parse(e.ts) > at && saidBySomeone(e.body as Bodies["task_event"]));
  }

  // ---------- the Log ----------
  const onEvent = (e: LogEvent) => {
    if (stopped) return;
    if (e.kind === "waiter") {
      const w = e.body as Bodies["waiter"];
      if (!own(w)) return;
      const taskId = w.taskId!;
      const at = Date.parse(e.ts);
      if (w.state === "expired" || (w.state === "cancelled" && w.cantTell)) {
        const s = loops.get(taskId);
        if (s && kindOf(w) !== "timer") s.spent = true;
        return;
      }
      // D1253: the task ended this check itself: it is no promise of its loop any more, after a restart either.
      if (w.state === "cancelled" && e.origin === "task" && !w.replacedBy) {
        const s = loops.get(taskId);
        if (s?.b.look && s.b.state !== "ended" && JSON.stringify(s.b.look) === JSON.stringify(specOf(w, at).look)) write(s, { look: undefined });
        return;
      }
      if (w.state === "fired") {
        firedSeen.add(taskId);
        const s = loops.get(taskId);
        // A retry of a round that couldn't start keeps the round's own time (how late it is counts from it).
        if (s && !s.wakeFail) s.lastFire = at;
        if (s) s.sent = at;
        return;
      }
      if (w.state !== "armed" || arming || mine.has(w.waiterId)) return;
      // D711: a task that is one round of a Keep's own clock is never a loop: a stale loop
      // from before the rule is ended at once, and nothing starts one on a run task again.
      if (o.roundOf?.(taskId)) {
        const s0 = loops.get(taskId);
        if (s0?.b.state === "on") end(taskId, "condition");
        return;
      }
      let s = loops.get(taskId);
      if (s) workedSince(s, at);
      if (s && kindOf(w) !== "timer") s.spent = false; // the task armed a look of its own again
      // D970: a loop that was only a task's wait (ended `wait`) is no loop at all.
      const was = s?.b.endedBy === "wait" ? undefined : s;
      if (!was || was.b.state === "ended") {
        // Ended: it starts again only when someone asked the task to go on since (接着跑).
        if (was?.b.state === "ended" && !(was.endedAt !== undefined && askedSince(taskId, was.endedAt))) return;
        // A task that rests on its own timer again after one woke it, or whose brief says it repeats.
        // D970: a re-armed wait for something outside is the task's wait, never rounds.
        // D1229: one brought back after a Stop is the wait it was: nobody set it again.
        const rounds = firedSeen.has(taskId) && kindOf(w) === "timer" && !w.again;
        if (!was && !rounds && !repeatsIn(briefOf(taskId)) && !keepsGoing(taskId)) return;
        s = start(taskId, w, at, was ? was.b.by : rounds ? "rounds" : "brief");
      } else if (was.b.state === "on") {
        s = was;
        // D831 brief f: a file-driven schedule loop's `when` is the promise; the task's own waits
        // never re-pace it (an extra wake of its own is its doing, never a new rhythm).
        if (!s.b.at) {
          const spec = specOf(w, at);
          // The task's own pace, unless the person set one (its timers follow theirs, work.ts).
          const keepRhythm = s.b.rhythmBy === "user" && spec.everyMs !== undefined;
          const changed = (spec.everyMs !== undefined && spec.everyMs !== s.b.everyMs && !keepRhythm) || (spec.look && JSON.stringify(spec.look) !== JSON.stringify(s.b.look)) || w.reason !== s.b.reason;
          if (changed) write(s, { ...(keepRhythm ? {} : spec), reason: w.reason });
        }
      }
      // It rests on its next round: a card that a round's report ended comes back to it (hel, 06:01).
      if (s?.b.state === "on") queueMicrotask(() => rest(taskId, w.reason));
      return;
    }
    if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      const s = loops.get(b.taskId);
      if (!s || s.b.state === "ended") return;
      if (b.residency === "hot") {
        s.lastHot = Date.parse(e.ts);
        s.hotSince ??= s.lastHot;
      } else s.hotSince = undefined;
      if (GONE.has(b.attention)) return void end(b.taskId, "user");
      if (s.b.state !== "on") return;
      if (FINISHED.has(b.attention)) {
        // D1059: a task done while its loop was only its wait is done; the look is never re-armed.
        if (b.attention !== "failed" && onlyAWait(s.b)) return void end(b.taskId, "wait");
        // Ended by something other than the person (a crashed harness, a confirmed done): the
        // waiters cancel its waits on this same event; the next round comes back right after.
        const failed = b.attention === "failed";
        if (failed) (s.fails++, (s.failWhy = b.reason || s.failWhy));
        queueMicrotask(() => s.b.state === "on" && (ownWaits(b.taskId).length ? rest(b.taskId, s.b.reason) : (failed ? armNext(s, "failed") : armNext(s, "done", e.ts))));
        return;
      }
      // A turn is over: give the task a moment to arm its own next round, then make sure there is one.
      if (b.residency !== "hot") {
        if (s.settle !== undefined) clock.clearTimeout(s.settle);
        s.settle = clock.setTimeout(() => ((s.settle = undefined), ensure(s)), SETTLE_MS);
      }
      return;
    }
    if (e.kind === "report") {
      const r = e.body as Bodies["report"];
      const s = loops.get(r.taskId);
      if (!s || s.b.state !== "on") return;
      if (r.state === "failed") (s.fails++, (s.failWhy = r.summary.slice(0, 160)));
      else if (r.state === "done" || r.state === "progress") (s.fails = 0), (s.failWhy = undefined), workedSince(s, Date.parse(e.ts));
      // The end condition the person gave holds, as the task says: that is the loop's end.
      if (r.state === "done" && s.b.until) end(r.taskId, "condition");
      return;
    }
    if (e.kind === "decision_resolved") {
      const b = e.body as Bodies["decision_resolved"];
      const taskId = told.get(b.decisionId);
      if (!taskId) return;
      told.delete(b.decisionId);
      const to = moveOf.get(b.decisionId);
      moveOf.delete(b.decisionId);
      if (b.option === "hold" && b.by === "user") ((s) => s && (s.left = Date.parse(e.ts)))(loops.get(taskId));
      const theirs = b.by === "user" && log.head() + 1; // a default, or Ducter's own answer, is no word of theirs
      if (b.option === "go") to ? void move(taskId, to, theirs) : runNow(taskId, false, theirs);
    }
  };

  /** A stop said to the task itself since its last wake: then its done is the loop's end. */
  function stopSaid(taskId: string): boolean {
    const s = loops.get(taskId);
    const since = s?.lastFire ?? 0;
    const said = log
      .read({ stream: `task:${taskId}`, kinds: ["task_event"], text: '"role":"user"', limit: 400 })
      .filter((e) => Date.parse(e.ts) >= since && saidBySomeone(e.body as Bodies["task_event"]))
      .map((e) => String((e.body as Bodies["task_event"]).text ?? ""));
    return said.some((t) => saysStop(t) && !/^(到时间了|It's time)/.test(t));
  }

  // ---------- the watchdog ----------
  /** Its computer is another one, and connected right now: never said to be asleep from what was true earlier. */
  function linked(taskId: string): boolean {
    const on = tasks.get(taskId)?.place.device;
    return !!on && on !== "local" && !!o.workers?.()?.link(on)?.online();
  }

  /**
   * "It catches up as soon as it's back", kept: not at the next try, up to ten minutes later. A restart of
   * Ducter itself is enough for a round to miss its computer by seconds.
   */
  function catchUp(s: State) {
    const taskId = s.b.taskId;
    if (!s.wakeFail?.asleep || limitWait(taskId)) return;
    if (!linked(taskId)) return void (s.wakeFail.away = true);
    if (s.wakeFail.caught && !s.wakeFail.away) return; // it stayed there and still wouldn't start: the ordinary tries
    if (tasks.get(taskId)?.residency === "hot") return; // it is at work
    if (tasks.get(taskId)?.attention === "needs_you" || tasks.pendingDecisions(taskId).length) return; // it asks the person
    const now = clock.now();
    if (s.wakeFail.caught && now - s.wakeFail.caught < RETRY_WAKE_MS) return; // a link that blinks
    if (s.sent && now - s.sent < RETRY_WAKE_MS) return; // a wake is on its way there
    (s.wakeFail.caught = now), (s.wakeFail.away = false);
    // The ordinary retry, brought forward. Not runNow: that is the person's word (it lifts a pause) and
    // forgets the failure, so a computer that only blinks would never be said to be away.
    const retries = ownWaits(taskId).filter((w) => forcedWakes.has(w.waiterId));
    const w = armOwn({ reason: s.b.reason, taskId, at: iso(now + 1000), wakes: "task" });
    forcedWakes.add(w.waiterId);
    for (const v of retries) waiters.cancel(v.waiterId, { by: "system", replacedBy: w.waiterId });
  }

  function healthOf(s: State): OngoingHealth | undefined {
    const b = s.b;
    if (b.state !== "on") return undefined;
    const now = clock.now();
    const c = tasks.get(b.taskId);
    if (!c) return undefined;
    const lim = limitWait(b.taskId);
    if (lim) return { state: "late", why: "quota", ...(lim.at ? { resetsAt: lim.at } : {}) };
    const grace = graceOf(b.everyMs);
    if (s.wakeFail && !(c.residency === "hot" && c.attention === "working" && (s.hotSince ?? 0) > s.wakeFail.at) && now - s.wakeFail.at >= 0) {
      const lateMin = Math.round((now - (s.lastFire ?? s.wakeFail.at)) / MIN);
      if (lateMin * MIN >= grace) {
        // D429: asleep, and another computer is awake to take it: that is the one fix.
        const asleep = s.wakeFail.asleep && !linked(b.taskId);
        const to = asleep ? o.where?.awake(b.taskId) : undefined;
        return { state: "late", why: asleep ? "asleep" : "lost", lateMin, ...(s.wakeFail.dev ? { detail: s.wakeFail.dev } : {}), ...(to ? { fix: "move" as const, moveTo: to } : { fix: "run_now" as const }) };
      }
    }
    // D481: a round that only runs long is no health of its own (the partner looks: lookLong).
    if (s.fails >= FAILS_TO_TELL) return { state: "failing", why: "failed", fails: s.fails, ...(s.failWhy ? { detail: s.failWhy } : {}), fix: "run_now" };
    // Shown only for a real stop by mistake (when it stopped is known), not a round re-armed after a restart.
    const back = b.back?.stoppedAt && now - Date.parse(b.back.at) < BACK_SHOWN_MS ? b.back : undefined;
    if (back) return { state: "back", ...(back.stoppedAt ? { since: back.stoppedAt } : {}) };
    return undefined;
  }

  function tell(s: State, h: OngoingHealth) {
    const now = clock.now();
    if (s.told && now - s.told < 12 * HOUR) return;
    if (s.left && (s.lastHot ?? 0) <= s.left) return; // D1292: they left it so, and no round has run since: nothing new to say
    if (tasks.pendingDecisions(s.b.taskId).length) return; // it already asks (the runner's "asleep" card)
    if ([...told.values()].includes(s.b.taskId)) return;
    // D999 (hel, 2026-12-11 02:26: "该 10:10 跑一轮…还没开始" with Run now, default hold, on the
    // release run's owner while a colleague waited in its thread): a round that is late for no known
    // reason on a computer that is awake is started once by Ducter itself, as the person's Run now
    // would; only a round still late after that is said with the card. Asleep (Run now can't help,
    // or a move is the person's) and failing rounds are said as before.
    const caught = h.why === "lost" ? s.wakeFail?.caught : undefined;
    if (caught && now - caught < RETRY_WAKE_MS) return; // it was just tried, its computer being back
    if (!caught && h.state === "late" && h.why === "lost" && h.fix === "run_now" && (!s.selfRan || now - s.selfRan >= 12 * HOUR)) {
      s.selfRan = now;
      // A journal line only: a mend of class round hands a long round to the partner (lookLong), not this.
      console.warn(`[loops] ${s.b.taskId}: a round due at ${hm(s.lastFire ?? now)} hadn't started; started it now`);
      runNow(s.b.taskId, true);
      return;
    }
    if (s.selfRan && now - s.selfRan < graceOf(s.b.everyMs)) return; // D999: its own try gets the grace to start
    const w = words(W, lang());
    const title = titleOf(s.b.taskId);
    let question: string;
    if (h.state === "failing") question = fill(w.failing, { title, n: String(h.fails ?? FAILS_TO_TELL), why: (h.detail ?? "").replace(/[。.！!]+$/, "") });
    else {
      const dev = h.detail;
      const why = h.why !== "asleep" ? w.unknown : dev && h.moveTo ? fill(w.asleepMove, { dev, to: h.moveTo.name }) : dev ? fill(w.asleep, { dev }) : w.asleepAny;
      question = fill(w.late, { title, due: hm(s.lastFire ?? now), min: String(h.lateMin ?? 0), why });
    }
    s.told = now;
    const decisionId = `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    told.set(decisionId, s.b.taskId);
    toldAs.set(decisionId, h.state);
    // D429: asleep with another computer awake: Go moves it there (the person's tap is the go); else Go runs a round now.
    const move = h.fix === "move" && h.moveTo ? h.moveTo.device : undefined;
    if (move) moveOf.set(decisionId, move);
    log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId, question, goLabel: move ? w.move : w.runNow, defaultOption: "hold", reversible: true, loop: { taskId: s.b.taskId, ...(move ? { move } : {}) } } });
  }

  /** D481: the watchdog's cards whose moment passed (the round started, a round worked, the loop or its task ended) close by themselves. */
  function settleTold() {
    for (const [decisionId, taskId] of [...told]) {
      const s = loops.get(taskId);
      const c = tasks.get(taskId);
      const h = s && s.b.state === "on" && c && !GONE.has(c.attention) ? healthOf(s) : undefined;
      const as = toldAs.get(decisionId);
      if (h && (h.state === "late" || h.state === "failing") && (!as || as === h.state)) continue;
      told.delete(decisionId);
      toldAs.delete(decisionId);
      moveOf.delete(decisionId);
      log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId, option: "hold", by: "ended", settled: true } });
    }
  }

  /**
   * D481: a round going on past its look budget is handed to the partner with its facts (a `mend`
   * of class "round"): it looks at the steps and judges. Once a round, then at most every LOOK_AGAIN_MS.
   */
  function lookLong(s: State) {
    const c = tasks.get(s.b.taskId);
    if (!c || !s.lastFire || !(c.attention === "working" || c.attention === "queued") || (s.lastHot ?? 0) < s.lastFire) return;
    const now = clock.now();
    if (now - s.lastFire <= lookAfterOf(s.b.everyMs)) return;
    if (s.looked && s.looked.round === s.lastFire && now - s.looked.at < LOOK_AGAIN_MS) return;
    s.looked = { round: s.lastFire, at: now };
    const attempt = log.read({ stream: `task:${s.b.taskId}`, kinds: ["mend"], limit: 200 }).length + 1;
    log.append({ stream: `task:${s.b.taskId}`, origin: "system", kind: "mend", body: { taskId: s.b.taskId, cls: "round", rung: "rethink", attempt, tried: [], state: "ok", round: roundFacts(log, waiters, s.b.taskId, s.lastFire, s.b.everyMs, s.b.reason) } });
  }

  function sweep() {
    if (stopped) return;
    let one = false; // D1253: a minute apart, so a start after hours away doesn't wake them all at once
    for (const s of loops.values()) {
      if (s.b.state !== "on") continue;
      ensure(s);
      one ||= roundForStuck(s);
      catchUp(s);
      const h = healthOf(s);
      if (h && (h.state === "late" || h.state === "failing") && h.why !== "quota") tell(s, h);
      lookLong(s);
    }
    settleTold();
  }

  /** own: Ducter's own try (D999), not the person's tap. */
  function runNow(taskId: string, own = false, said: number | false = false): boolean {
    const s = loops.get(taskId);
    if (!s || s.b.state === "ended") return false;
    const c = tasks.get(taskId);
    if (!c || GONE.has(c.attention)) return false;
    if (c.residency === "hot" && c.attention === "working") return true; // a round is going now
    if (s.b.state === "paused") return false;
    o.asked?.(taskId);
    const before = ownWaits(taskId);
    rest(taskId, s.b.reason);
    s.wakeFail = undefined;
    // The round now is its own timer, due at once; the next one follows from it.
    const w = armOwn({ reason: s.b.reason, taskId, at: iso(clock.now() + 1000), wakes: "task", ...(said ? { said } : {}) });
    forcedWakes.add(w.waiterId);
    for (const v of before) waiters.cancel(v.waiterId, { by: own ? "system" : "user", replacedBy: w.waiterId });
    return true;
  }

  /** D429: the person tapped 换到醒着的电脑上跑: the task moves (task_switch's move, its saved progress), then its round runs there now. */
  async function move(taskId: string, device: string, said: number | false = false): Promise<{ ok: boolean; message?: string }> {
    const s = loops.get(taskId);
    if (!s || s.b.state === "ended") return { ok: false, message: "It doesn't run in rounds." };
    if (!o.where) return { ok: false, message: "Moving a task to another computer isn't available here." };
    const r = await o.where.move(taskId, device).catch((err: Error) => ({ ok: false, message: err.message }));
    if (!r.ok) return r;
    s.wakeFail = undefined;
    runNow(taskId, false, said);
    return { ok: true };
  }

  // ---------- rebuild ----------
  const firedAt = new Map<string, number>();
  const ownFires = new Map<string, number>();
  const lastOwnEnd = new Map<string, { state: string; ts: string; origin: string; w: Bodies["waiter"] }>();
  const hotAt = new Map<string, number>();
  const att = new Map<string, string>();
  const failsOf = new Map<string, { n: number; why: string }>();
  const lastArmed = new Map<string, { ts: string; w: Bodies["waiter"] }>();
  const leftAt = new Map<string, number>(); // D1292: a card of the watchdog's answered Not now
  const lookedAt = new Map<string, number>(); // D481: the latest long-round hand-over per task
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["task_loop", "waiter", "task_state", "decision", "decision_resolved", "report", "mend"] })) {
    if (e.kind === "mend") {
      const m = e.body as Bodies["mend"];
      if (m.cls === "round") lookedAt.set(m.taskId, Date.parse(e.ts));
    } else if (e.kind === "task_loop") {
      const b = e.body as TaskLoopBody;
      const prev = loops.get(b.taskId);
      loops.set(b.taskId, prev ? { ...prev, b } : { b, fails: 0 });
      if (b.state === "ended") loops.get(b.taskId)!.endedAt = Date.parse(e.ts);
    } else if (e.kind === "waiter") {
      const w = e.body as Bodies["waiter"];
      if (!own(w)) continue;
      if (w.state === "fired") firedAt.set(w.taskId!, Date.parse(e.ts)), ownFires.set(w.taskId!, (ownFires.get(w.taskId!) ?? 0) + 1), firedSeen.add(w.taskId!);
      lastOwnEnd.set(w.taskId!, { state: w.state, ts: e.ts, origin: e.origin, w });
      if (w.state === "armed") lastArmed.set(w.taskId!, { ts: e.ts, w });
    } else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      att.set(b.taskId, b.attention);
      if (b.residency === "hot") hotAt.set(b.taskId, Date.parse(e.ts));
    } else if (e.kind === "decision") {
      const d = e.body as Bodies["decision"];
      if (d.loop?.taskId) told.set(d.decisionId, d.loop.taskId);
      if (d.loop?.move) moveOf.set(d.decisionId, d.loop.move);
    } else if (e.kind === "report") {
      // Failed rounds in a row, across a restart.
      const r = e.body as Bodies["report"];
      if (r.state === "failed") failsOf.set(r.taskId, { n: (failsOf.get(r.taskId)?.n ?? 0) + 1, why: r.summary.slice(0, 160) });
      else if (r.state === "done" || r.state === "progress") failsOf.delete(r.taskId);
    } else if (((r) => r.option === "hold" && r.by === "user" && told.has(r.decisionId))(e.body as Bodies["decision_resolved"])) {
      const { decisionId } = e.body as Bodies["decision_resolved"];
      leftAt.set(told.get(decisionId)!, Date.parse(e.ts));
      told.delete(decisionId), moveOf.delete(decisionId);
    } else told.delete((e.body as Bodies["decision_resolved"]).decisionId), moveOf.delete((e.body as Bodies["decision_resolved"]).decisionId);
  }
  for (const [taskId, s] of loops) {
    const end = lastOwnEnd.get(taskId);
    if (end && kindOf(end.w) !== "timer" && (end.state === "expired" || (end.state === "cancelled" && end.w.cantTell))) s.spent = true;
    s.lastFire = firedAt.get(taskId);
    s.left = leftAt.get(taskId);
    s.lastHot = hotAt.get(taskId);
    if (failsOf.has(taskId)) (s.fails = failsOf.get(taskId)!.n), (s.failWhy = failsOf.get(taskId)!.why);
    const looked = lookedAt.get(taskId);
    if (looked !== undefined && s.lastFire !== undefined && looked >= s.lastFire) s.looked = { round: s.lastFire, at: looked };
  }
  // Loops from before D427: a task that kept going in rounds has no record yet. Kept now; one that
  // a round's "done" (or a failure) stopped within the last week comes back, said once.
  const revived: { s: State; stoppedAt: string }[] = [];
  for (const [taskId, last] of lastOwnEnd) {
    if (loops.has(taskId)) continue;
    // D711: never a loop on a task that is one round of a Keep's own clock.
    if (o.roundOf?.(taskId)) continue;
    const fires = ownFires.get(taskId) ?? 0;
    if (fires < 2 && !(fires >= 1 && repeatsIn(briefOf(taskId)))) continue;
    const a = att.get(taskId);
    if (!a || GONE.has(a)) continue;
    // Its rhythm from its last own wait as it was armed (at minus when).
    const arm = lastArmed.get(taskId) ?? { ts: last.ts, w: last.w };
    // D970: waits for something outside, woken more than once, are a task waiting.
    if (kindOf(arm.w) !== "timer" && !repeatsIn(briefOf(taskId)) && !keepsGoing(taskId)) continue;
    const s = start(taskId, arm.w, Date.parse(arm.ts), "rounds");
    s.lastFire = firedAt.get(taskId);
    s.left = leftAt.get(taskId);
    s.lastHot = hotAt.get(taskId);
    if (failsOf.has(taskId)) (s.fails = failsOf.get(taskId)!.n), (s.failWhy = failsOf.get(taskId)!.why);
    // Stopped by the task's card ending (its wait cancelled with no one's word), not by the person.
    const byFinish = last.state === "cancelled" && !last.w.replacedBy && last.origin === "waiter" && !last.w.unmet;
    if (FINISHED.has(a) && byFinish && clock.now() - Date.parse(last.ts) <= REVIVE_WITHIN_MS) revived.push({ s, stoppedAt: last.ts });
  }
  // D970: a loop read from rounds that were only a task's wait for something outside
  // (hel, 2026-12-10, e3hcw6by: "#13279 的 Tide 自动合并或 PR 关闭", by "rounds", a look and no rhythm,
  // a brief that never said it repeats) was never the person's promise. It ends as `wait`, quietly:
  // the task's own wait stays armed and wakes it as any wait does; its Keep goes (keeps.ts).
  for (const [taskId, s] of loops) {
    const b = s.b;
    if (!onlyAWait(b)) continue;
    write(s, { state: "ended", endedBy: "wait" });
    s.endedAt = clock.now();
  }
  const unsubscribe = log.subscribe(onEvent);

  const settleStart = clock.setTimeout(() => {
    if (stopped) return;
    for (const { s, stoppedAt } of revived) {
      const next = armNext(s, "restart", stoppedAt);
      const w = words(W, lang());
      log.append({ stream: `task:${s.b.taskId}`, origin: "system", kind: "subject_info", body: { taskId: s.b.taskId, text: fill(w.back, { title: titleOf(s.b.taskId), at: hm(Date.parse(stoppedAt)), next: next ? hm(Date.parse(next)) : "" }) } });
    }
    for (const s of loops.values()) if (s.b.state === "on" && !revived.some((r) => r.s === s)) ensure(s, "restart");
    tick();
  }, SETTLE_MS);
  let sweeper: unknown;
  const tick = () => {
    if (stopped) return;
    sweep();
    sweeper = clock.setTimeout(tick, SWEEP_MS);
  };

  return {
    keeps(taskId) {
      const s = loops.get(taskId);
      if (!s || s.b.state !== "on") return false;
      if (s.b.until) return false; // its done means the end condition the person gave holds
      // D1059: only the task's wait: its done is the task's, and the loop ends quietly (D970 (2)).
      if (onlyAWait(s.b)) {
        end(taskId, "wait");
        return false;
      }
      if (stopSaid(taskId)) {
        end(taskId, "user");
        return false;
      }
      return true;
    },
    waitsOwn: (taskId) => ownWaits(taskId).filter((v) => !mine.has(v.waiterId)).map((v) => v.reason),
    isRound: (w) => ((b) => !!b && b.state !== "ended" && kindOf(w) === "timer" && own(w, b.taskId) && w.reason === b.reason)(w.taskId ? loops.get(w.taskId)?.b : undefined),
    get: (taskId) => loops.get(taskId)?.b,
    all: () => [...loops.values()].filter((s) => s.b.state !== "ended").map((s) => s.b),
    ever: () => [...loops.values()].map((s) => s.b),
    health: (taskId) => {
      const s = loops.get(taskId);
      return s ? healthOf(s) : undefined;
    },
    rhythm: (taskId) => {
      const s = loops.get(taskId);
      return s?.b.state === "on" && s.b.rhythmBy === "user" ? s.b.everyMs : undefined;
    },
    every(taskId, minutes, _by, said = false) {
      const s = loops.get(taskId);
      if (!s || s.b.state === "ended") return { ok: false, message: "It doesn't run in rounds." };
      const m = Math.round(Number(minutes));
      if (!Number.isFinite(m) || m < 5 || m > 7 * 24 * 60) return { ok: false, message: "A rhythm is between 5 minutes and a week." };
      if (s.b.look) return { ok: false, message: "It runs when something changes, not on a clock." };
      // D831 brief f: a change of its `when` to a rhythm is a change of the same wake: the schedule drops, the rhythm takes over.
      if (s.b.at) write(s, { at: undefined, atWords: undefined });
      write(s, { everyMs: m * MIN, rhythmBy: "user" });
      if (s.b.state !== "on") return { ok: true };
      // The round waiting now moves to the new rhythm, counted from its last wake (or now).
      const cur = ownWaits(taskId).find((v) => kindOf(v) === "timer");
      const from = s.lastFire ?? clock.now();
      const due = Math.max(clock.now() + MIN, from + m * MIN);
      if (cur || !tasks.get(taskId) || tasks.get(taskId)!.residency !== "hot") {
        const w = armOwn({ reason: s.b.reason, taskId, at: iso(due), wakes: "task", ...(said ? { said } : {}) });
        if (cur) waiters.cancel(cur.waiterId, { by: "user", replacedBy: w.waiterId });
      }
      return { ok: true, nextAt: iso(due) };
    },
    /**
     * D831 brief f: a file-driven Auto's `when`, or a change of it: its rounds wake on the schedule's
     * firings (days, window, clock, zone). A change from a plain rhythm drops the rhythm.
     */
    schedule(taskId, at, atWords) {
      const c = tasks.get(taskId);
      if (!c || GONE.has(c.attention)) return false;
      let s = loops.get(taskId);
      if (!s || s.b.state === "ended") {
        s = { b: { taskId, state: "on", reason: atWords ?? describeTrigger(at, lang()), since: iso(clock.now()), by: "brief" }, fails: 0 };
        loops.set(taskId, s);
      }
      const words = atWords ?? describeTrigger(at, lang());
      s.wakeFail = undefined;
      s.spent = false;
      write(s, { ...(s.b.state !== "on" ? { state: "on" as const } : {}), reason: words, at: { ...at }, atWords: words, everyMs: undefined, look: undefined, rhythmBy: undefined });
      const cur = ownWaits(taskId).find((v) => kindOf(v) === "timer");
      armNext(s);
      // D831 brief f (item 1): the change's next wake follows the new `when`; an old timer never wakes it first.
      if (cur) waiters.cancel(cur.waiterId, { by: "system" });
      return true;
    },
    /** D831 brief f: start a task in rounds from its file: a plain rhythm, or the full `when`. */
    startFile(taskId, o) {
      const c = tasks.get(taskId);
      if (!c || GONE.has(c.attention)) return false;
      const words = o.atWords ?? (o.at ? describeTrigger(o.at, lang()) : "each round on its when");
      let s = loops.get(taskId);
      if (!s || s.b.state === "ended") {
        s = { b: { taskId, state: "on", reason: words, since: iso(clock.now()), by: "brief" }, fails: 0 };
        loops.set(taskId, s);
      }
      s.wakeFail = undefined;
      s.spent = false;
      write(s, {
        ...(s.b.state !== "on" ? { state: "on" as const } : {}),
        reason: words,
        ...(o.at
          ? { at: { ...o.at }, atWords: words, everyMs: undefined, look: undefined, rhythmBy: undefined }
          : { everyMs: Math.max(MIN, o.everyMs ?? 45 * MIN), at: undefined, atWords: undefined, look: undefined }),
      });
      // The first firing (or, when the person's zone isn't known yet, the sweep's next pass).
      armNext(s);
      return true;
    },
    setUntil(taskId, until) {
      const s = loops.get(taskId);
      if (!s || s.b.state === "ended") return false;
      write(s, { until: until.trim() || undefined });
      return true;
    },
    pause(taskId, stop) {
      const s = loops.get(taskId);
      if (!s || s.b.state !== "on") return false;
      write(s, { state: "paused", ...(stop ? { stop } : {}) });
      return true;
    },
    resume(taskId, said = false) {
      const s = loops.get(taskId);
      if (!s || s.b.state !== "paused") return false;
      if (said) o.asked?.(taskId);
      write(s, { state: "on", stop: undefined });
      s.said = said || undefined; // the round it arms was asked for then
      clock.setTimeout(() => ensure(s), SETTLE_MS);
      return true;
    },
    end: (taskId, by) => end(taskId, by),
    runNow: (taskId, said) => runNow(taskId, false, said),
    move,
    woke(taskId) {
      const s = arrived(taskId);
      if (s?.wakeFail) (s.wakeFail = undefined), (s.lastFire = clock.now());
    },
    wakeFailed(taskId, error, said) {
      const s = arrived(taskId);
      if (!s || s.b.state !== "on") return;
      if (o.held?.(taskId)) {
        rest(taskId, s.b.reason);
        if (!ownWaits(taskId).length) armNext(s);
        return;
      }
      const c = tasks.get(taskId);
      const on = c?.place.device && c.place.device !== "local" ? c.place.device : "local";
      const dev = on !== "local" ? o.workers?.()?.link(on) : undefined;
      const asleep = !!dev && !dev.online();
      // D429: the computer by its name wherever it is known (a worker's link, else the home's list; the home itself too).
      const name = dev?.name ?? o.where?.nameOf(on);
      s.wakeFail = { ...s.wakeFail, at: s.wakeFail?.at ?? clock.now(), error: error.slice(0, 200), asleep: asleep || /asleep|offline|can't be reached|unreachable|not connected|睡着|连不上/i.test(error), ...(name ? { dev: name } : {}) };
      // Try again soon: the one catch-up round when it can start (a single timer, never a burst).
      const before = ownWaits(taskId).filter((v) => kindOf(v) === "timer"); // its checks go on beside the retry (D1253)
      rest(taskId, s.b.reason);
      try {
        const w = armOwn({ reason: s.b.reason, taskId, at: iso(clock.now() + RETRY_WAKE_MS), wakes: "task", ...(said ? { said } : {}) });
        forcedWakes.add(w.waiterId);
        for (const v of before) waiters.cancel(v.waiterId, { by: "system", replacedBy: w.waiterId });
      } catch {
        // its next sweep arms it
      }
    },
    skipped(taskId) {
      const s = arrived(taskId);
      if (!s || s.b.state !== "on" || stopped) return;
      if (!ownWaits(taskId).length) armNext(s);
    },
    forced: (waiterId) => forcedWakes.delete(waiterId),
    isForced: (waiterId) => forcedWakes.has(waiterId),
    stuckOf: (waiterId) => stuckRounds.get(waiterId),
    sweep,
    stop() {
      stopped = true;
      unsubscribe();
      clock.clearTimeout(settleStart);
      if (sweeper !== undefined) clock.clearTimeout(sweeper);
      for (const s of loops.values()) if (s.settle !== undefined) clock.clearTimeout(s.settle);
    },
  };
}
