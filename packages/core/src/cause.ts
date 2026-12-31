// D1266: the one reader of what started a task (protocol/src/cause.ts). Written once, when the task opens;
// a task from before that is read only where a record names both the task and the message: its goal's root
// (D1135), else the partner's own line that answered that message with that job. Anything else has no cause,
// and whoever asks says nothing. Never "the latest message".
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { TaskCause } from "@ducter/protocol/src/cause.ts";
import type { GoalBody, GoalFrom } from "@ducter/protocol/src/goal.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

const at = (log: LogStore, seq: number): LogEvent | undefined => ((e) => (e?.seq === seq ? e : undefined))(log.read({ fromSeq: seq, limit: 1 })[0]);
const openOf = (log: LogStore, taskId: string) => log.read({ stream: `task:${taskId}`, kinds: ["task_open"], fromSeq: 0, limit: 1 })[0] as LogEvent<"task_open"> | undefined;

/** What the door that opens a task knows about where it came from, as the record. */
export function recordCause(log: LogStore, input: { own?: string; origin?: "you"; goalFrom?: GoalFrom }): TaskCause | undefined {
  const f = input.goalFrom;
  if (f?.turn?.length) {
    const seqs = [...new Set(f.turn)].sort((a, b) => a - b);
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
}
const jobsOf = new WeakMap<LogStore, Jobs>();
function jobs(log: LogStore): Jobs {
  let j = jobsOf.get(log);
  if (!j) jobsOf.set(log, (j = { upTo: 0, replyTo: new Map(), jobs: new Map() }));
  const head = log.head();
  if (head <= j.upTo) return j;
  for (const e of log.read({ fromSeq: j.upTo + 1, kinds: ["ack", "job_status"], limit: Number.MAX_SAFE_INTEGER })) {
    if (e.kind === "ack") {
      const b = e.body as Bodies["ack"];
      if (b.replyTo) j.replyTo.set(b.jobId, b.replyTo);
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

/** The messages the partner's own lines about a task answered, oldest first: what may hold its card besides its start. */
export const answeredOn = (log: LogStore, taskId: string): number[] => ((j) => (j.jobs.get(taskId) ?? []).flatMap((id) => j.replyTo.get(id) ?? []))(jobs(log));

/** What started a task; undefined: no record says. */
export function causeOf(log: LogStore, taskId: string): TaskCause | undefined {
  const open = openOf(log, taskId);
  if (!open) return undefined;
  const b = open.body;
  if (b.cause) return b.cause;
  if (b.goal) {
    const root = log.read({ stream: "goals", kinds: ["goal"], text: b.goal, limit: 5 }).map((e) => e.body as GoalBody).find((g) => g.goalId === b.goal)?.root;
    if (root && "said" in root && root.said.every((s) => at(log, s)?.kind === "user_msg")) return { said: root.said };
    if (root && "opened" in root) return { own: true };
    if (root) return undefined;
  }
  if (b.origin === "you" && b.own?.trim()) return { own: true };
  const seq = answeredOn(log, taskId)[0];
  return seq && seq < open.seq && at(log, seq)?.kind === "user_msg" ? { said: [seq] } : undefined;
}

/** The person's messages a task goes back to: the turn's own, or those of the one task whose reports woke it. */
export function saidOf(log: LogStore, taskId: string, seen = new Set<string>()): LogEvent<"user_msg">[] {
  if (seen.has(taskId)) return [];
  seen.add(taskId);
  const c = causeOf(log, taskId);
  if (c && "said" in c) return c.said.flatMap((s) => ((e) => (e?.kind === "user_msg" ? [e as LogEvent<"user_msg">] : []))(at(log, s)));
  if (!c || !("turn" in c)) return [];
  const from = new Set(c.turn.map((s) => ((e) => (e?.kind === "report" ? (e.body as Bodies["report"]).taskId : undefined))(at(log, s))));
  const one = from.size === 1 ? [...from][0] : undefined;
  return one ? saidOf(log, one, seen) : [];
}

/** The one message a task's card hangs under; 0: under none. */
export const startedBy = (log: LogStore, taskId: string): number => ((m) => (m.length === 1 ? m[0]!.seq : 0))(saidOf(log, taskId));

/** The person's words that started a task, to be quoted: one message's, or what they typed when they opened it (seq 0, it has no bubble). */
export function startWords(log: LogStore, taskId: string): { seq: number; at: string; text: string } | undefined {
  const c = causeOf(log, taskId);
  if (c && "own" in c) return ((e) => (e?.body.own?.trim() ? { seq: 0, at: e.ts, text: e.body.own.trim() } : undefined))(openOf(log, taskId));
  const m = saidOf(log, taskId);
  const text = m.length === 1 ? String(m[0]!.body.text ?? "").trim() : "";
  return text ? { seq: m[0]!.seq, at: m[0]!.ts, text } : undefined;
}
