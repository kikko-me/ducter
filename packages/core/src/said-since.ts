// Whether the person said anything to a task since a place in the Log (D1277, D1272): the one reading that ends what
// an earlier Go still allows. Code can't tell a no from a yes, so any word of theirs counts. It names what is known
// not to be theirs and counts everything else: a door added later is their words until it is listed here.
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { TurnCause } from "@ducter/protocol/src/turn-door.ts";

const ALL = Number.MAX_SAFE_INTEGER;
/** What starts a turn without a word of the person's. A hand-over is somebody else's words: `outsideSince`. */
const NOT_THEIRS: ReadonlySet<unknown> = new Set<TurnCause>(["result", "rhythm", "news", "handover", "next", "partner", "nudge", "goes_on", "background", "failed", "brief"]);
/** What the person does to a task that says nothing about its work: which agent does it, whose it is, its name. */
const NO_WORDS: ReadonlySet<string> = new Set<LogEvent["kind"]>(["body_selected", "task_owner", "task_named"]);

/** A line put into a task that may be the person's. */
export function mayBeTheirs(b: Bodies["task_event"]): boolean {
  if (b.role !== "user") return false;
  if (b.conversation || !b.from || b.from === "user") return true;
  const raw = b.raw as { cause?: unknown; answer?: unknown } | undefined;
  // A card's answer that Ducter carries: the card has it, and is read there.
  if (b.from === "ducter" && raw?.answer === true) return false;
  // Before turns had causes, only the partner's own line could be theirs.
  if (raw?.cause === undefined) return b.from === "partner";
  return !NOT_THEIRS.has(raw.cause);
}

/** Somebody else's words put into a task: a hand-off, a line in an Auto's thread, another agent's. News of its own pull request is what it works on. */
const fromOthers = (b: Bodies["task_event"]): boolean => b.role === "user" && (b.raw as { cause?: unknown } | undefined)?.cause === "handover";
/** Words from outside came in since, that nobody had read when the person said Go. */
export const outsideSince = (log: Pick<LogStore, "read">, taskId: string, seq: number): boolean =>
  log.read({ stream: `task:${taskId}`, fromSeq: seq + 1, limit: ALL, kinds: ["task_event"], lines: true }).some((e) => fromOthers(e.body as Bodies["task_event"]));

/** The cards of a task and their answers, and where in the Log each answer is. */
export interface Cards {
  cards: Iterable<Bodies["decision"]>;
  answer(id: string): Bodies["decision_resolved"] | undefined;
  answeredAt(id: string): number | undefined;
}

export function saidSince(log: Pick<LogStore, "read">, taskId: string, seq: number, c: Cards): boolean {
  const at = { stream: `task:${taskId}`, fromSeq: seq + 1, limit: ALL };
  for (const d of c.cards) {
    if (d.taskId !== taskId || (c.answeredAt(d.decisionId) ?? 0) <= seq) continue;
    const r = c.answer(d.decisionId);
    // Not now, a reply, or a Go with words of its own; not what stood in for them or closed by itself.
    if (r && r.by !== "default" && r.by !== "standin" && r.by !== "ended" && (r.option !== "go" || r.text?.trim())) return true;
  }
  if (log.read({ ...at, kinds: ["task_event"], lines: true }).some((e) => mayBeTheirs(e.body as Bodies["task_event"]))) return true;
  // Whatever else they wrote into its record: what was agreed, its parts, a goal.
  if (log.read({ ...at, origin: "user" }).some((e) => !NO_WORDS.has(e.kind) && !(e.kind === "task_event" && (e.body as Bodies["task_event"]).role !== "user"))) return true;
  // Words that wait: in the task's line (After this), or on their way to it from the conversation.
  if (log.read({ ...at, kinds: ["task_held"] }).some((e) => (e.body as Bodies["task_held"]).held.length > 0)) return true;
  return log.read({ fromSeq: seq + 1, limit: ALL, kinds: ["straight"], text: taskId }).some((e) => (e.body as Bodies["straight"]).taskId === taskId);
}
