// D1272: what a Go still covers is read from the Log when a task asks, never kept beside it, so an update or a
// restart changes nothing: the answer is the same before and after, by the same reading. It costs a start nothing.
// Whatever can't be read here is not covered, and the person is asked.
import type { Bodies, LogEvent, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { GatedStep } from "@ducter/protocol/src/untrusted.ts";

type At = { dir: string; branch: string } | undefined;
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

  /** They said no since, took it back, stopped the task, or the task was over. */
  const refused = (go: Go): boolean => {
    const taskId = go.d.taskId!;
    for (const d of o.cards.values()) {
      if (d.again === go.d.decisionId) return true;
      if (d.taskId === taskId && (o.answeredAt.get(d.decisionId) ?? 0) > go.seq && ((r) => r?.option === "hold" && r.by === "user")(o.answers.get(d.decisionId))) return true;
    }
    // D1229's one reading: a Stop or an end that stands since, or one they went on from since.
    if (Math.max(o.tasks.stoppedAt(taskId), o.tasks.wentOnAt(taskId)) > go.seq) return true;
    return o.log.read({ stream: `task:${taskId}`, kinds: ["task_state"], fromSeq: go.seq + 1, limit: ALL }).some((e) => OVER.has((e.body as Bodies["task_state"]).attention));
  };
  /**
   * Refused, or something came in that code can't weigh: words typed to the task (or passed on to it by the partner)
   * may be a no, words from a new outside source were not what the person said Go to, and a task on another computer
   * or in another repository has another folder and branch by the same name.
   */
  const over = (go: Go, lines: Bodies["task_event"][]): boolean => {
    const taskId = go.d.taskId!;
    if (lines.some((b) => b.role === "user" && (b.from === "user" || (b.from === "partner" && b.conversation)))) return true;
    for (const d of o.cards.values()) if (d.taskId === taskId && (o.answeredAt.get(d.decisionId) ?? 0) > go.seq && o.answers.get(d.decisionId)?.option === "reply") return true;
    if (o.tasks.get(taskId)?.untrusted?.from.some((f) => !go.d.untrusted!.from.includes(f))) return true;
    const opens = o.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], fromSeq: 0, limit: ALL }) as LogEvent<"task_open">[];
    const then = opens.findLast((e) => e.seq < go.seq);
    if (!then || where(then) !== where(opens.at(-1)!)) return true;
    return refused(go);
  };

  return {
    refused: (r: Answer): boolean => {
      const d = o.cards.get(r.decisionId);
      const seq = o.answeredAt.get(r.decisionId);
      return !d?.taskId || seq === undefined || refused({ d, r, seq });
    },
    /**
     * D1004: the Go that covers this push, and the repository the first push on it went to (the runner's own record,
     * read back from there): the next goes there or nowhere. Only the newest such Go of the task counts.
     */
    covering(taskId: string, at: At): { r: Answer; branch: string; to: string } | undefined {
      const go = newest(taskId, (d) => d.untrusted!.step === "branch_push" && !!d.untrusted!.laterPushes);
      if (!go) return undefined;
      const was = go.d.untrusted!;
      const p = o.tasks.get(taskId)?.place;
      const branch = at?.branch ?? (p?.kind === "repo" ? p.branch : undefined);
      if (!branch || branch !== was.laterPushes || at?.dir !== was.at?.dir) return undefined;
      const lines = since(taskId, go.seq);
      const to = lines.map((b) => (b.role === "system" && b.from === "runner" ? (b.raw as Raw | undefined) : undefined)).find((x) => x?.effect === "outside" && x.what === "push" && x.ref === branch)?.to;
      if (typeof to !== "string" || !to || over(go, lines)) return undefined;
      return { r: go.r, branch, to };
    },
    /**
     * D973, over a restart: the person's last Go of this task (said before `upTo`) that never went out, as the Log
     * has it: no push, PR or mark read back since. `retaken`: Ducter had tried it twice.
     */
    notOut(taskId: string, step: GatedStep, upTo: number, from: string): { r: Answer; at?: { dir: string; branch: string }; retaken: boolean } | undefined {
      const go = newest(taskId, () => true, upTo);
      if (!go || go.d.untrusted!.step !== step) return undefined;
      const said = o.log.read({ fromSeq: go.seq, limit: 1 })[0];
      if (said?.seq !== go.seq || said.ts < from) return undefined;
      const lines = since(taskId, go.seq);
      if (step !== "pr_ready" && lines.some((b) => b.role === "system" && ((x) => x?.effect === "outside" && (step === "branch_push" ? x.what === "push" : x.what !== "push"))(b.raw as Raw | undefined))) return undefined;
      const jobs = o.log.read({ kinds: ["job_status"], text: `${JOB[step]}_${taskId}`, fromSeq: go.seq + 1, limit: ALL }).map((e) => e.body as Bodies["job_status"]).filter((b) => b.jobId === `${JOB[step]}_${taskId}`);
      if (jobs.some((b) => b.state === "done") || over(go, lines)) return undefined;
      const at = go.d.untrusted!.at;
      return { r: go.r, ...(at ? { at } : {}), retaken: jobs.filter((b) => b.state === "failed").length > 1 };
    },
  };
}

function where(e: LogEvent<"task_open">): string {
  const p = e.body.place;
  return JSON.stringify([p.kind, ("device" in p && p.device) || "local", ...(p.kind === "repo" ? [p.repoPath, p.clone ?? "", p.branch ?? ""] : [])]);
}
