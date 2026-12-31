// D1272: the person took the phone, or the apps on their computer, off a task. That was kept in memory, so an update
// forgot it: the task could go on in their apps, or ask for the phone again. It is one line in the task's own Log
// now, read once, the first time the task reaches for it.
import type { Bodies } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

export type TakenThing = "phone" | "computer";
export interface TakenOff {
  text: string;
  /** Their own message in the task lets it ask again (D339). */
  may?: true;
}

export function createTakenOff(log: Pick<LogStore, "read" | "append">, thing: TakenThing) {
  return {
    note(taskId: string, persona: string | undefined, x: TakenOff): void {
      log.append({ ...(persona ? { persona } : {}), stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", raw: { takenOff: thing, why: x.text, ...(x.may ? { may: true } : {}) } } });
    },
    /** As the Log has it: taken off, and whether they wrote to the task since. */
    of(taskId: string): (TakenOff & { wrote: boolean }) | undefined {
      const lines = log.read({ stream: `task:${taskId}`, kinds: ["task_event"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, has: ["takenOff"], lines: true });
      const last = lines.findLast((e) => ((b) => b.role === "system" && (b.raw as { takenOff?: unknown } | undefined)?.takenOff === thing)(e.body as Bodies["task_event"]));
      if (!last) return undefined;
      const raw = (last.body as Bodies["task_event"]).raw as { why?: string; may?: true };
      const wrote = log.read({ stream: `task:${taskId}`, kinds: ["task_event"], fromSeq: last.seq + 1, limit: Number.MAX_SAFE_INTEGER, lines: true }).some((e) => ((b) => b.role === "user" && b.from === "user")(e.body as Bodies["task_event"]));
      return { text: raw.why ?? "", ...(raw.may ? { may: true as const } : {}), wrote };
    },
  };
}

/** A card by its id, as it was asked. */
export const cardOf = (log: Pick<LogStore, "read">, decisionId: string): Bodies["decision"] | undefined =>
  log.read({ kinds: ["decision"], text: decisionId, limit: 5 }).map((e) => e.body as Bodies["decision"]).find((d) => d.decisionId === decisionId);
