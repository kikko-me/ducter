// D413: 不用问我的 / Without asking. Something the person said Ducter may do for them from now on
// without asking each time ("review 做好了直接发别和我确认"), kept in their words (D495: recorded by the
// partner with its without_asking tool, the words checked as theirs; no code reads meaning), listed in
// Settings › Partner under 要不要先问, and taken back with one tap or one sentence. Only actions Ducter
// can honour through its audited write path are kept; the floor (paying, passwords and sign-ins,
// anything an untrusted source asked for, deleting) is never a standing permission.

/**
 * The outward actions a standing permission can cover (each with a write path that honours it).
 * pr_review: post a PR review (the review routine, D413). issue_comment (D415): leave a comment on
 * an issue the person handed over ("在 nowledge-co 的 issue 里留言不用问我"), e.g. the hand-over note's
 * "tell them my agent is starting"; never a close, never someone else's PR.
 *
 * D499: three steps a task takes on its own work. A task asks about them (report_to_main
 * needs_input) and Ducter answers for the person when their word covers the step; that answer is
 * the audited write (recorded with the words it rested on, in Done for you):
 *   ci_rerun: rerun its PR's checks (a `/test`-style command comment, `gh run rerun`): it repeats
 *     what already ran and changes no code;
 *   pr_comment: a comment on the PR the task opened or works on (a reply to a reviewer, a status
 *     line): it can be edited or deleted, and only the PR's people see it;
 *   branch_push: push the task's own branch (its PR updates): never the base or a protected
 *     branch, never a delete, never a merge.
 *
 * D596: the dev flow the person described once (「做好了 PR，研究实现设计验证好之后，交给 PR baby sitter」):
 *   pr_open: on work they asked for, once it is verified, Ducter pushes the task's own branch, opens
 *     its PR (the same write as the opened task's Open PR, `open_pr`) and the task hands the PR to
 *     the helper or person they named: never a merge, never the default or base branch,
 *     never a force-push, never someone else's branch. It covers branch_push for that task too.
 *
 * D774 (#353): connection_write: one write action on one of the person's connections (its
 *   `conn`: the connection, the action, optionally one account), done and then told: it runs with
 *   no card and one line at the end of the turn says what came of it. Code guards: only a write
 *   the service declares stays in the person's own data (never one that reaches people, or whose
 *   reach is unknown), never one it marks destructive, never the floor, never one asked for by
 *   something read (a mail, a page, another agent), and a burst or two errors in a row stop it.
 * D1175: bring_files: copies of files from one of the person's computers to a task on another
 *   (bring_files, pass_on). `orgs` holds the computers they may come from, by name, lower case. Keys,
 *   sign-ins and the agents' own folders still never go, whatever was said.
 * D1227: pr_finish: the person's own pull requests, in the GitHub owners or repositories they named
 *   (never everywhere), once another task independently reviewed the present commit and nothing holds them:
 *   Ducter posts the approving command where the repository's bot merges, else merges at that commit. Kept
 *   only by the person's Go on a card made for it (`card`), whose scope code writes: never by words alone.
 * D1222: ask_first: the other way round, "ask me first" kept: for one task, or for everything. While it
 *   stands nothing goes on a goal, an earlier answer or a kept go; the person's own card comes first.
 * Never here: merging anything else, paying, passwords and sign-ins, deleting, anything an untrusted source asked.
 */
export type StandingAction = "pr_review" | "issue_comment" | "ci_rerun" | "pr_comment" | "branch_push" | "pr_open" | "connection_write" | "auto_write" | "bring_files" | "pr_ready" | "pr_finish" | "ask_first";
export const STANDING_ACTIONS: readonly StandingAction[] = ["pr_review", "issue_comment", "ci_rerun", "pr_comment", "branch_push", "pr_open", "connection_write", "auto_write", "bring_files", "pr_finish", "ask_first"];
/** D499: the steps a task's own ask can be answered under (pr_review goes through review_report). */
export const TASK_STEP_ACTIONS: readonly StandingAction[] = ["ci_rerun", "pr_comment", "branch_push", "issue_comment", "pr_open", "pr_ready"];
/** D596: a kept go for one action that also covers another (opening the PR needs its branch pushed). */
export const STANDING_COVERS: Partial<Record<StandingAction, readonly StandingAction[]>> = { pr_open: ["branch_push"] };

/** D499: each step in a task's words (model-visible: the go forwarded to a task, its brief). */
export const STEP_WORDS: Record<StandingAction, string> = {
  pr_review: "posting PR reviews",
  issue_comment: "commenting on the issues it works on",
  ci_rerun: "rerunning its PR's checks (a /test-style comment, gh run rerun)",
  pr_comment: "commenting on the PR it opened or works on",
  branch_push: "pushing its own branch (never the base or a protected branch, never a delete or a merge)",
  pr_open: "once its work is verified, pushing its branch, opening its PR and handing the PR to the helper or person named (never a merge, never the base branch, never a force-push)",
  // D1065: a task's own ask, never a plain standing go (not in STANDING_ACTIONS): marking ready asks reviewers. D1120: kept for one Auto only.
  pr_ready: "marking its PR ready for review (never a merge)",
  pr_finish: "finishing the user's own independently reviewed pull requests (Ducter does it, never a task)",
  ask_first: "asking first",
  connection_write: "one write on one of the user's connections, in their own data only",
  bring_files: "bringing copies of files from one of the person's computers to a task on another",
  auto_write: "writing an Auto's status to its repository and opening the pull request that carries a change made in Ducter",
};

/**
 * D774 (#353): where a connection write's standing go holds, and its Undo. The bound is the
 * connection and the action (an OpenConnector action id or an MCP tool name), optionally one
 * account inside it. `inverse`: an action on the same connection that takes this one back when run
 * with the same input and account, named by the service (an MCP tool's `_meta.inverse`) or by the
 * person when they allowed it; absent: Done for you says it can't be undone here.
 */
export interface ConnGo {
  connectionId: string;
  /** Its name, for display. */
  connection: string;
  action: string;
  account?: string;
  inverse?: { action: string; by: "service" | "you" };
  /** The action as its service names it (an MCP tool's `annotations.title` or `title`, an OpenConnector guide's title); absent: clients say it by `kind`, never by its id. */
  title?: string;
  /** Done for you's classification of it (`writeKind`): what clients say when the service gives no title. */
  kind?: WriteKindWord;
  /**
   * D1301 (#1054): the service says nothing about who sees it or whether it can be undone, and the
   * person allowed it knowing that (the card and its kept line say so). Absent: it stays in their own data.
   */
  unsaid?: true;
  /** D1301: the one place it goes (a page, a database, a folder), by its id, and its name when the service gave one. */
  at?: { ids: string[]; name?: string };
  /** D1301: the calls they saw, without the words in them (write-reach.ts shapeOf): only the same call with other words goes. */
  shapes?: string[];
  /** D1301: a mark of the catalog's words for the action then: once they change, it asks. */
  form?: string;
  /** D1301: the account it was allowed for, as an opaque word: another account behind the same connection asks. */
  who?: string;
}

/** D774 (#353): a connection write in words when its service names none (Done for you's writeKind). */
export type WriteKindWord = "write" | "mail" | "message" | "post" | "item";

/** D774 (#353): one connection write set to Never (an exact policy.deny entry), for Settings. */
export interface ConnNever {
  connectionId: string;
  connection: string;
  action: string;
  title?: string;
  kind?: WriteKindWord;
}

/**
 * D774 (#353), D1301 (#1054): a burst: this many covered writes on one go in one run (what came of one
 * message of theirs; within WRITE_BURST_MINUTES where the run isn't known) and the next one asks whether to go on.
 * The permission stays.
 */
export const WRITE_BURST_MAX = 6;
/** D1301: a Go on that question lets the run write this many more, the one on the card included. */
export const WRITE_RUN_MORE = 20;
export const WRITE_BURST_MINUTES = 10;
/** D774 (#353): this many failed covered writes in a row on one go stops it (G-safety's stop after 2 write errors). */
export const WRITE_ERRORS_STOP = 2;

export interface StandingView {
  id: string;
  action: StandingAction;
  /**
   * Where it holds: these GitHub owners (orgs or users), or D596 repos as owner/repo. Absent: wherever the review routine looks.
   * D495: every PR the routine reviews there, a mention too (the routine reviews what the person
   * asked it to; code never narrows what they said).
   */
  orgs?: string[];
  /**
   * D499: only inside this task (said about one task: 「这个 PR 你自己推进到能合并就好，这些都别问我」);
   * it ends with the task. Absent: wherever `orgs` says.
   */
  taskId?: string;
  /** D499: that task's title, for the Partner page's line. */
  taskTitle?: string;
  /** D1120: pr_ready only, and always with it: the one Auto (its Keep) whose reviewed PRs these words cover, in `orgs` (owner/repo). */
  keepId?: string;
  keepTitle?: string;
  /** The person's own words, the clause that said it. */
  text: string;
  /** ISO time it was said. */
  createdAt: string;
  /** The conversation message it came from (its Log seq), when it came from one. */
  seq?: number;
  /** ISO time it was first used (the one line in the conversation that lists what went). */
  usedAt?: string;
  /**
   * D601: kept by a tap on a card's 以后这类直接做 / Always do this (or 以后直接发 / Always post on a
   * review round's card), not by words: `text` is then that button's label, never words put in the
   * person's mouth, and Settings reads it as 你点了「以后这类直接做」 / You tapped "Always do this".
   */
  by?: "tap";
  /** D774 (#353): a connection_write go: which connection, action and account, and its Undo. */
  conn?: ConnGo;
  /** D1227: pr_finish only, and always with it: the card whose Go kept it. `text` is the words that brought the card up. */
  card?: string;
}

/**
 * D601: a card whose Go does one of the standing actions, where a tap may keep it: the action, and
 * where it holds (the GitHub owners of what it acts on, lower case). Set by code when the card is
 * asked (never by a task), only on a plain ask (D499 plainAsk: never the floor, D61 GQ5) and only
 * when the owner is known. `often` (GQ4): the person said Go to this kind in this owner twice in 14
 * days, so the card leads with the offer; shown once per kind and owner, and not again for 30 days.
 */
export interface AlwaysAsk {
  action: StandingAction;
  where: string[];
  often?: true;
  /** D774 (#353): a connection write's card: the go its tap keeps (where: ["<connectionId> <action>"]). */
  conn?: ConnGo;
}

/** D1301 (#1054): the burst's question on a write's card: its Go lets this run of that permission go on, up to `upTo` more. */
export interface WriteMore {
  /** The permission that paused. */
  standing: string;
  /** The run (the Log's seq of the words it began with). */
  run: number;
  /** How many this run wrote already. */
  done: number;
  upTo: number;
  /** How many the one on this card writes at once, when more than one. */
  items?: number;
  /** They said Stop here last time, so it asks though little is written. */
  held?: true;
}

/** D601 (D61 GQ4): Go's on one kind in one owner within GQ4_DAYS before the card offers to stop asking. */
export const GQ4_GOES = 2;
export const GQ4_DAYS = 14;
/** D601: an offer shown (taken or not) is not shown again for this kind and owner for this long. */
export const GQ4_QUIET_DAYS = 30;

/**
 * D601: words that put a Go out of a tap's reach whatever kind the task said it was: merging, a
 * force push (the floor and what D499 keeps asking). Read from the card's own words, as
 * destructiveChoice reads deleting (D340); a card it misses still keeps only the step its action
 * names, whose audited write never merges or force-pushes.
 */
const NOT_STANDING = [/\bmerg(e|es|ed|ing)\b|\bforce[- ]?push|--force\b/i, /合并|合入|合进|强推|强制推送/];
export function beyondStanding(...texts: (string | undefined)[]): boolean {
  const all = texts.filter(Boolean).join("\n");
  return NOT_STANDING.some((re) => re.test(all));
}
