// D1251: finished work that Ducter woke again, for a turn that brought nothing, is finished again. hel, 2026-12-30:
// a task whose report said done, its pull request merged, heard one more piece of news; its agent's plan had run
// out, the turn failed within a second, and the task stood among those that need the person, saying nothing.
import type { Attention, Bodies, LogEvent, TaskCard } from "./index.ts";
import { prsCarried } from "./pr-state.ts";
import { isOnlyDucter, isTurnCause } from "./turn-door.ts";

type Read = (o: { stream?: string; fromSeq?: number; limit?: number; kinds?: LogEvent["kind"][]; text?: string }) => LogEvent[];

/**
 * Where a task stood once its last report said done, when that report left nothing open and since then only
 * Ducter spoke to it; undefined: it has something to do, or somebody asked it something.
 * nothingDone: also only when no turn since then did anything (used a tool), and no pull request of it is open.
 */
export function finishedAgain(read: Read, card: Pick<TaskCard, "taskId" | "prs" | "pendingDecision">, o: { nothingDone?: boolean } = {}): Extract<Attention, "done" | "done_claimed"> | undefined {
  const stream = `task:${card.taskId}`;
  const last = read({ stream, kinds: ["report"], limit: 1 }).at(-1);
  const said = last?.body as Bodies["report"] | undefined;
  if (!last || said!.state !== "done" || said!.questions?.length || card.pendingDecision) return undefined;
  const since = { stream, fromSeq: last.seq + 1, limit: 5000 };
  // It was taken as done (a report held back for a look, or for a card of its own, was not).
  const stood = read({ ...since, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).attention).findLast((a) => a === "done" || a === "done_claimed");
  if (stood !== "done" && stood !== "done_claimed") return undefined;
  // Read once: words from a Ducter before there were causes say only who said them.
  let spoke: boolean | undefined;
  const personSpoke = () => (spoke ??= read({ fromSeq: last.seq + 1, limit: 1, kinds: ["user_msg"] }).length > 0);
  const onlyDucter = read({ ...since, kinds: ["task_event"], text: '"role":"user"' }).every((e) => {
    const b = e.body as Bodies["task_event"];
    if (b.role !== "user") return true;
    const { cause, delivered, answer } = (b.raw ?? {}) as { cause?: unknown; delivered?: unknown; answer?: unknown };
    if (delivered === "prefix") return true;
    if (isTurnCause(cause)) return isOnlyDucter(cause) && cause !== "compact";
    return !answer && !!b.from && b.from !== "user" && !personSpoke();
  });
  if (!onlyDucter) return undefined;
  if (o.nothingDone && (prsCarried(card.prs).length || read({ ...since, kinds: ["task_event"], text: '"role":"tool"' }).some((e) => (e.body as Bodies["task_event"]).role === "tool"))) return undefined;
  return stood;
}
