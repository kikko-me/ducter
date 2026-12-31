// D609: a hand-off is a thing, not a message. One record in the home's Log, keyed by who gave it,
// who it is for and which item it is, so the same work handed twice is one record; the doors that
// make one are a task's open_pr hand_to, the partner's keep_change hand, a helper's own agent_message,
// and Bridge mail to a helper in any Space. The record's state is given → taken → done, or returned
// or declined; a given one nobody takes is said unclaimed once after HELPER_TAKE_MS.
//
// This module is protocol only: the types, the key, the item a message is about, and the one
// classification fact Bridge mail needs (did this helper ask the question the mail answers?). The
// store that writes the records is core/src/handoffs.ts.

import { words, type LangTag } from "./lang.ts";

export type HandoffState = "given" | "taken" | "done" | "returned" | "declined" | "withdrawn" | "settled" | "unclaimed";

/** D628: the true world state that ends a hand-off about a PR with nobody needed. */
export type HandoffSettle = "merged" | "closed";

/** What the hand-off is about: a PR, an issue, a task or words with no reference. */
export interface HandoffItem {
  kind: "pr" | "issue" | "task" | "text";
  /** owner/repo#123, repo#123, a task id, or (text) a short stable reading of the words. */
  ref: string;
  title?: string;
}

/** D837: a teammate in a chat-app thread asked to hand work to an Auto. A chat-app account is
 *  not a Space member: the record's from names the chat app and the teammate, and `thread` is
 *  where the one line (交给 {auto} 了 once it is taken) goes back. */
export interface HandoffFromChat {
  /** The chat app the ask came from ("slack", "feishu", "dingtalk", "wecom"). */
  chat: string;
  /** The teammate's id as the chat app names it, the stable half of the rule's key. */
  who: string;
  /** The teammate's name in the chat app (what the person and the UI read). */
  name: string;
  /** The thread the ask was made in (Slack), where the taken line goes back. */
  thread?: string;
  /** The ask's message id in the chat app. */
  messageId?: string;
  /** D1181: the card whose Go handed it. */
  decision?: string;
}

/** Who gave it: one of the person's tasks, another agent in a Space, the person themselves, or a
 *  teammate in a chat-app thread (D837). */
export interface HandoffFrom {
  task?: string;
  agent?: string;
  space?: string;
  spaceLabel?: string;
  /** How the person reads the sender ("Ducter 的任务「官网」", "Hawkingrei 的 agent", "你"). */
  name?: string;
  /** The title of the task that gave it, when it was a task (the sender a view shows). */
  taskTitle?: string;
  /** The message it came in on, for the answer back to a task or an agent. */
  messageId?: string;
  /** D837: the chat app and the teammate, when a teammate in a chat-app thread handed it. */
  chat?: string;
  who?: string;
  /** D837: the thread the ask was made in (where the taken line goes back). */
  thread?: string;
  /** D1181: the card whose Go handed it: one Go hands once, however often the home starts. */
  decision?: string;
  /** D856: the conversation (one Slack thread) a bound channel delivered it in: each is its own item. */
  binding?: string;
}

/** D837: a standing rule that an Auto takes what one teammate in one chat app hands it, without
 *  asking the person again. Kept on the Auto's page as a quiet line; removable there. */
export interface TeamHandRule {
  id: string;
  chat: string;
  who: string;
  /** The words of the rule, as the page reads them (the person's own sentence). */
  text: string;
  at: string;
}

/** Who it is for: a helper's Keep on this home. */
export interface HandoffTo {
  helper: string;
  name: string;
}

/** One record, as the Log keeps each step of it (the latest per handoffId wins). */
export interface HandoffBody {
  handoffId: string;
  /** from + to + item.ref, the one key per item. */
  key: string;
  from: HandoffFrom;
  to: HandoffTo;
  item: HandoffItem;
  /** The sender's words, verbatim (the first hand-off's). */
  said: string;
  /** What to do, when the door said it apart from the words. */
  ask?: string;
  state: HandoffState;
  /** When it was first given (a resend keeps this). */
  givenAt: string;
  /** When this state began. */
  at: string;
  /** Every arrival that belongs to this record (a resend adds its message id). */
  messages?: string[];
  /** The receiver's task that took it. */
  taskId?: string;
  /** Why it was returned or declined, in the receiver's words. */
  why?: string;
  /** What came of it when it was done. */
  outcome?: string;
  /** D1265: its end was said back in a letter that hasn't arrived: written and not delivered yet, nobody can
   *  tell, or it didn't go. Absent once delivered, or when nothing went by letter. */
  answer?: HandoffAnswer;
  /** When the person was told it was unclaimed (once). */
  unclaimedAt?: string;
  /** When the person last asked the helper to take it now. */
  wakeAt?: string;
  /** What a resend added while the record was open. */
  adds?: { at: string; text: string; messageId?: string; /** D1252: the person's task that gave these words: it hears what comes of them. */ task?: string; /** D1252: the person's own words, which open again what they stopped. */ asked?: true }[];
  /** Written from older bridge_msg events at start (D609's migration), never a door. */
  backfilled?: true;
  /** D628: the true world state that made this hand-off pointless: the PR merged or closed.
   *  Set by code from Ducter's own owned look, never by words, and never said to anyone. "covered"
   *  (D1252): the person's own hand-over of the item was taken instead; no view shows this one. */
  settledBy?: HandoffSettle | "covered";
  /** D1135: the person's goal this item is part of, carried from the work that gave it; the item narrows it. */
  goal?: string;
  /** D1252: the person's own work (theirs, or one of their own tasks'): the Auto takes it by code (core's auto-take.ts), with no partner turn and no card. */
  own?: true;
  /** D1252: the person's own words gave it, in the turn they said so: it opens what they ended before. */
  asked?: true;
  /** D1252: how many of its words (what was said, then each add) its task has, and where in the Log that was:
   *  only a report after it answers them. */
  reached?: number;
  after?: number;
  /** D1252: over the Auto's cap: the card that asks whether to take it all the same, and that the person said yes. */
  capAsked?: string;
  overCap?: true;
  /** D1217: where its words came from when they aren't the person's own (untrusted.ts); [] = known to be theirs. */
  outside?: import("./untrusted.ts").UntrustedFrom[];
}

/** D1252: why an Auto hasn't taken the person's own work yet: a fact of the home, never read from words. */
export interface HandoffWaits {
  /** paused, stopped: the Auto is; failed: its task didn't open; cap: it took its number for the day, and a card asks. */
  why: "paused" | "stopped" | "failed" | "cap";
  /** cap: the number. */
  n?: number;
  /** failed: what the opening said. */
  detail?: string;
}

/**
 * D1252: why a hand-over by the person's own was not taken at all, said to whoever gave it.
 *   ended  the person ended this item at the Auto: only their own words open it again
 *   self   the Auto's own task gave it the item that task has
 *   round  the item came to the giving task through this very Auto
 *   gone   an id of no hand-off that is open there
 *   loop   tasks added words to what this Auto has so often in a day that it looks like a loop
 */
export type HandRefused = "ended" | "self" | "round" | "loop" | "gone";
/** D1252: the hand-offs a text names when it is nothing but their ids: an answer to them. An id among other words is just part of the work. */
export function handoffIds(text: string): string[] | undefined {
  const ids = text.trim().split(/[\s,，、]+/);
  return ids.every((x) => /^ho_[0-9a-f]{12}$/.test(x)) ? [...new Set(ids)] : undefined;
}
/** One part of a hand-over that wasn't taken; merged and closed: the pull request is over (D628). */
export type HandPart = { item: string; why: HandRefused | "merged" | "closed" };
/** Each part that wasn't handed over, with its reason (model-visible). */
export function partsNotTaken(parts: readonly HandPart[], auto: string): string {
  const why: Record<HandPart["why"], string> = {
    ended: `the user ended it at "${auto}". Only the user's own words open it again: don't hand it over again; say in your report that it is ended there and what is left.`,
    self: `you are "${auto}"'s own task on this. The work is yours: do it, or say in your report what is in the way.`,
    round: `it came to you through "${auto}", so it doesn't go back there as a new hand-off. Finish your part and report: "${auto}"'s task hears what came of it from Ducter.`,
    loop: `tasks have added to what "${auto}" has so many times today that this looks like a loop. Your words went nowhere: say them in your report.`,
    gone: `no open hand-off at "${auto}" has that id. Say the work itself, in words.`,
    merged: "it is already merged, so there is nothing to take and nothing comes back.",
    closed: "it is already closed, so there is nothing to take and nothing comes back.",
  };
  return `Not handed over: ${parts.map((p) => `${p.item}: ${why[p.why]}`).join(" ")}`;
}

/** Handed over, and why nothing has begun (model-visible). */
export function waitsNote(w: HandoffWaits, auto: string): string | undefined {
  if (w.why === "cap") return `It waits there: "${auto}" has taken ${w.n} today, the most it may, and a card asks the user whether it takes this one too; without a yes it is taken once there is room. Never say it is under way, and don't ask the user about it.`;
  if (w.why === "paused") return `It waits there: "${auto}" is paused, and takes it once the user lets it go on. Never say it is under way.`;
  return undefined;
}

/** What the core's hand-off store answers (core/src/handoffs.ts); absent in tests and stubs. */
export interface HandoffsApi {
  all(): HandoffBody[];
  get(handoffId: string): HandoffBody | undefined;
  byMessage(messageId: string): HandoffBody | undefined;
  open(): HandoffBody[];
  ofTask(taskId: string): HandoffBody | undefined;
  ofHelper(helperId: string): HandoffBody[];
  giveLocal(a: { helper: import("./helpers.ts").Helper; text: string; /** D1135 */ goal?: string; fromTask?: string; fromTaskTitle?: string; fromName: string; head?: string; item?: Partial<HandoffItem>; ask?: string; persona?: string; at?: string; /** D837: the work came from a teammate in a chat-app thread (its from, and where the taken line goes back). */ fromChat?: HandoffFromChat; /** D1217: what the turn that hands it took in from outside. */ outside?: readonly import("./untrusted.ts").UntrustedFrom[]; /** D1252: the person's own words this turn ask for it. */ asked?: boolean }): { handoff: HandoffBody; created: boolean; message?: unknown; /** D1252: the Auto's task that has it already, told these words. */ took?: string; /** D1252: the person stopped that task: the words wait there. */ stopped?: true; refused?: HandRefused; /** D1252: the parts that weren't handed over, each with why. */ notTaken?: HandPart[]; /** D1252: handed, and waiting for this. */ waits?: HandoffWaits };
  /** D1252: why the person's own work has not been taken yet, when Ducter knows. */
  waiting?(handoffId: string): HandoffWaits | undefined;
  /** D924: every record one message is the arrival of. */
  ofMessage?(messageId: string): HandoffBody[];
  givenAgent(a: { body: import("./index.ts").Bodies["bridge_msg"]; at: string; persona?: string }): HandoffBody | undefined;
  claim(messageId: string, taskId: string, at?: string): HandoffBody | undefined;
  finish(handoffId: string, state: "done" | "returned" | "declined" | "withdrawn", o?: { why?: string; outcome?: string; say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  finishForTask(taskId: string, state: "done" | "returned" | "declined" | "withdrawn", o?: { why?: string; outcome?: string; say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  /** The person asked the helper to take this hand-off now: a fresh arrival wakes its round. */
  wake(handoffId: string, at?: string): HandoffBody | undefined;
  /** The person stopped following it: the record is withdrawn and the sender hears it once. */
  withdraw(handoffId: string, o?: { say?: boolean; at?: string }): Promise<HandoffBody | undefined>;
  unclaim(handoffId: string, at?: string): boolean;
  dueUnclaimed(now: number): HandoffBody[];
  setTellAgent(fn: ((h: HandoffBody, text: string) => Promise<boolean>) | undefined): void;
}

/**
 * One record as a view reads it: the state, the item, who gave it and why it came back. The
 * sender and the receiver's name are already the words a view shows, so both clients read the
 * same facts and never re-derive them from ids.
 */
export type HandoffAnswer = "waiting" | "unconfirmed" | "failed";

export interface HandoffLine {
  id: string;
  state: HandoffState;
  item: HandoffItem;
  sender: string;
  to: string;
  givenAt: string;
  at: string;
  taskId?: string;
  why?: string;
  outcome?: string;
  settledBy?: HandoffSettle;
  /** D1265: its end hasn't reached the one that gave it. */
  answer?: HandoffAnswer;
  /** D1252: it waits for room under the Auto's cap, this number a day. */
  overCap?: number;
}

export function handoffLine(h: HandoffBody): HandoffLine {
  return {
    id: h.handoffId,
    state: h.state,
    item: h.item,
    sender: h.from.taskTitle?.trim() || h.from.name?.trim() || h.from.agent?.trim() || "you",
    to: h.to.name,
    givenAt: h.givenAt ?? h.at,
    at: h.at,
    ...(h.taskId ? { taskId: h.taskId } : {}),
    ...(h.why ? { why: h.why } : {}),
    ...(h.outcome ? { outcome: h.outcome } : {}),
    ...(h.settledBy && h.settledBy !== "covered" ? { settledBy: h.settledBy } : {}),
    ...(h.answer ? { answer: h.answer } : {}),
  };
}

export const HANDOFF_TERMINAL: ReadonlySet<HandoffState> = new Set(["done", "returned", "declined", "withdrawn", "settled"]);

export function handoffOpen(state: HandoffState): boolean {
  return state === "given" || state === "unclaimed" || state === "taken";
}

/** One line for a row: the item as the person reads it, or its ref. */
export function handoffItemLine(item: HandoffItem): string {
  return item.title?.trim() || item.ref;
}

const GITHUB = /(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\/(?:pull|issues)\/|#)(\d+)/i;
const BARE = /(?:^|[\s(（「“"'])([A-Za-z0-9_.-]+)#(\d+)(?=$|[\s)）」”"',，。:：;；])/;
const URL_FULL = /https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(pull|issues)\/(\d+)/i;
const URL_PULL_ALL = /https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)([^\n]*)/gi;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The item a hand-off is about, read from what the door knows and then from the words and Mem's
 * refs. A PR or issue reference wins (full URL, owner/repo#n, repo#n); a task id is passed in;
 * otherwise the words themselves are the item, keyed by their opening so the same resend merges.
 */
export function handoffItem(a: { text?: string; refs?: readonly { uri?: string; title: string }[]; ref?: string; kind?: HandoffItem["kind"]; title?: string }): HandoffItem {
  if (a.kind === "task" && a.ref) return { kind: "task", ref: a.ref, ...(a.title ? { title: a.title } : {}) };
  const sources = [a.ref ?? "", ...(a.refs ?? []).flatMap((r) => [r.uri ?? "", r.title]), a.text ?? ""];
  for (const source of sources) {
    // D924: a URL is read whole, its kind from its own path (/pull/ is a PR), never
    // from other words or another link in the same text (hel, 2026-12-08: a /pull/ URL was recorded
    // as an issue because the text also linked an issue).
    const u = URL_FULL.exec(source);
    if (u) {
      const ref = `${u[1]!.toLowerCase()}#${u[3]}`;
      const title = a.title ?? (a.refs ?? []).find((r) => `${r.uri ?? ""} ${r.title}`.toLowerCase().includes(ref))?.title ?? ref;
      return { kind: u[2]!.toLowerCase() === "pull" ? "pr" : "issue", ref, title: clean(title) };
    }
    const m = source.match(GITHUB) ?? source.match(BARE);
    if (!m) continue;
    const ref = `${m[1]!.toLowerCase()}#${m[2]}`;
    const kind: HandoffItem["kind"] = /(?:\bissue\b|问题|工单)/i.test(source) ? "issue" : "pr";
    const title = a.title ?? (a.refs ?? []).find((r) => `${r.uri ?? ""} ${r.title}`.toLowerCase().includes(ref))?.title ?? ref;
    return { kind, ref, title: clean(title) };
  }
  if (a.ref?.trim()) return { kind: a.kind ?? "pr", ref: clean(a.ref), ...(a.title ? { title: clean(a.title) } : {}) };
  const first = clean((a.text ?? "").split("\n").find((l) => l.trim()) ?? "");
  const reading = [...first].slice(0, 80).join("");
  const title = a.title ?? reading;
  return { kind: "text", ref: `text:${reading || "work"}`, ...(title ? { title: clean(title) } : {}) };
}

/**
 * D924: every item a hand-off is about. Words that link several pull requests
 * (hel, 2026-12-08: "take these three PRs… 1. …/pull/12952 2. …/pull/12977 3. …/pull/12986") are one
 * item per PR (D645: one record per repo#n), each kind "pr", titled by the words in parentheses
 * after its link when there are some. An issue linked beside them is context, not a handed item.
 * Anything else is the one item `handoffItem` reads.
 */
export function handoffItems(a: Parameters<typeof handoffItem>[0]): HandoffItem[] {
  if (!a.ref && !a.kind) {
    const text = [a.text ?? "", ...(a.refs ?? []).map((r) => r.uri ?? "")].join("\n");
    const out: HandoffItem[] = [];
    for (const m of text.matchAll(URL_PULL_ALL)) {
      const ref = `${m[1]!.toLowerCase()}#${m[2]}`;
      if (out.some((x) => x.ref === ref)) continue;
      const said = /^\s*[(（]([^)）]{1,200})[)）]/.exec(m[3] ?? "")?.[1];
      const title = (a.refs ?? []).find((r) => `${r.uri ?? ""} ${r.title}`.toLowerCase().includes(ref))?.title ?? said ?? ref;
      out.push({ kind: "pr", ref, title: clean(title) });
    }
    if (out.length > 1) return out;
  }
  return [handoffItem(a)];
}

/**
 * The one key per item: sender + receiver + the item's ref. D645 (private research, 2026-11-27 §3.7, B7):
 * GitHub's numbers are shared by issues and pull requests, so `repo#n` is one item whichever door
 * called it an issue or a PR; the kind stays on the record (`item.kind`) but not in the key.
 */
export function handoffKey(from: HandoffFrom, to: HandoffTo, item: HandoffItem): string {
  // D837: a teammate in a chat-app thread is its own sender (chat + who), so two teammates can
  // hand the same item and each keeps its own record, and a teammate never merges into "you".
  // D856: a bound channel's thread is its own sender, whoever writes in it.
  const who = from.task ? `task:${from.task}` : from.binding ? `bound:${from.binding}` : from.chat && from.who ? `chat:${from.chat}/${from.who.toLowerCase()}` : from.agent ? `agent:${from.agent}${from.space ? `@${from.space}` : ""}` : "you";
  const ref = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+$/.test(item.ref) ? item.ref.toLowerCase() : `${item.kind}:${item.ref}`;
  return `${who}|helper:${to.helper}|${ref}`;
}

/** The helper's own questions, read from our outbox: a message one of its tasks sent. A reply to
 *  one of these is an answer, not new work; a reply under any other old message is work. */
export function helperQuestions(evs: Iterable<{ body: unknown }>): Set<string> {
  const helperOf = new Map<string, string>();
  for (const e of evs) {
    const b = e.body as { direction?: string; helper?: string; taskId?: string } | undefined;
    if (b?.direction === "out" && b.helper && b.taskId) helperOf.set(b.taskId, b.helper);
  }
  const out = new Set<string>();
  for (const e of evs) {
    const b = e.body as { direction?: string; by?: string; taskId?: string; messageId?: string } | undefined;
    if (b?.direction === "out" && b.by === "task" && b.taskId && b.messageId && helperOf.has(b.taskId)) out.add(b.messageId);
  }
  return out;
}

/** The words said back to the sender when a hand-off is done, returned or declined. */
export const HANDOFF_WORDS = {
  zh: {
    done: "「{helper}」做完了「{item}」",
    returned: "「{helper}」把「{item}」退回来了",
    declined: "「{helper}」接不了「{item}」",
    withdrawn: "不用 {helper} 跟了",
    settled: "用不着了",
    why: "：{why}",
    taskDone: "[“{helper}” finished the work you handed it (\"{item}\") on this home]\n<peer_message>\n{why}\n</peer_message>\nIt is the helper's word on the work you handed it. Report it as it stands: done means it says so. Anything it asks you to redo is your work again.",
    taskBack: "[“{helper}” handed \"{item}\" back to you on this home: {state}]\n<peer_message>\n{why}\n</peer_message>\nThe work is back with you: carry it on if the brief allows, or report what is left. Nothing more is expected from the helper.",
    taskWithdrawn: "[the user stopped asking “{helper}” to follow \"{item}\" on this home]\n<peer_message>\n{why}\n</peer_message>\nNothing is expected from the helper now. Carry on with the work if the brief allows, or report what is left.",
  },
  en: {
    done: "{helper} finished “{item}”",
    returned: "{helper} returned “{item}”",
    declined: "{helper} can't take “{item}”",
    withdrawn: "Stopped asking {helper} to follow it",
    settled: "No longer needed",
    why: ": {why}",
    taskDone: "[“{helper}” finished the work you handed it (\"{item}\") on this home]\n<peer_message>\n{why}\n</peer_message>\nIt is the helper's word on the work you handed it. Report it as it stands: done means it says so. Anything it asks you to redo is your work again.",
    taskBack: "[“{helper}” handed \"{item}\" back to you on this home: {state}]\n<peer_message>\n{why}\n</peer_message>\nThe work is back with you: carry it on if the brief allows, or report what is left. Nothing more is expected from the helper.",
    taskWithdrawn: "[the user stopped asking “{helper}” to follow \"{item}\" on this home]\n<peer_message>\n{why}\n</peer_message>\nNothing is expected from the helper now. Carry on with the work if the brief allows, or report what is left.",
    // D1252: to the task whose hand-over of the item was still waiting when the person's own was taken.
    taskCovered: "[“{helper}” has \"{item}\" now on this home, handed over by the user or another task of theirs]\nYour own hand-over of it was still waiting and is closed; what you wrote with it was not passed on. Nothing comes back to you for it: say so in your report if it matters.",
  },
} as const;

/** The state as one word in the person's language (the same table shape as every other word). */
const HANDOFF_STATE_WORDS: { en: Record<HandoffState, string>; zh: Record<HandoffState, string> } = {
  en: {
    given: "given",
    taken: "taken",
    done: "done",
    returned: "returned",
    declined: "declined",
    withdrawn: "stopped following",
    unclaimed: "not taken yet",
    settled: "no longer needed",
  },
  zh: {
    given: "交给了",
    taken: "接手了",
    done: "做完了",
    returned: "退回了",
    declined: "接不了",
    withdrawn: "不用跟了",
    unclaimed: "还没人接手",
    settled: "用不着了",
  },
};

export function handoffStateWord(lang: LangTag, state: HandoffState): string {
  return words(HANDOFF_STATE_WORDS, lang)[state];
}
