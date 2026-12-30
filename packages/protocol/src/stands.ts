// D1229 (design/work-engine.md §6): does a Stop of the person's stand on this task, since when, and what came in
// under it. The one reading of it, out of the Log: the home's registry keeps it (`tasks.stopOf`), and the door,
// cards, lists, defaults, Autos and Continue all ask there. Nobody writes the answer down a second time, so
// nothing is left to undo when the person goes on.
import type { Bodies, LogEvent } from "./index.ts";
import { causeOf, isTheirs, isTurnCause } from "./turn-door.ts";

/**
 * Who a gesture on their work is by: their own tap, just now; a word of theirs, by its place in the Log; nobody
 * (false, or not said), which is every timer, start, file and door of Ducter's. Only a door their tap or words come
 * through says it was them: a Stop of theirs ends by nobody else.
 */
export type Asked = "tap" | number | false;

export interface TaskStop {
  /** stop: they stopped it; left: it kept stopping without a report, and they left it so on its card (D1164). */
  why: "stop" | "left";
  /** The event that began it: which Stop this is. */
  seq: number;
  at: string;
  /** Where it stands among what they said: just before the message that asked for it, so what else that message asked for comes after. */
  place: number;
  /** What came in meanwhile and waits for them to go on: news, results, rounds, hand-overs. Never their own words. */
  came: number;
  /** Nothing of its was cut off: no turn ran and no word waited. */
  rested?: true;
  /** They ended the task since: nothing starts in it, and it holds nothing beside it any more (its Auto's next round is a task of its own). */
  ended?: true;
}

type Standing = Omit<TaskStop, "came" | "ended"> & { came: Set<number> };
interface Raw { stands?: unknown; stop?: unknown; rested?: unknown; stalls?: unknown; owed?: unknown; cause?: unknown; answer?: boolean; opening?: unknown; letGo?: unknown; carried?: unknown; endedByPerson?: unknown }

export interface Stands {
  /** One event; the task whose answer it changed, if any. */
  fold(e: LogEvent): string | undefined;
  of(taskId: string): TaskStop | undefined;
  /** Where they last stopped or ended it, and have not gone on since; 0: nowhere. */
  place(taskId: string): number;
  /** Where a Stop of theirs last ended: their words, Continue, or a move they asked for. 0: never. */
  wentOn(taskId: string): number;
  /** The tasks a Stop stands on. */
  tasks(): string[];
  /** The first event that anything standing on it rests on: a Stop, or an older card they left it stopped on. */
  since(taskId: string): number;
}

export function createStands(): Stands {
  const stops = new Map<string, Standing>();
  const lefts = new Map<string, Standing>();
  const ended = new Map<string, number>();
  const wentOn = new Map<string, number>();
  /** Cards that ask about a task that kept stopping: which task each is about. */
  const asks = new Map<string, string>();
  const standing = (taskId: string) => stops.get(taskId) ?? lefts.get(taskId);
  return {
    fold(e) {
      if (e.kind === "decision") {
        const b = e.body as Bodies["decision"];
        if (b.stalled && b.taskId) asks.set(b.decisionId, b.taskId);
        return;
      }
      if (e.kind === "decision_resolved") {
        const b = e.body as Bodies["decision_resolved"];
        const taskId = asks.get(b.decisionId);
        asks.delete(b.decisionId);
        if (!taskId || b.option !== "hold" || b.by !== "user") return;
        lefts.set(taskId, { why: "left", seq: e.seq, at: e.ts, place: e.seq, came: new Set() });
        return taskId;
      }
      if (e.kind === "report") return lefts.delete((e.body as Bodies["report"]).taskId) ? (e.body as Bodies["report"]).taskId : undefined;
      if (e.kind !== "task_event") return;
      const b = e.body as Bodies["task_event"];
      const raw = b.raw as Raw | undefined;
      if (!raw || typeof raw !== "object") return;
      const { taskId } = b;
      if (raw.endedByPerson === true) ended.set(taskId, e.seq);
      if (typeof raw.stands === "boolean") {
        if (!raw.stands) return wentOn.set(taskId, e.seq), ended.delete(taskId), stops.delete(taskId) ? taskId : undefined;
        const place = typeof raw.stop === "number" ? raw.stop - 0.5 : e.seq;
        const had = stops.get(taskId);
        // One asked for before another that stands moves nothing back.
        if (had) return void (had.place = Math.max(had.place, place));
        stops.set(taskId, { why: "stop", seq: e.seq, at: e.ts, place, came: new Set(), ...(raw.rested === true ? { rested: true } : {}) });
        return taskId;
      }
      if (raw.stalls === 0) return lefts.delete(taskId) ? taskId : undefined;
      const s = standing(taskId);
      if (!s) return;
      if (b.role === "user" && raw.owed === true) {
        const cause = causeOf({ from: b.from, ...(isTurnCause(raw.cause) ? { cause: raw.cause } : {}), ...(raw.answer ? { answer: true } : {}), ...(b.conversation ? { conversation: b.once ? "once" : true } : {}) });
        if (raw.opening === true || isTheirs(cause) || e.seq < s.seq) return;
        return s.came.add(e.seq), taskId;
      }
      let gone = false;
      for (const l of [raw.letGo, raw.carried]) if (Array.isArray(l)) for (const seq of l) gone = s.came.delete(seq as number) || gone;
      return gone ? taskId : undefined;
    },
    of(taskId) {
      const s = standing(taskId);
      return s && { ...s, came: s.came.size, ...((ended.get(taskId) ?? 0) > s.seq ? { ended: true as const } : {}) };
    },
    place: (taskId) => Math.max(stops.get(taskId)?.place ?? 0, ended.get(taskId) ?? 0),
    wentOn: (taskId) => wentOn.get(taskId) ?? 0,
    tasks: () => [...new Set([...stops.keys(), ...lefts.keys()])],
    since: (taskId) => Math.min(...[stops, lefts].flatMap((m) => m.get(taskId)?.seq ?? [])),
  };
}

/**
 * What a home that starts reads to know it again: the same events the home heard, through the same `fold`, in the
 * Log's order, so a restart believes what was true before it. Only which streams to open is worked out first: a
 * task whose marks alone leave nothing standing has nothing standing (what the rest adds only ends or counts).
 */
export function readStands(s: Stands, read: (o: { stream?: string; kinds: ("decision" | "decision_resolved" | "report" | "task_event")[]; has?: string[]; lines?: boolean; fromSeq: number; limit: number }) => LogEvent[]): void {
  const all = { fromSeq: 0, limit: Number.MAX_SAFE_INTEGER };
  const cards = read({ ...all, kinds: ["decision"], has: ["stalled"] });
  const about = new Set(cards.map((e) => (e.body as Bodies["decision"]).decisionId));
  const answers = about.size ? read({ ...all, kinds: ["decision_resolved"] }).filter((e) => about.has((e.body as Bodies["decision_resolved"]).decisionId)) : [];
  const events = new Map<number, LogEvent>();
  const add = (es: LogEvent[]) => es.forEach((e) => events.set(e.seq, e));
  const inOrder = () => [...events.values()].sort((a, b) => a.seq - b.seq);
  add([...cards, ...answers, ...read({ ...all, kinds: ["task_event"], has: ["stands", "endedByPerson"], lines: true })]);
  const marks = createStands();
  for (const e of inOrder()) marks.fold(e);
  for (const taskId of marks.tasks()) {
    const o = { stream: `task:${taskId}`, fromSeq: marks.since(taskId), limit: Number.MAX_SAFE_INTEGER };
    add([...read({ ...o, kinds: ["report"] }), ...read({ ...o, kinds: ["task_event"], has: ["owed", "letGo", "carried", "stalls"], lines: true })]);
  }
  for (const e of inOrder()) s.fold(e);
}
