// D1272: what a Go still covers is read from the Log when a task asks, never kept beside it, so an update or a
// restart changes nothing: the answer is the same before and after, by the same reading. It costs a start nothing.
// Whatever can't be read here is not covered, and the person is asked.
import type { Bodies, LogEvent, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { GatedStep } from "@ducter/protocol/src/untrusted.ts";
import { outsideSince, saidSince } from "./said-since.ts";

/** What a push would send and where: the folder and branch when it isn't the task's own, and the repository. */
export interface Target { at?: { dir: string; branch: string }; to?: string }
/** The very same one, and both known. */
export const sameTarget = (a: Target | undefined, b: Target | undefined): boolean => !!a?.to && a.to === b?.to && a.at?.dir === b.at?.dir && a.at?.branch === b.at?.branch;
type Card = Bodies["decision"];
type Answer = Bodies["decision_resolved"];
interface Go { d: Card; r: Answer; seq: number }

export interface GoLastsDeps {
  log: Pick<LogStore, "read">;
  tasks: { get(taskId: string): TaskCard | undefined; stoppedAt(taskId: string): number; wentOnAt(taskId: string): number };
  /** Every card, its answer, and where in the Log that answer is: what `decisions.ts` reads at its start anyway. */
  cards: ReadonlyMap<string, Card>;
  answers: ReadonlyMap<string, Answer>;
  answeredAt: ReadonlyMap<string, number>;
}

const ALL = Number.MAX_SAFE_INTEGER;
/** The task is over: what it may do ends with it, also when it is taken up again. */
const OVER = new Set(["done", "superseded", "dropped"]);
const JOB: Record<GatedStep, string> = { branch_push: "push", pr_open: "pr", pr_ready: "ready" };
interface Raw { effect?: unknown; what?: unknown; ref?: unknown; to?: unknown }

export function createGoLasts(o: GoLastsDeps) {
  const newest = (taskId: string, fits: (d: Card) => boolean, upTo = ALL): Go | undefined => {
    let best: Go | undefined;
    for (const d of o.cards.values()) {
      if (d.taskId !== taskId || !d.untrusted?.step || !fits(d)) continue;
      const r = o.answers.get(d.decisionId);
      const seq = o.answeredAt.get(d.decisionId);
      if (r?.option === "go" && r.by === "user" && seq !== undefined && seq <= upTo && seq > (best?.seq ?? 0)) best = { d, r, seq };
    }
    return best;
  };
  /** What was said to the task and what Ducter noted in it since. */
  const since = (taskId: string, seq: number) => o.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], fromSeq: seq + 1, limit: ALL, lines: true }).map((e) => e.body as Bodies["task_event"]);

  /**
   * Whether anything since ended it: a word of theirs, by whatever door (said-since.ts), which may be a no; somebody
   * else's words, which weren't there when they said Go; a Stop; the task over; and a task that went on in another
   * place, where the same names are another folder and branch.
   */
  const over = (go: Go): boolean => {
    const taskId = go.d.taskId!;
    for (const d of o.cards.values()) if (d.again === go.d.decisionId) return true;
    // D1229's one reading: a Stop or an end that stands since, or one they went on from since.
    if (Math.max(o.tasks.stoppedAt(taskId), o.tasks.wentOnAt(taskId)) > go.seq) return true;
    if (saidSince(o.log, taskId, go.seq, { cards: o.cards.values(), answer: (id) => o.answers.get(id), answeredAt: (id) => o.answeredAt.get(id) }) || outsideSince(o.log, taskId, go.seq)) return true;
    if (o.log.read({ stream: `task:${taskId}`, kinds: ["task_state"], fromSeq: go.seq + 1, limit: ALL }).some((e) => OVER.has((e.body as Bodies["task_state"]).attention))) return true;
    if (o.tasks.get(taskId)?.untrusted?.from.some((f) => !go.d.untrusted!.from.includes(f))) return true;
    const opens = o.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], fromSeq: 0, limit: ALL }) as LogEvent<"task_open">[];
    const then = opens.findLast((e) => e.seq < go.seq);
    return !then || where(then) !== where(opens.at(-1)!);
  };

  return {
    stands: (r: Answer): boolean => {
      const d = o.cards.get(r.decisionId);
      const seq = o.answeredAt.get(r.decisionId);
      return !!d?.taskId && seq !== undefined && !over({ d, r, seq });
    },
    /** D1004: the Go that covers this push: to its very target, once a first push on it went there. Only the newest such Go of the task counts. */
    covering(taskId: string, target: Target): { r: Answer; branch: string } | undefined {
      const go = newest(taskId, (d) => d.untrusted!.step === "branch_push" && !!d.untrusted!.laterPushes);
      const was = go?.d.untrusted;
      if (!go || !sameTarget(target, was)) return undefined;
      const p = o.tasks.get(taskId)?.place;
      const branch = target.at?.branch ?? (p?.kind === "repo" ? p.branch : undefined);
      if (!branch || branch !== was!.laterPushes || !since(taskId, go.seq).some((b) => went(b, "push", branch, was!.to))) return undefined;
      return over(go) ? undefined : { r: go.r, branch };
    },
    /**
     * D973, over a restart: the person's last Go of this task (said before `upTo`) that never went out, as the Log
     * has it: no push, PR or mark read back since. `retaken`: Ducter had tried it twice.
     */
    notOut(taskId: string, step: GatedStep, upTo: number, from: string): { r: Answer; retaken: boolean } | undefined {
      const go = newest(taskId, () => true, upTo);
      if (!go || go.d.untrusted!.step !== step) return undefined;
      const said = o.log.read({ fromSeq: go.seq, limit: 1 })[0];
      if (said?.seq !== go.seq || said.ts < from) return undefined;
      const lines = since(taskId, go.seq);
      if (step !== "pr_ready" && lines.some((b) => b.role === "system" && ((x) => x?.effect === "outside" && (step === "branch_push" ? x.what === "push" : x.what !== "push"))(b.raw as Raw | undefined))) return undefined;
      const jobs = o.log.read({ kinds: ["job_status"], text: `${JOB[step]}_${taskId}`, fromSeq: go.seq + 1, limit: ALL }).map((e) => e.body as Bodies["job_status"]).filter((b) => b.jobId === `${JOB[step]}_${taskId}`);
      if (jobs.some((b) => b.state === "done") || over(go)) return undefined;
      return { r: go.r, retaken: jobs.filter((b) => b.state === "failed").length > 1 };
    },
  };
}

/** The runner's own line that a push went out, read back from there. */
const went = (b: Bodies["task_event"], what: string, ref: string, to: string | undefined): boolean =>
  b.role === "system" && b.from === "runner" && ((x) => x?.effect === "outside" && x.what === what && x.ref === ref && x.to === to)(b.raw as Raw | undefined);

function where(e: LogEvent<"task_open">): string {
  const p = e.body.place;
  return JSON.stringify([p.kind, ("device" in p && p.device) || "local", ...(p.kind === "repo" ? [p.repoPath, p.clone ?? "", p.branch ?? ""] : [])]);
}
