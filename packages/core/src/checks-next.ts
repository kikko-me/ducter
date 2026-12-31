// D1260: a pull request with failed checks, and what is set to go on with it while no task is at work on it. The
// home alone knows the waits, its own looks at GitHub and the next steps (D1214), so it says it on the card
// (TaskPR.next), and every screen reads that (protocol/src/failing-checks.ts). "Nobody is on it" is only
// said when none of these is there.
import type { TaskCard, TaskPR, WaiterView } from "@ducter/protocol";
import { failedChecks, looksOnly } from "@ducter/protocol/src/failing-checks.ts";

type Wait = Pick<WaiterView, "taskId" | "reason" | "state" | "check" | "event">;

/**
 * A wait of the task's own is for that pull request when it names it. One that names no pull request is for the only one
 * the task has open: whatever wakes it, that is what it comes back to.
 */
function about(w: Wait, pr: string, open: number): boolean {
  const said = `${w.reason} ${JSON.stringify(w.check?.argv ?? "")} ${JSON.stringify(w.event ?? "")}`;
  const named = [...said.matchAll(/#(\d+)|pulls?\/(\d+)/g)].map((m) => m[1] ?? m[2]);
  return named.length ? named.includes(pr.split("#")[1]) : open === 1;
}

/** Stamps each card's failing pull requests. step: the task has a next step for it that comes by itself (next-step.ts). */
export function withChecksNext(cards: TaskCard[], waits: readonly Wait[], step: (taskId: string, pr: string) => boolean): TaskCard[] {
  return cards.map((c) => {
    if (!c.prs?.some((p) => failedChecks(p).length)) return c;
    const open = c.prs.filter((p) => p.state === "open" && !p.letGo).length;
    // What the person stopped comes back by nothing.
    const still = !!c.left || !!c.truth?.left || !!c.truth?.held || !!c.rounds?.paused || looksOnly(c);
    const next = (p: TaskPR): TaskPR["next"] => {
      if (!failedChecks(p).length) return undefined;
      const checks = p.standing!.checks!;
      if (checks.again?.length) return "again";
      if (still) return undefined;
      // Checks still to end: Ducter tells the task when they do (owned.ts).
      if (checks.pending.length || waits.some((w) => w.state === "armed" && w.taskId === c.taskId && about(w, p.pr, open)) || (open === 1 && !!c.rounds?.nextAt) || step(c.taskId, p.pr)) return "look";
      return undefined;
    };
    return { ...c, prs: c.prs.map((p) => ((n) => (n ? { ...p, next: n } : p))(next(p))) };
  });
}
