// D1232: what a restart of this Ducter would cut or disturb right now. One definition, for the
// night's own update (update-all.ts) and for the updater beside a container (updater.ts). A turn holds it wherever
// it runs. Nothing that can stand for days without being cut is in it: a task that waits (for its start, an
// answer, a time, a limit) goes on after it as before, and a window left open is nobody's hands.
import { callLive, type LogEvent } from "@ducter/protocol";
import type { RestWhy } from "@ducter/protocol/src/updater.ts";
import { PERSON_MS } from "./updater.ts";

export interface RestFacts {
  now: number;
  /** Tasks in a turn, and tasks resting on a job of their agent's (Runner.cut). */
  turn: number;
  background: number;
  /** Any partner in a turn, or with something in line. */
  partner: boolean;
  /** When a person last said or answered something, anywhere. */
  personAt: number;
  /** Tasks the person has open now in a terminal that goes with it. */
  terminal: number;
  /** The person touched a page or a phone in their own turn a moment ago. */
  hands: boolean;
  calls: { state: Parameters<typeof callLive>[0] }[];
  /** An agent, a browser or a computer's Ducter being installed or updated from here. */
  updating: boolean;
  /** Being moved, either way. */
  moving: boolean;
  /** A backup, a Try again or a check of a place is being written: it would only begin again, but a restart is never what cuts it. */
  backup: boolean;
  /** A merge, an undo, a write that must not stop half-way. */
  critical: boolean;
}

export function atRest(f: RestFacts): RestWhy[] {
  const out: RestWhy[] = [];
  const add = (why: RestWhy, on: boolean) => void (on && out.push(why));
  add("task", f.turn > 0);
  add("background", f.background > 0);
  add("partner", f.partner);
  add("person", f.now - f.personAt < PERSON_MS);
  add("terminal", f.terminal > 0);
  add("browser", f.hands);
  add("call", f.calls.some((c) => c.state !== "waiting" && callLive(c.state))); // waiting: its time is still to come
  add("update", f.updating);
  add("move", f.moving);
  add("backup", f.backup);
  add("critical", f.critical);
  return out;
}

/** A person's own words or answer, wherever they were said. */
export function saidByPerson(e: LogEvent): boolean {
  if (e.kind === "user_msg") return true;
  const b = e.body as { by?: string; role?: string; from?: string } | undefined;
  if (e.kind === "decision_resolved") return b?.by === "user";
  return e.kind === "task_event" && b?.role === "user" && b.from === "user";
}
