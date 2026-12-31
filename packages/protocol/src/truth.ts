// D661 (private research, 2026-11-27 §3.3): one state per task, derived in core from facts, read by every
// surface. A client never sets one of these: it draws what the snapshot says. `working` is a turn
// running now (or a queued start); `needs_you` means the person owes it something and carries
// `waitsFor` in one line; `waiting` is a named thing that comes back by itself (and says when it is
// blind); `stopped` is a rest with nothing running and nothing asked; done and failed are as before.
//
// The six words are the board's, not a second model beside attention: core's truth.ts reads the
// task's own facts, the subject card (D653), a Bridge wait (D656), a Keep's item and the waiters, and
// every surface reads the one result (`OnHandTruth`, and each card's `truth`).
//
// `ended` is not a seventh board word: it is the fact that there is no board row. A task the
// person put down (`dropped`) or one a successor replaced (`superseded`) has ended; it is never a
// rest, never asks, waits or counts, and `onHandTruth` leaves it out of all six lists (issue #293).

import type { Attention, Residency } from "./index.ts";

export type TruthState = "working" | "needs_you" | "waiting" | "stopped" | "done" | "failed" | "ended";

/**
 * Why a task needs the person, so its row can say what happened and what the choice is:
 * question (a real question, named), stopped (nothing asked; a fact, with Continue/Put down),
 * blind (a read no computer can run), ready (a PR to merge), keep (a Keep's held item),
 * routine (a routine Ducter paused).
 */
export type TruthNeed = "question" | "stopped" | "blind" | "ready" | "keep" | "routine";

/**
 * What a waiting task waits on, named so the row can say it: `name` is the thing (a PR's checks, a
 * computer, an agent's answer), `back` when it comes back on its own. `blind` says the read fails
 * (no gh on that computer); after its quiet that is needs_you with `fix`.
 */
export interface TruthWait {
  name: string;
  back?: string;
  blind?: boolean;
  /** D1259: only the thing, with no "waiting for" and no full stop, when what waits says it itself: "#12's checks". */
  what?: string;
  /** D1259: the words of the wait itself, as they were set: a card says them short (wait-words.ts). */
  says?: string;
  /** D1259: `back` is only when it is looked at again, not when it goes on. */
  look?: true;
  /** D1259: it is known, and no short words say it. */
  long?: true;
  /** D1259: the pull request it is about. */
  pr?: string;
  /** D1259: `name` is how it stands, not something it waits for ("Paused…"): said as it is. */
  whole?: true;
  /** The way on when `blind`: where it can be read, or what to install. */
  fix?: string;
  /** D1280: the first thing it waits for, as a key two tasks can share: pr:<repo>#<n>, limit:<agent>:<computer>, device:<id>, check:<…>, or person. */
  key?: string;
  /** With key "person": the step that is theirs, in the work's language. */
  yours?: string;
  /** Its own wait is about something else than `key`, and not only its own pull request: a row under the shared line says it. */
  besides?: true;
}

/** D1280: one thing three or more tasks wait for, from records alone (core's shared-wait.ts). */
export interface WaitCause {
  key: string;
  kind: "pr" | "limit" | "device" | "check";
  /** pr: its title, "" when nobody read one. limit: the agent. device: its id. check: the wait's own words. */
  what: string;
  tasks: string[];
  /** pr: a task is at work on it; its checks run; or they failed and nobody is on it. Absent: not known. */
  mend?: "on" | "checks" | "none";
}

/** One task's derived state (on its card, and inside an OnHandTruth item). */
/**
 * D1229: the person's Stop stands on it and it rests: what the Stop holds, so every screen shows the same and
 * offers 接着做 / Continue. None of these: nothing waits, it just rests until they go on.
 */
export interface TruthHeld {
  /** Which Stop it is (TaskStop.seq): Continue says it back, so a second press, or another device's, finds it over. */
  stop?: number;
  /** What it waited for, in the waiter's own words; of rounds, what each one does. */
  name?: string;
  /** look: something is looked at again and again; time: only an hour; rounds: its own rounds. */
  kind?: "look" | "time" | "rounds";
  /** time: when it would have come. */
  at?: string;
  /** look: it was to wait until then at most. */
  until?: string;
  /** D1229: how many things came in meanwhile and wait with it: news, results, rounds, hand-overs. Never their own words. */
  came?: number;
  /** It works an Auto's round. goal: no round starts until they go on. Else the next one runs all the same, at `next`: Pause is the Auto's own. */
  round?: { id: string; name: string; goal?: true; next?: string };
  /** Its computer is away and it may still be running there: that computer's name. It is stopped once it is back. */
  away?: string;
}

export interface TaskTruth {
  state: TruthState;
  /** needs_you: why, so the row's words and its choices match the fact. */
  needs?: TruthNeed;
  /** needs_you: one line, in the task's language, of what it waits for. */
  waitsFor?: string;
  /** D1260: waitsFor only says that it didn't say: a screen that knows more says that instead. */
  unsaid?: true;
  /** waiting: the named thing that comes back by itself. working (D1214): its own program, still running while it rests. */
  wait?: TruthWait;
  /** stopped: the person left it stopped (D1164). A rest they chose: every surface says so in the quiet
   *  ink, and it is counted neither as waiting nor as needing them. */
  left?: true;
  /** D1229: the person's Stop stands on it, and what that holds. */
  held?: TruthHeld;
  /** When this state began: the turn's start, or the card's last change. */
  since?: string;
}

const OVER = new Set<Attention>(["done", "done_claimed", "failed", "dropped", "superseded"]);
/**
 * D1164, D1229: the person stopped it, and it rests: never "at work" unless a turn really runs (`away`: on a
 * computer that is away, where nobody can tell). Finished work stays finished. The one rule: core's truth and the
 * card under the person's message both read it, and the clients read those.
 */
export const leftStopped = (c: { left?: true; attention: Attention; residency?: Residency; pendingDecisionId?: string; rounds?: { paused?: unknown } } | undefined, away = false): boolean => {
  if (!c?.left || c.rounds?.paused || OVER.has(c.attention)) return false;
  if (c.attention === "needs_you") return !c.pendingDecisionId;
  const runs = (c.attention === "working" || c.attention === "queued") && (c.residency === "hot" || c.residency === "provisioning");
  return away || !runs;
};

/** Another holder of the same outside thing, shown as an attribute on the holder's row (D661 §5). */
export interface TruthAttr {
  role: "author" | "review" | "handoff";
  /** The other holder when it is a task (its row is reachable). */
  taskId?: string;
  /** The Keep (a helper or a loop) that holds it, by name. */
  keep?: string;
  /** A hand-off's receiver, by name. */
  to?: string;
  /** A task holder's agent and computer, for "Mac 上的 Antigravity". */
  harness?: string;
  device?: string;
}

/** One row of OnHandTruth: a task, a Keep's paused routine, a partner's ask, a call or a task-less wait. */
export interface TruthItem extends TaskTruth {
  taskId?: string;
  keepId?: string;
  routineId?: string;
  decisionId?: string;
  askId?: string;
  callId?: string;
  waiterId?: string;
  /** Whose partner the ask or call is. */
  persona?: string;
  /** The project lens it belongs to (projects.ts); absent: not in a project. */
  projectKey?: string;
  /** D654's two no-project lenses: "computer" (电脑上的事) or "none" (不在项目里). */
  projectGroup?: "none" | "computer";
  /** The person-language gist of its latest report, when one exists (D519's asker). */
  line?: string;
  /** Other holders of the same PR, shown as attributes on this row. */
  attrs?: TruthAttr[];
  /** Done today, by the one rule every surface uses (D310). */
  doneToday?: boolean;
}

/**
 * The board's one computed state (D661, private research, 2026-11-27 §3.3). The head's line, the counts, the
 * sections, the Dock badge, the menu bar, the phone and the partner's facts read these lists; the
 * Mac and the web cannot disagree because neither derives a state itself.
 */
export interface OnHandTruth {
  needsYou: TruthItem[];
  working: TruthItem[];
  waiting: TruthItem[];
  stopped: TruthItem[];
  /** Done and failed are listed too, so a lens can count today without a second rule. */
  done: TruthItem[];
  failed: TruthItem[];
  /** D1280: what three or more of the tasks wait for together, the one that holds the most first. */
  causes?: WaitCause[];
  /** The Log sequence this was read at (a client can tell a newer snapshot). */
  asOf: number;
  /** The clock time it was read at. */
  at: string;
}

/** D661 (private research, 2026-11-27 §3.3 rule 4): one cheap-model line for one report, in the person's language. */
export interface TaskGist {
  text: string;
  at: string;
  /** The report event it reads (its Log seq); a later report's gist replaces it. */
  reportSeq: number;
  /** D1259: what the report says the work now waits for, a few words; absent: nothing, or the person (that is asked, never shown). */
  waits?: string;
  /** D1259: it waits for the person: what they can do, as a bare action. */
  act?: string;
  /** D1259, of a progress report: what is being done now. */
  doing?: string;
}

/** Where a task's outside thing is held by another row (one holder per repo#n). */
export interface HeldUnder {
  ref: string;
  /** The holder task's id (the row that shows the PR). */
  taskId: string;
}
