// D1262: what in the digests' ledger still stands, read from the Log and the tasks as they are now.
//
// A digest freezes what was open when its part of the conversation closed. What ends such an item is
// mostly not in the conversation: a task's result is a `report` on the task's own stream, which the
// digests never read, and a promise the partner wrote about a task has no id a later digest could
// close. So on a home of seven weeks 388 items were "still open", 213 of them over for good
// (D1262). Nothing is written back: an old item closes by being read rightly.
import type { Bodies, LogEvent } from "../../../protocol/src/index.ts";
import type { LogStore, TaskRegistry } from "../../../protocol/src/internal.ts";
import type { Decision, Ledger, Obligation } from "./digest.ts";

/** holds: shown to be open now. unsure: nothing says either way. over: shown to have ended. */
export type Standing = "holds" | "unsure" | "over";

/** An item as the partner is shown it: `keep`, never left out for room. */
export interface Stood<T> {
  item: T;
  keep: boolean;
}
export interface StoodLedger {
  open: Stood<Obligation>[];
  inForce: Stood<Decision>[];
  /** One-time answers whose work is over: found by looking, not carried. */
  spent: number;
}

/** A task that reached its end: its result was given, or it was put down. */
const ENDED: ReadonlySet<string> = new Set(["done", "done_claimed", "failed", "dropped", "superseded"]);

export interface Facts {
  /** Where a task stands; undefined when no such task is known. */
  task(id: string): string | undefined;
  /** The question got its answer (or ran out). */
  answered(decisionId: string): boolean;
  /** The wait's last word was that it is armed; undefined when the Log has none. */
  armed(waiterId: string): boolean | undefined;
  /** The event a digest points at. */
  at(seq: number): LogEvent | undefined;
  /** The tasks that event is about: named in it, or opened by the same message. */
  about(seq: number): string[];
  /** A line the person pinned, or one a rule was kept from. */
  rule(seq: number): boolean;
}

/** All of these tasks ended (`over`), one goes on (`holds`), or there is none to tell by. */
function byTasks(ids: readonly string[], f: Facts): Standing {
  const known = ids.map((id) => f.task(id)).filter((s): s is string => s !== undefined);
  if (!known.length) return "unsure";
  return known.every((s) => ENDED.has(s)) ? "over" : "holds";
}

export function obligationStands(o: Obligation, f: Facts): Standing {
  const cut = o.ref?.indexOf(":") ?? -1;
  if (o.ref && cut > 0) {
    const [kind, id] = [o.ref.slice(0, cut), o.ref.slice(cut + 1)];
    if (kind === "task") return byTasks([id], f);
    if (kind === "decision") return f.answered(id) ? "over" : "holds";
    if (kind === "waiter") return ((a) => (a === undefined ? "unsure" : a ? "holds" : "over"))(f.armed(id));
  }
  return byTasks(f.about(o.at), f);
}

/** A decision in the person's own words binds until they say otherwise; a tap on one question ends with its work. */
const theirWords = (e: LogEvent | undefined): boolean =>
  !!e && e.origin === "user" && (e.kind === "user_msg" || (e.kind === "decision_resolved" && !!(e.body as Bodies["decision_resolved"]).text?.trim()));
const ONE_TIME: ReadonlySet<string> = new Set(["decision_resolved", "job_status", "bridge_msg", "ack"]);

export function decisionStands(d: Decision, f: Facts): Standing {
  if (f.rule(d.at)) return "holds";
  const e = f.at(d.at);
  if (theirWords(e)) return "unsure"; // carried as far as there is room, never called over
  const by = byTasks(f.about(d.at), f);
  return by === "unsure" && e && ONE_TIME.has(e.kind) ? "over" : by;
}

/** The ledger as it stands now, what must be shown first, then the newest of the rest. */
export function standing(l: Ledger, f: Facts): StoodLedger {
  const open: Stood<Obligation>[] = [];
  const inForce: Stood<Decision>[] = [];
  let spent = 0;
  for (const item of l.open) {
    const s = obligationStands(item, f);
    if (s !== "over") open.push({ item, keep: s === "holds" });
  }
  for (const item of l.inForce) {
    const s = decisionStands(item, f);
    if (s === "over") spent++;
    else inForce.push({ item, keep: s === "holds" });
  }
  return { open, inForce, spent };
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
  each("waiter", from(refs("waiter")), (e) => ((b) => waits.set(b.waiterId, b.state === "armed"))(e.body as Bodies["waiter"]));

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
