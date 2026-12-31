// D1259, D1260: a pull request with failed checks, and whether a task is at work on it. One rule for core's
// things and for the rows; the Mac's port is views/checkssaid.go, over fixtures/checks-said.json.
import type { TaskCard } from "./index.ts";
import type { TaskPR } from "./pr-state.ts";

/** The checks that failed on an open pull request the task still carries; none: []. */
export const failedChecks = (p: Pick<TaskPR, "state" | "letGo" | "standing">): string[] => (p.state === "open" && !p.letGo ? (p.standing?.checks?.failed ?? []).filter(Boolean) : []);

type Holder = Pick<TaskCard, "taskId" | "prs" | "role" | "truth" | "attention" | "residency">;

/** At work by the home's own word; one from before the truth says so by its state. */
const working = (c: Holder): boolean => (c.truth ? c.truth.state === "working" : c.attention === "queued" || (c.attention === "working" && c.residency === "hot"));

/**
 * The task at work on that pull request: one that made it or took it over and works now. A task opened to
 * review or test is looking at it, not mending it; a role that is only a reading of the titles proves neither.
 */
export function workerOn(pr: string, tasks: readonly Holder[]): string | undefined {
  const same = pr.toLowerCase();
  return tasks.find((c) => working(c) && !((c.role?.as === "review" || c.role?.as === "test") && !c.role.read) && (c.prs ?? []).some((p) => p.pr.toLowerCase() === same && p.state === "open" && !p.letGo))?.taskId;
}
