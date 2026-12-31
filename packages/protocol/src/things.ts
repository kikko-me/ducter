// D1259 (design/tasks-page.md §4): the things the person asked for, over the tasks that do them. Core
// says, by its records alone, which thing each task belongs to and how each thing stands (core/src/things.ts);
// a client only draws it. `OnHand.things` is always there on a home that knows them, with nothing on hand
// too: missing means an older home, and the client keeps its rows. It never works out a link itself.

/** What a thing is known by: its first task's id, or `auto:<keepId>` for an Auto. */
export type ThingId = string;

/**
 * needs_you: any part of it asks. working, waiting: something of it is open (waiting: nothing is at work).
 * stopped: nothing is going on, and nothing was asked yet; left: the person left it so. failed: it didn't
 * work out and nothing of it goes on. done: nothing of it is open any more.
 */
export type ThingState = "needs_you" | "working" | "waiting" | "stopped" | "failed" | "done";

/** An open question of a thing: a part's, or (an Auto's own) one of no task. */
export interface ThingAsk {
  taskId?: string;
  decisionId?: string;
}

/** A pull request of the thing with failed checks. on: a task at work on it; none: nobody is on it yet. */
export interface ThingFailing {
  pr: string;
  /** The checks that failed, by name. */
  failed: string[];
  on?: string;
}

export interface ThingView {
  id: ThingId;
  /** The Auto (its Keep) it is. */
  auto?: string;
  persona: string;
  /** The task that does it: the first one, or the one that took its place last. Not always on hand itself. */
  main?: string;
  /** What lists call it: its main task's name, or the Auto's. Never a review's. */
  name: string;
  /** Its tasks on hand, the first opened first. */
  tasks: string[];
  state: ThingState;
  /** The work is done, and other tasks of it are still open. */
  workDone?: true;
  /** workDone, and one of those was opened to review or test it, as its opener said. */
  checking?: true;
  /** state stopped: the person left it stopped. */
  left?: true;
  /** Every open question of it, the one that waits longest first. */
  asks?: ThingAsk[];
  /** The tasks at work on it now. */
  now?: string[];
  failing?: ThingFailing[];
  /** When it was asked for: its first task's opening. An Auto's: its oldest task's on hand. */
  askedAt: string;
  /** state done: today, by the one rule (D310). */
  doneToday?: true;
}

/**
 * The numbers for the page's head, the sidebar and the badge: cards, never tasks. The partner's own
 * question, a call and a wait of no task are each one, as they are rows of their own. An Auto at rest is none.
 */
export interface ThingCounts {
  needs_you: number;
  working: number;
  /** Open, with nothing at work: waiting, or just stopped. */
  waiting: number;
  failed: number;
  done_today: number;
}

export interface Things {
  list: ThingView[];
  counts: ThingCounts;
}
