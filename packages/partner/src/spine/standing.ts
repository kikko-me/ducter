// D1262: what in the digests' ledger still stands, read from the Log and the tasks as they are now.
//
// A digest freezes what was open when its part of the conversation closed. What ends such an item is
// mostly not in the conversation: a task's result is a `report` on the task's own stream, which the
// digests never read. So on a home of seven weeks 388 items were "still open", 135 of them over by
// their own task, wait or answer. Nothing is written back: an old item closes by being read rightly.
// What nothing shows to be over is never called over.
import type { Bodies, LogEvent } from "../../../protocol/src/index.ts";
import type { LogStore, TaskRegistry } from "../../../protocol/src/internal.ts";
import type { Decision, Ledger, Obligation } from "./digest.ts";

/** holds: shown to be open now. unsure: nothing says either way. over: shown to have ended. */
export type Standing = "holds" | "unsure" | "over";

/** An item as the partner is shown it: `keep`, never left out for room. */
export interface Stood<T> {
  item: T;
  keep: boolean;
  /** The first to give way: a tap whose question's task is done. It may still bind, so its count is said. */
  first?: boolean;
}
export interface StoodLedger {
  open: Stood<Obligation>[];
  inForce: Stood<Decision>[];
}

/** No report is owed any more: its result was given, it was put down, or another task has it. */
const REPORTED: ReadonlySet<string> = new Set(["done", "dropped", "superseded"]);
/** Ended without that being shown: only claimed to be done, or failed with nobody shown to be told. */
const UNSURE: ReadonlySet<string> = new Set(["done_claimed", "failed"]);
/** A tap gives way first only when its task is done: put down, the work may go on elsewhere under the same answer. */
const DONE: ReadonlySet<string> = new Set(["done"]);

export interface Facts {
  /** Where a task stands; undefined when no such task is known. */
  task(id: string): string | undefined;
  /** The question got its answer (or ran out). */
  answered(decisionId: string): boolean;
  /** The wait's last word was that it is armed; undefined when the Log has none, or it ran out unmet. */
  armed(waiterId: string): boolean | undefined;
  /** The event a digest points at. */
  at(seq: number): LogEvent | undefined;
  /** The tasks that event is about: named in it, or opened by the same message. */
  about(seq: number): string[];
  /** A line the person pinned, or one a rule was kept from. */
  rule(seq: number): boolean;
}

/** All of these tasks ended so (`over`), one goes on (`holds`), or nothing tells. */
function byTasks(ids: readonly string[], f: Facts, over: ReadonlySet<string>): Standing {
  const known = ids.map((id) => f.task(id)).filter((s): s is string => s !== undefined);
  if (!known.length) return "unsure";
  if (known.every((s) => over.has(s))) return "over";
  return known.some((s) => !REPORTED.has(s) && !UNSURE.has(s)) ? "holds" : "unsure";
}

export function obligationStands(o: Obligation, f: Facts): Standing {
  const cut = o.ref?.indexOf(":") ?? -1;
  if (o.ref && cut > 0) {
    const [kind, id] = [o.ref.slice(0, cut), o.ref.slice(cut + 1)];
    if (kind === "task") return byTasks([id], f, REPORTED);
    if (kind === "decision") return f.answered(id) ? "over" : "holds";
    if (kind === "waiter") return ((a) => (a === undefined ? "unsure" : a ? "holds" : "over"))(f.armed(id));
  }
  // Said in words, with no id: the end of the task that said it is no evidence that it was done ("open until
  // the next build is tested"). Only a digest that read of it closes it; code only knows it is still at work.
  return byTasks(f.about(o.at), f, REPORTED) === "holds" ? "holds" : "unsure";
}

/**
 * No decision is over by itself: only a later one replaces it, wherever a digest cites it (at their line or
 * at the partner's answer to it). When room is short a tap, with no words of theirs, on a question of a task
 * now done gives way first: mostly it let one step go ahead, but it can settle a rule, so it isn't called over.
 */
export function decisionStands(d: Decision, f: Facts): "holds" | "unsure" | "first" {
  if (f.rule(d.at)) return "holds";
  const e = f.at(d.at);
  const b = e?.kind === "decision_resolved" ? (e.body as Bodies["decision_resolved"]) : undefined;
  if (b && !b.text?.trim() && !b.said && !b.standing && !b.always) {
    const s = byTasks(f.about(d.at), f, DONE);
    return s === "over" ? "first" : s;
  }
  return "unsure";
}

/** The ledger as it stands now, what must be shown first, then the newest of the rest. */
export function standing(l: Ledger, f: Facts): StoodLedger {
  const open: Stood<Obligation>[] = [];
  const inForce: Stood<Decision>[] = [];
  for (const item of l.open) {
    const s = obligationStands(item, f);
    if (s !== "over") open.push({ item, keep: s === "holds" });
  }
  for (const item of l.inForce) {
    const s = decisionStands(item, f);
    inForce.push({ item, keep: s === "holds", ...(s === "first" ? { first: true } : {}) });
  }
  return { open, inForce };
}

/** The facts from the Log and the tasks. Read once per call of the maker: a start is made of one look. */
export function factsOf(d: { log: Pick<LogStore, "read">; tasks: Pick<TaskRegistry, "get">; rule?: (seq: number) => boolean }, l: Ledger): Facts {
  const refs = (kind: string) => l.open.filter((o) => o.ref?.startsWith(`${kind}:`));
  const from = (xs: { at: number }[]) => xs.reduce((m, x) => Math.min(m, x.at), Infinity);
  const answered = new Set<string>();
  const waits = new Map<string, boolean>();
  const each = (kind: "decision_resolved" | "waiter", since: number, take: (e: LogEvent) => void) => {
    if (since === Infinity) return;
    for (let at = since; ; ) {
      const page = d.log.read({ stream: "channel", fromSeq: at, kinds: [kind], limit: 5000 });
      page.forEach(take);
      if (page.length < 5000) return;
      at = page[page.length - 1]!.seq + 1;
    }
  };
  each("decision_resolved", from(refs("decision")), (e) => answered.add((e.body as Bodies["decision_resolved"]).decisionId));
  each("waiter", from(refs("waiter")), (e) => ((b) => (b.state === "expired" ? waits.delete(b.waiterId) : waits.set(b.waiterId, b.state === "armed")))(e.body as Bodies["waiter"]));

  const seen = new Map<number, LogEvent | undefined>();
  const at = (seq: number) => {
    if (!seen.has(seq)) seen.set(seq, d.log.read({ fromSeq: seq, limit: 1 }).find((e) => e.seq === seq));
    return seen.get(seq);
  };
  /** What the message `seq` started or went to, said within the lines after it. */
  const after = new Map<number, string[]>();
  const startedBy = (seq: number): string[] => {
    const had = after.get(seq);
    if (had) return had;
    const out = new Set<string>();
    const jobs = new Set<string>();
    for (const e of d.log.read({ stream: "channel", fromSeq: seq + 1, kinds: ["ack", "job_status", "straight", "ai_msg"], limit: 200 })) {
      if (e.kind === "ack" && (e.body as Bodies["ack"]).replyTo === seq) jobs.add((e.body as Bodies["ack"]).jobId);
      else if (e.kind === "straight" && (e.body as Bodies["straight"]).msgSeq === seq) ((id) => id && out.add(id))((e.body as Bodies["straight"]).taskId);
      else if (e.kind === "ai_msg" && (e.body as Bodies["ai_msg"]).replyTo === seq) named(e).forEach((id) => out.add(id));
      else if (e.kind === "job_status") ((b) => b.taskId && jobs.has(b.jobId) && out.add(b.taskId))(e.body as Bodies["job_status"]);
    }
    after.set(seq, [...out]);
    return [...out];
  };
  /** The tasks an event itself names. */
  const named = (e: LogEvent): string[] => {
    const b = e.body as { taskId?: string; aboutTask?: string; by?: unknown; decisionId?: string };
    const by = (b.by as { taskId?: string } | undefined)?.taskId;
    const ids = [b.taskId, b.aboutTask, typeof by === "string" ? by : undefined];
    if (b.decisionId && e.kind !== "decision") {
      // One, so the search stops at its question just before the answer instead of reading back to the start.
      const q = d.log.read({ stream: "channel", beforeSeq: e.seq, kinds: ["decision"], text: b.decisionId, limit: 1 }).find((x) => (x.body as Bodies["decision"]).decisionId === b.decisionId);
      ids.push((q?.body as Bodies["decision"] | undefined)?.taskId);
    }
    return ids.filter((x): x is string => !!x);
  };
  const about = (seq: number): string[] => {
    const e = at(seq);
    if (!e) return [];
    const own = named(e);
    if (own.length) return own;
    if (e.kind === "ack") {
      const job = (e.body as Bodies["ack"]).jobId;
      const s = d.log.read({ stream: "channel", fromSeq: seq + 1, kinds: ["job_status"], limit: 50 }).find((x) => (x.body as Bodies["job_status"]).jobId === job);
      const id = (s?.body as Bodies["job_status"] | undefined)?.taskId;
      if (id) return [id];
    }
    const to = e.kind === "user_msg" ? seq : (e.body as { replyTo?: number }).replyTo;
    return to ? startedBy(to) : [];
  };
  return {
    task: (id) => d.tasks.get(id)?.attention,
    answered: (id) => answered.has(id),
    armed: (id) => waits.get(id),
    at,
    about,
    rule: d.rule ?? (() => false),
  };
}
