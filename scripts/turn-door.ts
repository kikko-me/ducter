#!/usr/bin/env bun
// D-PENDING-DOOR: reads what the door wrote on the Log, and prints counts only: never a word, a title or a name.
//   bun scripts/turn-door.ts <ducter.db> [days]     (opened read-only)
// Two things the door only counts, since it was shown that holding by them holds useful turns as often as others
// (design/work-engine.md §6): how many turns Ducter started since the person last spoke or work was last reported
// done (a budget), and turns started while the last one was never heard. Both are here, read from the causes.
import { Database } from "bun:sqlite";
import { isTheirs, isTurnCause, type HeldWhy, type TurnCause } from "../packages/protocol/src/turn-door.ts";

export interface DoorLine {
  task: string;
  kind: "task_event" | "report" | "checkpoint";
  role?: string;
  state?: string;
  raw?: { cause?: unknown; held?: unknown; delivered?: unknown; waits?: unknown };
}
export interface DoorCounts {
  /** Turns by why they started, and those with no cause (a Ducter from before the door). */
  started: Partial<Record<TurnCause | "none", number>>;
  held: Partial<Record<HeldWhy, number>>;
  /** A turn of Ducter's own begun while nothing was heard of the turn before it; what came of those turns. */
  notHeard: { turns: number; came: number };
  /** What a budget of n such turns in a row would have held, and in how many of them something came of it. */
  budget: Record<string, { held: number; came: number }>;
}
const BUDGETS = [3, 6, 10, 20];

/** Lines of all tasks, oldest first. Something came of a turn: a checkpoint, or a report other than its last one's state. */
export function readDoor(lines: Iterable<DoorLine>): DoorCounts {
  const out: DoorCounts = { started: {}, held: {}, notHeard: { turns: 0, came: 0 }, budget: Object.fromEntries(BUDGETS.map((n) => [n, { held: 0, came: 0 }])) };
  const tasks = new Map<string, { run: number; heard: boolean; state?: string; now?: { came: boolean }[] }>();
  for (const l of lines) {
    const t = tasks.get(l.task) ?? { run: 0, heard: true };
    tasks.set(l.task, t);
    const came = () => {
      for (const c of t.now ?? []) if (!c.came) (c.came = true), (c as { came: boolean; add?: () => void }).add?.();
    };
    if (l.kind === "checkpoint") came();
    else if (l.kind === "report") {
      if (l.state !== t.state) came();
      t.state = l.state;
      if (l.state === "done") t.run = 0;
    } else {
      const held = l.raw?.held as HeldWhy | undefined;
      if (held) out.held[held] = (out.held[held] ?? 0) + (Array.isArray(l.raw?.waits) ? l.raw.waits.length : 1);
      if (l.role === "assistant" || l.role === "tool") t.heard = true;
      if (l.role !== "user" || held) continue;
      const cause = isTurnCause(l.raw?.cause) ? l.raw.cause : undefined;
      if (cause && isTheirs(cause)) t.run = 0;
      if (l.raw?.delivered !== "turn") continue;
      out.started[cause ?? "none"] = (out.started[cause ?? "none"] ?? 0) + 1;
      t.now = [];
      if (cause && !isTheirs(cause)) {
        const count = (c: { came: number }) => t.now!.push(Object.assign({ came: false }, { add: () => c.came++ }));
        if (!t.heard) out.notHeard.turns++, count(out.notHeard);
        for (const n of BUDGETS) if (t.run >= n) out.budget[n]!.held++, count(out.budget[n]!);
        t.run++;
      }
      t.heard = false;
    }
  }
  return out;
}

if (import.meta.main) {
  const [path, days = "7"] = process.argv.slice(2);
  if (!path) throw new Error("bun scripts/turn-door.ts <ducter.db> [days]");
  const db = new Database(path, { readonly: true });
  const since = new Date(Date.now() - Number(days) * 86_400_000).toISOString();
  const rows = db.query("SELECT stream, kind, body FROM events WHERE ts >= ? AND kind IN ('task_event','report','checkpoint') ORDER BY seq").iterate(since) as Iterable<{ stream: string; kind: DoorLine["kind"]; body: string }>;
  const lines = (function* () {
    for (const r of rows) {
      const b = JSON.parse(r.body) as { role?: string; state?: string; raw?: DoorLine["raw"] };
      yield { task: r.stream, kind: r.kind, role: b.role, state: b.state, raw: b.raw && typeof b.raw === "object" ? b.raw : undefined };
    }
  })();
  console.log(JSON.stringify(readDoor(lines), null, 2));
}
