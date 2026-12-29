// D-PENDING-DOOR (design/work-engine.md §6): the one door for a task's turns. Every turn says why it starts
// (its cause, given by whoever opens it, never read out of its words), and one pure function says whether it
// may start now. The runner asks it where words wait and again where the turn opens; it runs at home whichever
// computer the session is on, so a worker's version doesn't matter. What it can't see is a turn the agent
// opens by itself (Claude Code after a background job ends): that one has begun before anybody is asked.

/** Why a turn starts. The first two are the person's; the last five are the runner's own, and the only turns it opens by itself. */
export const TURN_CAUSES = [
  "person", // their words, typed or passed on by the partner, or their tap for this very turn; never what only came because they asked for it (`wanted`)
  "answer", // their answer to a question
  "result", // something it asked for, waited for or handed in came back
  "rhythm", // a round, a time it set, a try of its goal
  "news", // something moved outside: a pull request, its app, its Auto's rules
  "handover", // another task's or a teammate's work or findings
  "next", // the next step Ducter read out of its record
  "partner", // the partner's own idea
  "nudge", // the reminder to report
  "goes_on", // cut off by a restart, a lost link, a move: it carries on
  "background", // a background job of its ended
  "failed", // its turn failed by itself: once
  "brief", // the work it was opened for
  "compact", // the person's Compact now
] as const;
export type TurnCause = (typeof TURN_CAUSES)[number];
export const isTurnCause = (x: unknown): x is TurnCause => (TURN_CAUSES as readonly unknown[]).includes(x);

/** The person asks for it: nothing of theirs is held, and it ends what their Stop holds. */
export const isTheirs = (c: TurnCause): boolean => c === "person" || c === "answer" || c === "compact";
/** Only Ducter speaks, and asks for no new work: finished work stays finished. A round, a result and a hand-over open it again. */
export const isOnlyDucter = (c: TurnCause): boolean => c === "news" || c === "nudge" || c === "background" || c === "goes_on" || c === "failed" || c === "compact";

/**
 * Why a turn waits.
 *   stop          the person stopped the task; or a part of it (its rounds, its goal, a wait): then news and next steps wait
 *   left          it is paused after stopping again and again, or they left it stopped on that card
 *   unread        a word of theirs waits: that goes first
 *   asks_nothing  news for finished work that asks nothing of it
 */
export type HeldWhy = "stop" | "left" | "unread" | "asks_nothing";

export interface DoorFacts {
  /** The person's Stop stands, or the task is paused. */
  stopped?: "stop" | "left";
  /** They stopped a part of it (its rounds, its goal, a wait) and have said nothing to it since. */
  part?: boolean;
  /** A word of theirs waits to be read. */
  unread?: boolean;
  /** The work is finished as far as anybody said: its last report said done, and nobody asked for more. */
  finished?: boolean;
  /** They asked for it after that Stop ("go on when the build is out", a round they resumed): neither the Stop nor the pause holds it. It keeps its own cause: it is none of their words. */
  wanted?: boolean;
  /** Whoever brings the news knows that it asks for nothing. */
  asksNothing?: boolean;
}

/** Whether this turn waits, and why; undefined: it starts. */
export function heldAtDoor(cause: TurnCause, f: DoorFacts): HeldWhy | undefined {
  if (isTheirs(cause)) return undefined;
  if (f.stopped && !f.wanted) return f.stopped;
  if (f.part && !f.wanted && (cause === "news" || cause === "next")) return "stop";
  if (f.unread && cause !== "brief") return "unread"; // the brief goes first in any task, with their words after it
  if (cause === "news" && f.finished && f.asksNothing) return "asks_nothing";
  return undefined;
}

/** The cause of words on the Log: as given, or, from a Ducter before there were causes, by who said them. */
export const causeOf = (o: { cause?: TurnCause; from?: string; answer?: boolean; conversation?: boolean | "once" }): TurnCause =>
  o.cause ?? (o.answer ? "answer" : o.from === "user" || o.conversation ? "person" : "result");
