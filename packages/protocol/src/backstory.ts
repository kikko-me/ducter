// 前因后果 / How we got here: one quiet line on a needs-you card says how this subject got to
// this question, and opens into a short timeline in place. Every entry is a Log fact, chosen by
// code: the subject's key, the card's `msgSeq` (the person's words that started the work), the
// task's report gists since, the person's own earlier answers on this subject (decision_resolved),
// and the partner's lines about it (ack / ai_msg with replyTo or decisionId). No model summary is
// ever made for it, and no words are invented: a person's entry is their verbatim message (cut),
// a report entry is the task's own gist (else its summary's first line), an answer entry is the
// resolved words, a partner entry is the line itself.
//
// This module is protocol only: the type, the key, the pure rules and the zh/en words designed
// together. Core computes the facts from the Log (`packages/core/src/backstory.ts`); both clients
// draw the same one line, timeline, lens words and named answer from these words.
import { cutAtWord } from "./names.ts";
import { words, type LangTag } from "./lang.ts";

/** What one step of the subject's trail is. */
export type BackstoryStepKind = "report" | "answer" | "partner" | "ask";

/**
 * One step: the task's report gist, the person's own earlier answer, the partner's line, or the
 * task's earlier ask (a relay of one of its questions: the text is the question's own words, and
 * the client names the task as who asked — every line names its who, never 它 / it).
 */
export interface BackstoryStep {
  kind: BackstoryStepKind;
  /** ISO time of the Log event. */
  at: string;
  /** The words: a report gist (else the report's summary first line), the answer, the partner's line. */
  text: string;
  /** The channel seq to jump to and find (an answer's own bubble, a partner line); 0 for a report. */
  seq: number;
  /** The question this answer answered, when an answer names it in the timeline. */
  decisionId?: string;
}

/**
 * The backstory of one needs-you card, computed by core at ask time from the Log. It accompanies
 * the decision body (`Bodies["decision"].backstory`), so it travels with the card to every surface.
 */
export interface Backstory {
  /** The subject key the Log uses (`task:<id>`, `pr:owner/repo#n`, `handoff:<key>`): the lens filters by it. */
  key?: string;
  /** The person's words that started the work, verbatim, cut. `own`: typed when they opened the task themselves, so there is no bubble to go to (seq 0). */
  origin: { seq: number; at: string; text: string; own?: true };
  /** Steps after the origin, oldest first (the client shows the newest four by default, the middle counted). */
  steps: BackstoryStep[];
  /** The true count of steps since the origin (steps is a capped sample when the subject is long). */
  total: number;
  /** Steps not shown between the shown oldest and newest (the timeline says 中间还有 n 步). */
  omitted: number;
  /**
   * The conversation seqs that belong to this subject, for the lens: the origin, the answers' own
   * bubbles (decision_resolved.msgSeq), the partner lines, and the subject's earlier cards. The
   * current card's own seq is added by the client (it knows the decision event's seq). Anything
   * else keeps its place, dimmed: the lens never removes, hides or reorders a message.
   */
  thread: number[];
}

/** The longest a backstory quote is said, in columns (Han count 2). */
export const BACKSTORY_QUOTE_MAX = 34;
/** The longest a question's name is said when an answer names it (it wraps on a card). */
export const BACKSTORY_NAME_MAX = 44;
/** The longest an opened timeline entry is said, in columns: about three lines on a phone. */
export const BACKSTORY_STEP_MAX = 160;
/** The collapsed line's count of steps, drawn apart from the quote as its own element. */
export const BACKSTORY_STEPS_MAX_SHOWN = 5;

/** The subject an answer names: the task's title (else the question's first clause), cut at a word's end. */
export function subjectNameOf(q: string, title?: string): string {
  const t = (title ?? "").trim();
  if (t) return cutAtWord(untrail(t), BACKSTORY_NAME_MAX);
  const clause = String(q ?? "")
    .trim()
    .split(/[，。！？；,.!?;]/)[0]!
    .trim();
  return cutAtWord(clause || String(q ?? "").trim(), BACKSTORY_NAME_MAX);
}

/**
 * A task's short title, as a timeline entry names who: the title's head before its first colon
 * (「细审 Mem #10545：关键设计…」 → 「细审 Mem #10545」), else the title cut at a word's end.
 */
export function taskShortName(title: string): string {
  const t = untrail(String(title ?? "").trim());
  const head = t.split(/：|: /)[0]!.trim();
  return cutAtWord(head || t, BACKSTORY_SHORT_MAX);
}
/** The longest a task's short title is said as an entry's who, in columns. */
export const BACKSTORY_SHORT_MAX = 24;

/** A title in a sentence may end where its clause ends; the ellipsis of a source-cut one goes. */
function untrail(s: string): string {
  return s.replace(/\s*(…|\.\.\.)$/, "").trim() || s.trim();
}

/**
 * The collapsed line shows only when it adds context: something happened since the origin, or the
 * origin is not the message right above the card. `prevSeq` is the conversation entry before the
 * card's own entry (0 when the card is first). A card right under its own fresh ask shows nothing:
 * the backstory stays quiet until it is needed.
 */
export function needsBackstory(b: Backstory | undefined, prevSeq?: number): boolean {
  if (!b || (b.origin.seq <= 0 && !b.origin.own)) return false;
  if (b.total > 0) return true;
  return prevSeq !== undefined && prevSeq !== b.origin.seq;
}

/** The zh/en words of the whole feature, designed together. */
export interface BackstoryWords {
  /** 你 11:30 说：{quote} — the collapsed line's quote, the person's own words, cut. */
  collapsedQuote: string;
  /** 之后 {n} 步 — its own quiet element with the chevron; 1: 之后 1 步. */
  stepsSince: string;
  stepsSinceOne: string;
  /** An entry's caption: who + when, each entry its own element (never dot-joined). */
  leadYou: string;
  /** The task by its short title (a report, its ask): 「细审 Mem #10545 17:15」. */
  leadTask: string;
  leadName: string;
  /** A task's earlier ask, under its caption: 想问你：{q} / Asks: {q}. */
  asked: string;
  /** 中间还有 {n} 步 — the folded middle of a long subject; a tap opens it in place. */
  middle: string;
  middleOne: string;
  /** 只看这事 — the timeline's foot: put the subject lens on. */
  lensOpen: string;
  /** 只看「{title}」 — the chip while the lens is on; ✕ and Esc leave it. */
  lensOnly: string;
}

const BACKSTORY_WORDS: Record<"zh" | "en", BackstoryWords> = {
  zh: {
    collapsedQuote: "你 {time} 说：{quote}",
    stepsSince: "之后 {n} 步",
    stepsSinceOne: "之后 1 步",
    leadYou: "你 {time}",
    leadTask: "{task} {time}",
    leadName: "{name} {time}",
    asked: "想问你：{q}",
    middle: "中间还有 {n} 步",
    middleOne: "中间还有 1 步",
    lensOpen: "只看这事",
    lensOnly: "只看「{t}」",
  },
  en: {
    collapsedQuote: "You said at {time}: “{quote}”",
    stepsSince: "{n} steps since",
    stepsSinceOne: "1 step since",
    leadYou: "You, {time}",
    leadTask: "{task}, {time}",
    leadName: "{name}, {time}",
    asked: "Asks: {q}",
    middle: "{n} more in between",
    middleOne: "1 more in between",
    lensOpen: "Only this subject",
    lensOnly: "Only “{t}”",
  },
};

export function backstoryWords(tag: LangTag | undefined): BackstoryWords {
  return words(BACKSTORY_WORDS, tag);
}

/** A step's quote for the timeline, cut to one line. */
export function stepText(text: string, max = BACKSTORY_QUOTE_MAX + 30): string {
  return cutAtWord(String(text ?? "").replace(/\s+/g, " ").trim(), max);
}