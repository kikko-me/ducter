// D1277: what a person's Go on a push was said to, and whether it still stands. A Go is for one target: this
// repository, this branch, this folder. It ends with anything they do to the task afterwards, and with anything that
// came in or changed that they hadn't seen when they said it. Whatever can't be read here has ended: they are asked.
import type { Bodies, LogEvent, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { ownBranchAt } from "@ducter/protocol/src/untrusted.ts";
import { outsideSince, saidSince } from "./said-since.ts";

/** What a push sends and where: the clone in the task's own folder with its branch, or else the task's own branch; and the repository. */
export interface Target { at?: { dir: string; branch: string }; branch?: string; to?: string }
/** The very same one, and all of it known. */
export const sameTarget = (a: Target | undefined, b: Target | undefined): boolean =>
  !!a?.to && a.to === b?.to && !!(a.at?.branch ?? a.branch) && a.branch === b.branch && a.at?.dir === b.at?.dir && a.at?.branch === b.at?.branch;
/** What a push or a PR a question asks for would send. A question that names the task's own copy means the task's own branch. */
export function targetOf(q: { repoDir?: string; branch?: string; to?: string }, place: TaskCard["place"] | undefined): Target {
  const at = q.repoDir && q.branch ? { dir: q.repoDir, branch: q.branch } : undefined;
  const own = place?.kind === "repo" ? place.branch : undefined;
  return { ...(at && !ownBranchAt(place, at) ? { at } : own ? { branch: own } : {}), ...(q.to ? { to: q.to } : {}) };
}

/** The target a card was made for. */
export const onCard = (d: Bodies["decision"]): Target => ((u) => ({ ...(u?.at ? { at: u.at } : {}), ...(u?.branch ? { branch: u.branch } : {}), ...(u?.to ? { to: u.to } : {}) }))(d.untrusted);

type Answer = Bodies["decision_resolved"];
export interface GoStandsDeps {
  log: Pick<LogStore, "read">;
  tasks: { get(taskId: string): TaskCard | undefined; stoppedAt(taskId: string): number; wentOnAt(taskId: string): number };
  /** Every card, its answer, and where in the Log that answer is. */
  cards: ReadonlyMap<string, Bodies["decision"]>;
  answers: ReadonlyMap<string, Answer>;
  answeredAt: ReadonlyMap<string, number>;
}
const ALL = Number.MAX_SAFE_INTEGER;
/** The task is over: what it may do ends with it, also when it is taken up again. */
const OVER = new Set(["done", "superseded", "dropped"]);

export function createGoStands(o: GoStandsDeps) {
  return (r: Answer): boolean => {
    const d = o.cards.get(r.decisionId);
    const seq = o.answeredAt.get(r.decisionId);
    const taskId = d?.taskId;
    if (!d || !taskId || seq === undefined) return false;
    // Taken back: the same question stands again.
    for (const x of o.cards.values()) if (x.again === d.decisionId) return false;
    // D1229's one reading: a Stop or an end that stands since, or one they went on from since.
    if (Math.max(o.tasks.stoppedAt(taskId), o.tasks.wentOnAt(taskId)) > seq) return false;
    if (saidSince(o.log, taskId, seq, { cards: o.cards.values(), answer: (id) => o.answers.get(id), answeredAt: (id) => o.answeredAt.get(id) }) || outsideSince(o.log, taskId, seq)) return false;
    if (o.log.read({ stream: `task:${taskId}`, kinds: ["task_state"], fromSeq: seq + 1, limit: ALL }).some((e) => OVER.has((e.body as Bodies["task_state"]).attention))) return false;
    if (o.tasks.get(taskId)?.untrusted?.from.some((f) => !d.untrusted?.from.includes(f))) return false;
    // It went on in another place, where the same names are another folder and branch: also when it came back.
    const opens = o.log.read({ stream: `task:${taskId}`, kinds: ["task_open"], fromSeq: 0, limit: ALL }) as LogEvent<"task_open">[];
    const then = opens.findLast((e) => e.seq < seq);
    return !!then && opens.every((e) => e.seq < seq || where(e) === where(then));
  };
}

function where(e: LogEvent<"task_open">): string {
  const p = e.body.place;
  return JSON.stringify([p.kind, ("device" in p && p.device) || "local", ...(p.kind === "repo" ? [p.repoPath, p.clone ?? "", p.branch ?? ""] : p.kind === "folder" ? [p.path] : [])]);
}
