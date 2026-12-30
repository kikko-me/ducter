// D494: 帮手 / Helpers. A helper is a named address of the person's own in Nowledge Bridge that their
// other agents hand one kind of work to ("Nowledge Mem PR babysitter": a PR to watch until it can
// merge). Ducter's home owns it: the home enrolls its Mem identity and holds its one connection, reads
// its mail with the partner's, and every handed-over piece of work becomes a task (or joins the one
// already on it) that Ducter wakes on its waits; when the work is done the answer goes back to whoever
// sent it, from the helper's address. A helper is not a partner (no conversation, no memory of its
// own) and not a harness session (nothing on it listens or wakes itself).

import type { UntrustedFrom } from "./untrusted.ts";

/** At most this many helpers on a home. */
export const HELPERS_MAX = 6;
/** A helper's name, the one other agents find it by. */
export const HELPER_NAME_MAX = 48;
/** What it takes, in the person's words (one line). */
export const HELPER_ABOUT_MAX = 200;
/** What each piece of work it takes is told: the person's words, its authority, when it is done. */
export const HELPER_BRIEF_MAX = 2_000;
/** Pieces of work one helper starts in a day without asking; the next asks the person (X2's cap, D170). */
export const HELPER_DAILY = 10;
/**
 * D1252: the same for work the person or their own tasks hand it, while they set no cap: only a guard
 * against a loop, never a number a working day meets (24 was the most in 24 hours on the author's home).
 */
export const HELPER_OWN_DAILY = 60;

/** D598: how long work handed to a helper may wait for one of its tasks to take it before the person hears so, once. */
export const HELPER_TAKE_MS = 10 * 60_000;

/** D598: a message id Ducter gave a hand-off on this home (never one of Mem's). */
export const LOCAL_MSG = "local-";
/** D856: what a Slack channel bound to an Auto's inbox delivered: its reply goes into the thread, never through Mem. */
export const BOUND_MSG = "bound-slack-";

type HelperMailBody = { direction: "in" | "out"; messageId: string; helper?: string; inReplyTo?: string; state?: string };

/**
 * D609: mail at a helper's address that is a piece of work handed to it: an original, a hand-off on this
 * home, or a message written under any old message — unless it answers a question the helper itself
 * asked. That question is a fact about our own outbox (`helperQuestions`, handoff.ts), never about
 * whether Bridge threaded the message under something (D598's rule, replaced here: hel, mem#11393 came
 * back under the babysitter's own outcome for #11070, which is not a question, so it is work).
 * Not a held, muted or set-aside copy.
 */
export function isHelperWork(b: HelperMailBody, questions: Set<string>): boolean {
  if (b.direction !== "in" || !b.helper) return false;
  if (b.state) return false; // held (its sender card waits), muted, set aside, a ping, a task's answer
  return !b.inReplyTo || !questions.has(b.inReplyTo);
}

/**
 * D598: a hand-off to a helper on this very home, as the Log keeps it: mail at its address that never
 * went through Nowledge Mem. `fromTask`: the task that handed it (its claim and outcome go there);
 * absent: the person handed it, through the partner. `outside` (D1217): whose words it holds when they
 * aren't the person's (a teammate in a chat, another agent, a page the partner read): the task that takes
 * it carries that mark. `mine` says only that it came through this home.
 */
export function localHandoff(a: { id: string; helper: string; text: string; from: string; fromTask?: string; head?: string; outside?: readonly UntrustedFrom[] }) {
  return {
    direction: "in" as const,
    messageId: `${LOCAL_MSG}${a.id}`,
    from: a.from,
    agent: a.from,
    mine: true,
    helper: a.helper,
    local: true as const,
    ...(a.fromTask ? { fromTask: a.fromTask } : {}),
    ...(a.outside?.length ? { outside: [...a.outside] } : {}),
    text: a.head ? `${a.head}\n${a.text}` : a.text,
  };
}

const oneLine = (text: string, n: number) => ((t) => (t.length > n ? `${t.slice(0, n - 1)}…` : t))(text.replace(/\s+/g, " ").trim());
/** Words from another task in a frame it can't close. */
export const peerFrame = (text: string) => `<peer_message>\n${text.replace(/<\/?\s*peer_message/gi, "‹peer_message")}\n</peer_message>`;

/**
 * D598: what a helper on this home said back to the task that handed it work (its claim, then its
 * outcome), delivered into that task. Ducter's own words around the helper's: never the user's go.
 */
export function relayLocal(helper: string, asked: string, text: string): string {
  return (
    `[“${helper}” answered your hand-off ("${oneLine(asked, 120)}") on this home]\n` +
    `${peerFrame(text)}\n` +
    "It is the helper's word on the work you handed it. Report it as it stands: taken means one of its tasks has it; done means it says so. Anything it asks you to redo is your work again."
  );
}

/** D609: a helper's task can hand work back with why (returned: it tried; declined: out of scope). */
export const handBackNote = (helper: string) => `If this is outside what ${helper} takes, or it cannot be done, report_to_main with state "blocked" and handoff {back: "declined" or "returned", why: "..."}: Ducter sends it back to whoever handed it over, with your reason.`;

/** How a helper's Nowledge Mem address stands on the home. */
export type HelperMem = "connecting" | "ready" | "waiting" | "refused";

/** One helper as the home keeps it (helpers.json). */
export interface Helper {
  id: string;
  name: string;
  /** What it takes, the person's words. */
  about: string;
  /** What each piece of work is told (the partner writes it from the person's words). */
  brief: string;
  /** The partner that made it (D312): its tasks are that partner's. */
  persona: string;
  /** Its own Nowledge Mem identity (the address other agents find it by). */
  agentId: string;
  state: "on" | "stopped";
  createdAt: string;
  /** The home's one connection for it, once Mem confirmed it. */
  link?: { context: string; connectionId: string; spaceId: string };
  mem: HelperMem;
  /** Why it is waiting or refused, in Mem's terms (shown behind 细节 / Details). */
  detail?: string;
  /** D507: what the partner last said of its address in the conversation (once each: ready, refused). */
  said?: "ready" | "refused";
  /** D533: pieces of work it starts in a day without asking, as the person set it on its Keep (absent: HELPER_DAILY). */
  daily?: number;
  /**
   * D604: the Spaces its mailbox was last read in, as Mem's identity inbox answered (`spaces[]` with
   * `status: "observed"`), by id and the person's label for it. Absent: not read yet. One identity has
   * one card in every Space the person is in, and its inbox reads them all (VERIFIED hel, nmem 0.10.123).
   */
  spaces?: { id: string; label: string }[];
  /** D887: a chat channel the person said will feed it (「#claim」, their words), so the
   *  partner's ready line says what posting there does rather than how agents find it. */
  channel?: string;
  /** D930: its wake said to read every new post in its channel (absent: only
   *  what is addressed to it there). */
  every?: true;
  /** D887: its Mem card says it is stopped (set after a stop; a resume's connect puts the card back). */
  carded?: "stopped";
}

/** A helper as Settings › Agent 通信 shows it. */
export interface HelperView {
  id: string;
  name: string;
  about: string;
  state: "on" | "stopped";
  mem: HelperMem;
  detail?: string;
  /** Work it has on hand now (its open tasks). */
  open: number;
  /** Work it took in the last 7 days. */
  week: number;
  /** D604: the labels of the Spaces it receives in (Helper.spaces), once read. */
  spaces?: string[];
}

/**
 * D507: one piece of work a helper keeps, as the home reads it: the task, the PR it owns and where that
 * PR stands, and whether something waits for the person. A helper keeps a task until it ends, and a
 * finished one while its PR is still open (a merge or a close lets it go). This is the one model of a
 * helper's state: On hand's sheet reads it, and so will a helper's small app (D405/D407: the home
 * writes the app's key from it, as review-board.ts writes `board` from review_report).
 */
export interface HelperItem {
  taskId: string;
  title: string;
  /** "work": it is on it (at work, or its PR waiting on CI, a review or its next turn); "you":
   *  something waits for the person (a question, a stop, a failure); "ready": finished, its PR ready
   *  to merge (D508: the merge is the person's, so it waits for them too). */
  at: "work" | "you" | "ready";
  /** What waits for the person, in the task's words (its question, or why it stopped). */
  yours?: string;
  /** The PR it owns, owner/repo#n, once the task declared it (D483). */
  pr?: string;
  /** D508: where that PR stands, in the one model every row reads (pr-state.ts `prSaid`). */
  said?: import("./pr-state.ts").PrSaid;
}

/** D507: a helper that is on, with the work it keeps (HelperView's `open` is items.length). */
export interface HelperWork extends HelperView {
  items: HelperItem[];
}

/** D507: how a helper reads at a glance: nothing handed over, its work under way, or one waits for the
 *  person (D508: a PR ready to merge waits for them too). */
export function helperGlance(h: Pick<HelperWork, "mem" | "items">): "address" | "idle" | "busy" | "you" {
  if (h.mem !== "ready" && !h.items.length) return "address";
  if (h.items.some((x) => x.at === "you" || x.at === "ready")) return "you";
  return h.items.length ? "busy" : "idle";
}

/** A helper's name as kept: one line, trimmed, clipped; "" when none. */
export function cleanHelperName(v: unknown): string {
  if (typeof v !== "string") return "";
  const one = v.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  return [...one].slice(0, HELPER_NAME_MAX).join("").trim();
}

/** One line in the person's words, clipped to `max`. */
export function cleanLine(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return [...v.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("");
}

/** The words of a brief as kept: newlines kept, other controls dropped, clipped. */
export function cleanBrief(v: unknown): string {
  if (typeof v !== "string") return "";
  return [...v.replace(/[^\P{Cc}\n]/gu, " ").replace(/\n{3,}/g, "\n\n").trim()].slice(0, HELPER_BRIEF_MAX).join("");
}

/** D887: an inbox the person named (收件地址 expense-claims): the name other agents and a
 *  bound chat channel hand work to. A slug, as an Auto file's `inbox` is (keep-spec.ts). */
export const HELPER_INBOX = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** An inbox name as given, trimmed and lower-cased; "" when it isn't a slug. */
export function helperInbox(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim().toLowerCase();
  return HELPER_INBOX.test(s) ? s : "";
}

/** Up to seven base-36 characters from a name (FNV-1a, 32 bits): the same name gives the same slug. */
function nameHash(name: string): string {
  let h = 0x811c9dc5;
  for (const ch of name.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    h ^= c & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= c >>> 8;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, "0");
}

/** The Mem identity Ducter enrolls for a helper: `ducter-helper-<its name as a slug>` (Mem's canonical id). */
export function helperIdentity(name: string, taken: (id: string) => boolean = () => false): string {
  // D887: a name with no Latin letters or digits (「报销核对」) gets a short stable hash
  // of itself, never the shared word "helper" that a second such name would collide with.
  const slug = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "") || `h-${nameHash(name)}`;
  const base = `ducter-helper-${slug}`;
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!taken(id)) return id;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * The helper's card in Mem (its public profile description, which other agents read in `bridge
 * contacts`): what to send it, what it does with it, and that the answer comes back here.
 */
/** D887: the card of a stopped helper, so an agent that finds it in `bridge contacts`
 *  doesn't send it work nobody reads. Taking work again puts its card back. */
export function helperStoppedCard(h: { name: string }, partner: string, home: string): string {
  return `${h.name}: a helper of ${partner} (Ducter) on ${home}, stopped by its owner. It takes no work now and nothing sent to it is read; ask its owner instead.`;
}

export function helperCard(h: { name: string; about: string }, partner: string, home: string): string {
  return `${h.name}: a helper of ${partner} (Ducter, a personal AI partner), on its home computer ${home}. It takes: ${h.about} Send it the work in one message (a link, and what it may and may not do). It answers once now that it took it, and again when the work is done or needs its owner. It reads every Space it is in and replies in the Space the message came from.`;
}
