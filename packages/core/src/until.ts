// `until` on a task (D28, D113): "keep fixing until CI is green". After each of the task's turns
// (its report), the condition is judged: by its compiled check when it has one (no model), else by
// the cheap judge over the report. Not yet: the next try is sent to the task. The loop stops on:
//   met; maxTries (default 20); no progress (3 tries in a row the same); going in circles (an
//   observation that came back after a different one); the task finishing on its own (failed,
//   dropped); or the user (until_action stop).
// A stop short of the condition puts the task on needs-you with the reason, and wakes the partner;
// D1225: except no progress and circles: those go to the partner alone, which changes something or asks.
// A try that moved nothing while something real hadn't answered yet (another task's check, CI) is no failed try.
// D1175 (research/327): a judged goal is kept as its parts, split once and marked after each try.
// A try is progress when a part closes, not when its report sounds better (on hel, 72 of 80 tries
// were "better" while the same part stayed open for 58 of them). The next try names the part to do;
// when all that is left waits on others, no try is sent until something comes; and what the partner
// must hear (an ask in a report, a rest, ten tries that closed nothing) reaches it while the loop runs.
// met wakes the partner too (core suppresses the task's own done report while the loop runs, so
// the user hears the outcome once).
import { offer } from "@ducter/protocol/src/offer.ts";
import { partsDone } from "./talk.ts";
import type { Attention, Bodies, CheckSpec, GoalPart, LangTag, LogEvent } from "@ducter/protocol";
import { fill, words } from "@ducter/protocol";
import { langOfText } from "./lang.ts";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { validateCheck } from "@ducter/protocol/src/checks.ts";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { realClock, type Clock } from "./clock.ts";
import type { CoreRegistry } from "./registry.ts";
import type { Judge } from "./waiters.ts";

export const DEFAULT_MAX_TRIES = 20;
const NO_PROGRESS = 3;
/** D1175: this many tries that closed no part: the next one is told to change what it does. */
export const TURN_AFTER = 5;
/** D1175: and after each this many, the partner looks. */
export const STUCK_AFTER = 10;
/** D1175: resting, it looks once by itself after 30 min, then 60, then every 2 hours: a wait nobody comes back from isn't for ever. */
export const REST_STEPS_MS = [30, 60, 120].map((m) => m * 60_000);
/** D1175: a try sent this long ago without a report drives nothing any more: the task's own timer may wake it. */
const DRIVES_MS = 3 * 60 * 60_000;
const ENDED: Attention[] = ["failed", "dropped", "superseded"];

export interface Untils {
  start(input: { taskId: string; condition: string; check?: CheckSpec; maxTries?: number }): Bodies["until"];
  stop(taskId: string, why?: Bodies["until"]["stop"]): boolean;
  active(taskId: string): boolean;
  /** Its condition, while it is on. */
  goal(taskId: string): string | undefined;
  /** D1175: a try of its goal is under way: its own timers would only open a second turn beside it. */
  drives(taskId: string): boolean;
  setJudge(j: Judge | undefined): void;
  /** D1192: what the person has said about a task, newest first: its tries are judged by it. */
  setSaid(f: (taskId: string) => { at: string; text: string; own: boolean }[]): void;
  stopAll(): void;
}

interface Loop {
  u: Bodies["until"];
  tries: Bodies["until_try"][];
  tokens: number;
  /** D1175: the tries before this one were for other words: their parts are not this goal's. */
  from: number;
  busy?: boolean;
  /** D1175: when the last try was sent, and the look a resting goal gets. */
  sentAt?: number;
  rest?: unknown;
  rested?: number;
}

const clip = (s: string, n = 200) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
const progressOf = (s: string) => {
  const m = /(\d+) of (\d+) match/.exec(s);
  return m ? Number(m[1]) / Math.max(1, Number(m[2])) : undefined;
};

export function nextTryText(n: number, condition: string, summary: string, lang: LangTag): string {
  return fill(words(NEXT_TRY, lang), { n, condition, summary });
}
// D292: zh and en; any other language falls back (ko → en).
const NEXT_TRY = {
  zh: "第 {n} 次：「{condition}」还没做到（{summary}）。接着朝它做，这一次做完照常报告。",
  en: 'Try {n}: "{condition}" isn\'t true yet ({summary}). Keep going toward it, and report when this try is done.',
};

const NEXT_PARTS = {
  zh: {
    head: "第 {n} 次。目标：「{condition}」。",
    open: "还差：{list}。这次先做「{first}」，做完它再看别的；已经做成的不用再回归一遍。",
    turn: "最近 {k} 次没有做成任何一项。别再打磨已经能用的部分，也别只重跑同样的检查：直接把「{first}」做成。做不了就说清缺什么、要谁给，该交给别的任务的用 pass_on 交过去。",
    waits: "在等别人的先放着：{list}。",
    end: "做完照常报告。",
    look: "「{condition}」还差的都在等别人：{list}。看一眼有没有动静。有就接着做，没有就直接结束这一轮，不用报告。",
    rest: "在等：{list}",
    on: "{what}（等{on}）",
    sep: "；",
  },
  en: {
    head: 'Try {n}. The goal: "{condition}".',
    open: ' Still to do: {list}. Do "{first}" first and finish it before anything else; what is done needs no other run.',
    turn: ' The last {k} tries finished none of them. Stop polishing what already works or rerunning the same checks: get "{first}" done. If it can\'t be done here, say what is missing and from whom, and hand what another task should do to it with pass_on.',
    waits: " Leave what waits on others: {list}.",
    end: " Report when this try is done.",
    look: 'All that is left of "{condition}" waits on others: {list}. See whether any of it has moved. If so, carry on; if not, end your turn without a report.',
    rest: "Waiting on: {list}",
    on: "{what} (waits on {on})",
    sep: "; ",
  },
};

const listOf = (parts: GoalPart[], lang: LangTag) => {
  const w = words(NEXT_PARTS, lang);
  return parts.map((p) => (p.on ? fill(w.on, { what: p.what, on: p.on }) : p.what)).join(w.sep);
};

/** D1175: the next try, from the parts: what is left, the one to do now, and what to leave alone. */
export function nextPartsText(n: number, condition: string, parts: GoalPart[], since: number, lang: LangTag): string {
  const w = words(NEXT_PARTS, lang);
  const open = parts.filter((p) => p.state === "open");
  const waits = parts.filter((p) => p.state === "waiting");
  const first = open[0]?.what ?? condition;
  return (
    fill(w.head, { n, condition }) +
    fill(w.open, { list: listOf(open, lang), first }) +
    (since >= TURN_AFTER ? fill(w.turn, { k: since, first }) : "") +
    (waits.length ? fill(w.waits, { list: listOf(waits, lang) }) : "") +
    w.end
  );
}

/** D1175: the same list from try to try: the judge's marks on the parts we have, never new wording. */
export function markParts(had: GoalPart[] | undefined, now: GoalPart[] | undefined): GoalPart[] | undefined {
  if (!had?.length) return now;
  if (!now) return had;
  return had.map((p, i) => {
    const m = now.find((x) => x.what === p.what) ?? (now.length === had.length ? now[i] : undefined);
    return m ? { what: p.what, state: m.state, ...(m.on ? { on: m.on } : {}) } : p;
  });
}

/** Tries in a row, the last ones, that closed no part. */
const sinceClosed = (tries: Bodies["until_try"][]): number => {
  let n = 0;
  const done = (t?: Bodies["until_try"]) => t?.parts?.filter((p) => p.state === "done").length;
  for (let i = tries.length - 1; i > 0; i--) {
    const a = done(tries[i]), b = done(tries[i - 1]);
    if (a === undefined || b === undefined || a > b) break;
    n++;
  }
  return n;
};

/** D1225: stops with nothing moved before the person is asked: the partner looked for another way after each one before. */
const STUCK_MAX = 3;
const STUCK_ASK = {
  zh: "「{condition}」换了几种做法还是没有进展，卡在：{summary}。你可以说说换个什么做法、哪一部分先不要，或者就到这里。",
  en: "“{condition}” got nowhere, and other ways were tried. What holds it: {summary}. You can say what to try instead, which part to leave out, or to leave it here.",
};

/** A goal's check whose computer couldn't be reached runs again after this, for a day after the report it judges. */
const AWAY_LOOK_MS = 60_000;
const AWAY_MAX_MS = 24 * 3_600_000;

export function createUntils(opts: {
  log: LogStore;
  tasks: CoreRegistry;
  runner: () => Runner | undefined;
  check?: (spec: CheckSpec, w: { taskId?: string }) => Promise<CheckResult>;
  judge?: Judge;
  /** D1225: what outside the task it waits for that hasn't answered yet, in a few words; from facts, never its report. */
  waitsFor?: (taskId: string) => string | undefined;
  /** Work with a list: its check opens its turns (piece-check.ts). */
  listed?: (taskId: string) => boolean;
  clock?: Clock;
}): Untils {
  const clock = opts.clock ?? realClock;
  const { log, tasks } = opts;
  let judge = opts.judge;
  const loops = new Map<string, Loop>();
  let saidOf: ((taskId: string) => { at: string; text: string; own: boolean }[]) | undefined;

  const snapshot = (l: Loop) => log.append({ stream: `task:${l.u.taskId}`, origin: "system", kind: "until", body: { ...l.u } });

  /** D1225: how often it stopped with nothing moved since the person last spoke to it, or a part of it was last done: from the Log, whoever started it again. */
  const stuckTimes = (taskId: string): number => {
    const said = Math.max(0, ...(saidOf?.(taskId) ?? []).filter((x) => x.own).map((x) => Date.parse(x.at)));
    let n = 0;
    let done: number | undefined;
    let of: number | undefined; // another list of parts is counted anew
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["until", "until_try"], limit: 2000 })) {
      if (e.kind === "until_try") {
        const t = e.body as Bodies["until_try"];
        const now = partsDone(t);
        if (now === undefined) continue;
        const total = t.progress?.total ?? t.parts?.length;
        if (done !== undefined && total === of && now > done) n = 0;
        [done, of] = [now, total];
        continue;
      }
      const u = e.body as Bodies["until"];
      if (u.state === "stopped" && (u.stop === "no_progress" || u.stop === "oscillation") && Date.parse(e.ts) > said) n++;
    }
    return n;
  };

  const end = (l: Loop, stop: NonNullable<Bodies["until"]["stop"]>, why: string) => {
    if (l.u.state !== "on") return;
    l.u.state = stop === "met" ? "met" : "stopped";
    l.u.stop = stop;
    const asks = stop === "max" || ((stop === "no_progress" || stop === "oscillation") && stuckTimes(l.u.taskId) + 1 >= STUCK_MAX);
    if (asks && stop !== "max") {
      l.u.asks = clip(l.tries.at(-1)?.summary || why, 300);
      why = fill(words(STUCK_ASK, langOfText(l.u.condition)), { condition: l.u.condition, summary: clip(l.u.asks, 160) });
    }
    clock.clearTimeout(l.rest);
    loops.delete(l.u.taskId);
    snapshot(l);
    if (stop === "met") {
      // Its tries' done reports were held (decisions.ts holds); the loop's end is the result.
      const card = tasks.get(l.u.taskId);
      if (card && !ENDED.includes(card.attention) && card.attention !== "done") tasks.setState(l.u.taskId, "done", card.residency);
    } else if (stop !== "task_finished" && stop !== "user") {
      const card = tasks.get(l.u.taskId);
      if (card && !ENDED.includes(card.attention)) tasks.setState(l.u.taskId, asks ? "needs_you" : "blocked", card.residency, clip(why, l.u.asks ? 400 : 160));
    }
  };

  /** The loop for these words: the tries so far go on counting, the parts only when the words are the same. */
  const looped = (u: Bodies["until"]): Loop => {
    const had = loops.get(u.taskId);
    const tries = had?.tries ?? [];
    return { u, tries, tokens: 0, from: had?.u.condition === u.condition ? had.from : tries.length };
  };
  const mine = (l: Loop) => l.tries.slice(l.from);

  /** D1175: what the partner must hear while the loop runs. */
  const tell = (l: Loop, t: NonNullable<Bodies["until"]["tell"]>) => log.append({ stream: `task:${l.u.taskId}`, origin: "system", kind: "until", body: { ...l.u, tell: t } });

  const sendTry = async (l: Loop, text: string, n: number) => {
    if (opts.listed?.(l.u.taskId)) return; // its check opens its turns; what is judged here stays judged
    const runner = opts.runner();
    if (!runner) return;
    l.sentAt = clock.now();
    await runner.send(l.u.taskId, text, "queue", "partner", undefined, undefined, { cause: "rhythm", keep: true }).catch((err) => {
      l.sentAt = undefined;
      console.warn(`[until] could not start try ${n} of ${l.u.taskId}: ${(err as Error).message}`);
    });
  };

  /** D1175: all that is left waits on others: no try. What comes (a message, a hand-over, its own wait) wakes the task; a sparse look stays. */
  const rest = (l: Loop, parts: GoalPart[]) => {
    const lang = langOfText(l.u.condition);
    const waits = parts.filter((p) => p.state === "waiting");
    const w = words(NEXT_PARTS, lang);
    l.sentAt = undefined;
    clock.clearTimeout(l.rest);
    const step = REST_STEPS_MS[Math.min(l.rested ?? 0, REST_STEPS_MS.length - 1)]!;
    l.rested = (l.rested ?? 0) + 1;
    l.rest = clock.setTimeout(() => {
      if (loops.get(l.u.taskId) !== l) return;
      const card = tasks.get(l.u.taskId);
      rest(l, parts); // the next look, later still, unless a report comes first
      if (card?.attention === "working" || card?.attention === "needs_you" || opts.listed?.(l.u.taskId)) return;
      const runner = opts.runner();
      const unsaid = (err: Error) => console.warn(`[until] a look for ${l.u.taskId}: ${err.message}`);
      // A look nobody took is let go: the next one comes, or what it waits for does. Under a Stop none is wanted.
      if (runner) void offer(runner, { taskId: l.u.taskId, text: fill(w.look, { condition: l.u.condition, list: listOf(waits, lang) }), mode: "queue", from: "partner", cause: "rhythm" }, { stopped: () => {}, gone: unsaid, away: unsaid, failed: unsaid });
    }, step);
    (l.rest as { unref?: () => void } | undefined)?.unref?.();
  };

  const judgeLater = (l: Loop, report: Bodies["report"], at: number) => {
    l.rest = clock.setTimeout(() => (opts.runner() ? void judgeTry(l, report, at) : judgeLater(l, report, at)), AWAY_LOOK_MS);
    (l.rest as { unref?: () => void } | undefined)?.unref?.();
  };

  async function judgeTry(l: Loop, report: Bodies["report"], at: number) {
    // Work with a list: the list says how far it is, and its check alone whether it still gets anywhere. The goal is what the list works toward.
    if (l.busy || opts.listed?.(l.u.taskId)) return;
    l.busy = true;
    l.sentAt = undefined;
    clock.clearTimeout(l.rest);
    try {
      const n = l.tries.length + 1;
      const prev = l.tries.at(-1);
      const before = mine(l).at(-1);
      let met = false;
      let summary = "";
      let by: "check" | "judge" = "judge";
      let verdict: Bodies["until_try"]["verdict"] = "unknown";
      let judged: { done?: number; left?: number } | undefined;
      let parts: GoalPart[] | undefined;
      let asks = false;
      if (l.u.check && opts.check) {
        by = "check";
        const r = await opts.check(l.u.check, { taskId: l.u.taskId });
        // D1251: its computer couldn't be reached: this try isn't judged yet, and is no try that got nowhere.
        if (r.away && clock.now() - at < AWAY_MAX_MS) return void (loops.get(l.u.taskId) === l && judgeLater(l, report, at));
        met = r.ok && r.met;
        summary = r.summary;
        const now = progressOf(summary), before = prev ? progressOf(prev.summary) : undefined;
        verdict = met ? "met" : prev?.summary === summary ? "same" : now !== undefined && before !== undefined ? (now > before ? "better" : now < before ? "worse" : "same") : prev ? "better" : "unknown";
      } else if (judge) {
        const data = [`state: ${report.state}`, report.summary, ...report.evidence.map((e) => `evidence ${e.kind}: ${e.label}`)].join("\n");
        try {
          const v = await judge({ condition: l.u.condition, question: `Does this try show that "${l.u.condition}" now holds?`, data, parts: before?.parts ?? [], ...((w) => (w?.length ? { said: w } : {}))(saidOf?.(l.u.taskId).map(({ at, text, own }) => ({ at, text, own }))), ...(prev ? { previous: prev.summary } : {}) });
          parts = markParts(before?.parts, v.parts);
          asks = v.asks === true;
          met = v.met;
          summary = v.reason || clip(report.summary, 120);
          if (v.left !== undefined) judged = { left: v.left, ...(v.done !== undefined ? { done: v.done } : {}) };
          verdict = met ? "met" : v.progress ?? (prev ? "same" : "unknown");
          // D1175: a part closed is progress whatever the words say. The other way round is left to
          // the judge: work inside one part is real, and sinceClosed() counts how long it takes.
          const closed = (p?: GoalPart[]) => p?.filter((x) => x.state === "done").length ?? 0;
          if (!met && before?.parts && closed(parts) > closed(before.parts)) verdict = "better";
        } catch (err) {
          summary = `couldn't judge (${(err as Error).message})`;
        }
      } else {
        summary = "no way to judge it here";
      }
      if (!loops.has(l.u.taskId)) return; // stopped while it judged
      const t: Bodies["until_try"] = { taskId: l.u.taskId, n, verdict, summary: clip(summary, 160), by, ...(l.tokens ? { tokens: l.tokens } : {}) };
      // A countable goal (4 of 6 checks pass): the lights the user sees (D115).
      const counted = /(\d+) of (\d+) match/.exec(summary);
      if (counted) t.progress = { done: Number(counted[1]), total: Number(counted[2]) };
      else if (judged?.left !== undefined) {
        // A judged goal the report counts ("还剩 4 处"): the total is what the first counted try
        // saw (done + left), so the lights stay the same row from try to try.
        const first = l.tries.find((x) => x.progress)?.progress;
        const total = Math.max(first?.total ?? (judged.done ?? 0) + judged.left, judged.left);
        t.progress = { done: Math.max(0, total - judged.left), total, unit: "items" };
      } else if (met && l.tries.at(-1)?.progress) {
        const p = l.tries.at(-1)!.progress!;
        t.progress = { done: p.total, total: p.total, ...(p.unit ? { unit: p.unit } : {}) };
      }
      if (parts) {
        t.parts = parts;
        if (!t.progress && parts.length > 1) t.progress = { done: met ? parts.length : parts.filter((p) => p.state === "done").length, total: parts.length, unit: "items" };
      }
      const rests = !met && !!parts?.some((p) => p.state === "waiting") && !parts.some((p) => p.state === "open");
      // Nothing moved, and what it waits for hasn't answered. Once, it may still do something else beside it; twice, it rests.
      const outside = !met && !rests && (verdict === "same" || verdict === "unknown") ? opts.waitsFor?.(l.u.taskId) : undefined;
      if (outside) t.waits = clip(outside, 160);
      const held = !!outside && !!before?.waits;
      if (rests || held) t.rests = true;
      l.tries.push(t);
      l.tokens = 0;
      log.append({ stream: `task:${l.u.taskId}`, origin: "system", kind: "until_try", body: t });
      if (met) return end(l, "met", summary);
      if (n >= l.u.maxTries) return end(l, "max", `tried ${n} times; "${l.u.condition}" still isn't true`);
      const said = clip(report.summary, 1200);
      if (rests) {
        // The same wait again is no news: the partner hears of one once.
        const key = (p?: GoalPart[]) => JSON.stringify(p?.filter((x) => x.state === "waiting").map((x) => x.what));
        const news = !before?.rests || key(before.parts) !== key(parts);
        if (news) l.rested = 0;
        rest(l, parts!);
        const card = tasks.get(l.u.taskId);
        if (card && !ENDED.includes(card.attention) && card.attention !== "needs_you") tasks.setState(l.u.taskId, "blocked", card.residency, clip(fill(words(NEXT_PARTS, langOfText(l.u.condition)).rest, { list: listOf(parts!.filter((p) => p.state === "waiting"), langOfText(l.u.condition)) }), 160));
        if (news || asks) tell(l, { kind: news ? "waits" : "asks", report: said, parts });
        return;
      }
      if (held) {
        const on: GoalPart[] = [{ what: t.waits!, state: "waiting" }];
        if (!before?.rests) l.rested = 0;
        rest(l, on);
        const card = tasks.get(l.u.taskId);
        if (card && !ENDED.includes(card.attention) && card.attention !== "needs_you") tasks.setState(l.u.taskId, "blocked", card.residency, clip(fill(words(NEXT_PARTS, langOfText(l.u.condition)).rest, { list: t.waits! }), 160));
        if (asks) tell(l, { kind: "asks", report: said, ...(parts ? { parts } : {}) });
        return;
      }
      l.rested = 0;
      const since = sinceClosed(mine(l));
      if (since && since % STUCK_AFTER === 0) tell(l, { kind: "stuck", report: said, parts, n: since });
      else if (asks) tell(l, { kind: "asks", report: said, ...(parts ? { parts } : {}) });
      // Looks while it rested were no tries: what counts is since it could work again.
      const last = l.tries.slice(l.tries.findLastIndex((x) => x.rests) + 1).filter((x) => !x.waits).slice(-NO_PROGRESS);
      if (!t.waits && last.length === NO_PROGRESS && last.every((x) => x.verdict === "same" || x.verdict === "unknown"))
        return end(l, "no_progress", `${NO_PROGRESS} tries without progress toward "${l.u.condition}"`);
      // Going in circles: what this try saw came back after a different observation.
      const seen = l.tries.slice(0, -1).map((x) => x.summary);
      if (!t.waits && n >= 3 && prev && prev.summary !== t.summary && seen.slice(0, -1).includes(t.summary))
        return end(l, "oscillation", `going back and forth: "${t.summary}" again`);
      const lang = langOfText(l.u.condition);
      await sendTry(l, parts?.some((p) => p.state === "open") ? nextPartsText(n + 1, l.u.condition, parts, since, lang) : nextTryText(n + 1, l.u.condition, t.summary, lang), n + 1);
    } finally {
      l.busy = false;
    }
  }

  const onEvent = (e: LogEvent) => {
    if (e.kind === "report") {
      const r = e.body as Bodies["report"];
      const l = loops.get(r.taskId);
      if (!l || r.state === "needs_input") return; // a question waits for the user, not a try
      void judgeTry(l, r, Date.parse(e.ts));
    } else if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      const l = loops.get(b.taskId);
      if (l && b.usage) l.tokens += (b.usage.inputTokens ?? 0) + (b.usage.outputTokens ?? 0);
    } else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      const l = loops.get(b.taskId);
      if (l && ENDED.includes(b.attention)) end(l, "task_finished", b.attention);
    }
  };

  // Rebuild: loops still on keep going after a restart (the next report is judged).
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["until", "until_try"] })) {
    if (e.kind === "until") {
      const u = e.body as Bodies["until"];
      if (u.state === "on") loops.set(u.taskId, looped({ ...u }));
      else loops.delete(u.taskId);
    } else {
      const t = e.body as Bodies["until_try"];
      loops.get(t.taskId)?.tries.push(t);
    }
  }
  // D1175: a goal that was resting rests on: its look comes again from now.
  for (const l of loops.values()) {
    // D1251: a report its check hadn't judged when Ducter stopped (its computer was away) is judged now.
    const last = l.u.check ? log.read({ stream: `task:${l.u.taskId}`, kinds: ["until", "until_try", "report"], limit: 1 }).at(-1) : undefined;
    if (last?.kind === "report" && (last.body as Bodies["report"]).state !== "needs_input") {
      judgeLater(l, last.body as Bodies["report"], Date.parse(last.ts));
      continue;
    }
    const t = mine(l).at(-1);
    if (t?.rests && (t.waits || t.parts)) rest(l, t.waits ? [{ what: t.waits, state: "waiting" }] : t.parts!);
  }
  const unsubscribe = log.subscribe(onEvent);

  return {
    start({ taskId, condition, check, maxTries }) {
      if (!tasks.get(taskId)) throw new Error(`unknown task ${taskId}`);
      const words = condition?.trim();
      if (!words) throw new Error("keep_going needs the condition, in the user's words");
      if (check) {
        const v = validateCheck(check);
        if (!v.ok) throw new Error(v.error);
      }
      const u: Bodies["until"] = { taskId, condition: clip(words, 160), maxTries: Math.min(100, Math.max(1, Math.round(maxTries ?? DEFAULT_MAX_TRIES))), state: "on" };
      if (check) u.check = check;
      const prev = loops.get(taskId);
      clock.clearTimeout(prev?.rest);
      const l = looped(u);
      loops.set(taskId, l);
      snapshot(l);
      return { ...u };
    },
    stop(taskId, why = "user") {
      const l = loops.get(taskId);
      if (!l) return false;
      end(l, why, why === "met" ? "everything on its list is done" : "stopped");
      return true;
    },
    active: (taskId) => loops.has(taskId),
    goal: (taskId) => loops.get(taskId)?.u.condition,
    drives: (taskId) => {
      const at = loops.get(taskId)?.sentAt;
      return at !== undefined && clock.now() - at < DRIVES_MS;
    },
    setJudge(j) {
      judge = j;
    },
    setSaid(f) {
      saidOf = f;
    },
    stopAll() {
      for (const l of loops.values()) clock.clearTimeout(l.rest);
      unsubscribe();
    },
  };
}
