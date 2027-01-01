// The phone's screens: the conversation (default), 任务 / On hand, an opened task, and the
// sheets (a decision opened from a notification; this phone's settings). Behavior follows the
// desktop client (apps/desktop/internal/views); copy comes only from i18n.ts.
import { troubleWords } from "./agent-setup-view.ts";
import { onlyAgrees } from "@ducter/protocol/src/ask-text.ts";
import { MergeLines, MergePrBtn, PrNext, StuckBtn, stuckNow } from "./refusal.tsx";
import { PinTabs, pinTabsShown, useTabSwipe } from "./desk.tsx";
import { answersInRow, defaultable, goOnAllDefaults } from "./ask-row.ts";
import { PicksBlock } from "./picks.tsx";
import { openPhone, PhoneAskBody, phoneAskEnd } from "./phone-use.tsx";
import { seeDraft } from "./finds.tsx";
import { PartnerDraftBody } from "./partner-draft.tsx";
import { MoveInBody, MoveInLine } from "./move-in.tsx";
import { AppUpdateRow } from "./app-update.tsx";
import { ComputerLine } from "./computer-use.tsx";
import { AnswerBox, ComposerBox, ComposerHints, WordsWithRefs } from "./composer.tsx";
import { BgTray } from "./bg-tray.tsx";
import { AgentFoot, AgentPage } from "./agent-view.tsx";
import { scaledRow } from "./text-scale.ts";
import { HandsetAskBody, HandsetLine, handsetAskEnd, handsetAskTitle } from "./handset.tsx";
import type { AgentUpdate, Attention, BgJob, Bodies, Candidate, CantStart, DeviceHarness, DeviceUpdate, DeviceView, EvidenceRef, FolderChange, FolderSummary, LivingItem, OoDetect, Reach } from "@ducter/protocol";
import { Fragment, type ComponentChildren } from "preact";
import { PARTNER_RESERVE } from "@ducter/protocol/src/loadout.ts";
import { unsaidScope } from "@ducter/protocol/src/write-told.ts";
import { stalledWords } from "@ducter/protocol/src/turn-end.ts";
import { settlesByDefault } from "@ducter/protocol/src/open-asks.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { inTongue, proofLabel, sayable } from "@ducter/protocol/src/say.ts";
import { autoStopLine } from "@ducter/protocol/src/auto-stop.ts";
import { autonym, LANGUAGES, words as byLang } from "@ducter/protocol/src/lang.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useSheetMotion } from "./sheetmotion.ts";
import { outsideSentence } from "./outward.ts";
import { SheetFrame } from "./sheet-frame.tsx";
import { KeysSheet } from "./keymap.tsx";
import { last as lastMove, overLand } from "./nav.ts";
import type { JSX } from "preact";
import { AmbientLine } from "./ambient.tsx";
import { AliveLine } from "./alive.tsx";
import { aliveFace, aliveMotion, aliveSub, aliveWords } from "@ducter/protocol/src/alive.ts";
import { A, aiTasks, candKey, effortWord, HANDHELD, placeKey, type SettingsPage, type Wear } from "./app.ts";
import { FirstMeetLine } from "./first-meet.tsx";
import { formCanSend, sendForm, TaskFormFields } from "./task-form.tsx";
import { HARNESSES, isHarnessId, ownAgentSelf, SEND_UNDO_MS, lineLabel, splitLineQuotes, splitRefs, TRY_LIVE, wordsRecipient, type HeldMsg } from "@ducter/protocol";
import type { PingGroup } from "./store.ts";
import { keyHint } from "./keys-label.ts";
import { RenameLine } from "./rename-line.tsx";
import { type Again, type AskFold, askOpened, AskRest, AskSaid, goOffered, mayTurn, openAskWhole, widthAround, useAskFold, windowWidth } from "./ask-fold.tsx";
import { askMark, askMarkAll } from "./ask-guard.ts";
import { giveAnswer, useAskKeys } from "./ask-keys.ts";
import { Keys } from "./keymap.tsx";
import { closingWords, computerApart, computerOf, computers, computerState, manyComputers, whereAsk, watchesBrowser, whereCandReason } from "./where.ts";
import { ago, behind, cjkPad, clock, colTime, dateWords, day, deviceLabel, duration, harnessName, inPlaceTune, keepClauses, modelName, padEnd, phaseLine as phaseWords, receiptWords, sameWords, splitOutcome, spoken, when } from "./format.ts";
import { markdown } from "./markdown.ts";
import { SetLines, setLinesFor } from "./set-said.tsx";
import { mermaidRef } from "./mermaid-view.tsx";
import { Coin } from "./coin.tsx";
import { EyeNote, liveSize } from "./live.tsx";
import { AddRow, AppsMark, BackstoryLine, BackstoryStep, Btn, Chev, ChipButton, Choice, CountDoor, DevicesMark, Facts, Gear, KindMark, NavBtn, NeedsDoor, OnHandMark, PlaceSeg, PlacesMenu, PlusMark, RailTab, Seg, TextLink, Toggle, UpdatePebble } from "./controls.tsx";
import { deviceArt, deviceCardShown, DevicesSection } from "./devcard.tsx";
import { MOVE_PANE } from "./move-settings.tsx";
import { MV } from "./move.tsx";
import { BrowserSignIn, CallsSection, LibraryTiles, ProactiveChips, QuietDay, SourceCards } from "./accounts.tsx";
import { OwnPhoneCard } from "./own-phone.tsx";
import { GRow, Said, say, Waiting } from "./set-grid.tsx";
import { AskText, GoesOutBox, BackGlyph, LinkBtn, Notice, TaskLink, WorkHead } from "./controls.tsx";
import { handoffStands } from "./handoff.ts";
import { askKind } from "./ask-kind.ts";
import { DeviceSignInBody } from "./device-signin.tsx";
import { MultiSelect, Select } from "./menu.tsx";
import { cheer, LookPreview, NotifyPreview, TalkSample } from "./settings-delight.tsx";
import { AskLines, StraightLine, straightShows, TaskAsks } from "./asks.tsx";
import { SubjectCards } from "./subjects.tsx";
import { AskMark as LineMark } from "./asks.tsx";
import { CallDecision, CallRow, PhoneCard, PhoneOffer } from "./phone.tsx";
import { BACKSTORY_STEP_MAX, backstoryWords, callEnded, taskShortName, cutAtWord, fill, needsBackstory, stepText, subjectNameOf } from "@ducter/protocol";
import { FindsNote } from "./finds.tsx";
import { LaterAway, LaterBack, LaterButton, LaterTimes } from "./later.tsx";
import { SaidIn } from "./said-in.tsx";
import { saidApp, samePlace } from "./said-in-run.ts";
import { LearnedSheet, MemoryListLine, MemTalkOffer, RecallLine, RecallSheet } from "./recall.tsx";
import { ShadowSheet } from "./shadow-review.tsx";
import { MicButton, ReadingLine, useReadback, voice, VoiceSettings, VoiceStrip } from "./voice.tsx";
import { TalkPanel, talkIfAny, useTalkFeed } from "./talk.tsx";
import { FirstAfter, firstOpening, helloText, KeyCard, keyJustAdded } from "./first-words.tsx";
import { shownAi } from "./shown.ts";
import { FIRST_RESULT_MS } from "./first-result.ts";
import { CalFacts, calAsk, calHold, CalSettle, DayCard, TodayRow } from "./calendar.tsx";
import { AddPictures, DropHint, MediaBlock, Tray, useDropPaste, Viewer } from "./media.tsx";
import { PoseViewer } from "./pose-viewer.tsx";
import { DocLine } from "./doc-line.tsx";
import { FileLinkSheet, FileViewer } from "./fileview.tsx";
import { NewTaskSheet } from "./newtask.tsx";
import { AddFolderSheet } from "./addfolder.tsx";
import { MemoryPage, Notebook, PeersPage, peersPageShown } from "./memory.tsx";
import { railShow } from "./set-land.ts";
import { homeThinks, memLasting, PaneSays, SetBrief, SetFoot, speakerThinks } from "./settings-home.tsx";
import { memBadge, memUpdate, peerCalled, peerInConversation } from "./mem-view.ts";
import { benchable, benchShown, dataOf, openBenchAt, syncPreviewPoint } from "./workbench.tsx";
import { PointChips } from "./point-chips.tsx";
import { PhoneMore, ShareButton, taskPr } from "./task-sheet.tsx";
import { isGoing } from "./going.tsx";
import { TerminalBar, terminalShown } from "./in-terminal.tsx";
import { TaskMenu } from "./task-menu.tsx";
import { barKey, headPrs, headVerb, PrChip, TaskHeadActs, TaskVerb, useBarTight } from "./task-head.tsx";
import { mergedElsewhere, prSaid } from "@ducter/protocol/src/pr-state.ts";
import { NARROW, SETTINGS_PAGE, usePhone, useRoomy } from "./wide.ts";
import { prNumber } from "./task-words.ts";

/** A pull request's drawn mark (D484): two branches meeting, never a font glyph. */
const PrMark = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="4" cy="3.5" r="1.6" />
    <circle cx="4" cy="12.5" r="1.6" />
    <circle cx="12" cy="12.5" r="1.6" />
    <path d="M4 5.1v5.8M12 10.9V6.5c0-1.1-.9-2-2-2H7.5" />
  </svg>
);
import { clayStyle, figArt, PartnerMark, PartnersBack, PartnersSection, PassedFrom, PassedTo, RailToggle, Stone } from "./partners.tsx";
import { DEFAULT_PARTNER, isFigure } from "@ducter/protocol/src/partners.ts";
import { pointCount } from "@ducter/protocol/src/ask-words.ts";
import { appPush, disablePush, enablePush } from "./push-client.ts";
import { inApp, unsupportedKey } from "./native.ts";
import { upFrom, useSplit, useWide } from "./wide.ts";
import { AutofillSettings, CopyKeyBody, copyKeyAnswer, copyKeyEnd, copyKeyTitle, FillBody, fillEnd, fillTitle, KeyBody, keyEnd, keyTask, PayBody, payEnd } from "./autofill.tsx";
import { CheckoutBody, checkoutEnd, StepBody, stepEnd } from "./errand.tsx";

import { ChatAppsSettings } from "./channels.tsx";
import { SourceCardBody, TodoSourcesSettings, TS } from "./todos.tsx";
import { ImportSettings } from "./imports.tsx";
import { DensityRow, PaperRow } from "./settings-more.tsx";
import { UsageWeek } from "./usage-week.tsx";
import { LookThemes, PluginsSettings } from "./plugins.tsx";
import "./market.tsx"; // D678 (D677 part 4): Plugins' marketplace registers itself with plugins.tsx
import { AddSection, brainHeld, heldAt, MoreTier, noBrain, TasksSection, ThinksSection, TroubleWhy } from "./partner-story.tsx";
import { ComposerReply, HoverReply, Imprint, ReplyMenu, replyKey, replyOf, replyOfAsk, SelectText, SentImprint, useReplyGestures, replyLabel } from "./reply.tsx";
import { benchTalk } from "./bench-talk.ts";
import { pressedIn, useWhyPlace, type WhyPlace } from "./why-place.ts";
import { LineQuoteChips } from "./line-quotes.tsx";
import { QuoteChips, QuotePill, SentQuotes } from "./quotes.tsx";
import { dividerSeq, NewDivider, OlderWait, useFollow, useCardsStay, useOlder, WayBack } from "./conv-follow.tsx";
import { draftRedrawsApp, gapOf, type Hand, handDone, handOn, shiftUnder, stillFollowing, watchHand } from "./follow.ts";
import { captureTaskPlace, readTaskPlace, resolveTaskLanding, saveTaskPlace, TASK_JUMP_GAP, taskPlaceEpoch, type TaskPlace, type TaskScrollBridge } from "./task-place.ts";
import { isImage, isLent, plainWords, type MediaRef } from "@ducter/protocol";
import { FillButton } from "./board.tsx";
import { StoppedBar } from "./onhand-brief.tsx";
import { barDoorPartner, centerIn, doorItems, doorLineWords, L as OnHandState, OnHandList, settledLine, stopIsYours, stoppedWait, storyOf, taskNext } from "./onhand.tsx";
import { landShown, LandPage, LandSwitch } from "./land/land.tsx";
import { dateOf, PastSheet } from "./past.tsx";
import { Palette } from "./palette.tsx";
import { PV, RedoSheet } from "./past-preview.tsx";
import { DidSheet } from "./did.tsx";
import { PinsSheet, PinStrip } from "./pins.tsx";
import { ConvFindSheet } from "./conv-find.tsx";
import { AppCardView, AppRefGlyph, appNameNow, AppSheet, openApp, openShelf, ShelfCard } from "./apps.tsx";
import { FollowStrip } from "./auto-roster.tsx";
import { AutoPlaceMark, autoAskOf, K, KeepReceipt, keepUp, openKeep } from "./keep.tsx";
import { AppsShelf, PinnedApps } from "./apps-shelf.tsx";
import { PileSheet } from "./pile.tsx";
import { HandSheet, PlanCard, ReviewSheet, SetCard } from "./handover.tsx";
import { RichBlock } from "./rich.tsx";
import { splitRich } from "@ducter/protocol/src/rich.ts";
import { ContextButton, meterOf, warmOf } from "./context-meter.tsx";
import { ComposerTune } from "./composer-tune.tsx";
import { ListLine } from "./work-list.tsx";
import { LoopLine } from "./loop-line.tsx";
import { Goal, Groove, RoutineFacts, RoutineShelf, TryStrip, untilLine, backWords, heldBeside, heldFor, heldStands, waitStands, WatchCard, type HeldActs } from "./work.tsx";
import { CantStartView, cantClause } from "./cant.tsx";
import { HOME_SECTION, SECTIONS } from "./set-sections.ts";
import { SetFindBox, SetFindResults, SetLanding, setFindKey, SF } from "./setfind-view.tsx";
import { backName } from "./task-name.tsx";
import { EndAsk, hanClass, HandoffNote, Locator, safe, saidAt, taskInTurn, saidSince, shortGo, shortTitle, taskBlocks, TaskFoot, TaskMeta, TimerPie, wakesOf, WhatItDid } from "./transcript.tsx";
import { outcomeSaidBefore } from "./task-result.tsx";
import {
  attention,
  browsing,
  cantOf,
  editedFiles,
  finalAt,
  finished,
  isPlumbing,
  proofMark,
  harnessOf,
  LANE,
  latestByLabel,
  leftStopped,
  modelOf,
  effortOf,
  outsideActs,
  placeOf,
  canDraft,
  canIntegrate,
  canMerge,
  noRemote,
  countsChanges,
  reportOf,
  sortEvidence,
  headlineEvidence,
  resultEvidence,
  title,
  whoOf,
  type DecisionState,
  type Entry,
  type Task,
  ownRun,
  yourTurn,
} from "./store.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
/** #295: a task's or a New task's computer for the / list's key: the home is "" (a worker's id stays). */
const keyDeviceOf = (p: unknown) => {
  const d = (p as { device?: string } | undefined)?.device;
  return d && d !== "local" ? d : "";
};
// A touch screen with no pointer beside it: an iPad with a trackpad and keyboard is not coarse.
export const coarse = () => matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;

// ---------- small pieces ----------

const ART = ["idle", "working", "needsyou", "done", "napping", "waiting"] as const;
export type Face = (typeof ART)[number];
const FACE_KEY = { idle: "face.idle", working: "face.working", needsyou: "face.needs_you", done: "face.done", napping: "face.napping", waiting: "face.waiting" };
const stillMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** #374, D791 (b): the attention a face stands for, for its drawn mark when a custom figure has no frame for it. */
const FACE_ATTN = { working: "working", waiting: "blocked", needsyou: "needs_you", done: "done" } as const;

/** Blinks the idle face every 3-6 s, sometimes twice (D77): its closed frame (the same render
 *  with the eyes shut, tools/art/eyes.py) shows for a moment. Character only. */
function useBlink(ref: { current: HTMLElement | null }, on: boolean) {
  useEffect(() => {
    if (!on || stillMotion()) return;
    let h: ReturnType<typeof setTimeout>;
    const blink = () => {
      for (const shut of ref.current?.querySelectorAll<HTMLElement>(".idle.on .shut") ?? [])
        shut.animate?.([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 150, easing: "ease-in-out" });
    };
    const next = (ms: number) =>
      (h = setTimeout(() => {
        blink();
        if (Math.random() < 0.2) setTimeout(blink, 260);
        next(3000 + Math.random() * 3200);
      }, ms));
    next(800 + Math.random() * 2500);
    return () => clearTimeout(h);
  }, [on]);
}

/** #374, D791 (b): the state a custom figure has no frame for (its idle stands in, wearing the state's mark), else undefined. */
export function standsIn(face: Face, w: Wear): Face | undefined {
  const custom = w.figure && !isFigure(w.figure) ? A.customFig(w.figure) : undefined;
  return custom && face !== "idle" && !custom.poses.includes(face) ? face : undefined;
}

/** The clay partner: the face for its state (or the one given), breathing; the idle face blinks.
 *  Faces cross-fade on a change, standing on the box's bottom edge. */
export function Avatar({ size, state, still, who, wear }: { size: number; state?: Face; still?: boolean; /** D546: the owner's name when the face is a partner's object's (an opened task); else the shown partner. */ who?: string; /** D565: the owner's figure and clay; else the shown partner's. */ wear?: Wear }) {
  const p = state ?? A.presence();
  // D568: who it is comes from one place: the given owner's, else the partner you are talking with.
  const sp = wear ? undefined : A.speakerFor();
  const w = wear ?? sp?.wear ?? {};
  // D565: a partner met a moment ago walks into its own conversation (app.css .walk-in).
  const walking = !wear && !!A.meet && A.meet.id === A.shownPartner()?.id && Date.now() - A.meet.at < 1600;
  const ref = useRef<HTMLSpanElement>(null);
  useBlink(ref, !still);
  const cs = clayStyle(w.look, w.figure, w.tint);
  // #374, D791 (b): a custom figure with no frame for this state stands as its idle, and the state
  // is still said: the state's own drawn mark on its shoulder (needs you, at work, waiting, done), or,
  // resting, the idle faded as anything down is (D374). Never a silent idle.
  const stand = standsIn(p, w);
  const shown = stand ? "idle" : p;
  return (
    <span ref={ref} class={`avatar${still ? "" : " breathe"}${walking ? " walk-in" : ""}${stand === "napping" ? " stand-faded" : ""}`} style={{ width: size, height: size, ...(cs ?? {}) } as Record<string, string | number>} role="img" aria-label={t(FACE_KEY[p], who ?? sp?.name ?? A.S.personaName)} data-look={w.look ?? "sand"} data-figure={w.figure ?? "pebble"} data-who={who ?? sp?.name ?? A.S.personaName}>
      {ART.map((n) =>
        n === "idle" ? (
          <span key={n} class={`idle${n === shown ? " on" : ""}`}>
            <img src={figArt("idle", w)} alt="" draggable={false} />
            <img class="shut" src={figArt("idle_closed", w)} alt="" draggable={false} />
          </span>
        ) : (
          <img key={n} class={n === shown ? "on" : ""} src={figArt(n, w)} alt="" draggable={false} />
        ),
      )}
      {stand && stand !== "napping" && (
        <span class={`pose-mark k-${stand}`} data-mark={stand} aria-hidden="true">
          <StateMark a={FACE_ATTN[stand as keyof typeof FACE_ATTN]} />
        </span>
      )}
    </span>
  );
}

/** An opened task's face: how the partner looks about it (D76). */
/** D279: the rounds a task's own wait came true, for the watch card's tally. */
function wakeTally(task: Task): { wakes: number; wokeAt: number } {
  const w = wakesOf(task);
  return { wakes: w.n, wokeAt: w.lastAt };
}

export function faceOf(a: Attention): Face {
  if (a === "needs_you" || a === "failed") return "needsyou";
  if (a === "done" || a === "done_claimed") return "done";
  if (a === "working") return "working";
  if (a === "dropped" || a === "superseded") return "napping";
  if (a === "blocked") return "waiting"; // D112: on its bench, looking out
  return "idle";
}

// No status dots (ui.md, "Shown, not dotted"): state is the thing itself, its words, or a
// drawn mark for an exception.
const Forward = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M2.5 7h9M8 3.5L11.5 7 8 10.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const Cross = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
);

/** A drawn ✓ (D73: marks are drawn glyphs, never a font's symbol). */
export const Check = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3 7.4l2.6 2.6L11 4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const Clock = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8" />
    <path d="M8 5v3.2l2 1.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
  </svg>
);
const Out = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3.5 10.5l7-7M5.5 3.5h5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
/** A small speech bubble: it is asking you (the calm mark of needs you; "!" reads as an alarm). */
const AskMark = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3.6 2h6.8A2.1 2.1 0 0 1 12.5 4.1v3.6a2.1 2.1 0 0 1-2.1 2.1H6.2L3.6 12.3V9.8A2.1 2.1 0 0 1 1.5 7.7V4.1A2.1 2.1 0 0 1 3.6 2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
  </svg>
);
/** The drawn mark of an attention state: → under way, clock waiting, a speech bubble asking you, ✓ done, × didn't work. */
function StateMark({ a }: { a: Attention }) {
  if (a === "blocked" || a === "queued") return <Clock />;
  if (a === "needs_you") return <AskMark />;
  if (a === "done" || a === "done_claimed") return <Check />;
  if (a === "failed" || a === "dropped" || a === "superseded") return <Cross />;
  return <Forward />;
}
const Back = BackGlyph;

// A finished task reads "Done": done_claimed means Ducter couldn't check its evidence and the
// partner hasn't confirmed it yet, usually for seconds (desktop: stateLabel).
export const stateLabel = (a: Attention) => t(`state.${a === "done_claimed" ? "done" : a}`);
/** D542: the opened task's state Tag, in D525's native register (进行中, 等待中, 已完成, 没完成). */
export const tagLabel = (a: Attention) => t(`task.tag.${a === "done_claimed" ? "done" : a}`);



// ---------- decisions ----------

export function defaultInfo(d: DecisionState, now: number): { line: string; frac?: number } {
  if (d.asker) return { line: t("peer.default") }; // silence never answers for the user (D164)
  if (d.saying) return { line: t("decision.saying.default") }; // D379: nothing waits on it; unanswered, it still goes by their words
  // D967 phase 2: the stand-in's undoable default waits on it (its block above says when and how it's undone).
  const sd = A.standInReady.get(d.decisionId)?.default;
  if (sd) return { line: sd.goesAt ? t("standin.default.foot", String(Math.max(1, Math.ceil((Date.parse(sd.goesAt) - now) / 60_000)))) : t("standin.default.foot.here") };
  if (d.deploys) return { line: t("decision.deploys.open") }; // D1227: a question of fact, with nothing to do or not do
  if (!d.reversible) return { line: t("decision.no_default") };
  if (d.keep?.ask === "cap") return { line: t("keep.ask.capDefault") }; // D1252
  const at = d.defaultAt ? Date.parse(d.defaultAt) : NaN;
  if (d.defaultOption !== "go" || Number.isNaN(at)) return { line: t("decision.default.hold") };
  // D984: findings still open, or a Go that reaches other people unread: the home never applies it,
  // so the card says it waits for the person (the words a new home's held card has) rather than
  // count down to nothing.
  if (!settlesByDefault(d)) return { line: t("decision.default.hold") };
  const left = at - now;
  if (left <= 0) return { line: t("decision.default.due"), frac: 0 };
  // D493: the sentence quotes the Go button exactly as it reads (按「好，30 分钟后再试」办 / go with "Try
  // again in 30 minutes"), never splices the model's label in as a verb ("29 分钟后我就 30 分钟后再试");
  // a Go that names no action (好 / Go) has nothing to quote: 我就接着做 / I'll go ahead.
  // D315: only its own end mark goes ("等你登录后继续。，之后还能改回来。").
  const label = goLabel(d).trim().replace(/[。．.！!；;，,]+$/u, "");
  if (!label || label === t("decision.go")) return { line: t("decision.default.goon", duration(A.L, left)) };
  const asked = d.askedAt ? Date.parse(d.askedAt) : NaN;
  const frac = Number.isNaN(asked) || at <= asked ? undefined : Math.max(0, Math.min(1, left / (at - asked)));
  return { line: t("decision.default.go", duration(A.L, left), label), frac };
}

/** The Go button's words: the action itself when it is a short verb ("Rebase"; zh "好，rebase"),
 *  else Go / 好: never a sentence (D127). */
export function goLabel(d: DecisionState): string {
  if (d.checkout) return t("co.go"); // D436
  if (d.where) return whereAsk(d.where).go;
  if (d.asker) return d.goLabel; // X1: the asking agent's own option, as it named it
  if (d.sender) return d.goLabel; // D334: 答应 / Let it, as the card's code said it
  if (d.closing) return closingWords(d.closing).go;
  if (d.memPlugin) return t("memp.card.go");
  if (d.cal) return d.goLabel; // D222: the action itself (添加到日历 / Add to calendar)
  if (d.src) return d.goLabel; // D341: 留言 / Comment, 停下 / Stop, as the card's code said it
  if (d.loop?.move) return d.goLabel; // D429: 换到醒着的电脑上跑 / Run it on an awake computer, whole
  if (d.handover) return d.goLabel; // D809: 等你在那边退出就接上 / Pick it up when you close it there, whole
  if (d.setting) return d.goLabel; // D815: 打开 Agent 通信 / Turn on Agent messaging, whole
  if (d.finish || d.deploys) return d.goLabel; // D1227: 以后不用问我 / Don't ask me again, whole
  if (d.handFrom) return d.goLabel; // D837: 接下 / Take it, whole
  if (d.stalled) return d.goLabel; // D1164: 换 {agent} 接着做 / Hand it to {agent}, whole
  if (d.computer?.kind === "user") return t("computeruse.user.done"); // D235: their own turn in an app
  if (d.form) return d.goLabel; // D1077: its send, as the card named it
  return shortGo(d.goLabel);
}

/** D1292 (2): what a card's Go says, and whether there is one. Whether the action fits the button in two lines, and a line of
 *  its own in the view, is measured where it is drawn. */
function useGoOffered(d: DecisionState, fold: AskFold | undefined, ref: { current: HTMLElement | null }): { label: string; does?: string; go: boolean } {
  const plain = t("decision.go"), own = goLabel(d), bare = onlyAgrees(d.goLabel) && own === shortGo(d.goLabel);
  const l = bare ? plain : own, whole = bare ? "" : (d.goLabel ?? "").trim();
  const action = A.L.style.cased ? whole.charAt(0).toUpperCase() + whole.slice(1) : whole;
  const seen = useRef<{ key: string; long: boolean; shut: boolean; again?: Again }>({ key: "", long: false, shut: false }).current;
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof getComputedStyle !== "function") return;
    // The width it stands in, never its own: with the line the card may scroll, without it not (ask-fold.tsx's widthAround).
    const outside = `${action}:${l}:${windowWidth()}`, key = `${outside}:${widthAround(el)}:${getComputedStyle(el).fontSize}`;
    if (seen.key !== key) {
      const was = seen.long || seen.shut, again = was ? mayTurn(seen.again, outside, performance.now()) : undefined;
      seen.key = key;
      if (again) {
        Object.assign(seen, { long: false, shut: false, again });
        return redraw((n) => n + 1);
      }
    }
    const lbl = el.querySelector<HTMLElement>(".dk-acts > .btn.primary .lbl"), does = el.querySelector<HTMLElement>(".dk-does");
    if (!seen.long && lbl && lbl.scrollHeight > lbl.clientHeight + 1) seen.long = true;
    else if (!seen.shut && does && does.offsetHeight > (el.closest(".ask-dock")?.clientHeight ?? innerHeight - 176) - 120) seen.shut = true;
    else return;
    redraw((n) => n + 1);
  });
  return goOffered({ action, label: l, plain, long: seen.long, shut: seen.shut, short: fold?.fold ? fold.short : !askOpened(d.decisionId), reversible: d.reversible, ...(fold?.cut ? { cut: fold.cut } : {}) });
}

/** An ask's default (D127; D482: said once, the same sentence on every surface): what happens if
 *  the person doesn't answer, "不回的话，25 分钟后我就 rebase，之后还能改回来。", with a small timer of
 *  the time left when it goes by itself; a default that holds, or none, in words alone. */
function DefaultRow({ d, id, children }: { d: DecisionState; id?: string; children?: ComponentChildren }) {
  const { line, frac } = defaultInfo(d, Date.now());
  return (
    <div class={`dl dk-default${frac !== undefined ? " timer" : ""}`} id={id}>
      {frac !== undefined && <TimerPie frac={frac} />}
      <span class="dk-line">
        {d.asker?.suggests && <b class="sug">{t("peer.suggests", d.goLabel)}</b>}
        {line}
      </span>
      {children}
    </div>
  );
}

/** D601: the second choice's words: 以后直接发 / Always post on a review round's card, else 以后这类直接做 / Always do this. */
export function alwaysLabel(d: Pick<DecisionState, "always" | "handFrom">): string {
  if (d.handFrom) return t("hand.takeAlways", d.handFrom.name); // D837: 以后 {name} 交来的都接
  return t(d.always?.action === "pr_review" ? "always.post" : "always.do");
}

/** The hold's words: what declining means for this kind of ask (D157, D222, D334…), else 先不用 / Not now. */
function holdWords(d: DecisionState): string {
  const wa = d.where ? whereAsk(d.where) : undefined;
  return wa?.hold ?? d.holdLabel ?? (d.cal ? calHold(d.cal) : d.closing ? closingWords(d.closing).hold : d.memPlugin ? t("memp.card.hold") : d.trust ? t("peers.trust.hold") : t("decision.hold"));
}

/**
 * D482: an ask's one grammar, wherever a go/hold ask stands (the conversation's card, On hand, a
 * sheet, the opened task), on every client: the one action that says exactly what happens leads;
 * the other ways follow it as quiet text, each meaning one thing (先不用 / Not now declines, 回复… /
 * Reply… says something else, 晚点再问我 / Ask me later brings it back at a time); then the default,
 * once, as a sentence. Reply… opens its field in place of the row: the composer pressed into the card
 * (D1184), 取消 / Cancel under it (Enter sends, Esc closes): nothing else sends while it is open.
 */
export function DecideRow({ d, about, sm, foot, dflt = true, lead, fold }: { d: DecisionState; about: string; fold?: AskFold; sm?: boolean; foot?: ComponentChildren; dflt?: boolean; lead?: ComponentChildren | ((label: string) => ComponentChildren) }) {
  const id = d.decisionId;
  const replying = A.replyOpen.has(id);
  const draft = A.replyDraft.get(id) ?? "";
  const size = sm ? "sm" : undefined;
  const el = useRef<HTMLDivElement>(null);
  const go = useGoOffered(d, fold, el);
  const named = !lead || typeof lead === "function"; // its Go's own words, not another way in
  const lineId = `dk-${id}`;
  const close = () => {
    A.replyOpen.delete(id);
    A.changed();
    // Back to the way in, so the keys go on from where they were.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-dk-reply="${id}"]`)?.focus());
  };
  const send = () => {
    const v = draft.trim();
    if (!v) return;
    A.replyDraft.delete(id);
    giveAnswer(d, "reply", v);
  };
  const toggleReply = () => {
    A.replyOpen.add(id);
    A.laterOpen.delete(id);
    A.changed();
  };
  // D967: an answer the stand-in has ready (or a default it would go with) is this card's own
  // choice: 好，就这样 is the primary, 改一下 opens the reply with its words, 晚点再问我 stays.
  const ready = !lead && !d.asker && !d.deploys ? A.standInReady.get(id) : undefined;
  const sr = ready && !ready.only ? ready : undefined;
  const first = named && !go.go && !sr; // D1292 (2): the whole of it has to be read before there is a Go
  const scope = d.always && go.go && !lead && !sr && !replying ? unsaidScope(A.L.lang, d.always.conn) : undefined;
  const change = () => {
    A.replyDraft.set(id, sr!.answer);
    toggleReply();
  };
  return (
    <div class="dk" ref={el} {...askMark(d, askOpened(id))}>
      {/* D601 (D61 GQ4): said go to this kind twice here: the offer leads, in one line. */}
      {d.always?.often && !replying && <div class="dl dk-often">{t("always.often")}</div>}
      {/* D1301 (#1054): what Always do this would cover, and what the service doesn't say, before the press. */}
      {scope && <div class="dk-scope" id={`scope-${id}`}>{scope}</div>}
      {replying ? (
        <AnswerBox value={draft} autoFocus sm={sm} label={t("decision.reply.placeholder")} about={about} onInput={(v) => (A.replyDraft.set(id, v), A.changed())} onSend={send} onCancel={close} />
      ) : (
        <>
        {/* D1292 (2): an action too long for the button, whole. */}
        {/* D1292 (2): no Go until it is opened: why, and the way in where the Go would stand. */}
        {first && <div class="dk-does dk-first">{t("ask.rest.first")}</div>}
        {go.does && !sr && named && (
          <div class="dk-does" id={`does-${id}`} dir="auto">
            {t("ask.rest.does", go.does)}
          </div>
        )}
        <div class="dk-acts" role="group" aria-describedby={[go.does && `does-${id}`, scope && `scope-${id}`, lineId].filter(Boolean).join(" ")}>
          {/* D599: a card whose lead is not a Go (Open {service} on a one-time-code sign-in). */}
          {/* #327: a long Go (an agent's own option, a card's action) takes two lines in the card, never past it. */}
          {first ? <Btn kind="primary" size={size} label={t("ask.rest.open")} about={about} onClick={() => (fold ? fold.toggle() : openAskWhole(id))} /> : typeof lead === "function" ? lead(go.label) : lead ?? (sr ? <Btn kind="primary" size={size} label={t("standin.ready.go")} about={about} onClick={() => giveAnswer(d, "reply", sr.answer)} /> : <Btn kind={d.deploys ? "secondary" : "primary"} size={size} two label={go.label} about={about} onClick={() => giveAnswer(d, "go")} />)}
          {/* D601: 以后这类直接做 / Always do this: Go now and from now on, beside Go; never the default. */}
          {(d.always || d.handFrom) && go.go && !lead && !sr && <Btn kind="secondary" size={size} two label={alwaysLabel(d)} about={about} onClick={() => A.decideAlways(id)} />}
          {/* D493: the quiet ways wrap as one group: beside the Go, or under it with the first word's
              letters at the card's edge (never one word alone on a line, indented by its padding). */}
          {/* D1227: a question of fact: two equal answers, neither suggested. */}
          {d.deploys && <Btn kind="secondary" size={size} two label={holdWords(d)} about={about} onClick={() => giveAnswer(d, "hold")} />}
          <span class="dk-quiet">
            {d.deploys ? null : sr ? (
              <Btn kind="text" size={size} label={t("standin.ready.edit")} about={about} onClick={change} />
            ) : d.asker?.other ? (
              // X1: its second option, answered in its own words (a reply), never Hold.
              <Btn kind="text" size={size} two label={d.asker.other} about={about} onClick={() => giveAnswer(d, "reply", d.asker!.other)} />
            ) : (
              <Btn kind="text" size={size} two label={holdWords(d)} about={about} onClick={() => giveAnswer(d, "hold")} />
            )}
            {/* D650: the stall ask's third choice: change when it ends, on the Keep's own page. */}
            {d.keep?.ask === "stall" && <Btn kind="text" size={size} label={t("keep.ask.changeEnd")} about={about} onClick={() => openKeep(d.keep!.id, "until")} />}
            {/* A Keep's own ask has its three choices (End, Six more, Change the end) and a budget
                ask two; no Reply or Ask me later on them (the page is where to say more). */}
            {!d.keep && !d.budget && !sr && (
              <button class={`btn text${sm ? " sm" : ""}`} data-dk-reply={id} aria-expanded={false} aria-label={spoken(A.L, t("decision.reply"), about)} onClick={toggleReply}>
                <span class="lbl">{t("decision.reply")}</span>
              </button>
            )}
            {!d.keep && !d.budget && <LaterButton d={d} about={about} size={size} />}
            <span class="ask-keys" aria-hidden="true">
              <Keys keys="right" />
              {t("ask.keys.choose")}
            </span>
          </span>
        </div>
        </>
      )}
      {dflt ? <DefaultRow d={d} id={lineId}>{foot}</DefaultRow> : foot && <div class="dl dk-default" id={lineId}>{foot}</div>}
      {!replying && <LaterTimes d={d} />}
    </div>
  );
}

function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const h = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(h);
  }, [ms]);
}

/** How an ask was answered, in the user's own words (D129): "你说：好，rebase" / "You said: Rebase".
 *  For a place that says it in one line (Tasks, an opened task); the conversation shows the turn
 *  itself (SaidTurn). */
export function answeredWords(d: DecisionState): string {
  const opt = d.resolved?.option ?? (d.pending || "go");
  // D375: D169's offer closed by itself once the plugin was in.
  if (d.resolved?.settled && d.memPlugin) return t("memp.card.done");
  // D413: a review round's drafts went under what the person said.
  if (d.resolved?.posted) return t("standing.settled");
  // D481: closed while this page missed how (the home's word follows), or closed by what happened.
  if (d.elsewhere) return t("decision.resolved.elsewhere");
  // D599: a one-time-code sign-in seen through.
  if (d.resolved?.signedIn && d.deviceSignIn) return t("dsi.done", d.deviceSignIn.service);
  if (d.resolved?.by === "ended") return t("decision.resolved.ended");
  if (d.resolved?.by === "default") return t("decision.resolved.default");
  // D499: Ducter said Go for them, under what they said.
  if (d.resolved?.by === "said") return t("decision.resolved.said");
  // D965: answered for them from their own words (its quote and 撤回 under it, Resolved).
  // D967: the partner's name on the card: who answered, so a second partner's answer reads as theirs.
  if (d.resolved?.by === "standin") return d.takenBack ? t("standin.back") : d.resolved.standin?.default ? t("standin.default.went", d.resolved.text ?? "") : t("standin.resolved.by", A.S.personaName || "Ducter", d.resolved.text ?? "");
  // D1077: a form sent: its values stand above as fields; the line says only that.
  if (opt === "reply" && d.resolved?.form) return t("form.sent");
  if (opt === "reply" && d.pending && A.formSent.has(d.decisionId)) return t("form.sent");
  // D601: Go, and Always do this.
  if (opt === "go" && d.resolved?.always) return t("always.resolved", goLabel(d));
  const holds = (d.stalled || d.keep || d.write?.more) && d.holdLabel; // D1164: 先停着 / Leave it stopped, never 先不用; D1301: 先停下 / Stop here
  const answer = opt === "reply" ? d.resolved?.text ?? "" : opt === "hold" ? holds || t("decision.hold") : goLabel(d);
  if (opt === "reply" || (opt === "hold" && holds)) return t("decision.resolved.reply", answer);
  if (opt === "hold") return d.where ? t("where.ask.waited", d.where.device) : t("decision.resolved.hold");
  const went = t("decision.resolved.go", answer);
  // D950: what the person's own Go also did, in one short sentence after it (an Auto file's yes, recorded for the gate).
  return d.afterGo ? t("decision.resolved.also", went, d.afterGo) : went;
}

/**
 * D722 — 前因后果 / How we got here: the one quiet line above a needs-you card's question.
 * Collapsed it says the person's own words that started the subject, with when, and how many steps
 * happened since; a press opens the timeline in place. Every entry its own element (a caption and
 * its words, never dot-joined), the newest just above the question; the middle of a long subject
 * is counted and can be opened in place. All facts come from the Log by code (`Backstory`).
 */
function AskBackstory({ d, taskId, prevSeq, lens }: { d: DecisionState; taskId?: string; prevSeq?: number; lens?: boolean }) {
  const b = d.backstory;
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  // Only on a card that still needs the person: an answered card is history, and stays quiet.
  if (!b || d.resolved || d.pending || !needsBackstory(b, prevSeq)) return null;
  const w = backstoryWords(A.L.lang);
  const id = taskId || d.taskId;
  const task = id ? A.S.tasks.get(id) : undefined;
  const name = subjectNameOf(d.question, task && title(task) ? title(task) : undefined);
  const time = (iso: string) => colTime(A.L, iso);
  const quote = fill(w.collapsedQuote, { time: time(b.origin.at), quote: stepText(b.origin.text) });
  const count = b.total > 0 ? fill(b.total === 1 ? w.stepsSinceOne : w.stepsSince, { n: b.total }) : undefined;
  const shown = all ? b.steps : b.steps.slice(Math.max(0, b.steps.length - 4));
  // Every entry names who (every line stands alone): the person, the partner by its name, or the
  // task by its short title, never 它 / it. A task's earlier ask reads as the task asking.
  const who = taskShortName(task && title(task) ? title(task) : name);
  const lead = (kind: string, iso: string) =>
    kind === "partner"
      ? fill(w.leadName, { name: A.S.personaName || "Ducter", time: time(iso) })
      : kind === "report" || kind === "ask"
        ? fill(w.leadTask, { task: who, time: time(iso) })
        : fill(w.leadYou, { time: time(iso) });
  const said = (kind: string, text: string) => {
    const words = stepText(text, BACKSTORY_STEP_MAX);
    return kind === "ask" ? fill(w.asked, { q: words }) : words;
  };
  return (
    <BackstoryLine quote={quote} count={count} open={open} label={[quote, count].filter(Boolean).join(" ")} onToggle={() => setOpen(!open)}>
      <BackstoryStep lead={lead("origin", b.origin.at)} words={stepText(b.origin.text, BACKSTORY_STEP_MAX)} about={`${lead("origin", b.origin.at)} ${stepText(b.origin.text, BACKSTORY_STEP_MAX)}`} onClick={b.origin.seq ? () => A.jumpTo(b.origin.seq) : undefined} />
      {!all && b.omitted > 0 && (
        <div class="bk-mid">
          <Btn kind="text" size="sm" label={fill(b.omitted === 1 ? w.middleOne : w.middle, { n: b.omitted })} onClick={() => setAll(true)} />
        </div>
      )}
      {shown.map((s, i) => (
        <BackstoryStep key={`${s.kind}:${s.seq}:${i}`} lead={lead(s.kind, s.at)} words={said(s.kind, s.text)} about={`${lead(s.kind, s.at)} ${said(s.kind, s.text)}`} onClick={s.seq ? () => A.jumpTo(s.seq) : undefined} />
      ))}
      {lens && !A.lens && (
        <div class="bk-foot">
          <Btn kind="text" size="sm" label={w.lensOpen} onClick={() => A.lensSet({ key: b.key ?? "", title: name, thread: [...b.thread, d.seq] })} />
        </div>
      )}
    </BackstoryLine>
  );
}

/**
 * D481: words typed into this card's reply box while it was answered somewhere else: kept, and
 * offered as a message to the partner (quoting the card), never dropped with the box.
 */
function LeftDraft({ d, text }: { d: DecisionState; text: string }) {
  return (
    <div class="left-draft" role="status">
      <div class="dl">{t("decision.left.line")}</div>
      <div class="left-words">{text}</div>
      <div class="btns">
        <Btn kind="text" label={t("decision.left.drop")} about={text} onClick={() => (A.replyDraft.delete(d.decisionId), A.changed())} />
        <Btn kind="secondary" label={t("decision.left.send")} about={text} onClick={() => A.sendLeftDraft(d, text)} />
      </div>
    </div>
  );
}

/** What the person said to an ask, whole ("" when they said nothing), whether they wrote it, and
 *  what the partner says about it ("" when nothing). D1167: the side says whose words they are. */
export function saidTurn(d: DecisionState): { words: string; typed: boolean; line: string } {
  const r = d.resolved;
  const home = (line: string) => ({ words: "", typed: false, line });
  if ((r?.by && r.by !== "user") || d.elsewhere || r?.posted || r?.form || (r?.settled && d.memPlugin) || (r?.signedIn && d.deviceSignIn)) return home(answeredWords(d));
  const opt = r?.option ?? (d.pending || "go");
  if (opt === "reply") {
    if (d.pending && !r && A.formSent.has(d.decisionId)) return home(t("form.sent"));
    const words = r ? (r.text ?? "") : (d.pendingText ?? "");
    return { words: words.trim() ? words : "", typed: true, line: "" };
  }
  if (opt === "hold") return { words: ((d.stalled || d.keep) && d.holdLabel) || t("decision.hold"), typed: false, line: d.where ? t("where.ask.waited", d.where.device) : "" };
  return { words: goLabel(d), typed: false, line: r?.always ? t("always.after") : (d.afterGo ?? "") };
}

/** Whether nothing in the conversation came after this ask's answer. */
function answerLast(d: DecisionState): boolean {
  if (A.pending.length || A.thinking()) return false;
  const e = A.S.channel.at(-1);
  if (e?.decision) return e.decision.decisionId === d.decisionId;
  if (e?.living) return e.living.items.at(-1)?.decisionId === d.decisionId;
  return !!e?.ai && e.ai.decisionId === d.decisionId;
}

/**
 * D1167: an answer is a turn of the conversation. What the person typed is a message of theirs,
 * whole; what they tapped is a short turn in the same shape, soft; what they did not say (a default
 * that went, Ducter's word for them) is the partner's, on its side. No caption says whose it is.
 */
export function SaidTurn({ d, words: own, after = "" }: { d: DecisionState; words?: string; after?: string }) {
  // D236: answered by a reply: its words are that bubble already.
  if (d.resolved?.msgSeq) return null;
  const said = saidTurn(d);
  // D1187: an ask with its own words for the answer: theirs when they gave it, else the partner's line.
  const { words, typed, line } = own === undefined ? said : said.words ? { words: own, typed: false, line: after } : { words: "", typed: false, line: after || own };
  const task = d.taskId ? A.S.tasks.get(d.taskId) : undefined;
  // While the answer is the last thing said and its task is working, one quiet line says it landed.
  const onIt = !!task && d.resolved?.by === "user" && d.resolved.option !== "hold" && attention(task) === "working" && answerLast(d);
  return (
    <>
      {words && (
        <div class={`user said${typed ? "" : " tapped"}${d.resolved ? "" : " pending"}${hanClass(words)}`} dir="auto" role="status">
          {words}
        </div>
      )}
      {line && (
        <div class="said-after" dir="auto" role="status">
          {line}
        </div>
      )}
      {onIt && (
        <button type="button" class="tb said-on-it" aria-label={spoken(A.L, t("said.on_it"), title(task))} onClick={() => A.openTaskPage(task.id)}>
          <LineMark state="working" />
          {t("said.on_it")}
        </button>
      )}
    </>
  );
}

export function Resolved({ d }: { d: DecisionState }) {
  // D236: answered by a reply: its words are that bubble, not a line under the question.
  if (d.resolved?.msgSeq) return null;
  const msg = answeredWords(d);
  // D965: answered as they said: the words it stood on, each its own line, and 撤回 / Take back.
  const st = d.resolved?.by === "standin" && !d.takenBack ? d.resolved.standin : undefined;
  return (
    <div class={`resolved${st ? " standin" : ""}`} role="status">
      <span class="tick">
        <Check />
      </span>
      {st ? (
        <span class="standin-body">
          <span>{msg}</span>
          {st.default ? <small class="standin-undo">{t("standin.default.undo", st.default.undo)}</small> : st.quote ? <blockquote class="standin-quote">{t("standin.said", st.quote)}</blockquote> : null}
          {A.standInWhy.has(d.decisionId) && <StandInWhy st={st} />}
          <StandInActs d={d} />
        </span>
      ) : (
        msg
      )}
    </div>
  );
}

/**
 * D967: why it answered so, one tap away: when and where the person said the words it stood on,
 * what it read (counted by kind, never shown as ids), and the kind of question. Each fact its own line.
 */
function StandInWhy({ st }: { st: NonNullable<NonNullable<DecisionState["resolved"]>["standin"]> }) {
  const ids = st.why?.grounds ?? [];
  const n = (re: RegExp) => ids.filter((x) => re.test(x)).length;
  const read = [
    [n(/^(log|thread-line):/), "standin.why.n.said"],
    [n(/^rule:/), "standin.why.n.rule"],
    [n(/^mem:/), "standin.why.n.mem"],
    [n(/^thread:/), "standin.why.n.conv"],
  ].filter(([c]) => (c as number) > 0) as [number, string][];
  return (
    <span class="standin-why">
      {st.at && <small>{t(st.where === "thread" ? "standin.why.when.thread" : "standin.why.when.ducter", day(A.L, st.at))}</small>}
      {read.length > 0 && (
        <small class="standin-read">
          {read.map(([c, k], i) => (
            <span key={k}>{i === 0 ? t("standin.why.read", t(k, String(c))) : t(k, String(c))}</span>
          ))}
        </small>
      )}
      {st.kind && <small>{t("standin.why.kind", st.kind)}</small>}
    </span>
  );
}

/** D967: a question its kind has ready (备好 / Prepared): the answer, 就这样 / Go with this and 改一下 / Change it. */
function StandInReady({ d }: { d: DecisionState }) {
  const p = A.standInReady.get(d.decisionId);
  // Changing it: the words are in the reply field now, once.
  if (!p || A.replyOpen.has(d.decisionId)) return null;
  return (
    <div class="standin-ready">
      <small class="standin-label">{t(p.default ? "standin.default.head" : p.only ? "standin.ready.only" : "standin.ready")}</small>
      <div class="standin-answer">{p.answer}</div>
      {p.default && <small class="standin-label">{t("standin.default.how", p.default.undo)}</small>}
    </div>
  );
}

/** D965: under an answer given as the person said: the words it stood on, and 撤回 / Take back. */
/**
 * D967: an answer the stand-in gave, on the partner's side under its question (never the person's
 * side: they didn't say it this time): the answer, their words set apart as a quote, the why, and
 * 为什么 / 撤回 on the same left edge.
 */
/** 为什么 / Why (opening in place) and 撤回 / Take back under an answer the stand-in gave: as quiet as Details. */
function StandInActs({ d }: { d: DecisionState }) {
  const why = A.standInWhy.has(d.decisionId);
  return (
    <span class="standin-acts">
      <button type="button" class="tb" aria-expanded={why} aria-label={spoken(A.L, t("standin.why"), plainWords(d.question))} onClick={() => (why ? A.standInWhy.delete(d.decisionId) : A.standInWhy.add(d.decisionId), A.changed())}>
        {t("standin.why")}
        <Chev open={why} />
      </button>
      <button type="button" class="tb" aria-label={spoken(A.L, t("standin.undo"), plainWords(d.question))} onClick={() => A.standInUndo(d.decisionId)}>
        {t("standin.undo")}
      </button>
    </span>
  );
}

function StandInAnswered({ d, children }: { d: DecisionState; children: string }) {
  const st = d.resolved!.standin!;
  // D1168: their words show once: not again when they are the message just above (then under 为什么).
  const last = A.S.channel.filter((e) => e.user && e.firstSeq < d.seq).at(-1)?.user?.text;
  const above = !!st.quote && last?.trim() === st.quote.trim();
  const why = A.standInWhy.has(d.decisionId);
  const said = <div class="standin-quote">{t("standin.said", st.quote ?? "")}</div>;
  return (
    <div class="standin-answered" role="status">
      <div class="standin-line">{children}</div>
      {/* D967 phase 2: a default rests on no quote; it says how it is undone. */}
      {st.default ? <small class="standin-undo">{t("standin.default.undo", st.default.undo)}</small> : st.quote && !above ? said : null}
      {why && above && !st.default && said}
      {why && <StandInWhy st={st} />}
      <StandInActs d={d} />
      {/* D967 (the first meeting): its first answer ever, the partner says once, in its own voice, how this works. */}
      {st.first && <p class="standin-first">{t("standin.first")}</p>}
    </div>
  );
}

/** D403: a 在等你回 find's ask away from its card: the question, the reply's first line (quiet, one line), 先等等 · 看草稿. */
function DraftAskBody({ d, about, open }: { d: DecisionState; about: string; open: boolean }) {
  return (
    <>
      <div class="q">{d.question}</div>
      <div class="dl draft-first">
        {d.draft!.first}
      </div>
      {open ? (
        // D482: the action first, declining as quiet text after it.
        <div class="dk-acts">
          <Btn kind="primary" label={t("draft.see")} about={about} onClick={() => seeDraft(d.findId!)} />
          <Btn kind="text" label={t("decision.hold")} about={about} onClick={() => A.decide(d.decisionId, "hold")} />
        </div>
      ) : (
        <Resolved d={d} />
      )}
    </>
  );
}

/** D640 (#254): what the task showed with its question, on the card itself, before the
 *  person answers: the conversation's own pictures and file rows (D206), and its viewer. */
function AskFiles({ d, inTask }: { d: DecisionState; inTask?: boolean }) {
  if (!d.media?.length) return null;
  const id = d.taskId;
  return (
    <div class="ask-files">
      <MediaBlock media={d.media} side="partner" ctx={inTask && id ? { kind: "task", taskId: id } : { kind: "conv" }} />
    </div>
  );
}

/** A question's card, the same wherever it stands. `most`: the height it may take before it is said short (D1292 (2)). */
export function DecisionBody({ d, taskId, inTask, sm, most }: { d: DecisionState; taskId?: string; inTask?: boolean; sm?: boolean; most?: number }) {
  useTick(1000);
  const open = !d.resolved && !d.pending;
  const f = useAskFold(d, open, most ? "held" : inTask ? "task" : "card", most); // D1292 (2)
  const about = (() => {
    const task = d.taskId ? A.S.tasks.get(d.taskId) : undefined;
    return task && title(task) ? title(task) : d.cal ? calAsk(d.cal) : plainWords(d.question).slice(0, 40);
  })();
  // D808: a partner drawn by another: the figure in its states, Add it and Not now.
  if (d.partnerDraft) return <PartnerDraftBody d={d} />;
  // D869 phase 2: 从 ChatGPT 带进来: what the export would bring, Bring them in and Not now.
  if (d.moveIn) return <MoveInBody d={d} />;
  // D436: the errand's stop, and a step on a page that's the person's: both open the task's tab live.
  if (d.checkout) return <CheckoutBody d={d} />;
  if (d.signIn?.step) return <StepBody d={d} />;
  if (d.signIn) return <SignInBody d={d} />;
  // D599: a one-time-code sign-in: Open {service}, the code with Copy, settled by itself.
  if (d.deviceSignIn) return <DeviceSignInBody d={d} about={about} />;
  // D385: a plan card opened as a sheet or on On hand: the plan, not a generic Go.
  if (d.src?.kind === "plan") return <PlanCard d={d} bare />;
  // D217: a phone task's Go for one tap, or the user's own turn on the phone.
  if (d.phone) return <PhoneAskBody d={d} />;
  if (d.handset) return <HandsetAskBody d={d} />; // D238
  // D191: a payment names merchant, amount and card and asks for the security code; a first use asks OK.
  if (d.pay) return <PayBody d={d} />;
  if (d.fill) return <FillBody d={d} />;
  // D233: a task asks for a key: the field is on the card itself, never a reply.
  if (d.key) return <KeyBody d={d} />;
  // D539: copy a key from another of the person's computers: what, from, to; Copy or Not now.
  if (d.copyKey) return <CopyKeyBody d={d} />;
  if (d.call) return <CallDecision d={d} />;
  // D403: a reply already written: its first line, 先等等 and 看草稿 (the card in the conversation); never Send here.
  if (d.draft && d.findId) return <DraftAskBody d={d} about={about} open={open} />;
  // D157: wait for a computer (the default) or do it now on another; built in the user's words.
  const wa = d.where ? whereAsk(d.where) : undefined;
  const q = d.said || (d.cal ? calAsk(d.cal) : d.question);
  const chg = autoAskOf(d); // D1221
  const rest = <AskRest d={d} f={f} about={about} asks={open} ctx={inTask && d.taskId ? { kind: "task", taskId: d.taskId } : { kind: "conv" }} />;
  // D382: put off: the question, when it asks again, and Decide now; nothing else until it is back.
  if (open && d.later)
    return (
      <>
        <div class="q" ref={f.words.ref}><AskSaid f={f} text={q} mark={!d.cal && askKind(d) && <KindMark kind={askKind(d)} size={16} />}>{d.memPlugin ? t("memp.card.question", harnessName(d.memPlugin.harness), d.memPlugin.deviceName) : q}</AskSaid></div>
        {!f.short && <AskFiles d={d} inTask={inTask} />}
        {rest}
        <LaterAway d={d} about={about} />
      </>
    );
  return (
    <>
      {/* D650: a Keep's own ask names the Keep and links to its page (a question stands alone). */}
      {d.keep && K.open !== d.keep.id && (
        <button class="asker keep-ask" title={d.keep.title} onClick={() => openKeep(d.keep!.id)}>
          <span>{d.keep.title}</span>
          <Chev />
        </button>
      )}
      {open && <LaterBack d={d} />}
      {/* D722: 前因后果 / how we got here, one quiet line above the question. */}
      {open && <AskBackstory d={d} taskId={taskId} />}
      {/* D599: a task's own words keep their links and codes real (AskText); the card's own words are plain. */}
      <div class="q" ref={f.words.ref}>
        <AskSaid f={f} mark={!d.cal && askKind(d) && <KindMark kind={askKind(d)} size={16} />} text={chg ? chg.lead : wa ? wa.question : q}>{chg ? chg.lead : wa ? wa.question : d.closing ? closingWords(d.closing).question : d.memPlugin ? t("memp.card.question", harnessName(d.memPlugin.harness), d.memPlugin.deviceName) : <AskText text={d.stalled && !d.said ? stalledWords(d, inTask).q : q} />}</AskSaid>
      </div>
      {chg?.box}
      {/* D1164: quieter than the question. Its last words stand right above the card on its own page. */}
      {d.stalled && !d.said && stalledWords(d, inTask).under.map((x) => <p class="q-said">{x}</p>)}
      {!f.short && <AskFiles d={d} inTask={inTask} />}
      {open && !f.short && <LookLine left={d.look?.left} at={`go:${d.decisionId}`} />}
      {/* D780: a task that started from untrusted content: why this asks, one plain line. */}
      {open && !f.short && d.untrusted && <UntrustedLine from={d.untrusted.from} />}
      {open && <WroteLine at={d.wrote} />}
      {/* #379: what the round the Keep asks about did, before End. */}
      {open && <KeepRoundLine d={d} />}
      {d.routineId && <RoutineFacts routineId={d.routineId} />}
      {d.cal && <CalFacts d={d} />}
      <div class={`ask-more${f.short ? " short" : ""}`}>
        {d.src && <SourceCardBody src={d.src} />}
        {/* D1134: a write in their account: who it goes to and its exact words. */}
        {d.write?.goes && <GoesOutBox goes={d.write.goes} />}
      </div>
      {rest}
      {/* D157: a where ask says its own lines (what waiting means, what moving does) in place of the default. */}
      {open && wa && wa.lines.map((l, i) => <div key={i} class={`dl${l.widen ? " widen" : ""}`}>{l.text}</div>)}
      {open && !d.form && <StandInReady d={d} />}
      {/* D1077: a task's few settings at once: the fields, then its Send as the card's lead. */}
      {d.form && <TaskFormFields d={d} locked={!open} />}
      {open && d.form ? (
        <DecideRow d={d} about={about} sm={sm} fold={f} dflt={false} lead={(label) => <Btn kind="primary" size={sm ? "sm" : undefined} two label={label} about={about} disabled={!formCanSend(d)} onClick={() => sendForm(d)} />} />
      ) : open ? (
        // D482: the one grammar: the action first, the other ways as quiet text, the default once.
        <DecideRow d={d} about={about} sm={sm} dflt={!wa && !d.cal} fold={f} />
      ) : d.cal ? (
        <CalSettle d={d} />
      ) : (
        <Resolved d={d} />
      )}
      {/* D481: what was typed into an ask answered elsewhere stays, to send as a message or discard. */}
      {!open && (A.replyDraft.get(d.decisionId) ?? "").trim() && <LeftDraft d={d} text={(A.replyDraft.get(d.decisionId) ?? "").trim()} />}
    </>
  );
}

/** D170 (X1): asked for one of the user's own agents: its coin, who it is and where it works stand
 *  where a task's title would; the coin bobs while it waits on the user. */
function PeerAsker({ d }: { d: DecisionState }) {
  return (
    <div class="asker peer">
      <span>{askerText(d.asker!)}</span>
    </div>
  );
}

/** The coin of an agent Ducter didn't start, from its name; a plain coin when the kind is unknown. */
export function peerHarness(agent: string): string {
  return /claude/i.test(agent) ? "claude-code" : /codex/i.test(agent) ? "codex" : /\bpi\b/i.test(agent) ? "pi" : "peer";
}

/** One ask: the asking task's title as a quiet link (nothing for the partner's own asks, or
 *  inside its own task), the question, its default, and Go / Hold / Reply…. */
export function DecisionCard({ d, taskId, inTask }: { d: DecisionState; taskId?: string; inTask?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const flash = A.flash === d.decisionId;
  useEffect(() => {
    if (flash) {
      if (ref.current) centerIn(ref.current); // D535: its own list only, never the page
      A.flash = undefined;
    }
  }, [flash]);
  useAskKeys(ref, d); // D1276
  const id = taskId || d.taskId;
  const task = id ? A.S.tasks.get(id) : undefined;
  return (
    <div ref={ref} tabIndex={-1} class={`decision${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d, askOpened(d.decisionId))} data-look={task && !inTask ? A.lookOf(task.card?.persona) : undefined}>
      {d.asker && <PeerAsker d={d} />}
      {task && title(task) && !inTask && (
        // Who asks and about what (D127): the agent's coin and the task's short title, the way into it.
        <button class="asker" title={title(task)} onClick={() => ((A.sheet = null), A.go({ name: "task", id: task.id }))}>
          {/* D546: whose task asks, as its row says it (more than one partner). */}
          <PartnerMark persona={task.card?.persona} />
          <span>{shortTitle(title(task))}</span>
          <Chev />
        </button>
      )}
      <DecisionBody d={d} taskId={taskId} inTask={inTask} />
    </div>
  );
}

// ---------- signing in (D151) ----------

/** D1156: what is mended in Settings (a new token, op installed), so the card leads there. */
const OP_MEND: ReadonlySet<string> = new Set(["token", "not_installed", "unsafe_op", "old", "moved_op", "failed"]);

/** What a sign-in ask came to, in one line. */
const signInEnd = (d: DecisionState) => {
  const opt = d.resolved?.option ?? d.pending;
  return opt === "hold" ? t("signin.resolved.hold") : d.signIn!.onePassword && opt === "reply" ? t("signin.op.again.done") : t("signin.resolved");
};

/** 需要你登录一下 {site} / Sign in to {site}: what it is, who does it, and the way in. */
export function SignInBody({ d, compact }: { d: DecisionState; compact?: boolean }) {
  const site = d.signIn!.site;
  const op = d.signIn!.onePassword;
  const open = !d.resolved && !d.pending;
  return (
    <>
      {!compact && <div class="q">{t("signin.title", site)}</div>}
      {/* D1156: it was to come from 1Password: what went wrong, and once mended, again from there. */}
      {open && op && (
        <div class="signin-op">
          <span>{t(`signin.op.${op}`)}</span> {OP_MEND.has(op) && <TextLink label={t("exit.password.open")} onClick={() => A.openSettings("autofill")} />}
        </div>
      )}
      {(open || !compact) && <EyeNote words={t("signin.why")} />}
      {open ? (
        <div class={compact ? "ask-acts" : "btns decide"}>
          <Btn kind="primary" size={compact ? "sm" : undefined} label={t("signin.open")} about={site} onClick={() => A.openLive(d.decisionId, site, liveSize())} />
          {op && <Btn kind={compact ? "text" : "secondary"} size={compact ? "sm" : undefined} label={t("signin.op.again")} about={site} onClick={() => A.decide(d.decisionId, "reply", t("signin.op.again"))} />}
          <Btn kind={compact ? "text" : "secondary"} size={compact ? "sm" : undefined} label={t("signin.later")} about={site} onClick={() => A.decide(d.decisionId, "hold")} />
        </div>
      ) : compact ? null : (
        <div class="resolved" role="status">
          <span class="tick">
              <Check />
            </span>
          {signInEnd(d)}
        </div>
      )}
    </>
  );
}


// ---------- tasks in the conversation ----------

/** A task in the partner's words: its drawn mark, its title as a link, its status in muted
 *  words. No fill, no capsule (D73). */
function TaskLine({ task, detail }: { task: Task; detail?: string }) {
  const a = attention(task);
  const br = browsing(task);
  if (br) detail = browsingLine(br);
  const d = (!sameWords(detail, title(task)) && detail) || stateLabel(a);
  // Who is doing it ends the line while it is under way, with why when it isn't the plain pick (D89).
  // D291: each its own small element, spaced by the gap.
  const [who, why] = whoLine(task);
  const live = who.length > 0 && !finished(task) && a !== "dropped";
  return (
    <TaskLink class="taskline" id={task.id} label={spoken(A.L, title(task) || t("task.unknown"), d, ...who)} onOpen={() => A.go({ name: "task", id: task.id })}>
      <span class="ic">
        <StateMark a={a} />
      </span>
      <span class="t">{title(task) || t("task.unknown")}</span>
      <span class="s">
        <Facts items={[d, ...(live ? who : []), live && why]} />
        <Chev />
      </span>
    </TaskLink>
  );
}

/** Where its browser is looking: Ducter's own, or the user's Chrome (D126). */
const browsingLine = (br: { host: string; own?: boolean }) => t(br.own ? "browser.looking.own" : "browser.looking", br.host);

function openEvidence(ev: EvidenceRef, task?: Task) {
  if (ev.kind === "diff" && task) return A.go({ name: "task", id: task.id });
  if (/^https?:/.test(ev.ref)) return void window.open(ev.ref, "_blank", "noopener");
  navigator.clipboard?.writeText(ev.ref).catch(() => {});
  A.toast(t("evidence.copied", ev.ref));
}

/** The changes in words: "2 files changed". A label that already counts them stands; else they
 *  are counted from the task's edits, else from the files it named; "See changes" when nothing
 *  counts them (a bare "commit" or a hash says nothing to a person). */
function changesLabel(task: Task, changed: EvidenceRef[]): string {
  const counted = changed.find((e) => e.kind === "diff" && /\d+\s*(files?\b|个文件)/i.test(e.label));
  if (counted && inTongue(counted.label, A.readerLang(task))) return counted.label;
  // D154: a count in the task's language, said in the reader's.
  const k = counted ? Number(/(\d+)\s*(files?\b|个文件)/i.exec(counted.label)![1]) : 0;
  if (k) return k === 1 ? t("result.files.one") : t("result.files", k);
  const n = editedFiles(task) || changed.filter((e) => e.kind === "file").length;
  if (n) return n === 1 ? t("result.files.one") : t("result.files", n);
  return t("result.changes");
}

/** How the task knows, as one quiet line that wraps: a drawn ✓ (× for a task that didn't work)
 *  and plain words per check, the changes as "2 files changed ›", and, withTitle, the task's
 *  title as a link at its end. */
export function ProofLine({ task, evs, withTitle, max = 4 }: { task: Task; evs: EvidenceRef[]; withTitle?: boolean; max?: number }) {
  const list = sortEvidence(latestByLabel(evs));
  const failed = attention(task) === "failed";
  // The changes are one item, "2 files changed ›" (D73): commits and changed files fold into it.
  const changed = list.filter((e) => e.kind === "diff" || (e.kind === "file" && !/^https?:/.test(e.ref)));
  const rest = list.filter((e) => !changed.includes(e));
  const changes = changed.length && countsChanges(task) ? changesLabel(task, changed) : "";
  if (!rest.length && !changes && !withTitle) return null;
  return (
    <div class="proof">
      {rest.slice(0, max).map((ev, i) =>
        /^https?:/.test(ev.ref) ? (
          <button key={i} class="qlink" onClick={() => openEvidence(ev, task)}>
            {proofLabel(ev, A.readerLang(task))}
            <Chev />
          </button>
        ) : (
          <span key={i} class="mk" title={ev.ref}>
            {/* A reproduction failed on purpose: a quiet ×, never a ✓ (the run after it carries the ✓). */}
            {failed ? <Cross /> : { cross: <span class="repro"><Cross /></span>, tick: <span class="ok"><Check /></span>, none: null }[proofMark(ev)]}
            {/* D154: the task's label when it is in the reader's language or a name, else neutral. */}
            {ev.check === "missing" ? t("proof.missing.of", proofLabel(ev, A.readerLang(task))) : proofLabel(ev, A.readerLang(task))}
          </span>
        ),
      )}
      {rest.length > max && (
        <button class="qlink" onClick={() => A.go({ name: "task", id: task.id })}>
          {t("result.more", rest.length - max)}
        </button>
      )}
      {changes &&
        (withTitle ? (
          <button class="qlink" onClick={() => A.go({ name: "task", id: task.id })}>
            {changes}
            <Chev />
          </button>
        ) : (
          <span class="mk">{changes}</span>
        ))}
      {withTitle && (
        <button class="qlink" onClick={() => A.go({ name: "task", id: task.id })}>
          {title(task) || t("task.unknown")}
          <Chev />
        </button>
      )}
    </div>
  );
}

/** What the task sent out, in one line, from its log. Empty when nothing went out (a row
 * with nothing to say is left out; the task's Sent out card still says so), or until the log
 * is loaded. */
function outsideLine(task: Task): { line: string; more: number } {
  if (!task.historyLoaded) return { line: "", more: 0 };
  const acts = outsideActs(task);
  if (!acts.length) return { line: "", more: 0 };
  return { line: outsideSentence(acts[0]!, (placeOf(task) as { branch?: string }).branch), more: acts.length - 1 };
}

/**
 * D437: what another AI still found when it looked the result over (or what a Go would send), said
 * plainly where the person decides: its lead, then each thing on its own line (D291). Nothing when
 * the look was clean or the task fixed what it found.
 */
/** D780: why a task's push or PR asks: where its content came from, said as one sentence. */
/** D946: what stopped an Auto's run, in code's words; the rule or check on GitHub; 改这条规则 / Change this rule. */
export function AutoStopLine({ d }: { d: DecisionState }) {
  const s = d.stop!;
  return (
    <div class="autostop-line" role="note" dir="auto">
      <span class="autostop-why">{autoStopLine(s, String(A.L.lang))}</span>
      <span class="autostop-acts">
        {s.link && (
          <LinkBtn kind="text" size="sm" class="flush" href={s.link} label={t(s.kind === "check" ? "autostop.seeCheck" : "autostop.see")} />
        )}
        {s.kind !== "check" && s.kind !== "pr_gate" && <Btn kind="text" size="sm" label={t("autostop.change")} about={s.title} onClick={() => A.sendRuleChange(d.decisionId, t("autostop.change.said"))} />}
      </span>
    </div>
  );
}

/** D946: the edit a rule's pull request makes: before and after, as text, and the words it comes from. */
export function RulePrBody({ pr }: { pr: NonNullable<DecisionState["rulePr"]> }) {
  // D957: every edit the pull request makes, each with its file; the words once, at the end.
  const edits = [{ file: pr.file, find: pr.find, replace: pr.replace }, ...(pr.also ?? [])];
  return (
    <div class="rulepr" dir="auto">
      {edits.map((e, i) => (
        <div class="rulepr-edit" key={i}>
          <div class="rulepr-file">{e.file}</div>
          <div class="rulepr-row before">
            <span class="rulepr-cap">{t("rulepr.before")}</span>
            <del class="rulepr-text">{e.find}</del>
          </div>
          <div class="rulepr-row after">
            <span class="rulepr-cap">{t("rulepr.after")}</span>
            <ins class="rulepr-text">{e.replace}</ins>
          </div>
        </div>
      ))}
      <div class="rulepr-said">{t("rulepr.said", pr.said.length > 160 ? `${pr.said.slice(0, 159)}…` : pr.said)}</div>
    </div>
  );
}

/** D1265: a letter's card that stood for over a day: when its words were written, before the tap (theirs is their yes to them now). */
export function WroteLine({ at }: { at?: string }) {
  if (!at || !(Date.now() - Date.parse(at) >= 86_400_000)) return null;
  return (
    <div class="untrusted-line" role="note" dir="auto">
      {t("letter.wrote", dateWords(A.L, at))}
    </div>
  );
}
export function UntrustedLine({ from }: { from: readonly string[] }) {
  const xs = from.map((k) => t(`untrusted.from.${k}`));
  if (!xs.length) return null;
  const list = xs.length === 1 ? xs[0]! : `${xs.slice(0, -1).join(t("untrusted.sep"))}${t("untrusted.last")}${xs[xs.length - 1]}`;
  return (
    <div class="untrusted-line" role="note" dir="auto">
      {t("untrusted.line", list)}
    </div>
  );
}

export function LookLine({ left, at }: { left?: string[]; at: string }) {
  if (!left?.length) return null;
  return (
    <>
      <div class="look-line" role="note">
        <span class="lead">{t("look.lead")}</span>
        {left.map((l, i) => (
          <span key={i} class="it" dir="auto">
            {l}
          </span>
        ))}
      </div>
      {/* D451: the first time, what it is and why only these are left. */}
      <FirstMeetLine name="look" at={at} />
    </>
  );
}

/** D508, D685 fix (the lead's shot): what a finished task's result may offer comes from the PR the
 *  head chip reads (D679's one rule), never from what the report once offered. A merged or closed
 *  PR offers no merge and no draft PR; an open one offers the merge only when it is ready. At most
 *  it offers 看 PR / See PR. */
export function outcomeActions(task: Task): { pr?: string; merge: boolean; draft: boolean } {
  const p = placeOf(task);
  if (p.kind !== "repo") return { merge: false, draft: false };
  const h = headPrs(task);
  if (h) {
    const ready = !isLent(task.card) && h.pr.state === "open" && !h.pr.letGo && prSaid(h.pr).phase === "ready";
    return { pr: h.pr.url || taskPr(task), merge: ready, draft: false };
  }
  if (!canIntegrate(task)) return { merge: false, draft: false };
  const pr = taskPr(task);
  return { pr, merge: canMerge(task), draft: !pr && canDraft(task) };
}

/** D685 (9): one PR control per outcome. When the outcome offers a PR action (看 PR / 看草稿 PR,
 *  or the merge beside them), that action is the one place its PR stands: a URL evidence for the
 *  same PR is not drawn again as a bare link in the proof line above it. Without a PR action the
 *  bare link stays — it is all the outcome offers. */
export function outcomeProof(task: Task, evs: EvidenceRef[]): EvidenceRef[] {
  const pr = outcomeActions(task).pr;
  if (!pr) return evs;
  return evs.filter((ev) => !(/^https?:/.test(ev.ref) && ev.ref === pr));
}

/** What a finished task they stopped offers in its one row: a result's steps, or for one that didn't work, to tell it. */
const heldActs = (task: Task): HeldActs => (go, rest) =>
  attention(task) === "failed" ? (
    <div class="btns">
      {go}
      <Btn kind="text" size="sm" label={t("task.action.tell")} onClick={() => document.getElementById("composer-task")?.focus()} />
      {rest}
    </div>
  ) : (
    <ResultActions task={task} go={go} rest={rest} />
  );

/** D1285: the way into what it changed, beside the result; gone while the changes are open. */
function SeeChanges({ task }: { task: Task }) {
  const live = dataOf(task.id).changes;
  const n = live ? live.files.length + live.more : (task.card?.changes?.files ?? 0);
  if (!n || !benchable(task) || benchShown.taskId === task.id) return null;
  return <Btn kind="secondary" label={t("changes.see")} about={title(task)} onClick={() => openBenchAt(task, "changes")} />;
}

/** go and rest: the person's Stop stands on it, so its Continue is first in this row and the quiet rest last (HeldCard). */
export function ResultActions({ task, inTask, at = "page", go, rest }: { task: Task; inTask?: boolean; at?: WhyPlace; go?: preact.ComponentChildren; rest?: preact.ComponentChildren }) {
  const p = placeOf(task);
  const h = headPrs(task);
  if (!h && (!canIntegrate(task) || p.kind !== "repo")) return go ? <div class="btns">{go}{rest}</div> : null;
  const base = (p.kind === "repo" ? p.baseBranch : "") || "main";
  const offer = outcomeActions(task);
  const stuck = h ? undefined : stuckNow(task);
  const size = go ? ({ size: "sm" } as const) : {};
  return (
    <>
    {inTask && <LookLine left={reportOf(task)?.look?.left} at={`task:${task.id}`} />}
    <div class="btns" data-says={task.id} data-place={at}>
      {go}
      {task.acting ? (
        <span class="small">{t(`result.acting.${task.acting}`, base)}</span>
      ) : task.unsure ? (
        // The result was lost with the connection and the Log doesn't show it done: say so,
        // offer to try again, never claim a failure.
        <>
          <span class="small">{t("result.unsure")}</span>
          <Btn kind="secondary" {...size} label={t("task.action.retry")} about={title(task)} onClick={() => A.retryAction(task.id)} />
        </>
      ) : task.acted?.ok && task.acted.action === "merge" && !h ? (
        <span class="small" style={{ color: "var(--done-ink)", fontWeight: 700 }}>
          {t("result.merged", base)}
        </span>
      ) : (
        <>
          {inTask && <SeeChanges task={task} />}
          {offer.pr && !(h && mergedElsewhere(h.pr)) && <Btn kind="secondary" {...size} label={t(h && prSaid(h.pr).draft ? "info.pr.draft" : "info.pr.open")} about={title(task)} onClick={() => window.open(offer.pr, "_blank", "noopener")} />}
          {/* D1285: on a phone the row is one line: the draft PR is under the bar's ⋯, where the copy is. */}
          {offer.draft && <Btn kind="secondary" {...size} class={inTask ? "off-phone" : undefined} label={t("result.pr")} about={title(task)} onClick={() => A.taskAction(task.id, "open_pr")} />}
          {stuck && <StuckBtn task={task} r={stuck} {...size} />}
          {h ? <MergePrBtn task={task} {...size} /> : offer.merge && <Btn kind="primary" {...size} label={t("result.merge", base)} about={title(task)} onClick={() => A.taskAction(task.id, "merge")} />}
        </>
      )}
      {rest}
    </div>
    <MergeLines task={task} at={at} />
    </>
  );
}

benchTalk.acts = (task) => (finished(task) && !["failed", "dropped", "superseded"].includes(attention(task)) ? <ResultActions task={task} at="end" /> : null);

/** What went out, only when something did: a drawn ↗ and the literal action. */
function SentLine({ task }: { task: Task }) {
  const { line, more } = outsideLine(task);
  if (!line) return null;
  // D291: how many more went out is its own muted count, not joined to the action.
  return (
    <div class="proof">
      <span class="mk">
        <Out />
        {line}
      </span>
      {more > 0 && <span class="n">{t("result.more", more)}</span>}
    </div>
  );
}

// ---------- the quiet conversation (D104) ----------
// By default the conversation is the partner's words. What stands behind a message (its task, the
// proof, the changes, what went out, what it noted) is one tap away under a single quiet
// Details; Merge into main stays one tap as a text button when it is the next step.

/** The single quiet affordance under a message: Details, or Hide once open. */
function DetailsToggle({ k, about }: { k: string; about?: string }) {
  const open = A.detailsOpen(k);
  return (
    <button class="tb" aria-expanded={open} aria-label={about ? spoken(A.L, t(open ? "details.hide" : "details.show"), about) : undefined} onClick={() => A.toggleDetails(k)}>
      {t(open ? "details.hide" : "details.show")}
      <Chev />
    </button>
  );
}

/** Merge into main as a text button when it is the task's next step; its state in words after. */
function MergeAction({ task }: { task: Task }) {
  const p = placeOf(task);
  const h = headPrs(task);
  const offer = outcomeActions(task);
  if (!finished(task) || p.kind !== "repo" || (!h && !canIntegrate(task)) || (h && !offer.merge)) return null;
  const base = (p.kind === "repo" ? p.baseBranch : "") || "main";
  if (task.acting) return <span class="qs">{t(`result.acting.${task.acting}`, base)}</span>;
  if (task.unsure) return <Btn kind="text" size="sm" class="tb act" label={t("task.action.retry")} about={t("result.unsure")} onClick={() => A.retryAction(task.id)} />;
  if (!h && task.acted?.ok && task.acted.action === "merge")
    return (
      <span class="qs done">
        <Check />
        {t("result.merged", base)}
      </span>
    );
  if (!h && !offer.merge) return null; // what is in the way is on the task's page
  const label = h ? t("onhand.prs.merge") : t("result.merge", base);
  return <button class="tb act" aria-label={spoken(A.L, label, title(task))} onClick={() => A.taskAction(task.id, h ? "merge_pr" : "merge")}>{label}</button>;
}

/** A task's lines inside Details: under way, its status line; finished, the proof with the
 *  changes and its title as links, and Open draft PR. What went out shows above the row. */
function ResultDetails({ task, detail }: { task: Task; detail?: string }) {
  useWhyPlace(task.id, "details", finished(task), () => A.changed());
  if (!finished(task)) return <TaskLine task={task} detail={detail} />;
  A.history(task.id);
  const pr = !headPrs(task) && canDraft(task) && !task.acting && !(task.acted?.ok && task.acted.action === "merge");
  return (
    <>
      <ProofLine task={task} evs={resultEvidence(task)} withTitle />
      {pr && (
        <div class="proof" {...pressedIn("details")}>
          <button class="qlink" onClick={() => A.taskAction(task.id, "open_pr")}>
            {t("result.pr")}
          </button>
        </div>
      )}
      <div data-says={task.id} data-place="details" {...pressedIn("details")}>
        <MergeLines task={task} at="details" />
      </div>
    </>
  );
}

/**
 * D329: one Noted line. Taken back: "Not kept" alone. Otherwise what it noted (waiting for Nowledge Mem:
 * that it goes in once Mem is back, D590), then (each its own element, D291) the memory it took the place of; Undo while the
 * person hasn't said anything since, then Forget (which asks).
 */
export function NotedLine({ n }: { n: { seq: number; title: string; replaced?: string; waiting?: true } }) {
  const st = A.notedState(n.seq);
  if (st.undone)
    return (
      <div class="proof noted-line undone">
        <span class="mk">{t("memory.undone", n.title)}</span>
      </div>
    );
  const act = st.fresh ? (
    <button class="qlink" aria-label={spoken(A.L, t("memory.undo"), n.title)} onClick={() => A.undoNoted(n.seq)}>
      {t("memory.undo")}
    </button>
  ) : (
    <button class="qlink" onClick={() => A.forget(n.seq)}>
      {t("partner.memory.forget")}
    </button>
  );
  return (
    <div class="proof noted-line">
      {/* D590: waiting for Mem, said with its title as one element, never split from it by a wrap. */}
      <span class="mk">{st.waiting ? t("memory.waiting", n.title) : t("memory.noted", n.title)}</span>
      {n.replaced && <span class="nq">{t("memory.replaced", n.replaced)}</span>}
      {st.failed ? (
        // D669 (#4): a refusal gets its own row with the one action, so a long failed line
        // never leaves 别记这个 alone on the next line.
        <span class="noted-failed-row">
          <span class="nq failed">{t("memory.undo.failed")}</span>
          {act}
        </span>
      ) : (
        act
      )}
    </div>
  );
}

/** Under a partner message: one quiet row (Merge into main, Details), then Details when open. */
function Quiet({ k, tasks, detail, noted = [] }: { k: string; tasks: Task[]; detail?: string; noted?: { seq: number; title: string; replaced?: string; waiting?: true }[] }) {
  if (!tasks.length && !noted.length) return null;
  const open = A.detailsOpen(k);
  // D444: what it just noted shows once, quietly, under the reply, until the person says anything
  // next (then it folds into Details like the rest); 别记这个 is one tap while it shows.
  const shown = noted.filter((n) => A.notedState(n.seq).fresh);
  const folded = noted.filter((n) => !shown.includes(n));
  if (!tasks.length && !folded.length)
    return (
      <>
        {shown.map((n) => (
          <NotedLine key={n.seq} n={n} />
        ))}
      </>
    );
  // D1167: one note and Details are one row; several notes, or one that couldn't be taken back, keep their own.
  const beside = shown.length === 1 && !A.notedState(shown[0]!.seq).failed;
  return (
    <>
      {!beside && shown.map((n) => (
        <NotedLine key={n.seq} n={n} />
      ))}
      {/* What went out is never folded away (D104): the exception that matters to trust. */}
      {tasks.filter(finished).map((task) => (
        <SentLine key={task.id} task={task} />
      ))}
      {/* D437: what another AI still found is never folded away either: it is what to look at. */}
      {tasks.filter(finished).map((task) => (
        <LookLine key={`look-${task.id}`} left={reportOf(task)?.look?.left} at={`result:${task.id}`} />
      ))}
      {/* D439: what the page check still found in a document to send, likewise. */}
      {tasks.filter(finished).map((task) => (
        <DocLine key={`doc-${task.id}`} left={reportOf(task)?.doc?.left} at={`result:${task.id}`} />
      ))}
      <div class="qrow">
        {beside && <NotedLine n={shown[0]!} />}
        {tasks.map((task) => (
          <MergeAction key={task.id} task={task} />
        ))}
        <DetailsToggle k={k} about={tasks[0] ? title(tasks[0]) : undefined} />
      </div>
      {open && (
        <div class="det">
          {tasks.map((task) => (
            <ResultDetails key={task.id} task={task} detail={detail} />
          ))}
          {folded.map((n) => (
            <NotedLine key={n.seq} n={n} />
          ))}
        </div>
      )}
    </>
  );
}

function JobRow({ e, chipOwner, noted, join, rk, ans }: { e: Entry; chipOwner: Map<string, number>; noted: { seq: number; title: string; replaced?: string; waiting?: true }[]; join?: boolean; rk?: string; ans?: { seq: number; quote: string } }) {
  const j = e.job!;
  const st = j.status;
  const task = st?.taskId ? A.S.tasks.get(st.taskId) : undefined;
  const own = task && title(task) && chipOwner.get(task.id) === e.firstSeq;
  return (
    <div class={`partner${join ? " join" : ""}`} data-reply={j.ack ? rk : undefined} data-seq={e.firstSeq}>
      {/* D256: the pebble rests beside the bubble itself, on its bottom line. */}
      {j.ack && (ans ? (
        <div class="bubble has-reply">
          <Imprint from="you" quote={ans.quote} seq={ans.seq} />
          <div class="md" dir="auto" dangerouslySetInnerHTML={{ __html: markdown(j.ack.text, t("reply.copy")) }} />
          <HoverReply k={rk} />
        </div>
      ) : (
        <div class={`bubble${hanClass(j.ack.text)}`} >
          <div class="md" dir="auto" dangerouslySetInnerHTML={{ __html: markdown(j.ack.text, t("reply.copy")) }} />
          <HoverReply k={rk} />
        </div>
      ))}
      {j.ack && <RecallLine seq={e.firstSeq} />}
      {j.ack && <MemTalkOffer seq={e.firstSeq} />}
      {j.ack && <MemoryListLine seq={e.firstSeq} />}
      {j.ack && <SetLines e={e} />}
      {st && !(task && title(task)) && <div class={`status-line${st.state === "failed" ? " failed" : ""}`}>{st.text}</div>}
      <Quiet k={`m${e.firstSeq}`} tasks={own ? [task!] : []} detail={st?.text} noted={noted} />
    </div>
  );
}

/** How long the partner usually needs to say a finished task in its own words (measured: 30–75 s). */
const WORDS_MS = 120_000;

/** Milliseconds until a finished task's line may stand in for the partner's words: while the
 *  partner is putting its result into words, the place shows its waiting presence instead. Zero
 *  once it is late (or offline): then the line says it plainly. */
function wordsDueIn(task: Task): number {
  if (A.status === "offline") return 0;
  const at = finalAt(task);
  return Number.isNaN(at) ? 0 : Math.max(0, at + WORDS_MS - Date.now());
}

/** D584: nothing to show yet; draws again once its time has passed (D587: and again for the next
 *  one, when the soonest of several has passed). */
function Wake({ ms }: { ms: number }) {
  const at = Math.ceil((Date.now() + ms) / 1000);
  useEffect(() => {
    if (ms <= 0) return;
    const h = setTimeout(() => A.changed(), ms + 50);
    return () => clearTimeout(h);
  }, [at]);
  return null;
}

/** D587: what the partner is still putting into its own words: a finished task's result, or a
 *  task's open question, with how long yet. */
function itemWait(it: LivingItem): { kind?: "result" | "relay"; ms: number } {
  if (it.kind === "done" || it.kind === "failed") {
    const task = A.S.tasks.get(it.taskId);
    const ms = task ? wordsDueIn(task) : 0;
    return ms > 0 ? { kind: "result", ms } : { ms: 0 };
  }
  if (it.kind === "decision") {
    const d = it.decisionId ? A.S.decisions.get(it.decisionId) : undefined;
    const ms = d && openAsk(d) ? relayDueIn(d) : 0;
    return ms > 0 ? { kind: "relay", ms } : { ms: 0 };
  }
  return { ms: 0 };
}

/** D587: every living message's words still on their way, as one waiting line for the whole
 *  conversation: which it says (a result before a question), the soonest one's time left, and
 *  the messages that hold nothing else (not drawn until their words come). */
export function conversationWait(rows: Entry[], livingItems: (e: Entry) => LivingItem[]): { kind?: "result" | "relay"; ms: number; hidden: Set<number> } {
  let kind: "result" | "relay" | undefined;
  let ms = 0;
  const hidden = new Set<number>();
  for (const e of rows) {
    const items = e.living ? livingItems(e) : e.decision ? [{ taskId: "", kind: "decision", text: "", decisionId: e.decision.decisionId } as LivingItem] : [];
    if (!items.length) continue;
    let all = true;
    for (const it of items) {
      const w = itemWait(it);
      if (!w.kind) {
        all = false;
        continue;
      }
      if (!kind || (w.kind === "result" && kind === "relay")) kind = w.kind;
      ms = ms ? Math.min(ms, w.ms) : w.ms;
    }
    if (all) hidden.add(e.firstSeq);
  }
  return { kind, ms, hidden };
}

/** A living item the partner didn't report itself, said as one sentence (D104): a task that
 *  didn't work, or one that came back. Work under way and waits are not said; the header and
 *  On hand carry them (with Details shown, they show as lines). */
function News({ it, k, owns, seq }: { it: LivingItem; k: string; owns: boolean; seq: number }) {
  const task = A.S.tasks.get(it.taskId);
  const wait = task ? wordsDueIn(task) : 0;
  useEffect(() => {
    if (wait <= 0) return;
    const h = setTimeout(() => A.changed(), wait + 50);
    return () => clearTimeout(h);
  }, [wait > 0]);
  // The partner is putting the result into its own words (D124): not a template line that its
  // message replaces a minute later. D587: the one waiting line at the conversation's end stands
  // for it, however many living messages wait.
  if (wait > 0) return null;
  // D154: the task's own sentence only when it is in the reader's language; else just what came
  // of it, by its title (the opened task keeps its words).
  // D549: a task that couldn't start says why without the card's own lead (没能开始：), which
  // "{title}没做成：" already says: never two leads in one sentence.
  const cant = it.kind === "failed" && task ? cantOf(task) : undefined;
  const said = cant ? cantClause(cant) : sayable(it.text, A.readerLang(task));
  const kind = it.kind === "failed" ? "living.failed" : "living.done";
  const text = said ? (it.title ? t(kind, it.title, said) : said) : t(`${kind}.short`, it.title || t("living.it"));
  // #329: the living message's sentence is a reply target like any of the partner's (core reads its living_msg).
  const rk = replyKey({ seq, from: "partner", quote: text });
  return (
    <div class="partner" data-reply={rk} data-seq={seq}>
      <div class="bubble" dir="auto">
        {text}
        <HoverReply k={rk} />
      </div>
      {task ? (
        <Quiet k={k} tasks={owns ? [task] : []} />
      ) : (
        <div class="qrow">
          <DetailsToggle k={k} />
        </div>
      )}
    </div>
  );
}

/** D967 (the morning story): one sentence of what was answered for them and what waits, each answer under it. */
/** D967 (the morning story): one sentence of what was answered for them; under it each task on its
 *  own line with its answer beneath, then the one line that opens what still waits. */
function StandInStory({ items, waiting, seq }: { items: LivingItem[]; waiting: LivingItem[]; seq: number }) {
  const n = items.length;
  const head = t("living.standin", n === 1 ? t("living.standin.n1") : t("living.standin.n", n));
  const rk = replyKey({ seq, from: "partner", quote: head });
  const next = waiting[0];
  const open = (id: string) => id && A.go({ name: "task", id });
  return (
    <div class="partner standin-story" data-reply={rk} data-seq={seq}>
      <div class="bubble" dir="auto">
        {head}
        <HoverReply k={rk} />
      </div>
      <div class="lines">
        {items.map((it) => (
          <button key={it.decisionId} class="line story-line" onClick={() => open(it.taskId)}>
            <span class="ic">
              <Check />
            </span>
            <span class="tx">
              <b class="lead">{it.title || t("living.it")}</b>
              <span class="answer" dir="auto">{t("living.standin.answer", it.text)}</span>
            </span>
          </button>
        ))}
        {next && (
          <button class="line story-line waits" onClick={() => open(next.taskId)}>
            <span class="ic">
              <Clock />
            </span>
            <span class="tx">{waiting.length === 1 ? t("living.standin.left1", next.title || t("living.it")) : t("living.standin.left", waiting.length, next.title || t("living.it"))}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function LivingLine({ it }: { it: LivingItem }) {
  // D291: the task's name leads in its own weight, then what happened; never joined by a dot.
  return (
    <button class="line" onClick={() => it.taskId && A.go({ name: "task", id: it.taskId })}>
      <span class="ic">{it.kind === "done" || it.kind === "answered" ? <Check /> : it.kind === "blocked" ? <Clock /> : it.kind === "failed" ? <Cross /> : <Forward />}</span>
      <span class="tx">
        {it.title && <b class="lead">{it.title}</b>}
        {it.text}
      </span>
    </button>
  );
}

const openAsk = (d?: DecisionState) => !!d && !d.resolved && !d.pending;
/** #388: a write card answered, its write failed on Go, and asked again corrected by a later card
 *  (which says so): it folds away in the conversation, so the same question never stands twice. */
export const foldedRetry = (d: DecisionState) => A.S.retriedBy.has(d.decisionId) && !!(d.resolved || d.pending);
const dueAt = (d: DecisionState) => (d.defaultAt ? Date.parse(d.defaultAt) : Infinity);

/** One ask in the partner's words (D104): the question as it speaks, its default in one muted
 *  line with Details, and, when it is the one being asked, Reply… · Hold · Go in one small row. */
/** The Go card's one kind mark, at the leading edge of its words (D642). The calendar's own
 *  mark is its date leaf, so it answers no mark here. */
function AskHeadMark({ d }: { d: DecisionState }) {
  const kind = askKind(d);
  return kind ? <KindMark kind={kind} size={16} /> : null;
}
/** What the person answered on an ask with a card of its own: the words of the button they tapped. */
function askEnd(d: DecisionState): string {
  if (d.handset) return handsetAskEnd(d);
  if (d.phone) return phoneAskEnd(d);
  if (d.checkout) return checkoutEnd(d);
  if (d.signIn) return d.signIn.step ? stepEnd(d) : signInEnd(d);
  if (d.pay) return payEnd(d);
  if (d.fill) return fillEnd(d);
  if (d.key) return keyEnd(d);
  return d.copyKey ? copyKeyAnswer(d) : "";
}

/**
 * D1187: an ask with a card of its own, under the partner's words: what they should know and the
 * buttons on one card, as every other ask has them; answered, its facts stay and the answer is the
 * person's turn (D1167). Nothing of an ask ever stands loose between the bubble and the card.
 */
function AskCard({ d, show, body }: { d: DecisionState; show: boolean; body: ComponentChildren }) {
  if (!show) return null;
  const over = !!(d.resolved || d.pending);
  return (
    <>
      <div class="tray dk-card ask-card">{body}</div>
      {over && <SaidTurn d={d} words={askEnd(d)} after={d.copyKey ? copyKeyEnd(d) : ""} />}
    </>
  );
}
const askLine = (d: DecisionState) => `bubble ask-line${askKind(d) ? " has-kind" : ""}${hanClass(d.said || d.question)}`;

export function Ask({ d, taskId, buttons = true, rk, seq, prevSeq }: { d: DecisionState; taskId?: string; buttons?: boolean; rk?: string; seq?: number; prevSeq?: number }) {
  useTick(1000);
  const ref = useRef<HTMLDivElement>(null);
  const flash = A.flash === d.decisionId;
  useEffect(() => {
    if (flash) {
      if (ref.current) centerIn(ref.current); // D535: its own list only, never the page
      A.flash = undefined;
    }
  }, [flash]);
  const id = taskId || d.taskId;
  const task = id ? A.S.tasks.get(id) : undefined;
  const open = openAsk(d);
  const f = useAskFold(d, open, "conv"); // D1292 (2)
  const k = `d${d.decisionId}`;
  const q = d.said || (d.cal ? calAsk(d.cal) : d.question);
  const about = task && title(task) ? title(task) : d.cal ? calAsk(d.cal) : d.keep ? d.keep.title : plainWords(d.question).slice(0, 40);
  // #379: Details is the asking task's, or the round a Keep's ask is about.
  const details = !!(task && title(task)) || (!task && keepRoundDetails(d));
  const rest = <AskRest d={d} f={f} about={about} asks={open} ctx={{ kind: "conv" }} />;
  const draft = A.replyDraft.get(d.decisionId) ?? "";
  const chg = autoAskOf(d); // D1221
  const wait = open ? relayDueIn(d) : 0;
  useEffect(() => {
    if (wait <= 0) return;
    const h = setTimeout(() => A.changed(), wait + 50);
    return () => clearTimeout(h);
  }, [wait > 0]);
  // The partner is putting a task's question into its own words (D129): the task's own wording
  // never shows in the conversation first. D587: the one waiting line at the conversation's end
  // stands for it.
  if (wait > 0) return null;
  // research/244 rule 7: a decision answered before it was drawn reads as what was done, never as
  // a question with buttons (the group review's comments).
  if (d.record && (d.resolved || d.pending))
    return (
      <div ref={ref} class={`partner askq record${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class="ask-words">
          <AskText text={d.record} />
        </div>
      </div>
    );
  // D1292: its task was put down: the question stays readable, asks nothing, and says how both come back.
  if (open && task && attention(task) === "dropped")
    return (
      <div ref={ref} class={`partner askq${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">
            <AskText text={q} />
          </span>
          <HoverReply k={rk} />
        </div>
        {buttons && (
          <div class="later-away" role="status">
            <span class="dl">{t("composer.dropped")}</span>
            <Btn kind="text" size="sm" label={t("composer.undrop")} about={about} onClick={() => A.taskAction(task.id, "reopen")} />
          </div>
        )}
      </div>
    );
  // D808: a partner drawn by another: its whole card (the figure in its states), in the conversation too.
  if (d.partnerDraft)
    return (
      <div ref={ref} class={`partner askq pdraft${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class="decision">
          <PartnerDraftBody d={d} />
        </div>
      </div>
    );
  // D869 phase 2: 从 ChatGPT 带进来: its whole card, in the conversation too.
  if (d.moveIn)
    return (
      <div ref={ref} class={`partner askq movein${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class="decision">
          <MoveInBody d={d} />
        </div>
      </div>
    );
  // D151: a sign-in ask opens the live view instead of Go.
  // D193: a call's Go card or a question from the line: the whole card, in the conversation too.
  if (d.call)
    return (
      <div ref={ref} class={`partner askq call${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class="decision">
          <CallDecision d={d} />
        </div>
      </div>
    );
  // D1189: their own words lent it: one line saying so, never a question they had already answered.
  if (d.handset && d.resolved?.by === "said")
    return (
      <div ref={ref} class="partner askq" id={`d-${d.decisionId}`} {...askMark(d)} data-seq={seq}>
        <div class="said-after" dir="auto" role="status">
          {handsetAskEnd(d)}
        </div>
      </div>
    );
  // D238: may this task borrow the person's own phone (one card, no default).
  if (d.handset)
    return (
      <div ref={ref} class={`partner askq pay handset${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || handsetAskTitle(d)}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={<HandsetAskBody d={d} compact />} />
      </div>
    );
  if (d.phone)
    return (
      <div ref={ref} class={`partner askq ${d.phone.kind === "user" ? "signin" : "pay"}${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || d.question}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={<PhoneAskBody d={d} compact />} />
      </div>
    );
  // D436: 去付款 / Go to checkout, receipt-like, its picture on the card; a step that's theirs.
  if (d.checkout)
    return (
      <div ref={ref} class={`partner askq pay checkout${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || t("co.title", d.checkout.site)}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={<CheckoutBody d={d} compact />} />
      </div>
    );
  if (d.signIn?.step)
    return (
      <div ref={ref} class={`partner askq signin${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || t("step.title", d.signIn.site)}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={<StepBody d={d} compact />} />
      </div>
    );
  if (d.signIn)
    return (
      <div ref={ref} class={`partner askq signin${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || t("signin.title", d.signIn.site)}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={<SignInBody d={d} compact />} />
      </div>
    );
  // D191: 付款 / Pay and a first use: the facts and the code on the card itself, never in prose.
  if (d.pay || d.fill)
    return (
      <div ref={ref} class={`partner askq pay${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{d.said || (d.pay ? t(d.pay.app ? "pay.title.app" : "pay.title", d.pay.site) : fillTitle(d.fill!))}</span>
          <HoverReply k={rk} />
        </div>
        <AskCard d={d} show={buttons || !open} body={d.pay ? <PayBody d={d} compact /> : <FillBody d={d} compact />} />
      </div>
    );
  // D233: {task} 需要一个密钥 / {task} needs a key, receipt-like, the field on the card.
  if (d.key)
    return (
      <div ref={ref} class={`partner askq pay key${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{t("key.title", keyTask(d))}</span>
        </div>
        <AskCard d={d} show={buttons || !open} body={<KeyBody d={d} compact />} />
      </div>
    );
  // D539: 复制密钥 / Copy a key, receipt-like: the facts and the two buttons on the card itself.
  if (d.copyKey)
    return (
      <div ref={ref} class={`partner askq pay key copykey${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">{copyKeyTitle(d)}</span>
        </div>
        <AskCard d={d} show={buttons || !open} body={<CopyKeyBody d={d} compact />} />
      </div>
    );
  // D599: 登录 {service} with a one-time code: the partner's word, then the card (Open, the code, the wait).
  if (d.deviceSignIn)
    return (
      <div ref={ref} class={`partner askq dsi-ask${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d)} data-reply={rk} data-seq={seq}>
        <div class={askLine(d)} dir="auto">
          <AskHeadMark d={d} />
          <span class="ask-words">
            <AskText text={d.said || t("dsi.title", d.deviceSignIn.service)} />
          </span>
          <HoverReply k={rk} />
        </div>
        {open && buttons && (
          <div class="tray dk-card">
            <DeviceSignInBody d={d} about={about} compact />
          </div>
        )}
        {/* Answered, as every ask: one tiny line on the person's side (已登录 GitHub). */}
        {!open && <SaidTurn d={d} />}
      </div>
    );
  return (
    <div ref={ref} class={`partner askq${flash ? " flash" : ""}`} id={`d-${d.decisionId}`} {...askMark(d, askOpened(d.decisionId))} data-reply={rk} data-seq={seq}>
      {d.asker && <PeerAsker d={d} />}
      {/* #379: a Keep's own ask names the Keep as the way to its page, as it does in Tasks. */}
      {d.keep && <KeepAsker d={d} />}
      {/* D722: how this subject got to this question, one quiet line above it. */}
      <AskBackstory d={d} taskId={taskId} prevSeq={prevSeq} lens />
      {/* D599: a link or a code in the words is real. */}
      <div class={askLine(d)} dir="auto">
        <AskHeadMark d={d} />
        <span class="ask-words" ref={f.words.ref}>
          <AskSaid f={f} text={chg ? chg.lead : q}>{chg ? chg.lead : <AskText text={q} />}</AskSaid>
        </span>
        {/* #364: the hover pebble beside the question, as beside any of the partner's words. */}
        <HoverReply k={rk} />
      </div>
      {/* D1221: with its choices in one card while it asks; by itself once answered. */}
      {!(open && buttons && !d.later) && chg?.box}
      {/* D640 (#254): what the task showed with its question, on the card under its words. */}
      {!f.short && <AskFiles d={d} />}
      {/* D222: a calendar change: what, when, where and who hears, before one Go. */}
      {d.cal && <CalFacts d={d} />}
      {/* D341: a write-back to a to-do's app: the comment whole, as it goes out. */}
      <div class={`ask-more${f.short ? " short" : ""}`}>
        {d.src && <SourceCardBody src={d.src} />}
        {/* D1134: a write in their account: who it goes to and its exact words. */}
        {d.write?.goes && <GoesOutBox goes={d.write.goes} />}
      </div>
      {/* D437: what another AI still found in what this Go sends. */}
      {open && !f.short && <LookLine left={d.look?.left} at={`go:${d.decisionId}`} />}
      {/* D780: a task that started from untrusted content: why this asks. */}
      {open && !f.short && d.untrusted && <UntrustedLine from={d.untrusted.from} />}
      {open && <WroteLine at={d.wrote} />}
      {/* D946: an Auto's run: which gate or rule stopped it, its link, and Change this rule. */}
      {open && d.stop && <AutoStopLine d={d} />}
      {/* D946: a rule change opened as a pull request: the edit, before Merge on GitHub. */}
      {d.rulePr && <RulePrBody pr={d.rulePr} />}
      {/* #379: what the round the Keep asks about did, before End. */}
      {open && <KeepRoundLine d={d} />}
      {/* A routine's proposal card (D29, D114): what it would do, before one Go. */}
      {d.routineId && open && <RoutineFacts routineId={d.routineId} />}
      {open && d.later ? (
        // D382: put off: when it asks again, and Decide now.
        <>
          {rest}
          <LaterAway d={d} about={about} />
        </>
      ) : open ? (
        <>
          <LaterBack d={d} />
          {/* One compact card under the words (D129; D482: one grammar): the action first, named by
              what it does; 先不用 · 回复… · 晚点再问我 as quiet text after it; the default once, inside
              the card; Reply… opens its field in place of the row. */}
          {d.form ? (
            // D1077: a task's few settings: the fields, then its Send as the card's lead; no default.
            <div class="tray dk-card">
              {rest}
              <TaskFormFields d={d} />
              <DecideRow fold={f} d={d} about={about} sm dflt={false} lead={(label) => <Btn kind="primary" size="sm" two label={label} about={about} disabled={!formCanSend(d)} onClick={() => sendForm(d)} />} />
            </div>
          ) : buttons ? (
            <div class="tray dk-card">
              {/* D967: its kind is at Prepared: the answer it has ready, first. */}
              <StandInReady d={d} />
              {chg?.box}
              {rest}
              <DecideRow fold={f} d={d} about={about} sm dflt={!d.cal} foot={details ? <DetailsToggle k={k} about={about} /> : undefined} lead={d.rulePr ? <Btn kind="primary" size="sm" two label={d.goLabel} about={about} onClick={() => (window.open(d.rulePr!.url, "_blank", "noopener"), A.decide(d.decisionId, "go"))} /> : undefined} />
            </div>
          ) : (
            !d.cal && (
              <div class="dflt">
                <span>{defaultInfo(d, Date.now()).line}</span>
                {details && <DetailsToggle k={k} about={about} />}
              </div>
            )
          )}
          {task && A.detailsOpen(k) && (
            <div class="det">
              <TaskLine task={task} />
              {d.said && d.question && <div class="its">{t("decision.its_words", d.question)}</div>}
            </div>
          )}
          {!task && keepRoundDetails(d) && A.detailsOpen(k) && <KeepRoundDetails d={d} />}
        </>
      ) : d.cal && (d.resolved?.option ?? d.pending) !== "reply" ? (
        <CalSettle d={d} />
      ) : (
        // Answered: the person's own turn (D1167).
        <>
          {rest}
          {/* D1077: a sent form: the values given, each under its field's name. */}
          {d.form && d.resolved?.form && (
            <div class="tray dk-card">
              <TaskFormFields d={d} locked />
            </div>
          )}
          {d.resolved?.by === "standin" && d.resolved.standin && !d.takenBack ? (
            <StandInAnswered d={d}>{answeredWords(d)}</StandInAnswered>
          ) : (
            <SaidTurn d={d} />
          )}
          {draft.trim() && <LeftDraft d={d} text={draft.trim()} />}
        </>
      )}
    </div>
  );
}

/** #379: the Keep a Keep's own ask is from, as the way to its page (the same link Tasks shows). */
function KeepAsker({ d }: { d: DecisionState }) {
  return (
    <button class="asker keep-ask" aria-label={t("keep.open", d.keep!.title)} onClick={() => openKeep(d.keep!.id)}>
      <span>{d.keep!.title}</span>
      <Chev />
    </button>
  );
}

/** #379: what the round a Keep's ask is about did, in one line (这一轮：… / 最近一轮：…). */
export function KeepRoundLine({ d }: { d: DecisionState }) {
  const line = d.keep?.round?.line?.trim();
  if (!line) return null;
  return (
    <div class="keep-round-line" dir="auto">
      {t(d.keep!.round!.done ? "keep.ask.round.done" : "keep.ask.round.stall", line)}
    </div>
  );
}

/** #379: the round has more than its line: its report, its evidence, or its task to open. */
export function keepRoundDetails(d: DecisionState): boolean {
  const r = d.keep?.round;
  if (!r) return false;
  const task = r.taskId ? A.S.tasks.get(r.taskId) : undefined;
  return !!r.report || (!!task && (!!r.evidence?.length || !!title(task)));
}

/** #379: behind Details: the round's report as written, its evidence, and its task as the way in. */
export function KeepRoundDetails({ d }: { d: DecisionState }) {
  const r = d.keep!.round!;
  const task = r.taskId ? A.S.tasks.get(r.taskId) : undefined;
  return (
    <div class="det">
      {r.report && (
        <div class="its" dir="auto">
          {r.report}
        </div>
      )}
      {task && !!r.evidence?.length && <ProofLine task={task} evs={r.evidence} />}
      {task && title(task) && <TaskLine task={task} />}
    </div>
  );
}

/** How long a task's question waits for the partner's own words before its own wording stands in. */
const RELAY_MS = 60_000;
function relayDueIn(d: DecisionState): number {
  // D587: a direct done's ask is never relayed: its own words show at once.
  // research/244 rule 5: a question of three or more points is the card's own, never relayed.
  if (!d.taskId || d.said || d.direct || pointCount(d.question) >= 3 || A.status === "offline" || !d.askedAt) return 0;
  const at = Date.parse(d.askedAt);
  return Number.isNaN(at) ? 0 : Math.max(0, at + RELAY_MS - Date.now());
}

/** The living message without its card (D104): a small divider when the person was away, what
 *  didn't work or came back as sentences, then the asks: the one whose default comes soonest
 *  with its buttons, the rest gathered in one line until it is answered or opened. */
function Living({ e, items: given, chipOwner }: { e: Entry; items: LivingItem[]; chipOwner: Map<string, number> }) {
  if (!A.livingAway.has(e.firstSeq)) A.livingAway.set(e.firstSeq, e.firstSeq <= A.S.headSeq && A.S.unread(e));
  const away = A.livingAway.get(e.firstSeq)!;
  const shown = A.details === "shown";
  // D587: what the partner is still putting into words is not drawn here (conversationWait).
  const items = given.filter((it) => !itemWait(it).kind);
  const asks = items
    .filter((it) => it.kind === "decision")
    .map((it) => ({ it, d: it.decisionId ? A.S.decisions.get(it.decisionId) : undefined }))
    .filter((x): x is { it: LivingItem; d: DecisionState } => !!x.d);
  const answered = asks.filter((x) => !openAsk(x.d));
  const waiting = asks.filter((x) => openAsk(x.d)).sort((a, b) => dueAt(a.d) - dueAt(b.d) || a.d.seq - b.d.seq);
  // D586: the conversation asks one thing at a time; the others wait behind D535's one line over
  // the composer, never a second count here (the bar's, the line's and this one disagreed).
  const head = shown ? waiting : waiting.slice(0, 1);
  const defaults = waiting.filter((x) => answersInRow(x.d)).length;
  const news = items.filter((it) => it.kind === "failed" || it.kind === "done");
  const lines = shown ? items.filter((it) => it.kind === "progress" || it.kind === "blocked") : [];
  // D967 (the morning story): coming back, what was answered for them as they said, then what waits;
  // said only to someone away (present, they saw each card answered as it happened).
  const told = away ? items.filter((it) => it.kind === "answered") : [];
  if (!asks.length && !news.length && !lines.length && !told.length) return null;
  return (
    <section class="living" key={`${e.firstSeq}:${e.revision}`} aria-label={t("living.title")}>
      {away && <div class="when"><Facts items={[t("living.away"), clockOf(e.ev.ts)]} /></div>}
      {told.length > 0 && <StandInStory items={told} waiting={given.filter((it) => it.kind === "decision" && openAsk(it.decisionId ? A.S.decisions.get(it.decisionId) : undefined))} seq={e.firstSeq} />}
      {news.map((it, i) => (
        <News key={`n${i}`} it={it} k={`l${e.firstSeq}:${it.taskId}`} owns={chipOwner.get(it.taskId) === e.firstSeq} seq={e.firstSeq} />
      ))}
      {lines.length > 0 && (
        <div class="det lines">
          {lines.map((it, i) => (
            <LivingLine key={i} it={it} />
          ))}
        </div>
      )}
      {answered.map(({ it, d }) => (
        // #364: its own row is not drawn, so the question here is the reply and quote target.
        <Ask key={d.decisionId} d={d} taskId={it.taskId} rk={replyKey(replyOfAsk(d))} seq={d.seq || undefined} />
      ))}
      {head.map(({ it, d }) => (
        <Ask key={d.decisionId} d={d} taskId={it.taskId} rk={replyKey(replyOfAsk(d))} seq={d.seq || undefined} />
      ))}
      {/* D586: what stays is 「n 个都按默认」, one act on all of them, under an ask that is shown
          (D587: an ask still being put into words is never in head, so one is). */}
      {defaults >= 2 && head.length > 0 && (
        <div class="qrow gather">
          <button class="tb" {...askMark(askMarkAll(defaultable()))} onClick={() => goOnAllDefaults()}>{t("decision.goall", defaultable().length)}</button>
        </div>
      )}
    </section>
  );
}

const clockOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function replyTasks(e: Entry, chipOwner: Map<string, number>): Task[] {
  const ids = e.ai ? aiTasks(e.ai).filter((id) => chipOwner.get(id) === e.firstSeq) : [];
  return ids.map((id) => A.S.tasks.get(id)).filter((x): x is Task => !!x);
}

/** A row ends on a bubble with nothing under it, so the next one of the same voice may stack on
 *  it (D129). */
function bare(e: Entry, chipOwner: Map<string, number>): boolean {
  if (e.user) return !A.cardsUnder(e).length;
  if (e.ai) return !e.ai.ui?.length && !e.ai.media?.length && !replyTasks(e, chipOwner).length && !A.notedFor(e).length && !setLinesFor(e).length && !A.recalledUnder(e.firstSeq);
  if (e.job) {
    const st = e.job.status;
    if (!e.job.ack || A.notedFor(e).length || setLinesFor(e).length || A.recalledUnder(e.firstSeq)) return false;
    if (!st) return true;
    const task = st.taskId ? A.S.tasks.get(st.taskId) : undefined;
    return !!task && !!title(task) && chipOwner.get(task.id) !== e.firstSeq;
  }
  return false;
}

/** Whether e's first bubble stacks on prev's last one: the same voice, prev bare, no time line. */
function stacks(prev: Entry | undefined, e: Entry, chipOwner: Map<string, number>): boolean {
  if (!prev || !!prev.user !== !!e.user || !bare(prev, chipOwner)) return false;
  if (e.user && !samePlace(prev.user, e.user)) return false; // D1209: written somewhere else: a run of its own
  return !!e.user || !!e.ai || !!e.job?.ack;
}

/** D256: a picture-only message's pebble stands left of its pictures: one picture's shape (as
 *  Pictures sizes it) for the CSS to place it by; a grid is --pics-w wide. */
function picsAspect(media: MediaRef[]): JSX.CSSProperties | undefined {
  const pics = media.filter(isImage);
  const one = pics.length === 1 ? pics[0] : undefined;
  return one?.w && one.h ? { "--pa": (one.h / one.w).toFixed(4) } as JSX.CSSProperties : undefined;
}

/** D236: the user's words, with the imprint of what they reply to pressed into the top of the bubble;
 *  #307: the parts they quoted under the words, as chips (a tap finds the message). */
export function UserWords({ text, reply, cls, rk, seq, peb, refs, quotes }: { text: string; reply?: Bodies["user_msg"]["reply"]; cls: string; rk?: string; seq?: number; peb?: string; refs?: Bodies["user_msg"]["refs"]; quotes?: Bodies["user_msg"]["quotes"] }) {
  // D256: under pictures (peb), the words carry the whole message's pebble, on its last line.
  const k = rk ?? peb;
  // D534: what the words refer to with @ or /, drawn as chips where their names stand.
  if (!reply && !quotes?.length) return <div class={`${cls}${hanClass(text)}`} dir="auto" data-reply={rk} data-seq={seq}><WordsWithRefs text={text} refs={refs} /><HoverReply k={k} /></div>;
  return (
    <div class={`${cls}${hanClass(text)}${reply ? " has-reply" : ""}${quotes?.length ? " has-quotes" : ""}`} data-reply={rk} data-seq={seq}>
      {reply && <SentImprint r={reply} />}
      {text && <span class="words" dir="auto"><WordsWithRefs text={text} refs={refs} /></span>}
      <SentQuotes quotes={quotes} />
      <HoverReply k={k} />
    </div>
  );
}

/** D236: a partner answer that comes after other messages shows which reply it answers. */
function answerOf(e: Entry, prevUser: number | undefined) {
  const to = e.ai?.replyTo ?? e.job?.ack?.replyTo;
  if (!to || to === prevUser) return undefined;
  const u = A.S.channel.find((x) => x.firstSeq === to)?.user;
  return u?.reply || (u && e.ai?.by) ? { seq: to, quote: plainWords(u.text) } : undefined;
}

/**
 * D303: a message with blocks: its words in bubbles, each block drawn where its plain text stood.
 * The first bubble keeps the reply's imprint and the pebble; the words after a block stack under it.
 */
function RichWords({ e, ans, rk }: { e: Entry; ans?: { seq: number; quote: string }; rk?: string }) {
  const parts = splitRich(e.ai!.text, e.ai!.ui);
  const after = A.S.channel.slice(A.S.channel.indexOf(e) + 1);
  const next = after.find((x) => x.user);
  const live = !next;
  let first = true;
  return (
    <>
      {parts.map((p) => {
        if ("block" in p) return <RichBlock b={p.block} at={{ seq: e.firstSeq, index: p.index, live, ...(next?.user ? { picked: next.user.text.trim() } : {}) }} />;
        const head = first;
        first = false;
        const words = <div class="md" dir="auto" ref={mermaidRef} dangerouslySetInnerHTML={{ __html: markdown(p.words, t("reply.copy")) }} />;
        return head && ans ? (
          <div class="bubble has-reply">
            <Imprint from="you" quote={ans.quote} seq={ans.seq} />
            {words}
            <HoverReply k={rk} />
          </div>
        ) : (
          <div class={`bubble${head ? "" : " join"}`}>
            {words}
            {head && <HoverReply k={rk} />}
          </div>
        );
      })}
    </>
  );
}

/**
 * D623: the day after the first run. The partner's own words say the recap; code's true
 * facts sit under them, each a link to the thing the person set up yesterday.
 */
/** D967: the reveal's offers: each kind that earned one, its offer while it stands, else where it is now. */
function StandInRevealBlock({ r }: { r: NonNullable<Bodies["ai_msg"]["standinReveal"]> }) {
  const offered = r.kinds.filter((k) => k.offer);
  if (!offered.length) return null;
  const now = new Map((A.standInKinds ?? []).map((k) => [k.kind, k]));
  return (
    <div class="standin-reveal">
      {offered.map((k) => {
        const v = now.get(k.kind);
        return (
          <div key={k.kind} class="standin-reveal-row">
            <span class="standin-reveal-kind">{k.kind}</span>
            {v?.offer ? <Btn kind="secondary" size="sm" two label={t(v.rung === 0 ? "standin.kinds.offer.0" : "standin.kinds.offer")} about={k.kind} onClick={() => A.standInMove(k.kind, "up")} /> : v && <small class="standin-reveal-now">{t(`standin.rung.${v.rung}`)}</small>}
          </div>
        );
      })}
    </div>
  );
}

function DayAfterBlock({ d }: { d: NonNullable<Bodies["ai_msg"]["dayAfter"]> }) {
  const opens = (it: NonNullable<Bodies["ai_msg"]["dayAfter"]>["items"][number]) => {
    if (it.kind === "task") return () => A.openTaskPage(it.id);
    if (it.kind === "keep") return () => (A.openKeep ? A.openKeep(it.id) : (location.hash = `#keep=${encodeURIComponent(it.id)}`));
    if (it.kind === "account") return () => A.openSettings("accounts");
    if (it.kind === "chat") return () => A.openSettings("chats");
    return () => openApp(it.id);
  };
  return (
    <div class="day-after">
      {d.items.map((it) => (
        <TextLink key={`${it.kind}:${it.id}`} class="day-after-row" label={t(`day.after.${it.kind}`, it.title)} onClick={opens(it)} />
      ))}
    </div>
  );
}

function EntryView(p: { e: Entry; chipOwner: Map<string, number>; livingItems: (e: Entry) => LivingItem[]; join?: boolean; prevUser?: number }) {
  // D426: the several things a message asked for stand under its words, line by line.
  const a = p.e.user ? p.e.asks : undefined;
  // D653: the work that message started stands under it as one living card per subject.
  const cards = A.cardsUnder(p.e);
  const asks = a && a.lines.length >= 2;
  const straight = !!a && straightShows(a);
  // D869 phase 2: a ChatGPT export it carried: reading now, or nothing to bring.
  const mi = p.e.user ? A.S.moveInsByMsg.get(p.e.firstSeq) : undefined;
  const miLine = mi && (mi.state === "reading" || ((mi.state === "empty" || mi.state === "failed") && !!mi.line));
  // The person's words went to another partner: who has them now, under them.
  const po = p.e.user ? A.S.passedOn.get(p.e.firstSeq) : undefined;
  if (asks || straight || cards.length || miLine || po)
    return (
      <>
        <EntryBody {...p} />
        {po && <PassedTo to={po.to} />}
        {miLine && <MoveInLine b={mi!} />}
        {asks && <AskLines a={a!} />}
        {straight && <StraightLine a={a!} />}
        {!!cards.length && <SubjectCards cards={cards} msgSeq={p.e.firstSeq} />}
      </>
    );
  return <EntryBody {...p} />;
}

function EntryBody({ e, chipOwner, livingItems, join, prevUser }: { e: Entry; chipOwner: Map<string, number>; livingItems: (e: Entry) => LivingItem[]; join?: boolean; prevUser?: number }) {
  const rk = replyKey(replyOf(e));
  if (e.user) {
    // D405: an app's ask, or words typed in an app's sheet: a small line names the app (a tap opens it).
    if (e.user.app) {
      const a = e.user.app;
      // An app's own ask is not the person's words: a neutral bubble on the left, under the app's name.
      if (a.ask)
        return (
          <div class="app-asked" data-seq={e.firstSeq}>
            <button type="button" class="user-app-from" onClick={() => openApp(a.id)}>
              <AppRefGlyph id={a.id} />
              <span>{t("app.asks", appNameNow(a))}</span>
            </button>
            <div class="app-asked-bubble" dir="auto">
              {e.user.text}
            </div>
          </div>
        );
      return (
        <div class={`user-m user-app${join ? " join" : ""}`} data-reply={rk} data-seq={e.firstSeq}>
          <button type="button" class="user-app-from" onClick={() => openApp(a.id)}>
            <AppRefGlyph id={a.id} />
            <span>{t("app.about", appNameNow(a))}</span>
          </button>
          <UserWords text={e.user.text} reply={e.user.reply} refs={e.user.refs} quotes={e.user.quotes} cls="user" peb={rk} />
        </div>
      );
    }
    // D486: the person's words for this partner, said to another and passed on by it: a small line names who.
    if (e.user.passed)
      return (
        <div class={`user-m user-app${join ? " join" : ""}`} data-reply={rk} data-seq={e.firstSeq}>
          <PassedFrom from={e.user.passed.from} via={e.user.passed.via} link={e.user.passed.link} />
          <UserWords text={e.user.text} reply={e.user.reply} refs={e.user.refs} quotes={e.user.quotes} cls="user" peb={rk} />
        </div>
      );
    // D206: the pictures stand above the words, on their own, as in a messaging app.
    if (!e.user.media?.length) return <UserWords text={e.user.text} reply={e.user.reply} refs={e.user.refs} quotes={e.user.quotes} cls={`user${join ? " join" : ""}`} rk={rk} seq={e.firstSeq} />;
    return (
      <div class={`user-m${join ? " join" : ""}`} data-reply={rk} data-seq={e.firstSeq} style={picsAspect(e.user.media)}>
        <MediaBlock media={e.user.media} side="user" ctx={{ kind: "conv" }} />
        {e.user.text || e.user.reply || e.user.quotes?.length ? <UserWords text={e.user.text} reply={e.user.reply} refs={e.user.refs} quotes={e.user.quotes} cls="user" peb={rk} /> : <HoverReply k={rk} copy={false} />}
      </div>
    );
  }
  if (e.ai) {
    const ai = shownAi(e.ai); // D825: the home's own words in this interface's language
    const ans = answerOf(e, prevUser);
    const from = A.peerOrigin.get(e.ev.seq);
    return (
      <div class={`partner${join ? " join" : ""}${e.ai.cal ? " has-cal" : ""}${e.ai.ui?.length ? " has-rich" : ""}${ai.first ? " first" : ""}`} data-reply={rk} data-seq={e.firstSeq}>
        {/* D470: where the partner's words came from, one quiet line (its coin, the agent), opening the thread. */}
        {from && (
          <button type="button" class="peer-origin" onClick={() => A.openSettings("peers")}>
            <Coin harness={peerHarness(peerName(from))} size={18} />
            <span>{capFirst(t("peer.origin", peerName(from)))}</span>
          </button>
        )}
        {/* D298: the clay partner over its first words, while nothing else was said. */}
        {ai.first && !ai.first.look && firstOpening() && (
          <span class="first-face">
            <Avatar size={128} state="idle" who={A.speakerFor().name} wear={A.shownWear()} />
          </span>
        )}
        {/* D256: the pebble rests beside the bubble itself, on its bottom line (a day card or
            pictures under the words never move it). */}
        {e.ai.ui?.length ? (
          <RichWords e={e} ans={ans} rk={rk} />
        ) : (ai.text || (!e.ai.cal && !e.ai.app && !e.ai.shelf && !e.ai.media?.length && !e.ai.picks)) && (ans ? (
          <div class="bubble has-reply">
            <Imprint from="you" quote={ans.quote} seq={ans.seq} />
            <div class="md" dir="auto" ref={mermaidRef} dangerouslySetInnerHTML={{ __html: markdown(ai.text, t("reply.copy")) }} />
            <HoverReply k={rk} />
          </div>
        ) : (
          <div class={`bubble${hanClass(ai.text)}`}>
            <div class="md" dir="auto" ref={mermaidRef} dangerouslySetInnerHTML={{ __html: markdown(ai.first ? helloText(ai.text, ai.first) : ai.text, t("reply.copy")) }} />
            <HoverReply k={rk} />
          </div>
        ))}
        {/* D1224 (#980): why the AI couldn't answer, in the provider's own words. */}
        {e.ai.trouble && <TroubleWhy t={e.ai.trouble} />}
        {/* D830: the places a task picked for the person's own visit, under the words about them. */}
        {e.ai.picks && <PicksBlock v={e.ai.picks} />}
        {/* D623: the day after the first run: what was set up yesterday, each a link. */}
        {e.ai.dayAfter && <DayAfterBlock d={e.ai.dayAfter} />}
        {/* D967 (the shadow reveal): an offer per kind that earned one, under the words. */}
        {e.ai.standinReveal && <StandInRevealBlock r={e.ai.standinReveal} />}
        {/* D222: the day card under the partner's words (or alone in its column). */}
        {e.ai.cal && <DayCard g={e.ai.cal} />}
        {/* D206: what a task showed, under the partner's words about it. */}
        {e.ai.media?.length ? <MediaBlock media={e.ai.media} side="partner" ctx={{ kind: "conv" }} /> : null}
        {/* D405: the app this message made or changed, under its words. */}
        {e.ai.app && <AppCardView c={e.ai.app} />}
        {/* D511: the Keep this turn made: its receipt card under the words. */}
        {e.ai.keep && <KeepReceipt card={e.ai.keep} />}
        {e.ai.shelf && <ShelfCard />}
        {ai.first && <FirstAfter fw={ai.first} />}
        <RecallLine seq={e.firstSeq} />
        <MemTalkOffer seq={e.firstSeq} />
        <MemoryListLine seq={e.firstSeq} />
        <ReadingLine seq={e.firstSeq} />
        <SetLines e={e} />
        <Quiet k={`m${e.firstSeq}`} tasks={replyTasks(e, chipOwner)} noted={A.notedFor(e)} />
      </div>
    );
  }
  if (e.job) return <JobRow e={e} chipOwner={chipOwner} noted={A.notedFor(e)} join={join} rk={rk} ans={answerOf(e, prevUser)} />;
  if (e.living) return <Living e={e} items={livingItems(e)} chipOwner={chipOwner} />;
  if (e.finds) return <FindsNote n={e.finds} join={join} seq={e.ev.seq} seqs={`${e.firstSeq} ${e.ev.seq}`} />;
  // D385: a set of to-dos the partner found, tickable, opening the hand-over sheet.
  if (e.set) return <SetCard s={e.set} seq={e.firstSeq} />;
  if (e.decision) {
    const d = A.S.decisions.get(e.decision.decisionId);
    if (!d) return null;
    if (foldedRetry(d)) return null;
    // D385: plan first's card: the plan itself, its parts and its three answers.
    if (d.src?.kind === "plan") return <PlanCard d={d} seq={e.firstSeq} />;
    return <Ask d={d} rk={rk} seq={e.firstSeq} />;
  }
  if (e.peer) {
    // research/244 §5.2: traffic between Ducter's own partner, tasks and helpers is not conversation.
    if (!peerInConversation(e.peer)) return null;
    // A question it asked shows once, as its card (which already says who asks).
    const asked = e.peer.direction === "in" && [...A.S.decisions.values()].some((d) => d.asker?.messageId === e.peer!.messageId);
    // D321: the very first message from another agent explains itself once, under its line (or before its card).
    // D418: the partner marks that one (`first`); a window of the Log can't tell which is first.
    const first = e.peer.direction === "in" && !!e.peer.first;
    return (
      <>
        {/* D470: a request the partner's own next words say keeps no line of its own (its origin stands over them). */}
        {!asked && !A.peerSpoken.has(e.ev.seq) && !(e.peer.state === "ping" && A.S.pings.get(e.ev.seq)?.told) && <PeerLine b={e.peer} ts={e.ev.ts} seq={e.ev.seq} />}
        {first && <FirstPeerNote b={e.peer} />}
      </>
    );
  }
  if (e.words) return <WordsLine c={e.words} />;
  return null;
}

/**
 * D832 (research/271 §4.1): a send the person's own words allowed: one quiet line in D403's
 * words, 「%s 秒后发出」 with 撤回 / Undo inside the window, then 已发给 … or 撤回了. A failed one
 * says nothing here: it wakes the partner, which says so.
 */
function WordsLine({ c }: { c: Bodies["connection_call"] }) {
  const now = A.S.wordsSends.get(c.callId);
  const [, tick] = useState(0);
  const until = now ? Date.parse(now.at) + SEND_UNDO_MS : 0;
  const sending = now?.state === "sending" && until > Date.now();
  useEffect(() => {
    if (!sending) return;
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, [sending]);
  const to = (c.words?.recipients ?? []).map(wordsRecipient).join(", ");
  if (now?.state === "failed") return null;
  const undone = now?.state === "denied";
  return (
    <div class="peerline" role="status" aria-live="polite">
      <span>{undone ? t("did.undone") : sending ? t("draft.sending", Math.max(0, Math.ceil((until - Date.now()) / 1000))) : t("draft.sent", to)}</span>
      {sending && <Btn kind="text" size="sm" label={t("draft.undo")} about={to} onClick={() => A.send({ t: "words_undo", callId: c.callId })} />}
    </div>
  );
}

/** D321: the first time another agent reaches the partner: who, how, and where the answers go. Shown once, by place. */
function FirstPeerNote({ b }: { b: Bodies["bridge_msg"] }) {
  const who = peerName(b);
  // D418: one of the person's own agents reads as theirs, connected, not a stranger that found Ducter.
  return (
    <div class="peer-first" role="note">
      <Coin harness={peerHarness(who)} size={28} />
      <p>{capFirst(t(b.mine ? "peer.first.own" : "peer.first.note", who, A.settings?.name ?? "Ducter"))}</p>
    </div>
  );
}

/** One quiet line about the user's other agents (D170, J-Q5): who, and what, never Bridge words. */
export function peerLineText(b: Bodies["bridge_msg"], ts: string, setAside?: number, ping?: PingGroup): string {
  // D273: an agent is named by what it is ("Claude Code"); D418: one of the person's own agents named
  // by its own words reads as theirs (你的 Codex（Mem 协作）); Mem may not say who sent it (nmem stores
  // "another agent"): then the tool it runs in, else 你自己的一个 agent when it is theirs, else 一个没留名字的 agent.
  const who = peerName(b);
  if (b.direction === "in" && b.state === "ping" && ping) return capFirst(pingText(who, ping, Date.parse(ts)));
  if (b.direction === "in" && b.state === "set_aside") return capFirst(t("peer.set_aside", who, String(setAside ?? 1)));
  if (b.direction === "in") {
    const gist = b.text.replace(/\s+/g, " ").trim();
    return capFirst(t("peer.in.other", who, gist.length > 40 ? gist.slice(0, 39) + "…" : gist));
  }
  void ts;
  return t(b.decisionId ? "peer.sent" : "peer.replied", who);
}

/** What an agent Ducter didn't start is called (D273): its own name, else the tool it runs in
 *  (Claude Code 里的 agent / an agent in Claude Code), else 一个没留名字的 agent / an unnamed agent. */
export function peerName(b: { agent?: string; from?: string; to?: string; host?: string; direction?: "in" | "out"; mine?: boolean; selfNamed?: boolean; role?: string; text?: string }): string {
  // D418: an own agent by its own words; a message logged before D418 is read the same way here.
  const self = b.mine && b.selfNamed && b.agent ? { agent: b.agent, ...(b.role ? { role: b.role } : {}) } : b.mine && !b.agent && !b.host && b.direction === "in" && b.text ? ownAgentSelf(b.text) : undefined;
  if (self) return self.role ? t("peer.yours.role", self.agent, self.role) : t("peer.yours", self.agent);
  const w = peerCalled(b, b.direction ?? (b.from ? "in" : "out"));
  return w.name ?? (w.host ? t("peer.in.host", w.host) : b.mine ? t("peer.own.someone") : t("peer.someone"));
}

/** D418: the folded line for an own agent's contact tests: how many, the earliest's age when late, and whether answered. */
export function pingText(who: string, g: PingGroup, at: number, now = Date.now()): string {
  const done = g.sent.size + g.failed.size;
  const status = g.failed.size ? (g.failed.size === g.n ? t("peer.ping.failed") : t("peer.ping.failed.some", g.failed.size)) : done < g.n ? t("peer.ping.answering") : t(g.n > 1 ? "peer.ping.answered.many" : "peer.ping.answered.one");
  const late = g.earliest !== undefined && at - g.earliest >= 60 * 60_000 ? ago(A.L, new Date(g.earliest).toISOString(), now) : "";
  if (g.n > 1) return late ? t("peer.ping.many.late", who, g.n, late, status) : t("peer.ping.many", who, g.n, status);
  return late ? t("peer.ping.one.late", who, late, status) : t("peer.ping.one", who, status);
}

/** "an unnamed agent asks you" starts a line as "An unnamed agent …" (D418: "your …", "one of your own …" too); an agent's own name stays as it is. */
const capFirst = (s: string) => (/^(an unnamed agent|an agent in |your |one of your own )/.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s).replace(/） /g, "）");

/** Who asks on a card (D273): "Claude Code（~/dev/ducter）问你" / "Claude Code (~/dev/ducter) asks you". */
export function askerText(a: { agent: string; where?: string }): string {
  const who = a.agent === "another agent" ? peerName({}) : a.agent;
  return capFirst(a.where ? t("peer.asks.where", who, a.where) : t("peer.asks", who));
}

function PeerLine({ b, ts, seq }: { b: Bodies["bridge_msg"]; ts: string; seq?: number }) {
  const n = b.state === "set_aside" ? A.S.setAside.get(`${b.from}|${ts.slice(0, 10)}`)?.n : undefined;
  const ping = b.state === "ping" && seq !== undefined ? A.S.pings.get(seq) : undefined;
  // D444: what it handed over from Nowledge Mem, each its own element, by Mem's title.
  const refs = b.direction === "in" && !b.state ? (b.refs ?? []) : [];
  // D619: what Mem said about the person's readers, quiet after the line; nothing when it has no receipt.
  const receipt = b.direction === "out" && b.state === "sent" ? receiptWords(A.S.receiptOf(b), A.L) : "";
  return (
    <div class={ping || refs.length ? "peerline wrap" : "peerline"} role="status">
      <span>{peerLineText(refs.length ? { ...b, text: withRefTitles(b.text, refs) } : b, ts, n, ping)}</span>
      {receipt && <span class="peer-sep" aria-hidden="true" />}
      {receipt && <span class="peer-receipt">{receipt}</span>}
      {refs.filter((r) => !(r.uri && r.title && b.text.includes(r.uri))).map((r, i) => (
        <span key={i} class="peer-ref">
          {refWords(r)}
        </span>
      ))}
    </div>
  );
}

/** D444: a `nowledgemem://` address in the words reads as the thing's title (never the raw address). */
export function withRefTitles(text: string, refs: NonNullable<Bodies["bridge_msg"]["refs"]>): string {
  return text.replace(/nowledgemem:\/\/[^\s<>"'`)\]}，。；、]+/g, (u) => {
    const r = refs.find((x) => x.uri && u.replace(/[.,;:!?]+$/, "") === x.uri);
    return r?.title ? t("peers.ref.inline", r.title) : "";
  }).replace(/\s{2,}/g, " ");
}

/** D444: one thing a message handed over, by Mem's title (a shared plan says so), else by its kind. */
export function refWords(r: NonNullable<Bodies["bridge_msg"]["refs"]>[number]): string {
  if (!r.title) return t(`peers.ref.none.${r.kind}`);
  return r.kind === "plan" ? t("peers.ref.plan", r.title) : t("peers.ref", r.title);
}

/** While the user waits on a reply (D104): the clay partner where its words will appear, and
 *  one plain line of what it is doing, updated in place, gone when the reply lands. A step past
 *  15 s adds a reassuring line; past 45 s, that it will say when it's ready. */
function Presence({ kind }: { kind?: "result" | "relay" }) {
  useTick(1000);
  const a = A.S.activity;
  const lastUser = [...A.S.channel].reverse().find((e) => e.user);
  const since = a?.at ?? A.thinkingSince ?? (lastUser ? Date.parse(lastUser.ev.ts) : Date.now());
  const ms = Date.now() - since;
  // D425: the step acted out by the clay partner, its words in the person's terms.
  const step = kind ?? a?.step ?? "thinking";
  const w = kind ? { key: `activity.${kind}` } : aliveWords(a ?? { step: "thinking" });
  // A result being put into words has its own line and no "taking longer" (it ends in 2 minutes).
  const sub = kind ? "" : aliveSub(ms);
  const motion = aliveMotion(step, ms, stillMotion());
  return (
    <AliveLine
      class="presence"
      motion={motion}
      // D1274: what it just said it will do, in its own words, until its message is here.
      words={(!kind && a?.saying) || (w.arg !== undefined ? t(w.key, w.arg) : t(w.key))}
      sub={sub ? t(sub) : undefined}
      figure={<Avatar size={32} state={aliveFace(step)} still={motion === "still"} who={A.speakerFor().name} wear={A.shownWear()} />}
    />
  );
}

// ---------- header, composer ----------

/** D262: the way to the other places, at the end of every bar: 更新 while something waits to be
 *  updated, then the places (devices, On hand, Settings; on a phone's task and On hand without On
 *  hand). D270: always the drawn marks, at every width; here: the place shown, the knob. */
export function Places({ here, onHand = true }: { here?: "devices" | "onhand" | "apps" | "settings"; onHand?: boolean }) {
  const ua = A.updateAll;
  const running = !!ua?.plan && !ua.plan.finishedAt && !ua.plan.supersededBy;
  const n = ua?.offer.length ?? 0;
  // D548, D635: a narrow phone, a phone-class width, or a touch screen gets one button for
  // the places (the marks stay on a pointer's wide bar).
  const narrow = useRoomy(NARROW);
  const small = useRoomy("(max-width: 999px)");
  const touch = useRoomy("(any-pointer: coarse)");
  if (narrow || small || touch) {
    const update = n > 0 || running ? [{ key: "update", label: running ? t("nav.updating") : n > 1 ? t("nav.update.n", n) : t("nav.update"), glyph: <UpdatePebble />, on: false, go: () => A.openSettings("devices") }] : [];
    return (
      <PlacesMenu
        dot={update.length > 0}
        segs={[
          ...update,
          ...(onHand || here === "onhand" ? [{ key: "onhand", label: t("nav.onhand"), glyph: <OnHandMark />, on: here === "onhand" && !K.open, go: () => A.goTasks() }] : []),
          // D1154: with no sidebar to hold it, Auto is a place here too, never only at the foot of All tasks.
          { key: "auto", label: t("keep.section"), glyph: <AutoPlaceMark />, on: here === "onhand" && !!K.open, go: () => A.openPast?.("", "ongoing") },
          { key: "apps", label: t("apps.place"), glyph: <AppsMark />, on: here === "apps", go: () => openShelf() },
          { key: "devices", label: t("nav.devices"), glyph: <DevicesMark />, on: here === "devices", go: () => A.openSettings("devices") },
          { key: "settings", label: t("nav.settings"), glyph: <Gear />, on: here === "settings", go: () => A.openSettings() },
        ]}
      />
    );
  }
  return (
    <>
      {(n > 0 || running) && (
        <NavBtn
          label={running ? t("nav.updating") : n > 1 ? t("nav.update.n", n) : t("nav.update")}
          about={running ? undefined : t("nav.update.about")}
          cls="update"
          quiet={running}
          short={!running && n > 1 ? String(n) : undefined}
          glyph={<UpdatePebble />}
          onClick={() => A.openSettings("devices")}
        />
      )}
      <PlaceSeg
        segs={[
          { key: "devices", label: t("nav.devices"), about: t("nav.devices.label"), glyph: <DevicesMark />, on: here === "devices", go: () => A.openSettings("devices") },
          ...(onHand ? [{ key: "onhand", label: t("nav.onhand"), about: t("nav.onhand"), glyph: <OnHandMark />, on: here === "onhand", go: () => A.goTasks() }] : []),
          // D410: 你的小应用 / Your apps, one tap from every bar.
          { key: "apps", label: t("apps.place"), about: t("apps.place.about"), glyph: <AppsMark />, on: here === "apps", go: () => openShelf() },
          { key: "settings", label: t("nav.settings"), about: t("nav.settings"), glyph: <Gear />, on: here === "settings", go: () => A.openSettings() },
        ]}
      />
    </>
  );
}

export function Top({ back, plus, level, extra, own, up }: { back?: string; plus?: boolean; level?: string; extra?: preact.ComponentChildren; /** D484: a phone's opened task: its own actions only, the places one Back away. */ own?: boolean; /** D535: a drill-in inside the place (a Keep's page): the bar's back goes up to the place's overview. */ up?: { label: string; go: () => void } }) {
  // D176: side by side, the conversation's own header carries the face and the places, and On hand
  // is already in view: its pane's header names it instead of going back to a conversation that is
  // there. D262: every bar is one anatomy: where you are, then the place's own actions, then the
  // way to the other places (one per screen: the conversation's, when the panes stand side by side).
  const wide = useWide();
  // D541: the others' faces in the bar on a phone, and on a fold (no list stands beside there).
  const phoneBar = usePhone();
  const fold = useSplit();
  // D548: on a phone or a fold the bar is one line: the partner's own face (leading the stack,
  // where the bar has no separate one), the name over its one count, the places.
  const narrow = useRoomy(NARROW);
  const stackShown = (phoneBar || !!fold) && A.manyPartners();
  // D568: the bar speaks for the shown partner; its own figure and clay, never the product's.
  const sp = A.speakerFor();
  // D290: back at the conversation, the partner glances round at where you were (app.css .look).
  const face = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = face.current;
    if (!el || lastMove.kind !== "back" || Date.now() - lastMove.at > 1200) return;
    el.classList.add("look");
    const off = () => el.classList.remove("look");
    el.addEventListener("animationend", off, { once: true });
    const timer = setTimeout(off, 1200);
    return () => clearTimeout(timer);
  }, [!!(back || level)]);
  // D1122: an opened task goes back where it was opened from, the one rule the swipe and Esc follow.
  const tasks = wide || overLand(A.route) || upFrom(A.route)?.name === "onhand";
  if (back || level)
    return (
      <header class="top">
        {wide && level && !up ? (
          <h1 class="level">{level}</h1>
        ) : (
          // Side by side, an opened task goes back to On hand: the conversation never left.
          // D262: the crumb is the place it goes back to, in one word, as on the Mac (‹ 对话).
          // D535: inside On hand (a Keep's page) it goes up one level, beside the conversation and
          // on a phone alike, as an opened task's does: ‹ 任务.
          // Go straight to the named place instead of history.back(): Android's backOne() pushes
          // routes onto history, so history.back() could bounce from Tasks back into a task.
          <button class="back" aria-label={up ? up.label : tasks ? t("onhand.all") : back} onClick={() => (up ? up.go() : overLand(A.route) ? A.landBack() : A.go({ name: tasks ? "onhand" : "conv" }))}>
            <Back />
            {up ? up.label : tasks ? t("onhand.all") : t("nav.conversation")}
          </button>
        )}
        <span style={{ flex: 1 }} />
        {/* 新建 / New task (D128): the place's own action, the bar's clay button, never a floating one. */}
        {plus && <NavBtn label={t("newtask.button")} about={`${t("newtask.button")} (${keyHint("⌘N")})`} glyph={<PlusMark />} onClick={() => A.command("new")} />}
        {extra}
        {/* D184: wide, the level can take the whole screen; the same button brings it back. */}
        {wide && <FillButton level={level ? "onhand" : "task"} />}
        {/* D270: spacing alone parts this place's actions from the places. */}
        {!wide && !own && <Places onHand={false} />}
      </header>
    );
  return (
    <header class="top">
      {/* D270: two ways in. The face and the name open the partner's page (Settings is the visible
          way, D262); the counts under the name open On hand, narrowed to what they name when they
          name one thing. Each tints on its own under the pointer. */}
      {/* D513: on a phone with more than one partner, ‹ goes up to the list of them, with what waits elsewhere. */}
      {/* D545: beside the list (not a phone, not a fold), its toggle: narrower, hidden, back. */}
      {!phoneBar && !fold && <RailToggle />}
      {((!wide && phoneBar) || fold) && <PartnersBack withShown={stackShown} />}
      <div class="who">
        {/* D497, D568: the bar shows the partner you are talking with, in its own figure and clay.
            D548: on a phone or a fold with others beside, the stack itself leads with its own 44 face
            (the others tucked behind it), so the bar has no second face; with one partner it is 24. */}
        {!stackShown && (
          <button class="who-face" ref={face} tabIndex={-1} aria-hidden="true" data-look={sp.wear.look} title={t("nav.partner.about", sp.name)} onClick={() => A.openSettings("partner")}>
            <Avatar size={narrow && !A.manyPartners() ? 24 : 44} who={sp.name} wear={sp.wear} />
          </button>
        )}
        <span class="who-words">
          <button class="name" onClick={() => A.openSettings("partner")} aria-label={t("nav.partner.about", A.S.personaName)} title={t("nav.partner.about", A.S.personaName)}>
            {A.S.personaName}
          </button>
          <Counts />
        </span>
      </div>
      {/* D838 (#437): the phone's header has the magnifier; wide, ⌘F is the way. */}
      {phoneBar && <NavBtn label={t("convfind.open")} about={t("convfind.open")} glyph={<FindMark />} onClick={() => A.openConvFind()} icon />}
      <Places onHand={!wide} />
    </header>
  );
}

/** The conversation bar's counts line (D270): a quiet link to On hand while it says counts. */
function Counts() {
  const s = A.summaryParts();
  if (!s.link)
    return (
      <div class="sum" role="status">
        {s.words || " "}
      </div>
    );
  // D535: 「n 个待你处理」 is a door of its own (the next item that waits); the rest opens On hand.
  const rest = (s.parts ?? []).filter((p) => p !== s.needs);
  const toOnHand = () => ((OnHandState.filter = s.needs ? 0 : s.filter), (OnHandState.focus = ""), A.go({ name: "onhand" }));
  if (s.needs)
    return (
      <span class="sum-row" role="status">
        <CountDoor words={s.needs} about={t("door.line.about")} onClick={() => A.openDoor?.(barDoorPartner())} />
        {rest.length > 0 && (
          <button class="sum" title={t("nav.onhand")} aria-label={spoken(A.L, ...rest)} onClick={toOnHand}>
            <Facts items={rest} />
          </button>
        )}
      </span>
    );
  return (
    <button class={s.parts?.length ? "sum" : "sum none"} role="status" title={t("nav.onhand")} aria-label={s.words} onClick={toOnHand}>
      {s.parts?.length ? <Facts items={s.parts} /> : <span class="sum-words">{s.words}</span>}
    </button>
  );
}

/**
 * D532: the link lost for a while, said plainly above the composer (the Mac's linkLostNotice): what
 * is wrong, where to look, when it tries next, Retry now; for a home elsewhere a quiet 用连接码连接… too.
 * The token and everything on screen stay; only the home's own word ends the pairing.
 */
export function LinkLost() {
  const lost = A.link() === "lost";
  const [, tick] = useState(0);
  useEffect(() => {
    if (!lost) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [lost]);
  if (!lost) return null;
  const home = A.linkHome();
  const far = A.linkElsewhere();
  const left = Math.ceil(((A.conn?.nextAt ?? 0) - Date.now()) / 1000);
  return (
    <Notice
      class="link-lost"
      glyph="pebble"
      title={far ? t("conn.lost.title", home) : t("conn.lost.title.local")}
      body={far ? t("conn.lost.body", home) : t("conn.lost.body.local")}
      sub={left > 0 ? t("conn.retry.in", left) : t("conn.retrying")}
      actions={
        <>
          {far && A.onLinkAgain && <Btn kind="text" size="sm" label={t("conn.lost.again")} onClick={() => A.onLinkAgain?.()} />}
          <Btn kind="secondary" size="sm" label={t("conn.retry")} onClick={() => A.linkRetry()} />
        </>
      }
    />
  );
}

function Held() {
  if (!A.held) return null;
  return (
    <div class="held" role="alert">
      <span>{t("secret.held")}</span>
      <Btn kind="text" size="sm" label={t("secret.send")} onClick={() => A.sendHeld()} />
      <Btn kind="secondary" size="sm" label={t("secret.cancel")} onClick={() => ((A.held = undefined), A.changed())} />
    </div>
  );
}

export function Composer({ taskId }: { taskId?: string }) {
  // D685 (D677 (2)): in a column only the focused one is the composer ⌘L reaches.
  const focused = !taskId || (A.route.name === "task" && A.route.id === taskId);
  const where = taskId ?? "";
  const pics = A.picks.get(where) ?? [];
  const wrap = useRef<HTMLDivElement>(null);
  const over = useDropPaste(wrap, where);
  const value = taskId ? (A.taskDrafts.get(taskId) ?? "") : A.draft;
  // #528: a keystroke redraws this composer, never the whole app (a long conversation made every
  // key lag on a phone, and each redraw of the conversation could move its bubbles). Outside the
  // composer only the hello reads the draft (it leans while there are words), so the draft's
  // emptiness flipping redraws the hello alone; a send redraws the app by itself.
  const [, redraw] = useState(0);
  const set = (v: string) => {
    const was = taskId ? (A.taskDrafts.get(taskId) ?? "") : A.draft;
    if (taskId) A.taskDrafts.set(taskId, v);
    else (A.draft = v), voice().typed();
    if (!taskId && draftRedrawsApp(was, v)) for (const f of helloWatch) f();
    redraw((n) => n + 1);
  };
  const submit = (queue = false) => {
    // What is typed now, not this render's copy (Enter can come before the next render).
    const now = taskId ? (A.taskDrafts.get(taskId) ?? "") : A.draft;
    // Hold-to-talk made these words: the partner reads them as heard, a name maybe misheard.
    const ok = taskId ? A.sendToTask(taskId, now, false, queue) : A.sendMessage(now, false, false, voice().voiceDraft);
    if (ok) {
      // D305: words that came by voice went: their reply may be read aloud.
      if (!taskId) voice().sentDraft();
      set("");
    }
  };
  const label = taskId ? t("composer.task") : t("composer.label", A.S.personaName);
  // D268, D325, D530: while the task works, Return steers it (it reads it at its next step); ⌥↩, or
  // the send's own menu (right-click, a long press on a phone), holds it for after this turn; an
  // agent that can't steer holds it either way and says so. Stop (its pause) sits beside Send, one
  // family of clay buttons. Held words are chips over the composer.
  const task = taskId ? A.S.tasks.get(taskId) : undefined;
  const busy = !!task && attention(task) === "working" && !ownRun(task);
  const waits = !!task && waitStands(task); // D1229: what it waits for would start it again: Stop holds that too
  const gone = !!task && attention(task) === "dropped";
  const lent = !!task && !gone && terminalShown(task); // D1161: the person has it in their terminal
  // D706 (#294, Phase 2): the pins pointed at in the task's preview are chips in its composer and
  // ride with the send (the notes carry the ask; a send with only pins is allowed, as D704's).
  const points = taskId ? (A.previewPoints.get(taskId) ?? []) : [];
  // #307: quotes alone may be sent ("say more about these"), as pins alone are.
  const canSend = !!value.trim() || !!pics.length || !!points.length || !!(taskId && A.lineQuotes.get(taskId)?.length);
  const quoted = !taskId && !!A.quotes.length;
  const agent = task ? harnessOf(task) : "";
  // issue #343: a plugin agent's session never steers in phase 1 (its canSteer is false), known
  // by the ACP facts its session recorded on the card.
  const steers = !task?.card?.acp && (!isHarnessId(agent) || HARNESSES[agent].steer);
  const agentShown = task?.card?.harnessName ?? harnessName(agent);
  // D542: an agent that can't steer says so in the words' place on every screen (no row under the box for it).
  // D547: longest first; the box shows the longest that fits its width, never a cut one.
  const name = A.S.personaName;
  // Work with a list: on one thing's page, the one making it answers.
  const about = taskId ? A.about.get(taskId) : undefined;
  const place: string[] = about ? [t("piece.place", about.name), t("piece.place.short")] : !taskId ? (A.replying ? [`${replyLabel(A.replying.from)}…`] : [t("composer.placeholder", name), t("composer.placeholder.short", name), t("composer.placeholder.bare")]) : !busy ? (agent ? [t("composer.task.agent", agentShown), t("composer.task")] : [t("composer.task")]) : !steers ? [t("composer.nosteer.place", agentShown), t("composer.nosteer.place.short")] : coarse() ? [t("composer.task")] : [t("composer.steer.place"), t("composer.steer.place.short")];
  return (
    <div class="composer-wrap" ref={wrap}>
      <LinkLost />
      {(A.held?.taskId ?? "") === (taskId ?? "") && <Held />}
      <DropHint on={over} />
      {/* D305: hold to talk, over the conversation's composer. */}
      {!taskId && (talkIfAny()?.ui ?? "idle") === "idle" && !talkIfAny()?.note && <VoiceStrip />}
      {/* D442: 放手说 / Talk hands-free, over the composer (a sheet on a phone). */}
      {!taskId && <TalkPanel />}
      {/* D1092 (4): put down, it says so where the words would go, with the way back. */}
      {gone && (
        <div class="dropped-bar">
          <span>{t("composer.dropped")}</span>
          <Btn kind="secondary" size="sm" label={t("composer.undrop")} onClick={() => A.taskAction(taskId!, "reopen")} />
        </div>
      )}
      {task && lent && <TerminalBar task={task} />}
      {task && !gone && !lent && stoppedWait(task) && !A.S.pendingDecision(task.id) && <StoppedBar task={task} />}
      {task && !gone && !lent && <HeldChips task={task} busy={busy} steers={steers} agent={agent} />}
      {!gone && !lent && <ComposerBox
        id={taskId ? (focused ? "composer-task" : `composer-task-${taskId}`) : "composer"}
        // #295: the / list reads on the task's agent and computer; a /switch changes the key at once.
        mentions={{ where, task: !!taskId, ...(task ? { harness: agent, device: keyDeviceOf(task.card?.place) } : {}) }}
        tiered={!!taskId}
        class={!taskId && A.replying ? "has-reply" : ""}
        value={value}
        onInput={set}
        onSend={() => submit()}
        canSend={canSend || quoted}
        label={label}
        placeholder={place}
        top={<>{about && (
          <div class="about-thing">
            <ChipButton label={t("piece.to", about.name)} close onClick={() => (A.about.delete(taskId!), A.changed())} />
          </div>
        )}{!taskId && <QuoteChips onSend={() => submit()} />}{taskId && !!points.length && <PointChips points={points} onRemove={(id) => (A.removePreviewPoint(taskId, id), syncPreviewPoint(taskId, { t: "pointRemove", id }))} onClear={() => (A.removePreviewPoint(taskId), syncPreviewPoint(taskId, { t: "pointClear" }))} />}{task && <LineQuoteChips task={task} />}<Tray where={where} /></>}
        onKeyDownCapture={(ev) => {
          if (busy && ev.key === "Enter" && ev.altKey && !ev.isComposing) ev.preventDefault(), ev.stopPropagation(), submit(true);
        }}
        onKeyDown={(ev) => !taskId && ev.key === "Escape" && A.replying && (ev.preventDefault(), A.cancelReply())}
        before={
          <>
            {/* D236: what this replies to, pressed into the composer above the words. */}
            {!taskId && <ComposerReply />}
            <AddPictures where={where} />
          </>
        }
        {...(busy && steers ? { sendAlts: [{ words: t("send.steer"), onPick: () => submit() }, { words: t("send.after"), opt: true, onPick: () => submit(true) }] } : {})}
        tools={
          <>
            {/* D542: the model and effort, and the context ring (D288), in the composer's own row,
                before Stop and Send: no second row under the box. */}
            {task && <ComposerTune task={task} />}
            {task && <ContextButton task={task} />}
            {/* D677: the caps give way to the warm ring's offer. */}
            {task && !warmOf(task, meterOf(task)) && <ComposerHints value={value} />}
            {(busy || waits) && (
              <button type="button" class="btn secondary icon stop" aria-label={t("task.action.pause")} title={`${t("task.action.pause")} (${keyHint("⌘.")})`} onClick={() => A.taskAction(taskId!, "interrupt")}>
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <rect x="3.5" y="3.5" width="9" height="9" rx="2" fill="currentColor" />
                </svg>
              </button>
            )}
            {!taskId && <MicButton />}
          </>
        }
      />}
      {/* D542: no row under the box, at rest or on focus (one that came with the focus moved the
          box under the finger): Return's two ways are in the words' place and the send's own menu. */}
    </div>
  );
}

/**
 * D325: what the person held for after this turn, in order, over the task's composer: each one
 * small, its words on one line; a tap edits it in place (Return saves, Esc cancels); 现在就说
 * steers it in now (only where its agent can steer), 不说了 takes it back. Read from the card, so
 * every window shows the same queue.
 */
export const heldHead = (busy: boolean, steers: boolean, agent: string): string => (!busy ? t("held.head.idle") : steers ? t("held.head") : t("held.head.nosteer", harnessName(agent)));

export function HeldChips({ task, busy, steers, agent }: { task: import("./store.ts").Task; busy: boolean; steers: boolean; agent: string }) {
  const held = task.card?.held ?? [];
  const [editing, setEditing] = useState<{ id: string; text: string } | undefined>();
  if (!held.length) return null;
  const save = (h: HeldMsg) => {
    if (editing && editing.id === h.id) {
      // Only the person's words are shown and changed: what Ducter put after them (refs, pins, lines) stays.
      const after = h.text.slice(splitRefs(h.text).text.length).trim();
      A.heldOp(task.id, h.id, "edit", `${editing.text.trim()}${after ? `\n\n${after}` : ""}`);
    }
    setEditing(undefined);
  };
  // D348: nothing running (stopped, or the turn ended without taking them): "this turn" is gone;
  // they go first with the person's next message, so the head says that.
  const head = heldHead(busy, steers, agent);
  return (
    <div class="held-q" role="list" aria-label={head}>
      <div class="held-head">
        <span>{head}</span>
        {held.length > 1 && <span class="n">{held.length}</span>}
      </div>
      {held.map((h) =>
        editing?.id === h.id ? (
          <div key={h.id} class="hq editing" role="listitem">
            <textarea
              class="hq-edit"
              rows={1}
              value={editing.text}
              aria-label={t("held.edit")}
              ref={(el) => {
                if (!el || el.dataset.f) return;
                el.dataset.f = "1";
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
              }}
              onInput={(e) => setEditing({ id: h.id, text: (e.target as HTMLTextAreaElement).value })}
              onKeyDown={(e) => {
                if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), setEditing(undefined);
                else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) e.preventDefault(), save(h);
              }}
            />
            <button type="button" class="btn text sm" onClick={() => setEditing(undefined)}>
              {t("held.cancel")}
            </button>
            <button type="button" class="btn secondary sm" disabled={!editing.text.trim()} onClick={() => save(h)}>
              {t("held.save")}
            </button>
          </div>
        ) : (
          <div key={h.id} class="hq" role="listitem">
            <button type="button" class="hq-words" title={t("held.edit")} dir="auto" onClick={() => setEditing({ id: h.id, text: splitRefs(h.text).text })}>
              {h.media?.length ? <span class="hq-pics">{h.media.length}</span> : null}
              <span class="w">{splitRefs(h.text).text || splitLineQuotes(h.text).map((q) => lineLabel(q.lines)).join(", ")}</span>
            </button>
            {(steers || !busy) && (
              <button type="button" class="btn text sm hq-now" onClick={() => A.heldOp(task.id, h.id, "now")}>
                {t("held.now")}
              </button>
            )}
            <button type="button" class="btn icon hq-drop" aria-label={t("held.drop")} title={t("held.drop")} onClick={() => A.heldOp(task.id, h.id, "drop")}>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" />
              </svg>
            </button>
          </div>
        ),
      )}
    </div>
  );
}

// ---------- notifications ask (in the partner's voice, with a default) ----------

/** Asks the browser, subscribes, tells core; says so if the browser can't. */
export async function turnOnPush() {
  try {
    const s = await Promise.race([
      enablePush(A.api, A.base, A.L.lang, A.me!.push.publicKey!),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 20_000)),
    ]);
    if (s === "denied") A.toast(t("notify.denied"));
    if (s === "unsupported") A.toast(t(unsupportedKey()));
    return s;
  } catch (err) {
    A.toast(t("result.action.failed", (err as Error).message));
    return "off" as const;
  }
}

/**
 * The first hour (research/264): 第一个任务做完了 / Your first task is done, over the composer the
 * moment the first task comes back done, with the done character; a tap on the words opens the
 * task, 知道了 / Got it puts it away, and it leaves by itself (the Mac's firstResultLine).
 */
function FirstResultLine() {
  const [, redraw] = useState(0);
  const f = A.firstDone;
  if (!f) return null;
  const left = f.at + FIRST_RESULT_MS - Date.now();
  if (left <= 0) return null;
  setTimeout(() => redraw((n) => n + 1), left + 50);
  const away = () => {
    A.firstDone = undefined;
    A.changed();
  };
  return (
    <div class="first-result" role="status">
      <Avatar size={40} state="done" still />
      <button type="button" class="first-result-words" onClick={() => A.openTaskPage(f.taskId)}>
        {t("firstresult.line")}
      </button>
      <Btn kind="text" size="sm" label={t("firstresult.ok")} onClick={away} />
    </div>
  );
}

const ASKED = "ducter.notify.asked";
const asked = () => {
  try {
    return localStorage.getItem(ASKED) === "1";
  } catch {
    return false;
  }
};

function NotifyAsk() {
  const [busy, setBusy] = useState(false);
  if (asked() || !A.me) return null;
  const hasWork = A.S.board().lanes.some((l) => l.length > 0) || A.S.openDecisions().length > 0;
  if (!hasWork) return null; // asked at the moment it means something: once there's work out
  // D311: one ask at a time. While voice's own card is over the composer, this one steps out of
  // the way (its edge would peek out above it) and comes back when that card goes.
  const vp = voice().phase;
  if (vp === "ask" || vp === "denied" || vp === "off") return null;
  const dismiss = () => {
    try {
      localStorage.setItem(ASKED, "1");
    } catch {}
    A.changed();
  };
  if (A.push === "ios-install")
    return (
      <div class="hint" role="note">
        {t("notify.ios")}{" "}
        <button class="more" onClick={dismiss}>
          {t("sheet.close")}
        </button>
      </div>
    );
  if (A.push !== "off" || !A.me.push.publicKey || (inApp() && !A.me.push.apns)) return null;
  return (
    // D584: the Mac's ask row (asks.go askRow): the partner's face, the question at the body's size
    // in its weight, the note under it; never a headline at the end of the conversation.
    <div class="ask notify-ask" role="status">
      <div class="ask-head">
        <Avatar size={48} state="needsyou" still who={A.speakerFor().name} wear={A.shownWear()} />
        <div class="notify-words">
          <div class="q">{t("notify.ask")}</div>
          {/* D584: the quiet hours are one thing: never broken at their dash (23:00– / 08:00). */}
          <div class="note">{t("notify.ask.note", "23:00", "08:00").replace("–", "\u2060–\u2060")}</div>
        </div>
      </div>
      <div class="btns">
        {/* Primary first, on the left (ui.md Buttons). */}
        <Btn
          kind="primary"
          label={t("notify.on")}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            A.push = await turnOnPush();
            setBusy(false);
            dismiss();
            if (A.push === "on") A.toast(t("notify.enabled"));
          }}
        />
        <Btn kind="secondary" label={t("notify.later")} onClick={dismiss} />
      </div>
    </div>
  );
}

/** The drawn lens of 在对话里找 / Find in the conversation (D838): the same 16-grid as the shared find field. */
function FindMark() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
      <circle cx="7" cy="7" r="4.4" />
      <path d="M10.3 10.3 13.5 13.5" />
    </svg>
  );
}

// ---------- the conversation ----------

/** A messaging app's time line: before the first message, and wherever 15 minutes passed. D1183: and
 *  at the first message of each half hour, so talk that never pauses still says when it is (an iPad
 *  opened on ninety minutes of it said one time, the oldest). Of the two messages alone, so a line
 *  never moves when older ones come in above. */
const GAP_MS = 15 * 60_000;
const HALF_MS = 30 * 60_000;
export function timeGap(prev: Entry | undefined, e: Entry): boolean {
  if (!prev) return true;
  const was = Date.parse(prev.ev.ts);
  const at = Date.parse(e.ev.ts);
  return at - was >= GAP_MS || Math.floor(at / HALF_MS) > Math.floor(was / HALF_MS);
}

/** D541: the bar and the composer stay mounted through a partner switch (they never move, and the
 *  composer keeps the keyboard); only the messages between them are the partner's own, made anew for
 *  each, landing where the reader was in it. */
export function Conversation() {
  return (
    <>
      {/* Offline is said once, in the header's line under the sleeping face (D73, D211). */}
      <Top />
      {/* D381: what is pinned, under the bar. */}
      <PinStrip />
      {/* D410: pinned apps, one tap each. */}
      <PinnedApps />
      <ConvBody key={A.S.persona || "shown"} />
      <Composer />
    </>
  );
}

/** #327: the feed never stays panned sideways. Its CSS hides x and nothing in it is wider than the
 *  column, but a focus, a scrollIntoView or a swipe's passing transform can still move scrollLeft. */
export function unpan(el: HTMLElement) {
  if (el.scrollLeft !== 0) el.scrollLeft = 0;
}

function ConvBody() {
  const all = A.rows();
  const { livingItems, chipOwner } = all;
  // D587: one waiting line for the whole conversation, at its end; a message holding only words on
  // their way is not drawn until they come.
  const waits = conversationWait(all.rows, livingItems);
  const rows = waits.hidden.size ? all.rows.filter((e) => !waits.hidden.has(e.firstSeq)) : all.rows;
  const scroller = useRef<HTMLDivElement>(null);
  const dropping = useDropPaste(scroller, "");
  // D236: swipe right / long press / right click to reply; a selected part on a wide screen.
  const menu = useReplyGestures(scroller);
  const wide = useWide();
  let lastUser: number | undefined;
  // D254: keeping your place (conv-follow.tsx): following the end, the way back, the divider.
  const follow = useFollow(scroller, rows, A.pending.length);
  // D509: older messages page in as the reader nears the top, and the place is kept.
  const older = useOlder(scroller, rows);
  const cardsHere = useCardsStay(scroller, rows); // D1266: a card in view never leaves from under the eyes
  const divider = dividerSeq();
  const empty = rows.length === 0 && A.pending.length === 0 && (A.S.welcomed || A.bare());
  // D305: the reply to a message sent by voice, read aloud (with the setting on).
  const lastRow = rows.at(-1);
  // What is sent here stacks on what was typed here, never on words from a chat app (D1209).
  const typedHere = !!lastRow?.user && !saidApp(lastRow.user) && !A.cardsUnder(lastRow).length;
  useReadback(lastRow ? { seq: lastRow.firstSeq, ts: lastRow.ev.ts, text: lastRow.ai?.text ?? "", partner: !!lastRow.ai } : undefined);
  // D442: while talking hands-free, the partner's new messages and cards are said.
  useTalkFeed(rows);
  // D722 — the subject lens: keep this subject's lines, fold every other row to a count in
  // place (never removed, never reordered). A message whose subject is unknown is one of the
  // folded rows: the lens never guesses it into the subject. The chip and Esc leave the lens.
  const lens = A.lens;
  const skip = lens ? rows.map((e) => !lens.thread.includes(e.firstSeq)) : [];
  const folds = new Map<number, number>();
  if (lens) {
    let n = 0;
    rows.forEach((_, i) => {
      if (!skip[i]) return;
      n++;
      if (i === rows.length - 1 || !skip[i + 1]) {
        folds.set(i, n);
        n = 0;
      }
    });
  }
  return (
    <>
      {/* D722: the lens's chip is a row of its own above the list (never a strip over it). */}
      {lens && (
        <div class="lens-head">
          <ChipButton label={fill(backstoryWords(A.L.lang).lensOnly, { t: lens.title })} about={t("conv.lens.off")} on close onClick={() => A.lensSet(undefined)} />
        </div>
      )}
      <main class="scroll" ref={scroller} role="log" aria-label={t("conv.log", A.S.personaName || "Ducter")} onScroll={(e) => (unpan(e.currentTarget as HTMLElement), follow.onScroll(e.currentTarget as HTMLDivElement), older.onScroll(e.currentTarget as HTMLDivElement), cardsHere.onScroll())}>
        <OlderWait />
        <div class="spacer" />
        <DropHint on={dropping} />
        {empty && <Hello />}
        {rows.map((e, i) => {
          if (skip[i]) {
            const n = folds.get(i);
            return n ? (
              <div key={`fold:${i}`} class="lens-fold" role="separator">
                <span>{n === 1 ? t("conv.lens.folded.one") : t("conv.lens.folded", n)}</span>
              </div>
            ) : null;
          }
          const gap = timeGap(rows[i - 1], e);
          // D1209: written in a chat app: which one, over the first of a run.
          const saidIn = !!e.user && !!saidApp(e.user) && (gap || skip[i - 1] || !samePlace(rows[i - 1]?.user, e.user));
          const prevUser = lastUser;
          if (e.user) lastUser = e.firstSeq;
          return (
            <Fragment key={e.firstSeq}>
              {e.firstSeq === divider && !e.ai?.first && <NewDivider />}
              {gap && !(e.living && A.livingAway.get(e.firstSeq)) && <div class="when">{when(A.L, e.ev.ts)}</div>}
              {saidIn && <SaidIn u={e.user!} />}
              <EntryView e={e} chipOwner={chipOwner} livingItems={livingItems} join={!gap && !saidIn && stacks(rows[i - 1], e, chipOwner)} prevUser={prevUser} />
            </Fragment>
          );
        })}
        {A.pending.map((p, i) =>
          p.pics?.length ? (
            <div key={p.clientId} class={`user-m pending${i > 0 || typedHere ? " join" : ""}`}>
              <MediaBlock pics={p.pics} side="user" ctx={{ kind: "conv" }} />
              {p.text && <div class="user"><WordsWithRefs text={p.text} refs={p.refs} /></div>}
              {/* Words are never lost (D206): they wait here with the picture until it goes. */}
              {p.failed && (
                <div class="unsent" role="alert">
                  <span>{t("media.failed")}</span>
                  <Btn kind="text" size="sm" label={t("media.retry")} onClick={() => A.retryPending(p.clientId)} />
                </div>
              )}
            </div>
          ) : (
            <div key={p.clientId} class={`user pending${p.reply ? " has-reply" : ""}${p.quotes?.length ? " has-quotes" : ""}${i > 0 || typedHere ? " join" : ""}`}>
              {p.reply && <Imprint from={p.reply.from} quote={p.reply.part ?? p.reply.quote} pics={p.reply.pics} part={!!p.reply.part} card={p.reply.card} still />}
              {p.reply || p.quotes?.length ? p.text && <span class="words"><WordsWithRefs text={p.text} refs={p.refs} /></span> : <WordsWithRefs text={p.text} refs={p.refs} />}
              {/* #307: the quotes wait with the words, as they will be drawn once the home has them. */}
              {!!p.quotes?.length && <SentQuotes quotes={p.quotes.map((q, n) => ({ n: n + 1, id: q.id, seq: q.seq, from: q.from, kind: "message", quote: q.part, ts: "", found: true, ...(q.note.trim() ? { note: q.note.trim() } : {}), ...(q.code ? { code: true } : {}) }))} />}
            </div>
          ),
        )}
        {/* D543: with the link down, what waits says it goes once it's back (a clock, not an error). */}
        {A.pending.some((p) => !p.failed) && A.link() !== "up" && (
          <div class="queued" role="status">
            <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
              <circle cx="7" cy="7" r="5.6" />
              <path d="M7 4.2V7l1.9 1.3" />
            </svg>
            <span>{t("conn.queued")}</span>
          </div>
        )}
        {/* One figure at the end (D104, D587): the reply being thought of, else what is being put into words. */}
        {A.thinking() ? <Presence /> : waits.kind && <Presence kind={waits.kind} />}
        {waits.kind && <Wake ms={waits.ms} />}
        {/* D298: nothing can think and the first words aren't the opening: the key card here. */}
        {(A.S.first?.noBrain || keyJustAdded()) && !rows.some((r) => r.ai?.first) && <KeyCard />}
        <NotifyAsk />
        <FirstResultLine />
      </main>
      <WayBack f={follow} />
      <ReplyMenu menu={menu} />
      <SelectText />
      {/* #307: 引用 / Quote on a selection (a phone quotes from Select text's bar). */}
      {wide && <QuotePill scroller={scroller} />}
      {/* D535's door reads this conversation's list; the composer stays outside, in Conversation (D541). */}
      <DoorLine scroller={scroller} />
    </>
  );
}

/** D535: 「有 n 个待你处理 ›」, pinned over the composer while something the conversation's count
 *  counts is out of view (a task's item always is: it lives in On hand; the partner's own question
 *  while its card is scrolled away). A tap is the count's door. */
function DoorLine({ scroller }: { scroller: preact.RefObject<HTMLElement> }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const f = () => tick((n) => n + 1);
    el.addEventListener("scroll", f, { passive: true });
    return () => el.removeEventListener("scroll", f);
  }, [scroller.current]);
  if (!A.S.welcomed) return null;
  const p = barDoorPartner();
  const items = doorItems(p);
  if (!items.length) return null;
  const box = scroller.current?.getBoundingClientRect();
  const inView = (id: string) => {
    const r = box && scroller.current?.querySelector(`#d-${CSS.escape(id)}`)?.getBoundingClientRect();
    return !!r && !!box && r.bottom > box.top && r.top < box.bottom;
  };
  // A partner's own question comes from core as an ask whose id is its decision's (truth.ts), so either id finds its card.
  if (items.every((i) => !!(i.decisionId ?? i.askId) && inView((i.decisionId ?? i.askId)!))) return null;
  return (
    <div class="door-line">
      <NeedsDoor words={doorLineWords(items)} about={t("door.line.about")} onClick={() => A.openDoor?.(p)} />
    </div>
  );
}

/** The part of the day an hour falls in, for the greeting. */
export function dayPart(h: number): "morning" | "noon" | "afternoon" | "evening" | "late" {
  if (h >= 5 && h < 11) return "morning";
  if (h >= 11 && h < 13) return "noon";
  if (h >= 13 && h < 18) return "afternoon";
  if (h >= 18 && h < 23) return "evening";
  return "late";
}

/** A short paragraph split after its first sentence, so each shows on its own line. */
export function sentences(s: string): string[] {
  for (const end of ["。", ". "]) {
    const i = s.indexOf(end);
    if (i > 0 && i + end.length < s.trim().length) return [s.slice(0, i + end.length).trim(), s.slice(i + end.length).trim()];
  }
  return [s];
}

/** The first screen (D149): the partner says hello in its own name by the time of day, says what
 *  it can do for this person (or the one timely thing, for someone returning), and offers 3–4
 *  things to say, worded on the home. A starter fills the composer; it never sends. The partner
 *  waves once when it appears and leans toward the composer while there are words in it. */
/** #528: the hellos on the screen, redrawn when the draft's emptiness flips (Composer's set). */
const helloWatch = new Set<() => void>();

function Hello() {
  const [, lean] = useState(0);
  useEffect(() => {
    const f = () => lean((n) => n + 1);
    helloWatch.add(f);
    return () => void helloWatch.delete(f);
  }, []);
  const f = A.S.first;
  const words = (w: { zh: string; en: string }) => byLang(w, A.L.lang);
  const visit = f?.visit === "returning" ? "back" : "first";
  const hi = t(`hello.${visit}.${dayPart(new Date().getHours())}`, A.S.personaName);
  // D501: never the same starter twice (a key on each button, and two alike read as a mistake).
  const starters = [...new Set(f?.starters.map((s) => words(s.words)).filter(Boolean) ?? [])];
  for (let i = 1; starters.length < 3 && i <= 3; i++) if (!starters.includes(t(`suggest.${i}`))) starters.push(t(`suggest.${i}`));
  const news = f?.news;
  const typing = A.draft.trim() !== "";
  return (
    <div class="hello">
      <span class={`hello-face${typing ? " leaning" : ""}`}>
        <Avatar size={136} state="idle" />
      </span>
      <h1>{hi}</h1>
      {news ? (
        <div class="hello-news">
          <div class="bubble" dir="auto">{words(news.words)}</div>
          <button class="btn text" onClick={() => (news.taskId ? A.go({ name: "task", id: news.taskId }) : A.go({ name: "onhand" }))}>
            {t("hello.news.open")}
          </button>
        </div>
      ) : (
        <p>
          {sentences(f ? words(f.line) : t("empty.conversation")).map((s, i) => (
            <span key={i}>{s}</span>
          ))}
        </p>
      )}
      {/* D222: what is still on today, from the last look (never a new read); silent when nothing is. */}
      {f?.today && <TodayRow today={f.today} />}
      <div class="try">
        <div class="label">{t("empty.try")}</div>
        <div class="grid">
          {starters.map((s) => (
            <button
              key={s}
              class="btn secondary suggest"
              onClick={() => {
                A.draft = s; // fills the composer; never sends
                A.changed();
                document.getElementById("composer")?.focus();
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- On hand ----------


export function OnHand() {
  const b = A.S.board();
  const loose = A.S.armedWaiters().filter((w) => !w.taskId);
  const routines = A.S.routines().filter((r) => r.state === "active" || r.state === "paused");
  const calls = A.S.onHand?.calls ?? [];
  // D359: a pile with something in it (or cleared today) is something on hand too.
  const pile = TS.frame?.pile;
  useEffect(() => {
    if (A.S.welcomed) A.send({ t: "sources" });
  }, [A.S.welcomed]);
  const nothing = !K.open && b.lanes.slice(0, 4).every((l) => !l.length) && !A.S.partnerDecisions().length && !loose.length && !A.S.missedToday().length && !routines.length && !calls.length && !(pile && (pile.open > 0 || pile.clearedToday > 0));
  const wide = useWide();
  // D216: the one list, as the phone or beside the conversation.
  return (
    <>
      <Top back={t("nav.back")} plus={!K.open} level={t("onhand.all")} extra={<LandSwitch />} up={K.open ? keepUp() : undefined} />
      <PinTabs />
      {landShown() ? <LandPage room={wide ? "side" : "phone"} /> : <main class="scroll" style={{ gap: 16 }}>
        {/* D1154: the lit tab 全部 / All says where this is; with nothing pinned there are no tabs, and the title does. */}
        {!wide && !K.open && <h1 class={pinTabsShown() ? "sr" : "page-title"}>{t("onhand.all")}</h1>}
        {nothing ? (
          <div class="calm">{t("onhand.empty", A.S.personaName)}</div>
        ) : (
          <>
            {/* D467 round 4: the brief's 接下来 says what comes back next; no line of its own. */}
            <OnHandList room={wide ? "side" : "phone"} />
            {!A.S.onHand?.keeps && <RoutineShelf />}
          </>
        )}
      </main>}
    </>
  );
}

// ---------- an opened task ----------

/** A face that only shows a state holds still; the partner's own presence breathes. */
const stillFace = (a: Attention) => a === "dropped" || a === "superseded";

/** A quiet disclosure at the bottom: who is doing it, where (repo and branch), saved progress,
 *  what went out. A row with nothing to say is left out. */
/** Who does a task and why, as one sentence for Details (D89). */
function whoSentence(task: Task): string {
  const m = modelOf(task);
  const who = whoName(harnessOf(task), m);
  if (!who) return "";
  const w = whoOf(task)?.why;
  // D510: New tasks start named the agent (or named one that couldn't take it here). D770: or
  // this partner's own task default; one that works only when asked (D594) says so.
  if (w?.ruleId === "new_tasks") return w.kind === "rule" ? t("who.sentence.newtasks", who) : t(w.blocked === "direct_only" ? "who.sentence.newtasks.direct" : "who.sentence.newtasks.away", who, harnessName(w.from ?? ""));
  if (w?.ruleId === "partner_tasks") {
    const p = w.text || A.nameOf(task.card?.persona);
    return w.kind === "rule" ? t("who.sentence.partnertasks", who, p) : t(w.blocked === "direct_only" ? "who.sentence.partnertasks.direct" : "who.sentence.partnertasks.away", who, p, harnessName(w.from ?? ""));
  }
  if (w?.kind === "rule" && w.text) return t("who.sentence.rule", who, w.text);
  if (w?.kind === "said" && w.text) return t("who.sentence.said", who, w.text);
  if ((w?.kind === "limit" || w?.kind === "unavailable") && w.ruleId) return t("who.sentence.limit.rule", who, harnessName(w.from ?? ""));
  if (w?.kind === "limit" && w.from) return t("who.sentence.limit", who, harnessName(w.from));
  if (w?.kind === "unavailable" && w.from) return t("who.sentence.unavailable", who, harnessName(w.from));
  if (w?.kind === "you") return t("who.sentence.you", who);
  if (w?.kind === "default") return t("who.sentence.default", who, A.nameOf(task.card?.persona));
  // D372: the kind of work put it on a faster one; or the faster one missed and it carries on here.
  if (w?.kind === "kind" && w.keeps) return t("who.sentence.kind", who, padEnd(A.L, whoName(w.keeps.harness, w.keeps.model)));
  if (w?.kind === "retry" && w.from) return t(w.stalled ? "who.sentence.retry.stalled" : "who.sentence.retry", who, padEnd(A.L, whoName(w.from, w.fromModel)));
  return t("who.sentence", who);
}

/** Who does it, as a name inside a sentence (D291): "Codex（gpt-5）" / "Codex (gpt-5)", never
 *  the harness and the model joined by a dot. */
export function whoName(harness: string | undefined, model: string | undefined): string {
  const h = harness ? harnessName(harness) : "";
  if (!h) return "";
  return model ? t("who.name", h, modelName(model)) : h;
}

/** Who does a task, as separate facts (harness, model, effort; D291), and why when it isn't
 *  Ducter's plain pick (D89). */
function whoLine(task: Task): [string[], string] {
  const m = modelOf(task);
  const e = effortOf(task);
  const who = [harnessName(harnessOf(task)), m && modelName(m), e && effortWord(A.L, e)].filter((x): x is string => !!x);
  const w = whoOf(task)?.why;
  if (!w) return [who, ""];
  if (w.ruleId === "new_tasks") return [who, w.kind === "rule" ? t("who.why.newtasks") : t(w.blocked === "direct_only" ? "who.why.newtasks.direct" : "who.why.newtasks.away", harnessName(w.from ?? ""))];
  if (w.ruleId === "partner_tasks") {
    const p = w.text || A.nameOf(task.card?.persona);
    return [who, w.kind === "rule" ? t("who.why.partnertasks", p) : t(w.blocked === "direct_only" ? "who.why.partnertasks.direct" : "who.why.partnertasks.away", p, harnessName(w.from ?? ""))];
  }
  if (w.kind === "rule" && w.text) return [who, t("who.why.rule", w.text)];
  if (w.kind === "said" && w.text) return [who, t("who.why.said", w.text)];
  if (w.kind === "limit" || w.kind === "unavailable") {
    const plain = w.kind === "limit" ? "who.why.limit" : "who.why.unavailable";
    return [who, w.ruleId ? t("who.why.limit.rule", harnessName(w.from ?? "")) : w.from ? t(plain, harnessName(w.from)) : ""];
  }
  if (w.kind === "you") return [who, t("who.why.you")];
  if (w.kind === "kind") return [who, t("who.why.kind")];
  if (w.kind === "retry" && w.from) return [who, t(w.stalled ? "who.why.retry.stalled" : "who.why.retry", padEnd(A.L, whoName(w.from, w.fromModel)))];
  return [who, ""];
}

const pct = (f: number) => Math.round(f * 100);
/** A candidate's name inside a sentence ("换到 Codex（gpt-5.5）接着做"); a row draws the harness
 *  and the model apart (D291). */
export const candName = (c: Candidate) => whoName(c.harness, c.model);

/** A candidate's why, then its limit, as separate facts (D291); drawn with Facts. */
export function candFacts(c: Candidate): string[] {
  if (c.blocked === "reserve") return [t("cand.reserve", A.S.personaName), c.resetsAt ? t("cand.resets", when(A.L, c.resetsAt)) : ""].filter(Boolean);
  // D1299: one that is there but too old says so, never "not installed".
  const h = c.blocked === "not_installed" && A.devices?.find((d) => (c.device ? d.id === c.device : d.home))?.harnesses.find((x) => x.harness === c.harness);
  const old = h && troubleWords(h);
  if (old) return [t(old.word, ...old.args)];
  if (c.blocked) return [t(`cand.${c.blocked}`)];
  const why = { rule: t("cand.rule"), fit: t("cand.fit"), fast: t("cand.fast") }[c.reason.kind as string] ?? "";
  return [why, c.left != null ? t("cand.left", pct(c.left)) : "", c.billing === "usage" ? t("cand.paid") : ""].filter(Boolean);
}

/** A candidate's why as an accessible name or a tooltip: its facts read aloud. */
export const candReason = (c: Candidate): string => spoken(A.L, ...candFacts(c));

/** The folder a task works in, as a path: on hover only, never spelled out (D127). */
function placePath(task: Task): string {
  const p = placeOf(task) as { repoPath?: string; path?: string };
  return p.repoPath || p.path || "";
}

/** D135: how many times the task's harness compacted its context (the runner logs each, with its count). */
export function compactions(task: Task): number {
  let n = 0;
  for (const ev of task.events) {
    if (ev.kind !== "task_event") continue;
    const raw = (ev.body as Bodies["task_event"]).raw as { kind?: string; outcome?: string; compactions?: number } | undefined;
    if (raw?.kind === "compaction_ended" && (raw.outcome ?? "completed") === "completed") n = Math.max(n + 1, raw.compactions ?? 0);
  }
  return n;
}

/** The tasks whose list of what went out is open, on this page. */
const sentOpen = new Set<string>();

/** What went out of the machine, in plain words (D496: "改了 PR #10847 的说明和标签", never the
 *  command; what stayed on the machine is not here). The commands are a hover away. */
function OutsideActs({ task }: { task: Task }) {
  const acts = task.historyLoaded ? outsideActs(task) : [];
  if (!acts.length) return null;
  const branch = (placeOf(task) as { branch?: string }).branch;
  // D1138: after the transcript's end, one row at most: how many, opened in place. One thing is its own words.
  const open = acts.length === 1 || sentOpen.has(task.id);
  return (
    <section class="outside" aria-label={t("outside.title")}>
      {acts.length > 1 && <WorkHead words={t("outside.count", acts.length)} failed={0} open={open} onClick={() => (open ? sentOpen.delete(task.id) : sentOpen.add(task.id), A.changed())} />}
      {open && acts.map((x) => (
        <span key={x.seq} class="out-act" title={safe(x.commands.join("\n"))}>
          {outsideSentence(x, branch)}
        </span>
      ))}
    </section>
  );
}

/** An opened task: one column, read top to bottom (D74). Where it stands in words; a pending
 *  ask; the outcome said once with how it knows and what to do next; what it did; Details.
 *  The phone shows no diffs: the changes are named in the proof line. */
// ---------- D142: a folder that isn't a git repo ----------

/** What a task did to the folder in one line: "整理了 42 个文件，新建了 6 个文件夹". */
function folderSentence(f: FolderSummary): string {
  const n = (key: string, k: number) => (k === 1 ? t(`${key}.one`) : t(key, k));
  const parts: string[] = [];
  if (f.moved && f.folders) parts.push(t("folder.movedInto", f.moved, f.folders));
  else {
    if (f.moved) parts.push(n("folder.moved", f.moved));
    if (f.folders) parts.push(n("folder.folders", f.folders));
  }
  for (const [key, k] of [["folder.renamed", f.renamed], ["folder.added", f.added], ["folder.changed", f.changed], ["folder.removed", f.removed]] as const) if (k) parts.push(n(key, k));
  const s = parts.join(t("folder.sep"));
  return /^[a-z]/.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function folderUntil(task: Task, f: FolderSummary): string {
  if (f.undo === "undone") return t("folder.undone");
  if (f.undo === "kept") return t("folder.kept");
  if (f.undo === "expired") return t("folder.expired");
  if (f.undo === "none") return "";
  if (!finished(task)) return t("folder.working");
  const d = f.undoUntil ? new Date(f.undoUntil) : undefined;
  if (!d || isNaN(+d)) return t("folder.anytime");
  return t("folder.until", t("folder.date", d.getMonth() + 1, d.getDate(), d.toLocaleString("en", { month: "short" })));
}

const lastPart = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** The Changes of a folder task: the sentence, until when it can be undone, Undo all changes /
 *  Keep the changes, an in-place confirm when the folder changed since, and the list on request. */
function FolderChangesView({ task }: { task: Task }) {
  const [listOpen, setListOpen] = useState(false);
  const f: FolderSummary | undefined = task.folder ?? task.card?.folder;
  if (!f) return null;
  const any = f.added + f.changed + f.removed + f.moved + f.renamed + f.folders > 0;
  if (!any && f.undo !== "undone") return null;
  const lent = isLent(task.card); // D1161: the person is working in it
  const open = f.undo === "open" && !lent;
  const c = task.confirm;
  const until = lent ? "" : folderUntil(task, f);
  const row = (x: FolderChange) =>
    x.kind === "moved"
      ? `${x.from} → ${x.path}`
      : t(x.kind === "added" ? (x.dir ? "folder.row.dir" : "folder.row.added") : x.kind === "removed" ? (x.dir ? "folder.row.removedDir" : "folder.row.removed") : "folder.row.changed", x.path);
  return (
    <section class="section folder-changes">
      <h2 class="sec-title">{t("folder.title")}</h2>
      {f.undo !== "undone" && <div class="said">{folderSentence(f)}</div>}
      {until && <div class="small">{until}</div>}
      {open && c && (
        <div class="card confirm" role="alert">
          <div class="said">
            {t(c.count === 1 ? "folder.confirm.one" : "folder.confirm", c.count, [...c.files.map(lastPart), ...(c.count > c.files.length ? ["…"] : [])].join(t("folder.sep")))}
          </div>
          <div class="btns">
            <Btn kind="primary" label={t("folder.confirm.go")} onClick={() => A.folderAction(task.id, "undo", { force: true })} />
            <Btn kind="text" label={t("folder.confirm.no")} onClick={() => ((task.confirm = undefined), A.changed())} />
          </div>
        </div>
      )}
      {open && !c && finished(task) && (
        <div class="btns">
          {task.acting === "undo" || task.acting === "keep" ? (
            <span class="small">…</span>
          ) : (
            <>
              <Btn kind="text" label={t("folder.keep")} about={title(task)} onClick={() => A.folderAction(task.id, "keep")} />
              <Btn kind="secondary" label={t("folder.undo")} about={title(task)} onClick={() => A.folderAction(task.id, "undo")} />
            </>
          )}
        </div>
      )}
      {any && f.undo !== "undone" && (
        listOpen ? (
          task.folder ? (
            <ul class="folder-list">
              {task.folder.files.map((x) => (
                <li key={x.kind + x.path} class={x.kind === "removed" ? "fail-line" : ""}>
                  <span class="mono-ish">{row(x)}</span>
                  {open && finished(task) && !x.dir && (
                    <button class="qlink" aria-label={spoken(A.L, t("folder.row.restore"), lastPart(x.path))} onClick={() => A.folderAction(task.id, "undo", { path: x.path })}>
                      {t("folder.row.restore")}
                    </button>
                  )}
                </li>
              ))}
              {task.folder.more > 0 && <li class="small">{t("folder.more", task.folder.more)}</li>}
            </ul>
          ) : (
            <div class="small">{t("task.loading")}</div>
          )
        ) : (
          <button class="qlink" onClick={() => (setListOpen(true), A.folderChanges(task.id))}>
            {t("folder.list")}
            <Chev />
          </button>
        )
      )}
    </section>
  );
}

/** Where a task stands in a word: the head's tag. */
const stateWordOf = (task: Task): string => {
  const a = attention(task);
  if (task.card?.terminal) return t("term.state"); // D1161
  if (leftStopped(task) || heldStands(task)) return t("subject.left"); // D1164
  // Waiting on you with nothing to answer: its turn (D152).
  if (yourTurn(task, !!A.S.pendingDecision(task.id))) return t("task.your.turn");
  if (stoppedWait(task)) return stopIsYours(task) ? tagLabel("needs_you") : t("onhand.state.stopped"); // D1171, D1286: as the bar over its composer says
  return (a === "blocked" && backWords(A.S.waiterFor(task.id))) || (isGoing(task) ? t("going.state") : tagLabel(a));
};
/** D484: where it stands in one sentence, as Share sends it: what it waits for, else its state. */
export const stateSentenceOf = (task: Task): string => (attention(task) === "blocked" && storyOf(task).words) || stateWordOf(task);

export function TaskView({ id, full, column, placed, tight: barTight }: { id: string; /** On its own at the whole screen: the frame's bar is over it (board.tsx). */ full?: boolean; /** One column of a group's layout: its tab names it, so its head doesn't again. */ column?: boolean; /** That tab says its project too. */ placed?: boolean; /** The frame's bar had no room for its PR and verb. */ tight?: boolean }) {
  useWhyPlace(id, "page", true, () => A.changed());
  const task = A.S.tasks.get(id);
  const phone = usePhone();
  // D635: a task beside the conversation (a wide pane or a fold split) has the compact bar
  // even on a phone-width screen; only a phone's one-column task keeps the D484 row.
  const wideNow = useWide();
  const compact = !phone || wideNow;
  const scroller = useRef<HTMLDivElement>(null);
  // A narrow pane's bar (a foldable's half, an iPad's pane): its PR chip and verb stand in the
  // head and the workbench is ⋯'s row, so ‹ Tasks, ⋯ and the fill always stay in the bar (D635).
  const ownTight = useBarTight(scroller, barKey(task), compact && !column && !full);
  const tight = full ? !!barTight : ownTight;
  const split = useSplit();
  const waitTitle = !!task && !!full && !column && !split && (waitStands(task) || !!heldFor(task));
  // D716 (#306, amending D210 (9)) + D254: open at latest messages on first visit (or when
  // left at the end), finished or not, or at the last-read turn when left scrolled up; stay pinned
  // during streaming, index arrival, and sends.
  const [away, setAway] = useState(false);
  const saved = useRef<TaskPlace | undefined>(readTaskPlace(id));
  const placeEpoch = useRef(taskPlaceEpoch());
  const restore = useRef({ done: false });
  const scrollSettled = useRef(false);
  const lastTop = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const sentCount = useRef(task?.sends.length ?? 0);
  const prevId = useRef(id);
  const maxOf = (el: HTMLElement) => Math.max(0, el.scrollHeight - el.clientHeight);
  const syncTop = (el: HTMLElement) => {
    lastTop.current = Math.min(el.scrollTop, maxOf(el));
  };
  const scroll = useRef<TaskScrollBridge>({
    following: !saved.current || saved.current.following,
    initialSeq: saved.current && !saved.current.following ? saved.current.seq : undefined,
    syncTop: (top) => {
      const el = scroller.current;
      lastTop.current = el ? Math.min(top, maxOf(el)) : Math.max(0, top);
    },
    detach: () => {
      restore.current.done = true;
      scrollSettled.current = true;
      scroll.current.following = false;
    },
  });
  if (prevId.current !== id) {
    prevId.current = id;
    saved.current = readTaskPlace(id);
    placeEpoch.current = taskPlaceEpoch();
    restore.current.done = false;
    scrollSettled.current = false;
    lastTop.current = 0;
    sentCount.current = task?.sends.length ?? 0;
    scroll.current.following = !saved.current || saved.current.following;
    scroll.current.initialSeq = saved.current && !saved.current.following ? saved.current.seq : undefined;
  }
  const saveHere = (place: Omit<TaskPlace, "at"> & { at?: number }) => {
    if (placeEpoch.current !== taskPlaceEpoch()) return;
    saveTaskPlace(id, place);
  };
  const persistNow = () => {
    const el = scroller.current;
    if (!scrollSettled.current || !el) return;
    saveHere(captureTaskPlace(el, el.querySelector(".vturns"), scroll.current.following));
  };
  const scheduleSave = () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(persistNow, 250);
  };
  const jumpToEnd = (smooth: boolean) => {
    const el = scroller.current;
    restore.current.done = true;
    scrollSettled.current = true;
    scroll.current.following = true;
    setAway(false);
    if (!el) return;
    if (smooth && !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) && typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    syncTop(el);
    saveHere({ following: true, top: maxOf(el) });
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !task?.historyLoaded || restore.current.done) return;
    const land = resolveTaskLanding(saved.current, {
      historyLoaded: !!task.historyLoaded,
      histStale: !!task.histStale,
      indexStale: !!task.indexStale,
      findTurnTop: (seq) => scroll.current.turnTop?.(seq),
      maxScroll: maxOf(el),
    });
    if (land.kind === "wait") return;
    if (land.kind === "end") {
      scroll.current.following = true;
      el.scrollTop = el.scrollHeight;
    } else if (land.kind === "turn") {
      scroll.current.following = false;
      if (!scroll.current.jumpToTurn?.(land.seq, saved.current?.offset ?? 0)) {
        el.scrollTop = land.top;
      }
    } else {
      scroll.current.following = false;
      if (scroll.current.jumpToTop) scroll.current.jumpToTop(land.top);
      else el.scrollTop = land.top;
    }
    syncTop(el);
    restore.current.done = true;
    scrollSettled.current = true;
    setAway(!scroll.current.following && gapOf(el) > TASK_JUMP_GAP);
  }, [id, task?.historyLoaded, task?.histStale, task?.index?.n, task?.indexStale, task?.events.length]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!task) return;
    if (task.sends.length > sentCount.current) {
      sentCount.current = task.sends.length;
      restore.current.done = true;
      scrollSettled.current = true;
      scroll.current.following = true;
      if (el) {
        el.scrollTop = el.scrollHeight;
        syncTop(el);
        saveHere({ following: true, top: maxOf(el) });
      } else {
        saveHere({ following: true, top: 0 });
      }
      setAway(false);
      return;
    }
    sentCount.current = task.sends.length;
    if (el && scroll.current.following && !handOn(el)) {
      el.scrollTop = el.scrollHeight;
      syncTop(el);
    }
  }, [task?.events.length, task?.sends.length, task?.index?.n, task?.version]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver !== "function" || typeof MutationObserver !== "function") return;
    const keepEnd = () => {
      if (!scroll.current.following || handOn(el)) return;
      el.scrollTop = el.scrollHeight;
      syncTop(el);
    };
    const ro = new ResizeObserver(keepEnd);
    ro.observe(el);
    const watch = () => {
      for (const c of Array.from(el.children)) ro.observe(c);
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    return () => (ro.disconnect(), mo.disconnect());
  }, [id, !!task, scroller.current]);
  // D1132: the person's own finger or wheel on the page, as in the conversation.
  const hand = useRef<Hand>();
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const h = (hand.current = watchHand(el, (wentDown) => {
      syncTop(el);
      if (!scrollSettled.current) return;
      scroll.current.following = handDone(scroll.current.following, wentDown, el);
      if (scroll.current.following) (el.scrollTop = el.scrollHeight), syncTop(el);
    }));
    return () => h.off();
  }, [id, !!task, scroller.current]);
  // D284: an older page lands above the reader: they stay on what they were reading (WebKit has
  // no scroll anchoring); at the end, the end stays.
  const held = useRef({ from: 0, height: 0 });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const from = task?.histFrom ?? 0;
    // D320: with a session index the virtual list keeps the place itself.
    if (!task?.index && held.current.from && from && from < held.current.from) {
      if (scroll.current.following) el.scrollTop = el.scrollHeight;
      else shiftUnder(el, el.querySelector<HTMLElement>(":scope > .turns") ?? (el.firstElementChild as HTMLElement), el.scrollHeight - held.current.height);
      syncTop(el);
    }
    held.current = { from, height: el.scrollHeight };
  });
  useLayoutEffect(
    () => () => {
      clearTimeout(saveTimer.current);
      persistNow();
    },
    [id],
  );
  useEffect(() => {
    const onVis = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") persistNow();
    };
    const onHide = () => persistNow();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
    if (typeof addEventListener === "function") addEventListener("pagehide", onHide);
    return () => {
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
      if (typeof removeEventListener === "function") removeEventListener("pagehide", onHide);
    };
  }, [id]);
  useEffect(() => A.history(id), [id, A.S.welcomed]);
  // The home sends the list again whenever it changes, for the socket that asked last.
  const listed = !!task?.card?.list;
  useEffect(() => void (A.S.welcomed && listed && A.send({ t: "task_list", taskId: id })), [id, A.S.welcomed, listed]);
  // D320: an open task's window is kept by what is on screen; one nobody has open keeps its newest.
  useEffect(() => (A.S.open.add(id), () => void A.S.open.delete(id)), [id]);
  // D142: a folder task's list, again whenever its count or an undo / keep moved on.
  const isFolder = !!task && placeOf(task).kind === "folder";
  useEffect(() => void (isFolder && A.folderChanges(id)), [id, A.S.welcomed, isFolder, task?.card?.folder?.at, task?.acted]);
  // D1154: where no sidebar stands, what is pinned is one row of tabs under the bar.
  const tabs = !column && !full;
  useTabSwipe(tabs && !wideNow, scroller);
  if (!task)
    return (
      <>
        {tabs && <Top back={t("nav.back")} />}
        {tabs && <PinTabs />}
        <main class="scroll">
          <div class="small">{t("task.loading")}</div>
        </main>
      </>
    );
  const a = attention(task);
  const d = A.S.pendingDecision(id);
  const r = reportOf(task);
  // Where it stands: what it said or saved since its latest report when it has moved on (D127).
  const br = browsing(task);
  // Only a browser's place or a wait is said here: the agent's words are the transcript's, said once (D152).
  const detail = !finished(task) ? (br && browsingLine(br)) || "" : "";
  // D190: it holds Ducter's own browser (not the user's Chrome): its tab can be watched.
  const watchable = watchesBrowser(task, finished(task));
  // D217: it is using Ducter's phone: watch it from here (D220: in the workbench's Phone page).
  const phoning = !finished(task) ? A.S.onHand?.tasks.find((c) => c.taskId === id)?.phoning : undefined;
  // D633: when the outside thing ending was its last word, the head says that, not the report
  // it wrote while it still waited.
  const settled = finished(task) ? settledLine(task) : undefined;
  // #363: one that couldn't carry on after its question was answered: its cant says what stands,
  // never the question it had asked (it reads as still asking).
  const askedBefore = a === "failed" && !!cantOf(task) && r?.state === "needs_input";
  const [headline, fullLede] = settled ? [settled, ""] : finished(task) && r && !askedBefore ? splitOutcome(safe(r.summary)) : ["", ""];
  // D677: when a result card in the transcript already says this, the head keeps its one line.
  const lede = outcomeSaidBefore(task) ? "" : fullLede;
  const blocks = taskBlocks(task);
  const canSwitch = !!harnessOf(task) && !["dropped", "superseded"].includes(a);
  const stateWord = stateWordOf(task);
  const stood = isLent(task.card) ? "blocked" : a; // D1161: it waits for the person to be done with it there
  const stateSentence = stateSentenceOf(task);
  // D484: its pull request, one tap from the head while it is not finished (a finished one's
  // result has its own buttons).
  const pr = !finished(task) ? taskPr(task) : undefined;
  // D813: a subagent's own conversation opened from the tray stands in the transcript's place.
  const av = A.agentView?.taskId === id ? A.agentView : undefined;
  const agentJob: BgJob | undefined = av ? (task.card?.background?.jobs.find((j) => j.id === av.job) ?? { id: av.job, kind: "agent", title: "", at: task.openedAt ?? "", state: "unknown" }) : undefined;
  return (
    <>
      {tabs && (
        <Top
          back={t("nav.back")}
          // D813: one screen, one back: with a subagent's conversation open, the bar's back
          // returns to its task first (as the gesture, Esc and the page's own back row do).
          up={agentJob ? { label: cutAtWord(backName(task), 28) || t("task.unknown"), go: () => A.closeAgent() } : A.route.name === "task" && A.route.land === "page" ? { label: t("land.task.back"), go: () => A.landBack() } : undefined}
          own={phone}
          extra={
            compact ? (
              // D635: beside the conversation (and on every width from 700 up) the task has
              // one ⋯ menu for its secondary actions, never a row of icons; D679: its PR,
              // the one verb and the workbench before it.
              <>
                {!tight && <TaskHeadActs task={task} />}
                <TaskMenu task={task} state={stateSentence} />
              </>
            ) : (
              // D484: a phone's one-column bar keeps Share and 这个任务, each a 44-point target.
              <>
                <ShareButton task={task} state={stateSentence} />
                <PhoneMore task={task} canSwitch={canSwitch} />
              </>
            )
          }
        />
      )}
      {tabs && <PinTabs />}
      {/* D544: a task in rounds keeps who it is while its transcript is read. */}
      {task.card?.list ? <ListLine task={task} onOpen={benchShown.taskId === id ? undefined : () => openBenchAt(task, "list")} /> : <LoopLine task={task} scroller={scroller} />}
      <main class="scroll task-page" data-look={A.lookOf(task.card?.persona)} ref={scroller} onScroll={(e) => {
        const el = e.currentTarget;
        if (!scrollSettled.current && Math.abs(el.scrollTop - lastTop.current) > 4) {
          restore.current.done = true;
          scrollSettled.current = true;
        }
        if (scrollSettled.current) {
          scroll.current.following = stillFollowing(scroll.current.following, lastTop.current, el, hand.current?.on);
          syncTop(el);
          scheduleSave();
        } else {
          syncTop(el);
        }
        const far = !scroll.current.following && gapOf(el) > TASK_JUMP_GAP;
        if (far !== away) setAway(far);
        if (el.scrollTop < 400 && !agentJob) A.moreAtHead(id);
      }}>
        {agentJob ? (
          <AgentPage key={agentJob.id} task={task} job={agentJob} />
        ) : (
        <>
        <div class="task-head" data-hero={id}>
          {/* D542: the partner's mark at the title's size, inline before it, never a poster beside the
              page (what it waits for is the wait line's words). */}
          {!column && <span class="face">
            <Avatar size={28} state={faceOf(stood)} still={stillFace(stood)} who={A.nameOf(task.card?.persona)} wear={A.wearOf(task.card?.persona) ?? {}} />
          </span>}
          <div class="head-words">
            {/* Under its tab, which has the name, the head starts with where the task stands. */}
            {/* D1154: with the name in the bar over it, a task that waits has what it waits for as its title. */}
            <h1 class={column ? "sr" : undefined} title={safe(title(task))}>{safe(waitTitle ? heldFor(task) || storyOf(task).words : cutAtWord(shortTitle(title(task)), 90)) || t("task.unknown")}</h1>
            <TaskMeta task={task} stateLabel={stateWord} needs={stopIsYours(task)} placed={placed} />
            {/* D602: 结束任务 asks in place, one line under the meta line. */}
            <EndAsk task={task} />
            <RenameLine task={task} />
            {/* D261: what it waits for, always (its waiter, its reason, what it last reported, or
                that it stopped without saying), then when it looks again or since when it's quiet. */}
            {a === "blocked" && !isLent(task.card) && !heldStands(task) && !waitStands(task) && <p class="waitline">{storyOf(task).words}</p>}
            {/* D279: a wait of its own says when it comes back in the state and the watch card. */}
            {a === "blocked" && !isLent(task.card) && !heldStands(task) && !A.S.waiterFor(id) && taskNext(task) && <p class="waitnext">{taskNext(task)}</p>}
            {/* D679: a phone's one-column bar has no room for the PR: it stands here, its
                chip and its verb; wider, the bar carries them (TaskHeadActs), unless the bar is
                too narrow for them beside ‹, ⋯ and the fill (a foldable's half, useBarTight), and in a
                group's column, which has no bar of its own (D1154). */}
            {((!compact && !column && headPrs(task)) || ((tight || column) && (headPrs(task) || headVerb(task)))) && (
              <div class="head-pr">
                <PrChip task={task} />
                <TaskVerb task={task} />
              </div>
            )}
            {pr && !headPrs(task) && (
              <a class="pr-link" href={pr} target="_blank" rel="noopener">
                <PrMark />
                <span>{prNumber(pr) ? t("pr.open", prNumber(pr)) : t("pr.open.bare")}</span>
              </a>
            )}
          </div>
          {headline && <p class="headline">{headline}</p>}
        </div>
        {/* D1153: a task that comes back in rounds: its rhythm, its rounds, and its pause. */}
        {!task.card?.list && <FollowStrip task={task} />}
        {/* D426: the things of a many-things message this task does, each with its mark. */}
        <TaskAsks id={id} />
        {(detail || watchable || phoning) && (
          <div class={`outcome${watchable || phoning ? " watch-row" : ""}`}>
            {detail && <div class="said">{safe(detail)}</div>}
            {/* D190: the page it is working on, live, from here. */}
            {watchable && <Btn kind="secondary" size="sm" label={t("live.watch.title")} about={safe(title(task))} onClick={() => A.watchLive(id, liveSize())} />}
            {/* D220: in the workbench's Phone page, beside the task (the full-screen sheet without one). */}
            {phoning && <Btn kind="secondary" size="sm" label={t("phoneuse.watch")} about={safe(title(task))} onClick={() => (benchable(task) ? openBenchAt(task, "phone") : openPhone({ device: phoning.device, taskId: id, mode: "watch" }))} />}
          </div>
        )}
        {/* D235: it is using the person's apps: where, and 停下 / Stop. */}
        <ComputerLine task={task} />
        <HandsetLine task={task} />
        {/* D306: keep it in sight on the Lock Screen or in the notification shade. */}
        <AmbientLine task={task} />
        {finished(task) && (
          <div class="outcome">
            {lede && <div class="said">{lede}</div>}
            {r?.media?.length ? <MediaBlock media={r.media} side="task" ctx={{ kind: "task", taskId: id }} /> : null}
            {/* D685 (9): the PR the outcome's actions offer is the one place it stands; the proof
                line above them does not repeat it as a bare link (outcomeProof). */}
            <ProofLine task={task} evs={outcomeProof(task, resultEvidence(task))} />
            <SentLine task={task} />
            {a === "failed" && cantOf(task) ? (
              <CantStartView taskId={task.id} about={safe(title(task))} c={cantOf(task)!} />
            ) : heldBeside(task) ? ( // stopped by them: what to do is in the one row below, after its Continue
              a !== "failed" && <LookLine left={r?.look?.left} at={`task:${id}`} />
            ) : a === "failed" ? (
              // Didn't work (D76): try the same again, or tell it how; that opens its composer.
              <div class="btns">
                <Btn kind="primary" label={t("task.action.tell")} onClick={() => document.getElementById("composer-task")?.focus()} />
                <Btn kind="secondary" label={t("task.action.retry")} onClick={() => A.taskAction(id, "reopen")} />
              </div>
            ) : (
              <ResultActions task={task} inTask />
            )}
          </div>
        )}
        <PrNext task={task} />
        <WatchCard task={task} {...wakeTally(task)} titled={waitTitle} {...(finished(task) && !(a === "failed" && cantOf(task)) ? { acts: heldActs(task) } : {})} />
        <TryStrip task={task} />
        <FolderChangesView task={task} />
        <WhatItDid task={task} blocks={blocks} scroll={scroll} />
        {/* D609: the record's one line, under the last report; no card. */}
        {handoffStands(task.card?.handoff, taskInTurn(task), saidAt(task)) && <HandoffNote h={task.card!.handoff!} />}
        <OutsideActs task={task} />
        </>
        )}
      </main>
      {full && !column && !agentJob && <Locator task={task} scroller={scroller} onJump={() => { scroll.current.detach(); scheduleSave(); }} />}
      {away && !agentJob && (
        <div class="jump-dock">
          <button class="jump" aria-label={t("jump.latest")} title={t("jump.latest")} onClick={() => jumpToEnd(true)}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 2.5v11M3.5 9 8 13.5 12.5 9" />
            </svg>
          </button>
        </div>
      )}
      {/* D521: its agent's background work, over the composer. */}
      <BgTray taskId={id} bg={task.card?.background} harness={harnessOf(task)} openJob={agentJob?.id} />
      {agentJob ? (
        // D813: read only: where the composer stands, what this is and where to speak.
        <AgentFoot />
      ) : (
        <>
          <TaskFoot task={task} blocks={blocks} />
          {/* A pending ask sits over the composer, where the answer is typed (D152). */}
          {attention(task) === "dropped" ? null : d && !d.resolved ? (
            <div class="ask-dock">
              <DecisionCard d={d} taskId={id} inTask />
            </div>
          ) : (
            // D1221: the words this task wrote for an Auto wait for a Go: asked here too, where they came from.
            A.S.openDecisions()
              .filter((x) => x.keep?.words?.task === id)
              .slice(0, 1)
              .map((x) => (
                <div key={x.decisionId} class="ask-dock">
                  <DecisionCard d={x} inTask />
                </div>
              ))
          )}
          <Composer taskId={id} />
        </>
      )}
    </>
  );
}

// ---------- sheets ----------

export function Sheet({ children, label, frameClass, resetKey, onClose }: { children: preact.ComponentChildren; label: string; frameClass?: string; resetKey?: string; onClose?: () => void }) {
  // D290: it goes back down the way it came, and on a phone follows the finger down to close.
  const shut = () => (onClose?.(), (A.sheet = null), A.changed());
  const { sheet, body, scrim, close } = useSheetMotion(shut);
  // D644: Settings is a place, and every pane opens at its own head. The body is the one scroller
  // across the list and its pages; a list scrolled to its last row must not leave the next pane
  // opened half-way down (the full-height phone sheet made that certain).
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [resetKey]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <SheetFrame label={label} frameClass={frameClass} frame={sheet} body={body} scrim={scrim} onScrim={close}>
      {children}
      <Btn kind="secondary" class="sheet-close" label={t("sheet.close")} onClick={close} />
    </SheetFrame>
  );
}

function DecisionSheet({ id }: { id: string }) {
  const d = A.S.decisions.get(id);
  const answered = !!(d?.resolved || d?.pending);
  useEffect(() => {
    // Decided with one thumb: let the card settle, then get out of the way.
    if (!answered) return;
    const h = setTimeout(() => ((A.sheet = null), A.changed()), 1400);
    return () => clearTimeout(h);
  }, [answered]);
  if (!d) return <Sheet label={t("state.needs_you")}>{<div class="small">{t("conn.connecting")}</div>}</Sheet>;
  const task = d.taskId ? A.S.tasks.get(d.taskId) : undefined;
  return (
    <Sheet label={t("state.needs_you")}>
      <DecisionCard d={d} taskId={d.taskId} />
    </Sheet>
  );
}

// A segmented choice: flat, the chosen one on the surface with an ink hairline (no ledge, no pill).
// Options sit side by side while every label fits on one line; when they don't (a narrow phone,
// longer words in the other language), the options stack, one per row, and never spill.


const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** D322: where it lives and what it thinks with, one line under the name (the Mac's header). The
 *  Settings list's hero says the same, never an agent when none can be used. */
function partnerLede(): string {
  // D568: the partner you are talking with, thinking with its own agent when it has one.
  const own = A.speakerBrain(A.speakerFor());
  if (own) return A.homeName ? t("partner.header", A.homeName, harnessName(own.harness)) : "";
  const brain = A.brainNow ?? A.settings?.brain;
  // D435: its own agent held: who thinks meanwhile, or when it answers again.
  const held = brainHeld();
  if (A.homeName && held && brain) return held.waits ? (heldAt(held) ? t("partner.header.wait", A.homeName, heldAt(held)) : t(held.yours ? "partner.header.wait.yours" : "partner.header.wait.soon", A.homeName)) : t("partner.header.held", A.homeName, harnessName(brain.harness));
  return !A.homeName ? "" : noBrain() ? t("partner.header.none", A.homeName) : brain ? t("partner.header", A.homeName, harnessName(brain.harness)) : "";
}

/** D469 round 2: the Partner page's head in its own voice (partner.say): where it runs and what it thinks with; held or with nothing to think with, D435's and D322's lines. */
function partnerHead(): string {
  const own = A.speakerBrain(A.speakerFor());
  if (own && A.homeName) return t("partner.say", A.homeName, speakerThinks());
  const brain = A.brainNow ?? A.settings?.brain;
  if (!A.homeName || !brain || brainHeld() || noBrain()) return partnerLede();
  return t("partner.say", A.homeName, homeThinks() || harnessName(brain.harness));
}

function NameRow() {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // D568: the page speaks as the partner you are talking with: its name, its figure, its clay; the
  // name it renames is that partner's.
  const sp = A.speakerFor();
  const save = () => {
    const n = draft.trim();
    // D404: a new name is a moment worth one line in the partner's voice, under the name.
    if (n && n !== sp.name) A.setPartner(sp.id ?? DEFAULT_PARTNER, { name: n }), say("rename", t("said.rename", n));
    setEditing(false);
  };
  const lede = partnerHead();
  return (
    <>
      <div class="partner-head">
      <Avatar size={56} wear={sp.wear} who={sp.name} />
      {editing ? (
        <>
          <input
            class="name-input"
            value={draft}
            maxLength={24}
            aria-label={t("partner.rename")}
            autoFocus
            onFocus={(e) => (e.target as HTMLInputElement).select()}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.isComposing) save();
              if (e.key === "Escape") e.stopPropagation(), setEditing(false);
            }}
          />
          <Btn kind="primary" label={t("partner.rename")} onClick={save} />
          <Btn kind="text" label={t("partner.rename.cancel")} onClick={() => setEditing(false)} />
        </>
      ) : (
        <>
          {/* D582: 改名字 beside the name, as on the Mac: at the right edge it took a column and
              squeezed where it lives and what it thinks with into four short lines on a phone. */}
          <span class="grow">
            <span class="partner-name">
              <h2>{sp.name}</h2>
              {A.settings && <Btn kind="text" size="sm" label={t("partner.rename")} onClick={() => (setDraft(sp.name), setEditing(true))} />}
            </span>
            {lede && <small>{keepClauses(lede)}</small>}
          </span>
        </>
      )}
      </div>
      <Said k="rename" />
    </>
  );
}

/** D292: 跟着我 / Follow me, the common languages by their own names, then 其他语言… / Other language… */
const TALK_OTHER = "other";
export function talkOptions(current: string): { v: string; label: string }[] {
  const common = LANGUAGES.filter((l) => l.common).map((l) => l.tag);
  const opts = [{ v: "auto", label: t("partner.talk.auto") }, ...common.map((tag) => ({ v: tag, label: autonym(tag) }))];
  // A language chosen under Other stays in the list, selected, by its own name.
  if (current !== "auto" && !common.includes(current)) opts.push({ v: current, label: autonym(current) });
  return [...opts, { v: TALK_OTHER, label: t("partner.talk.other") }];
}

/** Issue #340: 我用的语言 / Languages I write in: Guess from what I write, the person's own, the
 *  common ones by their own names, then the rest under More languages. */
const LANGS_AUTO = "auto";
export function langsOptions(tags: readonly string[]): { v: string; label: string; head?: string }[] {
  // Another form of one of theirs comes next (Português (Brasil) beside Português), where a tick finds it.
  const head = (tag: string) => tag.split("-")[0];
  const near = LANGUAGES.filter((l) => !tags.includes(l.tag) && tags.some((x) => head(x) === head(l.tag))).map((l) => l.tag);
  const listed = [...tags, ...near];
  const common = LANGUAGES.filter((l) => l.common && !listed.includes(l.tag)).map((l) => l.tag);
  const rest = LANGUAGES.filter((l) => !l.common && !listed.includes(l.tag)).map((l) => l.tag);
  return [
    { v: LANGS_AUTO, label: t("partner.langs.auto") },
    ...listed.map((tag) => ({ v: tag, label: autonym(tag) })),
    ...common.map((tag) => ({ v: tag, label: autonym(tag) })),
    ...rest.map((tag, i) => ({ v: tag, label: autonym(tag), ...(i === 0 ? { head: t("partner.langs.more") } : {}) })),
  ];
}

/** The languages as one list of names in this interface's separator: Português (Brasil)、English. */
export const langsShown = (tags: readonly string[]) => tags.map((tag) => autonym(tag)).join(t("acct.sep"));

function LangsRow() {
  const s = A.settings;
  const y = s?.languages;
  if (!s || !y) return null; // a home before issue #340
  const inferred = y.by === "inferred";
  const tags = y.tags.length ? y.tags : [A.L.lang];
  const toggle = (v: string) => {
    if (v === LANGS_AUTO) {
      if (!inferred) A.setSettings({ languages: [] }), say("langs", t("said.langs.auto"));
      return;
    }
    const next = tags.includes(v) ? tags.filter((x) => x !== v) : [...tags, v];
    if (!next.length) return; // at least one: the last one stays
    A.setSettings({ languages: next });
    say("langs", t("said.langs", langsShown(next)));
  };
  return (
    <div class="set-item talk-row langs-row">
      <span class="grow">
        <b>{t("settings.langs.row")}</b>
        {inferred && <small>{t("partner.langs.guess")}</small>}
      </span>
      <span class="pick">
        <MultiSelect label={t("settings.langs.row")} shown={langsShown(tags)} values={inferred ? [LANGS_AUTO, ...tags] : tags} options={langsOptions(tags)} onToggle={toggle} />
      </span>
    </div>
  );
}

function TalkSettings() {
  const s = A.settings;
  const [other, setOther] = useState(false);
  if (!s) return null;
  const pick = (language: string) => (setOther(false), A.setSettings({ language }));
  return (
    <section class="set">
      <h3>{t("partner.talk.title")}</h3>
      <div class="set-card">
        {/* research/118: one choice at the row's right edge, as the Mac's pop-up, not fourteen rows. */}
        <div class="set-item talk-row">
          <span class="grow">
            <b>{t("settings.talk.row")}</b>
            {/* D445: the picker says which language; its voice shows under the title. */}
            <TalkSample language={other ? "" : s.language} />
          </span>
          <span class="pick">
            <Select
              label={t("settings.talk.row")}
              value={other ? TALK_OTHER : s.language}
              options={talkOptions(s.language).map((o) => ({ v: o.v, label: o.label }))}
              onPick={(v) => (v === TALK_OTHER ? setOther(true) : pick(v))}
            />
          </span>
        </div>
        {other && (
          <div class="set-item talk-other">
            <div class="acct-field own-pick">
              <span class="small">{t("partner.talk.other.label")}</span>
              <Select
                label={t("partner.talk.other.label")}
                value=""
                placeholder={t("partner.talk.other.pick")}
                options={LANGUAGES.filter((l) => !l.common).map((l) => ({ v: l.tag, label: l.name }))}
                onPick={pick}
              />
            </div>
          </div>
        )}
        <LangsRow />
      </div>
      <Said k="langs" />
    </section>
  );
}

/** D413: 不用问我的 / Without asking and 要不要先问 live on 伙伴 through Batch B's More tier
 *  (partner-story.tsx MoreTier); this file keeps the panes' ledes. */

/** D468: the day's half hours, 24-hour, as the Mac's quiet-hours pills; an odd time someone set elsewhere stays listed. */
export function halfHours(cur: string): { v: string; label: string }[] {
  const out: string[] = [];
  for (let m = 0; m < 24 * 60; m += 30) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  if (cur && !out.includes(cur)) out.push(cur), out.sort();
  return out.map((v) => ({ v, label: v }));
}

function NotifySettings() {
  const s = A.settings;
  // D445: the page's shape while it reads, as To-do sources and Chat apps (D432), never a bare line.
  if (!s) return <Waiting text={t("conn.connecting")} />;
  const quiet = s.quiet;
  const setQuiet = (start: string, end: string) => (A.setSettings({ quiet: { start, end, tz: quiet?.tz ?? tz() } }), say("notify", t("said.quiet", start, end)), cheer());
  return (
    <>
      {/* D445: the notification itself, live with every choice below (D43: shown, not explained). */}
      <NotifyPreview />
      <section class="set">
        <h3>{t("partner.notify.title")}</h3>
        <div class="set-card">
        {/* D720 (setpolish-web): on, the switch is its title alone: the pane's lede says what a
            notification is, and the preview above says quiet hours with their times. Off, it says where
            things wait instead. */}
        {/* Settings P1: on while this browser can't ring yet, the row never reads On: it says this device
            doesn't ring yet (这台手机 says 这台电脑 or 这台 iPad where it is one), with 打开 / Turn on at its
            right edge; no separate group at the foot. */}
        {s.notify && pushOffered() ? (
          <div class="set-row notify-here">
            <span class="grow">
              <b>{t("partner.notify.on")}</b>
              <small>{t("notify.here.silent")}</small>
            </span>
            <Btn
              kind="primary"
              size="sm"
              label={t("notify.here.on")}
              about={t("partner.notify.on")}
              onClick={async () => {
                A.push = await turnOnPush();
                A.changed();
              }}
            />
          </div>
        ) : (
          <Toggle label={t("partner.notify.on")} help={s.notify ? undefined : t("partner.notify.off.note")} checked={s.notify} onChange={(notify) => (A.setSettings({ notify }), cheer())} />
        )}
        {s.notify && <Toggle label={t("partner.quiet")} checked={!!quiet} onChange={(on) => (A.setSettings({ quiet: on ? { start: "23:00", end: "08:00", tz: tz() } : null }), say("notify", on ? t("said.quiet", "23:00", "08:00") : t("said.quiet.off")), cheer())} />}
        {s.notify && quiet && (
          // D468: the hours as the Mac's (D445): a row titled 时间段, two pills of the half hours at its right edge,
          // 24-hour in every language; never the browser's own time field.
          <div class="quiet-range">
            <b>{t("partner.quiet.hours")}</b>
            <span class="pick">
              <Select label={t("partner.quiet")} value={quiet.start} options={halfHours(quiet.start)} onPick={(v) => setQuiet(v, quiet.end)} />
            </span>
            <span class="to">{t("partner.quiet.to")}</span>
            <span class="pick">
              <Select label={`${t("partner.quiet")} ${t("partner.quiet.to")}`} value={quiet.end} options={halfHours(quiet.end)} onPick={(v) => setQuiet(quiet.start, v)} />
            </span>
          </div>
        )}
        </div>
        <Said k="notify" />
      </section>
      {/* D165: the chips, once there is something to watch; said here only (D432). */}
      {((s.proactive && s.proactiveBy !== "default") || !!A.connections?.length) && (
        <ProactiveChips>
          <QuietDay />
        </ProactiveChips>
      )}
      <section class="set">
        <h3>{t("partner.default.title")}</h3>
        <div class="set-card">
          <GRow cls="flat" title={t("partner.default.line")} line={t("partner.default.note")}>
            <Seg
              label={t("partner.default.line")}
              value={s.defaultAfterMin}
              options={[10, 30, 60, 120].map((v) => ({ v, label: v < 60 ? t("partner.default.min", v) : t("partner.default.hour", v / 60) }))}
              onPick={(defaultAfterMin) => (A.setSettings({ defaultAfterMin }), say("default", t("said.default", defaultAfterMin < 60 ? t("partner.default.min", defaultAfterMin) : t("partner.default.hour", defaultAfterMin / 60))), cheer())}
            />
          </GRow>
        </div>
        <Said k="default" />
      </section>
      {s.notify && <PhonePush />}
    </>
  );
}

/** A small clay mailbox (the prototype's look, design/connectors.md §9): no flag, the lid shows the source. */
function Mailbox(p: { source: "oomol" | "self" | "mcp" | "oo"; big?: boolean }) {
  const body = p.source === "oomol" || p.source === "oo" ? "var(--accent)" : p.source === "self" ? "var(--working-dot)" : "var(--ink-muted)";
  return (
    <svg class="mailbox" width={p.big ? 36 : 30} height={p.big ? 58 : 46} viewBox="0 0 52 84" aria-hidden="true">
      <ellipse cx="26" cy="80" rx="12" ry="3.5" fill="rgba(70,46,20,.25)" />
      <rect x="22" y="44" width="8" height="37" rx="3" fill="var(--line-2)" />
      <path d="M6 46 V26 a20 18 0 0 1 40 0 V46 Z" fill={body} />
      <path d="M6 46 h40" stroke="rgba(0,0,0,.22)" stroke-width="3" stroke-linecap="round" />
      <path d="M10 44 V28 a16 14 0 0 1 32 0 V44 Z" fill="var(--surface)" opacity=".92" />
      <rect x="15" y="27" width="22" height="15" rx="2.5" fill={body} />
      <path d="M15.5 28l10.5 8 10.5-8" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="2" stroke-linejoin="round" />
      <path d="M12 12 q6 -5 14 -5" stroke="rgba(255,255,255,.55)" stroke-width="3" stroke-linecap="round" fill="none" />
    </svg>
  );
}

// OOMOL Hosted (research/44): the address the user meets (the server turns it into its MCP
// endpoint, /v1/mcp), where a key is made, and where accounts are connected to OOMOL.
const HOSTED_URL = "https://connector.oomol.com";
const OOMOL_KEY_PAGE = "https://console.oomol.com/api-key";
const OOMOL_ACCOUNTS = "https://console.oomol.com/app-connections";

/** A refusal, in the failed look (D158): never the done look. A refused OOMOL key offers a new one. */
function AcctRefusal(p: { reason: string; hosted: boolean }) {
  return (
    <div class="acct-refusal" role="alert">
      <span class="acct-refusal-mark" aria-hidden="true">
        !
      </span>
      <span class="grow">{t(`acct.err.${p.reason}`)}</span>
      {p.hosted && p.reason === "unauthorized" && (
        <a class="btn secondary sm" href={OOMOL_KEY_PAGE} target="_blank" rel="noopener noreferrer">
          <span class="lbl">{t("acct.key.get")}</span>
        </a>
      )}
    </div>
  );
}

/** The one tap (D122): the user's oo is signed in. What Ducter will read, literally; where mail passes; one button. */
function OoOffer(p: { oo: OoDetect }) {
  const apps = p.oo.apps;
  return (
    <div class="acct-offer">
      <div class="acct-offer-head">
        <Mailbox source="oo" big />
        <div class="grow">
          <div class="acct-name">{t("acct.oo.title")}</div>
          <div class="small sub">{t("acct.oo.lede")}</div>
        </div>
      </div>
      {!apps ? (
        <div class="small sub">{t("acct.oo.loading")}</div>
      ) : !apps.length ? (
        <div class="small sub">{t("acct.oo.empty")}</div>
      ) : (
        <ul class="acct-offer-apps">
          {apps.map((a) => (
            <li key={a.service}>
              <b>{a.title}</b>
              <span>{a.accounts.join(t("acct.sep"))}</span>
            </li>
          ))}
        </ul>
      )}
      <div class="small sub">{t("acct.oo.where")}</div>
      {!!apps?.length && (
        <div>
          <Btn kind="primary" label={A.connecting ? t("acct.oo.using") : t("acct.oo.use")} disabled={A.connecting} onClick={() => A.useOoConnection()} />
        </div>
      )}
    </div>
  );
}

/** 它能看的账号 / Accounts it can read (D96): the user's OpenConnector, hosted or self-hosted, or another MCP server. */
function Accounts() {
  const [adding, setAdding] = useState(false);
  const [where, setWhere] = useState<"oomol" | "self" | "mcp">("oomol");
  const [url, setUrl] = useState(HOSTED_URL);
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false); // the key shows as typed
  const [noKey, setNoKey] = useState(false); // OOMOL Hosted checked with no key: said on the field, nothing sent
  const [how, setHow] = useState(false); // How to connect: the setup steps behind a fold
  useEffect(() => {
    if (!A.connections) A.askConnections();
  }, []);
  useEffect(() => {
    // A connection arrived: close the form and drop the typed token.
    if (adding && !A.connecting && !A.connRefusal && A.connections?.some((c) => c.url.startsWith(url.replace(/\/+$/, "")))) setAdding(false), setToken(""), setShow(false);
  }, [A.connections?.length, A.connecting]); // the answer comes after the new list: close then
  const list = A.connections;
  const oo = A.oo;
  // D122: oo signed in makes the one tap the default; the address-and-key form steps back.
  const usedOo = !!list?.some((c) => c.via === "oo");
  const offer = !!oo?.account && !usedOo;
  const pick = (w: "oomol" | "self" | "mcp") => {
    setWhere(w);
    setNoKey(false);
    A.connRefusal = undefined;
    setUrl(w === "oomol" ? HOSTED_URL : w === "self" ? "http://localhost:3000" : "");
  };
  const hosted = where === "oomol";
  const check = (e?: Event) => {
    e?.preventDefault();
    const address = hosted ? HOSTED_URL : url.trim();
    // A pasted key often brings a space or a line break along.
    const key = token.replace(/\s+/g, "");
    if (A.connecting || !address) return;
    if (hosted && !key) return void (setNoKey(true), (A.connRefusal = undefined), A.changed());
    setNoKey(false);
    A.addConnection(address, key);
  };
  const refusal = A.connRefusal && A.connRefusal !== "no_key" ? A.connRefusal : undefined;
  const showNoKey = noKey || (adding && A.connRefusal === "no_key");
  // D289: with a source, 发现了就说, a group per source and the add row at the end of them, then
  // 打电话 / Phone calls; every group in the same flow.
  if (list?.some((c) => !c.phone) && !adding && !offer)
    return (
      <SourceCards
        list={list}
        add={
          <>
            <div class="set-card">
              <AddRow label={t("acct.add.title")} help={t("acct.add.line")} onClick={() => setAdding(true)} />
            </div>
            {refusal && <AcctRefusal reason={refusal} hosted={false} />}
            <BrowserSignIn />
          </>
        }
        after={<LibraryTiles />}
      />
    );
  return (
    <section class="set accounts">
      <h3>{t("acct.title")}</h3>
      <div class="small sub">{t("acct.lede")}</div>
      {offer && <OoOffer oo={oo!} />}
      {!offer && oo?.selfHosted && !usedOo && (
        <div class="acct-oo">
          <Btn kind="secondary" label={t("acct.oo")} disabled={A.connecting} onClick={() => A.useOoConnection()} />
          <div class="small sub">{t("acct.oo.note", oo.selfHosted.url)}</div>
        </div>
      )}
      {!adding ? (
        offer ? (
          <button class="qlink" onClick={() => setAdding(true)}>
            {t("acct.manual")}
            <Chev />
          </button>
        ) : (
          <div class="set-card">
            <AddRow label={t("acct.add")} help={list && !list.length ? t("acct.none") : undefined} onClick={() => setAdding(true)} />
          </div>
        )
      ) : (
        <form class="acct-form" onSubmit={check} noValidate>
          <Seg label={t("acct.where")} value={where} options={(["oomol", "self", "mcp"] as const).map((v) => ({ v, label: t(`acct.where.${v}`) }))} onPick={pick} />
          <div class="small sub">{t(`acct.where.${where}.note`)}</div>
          {hosted ? (
            // D158: OOMOL Hosted has one address, so no address field; three steps, each with its page.
            <ol class="acct-steps">
              <li>
                <span>{t("acct.step.oomol.1")}</span>
                <a class="qlink" href={OOMOL_ACCOUNTS} target="_blank" rel="noopener noreferrer">
                  {t("acct.connect.oomol")}
                  <Chev />
                </a>
              </li>
              <li>
                <span>{t("acct.step.oomol.2")}</span>
                <a class="btn secondary sm" href={OOMOL_KEY_PAGE} target="_blank" rel="noopener noreferrer">
                  <span class="lbl">{t("acct.key.get")}</span>
                </a>
              </li>
              <li>
                <span>{t("acct.step.oomol.3")}</span>
              </li>
            </ol>
          ) : (
            <label class="acct-field">
              <span class="small">{t("acct.address")}</span>
              <input id="acct-url" type="url" inputMode="url" autoComplete="off" spellcheck={false} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
            </label>
          )}
          <div class="acct-field">
            <label class="small" for="acct-token">
              {t("acct.key")}
            </label>
            <div class="acct-key">
              <input
                id="acct-token"
                class={showNoKey ? "wrong" : undefined}
                type={show ? "text" : "password"}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellcheck={false}
                enterKeyHint="go"
                aria-invalid={showNoKey}
                aria-describedby={showNoKey ? "acct-nokey" : undefined}
                value={token}
                onInput={(e) => {
                  setToken((e.target as HTMLInputElement).value);
                  if (noKey) setNoKey(false);
                }}
              />
              <button type="button" class="qlink" aria-pressed={show} onClick={() => setShow(!show)}>
                {t(show ? "acct.key.hide" : "acct.key.show")}
              </button>
            </div>
            {showNoKey && (
              <div id="acct-nokey" class="small warn" role="alert">
                {t("acct.err.no_key")}
              </div>
            )}
          </div>
          {refusal && <AcctRefusal reason={refusal} hosted={hosted} />}
          {!hosted && (
            <>
              <button type="button" class="qlink" aria-expanded={how} onClick={() => setHow(!how)}>
                {t(how ? "acct.how.hide" : "acct.how")}
                <Chev />
              </button>
              {how && <div class="small sub steps">{t(`acct.how.${where}`)}</div>}
            </>
          )}
          <div class="row">
            <button type="submit" class="btn primary" disabled={A.connecting || (!hosted && !url.trim())}>
              <span class="lbl">{A.connecting ? t("acct.checking") : t("acct.check")}</span>
            </button>
            <Btn kind="text" label={t("acct.cancel")} onClick={() => (setAdding(false), setToken(""), setNoKey(false), (A.connRefusal = undefined))} />
          </div>
        </form>
      )}
      {!adding && refusal && <AcctRefusal reason={refusal} hosted={false} />}
      {/* D955: a server that signs in on its own page, right under where it was added. */}
      <BrowserSignIn />
      <div class="small sub acct-honest">{t("acct.honest")}</div>
      <Said k="acct-stop" />
      <Said k="acct-added" />
      {/* D847: the three source tiles follow the accounts, before calls. */}
      <LibraryTiles />
      {/* D193, D289: calls are their own section, in the same flow. */}
      {list && <CallsSection list={list} />}
    </section>
  );
}

/** Settings P1: this browser could ring but isn't asked yet; Notifications' first row offers 打开. */
const pushOffered = () => A.push === "off" && !!A.me?.push.publicKey && (!inApp() || !!A.me.push.apns);

/** This phone's own notifications: what they cover, a test, or why it can't ring. Turning them on
 *  here is the first row's (pushOffered), so off with nothing to say draws no group at all. */
function PhonePush() {
  const [push, setPush] = useState<{ done: boolean } | null>(null);
  useEffect(() => {
    void A.api.call<{ done: boolean }>("api/push/settings").then((r) => r.data && setPush(r.data));
  }, [A.push]);
  if (A.push === "off" && !(inApp() && !A.me?.push.apns)) return null;
  return (
    <section class="set">
      <h3>{t("settings.phone")}</h3>
      {A.push === "ios-install" && <div class="hint">{t("notify.ios")}</div>}
      {A.push === "unsupported" && <div class="hint">{t(unsupportedKey())}</div>}
      {inApp() && A.push === "off" && !A.me?.push.apns && <div class="hint">{t("notify.app.nokey")}</div>}
      {inApp() && A.push === "on" && appPush.why && <div class="hint">{t(appPush.why === "relay" ? "notify.app.relaydown" : appPush.why === "update" ? "notify.app.update" : "notify.app.nokey")}</div>}
      {inApp() && A.push === "on" && !appPush.why && A.me?.push.relay === "unreachable" && <div class="hint">{t("notify.app.relaydown")}</div>}
      {A.push === "denied" && <div class="hint">{t("notify.denied")}</div>}
      {A.push === "on" && (
        <>
          <Toggle
            label={t("notify.done")}
            help={t("notify.enabled")}
            checked={push?.done ?? false}
            onChange={async (done) => {
              const r = await A.api.call<{ done: boolean }>("api/push/settings", { method: "POST", body: { done } });
              if (r.data) setPush(r.data);
            }}
          />
          {inApp() && A.me?.push.apnsVia === "relay" && <div class="small sub">{t("notify.app.private")}</div>}
          <div class="btns end">
            <Btn
              kind="text"
              label={t("notify.off")}
              onClick={async () => {
                A.push = await disablePush(A.api);
                A.changed();
              }}
            />
            <Btn
              kind="secondary"
              label={t("notify.test")}
              onClick={async () => {
                const r = await A.api.call<{ relay?: string }>("api/push/test", { method: "POST" });
                A.toast(r.status === 200 ? t("notify.test.sent") : r.data?.relay === "unreachable" ? t("notify.app.relaydown") : t("result.action.failed", String(r.status)));
              }}
            />
          </div>
        </>
      )}
    </section>
  );
}

/** 这台手机 / This phone: its own language and how Details show. */
function PhoneSettings() {
  return (
    <>
    {/* D445: Look and sound's preview stage, as the Mac's: a choice here shows at once. */}
    <LookPreview />
    {/* D673: the installed themes, Pebble first, 换回 Pebble always one tap away. */}
    <LookThemes onWear={cheer}>
      <PaperRow />
      <DensityRow />
    </LookThemes>
    {/* D857: the second card has its heading, as the Mac's 语言和对话 group. */}
    <section class="set">
      <h3>{t("settings.lang.group")}</h3>
      {/* D720 (setpolish-web): its choices share one column, so their tracks line up. */}
      <div class="set-card choice-col">
        <GRow cls="flat" title={t("settings.lang.title")} line={t("settings.lang.help")}>
          <Seg label={t("settings.lang.title")} value={A.uiLang} options={(["auto", "zh", "en"] as const).map((v) => ({ v, label: t(`settings.lang.${v}`) }))} onPick={(v) => (A.setUiLang(v), cheer())} />
        </GRow>
        <GRow cls="flat" title={t("settings.details.title")} line={t("settings.details.note")}>
          <Seg label={t("settings.details.title")} value={A.details} options={(["folded", "shown"] as const).map((v) => ({ v, label: t(`settings.details.${v}`) }))} onPick={(v) => (A.setDetails(v), cheer())} />
        </GRow>
        <VoiceSettings />
        {/* D342: inside the Android app, its own version and 检查更新. */}
        <AppUpdateRow />
      </div>
      {/* D432: the page's title (这台手机 / 这台电脑) already says whose look this is: no note under the card. */}
    </section>
    </>
  );
}


/** A section's art: its clay picture, or for 和你的其他 agent 通信 two of the person's agents' coins (D257). */
function SectionArt({ art, size }: { art: string; size: number }) {
  if (art === "notebook") return <Notebook size={size} />;
  // D568: 伙伴's row is the partner you are talking with, as the page it opens is.
  if (art === "idle") {
    const sp = A.speakerFor();
    return <Stone look={sp.wear.look ?? "sand"} figure={sp.wear.figure} size={size} who={sp.name} />;
  }
  if (art === "coins")
    return (
      <span class="set-coins" style={{ width: size, height: size }} aria-hidden="true">
        <Coin harness="claude-code" size={Math.round(size * 0.68)} />
        <Coin harness="codex" size={Math.round(size * 0.68)} />
      </span>
    );
  return <img src={`app/art/${art}.webp`} alt="" width={size} height={size} />;
}

/** D257: the Memory row says a Nowledge Mem update in the highlight's ink, as 你的设备 does (D224). */
function memWaiting(): string {
  const k = memBadge(memUpdate(A.bridge));
  return k ? t(k) : "";
}

/** D224: the Settings list's 你的设备 row says how many updates wait, in the highlight's ink (D213), or what is under way. */
function updatesWaiting(): string {
  const v = A.updateAll;
  if (v?.plan && !v.plan.finishedAt && !v.plan.supersededBy) return t(v.plan.items.length === 1 ? "upall.running.one" : "upall.running");
  const n = v?.offer.length ?? 0;
  return n ? t(n === 1 ? "upall.title.one" : "upall.title", n) : "";
}

/** Settings (D150): the same sections as the Mac's rail. Below 1000 it is a list; a tap pushes its
 *  page. From 1000 (D754, Batch A) it is the Mac's place: the rail on the left (找设置 first,
 *  the panes in the Mac's order, 概览 first), the pane beside it, no dimmed app behind. */
export function SettingsSheet() {
  useEffect(() => {
    if (!A.settings && A.S.welcomed) A.send({ t: "settings" });
  }, []);
  const page = (A.sheet?.kind === "settings" && A.sheet.page) || "";
  const go = (p: SettingsPage) => ((A.sheet = { kind: "settings", page: p }), A.changed());
  const close = () => ((A.sheet = null), A.changed());
  // D290: the list comes back from the leading side, as a pushed page's way back.
  const was = useRef(page);
  const popped = !page && was.current !== "";
  useEffect(() => void (was.current = page), [page]);
  const sec = SECTIONS.find((x) => x.page === page);
  // D754 (Batch A): from 1000 Settings is a place with the Mac's rail; below, the phone's list.
  const wide = useRoomy(SETTINGS_PAGE);
  // D311: a device's card pushed inside 你的设备 brings its own ‹ 你的设备, the one way back shown.
  const [dev, setDev] = useState<string | null>(null);
  // D1211: a move that stopped before it began opens where its address was typed. Before the page shows: a tap as it comes is kept.
  useLayoutEffect(() => setDev(page === "devices" && MV.step === "where" ? MOVE_PANE : null), [page]);
  // D611: a New task clone line opens that computer's folder row (its card in Your devices).
  useEffect(() => {
    if (!A.folderFocus) return;
    setDev(`dev:${A.folderFocus}`);
    A.folderFocus = undefined;
  }, [page, A.folderFocus]);
  const devPushed = page === "devices" && deviceCardShown(dev);
  // D663: ⌘F in Settings is 找设置 / Find a setting, from the list or any pane.
  useEffect(() => {
    const k = (e: KeyboardEvent) => void setFindKey(e, go);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <Sheet label={t("settings.title")} frameClass="settings-sheet" resetKey={page || "overview"}>
      {wide && <SettingsRail page={page} go={go} close={close} />}
      {!sec ? (
        <div class={`set-page${popped ? " popped" : ""}`} key="list" data-page="overview">
          {!wide && (
            <>
              {/* D644 amendment: a full-height Settings is a place, not a glance; the list's way back
                  is the conversation, the panes' is 设置. Hidden on a wide sheet, where the rail's own
                  back and a tap outside close, and the list keeps its one title. */}
              <button class="set-back list-back" onClick={close} aria-label={t("nav.conversation")}>
                <span class="back-chev" aria-hidden="true">
                  <Chev back />
                </span>
                {t("nav.conversation")}
              </button>
              <h2>{t("settings.title")}</h2>
              {/* D663: 找设置 / Find a setting, under the title; with words, what they find stands in
                  place of the brief and the list, each a setting (never a pane). */}
              <SetFindBox />
            </>
          )}
          {SF.q.trim() ? (
            <>
              {/* D870: from 1000 the field is in the rail, so what it finds stands under its own
                  title, as on the Mac (a phone has the field right above it). */}
              {wide && <h2 class="set-title">{t("setfind.field")}</h2>}
              <SetFindResults art={(p) => <SectionArt art={SECTIONS.find((x) => x.page === p)!.art} size={32} />} />
            </>
          ) : (
          <>
          {/* D469, D754: the partner's brief (what needs you first, the fact lines from 1000
              where the rail is the list), then the panes. Nothing else sits between. */}
          <SetBrief go={go} />
          {!wide && (
          <div class="set-card set-list">
            {/* D469: the brief replaced the partner's hero, so the partner is a row of the list again. */}
            {SECTIONS.filter((x) => x.page !== "peers" || peersPageShown()).map((x) => (
              <button class="set-row" key={x.page} data-page={x.page} onClick={() => go(x.page)}>
                <SectionArt art={x.art} size={40} />
                <span class="grow">
                  <b>{t(x.page === "peers" ? "settings.short.peers" : x.title)}</b>
                  {/* D720 (setpolish-web): kept as a row's line is, so 「Claude / Code」 never splits. */}
                  {x.page === "partner" ? <small>{keepClauses(partnerLede() || t("settings.list.partner"))}</small> : x.page === "devices" && updatesWaiting() ? <small class="update">{updatesWaiting()}</small> : x.page === "memory" && memWaiting() ? <small class="update">{memWaiting()}</small> : x.page === "memory" && memLasting() ? <small>{keepClauses(memLasting())}</small> : <small>{keepClauses(t(`settings.list.${x.page}`))}</small>}
                </span>
                <Chev />
              </button>
            ))}
          </div>
          )}
          <SetFoot />
          </>
          )}
        </div>
      ) : (
        <div class="set-page pushed" key={page} data-page={page}>
          <SetLanding page={page} />
          {!devPushed && (
            <>
              <button class="set-back" onClick={() => go("")} aria-label={t("settings.back")}>
                <span class="back-chev" aria-hidden="true">
                  <Chev back />
                </span>
                {t("settings.back")}
              </button>
              <h2 class="set-title">
                {/* Settings sweep 2: every pane's title has its art, the partner's too (it was the one
                    pane without, D322); the head under it is the partner at its own size. */}
                <SectionArt art={sec.art} size={32} />
                {t(sec.title)}
              </h2>
              {/* D459: every pane's lede under its title, in one place, as on the Mac (memory, notifications and
                  accounts had none on the web; Agent messaging drew its own). */}
              {/* D469: the partner says what is true here, in its voice; what needs you here follows. */}
              {page !== "partner" && <PaneSays page={page} />}
            </>
          )}
          {page === "partner" && (
            <>
              {/* Batch B: the pane in three tiers. Top, everyone: the partner, 伙伴们 (several), then
                  回你用的语言. Thinks and does: one card each, collapsed to its state line, the row the
                  act; the quota is said once, on 做事的's row. More: the agent-only rows, one OpenRow
                  each, hidden until an agent is signed in. Adding another agent comes after; 伙伴们 at
                  the foot for one partner (D500). */}
              <NameRow />
              {/* D309: 伙伴们 / Your partners, on a home that offers more than one; first when there are several (D500). */}
              <PartnersSection at="top" />
              {/* D292: 回你用的语言 / Replies in, with the languages the person writes in. */}
              <TalkSettings />
              {/* D322: one story: what it thinks with, who does the tasks, adding another AI (a key too), then the hand-off (D297). */}
              <ThinksSection />
              {/* D591, D754: where the week's allowance went, under the thinks group, its shares
                  in words (占 / took) so they can't read as quota left. */}
              <UsageWeek />
              <TasksSection />
              {/* Batch B: 更多 / More — the rows for a home with its own AI agents (rules, new-task
                  defaults, the hand-off, records, trust, the agents' hand-over); hidden until then. */}
              <MoreTier peers={peersPageShown()} />
              <AddSection />
              {/* D500: with one partner, adding another is the page's last group. */}
              <PartnersSection at="foot" />
            </>
          )}
          {page === "memory" && <MemoryPage />}
          {page === "peers" && <PeersPage />}
          {page === "notify" && <NotifySettings />}
          {page === "accounts" && <Accounts />}
          {page === "todos" && <TodoSourcesSettings />}
          {page === "import" && <ImportSettings />}
          {page === "chats" && <ChatAppsSettings />}
          {page === "autofill" && <AutofillSettings />}
          {page === "devices" && <DevicesSection open={dev} setOpen={setDev} />}
          {page === "phone" && <PhoneSettings />}
          {page === "plugins" && <PluginsSettings />}
        </div>
      )}
    </Sheet>
  );
}

/** The wide Settings' rail (D754, Batch A: the Mac's `settingsRail`, settings.go): the way
 *  back to the conversation, the title, 找设置 / Find a setting, then the panes in the Mac's order —
 *  概览 / Overview first — the chosen one standing on the knob, and the version quietly at its foot.
 *  The row states the list carries (updates waiting, a Nowledge Mem update) badge the same tabs. */
function SettingsRail({ page, go, close }: { page: SettingsPage; go: (p: SettingsPage) => void; close: () => void }) {
  // 概览's clay is the home computer's, as the Mac's rail tab (settings.go's tabIcon); deviceArt
  // names the file as `app/art/….webp`, which SectionArt's own `app/art/` prefix would double.
  const home = A.devices?.find((d) => d.home);
  const homeArt = home ? deviceArt(home).replace(/^app\/art\//, "").replace(/\.webp$/, "") : HOME_SECTION.art;
  // Settings P1: the open pane is always listed, so its tab is lit (Agent messaging opened by a
  // link before an agent can use it stood with no tab chosen at 1000).
  const rows = [{ ...HOME_SECTION, art: homeArt }, ...SECTIONS.filter((x) => x.page !== "peers" || peersPageShown() || page === "peers")];
  const found = rows.findIndex((x) => (x.page || "") === (page || ""));
  const at = Math.max(0, found);
  // D851: while Find a setting's rows stand in the pane, 概览 isn't lit (the pane isn't it);
  // a tap on 概览 puts the words away and shows it, as any other tab shows its pane.
  // D855: a pane reached by a link whose tab isn't in the rail (Agent messaging before an agent
  // can use it) lights no tab either; the knob fell back on 概览.
  const finding = (!page && !!SF.q.trim()) || found < 0;
  const badge = (p: string) => (p === "memory" ? memWaiting() : p === "devices" ? updatesWaiting() : "");
  // In a short window the chosen tab may be out of the list's sight: brought in as it is chosen, and as the list gets shorter.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = tabs.current;
    if (!box || finding) return;
    const show = () => railShow(box, at * 64, 56);
    show();
    const o = new ResizeObserver(show);
    o.observe(box);
    return () => o.disconnect();
  }, [at, finding]);
  return (
    <aside class="settings-rail" aria-label={t("nav.settings")}>
      <div class="sr-head">
        <button class="set-back list-back sr-back" onClick={close} aria-label={t("nav.conversation")}>
          <span class="back-chev" aria-hidden="true">
            <Chev back />
          </span>
          {t("nav.conversation")}
        </button>
        <h2 class="sr-title">{t("settings.title")}</h2>
        <SetFindBox />
      </div>
      <div class="sr-tabs" ref={tabs}>
        {/* The chosen tab's knob slides to it on Across's spring, as the Mac's rail knob (D296). */}
        <span class={`sr-knob${finding ? " off" : ""}`} style={{ transform: `translateY(${at * 64}px)` }} aria-hidden="true" />
        {rows.map((x) => (
          <RailTab key={x.page || "home"} art={<SectionArt art={x.art} size={40} />} label={t(x.page === "peers" ? "settings.short.peers" : x.title)} on={!finding && (x.page || "") === (page || "")} badge={badge(x.page)} onClick={() => (finding && !x.page ? ((SF.q = ""), A.changed()) : go(x.page))} />
        ))}
      </div>
      <div class="sr-version">Ducter {DUCTER_VERSION}</div>
    </aside>
  );
}

// ---------- 开一个任务 / New task (D128, D185): the sheet is in newtask.tsx ----------

export function Sheets() {
  const main = SheetsMain();
  // D391: 从这一步开新任务 / New task from this step stands over whatever opened it (Past tasks, the find-anything field).
  if (!PV.redo) return main;
  return (
    <>
      {main}
      <RedoSheet dateOf={(iso) => dateOf(iso)} />
    </>
  );
}

function SheetsMain() {
  if (A.viewer) return A.viewer.poses ? <PoseViewer /> : <Viewer />;
  if (A.fileView) return <FileViewer />;
  if (A.fileLink) return <FileLinkSheet />;
  if (!A.sheet) return null;
  if (A.sheet.kind === "newtask") return <NewTaskSheet />;
  if (A.sheet.kind === "addfolder") return <AddFolderSheet />;
  if (A.sheet.kind === "switch") return <Palette />;
  if (A.sheet.kind === "convfind") return <ConvFindSheet />;
  if (A.sheet.kind === "keys") return <KeysSheet />;
  if (A.sheet.kind === "past") return <PastSheet />;
  if (A.sheet.kind === "did") return <DidSheet />;
  if (A.sheet.kind === "pins") return <PinsSheet />;
  if (A.sheet.kind === "app") return <AppSheet id={A.sheet.id} />;
  if (A.sheet.kind === "apps") return <AppsShelf />;
  if (A.sheet.kind === "recall") return <RecallSheet seq={A.sheet.seq} />;
  if (A.sheet.kind === "learned") return <LearnedSheet />;
  if (A.sheet.kind === "shadow") return <ShadowSheet />;
  if (A.sheet.kind === "pile") return <PileSheet />;
  // D385: handing several over, and review together.
  if (A.sheet.kind === "hand") return <HandSheet />;
  if (A.sheet.kind === "review") return <ReviewSheet groupId={A.sheet.groupId} />;
  return A.sheet.kind === "decision" ? <DecisionSheet id={A.sheet.id} /> : <SettingsSheet />;
}

export function Toasts() {
  return (
    <div class={`toasts${A.route.name === "conv" ? "" : " up"}`} aria-live="polite">
      {A.toasts.map((x) => (
        <div class={`toast${x.lines?.length ? " has-lines" : ""}`} key={x.id}>
          {x.lines?.length ? (
            <span class="toast-words">
              <span>{x.text}</span>
              {x.lines.map((l) => (
                <small key={l}>{l}</small>
              ))}
            </span>
          ) : (
            <span>{x.text}</span>
          )}
          {x.action && (
            <button
              onClick={() => {
                x.action!.run();
                A.toasts = A.toasts.filter((y) => y.id !== x.id);
                A.changed();
              }}
            >
              {x.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
