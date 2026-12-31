// D300: 替你做过的 / Done for you. The trustworthy record of every outward action Ducter took on
// the person's behalf: what it sent, paid, called, signed in to or filled, changed, deleted, and
// which accounts it looked at (counts only). One list per day, read from the Log and the
// Autofill uses, never kept anywhere of its own (design/did.md).
//
// Each item says who asked (you in the conversation, a task, a routine), the Go that allowed it,
// where it happened, the task it belongs to, and an Undo only where one truly exists (a folder
// task's copy, D142). It never carries a secret, a read's content, or a message's whole text.

/** What kind of outward action, in the order the filters show them. */
export const DID_KINDS = ["sent", "paid", "called", "filled", "changed", "deleted", "read"] as const;
export type DidKind = (typeof DID_KINDS)[number];

/**
 * The finer shape, which picks the clients' words for the line:
 *   sent: mail (a mail account's send), message (an app on a phone or computer, a chat
 *     connection), agent (Nowledge Bridge to another agent), post (a public post), answer (a task's
 *     question answered for the person from their own words, D965);
 *   paid: card (a saved card after Pay), buy (a tap that buys or pays in an app), checkout (an
 *     errand stopped at the checkout and the person paid there themselves, D436);
 *   called: call (a call Ducter placed, from a line or the person's own number);
 *   filled: signin (a saved sign-in), detail (a saved private detail), key (a key given to a task),
 *     account (a sign-in tap in an app);
 *   changed: calendar, merge (merged into its base), pr (a draft PR opened), files (a folder
 *     task's changes), setting (a setting in an app or on a phone), install, write (any other
 *     write to an account), approve (a reviewed PR approved for its repository's bot to merge, D1222),
 *     auto (an act whose own words are its title: an Auto's for a teammate, a step inside handed-over
 *     work, D1222), memory (two memories the partner settled, D961);
 *   deleted: calendar (an event cancelled), item (anything else deleted);
 *   read: account (one account looked at, counted per day).
 */
export type DidSub =
  | "mail" | "message" | "agent" | "post" | "answer"
  | "card" | "buy" | "checkout"
  | "call"
  | "signin" | "detail" | "key" | "account"
  | "calendar" | "merge" | "approve" | "pr" | "files" | "setting" | "install" | "write" | "auto" | "memory"
  | "item";

/** Who asked for it. you: the person, in the conversation (or their own tap); task; routine. */
export interface DidWho {
  /** partner (D961): the partner itself, after reading both memories, as Mem suggested. */
  by: "you" | "task" | "routine" | "auto" | "partner";
  taskId?: string;
  /** The task's title (the person's own name for it when they gave one). */
  title?: string;
  /** A routine's own name, when a routine's run did it. */
  routine?: string;
  /** by "auto": the Auto's own name, when one of the person's Autos did it. */
  auto?: string;
}

/**
 * The Go that allowed it. you: the person tapped Go (or their own Merge) at `at`; default: no one
 * answered and the card's default went ahead; before: allowed once earlier and kept (a sign-in's
 * first OK on that site, a sender trusted). Absent: nothing needed a Go (a read; a task changing
 * its own folder).
 */
export interface DidGo {
  /** D413: said = under a standing permission the person said (不用问我的), with their words.
   *  words (D832, research/271 §4.1): the person said what to send and to whom in this turn,
   *  so those words were the Go for one send; `words` is their quote. */
  by: "you" | "default" | "before" | "said" | "paid" | "words" | "standin" | "handed"; // handed (D1222): inside work they handed over, or answered already: `words` is their quote; paid (D436): the person paid it themselves and said so at `at`; standin: 代你答 answered from their earlier words (`words`, said at `saidAt`)
  at?: string;
  /** said: the person's own words that allowed it. words: the quote they grounded the send on. */
  words?: string;
  /** D774 (#353): said, but the go was a tap on Always do this: `words` is the button's label (你点过「…」). */
  tapped?: true;
  /** D1222: `words` is what they answered when asked this before. */
  answered?: true;
  /** D965: when the person said the words the stand-in stood on. */
  saidAt?: string;
}

/** Where it happened: the computer or phone, a phone line, or the home itself (an account's API). */
export interface DidWhere {
  kind: "computer" | "phone" | "ducter_phone" | "line" | "own_number" | "home" | "browser";
  /** The device's own name ("Wey's MacBook Pro", "Pixel Fold"), or the line's provider ("Tuwa"). */
  name?: string;
}

export interface DidItem {
  /** Stable for one action: "e<seq>" for a Log event, "u<n>" for an Autofill use, "r<day>:<conn>" for a day's reads. */
  id: string;
  kind: DidKind;
  sub: DidSub;
  at: string;
  /** Who or what it reached: a person, an agent, a site, a calendar, a branch. */
  to?: string;
  /** D1265: an agent it was sent to, as Agent messaging names it: clients say 你的 Claude Code（终端） from this; `to` is for older ones. */
  peer?: { agent?: string; host?: string; mine?: boolean; selfNamed?: boolean; role?: string };
  /** Through what: an account or connection ("Gmail"), an app ("信息"), a line ("Tuwa"). */
  via?: string;
  /** The action itself as it was said then (the card's sentence, a message's start, an event's
   *  title), at most DID_LINE characters. Never a secret, never a read's content. */
  line?: string;
  /** D832 (research/271 §4.1): a send in the person's own words: the whole text that went
   *  out, unclipped, so they can see what the partner made of their words and correct it. Only
   *  for that kind; `line` keeps its 140-character start. */
  text?: string;
  /**
   * D834 (research/271 §4.3): a send (mail or message) now says something no longer true, and
   * offers a correction drafted from the newer fact, behind Go. `edit` only when the service
   * declares an action that edits a message it sent (the connection's own catalog).
   */
  correct?: { kind: "send" | "edit" };
  /** filled, detail: which of the person's details went (D443): clients name it in their own
   *  language (电话, not the store's "Phone"); `line` keeps the store's words for older clients. */
  detail?: import("./saved.ts").DetailKey;
  /** calendar: what was done to the event. */
  cal?: "create" | "move" | "respond" | "cancel";
  /** paid: "USD 128.00". */
  amount?: string;
  /** read: how many looks that day; files: how many files changed. */
  count?: number;
  /** files: what a folder task changed. */
  files?: { added: number; changed: number; removed: number };
  /** It went out but the far side's answer is unknown (a call no one answered, a send not confirmed). */
  unsure?: "no_answer" | "unconfirmed" | "uncertain";
  /** D1265: written, not delivered yet: it goes when Nowledge Mem answers again (`unsure` too, for older clients). */
  waiting?: true;
  /** D1265: that letter's opId: `letter_take_back` stops it. */
  letter?: string;
  who: DidWho;
  go?: DidGo;
  where?: DidWhere;
  /** The task to open from it. */
  taskId?: string;
  /** A result page the action gave (the event in the calendar, the PR). */
  link?: string;
  /** Undo, where one truly exists: a folder task's copy until `until` (task_action "undo"). */
  undo?: { kind: "folder"; taskId: string; until: string };
  /**
   * D774 (#353): a connection write done without asking whose inverse exists (the service named
   * it, or the person did when allowing): Undo runs it once (`write_undo` with this callId).
   */
  undoWrite?: { callId: string };
  /** D961: two memories the partner settled: Undo keeps both (`mem_undo` with this seq). */
  undoMem?: { seq: number };
  /** D774 (#353): done without asking and nothing takes it back here: said plainly. */
  noUndo?: true;
  /** D1222: settled without asking: how it is undone, in words; empty: by telling the task (or the partner). */
  undoHow?: string;
  /** D1222: something was settled, and nothing is known to have changed by it (a way of working, an answer they had given, a no, a step only let go): never counted as sent or changed. */
  decided?: true;
  /** D1222, with `decided`: a step that leaves the task was let go, and nobody saw whether it was taken: never said as sent, and no day with one says nothing went out. */
  letGo?: true;
  /** D1222, sub auto: a step Ducter took itself, and it went: said as done, on `to` (owner/repo#n) when that is known. */
  step?: DidStep;
  /**
   * D1227, sub merge and approve: a pull request (`to`) Ducter finished on the permission the person kept (`go`,
   * their words). merged; posted: approved, and its repository's bot hasn't answered; approved: the bot took it and hasn't merged it yet; closed: closed without a merge after that; other: merged after that, not by the bot; going: asked of GitHub, its answer not read yet;
   * taken_back: the approval was withdrawn at once; not_taken: the bot didn't take it; newer: merged with a commit
   * nobody reviewed. review: the title of the task whose review it rests on. How to turn it off is said with each.
   */
  finish?: { state: DidFinish; review?: string };
  /** D1222, sub auto: `line` is a step: let go (nobody saw it done), or refused by what they had said. Neither: `line` is the answer itself. */
  says?: "allowed" | "refused";
  /** D774 (#353): its Undo ran (撤回了 / Undone). */
  undone?: true;
  /** D965: an answer the stand-in gave: 撤回 / Take back while its task is open (`standin_undo`). */
  takeBack?: { decisionId: string };
  /** D965: the question it answered (sent · answer); D1222: the one `line` was decided on (sub auto). */
  asked?: string;
}

/** D1222: the steps Ducter takes by itself, the furthest first. */
export const DID_STEPS = ["open_pr", "mark_ready", "push_own_branch"] as const;
export type DidStep = (typeof DID_STEPS)[number];

export type DidFinish = "merged" | "posted" | "approved" | "closed" | "other" | "going" | "taken_back" | "not_taken" | "newer";

export const DID_LINE = 140;

export interface DidQuery {
  /** ISO times: from (inclusive) and to (exclusive). Default: the last 7 days. */
  since?: string;
  before?: string;
  kinds?: DidKind[];
  /** Words, matched in its line, who and what it reached, through what, and the task's title. */
  q?: string;
  limit?: number;
}

export type DidClientFrame =
  // Answered with did_result (id echoed).
  { t: "did"; id?: string; query: DidQuery };

export type DidServerFrame = {
  t: "did_result";
  id?: string;
  /** Newest first. */
  items: DidItem[];
  /** How many of each kind in the range (before kinds and words narrow it; `decided` in none). */
  counts: Partial<Record<DidKind, number>>;
  since: string;
  before: string;
  /** More matched than limit. */
  more?: boolean;
};

/** The kinds that reach outside: what "nothing sent or paid" means. */
export const DID_OUTWARD: readonly DidKind[] = ["sent", "paid", "called"];

/**
 * D832 (research/271 §4.1): a recipient of a send in the person's own words as it is shown:
 * the name their words used first when code traced one (王先生 <wang@…>), else the address alone.
 */
export function wordsRecipient(r: { address: string; name?: string }): string {
  return r.name ? `${r.name} <${r.address}>` : r.address;
}
