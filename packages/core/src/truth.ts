// D661 (private research, 2026-11-27 §3.3): one state per task, derived once in core from facts, never set by
// a client. This is the one function: every surface reads its result (`OnHandTruth`, and each
// card's `truth`), so the Mac and the web cannot disagree.
//
// The facts it reads are the ones Ducter already keeps: the task's attention (a turn is running or
// a start is queued), its open question (`waitsFor`, a pending decision, a needs_input report), the
// subject card D653 keeps, the Bridge wait D656 keeps, a Keep's held item, the armed waiter, the
// GitHub blindness, the PR a finished task still carries, and the clock. It never asks a model.
//
// `needs_you` is the only state that carries `waitsFor`, one line in the task's own language. A
// task told to wait for the person stays here until the answer is delivered to that task: the line
// is derived from the question's own fact, not from a partner's word that it resumed (task_send
// delivers, and only then does the next turn's state leave this one).
import { harnessName } from "@ducter/protocol/src/harnesses.ts";
import { bareWait } from "@ducter/protocol/src/short.ts";
import type { CheckSpec, KeepItem, TaskCard, TaskTruth, TruthItem, TruthState, TruthWait, WaiterView } from "@ducter/protocol";
import { prGoesOn, prSaid, type PrSaid } from "@ducter/protocol/src/pr-state.ts";
import { DEFAULT_EVERY_MS } from "@ducter/protocol/src/checks.ts";
import { refusalSaid } from "@ducter/protocol/src/refusals.ts";
import { detect, fill, words, type LangTag } from "@ducter/protocol/src/lang.ts";
import type { SubjectState } from "@ducter/protocol/src/subject.ts";
import { leftStopped } from "@ducter/protocol/src/truth.ts";
import { questionFor, stalledWords } from "@ducter/protocol/src/turn-end.ts";
import { firstSentence } from "./round-now.ts";

/** D467: a rest with nothing to bring it back is said as stopped after this quiet. */
export const STOPPED_AFTER_MS = 30 * 60_000;
/** D645 B1: a GitHub read no computer can run is a blind wait; after this it needs the person. */
export const BLIND_AFTER_MS = 30 * 60_000;
/** A computer away this long needs someone to turn it on (D157, D467). */
export const DEVICE_AFTER_MS = 30 * 60_000;

const W = {
  zh: {
    stop: "它停下了，没说在等什么。接着做，它从停下的地方接着来。",
    blind: "看不到 GitHub 的状态：{device} 上没有 gh。",
    blindFix: "在 {home} 上读，或在 {device} 上装上 gh。",
    blindNoHome: "在一台有 gh 的电脑上读，或在这台上装上 gh。",
    away: "在等 {device} 连上：它回来就接着做。",
    awayFix: "打开 {device}，它就接着做。",
    asleep: "这台电脑睡着了，它醒来就接着做。",
    browser: "{device} 上的浏览器打不开，修好它就接着做。",
    closing: "上一次的会话在 {device} 上还没关掉，关掉了就接着做。",
    closingLong: "上一次的会话在 {device} 上一直没关掉。去那台电脑上看一眼。",
    home: "Ducter 所在的电脑",
    bridge: "在等 {who} 回话。",
    limit: "等 {agent} 的额度恢复。",
    ready: "{pr} 可以合并了，等你合并。",
    merges: "{pr} 能合并时就合并，在等。",
    keepReady: "它手上的 {pr} 可以合并了，等你合并。",
    timer: "在等 {what}。",
    github: "在等 {what}。GitHub 要到 {at} 才让再看。",
    ownRun: "它等的程序还在跑，等{what}",
    ownRunLong: "它等的程序还在跑，已经等了 {n} 小时，等{what}",
    genericWait: "在等它自己回来。",
    what: { checks: "检查跑完", review: "评审", open: "PR 的新进展", bridge: "{who} 回话", limit: "{agent} 的额度恢复" },
    nextRound: "下一轮会接着看。",
    paused: "暂停了，恢复后接着看。",
    terminal: "在你的终端里。",
    stopAgo: "它停下了，没说在等什么。", // when: the row's right edge already says it (D471); never twice
    namedAsk: "「{object}」在等你：{q}",
    askWaiting: "「{title}」在等你回答。",
    callWaiting: "给「{name}」的电话在等你回答。",
    callWaitingAny: "一通电话在等你回答。",
    stopJust: "它刚停下，没说在等什么。",
    callWait: "「{who}」在等你回答。",
    callGeneric: "一通电话在等你回答。",
    pr: {
      checks: "{pr} 的检查还在跑。",
      failing: "{pr} 的检查没过。",
      review: "{pr} 在等评审。",
      changes: "{pr} 有人要求修改。",
      conflict: "{pr} 和 {base} 有冲突。",
      draft: "{pr} 还是草稿。",
      open: "{pr} 还没有新结果。",
    },
  },
  en: {
    stop: "It stopped without saying what it waits for. Continue, and it picks up where it stopped.",
    blind: "Can't see GitHub: there is no gh on {device}.",
    blindFix: "Read it on {home}, or install gh on {device}.",
    blindNoHome: "Read it on a computer that has gh, or install gh here.",
    away: "Waiting for {device} to come back; it carries on then.",
    awayFix: "Turn {device} on and it carries on.",
    asleep: "That computer is asleep; it carries on when it wakes.",
    browser: "The browser on {device} can't start. This carries on by itself once it's mended.",
    closing: "Its last session on {device} hasn't ended yet; it carries on once that has.",
    closingLong: "Its last session on {device} still hasn't ended. Take a look there.",
    home: "the computer Ducter runs on",
    bridge: "Waiting for {who} to answer.",
    limit: "Waiting for {agent}'s limit to reset.",
    ready: "{pr} is ready to merge; the merge is yours.",
    merges: "{pr} merges as soon as it can.",
    keepReady: "The {pr} it holds is ready to merge; the merge is yours.",
    timer: "Waiting for {what}.",
    github: "Waiting for {what}. GitHub lets us look again at {at}.",
    ownRun: "The program it waits for is still running, until {what}",
    ownRunLong: "The program it waits for is still running after {n} hours, until {what}",
    genericWait: "Waiting for it to come back by itself.",
    what: { checks: "the checks to finish", review: "a review", open: "news of its PR", bridge: "{who} to answer", limit: "{agent}'s limit to reset" },
    nextRound: "The next round will look again.",
    paused: "Paused. It goes on once you resume it.",
    terminal: "It's in your terminal.",
    stopAgo: "It stopped without saying what it waits for.",
    namedAsk: "“{object}” is waiting for you: {q}",
    askWaiting: "“{title}” is waiting for your answer.",
    callWaiting: "The call to {name} is waiting for you.",
    callWaitingAny: "A call is waiting for you.",
    stopJust: "It just stopped without saying what it waits for.",
    callWait: "The call to {who} is waiting for you.",
    callGeneric: "A call is waiting for you.",
    pr: {
      checks: "{pr}'s checks are still running.",
      failing: "{pr}'s checks failed.",
      review: "{pr} is waiting for a review.",
      changes: "{pr} has changes requested.",
      conflict: "{pr} conflicts with {base}.",
      draft: "{pr} is still a draft.",
      open: "{pr} has no new result yet.",
    },
  },
} as const;

/** The task's own language (its title, then its report), the table's branch. */
function langOf(c: Pick<TaskCard, "title" | "lastReport">): LangTag {
  const text = `${c.title} ${c.lastReport?.summary ?? ""}`;
  const known = LANGS.get(text);
  if (known) return known;
  const lang = (detect(text)?.lang ?? "en") as LangTag;
  if (LANGS.size >= 500) LANGS.clear();
  LANGS.set(text, lang);
  return lang;
}
/** The same words are in the same language: every task's are asked for at every drawing (D1279). */
const LANGS = new Map<string, LangTag>();

const prShort = (ref: string) => `#${ref.split("#")[1] ?? ref}`;

/** The one line of a PR's current phase, in the task's language. */
function prLine(said: PrSaid, ref: string, lang: LangTag): string {
  const w = words(W, lang);
  const pr = prShort(ref);
  switch (said.phase) {
    case "checks":
      return fill(w.pr.checks, { pr });
    case "failing":
      return fill(w.pr.failing, { pr });
    case "review":
      return fill(w.pr.review, { pr });
    case "changes":
      return fill(w.pr.changes, { pr });
    case "conflict":
      return fill(w.pr.conflict, { pr, base: "base" });
    case "draft":
      return fill(w.pr.draft, { pr });
    case "ready":
      return fill(w.ready, { pr });
    default:
      return fill(w.pr.open, { pr });
  }
}

/** D1259: checks still running, as a thing to wait for, in the task's own language. */
export const checksEnd = (card: Pick<TaskCard, "title" | "lastReport">): string => words(W, langOf(card)).what.checks;

/** D1259: a pull request's phase as a thing to wait for, or as it stands. */
function prWait(said: PrSaid, ref: string, lang: LangTag): Pick<TruthWait, "what" | "whole" | "pr"> {
  const w = words(W, lang).what;
  const key = said.phase === "checks" || said.phase === "review" ? said.phase : ["failing", "changes", "conflict", "draft", "ready"].includes(said.phase) ? undefined : ("open" as const);
  return key ? { what: w[key], pr: ref } : { whole: true };
}

/** A bare choice with no object is the old template D647 removed. */
const BARE_STOP = /^(这个任务(要)?停下吗[？?]?|要停下吗[？?]?|should (this task|it) stop[？?]?|stop (this task|it)[？?]?)$/i;

/** A question that names its object; a generic one gets the task's title first. */
function namedQuestion(q: string, card: TaskCard, lang: LangTag, keepName?: string): string {
  const s = q.trim();
  if (/#\d+|[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+|「|"|“/.test(s) || s.length > 32) return s;
  const object = keepName?.trim() || card.title;
  return fill(words(W, lang).namedAsk, { object, q: s });
}

/** The fact a stopped task says over a card that is open and asks nothing itself: that it did not say. */
function stoppedLine(card: TaskCard, now: number, w: (typeof W)["zh"] | (typeof W)["en"]): Pick<TaskTruth, "waitsFor" | "unsaid"> {
  const at = Date.parse(card.updatedAt || card.openedAt);
  // How long is the row's right edge (D471); the line says only the fact, never the time twice.
  return Number.isFinite(at) && now - at >= 60_000 ? { waitsFor: w.stopAgo, unsaid: true } : { waitsFor: w.stopJust, unsaid: true };
}

/** What this task's one state is, from its facts. Never a model, never a client. */
export interface TruthInput {
  now: number;
  card: TaskCard;
  /** D645: the armed waiter on it, if any (its reason is the named thing). */
  waiter?: Pick<WaiterView, "reason" | "limit" | "check" | "event" | "nextLookAt" | "at" | "everyMs" | "armedAt" | "lastLookAt" | "lastOk" | "github">;
  /** D656: the last message it sent through Bridge that is not answered yet. */
  bridge?: { who?: string };
  /** D653: the subject card's state, one fact (its line is only a fallback for a row's words). */
  subject?: { state: SubjectState; line?: string };
  /** D511: the Keep's held item, when a Keep holds this task (its "you"/"ready" is a fact). */
  keepItem?: Pick<KeepItem, "at" | "yours" | "pr" | "said">;
  /** D511: the Keep's name, so a generic held-item wait still names its object. */
  keepName?: string;
  /** D473: Ducter is mending it right now: it is at work, not the person's. */
  mending?: boolean;
  /** D1229: stopped by the person, and what runs may run on, on a computer that is away. */
  away?: boolean;
  /** D1286: whose step comes next, as read from its record (D1214). yours: the step that is the person's, in words; without it, none is. Absent: nobody has read it. */
  next?: { yours?: string };
  /** D1259: what it waits for is the person's to do or decide, though nothing asks them yet: that, in words. */
  owed?: string;
}

/**
 * D1214: a wait for a program on the task's own computer to end, by what the check runs: a look for a process
 * (pgrep, pidof, `kill -0`) that comes true when there is none left.
 */
export function watchesOwnProgram(check: CheckSpec | undefined, place: TaskCard["place"]): boolean {
  if (!check?.succeedWhen?.exitCode) return false;
  if (check.device && check.device !== ((place as { device?: string }).device || "local")) return false;
  const [cmd = "", ...args] = check.argv;
  const name = cmd.split("/").at(-1);
  return name === "pgrep" || name === "pidof" || (name === "kill" && args[0] === "-0");
}

/** Said with how long from here on: a run this long may hang. */
const RUN_LONG_MS = 3 * 3_600_000;
const HOUR_MS = 3_600_000;
/** Whole hours it has been waited for, once that is long; else 0. */
export const longRun = (armedAt: string | undefined, now: number): number => ((ms) => (ms >= RUN_LONG_MS ? Math.floor(ms / HOUR_MS) : 0))(now - Date.parse(armedAt ?? ""));

/** Seen running by a look that ran, not longer ago than about two of its intervals. */
const seenRunning = (w: NonNullable<TruthInput["waiter"]>, now: number): boolean =>
  !!w.lastOk && now - Date.parse(w.lastLookAt ?? "") <= 2 * (w.everyMs ?? DEFAULT_EVERY_MS) + 60_000;

/**
 * How a task stands. The one place that says a rest is the person's (D661): every list, count, card and place reads
 * this answer, and none makes its own.
 */
export function truthOf(i: TruthInput): TaskTruth {
  const t = standing(i);
  // D1259: a rest that waits for the person is theirs, never a wait. One they left, put off or paused is a rest they chose.
  const owed = i.owed?.trim();
  if (!owed || (t.state !== "waiting" && t.state !== "stopped") || t.left || t.wait?.whole || i.card.pendingDecision?.later) return t;
  return { state: "needs_you", needs: "stopped", waitsFor: owed, ...(t.wait ? { wait: t.wait } : {}), ...(t.since ? { since: t.since } : {}) };
}

function standing(i: TruthInput): TaskTruth {
  const { card } = i;
  const lang = langOf(card);
  const w = words(W, lang);
  const since = card.turnAt ?? card.updatedAt;
  // Issue #293: a task the person put down, or one a successor replaced, is an ending, not a rest.
  // Nothing it said or asked before that ending is still owed: it is never a stop, a wait or a
  // question on the board, and it counts nowhere. `ended` is off the six board words on purpose.
  if (card.attention === "dropped" || card.attention === "superseded") return { state: "ended", since };
  // D647: a bare「这个任务停下吗？」is not a question any more. It is a stopped task's old
  // template; the row says the fact (how long, and that it did not say) and offers Continue /
  // Put down. A real question that names its object is still a question.
  // D1164: a row asks; the task's last words are the card's.
  const asked = (card.pendingDecision?.stalled ? stalledWords(card.pendingDecision).q : questionFor(card))?.trim();
  const waited = card.waitsFor?.trim();
  const ask = asked && !BARE_STOP.test(asked) ? asked : waited && !BARE_STOP.test(waited) ? waited : undefined;

  // D473: a repair under way is work, never a stop.
  if (i.mending && !leftStopped(card, i.away)) return { state: "working", since };

  // 1. An open question, a person's answer owed: needs_you, with its one named line.
  const later = card.pendingDecision?.later;
  if (ask && !later) return { state: "needs_you", needs: "question", waitsFor: namedQuestion(ask, card, lang, i.keepName), since };

  // 2. A Keep's held item that waits for the person (a PR ready to merge is theirs; D508).
  if (i.keepItem?.at === "you") {
    const yours = i.keepItem.yours?.trim();
    if (yours && !BARE_STOP.test(yours)) return { state: "needs_you", needs: "keep", waitsFor: namedQuestion(yours, card, lang, i.keepName), since };
    // D1286: no words, nothing to answer: how the task itself stands says it.
  }
  if (i.keepItem?.at === "ready" && i.keepItem.pr) return { state: "needs_you", needs: "ready", waitsFor: fill(w.keepReady, { pr: prShort(i.keepItem.pr) }), since };

  // 2b. D1161: the person has it in their own terminal: not done, not stopped, and it asks nothing.
  if (card.terminal) return { state: "waiting", wait: { name: w.terminal, whole: true }, since: card.terminal.at };

  // 2c. D1164: it kept stopping and the person left it stopped: a rest, never asked about again by itself.
  if (leftStopped(card, i.away)) return { state: "stopped", left: true, since };

  // 3. D508: a finished task whose PR is open is not done. Ready is the person's; anything else is
  //    a named thing that comes back by itself (CI, a reviewer).
  if (card.attention === "done" || card.attention === "done_claimed") {
    const pr = prGoesOn(card.prs);
    if (pr) {
      const asked = pr.pr.merge; // D1159: a merge the person asked for says itself, not the PR's phase
      const line = (asked?.state === "stopped" ? refusalSaid(asked.refusal, lang) : asked && fill(w.merges, { pr: prShort(pr.pr.pr) })) || prLine(pr.said, pr.pr.pr, lang);
      return pr.stands === "needs"
        ? { state: "needs_you", needs: "ready", waitsFor: line, since }
        : { state: "waiting", wait: { name: line, ...(asked ? { whole: true as const } : prWait(pr.said, pr.pr.pr, lang)) }, since };
    }
    return { state: "done", since };
  }
  if (card.attention === "failed") return { state: "failed", since };

  // 4. A question put off until later: it waits on the clock, then asks again.
  if (ask && later) return { state: "waiting", wait: { name: namedQuestion(ask, card, lang, i.keepName), back: later }, since };

  // 5. A live turn (or a queued start): working. A question above it wins. D661's invariant:
  //    a turn that ended leaves working at once, so `working` needs an active residency (`hot`,
  //    `provisioning` while resuming a parked session, or `offline` during a short reconnect blip
  //    before offlineTimer transitions to blocked/unreachable); working/warm and working/parked are rests.
  //    `provisioning` and `offline` are only a moment: a card left there by a process that died
  //    before it could ask, resume or set the grace's blocked state is a rest, never 在做 for ever.
  if (card.attention === "queued") return { state: "working", since };
  const quiet = i.now - Date.parse(card.updatedAt || card.openedAt);
  const staleRest = Number.isFinite(quiet) && quiet >= STOPPED_AFTER_MS;
  if (card.attention === "working" && (card.residency === "hot" || (!staleRest && (card.residency === "provisioning" || card.residency === "offline")))) return { state: "working", since };

  // 5a. D712: the person answered it and it is carrying that answer out (a Go, a reply, a hold it
  //     carries on with), even before its next turn starts: it is at work, never a rest. The fact is
  //     set by the registry at decision_resolved and cleared by its next report or a state that
  //     stops it, so it can never go stale into 在做 (a warm rest has no `acting`).
  if (card.acting) return { state: "working", since };

  // 5b'. D1153: its rounds are paused: a person's pause is theirs, never a stop that asks.
  if (card.rounds?.paused && card.attention !== "needs_you") return { state: "waiting", wait: { name: w.paused, whole: true }, since };

  // 5b. A task in rounds between rounds: the next round is the named thing that comes back.
  if (i.keepItem?.at === "rest" || card.rounds?.nextAt) {
    return { state: "waiting", wait: { name: w.nextRound, ...(i.waiter?.reason && !i.waiter.limit ? { says: String(i.waiter.reason) } : {}), ...(card.rounds?.nextAt ? { back: card.rounds.nextAt } : {}) }, since };
  }

  // 6. A named wait that comes back by itself.
  const bridgeWho = i.bridge?.who?.trim();
  if (bridgeWho || i.bridge) return { state: "waiting", wait: { name: fill(w.bridge, { who: bridgeWho || "agent" }), ...(bridgeWho ? { what: fill(w.what.bridge, { who: bridgeWho }) } : { long: true as const }) }, since };
  const reason = String(card.reason ?? "");
  if (reason.startsWith("device:asleep:")) return { state: "waiting", wait: { name: w.asleep, whole: true }, since };
  // D1165: its last session won't end. For a while that passes by itself; after it, the person can end it there.
  if (reason.startsWith("device:closing:")) {
    const on = reason.slice("device:closing:".length);
    const device = on === "local" ? w.home : on;
    const quiet = i.now - Date.parse(card.updatedAt || card.openedAt);
    if (Number.isFinite(quiet) && quiet >= DEVICE_AFTER_MS) return { state: "needs_you", needs: "stopped", waitsFor: fill(w.closingLong, { device }), since };
    return { state: "waiting", wait: { name: fill(w.closing, { device }), whole: true }, since };
  }
  if (reason.startsWith("device:unreachable:")) {
    const device = reason.slice("device:unreachable:".length) || "";
    const quiet = i.now - Date.parse(card.updatedAt || card.openedAt);
    if (Number.isFinite(quiet) && quiet >= DEVICE_AFTER_MS) return { state: "needs_you", needs: "blind", waitsFor: fill(w.awayFix, { device }), since };
    return { state: "waiting", wait: { name: fill(w.away, { device }), whole: true }, since };
  }
  // D1230: that computer's browser can't start, and only the person can mend it: theirs at once.
  if (reason.startsWith("browser:mend:")) return { state: "needs_you", needs: "stopped", waitsFor: fill(w.browser, { device: reason.slice("browser:mend:".length) }), since };
  if (i.waiter) {
    const limit = i.waiter.limit as { harness?: string } | undefined;
    if (limit?.harness) return { state: "waiting", wait: { name: fill(w.limit, { agent: limit.harness }), what: fill(w.what.limit, { agent: harnessName(limit.harness) }), ...((at) => (at ? { back: at } : {}))(i.waiter.at) }, since };
    const named = bareWait(String(i.waiter.reason ?? ""));
    const back = i.waiter.nextLookAt ?? i.waiter.at;
    // D1214: a program on its own computer, its tests or a build, just seen still going: that is work, never a stop.
    // Who started it isn't known, so it is said only as what the task waits for.
    if (named && watchesOwnProgram(i.waiter.check, card.place) && seenRunning(i.waiter, i.now)) {
      const n = longRun(i.waiter.armedAt, i.now);
      return { state: "working", wait: { name: fill(n ? w.ownRunLong : w.ownRun, { what: named, n: String(n) }), back }, since };
    }
    // D1270: the time is in the words, so it isn't said again beside them.
    if (named && i.waiter.github?.said) return { state: "waiting", wait: { name: fill(w.github, { what: named.replace(/[。.]$/, ""), at: i.waiter.github.said }), says: String(i.waiter.reason) }, since };
    if (named) return { state: "waiting", wait: { name: fill(w.timer, { what: named }), says: String(i.waiter.reason), back, ...(i.waiter.nextLookAt ? { look: true as const } : {}) }, since };
    return { state: "waiting", wait: { name: w.genericWait }, since };
  }

  // 7. D645 B1: no computer could read GitHub. A blind wait still waits inside its half hour; after
  //    it, it is the person's, with the fix.
  const blind = card.githubBlind;
  if (blind) {
    const quiet = i.now - Date.parse(blind.since);
    const device = blind.device || blind.home || "";
    const fix = blind.home ? fill(w.blindFix, { device, home: blind.home }) : w.blindNoHome;
    const wait = { name: fill(w.blind, { device }), blind: true, whole: true, fix } satisfies TruthWait;
    if (Number.isFinite(quiet) && quiet >= BLIND_AFTER_MS) return { state: "needs_you", needs: "blind", waitsFor: `${wait.name} ${fix}`.trim(), wait, since };
    return { state: "waiting", wait, since };
  }

  // 8. Blocked with nothing named: a rest, said as stopped. D1286: it is the person's only with something to
  //    answer or do, in words: the step read from its record that is theirs (D1214), or, while nobody has read
  //    whose step it is, what its own report says it is stuck on. A task that said nothing asks nothing, however
  //    long it rests: Ducter asks it (next-step.ts).
  if (card.pendingDecision && !card.pendingDecision.offer && !later) return { state: "needs_you", needs: "stopped", ...stoppedLine(card, i.now, w), since };
  if ((card.attention === "needs_you" || card.attention === "blocked") && (card.attention === "needs_you" || !(quiet < STOPPED_AFTER_MS))) {
    const theirs = i.next ? i.next.yours?.trim() : card.lastReport?.state === "blocked" ? firstSentence(card.lastReport.summary ?? "", 120) : "";
    if (theirs) return { state: "needs_you", needs: "stopped", waitsFor: theirs, since };
  }
  return { state: "stopped", since };
}

export interface TruthItemFacts {
  taskId?: string;
  keepId?: string;
  routineId?: string;
  decisionId?: string;
  askId?: string;
  callId?: string;
  waiterId?: string;
  persona?: string;
  projectKey?: string;
  projectGroup?: "none" | "computer";
  line?: string;
  attrs?: TruthItem["attrs"];
  doneToday?: boolean;
}

/** One OnHandTruth item from a derived state plus which row it is. */
export function truthItem(truth: TaskTruth, facts: TruthItemFacts = {}): TruthItem {
  return { ...truth, ...facts };
}

/**
 * The board's one computed state: every task, a Keep's item, a paused routine, every partner's ask,
 * a live call and a task-less wait, by the one function above. `doneToday` uses the person's day.
 */
export interface OnHandTruthInput {
  now: number;
  /** The person's local day, "YYYY-MM-DD". */
  day: string;
  tasks: TaskCard[];
  keeps?: { id: string; title: string; life: string; /** D1153: one task following one thing: its row is its own, never named by a Keep. */ follows?: true; pausedWhy?: string; pausedBy?: "user" | "partner" | "system"; routineId?: string; projectKey?: string; items?: Pick<KeepItem, "taskId" | "at" | "yours" | "pr" | "said">[]; persona?: string }[];
  asks?: { persona: string; decisionId: string; question: string; at: string; keepId?: string; routineId?: string; title?: string }[];
  calls?: { callId: string; state: string; persona?: string; since?: string; name?: string }[];
  waiters?: { waiterId: string; taskId?: string; reason?: string; state?: string; persona?: string }[];
  waiterOf?: (taskId: string) => Pick<WaiterView, "reason" | "limit" | "check" | "event" | "nextLookAt" | "at" | "github"> | undefined;
  bridgeOf?: (taskId: string) => { who?: string } | undefined;
  subjectOf?: (taskId: string) => { state: SubjectState; line?: string } | undefined;
  keepItemOf?: (taskId: string) => Pick<KeepItem, "at" | "yours" | "pr" | "said"> | undefined;
  mendingOf?: (taskId: string) => boolean;
  awayOf?: (taskId: string) => boolean;
  nextOf?: (taskId: string) => TruthInput["next"];
  owedOf?: (taskId: string) => string | undefined;
  asOf?: number;
  at?: string;
}

const stateBuckets = {
  working: "working",
  needs_you: "needsYou",
  waiting: "waiting",
  stopped: "stopped",
  done: "done",
  failed: "failed",
} as const satisfies Record<Exclude<TruthState, "ended">, keyof Omit<OnHandTruthLite, "asOf" | "at">>;

interface OnHandTruthLite {
  needsYou: TruthItem[];
  working: TruthItem[];
  waiting: TruthItem[];
  stopped: TruthItem[];
  done: TruthItem[];
  failed: TruthItem[];
  asOf: number;
  at: string;
}

/** A task counts today by the same rule every surface uses (D310): done on the person's local day. */
export function doneToday(at: string | undefined, day: string): boolean {
  if (!at) return true;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return true;
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const dd = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${dd}` === day;
}

/** Whose step a resting task's is, as `truthOf` takes it: looked up only for one that rests. */
export const nextIn = (c: Pick<TaskCard, "taskId" | "attention">, of: OnHandTruthInput["nextOf"]): Pick<TruthInput, "next"> => {
  const next = c.attention === "blocked" || c.attention === "needs_you" ? of?.(c.taskId) : undefined;
  return next ? { next } : {};
};

export function onHandTruth(i: OnHandTruthInput): OnHandTruthLite {
  const out: OnHandTruthLite = { needsYou: [], working: [], waiting: [], stopped: [], done: [], failed: [], asOf: i.asOf ?? 0, at: i.at ?? new Date(i.now).toISOString() };
  const keepByTask = new Map<string, { id: string; title: string; follows?: true; item: Pick<KeepItem, "at" | "yours" | "pr" | "said"> }>();
  for (const k of i.keeps ?? []) for (const it of k.items ?? []) keepByTask.set(it.taskId, { id: k.id, title: k.title, ...(k.follows ? { follows: true as const } : {}), item: it });

  for (const c of i.tasks) {
    if (c.imported || c.heldUnder) continue;
    // Issue #293: a task that ended (put down or superseded) is not a board row. It is left out
    // before it can land in a list or a count; the card's own `truth` still says `ended`.
    if (c.attention === "dropped" || c.attention === "superseded") continue;
    const held = keepByTask.get(c.taskId);
    const t = truthOf({
      now: i.now,
      card: c,
      ...(held ? { keepItem: held.item, ...(held.follows ? {} : { keepName: held.title }) } : {}),
      ...(i.waiterOf?.(c.taskId) ? { waiter: i.waiterOf(c.taskId) } : {}),
      ...(i.bridgeOf?.(c.taskId) ? { bridge: i.bridgeOf(c.taskId) } : {}),
      ...(i.subjectOf?.(c.taskId) ? { subject: i.subjectOf(c.taskId) } : {}),
      ...(i.mendingOf?.(c.taskId) ? { mending: true } : {}),
      ...(i.awayOf?.(c.taskId) ? { away: true } : {}),
      ...nextIn(c, i.nextOf),
      ...((x) => (x ? { owed: x } : {}))(i.owedOf?.(c.taskId)),
    });
    if (t.state === "ended") continue;
    const item = truthItem(t, {
      taskId: c.taskId,
      ...(held && !held.follows ? { keepId: held.id } : {}),
      ...(c.projectKey ? { projectKey: c.projectKey } : {}),
      ...(c.projectGroup ? { projectGroup: c.projectGroup } : {}),
      ...(c.gist?.text ? { line: c.gist.text } : {}),
      ...(c.holders?.length ? { attrs: c.holders } : {}),
      ...(t.state === "done" ? { doneToday: doneToday(c.updatedAt, i.day) } : {}),
    });
    out[stateBuckets[t.state]].push(item);
  }

  // D312: another partner's own open question is on On hand too; the home knows every one.
  for (const a of i.asks ?? []) {
    if (out.needsYou.some((x) => x.decisionId === a.decisionId || (a.keepId && x.keepId === a.keepId))) continue;
    const line = a.question?.trim() && !BARE_STOP.test(a.question.trim()) ? a.question.trim() : a.title ? fill(words(W, langOf({ title: a.title })).askWaiting, { title: a.title }) : a.question;
    out.needsYou.push(truthItem({ state: "needs_you", needs: "question", waitsFor: line, since: a.at }, { askId: a.decisionId, decisionId: a.decisionId, persona: a.persona, line, ...(a.keepId ? { keepId: a.keepId } : {}), ...(a.routineId ? { routineId: a.routineId } : {}) }));
  }

  // D650 (B11): a routine Ducter paused needs a decision; its own words are the line. A person's
  // pause is not an ask.
  for (const k of i.keeps ?? []) {
    if (k.life !== "paused" || k.pausedBy === "user" || k.pausedBy === "partner" || !k.pausedWhy) continue;
    if (out.needsYou.some((x) => x.keepId === k.id || (k.routineId && x.routineId === k.routineId))) continue;
    out.needsYou.push(truthItem({ state: "needs_you", needs: "routine", waitsFor: k.pausedWhy, since: undefined }, { keepId: k.id, ...(k.routineId ? { routineId: k.routineId } : {}), line: k.pausedWhy, ...(k.projectKey ? { projectKey: k.projectKey } : {}), ...(k.persona ? { persona: k.persona } : {}) }));
  }

  // A live call is work the person is in; one waiting for Go is the person's.
  for (const c of i.calls ?? []) {
    if (!["waiting", "calling", "talking", "question"].includes(c.state)) continue;
    if (c.state === "question") {
      const line = c.name ? fill(words(W, langOf({ title: c.name })).callWaiting, { name: c.name }) : words(W, langOf({ title: "" })).callWaitingAny;
      out.needsYou.push(truthItem({ state: "needs_you", needs: "question", waitsFor: line, since: c.since }, { callId: c.callId, persona: c.persona }));
    }
    else out.working.push(truthItem({ state: "working", since: c.since }, { callId: c.callId, persona: c.persona }));
  }

  // A wait of no task: it is a named thing that comes back.
  for (const w of i.waiters ?? []) {
    if (w.taskId || w.state !== "armed") continue;
    const reason = String(w.reason ?? "").trim();
    out.waiting.push(truthItem({ state: "waiting", wait: { name: reason || "Waiting for it to come back." } }, { waiterId: w.waiterId, persona: w.persona, line: reason }));
  }

  return out;
}

/** The snapshot's four counts, from the one truth: needs-you, working, waiting, done today. */
export function countsOfTruth(t: Pick<OnHandTruthLite, "needsYou" | "working" | "waiting" | "done">): { needs_you: number; working: number; waiting: number; done_today: number } {
  return {
    needs_you: t.needsYou.length,
    working: t.working.length,
    waiting: t.waiting.length,
    done_today: t.done.filter((x) => x.doneToday !== false).length,
  };
}
