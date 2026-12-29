// D481 / D947: what Ducter knows of a round that runs long, for the partner to
// judge — never a verdict. A task in rounds (loops.ts) and a routine's run (routines.ts) both hand
// it over as a `mend` of class "round": its earlier rounds, its latest steps, what it waits on now.
import type { Bodies, RoundFacts } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { kindOf, type Waiters } from "./waiters.ts";

const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** A task's own wait (its round), never a routine's watch or a limit's wait. */
export const own = (w: Pick<Bodies["waiter"], "taskId" | "wakes" | "limit" | "routineId" | "check" | "event" | "watch" | "judge" | "kind">, taskId?: string) =>
  !!w.taskId && (!taskId || w.taskId === taskId) && !w.routineId && !w.limit && (kindOf(w) === "timer" ? w.wakes === "task" : true);

/**
 * D481: the facts of a round that runs long, from when it began (`since`) up to now. `everyMs` is
 * its rhythm (a loop's own, or a routine's period); `reason` is its wait's reason when it has one.
 */
export function roundFacts(log: LogStore, waiters: Waiters, taskId: string, since: number, everyMs?: number, reason?: string): RoundFacts {
  // Its earlier rounds: from each wake of its own to the next wait it armed (its round's end).
  const ws = log.read({ kinds: ["waiter"], limit: 2000 }).filter((e) => own(e.body as Bodies["waiter"], taskId));
  const earlier: number[] = [];
  let fired: number | undefined;
  for (const e of ws) {
    const w = e.body as Bodies["waiter"];
    const at = Date.parse(e.ts);
    if (w.state === "fired") fired = at;
    else if (w.state === "armed" && fired !== undefined && at < since) (earlier.push(Math.max(1, Math.round((at - fired) / MIN))), (fired = undefined));
  }
  const evs = log.read({ stream: `task:${taskId}`, kinds: ["task_state", "task_event", "report"], limit: 200 });
  const steps: RoundFacts["steps"] = [];
  let report: RoundFacts["report"];
  for (const e of evs) {
    if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      if (b.reason) steps.push({ at: e.ts, text: `${b.attention}: ${b.reason.slice(0, 200)}` });
    } else if (e.kind === "report") {
      const b = e.body as Bodies["report"];
      if (Date.parse(e.ts) >= since) report = { at: e.ts, state: b.state, summary: b.summary.slice(0, 300) };
    } else {
      const b = e.body as Bodies["task_event"];
      if (b.role === "assistant" && b.text?.trim() && b.from !== "ducter") steps.push({ at: e.ts, text: `said: ${b.text.trim().slice(0, 200)}` });
      else if (b.role === "tool" && b.tool?.name) steps.push({ at: e.ts, text: `used ${b.tool.name}${b.tool.ok === false ? " (it failed)" : ""}` });
    }
  }
  const waits = waiters
    .views()
    .filter((v) => v.state === "armed" && v.taskId === taskId)
    .map((v) => v.reason)
    .filter(Boolean);
  return {
    since: iso(since),
    ...(everyMs ? { everyMs } : {}),
    ...(reason ? { reason } : {}),
    ...(earlier.length ? { earlier: earlier.slice(-6) } : {}),
    steps: steps.slice(-8),
    ...(waits.length ? { waits: waits.slice(0, 3) } : {}),
    ...(report ? { report } : {}),
  };
}