// D1222 (design/goal-go.md): the one read before a question reaches the person, as the Log keeps it.

/** What came of it: ask (the card), go (a step inside work they handed over), answer (they said it already),
 *  own (the asker's own choice of method), waiting (the same matter is open already), elsewhere (nobody asked
 *  could carry a yes out, so the asker finds who can or says what can't be done), asked (they answered this
 *  very matter in words, or held it, and nothing is new: they aren't asked again, and nothing new is let go). */
export type AskWould = "ask" | "go" | "answer" | "own" | "waiting" | "elsewhere" | "asked";

/** Why. After the read, code's own: they can't write there, another task's review isn't there yet, too many at
 *  once, it was sent back before and came again, they didn't all fit to be read (unread), its asker says it can't be
 *  undone (no_undo); it was read only for what silence would let go, D1254 (silence); or, since the reading began, they said to ask first (first), said or answered anything (moved), or its task ended or was stopped (ended). */
export type AskWhy =
  | "handed" | "settled" | "method" | "open" | "nobody"
  | "never" | "theirs" | "held" | "outside" | "finding" | "no_words" | "unproven" | "no_answer"
  | "silence"
  | "write_access" | "not_reviewed" | "failed" | "burst" | "again" | "unread" | "no_undo" | "first" | "moved" | "ended";

/** The `ask_read` event, on the "asks" stream: one for each question read, whatever came of it. */
export interface AskReadBody {
  id: string;
  /** The task that asked; absent: the partner. */
  taskId?: string;
  question: string;
  /** D1254: the mark of the exact words its card shows: those that were read, and what Ducter itself put under them. */
  of?: string;
  /** What a yes would do, in the asker's words. */
  does?: string;
  would: AskWould;
  why: AskWhy;
  acts?: string[];
  /** D1254: every reading of it that was made named only work in the asker's own place. */
  inside?: true;
  /** The person's words it stands on (`log:<seq>`, `rule:<id>`, `auto:<id>`, `task:<id>`), and the part quoted. */
  words?: string;
  quote?: string;
  /** Their words that hold it. */
  held?: string;
  /** The way taken, or their earlier answer put to this question; and how a way taken is undone. */
  answer?: string;
  undo?: string;
  /** Their earlier answer was a no: nothing is done, and the asker is told so. */
  no?: true;
  /** The earlier question it is the same as, and what is new since. */
  same?: string;
  changed?: string;
  kind?: string;
  /** What Ducter itself did for it (a pull request opened or marked ready), as GitHub has it. */
  ref?: string;
  /** Ducter took these acts itself, and they went: written the moment they had. Absent: the task was told to, and nobody saw whether it did. */
  done?: true;
  /** How long the read took. */
  ms?: number;
}

/** Reasons that keep a question from settling by itself whatever its acts: their words hold it, somebody else asked for it, a look found it wrong, or it can't be undone. */
const HOLDS: readonly AskWhy[] = ["held", "first", "outside", "finding", "no_undo"];
/** D1254: silence may be a Go to this question: it was read, and nothing in it goes out. */
export const silenceIsGo = (b: Pick<AskReadBody, "inside" | "why" | "would">): boolean => b.inside === true && b.would === "ask" && !HOLDS.includes(b.why);

/** The `ask_reading` event, on the "asks" stream: a task's questions are being read, and its report isn't kept yet. A stop in between loses them (`told`: the task has heard so). */
export interface AskReadingBody {
  taskId: string;
  questions: string[];
  /** The step Ducter was about to take for it: a stop after this, and nobody knows whether it went. */
  taking?: string[];
  told?: true;
}

// D1227: finishing the person's own reviewed pull requests (pr-finish.ts, which reads GitHub and so isn't for a client).
/** How far one act of finishing got. `going`: about to; whether it went isn't known until GitHub is read again. */
export type FinishStage = "going" | "none" | "merged" | "posted" | "accepted" | "refused" | "taken_back";
/** The `pr_finish` event, on the "asks" stream: one act, step by step; the latest of each id stands. */
export interface PrFinishBody {
  id: string;
  pr: string;
  url: string;
  /** The reviewed commit it is for. */
  head: string;
  how: "merge" | "approve";
  stage: FinishStage;
  /** Who merges after the approval. */
  bot?: string;
  /** The approving comments that were there before it, by id: one more is this act's. */
  before?: string[];
  /** The merge commit, or the comment. */
  ref?: string;
  /**
   * none: GitHub refused it (failed), Ducter stopped before it went, or it went and somebody else merged it (other) or it was
   * closed. taken_back: a newer commit, GitHub or the reading didn't answer, or something about it, said or done, now
   * says no (`no`).
   */
  why?: "failed" | "stopped" | "other" | "closed" | "commit" | "unread" | "changed";
  /** What now says no (FinishWhy in pr-finish.ts), and whom it is about. */
  no?: string;
  who?: string[];
  /** Its title and description as they were approved; the words said since that were read and changed nothing. */
  text?: string;
  read?: string;
  /** Merged with a commit nobody reviewed, or somebody wrote on it as it went. */
  late?: "commit" | "comment";
  /** The task whose review it rests on. */
  review: string;
  /** The kept permission, and the person's own words it was kept in. */
  standing: string;
  words: string;
  /** When the approval was first seen to be there. */
  since?: string;
}
