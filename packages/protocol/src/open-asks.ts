// D608: one rule for "a question still waits on the person" on every surface. The home's
// count, the conversation's cards, On hand's 等你, a partner's number and the talk screen all read
// this predicate; the Mac mirrors it in apps/desktop/internal/store (OpenAsk) and both read
// fixtures/open-asks.json, so the count and every list can never disagree again.
//
// An offer (D453) is never one, a question put off with 晚点再问我 (D382) is not one now, and a
// question whose default has already come due is not one either: the home settles it at that time
// (a hold default; a Go default only when the card is reversible), so it must leave every surface
// at once, not wait for a resolution that may never have been delivered.

// D984, D1254: a Go default that would reach other people or a live system (outward-ask) never applies
// by itself, nor does one while another AI's findings are still on the card (D437). Such a card waits for the person, however its time passed.

import type { Bodies } from "./index.ts";
import { outwardCard } from "./outward-ask.ts";

/** What `askOpen` reads of a decision (a structural subset of Bodies["decision"]). */
export interface OpenAskDecision {
  question?: string;
  /** The Go button's own words, when the surface knows them. */
  goLabel?: string;
  offer?: boolean;
  reversible?: boolean;
  defaultOption?: "go" | "hold";
  defaultAt?: string;
  /** D437: what another AI still found in what this Go sends; absent when nothing read it. */
  look?: { left?: string[] };
  /** D601: the step the task named for its Go (a push, a PR, a comment): outward whatever its words (D984). */
  always?: { action?: string };
  /** Closing a computer: Ducter's own card, its words holding tasks' titles; it moves them and nothing else. */
  closing?: object;
  /** The to-do sources' picks (D359): a morning offer, never a card of its own. */
  src?: { kind?: string };
}

/** What a client knows about the decision besides its body. */
export interface OpenAskState {
  /** An answer exists (the person's, the default's, or ended). */
  resolved?: boolean;
  /** The person acted and the home has not resolved it yet. */
  pending?: string;
  /** Put off until this time (晚点再问我), while it is away. */
  later?: string;
  /** D1292: set aside with its task (put down, or taken off Tasks), as the home says: back when that is. */
  aside?: boolean;
  /** The time to judge its default by; now when absent. */
  now?: number;
}

/**
 * Whether a decision applies itself at its defaultAt. A Go default applies only when the card is
 * reversible (nothing irreversible ever goes on its own, D340), when no findings are still open on
 * it, and when its Go does not reach other people or a live system, whoever read it (D1254); a Hold
 * default always may, even when the card is not reversible: that is the whole of a hold offer (the
 * morning's picks). These are the words, the second lock: the home gives a Go default a time only
 * when a reading of the ask found that nothing goes out (core's decisions.ts).
 */
export function settlesByDefault(d: OpenAskDecision): boolean {
  if (!d.defaultAt) return false;
  if (d.defaultOption === "hold") return true;
  if (d.reversible !== true) return false;
  if (d.look?.left?.length) return false;
  return !!d.closing || !outwardCard(d);
}

/** The one predicate behind the count and every list (see the file header). */
export function askOpen(d: OpenAskDecision, state: OpenAskState = {}): boolean {
  if (state.resolved || state.pending || state.later || state.aside) return false;
  if (d.offer || d.src?.kind === "picks") return false;
  if (!d.question?.trim()) return false;
  if (settlesByDefault(d) && Date.parse(d.defaultAt!) <= (state.now ?? Date.now())) return false;
  return true;
}

/**
 * D1154: what each field of an ask says of its row in All tasks. "row": it may stand beside a plain
 * yes. "read": it makes the card more than its question (it sends, pays, fills, lets something in, has
 * a third choice or a picture), so the row only opens it. A new field does not typecheck until it is
 * placed here.
 */
export const ASK_FIELDS: Record<keyof Bodies["decision"], "row" | "read"> = {
  decisionId: "row", taskId: "row", question: "row", goLabel: "row", defaultOption: "row", defaultAt: "row", reversible: "row",
  backstory: "row", // how it came to be asked, for the opened card
  again: "row", // asked once more, the same question
  holdLabel: "row", // Hold's words; the row has no Hold
  afterGo: "row", // said after the answer
  direct: "row", // who words it
  goal: "row", // whose work it is part of
  askRead: "row", // what was read of it before it was asked
  offer: "read", form: "read", record: "read", media: "read", routineId: "read", forApp: "read", unsure: "read", loop: "read",
  partnerDraft: "read", moveIn: "read", setting: "read", finish: "read", deploys: "read", rulesRemove: "read", handover: "read",
  keep: "read", // with all it holds: a change to an Auto is its lines (words.lines) or its settings from and to (set.edits), never only its question
  auto: "read", stop: "read", stalled: "read",
  rulePr: "read", budget: "read", signIn: "read", pay: "read", checkout: "read", fill: "read", key: "read", bring: "read", copyKey: "read",
  phone: "read", computer: "read", handset: "read", where: "read", closing: "read", anywhere: "read", memPlugin: "read", write: "read",
  retries: "read", findId: "read", draft: "read", asker: "read", relay: "read", wrote: "read", trust: "read", saying: "read", sender: "read",
  deviceSignIn: "read", signInWhere: "read", call: "read", cal: "read", src: "read", look: "read", always: "read", untrusted: "read", handFrom: "read", askedOf: "read",
  askedOn: "row",
};

/**
 * Whether an ask's Go may stand on its row, answered without opening it: the home recommends it (only
 * a Go that deletes nothing and reaches nobody), it can be undone, and the card is nothing but its
 * question. The fields decide, never the words. The Mac's plainAsk and answersInRow are the same rule;
 * fixtures/row-asks.json holds the cases.
 */
export function goInRow(d: Partial<Bodies["decision"]>): boolean {
  if (d.defaultOption !== "go" || d.reversible !== true || !d.goLabel?.trim()) return false;
  // A home newer than this client: a kind of card it has no word for (its answer, `resolved`, aside).
  if (Object.entries(d).some(([k, v]) => !(k in ASK_FIELDS) && k !== "resolved" && typeof v === "object" && v !== null)) return false;
  return (Object.keys(ASK_FIELDS) as (keyof typeof ASK_FIELDS)[]).every((k) => {
    const v = d[k];
    return ASK_FIELDS[k] === "row" || v === undefined || v === null || v === false || v === "" || (Array.isArray(v) && !v.length);
  });
}
