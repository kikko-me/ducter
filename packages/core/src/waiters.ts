// Waiters (D28, D112): a wait that wakes someone when its condition comes true.
//   timer  `at` is due (wait_until).
//   check  a small read-only command, run on a schedule where the task works; no model turn per
//          look (protocol/src/checks.ts). "PR #1592's CI passes": gh pr checks … --json state.
//   event  new items from a connection's trigger (OpenConnector Provider Triggers), with the
//          checkpoint kept here, never in a model.
//   judge  a check or event plus a yes/no question a cheap model answers over what was fetched,
//          only when what was fetched changed, and at most once per judgeMinMs.
//   change a watch (D245): a read-only look diffed by code, no model. D954 (#582): it may
//          carry a judge, asked only over the items that are new or updated (a "no" marks them
//          seen and nothing wakes), and a window of hours it looks in (none outside them).
// `waiter {state:"armed"}` arms it; core appends "fired" (met), "expired" (past `until`) or
// "cancelled". D145: a wait that can no longer come true (a check's failWhen holds, or the partner
// cancels it with why) ends "cancelled" with `unmet`, its reason in the user's words; such a
// task-less wait, or one that expired, can be re-armed as it was (rearm: 接着等 / Keep waiting). A look is logged (`waiter_look`, on the task's stream or `waiter:<id>`) only when
// what it saw changed. Errors back off
// by doubling up to 30 min. Everything is rebuilt from the Log on start, so armed waiters survive
// a restart; overdue timers fire at once, checks look again soon (staggered).
import { endedUnmet, PARTNER_WAIT_UNTIL_MS, TASK_WAIT_UNTIL_MS, type Attention, type Bodies, type CheckSpec, type EventSpec, type LogEvent, type Origin, type WaiterView, type WatchBaseline, type WatchSpec } from "@ducter/protocol";
import { describeChange, diffWatch, itemsFor, snapshot, validateWatch } from "@ducter/protocol/src/watch.ts";
import type { GoalPart, WatchWindow } from "@ducter/protocol";
import { validateWindow, windowOpensIn } from "./schedule.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { DEFAULT_EVERY_MS, MAX_BACKOFF_MS, MIN_EVERY_MS, validateCheck } from "@ducter/protocol/src/checks.ts";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { realClock, type Clock } from "./clock.ts";
import type { TriggerRead } from "./connections.ts";
import { langOfText } from "./lang.ts";
import { createWaitSince } from "./wait-since.ts";
import { words } from "@ducter/protocol";

/** D483: a task-less wait whose look can't be read ends unmet, said in the wait's language. */
const CANT_TELL = { zh: { unmet: "查看的结果读不出来" }, en: { unmet: "its look couldn't be read" } };

/** What Ducter before D1251 (a link that failed) and D1268 (no answer in time) wrote: its own words, on records from then only. */
const LINK_WORDS = /^the look can't run: (.+ (is not connected|can't be reached|didn't answer check in \d+ s)|timed out after \d+ s)$/;

/** D1268: looks in a row without an answer in time, and for how long, before whoever waits is told. */
const SLOW_LOOKS = 6;
const SLOW_MS = 60 * 60_000;

/** D1270: how long GitHub must keep us waiting before a person is told. */
const REST_SAID_MS = 10 * 60_000;

const FINISHED: Attention[] = ["done", "failed", "dropped", "superseded"];
const MAX_DELAY = 2 ** 31 - 1;
const JUDGE_MIN_MS = 10 * 60_000;
const JUDGE_DATA_MAX = 6000;

/** A cheap model's yes/no over fetched data (core/src/judge.ts). */
export interface Verdict {
  met: boolean;
  reason: string;
  progress?: "better" | "same" | "worse";
  done?: number;
  left?: number;
  /** D1175: a goal's parts, when asked for. */
  parts?: GoalPart[];
  /** D1175: the report asks someone else to do or pass on something. */
  asks?: boolean;
}
/** `parts` (D1175): a goal is judged part by part: [] the first time, then the same list again. */
export type Judge = (q: { condition: string; question: string; data: string; previous?: string; parts?: GoalPart[]; /** D1192: what the person has said about the work, newest first. */ said?: { at: string; text: string; own: boolean }[] }) => Promise<Verdict>;

export interface ArmInput {
  reason: string;
  taskId?: string;
  decisionId?: string;
  routineId?: string;
  at?: string;
  /** D267: a task's own timer wakes the task (taskId), not the partner. */
  wakes?: "task";
  /** Where in the Log the person asked for it (D1229). */
  said?: number;
  /** D1253: the task set it itself: it may end it. */
  setBy?: "task";
  /** D297: the timer is a wait on the agent's usage limit (core/src/limits.ts). */
  limit?: Bodies["waiter"]["limit"];
  check?: CheckSpec;
  event?: EventSpec;
  judge?: string;
  everyMs?: number;
  until?: string;
  held?: boolean;
  leftUnsure?: string;
  /** D245: a change watch (kind "change"), and what it saw last when it is re-armed. */
  watch?: WatchSpec;
  baseline?: WatchBaseline;
  /** D954: a change watch looks only inside these hours. */
  window?: WatchWindow;
  /** D145: what to say if it can no longer come true (check.failWhen), in the user's words. */
  unmetSays?: string;
}

/** D1253: a check that has seen the same for `hours`. */
export type StuckWait = { id: string; reason: string; saw: string; hours: number };

export interface Waiters {
  /** Appends an armed waiter; core schedules it. Throws with a plain reason when it can't. */
  arm(input: ArmInput): Bodies["waiter"];
  /** Looks now (Look now), instead of at the next scheduled time. */
  look(waiterId: string): Promise<boolean>;
  /** unmet: it can't come true, and why in the user's words (D145); by: who cancelled it. */
  cancel(waiterId: string, why?: { unmet?: string; by?: Origin; replacedBy?: string; stop?: number }): boolean;
  /** D145: 接着等 / Keep waiting: arms a wait that ended unmet again, as it was. */
  rearm(waiterId: string): boolean;
  /** One look of a check or event, outside any waiter: the dry run on a proposal card. */
  dryRun(input: { check?: CheckSpec; event?: EventSpec; judge?: string; watch?: WatchSpec; reason: string; taskId?: string }): Promise<{ met: boolean; summary: string }>;
  views(): WaiterView[];
  /** D145: task-less waits that ended unmet on the given day (toDateString), newest first. */
  missed(day?: string): (Bodies["waiter"] & { endedAt: string })[];
  /**
   * D1251: the last wait of each task, where it ended only because its computer dropped out for a moment (as Ducter
   * before that took it), with its place in the Log. Read once, at the start.
   */
  cutShort(): { w: Bodies["waiter"]; seq: number }[];
  /** D1253: a task's checks that have seen the same for at least `ms`: maybe they can't come true any more. */
  stuck(taskId: string, ms: number): StuckWait[];
  setJudge(j: Judge | undefined): void;
  stop(): void;
}

export interface WaiterDeps {
  log: LogStore;
  clock?: Clock;
  /** Runs a check where it belongs (the task's device and place); default: refuses. */
  /** `fresh` (D1270): a person asked to look now. */
  check?: (spec: CheckSpec, w: { taskId?: string; fresh?: boolean }) => Promise<CheckResult>;
  /** A time as the person reads it. */
  clockSaid?: (ms: number) => string;
  readEvent?: (spec: EventSpec, checkpoint: unknown) => Promise<TriggerRead>;
  /** D245: one look of a change watch (files, a command, a URL, an app's reading tool). */
  fetchWatch?: (spec: WatchSpec, w: { taskId?: string; fresh?: boolean }) => Promise<{ ok: true; data: unknown } | { ok: false; error: string; limited?: string }>;
  judge?: Judge;
  minEveryMs?: number; // tests lower the 60 s floor
  judgeMinMs?: number;
  /** Delay before the first look after a restart, per waiter (staggered); default 2 s. */
  restartLookMs?: number;
  /** D982: a timer that is due: how long to hold it first (its task waits on a person),
   *  or undefined to fire it now. A timer is held once; when the hold ends it fires (the safety wake), unless the task is paused (D1164): it waits as long as that. */
  hold?: (w: Bodies["waiter"], again?: boolean) => number | undefined;
  /** A look that ran and found it not over yet; since: when the wait began. */
  looked?: (w: Bodies["waiter"], since?: string) => void;
}

const newId = () => "w_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
const clip = (s: string, n = 200) => (s.length <= n ? s : s.slice(0, n - 1) + "…");

interface Entry {
  w: Bodies["waiter"];
  timer?: unknown;
  deadline?: unknown;
  busy?: boolean;
  backoff: number;
  lastLookAt?: number;
  lastOk?: boolean;
  lastSummary?: string;
  lastReadable?: string; // D483: what the last look that could be evaluated saw
  rests?: { since: number; until: number }; // D1270: GitHub gives no answer until then
  slow?: { n: number; since: number }; // D1268: looks in a row that got no answer in time
  lastKey?: string; // ok|met|summary of the last logged look
  keyAt?: number; // D1253: since when a look sees that
  looks: number;
  changes: number;
  nextLookAt?: number;
  lastMet: boolean;
  judgedHash?: string;
  judgedMet?: boolean;
  judgedReason?: string;
  lastJudgeAt?: number;
  checkpoint?: unknown;
  armedAt?: string; // when it was armed: the start of its deadline groove
  held?: boolean; // D982: a timer already held once (its task waits on a person): it fires next
  baseline?: WatchBaseline; // D245: a change watch's last look
}

/**
 * Whom a wait wakes (D1229), the one place it is answered: the task (its own wait, its rounds, its agent's limit), or
 * else the person or the partner. A time set about a task is a reminder unless it says `wakes: "task"`; a routine's
 * watch starts its routine. What a Stop holds, and whether a task rests on something, is asked of this.
 */
export const wakesTask = (w: Pick<Bodies["waiter"], "taskId" | "wakes" | "routineId" | "check" | "event" | "watch" | "judge" | "kind">, taskId?: string): boolean =>
  !!w.taskId && (!taskId || w.taskId === taskId) && !w.routineId && (kindOf(w) !== "timer" || w.wakes === "task");

/** What a task's card says it waits for: its own wait, or else a reminder about it, unless they left it stopped (nothing of its own comes then). */
export const waitShown = <W extends Parameters<typeof wakesTask>[0] & { state: string; at?: string; waiterId?: string }>(ws: readonly W[], taskId: string, left: () => boolean): W | undefined => {
  // The same order as every screen's (store.ts waiterFor): what is said of a wait is said of the one that is shown.
  const armed = ws.filter((w) => w.state === "armed" && w.taskId === taskId).sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || (a.waiterId ?? "").localeCompare(b.waiterId ?? ""));
  return armed.find((w) => wakesTask(w)) ?? (armed.length && !left() ? armed[0] : undefined);
};

export function kindOf(w: Pick<Bodies["waiter"], "kind" | "check" | "event" | "judge" | "watch">): NonNullable<Bodies["waiter"]["kind"]> {
  if (w.kind) return w.kind;
  if (w.watch) return "change";
  if (w.judge) return "judge";
  if (w.event) return "event";
  if (w.check) return "check";
  return "timer";
}

export function createWaiters(opts: WaiterDeps): Waiters {
  const { log } = opts;
  const clock = opts.clock ?? realClock;
  const minEvery = opts.minEveryMs ?? MIN_EVERY_MS;
  const judgeMin = opts.judgeMinMs ?? JUDGE_MIN_MS;
  let judge = opts.judge;
  const armed = new Map<string, Entry>();
  const ended = new Map<string, { w: Bodies["waiter"]; at: string }>(); // D145: ended unmet, re-armable
  let stopped = false;

  const clear = (a: Entry) => {
    if (a.timer !== undefined) clock.clearTimeout(a.timer);
    if (a.deadline !== undefined) clock.clearTimeout(a.deadline);
    a.timer = a.deadline = undefined;
  };

  const close = (waiterId: string, state: "fired" | "cancelled" | "expired", observed?: string, why: { unmet?: string; by?: Origin; detail?: string; unsure?: boolean; replacedBy?: string; cantTell?: string; stop?: number } = {}) => {
    const a = armed.get(waiterId);
    if (!a) return;
    armed.delete(waiterId);
    clear(a);
    const body: Bodies["waiter"] = { ...a.w, state };
    const seen = observed ?? a.lastSummary;
    if (seen && (state !== "cancelled" || why.unmet)) body.observed = clip(seen);
    if (why.unmet?.trim()) body.unmet = clip(why.unmet.trim(), 160);
    if (a.baseline) body.baseline = a.baseline;
    if (why.detail) body.detail = clip(why.detail, 2000);
    if (why.unsure) body.unsure = true;
    if (why.replacedBy) body.replacedBy = why.replacedBy;
    if (why.stop) body.stop = why.stop;
    if (why.cantTell) body.cantTell = clip(why.cantTell, 300);
    log.append({ stream: "channel", origin: why.by ?? "waiter", kind: "waiter", body });
  };

  /** D982: a due timer fires, unless its task waits on a person: then it is held once. */
  const timerDue = (waiterId: string) => {
    const a = armed.get(waiterId);
    if (!a) return;
    const ms = opts.hold?.(a.w, a.held);
    if (ms !== undefined && ms > 0) {
      a.held = true;
      return void after(a, clock.now() + ms, () => timerDue(waiterId), "timer");
    }
    close(waiterId, "fired");
  };

  /** A timer that may be longer than setTimeout allows: hops in <= 24.8-day steps. */
  const after = (a: Entry, dueMs: number, fn: () => void, slot: "timer" | "deadline") => {
    const hop = () => {
      const ms = dueMs - clock.now();
      if (ms > 0) return void (a[slot] = clock.setTimeout(hop, Math.min(ms, MAX_DELAY)));
      a[slot] = undefined;
      fn();
    };
    a[slot] = clock.setTimeout(hop, Math.max(0, Math.min(dueMs - clock.now(), MAX_DELAY)));
  };

  const every = (w: Bodies["waiter"]) => Math.max(minEvery, w.everyMs ?? DEFAULT_EVERY_MS);

  const scheduleLook = (a: Entry, ms: number) => {
    if (stopped || !armed.has(a.w.waiterId)) return;
    if (a.timer !== undefined) clock.clearTimeout(a.timer);
    a.nextLookAt = clock.now() + ms;
    // D954: a look that would fall outside the watch's hours waits for them to open.
    if (a.w.window) a.nextLookAt += windowOpensIn(a.w.window, a.nextLookAt);
    after(a, a.nextLookAt, () => void lookOnce(a), "timer");
  };

  const record = (a: Entry, look: Omit<Bodies["waiter_look"], "waiterId" | "taskId">) => {
    const key = `${look.ok}|${look.met}|${look.summary}`;
    if (key === a.lastKey && look.checkpoint === undefined) return;
    if (key !== a.lastKey) a.keyAt = clock.now();
    a.lastKey = key;
    a.changes++;
    const body: Bodies["waiter_look"] = { waiterId: a.w.waiterId, ...look };
    if (a.w.taskId) body.taskId = a.w.taskId;
    log.append({ stream: a.w.taskId ? `task:${a.w.taskId}` : `waiter:${a.w.waiterId}`, origin: "waiter", kind: "waiter_look", body });
  };

  /** Fetch what the condition is about: a check's result, or new items from an event. */
  async function fetchOnce(w: Pick<Bodies["waiter"], "check" | "event" | "taskId">, checkpoint: unknown, fresh = false): Promise<{ ok: boolean; met: boolean; failed?: boolean; summary: string; data: string; checkpoint?: unknown; error?: string; unreadable?: string; away?: true; slow?: true; limited?: string }> {
    if (w.check) {
      if (!opts.check) return { ok: false, met: false, summary: "checks can't run here", data: "", error: "no check runner" };
      const r = await opts.check(w.check, { taskId: w.taskId, ...(fresh ? { fresh } : {}) });
      return { ok: r.ok, met: r.met, ...(r.failed ? { failed: true } : {}), summary: r.summary, data: r.output ?? r.summary, ...(r.error ? { error: r.error } : {}), ...(r.away ? { away: true } : {}), ...(r.slow ? { slow: true } : {}), ...(r.limited ? { limited: r.limited } : {}), ...(r.unreadable ? { unreadable: r.unreadable } : {}) };
    }
    if (w.event) {
      if (!opts.readEvent) return { ok: false, met: false, summary: "no connections to watch", data: "", error: "no event source" };
      const r = await opts.readEvent(w.event, checkpoint);
      if (!r.ok) return { ok: false, met: false, summary: r.error, data: "", error: r.error };
      const f = w.event.contains?.toLowerCase();
      const items = f ? r.items.filter((x) => x.text.toLowerCase().includes(f)) : r.items;
      const summary = items.length ? clip(`${items.length} new, the first: ${items[0]!.text.split("\n")[0]}`) : "nothing new";
      return { ok: true, met: items.length > 0, summary, data: items.map((x) => `- ${x.text}`).join("\n"), checkpoint: r.checkpoint };
    }
    return { ok: false, met: false, summary: "nothing to look at", data: "", error: "no check or event" };
  }

  /** D245: a change watch's look: no model; it fires only when what it sees differs from last time. */
  async function lookChange(a: Entry, asked = false): Promise<void> {
    const w = a.w;
    // D954: outside its hours it doesn't look (Look now still does): what comes meanwhile
    // is new at the first look after they open.
    if (w.window && !asked && windowOpensIn(w.window, clock.now()) > 0) return scheduleLook(a, 0);
    const got = opts.fetchWatch ? await opts.fetchWatch(w.watch!, { taskId: w.taskId, ...(asked ? { fresh: true } : {}) }) : ({ ok: false, error: "watches can't run here" } as const);
    if (!armed.has(w.waiterId)) return;
    if (!got.ok && "limited" in got && got.limited) return rest(a, got.limited);
    a.rests = undefined;
    a.looks++;
    a.lastLookAt = clock.now();
    if (!got.ok) {
      // A look that errors is never a change: it backs off and looks again (D245 (6)).
      a.lastSummary = got.error;
      record(a, { ok: false, met: false, summary: clip(got.error), error: clip(got.error) });
      a.backoff = Math.min(MAX_BACKOFF_MS, a.backoff ? a.backoff * 2 : every(w) * 2);
      return scheduleLook(a, a.backoff);
    }
    a.backoff = 0;
    const seen = snapshot(got.data, w.watch!);
    const n = seen.baseline.items ? Object.keys(seen.baseline.items).length : undefined;
    if (!a.baseline) {
      // The first look only learns what is there now.
      a.baseline = seen.baseline;
      a.lastSummary = n !== undefined ? `sees ${n} now` : "first look";
      record(a, { ok: true, met: false, summary: a.lastSummary, checkpoint: seen.baseline });
      return scheduleLook(a, every(w));
    }
    const d = diffWatch(a.baseline, seen);
    if (!d.changed) {
      a.lastSummary = n !== undefined ? `no change, still ${n}` : "no change";
      record(a, { ok: true, met: false, summary: a.lastSummary });
      return scheduleLook(a, every(w));
    }
    const said = describeChange(d, seen);
    // D954: a judged watch asks the cheap model about the new and updated items only. A
    // "no" marks them seen (never judged again) and nothing wakes; a judge that can't answer
    // wakes the round as a watch without one would (an item is never lost to a failed judge).
    if (w.judge && !d.unsure) {
      const ids = [...d.added, ...d.updated];
      let verdict: { met: boolean; reason: string } | undefined;
      let unjudged = "";
      if (!ids.length) verdict = { met: false, reason: "nothing new or updated" };
      else if (!judge) unjudged = "not judged: no judge here";
      else {
        try {
          const data = itemsFor(got.data, w.watch!, ids, JUDGE_DATA_MAX) || said.detail;
          verdict = await judge({ condition: w.reason, question: w.judge, data });
        } catch (err) {
          unjudged = `not judged: ${(err as Error).message}`;
        }
        if (!armed.has(w.waiterId)) return;
      }
      if (verdict && !verdict.met) {
        a.baseline = seen.baseline;
        a.lastSummary = clip(`${said.observed}; the judge says no: ${clip(verdict.reason, 120)}`);
        record(a, { ok: true, met: false, summary: a.lastSummary, checkpoint: seen.baseline });
        return scheduleLook(a, every(w));
      }
      a.baseline = seen.baseline;
      const observed = clip(verdict ? `${said.observed}; the judge says ${clip(verdict.reason, 120)}` : `${said.observed} (${unjudged})`);
      a.lastSummary = observed;
      record(a, { ok: true, met: true, summary: observed, checkpoint: seen.baseline });
      return close(w.waiterId, "fired", observed, { detail: said.detail });
    }
    // D1292: the very thing they were asked about and left: it watches on, from what it saw before that.
    if (d.unsure && w.leftUnsure === said.observed) {
      a.lastSummary = said.observed;
      record(a, { ok: true, met: false, summary: said.observed });
      return scheduleLook(a, every(w));
    }
    // A look it can't trust keeps what it saw before: if the source comes back, nothing changed.
    if (!d.unsure) a.baseline = seen.baseline;
    a.lastSummary = said.observed;
    record(a, { ok: true, met: true, summary: said.observed, ...(d.unsure ? {} : { checkpoint: seen.baseline }) });
    close(w.waiterId, "fired", said.observed, { detail: said.detail, ...(d.unsure ? { unsure: true } : {}) });
  }

  /** D483: the wait ends with what happened: a task is woken with it (work.ts); a partner's wait ends unmet. */
  function cantTell(a: Entry, why: string) {
    const w = a.w;
    // observed: the last thing a look could truly see (the unreadable one is in cantTell).
    close(w.waiterId, "cancelled", a.lastReadable ?? a.lastSummary, { cantTell: why, ...(!w.taskId ? { unmet: w.unmetSays ?? words(CANT_TELL, langOfText(w.reason)).unmet } : {}) });
  }

  /** D1270: GitHub gives no answer until then: not looked, nothing seen, still waited for. Not all at the same second after it. */
  function rest(a: Entry, until: string) {
    const at = Math.max(Date.parse(until) || 0, clock.now() + 5_000);
    a.rests = { since: a.rests?.since ?? clock.now(), until: at };
    scheduleLook(a, at - clock.now() + (parseInt(hashOf(a.w.waiterId), 36) % 30_000));
  }

  async function lookOnce(a: Entry, asked = false): Promise<void> {
    if (a.busy || stopped) return;
    a.busy = true;
    const w = a.w;
    if (kindOf(w) === "change") {
      try {
        await lookChange(a, asked);
      } catch (err) {
        a.lastSummary = (err as Error).message;
        record(a, { ok: false, met: false, summary: clip((err as Error).message), error: clip((err as Error).message) });
        a.backoff = Math.min(MAX_BACKOFF_MS, a.backoff ? a.backoff * 2 : every(w) * 2);
        scheduleLook(a, a.backoff);
      } finally {
        a.busy = false;
      }
      return;
    }
    try {
      const got = await fetchOnce(w, a.checkpoint, asked);
      if (!armed.has(w.waiterId)) return; // cancelled while it looked
      if (got.limited) return rest(a, got.limited);
      a.rests = undefined;
      a.looks++;
      a.lastLookAt = clock.now();
      a.lastOk = got.ok;
      if (!got.ok) {
        a.lastSummary = got.summary;
        record(a, { ok: false, met: false, summary: clip(got.summary), ...(got.error ? { error: clip(got.error) } : {}) });
        // D483: a look that can't run is a fact for whoever waits, never a silent retry forever;
        // only a computer that can't be reached is looked at again (D1251: by what failed, never by its words),
        // and one that gave no answer in time (D1268), until that has gone on for a while.
        if (got.slow) a.slow = { n: (a.slow?.n ?? 0) + 1, since: a.slow?.since ?? clock.now() };
        const worn = a.slow && a.slow.n >= SLOW_LOOKS && clock.now() - a.slow.since >= SLOW_MS;
        if (!w.routineId && !got.away && !got.slow) return cantTell(a, `the look can't run: ${got.summary}`);
        if (!w.routineId && got.slow && worn) return cantTell(a, `${a.slow!.n} looks in a row got no answer: ${got.summary}`);
        a.backoff = Math.min(MAX_BACKOFF_MS, a.backoff ? a.backoff * 2 : every(w) * 2);
        return scheduleLook(a, a.backoff);
      }
      a.backoff = 0;
      a.slow = undefined;
      // D483: it ran, but its answer can't be evaluated (not JSON for its path, too large).
      if (got.unreadable && !got.met && !w.routineId) {
        a.lastSummary = got.summary;
        record(a, { ok: true, met: false, summary: clip(got.summary), error: clip(got.unreadable) });
        return cantTell(a, got.unreadable);
      }
      let met = got.met;
      let summary = got.summary;
      let deferMs: number | undefined;
      if (w.judge && got.met) {
        // The code did the cheap part; the model does only the semantic part, and only on change.
        const h = hashOf(got.data);
        if (h === a.judgedHash) (met = Boolean(a.judgedMet)), (summary = a.judgedReason ? clip(`${summary}; the judge says ${a.judgedReason}`) : summary);
        else if (!judge) (met = false), (summary = clip(`${summary}, but it can't be judged yet`));
        else if (a.lastJudgeAt !== undefined && clock.now() - a.lastJudgeAt < judgeMin) (met = false), (deferMs = judgeMin - (clock.now() - a.lastJudgeAt));
        else {
          a.lastJudgeAt = clock.now();
          try {
            const v = await judge({ condition: w.reason, question: w.judge, data: got.data.slice(0, JUDGE_DATA_MAX) });
            a.judgedHash = h;
            a.judgedMet = v.met;
            a.judgedReason = clip(v.reason, 120);
            met = v.met;
            summary = clip(`${summary}; the judge says ${v.reason}`);
          } catch (err) {
            met = false;
            summary = clip(`${summary}, but the judge failed (${(err as Error).message})`);
          }
          if (!armed.has(w.waiterId)) return;
        }
      }
      a.lastSummary = summary;
      a.lastReadable = summary;
      const advanced = got.checkpoint !== undefined && JSON.stringify(got.checkpoint) !== JSON.stringify(a.checkpoint);
      if (advanced) a.checkpoint = got.checkpoint;
      record(a, { ok: true, met, summary, ...(advanced ? { checkpoint: got.checkpoint } : {}) });
      // A routine's watch fires on the change to met, not on every look while it holds.
      const rising = w.routineId ? met && !a.lastMet : met;
      a.lastMet = met;
      if (rising) return close(w.waiterId, "fired", summary);
      // D145: it can no longer come true (a check failed): end it unmet, never look on in vain.
      if (got.failed && !met && !w.routineId) return close(w.waiterId, "cancelled", summary, { unmet: w.unmetSays ?? summary });
      scheduleLook(a, deferMs ?? every(w));
      opts.looked?.(w, a.armedAt);
    } catch (err) {
      a.lastOk = false;
      a.lastSummary = (err as Error).message;
      record(a, { ok: false, met: false, summary: clip((err as Error).message), error: clip((err as Error).message) });
      a.backoff = Math.min(MAX_BACKOFF_MS, a.backoff ? a.backoff * 2 : every(w) * 2);
      scheduleLook(a, a.backoff);
    } finally {
      a.busy = false;
    }
  }

  const schedule = (w: Bodies["waiter"], firstLookMs = 0, seen?: Partial<Entry>) => {
    const a: Entry = { w, backoff: 0, looks: 0, changes: 0, lastMet: Boolean(w.held), ...(w.baseline ? { baseline: w.baseline } : {}), ...seen };
    armed.set(w.waiterId, a);
    if (w.until) {
      const due = Date.parse(w.until);
      if (!Number.isNaN(due)) after(a, due, () => close(w.waiterId, "expired"), "deadline");
    }
    const kind = kindOf(w);
    if (kind === "timer") {
      if (!w.at) return; // task-only waiter: closed when the task finishes
      const due = Date.parse(w.at);
      after(a, Number.isNaN(due) ? clock.now() : due, () => timerDue(w.waiterId), "timer");
      return;
    }
    scheduleLook(a, firstLookMs);
  };

  /** What a wait that is brought back saw last. */
  const sawLast = (w: Bodies["waiter"]): Partial<Entry> => {
    if (kindOf(w) === "timer") return {};
    const seen = log.read({ stream: w.taskId ? `task:${w.taskId}` : `waiter:${w.waiterId}`, kinds: ["waiter_look"], has: ["checkpoint"], text: w.waiterId, limit: 1 }).at(-1)?.body as Bodies["waiter_look"] | undefined;
    if (seen?.checkpoint === undefined) return {};
    return kindOf(w) === "change" ? { baseline: seen.checkpoint as WatchBaseline } : { checkpoint: seen.checkpoint };
  };

  const since = createWaitSince();
  let stagger = 0; // what a start brings back looks one after the other
  const onEvent = (e: LogEvent) => {
    if (e.kind === "waiter") {
      const w = e.body as Bodies["waiter"];
      if (wakesTask(w)) since.event(w, e.ts); // a reminder of theirs about it is not the task waiting
      if (w.state === "armed") {
        // Its first look is one period out: whoever armed it has just looked (wait_for's first
        // look, a routine's dry run or the run that just fired).
        if (!armed.has(w.waiterId)) schedule(w, w.again ? (opts.restartLookMs ?? 2000) * (e.origin === "system" ? ++stagger : 1) : every(w), { ...(w.again ? sawLast(w) : {}), armedAt: e.ts });
      } else {
        const a = armed.get(w.waiterId);
        if (a) clear(a);
        armed.delete(w.waiterId);
      }
      if (w.state === "armed") ended.delete(w.waiterId);
      else if (endedUnmet(w)) ended.set(w.waiterId, { w, at: e.ts });
    } else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      const was = finished.get(b.taskId);
      finished.set(b.taskId, b.attention);
      // D1213: finishing ends the waits it had. One it set after that stays: the same state said again
      // (its session resting) is no new finish.
      if (!FINISHED.includes(b.attention) || (was && FINISHED.includes(was))) return;
      for (const { w } of [...armed.values()]) if (w.taskId === b.taskId) close(w.waiterId, "cancelled");
    } else if (e.kind === "decision_resolved") {
      // A wait that chased a question has nothing left to wait for once it is answered.
      const id = (e.body as Bodies["decision_resolved"]).decisionId;
      for (const { w } of [...armed.values()]) if (w.decisionId === id) close(w.waiterId, "cancelled");
    }
  };

  // Rebuild from the Log, then re-arm (side effects only for what is still armed).
  const open = new Map<string, Bodies["waiter"]>();
  const armedTs = new Map<string, string>();
  const lastLook = new Map<string, { at: number; ok: boolean; summary: string; checkpoint?: unknown; key: string; changes: number }>();
  const finished = new Map<string, Attention>();
  const answered = new Set<string>();
  const lastWait = new Map<string, { w: Bodies["waiter"]; seq: number }>();
  /** Set by a task that had finished already (D1213). */
  const late = new Set<string>();
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["waiter", "waiter_look", "task_state", "decision_resolved"] })) {
    if (e.kind === "decision_resolved") answered.add((e.body as Bodies["decision_resolved"]).decisionId);
    else if (e.kind === "waiter") {
      const w = e.body as Bodies["waiter"];
      if (wakesTask(w)) since.event(w, e.ts); // a reminder of theirs about it is not the task waiting
      if (w.taskId && wakesTask(w)) lastWait.set(w.taskId, { w, seq: e.seq }); // a reminder about it says nothing of its wait
      if (w.state === "armed") (w.taskId && FINISHED.includes(finished.get(w.taskId)!) ? late.add(w.waiterId) : late.delete(w.waiterId)), open.set(w.waiterId, w), armedTs.set(w.waiterId, e.ts), ended.delete(w.waiterId);
      else {
        open.delete(w.waiterId);
        if (w.state !== "cancelled") lastLook.delete(w.waiterId); // one that is brought back goes on from there
        if (endedUnmet(w)) ended.set(w.waiterId, { w, at: e.ts });
      }
    } else if (e.kind === "waiter_look") {
      const l = e.body as Bodies["waiter_look"];
      const prev = lastLook.get(l.waiterId);
      lastLook.set(l.waiterId, {
        at: Date.parse(e.ts),
        ok: l.ok,
        summary: l.summary,
        checkpoint: l.checkpoint !== undefined ? l.checkpoint : prev?.checkpoint,
        key: `${l.ok}|${l.met}|${l.summary}`,
        changes: (prev?.changes ?? 0) + 1,
      });
    } else {
      const b = e.body as Bodies["task_state"];
      const was = finished.get(b.taskId);
      if (FINISHED.includes(b.attention) && !(was && FINISHED.includes(was))) for (const w of open.values()) if (w.taskId === b.taskId) late.delete(w.waiterId);
      finished.set(b.taskId, b.attention);
    }
  }
  const unsubscribe = log.subscribe(onEvent);
  for (const w of open.values()) {
    const a = w.taskId ? finished.get(w.taskId) : undefined;
    const l = lastLook.get(w.waiterId);
    const seen: Partial<Entry> = l ? { lastLookAt: l.at, lastOk: l.ok, lastSummary: l.summary, checkpoint: l.checkpoint, lastKey: l.key, keyAt: l.at, changes: l.changes } : {};
    // D245: a change watch picks up from what it saw last, across a restart.
    if (kindOf(w) === "change" && l?.checkpoint) seen.baseline = l.checkpoint as WatchBaseline;
    schedule(w, (opts.restartLookMs ?? 2000) * ++stagger, { ...seen, armedAt: armedTs.get(w.waiterId) });
    if ((a && FINISHED.includes(a) && !late.has(w.waiterId)) || (w.decisionId && answered.has(w.decisionId))) close(w.waiterId, "cancelled");
  }

  return {
    stuck: (taskId, ms) =>
      [...armed.values()].flatMap((a) =>
        a.w.taskId === taskId && kindOf(a.w) === "check" && a.lastOk && a.keyAt !== undefined && clock.now() - a.keyAt >= ms
          ? [{ id: a.w.waiterId, reason: a.w.reason, saw: a.lastSummary ?? "", hours: Math.round((clock.now() - a.keyAt) / 3_600_000) }]
          : [],
      ),
    cutShort: () => [...lastWait.values()].filter(({ w }) => LINK_WORDS.test(w.cantTell ?? "")),
    arm(input) {
      const reason = input.reason?.trim();
      if (!reason) throw new Error("a wait needs its reason, in the user's words");
      const body: Bodies["waiter"] = { waiterId: newId(), reason: clip(reason, 160), state: "armed" };
      if (input.watch) {
        const v = validateWatch(input.watch);
        if (!v.ok) throw new Error(v.error);
        // D954: a watch may carry a judge (asked over its new items) and its hours; never a time, check or event.
        if (input.at || input.check || input.event) throw new Error("a change watch stands alone: no time, check or event with it (a judge and a window may come with it)");
        if (input.window) {
          const bad = validateWindow(input.window);
          if (bad) throw new Error(bad);
          body.window = { from: input.window.from, to: input.window.to, tz: input.window.tz };
        }
        if (input.judge?.trim()) body.judge = clip(input.judge.trim(), 300);
        body.watch = input.watch;
        body.kind = "change";
        body.everyMs = Math.max(minEvery, input.everyMs ?? DEFAULT_EVERY_MS);
        if (input.baseline) body.baseline = input.baseline;
      } else if (input.check || input.event) {
        if (input.window) throw new Error("a window of hours is for a change watch only");
        if (input.check) {
          const v = validateCheck(input.check);
          if (!v.ok) throw new Error(v.error);
          body.check = input.check;
        }
        if (input.event) {
          if (!input.event.connection || !input.event.service || !input.event.trigger) throw new Error("an event wait needs connection, service and trigger");
          body.event = input.event;
        }
        if (input.judge?.trim()) body.judge = clip(input.judge.trim(), 300);
        body.kind = kindOf(body);
        body.everyMs = Math.max(minEvery, input.everyMs ?? DEFAULT_EVERY_MS);
        if (input.at) throw new Error("give either a time (at) or a check/event, not both");
      } else {
        if (input.judge) throw new Error("a judged wait needs a check or an event to fetch what it judges");
        if (!input.at || Number.isNaN(Date.parse(input.at))) throw new Error(`wait_until needs a valid ISO time (at), got ${input.at ?? "nothing"}`);
        body.at = new Date(Date.parse(input.at)).toISOString();
      }
      if (input.until) {
        const u = Date.parse(input.until);
        if (Number.isNaN(u)) throw new Error(`could not read the deadline: ${input.until}`);
        if (u <= clock.now()) throw new Error("the deadline is already past");
        body.until = new Date(u).toISOString();
      } else if (body.kind !== "timer" && body.kind !== undefined && !input.routineId) {
        // D483: every wait ends: one with no until of its own lasts a day for a task, a week for the partner.
        body.until = new Date(clock.now() + (input.taskId ? TASK_WAIT_UNTIL_MS : PARTNER_WAIT_UNTIL_MS)).toISOString();
      }
      if (input.taskId) body.taskId = input.taskId;
      if (input.decisionId) body.decisionId = input.decisionId;
      if (input.routineId) body.routineId = input.routineId;
      if (input.wakes === "task" && input.taskId && body.at) body.wakes = "task";
      if (input.limit && body.wakes === "task") body.limit = input.limit;
      if (input.held) body.held = true;
      if (input.leftUnsure) body.leftUnsure = input.leftUnsure;
      if (input.said) body.said = input.said;
      if (input.setBy) body.setBy = input.setBy;
      if (input.unmetSays?.trim()) body.unmetSays = clip(input.unmetSays.trim(), 160);
      log.append({ stream: "channel", origin: "waiter", kind: "waiter", body });
      return body;
    },
    async look(waiterId) {
      const a = armed.get(waiterId);
      if (!a || kindOf(a.w) === "timer") return false;
      if (a.timer !== undefined) clock.clearTimeout(a.timer), (a.timer = undefined);
      await lookOnce(a, true);
      return true;
    },
    cancel(waiterId, why) {
      if (!armed.has(waiterId)) return false;
      close(waiterId, "cancelled", undefined, why);
      return true;
    },
    rearm(waiterId) {
      const w = ended.get(waiterId)?.w;
      if (!w || armed.has(waiterId)) return false;
      const { unmet: _u, observed: _o, ...rest } = w;
      const body: Bodies["waiter"] = { ...rest, state: "armed", ...(w.taskId ? { said: log.head() + 1 } : {}) }; // their tap, now
      // A deadline already past would end it at once: keep waiting means without it.
      if (body.until && Date.parse(body.until) <= clock.now()) delete body.until;
      log.append({ stream: "channel", origin: "user", kind: "waiter", body });
      return true;
    },
    async dryRun(input) {
      if (input.watch) {
        // D245: what it sees now, so the card can say it (nothing runs until it changes).
        const v = validateWatch(input.watch);
        if (!v.ok) return { met: false, summary: v.error };
        if (!opts.fetchWatch) return { met: false, summary: "watches can't run here" };
        const r = await opts.fetchWatch(input.watch, { taskId: input.taskId, fresh: true });
        if (!r.ok) return { met: false, summary: clip(r.error) };
        const seen = snapshot(r.data, input.watch);
        const n = seen.baseline.items ? Object.keys(seen.baseline.items).length : undefined;
        return { met: false, summary: n !== undefined ? `sees ${n} now` : clip(`sees: ${(seen.text ?? "").split("\n")[0] ?? ""}`) };
      }
      const got = await fetchOnce({ check: input.check, event: input.event, taskId: input.taskId }, null, true); // asked now (D1270): on no kept answer
      if (!got.ok || !got.met || !input.judge || !judge) return { met: got.ok && got.met && !input.judge, summary: got.summary };
      try {
        const v = await judge({ condition: input.reason, question: input.judge, data: got.data.slice(0, JUDGE_DATA_MAX) });
        return { met: v.met, summary: clip(`${got.summary}; the judge says ${v.reason}`) };
      } catch {
        return { met: false, summary: got.summary };
      }
    },
    views() {
      return [...armed.values()].map((a) => {
        const v: WaiterView = { ...a.w };
        if (a.armedAt) v.armedAt = a.armedAt;
        const from = since.from(a.w);
        if (from && a.armedAt && from < a.armedAt) v.waitedFrom = from;
        if (a.lastLookAt !== undefined) v.lastLookAt = new Date(a.lastLookAt).toISOString();
        if (a.lastOk !== undefined) v.lastOk = a.lastOk;
        if (a.lastSummary) v.lastSummary = a.lastSummary;
        // A short rest is nobody's business; a long one is said, with when it ends.
        if (a.rests && a.rests.until - a.rests.since >= REST_SAID_MS) v.github = { at: new Date(a.rests.until).toISOString(), ...(opts.clockSaid ? { said: opts.clockSaid(a.rests.until) } : {}) };
        if (a.looks) v.looks = a.looks;
        if (a.changes) v.changes = a.changes;
        if (a.nextLookAt !== undefined && a.timer !== undefined) v.nextLookAt = new Date(a.nextLookAt).toISOString();
        return v;
      });
    },
    missed(day = new Date(clock.now()).toDateString()) {
      return [...ended.values()]
        .filter((x) => new Date(x.at).toDateString() === day)
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((x) => ({ ...x.w, endedAt: x.at }));
    },
    setJudge(j) {
      judge = j;
    },
    stop() {
      stopped = true;
      unsubscribe();
      for (const a of armed.values()) clear(a);
      armed.clear();
    },
  };
}
