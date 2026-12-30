// D1251: finished work that Ducter woke again, for a turn that failed before it did anything, is finished again. hel,
// 2026-12-30: a task whose report said done, its pull request merged, heard one more piece of news; its agent's plan
// had run out, the turn failed within a second, and the task stood among those that need the person, saying nothing.
import type { Attention, Bodies, LogEvent, TaskCard } from "./index.ts";
import { prsCarried } from "./pr-state.ts";
import { isOnlyDucter, isTurnCause } from "./turn-door.ts";

type Read = (o: { stream?: string; fromSeq?: number; limit?: number; kinds?: LogEvent["kind"][]; text?: string }) => LogEvent[];
type Raw = { kind?: string; outcome?: string; reason?: string; cause?: unknown; answer?: unknown } | undefined;

/**
 * Where a task stood once its last report said done; undefined unless all of this holds: that report asked nothing
 * and was taken as done, no pull request of it is open, no words of the person wait for its next turn, only Ducter
 * spoke to it since, and what that started ended by a failure, with no tool used and nothing said but the failure itself.
 */
export function finishedAgain(read: Read, card: Pick<TaskCard, "taskId" | "prs" | "pendingDecision" | "held">): Extract<Attention, "done" | "done_claimed"> | undefined {
  const stream = `task:${card.taskId}`;
  const last = read({ stream, kinds: ["report"], limit: 1 }).at(-1);
  const said = last?.body as Bodies["report"] | undefined;
  if (!last || said!.state !== "done" || said!.questions?.length || card.pendingDecision || card.held?.length || prsCarried(card.prs).length) return undefined;
  const since = { stream, fromSeq: last.seq + 1, limit: 5000 };
  // A report held back for a look, or for a card of its own, was never taken as done.
  const stood = read({ ...since, kinds: ["task_state"] }).map((e) => (e.body as Bodies["task_state"]).attention).findLast((a) => a === "done" || a === "done_claimed");
  if (stood !== "done" && stood !== "done_claimed") return undefined;
  const all = read({ ...since, kinds: ["task_event"] }).map((e) => e.body as Bodies["task_event"]);
  // The turn it reported in goes on for a moment (its closing words): what counts starts with the first words after it.
  const lines = all.slice(Math.max(0, all.findIndex((b) => b.role === "user")));
  // Words from a Ducter before there were causes say only who said them.
  let spoke: boolean | undefined;
  const personSpoke = () => (spoke ??= read({ fromSeq: last.seq + 1, limit: 1, kinds: ["user_msg"] }).length > 0);
  const onlyDucter = (b: Bodies["task_event"]) => {
    const { cause, answer } = (b.raw as Raw) ?? {};
    return isTurnCause(cause) ? isOnlyDucter(cause) : !answer && (b.from ?? "user") !== "user" && !personSpoke();
  };
  const ends = lines.filter((b) => (b.raw as Raw)?.kind === "turn_ended").map((b) => b.raw as Raw);
  if (ends.at(-1)?.outcome !== "failed") return undefined;
  // An agent says its own failure as words too ("You've hit your limit").
  const failure = (text: string) => ends.some((r) => !!r?.reason && (r.reason.includes(text) || text.includes(r.reason)));
  const nothing = lines.every((b) => (b.role === "user" ? onlyDucter(b) : b.role === "tool" ? false : b.role !== "assistant" || failure((b.text ?? "").trim())));
  return nothing ? stood : undefined;
}
