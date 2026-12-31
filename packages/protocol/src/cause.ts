// D1266 (design/context.md): what started a task, recorded by the door that opened it, the moment it
// opens. A card's place, "how we got here", the questions and every reading of whose words the work goes
// back to stand on this record alone. Never on what was said last: work nobody's record explains has no cause.

export type TaskCause =
  /** The person's messages (Log seqs) that woke the turn which opened it, and nothing else woke it. */
  | { said: number[] }
  /** The turn's events when they weren't only the person's messages: a report, a Go, or several things at once. */
  | { turn: number[] }
  /** They opened it themselves; what they typed is `task_open.own`. */
  | { own: true }
  /** An Auto's round, by its clock's id. */
  | { routine: string }
  /** A message from a thread or another agent, by its id. */
  | { message: string };
