// D-PENDING-UPDATER: what a restart of this Ducter would cut or disturb right now. One definition, for the
// night's own update (update-all.ts) and for the updater beside a container (updater.ts). A task that
// only waits (for an answer, a time, a limit) is not in it: it goes on after the restart as before.
import { callLive, type LogEvent, type TaskCard } from "@ducter/protocol";
import type { RestWhy } from "@ducter/protocol/src/updater.ts";
import { PERSON_MS } from "./updater.ts";

export interface RestFacts {
  now: number;
  /** The whole container goes, with every process in it; a plain restart leaves the agents' sessions running (D1100, D1103). */
  replaced: boolean;
  tasks: Pick<TaskCard, "attention" | "background">[]; // background: only what runs on this computer
  /** Any partner in a turn, or with something in line. */
  partner: boolean;
  /** When a person last said or answered something, anywhere. */
  personAt: number;
  /** Tasks the person has open in their own terminal. */
  terminal: number;
  /** The person has a page or a phone in their hands. */
  hands: boolean;
  calls: { state: Parameters<typeof callLive>[0] }[];
  /** An agent, a browser or a computer's Ducter being installed or updated from here. */
  updating: boolean;
  /** Being moved, either way. */
  moving: boolean;
  /** A merge, an undo, a write that must not stop half-way. */
  critical: boolean;
}

export function atRest(f: RestFacts): RestWhy[] {
  const out: RestWhy[] = [];
  const add = (why: RestWhy, on: boolean) => void (on && out.push(why));
  add("task", f.tasks.some((c) => c.attention === "working" || c.attention === "queued"));
  add("background", f.replaced && f.tasks.some((c) => c.background?.jobs.some((j) => j.state === "running")));
  add("partner", f.partner);
  add("person", f.now - f.personAt < PERSON_MS);
  add("terminal", f.replaced && f.terminal > 0);
  add("browser", f.hands);
  add("call", f.calls.some((c) => c.state !== "waiting" && callLive(c.state))); // waiting: its time is still to come
  add("update", f.updating);
  add("move", f.moving);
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
