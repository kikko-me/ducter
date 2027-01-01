// Reports -> attention + decisions (D10). Reversible defaults auto-resolve; resolutions are
// forwarded to the task through the onDecision hook (main.ts wires it to runner.send).
import { plainWords } from "@ducter/protocol/src/marked-note.ts";
import type { AlwaysAsk, Attention, Bodies, EvidenceRef, LogEvent, Question, StandingAction, StandingView } from "@ducter/protocol";
import { STEP_WORDS } from "@ducter/protocol/src/standing.ts";
import { hideMemSecrets } from "@ducter/protocol/src/mem-plugins.ts";
import { checkValues, formAnswer, type FormValues } from "@ducter/protocol/src/form.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import type { CoreRegistry } from "./registry.ts";
import { keyReadyText, keyRefusedText } from "./saved/key-words.ts";
import { destructiveChoice } from "@ducter/protocol/src/destructive.ts";
import { laterable, laterRefusal } from "@ducter/protocol/src/later.ts";
import { askOpen, settlesByDefault as settlesAlone } from "@ducter/protocol/src/open-asks.ts";
import { conversationOf, createReadPositions } from "./read-positions.ts";
import { createReads, goAsk, silenceMay } from "./silent-go.ts";
import { defaultText, standInDefaultText } from "@ducter/protocol/src/by-default.ts";
import { detect, words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { alwaysForward, plainWrite } from "./always.ts";
import { moreHold } from "@ducter/protocol/src/write-told.ts";
import { codeExpired, deviceNewCodeText, deviceSaidInText, deviceSignedInText } from "@ducter/protocol/src/device-signin.ts";
import { computeBackstory } from "./backstory.ts";
import { GO_WORDS, HOLD_WORDS } from "./go-words.ts";
import { createGoStands, goOver, onCard, sameTarget, targetOf, type Target } from "./go-stands.ts";
import { createGoLasts } from "./go-lasts.ts";
import { GATED_STEPS, type GatedStep } from "@ducter/protocol/src/untrusted.ts";

/** The Go of a task's question that names none, in the task's language (the card reads "好，继续", never "好，Continue"). */
const GO_PLAIN = { en: "Continue", zh: "继续", "zh-Hant": "繼續", ja: "続ける", ko: "계속" } as const;
/** D1077: a form's button when the task named none. */
const FORM_SEND = { en: "Send", zh: "提交", "zh-Hant": "提交", ja: "送信", ko: "보내기" } as const;
/** D780: a marked task's pr_open Go opens a draft PR, so its card says that (glossary: 开草稿 PR / Open draft PR), never the task's own "Ready". */
const GO_DRAFT_PR = { en: "Open draft PR", zh: "开草稿 PR", "zh-Hant": "開草稿 PR" } as const;
/** D1277: where a push goes, as Ducter read it. */
const GOES_TO = { en: "Goes to {to}, branch {b}.", zh: "推到 {to}，分支 {b}。", "zh-Hant": "推到 {to}，分支 {b}。" } as const;
/** D1277: it may become the repository's own branch. */
const GOES_FIRST = {
  empty: { en: "{to} is empty: this branch becomes its first one.", zh: "{to} 还是空的：这个分支会成为它的第一个分支。", "zh-Hant": "{to} 還是空的：這個分支會成為它的第一個分支。" },
  unsure: { en: "Ducter can't tell which branch of {to} is its main one: this one could become it.", zh: "Ducter 看不出 {to} 的主分支是哪个：推上去的这个分支可能会成为主分支。", "zh-Hant": "Ducter 看不出 {to} 的主分支是哪個：推上去的這個分支可能會成為主分支。" },
} as const;
/** D1004: what a push's Go covers when the task asked it to cover later pushes, in Ducter's words (code's, not the task's). */
const LATER_PUSHES = {
  en: "This Go also covers this task's later plain pushes to {b}. Everything else still asks, one at a time: opening a PR, a comment (commands such as /lgtm or /approve too), a merge.",
  zh: "这次 Go 也包括这个任务之后往 {b} 的普通推送。别的照样一件一件问：开 PR、评论（包括 /lgtm、/approve 这类命令）、合并。",
  "zh-Hant": "這次 Go 也包括這個任務之後往 {b} 的普通推送。別的照樣一件一件問：開 PR、留言（包括 /lgtm、/approve 這類指令）、合併。",
} as const;

/** The PR and issue numbers a card's words name (#123, …/pull/123). */
export const prNumbersIn = (words: string): string[] => [...new Set([...words.matchAll(/(?:#|\/pull\/)(\d+)/g)].map((m) => m[1]!))];

/**
 * D1118: the PRs a Go on "mark it ready" covers: those of the task's own the card named; with only
 * one of its own, that one. None named among several: none, and the task asks again by number.
 */
export function readyOnGo(owned: string[], words: string): string[] {
  const named = prNumbersIn(words);
  const hit = owned.filter((pr) => named.includes(pr.split("#").at(-1)!));
  return hit.length ? hit : owned.length === 1 ? owned : [];
}

export type DecisionHook = (taskId: string, text: string, resolved: Bodies["decision_resolved"]) => void | Promise<void>;

const LOST_MS = 48 * 3600_000;

/**
 * D1292: where a question stands for the person. "asks": it is in front of them now; "offer": it may be taken,
 * and never needs them; "later": put off, back at its time; "aside": what it is about was put down (or taken off
 * Tasks), and it is back when that is; "over": answered, closed, or its default due.
 */
export type AskStands = "asks" | "offer" | "later" | "aside" | "over";

export interface Decisions {
  /** extra.delivered (D233): the task already has the answer; it is not forwarded. extra.msgSeq (D236): the reply message that answered it, when the answer was a reply in the conversation. */
  decide(decisionId: string, option: "go" | "hold" | "reply", text?: string, extra?: { delivered?: boolean; msgSeq?: number; copied?: true; /** D1021: a bring card whose files went. */ brought?: true; /** D601: Go with Always do this, and the permission it kept. */ always?: true; standing?: string; /** D943: through the CLI: never the person's own words for a standing go. */ relayed?: "cli"; /** D1018: the owner's word in their Auto run's thread. */ thread?: { said: string; messageId: string }; /** D1077: a form's values (option reply): Ducter writes the reply from them. */ form?: FormValues }): LogEvent<"decision_resolved">;
  get(decisionId: string): Bodies["decision"] | undefined;
  /** No answer yet. Whether it asks the person now is `stands`, never this. */
  isPending(decisionId: string): boolean;
  /** D1292: the one place that says whether a question asks the person now: every count, list, notice and note reads it. */
  stands(decisionId: string): AskStands;
  /** D1292: what is put down, or off Tasks, may have changed: a question whose task is back is back with it. */
  asideMoved(): void;
  /** D443: a task's questions still open (oldest first), for a reply to its line under a message. */
  pendingOf(taskId: string): string[];
  /**
   * D382: 晚点再问我 / Ask me later: put an open question off to `until` (ms), or bring it back
   * now (null, 现在就定 / Decide now). Throws in the person's terms when it can't.
   */
  later(decisionId: string, until: number | null): void;
  /** D382: when an open question comes back (ms), while it is put off. */
  laterUntil(decisionId: string): number | undefined;
  setHook(fn: DecisionHook): void;
  /**
   * The user (or the partner) answered the task directly with a message: resolve its open
   * decisions as "reply" without forwarding (the message itself is the answer). Without this a
   * later Go re-woke a task that had already finished (working -> done flap). D585: the person's
   * own words (by "user") came in the task itself: resolved `inTask`, so they wake nobody (the
   * partner answered "都有哪些 space?" in the conversation while the task answered it too, hel 11-22).
   */
  answeredByMessage(taskId: string, text: string, by: "user" | "partner"): void;
  /**
   * D499: Go for the person, under what they said (a kept 不用问我的 covering this step): only a
   * task's plain question (plainAsk), open; forwarded to the task as their go, with the words.
   */
  goOnTheirWord(decisionId: string, w: { said: string; action: StandingAction; standing: string }): LogEvent<"decision_resolved">;
  /**
   * Answers resolved before a restart that never reached their task (the process died between
   * decision_resolved and the forward, or #363: the forward was logged and didn't get through).
   * Returned once; core hands them over when the runner is wired. logged: the seq of its input
   * already in the task's steps (re-sent without logging it again).
   */
  takeUnforwarded(): { taskId: string; text: string; decisionId: string; from: "user" | "ducter"; logged?: number }[];
  /** D481: every question open now (On hand's openAsks: the one source of truth for "open"). */
  openIds(): string[];
  /** D1292: those of openIds that are set aside with their task: a client counts and shows none of them. */
  asideIds(): string[];
  /** D1254: whether silence may answer this card with these words (the stand-in's own default): silent-go.ts's one answer. */
  silenceMay(decisionId: string, answer?: string): boolean;
  /** D1222: they said "ask me first": cards whose Go would go by itself lose that, and wait. */
  holdDefaults(): void;
  /** D481: the Log seqs that make a question what it is: its decision event, then its later/back/seen and its resolution. */
  seqsOf(decisionId: string): number[];
  /** D481: the resolution of a question, once it has one. */
  resolution(decisionId: string): Bodies["decision_resolved"] | undefined;
  /**
   * D481: closed by what happened, not by an answer (its task finished or was replaced, a loop card
   * whose moment passed): by "ended", never forwarded, no attention flip. False when it wasn't open.
   */
  close(decisionId: string): boolean;
  stop(): void;
}

export const DEFAULT_DELAY_MS = 30 * 60 * 1000;

/**
 * D284: who an answer's forward is from: a reply is the person's own words ("user"); a Go (and
 * a key given or refused) is Ducter relaying their press in its own words ("ducter"), which the
 * task's page draws as a quiet chip, never as the person's bubble.
 */
export function forwardFrom(r: Bodies["decision_resolved"]): "user" | "ducter" {
  // D967: the stand-in's answer is Ducter's word to the task, never the person's own.
  return r.option === "reply" && r.by !== "standin" ? "user" : "ducter";
}

/**
 * #363: the input logged at `seq` didn't reach its task: the runner's last word on it is a
 * failure (`undelivered: seq`; before #363, a bare "delivery failed" line of the runner's after it
 * and before the next input), with no `carried` line naming it since.
 */
export function undelivered(evs: LogEvent[], seq: number): boolean {
  let failed = false;
  let legacy = true; // a bare line counts only until the next input
  for (const x of evs) {
    if (x.seq <= seq) continue;
    const b = x.body as Bodies["task_event"];
    const raw = (b.raw ?? {}) as { undelivered?: number; notArrived?: number[]; carried?: number[] };
    if (b.role === "user") legacy = false;
    if (Array.isArray(raw.carried) && raw.carried.includes(seq)) failed = false;
    else if (raw.undelivered === seq || raw.notArrived?.includes(seq)) failed = true;
    else if (legacy && b.role === "system" && b.from === "runner" && raw.undelivered === undefined && /^delivery failed/.test(b.text ?? "")) failed = true;
  }
  return failed;
}


/**
 * D499: a task's plain question, the only kind Ducter may answer for the person: no card of its own
 * kind (a payment, a checkout, a key, a sign-in, a fill, a phone or computer tap, a lent phone, where it
 * runs, a message to another agent, a call), nothing another AI still flagged in what it sends, and a
 * Go that deletes nothing (D340). The floor (D61 GQ5) is these kinds; none of them ever goes for them.
 */
export function plainAsk(d: Bodies["decision"]): boolean {
  return !!d.taskId && plainShape(d);
}

/**
 * D1007: a plain question by its shape alone, whoever asks it: nothing to pay, sign in to, fill,
 * send, start or hand over; no device step; no outward step a marked task asked for; no destructive choice.
 */
export function plainShape(d: Bodies["decision"]): boolean {
  if (d.pay || d.checkout || d.key || d.copyKey || d.bring || d.signIn || d.deviceSignIn || d.signInWhere || d.fill || d.phone || d.computer || d.handset || d.where || d.relay || d.call || d.anywhere || d.stalled) return false;
  if (d.routineId || d.forApp || d.loop || d.memPlugin || d.src || d.saying || d.findId || d.cal || d.write || d.closing || d.offer || d.draft || d.asker || d.trust || d.sender) return false;
  // D780: a task that started from untrusted content asking for an outward step: the floor.
  if (d.untrusted) return false;
  if (d.look?.left.length) return false;
  // D1221: what an Auto is told or may do is the person's own Go, always: nothing answers it, withholds it or lets it go for them.
  if (d.keep?.ask === "words" || d.keep?.ask === "set" || d.keep?.ask === "cap" || d.finish || d.deploys) return false;
  return !destructiveChoice(d.question, d.goLabel);
}

/** D780: what a marked task hears on the person's Go to a step Ducter takes for it (model-visible). */
export function untrustedGoText(goLabel: string, step: GatedStep): string {
  const what = step === "pr_open" ? "pushing your branch and opening its PR as a draft (ask with step pr_ready when it should be marked ready)" : step === "pr_ready" ? "marking your PR ready for review" : "pushing your branch";
  return `Go: ${goLabel}. The user said go. Ducter is ${what} now: this task started from content that isn't the user's own words, so it doesn't push by itself. Don't push, open or ready a PR yourself; the next message says what came of it.`;
}

/**
 * D939 (H): what a task that is an Auto's run hears after an answer the owner gave on its card in
 * Ducter (model-visible). A card's words are one question's; who may approve what is the Auto's
 * file and its policy (hel 2026-12-09: a Go worded "continue verification" held GA after the
 * policy's second approver said ok in the thread).
 */
export const AUTO_ANSWER_SCOPE =
  "This answers only that one question. It never changes who may approve what: the Auto's file and its policy decide that, and an approver's ok in the thread still counts as the policy says. Only the user's own words that say so narrow it.";

/** D939 (H): an answer relayed into an Auto's run carries the scope line after it. */
export function scopedForAuto(text: string): string {
  return text ? `${text}\n\n${AUTO_ANSWER_SCOPE}` : text;
}

/** D965: what a task hears of an answer the stand-in gave (model-visible). */
export function standInForward(answer: string, quote: string): string {
  if (!quote.trim()) return standInDefaultText(answer); // D1254: a default of its own rests on no words of theirs
  return `Ducter answered this for the user from what they already said ("${quote.slice(0, 300)}"): ${answer}\nIt answers only this question and is no permission of theirs for anything further. It is labeled as answered for them where it shows, and they can take it back; if they do, you'll be told. Go on with it.`;
}

/** D1235: what a task does with a page the person hands back (model-visible). */
const SIGN_IN_CHECK =
  "If it shows them signed in, call browser_sign_in_result {account_shown} with the words on the page that show it, and carry on. If the site turned this browser away, or its check still stands, call browser_sign_in_result {turned_away} with what it says: Ducter takes it from there. Never look for another way round it.";

/** What a home before D1254 said of a default: what it already told a task is not said again. */
const toldBefore = (d: Bodies["decision"], r: Bodies["decision_resolved"]): string[] =>
  r.by === "default" && r.option === "go"
    ? [answerText(d, r)]
    : r.by === "standin" && r.text && !r.standin?.quote
      ? [`Ducter answered this for the user from what they already said (""): ${r.text}\nIt is labeled as answered for them where it shows, and they can take it back; if they do, you'll be told. Go on with it.`]
      : [];

/** What a task hears of an answer. D1254: a default is said as one, whatever kind of card it was; nobody said Go. */
export function forwardText(d: Bodies["decision"], r: Bodies["decision_resolved"]): string {
  const text = answerText(d, r);
  return text && r.option === "go" && r.by === "default" ? defaultText(d.goLabel) : text;
}
function answerText(d: Bodies["decision"], r: Bodies["decision_resolved"]): string {
  // D780: Ducter takes the step itself on this Go (takeStep); the task hears that now, and what came of it next.
  if (r.option === "go" && d.untrusted?.step) return untrustedGoText(d.goLabel, d.untrusted.step);
  // D601: Go with Always do this: the task goes, and hears that this kind goes without asking from now on.
  // D1301: except a write, which Ducter makes itself: connection-ask.ts tells the task what came of it.
  if (r.option === "go" && r.always && d.always && !d.write) return alwaysForward(d.goLabel, d.always);
  // D499: answered for the person by their own word: the task goes, and learns not to ask about it again.
  if (r.option === "go" && r.by === "said" && r.action)
    return `Go: ${d.goLabel}. Ducter answered this for the user: they already allowed ${STEP_WORDS[r.action]} ("${(r.said ?? "").slice(0, 200)}"). From now on in this task, do that without asking and say it in your report; anything else that reaches other people still asks.`;
  // D965: answered for the person by the stand-in, from their own earlier words.
  if (r.by === "standin" && r.text) return standInForward(r.text, r.standin?.quote ?? "");
  // D151: the user signed in themselves in the live view; the task checks the page again.
  // D157: where it runs is the runner's to change (it re-places the task); the task hears nothing.
  if (d.where) return "";
  // D505 (rev.): where a sign-in happens: Go moves the task (its first turn there says why), Hold puts the
  // sign-in card up where it is; either way the next thing the task hears comes from that.
  if (d.signInWhere) return "";
  // D1164: its Go is Ducter's to carry out (stalls.ts).
  if (d.stalled && r.option !== "reply") return "";
  // D448: a task's message to another agent: the partner tells the task what came of it.
  if (d.relay) return "";
  // D233: the task got the answer in the call it was waiting in; nothing to send again.
  if (r.delivered) return "";
  // D599: a one-time-code sign-in: signed in (Ducter's check saw it), the person's word that they
  // approved it, or a new code asked for once it ran out; 先不用 is a wait, as any Hold.
  if (d.deviceSignIn) {
    if (r.signedIn) return deviceSignedInText(d.deviceSignIn.service);
    if (r.option === "go") return codeExpired(d.deviceSignIn, Date.now()) ? deviceNewCodeText(d.deviceSignIn.service) : deviceSaidInText(d.deviceSignIn.service);
    if (r.option === "hold") return "";
  }
  // D238: the phone answers that one itself (handset/index.ts tells the task once it is on, or why not).
  if (d.handset) return "";
  // D539: copied to its computer (its ask_for_key now gives it at once), or not.
  if (d.copyKey) return r.option === "go" ? `The person copied ${d.copyKey.env} (${d.copyKey.name}) to this computer for you. Call ask_for_key for ${d.copyKey.env} again now: it comes at once. Carry on with the work that needed it.` : r.option === "hold" ? `The person chose not to copy ${d.copyKey.env} here. Don't ask for it again in this task; carry on with what you can do without it, and say in your report what is left undone and why.` : "";
  // D1021: brought (the files came as a message with their paths), or not.
  if (d.bring) return r.option === "go" ? "" : r.option === "hold" ? "The person chose not to bring those files here. Don't ask for them again in this task; carry on with what you can do without them, and say in your report what is left undone and why." : "";
  // D1134: Ducter ran it (connection-ask.ts tells the task what came of it), or it stays here.
  if (d.write && d.taskId)
    return r.option === "go" ? "" : r.option === "hold" ? "The user chose not to send that (Hold). Nothing went out. Don't ask for it again and don't send it another way; carry on with what is left, and say in your report that it wasn't sent." : `${r.text ?? ""}\n(Their reply to your card. Nothing was sent; to send it, changed or not, call connection_ask again.)`;
  // D233: a key given (it is in the task's key file now) or refused; both resume the task.
  if (d.key) return r.option === "go" ? keyReadyText(d.key, true) : r.option === "hold" ? keyRefusedText(d.key) : "";
  // D436: the errand's stop. 付好了 is the person's word that they paid, not something the task saw.
  if (r.option === "go" && d.checkout)
    return `The user says they paid on ${d.checkout.site} themselves, in a live view of your tab (you saw nothing of it; you never press pay). browser_read the page now: if it shows the order went through, report done with what the site confirmed (the order number, what, when, the total) and attach the page as evidence. If it shows it wasn't paid (still the checkout, an error), say so in one line and report needs_input; never press pay yourself.`;
  if (r.option === "hold" && d.checkout)
    return `The user isn't buying now (先不买 / Not now). Leave the cart and the page as they are, press nothing, and report done in one line: it stopped at the checkout on ${d.checkout.site} and the cart is kept.`;
  if (r.option === "go" && d.signIn?.step)
    return `The user says they did the step on ${d.signIn.site} themselves (${d.signIn.step.slice(0, 120)}); you saw nothing of it. browser_read the page to check. ${SIGN_IN_CHECK}`;
  if (r.option === "go" && d.signIn)
    return `The user says they're signed in to ${d.signIn.site} in Ducter's browser (they did it themselves; you saw nothing of it). That is their word: browser_read the page to check. ${SIGN_IN_CHECK}`;
  // D1156: 再用 1Password 试一次 / Try 1Password again, or their own words on that card.
  if (r.option === "reply" && d.signIn?.onePassword)
    return `${r.text ?? ""}\n(Their reply to the sign-in card for ${d.signIn.site}. If they want 1Password tried again, call saved_list, then browser_fill with that site's handle; otherwise do what they say.)`;
  // D191: a payment Go, or the OK for a saved thing's first use on a site.
  if (r.option === "go" && d.pay?.app)
    return `The user said Go: pay ${d.pay.currency} ${d.pay.amount} in the app ${JSON.stringify(d.pay.app.name)} (${d.pay.app.id}) with ${d.pay.card}. Within 15 minutes: phone_look, fill the card with phone_fill (use "${d.pay.handle}": number, exp, cvc, name as the form asks), tap the button that places the order once (this Go covers it), then report what the app confirmed (its order number).`;
  if (r.option === "go" && d.pay)
    return `The user said Go: pay ${d.pay.currency} ${d.pay.amount} at ${d.pay.site} with ${d.pay.card}${d.pay.frame ? `, in the form from ${d.pay.frame}` : ""}. Within 15 minutes, fill the card with browser_fill (use "${d.pay.handle}": number, exp, cvc, name as the form asks), place the order once, then report what the site confirmed (its order number).`;
  // D228: Go on creating the tunnel in the person's Cloudflare account (the setup task asked it).
  if (r.option === "go" && d.anywhere) return `The user said Go: create the tunnel in their Cloudflare account and point ${d.anywhere.hostname} at this computer. Run the create step again now with --hostname ${d.anywhere.hostname}, then the run step.`;
  // By its handle, never its label: a user name from a shared vault is someone else's words (D1156).
  if (r.option === "go" && d.fill?.app) return `The user said OK to use ${d.fill.handle} in the app ${JSON.stringify(d.fill.app.name)} (${d.fill.app.id}). phone_look, then call phone_fill again now.`;
  if (r.option === "go" && d.fill) return `The user said OK to use ${d.fill.handle} on ${d.fill.site}${d.fill.page ? ` (its form on ${d.fill.page})` : ""}. Call browser_fill again now.`;
  // D253: the person's own step on a phone: their Done is what they said, not what the task saw.
  if (r.option === "go" && d.phone?.kind === "user")
    return `The user says they're done on the phone (${d.question.slice(0, 160)}). That is their word, not something you saw: phone_look first and check it really happened (the right app and screen; for a recording, that it is running or saved) before you go on. If it didn't, say what you see in one line and ask again.`;
  if (r.option === "go") return `User says Go: ${d.goLabel}.`;
  // Hold is not forwarded: the task already ended its turn waiting, and a "pause" turn would
  // only flip it back to working and earn a nudge. The card shows Waiting (Hold).
  if (r.option === "hold") return "";
  return r.text ?? "";
}

const newId = () => "d_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);

/** done? -> done by the mechanical check alone: a ref Ducter verified, and none it found missing. */
export function evidenceHolds(evidence: EvidenceRef[]): boolean {
  return evidence.some((e) => e.check === "verified") && !evidence.some((e) => e.check === "missing");
}

/** The partner may confirm a done claim in its result: nothing Ducter checked came back missing. */
export function evidenceConfirmable(evidence: EvidenceRef[]): boolean {
  return !evidence.some((e) => e.check === "missing");
}

export function createDecisions(opts: {
  log: LogStore;
  tasks: CoreRegistry;
  clock?: Clock;
  defaultDelayMs?: number;
  /** The user's setting (D71), read when a decision is asked; defaultDelayMs (env, tests) wins. */
  delayMs?: () => number;
  /** D1222: they said to ask first, about this task or everything: no Go goes by itself, and no earlier one is used again. */
  asksFirst?: (taskId?: string) => boolean;
  onDecision?: DecisionHook;
  /** A task whose done reports don't finish it (a keep-going loop that is still on, D113). */
  holds?: (taskId: string) => boolean;
  /** D279: a task resting on a wait of its own: a progress report leaves it on Waiting. */
  rests?: (taskId: string) => boolean;
  /** D427: a task in rounds: a round's done or failed report ends the round, never the task. */
  keeps?: (taskId: string) => boolean;
  /** D970: the reason of the task's own armed wait for something outside (a check,
   *  an event, a judge; never a timer, a limit or Ducter's own watch), if it rests on one. */
  awaits?: (taskId: string) => string | undefined;
  /** D1117: a task that does the rounds of an Auto with a goal: a done round is not the task's end. */
  rounds?: (taskId: string) => boolean;
  /**
   * D601: what a task's card carries for Always do this (always.ts dress): its second choice, or
   * the standing permission that covers its step already (then Ducter says Go for them, D499).
   */
  dress?: (d: Bodies["decision"], step?: StandingAction) => { always?: AlwaysAsk; covered?: StandingView };
  /**
   * D780: a task that started from untrusted content: whether it is marked (the registry's
   * card), and the step Ducter takes on the person's own Go (push its branch, or push and open its
   * PR), answering with what the task hears of it.
   */
  takeStep?: (taskId: string, step: GatedStep, target: Target, words: string, /** D1277: whether their Go still stands: asked before each try. */ still: () => boolean) => Promise<{ ok: boolean; text: string; ref?: string; /** The Go doesn't cover it, or no longer: nothing more goes on it. */ over?: true }>;
  /** D939 (H): a task that is an Auto's run (a bound channel's item): its relayed answers carry AUTO_ANSWER_SCOPE. */
  autoRun?: (taskId: string) => boolean;
  /** D1292: the person took this finished task off Tasks (移走 / Remove). */
  away?: (taskId: string) => boolean;
}): Decisions {
  const { log, tasks } = opts;
  /** What a task hears of an answer: forwardText, and for an Auto's run the scope line (D939 H). */
  const relayText = (d: Bodies["decision"], r: Bodies["decision_resolved"]) => {
    const text = forwardText(d, r);
    return d.taskId && opts.autoRun?.(d.taskId) ? scopedForAuto(text) : text;
  };
  const clock = opts.clock ?? realClock;
  const delay = () => opts.defaultDelayMs ?? opts.delayMs?.() ?? DEFAULT_DELAY_MS;
  let hook: DecisionHook | undefined = opts.onDecision;
  const all = new Map<string, Bodies["decision"]>();
  const resolved = new Set<string>();
  const silent = new Set<string>(); // resolutions that must not be forwarded
  const timers = new Map<string, unknown>();
  // D382: questions put off (until, ms), their wake timers, a countdown restarted on return, and
  // when each was asked (for the countdown's length).
  const laterAt = new Map<string, number>();
  const wakes = new Map<string, unknown>();
  const restarted = new Map<string, string>();
  const askedTs = new Map<string, number>();
  /** D608: whose conversation a decision is in, so one partner's picks never settle another's. */
  const personaOf = new Map<string, string>();
  // D382: back at its time and not yet seen: the seq of its return. Its countdown waits for the
  // first read past that seq (the conversation seen on any client), then runs its first length.
  // #407: a read of the conversation the question is in; another partner's read never counts.
  const unseen = new Map<string, number>();
  const reads = createReadPositions();
  const convOf = new Map<string, string>(); // decisionId -> the conversation it was asked in
  // D481: each question's own events (its decision, later/back/seen, its resolution) by seq, and its resolution.
  const seqs = new Map<string, number[]>();
  const answers = new Map<string, Bodies["decision_resolved"]>();
  const answeredAt = new Map<string, number>(); // D1277: where in the Log each answer is
  const note = (id: string, seq: number) => {
    const l = seqs.get(id);
    if (!l) return void seqs.set(id, [seq]);
    if (!l.includes(seq)) l.push(seq);
  };

  const setAttention = (taskId: string, attention: Attention, reason?: string) => {
    const c = tasks.get(taskId);
    if (!c || (c.attention === attention && (reason === undefined || c.reason === reason))) return;
    tasks.setState(taskId, attention, c.residency, reason);
  };
  // Report reactions run after the current dispatch, so they reconcile with whatever the
  // report_to_main handler (runner) set right after appending, instead of racing it.
  const later = (fn: () => void) =>
    queueMicrotask(() => {
      try {
        fn();
      } catch (err) {
        console.error("[decisions] report reaction failed:", err);
      }
    });

  // A dropped task's open question stays open (Undo brings it back as it was), but nothing acts
  // on it meanwhile: soak, answering it flipped the dropped task to "working" and the restart
  // after that ran it again.
  const dropped = (taskId: string | undefined) => !!taskId && tasks.get(taskId)?.attention === "dropped";
  /** D1292: set aside with its task: put down, or taken off Tasks. It asks nobody, and nothing of it runs, until that is back. */
  const aside = (taskId: string | undefined) => dropped(taskId) || (!!taskId && !!opts.away?.(taskId));

  /** D1222: a Go that would go by itself, while they said to ask first; or its countdown was taken off for that ("" kept). */
  const heldGo = (d: Bodies["decision"]) => d.defaultOption === "go" && ((restarted.get(d.decisionId) === "" && !stopRests.has(d.decisionId)) || !!opts.asksFirst?.(d.taskId));
  /** D1229: their Stop stands on its task: nothing is taken for an answer, and no countdown is shown, until they go on. */
  const underStop = (d: Bodies["decision"]) => !!d.taskId && !!tasks.stopOf(d.taskId);
  const stopRests = new Set<string>(); // countdowns a Stop took off, as the Log says
  /**
   * D1254: silence is this card's Go only when its ask was read and nothing in it goes out, and its words say
   * the same. By the read's own record, never by what the asker says of it; asked again whenever it would settle.
   */
  const asksRead = createReads();
  const mayGo = (d: Bodies["decision"]) => d.defaultOption !== "go" || silenceMay(d, asksRead.of(d.askRead));
  const settlesByDefault = (d: Bodies["decision"]) => settlesAlone(d) && mayGo(d) && !heldGo(d) && !underStop(d);
  /** A countdown rests as a Stop comes, and starts again, its whole length, as the Stop ends. */
  const restUnderStop = (taskId?: string) => {
    for (const d of [...all.values()]) {
      const id = d.decisionId;
      if (!d.taskId || (taskId && d.taskId !== taskId) || resolved.has(id) || laterAt.has(id) || unseen.has(id) || !settlesAlone(d)) continue;
      if (underStop(d) === stopRests.has(id)) continue;
      if (underStop(d)) {
        if (restarted.get(id) !== "") log.append({ stream: "channel", origin: "system", kind: "decision_seen", body: { decisionId: id, defaultAt: "", stopped: true } });
      } else {
        const defaultAt = restartAt(id);
        stopRests.delete(id);
        if (defaultAt) log.append({ stream: "channel", origin: "system", kind: "decision_seen", body: { decisionId: id, defaultAt } });
      }
    }
  };
  /**
   * D1292: put off and back at its time under an older home, which then left it off the open list, so nobody saw it.
   * One of the last two days asks again; an older one stays as quiet as it was, and no countdown of it ever starts.
   */
  const lost = new Set<string>();
  /** Its default's time has come: it is over for the person, though nothing may have settled it yet. */
  const due = (d: Bodies["decision"]) => {
    const id = d.decisionId;
    if (lost.has(id)) return true;
    if (laterAt.has(id) || unseen.has(id) || aside(d.taskId) || !settlesByDefault(d)) return false;
    const at = restarted.get(id); // counted again since it came back, or taken off
    return at !== "" && Date.parse(at ?? d.defaultAt!) <= clock.now();
  };
  /** The Log's word on a countdown: started again, taken off for good (D1222), or resting under a Stop. */
  const noteSeen = (b: Bodies["decision_seen"]) => {
    restarted.set(b.decisionId, b.defaultAt);
    b.stopped ? stopRests.add(b.decisionId) : stopRests.delete(b.decisionId);
  };
  /** "Ask me first" said, or a Go nobody read (D1254: an older home's card): the open card loses its countdown, for every client, and stays until answered. */
  const holdDefaults = () => {
    for (const d of all.values())
      if (!resolved.has(d.decisionId) && settlesAlone(d) && d.defaultOption === "go" && restarted.get(d.decisionId) !== "" && (opts.asksFirst?.(d.taskId) || !mayGo(d)))
        log.append({ stream: "channel", origin: "system", kind: "decision_seen", body: { decisionId: d.decisionId, defaultAt: "" } });
  };
  const schedule = (d0: Bodies["decision"]) => {
    const r = restarted.get(d0.decisionId);
    const d = r ? { ...d0, defaultAt: r } : d0;
    // D608: a Hold default applies itself at its time even when the card is not reversible
    // (the morning's picks are one); a Go default only on a reversible card (D340: nothing
    // irreversible goes on its own).
    if (!settlesByDefault(d)) return;
    if (laterAt.has(d.decisionId)) return; // D382: put off: its countdown waits until it is back
    if (unseen.has(d.decisionId)) return; // D382: back but not seen yet: no default on a card nobody saw
    const ms = Date.parse(d.defaultAt!) - clock.now();
    const fire = () => {
      timers.delete(d.decisionId);
      if (settlesByDefault(d) && !lost.has(d.decisionId)) settleDefault(d);
    };
    timers.set(d.decisionId, clock.setTimeout(fire, Math.max(0, ms)));
  };

  /**
   * D608: the default applies itself, marked as the default. A picks offer's note fades in
   * the same breath (D453): it has no find record on the engine's side to fade itself by, so its
   * Go would otherwise stay on screen after the home had settled it.
   */
  const settleDefault = (d: Bodies["decision"]): boolean => {
    if (resolved.has(d.decisionId)) return false;
    if (aside(d.taskId)) return false; // no default for what was put down; it waits until that is back
    if (!mayGo(d)) return false;
    log.append({
      stream: "channel",
      origin: "system",
      kind: "decision_resolved",
      body: { decisionId: d.decisionId, option: d.defaultOption, by: "default", ...(d.write ? { write: d.write } : {}) },
    });
    if (d.src?.kind === "picks" && d.findId)
      log.append({ stream: "channel", origin: "system", kind: "find_state", body: { findId: d.findId, kind: "todos", state: "passed" } });
    return true;
  };

  /** A task's language: what its brief was written for, else its question's own. */
  const langOf = (taskId: string, text: string): LangTag | undefined => {
    const open = log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0]?.body as Bodies["task_open"] | undefined;
    return open?.language ?? detect(text)?.lang;
  };
  const onReport = (r: Bodies["report"], reportSeq?: number) => {
    let blocking = r.questions.filter((q) => q.blocking && q.text.trim());
    if (r.state === "needs_input" && !blocking.length) blocking = r.questions.filter((q) => q.text.trim());
    if (r.state === "needs_input" || blocking.length) {
      const qs: Question[] = blocking.length ? blocking : [{ id: "q", text: r.summary, blocking: true, reversible: false }];
      const made: string[] = [];
      for (const q of qs) {
        // D973: a gated step the person already said Go to, asked again after it didn't go out.
        if (q.step && tasks.get(r.taskId)?.untrusted && (GATED_STEPS as readonly string[]).includes(q.step) && onEarlierGo(r.taskId, q.step, targetOf(q, tasks.get(r.taskId)?.place), `${q.text}\n${q.default ?? ""}`)) continue;
        // D1004: a later push to a branch whose earlier Go covered later pushes: taken on that Go, no card.
        if (q.step === "branch_push" && tasks.get(r.taskId)?.untrusted && onCoveredPush(r.taskId, targetOf(q, tasks.get(r.taskId)?.place))) continue;
        // D340: a task's question whose Go would delete or wipe something has no default: it waits.
        const named = !!q.default?.trim();
        // D984: a Go that would reach other people (its words, or the step the task named) has no
        // default either. The card waits for the person, however long they take, and keeps its buttons
        // (the action is still what the task said it was); their own standing permission is untouched
        // (D499 answers a plain card for them, never one with findings on it).
        // D1254: turned round: any other Go has one only when its ask was read and nothing goes out. What
        // the task says of it (reversible) is no proof.
        const hasDefault = named && !opts.asksFirst?.(r.taskId) && silenceMay(goAsk(q, r.look), asksRead.of(q.askRead));
        const body: Bodies["decision"] = {
          decisionId: q.write?.decisionId ?? newId(),
          taskId: r.taskId,
          question: q.text,
          // D640 (#254): what the task showed with this question stands on the card
          // itself, not under the partner's relay (a quiet turn has no other line to carry it).
          ...(r.media?.length ? { media: r.media } : {}),
          goLabel: named ? q.default!.trim() : words(GO_PLAIN, langOf(r.taskId, q.text)),
          defaultOption: hasDefault ? "go" : "hold",
          reversible: q.reversible,
          ...(q.askRead ? { askRead: q.askRead } : {}), // D1222
          ...(q.signIn ? { signIn: q.signIn } : {}),
          // D1077: a form is answered by its own Send, never by a default or a bare Go.
          ...(q.form ? { form: q.form, goLabel: q.form.submit ?? words(FORM_SEND, langOf(r.taskId, q.text)), defaultOption: "hold" as const } : {}),
          ...(q.pay ? { pay: q.pay, goLabel: "Pay", defaultOption: "hold" as const } : {}),
          // D436: the checkout stop: Go is the person's 付好了 / I've paid; no default, ever.
          ...(q.checkout ? { checkout: q.checkout, goLabel: "I've paid", defaultOption: "hold" as const, reversible: false } : {}),
          ...(q.fill ? { fill: q.fill } : {}),
          // D233: a key: no default ever; Go carries the value, Hold is 不给 / Don't give.
          ...(q.key ? { key: q.key, goLabel: "Save and continue", defaultOption: "hold" as const } : {}),
          // D539: copy a key from another of the person's computers: no default ever; only their own Go copies.
          ...(q.copyKey ? { copyKey: q.copyKey, goLabel: "Copy", holdLabel: "Not now", defaultOption: "hold" as const, reversible: false } : {}),
          // D1021: bring files from another of the person's computers: no default ever; only their own Go brings them.
          ...(q.bring ? { bring: q.bring, goLabel: q.bring.labels?.go ?? "Bring them", holdLabel: q.bring.labels?.hold ?? "Not now", defaultOption: "hold" as const, reversible: true, ...(tasks.get(r.taskId)?.untrusted ? {} : { always: { action: "bring_files" as const, where: [q.bring.from.name.trim().toLowerCase()] } }) } : {}),
          // D1134: a write in the person's connection: no default ever; only their own Go runs it, once.
          ...(q.write ? { write: { connection: q.write.connection, action: q.write.action, ...(q.write.goes ? { ask: q.write.ask ?? "", goes: q.write.goes } : {}), ...(q.write.more ? { more: q.write.more } : {}) }, direct: true as const, defaultOption: "hold" as const, reversible: false } : {}),
          ...(q.write?.more ? { holdLabel: moreHold(langOf(r.taskId, q.text)) } : {}), // D1301
          // D217: a commit on Ducter's phone has no default (Go taps it once); the user's turn on it is Done.
          ...(q.phone ? { phone: q.phone, ...(q.phone.kind === "go" ? { goLabel: "Go", defaultOption: "hold" as const } : { goLabel: "Done", defaultOption: "hold" as const }) } : {}),
          // D235: the same in the person's apps: Go does that one action; their own turn is Done.
          ...(q.computer ? { computer: q.computer, ...(q.computer.kind === "go" ? { goLabel: "Go", defaultOption: "hold" as const } : { goLabel: "Done", defaultOption: "hold" as const }) } : {}),
          ...(q.where ? { where: q.where } : {}),
          // D505 (rev.): the card's words are its code's (Go 换过去 / Move it there, Hold 我在这里登录 / I'll sign
          // in here); unanswered it waits, no countdown (reversible, a Hold default with no time).
          // D599: a one-time-code sign-in: no default, never on its own; Go is only the new code once it ran out.
          ...(q.deviceSignIn ? { deviceSignIn: q.deviceSignIn, goLabel: "Get a new code", defaultOption: "hold" as const, reversible: false } : {}),
          ...(q.signInWhere ? { signInWhere: { site: q.signInWhere.site, url: q.signInWhere.url, to: q.signInWhere.to, ...(q.signInWhere.way ? { way: q.signInWhere.way } : {}), ...(q.signInWhere.refused ? { refused: true as const } : {}), ...(q.signInWhere.via ? { via: q.signInWhere.via } : {}), ...(q.signInWhere.step ? { step: q.signInWhere.step } : {}), ...(q.signInWhere.gets ? { gets: q.signInWhere.gets } : {}) }, direct: true as const, goLabel: q.default?.trim() || "Move it there", defaultOption: "hold" as const, reversible: true, ...(q.signInWhere.hold ? { holdLabel: q.signInWhere.hold } : {}) } : {}),
          // D238: may it use the person's own phone now: no default ever (silence never lends a phone).
          ...(q.handset ? { handset: q.handset, goLabel: "Go", defaultOption: "hold" as const } : {}),
          // D437: what another AI found in what this Go sends: still open, said on the card plainly;
          // nothing open, recorded so the default knows it was read (D984; nothing is drawn for it).
          ...(r.look ? { look: { by: r.look.by, left: r.look.left } } : {}),
          // D587: a direct done's own ask: nobody relays it, its card says it.
          ...(r.direct && r.state === "done" ? { direct: true as const } : {}),
          // D946: an Auto's run: which gate or rule stopped it, on its card (Change this rule beside it).
          ...(r.stop ? { stop: r.stop } : {}),
        };
        // D780: a marked task's step card: the person's own Go only (no default, no standing go, no
        // Always do this, never by voice), and its why on the card. Ducter takes a gated step itself.
        const mark = q.step ? tasks.get(r.taskId)?.untrusted : undefined;
        if (mark && q.step) {
          const gated = (GATED_STEPS as readonly string[]).includes(q.step);
          // D939 (research/304 row 6): the task's own clone the step pushes from, when it named one.
          const target = gated && q.step !== "pr_ready" ? targetOf(q, tasks.get(r.taskId)?.place) : {};
          body.untrusted = { from: mark.from, ...(gated ? { step: q.step as GatedStep } : {}), ...target };
          body.defaultOption = "hold";
          if (q.step === "pr_open") body.goLabel = words(GO_DRAFT_PR, langOf(r.taskId, q.text));
          // D1004: the task asked that this Go cover its later pushes to the same branch: the card says
          // exactly that in Ducter's words, and the Go, the person's own, makes it so.
          // The branch that would really go, whatever the task called it; where to, as Ducter read it.
          const branch = target.at?.branch ?? target.branch;
          const lines = target.to && branch ? [words(GOES_TO, langOf(r.taskId, q.text)).replace("{to}", () => target.to!).replace("{b}", () => branch)] : [];
          if (lines.length && target.first) lines.push(words(GOES_FIRST[target.first], langOf(r.taskId, q.text)).replace("{to}", () => target.to!));
          // It may be the repository's own from then on, so nothing later goes on this Go.
          if (q.step === "branch_push" && q.laterPushes && branch && !target.first) {
            body.untrusted.laterPushes = branch;
            lines.push(words(LATER_PUSHES, langOf(r.taskId, q.text)).replace("{b}", () => branch));
          }
          if (lines.length) body.question = `${q.text}\n\n${lines.join("\n")}`;
        }
        const from = q.write ? tasks.get(r.taskId)?.untrusted?.from : undefined;
        if (from) body.untrusted = { from };
        // D1301: a write its tap may keep (write-goes.ts said so), never on a marked task's card.
        if (q.write?.always && !from && plainWrite({ ...body, always: q.write.always })) body.always = q.write.always;
        if (q.reversible && hasDefault && !q.write && !q.deviceSignIn && !q.form && !body.untrusted) body.defaultAt = new Date(clock.now() + delay()).toISOString();
        // D601: a step a tap may keep: its second choice; one the person already let go: Go for them.
        const dressed = opts.dress?.(body, q.step);
        if (dressed?.always) body.always = dressed.always;
        // 前因后果 / How we got here, from the Log at the moment it is asked: the person's own
        // words that started this subject, the task's reports since, their earlier answers, and
        // the partner's lines. Computed once; it travels with the card to every surface.
        const backstory = computeBackstory(log, r.taskId, undefined, reportSeq);
        if (backstory) body.backstory = backstory;
        log.append({ stream: "channel", origin: "system", kind: "decision", body });
        made.push(body.decisionId);
        // D1189: the person's own words already lent the phone for this: the yes is recorded, nobody is asked.
        const lent = q.handset?.kind === "use" ? q.handset.said : undefined;
        if (lent)
          later(() => {
            if (!resolved.has(body.decisionId) && !dropped(r.taskId)) log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: body.decisionId, option: "go", by: "said", said: lent.text } });
          });
        const covered = dressed?.covered;
        if (covered && q.step)
          later(() => {
            if (!resolved.has(body.decisionId)) api.goOnTheirWord(body.decisionId, { said: covered.text, action: q.step!, standing: covered.id });
          });
      }
      // D712: the card says needs-you only while the question is still open. If the person
      // answered before this reaction ran (a fast Go, a reply), the task is acting on that answer;
      // a stale 等你 must not move it back (the answer already left needs-you the moment it arrived).
      later(() => {
        if (!dropped(r.taskId) && made.some((id) => !resolved.has(id))) setAttention(r.taskId, "needs_you");
      });
      return;
    }
    later(() => {
      if (dropped(r.taskId)) return; // put down by the person: its last report brings it back to nobody
      switch (r.state) {
        case "blocked":
          return setAttention(r.taskId, "blocked", r.summary.slice(0, 120));
        case "failed":
          // D427: a failed round of a loop: the next round still comes (the keeper counts it).
          if (opts.keeps?.(r.taskId)) return setAttention(r.taskId, opts.rests?.(r.taskId) ? "blocked" : "working");
          return setAttention(r.taskId, "failed", r.summary.slice(0, 120));
        case "progress":
          // D279: a progress report written after it armed its own wait (a loop's "back at
          // 21:59") doesn't put it back on Working; the wake does.
          if (opts.rests?.(r.taskId) && tasks.get(r.taskId)?.attention === "blocked") return;
          // D1222: a question was kept from the person because an earlier one of its is still in front of them.
          if (r.spared && tasks.pendingDecisions(r.taskId).some((id) => all.has(id) && !resolved.has(id))) return setAttention(r.taskId, "needs_you");
          return setAttention(r.taskId, "working");
        case "done":
          // A try of a keep-going loop (D113): the loop decides when it is done, not the try.
          if (opts.holds?.(r.taskId)) return setAttention(r.taskId, "working");
          // D427: a round of a loop is done, not the loop (hel, round 185: its "done" ended the review loop).
          if (opts.keeps?.(r.taskId)) return setAttention(r.taskId, opts.rests?.(r.taskId) ? "blocked" : "working");
          // D970: a task that still rests on its own wait for something outside (its PR
          // to merge) did a step, not the task: it stays 等结果 on that wait, which ends it when it holds.
          {
            const on = opts.awaits?.(r.taskId);
            if (on) return setAttention(r.taskId, "blocked", on.slice(0, 120));
          }
          // D1117: a round done with an earlier question still open: the question is the person's to
          // answer yet, so the card waits for them; done would close it unanswered (D481).
          if (opts.rounds?.(r.taskId) && tasks.pendingDecisions(r.taskId).some((id) => all.has(id) && !resolved.has(id))) return setAttention(r.taskId, "needs_you");
          // C checks evidence mechanically (the runner set each ref's `check` before the report
          // was logged): a ref verified and none missing -> done. Otherwise it stays "Done ·
          // checking" until the partner confirms it in its result (evidenceConfirmable).
          return setAttention(r.taskId, evidenceHolds(r.evidence) ? "done" : "done_claimed");
      }
    });
  };

  const onResolved = (r: Bodies["decision_resolved"]) => {
    resolved.add(r.decisionId);
    const t = timers.get(r.decisionId);
    if (t !== undefined) clock.clearTimeout(t), timers.delete(r.decisionId);
    clearWake(r.decisionId);
    laterAt.delete(r.decisionId);
    unseen.delete(r.decisionId);
    const d = all.get(r.decisionId);
    if (!d) return;
    // D481: closed by what happened (its task ended): nothing to forward, no card to move.
    // D599: a one-time-code sign-in that went through is closed by what happened too, and its task goes on.
    if (r.by === "ended" && !r.signedIn) return void silent.delete(r.decisionId);
    // A partner-level decision (the partner's own ask, no task): resolving it only wakes the
    // partner (decision_resolved is a trigger); nothing to forward, no card to move.
    if (!d.taskId) return;
    const taskId = d.taskId;
    if (dropped(taskId)) return; // resolved (e.g. by a direct message) while dropped: no turn, no flip
    // D448: a task's message to another agent: the partner carries it out, tells the task, and says
    // where the task stands (waiting for the answer, or at work again); nothing to flip or forward here.
    if (d.relay) return;
    const left = tasks.pendingDecisions(taskId).filter((id) => id !== r.decisionId && !resolved.has(id));
    if (left.length && left.every((id) => laterAt.has(id))) setAttention(taskId, "blocked"); // D382: only put-off ones left
    // D585: closed by the person's words in the task: the runner sets it working as their turn starts
    // (and back to where it stood if that turn owes nothing), so the card is not moved here.
    else if (!left.length && !r.inTask) {
      // D233: 不给 / Don't give on a key is an answer the task carries on with, not a wait.
      if (r.option === "hold" && !d.key && !d.copyKey && !d.bring && !d.write && !d.checkout) setAttention(taskId, "blocked"); // no reason text: the card shows Waiting (D436: 先不买 is an answer it finishes on)
      else setAttention(taskId, "working");
    }
    const text = silent.delete(r.decisionId) ? "" : relayText(d, r);
    if (hook && text) {
      Promise.resolve()
        .then(() => hook!(taskId, text, r))
        .catch((err) => console.error(`[decisions] forwarding ${r.decisionId} to ${taskId} failed:`, err));
    }
    // D780: the person's own Go on a marked task's push: Ducter pushes (and opens the PR), then tells the task.
    const step = d.untrusted?.step;
    if (step && r.option === "go" && r.by === "user") {
      take(taskId, step, onCard(d), r, false);
    }
  };

  /** D1277: a Go stands for the one target it was said to, until they do anything to the task (go-stands.ts). */
  const book = { log, tasks, cards: all, answers, answeredAt };
  const standsYet = createGoStands(book);
  const stands = (taskId: string, r: Bodies["decision_resolved"]): boolean => !opts.asksFirst?.(taskId) && standsYet(r);
  /** D1272: which Go covers what, read from the Log when a task asks: the same before and after a restart. */
  const lasts = createGoLasts(book, standsYet);
  /** D1004: a later plain push to the target a Go covers. */
  const onCoveredPush = (taskId: string, target: Target): boolean => {
    const c = opts.asksFirst?.(taskId) ? undefined : lasts.covering(taskId, target);
    if (!c) return false;
    if (hook) void Promise.resolve(hook(taskId, `This push goes on the user's earlier Go, which covers this task's later plain pushes to ${c.branch}. Ducter is pushing your branch now; don't push yourself. The next message says what came of it.`, c.r)).catch(() => {});
    take(taskId, "branch_push", target, c.r, false);
    return true;
  };

  /**
   * D973: a gated step the person said Go to that didn't go out, per task. Their Go
   * stands for that step and target (the task's own branch, or the clone it named): the task asking
   * again is taken on it, once, with no new card. After a restart, as the Log has it (D1272).
   */
  const owed = new Map<string, { step: GatedStep; target: Target; ts: number; r: Bodies["decision_resolved"]; retaken: boolean }>();
  const OWED_MS = 24 * 3600_000;
  /** Tasks a step was taken for since this start: `owed` knows them; the Log is asked only about those before. */
  const taken = new Set<string>();
  const startedAt = log.head();
  const owedBefore = (taskId: string, step: GatedStep): ReturnType<typeof owed.get> => {
    const x = taken.has(taskId) ? undefined : lasts.notOut(taskId, step, startedAt, new Date(clock.now() - OWED_MS).toISOString());
    return x && { ...x, step, ts: clock.now() };
  };
  /** What the card the person tapped said: a pr_ready Go covers the PRs it names, never another (D1118). */
  const cardWords = (r: Bodies["decision_resolved"]) => ((d) => (d ? `${d.question}\n${d.goLabel}` : ""))(all.get(r.decisionId));
  const take = (taskId: string, step: GatedStep, target: Target, r: Bodies["decision_resolved"], retake: boolean) => {
    const run = opts.takeStep;
    if (!run) return;
    taken.add(taskId);
    Promise.resolve()
      .then(() => run(taskId, step, target, cardWords(r), () => stands(taskId, r)))
      .then((res) => {
        if (res.over) log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: goOver(taskId, r.decisionId) });
        if (res.ok || res.over) owed.delete(taskId);
        else owed.set(taskId, { step, target, ts: clock.now(), r, retaken: retake });
        return hook && res.text ? hook(taskId, res.text, r) : undefined;
      })
      .catch((err) => console.error(`[decisions] ${step} for ${taskId} failed:`, err));
  };
  /** The task asks a step its person already said Go to and that didn't go: taken on that Go (true), never a second card. */
  const onEarlierGo = (taskId: string, step: string, target: Target, words: string): boolean => {
    const o = owed.get(taskId) ?? owedBefore(taskId, step as GatedStep);
    if (!o || o.step !== step || clock.now() - o.ts > OWED_MS || !stands(taskId, o.r)) return false;
    // D1118: a Go for one PR never stands for another the task asks about next.
    if (step === "pr_ready" && prNumbersIn(words).some((n) => !prNumbersIn(cardWords(o.r)).includes(n))) return false;
    // A push or a PR: the very repository, branch and folder of the card, or it is another question.
    if (step !== "pr_ready" && !sameTarget(target, o.target)) return false;
    if (o.retaken) {
      // Taken again once already and still not out: no third try and no card; the task reports it.
      if (hook) void Promise.resolve(hook(taskId, "Ducter already took this step twice on the user's Go and it still didn't go out. Don't ask again: report blocked with what Ducter tried, and the partner takes it from there.", o.r)).catch(() => {});
      return true;
    }
    if (hook) void Promise.resolve(hook(taskId, untrustedGoText("the user's earlier Go", o.step), o.r)).catch(() => {});
    take(taskId, o.step, o.target, o.r, true);
    return true;
  };

  // ---------- D382: 晚点再问我 / Ask me later ----------
  const clearWake = (id: string) => {
    const w = wakes.get(id);
    if (w !== undefined) clock.clearTimeout(w), wakes.delete(id);
  };
  /** At its time it comes back (a restart past its time brings it back at once). */
  const armWake = (id: string) => {
    clearWake(id);
    const until = laterAt.get(id);
    if (until === undefined) return;
    const MAX = 2 ** 31 - 1;
    const hop = () => {
      const ms = until - clock.now();
      if (ms > 1000) return void wakes.set(id, clock.setTimeout(hop, Math.min(ms, MAX)));
      wakes.delete(id);
      if (!laterAt.has(id) || resolved.has(id)) return;
      if (aside(all.get(id)?.taskId)) return; // D1292: put down meanwhile: it comes back with its task (asideMoved)
      back(id, "time");
    };
    hop();
  };
  /** Its countdown again, as long as it was first given (no countdown, none). */
  const restartAt = (id: string): string | undefined => {
    const d = all.get(id);
    if (!d?.reversible || !d.defaultAt || heldGo(d) || !mayGo(d)) return undefined;
    const asked = askedTs.get(id);
    const len = asked !== undefined && Number.isFinite(asked) ? Math.max(60_000, Date.parse(d.defaultAt) - asked) : delay();
    return new Date(clock.now() + len).toISOString();
  };
  // Brought back by the person (Decide now), it is in front of them: its countdown runs at once.
  // Back at its time, it runs from when it is first seen (seen() below).
  const back = (id: string, by: "time" | "user") => {
    const defaultAt = by === "user" ? restartAt(id) : undefined;
    log.append({ stream: "channel", origin: by === "user" ? "user" : "system", kind: "decision_back", body: { decisionId: id, by, ...(defaultAt ? { defaultAt } : {}), ...(by === "time" ? { listed: true as const } : {}) } });
  };
  /** Its countdown, once it needs one, from the first read past its return. */
  const counts = (id: string) => {
    const d = all.get(id);
    return !!d?.reversible && !!d.defaultAt && !heldGo(d) && mayGo(d);
  };
  const seen = () => {
    for (const [id, seq] of [...unseen]) {
      if (lost.has(id) || !reads.seen(convOf.get(id) ?? "channel", seq)) continue;
      unseen.delete(id);
      if (resolved.has(id) || laterAt.has(id)) continue;
      const defaultAt = restartAt(id);
      if (defaultAt) log.append({ stream: "channel", origin: "system", kind: "decision_seen", body: { decisionId: id, defaultAt } });
    }
  };
  /** Questions set aside with their task, as last looked at. */
  const wasAside = new Set<string>();
  const openAside = () => [...all.values()].filter((d) => !resolved.has(d.decisionId) && aside(d.taskId)).map((d) => d.decisionId);
  /**
   * D1292: a question's task was put down, or is back. Back, the very same question asks again, once: one put off
   * whose time passed meanwhile now, any other as it stood, its countdown whole again. Its task hears nothing.
   */
  const asideMoved = () => {
    const now = new Set(openAside());
    for (const id of now) {
      if (wasAside.has(id)) continue;
      wasAside.add(id);
      const t = timers.get(id);
      if (t !== undefined) clock.clearTimeout(t), timers.delete(id);
    }
    for (const id of [...wasAside]) {
      if (now.has(id)) continue;
      wasAside.delete(id);
      const d = all.get(id);
      if (!d || resolved.has(id)) continue;
      if (laterAt.has(id)) armWake(id);
      else if (!unseen.has(id) && settlesByDefault(d)) {
        const defaultAt = restartAt(id);
        if (defaultAt) log.append({ stream: "channel", origin: "system", kind: "decision_seen", body: { decisionId: id, defaultAt } });
        else schedule(d);
      }
    }
  };
  const onLater = (b: Bodies["decision_later"]) => {
    lost.delete(b.decisionId);
    if (resolved.has(b.decisionId)) return;
    unseen.delete(b.decisionId);
    laterAt.set(b.decisionId, Date.parse(b.until));
    const t = timers.get(b.decisionId);
    if (t !== undefined) clock.clearTimeout(t), timers.delete(b.decisionId);
    armWake(b.decisionId);
    const taskId = all.get(b.decisionId)?.taskId;
    if (!taskId || dropped(taskId)) return;
    // Out of Needs you unless something else of this task still asks now.
    const open = tasks.pendingDecisions(taskId).filter((id) => !resolved.has(id) && !laterAt.has(id));
    if (!open.length) setAttention(taskId, "blocked");
  };
  const onBack = (b: Bodies["decision_back"], seq: number) => {
    clearWake(b.decisionId);
    lost.delete(b.decisionId);
    laterAt.delete(b.decisionId);
    if (resolved.has(b.decisionId)) return;
    if (b.defaultAt) restarted.set(b.decisionId, b.defaultAt), stopRests.delete(b.decisionId);
    else if (counts(b.decisionId)) unseen.set(b.decisionId, seq);
    const d = all.get(b.decisionId);
    if (d) schedule(d);
    if (d && underStop(d)) later(() => restUnderStop(d.taskId));
    if (d?.taskId && !dropped(d.taskId)) setAttention(d.taskId, "needs_you");
  };

  // Rebuild from the Log (no side effects for history), then re-arm pending defaults.
  const askedAt = new Map<string, number>(); // decisionId -> seq of the decision event
  const lastAnswer = new Map<string, LogEvent<"decision_resolved">>(); // taskId -> its latest resolution
  const backThen = new Map<string, number>(); // D1292: back at its time under an older home, and when
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["decision", "decision_resolved", "decision_later", "decision_back", "decision_seen", "read_receipt", "ask_read"] })) {
    if (reads.note(e)) continue;
    if (e.kind === "ask_read") {
      asksRead.note(e);
      continue;
    }
    note((e.body as { decisionId: string }).decisionId, e.seq);
    if (e.kind === "decision_resolved") answers.set((e.body as Bodies["decision_resolved"]).decisionId, e.body as Bodies["decision_resolved"]), answeredAt.set((e.body as Bodies["decision_resolved"]).decisionId, e.seq);
    if (e.kind === "decision_seen") {
      const b = e.body as Bodies["decision_seen"];
      unseen.delete(b.decisionId);
      noteSeen(b);
      continue;
    }
    if (e.kind === "decision") {
      const d = e.body as Bodies["decision"];
      all.set(d.decisionId, d);
      askedAt.set(d.decisionId, e.seq);
      askedTs.set(d.decisionId, Date.parse(e.ts));
      personaOf.set(d.decisionId, e.persona);
      convOf.set(d.decisionId, conversationOf(e.stream));
    } else if (e.kind === "decision_later") {
      const b = e.body as Bodies["decision_later"];
      laterAt.set(b.decisionId, Date.parse(b.until));
    } else if (e.kind === "decision_back") {
      const b = e.body as Bodies["decision_back"];
      laterAt.delete(b.decisionId);
      if (b.defaultAt) restarted.set(b.decisionId, b.defaultAt), stopRests.delete(b.decisionId);
      else if (counts(b.decisionId)) unseen.set(b.decisionId, e.seq);
      if (b.by === "time" && !b.listed) backThen.set(b.decisionId, Date.parse(e.ts));
      else backThen.delete(b.decisionId);
    } else {
      const r = e.body as Bodies["decision_resolved"];
      resolved.add(r.decisionId);
      const taskId = all.get(r.decisionId)?.taskId;
      if (taskId) lastAnswer.set(taskId, e as LogEvent<"decision_resolved">);
    }
  }
  for (const id of [...laterAt.keys()]) if (resolved.has(id)) laterAt.delete(id);
  for (const id of [...unseen.keys()]) if (resolved.has(id) || laterAt.has(id)) unseen.delete(id);
  for (const [id, at] of backThen) if (unseen.has(id) && settlesByDefault(all.get(id)!) && clock.now() - at > LOST_MS) lost.add(id);
  for (const d of all.values()) if (!resolved.has(d.decisionId)) schedule(d);

  // Answers the process died before handing to their task: the latest resolution of a task
  // whose forward text never reached it after the question was asked. The runner logs every input
  // before delivering it, and a task answered by message (silent) has that message as input. #363:
  // a logged input is an attempt, not a delivery: one the runner said didn't get through (its
  // `undelivered` line, or before #363 a bare "delivery failed" line after it) and that no later
  // `carried` line names is re-sent, with the seq it was logged at (it is not logged twice).
  const unforwarded: { taskId: string; text: string; decisionId: string; from: "user" | "ducter"; logged?: number }[] = [];
  for (const [taskId, e] of lastAnswer) {
    const d = all.get(e.body.decisionId)!;
    const text = relayText(d, e.body);
    if (!text || tasks.get(taskId)?.attention === "dropped") continue;
    // It asked something newer since: it got past this one.
    if ([...all.values()].some((x) => x.taskId === taskId && (askedAt.get(x.decisionId) ?? 0) > e.seq)) continue;
    const after = askedAt.get(d.decisionId) ?? 0;
    const evs = log.read({ stream: `task:${taskId}`, fromSeq: after + 1, limit: Number.MAX_SAFE_INTEGER, kinds: ["task_event"], lines: true });
    // D939 (H): at a restart the Auto's door may not know its runs yet: the scoped text counts as the same input.
    const plain = [forwardText(d, e.body), ...toldBefore(d, e.body)];
    // The partner's own message to the task answered it (answeredByMessage): that message is the runner's to deliver.
    if (e.origin === "partner" && e.body.option === "reply") continue;
    const isInput = (b: Bodies["task_event"]) => b.role === "user" && (b.text === text || plain.some((x) => b.text === x || b.text === scopedForAuto(x)) || (e.body.option === "reply" && b.text === e.body.text));
    const input = evs.findLast((x) => isInput(x.body as Bodies["task_event"]));
    if (!input) {
      unforwarded.push({ taskId, text, decisionId: d.decisionId, from: forwardFrom(e.body) });
      continue;
    }
    // D1155: words the runner accepted are its own to deliver, after a restart too (runner owed.ts).
    if (((input.body as Bodies["task_event"]).raw as { owed?: boolean } | undefined)?.owed) continue;
    if (undelivered(evs, input.seq)) unforwarded.push({ taskId, text, decisionId: d.decisionId, from: forwardFrom(e.body), logged: input.seq });
  }

  /** D481: a task that finished (done, or set aside for another) asks nothing any more. */
  const ENDS = new Set<Attention>(["done", "done_claimed", "superseded"]);
  const closeEnded = (taskId: string) => {
    for (const id of tasks.pendingDecisions(taskId)) if (all.has(id) && !resolved.has(id)) api.close(id);
  };

  const unsubscribe = log.subscribe((e) => {
    if (e.kind === "ask_read") return asksRead.note(e);
    if (e.kind === "decision" || e.kind === "decision_resolved" || e.kind === "decision_later" || e.kind === "decision_back" || e.kind === "decision_seen") note((e.body as { decisionId: string }).decisionId, e.seq);
    if (e.kind === "decision_resolved") answers.set((e.body as Bodies["decision_resolved"]).decisionId, e.body as Bodies["decision_resolved"]), answeredAt.set((e.body as Bodies["decision_resolved"]).decisionId, e.seq);
    if (e.kind === "task_state" && ENDS.has((e.body as Bodies["task_state"]).attention)) {
      const taskId = (e.body as Bodies["task_state"]).taskId;
      queueMicrotask(() => {
        const a = tasks.get(taskId)?.attention;
        if (!ENDS.has(a as Attention)) return;
        // D1119: a round of an Auto with a goal ended, not the work: its question about one item stays theirs to answer.
        if (a !== "superseded" && opts.rounds?.(taskId) && tasks.asideOnly?.(taskId)) return setAttention(taskId, "needs_you");
        closeEnded(taskId);
      });
    }
    if (e.kind === "task_state" && tasks.pendingDecisions((e.body as Bodies["task_state"]).taskId).length) later(asideMoved);
    if (e.kind === "report") onReport(e.body as Bodies["report"], e.seq);
    else if (e.kind === "decision") {
      const d = e.body as Bodies["decision"];
      all.set(d.decisionId, d);
      askedTs.set(d.decisionId, Date.parse(e.ts));
      personaOf.set(d.decisionId, e.persona);
      convOf.set(d.decisionId, conversationOf(e.stream));
      // D608: a newer picks offer replaces yesterday's in the same conversation: one left
      // unanswered is natural, never a card for the person (D453), and two open offers would make
      // one count for a note nobody can answer any more.
      if (d.src?.kind === "picks")
        for (const old of [...all.values()])
          if (old.decisionId !== d.decisionId && old.src?.kind === "picks" && !resolved.has(old.decisionId) && (personaOf.get(old.decisionId) ?? "") === e.persona) settleDefault(old);
      // A card whose default is already due (a client's old offer replayed) settles now; otherwise
      // its timer. On start this is the same work the boot pass does, and `resolved` makes it once.
      if (settlesByDefault(d) && Date.parse(d.defaultAt!) <= clock.now()) settleDefault(d);
      else schedule(d);
      if (!mayGo(d)) later(holdDefaults);
      if (underStop(d)) later(() => restUnderStop(d.taskId));
    } else if (e.kind === "decision_later") onLater(e.body as Bodies["decision_later"]);
    else if (e.kind === "decision_back") onBack(e.body as Bodies["decision_back"], e.seq);
    else if (e.kind === "decision_seen") {
      const b = e.body as Bodies["decision_seen"];
      noteSeen(b);
      const t = timers.get(b.decisionId);
      if (t !== undefined) clock.clearTimeout(t), timers.delete(b.decisionId);
      const d = all.get(b.decisionId);
      if (d && !resolved.has(b.decisionId)) schedule(d), later(() => restUnderStop(d.taskId));
    } else if (reads.note(e)) {
      if (unseen.size) seen();
    } else if (e.kind === "decision_resolved") onResolved(e.body as Bodies["decision_resolved"]);
    else if (e.kind === "task_event") {
      // Only the partner's own words in the conversation (task_send) answer a task's open decision.
      // Decision forwards are logged from "user"; the user's own task_send goes through ws. A
      // watcher's news, a wake or Ducter's own note is a fact for the task, never the person's reply,
      // so it can never resolve a card they have not answered.
      const b = e.body as Bodies["task_event"];
      if (b.role === "user" && b.from === "partner" && b.conversation === true && b.text) api.answeredByMessage(b.taskId, plainWords(b.text), "partner");
    }
  });

  // D608: a restart settles once what the clock passed while the home was down: every picks
  // offer a newer one replaced, then a default-hold card at its defaultAt. (The replay armed their
  // timers; this runs first, so each logs exactly one resolution, never one per start.)
  const bootPicks = [...all.values()].filter((d) => d.src?.kind === "picks").sort((a, b) => (askedAt.get(a.decisionId) ?? 0) - (askedAt.get(b.decisionId) ?? 0));
  const picksOf = new Map<string, Bodies["decision"][]>();
  for (const d of bootPicks) {
    const who = personaOf.get(d.decisionId) ?? "";
    picksOf.set(who, [...(picksOf.get(who) ?? []), d]);
  }
  for (const list of picksOf.values()) {
    const newest = list.at(-1)?.decisionId;
    for (const d of list) if (d.decisionId !== newest && !resolved.has(d.decisionId)) settleDefault(d);
  }
  // A question put off when the home went down comes back first (the wake below), then its
  // countdown; settling it here would swallow the person's 晚点再问我.
  for (const d of [...all.values()]) if (!resolved.has(d.decisionId) && !lost.has(d.decisionId) && !laterAt.has(d.decisionId) && !unseen.has(d.decisionId) && due(d)) settleDefault(d);

  // D382: put-off questions wait for their time again (one past it while down comes back now).
  for (const id of openAside()) wasAside.add(id);
  queueMicrotask(() => {
    holdDefaults(); // said just before the home went down, or asked by an older home and never read (D1254)
    restUnderStop();
    for (const id of [...laterAt.keys()]) armWake(id);
    seen(); // read past its return while down (the countdown was never logged): it runs from now
    // D481: a task that finished with a question still open (before D481 nothing closed it): closed now.
    for (const d of all.values()) if (d.taskId && !resolved.has(d.decisionId) && ENDS.has(tasks.get(d.taskId)?.attention as Attention)) api.close(d.decisionId);
  });

  tasks.onStop((taskId) => later(() => restUnderStop(taskId)));

  const api: Decisions = {
    answeredByMessage(taskId, text, by) {
      for (const id of tasks.pendingDecisions(taskId)) {
        if (resolved.has(id) || !all.has(id)) continue;
        // D233: a key is never answered by a message (a key never goes through the conversation):
        // its card stays until the person gives it or says no.
        if (all.get(id)!.key || all.get(id)!.copyKey || all.get(id)!.bring || all.get(id)!.write) continue; // D1134: nor what goes out: a word to the task is no answer to it
        // D1050: nor a push or PR card of a task that started from untrusted content (D780): only the
        // person's own Go takes that step, so a word sent to the task (the partner's, the stand-in's)
        // never settles it. Settled as "reply", it pushed nothing and left the person no card to tap
        // (hel 2026-12-15: the 0.10.139 website PR card, closed twice that way).
        if (all.get(id)!.untrusted?.step) continue;
        silent.add(id);
        log.append({
          stream: "channel",
          origin: by,
          kind: "decision_resolved",
          body: { decisionId: id, option: "reply", text: hideMemSecrets(text.slice(0, 2000)).text, by: "user", ...(by === "user" ? { inTask: true as const } : {}), ...(all.get(id)?.write ? { write: all.get(id)!.write } : {}) },
        });
      }
    },
    goOnTheirWord(decisionId, w) {
      const d = all.get(decisionId);
      if (!d) throw new Error(`unknown decision ${decisionId}`);
      if (resolved.has(decisionId)) throw new Error("That was answered already.");
      if (!plainAsk(d)) throw new Error("Only a task's plain question can be answered for the user.");
      if (dropped(d.taskId)) throw new Error("That task was dropped.");
      return log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId, option: "go", by: "said", said: w.said.slice(0, 400), action: w.action, standing: w.standing } });
    },
    decide(decisionId, option, text, extra) {
      if (!all.has(decisionId)) throw new Error(`unknown decision ${decisionId}`);
      if (resolved.has(decisionId)) throw new Error(`decision ${decisionId} is already resolved`);
      // D1301: a plain yes or no typed on a run's question is its Go or its Hold; other words go to who asked.
      const pause = option === "reply" && !extra?.relayed ? all.get(decisionId)!.write?.more && all.get(decisionId)! : undefined;
      if (pause && text) {
        const t = text.trim();
        const says = (label: string | undefined) => !!label && t.toLowerCase() === label.toLowerCase();
        if (GO_WORDS.test(t) || says(pause.goLabel)) (option = "go"), (text = undefined);
        else if (HOLD_WORDS.test(t) || says(pause.holdLabel)) (option = "hold"), (text = undefined);
      }
      // D1077: a form's Send: its values checked against its fields, and the reply written from them
      // (never the client's own words, so every door reads the same answer).
      const form = all.get(decisionId)!.form;
      let values: FormValues | undefined;
      if (extra?.form !== undefined) {
        if (!form || option !== "reply") throw new Error("only a form's Send carries values");
        values = checkValues(form, extra.form);
        const d = all.get(decisionId)!;
        text = formAnswer(form, values, (d.taskId ? langOf(d.taskId, d.question) : detect(d.question)?.lang) ?? "en");
      }
      if (option === "go" && form) throw new Error("a form is answered with its own Send, or in words");
      if (option === "reply" && !text?.trim()) throw new Error("reply needs text");
      // D1221: what an Auto may do by itself is said by the person, never by a program that answers for them.
      if (option === "go" && extra?.relayed && ["words", "set", "cap"].includes(all.get(decisionId)!.keep?.ask ?? "")) throw new Error("This changes what an Auto may do, so only the user's own tap on the card counts. Nothing changed; the card is still open in Ducter.");
      // D1227: so is what Ducter may merge without asking.
      if (option === "go" && extra?.relayed && (all.get(decisionId)!.finish || all.get(decisionId)!.deploys)) throw new Error("This lets Ducter merge the user's pull requests without asking, so only the user's own tap on the card counts. Nothing changed; the card is still open in Ducter.");
      // D1301: and letting a run of writes go on without asking.
      if (option === "go" && extra?.relayed && (extra.always || all.get(decisionId)!.write?.more)) throw new Error("This lets more writes go without asking, so only the user's own tap on the card counts. Nothing changed; the card is still open in Ducter.");
      if (dropped(all.get(decisionId)!.taskId)) throw new Error("That task was dropped. Undo the drop first, then answer.");
      // D539: a copy card's Go is the person's tap on that card, after the copy ran (key-copy.ts): never another path.
      if (option === "go" && all.get(decisionId)!.copyKey && !extra?.copied) throw new Error("a copy card is answered on the card itself");
      // D1021: the same for a bring card: its Go is the tap that ran the bringing (bring-files.ts).
      if (option === "go" && all.get(decisionId)!.bring && !extra?.brought) throw new Error("a bring card is answered on the card itself");
      const body: Bodies["decision_resolved"] = { decisionId, option, by: "user", ...(all.get(decisionId)!.write ? { write: all.get(decisionId)!.write } : {}) };
      // D597: a Mem connect link or key typed into a reply never reaches the task or the Log.
      if (text) body.text = hideMemSecrets(text).text;
      if (values) body.form = values;
      if (extra?.delivered) body.delivered = true;
      if (extra?.msgSeq) body.msgSeq = extra.msgSeq;
      if (extra?.relayed) body.relayed = extra.relayed;
      if (extra?.thread) body.thread = extra.thread;
      // D601: only a Go on a card that offered it (always.ts tap keeps the permission first).
      if (extra?.always && option === "go" && all.get(decisionId)!.always) (body.always = true), extra.standing && (body.standing = extra.standing);
      return log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body });
    },
    later(decisionId, until) {
      const d = all.get(decisionId);
      if (!d) throw new Error(`unknown decision ${decisionId}`);
      if (resolved.has(decisionId)) throw new Error("That was answered already.");
      if (dropped(d.taskId)) throw new Error("That task was dropped. Undo the drop first, then answer.");
      if (until === null) {
        if (laterAt.has(decisionId)) back(decisionId, "user");
        return; // else it is here already
      }
      if (!laterable(d)) throw new Error("This one can't wait for later: answer it now.");
      const why = laterRefusal(until, clock.now());
      if (why === "past") throw new Error("Pick a time a little later than now.");
      if (why === "far") throw new Error("Pick a time within the next 30 days.");
      log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId, until: new Date(until).toISOString(), by: "user" } });
    },
    laterUntil: (id) => (resolved.has(id) ? undefined : laterAt.get(id)),
    takeUnforwarded: () => unforwarded.splice(0),
    // D608: open at the home still includes an offer a client may need to draw (its note's Go)
    // and one put off for later; what it does not include is a default already due, which the home
    // settles at that time (the count and every list read `askOpen`, which excludes offers too).
    openIds: () => [...all.values()].filter((d) => !resolved.has(d.decisionId) && !due(d)).map((d) => d.decisionId),
    asideIds: openAside,
    asideMoved,
    stands(id) {
      const d = all.get(id);
      if (!d || resolved.has(id) || due(d)) return "over";
      if (aside(d.taskId)) return "aside";
      if (laterAt.has(id)) return "later";
      // Whether it is due was said above, by the countdown it has now.
      return askOpen(d, { now: 0 }) ? "asks" : "offer";
    },
    silenceMay: (id, answer) => ((d) => !!d && silenceMay(d, asksRead.of(d.askRead), answer))(all.get(id)),
    holdDefaults,
    seqsOf: (id) => [...(seqs.get(id) ?? [])].sort((a, b) => a - b),
    resolution: (id) => answers.get(id),
    close(decisionId) {
      if (!all.has(decisionId) || resolved.has(decisionId)) return false;
      silent.add(decisionId);
      log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId, option: "hold", by: "ended", settled: true } });
      return true;
    },
    get: (id) => all.get(id),
    isPending: (id) => all.has(id) && !resolved.has(id),
    pendingOf: (taskId) => tasks.pendingDecisions(taskId).filter((id) => all.has(id) && !resolved.has(id)),
    setHook: (fn) => void (hook = fn),
    stop() {
      unsubscribe();
      for (const t of timers.values()) clock.clearTimeout(t);
      timers.clear();
      for (const w of wakes.values()) clock.clearTimeout(w);
      wakes.clear();
    },
  };
  return api;
}
