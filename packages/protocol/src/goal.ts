// D1135 (design/goal-go.md): a goal is one record of what the person handed over: a pointer to their
// own words, the repositories those words name and the items they cover. Code makes it when work starts;
// its id rides on task_open, a hand-off and the partner's own question. Nobody else's words make one.

/** Whose words, by pointer, never a copy: their messages (Log seqs), a task they opened themselves,
 *  an Auto of theirs, or a card that named the work and that they said Go to. */
export type GoalRoot = { said: number[] } | { opened: string } | { auto: string } | { go: string };

/** The `goal` event, on the "goals" stream, written once per root. */
export interface GoalBody {
  goalId: string;
  root: GoalRoot;
  /** `owner/repo`, lower case, as the words name them. Empty: the one the task was opened in. */
  repos: string[];
  /** `owner/repo#n`, as the words name them. Empty: whatever the words are about. */
  items: string[];
}

/** What a door that opens a task knows about where the work came from: facts, which core reads into a goal or none. */
export interface GoalFrom {
  /** The events that woke the partner's turn. */
  turn?: number[];
  /** Of those, the messages the lines handed to this task were copied from (D1266): whatever else woke the turn, it started from these. */
  said?: number[];
  /** The message a door took the work from. */
  message?: string;
  /** The routine this is a round of. */
  routine?: string;
}
