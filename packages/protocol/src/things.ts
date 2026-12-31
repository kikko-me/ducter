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
  /** With no decisionId: it stands on them and nobody has put it to them as a question yet. Open the task. */
  taskId?: string;
  decisionId?: string;
  /**
   * The question itself, for a card, when the whole is long: its own sentences word for word, never put in other words, so it can
   * be a line or two. Only for reading: a yes that goes out, pays or can't be undone opens the whole.
   */
  short?: string;
  /** What a yes is called, when that is short. */
  yes?: string;
  /**
   * With a taskId and no decisionId: what they can do, a bare action ("Give w access to the disk"), said after 要你 / Needs you to.
   * A rewrite, not a quote: it only opens the task, never stands on a yes.
   */
  act?: string;
}

/** A pull request of the thing with failed checks. on: a task at work on it; next: what is set to go on with it (TaskPR.next); neither: nobody is on it yet. */
export interface ThingFailing {
  pr: string;
  /** The checks that failed, by name. */
  failed: string[];
  on?: string;
  next?: "again" | "look";
}

/**
 * What a waiting thing waits for. Drawn as the first of these that is there:
 *   aside  你说过先放着 / You said to leave it for now
 *   line   that sentence, as it stands (paused, in their terminal, its computer asleep)
 *   what   等{what} / Waiting for {what}, with `at` beside it when it is there
 *   at     {time} 接着做 / Goes on at {time}
 *   long   在等 / Waiting: what for is in the opened thing, and has no short words yet
 *   none   没记下在等什么 / Nobody noted what it waits for
 * A wait for the person is never here: the state is needs_you.
 */
export interface ThingWait {
  /** What happens that lets it go on: a few words (24 columns at most), with no "waiting for", no number and no full stop: "上游合并修复". */
  what?: string;
  /** For the opened thing: the pull request it is about ("owner/repo#12"), and the one check still to end, when it is one. */
  pr?: string;
  check?: string;
  long?: true;
  /** ISO: when it looks again or goes on by itself. */
  at?: string;
  line?: string;
  aside?: true;
}

/**
 * Where a thing stands, on the list and the land alike: the first there is of a group (the person's own before one their
 * partner made; the big work's it belongs to), the big work it belongs to, the Auto that took it, and its repository (of its
 * folder, else of its pull request). None: nothing says. An Auto's own card has none: it is a place itself.
 */
export interface ThingPlace {
  kind: "group" | "work" | "project" | "auto";
  /** The group's id, the big work's thing, the project's key, the Auto's Keep. */
  id: string;
  name: string;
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
  /** The names it had before, the last one first: Find answers to them and says 以前叫 {old} / Was {old}. */
  was?: string[];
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
  /** Working: what it does now, one short phrase; absent: nothing says it, draw the state alone. */
  doing?: string;
  /** state waiting: always there, empty when nothing is known. state stopped: only when something is. */
  wait?: ThingWait;
  /** The person asked for it and this Auto took it: 交给了 {name} / Given to {name}. */
  via?: { auto: string; name: string };
  place?: ThingPlace;
  /** The person put it on its own (单独放 / Show on its own): offer to put it back. */
  apart?: true;
  failing?: ThingFailing[];
  /** When it was asked for: its first task's opening. An Auto's: its oldest task's on hand. */
  askedAt: string;
  /** state done: today, by the one rule (D310). */
  doneToday?: true;
}

/**
 * The numbers for the page's head, the sidebar and the badge: cards, never tasks. A call is one, as it is a row of its
 * own. An Auto at rest is none, and so is a reminder of no task. What needs the person is counted by the question, the
 * partner's own too: as many as the truth's list and 下一个 / Next have, two of one thing as two.
 */
export interface ThingCounts {
  needs_you: number;
  working: number;
  /** Open, with nothing at work: waiting, or just stopped. */
  waiting: number;
  failed: number;
  done_today: number;
}

/**
 * What happened since the person last had the page in front of them, on any of their devices (things_look). One person,
 * one time: looking on the phone clears it on the Mac. It stays the same through one look, however long, so nothing
 * disappears while they read. Missing: they never looked, or nothing happened.
 */
export interface ThingsBack {
  /** ISO: when they last looked away. */
  since: string;
  /** What came out, the newest first, with the name it had: it may have left the list since. */
  done: { id: ThingId; name: string }[];
  failed?: { id: ThingId; name: string }[];
  /** Those in `list` that said something new: their sentence is drawn in full ink. */
  changed?: ThingId[];
  /** One line worth telling, of something that isn't finished and doesn't ask; `line` stands by itself, in the person's language. */
  told?: { id: ThingId; line: string; at: string };
}

export interface Things {
  list: ThingView[];
  /** `counts.needs_you` is how many need the person: the head's number, and the badge's. */
  counts: ThingCounts;
  back?: ThingsBack;
}

/**
 * What a client sends. A home without them answers nothing.
 *   things_look   the page came in front of the person (visible, and its window in front), and `on: false` when it left.
 *                 A socket that closes has left. `again`: the link came back under a page they never left, so nothing on it
 *                 is tidied for a new day before they have looked away.
 *   thing_apart   单独放 / Show on its own: this task is a thing of its own from now on, and is never joined again;
 *                 `on: false` puts it back where its record says.
 */
export type ThingsFrame = { t: "things_look"; on: boolean; again?: true } | { t: "thing_apart"; taskId: string; on: boolean };
