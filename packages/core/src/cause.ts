// D1266: the one reader of what started a task (protocol/src/cause.ts). Written once, when the task opens;
// a task from before that is read from its goal's root (D1135) alone. The partner's line about a job is no
// proof: until D1266 it answered the last message beside whatever else woke the turn. Anything else has no
// cause, and whoever asks says nothing. Never "the latest message".
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { TaskCause } from "@ducter/protocol/src/cause.ts";
import type { GoalBody, GoalFrom } from "@ducter/protocol/src/goal.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

const at = (log: LogStore, seq: number): LogEvent | undefined => ((e) => (e?.seq === seq ? e : undefined))(log.read({ fromSeq: seq, limit: 1 })[0]);

/** Every task's opening as far as this file asks about it, read once for all (D1242): never its brief. */
type Opened = { seq: number; at: string } & Pick<Bodies["task_open"], "cause" | "goal" | "origin" | "own">;
const opensOf = new WeakMap<LogStore, { upTo: number; by: Map<string, Opened> }>();
function openOf(log: LogStore, taskId: string): Opened | undefined {
  let o = opensOf.get(log);
  if (!o) opensOf.set(log, (o = { upTo: 0, by: new Map() }));
  const head = log.head();
  if (head > o.upTo) {
    for (const e of log.read({ fromSeq: o.upTo ? o.upTo + 1 : 0, kinds: ["task_open"], limit: Number.MAX_SAFE_INTEGER }) as LogEvent<"task_open">[]) {
      const { taskId: id, cause, goal, origin, own } = e.body;
      if (!o.by.has(id)) o.by.set(id, { seq: e.seq, at: e.ts, cause, goal, origin, own });
    }
    o.upTo = head;
  }
  return o.by.get(taskId);
}

/** What the door that opens a task knows about where it came from, as the record. */
export function recordCause(log: LogStore, input: { own?: string; origin?: "you"; goalFrom?: GoalFrom }): TaskCause | undefined {
  const f = input.goalFrom;
  if (f?.turn?.length) {
    const sorted = (l: number[]) => [...new Set(l)].sort((a, b) => a - b);
    const from = sorted((f.said ?? []).filter((s) => at(log, s)?.kind === "user_msg"));
    if (from.length) return { said: from };
    const seqs = sorted(f.turn);
    return seqs.every((s) => at(log, s)?.kind === "user_msg") ? { said: seqs } : { turn: seqs };
  }
  if (f?.message) return { message: f.message };
  if (f?.routine) return { routine: f.routine };
  return input.origin === "you" && input.own?.trim() ? { own: true } : undefined;
}

interface Jobs {
  upTo: number;
  /** The message each of the partner's jobs answers. */
  replyTo: Map<string, number>;
  /** The partner's jobs on each task, oldest first. */
  jobs: Map<string, string[]>;
  /** The messages of theirs passed on to each task (sent_on), oldest first. */
  sent: Map<string, number[]>;
}
const jobsOf = new WeakMap<LogStore, Jobs>();
function jobs(log: LogStore): Jobs {
  let j = jobsOf.get(log);
  if (!j) jobsOf.set(log, (j = { upTo: 0, replyTo: new Map(), jobs: new Map(), sent: new Map() }));
  const head = log.head();
  if (head <= j.upTo) return j;
  for (const e of log.read({ fromSeq: j.upTo ? j.upTo + 1 : 0, kinds: ["ack", "job_status", "sent_on"], limit: Number.MAX_SAFE_INTEGER })) {
    if (e.kind === "ack") {
      const b = e.body as Bodies["ack"];
      if (b.replyTo) j.replyTo.set(b.jobId, b.replyTo);
      continue;
    }
    if (e.kind === "sent_on") {
      const b = e.body as Bodies["sent_on"];
      j.sent.set(b.taskId, [...(j.sent.get(b.taskId) ?? []), b.msgSeq]);
      continue;
    }
    const b = e.body as Bodies["job_status"];
    if (e.origin !== "partner" || !b.taskId) continue;
    const had = j.jobs.get(b.taskId);
    if (!had) j.jobs.set(b.taskId, [b.jobId]);
    else if (!had.includes(b.jobId)) had.push(b.jobId);
  }
  j.upTo = head;
  return j;
}

/** The message a job of the partner's answers. */
export const replyToOf = (log: LogStore, jobId: string): number | undefined => jobs(log).replyTo.get(jobId);

/**
 * Whether a task's card may stand under a message a line of the partner's about it answered: one that woke
 * the turn which opened it, or one said since, which took it up again. An older one is the line's own way back
 * to a chat (work opened on another task's result), never what this work is about.
 */
export function mayStandUnder(log: LogStore, taskId: string, seq: number): boolean {
  const open = openOf(log, taskId);
  const c = causeOf(log, taskId);
  return !!open && at(log, seq)?.kind === "user_msg" && (seq > open.seq || (!!c && "said" in c && c.said.includes(seq)));
}

/** The messages the partner's own lines about a task answered, or that were passed on to it: where its card may stand, oldest first. */
export const answeredOn = (log: LogStore, taskId: string): number[] => ((j) => [...(j.jobs.get(taskId) ?? []).flatMap((id) => j.replyTo.get(id) ?? []), ...(j.sent.get(taskId) ?? [])].sort((a, b) => a - b))(jobs(log)).filter((s) => mayStandUnder(log, taskId, s));

/** Whether a task was already there when this message was said: it took the words on beside its own work. No opening in the Log: not known, so false. */
export const wasThereBefore = (log: LogStore, taskId: string, seq: number): boolean => ((o) => !!o && o.seq < seq)(openOf(log, taskId));

/** Whether the Log holds this task's opening. */
export const hasOpened = (log: LogStore, taskId: string): boolean => !!openOf(log, taskId);

/** What started a task; undefined: no record says. */
export function causeOf(log: LogStore, taskId: string): TaskCause | undefined {
  const open = openOf(log, taskId);
  if (!open) return undefined;
  const b = open;
  if (b.cause) return b.cause;
  if (b.goal) {
    const root = log.read({ stream: "goals", kinds: ["goal"], text: b.goal, limit: 5 }).map((e) => e.body as GoalBody).find((g) => g.goalId === b.goal)?.root;
    if (root && "said" in root && root.said.every((s) => at(log, s)?.kind === "user_msg")) return { said: root.said };
    if (root && "opened" in root) return { own: true };
    if (root) return undefined;
  }
  return b.origin === "you" && b.own?.trim() ? { own: true } : undefined;
}

/** The person's messages that started a task. Work a report or a Go started has none: which of their words it goes back to is not known. */
export function saidOf(log: LogStore, taskId: string): LogEvent<"user_msg">[] {
  const c = causeOf(log, taskId);
  return c && "said" in c ? c.said.flatMap((s) => ((e) => (e?.kind === "user_msg" ? [e as LogEvent<"user_msg">] : []))(at(log, s))) : [];
}

/** The one message a task's card hangs under; 0: under none. */
export const startedBy = (log: LogStore, taskId: string): number => ((m) => (m.length === 1 ? m[0]!.seq : 0))(saidOf(log, taskId));

/** The person's words that started a task, to be quoted: one message's, or what they typed when they opened it (seq 0, it has no bubble). */
export function startWords(log: LogStore, taskId: string): { seq: number; at: string; text: string } | undefined {
  const c = causeOf(log, taskId);
  if (c && "own" in c) return ((o) => (o?.own?.trim() ? { seq: 0, at: o.at, text: o.own.trim() } : undefined))(openOf(log, taskId));
  const m = saidOf(log, taskId);
  const text = m.length === 1 ? String(m[0]!.body.text ?? "").trim() : "";
  return text ? { seq: m[0]!.seq, at: m[0]!.ts, text } : undefined;
}
