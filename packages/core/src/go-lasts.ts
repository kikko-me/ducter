// D1272: what a Go still covers is read from the Log when a task asks, never kept beside it, so an update or a
// restart changes nothing: the answer is the same before and after, by the same reading. It costs a start nothing.
// Whether the Go still stands, and what it was said to, is go-stands.ts. Whatever can't be read is not covered.
import type { Bodies } from "@ducter/protocol";
import type { GatedStep } from "@ducter/protocol/src/untrusted.ts";
import { inWords, onCard, sameTarget, type GoStandsDeps, type Target } from "./go-stands.ts";

type Card = Bodies["decision"];
type Answer = Bodies["decision_resolved"];
interface Go { d: Card; r: Answer; seq: number }

const ALL = Number.MAX_SAFE_INTEGER;
const JOB: Record<GatedStep, string> = { branch_push: "push", pr_open: "pr", pr_ready: "ready" };
interface Raw { effect?: unknown; what?: unknown; ref?: unknown; to?: unknown }

export function createGoLasts(o: GoStandsDeps, stands: (r: Answer) => boolean) {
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

  return {
    /** D1004: the Go that covers this push: to its very target, once a first push on it went there. Only the newest such Go of the task counts. */
    covering(taskId: string, target: Target): { r: Answer; branch: string } | undefined {
      const go = newest(taskId, (d) => d.untrusted!.step === "branch_push" && !!d.untrusted!.laterPushes);
      const was = go?.d.untrusted;
      // Said in words, it was for that one push; an older Go doesn't come back in its place.
      if (!go || inWords(go.r) || !sameTarget(target, was)) return undefined;
      const branch = target.at?.branch ?? target.branch;
      if (!branch || branch !== was!.laterPushes || !since(taskId, go.seq).some((b) => went(b, "push", branch, was!.to))) return undefined;
      return stands(go.r) ? { r: go.r, branch } : undefined;
    },
    /**
     * D973, over a restart: the person's last Go of this task (said before `upTo`) that never went out, as the Log
     * has it: no push, PR or mark read back since. `retaken`: Ducter had tried it twice.
     */
    notOut(taskId: string, step: GatedStep, upTo: number, from: string): { r: Answer; target: Target; retaken: boolean } | undefined {
      const go = newest(taskId, () => true, upTo);
      if (!go || go.d.untrusted!.step !== step) return undefined;
      const said = o.log.read({ fromSeq: go.seq, limit: 1 })[0];
      if (said?.seq !== go.seq || said.ts < from) return undefined;
      const lines = since(taskId, go.seq);
      if (step !== "pr_ready" && lines.some((b) => b.role === "system" && ((x) => x?.effect === "outside" && (step === "branch_push" ? x.what === "push" : x.what !== "push"))(b.raw as Raw | undefined))) return undefined;
      const jobs = o.log.read({ kinds: ["job_status"], text: `${JOB[step]}_${taskId}`, fromSeq: go.seq + 1, limit: ALL }).map((e) => e.body as Bodies["job_status"]).filter((b) => b.jobId === `${JOB[step]}_${taskId}`);
      if (jobs.some((b) => b.state === "done") || !stands(go.r)) return undefined;
      return { r: go.r, target: onCard(go.d), retaken: jobs.filter((b) => b.state === "failed").length > 1 };
    },
  };
}

/** The runner's own line that a push went out, read back from there. */
const went = (b: Bodies["task_event"], what: string, ref: string, to: string | undefined): boolean =>
  b.role === "system" && b.from === "runner" && ((x) => x?.effect === "outside" && x.what === what && x.ref === ref && x.to === to)(b.raw as Raw | undefined);
