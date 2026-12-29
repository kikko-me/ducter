// D982: a task that waits on a person is not woken by its own clock.
//
// hel, 2026-12-09 → 12-10, mem-release's 0.10.135 run (task dvi3a8f4, research/314 D4): the run
// asked in its thread 「请确认是否修好 HawDB 固定版本后再切一个 RC？」 and the author was asleep. Its
// own 5-minute timer (task_loop 158132, `everyMs` 300000, no look) woke the model 48 times overnight
// and 22 more at noon, each a report that said it was still waiting, on a Mac already at load 76.
//
// The rule, from state and never from words: when a task's own plain timer comes due while the task
// waits on a person (a card of it open in Ducter, or an ask of its own in an Auto's thread that no
// word has answered), the timer is held; the person's answer wakes the task as any word does. A
// sparse safety wake stays: the held timer fires after 30 min, the next one held after 60, then 120,
// and every 120 after that, until the wait on the person ends. A wait on a machine (a check, an
// event, a judge: CI, a build, a merge) is never a timer and keeps its rhythm; so does a round
// someone asked for, and a wait for a quota to reset.
//
// D1175: the same while a try of the task's goal is under way (until.ts): the goal opens its turns, and
// a timer beside it only opened a second one (research/327: 50 timer rounds among 78 tries).
//
// D1214: the same while everything left is another's to do on a pull request Ducter already watches
// (next-step.ts): the commit, the review or the merge wakes the task; its timer only looked again.
// D1235: while the person has the task's page (a sign-in, a step or a checkout that is
// theirs), there is no safety wake either, however long they take: a turn opened beside them moved
// the page they were typing in. What came due fires once their turn is over. Work in rounds (an Auto)
// is held so only while the page is in their hands: a card nobody saw slows its rounds, no more (work.ts).
import type { Bodies } from "@ducter/protocol";
import { kindOf } from "./waiters.ts";

const MIN = 60_000;
/** The safety wakes while a task waits on a person: after 30 min, then 60, then 120 (and 120 on). */
export const QUIET_STEPS_MS = [30 * MIN, 60 * MIN, 120 * MIN] as const;

export interface QuietWait {
  /** A timer of a task's own that is due now: how long to hold it (ms), or undefined to fire it now. */
  hold(w: Bodies["waiter"], again?: boolean): number | undefined;
}

export function createQuietWait(o: {
  /** Whether the task waits on a person now (state: an open card, an unanswered ask in its thread). */
  waitsOnPerson: (taskId: string) => boolean;
  /** The person has the task's page, or a card that hands it to them is open. */
  theirTurn?: (taskId: string) => boolean;
  /** D1214: what is left is another's, and Ducter's own watch says when it came. */
  elsewhere?: (taskId: string) => boolean;
  /** D1164: paused after stopping again and again without a report: not even the safety wakes, unless the person asked for this one since. */
  paused?: (w: Bodies["waiter"]) => boolean;
  /** D1175: a try of its goal is under way (until.ts). */
  driven?: (taskId: string) => boolean;
  /** Work with a list that the person stopped, or whose starts are used up (piece-check.ts): held for this long. */
  spent?: (taskId: string) => number | undefined;
  /** Run now, by somebody (its `said`): never held. Or a retry of Ducter's: held only by `spent`. */
  forced?: (waiterId: string) => boolean;
}): QuietWait {
  /** Holds in a row per task while it waits on the same person: the next safety wake's step. */
  const steps = new Map<string, number>();
  return {
    hold(w, again) {
      if (!w.taskId || kindOf(w) !== "timer" || w.wakes !== "task" || (w.said && o.forced?.(w.waiterId))) return undefined;
      const spent = o.spent?.(w.taskId);
      if (spent || w.limit) return spent; // a quota's reset waits for nothing else
      if (o.forced?.(w.waiterId)) return undefined;
      if (o.paused?.(w)) return MIN; // looked at again a minute on, for as long as it is
      if (o.theirTurn?.(w.taskId)) return MIN;
      if (o.driven?.(w.taskId)) return 5 * MIN; // the same, for as long as the goal opens its turns
      if (again) return undefined;
      if (!o.waitsOnPerson(w.taskId) && !o.elsewhere?.(w.taskId)) {
        steps.delete(w.taskId);
        return undefined;
      }
      const n = steps.get(w.taskId) ?? 0;
      steps.set(w.taskId, n + 1);
      return QUIET_STEPS_MS[Math.min(n, QUIET_STEPS_MS.length - 1)];
    },
  };
}
