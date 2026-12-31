// D1259, D1260: a pull request with failed checks, and whether a task is at work on it. One rule for core's
// things and for the rows; the Mac's port is views/checkssaid.go, over fixtures/checks-said.json.
import type { TaskCard } from "./index.ts";
import type { TaskPR } from "./pr-state.ts";

/** The checks that failed on an open pull request the task still carries; none: []. */
export const failedChecks = (p: Pick<TaskPR, "state" | "letGo" | "standing">): string[] => (p.state === "open" && !p.letGo ? (p.standing?.checks?.failed ?? []).filter(Boolean) : []);

type Holder = Pick<TaskCard, "taskId" | "prs" | "role" | "truth" | "attention" | "residency">;

/** Opened to review or test: it is looking at the pull request, not mending it. A role that is only a reading of the titles proves nothing. */
export const looksOnly = (c: Pick<TaskCard, "role">): boolean => (c.role?.as === "review" || c.role?.as === "test") && !c.role.read;

/** At work by the home's own word; one from before the truth says so by its state. */
const working = (c: Holder): boolean => (c.truth ? c.truth.state === "working" : c.attention === "queued" || (c.attention === "working" && c.residency === "hot"));

type HeldPR = Pick<Holder, "taskId"> & { p: TaskPR; c: Holder };
/** Every task that made that pull request or took it over, with it as that task has it. */
const holding = (pr: string, tasks: readonly Holder[]): HeldPR[] =>
  tasks.flatMap((c) => (looksOnly(c) ? [] : (c.prs ?? []).filter((p) => p.pr.toLowerCase() === pr.toLowerCase() && p.state === "open" && !p.letGo).map((p) => ({ taskId: c.taskId, p, c }))));

/** The task at work on that pull request: one that made it or took it over and works now. */
export const workerOn = (pr: string, tasks: readonly Holder[]): string | undefined => holding(pr, tasks).find((h) => working(h.c))?.taskId;

/** What happens next about its failed checks. on: a task is at work on it; again and look: TaskPR.next; none: nobody is on it. */
export type ChecksNext = "on" | "again" | "look" | "none";
export function checksNext(pr: string, tasks: readonly Holder[]): ChecksNext {
  if (workerOn(pr, tasks)) return "on";
  const next = holding(pr, tasks).map((h) => h.p.next);
  return next.includes("again") ? "again" : next.includes("look") ? "look" : "none";
}
