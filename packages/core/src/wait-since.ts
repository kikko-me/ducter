// D1280: since when a task has waited for the same thing, from the Log's own waits. A task often wakes for a
// minute to look, finds nothing yet and waits again: that is still the one wait. It starts anew when what it
// waited for came, when it waits for something else, or when it went back to work in between.
import type { Bodies } from "@ducter/protocol";
import { waitAbout } from "./wait-about.ts";

type Wait = Bodies["waiter"];

/** A look between two waits is over in this time; longer than that it was at work. */
export const GLANCE_MS = 15 * 60_000;

/** What a wait is about, so that two of them can be told to be the same: never likeness of words. */
export function subjectOf(w: Pick<Wait, "limit" | "check" | "event" | "watch" | "judge" | "reason">): string {
  if (w.limit) return `limit:${w.limit.harness}:${w.limit.account ?? ""}`;
  const { prs } = waitAbout(w); // a bare number is no name: it may count anything, in any repository
  if (prs.length === 1) return `pr:${prs[0]}`;
  const look = w.check ?? w.watch ?? w.event;
  return look ? JSON.stringify([look, w.judge ?? ""]) : `words:${String(w.reason ?? "").trim()}`;
}

export interface WaitSince {
  /** A waiter event, in the Log's order. */
  event(w: Wait, ts: string): void;
  /** When the task began to wait for what this wait is about. */
  from(w: Wait): string | undefined;
}

export function createWaitSince(): WaitSince {
  const by = new Map<string, Map<string, { from: string; open: Set<string>; endedAt: number }>>();
  return {
    event(w, ts) {
      if (!w.taskId) return;
      const at = Date.parse(ts);
      const mine = by.get(w.taskId) ?? new Map();
      by.set(w.taskId, mine);
      const key = subjectOf(w);
      const had = mine.get(key);
      if (w.state === "armed") {
        for (const [k, x] of mine) if (!x.open.size && !(at - x.endedAt >= 0 && at - x.endedAt <= GLANCE_MS)) mine.delete(k);
        const on = mine.get(key);
        if (on) on.open.add(w.waiterId);
        else mine.set(key, { from: ts, open: new Set([w.waiterId]), endedAt: at });
        return;
      }
      if (!had?.open.delete(w.waiterId)) return;
      had.endedAt = at;
      // It came: the next wait for the same thing is a new one. A time that ran out only ever says "look now".
      if (w.state === "fired" && (w.check || w.event || w.watch || w.limit)) mine.delete(key);
    },
    from: (w) => (w.taskId ? by.get(w.taskId)?.get(subjectOf(w))?.from : undefined),
  };
}
