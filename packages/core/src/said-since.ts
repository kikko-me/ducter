// Whether the person said or did anything to a task since a place in the Log (D1277): the one reading that ends what
// an earlier Go still allows. Code can't tell a no from a yes, so any word or act of theirs counts. It names what is
// known not to be theirs and counts everything else: a door added later is theirs until it is listed here.
import type { Bodies, ClientFrame } from "@ducter/protocol";
import type { WbRequest } from "@ducter/protocol/src/workbench.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { TurnCause } from "@ducter/protocol/src/turn-door.ts";

const ALL = Number.MAX_SAFE_INTEGER;
/** What starts a turn without a word of the person's. A hand-over is somebody else's words: `outsideSince`. */
const NOT_THEIRS: ReadonlySet<unknown> = new Set<TurnCause>(["result", "rhythm", "news", "handover", "next", "partner", "nudge", "goes_on", "background", "failed", "brief"]);
/**
 * What a client asks about a task that only looks at it. Anything else it asks is something the person did to the task,
 * and is noted there while a Go may stand on it (`actOf`, ws.ts): Stop, a file written, a page moved, whatever comes later.
 */
const LOOKS: ReadonlySet<string> = new Set<ClientFrame["t"]>(["mention_find", "slash_find", "folder_changes", "file_open", "task_history", "task_index", "task_list", "candidates", "open_task", "live_open", "pin", "unpin"]);
const WB_LOOKS: ReadonlySet<string> = new Set<WbRequest["op"]>(["files", "read", "changes", "diff", "seen", "edit_look", "edits_in", "ports", "preview", "point", "sims", "sim_frame", "find", "agent"]);
/** The tasks a client's message does something to, and what it is called. */
export function actOf(f: ClientFrame): { tasks: string[]; act: string } | undefined {
  const x = f as { t: string; taskId?: unknown; taskIds?: unknown; op?: unknown; action?: unknown; patch?: object; req?: { op?: unknown } };
  if (LOOKS.has(x.t) || (x.t === "wb" && WB_LOOKS.has(String(x.req?.op)))) return undefined;
  // Pinned or starred, to find it again: nothing of the work.
  if (x.t === "past_mark" && x.patch && Object.keys(x.patch).every((k) => k === "starred")) return undefined;
  const tasks = [x.taskId, ...(Array.isArray(x.taskIds) ? x.taskIds : [])].filter((id): id is string => typeof id === "string" && !!id);
  const more = x.op ?? x.action ?? x.req?.op;
  return tasks.length ? { tasks, act: typeof more === "string" ? `${x.t} ${more}` : x.t } : undefined;
}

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

const names = (m: Bodies["user_msg"], taskId: string): boolean =>
  !!m.refs?.some((r) => r.kind === "task" && r.id === taskId) || [m.reply, ...(m.quotes ?? [])].some((r) => r?.taskIds?.includes(taskId));

export function saidSince(log: Pick<LogStore, "read">, taskId: string, seq: number, c: Cards): boolean {
  const at = { stream: `task:${taskId}`, fromSeq: seq + 1, limit: ALL };
  for (const d of c.cards) {
    if (d.taskId !== taskId || (c.answeredAt(d.decisionId) ?? 0) <= seq) continue;
    const r = c.answer(d.decisionId);
    // Not now, a reply, or a Go with words of its own; not what stood in for them or closed by itself.
    if (r && r.by !== "default" && r.by !== "standin" && r.by !== "ended" && (r.option !== "go" || r.text?.trim())) return true;
  }
  if (log.read({ ...at, kinds: ["task_event"], lines: true }).some((e) => mayBeTheirs(e.body as Bodies["task_event"]))) return true;
  // Whatever else they did to it (`actOf`), or wrote into its record: what was agreed, its parts, its agent.
  if (log.read({ ...at, origin: "user" }).some((e) => !(e.kind === "pieces" && (e.body as Bodies["pieces"]).seen && !(e.body as Bodies["pieces"]).changes.length))) return true;
  // Said in a conversation, with any partner, with the task named (@, a reply or a quote): words to it, before anybody passes them on.
  if (log.read({ fromSeq: seq + 1, limit: ALL, kinds: ["user_msg"], text: taskId }).some((e) => names(e.body as Bodies["user_msg"], taskId))) return true;
  // Words that wait: in the task's line (After this), or on their way to it from the conversation.
  if (log.read({ ...at, kinds: ["task_held"] }).some((e) => (e.body as Bodies["task_held"]).held.length > 0)) return true;
  return log.read({ fromSeq: seq + 1, limit: ALL, kinds: ["straight"], text: taskId }).some((e) => (e.body as Bodies["straight"]).taskId === taskId);
}
