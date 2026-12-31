// On hand as a workspace (D216): one list on every screen. The phone, the side pane beside the
// conversation and the whole screen all draw the same rows, and only the room changes. What a row
// says is one budget, decided in row-says.ts (D1152): one mark, one title, one time, one sentence and
// at most three facts. Density grows with use: the find field from ten tasks, by project from two projects,
// keys and selection only where a keyboard and a pointer are.
import { scrollerOf, seatOf } from "./ask-fold.tsx";
import { mergeOffer } from "./refusal.tsx";
import { copyKeyTitle } from "./autofill.tsx";
import { handsetAskLine } from "./handset.tsx";
import { cantClause } from "./cant.tsx";
import { Fragment, type ComponentChildren } from "preact";
import { memo } from "preact/compat";
import { useResting } from "./alive.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { autoAskLead, KeepPageView, K, openKeep } from "./keep.tsx";
import { still } from "./nav.ts";
import { wideNow } from "./fold.ts";
import { autosOnDuty, bgRunning, callEnded, cutAtWord, helperGlance, isLent, looseMatch, type Bodies, type HelperWork, type KeepSheet, type LogEvent, type PartnerAsk, type Place, type ProjectChange, type TruthAttr, type TruthItem } from "@ducter/protocol";
import { blocksOf, type Block } from "@ducter/protocol/src/transcript.ts";
import { sayable, proofLabel } from "@ducter/protocol/src/say.ts";
import { A, usageKey } from "./app.ts";
import { isGoing } from "./going.tsx";
import { FoundPast, foundPast } from "./find-past.tsx";
import type { TableLang } from "./i18n.ts";
import { Btn, ChipButton, Chev, Facts, Field, IconBtn, MoreButton, PlusMark, TaskLink } from "./controls.tsx";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { SB, sidebarStands, sidebarView, TodoSheet } from "./sidebar.tsx";
import { RowBody, RowMark, TaskMark } from "./row.tsx";
import { partnerHere, rowSays, rowTip, signOf, usualProject } from "./row-says.ts";
import { carrierOf, roundIds, SB_WAY_MAX, wayFold, wayOrder } from "./sidebar-model.ts";
import { openPast } from "./past.tsx";
import { seeDraft } from "./finds.tsx";
import { openDid } from "./did.tsx";
import { ago, clock, day, harnessName, spoken, when } from "./format.ts";
import { CallRow } from "./phone.tsx";
import { attention, canDraft, canIntegrate, canMerge, cantOf, endable, ended, finished, harnessOf, headlineEvidence, heldBy, LANE, leftStopped, ownRun, placeOf, projectGroupOf, projectNameOf, projectOf, reasonOf, reportOf, title, truthNow, type DecisionState, type Task } from "./store.ts";
import { nameOf, nameWords, wholeTitle } from "./task-name.tsx";
import { liveRow, liveWords, rowWords, shortTitle, StepMark } from "./transcript.tsx";
import { mendBrowser } from "./set-land.ts";
import { browserHeldOn, computerName, deviceWait, manyComputers, replacesReason } from "./where.ts";
import { Avatar, DecideRow, stateLabel } from "./views.tsx";
import { BrandMark } from "./brand.tsx";
import { askFold, TF, TodoCard, todoCounts, TodoFold, todoGroupName, TS } from "./todos.tsx";
import { openPile, PileBlock, pileTaken } from "./pile.tsx";
import { openHand } from "./handover.tsx";
import type { PileView } from "@ducter/protocol";
import { HandBlock } from "./handover.tsx";
import { waitsSince } from "@ducter/protocol/src/wait-time.ts";
import { comesOf, GoOn, Groove, heldStands, limitAt, limitState, longWait, untilLine, WaitBubble, waitCaption, waitedWords, waitLine, waitSaid } from "./work.tsx";
import { isNewResult, lookedAt, statusOf, type Status } from "./seen.ts";
import { PartnerMark } from "./partners.tsx";
import { boardGroups, finishedGroup, foldedRows, groupCount, markOf, type Aside, type BoardGroup, type MemberRow } from "./groups-view.ts";
import { askMarkAll } from "./ask-guard.ts";
import { answersInRow, askGo, defaultable, goOnAllDefaults } from "./ask-row.ts";
import { linesOfPart } from "./asks.tsx";

import { AwayX, FinishedActs, finishedMenu, runFinished, useSwipeAway, type Finished } from "./away.tsx";
import type { WaitCause } from "@ducter/protocol/src/truth.ts";
import { ensureSteps, failedReport, Outcome, PeekPicture, peekSaid, peekTask, saidOf, stepsOf, StuckActs, stuckClause, stuckOf, turnStart, useTick } from "./onhand-brief.tsx";
import { healthLine, reviewLine } from "./past.tsx";
import { hasPR, PrLine, prFacts, prPhaseWords, prRowOf, prWords } from "./onhand-pr.tsx";
import { prOf, prSaid } from "@ducter/protocol/src/pr-state.ts";
import { readBy, readCompact, type By } from "./arrange-kept.ts";
import { ArrangeMenu, arrangeShown, BulkBar, FilterControl, FilterLine, filterCount, LIST_FROM, ListBoard, listRows, roundsAsOne, setCompact, SortControl, taskMatches, truthState, ViewsControl, type ListSection } from "./onhand-list.tsx";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import { IS_APPLE } from "./keys-label.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** Where the list is drawn: the phone's page, the pane beside the conversation or the whole screen. */
export type Room = "phone" | "side" | "full";

// ---------- what a row says ----------

const isStep = (b: Bodies["task_event"]) => b.role === "tool" || (b.role === "assistant" && (!!b.text?.trim() || !!b.thinking?.length));

/** The task's latest step or words: the newest one this client holds, else the card's (D216). */
export function latestOf(task: Task): LogEvent | undefined {
  let held: LogEvent | undefined;
  for (let i = task.events.length - 1; i >= 0; i--) {
    const e = task.events[i]!;
    if (e.kind === "task_event" && isStep(e.body as Bodies["task_event"])) {
      held = e;
      break;
    }
  }
  const card = task.card?.latest;
  return held && (!card || held.seq >= card.seq) ? held : card;
}

const stepCache = new WeakMap<LogEvent, Block[]>();
/** What a working task is on now: the mark of its latest step and the step in words (the
 *  transcript's own words, D210), or the agent's latest words. */
export function nowLine(task: Task): { mark: string; words: string; code: string; bad?: boolean } | undefined {
  const ev = latestOf(task);
  if (!ev) return undefined;
  let blocks = stepCache.get(ev);
  if (!blocks) stepCache.set(ev, (blocks = blocksOf(harnessOf(task), [ev], true)));
  const b = blocks.at(-1);
  if (b?.k === "voice") return { mark: "", words: b.text.split("\n")[0]!, code: "" };
  if (b?.k !== "steps") return undefined;
  const l = b.lines.at(-1);
  if (!l) return undefined;
  if (l.k === "group") return { mark: l.rows.at(-1)!.step?.kind ?? "other", words: liveWords(blocks), code: "" };
  const [words, code] = b.live ? liveRow(l.row) : rowWords(l.row);
  const bad = l.row.outcome === "error";
  return { mark: bad ? "error" : (l.row.step?.kind ?? "thought"), words, code, bad };
}

/** D633: the line that settled an outside thing, when it is the task's last step: its row and
 *  head say this, not the report it wrote before the thing ended. */
export function settledLine(task: Task): string | undefined {
  const b = task.card?.latest?.body;
  const raw = b?.raw as { settled?: { text?: string } } | undefined;
  return b?.role === "system" && raw?.settled?.text ? raw.settled.text : undefined;
}

/** D1260: it stopped and didn't say what for. What is known of its pull request answers that, in the row's own sentence. */
export const unsaidStop = (task: Task): string => prTrouble(task) || t("onhand.wait.unsaid");
/** The home's line of why a task stopped (D661), with what is known in the place of "didn't say"; "" when it has none. */
export function stopSaid(task: Task): string {
  const truth = task.card?.truth;
  return truth?.needs === "stopped" ? (truth.unsaid && prTrouble(task)) || (truth.waitsFor?.trim() ?? "") : "";
}

/** The second line of a row: what it is on, waits for, asks, or came to. */
export function storyOf(task: Task): { mark?: string; words: string; code?: string; tone?: "needs" | "failed" | "said" } {
  const a = attention(task);
  if (isLent(task.card) && a === "blocked") return { words: t("term.state") }; // D1161
  if (leftStopped(task) || (a === "blocked" && heldBy(task) && truthNow(task)?.needs !== "stopped")) return { words: t("subject.left") }; // D1164
  const r = reportOf(task);
  // D661 (private research, 2026-11-27 §3.3 rule 4): core's one person-language line for the latest report;
  // the raw report is shown only behind 它说 / It said when no gist exists yet.
  const gist = task.card?.gist?.text?.trim();
  // D645 (private research, 2026-11-27 §3.7, B1): no computer could read GitHub for it; after its quiet the
  // row says so, with the fix (install gh there, or read it on the home).
  const blind = task.card?.githubBlind;
  if (blind && (a === "blocked" || a === "working" || a === "queued") && Date.now() - Date.parse(blind.since) >= 30 * 60_000)
    return { words: t("onhand.github.blind", blind.device || blind.home || "", blind.home || blind.device || "") };
  if (a === "needs_you") {
    const d = A.S.pendingDecision(task.id);
    // D539: a copy card says what it copies where, in the reader's words. D661 turn 2: the one
    // truth's line wins — a stopped task says its fact and its own choices, never a bare question;
    // a real question names its object.
    const q = d?.stalled?.what || (d?.copyKey ? copyKeyTitle(d) : d?.handset ? handsetAskLine(d) : "") || stopSaid(task) || task.card?.truth?.waitsFor || d?.question || r?.questions?.[0]?.text || gist || (r?.summary ? sayable(r.summary, A.readerLang(task)) : "");
    return { words: q || stateLabel(a), tone: "needs" };
  }
  if (a === "blocked") {
    // D661 turn 2: a stopped task that needs the person says its fact (how long, and that it did
    // not say), never the old bare question; its Continue / Put down are the row's own choices.
    const stop = stopSaid(task);
    if (stop) return { words: stop, tone: "needs" };
    // D382: a question put off: when it asks again, and what.
    const later = A.S.pendingDecision(task.id);
    if (later?.later) return { words: t("later.row", soon(later.later), later.said || later.question) };
    // D1280: what is left is theirs, though no question stands: the row says so, never only what else it waits for.
    if (task.card?.truth?.wait?.yours) return { words: t("wait.yours", task.card.truth.wait.yours) };
    // D261: a wait always says what it waits for: its waiter, the state's reason, what the task
    // last reported, or that it stopped without saying (true, and worth a look).
    const w = A.S.waiterFor(task.id);
    // D297: whose limit it waits for, in the viewer's own words.
    if (w?.limit) return { words: t("limit.line", harnessName(w.limit.harness)) };
    if (w?.reason?.trim()) return { words: waitSaid(w) };
    const why = reasonOf(task);
    if (why && !why.startsWith("report:") && !why.endsWith("by user")) return { words: deviceWait(why) ?? replacesReason(why) ?? why };
    // D656: a wait set while the task was still at work has no reason on its state yet; the
    // message it sent is the fact that says who it waits on.
    const sent = A.S.bridgeWaitFor(task.id);
    if (sent) return { words: t("onhand.wait.agent", sent.to || sent.agent || "") };
    const said = r?.summary?.trim() ? sayable(r.summary.trim().split("\n")[0], A.readerLang(task)) : "";
    if (gist) return { words: gist };
    return said ? { words: t("onhand.said", said), tone: "said" } : { words: unsaidStop(task) };
  }
  if (a === "working" || a === "queued") {
    const run = ownRun(task);
    if (run) return { words: run };
    const u = A.S.untilOf(task);
    if (u) return { words: untilLine(u) };
    // D498 (D152): what it is on, in a sentence: this turn's latest line of saidOf (its own words, or
    // the steps it took without words as one gist), never a bare command; a step that didn't work
    // keeps the quiet ink (it went on). Before this turn holds a step: the turn's start in words.
    const said = saidOf(task, turnStart(task)).at(-1);
    if (said?.k === "voice") {
      const silent = silentFor(task);
      if (silent) return { words: silent };
    }
    if (said) return { mark: said.bad ? "error" : said.k === "voice" ? "" : said.k, words: said.words };
    // No live step yet: the last report's gist is the person-language line (never a raw summary here).
    if (gist) return { words: gist };
    return { words: task.card?.turnAt && task.events.some((e) => e.kind === "task_event") ? t("onhand.turn.fresh") : stateLabel(a) };
  }
  // D633: the last word about it was the outside thing ending: its row says that, not the
  // report written while it still waited.
  const settled = settledLine(task);
  if (settled) return { words: settled };
  const failed = a === "failed";
  // D1154: what it had reported before it broke is not why.
  if (failed && r && !failedReport(task)) return { words: stuckClause(stuckOf(task)), tone: "failed" };
  // D472: a task that couldn't start says why in its row too (the page's own words, cant.tsx).
  const cant = failed ? cantOf(task) : undefined;
  if (cant) return { words: cantClause(cant), tone: "failed" };
  if (gist) return { words: gist, ...(failed ? { tone: "failed" as const } : {}) };
  const ev = r && !failed ? headlineEvidence(task.evidence.length ? task.evidence : r.evidence) : undefined;
  const first = r ? sayable(r.summary.split("\n")[0], A.readerLang(task)) : undefined;
  // The report's own words are the task's, not the partner's: 它说 / It said, in the muted ink.
  if (first) return { words: t("onhand.said", first), tone: "said" };
  return { words: (ev && proofLabel(ev, A.readerLang(task))) || stateLabel(a), ...(failed ? { tone: "failed" as const } : {}) };
}

/** D1280: its last words are a bridge while they are fresh. With nothing after them for five minutes they no longer say
 *  what it does now, so how long it has been quiet is said instead (research/350: none of seven such was right). */
export const SILENT_MS = 5 * 60_000;
function silentFor(task: Task, now = Date.now()): string {
  const m = Math.floor((now - (stepsOf(task).at(-1)?.at ?? now)) / 60_000);
  return m * 60_000 < SILENT_MS ? "" : m < 60 ? t("row.silent", m) : t("row.silent.h", Math.floor(m / 60));
}

/** How long it has been at it ("12 分钟"), or when it last changed ("3 分钟前"). */
export function timeOf(task: Task, now = Date.now()): string {
  const a = attention(task);
  if (a === "working" || a === "queued") {
    const at = turnStart(task); // D498 (D210): this turn's time, never since the task opened
    if (!Number.isFinite(at)) return "";
    const m = Math.max(0, Math.floor((now - at) / 60_000));
    return m < 1 ? t("time.now") : m < 60 ? t("time.min", m) : t("time.hour", Math.floor(m / 60));
  }
  return ago(A.L, task.card?.updatedAt, now);
}

// ---------- D261: quiet waits, the next look, the project lens ----------

/** A wait nothing has changed on for a day folds away under the fresh ones. */
export const QUIET_MS = 24 * 3600_000;
export function quietWait(task: Task, now = Date.now()): boolean {
  if (attention(task) !== "blocked" || !task.card?.updatedAt) return false;
  let at = Date.parse(task.card.updatedAt);
  const w = A.S.waiterFor(task.id);
  if (w?.changes && w.lastLookAt) at = Math.max(at, Date.parse(w.lastLookAt));
  return Number.isFinite(at) && now - at >= QUIET_MS;
}

/** D467: how long a wait with nothing to bring it back may sit before it is the person's to look at. */
export const STOPPED_AFTER = 30 * 60_000;
/** When a task last changed: its card's time or its newest event's, whichever is later. */
function lastChange(task: Task): number {
  const at = Math.max(Date.parse(task.card?.updatedAt ?? "") || 0, Date.parse(task.events.at(-1)?.ts ?? "") || 0);
  return at || NaN;
}
/** D467: a wait nothing will bring back on its own (no waiter of any kind, no question asked for
 *  later, not a computer that will wake): it stopped, and it is the person's to look at. It stands
 *  in 等你 with 接着做 and 放下, never under 在等. */
export function stoppedWait(task: Task, now = Date.now()): boolean {
  if (attention(task) !== "blocked" || isLent(task.card) || leftStopped(task)) return false;
  // D796 (issue #387): when core has said where the task stands (D661), that is the answer, and
  // the client never second-guesses it with a rule of its own. A wait core named (a PR on CI or a
  // reviewer, the next round, an answer put off, another agent, a computer, a blind read in its
  // half hour) comes back by itself: never a stop. A stop core already aged is one. Only a fresh
  // stop is aged here, by the same clock, because the snapshot is older than now.
  const truth = truthNow(task);
  if (truth?.state === "waiting") return false;
  if (truth?.state === "needs_you") return truth.needs === "stopped";
  if (A.S.pendingDecision(task.id)?.later || A.S.waiterFor(task.id)) return false;
  // D467 round 4: a computer that said it was going to sleep comes back by itself; one that went
  // away without a word needs someone to turn it on, once it has been away a while.
  if (/^device:(asleep|closing):/.test(reasonOf(task))) return false; // D1165: a session still ending ends by itself
  // D656: a task that asked another agent and waits for its answer has something that will
  // bring it back (the answer arrives into the task): not a stop, even after half an hour.
  if (A.S.bridgeWaitFor(task.id)) return false;
  const at = lastChange(task);
  return Number.isFinite(at) && now - at >= STOPPED_AFTER;
}
/** D1286: a stop that is the person's: the home says there is something in it to answer or do. Any other is only stopped. */
export const stopIsYours = (x: Task, now = Date.now()): boolean => stoppedWait(x, now) && (needsUnderTruth(x) ?? true);
/** D539: a group's part as its row reads it: a stop that is the person's is 等你, the same as the
 *  task's own row (stopIsYours). */
function memberAttention(id: string) {
  const t = A.S.tasks.get(id);
  if (!t) return undefined;
  return stopIsYours(t) ? "needs_you" : attention(t);
}
/** D467: finished on today's local date, done (or done and being checked): 今天做完 lists these. */
export function doneToday(task: Task, now = Date.now()): boolean {
  const a = attention(task);
  if (a !== "done" && a !== "done_claimed") return false;
  const at = lastChange(task);
  return Number.isFinite(at) && new Date(at).toDateString() === new Date(now).toDateString();
}
/** D467: a lens's tasks by where On hand stands them: the stopped waits and the failed ones go to
 *  等你; 在等 keeps the rest; 今天做完 is today only, what finished before folds under it. */
export function boardParts(lanes: Task[][], now = Date.now()) {
  const waiting = lanes[LANE.waiting]!;
  const left = lanes[LANE.done]!.filter(leftStopped); // D1164: the person left it stopped: a rest of its own
  const done = lanes[LANE.done]!.filter((x) => !leftStopped(x));
  // D473, D471: what Ducter is mending right now is at work, never the person's yet.
  const mending = [...done, ...waiting].filter((x) => !!mendingOf(x));
  if (A.S.onHand?.truth) {
    // D915: under core's truth its needs-you list (the count) says what stands in 等你,
    // and only it: a look on this device never moves a stop out of a count that still counts it,
    // and a failure (core's own list, not counted) stands with what finished on its day.
    const needs = (x: Task) => !mending.includes(x) && needsUnderTruth(x) === true;
    const stopped = waiting.filter(needs);
    const ready = done.filter(needs);
    const onDay = (x: Task) => {
      const at = lastChange(x);
      return !Number.isFinite(at) || new Date(at).toDateString() === new Date(now).toDateString();
    };
    const rest = done.filter((x) => !mending.includes(x) && !ready.includes(x));
    const prWait = rest.filter((x) => isLent(x.card) || !!prRowOf(x)?.stands); // D1161: or in the person's terminal
    const failed = rest.filter((x) => attention(x) === "failed");
    const today = [...rest.filter((x) => doneToday(x, now) && !prWait.includes(x)), ...failed.filter(onDay)];
    const earlier = [...rest.filter((x) => attention(x) !== "failed" && !doneToday(x, now) && !prWait.includes(x)), ...failed.filter((x) => !onDay(x))];
    return { stopped, ready, failed: [] as Task[], mending, waiting: [...waiting.filter((x) => !stopped.includes(x) && !mending.includes(x)), ...prWait], today, earlier, left };
  }
  // D517: a stop, a failure or a PR to merge the person has opened since it last changed leaves 等你:
  // the stop waits with the rest, the failure stands with what finished on its day, the PR waits.
  const stopped = waiting.filter((x) => stoppedWait(x, now) && !mending.includes(x) && !looked(x));
  const failed = done.filter((x) => attention(x) === "failed" && !mending.includes(x) && !looked(x));
  const seenFailed = done.filter((x) => attention(x) === "failed" && !mending.includes(x) && looked(x));
  const onToday = (x: Task) => {
    const at = lastChange(x);
    return !Number.isFinite(at) || new Date(at).toDateString() === new Date(now).toDateString();
  };
  // D508: a finished task whose PR is open is not done: ready to merge stands in 等你 (the merge is
  // the person's), any other open phase waits in 在等; only merged or closed is done.
  const pr = (x: Task) => (mending.includes(x) ? undefined : isLent(x.card) ? "waiting" : prRowOf(x)?.stands); // D1161: or it is in the person's terminal
  const ready = done.filter((x) => pr(x) === "needs" && !looked(x));
  const prWait = done.filter((x) => pr(x) === "waiting" || (pr(x) === "needs" && looked(x)));
  const today = [...done.filter((x) => doneToday(x, now) && !pr(x)), ...seenFailed.filter(onToday)];
  const earlier = [...done.filter((x) => attention(x) !== "failed" && !doneToday(x, now) && !pr(x)), ...seenFailed.filter((x) => !onToday(x))];
  return { stopped, ready, failed, mending, waiting: [...waiting.filter((x) => !stopped.includes(x) && !mending.includes(x)), ...prWait], today, earlier, left };
}

/** D517: a stop, a failure or a PR to merge the person opened on this device after it last changed. A
 *  question is never "looked": it leaves 等你 when it is answered. */
export function looked(task: Task): boolean {
  return attention(task) !== "needs_you" && lookedAt(task.id, task.card?.updatedAt);
}

/** The fold of what finished: "you've seen" only when every row in it was opened on this device (D1276). */
export const foldWords = (tasks: Task[], others = 0): string => t(!others && tasks.every(looked) ? "onhand.done.seen" : "onhand.done.more", tasks.length + others);

/** D915: under core's truth (undefined without one), whether a task stands in its
 *  needs-you list: the list itself, unless the stream has moved past the task's card, when its live
 *  word is newer than the snapshot (the Mac's needsUnderTruth says the same). */
export function needsUnderTruth(x: Task | undefined): boolean | undefined {
  const truth = A.S.onHand?.truth;
  if (!truth || !x) return undefined;
  // The stream moved past the card: its live word is newer than the snapshot's list.
  if (x.card?.truth && !truthNow(x)) return attention(x) === "needs_you";
  return truth.needsYou.some((i) => i.taskId === x.id);
}

/** D517: a task that stands in 等你: it asks, or (until looked at) it stopped, didn't work out, or its
 *  PR can merge. Ducter mending it is at work, not the person's yet. */
export function waitsForYou(x: Task, now = Date.now()): boolean {
  const under = needsUnderTruth(x); // D915: under core's truth, its list says it
  if (under !== undefined) return under;
  const a = attention(x);
  if (a === "needs_you") return true;
  if (mendingOf(x) || looked(x)) return false;
  return a === "failed" || stoppedWait(x, now) || prRowOf(x)?.stands === "needs";
}

/** D1122 (D1028 (2)): on its way: at work, waiting on a named thing (its PR's CI, a reviewer, a clock),
 *  mended by Ducter, or its round done with the person still in it; never one that waits for the
 *  person. The Mac's `onTheWay`. */
export function onTheWay(x: Task): boolean {
  if (waitsForYou(x) || leftStopped(x)) return false;
  const a = attention(x);
  return a === "working" || a === "queued" || a === "blocked" || !!mendingOf(x) || !!prRowOf(x) || isGoing(x) || isLent(x.card);
}

/** D1122: what is wrong with a task's open PR, in the person's words: failed checks and whether anyone is on
 *  them (D1260), a conflict, changes asked for; "" when nothing is. */
export function prTrouble(x: Task): string {
  const p = prOf(x.card?.prs);
  if (!p || p.state !== "open" || p.letGo) return "";
  const s = prSaid(p);
  return s.phase === "failing" || s.phase === "conflict" || s.phase === "changes" ? prWords(x, s) : "";
}

/** D1234: at work right now, by the row's own mark, which reads the home's truth: the one reading the rows,
 *  the counts and the head's sentence share. The Mac's
 *  `atWork`. */
export const isAtWork = (x: Task): boolean => signOf(x) === "working";

/** D1234: the rows of 进行中 that were at work since this page was opened, one set per surface. A row that
 *  stops working stays in sight, saying what it waits for, until the page is left. */
export const workSeen = { board: new Set<string>(), sidebar: new Set<string>() };
if (typeof document === "object")
  document.addEventListener?.("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    workSeen.board.clear();
    workSeen.sidebar.clear();
  });

/** D1234: whether 进行中's fold leaves a task in sight: only what waits goes under it. */
export function staysInSight(x: Task, seen: Set<string>): boolean {
  if (isAtWork(x)) seen.add(x.id);
  return seen.has(x.id) || isGoing(x) || !!prTrouble(x);
}

/** D1234: the Autos at work on a round now, in a lens, each with that round (its newest). A round that waits
 *  for the person is a row of its own, in 等你. */
export function autosAtWork(lens: string, lanes = lensLanes(lens)): { keep: KeepSheet; task: Task }[] {
  const keeps = A.S.onHand?.keeps ?? [];
  const rounds = roundIds(keeps);
  const now = lanes.flat().filter((x) => rounds.has(x.id) && isAtWork(x) && !waitsForYou(x));
  return keeps.flatMap((keep) => {
    const mine = now.filter((x) => keep.taskIds.includes(x.id)).sort((a, b) => (b.card?.openedAt ?? "").localeCompare(a.card?.openedAt ?? ""));
    return mine[0] ? [{ keep, task: mine[0] }] : [];
  });
}

/** D1122: what is on its way in a project ("" all of them): what the head counts and 进行中 lists. */
export function onTheWayIn(lens: string, lanes = lensLanes(lens)): Task[] {
  const rounds = roundIds(A.S.onHand?.keeps ?? []);
  return lanes.slice(0, 4).flat().filter((x) => !rounds.has(x.id) && onTheWay(x));
}

/** How many are on their way, as 进行中 counts them: its tasks, the Autos at work now (D1234), and the calls
 *  and loose waits with no task that stand with them. lanes: the whole board's, for the sidebar, which no
 *  group or filter of the board narrows. */
export function wayCount(lens: string, lanes = lensLanes(lens)): number {
  const loose = looseIn(lens) ? A.S.armedWaiters().filter((w) => !w.taskId).length + liveCallsIn(lens).length : 0;
  return onTheWayIn(lens, lanes).length + autosAtWork(lens, lanes).length + loose;
}
const CALL_LIVE = ["waiting", "calling", "talking", "question"];
const liveCallsIn = (lens: string) => (looseIn(lens) ? (A.S.onHand?.calls ?? []).filter((c) => CALL_LIVE.includes(c.state)) : []);

/** D517: where a group card stands: 等你 when a part waits for the person, else its parts' first lane. D1257: a
 *  part that came back with its pull request still open is on its way, as its own row would be. */
export function groupLaneOf(lanes: Task[][]) {
  return (id: string) => {
    const at = lanes.findIndex((l) => l.some((x) => x.id === id));
    const task = at >= 0 ? A.S.tasks.get(id) : undefined;
    if (task && waitsForYou(task)) return LANE.needs;
    return task && at === LANE.done && onTheWay(task) ? LANE.waiting : at;
  };
}

/** The group cards of a board narrowed to a lens. */
export function groupsOn(lens: string, lanes = lensLanes(lens)) {
  // D1257: an open task folded under the row of the work it checks is counted on its group's card.
  const asideOf = (id: string): Aside | undefined => {
    const x = A.S.tasks.get(id);
    if (!x?.card?.heldUnder || !["working", "queued", "blocked"].includes(attention(x)) || leftStopped(x) || A.S.awayNow.has(id) || A.S.onHand?.away?.includes(id)) return undefined;
    if (L.source || filterCount(L.tfilter, "") > 0 || (lens && lensOf(x) !== lens)) return undefined;
    const as = x.card.role?.as;
    return { as: as === "review" || as === "test" ? as : "other", attention: attention(x) };
  };
  return boardGroups(A.S.onHand?.groups?.filter((g) => !A.S.awayNow.has(g.id) && (!L.group || L.group === g.id)), groupLaneOf(lanes), memberAttention, undefined, asideOf);
}

/** D517: the person's one count's items, from one source: the Dock and app badge, the conversation's
 *  line, a partner's number in the list of partners and On hand's head all count these, and On hand
 *  draws each of them under 等你. A lens counts its tasks; all (and Other) the questions of no task too. */
export function needsYouItems(lens = "", now = Date.now()): NeedItem[] {
  const truth = A.S.onHand?.truth;
  if (truth) {
    // D661 (private research, 2026-11-27 §3.3): core's needs-you list is the one answer. Never add an item it
    // does not hold: the strip, the Dock badge and the rows must name the same work.
    const items = truthInLens(truth.needsYou, lens);
    const out: NeedItem[] = [];
    const inLine = new Set<string>();
    // D915: a task counts by its own newest word (needsUnderTruth), in the list's
    // order, then any task on this lens's board the stream has just made ask; one the stream moved
    // on from leaves the count with its row.
    const onBoard = lensLanes(lens).flat();
    const taskIds = new Set<string>();
    for (const it of items) if (it.taskId && needsUnderTruth(A.S.tasks.get(it.taskId)) && onBoard.some((x) => x.id === it.taskId)) taskIds.add(it.taskId);
    for (const x of onBoard) if (needsUnderTruth(x)) taskIds.add(x.id);
    // A stopped line counts once: a group with a part in needs-you is its own card, and its parts
    // stand aside (D385, D517).
    for (const g of groupsOn(lens)) {
      if (![...g.ids].some((id) => taskIds.has(id))) continue;
      for (const id of g.ids) inLine.add(id);
      const first = [...g.ids].map((id) => A.S.tasks.get(id)).find(Boolean);
      out.push({ partner: first ? A.taskPartner(first) : DEFAULT_PARTNER, key: `g:${g.g.id}`, groupId: g.g.id });
    }
    for (const id of taskIds) {
      if (inLine.has(id)) continue;
      const task = A.S.tasks.get(id);
      if (task) out.push({ partner: A.taskPartner(task), key: `t:${id}`, taskId: id });
    }
    if (!looseIn(lens)) return out;
    const answered = (id?: string) => !!id && A.S.decisions.get(id)?.resolved !== undefined;
    // An open question of the partner's own that this device holds is drawn as its own card: an
    // Auto's or a routine's item is that question when one asks for it, and a question asked
    // after the snapshot (the stream ahead of it) counts too, so the count and the cards agree.
    const live = A.S.partnerDecisions().filter((d) => d.src?.kind !== "plan");
    const routineOf = (it: TruthItem) => it.routineId ?? (it.keepId ? A.S.onHand?.keeps?.find((k) => k.id === it.keepId)?.routineId : undefined);
    const askOf = (it: TruthItem) => {
      const r = routineOf(it);
      // Its own question first: an Auto with two open at once has two cards, never the first one twice (D1114).
      const own = live.find((d) => d.decisionId === (it.decisionId ?? it.askId));
      return own ?? live.find((d) => (!!it.keepId && d.keep?.id === it.keepId) || (!!r && d.routineId === r));
    };
    const drawn = new Set<string>();
    for (const it of items) {
      if (it.taskId) continue; // counted above, by its own word
      if (answered(it.decisionId ?? it.askId)) continue; // answered here, the snapshot behind
      const partner = it.persona || DEFAULT_PARTNER;
      const line = { ...(it.waitsFor || it.line ? { line: it.waitsFor || it.line } : {}), ...(it.needs ? { need: it.needs } : {}) };
      const d = it.callId || it.waiterId ? undefined : askOf(it);
      if (d) {
        if (!drawn.has(d.decisionId)) out.push({ partner, key: `d:${d.decisionId}`, decisionId: d.decisionId, ...(it.keepId ? { keepOf: it.keepId } : {}), ...line });
        drawn.add(d.decisionId);
        continue;
      }
      if (it.askId && it.keepId) out.push({ partner, key: `a:${it.askId}`, askId: it.askId, decisionId: it.decisionId, keepOf: it.keepId, ...line });
      else if (it.keepId) out.push({ partner, key: `k:${it.keepId}`, keepId: it.keepId, ...line });
      else if (it.routineId) out.push({ partner, key: `r:${it.routineId}`, routineId: it.routineId, ...line });
      else if (it.askId) out.push({ partner, key: `a:${it.askId}`, askId: it.askId, ...line });
      else if (it.decisionId) out.push({ partner, key: `d:${it.decisionId}`, decisionId: it.decisionId, ...line });
      else if (it.callId) out.push({ partner, key: `c:${it.callId}`, callId: it.callId });
      else if (it.waiterId) out.push({ partner, key: `w:${it.waiterId}`, waiterId: it.waiterId });
    }
    const shown = A.S.persona || A.partnerShown || DEFAULT_PARTNER;
    for (const d of live) if (!drawn.has(d.decisionId) && !items.some((i) => (i.decisionId ?? i.askId) === d.decisionId)) out.push({ partner: shown, key: `d:${d.decisionId}`, decisionId: d.decisionId });
    return out;
  }
  const l = lensLanes(lens);
  const parts = boardParts(l, now);
  const out: NeedItem[] = [];
  const inLine = new Set<string>();
  for (const g of groupsOn(lens, l)) {
    if (!g.stopped) continue;
    for (const id of g.ids) inLine.add(id);
    const first = [...g.ids].map((id) => A.S.tasks.get(id)).find(Boolean);
    out.push({ partner: first ? A.taskPartner(first) : DEFAULT_PARTNER, key: `g:${g.g.id}`, groupId: g.g.id });
  }
  for (const x of [...l[LANE.needs]!, ...parts.stopped, ...parts.ready, ...parts.failed]) {
    if (attention(x) === "failed" && inLine.has(x.id)) continue; // a part of a stopped line is the line's
    out.push({ partner: A.taskPartner(x), key: `t:${x.id}`, taskId: x.id });
  }
  if (looseIn(lens)) {
    const shown = A.S.persona || A.partnerShown || DEFAULT_PARTNER;
    for (const d of A.S.partnerDecisions()) out.push({ partner: shown, key: `d:${d.decisionId}`, decisionId: d.decisionId });
    for (const a of A.otherAsks()) out.push({ partner: a.persona, key: `a:${a.decisionId}`, askId: a.decisionId });
  }
  return out;
}

/** D915: the count's items of no task, by the card that draws each: the partner's own
 *  open questions (their decision cards), another partner's (its ask row), and the rest (an Auto's
 *  item, a question this device holds no card for). Without core's truth, the old lists. */
export function needsLoose(): { partnerDs: ReturnType<typeof A.S.partnerDecisions>; otherAs: ReturnType<typeof A.otherAsks>; looseNeeds: NeedItem[] } {
  if (!A.S.onHand?.truth) return { partnerDs: A.S.partnerDecisions().filter((d) => d.src?.kind !== "plan"), otherAs: A.otherAsks(), looseNeeds: [] };
  const open = new Map(A.S.partnerDecisions().map((d) => [d.decisionId, d]));
  const shown = A.S.persona || A.partnerShown || DEFAULT_PARTNER;
  const partnerDs: ReturnType<typeof A.S.partnerDecisions> = [];
  const otherAs: ReturnType<typeof A.otherAsks> = [];
  const looseNeeds: NeedItem[] = [];
  for (const it of needsYouItems("")) {
    if (it.taskId || it.groupId) continue;
    const id = it.decisionId ?? it.askId;
    const d = id ? open.get(id) : undefined;
    if (d) {
      if (d.src?.kind !== "plan") partnerDs.push(d); // D385: a plan card shows inside its group's card
      continue;
    }
    if (id && A.manyPartners() && it.partner !== shown && A.partners?.some((p) => p.id === it.partner)) {
      otherAs.push({ persona: it.partner, decisionId: id, question: it.line ?? "", at: "" });
      continue;
    }
    if (it.callId || it.waiterId) continue; // a call stands with the calls, a wait with the waits
    looseNeeds.push(it);
  }
  return { partnerDs, otherAs, looseNeeds };
}

/**
 * D1154: the buttons of a row that asks, answered where it stands. A recommended choice that can be
 * undone is the main one, in its own words, with 回复… beside it; anything that sends, pays, fills, merges
 * or can't be undone, or that holds more to read, only opens (`answersInRow` decides by the ask's own fields).
 * Reply… opens the card's own field under the row.
 */
function AskActs({ d, about, onOpen }: { d?: DecisionState; about: string; onOpen: () => void }) {
  const open = <Btn kind="secondary" size="sm" label={t("needs.keep.open")} about={about} onClick={onOpen} />;
  if (!d || !answersInRow(d)) return open;
  const go = askGo(d);
  return (
    <>
      <Btn answers={d} kind="secondary" size="sm" label={go} about={go.endsWith("…") ? spoken(A.L, d.goLabel, about) : about} onClick={() => A.decide(d.decisionId, "go")} />
      <Btn answers={d} kind="text" size="sm" label={t("decision.reply")} about={about} onClick={() => (A.replyOpen.add(d.decisionId), A.changed())} />
    </>
  );
}

/** Reply…'s field, the card's own, across the row. */
const AskReply = ({ d, about }: { d: DecisionState; about: string }) => (
  <div class="ask-reply">
    <DecideRow d={d} about={about} sm dflt={false} />
  </div>
);
export const replying = (d: DecisionState | undefined): d is DecisionState => !!d && A.replyOpen.has(d.decisionId);

/** D1154: what asks and is no task's: the partner's own question, another partner's, an Auto's. The same
 *  row as a task that asks: whose it is, what is asked, and its buttons. */
function AskRow({ id, name, persona, ask, d, onOpen, acts }: { id: string; name: string; persona?: string; ask: string; d?: DecisionState; onOpen: () => void; acts?: ComponentChildren }) {
  return (
    <div class="ocards">
      <div class="task-row k-needs fixes" data-ask={id}>
        <button type="button" class="tr-main" onClick={onOpen}>
          <RowMark k="needs" />
          <span class="tr-tx">
            <span class="tr-1">
              <span class="t">{name}</span>
              {persona && <PartnerMark persona={persona} />}
            </span>
            <span class="tr-2">
              <span class="tr-say needs two">{ask}</span>
            </span>
          </span>
        </button>
        {replying(d) ? <AskReply d={d} about={name} /> : <span class="tr-acts fix">{acts ?? <AskActs d={d} about={name} onOpen={onOpen} />}</span>}
      </div>
    </div>
  );
}

/** The partner's own question: opened where it was asked, or an Auto's on its page. */
function openOwnAsk(d: DecisionState) {
  if (d.keep) return openKeep(d.keep.id);
  if (d.draft && d.findId) return seeDraft(d.findId); // D403: the written reply is in its find's card
  A.flash = d.decisionId;
  A.go({ name: "conv" });
}
const ownAsk = (d: DecisionState) => ({ name: d.keep?.title ?? A.speakerFor().name, ask: d.said || autoAskLead(d) || d.question });
function OwnAskRow({ d }: { d: DecisionState }) {
  return <AskRow id={d.decisionId} {...ownAsk(d)} d={d} onOpen={() => openOwnAsk(d)} />;
}

/** D1288: what asks and is no thing's, for the land: the rows above, as data. `not`: an Auto whose question a thing has already. */
export function askedOfNoThing(not: ReadonlySet<string>): { key: string; name: string; ask: string; open: () => void }[] {
  const { partnerDs, otherAs, looseNeeds } = needsLoose();
  return [
    ...partnerDs.filter((d) => !d.keep || !not.has(d.keep.id)).map((d) => ({ key: d.decisionId, ...ownAsk(d), open: () => openOwnAsk(d) })),
    ...otherAs.map((a) => ({ key: a.decisionId, name: A.partners?.find((p) => p.id === a.persona)?.name ?? "", ask: a.question, open: () => A.switchPartner(a.persona) })),
    ...looseNeeds.flatMap((it) => ((k) => (k && not.has(k) ? [] : [{ key: it.key, ...needOf(it) }]))(it.keepId ?? it.keepOf)),
  ];
}

/** Another partner's question: opened in its conversation. */
function OtherAskRow({ a }: { a: PartnerAsk }) {
  const p = A.partners?.find((x) => x.id === a.persona);
  return p ? <AskRow id={a.decisionId} name={p.name} persona={p.id} ask={a.question} onOpen={() => A.switchPartner(p.id)} /> : null;
}

function needOf(it: NeedItem) {
  const k = (A.S.onHand?.keeps ?? []).find((x) => x.id === (it.keepId ?? it.keepOf) || (!!it.routineId && x.routineId === it.routineId));
  const paused = !!k && k.life === "paused" && it.need === "routine";
  const p = A.partners?.find((x) => x.id === it.partner);
  const open = () => {
    if (k) return openKeep(k.id);
    if (p && p.id !== (A.S.persona || A.partnerShown)) A.switchPartner(p.id);
    A.go({ name: "conv" });
  };
  return { k, paused, open, name: k?.title ?? p?.name ?? A.speakerFor().name, ask: (paused ? it.line || k!.pausedWhy || t("needs.keep.paused") : it.line) || t("needs.ask.generic") };
}

/** D915: an item of 等你 this device holds no question for: an Auto's, opened on its page; else the
 *  partner's. A routine Ducter paused offers 恢复 / Resume first. */
function NeedRow({ it }: { it: NeedItem }) {
  const { k, paused, name, ask, open: onOpen } = needOf(it);
  const busy = !!k && A.acting(`keep:${k.id}:resume`);
  return (
    <AskRow
      id={askRowId(it)}
      name={name}
      ask={ask}
      onOpen={onOpen}
      acts={
        paused ? (
          <>
            <Btn kind="secondary" size="sm" busy={busy} label={busy ? t("keep.act.resuming") : t("keep.resume")} about={name} onClick={() => A.keepAction(`keep:${k!.id}:resume`, k!.id, { action: "resume" })} />
            <Btn kind="text" size="sm" label={t("needs.keep.open")} about={name} onClick={onOpen} />
          </>
        ) : undefined
      }
    />
  );
}

/** D535: one item of the person's one count, and where it lives: a stopped line, a task, the
 *  partner's own question (its card in the conversation), another partner's (On hand's 等你), a
 *  Keep's item or a paused routine. */
export type NeedItem = { partner: string; key: string; taskId?: string; groupId?: string; keepId?: string; routineId?: string; decisionId?: string; askId?: string; callId?: string; waiterId?: string; line?: string; need?: string; keepOf?: string };

/** D473, D471: a failure or a stop Ducter is mending right now: its newest event is a repair under
 *  way (not the partner's rethink, which may still ask the person). Said on its row in the words
 *  the task's steps use ("第一次没开起来，我又开了一次"). */
export function mendingOf(task: Task): Pick<Bodies["mend"], "cls" | "how" | "name"> | undefined {
  const a = attention(task);
  if (a !== "failed" && a !== "blocked") return undefined;
  // What streamed since the card first; else the home's word on the card (a client that just connected).
  for (let i = task.events.length - 1; i >= 0; i--) {
    const e = task.events[i]!;
    if (e.kind === "task_state" || e.kind === "report") return undefined;
    if (e.kind === "mend") {
      const b = e.body as Bodies["mend"];
      return b.state === "going" && b.rung !== "rethink" ? b : undefined;
    }
  }
  return task.card?.mending;
}

/** D473: a repair under way, in the words of the task's steps. */
export function mendWords(b: Pick<Bodies["mend"], "cls" | "how" | "name">): string {
  if (b.cls === "stall") return t("note.mend_stall");
  return t(`note.mend_${b.how ?? "reopen"}`, b.name ?? "");
}

/** A time of day, with its day only when it isn't today. */
export function soon(iso: string, now = Date.now()): string {
  return day(A.L, iso, now) === day(A.L, new Date(now).toISOString(), now) ? clock(iso) : when(A.L, iso, now);
}

/** When a wait comes back, always said as a return: "back at 21:31", "back tomorrow 8:11" (21:31 回来,
 *  明天 8:11 回来); a bare clock time beside the others read as when it last moved (D1154). */
export function backAt(iso: string, now = Date.now()): string {
  return t(day(A.L, iso, now) === day(A.L, new Date(now).toISOString(), now) ? "onhand.wait.next" : "onhand.wait.day", soon(iso, now));
}

/** When a wait comes, where a time is really known, and how far along to it (the small ring); else how long it has
 *  waited (D1280): a look Ducter will take is no promise. The waiter's own times, never a model. */
export function waitNext(w: ReturnType<typeof A.S.waiterFor>, now = Date.now()): { text: string; frac: number } {
  if (!w) return { text: "", frac: 0 };
  if (w.limit) {
    const at = Date.parse(w.at ?? ""), from = Date.parse(w.armedAt ?? "");
    return { text: limitState(w, now), frac: Number.isFinite(at) && Number.isFinite(from) && at > from ? Math.min(1, Math.max(0, (now - from) / (at - from))) : 0 };
  }
  const known = comesOf(w);
  const at = Date.parse(known ?? "");
  if (!(at > now)) return { text: waitedWords(w, now), frac: 0 };
  const from = Date.parse(w.armedAt ?? "");
  return { text: backAt(known!, now), frac: Number.isFinite(from) && at > from ? (now - from) / (at - from) : 0 };
}

/** D498 (D427, D394): a task in rounds between rounds, each its own fact (D291): paused; else its
 *  health when it isn't on time; else a review's standing; else the last round's own line. */
export function roundsLine(r: NonNullable<NonNullable<Task["card"]>["rounds"]>): string[] {
  if (r.paused) return [t("og.paused")];
  if (r.health) return healthLine(r.health);
  if (r.reviews) return reviewLine(r.reviews);
  const l = r.last;
  if (l) return [l.line || t(`og.run.${l.state}`)];
  return [];
}

/** D498: a task in rounds at its right edge: this round's time while one runs, else when the next
 *  one comes (or that it is paused). */
export function roundsBeat(task: Task, r: NonNullable<NonNullable<Task["card"]>["rounds"]>, running: boolean, now = Date.now()): string {
  if (running) return timeOf(task, now) === t("time.now") ? t("onhand.rounds.started") : t("onhand.rounds.now", timeOf(task, now));
  if (r.paused) return t("onhand.rounds.paused");
  return r.nextAt && Date.parse(r.nextAt) > now ? t("onhand.rounds.next", soon(r.nextAt, now)) : "";
}

/** What comes next for a waiting task, in one line, for the opened task's head: when it comes back,
 *  or, with nothing to come back for, when it last moved (D291: one thought, not two joined). */
export function taskNext(task: Task, now = Date.now()): string {
  if (attention(task) !== "blocked") return "";
  const s = waitNext(A.S.waiterFor(task.id), now).text || (quietWait(task, now) ? t("onhand.wait.since", ago(A.L, task.card?.updatedAt, now)) : "");
  return !A.L.style.cased || !s ? s : s[0]!.toUpperCase() + s.slice(1);
}

/** D297: waiting tasks on the same account's limit (the agent, on its computer, D1165), two or more, as one group (the earliest wait first). */
export function groupLimits(tasks: Task[]): { key: string; harness: string; tasks: Task[]; w: NonNullable<ReturnType<typeof A.S.waiterFor>> }[] {
  const by = new Map<string, { key: string; harness: string; tasks: Task[]; w: NonNullable<ReturnType<typeof A.S.waiterFor>> }>();
  for (const x of tasks) {
    const w = A.S.waiterFor(x.id);
    if (!w?.limit) continue;
    const key = usageKey(w.limit.harness, x.card?.place.device);
    const g = by.get(key) ?? { key, harness: w.limit.harness, tasks: [], w };
    g.tasks.push(x);
    // The group says the account's reset: a known one over a next try.
    if (w.limit.resetKnown && !g.w.limit?.resetKnown) g.w = w;
    by.set(key, g);
  }
  return [...by.values()].filter((g) => g.tasks.length >= 2);
}

/** D297: one account's limit, one line over its tasks: the small ring toward the reset, whose limit
 *  and when, and that they carry on together. Each task stays its own row under it. */
function LimitGroup({ g, room }: { g: ReturnType<typeof groupLimits>[number]; room: Room }) {
  const next = waitNext(g.w);
  const at = limitAt(g.w);
  const name = harnessName(g.harness);
  const on = g.tasks[0]!.card?.place.device;
  const there = on && usageKey(g.harness, on) !== g.harness ? computerName(on) : undefined;
  const known = g.w.limit?.resetKnown && at;
  const words = there ? (known ? t("limit.group.on", name, there, soon(at)) : t("limit.group.unknown.on", name, there)) : known ? t("limit.group", name, soon(at)) : t("limit.group.unknown", name);
  return (
    <div class="limit-group" role="group" aria-label={words}>
      <p class="limit-head">
        <Ring frac={next.frac} />
        <span class="w">{words}</span>
        <span class="n">{t("limit.group.n", g.tasks.length)}</span>
      </p>
      <Rows tasks={g.tasks} room={room} />
    </div>
  );
}

/** D1280: a thing three or more of these tasks wait for by their own records, as the home found it, with only
 *  the tasks that stand in this section. The limit has its own group, which knows when it ends. */
export function groupCauses(tasks: Task[]): { cause: WaitCause; tasks: Task[] }[] {
  return (A.S.onHand?.truth?.causes ?? [])
    .filter((c) => c.kind !== "limit")
    .map((cause) => ({ cause, tasks: tasks.filter((x) => cause.tasks.includes(x.id)) }))
    .filter((g) => g.tasks.length >= 3);
}

export function causeWords(c: WaitCause): string {
  if (c.kind === "pr") return ((n) => (c.what ? t("wait.cause.pr", n, c.what) : t("wait.cause.pr.bare", n)))(c.key.split("#").at(-1)!);
  return c.kind === "device" ? t("wait.cause.device", computerName(c.what)) : t("wait.cause.check", c.what);
}

function CauseGroup({ g, room }: { g: ReturnType<typeof groupCauses>[number]; room: Room }) {
  const words = causeWords(g.cause);
  return (
    <div class="limit-group" role="group" aria-label={words}>
      <p class="limit-head cause">
        <span class="w">{words}</span>
        <span class="n">{g.cause.mend ? t(`wait.cause.${g.cause.mend}`) : t("wait.cause.n", g.tasks.length)}</span>
      </p>
      <Rows tasks={g.tasks} room={room} cause={g.cause.key} />
    </div>
  );
}

/** A small ring: how far along a wait's interval is. */
const Ring = ({ frac }: { frac: number }) => {
  const f = Math.max(0, Math.min(1, frac));
  const a = f * 2 * Math.PI;
  const x = 6 + 3.6 * Math.sin(a), y = 6 - 3.6 * Math.cos(a);
  return (
    <svg class="wring" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.5" />
      {f >= 0.999 ? <circle cx="6" cy="6" r="3.6" class="fill" /> : f > 0 && <path class="fill" d={`M6 6V2.4A3.6 3.6 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`} />}
    </svg>
  );
};

/**
 * D654 (private research, 2026-11-27 §3.2): the lens key a task is under, read from core's card. A repository
 * is one project however many folders and computers it has; a folder with no remote is its own.
 * A task of no project stands under 不在项目里 / Not in a project, or 电脑上的事 / On your computers
 * when it is an errand or machine set-up.
 */
export const OTHER = "~";
export const COMPUTERS = "~computers";
export const lensOf = (task: Task) => projectOf(task) || (projectGroupOf(task) === "computer" ? COMPUTERS : OTHER);
export const lensName = (key: string) =>
  key === OTHER ? t("onhand.other") : key === COMPUTERS ? t("onhand.computers") : (A.S.onHand?.projectList?.find((p) => p.key === key)?.name ?? key);

const LENS = "ducter.onhand.lens";
export function readLens(): string {
  try {
    return localStorage.getItem(LENS) ?? "";
  } catch {
    return "";
  }
}
export function setLens(key: string) {
  try {
    if (key) localStorage.setItem(LENS, key);
    else localStorage.removeItem(LENS);
  } catch {}
  L.focus = "";
  L.walked = false;
  A.changed();
}

export type LensGroup = { key: string; name: string; place?: Place; tasks: Task[]; where?: string[]; pinned?: boolean; order?: number; hidden?: boolean; aliases?: string[] };
/**
 * The board's projects, in core's order (`OnHand.projectList`: pinned, then the person's drag order,
 * else what needs the person first and the most recent activity). The names and flags come from core;
 * nothing here reads a folder name.
 */
export function lensGroups(): LensGroup[] {
  const b = A.S.board();
  const plist = A.S.onHand?.projectList ?? [];
  const byKey = new Map(plist.map((p) => [p.key, p]));
  const out: LensGroup[] = [];
  const at = new Map<string, number>();
  let other: LensGroup | undefined;
  let computers: LensGroup | undefined;
  for (const lane of b.lanes.slice(0, 4))
    for (const task of lane) {
      const k = lensOf(task);
      if (k === OTHER || k === COMPUTERS) {
        const g = k === OTHER ? (other ??= { key: OTHER, name: t("onhand.other"), tasks: [] }) : (computers ??= { key: COMPUTERS, name: t("onhand.computers"), tasks: [] });
        g.tasks.push(task);
        continue;
      }
      let i = at.get(k);
      if (i === undefined) {
        const p = byKey.get(k);
        at.set(k, (i = out.push({ key: k, name: p?.name || projectNameOf(task) || k, tasks: [] }) - 1));
      }
      const g = out[i]!;
      const pl = placeOf(task);
      if (!g.place && (pl.kind === "repo" || pl.kind === "folder")) g.place = pl;
      g.tasks.push(task);
    }
  // A folder added by hand shows before its first task; a project with no task and no add is no row.
  for (const p of plist) {
    if (at.has(p.key) || !p.added) continue;
    at.set(p.key, out.push({ key: p.key, name: p.name, place: p.place, tasks: [] }) - 1);
  }
  // D471: a project is a place work lives. One whose every task never started there (its folder
  // missing on that computer) is not one yet: its tasks stand under All, where their fix is.
  for (let i = out.length - 1; i >= 0; i--) {
    const g = out[i]!;
    if (g.tasks.length && g.tasks.every((x) => attention(x) === "failed" && !!cantOf(x))) out.splice(i, 1);
  }
  // D654: where it lives (one repo on many computers is one project) and how it was set.
  for (const g of out) {
    const p = byKey.get(g.key);
    if (p) {
      g.pinned = p.pinned;
      g.order = p.order;
      g.hidden = p.hidden;
      g.aliases = p.aliases;
      if (manyComputers() && p.devices?.length) g.where = p.devices;
    }
    if (!g.where && manyComputers()) {
      const ids: string[] = [];
      const add = (pl: Place) => {
        if (pl.kind !== "repo" && pl.kind !== "folder") return;
        const id = A.placeComputer(pl);
        if (!ids.includes(id)) ids.push(id);
      };
      for (const x of g.tasks) add(placeOf(x));
      // An older home sends the folders added by hand without keys: their places still count.
      for (const p of A.S.onHand?.projects ?? []) if ((p.key || p.name) === g.key) add(p.place);
      const home = (A.devices ?? []).find((d) => d.home)?.id;
      ids.sort((a, b) => Number(b === home || b === "local") - Number(a === home || a === "local"));
      g.where = ids.map((id) => computerName(id));
    }
  }
  const needsHere = (g: LensGroup) => g.tasks.some((x) => attention(x) === "needs_you" || attention(x) === "failed" || stopIsYours(x));
  // The person hid this project: its tasks still count under All and needs-you; it shows again the
  // moment something there needs the person.
  const shown = out.filter((g) => !g.hidden || needsHere(g));
  // D654: core sends the order (pinned, the person's drag order, else needs-you then the most
  // recent activity). An older home has no projectList: keep its urgency order.
  if (plist.length) {
    const at = new Map(plist.map((p, i) => [p.key, i]));
    shown.sort((a, b) => (at.get(a.key) ?? Number.MAX_SAFE_INTEGER) - (at.get(b.key) ?? Number.MAX_SAFE_INTEGER));
  }
  if (other) shown.push(other);
  if (computers) shown.push(computers);
  return shown;
}
/** D341: where the board's bound tasks come from: a filter over any project, never a project row. */
export type SourceGroup = { key: string; name: string; kind: string; tasks: Task[] };
export function sourceGroups(): SourceGroup[] {
  const out = new Map<string, SourceGroup>();
  for (const lane of A.S.board().lanes.slice(0, 4))
    for (const task of lane) {
      const s = task.card?.source;
      if (!s) continue;
      const key = `src:${s.source}`;
      let g = out.get(key);
      if (!g) {
        const v = TS.frame?.sources.find((x) => x.id === s.source);
        out.set(key, (g = { key, name: s.kind === "github" ? "GitHub" : (v?.name ?? "Obsidian"), kind: s.kind, tasks: [] }));
      }
      g.tasks.push(task);
    }
  return [...out.values()];
}
/** Offered from two groups (one project with errands beside it is already two kinds of work). */
export const lensOn = (groups: LensGroup[]) => groups.length >= 2;
/** The lens kept on this device, if that project is still there; else all. */
export function currentLens(groups: LensGroup[]): string {
  const k = readLens();
  return k && lensOn(groups) && groups.some((g) => g.key === k) ? k : "";
}
/** What All tasks is narrowed to, in words: a group's name, or a project's ("" the whole of it). */
export function narrowedTo(): string {
  const g = L.group ? A.S.onHand?.groups?.find((x) => x.id === L.group) : undefined;
  if (g) return g.name;
  const k = currentLens(lensGroups());
  return k ? lensName(k) : "";
}
/** Back to the whole of All tasks; whether it was narrowed. */
export function wholeTasks(): boolean {
  if (!narrowedTo()) return false;
  L.group = "";
  setLens("");
  return true;
}
A.wholeTasks = wholeTasks;
/** 全部任务 / All tasks, whole, from anywhere (the sidebar's first row). */
export function goAllTasks() {
  if (K.open) K.open = "";
  wholeTasks();
  A.go({ name: "onhand", ...(A.route.name !== "conv" && A.route.full ? { full: true } : {}) });
}
/** How many tasks are open: each waits for the person or is on its way; an Auto counts while it works (D1234). */
export function atHandCount(): number {
  const rounds = roundIds(A.S.onHand?.keeps ?? []);
  return A.S.board().lanes.slice(0, 4).flat().filter((x) => waitsForYou(x) || (!rounds.has(x.id) && onTheWay(x))).length + autosAtWork("", A.S.board().lanes).length;
}
/** The lanes narrowed to the lens, before 来自 / From: the count says "1 of 9" against this. */
export const lensLanesAll = (lens: string): Task[][] => {
  // D966: a group's head in the sidebar narrows the board to its tasks, as a project's does.
  const g = L.group ? A.S.onHand?.groups?.find((x) => x.id === L.group) : undefined;
  if (L.group && !g) L.group = "";
  const inG = g ? new Set(g.members.flatMap((m) => ("taskId" in m ? [m.taskId] : []))) : undefined;
  return A.S.board()
    .lanes.slice(0, 4)
    .map((l) => l.filter((x) => (inG ? inG.has(x.id) : !lens || lensOf(x) === lens)));
};
/** The lanes narrowed to the lens and the one filter (来自 / From, a dimension of it). */
export const lensLanes = (lens: string): Task[][] =>
  lensLanesAll(lens).map((l) => l.filter((x) => (!L.source || `src:${x.card?.source?.source ?? ""}` === L.source) && taskMatches(x, L.tfilter)));
/** Only all, and the two no-project lenses, hold what belongs to no task: the partner's own asks,
 *  task-less waits, calls. */
export const looseIn = (lens: string) => !lens || lens === OTHER;
/** D661 (private research, 2026-11-27 §3.3): the snapshot's lists narrowed to a lens. "" is all; a project by
 *  its key; D654's two no-project lenses keep their own: Computers is the errands and machine
 *  set-ups (projectGroup "computer"), Other is everything else with no key. */
export function truthInLens(items: TruthItem[], lens: string): TruthItem[] {
  if (!lens) return items;
  if (lens === COMPUTERS) return items.filter((i) => !i.projectKey && i.projectGroup === "computer");
  if (lens === OTHER) return items.filter((i) => !i.projectKey && i.projectGroup !== "computer");
  return items.filter((i) => i.projectKey === lens);
}

/**
 * D677: what a project's ＋ opens the new task with: the place of its latest task there (or the
 * folder added by hand), without that task's own base, so the repository's default branch is
 * picked; and the agent that did the latest task there. Pure, for the tests.
 */
export function projectStart(g: Pick<LensGroup, "place" | "tasks">): { place?: Place; harness?: string } {
  const latest = [...g.tasks]
    .filter((x) => ["repo", "folder"].includes(placeOf(x).kind))
    .sort((a, b) => (b.card?.updatedAt ?? "").localeCompare(a.card?.updatedAt ?? ""))[0];
  const p = latest ? placeOf(latest) : g.place;
  const place: Place | undefined =
    p?.kind === "repo" ? { kind: "repo", device: p.device, repoPath: p.repoPath } : p?.kind === "folder" ? { kind: "folder", device: p.device, path: p.path } : undefined;
  const harness = latest ? harnessOf(latest) : undefined;
  return { ...(place ? { place } : {}), ...(harness ? { harness } : {}) };
}

/** The strip's four counts in a lens: needs you, working, waiting, done today (D310). */
export function stateCounts(lens: string, now = Date.now()): number[] {
  const truth = A.S.onHand?.truth;
  if (truth) {
    // D661 (private research, 2026-11-27 §3.3): the snapshot's own lists, never a second derivation. For "" the
    // four are exactly its counts, so the web can never disagree with the Dock or the Mac.
    return [
      // D915: needs you is the count's items here, the ones 等你 draws.
      needsYouItems(lens, now).length,
      truthInLens(truth.working, lens).length,
      truthInLens(truth.waiting, lens).length,
      truthInLens(truth.done, lens).filter((x) => x.doneToday !== false).length,
    ];
  }
  const l = lensLanes(lens);
  const parts = boardParts(l, now);
  const loose = looseIn(lens);
  const calls = loose ? (A.S.onHand?.calls ?? []) : [];
  return [
    // D467, D517: 等你 is the person's one count's items (needsYouItems): the badges say the same.
    needsYouItems(lens, now).length,
    l[1]!.length + parts.mending.length + calls.filter((c) => ["waiting", "calling", "talking", "question"].includes(c.state)).length,
    parts.waiting.length + (loose ? A.S.armedWaiters().filter((w) => !w.taskId).length : 0),
    // D467: 今天做完 counts what it lists: finished today (a done being checked included); a failed
    // task stands in 等你, yesterday's folds away, a missed wait and an ended call say their own words.
    parts.today.length,
  ];
}

// ---------- D287: the partner at the head of the board ----------

/** When the soonest of a lens's waits comes back on its own (ms), and how many have gone quiet. */
function waitsAhead(lens: string, now = Date.now()): { first: number; quiet: number } {
  let first = Infinity;
  let quiet = 0;
  const at = (iso?: string) => {
    const x = Date.parse(iso ?? "");
    if (Number.isFinite(x) && x > now && x < first) first = x;
  };
  for (const task of lensLanes(lens)[LANE.waiting]!) {
    if (stoppedWait(task, now)) continue; // D467: it stands in 等你, never "back at"
    if (quietWait(task, now)) {
      quiet++;
      continue;
    }
    const w = A.S.waiterFor(task.id);
    at(comesOf(w));
  }
  if (looseIn(lens)) for (const w of A.S.armedWaiters().filter((w) => !w.taskId)) at(comesOf(w));
  return { first, quiet };
}

/** The partner's one sentence over the board, in its own voice and only from what is there (never a
 *  model): whether anything needs you, then what works, what waits and when the first comes back,
 *  and what got done today. "现在没有待你处理的。4 个在等：最早 22:40 回来，2 个一天多没有动静；今天做完 1 个。" */
export function headSay(lens: string, n = stateCounts(lens), now = Date.now()): string {
  const p = SAY_MARKS[A.L.lang];
  const first = n[0] ? (n[0] === 1 ? t("onhand.say.needs.one") : t("onhand.say.needs", n[0])) : t("onhand.say.none");
  const parts: string[] = [];
  if (n[1]) parts.push(t("onhand.say.working", n[1]));
  if (n[2]) {
    const w = waitsAhead(lens, now);
    const more = [Number.isFinite(w.first) ? (n[2] === 1 ? backAt(new Date(w.first).toISOString(), now) : t("onhand.say.first", soon(new Date(w.first).toISOString(), now))) : "", w.quiet ? (w.quiet >= n[2] ? t("onhand.say.quiet.all") : t("onhand.say.quiet", w.quiet)) : ""].filter(Boolean);
    parts.push(t("onhand.say.waiting", n[2]) + (more.length ? p.colon + more.join(p.comma) : ""));
  }
  if (n[3]) parts.push(t("onhand.say.done", n[3]));
  if (!parts.length) return first;
  const rest = parts.join(p.semi) + p.stop;
  return `${first}${A.L.style.spaced ? " " : ""}${A.L.style.cased ? rest[0]!.toUpperCase() + rest.slice(1) : rest}`;
}

const reasonOfId = (id: string | undefined) => ((x) => (x ? reasonOf(x) : ""))(id ? A.S.tasks.get(id) : undefined);

/** The head's words when what needs the person is only stops and failures: each named by its own
 *  fact, never a failure called a stop (D661: one state per task). */
function lookWords(stopped: number, failed: number): string {
  if (!stopped) return failed === 1 ? t("onhand.line.failed.one") : t("onhand.line.failed", failed);
  if (!failed) return stopped === 1 ? t("onhand.line.stopped.one") : t("onhand.line.stopped", stopped);
  return t("onhand.line.stopped.failed", stopped, failed);
}

/** What is on its way in a lens: at work (an Auto on a round and a live call too, D1234), stopped (D1286: it waits for nothing), and waiting (a wait of no task too). */
function waySplit(lens: string): { working: number; waiting: number; going: number; still: number } {
  const signs = onTheWayIn(lens).map(signOf);
  const working = signs.filter((s) => s === "working").length + autosAtWork(lens).length + liveCallsIn(lens).filter((c) => c.state !== "question").length;
  const going = signs.filter((s) => s === "going").length; // D1099: its round is done, nothing to wait for
  const still = signs.filter((s) => s === "stopped").length;
  return { working, going, still, waiting: wayCount(lens) - working - going - still };
}

/** D702: while a filter is on, the partner's line speaks of the filtered set, so the
 *  sentence above the rows agrees with them; the board's line returns when the filter clears. */
export function filteredHeadLine(shown: Task[]): string {
  if (!shown.length) return t("onhand.filter.brief.empty");
  const needs = shown.filter((x) => waitsForYou(x)).length;
  if (!needs) return t("onhand.filter.brief.none", shown.length);
  return needs === 1 ? t("onhand.filter.brief.one", shown.length) : t("onhand.filter.brief", shown.length, needs);
}

/** On hand's own line under the partner (D315, D1152): the truth in the person's terms, what is at
 *  work and what waits, then what needs the person; a part that is none is not said. The Mac's
 *  headLine says the same. */
export function headLine(lens: string, n = stateCounts(lens), now = Date.now()): string {
  const truth = A.S.onHand?.truth;
  const p = SAY_MARKS[A.L.lang];
  const { working, waiting, going, still } = waySplit(lens);
  const parts = [working ? t("onhand.say.working", working) : "", waiting ? t("onhand.say.waiting", waiting) : "", still ? t("onhand.say.stopped", still) : "", going ? t("onhand.say.going", going) : ""].filter(Boolean);
  const way = parts.length ? parts.join(p.comma) + p.stop + (A.L.style.spaced ? " " : "") : "";
  const needs = (k: number) => way + (k === 1 ? t("onhand.say.needs.one") : t("onhand.say.needs", k));
  let stopped = 0;
  let failed = 0;
  if (truth) {
    // D1286: whatever needs the person has something in it to answer or do, a stop too. A failure
    // stands in the truth's failed list, so it is named from there, never called a stop.
    if (n[0]) return needs(n[0]);
    failed = truthInLens(truth.failed, lens).length;
  } else {
    // D467: the line is true to the body: what only stopped or didn't work out is said as it is,
    // never 没有要你定的 and never a failure called a stop.
    const parts = boardParts(lensLanes(lens), now);
    stopped = parts.stopped.length;
    failed = parts.failed.length;
    if (n[0] && n[0] > stopped + failed) return needs(n[0]);
  }
  if (stopped + failed > 0) return way + lookWords(stopped, failed);
  if (way) return way + t("onhand.way.none");
  if (n[1]) return t("onhand.line.working");
  if (n[2]) {
    const w = waitsAhead(lens, now);
    if (!Number.isFinite(w.first)) return t(w.quiet >= n[2] ? "onhand.line.quiet" : "onhand.line.waiting");
    const at = soon(new Date(w.first).toISOString(), now);
    return n[2] - w.quiet <= 1 ? t("onhand.line.one", at) : t("onhand.line.first", at);
  }
  return n[3] ? t("onhand.line.done") : t("onhand.line.idle");
}

/** The head sentence's marks, per language (D292). */
const SAY_MARKS: Record<TableLang, { colon: string; comma: string; semi: string; stop: string }> = {
  zh: { colon: "：", comma: "，", semi: "；", stop: "。" },
  en: { colon: ": ", comma: ", ", semi: "; ", stop: "." },
};

/** How the partner looks over the whole: its flag when something needs you, reading while anything
 *  works, on its bench while all of it waits, smiling when all that is left came back done. */
export function moodOf(n: number[]): "needsyou" | "working" | "waiting" | "done" | "idle" {
  return n[0] ? "needsyou" : n[1] ? "working" : n[2] ? "waiting" : n[3] ? "done" : "idle";
}

/** Compact's work on its way (D1245): each group's under its name, as in the sidebar, then the rest. A review goes
 *  where the work it reviews is. */
export function waySections(way: Task[]): { key: string; name: string; tasks: Task[] }[] {
  const groups = (A.S.onHand?.groups ?? []).filter((g) => !A.S.awayNow.has(g.id));
  const of = (id?: string) => (id ? groups.find((g) => g.members.some((m) => "taskId" in m && m.taskId === id)) : undefined);
  const secs = new Map(groups.map((g) => [g.id, { key: `group:${g.id}`, name: g.name, tasks: [] as Task[] }]));
  const rest: Task[] = [];
  for (const x of way) {
    const g = of(x.id) ?? of(x.card?.role?.of);
    (g ? secs.get(g.id)!.tasks : rest).push(x);
  }
  return [...[...secs.values()].filter((s) => s.tasks.length), { key: "way", name: t("sidebar.way"), tasks: rest }];
}

/** Done, by its mark: what stands under 今天做完 in Compact and folds by project. */
const doneSign = (x: Task) => ["new", "done"].includes(signOf(x)) || (signOf(x) === "failed" && attention(x) === "failed");

/** The board's head (D287): the partner, its face saying how the whole stands, and its one sentence;
 *  under it the strip of four counts (each one a filter; pressed again, or Esc, lets go), Find from
 *  ten tasks, New task here under a project. */
function BoardTop({ lens, groups, findable, room, full, shown }: { lens: string; groups: LensGroup[]; findable: boolean; room: Room; full: Task[]; shown: Task[] }) {
  const n = stateCounts(lens);
  L.filter = 0; // D467: no strip, so no filter; Find and the lens narrow
  const g = groups.find((x) => x.key === lens && x.key !== OTHER && x.key !== COMPUTERS);
  // D702: while a filter is on, the line (and the face) speak of the filtered set.
  const filtered = !L.find.trim() && filterCount(L.tfilter, L.source) > 0;
  const ss = shown.map(truthState);
  const sn = [shown.filter((x) => waitsForYou(x)).length, ss.filter((x) => x === "working").length, ss.filter((x) => x === "waiting").length, ss.filter((x) => x === "done").length];
  const mood = moodOf(filtered ? sn : n);
  const say = filtered ? filteredHeadLine(shown) : headLine(lens, n);
  // D471: the partner's one sentence over the board, and nothing more: every task is said once, by
  // its own row below (the brief's lines named tasks the rows named again, and disagreed with them).
  // D702: one toolbar line under it. 筛选 carries the count; 视图 sits beside it; the sort is
  // quiet at the far end, then Find, where no sidebar stands beside with its own (D1152). 来自 / From is a dimension of 筛选.
  // Where no sidebar stands, what the page is narrowed to is said here, and let go of here.
  const part = sidebarShown(room) ? "" : narrowedTo();
  // D1154: with no bar to hold them, one quiet line: how the page is arranged, and Find behind its glyph.
  const line = room !== "full";
  const seek = line && findable && (L.seek || !!L.find);
  const narrow = { tasks: full, filter: L.tfilter, source: L.source, onFilter: (f: typeof L.tfilter) => ((L.tfilter = f), A.changed()), onSource: (x: string) => ((L.source = x), A.changed()) };
  return (
    <div class="board-top">
      <div class={`oh-head m-${mood}`}>
        <span class="oh-face">
          <Avatar size={room === "full" ? 64 : 56} state={mood} who={A.speakerFor().name} wear={A.shownWear()} />
        </span>
        <p class="oh-say" aria-live="polite">
          {/* A sentence that doesn't fit beside the one before it starts its own line (320: never "2 / things"). */}
          {say.split(/(?<=。)|(?<=\.) (?=\S)/).map((s, i) => (
            <Fragment key={i}>
              {i > 0 && A.L.style.spaced && " "}
              <span class="oh-one">{s}</span>
            </Fragment>
          ))}
        </p>
      </div>
      {part && !line && (
        <div class="strip-row">
          <ChipButton label={part} about={t("onhand.all")} close on onClick={() => wholeTasks()} />
        </div>
      )}
      {seek ? (
        <div class="strip-row list-toolbar">
          <Find auto />
          <Btn kind="text" size="sm" label={t("sidebar.field.cancel")} onClick={closeFind} />
        </div>
      ) : (part && line) || g || findable || L.compact || full.length >= LIST_FROM || sourceGroups().length > 0 ? (
        <div class="strip-row list-toolbar">
          {line && part && <ChipButton label={part} about={t("onhand.all")} close on onClick={() => wholeTasks()} />}
          {line && arrangeShown() ? <ArrangeMenu {...narrow} /> : <FilterControl {...narrow} />}
          {!line && <ViewsControl tasks={full} />}
          {/* D457: a project with nothing yet (one just added) says its first step in words. */}
          {g && !g.tasks.length && <Btn kind="secondary" size="sm" class="proj-first" label={t("onhand.project.start", g.name)} onClick={() => A.openNewTask(g.place && g.place.kind !== "none" ? g.place : { kind: "none" })} />}
          {g && g.tasks.length > 0 && (
            <button class="plus" aria-label={`${t("onhand.newhere")} ${g.name}`} title={t("onhand.newhere")} onClick={() => {
              const st = projectStart(g);
              A.openNewTask(st.place ?? { kind: "none" }, st.harness);
            }}>
              <PlusSm />
            </button>
          )}
          <span class="grow" />
          {!line && L.compact && <SortControl sort={L.sort} onSort={(x) => ((L.sort = x), A.changed())} />}
          {!line && findable && (L.compact || !sidebarShown(room)) && <Find />}
          {line && findable && (
            <IconBtn cls="find-open" label={t("onhand.find.placeholder")} onClick={openFind}>
              <FindGlyph />
            </IconBtn>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** What a row is matched against by Find and the switcher. */
export function haystack(task: Task): string {
  const p = placeOf(task);
  return [title(task), nameWords(task), projectOf(task), p.kind === "repo" ? `${p.repoPath} ${p.branch ?? ""}` : p.kind === "folder" ? p.path : "", harnessName(harnessOf(task)), p.kind !== "none" ? computerName(p.device) : "", storyOf(task).words].join(" ").toLowerCase();
}

/** Every word typed is in it as typed (any order); "" matches all. */
export function matchesExactly(task: Task, q: string): boolean {
  const hay = haystack(task);
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Every word typed is somewhere in it (any order), or one slip away, or the title's initials (D456); "" matches all. */
export function matches(task: Task, q: string): boolean {
  const hay = haystack(task);
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => looseMatch(w, hay, `${title(task)} ${nameOf(task)}`));
}

// ---------- the keys, the focus and the selection ----------

/** The list's state that outlives a render: the row the keys are on, what is selected, Find. */
export const L = { /** D966: a group's head narrows the board to its tasks ("" none). */ group: "", walked: false, focus: "", /** D1154: Find stands in the line's place, opened from its glyph. */ seek: false, sel: new Set<string>(), anchor: "", find: "", order: [] as string[], /** D1152: the Autos whose rounds are open in the List. */ rounds: new Set<string>(), /** D1234: the rounds drawn as their Auto's row, and that Auto: such a row opens the Auto. */ autoOf: new Map<string, string>(), /** D1154: by project, the projects whose finished ones are open. */ doneIn: new Set<string>(), filter: 0, quietOn: false, longOn: false, /** D1122: 进行中 past eight is open. */ wayOn: false, usual: "", source: "", /** D1154: how All tasks is arranged on this device, its filter and sort. */ by: readBy() as By, compact: readCompact(), tfilter: {} as import("@ducter/protocol").TaskFilter, sort: "urgency" as import("@ducter/protocol").TaskSort, pickOp: "" as "" | import("@ducter/protocol").BulkOp, gPending: 0, /** D702: the keyboard has been used in this list, so its one quiet hint shows. */ keysUsed: false, /** D676 (research/247 §5.4): the phone's Compact is picking (Select, or a held row): a tap picks. */ picking: false };

/** D661 (private research, 2026-11-27 §3.3 rule 5): who else holds the outside thing, in words: a task's
 *  agent on its computer ("Mac 上的 Antigravity" / "Antigravity on Mac"), a Keep by its name, a
 *  hand-off by who it went to. */
function holderWho(h: TruthAttr): string {
  if (h.role === "handoff") return h.to?.trim() || h.keep?.trim() || "";
  if (h.keep?.trim()) return h.keep.trim();
  // A task holder may name only its task: its card still says which agent on which computer.
  const held = h.taskId ? A.S.tasks.get(h.taskId) : undefined;
  const harnessId = h.harness || (held ? harnessOf(held) : "");
  const device = h.device || (held ? (placeOf(held) as { device?: string }).device : undefined);
  const harness = harnessId ? harnessName(harnessId) : "";
  if (!harness) return device ? computerName(device) : "";
  return device ? t("onhand.holder.on", computerName(device), harness) : harness;
}

/** D661: each holder its own fact (never a " · " join). */
export function holderFacts(task: Task): string[] {
  return (task.card?.holders ?? []).map((h) => {
    const who = holderWho(h);
    if (!who) return "";
    if (h.role === "author") return t("onhand.holder.author", who);
    if (h.role === "review") return t("onhand.holder.review", who);
    return t("onhand.holder.handoff", who);
  });
}

/** The computer most of these tasks run on. */
export function usualComputer(tasks: Task[]): string {
  const n = new Map<string, number>();
  let best = "";
  for (const x of tasks) {
    const p = placeOf(x);
    if (p.kind === "none" || !p.device) continue;
    n.set(p.device, (n.get(p.device) ?? 0) + 1);
    if (n.get(p.device)! > (n.get(best) ?? 0)) best = p.device;
  }
  return best;
}

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);
};

function move(by: number, shift = false) {
  const o = L.order;
  if (!o.length) return;
  const i = o.indexOf(L.focus);
  const next = o[i < 0 ? (by > 0 ? 0 : o.length - 1) : Math.max(0, Math.min(o.length - 1, i + by))]!;
  if (shift && A.route.name === "onhand" && A.route.full) {
    if (!L.anchor) L.anchor = L.focus;
    if (L.anchor) extend(next);
    L.focus = next;
    A.changed();
    requestAnimationFrame(() => document.querySelector(`[data-row="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" }));
    return;
  }
  L.focus = next;
  L.walked = true; // D471: the peek follows what the keys moved to
  A.changed();
  requestAnimationFrame(() => document.querySelector(`[data-row="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" }));
}

/** D244: the next (1) or the previous (-1) task, opened in place: the rail's order when it is
 *  drawn (or On hand's), else the board's own by state. */
/** D456: the order the keys walk tasks in: On hand's own list as shown, else its lanes (needs you,
 *  working, waiting, done today). The header's 3 / 9 counts in it too. */
export function walkOrder(cur = A.route.name === "task" ? A.route.id : L.focus): string[] {
  if (L.order.includes(cur) || (!cur && L.order.length)) return L.order;
  const b = A.S.board();
  return [b.lanes[LANE.needs]!, b.lanes[LANE.working]!, b.lanes[LANE.waiting]!, b.lanes[LANE.done]!].flat().map((x) => x.id);
}

function goWalk(next: string) {
  const r = A.route;
  L.focus = next;
  A.go({ name: "task", id: next, full: r.name !== "conv" && !!r.full });
  requestAnimationFrame(() => document.querySelector(`[data-row="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" }));
}

export function walk(by: number) {
  const r = A.route;
  const cur = r.name === "task" ? r.id : L.focus;
  const o = walkOrder(cur);
  if (!o.length) return;
  const i = o.indexOf(cur);
  const next = o[i < 0 ? (by > 0 ? 0 : o.length - 1) : Math.max(0, Math.min(o.length - 1, i + by))]!;
  if (next === cur) return;
  goWalk(next);
}

/** D1154: ⌃1–⌃9 open the first to ninth thing pinned, from anywhere (the composer included). */
export function nthKeyOn(e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "metaKey" | "shiftKey">, isApple = IS_APPLE): boolean {
  // D684 (#270): off a Mac Ctrl+1/2 belong to the app's levels (and the browser's tabs), so
  // the nth task is Alt+1–9; on a Mac it stays ⌃1–⌃9.
  return isApple ? e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey : e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
}

export function nthKey(e: KeyboardEvent) {
  if (!nthKeyOn(e) || A.sheet || A.live) return;
  const n = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (!n) return;
  if (A.openNth?.(Number(n))) e.preventDefault();
}
A.walk = walk;

/** ⌘⇧] / ⌘⇧[ (Ctrl elsewhere), from anywhere, the composer included (Lody's keys). */
export function walkKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey || A.sheet || A.live) return;
  const by = e.code === "BracketRight" || e.key === "}" || e.key === "]" ? 1 : e.code === "BracketLeft" || e.key === "{" || e.key === "[" ? -1 : 0;
  if (!by || A.route.name !== "task") return;
  e.preventDefault();
  walk(by);
}

function toggle(id: string) {
  if (L.sel.has(id)) L.sel.delete(id);
  else L.sel.add(id);
  L.anchor = id;
  A.changed();
}

function extend(id: string) {
  const o = L.order;
  const a = o.indexOf(L.anchor || L.focus);
  const b = o.indexOf(id);
  if (a < 0 || b < 0) return toggle(id);
  for (const x of o.slice(Math.min(a, b), Math.max(a, b) + 1)) L.sel.add(x);
  A.changed();
}

/** The rows a list key acts on: the selection, else the row the keys are on. */
function keyIDs(): string[] {
  return L.sel.size ? [...L.sel] : L.focus ? [L.focus] : [];
}

/** e / p / ⌘⌫ / m / a: the selection's bar takes the gesture (the focused row joins an empty
 *  selection). e, p and ⌘⌫ raise its one ask; m and a open its menu. A key never acts unasked. */
function barAct(op: import("@ducter/protocol").BulkOp) {
  const ids = keyIDs();
  if (!ids.length) return;
  if (!L.sel.size) L.sel.add(L.focus);
  L.pickOp = op;
  A.changed();
}

/** j/k (or the arrows) walk the list, Enter opens, x selects, / finds, Esc lets go first. */
function useKeys(room: Room) {
  useEffect(() => {
    if (room === "phone") return;
    const k = (e: KeyboardEvent) => {
      if (A.sheet || A.live || e.defaultPrevented) return;
      // D325: the locator's card has its own keys (the arrows move its choice).
      if ((e.target as Element | null)?.closest?.(".locator")) return;
      // D966: the sidebar walks its own rows.
      if ((e.target as Element | null)?.closest?.(".sb")) return;
      const list = room === "full";
      const mod = e.metaKey || e.ctrlKey;
      if (list && mod && !e.altKey && e.code === "KeyA") {
        e.preventDefault();
        L.sel.clear();
        for (const id of L.order) L.sel.add(id);
        L.anchor = L.order[0] ?? "";
        A.changed();
        return;
      }
      if (list && mod && !e.altKey && e.code === "Backspace") {
        e.preventDefault();
        barAct("drop");
        return;
      }
      if (list && L.sel.size && mod && !e.altKey && e.code === "KeyK") {
        e.preventDefault();
        document.querySelector<HTMLElement>(".sel-bar .btn")?.focus();
        return;
      }
      if (mod || e.altKey) return;
      if (e.key === "/" && !typing()) {
        if (document.querySelector(".find-open")) return void (e.preventDefault(), openFind());
        const f = document.getElementById("onhand-find");
        if (f) return void (e.preventDefault(), f.focus());
      }
      if (typing()) return;
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (list) L.keysUsed = true;
        A.sheet = { kind: "keys" };
        A.changed();
        return;
      }
      if (list) {
        L.keysUsed = true;
        if (e.key === "x" && L.focus) return void (e.preventDefault(), toggle(L.focus));
        if (e.key === "f") {
          e.preventDefault();
          document.querySelector<HTMLElement>(".filter-open")?.focus();
          return;
        }
        // g p / g s first: the p after a g is the project, not Pause.
        if (L.gPending && Date.now() - L.gPending < 1200 && (e.key === "p" || e.key === "s")) {
          e.preventDefault();
          L.gPending = 0;
          const task = A.S.tasks.get(L.focus);
          if (!task) return;
          if (e.key === "p") L.tfilter = { ...L.tfilter, project: task.card?.projectKey ?? "" };
          else L.tfilter = { ...L.tfilter, state: truthState(task) };
          if (!L.tfilter.project) delete L.tfilter.project;
          A.changed();
          return;
        }
        L.gPending = 0;
        if (e.key === "g") {
          e.preventDefault();
          L.gPending = Date.now();
          return;
        }
        if (e.key === "e") return void (e.preventDefault(), barAct("end"));
        if (e.key === "p") return void (e.preventDefault(), barAct("pause"));
        if (e.key === "m") return void (e.preventDefault(), barAct("move"));
        if (e.key === "a") return void (e.preventDefault(), barAct("reassign"));
      }
      if (e.key === "j" || e.key === "ArrowDown") return void (e.preventDefault(), move(1, e.shiftKey));
      if (e.key === "k" || e.key === "ArrowUp") return void (e.preventDefault(), move(-1, e.shiftKey));
      if ((e.key === "Enter" || e.key === "o") && L.focus) return void (e.preventDefault(), openRow(L.focus, A.route.name === "onhand" && A.route.full ? "full" : "phone"));
      if (e.key === "Escape" && (L.sel.size || L.picking || L.find || L.filter || L.source || Object.keys(L.tfilter).length)) {
        e.preventDefault();
        if (L.sel.size || L.picking) (L.sel.clear(), (L.picking = false));
        else if (L.find || L.seek) (L.find = ""), (L.seek = false);
        else if (Object.keys(L.tfilter).length) L.tfilter = {};
        else if (L.filter) L.filter = 0; // D261: then the strip's filter
        else L.source = ""; // D654: then 来自 / From
              A.changed();
      }
    };
    // Before Esc's "up one level" (main.tsx), so a selection or a Find is let go of first.
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [room]);
}

// ---------- one row ----------

/** D454: a finished task as a card that can leave On hand (done, or didn't work out); none for one at work.
 *  Issue #293: an ended task can leave too if a surface ever draws it (open / remove only, never retry). */
export function finishedOf(task: Task): Finished | undefined {
  const ending = ended(task);
  if (!finished(task) && !ending) return undefined;
  const failed = attention(task) === "failed";
  const p = placeOf(task);
  const integrated = !!task.card?.integrated || !!(task.acted?.ok && (task.acted.action === "merge" || task.acted.action === "open_pr"));
  // D508: a repo task with a branch and no PR offers its merge and a draft PR in ⋯. An ending never does.
  const integrate = !failed && !ending && p.kind === "repo" && canIntegrate(task) && !integrated && !task.acting && !hasPR(task) ? { base: p.baseBranch ?? "main", ...(canMerge(task) && canDraft(task) ? {} : { no: { merge: !canMerge(task), pr: !canDraft(task) } }) } : undefined;
  return { name: nameWords(task) || t("task.unknown"), taskIds: [task.id], failedIds: failed ? [task.id] : [], openId: task.id, ...(integrate ? { integrate } : {}), ...(endable(task) ? { ends: true } : {}) };
}

/** D578: On hand's board takes ⌘-click (or Ctrl-click) and Shift-click on a row to pick (D216), so
 *  those never open a tab there; anywhere else they are the link's own. */
export function pickClick(e: MouseEvent, taskId: string, room: Room): boolean {
  if (e.button !== 0) return false;
  // D676 (research/247 §5.4): on a phone (no ⌘, no hover) the List picks by a tap once
  // picking started (Select, or a finger held on a row).
  if (L.picking && L.compact && (room === "phone" || room === "side")) return toggle(taskId), true;
  // D685 (D677 (2)): ⌘-click (Ctrl-click off a Mac) puts the task beside the focused one,
  // in the sidebar and in All tasks; Shift-click still picks, and so does Select.
  if (e.metaKey || e.ctrlKey) return A.openBeside!(taskId), true;
  if (room !== "full") return false;
  if (e.shiftKey) return extend(taskId), true;
  return false;
}

/** What a row's tap opens: its task, at the whole screen from the board (D542). */
export function openRow(taskId: string, room: Room) {
  L.focus = taskId;
  const auto = L.autoOf.get(taskId);
  if (auto) return openKeep(auto);
  A.go({ name: "task", id: taskId, full: room === "full" });
}

/** D287: results already celebrated this session, so a done card's little moment plays once. */
const cheered = new Map<string, number>();

type RowProps = { task: Task; room: Room; v: string; focus: boolean; sel: boolean; /** The shared wait it stands under (D1280). */ cause?: string; /** The headings it stands under, one per line. */ headings?: string };

/**
 * D1152: one task as one row, the same in every section: its mark, its title and one time; under them
 * one sentence with its facts at the end where they fit, else on a line of their own (rowSays decides
 * all of it). What stopped or didn't work out has what fixes it under its words, always in sight; any
 * other action comes in over the time on hover or focus (D529); a finished one leaves by ×, ⋯ or a
 * swipe (D454). What the budget leaves out is in the tooltip and the opened task.
 */
const TaskRow = memo(function TaskRow({ task, room, focus, sel, headings, cause }: RowProps) {
  const s = rowSays(task, { room: "board", wide: room === "full", project: usualProj, computer: L.usual, headings: headings?.split("\n"), ...(cause ? { cause } : {}) });
  const a = attention(task);
  const w = a === "blocked" ? A.S.waiterFor(task.id) : undefined;
  const prr = prRowOf(task);
  const working = s.mark === "working";
  const stopped = !mendingOf(task) && stoppedWait(task);
  const failed = s.mark === "failed" && a === "failed";
  const quiet = s.mark === "waiting" && quietWait(task);
  const left = heldStands(task);
  const rests = stopped && !stopIsYours(task);
  const hov = quiet || left || rests; // D1164, D1286: a rest offers its two ways out on hover only
  const fresh = s.mark === "new" && !isGoing(task);
  const arrived = a !== "blocked" && A.S.justArrived(task.id);
  if (fresh && !cheered.has(task.id)) cheered.set(task.id, Date.now());
  const cheer = fresh && Date.now() - (cheered.get(task.id) ?? 0) < 1400;
  // D425: the pebble rests when the person has been away a while.
  const rest = useResting();
  // D498: a row at work reads its steps: ask once for its history (as the peek does).
  useEffect(() => void (working && ensureSteps(task)), [task.id, working, A.S.welcomed]);
  const fin = finishedOf(task);
  const ref = useRef<HTMLDivElement>(null);
  useSwipeAway(ref, fin);
  // D467 round 4: what stopped or didn't work out offers what fixes it.
  const stuck = (stopped || failed) && (task.card?.truth?.needs !== "stopped" || browserHeldOn(reasonOf(task))) ? stuckOf(task) : undefined;
  const full = room === "full";
  const drop = <Btn kind="text" size="sm" label={A.acting(`task:${task.id}:drop`) ? t("onhand.quiet.drop.busy") : t("onhand.quiet.drop")} busy={A.acting(`task:${task.id}:drop`)} about={s.title} onClick={() => A.drop(task.id)} />;
  const go =
    w && (w.check || w.event) ? (
      <Btn kind="secondary" size="sm" label={t("onhand.quiet.look")} about={s.title} onClick={() => A.waiterAction(w.waiterId, "look")} />
    ) : (
      <GoOn id={task.id} about={s.title} />
    );
  // D1154: a question is answered on its row, or opened from it.
  const d = a === "needs_you" && s.mark === "needs" ? A.S.pendingDecision(task.id) : undefined;
  const acts = d ? (
    <AskActs d={d} about={s.title} onOpen={() => openRow(task.id, room)} />
  ) : rests && room === "phone" ? null : stuck ? ( // no hover there: the opened task has them
    <StuckActs n={stuck} onRetry={fin ? () => runFinished("retry", fin, full) : undefined} />
  ) : stopped || quiet || left ? (
    <>
      {go}
      {drop}
    </>
  ) : failed && fin ? (
    <Btn kind="secondary" size="sm" label={t("away.retry")} about={s.title} onClick={() => runFinished("retry", fin, full)} />
  ) : mergeOffer(task) === "now" && (prr || task.card?.truth?.needs === "ready") ? (
    // D508, D1159: the one thing a ready PR needs: its merge, here.
    <Btn kind="secondary" size="sm" label={t("onhand.prs.merge")} busy={task.acting === "merge_pr"} about={s.title} onClick={() => A.taskAction(task.id, "merge_pr")} />
  ) : w?.limit?.handTo ? (
    // D471 (D297): a limit used up, with another agent that can take it now: its row offers it.
    <Btn kind="secondary" size="sm" label={t("limit.handoff", harnessName(w.limit.handTo.harness))} about={s.title} onClick={() => A.waiterAction(w.waiterId, "handoff")} />
  ) : null;
  return (
    <div
      ref={ref}
      class={`task-row k-${s.mark}${acts && !hov ? " fixes" : ""}${fin ? " fin" : ""}${focus ? " kfocus" : ""}${sel ? " sel" : ""}${cheer ? " cheer" : ""}${arrived ? " arrived" : ""}`}
      data-row={task.id}
      data-look={A.lookOf(task.card?.persona)}
    >
      <TaskLink class="tr-main" id={task.id} full={full} title={rowTip(s)} onPick={(e) => pickClick(e, task.id, room)} onOpen={() => openRow(task.id, room)}>
        <RowBody s={s} task={task} rest={rest} />
      </TaskLink>
      {replying(d) ? (
        <AskReply d={d} about={s.title} />
      ) : acts ? (
        <span class={`tr-acts${hov ? " hov" : " fix"}`}>
          {acts}
          {/* D529: its ⋯ is the last of the same group. */}
          {fin && full && <FinishedActs f={fin} full menuOnly />}
        </span>
      ) : fin ? (
        full && <FinishedActs f={fin} full />
      ) : (
        room !== "phone" && <RowActs task={task} />
      )}
    </div>
  );
});

/** The one next step a row offers on hover (pointer, wide): merge or a draft PR for finished work
 *  with a branch, Pause for work under way. */
function RowActs({ task }: { task: Task }) {
  const a = attention(task);
  // D508: a merge or a draft PR under way says so where the row's time stands (rowSays).
  if (task.acting) return null;
  const put = a === "blocked" ? A.S.pendingDecision(task.id) : undefined;
  if (put?.later)
    return (
      <span class="tacts">
        <Btn kind="text" size="sm" label={t("later.now")} about={title(task)} onClick={() => A.later(put.decisionId, null)} />
      </span>
    );
  if (a === "working")
    return (
      <span class="tacts">
        <Btn kind="text" size="sm" label={t("task.action.pause")} about={title(task)} onClick={() => A.taskAction(task.id, "interrupt")} />
      </span>
    );
  return null;
}

// ---------- groups ----------

/** What the board's rows go without saying: the project more than half of them are in. */
let usualProj = "";

/** D1234: an Auto at work on a round now: the same row under the Auto's name, opening the Auto's page, as its
 *  row there does. */
function AutoRow({ keep, task, room }: { keep: KeepSheet; task: Task; room: Room }) {
  const s = { ...rowSays(task, { room: "board", project: usualProj, computer: L.usual }), title: keep.title };
  const rest = useResting();
  useEffect(() => void ensureSteps(task), [task.id, A.S.welcomed]);
  return (
    <div class={`task-row k-${s.mark}${L.focus === task.id && room !== "phone" ? " kfocus" : ""}${L.sel.has(task.id) ? " sel" : ""}`} data-row={task.id} data-auto={keep.id}>
      <TaskLink class="tr-main" id={task.id} href={`#keep=${encodeURIComponent(keep.id)}${room === "full" ? "/full" : ""}`} title={[keep.title, s.sentence].filter(Boolean).join("\n")} onPick={(e) => pickClick(e, task.id, room)} onOpen={() => openRow(task.id, room)}>
        <RowBody s={s} task={task} rest={rest} />
      </TaskLink>
    </div>
  );
}

/** Tasks as rows on one sheet. heading: what stands over them already says so. autos: the Autos at work after them. */
function Rows({ tasks, room, headings, cause, autos = [] }: { tasks: Task[]; room: Room; headings?: string[]; cause?: string; autos?: { keep: KeepSheet; task: Task }[] }) {
  if (!tasks.length && !autos.length) return null;
  return (
    <div class="ocards">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} room={room} v={ver(task)} focus={L.focus === task.id && room !== "phone"} sel={L.sel.has(task.id)} headings={headings?.join("\n")} cause={cause} />
      ))}
      {autos.map((x) => (
        <AutoRow key={x.keep.id} {...x} room={room} />
      ))}
    </div>
  );
}

/** What a row draws from, so a row is redrawn only when it changed (memo). */
function ver(task: Task): string {
  const c = task.card;
  const l = latestOf(task);
  const w = A.S.waiterFor(task.id);
  const d = A.S.pendingDecision(task.id);
  return [attention(task), d && [d.decisionId, answersInRow(d), replying(d) && (A.replyDraft.get(d.decisionId) ?? "")].join(":"), l?.seq, c?.updatedAt, bgRunning(c?.background), c?.changes?.adds, c?.changes?.dels, c?.integrated?.act, task.acting, task.acted?.action, w?.lastLookAt, waitNext(w).text, c?.truth?.wait?.key, c?.truth?.wait?.besides, L.usual, usualProj, quietWait(task), A.S.justArrived(task.id), timeOf(task), A.L.lang, A.convLang, task.open?.title, isNewResult(task.id, attention(task), c?.updatedAt), waitsForYou(task), partnerHere()].join("|");
}

function Section({ name, n, children, end }: { name: string; n?: number; children: ComponentChildren; end?: ComponentChildren }) {
  return (
    <section class="tsec" aria-label={n ? `${name} ${n}` : name}>
      <h2>
        {/* D467: a quiet label, never a count: the brief and the cards say what is there. */}
        <span class="nm">{name}</span>
        {end && <span class="end">{end}</span>}
      </h2>
      <div class="tbody">{children}</div>
    </section>
  );
}

/**
 * D507: one helper on On hand: a standing teammate that takes one kind of work. Its head (its first
 * letter on the sunken pebble, as in Settings: research/220 kept the literal mark; its name; how it
 * reads at a glance: nothing handed over yet, n on hand, n waiting for you; what it takes; this week's
 * count on the time edge) opens its row in Settings › Agent 通信. Under it, on the same sheet and set
 * in by the mark's width, the work it keeps: each task's own row (what waits for you first), and a
 * finished one while its PR is still open, until the merge. The sheet takes the needs-you ledge when
 * something on it waits for the person. Read from the home's one model (OnHand.helpers, HelperWork).
 */
function HelperSheet({ h, room }: { h: HelperWork; room: Room }) {
  const g = helperGlance(h);
  const stacked = room === "phone" || room === "side";
  const ts = h.items.flatMap((x) => (A.S.tasks.has(x.taskId) ? [A.S.tasks.get(x.taskId)!] : []));
  const loose = h.items.filter((x) => !A.S.tasks.has(x.taskId));
  const you = h.items.filter((x) => x.at === "you" || (A.S.tasks.has(x.taskId) && stopIsYours(A.S.tasks.get(x.taskId)!))).length;
  const line = g === "address" ? t(`peers.helper.${h.mem}`) : you ? t("helper.you", you) : h.items.length ? t("peers.helper.open", h.items.length) : t("helper.idle");
  const beat = h.week > 0 ? t("peers.helper.week", h.week) : "";
  return (
    <div class={`ocards hsheet${you ? " needs" : ""}`} data-helper={h.id}>
      <div class="ocard hhead">
        <button class="omain" onClick={() => A.openSettings("peers")} title={t("helper.see", h.name)}>
          <span class="omark k-helper" aria-hidden="true">
            <span class="hl">{[...h.name][0]?.toUpperCase()}</span>
          </span>
          <span class="otx">
            <span class="o1">
              <span class="t">{h.name}</span>
            </span>
            <span class={`o2${you ? " needs" : ""}`}>
              <span class="w">{line}</span>
              {you > 0 && h.items.length > you && <span class="w more">{t("peers.helper.open", h.items.length)}</span>}
            </span>
            {g === "idle" && <span class="oquiet">{t("peers.helper.ready")}</span>}
            {stacked && beat && (
              <span class="ometa">
                <span class="ow still">{beat}</span>
              </span>
            )}
          </span>
          {!stacked && <span class="obeat still">{beat}</span>}
        </button>
        <span class="ocol" />
      </div>
      {ts.map((task) => (
        <TaskRow key={task.id} task={task} room={room} v={ver(task)} focus={L.focus === task.id && room !== "phone"} sel={L.sel.has(task.id)} headings={h.name} />
      ))}
      {loose.map((x) => (
        <div key={x.taskId} class="ocard hitem">
          <TaskLink class="omain" id={x.taskId} full={room === "full"} title={x.title} onOpen={() => A.go({ name: "task", id: x.taskId, full: room === "full" })}>
            <RowMark k={x.at === "you" || x.at === "ready" ? "needs" : "waiting"} />
            <span class="otx">
              <span class="o1">
                <span class="t">{shortTitle(x.title)}</span>
                {x.pr && <span class="pr">{x.pr.replace(/^.*#/, "#")}</span>}
              </span>
              {/* D508: where its PR stands in the one model's words; else what waits for the person. */}
              {x.said && !x.yours ? (
                <span class={`o2 prl ${x.at === "ready" ? "needs" : "waiting"}`}>
                  <span class="ph">{prPhaseWords(x.said, undefined, x.pr)}</span>
                  {prFacts(x.said).map((f) => (
                    <span key={f} class="pf">
                      {f}
                    </span>
                  ))}
                </span>
              ) : (
                <span class={`o2${x.at === "you" ? " needs" : ""}`}>
                  <span class="w">{x.yours ?? ""}</span>
                </span>
              )}
            </span>
            {!stacked && <span class="obeat still" />}
          </TaskLink>
          <span class="ocol" />
        </div>
      ))}
    </div>
  );
}

/** A drawn disclosure chevron: right when folded, down when open. */
const Chevron = ({ open }: { open: boolean }) => (
  <svg class={`chev${open ? " open" : ""}`} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

/** A folded group's counts in words, only the parts that are there, read as a list (a tooltip and
 *  an accessible name, D291): "1 needs you, 2 working". */
export function foldCounts(statuses: Status[]): string {
  const n = (s: Status) => statuses.filter((x) => x === s).length;
  const needs = n("needs");
  const working = n("working");
  const fresh = n("new");
  return spoken(A.L, needs ? A.L.n("sidebar.needs", needs, needs) : "", working ? t("onhand.fold.working", working) : "", fresh ? (fresh === 1 ? t("onhand.fold.new.one") : t("onhand.fold.new", fresh)) : "");
}
/** From how many tasks Find shows. */
export const FIND_FROM = 10;
/** D287: from how many a fold folds (fewer stay in sight: a fold of one hides more than it saves). */
export const FOLD_FROM = 3;
/** Of those that have waited for two days or more, so many stand in sight. */
const LONG_SHOWN = 3;

// ---------- the list ----------

/** Seen results under 今天做完 are folded by default; unfolded is remembered on this device. */
const DONE_OPEN = "ducter.onhand.done-open";
function doneOpenKept(): boolean {
  try {
    return localStorage.getItem(DONE_OPEN) === "1";
  } catch {
    return false;
  }
}
function keepDoneOpen(on: boolean) {
  try {
    if (on) localStorage.setItem(DONE_OPEN, "1");
    else localStorage.removeItem(DONE_OPEN);
  } catch {}
  A.changed();
}

/** A quiet line that folds what is under it away: its words and a chevron. */
const FoldLine = ({ words, open, onToggle }: { words: string; open: boolean; onToggle: () => void }) => (
  <button class="fold-line" aria-expanded={open} onClick={onToggle}>
    <span>{words}</span>
    <Chevron open={open} />
  </button>
);

/** D467: yesterday's finished tasks unfolded under 今天做完, this session. */
let earlierShown = false;

/** On hand's list, in any room (D216, D261): under the project lens, by state, with the strip's
 *  filter; what needs you first and taking no room when there is none; a wait quiet for a day and
 *  a result you have seen folded away. */
export function OnHandList({ room }: { room: Room }) {
  useKeys(room);
  // D290: on its first paint the rows come in one after another (app.css .entering), then never again.
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    L.walked = false; // D471: a focus kept from an opened task doesn't hold the peek
    const t = setTimeout(() => setEntering(false), 700);
    return () => clearTimeout(t);
  }, []);
  // D1122: back from a task opened here, the list is where it was left, before it is seen.
  useLayoutEffect(() => {
    const at = A.onhandTop;
    A.onhandTop = undefined;
    if (!at) return;
    scrollTo(0, at.win);
    const box = document.querySelector<HTMLElement>("main.scroll");
    if (box) box.scrollTop = at.box;
  }, []);
  // D1234: opened anew (not back from a task), nothing has stopped working under the person's eyes yet.
  useState(() => void (A.onhandTop || workSeen.board.clear()));
  // D511: a Keep's page takes the board's place.
  if (K.open) return <KeepPageView room={room} />;
  const groups = lensGroups();
  const q = L.find.trim();
  const finding = !!q;
  // D1099: Find looks through every task, whatever project, group or filter the board is narrowed to
  // (it looked only inside them and said nothing matched). The narrowing is back when Find is empty.
  const lens = finding ? "" : currentLens(groups);
  const every = A.S.board().lanes.slice(0, 4);
  const full = finding ? every.flat() : lensLanesAll(lens).flat();
  const lanes = finding ? every : lensLanes(lens);
  const all = lanes.flat();
  const findable = every.flat().length >= FIND_FROM;
  L.usual = usualComputer(all);
  usualProj = lens || usualProject(all);
  // D702: with a filter on, only what the filter shows stands: a Keep, a helper, a task-less
  // wait or a call is not from a to-do source and would contradict the 1 / 9 at the head.
  const filtered = !finding && filterCount(L.tfilter, L.source) > 0;
  A.applyView = (v) => {
    const f = { ...v.filter };
    // D702: 来自 / From is one dimension of the one filter, not a second filter field.
    L.source = f.source ? `src:${f.source}` : "";
    delete f.source;
    L.tfilter = f;
    L.sort = v.sort;
    setCompact(v.mode === "list");
    A.changed();
  };
  for (const id of [...L.sel]) if (!all.some((x) => x.id === id)) L.sel.delete(id);
  const head = (shown: Task[]) => (
    <>
      <BoardTop lens={lens} groups={groups} findable={findable} room={room} full={full} shown={shown} />
      {!finding && <FilterLine all={full} shown={shown.length} filter={L.tfilter} source={L.source} onFilter={(f) => ((L.tfilter = f), A.changed())} onSource={(x) => ((L.source = x), A.changed())} onSave={(name) => A.viewSave({ id: `v_${Date.now().toString(36)}`, name, filter: { ...L.tfilter, ...(L.source ? { source: L.source.replace(/^src:/, "") } : {}) }, sort: L.sort, mode: L.compact ? "list" : "overview" })} />}
    </>
  );
  const picked = room !== "full" ? L.compact && L.picking : L.sel.size > 0;
  const bar = picked && (
    <BulkBar
      phone={room !== "full"}
      rows={all.filter((x) => L.sel.has(x.id))}
      pick={L.pickOp}
      onPicked={() => (L.pickOp = "")}
      onClear={() => (L.sel.clear(), (L.picking = false), A.changed())}
      onBulk={(ask) => {
        A.bulk([...L.sel], ask.op, { ...(ask.device ? { device: ask.device } : {}), ...(ask.harness ? { harness: ask.harness } : {}) });
        L.sel.clear();
        L.picking = false;
        A.changed();
      }}
    />
  );
  // Of no task: the partner's own questions, another partner's, an Auto's. Under core's truth they are
  // the count's own items (D915), so every arrangement draws them, first.
  const { partnerDs, otherAs, looseNeeds } = !finding && looseIn(lens) && !L.group && !filtered ? needsLoose() : { partnerDs: [], otherAs: [], looseNeeds: [] as NeedItem[] };
  const looseN = partnerDs.length + otherAs.length + looseNeeds.length;
  const looseCards = looseN > 0 && (
    <>
      {partnerDs.map((d) => (
        <OwnAskRow key={d.decisionId} d={d} />
      ))}
      {otherAs.map((x) => (
        <OtherAskRow key={x.decisionId} a={x} />
      ))}
      {looseNeeds.map((it) => (
        <NeedRow key={it.key} it={it} />
      ))}
    </>
  );
  const needsN = filtered || finding ? all.filter((x) => waitsForYou(x)).length + looseN : needsYouItems(lens).length;
  const openN = defaultable().length;
  const goAll = openN >= 2 ? <Btn answers={askMarkAll(defaultable())} kind="text" size="sm" label={t("decision.goall", openN)} onClick={() => goOnAllDefaults()} /> : undefined;
  const cls = `onhand-list room-${room}${entering ? " entering" : ""}`;
  // D1234: an Auto at work now is one row under its own name; its rounds at rest are no rows of what is on
  // its way. While finding, every match is a row.
  const autos = finding ? [] : autosAtWork(lens);
  L.autoOf = new Map(autos.map((x) => [x.task.id, x.keep.id]));
  const rounds = roundIds(A.S.onHand?.keeps ?? []);
  const resting = (x: Task) => !finding && rounds.has(x.id) && !waitsForYou(x) && !L.autoOf.has(x.id);
  /** By project: each project's tasks under its name, an Auto's own rounds left to the Auto. */
  const byProject = () => {
    const shownIds = new Set(all.filter((x) => (!q || matches(x, q)) && !resting(x)).map((x) => x.id));
    return groups.map((g) => ({ g, tasks: g.tasks.filter((x) => shownIds.has(x.id)) })).filter((x) => x.tasks.length);
  };
  if (L.compact) {
    const found = listRows(all, {}, L.sort, q);
    const place = { project: usualProj, computer: L.usual };
    // While finding, or in another order than the urgent one, they are one run; else by state or project.
    const one = finding || L.sort !== "urgency";
    const items = (ts: Task[]) => roundsAsOne(ts, A.S.onHand?.keeps ?? [], L.rounds, L.autoOf); // D1152: an Auto's rounds are one row
    const at = new Map(found.map((x, i) => [x.id, i]));
    const secs: ListSection[] = one
      ? [{ key: "all", items: items(found) }]
      : L.by === "project"
        ? byProject().map(({ g, tasks }) => ({ key: g.key, name: g.name, items: items([...tasks].sort((a, b) => at.get(a.id)! - at.get(b.id)!)) }))
        : [
            { key: "needs", name: t("lane.needs_you"), n: needsN, lead: looseCards || undefined, items: items(found.filter((x) => waitsForYou(x))) },
            ...waySections(found.filter((x) => !waitsForYou(x) && !doneSign(x) && !resting(x))).map((s) => ({ ...s, items: items(s.tasks) })),
            { key: "done", name: t("lane.done"), items: items(found.filter((x) => !waitsForYou(x) && doneSign(x))) },
          ];
    if (looseCards && (one || L.by === "project")) secs.unshift({ key: "loose", name: t("lane.needs_you"), n: needsN, lead: looseCards, items: [] });
    L.order = secs.flatMap((x) => x.items.map((i) => i.task.id));
    return (
      <div class={`${cls} compact`}>
        {head(found)}
        {q && !found.length && !foundPast(q).length && <p class="none">{t("onhand.find.none")}</p>}
        <ListBoard
          room={room}
          sections={secs.filter((x) => x.items.length || x.lead)}
          empty={!finding}
          usual={place}
          projects={L.by !== "project" || one}
          onRounds={(id) => (L.rounds.has(id) ? L.rounds.delete(id) : L.rounds.add(id), A.changed())}
          focus={L.focus}
          sel={L.sel}
          onFocus={(id) => ((L.focus = id), (L.walked = true), A.changed())}
          onPick={(id, e) => pickClick(e, id, room)}
          onOpen={(id) => openRow(id, room)}
          onAction={(id, op) => {
            L.focus = id;
            L.walked = true;
            if (op === "open") return openRow(id, room);
            if (op === "pick") return toggle(id);
            L.sel.clear();
            L.sel.add(id);
            L.anchor = id;
            L.pickOp = op;
            A.changed();
          }}
          picking={L.picking}
          onPicking={(on, id) => {
            L.picking = on;
            if (!on) L.sel.clear();
            if (id) (L.sel.add(id), (L.anchor = id));
            A.changed();
          }}
        />
        {finding && <FoundPast q={q} />}
        {room !== "full" && !q && <PastLinks />}
        {bar}
      </div>
    );
  }
  if (L.by === "project" && !finding) {
    const secs = byProject().map(({ g, tasks }) => {
      const asks = tasks.filter((x) => waitsForYou(x));
      const way = wayOrder(tasks.filter((x) => !waitsForYou(x) && !doneSign(x) && !L.autoOf.has(x.id)).map((x) => ({ kind: "task" as const, id: x.id, task: x, part: g.key, carrier: "", done: false, at: 0 })), { keeps: [], going: isGoing, began: (x) => Date.parse(x.card?.openedAt ?? "") || 0 }).map((r) => r.task!);
      const mine = autos.filter((x) => tasks.includes(x.task));
      const done = tasks.filter((x) => !asks.includes(x) && !way.includes(x) && !L.autoOf.has(x.id));
      const folds = done.length >= FOLD_FROM;
      return { g, asks, way, mine, done, folds, open: !folds || L.doneIn.has(g.key) };
    });
    L.order = secs.flatMap((x) => [...x.asks, ...x.way, ...x.mine.map((y) => y.task), ...(x.open ? x.done : [])].map((y) => y.id));
    return (
      <div class={cls}>
        {head(all)}
        {looseCards && (
          <Section name={t("lane.needs_you")} n={looseN} end={goAll}>
            {looseCards}
          </Section>
        )}
        {secs.map(({ g, asks, way, mine, done, folds, open }) => (
          <Section key={g.key} name={g.name} n={asks.length + way.length + mine.length || undefined}>
            <Rows tasks={asks} room={room} headings={[g.name]} />
            <Rows tasks={way} room={room} headings={[g.name]} autos={mine} />
            {folds && <FoldLine words={foldWords(done)} open={open} onToggle={() => (L.doneIn.has(g.key) ? L.doneIn.delete(g.key) : L.doneIn.add(g.key), A.changed())} />}
            {open && <Rows tasks={done} room={room} headings={[g.name]} />}
          </Section>
        ))}
        {!secs.length && !looseCards && <p class="none">{t("onhand.list.none")}</p>}
        <TodoPart room={room} filtered={filtered} />
        {room !== "full" && <PastLinks />}
        {bar}
      </div>
    );
  }
  const f = L.filter;
  const show = (i: number) => !f || f === i;
  const keep = (ts: Task[]) => (q ? ts.filter((x) => matches(x, q)) : ts);
  // D360: a group stands as one card in its most urgent member's section (not while finding;
  // with a filter, only in its own section). Counts stay per task.
  // D517: a group with a part that waits for the person stands in 等你, where the head counts it.
  const laneOf = groupLaneOf(lanes);
  const bgs = (q ? [] : groupsOn(lens, lanes)).filter((b) => show(b.lane + 1));
  const inGroup = new Set(bgs.flatMap((b) => [...b.ids]));
  // D507: each helper that is on is its own sheet, its work under it until it lets go (the task ended
  // and its PR merged or closed): never scattered into 在做 or 今天做完. A helper whose work waits for
  // the person stands at the head of 等你; the rest under 你的帮手 after the waits. Find shows the tasks as rows.
  // D511: Auto takes the place of 你的帮手 and 一直在跑的 when the home sends Keeps:
  // each Keep one sheet; a task it owns stands under it (a Keep in rounds is its task), never in 在做
  // or 在等; one that waits for the person stays in 等你 once, its row naming the Keep.
  const keepsOn = A.S.onHand?.keeps;
  const ks = q || filtered || (lens && lens !== OTHER) ? [] : (keepsOn ?? []);
  // D1122: a piece of work handed to an Auto is a task of its own while it is on its way: a row in 进行中
  // under the Auto's name; its rounds never are.
  const handedOn = (id: string) => !rounds.has(id) && A.S.tasks.has(id) && onTheWay(A.S.tasks.get(id)!);
  const byKeep = ks.flatMap((k) => k.taskIds).filter((id) => !handedOn(id) && (!A.S.tasks.has(id) || !waitsForYou(A.S.tasks.get(id)!)));
  const hws = keepsOn || q || filtered || (lens && lens !== OTHER) ? [] : (A.S.onHand?.helpers ?? []);
  const kept = new Set([...hws.flatMap((h) => h.items.map((x) => x.taskId)), ...byKeep]);
  const helperYou = (h: HelperWork) => helperGlance(h) === "you" || h.items.some((x) => A.S.tasks.has(x.taskId) && stopIsYours(A.S.tasks.get(x.taskId)!));
  const hsYou = hws.filter(helperYou);
  const hsRest = hws.filter((h) => !helperYou(h));
  const hIds = (hs: HelperWork[]) => hs.flatMap((h) => h.items.filter((x) => A.S.tasks.has(x.taskId)).map((x) => x.taskId));
  const ungrouped = (ts: Task[]) => (inGroup.size || kept.size ? ts.filter((x) => !inGroup.has(x.id) && !kept.has(x.id)) : ts);
  const groupsIn = (lane: number) => bgs.filter((b) => b.lane === lane);
  const nIn = (lane: number) => lanes[lane]!.length;
  const needs = ungrouped(keep(lanes[LANE.needs]!));
  // D498 (D427): a task in rounds, at work on a round or resting till the next, stands under
  // 一直在跑的 (its rhythm), never under 在做 or 在等; one that asks or stopped stays in 等你.
  const inRounds = (x: Task) => !keepsOn && !!x.card?.rounds && ["working", "queued", "blocked"].includes(attention(x)) && !stoppedWait(x);
  // D1234: one row for an Auto at work, after the tasks; a filter's own rows are its tasks as they are.
  const wayAutos = filtered || f ? [] : autos.filter((x) => !inGroup.has(x.task.id));
  const asAuto = (x: Task) => !filtered && !f && !finding && rounds.has(x.id) && !waitsForYou(x);
  const workingAll = [...ungrouped(keep(lanes[LANE.working]!)), ...boardParts(lanes).mending.filter((x) => keep([x]).length > 0 && !inGroup.has(x.id) && !kept.has(x.id))].filter((x) => !asAuto(x));
  const working = workingAll.filter((x) => !inRounds(x));
  // D467: a wait nothing brings back and a task that didn't work out stand in 等你; 今天做完 is
  // today's; what finished before folds under it.
  const parts = boardParts([[], [], ungrouped(keep(lanes[LANE.waiting]!)), ungrouped(keep(lanes[LANE.done]!))]);
  const stoppedTs = parts.stopped;
  const readyTs = parts.ready; // D508: a PR ready to merge: the merge is the person's
  const failedTs = parts.failed;
  // D471: every task is one row in its section, said once; the head names none of them.
  const waiting = parts.waiting.filter((x) => !inRounds(x) && !asAuto(x));
  const ongoing = [...workingAll.filter(inRounds), ...parts.waiting.filter(inRounds)];
  const done = parts.today.filter((x) => !isGoing(x));
  // D1099: a round is done and the person is still in it: with the open work, never under 今天做完.
  const goingTs = [...parts.today, ...parts.earlier].filter(isGoing);
  const earlier = parts.earlier.filter((x) => !isGoing(x));
  const leftTs = f ? [] : parts.left; // D1164
  const earlierOpen = earlierShown || f === 4 || !!q;
  const loose = !q && looseIn(lens);
  const looseWs = loose ? A.S.armedWaiters().filter((w) => !w.taskId) : [];
  const missed = loose ? A.S.missedToday() : [];
  const calls = loose ? (A.S.onHand?.calls ?? []) : [];
  const liveCalls = calls.filter((c) => CALL_LIVE.includes(c.state));
  const endedCalls = calls.filter((c) => callEnded(c.state) && c.state !== "held");
  // D297: tasks waiting on one account's limit share one reset: drawn together under one line.
  const limitGroups = groupLimits(waiting.filter((x) => !quietWait(x)));
  const causeGroups = groupCauses(waiting.filter((x) => !quietWait(x) || longWait(x)));
  const gathered = [...causeGroups, ...limitGroups].flatMap((g) => g.tasks);
  const grouped = new Set(gathered.map((x) => x.id));
  // D1280 (7): what has waited two days or more with no known end never folds away: the oldest first, after the rest.
  const long = waiting.filter((x) => !grouped.has(x.id) && longWait(x)).sort((a, b) => (waitsSince(A.S.waiterFor(a.id)) ?? "").localeCompare(waitsSince(A.S.waiterFor(b.id)) ?? ""));
  const longShown = L.longOn || f === 3 || q ? long : long.slice(0, LONG_SHOWN);
  const quiet = waiting.filter((x) => quietWait(x) && !grouped.has(x.id) && !long.includes(x));
  // D1276: a failure stays in sight until this device opened it, though it finished before this device kept track.
  const fresh = (x: Task) => statusOf(x.id, attention(x), x.card?.updatedAt) === "new" || (attention(x) === "failed" && !looked(x));
  const newer = done.filter(fresh);
  const seen = done.filter((x) => !fresh(x));
  // D287: a fold earns its line from three: one or two quiet waits or seen results stay in sight.
  const quietFolds = quiet.length >= FOLD_FROM;
  const seenFolds = seen.length + missed.length + endedCalls.length >= FOLD_FROM;
  const quietOpen = !quietFolds || L.quietOn || f === 3 || !!q;
  // D1122 (D1028 (2)): 进行中 takes the place of 在做, 在等 and 还没完的: everything on its way, by who
  // carries it, in the order it was opened, so a step landing moves nothing. What draws together (one
  // account's limit) and the folded quiet waits stand after the rows.
  const wayRows = wayOrder(
        [...(show(2) ? [...working, ...goingTs] : []), ...(show(3) ? [...waiting.filter((x) => !grouped.has(x.id) && !long.includes(x) && !(quietFolds && quiet.includes(x)))] : [])].map((x) => ({ kind: "task" as const, id: x.id, task: x, part: "inprogress", carrier: carrierOf(keepsOn ?? [], x.id), done: false, at: 0 })),
        { keeps: keepsOn ?? [], going: isGoing, began: (x) => Date.parse(x.card?.openedAt ?? "") || 0 },
      );
  // D1234: the fold takes only what waits, as in the sidebar.
  const wayCut = wayFold(wayRows, !!f || !!q || filtered, (r) => staysInSight(r.task!, workSeen.board));
  const wayFolds = wayCut.folded > 0;
  const wayShown = L.wayOn ? wayRows : wayCut.rows;
  const wayBy = new Set(wayRows.map((r) => r.carrier));
  const wayHeads = [...wayBy].some(Boolean);
  const wayRest = [...gathered, ...longShown, ...(quietFolds && quietOpen ? quiet : [])];
  const wayN = q || filtered || f ? wayRows.length + (show(3) ? gathered.length + long.length + (quietFolds ? quiet.length : 0) : 0) : wayCount(lens);
  const doneOpen = !seenFolds || doneOpenKept() || f === 4 || !!q;
  // The order the keys walk, as drawn.
  const gIds = (lane: number) => groupsIn(lane).flatMap((b) => b.rows.flatMap((r) => (r.kind === "task" && b.ids.has(r.taskId) ? [r.taskId] : [])));
  L.order = [...hIds(hsYou), ...gIds(0), ...needs.map((x) => x.id), ...stoppedTs.map((x) => x.id), ...readyTs.map((x) => x.id), ...failedTs.map((x) => x.id), ...gIds(1), ...gIds(2), ...wayShown.map((r) => r.id), ...wayAutos.map((x) => x.task.id), ...wayRest.map((x) => x.id), ...hIds(hsRest), ...ongoing.map((x) => x.id), ...leftTs.map((x) => x.id), ...gIds(3), ...newer.map((x) => x.id), ...(doneOpen ? seen : []).map((x) => x.id), ...(earlierOpen ? earlier : []).map((x) => x.id)].filter((id) => {
    const lane = stoppedTs.some((x) => x.id === id) || readyTs.some((x) => x.id === id) || failedTs.some((x) => x.id === id) ? 0 : parts.waiting.some((x) => x.id === id) ? LANE.waiting : laneOf(id);
    return show(lane + 1) || inGroup.has(id) || kept.has(id);
  });
  const asks = [...needs, ...stoppedTs, ...readyTs, ...failedTs];
  const before = hsYou.length + groupsIn(0).length + looseN;
  const shown = needs.length + stoppedTs.length + readyTs.length + failedTs.length + working.length + wayAutos.length + goingTs.length + waiting.length + ongoing.length + leftTs.length + done.length + earlier.length + inGroup.size + kept.size;
  return (
    <div class={`onhand-list room-${room}${entering ? " entering" : ""}`}>
      {head(all)}
      {q && !shown && !(finding && foundPast(q).length) && <p class="none">{t("onhand.find.none")}</p>}
      {asks.length + before > 0 && show(1) && (
        <Section name={t("lane.needs_you")} n={needsN} end={goAll}>
          {/* What needs you is answered in place: its card, not a row. */}
              {hsYou.map((h) => (
                <HelperSheet key={h.id} h={h} room={room} />
              ))}
              {groupsIn(0).map((b) => (
                <GroupCard key={b.g.id} b={b} room={room} />
              ))}
              {looseCards}
              {/* D467: what stopped and what didn't work out, said plainly with the one action. */}
              <Rows tasks={asks} room={room} />
        </Section>
      )}
      {wayRows.length + wayAutos.length + wayRest.length + (quietFolds && show(3) ? quiet.length : 0) + (show(2) ? liveCalls.length + groupsIn(1).length : 0) + (show(3) ? looseWs.length + groupsIn(2).length : 0) > 0 && (
        <Section name={t(f === 2 ? "lane.working" : f === 3 ? "lane.waiting" : "sidebar.way")} n={wayN}>
          {show(2) && groupsIn(1).map((b) => <GroupCard key={b.g.id} b={b} room={room} />)}
          {show(3) && groupsIn(2).map((b) => <GroupCard key={b.g.id} b={b} room={room} />)}
          {show(2) && liveCalls.map((c) => <CallRow key={c.callId} c={c} />)}
          {/* D1152: one group draws one head; two or more each say whose they are, quieter. */}
          {[...wayBy].map((by) => {
            const mine = wayShown.filter((r) => r.carrier === by).map((r) => r.task!);
            if (!mine.length) return null;
            const name = by ? (keepsOn?.find((k) => k.id === by)?.title ?? "") : wayBy.size > 1 ? t("sidebar.way.you") : "";
            return (
              <Fragment key={by}>
                {name && <p class="sub-h">{name}</p>}
                <Rows tasks={mine} room={room} headings={[name]} autos={wayHeads ? [] : wayAutos} />
              </Fragment>
            );
          })}
          {(wayHeads || !wayRows.length) && wayAutos.length > 0 && (
            <>
              {wayHeads && <p class="sub-h">{t("keep.section")}</p>}
              <Rows tasks={[]} room={room} autos={wayAutos} />
            </>
          )}
          {wayFolds && <FoldLine words={L.wayOn ? t("onhand.fold.close") : t("sidebar.way.more", wayCut.folded)} open={L.wayOn} onToggle={() => ((L.wayOn = !L.wayOn), A.changed())} />}
          {show(3) && causeGroups.map((g) => <CauseGroup key={g.cause.key} g={g} room={room} />)}
          {show(3) && limitGroups.map((g) => <LimitGroup key={g.key} g={g} room={room} />)}
          {show(3) && !filtered && looseWs.map((w) => <LooseWait key={w.waiterId} w={w} />)}
          {show(3) && long.length > 0 && <Rows tasks={longShown} room={room} />}
          {show(3) && long.length > LONG_SHOWN && f !== 3 && !q && <FoldLine words={L.longOn ? t("onhand.fold.close") : t("onhand.wait.long", long.length - LONG_SHOWN)} open={!!L.longOn} onToggle={() => ((L.longOn = !L.longOn), A.changed())} />}
          {show(3) && quietFolds && f !== 3 && !q && <FoldLine words={t("onhand.wait.quiet", quiet.length)} open={quietOpen} onToggle={() => ((L.quietOn = !L.quietOn), A.changed())} />}
          {show(3) && quietFolds && quietOpen && <Rows tasks={quiet} room={room} />}
        </Section>
      )}
      {/* D511: Auto: what Ducter keeps on for the person, each its own sheet, after the waits. */}
      {/* D507: the person's helpers, each its own sheet with the work it keeps, after the waits. */}
      {hsRest.length > 0 && show(2) && (
        <Section name={t("peers.helpers.title")}>
          {hsRest.map((h) => (
            <HelperSheet key={h.id} h={h} room={room} />
          ))}
        </Section>
      )}
      {/* D498: what keeps going on its own rhythm (a task in rounds), after the waits. */}
      {ongoing.length > 0 && show(2) && (
        <Section name={t("og.tab")}>
          <Rows tasks={ongoing} room={room} />
        </Section>
      )}
      {/* D1164: what the person left stopped: nothing comes of it by itself, and nobody waits for it. */}
      {leftTs.length > 0 && (
        <Section name={t("onhand.left")} n={leftTs.length}>
          <Rows tasks={leftTs} room={room} headings={[t("onhand.left")]} />
        </Section>
      )}
      {/* D467 round 3: with nothing of today's left to draw, only yesterday's fold, no heading. */}
      {done.length + missed.length + endedCalls.length + groupsIn(3).length === 0 && earlier.length > 0 && show(4) && (
        <div class="done-earlier">
          {f !== 4 && !q && <FoldLine words={t("onhand.done.yesterday", earlier.length)} open={earlierOpen} onToggle={() => ((earlierShown = !earlierShown), A.changed())} />}
          {earlierOpen && <Rows tasks={earlier} room={room} />}
        </div>
      )}
      {done.length + missed.length + endedCalls.length + groupsIn(3).length > 0 && show(4) && (
        <Section name={t("lane.done")} n={done.length}>
          {groupsIn(3).map((b) => (
            <GroupCard key={b.g.id} b={b} room={room} />
          ))}
          <Rows tasks={newer} room={room} />
          {seenFolds && f !== 4 && !q && (
            <FoldLine words={foldWords(seen, missed.length + endedCalls.length)} open={doneOpen} onToggle={() => keepDoneOpen(!doneOpenKept())} />
          )}
          {doneOpen && (
            <>
              {!seenFolds && newer.length > 0 && seen.length + missed.length + endedCalls.length > 0 && <p class="sub-h">{t("onhand.done.seen.head")}</p>}
              {endedCalls.map((c) => <CallRow key={c.callId} c={c} />)}
              {missed.map((w) => (
                  <div class="trow loose" key={w.waiterId}>
                    <span class="tmain static">
                      <span class="l1">
                        <WaitBubble w={w} />
                        <span class="t">{w.reason}</span>
                      </span>
                      <span class="l2">
                        <span class="w">{t("wait.missed", w.unmet ?? t("wait.missed.ranout"))}</span>
                      </span>
                    </span>
                    <span class="tacts on">
                      <Btn kind="text" size="sm" label={t("wait.rearm")} about={w.reason} onClick={() => A.waiterAction(w.waiterId, "rearm")} />
                    </span>
                  </div>
                ))}
              <Rows tasks={seen} room={room} />
            </>
          )}
          {/* D467: 今天做完 is today's; yesterday's folds away under it, one tap from sight. */}
          {earlier.length > 0 && f !== 4 && !q && <FoldLine words={t("onhand.done.yesterday", earlier.length)} open={earlierOpen} onToggle={() => ((earlierShown = !earlierShown), A.changed())} />}
          {earlier.length > 0 && earlierOpen && <Rows tasks={earlier} room={room} />}
        </Section>
      )}
      <TodoPart room={room} filtered={filtered || !!f || finding} />
      {/* D285, D1099: what matches among earlier tasks is listed here, then the way to all of them. */}
      {finding && <FoundPast q={q} />}
      {/* D357: the person's to-dos in their own apps: a few, the rest folded. */}
      {!q && !f && !filtered && <TodoGroup lens={lens} />}
      {/* D285: 做过的事 / Past tasks: what you have seen, and everything before it.
          D702: with the project column they live in the rail's foot; a phone keeps one
          quiet line. */}
      {room !== "full" && !q && <PastLinks />}
      {bar}
    </div>
  );
}

/** 待办 / To-dos: the person's own, where no sidebar holds them. */
function TodoPart({ room, filtered }: { room: Room; filtered: boolean }) {
  if (sidebarShown(room) || filtered || narrowedTo()) return null;
  const n = (sidebarView().todos ?? []).filter((x) => !x.doneAt).length;
  return (
    <Section name={t("sidebar.todo")} n={n || undefined}>
      <TodoSheet />
    </Section>
  );
}

// ---------- groups (D360) ----------

/** Groups unfolded this session (a folded card shows what is live and the next in line). */
const groupOpen = new Set<string>();

/** A part's mark, every row's own (D1152): a part still held waits its turn. */
const PartMark = ({ task, k }: { task?: Task; k: ReturnType<typeof markOf> }) => (task ? <TaskMark x={task} /> : <RowMark k={k === "dropped" ? "stopped" : k} />);

/** D430: a part's name: the person's own words when it does one line of their message, else its title. */
function partWords(r: MemberRow): string {
  const lines = r.kind === "task" ? linesOfPart(r.taskId) : linesOfPart(undefined, r.key);
  if (lines.length === 1) return lines[0]!.words;
  if (r.kind === "held") return r.title;
  const task = A.S.tasks.get(r.taskId);
  return task ? nameWords(task) || t("task.unknown") : t("task.unknown");
}

/** What a member's row says at its right: how long it has worked, when it came back, or that it waits its turn. */
function memberWhen(r: MemberRow, task: Task | undefined): string {
  if (r.kind === "held") return r.device ? t("group.held.on", computerName(r.device)) : t("group.held");
  if (!task) return "";
  const a = attention(task);
  if (a === "working" || a === "queued") return timeOf(task) === t("time.now") ? t("onhand.card.started") : timeOf(task);
  if (a === "blocked") return waitNext(A.S.waiterFor(task.id)).text || stateLabel(a);
  const prr = prRowOf(task); // D508: a part whose PR is open isn't done
  if (prr) return prWords(task, prr.said);
  if (a === "done" || a === "done_claimed") return task.card?.updatedAt ? soon(task.card.updatedAt) : stateLabel(a);
  return stateLabel(a);
}

/**
 * D360: a group of tasks that are one piece of work, as one card: its name, how far along (beads, one
 * per part, and the conversation's count, 好了 1 个，还有 2 个, D430), its parts in order (each opens its
 * task; one waiting its turn says 排着), how they run (一个做完接下一个), and, when a part didn't work
 * out, the person's three ways on. A part that needs the person shows its question inside the card:
 * what needs you never folds. D430: no counter noun; a part is named by its own words (partWords).
 */
function GroupCard({ b, room }: { b: BoardGroup; room: Room }) {
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const open = groupOpen.has(b.g.id);
  const { shown, rest } = open ? { shown: b.rows, rest: 0 } : foldedRows(b, (id) => A.S.tasks.has(id) && isAtWork(A.S.tasks.get(id)!));
  const send = (op: "rename" | "dissolve" | "order" | "move" | "next" | "drop_rest" | "remove", extra: Record<string, unknown> = {}) => A.send({ t: "task_group", op, groupId: b.g.id, ...extra } as never);
  const held = b.rows.filter((r): r is Extract<MemberRow, { kind: "held" }> => r.kind === "held");
  const live = b.rows.some((r) => r.kind === "task" && (r.attention === "working" || r.attention === "queued"));
  const count = groupCount(b.rows);
  const countWords = count ? t("asks.count", count.done, count.left) : "";
  const stopWords = b.stopped ? { ended: partWords(b.rows[b.stopped.part - 1]!), next: partWords(b.rows[b.stopped.next - 1]!) } : undefined;
  const save = () => {
    const n = (draft ?? "").trim();
    if (n && n !== b.g.name) send("rename", { name: n });
    setDraft(null);
  };
  const flip = (key: string) => (groupOpen.has(key) ? groupOpen.delete(key) : groupOpen.add(key), A.changed());
  const toggle = () => flip(b.g.id);
  const checksKey = `checks:${b.g.id}`;
  const checksOpen = groupOpen.has(checksKey);
  const one = b.rows.length === 1; // D1257: a lone number, and a track of one, say nothing
  // D454: a group none of whose parts is at work can leave On hand (what waits after a stopped part goes with it).
  const fin = finishedGroup(b);
  const finItems = fin ? finishedMenu(fin) : [];
  const ref = useRef<HTMLDivElement>(null);
  useSwipeAway(ref, fin);
  // D467: a part at work says what it is on now: its history, asked once, gives the line its words.
  const atWork = b.rows.flatMap((r) => (r.kind === "task" && markOf(r) === "working" ? [r.taskId] : []));
  useEffect(() => {
    for (const id of atWork) {
      const x = A.S.tasks.get(id);
      if (x) ensureSteps(x);
    }
  }, [atWork.join(","), A.S.welcomed]);
  return (
    <div ref={ref} class={`tgroup${live ? " at-work" : ""}${one ? " one" : ""}${b.stopped ? " stopped" : ""}${fin ? " fin" : ""}`} data-group={b.g.id} data-look={A.lookOf(b.g.persona)} role="group" aria-label={countWords ? spoken(A.L, b.g.name, countWords) : b.g.name}>
      <div class="ghead">
        {/* D546: whose line of work it is, once there is more than one partner (a part's own row says it again only when another's). */}
        <PartnerMark persona={b.g.persona} />
        {draft === null ? (
          <span class="gname">{b.g.name}</span>
        ) : (
          <input
            class="gname-input"
            value={draft}
            aria-label={t("group.rename")}
            title={t("group.rename.keys")}
            autoFocus
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") e.stopPropagation(), setDraft(null);
            }}
            onBlur={save}
          />
        )}
        {countWords && <span class="gcount">{countWords}</span>}
        {fin && <AwayX f={fin} />}
        <MoreButton label={t("group.menu")} open={menu} onClick={() => setMenu(!menu)} />
      </div>
      {/* D467: the parts as one track: done, at work (breathing), needs you, didn't work, in line. */}
      {!one && (
        <span class="gtrack" aria-hidden="true">
          {b.rows.map((r) => (
            <i key={r.kind === "task" ? r.taskId : r.key} class={`gseg b-${markOf(r)}`} />
          ))}
        </span>
      )}
      {/* D385: a hand-over's plan, its making, review together. */}
      {b.g.hand && <HandBlock g={b.g} />}
      {menu && (
        <Menu class="gmenu" label={b.g.name} onClose={() => setMenu(false)}>
          {finItems
            .filter((k) => k !== "remove")
            .map((k) => (
              <MenuItem key={k} class="btn text sm" onClick={() => (setMenu(false), runFinished(k, fin!, room === "full"))}>
                <span class="lbl">{t(`away.${k}`)}</span>
              </MenuItem>
            ))}
          <MenuItem class="btn text sm" onClick={() => (setMenu(false), setDraft(b.g.name))}>
            <span class="lbl">{t("group.rename")}</span>
          </MenuItem>
          <MenuItem class="btn text sm" onClick={() => (setMenu(false), send("order", { order: b.g.order === "one_by_one" ? "side_by_side" : "one_by_one" }))}>
            <span class="lbl">{b.g.order === "one_by_one" ? t("group.toSide") : t("group.toLine")}</span>
          </MenuItem>
          <MenuItem class="btn text sm" onClick={() => (setMenu(false), send("dissolve"))}>
            <span class="lbl">{t("group.ungroup")}</span>
          </MenuItem>
          {fin && (
            <MenuItem class="btn text sm" onClick={() => (setMenu(false), runFinished("remove", fin, room === "full"))}>
              <span class="lbl">{t("away.remove")}</span>
            </MenuItem>
          )}
        </Menu>
      )}
      <ol class="gparts">
        {[...shown, ...(checksOpen ? b.aside : [])].map((r) => {
          const task = r.kind === "task" ? A.S.tasks.get(r.taskId) : undefined;
          const k = markOf(r);
          const d = task && k === "needs" ? A.S.pendingDecision(task.id) : undefined;
          const hi = r.kind === "held" ? held.indexOf(r) : -1;
          return (
            <li key={r.kind === "task" ? r.taskId : r.key} class={`gpart m-${k}${task && L.focus === task.id && room !== "phone" ? " kfocus" : ""}`} data-row={task?.id}>
              {!one && (
                <span class="gidx" aria-hidden="true">
                  {"as" in r ? "" : r.part}
                </span>
              )}
              <PartMark task={task} k={k} />
              {task ? (
                <TaskLink class="gtitle" id={task.id} full={room === "full"} title={wholeTitle(task)} onOpen={() => ((L.focus = task.id), A.go({ name: "task", id: task.id, full: room === "full" }))}>
                  {partWords(r)}
                </TaskLink>
              ) : (
                <span class="gtitle is-held">{r.kind === "held" ? partWords(r) : ""}</span>
              )}
              <span class="gwhen">{memberWhen(r, task)}</span>
              {/* D467: a part at work says what it is on now, as every card does. */}
              {task && k === "working" && <span class="gnow">{storyOf(task).words}</span>}
              {hi > 0 && room !== "phone" && <Btn kind="text" size="sm" label={t("group.up")} about={r.kind === "held" ? r.title : ""} onClick={() => send("move", { member: (r as { key: string }).key, to: hi - 1 })} />}
              {d && (
                <div class="gask">
                  <p>{d.stalled?.what || d.said || d.question}</p>
                  {replying(d) ? <AskReply d={d} about={title(task!)} /> : <span class="gacts"><AskActs d={d} about={title(task!)} onOpen={() => openRow(task!.id, room)} /></span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {rest > 0 && <FoldLine words={t("group.more.tasks", rest)} open={false} onToggle={toggle} />}
      {open && b.rows.length > 3 && <FoldLine words={t("onhand.fold.close")} open onToggle={toggle} />}
      {b.aside.length > 0 && <FoldLine words={checksWords(b.aside)} open={checksOpen} onToggle={() => flip(checksKey)} />}
      {b.stopped ? (
        <div class="gstop">
          <p>{b.stopped.waiting > 1 ? t(`group.stopped.${b.stopped.why}.many`, stopWords!.ended) : t(`group.stopped.${b.stopped.why}`, stopWords!.ended, stopWords!.next)}</p>
          <span class="gacts">
            <Btn kind="secondary" size="sm" label={t("group.retry")} onClick={() => A.continueTask(`past:${b.stopped!.taskId}:continue`, b.stopped!.taskId, t("group.retry"))} />
            <Btn kind="secondary" size="sm" label={t("group.go")} onClick={() => send("next")} />
            <Btn kind="text" size="sm" label={t("group.drop")} onClick={() => send("drop_rest")} />
          </span>
        </div>
      ) : (
        held.length > 0 && (
          <p class="gfoot">
            <LineGlyph side={b.g.order === "side_by_side"} />
            <span>{b.g.order === "side_by_side" ? t("group.side") : t("group.line")}</span>
          </p>
        )
      )}
    </div>
  );
}

/** D1257: the open tasks a card folds, by what they are: 5 个复审，1 个实测 / 5 reviews, 1 test. */
export function checksWords(aside: BoardGroup["aside"]): string {
  const n = (as: Aside["as"]) => aside.filter((r) => r.as === as).length;
  const said = (key: string, k: number) => (k ? [t(k === 1 ? `${key}.one` : key, k)] : []);
  const rest = n("other");
  return [...said("group.checks.review", n("review")), ...said("group.checks.test", n("test")), ...(rest ? [t("group.more.tasks", rest)] : [])].join(SAY_MARKS[A.L.lang].comma);
}

/** How the parts run, drawn: three beads on one thread (one after another) or side by side. */
const LineGlyph = ({ side }: { side: boolean }) => (
  <svg class="gline" viewBox="0 0 28 12" width="28" height="12" aria-hidden="true">
    {side ? (
      <>
        <path d="M3 3h22M3 9h22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.55" />
      </>
    ) : (
      <>
        <path d="M4 6h20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.45" />
        <circle cx="5" cy="6" r="2.6" fill="currentColor" />
        <circle cx="14" cy="6" r="2.6" fill="currentColor" opacity="0.7" />
        <path d="M21 3.4l3 2.6-3 2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </>
    )}
  </svg>
);

/**
 * D357: 你的待办 / Your to-dos (GitHub 上标给你的 / Assigned to you on GitHub when it is the only
 * source): only while a source is on, under All or that source's lens. At most three stand as
 * cards (GLANCE_MAX: a review request, a mention, a due line, the newest); the rest fold under
 * 还有 n 个 / n more, which opens in place with Find, chips and pages. Nothing for someone with no source.
 */
function TodoGroup({ lens }: { lens: string }) {
  useEffect(() => {
    // The sources frame keeps coming once asked (on each connection; the look it starts is ETag'd:
    // free when nothing changed).
    if (A.S.welcomed) A.send({ t: "sources" });
  }, [A.S.welcomed]);
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (TF.scroll && ref.current) (TF.scroll = false), ref.current.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  const frame = TS.frame;
  if (!frame?.sources.length) return null;
  if (lens && !lens.startsWith("src:")) return null;
  const sources = lens ? frame.sources.filter((s) => `src:${s.id}` === lens) : frame.sources;
  if (!sources.length) return null;
  const glance = (frame.glance ?? []).filter((g) => sources.some((s) => s.id === g.source));
  const c = todoCounts(sources, glance);
  // D359: the pile stands at the head of the group (every source's, so under All or a lone source's lens).
  const pile = frame.pile && (!lens || frame.sources.length === 1) ? frame.pile : undefined;
  // Silence: a source that reads and has nothing open draws nothing (the pile's day line still shows a cleared day).
  if (!glance.length && !c.rest && !c.review && !TF.open && !(pile && (pile.open > 0 || pile.clearedToday > 0))) return null;
  const toggle = () => {
    TF.open = !TF.open;
    if (TF.open && !TF.items.length) askFold(1);
    A.changed();
  };
  return (
    <section class="tsec todo-group" aria-label={todoGroupName(sources)} ref={ref as never}>
      <h2>
        {/* Several sources: their marks before the name (one is named by the heading itself). */}
        {sources.length > 1 && (
          <span class="todo-marks" aria-hidden="true">
            {[...new Set(sources.map((s) => s.kind))].map((k) => (
              <BrandMark key={k} name={k} size={18} />
            ))}
          </span>
        )}
        <span class="nm">{todoGroupName(sources)}</span>
      </h2>
      {pile ? (
        <>
          {/* D467: one calm card on the board: what the sort found, its one action; the whole
              triage (the pile, the cards, every to-do) behind 看看全部. */}
          <SourceSummary pile={pile} kind={sources[0]!.kind} review={c.review} />
          {(pile.open > 0 || glance.length > 0) && <FoldLine words={srcOpen ? t("onhand.src.hide") : t("onhand.src.all", pile.open)} open={srcOpen} onToggle={() => ((srcOpen = !srcOpen), A.changed())} />}
          {srcOpen && (
            <div class="src-all">
              <PileBlock pile={pile} />
              {glance.length > 0 && (
                <div class="ocards">
                  {glance.map((g) => (
                    <TodoCard key={g.ref} i={g} />
                  ))}
                </div>
              )}
              {(c.rest > 0 || c.review > 0 || TF.open) && <FoldLine words={t("onhand.todos.more", c.rest)} open={TF.open} onToggle={toggle} />}
              {TF.open && <TodoFold sources={sources} shown={glance.map((g) => g.ref)} />}
            </div>
          )}
        </>
      ) : (
        <>
          {glance.length > 0 && (
            <div class="ocards">
              {glance.map((g) => (
                <TodoCard key={g.ref} i={g} />
              ))}
            </div>
          )}
          {(c.rest > 0 || c.review > 0 || TF.open) && <FoldLine words={t("onhand.todos.more", c.rest)} open={TF.open} onToggle={toggle} />}
          {TF.open && <TodoFold sources={sources} shown={glance.map((g) => g.ref)} />}
        </>
      )}
    </section>
  );
}

/** D467: the whole triage behind the summary card, unfolded this session. */
let srcOpen = false;

/** D467: what the sort found, as facts that add up to the open count: each group's count, and what
 *  is already under way (handed over, or bound to a task) as the rest. The lead is the first group
 *  with something in it; a PR waiting for review is said apart (it is no assigned issue). */
export function sourceFacts(pile: PileView, name: string): { lead: string; leadGroup: string; facts: string[] } {
  if (pile.sorting) return { lead: t("pile.sorting"), leadGroup: "", facts: [t("pile.sorting.read", pile.sorting.read), t("pile.sorting.of", pile.sorting.of)] };
  if (!pile.sortedAt || !pile.read) return { lead: pile.open > 0 ? t("pile.first.lede", name) : t("pile.clear"), leadGroup: pile.open > 0 ? "first" : "", facts: [] };
  const g = pile.groups;
  const all: [string, number][] = [
    ["do", g.do],
    ["decide", g.decide],
    ["close", g.close],
    ["later", g.later],
    ["unread", pile.unread],
    ["taken", pileTaken(pile)],
  ];
  const words = (k: string, n: number) => (k === "do" ? t("onhand.src.do", n, name) : k === "decide" ? A.L.n("onhand.src.decide", n, n) : t(`onhand.src.${k}`, n));
  const there = all.filter(([, n]) => n > 0);
  if (!there.length) return { lead: t("pile.clear"), leadGroup: "", facts: [] };
  const [lk, ln] = there[0]!;
  return { lead: words(lk, ln), leadGroup: lk, facts: there.slice(1).map(([k, n]) => words(k, n)) };
}

/** D467: the to-dos as one card of the board's own shape: the app's mark in the state mark's place,
 *  what the sort found (its lead, then the rest as quiet facts, each its own element), and the one
 *  action at the right. No art and no giant numeral: those are the triage's, behind 看看全部. */
function SourceSummary({ pile, kind, review }: { pile: PileView; kind: string; review: number }) {
  const name = A.S.personaName;
  const f = sourceFacts(pile, name);
  // D498: what is the person's own leads: PRs whose review is asked of them, a row of its own with
  // its way in; the offer follows at a sane size: a few picked, never the whole pile in one press.
  const lead = f.leadGroup === "do" ? t("onhand.src.offer", pile.groups.do) : f.lead;
  const facts = pile.sorting ? f.facts : [];
  const act =
    f.leadGroup === "do" ? (
      <Btn kind="secondary" size="sm" label={t("onhand.src.pick")} about={f.lead} onClick={() => openHand({ door: "do", doCount: pile.groups.do, pick: true })} />
    ) : f.leadGroup === "decide" ? (
      <Btn kind="secondary" size="sm" label={t("pile.act.decide")} about={f.lead} onClick={() => openPile("decide")} />
    ) : f.leadGroup === "close" ? (
      <Btn kind="secondary" size="sm" label={t("pile.act.close")} about={f.lead} onClick={() => openPile("close")} />
    ) : f.leadGroup === "first" ? (
      <Btn kind="secondary" size="sm" label={t("pile.first")} about={f.lead} onClick={() => A.send({ t: "pile_sort" })} />
    ) : null;
  return (
    <div class="ocards src-sheet">
    {review > 0 && !pile.sorting && (
      <div class="ocard src-sum src-asked">
        <span class="omain static">
          <span class="omark k-src" aria-hidden="true">
            <BrandMark name={kind} size={18} />
          </span>
          <span class="otx">
            <span class="o1">
              <span class="t offer">{t("onhand.src.review", review)}</span>
            </span>
          </span>
        </span>
        <span class="ocol">
          <span class="oacts on">
            <Btn kind="secondary" size="sm" label={t("onhand.src.review.go")} about={t("onhand.src.review", review)} onClick={() => ((srcOpen = true), A.changed())} />
          </span>
        </span>
      </div>
    )}
    <div class="ocard src-sum">
      <span class="omain static">
        <span class="omark k-src" aria-hidden="true">
          <BrandMark name={kind} size={18} />
        </span>
        <span class="otx">
          <span class="o1">
            <span class="t offer">{lead}</span>
          </span>
          {facts.length > 0 && (
            <span class="o2 facts">
              {facts.map((x) => (
                <span key={x} class="fact">
                  {x}
                </span>
              ))}
            </span>
          )}
          {pile.sorting && (
            <span class="pile-bar" aria-hidden="true">
              <span style={{ width: `${Math.round((100 * pile.sorting.read) / Math.max(1, pile.sorting.of))}%` }} />
            </span>
          )}
        </span>
      </span>
      {act && (
        <span class="ocol">
          <span class="oacts on">{act}</span>
        </span>
      )}
    </div>
    </div>
  );
}

/** D1153: how many Autos are on duty (a task following one thing is that task, never one). A home from
 *  before Autos sends none: what keeps going on its own (D285), as it always counted. */
export function ongoingCount(): number {
  const o = A.S.onHand;
  if (!A.S.beforeAutos) return autosOnDuty(o?.keeps);
  const routines = (o?.routines ?? []).filter((r) => r.state !== "ended" && r.state !== "dismissed").length;
  // D498: a task in rounds counts while a round runs too (its wait is re-armed only after it).
  const tasks = new Set([...(o?.waiters ?? []).filter((w) => w.taskId && !w.routineId && w.state === "armed").map((w) => w.taskId), ...(o?.tasks ?? []).filter((c) => c.rounds).map((c) => c.taskId)]).size;
  return routines + tasks;
}

/** The way to the Auto page: its name with how many are on duty; with none, its name alone. */
export const autosLink = (): string => (ongoingCount() > 0 ? t("og.link", ongoingCount()) : t("keep.section"));

/** D702: the places at the foot of All tasks where no sidebar holds them; Auto is one with none too (D1154). */
function PastLinks() {
  return (
    <div class="past-links">
      <PastLink words={autosLink()} tab="ongoing" />
      <PastLink words={t("past.link")} />
      {/* D300: 替你做过的 / Done for you: what went out in the person's name. */}
      <button class="past-link" onClick={() => openDid()}>
        <span>{t("did.link")}</span>
        <Chev />
      </button>
    </div>
  );
}

function PastLink({ words, q, tab }: { words: string; q?: string; tab?: "ongoing" }) {
  return (
    <button class="past-link" onClick={() => openPast(q ?? "", tab ?? "past")}>
      <span>{words}</span>
      <Chev />
    </button>
  );
}

function LooseWait({ w }: { w: NonNullable<ReturnType<typeof A.S.armedWaiters>>[number] }) {
  const live = !!(w.check || w.event);
  return (
    <div class="trow loose">
      <span class="tmain static">
        <span class="l1">
          {live ? <WaitBubble w={w} /> : null}
          <span class="t">{live ? waitLine(w.reason) : w.reason}</span>
        </span>
        {waitCaption(w) && (
          <span class="l2">
            <span class="w">{waitCaption(w)}</span>
          </span>
        )}
        {live && <Groove w={w} />}
      </span>
      {live && (
        <span class="tacts on">
          <Btn kind="text" size="sm" label={t("wait.cancel")} about={w.reason} onClick={() => A.waiterAction(w.waiterId, "cancel")} />
        </span>
      )}
    </div>
  );
}

/** Whether the sidebar stands beside: its Find anything is then the one Find (D1152). */
const sidebarShown = (room: Room) => room === "full" && sidebarStands();

const openFind = () => ((L.seek = true), A.changed());
const closeFind = () => ((L.seek = false), (L.find = ""), A.changed());

const FindGlyph = () => (
  <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
    <circle cx="7" cy="7" r="4.4" />
    <path d="M10.3 10.3 13.5 13.5" />
  </svg>
);

/** Find: narrows the list as you type; Esc or Clear lets go. auto: opened from its glyph, so it takes the caret. */
function Find({ auto }: { auto?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => void (auto && ref.current?.focus()), []);
  return (
    <label class="find">
      <FindGlyph />
      <input
        id="onhand-find"
        ref={ref}
        type="search"
        value={L.find}
        placeholder={t("onhand.find.placeholder")}
        aria-label={t("onhand.find.placeholder")}
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => ((L.find = e.currentTarget.value), (L.focus = ""), A.changed())}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.stopPropagation(), e.preventDefault(), ref.current?.blur(), closeFind();
          if (e.key === "Enter" || e.key === "ArrowDown") e.preventDefault(), ref.current?.blur(), (L.focus = L.order[0] ?? ""), A.changed();
        }}
      />
    </label>
  );
}

// ---------- many at once ----------

/** What the selected tasks can do together, each counted; Cancel asks once. */
export function bulkOf(ids: Iterable<string>) {
  const ts = [...ids].map((id) => A.S.tasks.get(id)).filter((x): x is Task => !!x);
  const integrated = (x: Task) => !!x.card?.integrated || !!(x.acted?.ok && (x.acted.action === "merge" || x.acted.action === "open_pr"));
  const can = ts.filter((x) => finished(x) && canIntegrate(x) && !integrated(x) && !x.acting && !hasPR(x)); // D508
  return {
    all: ts,
    merge: can.filter(canMerge),
    pr: can.filter(canDraft),
    pause: ts.filter((x) => attention(x) === "working"),
    drop: ts.filter((x) => !finished(x) && attention(x) !== "dropped"),
  };
}

const PlusSm = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
  </svg>
);

// ---------- the switcher (⌘O) ----------

/** Every task this client knows that has a title, what needs you first, then the newest. */
export function switchList(q: string, limit = 40): Task[] {
  const rank = (x: Task) => ({ needs_you: 0, working: 1, queued: 1, blocked: 2 }[attention(x) as string] ?? 3);
  const at = (x: Task) => x.card?.updatedAt ?? x.openedAt ?? "";
  const low = q.toLowerCase();
  // D456: the title with the words, then the words as typed anywhere, then a slip or the initials.
  const named = (x: Task) => (low && `${nameWords(x)}\n${title(x)}`.toLowerCase().includes(low) ? 0 : !low || matchesExactly(x, q) ? 1 : 2);
  return [...A.S.tasks.values()]
    .filter((x) => title(x) && attention(x) !== "superseded" && matches(x, q))
    .sort((a, b) => named(a) - named(b) || rank(a) - rank(b) || at(b).localeCompare(at(a)))
    .slice(0, limit);
}

// ---------- D467: the peek ----------

/**
 * D467: the peek, the conductor's "sit in" at a wide window: the focused task (the keys' focus, else
 * the first in the walk) as it is right now: its mark, title and where, its state in words, what it
 * is on in full, its latest steps with the newest breathing, what a wait waits for and when it looks
 * again, what a result made; and the way into the task. It follows the keys, never the pointer.
 */
export function Peek() {
  useTick(1000);
  const task = peekTask(L.focus, L.order, L.walked);
  useEffect(() => void (task && ensureSteps(task)), [task?.id, A.S.welcomed]);
  if (!task) return null;
  const a = attention(task);
  const s = storyOf(task);
  const working = a === "working" || a === "queued";
  const stopped = stoppedWait(task);
  const w = a === "blocked" ? A.S.waiterFor(task.id) : undefined;
  const next = w ? waitNext(w) : undefined;
  // D508: under its open PR the peek says where the PR is, never 做完.
  const prr = prRowOf(task);
  const k = signOf(task);
  const at = task.card?.updatedAt;
  const beat = prr
    ? ""
    : working
    ? timeOf(task) && (timeOf(task) === t("time.now") ? t("onhand.card.started") : timeOf(task))
    : stopped
      ? t("onhand.wait.since", ago(A.L, at))
      : a === "blocked"
        ? next?.text || timeOf(task)
        : at && finished(task)
          ? soon(at)
          : stateLabel(a);
  const steps = peekSaid(task);
  const r = reportOf(task);
  const result = finished(task) && r?.summary ? (sayable(r.summary, A.readerLang(task)) ?? "").split("\n").filter(Boolean).slice(0, 3) : [];
  const says = rowSays(task, { room: "board" });
  const where = [...says.facts.filter((x) => x.kind !== "pr").map((x) => x.words), ...says.left];
  // D471: what stopped says why in the partner's words; what the task itself last said follows,
  // whole, under its own label (never in place of the reason).
  const stuck = stopped || a === "failed" ? stuckOf(task) : undefined;
  const said = stuck && r?.summary ? (sayable(r.summary, A.readerLang(task)) ?? "").split("\n").filter(Boolean).slice(0, 2) : [];
  return (
    <aside class={`peek a-${a}`} aria-label={title(task)}>
      <div class="phead">
        <TaskMark x={task} />
        <span class="ptx">
          <span class="pt" title={title(task)}>{shortTitle(title(task)) || t("task.unknown")}</span>
          <Facts class="meta" items={where} />
        </span>
      </div>
      {beat && <p class={`pbeat k-${k}`}>{beat}</p>}
      {prr && <PrLine task={task} pr={prr.pr} said={prr.said} stands={prr.stands} />}
      {stuck ? <p class={a === "failed" || stopIsYours(task) ? "pnow needs" : "pnow"}>{stuckClause(stuck)}</p> : !finished(task) && <p class={`pnow${s.tone ? ` ${s.tone}` : ""}`}>{s.words}</p>}
      {said.length > 0 && (
        <div class="presult said">
          <p class="plabel">{t("onhand.peek.said")}</p>
          {said.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      )}
      <PeekPicture task={task} />
      {w && (w.check || w.event) && waitCaption(w) && <p class="pwait">{waitCaption(w)}</p>}
      {result.length > 0 && (
        <div class="presult">
          {result.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
          <Outcome task={task} />
        </div>
      )}
      {steps.length > 0 && (
        <div class="psteps">
          <p class="plabel">{t("onhand.peek.steps")}</p>
          <ol>
            {/* D498: the steps in sentences (D152): its own words, one gist for steps without words; a
                step that didn't work is a quiet line with the transcript's small cross, never red. */}
            {steps.map((l, i) => (
              <li key={l.seq} class={`${l.bad ? "bad" : ""}${i === steps.length - 1 ? " pnew" : ""}`}>
                <StepMark k={l.bad ? "error" : l.k === "voice" ? "thought" : l.k} />
                <span class="sw">{l.words}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <span class="pacts">
        <Btn kind="secondary" size="sm" label={t("onhand.peek.open")} about={title(task)} onClick={() => A.go({ name: "task", id: task.id, full: A.route.name !== "conv" })} />
      </span>
    </aside>
  );
}

// D517: the app's counts (the conversation's line, a partner's number in the list) read the same items as
// On hand's 等你.
A.needsItems = () => needsYouItems("");

// ---------- D535: every needs-you count is a door ----------

/** D535: the last item a count's door opened (its key), for the next tap's step. */
export const door = { last: "" };

/** D535: a count's items in the order 等你 draws them (a stopped line, the partner's own questions,
 *  another partner's, then the tasks); partner "" is the person's one count, else that partner's part. */
export function doorItems(partner = "", withAnswered = false): NeedItem[] {
  // D1276: one just answered here has left the count, though the home has yet to say so; ⌘J keeps its place.
  const gone = (i: NeedItem) => !withAnswered && !!i.taskId && !!A.S.pendingDecision(i.taskId)?.pending;
  const all = needsYouItems("").filter((i) => (!partner || i.partner === partner) && !gone(i));
  const rank = (i: NeedItem) => (i.groupId ? 0 : i.decisionId ? 1 : i.askId ? 2 : 3);
  return all.map((i, n) => ({ i, n })).sort((a, b) => rank(a.i) - rank(b.i) || a.n - b.n).map((x) => x.i);
}

/** D915: a count's door in words: with one item, which thing waits (its name), so the
 *  person knows before the tap; with more, how many. The Mac's doorLineWords says the same. */
export function doorLineWords(items: NeedItem[]): string {
  if (items.length !== 1) return t("door.line", items.length);
  const it = items[0]!;
  const task = it.taskId ? A.S.tasks.get(it.taskId) : undefined;
  const k = it.keepId || it.keepOf ? (A.S.onHand?.keeps ?? []).find((x) => x.id === (it.keepId ?? it.keepOf)) : undefined;
  const g = it.groupId ? A.S.onHand?.groups?.find((x) => x.id === it.groupId) : undefined;
  const name = (task ? nameWords(task) : k?.title ?? g?.name ?? "").trim();
  if (!name) return t("door.line", 1);
  // D1213: waiting is a question they owe. A task that stopped says that.
  const say = task && browserHeldOn(reasonOf(task)) ? "door.line.browser" : task && attention(task) === "blocked" ? "door.line.stopped" : "door.line.one";
  const chars = [...name];
  if (chars.length <= 18) return t(say, name);
  let cut = chars.slice(0, 17).join("");
  const sp = cut.lastIndexOf(" ");
  if (sp > 10 && !/[⺀-鿿]/.test(cut[sp - 1] ?? "")) cut = cut.slice(0, sp);
  return t(say, `${cut.replace(/[ ,，:：;；\-—]+$/, "")}…`);
}

/** D535: the item after the one last opened; the first when that one is gone or was the last. */
export function nextDoor(items: { key: string }[], last: string): number {
  const at = items.findIndex((i) => i.key === last);
  return at < 0 ? 0 : (at + 1) % items.length;
}

/** D535: whose items the conversation's line opens: with more than one partner the shown one's. */
export const barDoorPartner = () => (A.manyPartners() ? A.S.persona || A.partnerShown || DEFAULT_PARTNER : "");

/** D535: opens the next item of a count where it lives: the partner's own question in the
 *  conversation (scrolled to, its tint deepening once), else On hand's overview with the item
 *  focused, scrolled to and deepening once. A second tap steps on; after the last, the first. */
export function openDoor(partner = ""): boolean {
  const items = doorItems(partner);
  if (!items.length) return false;
  const it = items[nextDoor(items, door.last)]!;
  door.last = it.key;
  if (K.open) closeKeepHere();
  // D1230: the only thing that waits is a browser to mend: straight to its line.
  const held = items.length === 1 && it.taskId ? browserHeldOn(reasonOfId(it.taskId)) : undefined;
  if (held) return mendBrowser(held), true;
  if (it.decisionId && A.S.channel.some((e) => e.decision?.decisionId === it.decisionId)) {
    // Wide, the conversation stands beside On hand: it is found there without leaving the pane.
    const convShown = A.route.name === "conv" || (wideNow() && !A.route.full);
    // D1183: the list of partners stands over the conversation: the way to the question goes through it.
    if (!convShown) A.go({ name: "conv" });
    else if (A.partnersUp()) A.hidePartners();
    else A.changed();
    // Found in the conversation itself, never its copy in On hand's 等你 beside it.
    findIn(() => `main[role="log"] #d-${CSS.escape(it.decisionId!)}`);
    return true;
  }
  L.filter = 0;
  L.find = "";
  L.seek = false;
  L.focus = it.taskId ?? "";
  L.walked = !!it.taskId;
  // The lens kept on this device stays when it holds the item; else All.
  const lens = readLens();
  if (lens) {
    const task = it.taskId ? A.S.tasks.get(it.taskId) : undefined;
    const holds = task ? lensOf(task) === lens : (it.decisionId || it.askId) && lens === OTHER;
    if (!holds) setLens("");
    L.focus = it.taskId ?? "";
    L.walked = !!it.taskId;
  }
  if (A.route.name !== "onhand") A.go({ name: "onhand", ...(A.route.name === "task" && A.route.full ? { full: true } : {}) });
  else A.changed();
  findIn(() => `.onhand-list :is(${itemSelector(it)})`);
  return true;
}

/** D535: scrolls an element to the middle of its own list, and only that list: scrollIntoView also
 *  moves every scrolling ancestor, the page itself included, which slid the two panes off the window. */
export function centerIn(el: HTMLElement) {
  const sc = scrollerOf(el);
  if (!sc) return;
  const r = el.getBoundingClientRect();
  const box = sc.getBoundingClientRect();
  // D1292 (2): a question in the conversation goes low, with what was said before it above.
  const top = sc.scrollTop + (r.top - box.top) - (el.matches(".askq") ? seatOf(box.height, r.height) : Math.max(0, (box.height - r.height) / 2));
  sc.scrollTo({ top: Math.max(0, top), behavior: still() ? "auto" : "smooth" });
}

/** D535: closes a Keep's page without a render of its own (the door's move renders once). */
function closeKeepHere() {
  K.open = "";
  K.pause = K.stop = false;
}

const askRowId = (it: NeedItem) => it.askId ?? it.decisionId ?? it.key;

/** D535: the element On hand draws for an item: its row, or its line's card. */
function itemSelector(it: NeedItem): string {
  if (it.groupId) return `[data-group="${CSS.escape(it.groupId)}"]`;
  return it.taskId ? `[data-row="${CSS.escape(it.taskId)}"]` : `[data-ask="${CSS.escape(askRowId(it))}"]`;
}

/** D535: once On hand has drawn it (a few frames at most, through a page's move), the item is
 *  scrolled to the middle of its list and its tint deepens once (app.css .door-found); at once and
 *  colour only under reduced motion. */
function findIn(sel: () => string, tries = 24) {
  if (typeof document !== "object" || typeof requestAnimationFrame !== "function") return;
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(sel());
    if (!el) return tries > 0 ? findIn(sel, tries - 1) : undefined;
    centerIn(el);
    el.classList.remove("door-found");
    void el.offsetWidth; // a second find on the same element plays again
    el.classList.add("door-found");
    const off = () => el.classList.remove("door-found");
    el.addEventListener("animationend", off, { once: true });
    setTimeout(off, 1800);
  });
}

A.openDoor = openDoor;
