// D238: 用这台手机 / Use this phone. A task uses the person's OWN Android phone through the Ducter
// app on it: an accessibility service there reads other apps' screens and acts, and the page in the
// app's web view relays the home's calls over its own socket (the app's existing connection). The
// phone tools, the gate at the effect, the blocked apps and the blind rule are the same code as for
// Ducter's phone (android/tools.ts, gate.ts) and stay here on the home; this file adds what is
// different about a phone that is the person's:
//   - it is lent, never kept: a task asks before its first use (one card, no default, silence never
//     lends a phone), the phone shows Ducter 正在用这台手机 with 停下 while it is lent, and the loan
//     ends when the task stops working, when the person stops it (from any window or the phone), or
//     when the phone's app says it no longer holds it;
//   - the app does only a fixed set of things (HandsetMethod), and only inside a loan the home
//     started: it refuses everything else on its own side too;
//   - the screen comes back in uiautomator's own XML shape, so it is read by the same parser
//     (screen.ts parseDump), password fields with their text already left out on the phone.
// D253, the loan's life: a yes is for one loan. Every way a loan ends (Stop anywhere, Android's
// switch, the chip removed, the phone locked, the phone gone quiet, the task stopped) ends it here
// and on the phone, says why to the task, and never comes back by itself: after Stop the task never
// has the phone again, after a lock or a lost phone a new loan is a new card. While a loan is on, the
// home beats every few seconds; a phone that stops answering is said at once (never a blind 20 s
// wait) and ends the loan after 15 s, and the app ends it on its own side too (no beat for 15 s,
// the screen locked). A loan is announced to the task only after a first read works.
// D255, a native link: while lent, the app keeps its own connection to the home in a foreground
// service (the loan's notification), not the page in its web view, which Android pauses with Ducter
// in the background; the home prefers that link and falls back to the page's. Why a loan was lost is
// said as precisely as it can be known (the phone's network, the app closed, the page paused, quiet),
// a "back" is said only on a later hello whose phone then answers a call, never in the hello that
// reported the loss; and the phone records its own screen (phone_record_start / _stop): Android's own
// dialog asks the person once per recording, the file comes back to the home and is checked (an MP4,
// its size, its length) before the task may say it recorded.
// D280: Android's prompt to record shows only on the phone, so it is the person's turn: one card in
// every window with its countdown and 不录了, resolved by the phone's answer; every end of a loan is
// said to the task in one line ("Your loan of {phone} ended: …"), the tools answer the same after, and
// a finished task's end is logged, never told; a screen that timed out (asleep) keeps the loan.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { labelHead, type Bodies, type DialHow, type DialSheet, type HandsetAway, type HandsetEnd, type HandsetWait, type HandsetMethod, type HandsetRecording, type HandsetServerFrame, type HandsetState, type HandsetView, type LangTag, type OnHand, type Question } from "@ducter/protocol";
import type { LogStore, TaskRegistry } from "@ducter/protocol/src/internal.ts";
import { words } from "@ducter/protocol/src/lang.ts";
import type { PhoneDevice, Raw } from "../android/device.ts";
import { parseDump, type Screen } from "../android/screen.ts";
import { langOfText } from "../lang.ts";
import { createTakenOff } from "../taken-off.ts";
import type { PhoneDoing } from "../android/tools.ts";
import type { PhonePlace } from "../saved/phone.ts";

export const HANDSETS_FILE = "handsets.json";
/** The app's bridge version this home speaks. */
export const HANDSET_BRIDGE = 1;
/** D253: an app that ends a loan by itself (lock, no beat), says why, and refuses a late step. */
export const HANDSET_BRIDGE_LIFE = 2;
/** D255: an app with its own link while lent, that records its screen and reports why precisely. */
export const HANDSET_BRIDGE_NATIVE = 3;
/**
 * D331: an app whose own link stays up while Android's switch is on (lent or not), that pauses a loan
 * when the person locks the phone, and waits for the unlock to start a Go given while it was locked.
 */
export const HANDSET_BRIDGE_STANDING = 4;
/** D1191: an app that says who the app in front is, and puts a saved value in one of its fields. */
export const HANDSET_BRIDGE_FILL = 5;
/**
 * D331: a loan paused by the person's lock ends after this long (the yes was for a while: past half an
 * hour the person has moved on, and a new card is as cheap as one tap on the phone).
 */
export const PAUSE_MAX_MS = 30 * 60_000;
/** D255: the longest recording (the app stops there; ~1.5 Mbit/s keeps it under MEDIA_LIMITS.video). */
export const RECORD_MAX_MS = 8 * 60_000;

/**
 * D280: every end of a loan is said to the task in one line that starts "Your loan of {phone} ended:"
 * and says the phone was returned (the clients draw it as a hairline, D271: 你收回了 Pixel Fold, its time apart);
 * the same words are what its phone tools answer afterwards.
 */
export const HANDSET_STOPPED = (phone: string) =>
  `Your loan of ${phone} ended: the user took it back with Stop (停下). The phone was returned to them: don't use it again in this task unless they ask you to in a message of their own. Never ask for it yourself. Report what you finished and what is left, in one or two lines.`;
/**
 * D339: after Stop (or the person's no on the card), the person's own message in the task is their
 * consent to be asked again: the next phone tool raises one new card. Never the task's own words.
 */
export const HANDSET_ASK_AGAIN = (phone: string) =>
  `The user wrote to you after taking ${phone} back, so you may ask for it again: Ducter put one new card in front of them asking to lend it. That card is the only ask. End your turn now; a message arrives when you may use it (or if they say no).`;
/** D247: never the person's phone over adb, a cable or Developer options (the brief says it too). */
const NO_ADB = "Never ask the user to turn on USB or wireless debugging, plug in a cable or open Developer options, and never use adb on their phone.";
export const HANDSET_SETUP_ASKED = (phone: string) =>
  `Use this phone (用这台手机) isn't on yet on ${phone}, the user's own phone. A card now asks them to turn it on there: one switch in Android, once. End your turn now; a message arrives when you may use it (or if they say not now). ${NO_ADB}`;
export const HANDSET_SETUP_WAIT = (phone: string) => `Waiting for the user to turn on Use this phone on ${phone}. End your turn now; a message arrives when it's on. ${NO_ADB}`;
export const HANDSET_SETUP_NO = `The user said not now to turning on Use this phone. Carry on without a phone, or report blocked in one line saying what you'd do on it. ${NO_ADB}`;
/**
 * D251: work on the person's own phone (needs.phone "mine") and they said not now: no phone of
 * theirs, and never another phone in its place by the task's own choice.
 */
export const HANDSET_MINE_NO = `The user said not now to using their own phone for this task, so you have no phone of theirs. Report blocked in one line saying what you'd do on it. Never do this work on any other phone. Only if it needs none of their apps or accounts, you may ask in that report whether to do it on Ducter's own phone instead (a clean phone with none of their accounts), with waiting as the default; never switch by yourself. ${NO_ADB}`;
/** D251: work on the person's own phone, and none of theirs can be reached for this task. */
export const HANDSET_MINE_NONE = `This work is for the user's own phone, and none of theirs can be reached right now (the Ducter app on their Android phone isn't open, or Use this phone isn't on there). Report blocked in one line saying what you'd do on it. Never do it on any other phone. ${NO_ADB}`;
/** D253: Android's switch for Ducter went off on that phone: like Stop, for the rest of the task. */
export const HANDSET_SWITCH_OFF = (phone: string) =>
  `Your loan of ${phone} ended: Android's switch for Ducter went off on it. The phone was returned to the user: you can't use it again in this task. Report what you finished and what is left, in one or two lines.`;
/** D253: 用这台手机 was taken off that phone's card: like Stop, for the rest of the task. */
export const HANDSET_REMOVED = (phone: string) =>
  `Your loan of ${phone} ended: the user took Use this phone off it. The phone was returned to them: you can't use it again in this task. Report what you finished and what is left, in one or two lines.`;
/** D253: locking the phone gives it back; a new loan is a new card. D331: only an app before bridge 4 (newer ones pause). */
export const HANDSET_LOCKED = (phone: string) =>
  `Your loan of ${phone} ended: the user locked it, and locking gives it back. The phone was returned to them, and nothing more runs on it. If the work still needs the phone, your next phone tool asks them again with one card (then end your turn); otherwise report what you finished and what is left.`;
/** D331: the person locked the phone: the loan is paused, never given back by the lock alone. */
export const HANDSET_PAUSED = (phone: string) =>
  `${phone} is locked, so your loan is paused: the user locked it. Nothing runs on it while it is paused, and nothing was sent. When they unlock it, the phone asks them whether to keep lending it to you; it never carries on by itself. End your turn now; a message arrives when it is lent to you again, or when the loan ends.`;
/** D331: unlocked, and the phone is asking whether to keep lending it. */
export const HANDSET_PAUSED_ASKING = (phone: string) =>
  `${phone} is unlocked, and the phone is asking the user whether to keep lending it to you (继续借给它 / Keep lending). Nothing runs until they say so, and nothing was sent. End your turn now; a message arrives when it is lent to you again, or when the loan ends.`;
/** D331: they chose 继续借给它 / Keep lending on the phone. */
export const HANDSET_RESUMED = (phone: string) =>
  `${phone} answers again and is still lent to you: the user unlocked it and chose to keep lending it (继续借给它). phone_look first to see where things are, then carry on.`;
/** D331: 不借了 / Not now on the phone (a paused loan, or a Go waiting for the unlock). */
export const HANDSET_TAKEN = (phone: string) =>
  `Your loan of ${phone} ended: the user chose Not now (不借了) on the phone. The phone was returned to them. If the work can't go on without it, your next phone tool asks them again with one card (then end your turn); otherwise report what you finished and what is left.`;
/** D331: a paused loan that stayed paused too long. */
export const HANDSET_EXPIRED = (phone: string, minutes: number) =>
  `Your loan of ${phone} ended: the user left it locked for ${minutes} minutes, so the paused loan gave it back. The phone was returned to them. If the work still needs it, your next phone tool asks them again with one card (then end your turn); otherwise report what you finished and what is left.`;
/** D331: why the home can't reach a phone the person said yes to, as far as it knows. */
export const AWAY_WHY: Record<HandsetAway, string> = {
  limited: "Android restricts Ducter in the background on it; the user can set Ducter's Battery to Unrestricted in App info",
  old: "the Ducter app on it is older than the one that keeps its own link, so it is reachable only while Ducter is open there; updating Ducter fixes this",
  offline: "it may be offline, or Android closed the Ducter app on it",
  unknown: "the Ducter app on it hasn't connected since the home started",
};
/**
 * D331: what a phone tool says while the loan isn't on yet, by where it stands. Before, a Go given to a
 * phone the home couldn't reach was said as "a card is asking them" (on hel, an hour after the Go).
 */
export const HANDSET_WAIT_ASKING = (phone: string) =>
  `Waiting for the user to answer the card asking to lend you ${phone}. That card is the only ask: don't ask for the phone yourself, in your report or anywhere else. End your turn now; a message arrives when you may use it (or if they say no).`;
export const HANDSET_WAIT_UNLOCK = (phone: string) =>
  `The user said yes to lending you ${phone}, and it is locked: the loan starts by itself when they unlock it (the phone says so in a notification). Nothing runs before that, and you don't ask again. End your turn now; a message arrives when you may use it.`;
export const HANDSET_WAIT_AWAY = (phone: string, why: HandsetAway) =>
  `The user said yes to lending you ${phone}, but the home can't reach it right now (${AWAY_WHY[why]}). The loan starts by itself when it connects; don't ask again. End your turn now; a message arrives when you may use it.`;
export const HANDSET_WAIT_STARTING = (phone: string) => `The user said yes to lending you ${phone}, and the loan is starting on it now. End your turn; a message arrives when you may use it.`;
/** D280: the task gave the phone back itself (phone_give_back): the tool's answer, and the hairline. */
export const HANDSET_GIVEN = (phone: string) =>
  `Your loan of ${phone} ended: you gave it back. The phone was returned to the user and shows nothing of Ducter now. If the work needs it again, your next phone tool asks them with a new card.`;
/** D280: the task finished while lent: the loan ends by itself (logged for the person, never a new turn). */
export const HANDSET_FINISHED = (phone: string) => `Your loan of ${phone} ended: the task finished, and the phone was returned to the user.`;
/** D280: the screen went off by itself while lent (a timeout, not the person): the loan holds. */
export const HANDSET_ASLEEP = (phone: string) =>
  `${phone}'s screen went off by itself (a screen timeout, not the user locking it). Your loan holds, but nothing runs until the screen is on and unlocked again; Ducter is waking it. Nothing was sent. End your turn; a message arrives when it is awake.`;
export const HANDSET_AWAKE = (phone: string) => `${phone}'s screen is on again and it is still lent to you. phone_look first to see where things are, then carry on.`;
/** D253: the phone stopped answering long enough that the loan ended (on both sides). */
export const HANDSET_LOST = (phone: string, why: string) =>
  `Your loan of ${phone} ended: ${why}. Nothing more runs on it. Don't retry: report in one line what's done and what's left, and end your turn. A message arrives when it's back; then your next phone tool asks the user again with one card.`;
/** D255: the loss was reported by a phone that answers again in the same breath: no "back" follows, the next tool asks. */
export const HANDSET_LOST_REACHABLE = (phone: string, why: string) =>
  `Your loan of ${phone} ended: ${why}. Nothing more runs on it. Its app answers again now, but a loan never comes back by itself: if the work still needs the phone, your next phone tool asks the user again with one card (then end your turn); otherwise report what's done and what's left.`;
export const HANDSET_BACK = (phone: string) => `${phone} is back. If the work still needs it, your next phone tool asks the user to lend it again (one card); end your turn when it says so.`;
/** D255: why a loan was lost, as precisely as it can be known. */
export type LostCause = "network" | "killed" | "paused" | "gone" | "quiet";
export const LOST_WHY: Record<LostCause, string> = {
  network: "the phone couldn't reach the home for 15 s (its network dropped or changed)",
  killed: "Android closed the Ducter app on it (or it was swiped away), which ends a loan",
  paused: "Android paused the Ducter app on it in the background (its Ducter app is older than the one that keeps its own link while lent: updating Ducter on the phone fixes this)",
  gone: "the Ducter app on it lost its connection to the home and didn't come back within 15 s (its network, or the app closed)",
  quiet: "it didn't answer for 15 s",
};
/** D255: recording the screen. */
/** D280: how long Android's own recording prompt waits on the phone (the app gives up then: RecordLife.ASK_MS). */
export const RECORD_ASK_MS = 120_000;
/** D280: the card that makes the prompt the person's turn, in every window (the home's words; clients word their own). */
export const recordAskText = (phone: string, lang?: LangTag) => fill(words(ASK_WORDS, lang).record, { phone });
/** D1187: the loan's card in words, for a push, a chat app and a line under the task's title. */
const ASK_WORDS = {
  zh: { use: "「{task}」想借你的 {phone} 用一会儿", useLine: "想借你的 {phone} 用一会儿", setup: "「{task}」要用你的 {phone}：先在 {phone} 上打开「用这台手机」", setupLine: "要用你的 {phone}：先在上面打开「用这台手机」", record: "在 {phone} 上点「立即开始」，它才能录屏" },
  en: { use: "“{task}” wants to borrow your {phone}", useLine: "Wants to borrow your {phone}", setup: "“{task}” needs your {phone}: turn on Use this phone on {phone} first", setupLine: "Needs your {phone}: turn on Use this phone on it first", record: "Tap Start now on {phone} so it can record the screen" },
};
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_m, k: string) => v[k] ?? "");
export const HANDSET_RECORD_ASKED = (phone: string) =>
  `Android is asking the user on ${phone} whether Ducter may record its screen (Android's own dialog, once per recording; the whole screen, no sound). Only they answer it; a card in every window tells them to (that card is the only ask). End your turn now; a message arrives when it is recording, or if they say no, skip it or don't answer within 2 minutes.`;
export const HANDSET_RECORD_BLIND = (phone: string) =>
  `Android is asking the user on ${phone} whether Ducter may record its screen. You can't see or use the phone until they answer. End your turn now; a message arrives when it is recording, or if they say no.`;
export const HANDSET_RECORDING = (phone: string) =>
  `Recording ${phone}'s screen now (the whole screen, no sound; the phone shows it is recording). Carry on with the work; call phone_record_stop when what should be in the video is done. Never say it was recorded before phone_record_stop says the video is saved.`;
export const HANDSET_RECORD_NO = (phone: string, why: string) => `The recording of ${phone}'s screen didn't start: ${why}. Don't ask again by yourself; say so in your report in one line.`;
/** D255: a video the home has and checked. */
export const HANDSET_RECORD_SAVED = (r: { path: string; ms: number; bytes: number; partial?: boolean; why?: string }) =>
  `${r.partial ? `The recording stopped early (${r.why ?? "the loan ended"}); what was recorded is saved` : "The recording is saved"} and checked: ${(r.ms / 1000).toFixed(1)} s, ${(r.bytes / 1048576).toFixed(1)} MB, an MP4 video at ${r.path}. To let the user see it, put that path in your report's \`show\`.${r.partial ? " Say it is partial." : ""}`;
/** D253: a phone that went quiet mid-loan answers again (the loan held). */
export const HANDSET_ANSWERS = (phone: string) => `${phone} answers again and is still lent to you. phone_look first to see where things are (a step sent while it was quiet may or may not have happened), then carry on.`;
/** D253: the one card that asks for the phone is the ask: never a second one from the task. */
const ONE_ASK = "That card is the only ask: don't ask for the phone yourself, in your report or anywhere else.";

/** The person's 不借 / Not now on the card (D339: until they write to the task again). */
export const HANDSET_SAID_NO = "The user said no to lending you their phone for this task. Carry on without it, or report what you would need it for. Don't ask for it again unless they ask you to in a message of their own.";

export const HANDSET_BLIND = "It's the user's turn on their phone: they're doing a step themselves (signing in, a code). You can't see or use it until they're done. End your turn now; a message arrives when they are.";

const ACTIVE = new Set(["queued", "working", "needs_you", "blocked"]);
/** D253: one step's wait (was 20 s); the beat says sooner when the phone has gone quiet. */
const CALL_MS = 10_000;
/** D253: while lent, the home beats this often; the app ends a loan with no word for 15 s. */
const BEAT_MS = 3_000;
/** D253: no answer for this long: the phone is quiet, and tools say so at once. */
const QUIET_MS = 6_000;
/** D275: no phone step for this long and the pill's line says it is waiting. */
const IDLE_MS = 20_000;
export const IDLE_LINE = "在等下一步";
/** D253: quiet this long (or its app gone this long): the loan ends, said to the task as lost. */
const LOST_MS = 15_000;
const GRACE_MS = 3_000;

/** A call the phone never answered (as against one it answered with no). */
class Unanswered extends Error {}

/** One socket of the page on that phone (ws.ts holds it). */
export interface HandsetSocket {
  send(f: HandsetServerFrame): void;
  /** D255: the app's own link (a foreground service), preferred over its page's while it is up. */
  native?: boolean;
}

/** D255: what the app says of a recording it sends (POST /api/handset/recording). */
export interface RecordingUpload {
  id: string;
  session: string;
  name?: string;
  ms: number;
  bytes: number;
  partial?: boolean;
}

/** D255: an MP4's length in ms from its movie header (moov › mvhd), or undefined when it isn't one. */
export function mp4Duration(b: Uint8Array): number | undefined {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const type = (i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);
  if (b.length < 16 || type(4) !== "ftyp") return undefined;
  const walk = (from: number, to: number): number | undefined => {
    let i = from;
    while (i + 8 <= to) {
      let size = dv.getUint32(i);
      const t = type(i + 4);
      let head = 8;
      if (size === 1) {
        if (i + 16 > to) return undefined;
        size = Number(dv.getBigUint64(i + 8));
        head = 16;
      } else if (size === 0) size = to - i;
      if (size < head || i + size > to) return undefined;
      if (t === "moov") return walk(i + head, i + size);
      if (t === "mvhd") {
        const v = b[i + head]!;
        const scale = v === 1 ? dv.getUint32(i + head + 20) : dv.getUint32(i + head + 12);
        const dur = v === 1 ? Number(dv.getBigUint64(i + head + 24)) : dv.getUint32(i + head + 16);
        return scale > 0 ? Math.round((dur / scale) * 1000) : undefined;
      }
      i += size;
    }
    return undefined;
  };
  return walk(0, b.length);
}

export interface HandsetsOptions {
  dataDir: string;
  log: LogStore;
  tasks: TaskRegistry & { get(id: string): { title?: string; persona?: string; residency?: string; attention?: string } | undefined };
  /** The person's name for a paired device ("Pixel Fold"), and whether it is still paired. */
  deviceName(deviceId: string): string | undefined;
  /** D1189: the person's phones by name (any that is paired), so their words can be read against them. */
  phones?(): { id: string; name: string }[];
  /** Tell a task something (a message in its next turn). */
  tell?(taskId: string, text: string): unknown;
  /**
   * D1189: the person's own words that already lend this phone to this task, or none (then the card).
   * since: when the task last lost the phone. Slow or failing: none.
   */
  said?(q: { taskId: string; device: string; phone: string; others: string[]; since?: number }): Promise<{ seq: number; text: string } | undefined>;
  /** Interrupt a task's turn now (Stop). */
  interrupt?(taskId: string): unknown;
  /** Ducter's language: the pill on the phone speaks it, one language with the lines the home sends. */
  language?(): LangTag | undefined;
  now?: () => number;
  callMs?: number;
  /** D253 (tests): the beat, when a phone is quiet, when a quiet or gone phone's loan ends. */
  beatMs?: number;
  quietMs?: number;
  idleMs?: number;
  lostMs?: number;
  graceMs?: number;
  /** D255 (tests): how long phone_record_stop waits for the video to arrive. */
  recordWaitMs?: number;
  /** D280 (tests): how long Android's recording prompt waits on the phone (the card's countdown). */
  recordAskMs?: number;
  /** D255: a loan's end said by the next tool only this soon after; later the tool just asks again. */
  endedMs?: number;
  /** D331 (tests): how long a loan may stay paused by the person's lock. */
  pauseMs?: number;
}

export interface Handsets {
  /** The page on a phone said what its app can do (on connect and on every change). */
  hello(deviceId: string, sock: HandsetSocket, state: HandsetState): void;
  /** That page's socket closed. */
  gone(deviceId: string, sock: HandsetSocket): void;
  /** The page's answer to one call. */
  answer(deviceId: string, r: { id: string; ok: boolean; result?: unknown; error?: string }): void;
  /** The chip: add (needs Android's switch on, from that phone) or remove. */
  set(deviceId: string, on: boolean): { ok: boolean; reason?: "not_android" | "service_off" | "unknown_device" | "old_app" };
  /**
   * 停下 / Stop: the task that is using the person's phone (any, when from the phone itself). D253:
   * why, when the phone ended it by itself (locked, its switch went off, the home went quiet).
   */
  stop(taskId: string | undefined, phone?: string, why?: "stop" | "locked" | "service" | "lost" | "network" | "taken" | "expired"): Promise<boolean>;
  /** The card's view of 用这台手机 on that phone (undefined: not a phone that has it). */
  view(deviceId: string, platform: string): HandsetView | undefined;
  /** Some phone has it added, so work on a phone app can go anywhere. */
  any(): boolean;
  /** D247: no phone has it, but this one's app is connected now: a phone task can offer to turn it on there. */
  offer(): string | undefined;
  /**
   * The person's phone this task uses (bound at its first use), when it uses one. offer (D247): no
   * other phone serves this task, so a connected phone without 用这台手机 is bound too, and its first
   * phone tool asks to turn it on.
   */
  forTask(taskId: string, wantsPhone: boolean, opts?: { offer?: boolean; mine?: boolean }): string | undefined;
  /** The phone, as the phone tools drive it, for this task. */
  device(taskId: string): PhoneDevice;
  /** It is the person's turn on that phone (a step of theirs is pending, or Android's recording dialog). */
  blind(taskId: string): boolean;
  /** D255: what a tool says while blind: the person's own step, or Android asking them to allow a recording. */
  blindText(taskId: string): string;
  /** D255: phone_record_start: Android's own dialog asks the person on the phone; the tool's answer. */
  record(taskId: string): Promise<string>;
  /** D1191: its screen is being recorded (or Android is asking), so nothing saved is filled now. */
  recordingNow(taskId: string): boolean;
  /** D255: phone_record_stop: the recording stops, comes back to the home and is checked. */
  recordStop(taskId: string): Promise<string>;
  /** D280: phone_give_back: the task is done with the person's phone; the loan ends now, said back once it is. */
  giveBack(taskId: string): Promise<string>;
  /** D255: the app sends a recording (POST /api/handset/recording, from that phone). */
  recording(deviceId: string, meta: RecordingUpload, bytes: Uint8Array): { ok: true; path: string } | { ok: false; status: 400 | 404 | 409 | 422; error: string };
  note(taskId: string, d: PhoneDoing): void;
  /** For phone_ask_go / phone_ask_user cards: the phone's id and name. */
  where(taskId: string): { device: string; name: string } | undefined;
  decorate(o: OnHand): OnHand;
  /**
   * D278: 在 Pixel Fold 上拨打 / Call on Pixel Fold: the Ducter app on that phone (or the one that
   * last said hello and can dial) dials a call sheet's number and keeps the sheet in a notification.
   * Only a number the person's own sheet holds; it never answers, records or reads a call.
   */
  dial(device: string | undefined, d: { callId: string; to: string; name: string; sheet: DialSheet }): Promise<{ ok: true; device: string; phone: string; how: DialHow } | { ok: false; reason: "no_phone" | "failed" | "timeout"; phone?: string; error?: string }>;
  /** D278: the page on that phone says how its app took a dial. */
  dialed(deviceId: string, r: { id: string; ok: boolean; how?: DialHow; error?: string }): void;
  /** D278: the phones whose app can dial now, most recently heard first. */
  dialers(): { device: string; name: string }[];
  onChange(fn: () => void): () => void;
  stopAll(): void;
}

/** D278: how long a dial waits for the phone's answer (it may be asking the person for the Phone permission). */
export const DIAL_MS = 60_000;

interface Link {
  sock: HandsetSocket;
  state: HandsetState;
}

/** D255: a recording on a lent phone, as the home follows it. */
interface Rec {
  id: string;
  device: string;
  state: HandsetRecording["state"];
  /** It stopped because the loan ended (said with why). */
  partial?: boolean;
  why?: string;
  /** phone_record_stop waiting for the video. */
  waiters: ((r: { path: string; ms: number; bytes: number; partial?: boolean } | { error: string }) => void)[];
  saved?: { path: string; ms: number; bytes: number; partial?: boolean };
  /** D280: the card that makes Android's prompt the person's turn ("" until its decision event). */
  decisionId?: string;
}

interface Loan {
  taskId: string;
  device: string;
  since: number;
  app?: string;
  beat?: ReturnType<typeof setInterval>;
  /** D331: when the person's lock paused it (absent: not paused), and what the task was last told of it. */
  paused?: number;
  pausedAs?: "locked" | "asking";
}

type Saved = Record<string, { added: boolean }>;

const isAndroidApp = (platform: string) => /android/i.test(platform);

/** The pill's step line (zh: the phone's people mostly read Chinese here; the pill itself is localized on the phone). */
export function doingLine(d: PhoneDoing): string {
  const l = labelHead(d.label ?? "").slice(0, 24);
  switch (d.kind) {
    case "look":
      return "在看屏幕";
    case "tap":
      return l ? `点「${l}」` : "点一下";
    case "type":
      return l ? `在「${l}」里打字` : "在打字";
    case "swipe":
      return "滑动";
    case "key":
      return l === "back" ? "返回" : l === "home" ? "回到主屏幕" : "按键";
    case "open":
      return "打开应用";
    case "shot":
      return "截一张图";
    default:
      return "";
  }
}

export function createHandsets(o: HandsetsOptions): Handsets {
  const now = o.now ?? Date.now;
  const callMs = o.callMs ?? CALL_MS;
  const beatMs = o.beatMs ?? BEAT_MS;
  const quietMs = o.quietMs ?? QUIET_MS;
  const idleMs = o.idleMs ?? IDLE_MS;
  const idleTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const lostMs = o.lostMs ?? LOST_MS;
  const graceMs = o.graceMs ?? GRACE_MS;
  const recordWaitMs = o.recordWaitMs ?? 90_000;
  const recordAskMs = o.recordAskMs ?? RECORD_ASK_MS;
  const endedMs = o.endedMs ?? 120_000;
  const pauseMs = o.pauseMs ?? PAUSE_MAX_MS;
  const file = join(o.dataDir, HANDSETS_FILE);
  const read = (): Saved => {
    if (!existsSync(file)) return {};
    try {
      const j = JSON.parse(readFileSync(file, "utf8"));
      return j && typeof j === "object" ? j : {};
    } catch {
      return {};
    }
  };
  let saved = read();
  const write = () => {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(saved, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, file);
  };

  const links = new Map<string, Link>();
  /** D255: each phone's page link, kept while its app's own link carries the loan (the fallback when that goes). */
  const pages = new Map<string, Link>();
  /** D255: hellos per phone, counted: a "back" is said only on a later hello than the one that reported a loss. */
  const hellos = new Map<string, number>();
  /** D255: the app's run (boot) each phone last said. */
  const boots = new Map<string, string>();
  /** D255: recordings, by task. */
  const recs = new Map<string, Rec>();
  const lastLinked = new Map<string, number>();
  /** D278: dials sent to a phone's page, waiting for its handset_dial_res. */
  const dials = new Map<string, { device: string; done: (r: { ok: boolean; how?: DialHow; error?: string }) => void; timer: ReturnType<typeof setTimeout> }>();
  const dialers = () =>
    [...pages.entries()]
      .filter(([d, l]) => !!l.state.dial && o.deviceName(d) !== undefined)
      .map(([d]) => d)
      .sort((a, b) => (lastLinked.get(b) ?? 0) - (lastLinked.get(a) ?? 0));
  /** D331: what each phone last said, kept after its link goes (why it can't be reached now). */
  const lastState = new Map<string, HandsetState>();
  /** D331: why the last start of a granted loan didn't take: the phone was locked, or it didn't answer. */
  const startFail = new Map<string, "locked" | "unanswered">();
  /** D253: when each phone last answered anything (a call, a beat, a hello). */
  const heard = new Map<string, number>();
  /** D253: phones that are quiet now (no answer for quietMs while lent). */
  const quiet = new Set<string>();
  /** D253: a phone's app went away mid-loan: the loan ends unless it is back within graceMs. */
  const graces = new Map<string, ReturnType<typeof setTimeout>>();
  const pending = new Map<string, { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout>; device: string }>();
  let seq = 0;
  /** A task → the phone it uses (bound at first use, for the task's life). */
  const bound = new Map<string, string>();
  /** The loan on each phone (one task at a time). */
  const loans = new Map<string, Loan>();
  /** Tasks waiting for the person's yes (their decision id). */
  const asking = new Map<string, string>();
  /** D253: the person's yes, for one loan: a loan starts only on one, and every end spends it. */
  const granted = new Set<string>();
  /** Tasks the person said yes to, whose phone wasn't connected yet: started when it is. */
  const toStart = new Set<string>();
  /** D253: loans being started now (their sessions), so a hello in between doesn't stop them. */
  const starting = new Set<string>();
  /** Tasks the person stopped (or said no to): their phone tools refuse from then on. */
  const stopped = new Map<string, string>();
  /**
   * D339: of those, the ones the person may reopen by writing to the task (Stop, or no on the card;
   * never Android's switch off or the chip removed, which a message can't turn back on).
   */
  const reopenable = new Set<string>();
  /** D1272: the same in the task's Log, so an update doesn't make them say no again. */
  const off = createTakenOff(o.log, "phone");
  const recalled = new Set<string>();
  const noted = (taskId: string, text: string, may: boolean) => {
    recalled.add(taskId);
    stopped.set(taskId, text);
    if (may) reopenable.add(taskId);
    off.note(taskId, o.tasks.get(taskId)?.persona, { text, ...(may ? { may: true } : {}) });
  };
  const recall = (taskId: string) => {
    if (recalled.has(taskId) || stopped.has(taskId)) return;
    recalled.add(taskId);
    const was = off.of(taskId);
    if (!was) return;
    if (was.may && was.wrote) return void reopened.add(taskId);
    stopped.set(taskId, was.text);
    if (was.may) reopenable.add(taskId);
  };
  /** D339: tasks the person wrote to after a Stop: their next phone tool asks with one new card. */
  const reopened = new Set<string>();
  /** D1189: a task's look at the person's own words, under way (its tools at once share one), and what the yes started. */
  const saidLooks = new Map<string, Promise<boolean>>();
  const saidStart = new Map<string, (started: Promise<boolean>) => void>();
  /** D1189: when a task last lost the phone (a Stop, a no, a loan's end): words from before it don't lend again. */
  const lostAt = new Map<string, number>();
  /** D253: a loan that ended without Stop (locked, lost): said once by the next tool, which then asks again. */
  const ended = new Map<string, { text: string; at: number }>();
  /**
   * D253: tasks whose loan was lost: told when that phone is back. D255: with the hello count at the
   * loss, so the hello that reported it never also says "back", and back only once the phone answers.
   */
  const lostBack = new Map<string, number>();
  /** D253: tasks a tool told the phone was quiet: told when it answers again. */
  const quietTold = new Set<string>();
  /** D280: tasks a tool told the screen had gone off by itself: told when it is on again. */
  const asleepTold = new Set<string>();
  /** Tasks with a step of the person's own pending on the phone (their decision ids). */
  const theirTurn = new Map<string, string>();
  /** D247: tasks waiting for 用这台手机 to be turned on (their card's id; go: the person tapped it). */
  const setups = new Map<string, { device: string; decisionId: string; go: boolean }>();
  /** D247: phones to open the guide on the next time their app connects. */
  const guideOnLink = new Set<string>();
  /** D251: tasks whose work is for the person's own phone (needs.phone "mine"): they keep it, and a no is final. */
  const mine = new Set<string>();
  const fns = new Set<() => void>();
  const changed = () => fns.forEach((f) => f());

  const name = (device: string) => o.deviceName(device) ?? "your phone";
  const added = (device: string) => !!saved[device]?.added && o.deviceName(device) !== undefined;
  /** D247: its app is connected and new enough, but 用这台手机 isn't on there yet. */
  const offerable = (device: string) => {
    const l = links.get(device);
    return !!l && l.state.bridge >= HANDSET_BRIDGE && !saved[device]?.added && o.deviceName(device) !== undefined;
  };

  /**
   * D253: what can be known of why a phone doesn't answer, from what its app last said. Unknown is
   * said as unknown, with the likely causes, never as a guess.
   */
  const whyQuiet = (device: string): string => {
    const l = links.get(device);
    if (!l) return "the Ducter app on it isn't connected: it was closed, or the phone lost its network";
    if (l.state.locked) return "it is locked";
    if (l.state.awake === false) return "its screen is off";
    if (l.state.limited) return "Android limits Ducter in the background on it; the user can set Ducter's Battery to Unrestricted in App info";
    return "the Ducter app on it may have been closed or paused by Android, or the phone lost its network";
  };

  const call = <T>(device: string, m: HandsetMethod, a: Record<string, unknown> = {}, ms = callMs): Promise<T> => {
    const l = links.get(device);
    if (!l) return Promise.reject(new Unanswered(`${name(device)} can't be reached right now: the Ducter app on it isn't open. Tell the user in one line to open Ducter on ${name(device)}, then end your turn.`));
    const id = `h${++seq}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Unanswered(`${name(device)} didn't answer within ${Math.round(ms / 1000)} s (${whyQuiet(device)}). The step may or may not have happened. Don't retry now: end your turn; a message arrives when it answers again (then phone_look first), or when the loan ends.`));
      }, ms);
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer, device });
      try {
        // D253: exp, in the home's time: the app refuses a step that arrives after it (a page that
        // was paused and wakes with old steps queued never runs them).
        l.sock.send({ t: "handset_req", id, m, a: { ...a, exp: now() + ms } });
      } catch (e) {
        clearTimeout(timer);
        pending.delete(id);
        reject(new Unanswered((e as Error).message));
      }
    });
  };

  const taskTitle = (taskId: string) => o.tasks.get(taskId)?.title ?? "a task";
  const loanOf = (taskId: string): Loan | undefined => {
    const d = bound.get(taskId);
    const l = d ? loans.get(d) : undefined;
    return l?.taskId === taskId ? l : undefined;
  };

  /** D253: a moot card (the person's turn, or the ask) is closed with no side effects: hold, never forwarded. */
  const moot = (decisionId: string | undefined) => {
    if (!decisionId) return;
    o.log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId, option: "hold", by: "default" } });
  };

  /** D253: the phone answered (anything): a quiet phone is back, and the tasks told so hear it. */
  const answered = (device: string) => {
    heard.set(device, now());
    if (!quiet.delete(device)) return;
    const l = loans.get(device);
    if (l && quietTold.delete(l.taskId)) o.tell?.(l.taskId, HANDSET_ANSWERS(name(device)));
    changed();
  };

  /** D253: while lent, a beat every few seconds: the phone's app ends a loan it hears nothing for. */
  const beat = (l: Loan) => {
    if (l.beat) clearInterval(l.beat);
    l.beat = setInterval(() => {
      if (loans.get(l.device) !== l) return void clearInterval(l.beat);
      // D331: paused by the person's lock: a locked phone may sleep and not answer, so no quiet and no
      // lost while paused; the pause itself ends the loan after pauseMs.
      if (l.paused) {
        if (now() - l.paused > pauseMs) return endLoan(l.taskId, "expired", true);
        if (links.has(l.device)) call(l.device, "beat", { session: l.taskId }, Math.max(500, Math.min(beatMs, 2_500))).catch(() => {});
        return;
      }
      const since = now() - (heard.get(l.device) ?? l.since);
      if (since > lostMs) return endLoan(l.taskId, "lost", true, links.has(l.device) ? "quiet" : "gone");
      if (since > quietMs && !quiet.has(l.device)) quiet.add(l.device), changed();
      if (!links.has(l.device)) return;
      call(l.device, "beat", { session: l.taskId }, Math.max(500, Math.min(beatMs, 2_500))).catch((e: Error) => {
        if (e instanceof Unanswered || loans.get(l.device) !== l) return;
        // Answered, and the phone doesn't hold this loan: it ended there (an app from before D253
        // has no beat and says so, inside its loan: that is a yes).
        if (/isn't lent/.test(e.message)) {
          const st = links.get(l.device)?.state;
          const e2 = st?.ended?.session === l.taskId ? st.ended.why : "lost";
          endLoan(l.taskId, e2 === "network" ? "lost" : e2, false, e2 === "network" ? "network" : st?.link === "native" ? "quiet" : "paused");
        }
      });
    }, beatMs);
    (l.beat as { unref?: () => void }).unref?.();
  };

  /** What a task hears once the loan is on. */
  const mayUse = (device: string) => {
    const pauses = (links.get(device)?.state.bridge ?? 0) >= HANDSET_BRIDGE_STANDING;
    return `You may use ${name(device)} now: the user's own phone, with their own apps, accounts and messages on it. It shows "Ducter 正在用这台手机" with a Stop button while you work; ${pauses ? "locking the phone pauses the loan until they say to carry on" : "locking the phone gives it back"}. Take only the steps this task needs; anything that sends, pays or deletes still waits for their Go. Start with phone_look.`;
  };

  /**
   * Starts (or refreshes) the loan on the phone: its indicator says whose task, and whose turn.
   * D253: only on a yes the person gave for it (granted), never after Stop, and announced to the
   * task only once a first read has worked.
   */
  const lend = async (taskId: string): Promise<boolean> => {
    const device = bound.get(taskId);
    if (!device) return false;
    if (stopped.has(taskId)) return false;
    const refresh = !!loanOf(taskId);
    if (!refresh && !granted.has(taskId)) return false;
    const card = o.tasks.get(taskId);
    if (!card || !ACTIVE.has(String(card.attention))) return false;
    const other = loans.get(device);
    if (other && other.taskId !== taskId) return false;
    if (!links.has(device)) {
      toStart.add(taskId);
      changed();
      return false;
    }
    starting.add(taskId);
    try {
      await call(device, "start", { session: taskId, task: taskTitle(taskId), turn: theirTurn.has(taskId) ? "you" : "agent", now: now(), ...(o.language?.() ? { lang: o.language() } : {}) });
      // The person may have said Stop, or the task stopped, while it started: never a loan they took back.
      if (stopped.has(taskId) || !bound.has(taskId) || (!refresh && !granted.has(taskId))) {
        void call(device, "stop", { session: taskId }).catch(() => {});
        return false;
      }
      // A first read works before the task is told it may use the phone.
      if (!refresh) await call(device, "front", { session: taskId }, Math.min(callMs, 5_000));
    } catch (e) {
      console.warn(`[handset] couldn't start on ${name(device)}:`, (e as Error).message);
      // D331: why it didn't take, so every window says it truthfully (a locked phone waits for the unlock).
      const locked = !(e instanceof Unanswered) && /locked/.test((e as Error).message);
      if (!refresh) startFail.set(taskId, locked ? "locked" : "unanswered"), changed();
      // A locked phone keeps the Go waiting for its unlock (its notification says so): no stop for it.
      if (!refresh && !locked) void call(device, "stop", { session: taskId }).catch(() => {});
      // The yes stands: it starts when the phone is back (its next hello).
      if (!stopped.has(taskId) && granted.has(taskId)) toStart.add(taskId);
      return false;
    } finally {
      starting.delete(taskId);
    }
    if (stopped.has(taskId) || (!refresh && !granted.has(taskId))) {
      void call(device, "stop", { session: taskId }).catch(() => {});
      return false;
    }
    toStart.delete(taskId);
    startFail.delete(taskId);
    answered(device);
    const was = loans.get(device);
    const fresh = !was;
    const loan: Loan = was?.taskId === taskId ? was : { taskId, device, since: now() };
    loans.set(device, loan);
    if (fresh) beat(loan);
    changed();
    // D1189: a tool that read their words is waiting for this: it says so itself, never a turn of its own.
    if (fresh && !saidStart.has(taskId)) o.tell?.(taskId, mayUse(device));
    return true;
  };

  /**
   * The loan ends, everywhere, said once (D253). stop / service / removed: the task never has the
   * phone again; locked / lost: its next phone tool says so once, then asks again with a new card;
   * done: the task stopped working.
   */
  function endLoan(taskId: string, why: HandsetEnd, tellPhone: boolean, cause?: LostCause, reachable = false) {
    const l = loanOf(taskId);
    // D255: a recording running in this loan stops with it; the app keeps what was recorded and sends it
    // (marked partial), and the task hears when it is saved. One still asking is moot.
    const rec = recs.get(taskId);
    const whyEnd = why === "stop" ? "the user said Stop" : why === "locked" ? "the user locked the phone" : why === "taken" ? "the user chose Not now on the phone" : why === "expired" ? "the phone stayed locked too long" : why === "lost" ? LOST_WHY[cause ?? "quiet"] : why === "done" ? "the task stopped" : "the loan ended";
    let recLine = "";
    if (rec && (rec.state === "asking" || rec.state === "on")) {
      if (rec.state === "asking") {
        // D280: the card asking the person to allow it is moot now.
        recs.delete(taskId);
        moot(rec.decisionId);
        rec.decisionId = undefined;
      } else {
        rec.state = "saving";
        rec.partial = true;
        rec.why = whyEnd;
        recLine = " The screen recording stopped with it; what was recorded is kept on the phone and sent to the home (marked partial): a message says when it is saved.";
      }
    }
    const device = l?.device ?? bound.get(taskId);
    const wasWaiting = toStart.has(taskId) || granted.has(taskId);
    lostAt.set(taskId, now());
    toStart.delete(taskId);
    granted.delete(taskId);
    startFail.delete(taskId);
    quietTold.delete(taskId);
    asleepTold.delete(taskId);
    if (l) {
      if (l.beat) clearInterval(l.beat);
      loans.delete(l.device);
      quiet.delete(l.device);
      if (tellPhone && links.has(l.device)) void call(l.device, "stop", { session: taskId }).catch(() => {});
    }
    // Cards that are moot now: the person's own step on it, an ask still open.
    const turn = theirTurn.get(taskId);
    theirTurn.delete(taskId);
    const ask = asking.get(taskId);
    asking.delete(taskId);
    if (why !== "done") moot(turn), moot(ask);
    const phone = device ? name(device) : "the phone";
    const permanent = why === "stop" ? HANDSET_STOPPED(phone) : why === "service" ? HANDSET_SWITCH_OFF(phone) : why === "removed" ? HANDSET_REMOVED(phone) : undefined;
    if (permanent) {
      if (why !== "stop") reopenable.delete(taskId);
      if (stopped.get(taskId) !== permanent) noted(taskId, permanent, why === "stop");
      reopened.delete(taskId);
      ended.delete(taskId);
      if (l || turn || ask) o.tell?.(taskId, permanent + recLine);
    } else if ((l || (wasWaiting && why === "taken")) && (why === "locked" || why === "lost" || why === "taken" || why === "expired")) {
      // D255: why, as precisely as it is known; a phone that answers in the same breath gets no "back" later.
      const text = why === "taken" ? HANDSET_TAKEN(phone) : why === "expired" ? HANDSET_EXPIRED(phone, Math.round(pauseMs / 60_000)) : why === "locked" ? HANDSET_LOCKED(phone) : reachable ? HANDSET_LOST_REACHABLE(phone, LOST_WHY[cause ?? "quiet"]) : HANDSET_LOST(phone, LOST_WHY[cause ?? (device && links.has(device) ? "quiet" : "gone")]);
      ended.set(taskId, { text, at: now() });
      if (why === "lost" && !reachable && device) lostBack.set(taskId, hellos.get(device) ?? 0);
      o.tell?.(taskId, text + recLine);
    } else if (l && (why === "done" || why === "given")) {
      // D280: the task finished (or gave it back itself, and its tool says so): the person sees the
      // phone went back as a hairline in the task, never a new turn that would wake a finished task.
      const card = o.tasks.get(taskId);
      o.log.append({ persona: card?.persona, stream: `task:${taskId}`, origin: "task", kind: "task_event", body: { taskId, role: "user", from: "ducter", text: why === "done" ? HANDSET_FINISHED(phone) : HANDSET_GIVEN(phone) } });
    } else if (recLine) o.tell?.(taskId, recLine.trim());
    if (l || wasWaiting) changed();
  }

  /** D280: the card that made Android's recording prompt the person's turn resolves (it answered, or gave up). */
  const closeRecordCard = (rec: Rec, option: "go" | "hold", by: "user" | "default") => {
    const id = rec.decisionId;
    rec.decisionId = undefined;
    if (id) o.log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: id, option, by } });
  };

  /** Ducter's language, else the one the task is written in. */
  const askLang = (taskId: string): LangTag => o.language?.() ?? langOfText(taskTitle(taskId));

  /** D280: Android's prompt shows only on the phone: one card in every window says it is the person's turn there. */
  const askRecord = (taskId: string, device: string, rec: Rec) => {
    const card = o.tasks.get(taskId);
    const until = new Date(now() + recordAskMs).toISOString();
    const q: Question = { id: "handset_record", text: recordAskText(name(device), askLang(taskId)), blocking: true, reversible: false, handset: { kind: "record", device, name: name(device), until } };
    rec.decisionId = ""; // its id arrives with its decision event, right behind this report
    const body: Bodies["report"] = { taskId, state: "needs_input", summary: q.text, questions: [q], evidence: [] };
    o.log.append({ persona: card?.persona, stream: `task:${taskId}`, origin: "task", kind: "report", body });
    // The phone gives up after 2 minutes and says so; if that word never comes (an older app, a lost
    // hello), the home gives up a little later, so the card never waits forever.
    const t = setTimeout(() => {
      if (recs.get(taskId) !== rec || rec.state !== "asking") return;
      recs.delete(taskId);
      closeRecordCard(rec, "hold", "default");
      for (const w of rec.waiters.splice(0)) w({ error: "no answer on the phone in 2 minutes" });
      o.tell?.(taskId, HANDSET_RECORD_NO(name(device), "no answer on the phone in 2 minutes"));
      changed();
    }, recordAskMs + Math.min(10_000, recordAskMs / 4));
    (t as { unref?: () => void }).unref?.();
  };

  const askWords = (k: "use" | "setup" | "useLine" | "setupLine", taskId: string, device: string) => fill(words(ASK_WORDS, askLang(taskId))[k], { task: taskTitle(taskId), phone: name(device) });

  const ask = (taskId: string, device: string, said?: { seq: number; text: string }) => {
    const card = o.tasks.get(taskId);
    const q: Question = { id: "handset_use", text: askWords("use", taskId, device), blocking: true, reversible: false, handset: { kind: "use", device, name: name(device), ...(said ? { said } : {}) } };
    asking.set(taskId, ""); // the decision's id arrives with its event, right behind this report
    const body: Bodies["report"] = { taskId, state: "needs_input", summary: askWords("useLine", taskId, device), questions: [q], evidence: [] };
    o.log.append({ persona: card?.persona, stream: `task:${taskId}`, origin: "task", kind: "report", body });
    if (!said) o.tasks.setState(taskId, "needs_you", (card?.residency as any) ?? "hot");
  };

  /**
   * D1189: the person's own words may already be the yes. True: they were, and the loan was started (or
   * waits for the unlock, as any Go). It is recorded as an answered ask, so Stop, the record and what one
   * yes covers are the same as for a tap.
   */
  const lendOnWords = (taskId: string, device: string): Promise<boolean> => {
    const under = saidLooks.get(taskId);
    if (under) return under;
    const look = (async () => {
      const at = now();
      const was = o.tasks.get(taskId)?.attention;
      const others = o.phones?.().filter((p) => p.id !== device).map((p) => p.name) ?? [];
      const since = lostAt.get(taskId);
      const words = await o.said!({ taskId, device, phone: name(device), others, ...(since !== undefined ? { since } : {}) }).catch((e) => void console.warn(`[handset] reading their words failed: ${(e as Error).message}`));
      // While it was read, the person may have stopped it, taken the phone off, or the task ended.
      if (!words || stopped.has(taskId) || (lostAt.get(taskId) ?? -1) >= at || bound.get(taskId) !== device || !added(device) || loans.has(device) || asking.has(taskId) || granted.has(taskId) || o.tasks.get(taskId)?.attention !== was) return false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const started = new Promise<boolean>((res) => {
        saidStart.set(taskId, res as (p: Promise<boolean>) => void);
        timer = setTimeout(() => res(false), callMs);
      });
      ask(taskId, device, words);
      await started;
      clearTimeout(timer);
      return true;
    })().finally(() => {
      saidLooks.delete(taskId);
      saidStart.delete(taskId);
    });
    saidLooks.set(taskId, look);
    return look;
  };

  /** D247: the task needs a phone and this one's app is here, without 用这台手机: one card to turn it on. */
  const askSetup = (taskId: string, device: string) => {
    const card = o.tasks.get(taskId);
    const q: Question = { id: "handset_setup", text: askWords("setup", taskId, device), blocking: true, reversible: false, handset: { kind: "setup", device, name: name(device) } };
    setups.set(taskId, { device, decisionId: "", go: false }); // the id arrives with its decision event
    const body: Bodies["report"] = { taskId, state: "needs_input", summary: askWords("setupLine", taskId, device), questions: [q], evidence: [] };
    o.log.append({ persona: card?.persona, stream: `task:${taskId}`, origin: "task", kind: "report", body });
    o.tasks.setState(taskId, "needs_you", (card?.residency as any) ?? "hot");
  };

  /** D247: the person tapped the card: the guide opens on that phone (or it is already on: the task goes). */
  const guide = (taskId: string) => {
    const s = setups.get(taskId);
    if (!s) return;
    if (added(s.device)) {
      setups.delete(taskId);
      void lend(taskId);
      return;
    }
    const l = pages.get(s.device) ?? links.get(s.device);
    // Android's switch is already on there: nothing left for the person to do, so it is added now.
    if (l && l.state.service && l.state.bridge >= HANDSET_BRIDGE) return void api.set(s.device, true);
    // D331: the guide opens in the app's page; the app's own link (up while its switch is on) has none.
    if (!l || l.sock.native) return void guideOnLink.add(s.device);
    try {
      l.sock.send({ t: "handset_guide", taskId });
    } catch {
      guideOnLink.add(s.device);
    }
  };

  /** D331: why the home can't reach this phone now, from what it last said. */
  const awayOf = (device: string): HandsetAway => {
    const st = links.get(device)?.state ?? lastState.get(device);
    if (!st) return "unknown";
    if (st.limited) return "limited";
    if (st.bridge < HANDSET_BRIDGE_STANDING) return "old";
    return "offline";
  };

  /** D331: where a task's loan stands while it isn't on yet (undefined: lent, or not asked for). */
  const waitOf = (taskId: string): { wait: HandsetWait; away?: HandsetAway } | undefined => {
    if (loanOf(taskId)) return undefined;
    if (asking.has(taskId)) return { wait: "asking" };
    if (!toStart.has(taskId) && !granted.has(taskId)) return undefined;
    const device = bound.get(taskId);
    if (!device) return undefined;
    const link = links.get(device);
    if (link && (link.state.locked || link.state.waiting === taskId || startFail.get(taskId) === "locked")) return { wait: "unlock" };
    if (!link || startFail.get(taskId) === "unanswered") return { wait: "away", away: awayOf(device) };
    return { wait: "starting" };
  };

  /** Before every phone tool: the loan must be this task's, and the phone must be answering (D253). */
  const ready = async (taskId: string, read?: { again: boolean }): Promise<void> => {
    recall(taskId);
    const why = stopped.get(taskId);
    if (why) throw new Error(why);
    // D339: the person wrote to the task after Stop: one new card, said as such (the ask below).
    const again = reopened.delete(taskId) || !!read?.again;
    const device = bound.get(taskId);
    if (device && !added(device) && o.deviceName(device) !== undefined) {
      const s = setups.get(taskId);
      if (!s) {
        askSetup(taskId, device);
        throw new Error(`${HANDSET_SETUP_ASKED(name(device))} ${ONE_ASK}`);
      }
      throw new Error(HANDSET_SETUP_WAIT(name(device)));
    }
    if (!device || !added(device)) throw new Error("this task doesn't have the user's phone");
    const mineNow = loanOf(taskId);
    if (mineNow) {
      // D253: said at once, never a blind wait: a phone that is away, locked or quiet gets nothing.
      const link = links.get(device);
      // D331: the person locked it: the loan is paused (a locked phone may not answer), and it carries on
      // only when they say so on the phone.
      if (mineNow.paused || link?.state.paused) throw new Error(link?.state.paused === "asking" ? HANDSET_PAUSED_ASKING(name(device)) : HANDSET_PAUSED(name(device)));
      if (!link || quiet.has(device) || now() - (heard.get(device) ?? 0) > quietMs) {
        quietTold.add(taskId);
        throw new Unanswered(`${name(device)} isn't answering right now (${whyQuiet(device)}). Nothing was sent. Don't retry now: end your turn; a message arrives when it answers again, or when the loan ends.`);
      }
      // D280: the screen went off by itself (a timeout): the loan holds; told when it is on again.
      if (link.state.asleep) {
        asleepTold.add(taskId);
        throw new Error(HANDSET_ASLEEP(name(device)));
      }
      if (link.state.locked) {
        // An app from before D331 gave the phone back on a lock; a newer one is pausing it now.
        if (link.state.bridge >= HANDSET_BRIDGE_STANDING) throw new Error(HANDSET_PAUSED(name(device)));
        endLoan(taskId, "locked", true);
        throw new Error(HANDSET_LOCKED(name(device)));
      }
      return;
    }
    // A loan that ended by a lock or a lost phone: said once, soon after; the next tool asks again.
    // D255: only soon after. On hel the next tool came six hours later and said the old loss again
    // ("Don't retry"), so the task gave up instead of asking for a new loan.
    const was = ended.get(taskId);
    if (was) {
      ended.delete(taskId);
      if (now() - was.at < endedMs) throw new Error(was.text);
    }
    const other = loans.get(device);
    if (other) throw new Error(`${name(device)} is lent to another task ("${taskTitle(other.taskId)}") right now. Wait for it, or report that you need the phone.`);
    // D331: said as it stands: the card asking, or a Go given and the phone locked, away or starting.
    const w = waitOf(taskId);
    if (w) throw new Error(w.wait === "asking" ? HANDSET_WAIT_ASKING(name(device)) : w.wait === "unlock" ? HANDSET_WAIT_UNLOCK(name(device)) : w.wait === "away" ? HANDSET_WAIT_AWAY(name(device), w.away ?? "unknown") : HANDSET_WAIT_STARTING(name(device)));
    // D1189: they may have said it already, in their own words.
    if (!read && o.said) {
      const lent = await lendOnWords(taskId, device);
      if (lent && loanOf(taskId)) throw new Error(mayUse(device));
      return ready(taskId, { again });
    }
    ask(taskId, device);
    if (again) throw new Error(HANDSET_ASK_AGAIN(name(device)));
    throw new Error(`Asked the user whether you may use ${name(device)}, their own phone, now: one card. ${ONE_ASK} End your turn; a message arrives when it's on (or if they say no).`);
  };

  // The person's answers, and tasks that stop.
  const offLog = o.log.subscribe((e) => {
    if (e.kind === "decision") {
      const b = e.body as Bodies["decision"];
      if (!b.taskId) return;
      const su = b.handset?.kind === "setup" ? setups.get(b.taskId) : undefined;
      const rc = b.handset?.kind === "record" ? recs.get(b.taskId) : undefined;
      if (su) su.decisionId = b.decisionId;
      else if (rc) rc.decisionId = rc.decisionId === "" ? b.decisionId : rc.decisionId;
      else if (b.handset?.kind === "record") moot(b.decisionId); // its recording already ended
      else if (b.handset) asking.set(b.taskId, b.decisionId);
      else if (b.phone?.kind === "user" && bound.has(b.taskId)) {
        theirTurn.set(b.taskId, b.decisionId);
        if (loanOf(b.taskId)) void lend(b.taskId);
      }
      return;
    }
    if (e.kind === "decision_resolved") {
      const r = e.body as Bodies["decision_resolved"];
      // D280: 不录了 / Skip recording on the card (the person's own answer; the home's own closes clear the id first).
      for (const [taskId, rec] of recs) {
        if (!rec.decisionId || rec.decisionId !== r.decisionId) continue;
        rec.decisionId = undefined;
        if (rec.state !== "asking") continue;
        recs.delete(taskId);
        for (const w of rec.waiters.splice(0)) w({ error: "the user skipped it" });
        if (links.has(rec.device)) void call(rec.device, "record_stop", { session: taskId, id: rec.id, skip: true }).catch(() => {});
        o.tell?.(taskId, HANDSET_RECORD_NO(name(rec.device), "the user chose not to record it (不录了 / Skip recording)"));
        changed();
      }
      for (const [taskId, s] of setups) {
        if (s.decisionId !== r.decisionId) continue;
        if (r.option === "go") (s.go = true), granted.add(taskId), guide(taskId);
        else {
          const no = mine.has(taskId) ? HANDSET_MINE_NO : HANDSET_SETUP_NO;
          setups.delete(taskId), noted(taskId, no, false), o.tell?.(taskId, no);
        }
      }
      for (const [taskId, id] of asking) {
        if (id !== r.decisionId) continue;
        asking.delete(taskId);
        if (r.option === "go") {
          granted.add(taskId);
          const started = lend(taskId);
          saidStart.get(taskId)?.(started);
        } else if (mine.has(taskId)) noted(taskId, HANDSET_MINE_NO, true), o.tell?.(taskId, HANDSET_MINE_NO);
        else noted(taskId, HANDSET_SAID_NO, true), o.tell?.(taskId, "The user said no to lending you their phone for this. Carry on without it, or report in one line what you'd need it for.");
      }
      for (const [taskId, id] of theirTurn) {
        if (id !== r.decisionId) continue;
        theirTurn.delete(taskId);
        if (loanOf(taskId)) void lend(taskId);
      }
      return;
    }
    if (e.kind === "task_event") {
      // D339: the person's own words in a task whose phone they took back (Stop, or no on the card)
      // are their consent to be asked again: the next phone tool raises one new card. Ducter's notes,
      // the partner's words and the runner's never count.
      const b = e.body as Bodies["task_event"];
      if (b.role === "user" && b.from === "user" && reopenable.has(b.taskId) && stopped.has(b.taskId)) {
        stopped.delete(b.taskId);
        reopenable.delete(b.taskId);
        reopened.add(b.taskId);
      }
      return;
    }
    if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      if (!ACTIVE.has(b.attention)) {
        endLoan(b.taskId, "done", true);
        bound.delete(b.taskId);
        asking.delete(b.taskId);
        theirTurn.delete(b.taskId);
        setups.delete(b.taskId);
        mine.delete(b.taskId);
        ended.delete(b.taskId);
        reopenable.delete(b.taskId);
        reopened.delete(b.taskId);
        lostBack.delete(b.taskId);
        // D255: a recording on its way to the home is still taken (and kept in the task's evidence).
        if (recs.get(b.taskId)?.state !== "saving") recs.delete(b.taskId);
      }
    }
  });

  const deviceFor = (taskId: string): PhoneDevice => {
    const dev = () => {
      const d = bound.get(taskId);
      if (!d) throw new Error("this task doesn't have the user's phone");
      return d;
    };
    const filler = () => {
      if ((links.get(dev())?.state.bridge ?? 0) < HANDSET_BRIDGE_FILL) throw new Error(`The Ducter app on ${name(dev())} is too old to fill what the user saved: they update Ducter there (it offers the update itself). Say so in one line; until then the user does this step (phone_ask_user).`);
    };
    const noShell = (): Promise<never> => Promise.reject(new Error("not on the user's own phone"));
    const c = <T>(m: HandsetMethod, a: Record<string, unknown> = {}, ms?: number) =>
      call<T>(dev(), m, { ...a, session: taskId }, ms).catch((e: Error) => {
        // D253: the task is told when it answers again.
        if (e instanceof Unanswered) quietTold.add(taskId);
        throw e;
      });
    return {
      state: () => (loanOf(taskId) ? "running" : "stopped"),
      ensure: () => ready(taskId),
      touch() {},
      hold: () => () => {},
      stop: async () => endLoan(taskId, "done", true),
      adb: noShell as (args: string[]) => Promise<Raw>,
      shell: noShell as (cmd: string[]) => Promise<string>,
      async jpeg() {
        const r = await c<{ data: string }>("jpeg", {}, Math.round(callMs * 1.5));
        return new Uint8Array(Buffer.from(r?.data ?? "", "base64"));
      },
      async screen(): Promise<Screen | undefined> {
        const r = await c<{ xml?: string }>("screen");
        if (!r?.xml) return undefined;
        const s = parseDump(r.xml);
        const l = loanOf(taskId);
        if (l && s.app && l.app !== s.app) (l.app = s.app), changed();
        return s;
      },
      tap: async (x, y) => void (await c("tap", { x, y })),
      swipe: async (x1, y1, x2, y2, ms) => void (await c("swipe", { x1, y1, x2, y2, ...(ms != null ? { ms } : {}) })),
      key: async (code) => {
        if (!/^KEYCODE_[A-Z0-9_]+$/.test(code)) throw new Error("not a key code");
        await c("key", { code });
      },
      text: async (s) => void (await c("text", { s: s.slice(0, 2000) })),
      front: async () => (await c<{ app: string }>("front"))?.app ?? "",
      apps: async () => (await c<{ apps: { pkg: string; label?: string }[] }>("apps"))?.apps ?? [],
      launch: async (pkg) => {
        if (!/^[A-Za-z][\w]*(\.[\w]+)+$/.test(pkg)) throw new Error(`not an app id: ${pkg}`);
        await c("launch", { pkg });
      },
      place: async () => {
        filler();
        const r = await c<Partial<PhonePlace>>("place");
        if (!r?.app) throw new Error("no app is in front");
        return { app: r.app, name: String(r.name || r.app).replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 60) || r.app, certs: Array.isArray(r.certs) ? r.certs.map(String) : [], browser: r.browser === true };
      },
      fill: async (a) => {
        filler();
        await c("fill", { app: a.app, l: a.bounds[0], t: a.bounds[1], r: a.bounds[2], b: a.bounds[3], s: a.value });
      },
      size: async () => (await c<{ width: number; height: number }>("size")) ?? { width: 0, height: 0 },
    };
  };

  /** The phone a new phone task would use: an added one, the one connected most recently first. */
  const choose = (): string | undefined => {
    const list = Object.keys(saved).filter(added);
    list.sort((a, b) => (links.has(b) ? 1 : 0) - (links.has(a) ? 1 : 0) || (lastLinked.get(b) ?? 0) - (lastLinked.get(a) ?? 0));
    return list[0];
  };

  /** D255: a recording's state as the phone says it (its hello): the task hears each change once. */
  const took = (deviceId: string, r: HandsetRecording) => {
    const rec = recs.get(r.session);
    if (!rec || rec.device !== deviceId || rec.id !== r.id) return;
    const phone = name(deviceId);
    if (r.state === "on" && rec.state === "asking") {
      rec.state = "on";
      // D280: the person answered on the phone: the card that asked them resolves by itself.
      closeRecordCard(rec, "go", "user");
      o.tell?.(r.session, HANDSET_RECORDING(phone));
      changed();
    } else if ((r.state === "declined" || r.state === "failed") && (rec.state === "asking" || rec.state === "on")) {
      recs.delete(r.session);
      closeRecordCard(rec, "hold", /no answer/.test(r.error ?? "") ? "default" : "user");
      for (const w of rec.waiters.splice(0)) w({ error: r.error ?? "it didn't start" });
      o.tell?.(r.session, HANDSET_RECORD_NO(phone, r.error ?? (r.state === "declined" ? "the user didn't allow it" : "Android couldn't record")));
      changed();
    } else if (r.state === "saving" && rec.state !== "saving") {
      rec.state = "saving";
      if (r.partial) rec.partial = true;
    }
  };

  const api: Handsets = {
    hello(deviceId, sock, state) {
      // D255: while the app's own link is up it speaks for the phone; its page's hellos are kept as the
      // fallback for when that link goes, and otherwise left alone (the same app, said twice).
      if (!sock.native) {
        pages.set(deviceId, { sock, state });
        if (links.get(deviceId)?.sock.native) return void changed();
      }
      const n = (hellos.get(deviceId) ?? 0) + 1;
      hellos.set(deviceId, n);
      const bootWas = boots.get(deviceId);
      if (state.boot) boots.set(deviceId, state.boot);
      links.set(deviceId, { sock, state });
      lastState.set(deviceId, state);
      lastLinked.set(deviceId, now());
      const g = graces.get(deviceId);
      if (g) clearTimeout(g), graces.delete(deviceId);
      answered(deviceId);
      // The phone no longer holds a loan the home thought it did: it ended there (D253: the app
      // says why; an app from before D253 can't, and that counts as Stop: never revived).
      const l = loans.get(deviceId);
      if (l && state.session !== l.taskId) {
        const e = state.ended?.session === l.taskId ? state.ended.why : undefined;
        const why: HandsetEnd = e === "network" ? "lost" : (e ?? (state.bridge >= HANDSET_BRIDGE_LIFE ? "lost" : "stop"));
        // D255: why it was lost, as far as the phone's word goes: its own link couldn't reach the home
        // (network); it holds no loan and remembers none (the app's process started again: closed or
        // killed); it heard no beat over a page link (paused) or over its own link (quiet).
        const cause: LostCause | undefined = why !== "lost" ? undefined : e === "network" ? "network" : !e || (state.boot && bootWas && state.boot !== bootWas) ? "killed" : state.link === "native" ? "quiet" : "paused";
        if (why === "stop") void o.interrupt?.(l.taskId);
        // It is answering now (this hello): the loss is said once, with no "back" after it.
        endLoan(l.taskId, why, false, cause, true);
      } else if (l && state.paused) {
        // D331: the person locked it: paused (said once per change), never given back by the lock alone.
        if (!l.paused) l.paused = now();
        if (l.pausedAs !== state.paused) {
          l.pausedAs = state.paused;
          o.tell?.(l.taskId, state.paused === "asking" ? HANDSET_PAUSED_ASKING(name(deviceId)) : HANDSET_PAUSED(name(deviceId)));
        }
      } else if (l && l.paused) {
        // They chose 继续借给它 / Keep lending on the phone: lent again.
        l.paused = undefined;
        l.pausedAs = undefined;
        o.tell?.(l.taskId, HANDSET_RESUMED(name(deviceId)));
      } else if (l && state.locked && !state.asleep && state.bridge < HANDSET_BRIDGE_STANDING) endLoan(l.taskId, "locked", true);
      // D280: a screen that went off by itself is on again: a task a tool told so hears it.
      else if (l && !state.asleep && asleepTold.delete(l.taskId)) o.tell?.(l.taskId, HANDSET_AWAKE(name(deviceId)));
      // D255: what the phone says of a recording asked for in a loan.
      if (state.recording) took(deviceId, state.recording);
      // D253: the phone shows a loan the home doesn't hold (a start that answered too late, a loan
      // ended here while it was away): it ends there too, so an old yes never comes back.
      if (state.session && loans.get(deviceId)?.taskId !== state.session && !starting.has(state.session)) void call(deviceId, "stop", { session: state.session }).catch(() => {});
      // Android's switch is on (its only use is this) and the person never took 用这台手机 off here:
      // the phone is added, however the switch got on (in an earlier version, from Settings, with the
      // guide closed). Before, only the switch going on while the guide was open added it, so a phone
      // whose switch was on already stayed unadded and phone work fell to Ducter's own phone.
      if (state.service && state.bridge >= HANDSET_BRIDGE && saved[deviceId] === undefined && o.deviceName(deviceId) !== undefined) {
        saved[deviceId] = { added: true };
        write();
        guideOnLink.delete(deviceId);
        for (const [taskId, s] of [...setups]) if (s.device === deviceId && s.go) setups.delete(taskId), void lend(taskId);
      }
      // D331: 不借了 / Not now on a Go that waited for the unlock (said in its hello when its link was down).
      const en = state.ended;
      if (en?.why === "taken" && bound.get(en.session) === deviceId && (toStart.has(en.session) || granted.has(en.session)) && !loanOf(en.session)) endLoan(en.session, "taken", false);
      // A Go given while it was locked or away starts now. A phone that already waits for its unlock with this
      // very Go is left alone: asked again it would say the same, and saying so is itself a state (D331).
      const waits = (state.locked || state.awake === false) && state.waiting;
      for (const taskId of [...toStart]) if (bound.get(taskId) === deviceId && waits !== taskId) void lend(taskId);
      // D253: a task whose loan was lost hears the phone is back (a new loan is a new card). D255: only
      // on a later hello than the loss, and only once the phone has answered a call: on hel "lost" and
      // "back" came 3 ms apart from one hello, and the phone didn't work.
      for (const [taskId, at] of [...lostBack]) {
        if (bound.get(taskId) !== deviceId || state.locked || n <= at) continue;
        lostBack.delete(taskId);
        call(deviceId, "state", {}, Math.min(callMs, 5_000)).then(
          () => {
            if (!bound.has(taskId)) return;
            ended.delete(taskId);
            o.tell?.(taskId, HANDSET_BACK(name(deviceId)));
          },
          () => bound.has(taskId) && !lostBack.has(taskId) && lostBack.set(taskId, n),
        );
      }
      // D247: a card asked to open the guide here while the app was away.
      if (guideOnLink.has(deviceId)) {
        guideOnLink.delete(deviceId);
        for (const [taskId, s] of setups) if (s.device === deviceId && s.go) guide(taskId);
      }
      changed();
    },
    gone(deviceId, sock) {
      if (pages.get(deviceId)?.sock === sock) pages.delete(deviceId);
      const l = links.get(deviceId);
      if (!l || l.sock !== sock) return void changed();
      links.delete(deviceId);
      for (const [id, p] of pending) {
        if (p.device !== deviceId) continue;
        clearTimeout(p.timer);
        pending.delete(id);
        p.reject(new Unanswered(`${name(deviceId)} went away mid-step (the Ducter app on it closed or lost its connection). The step may or may not have happened. Don't retry now: end your turn; a message arrives when it's back.`));
      }
      // D255: the app's own link went (a network change, a new address): its page's link carries on
      // when there is one, the app reconnects with backoff, and the beat's 15 s rule decides.
      const page = pages.get(deviceId);
      if (sock.native && page) links.set(deviceId, page);
      // D253: lent, and its page gone: the loan ends unless the app is back within a few seconds
      // (a page reload); the app ends it on its side too once it hears nothing.
      else if (!sock.native && loans.has(deviceId) && !graces.has(deviceId)) {
        const t = setTimeout(() => {
          graces.delete(deviceId);
          const lo = loans.get(deviceId);
          if (lo && !links.has(deviceId)) endLoan(lo.taskId, "lost", false, "gone");
        }, graceMs);
        (t as { unref?: () => void }).unref?.();
        graces.set(deviceId, t);
      }
      changed();
    },
    answer(deviceId, r) {
      const p = pending.get(String(r.id ?? ""));
      if (!p || p.device !== deviceId) return;
      clearTimeout(p.timer);
      pending.delete(String(r.id));
      answered(deviceId);
      if (r.ok) p.resolve(r.result ?? null);
      else p.reject(new Error(String(r.error ?? "the phone said no")));
    },
    set(deviceId, on) {
      if (o.deviceName(deviceId) === undefined) return { ok: false, reason: "unknown_device" };
      if (!on) {
        // D253: every task that has this phone (lent, or asking for it) never has it again.
        for (const [taskId, d] of [...bound]) if (d === deviceId) endLoan(taskId, "removed", true);
        // Android's own switch goes off with the chip (the service turns itself off there).
        if (links.has(deviceId)) void call(deviceId, "off").catch(() => {});
        // Kept as not added (not deleted): a switch still on doesn't add it back by itself.
        saved[deviceId] = { added: false };
        write();
        changed();
        return { ok: true };
      }
      const l = links.get(deviceId);
      if (!l) return { ok: false, reason: "not_android" };
      if (l.state.bridge < HANDSET_BRIDGE) return { ok: false, reason: "old_app" };
      if (!l.state.service) return { ok: false, reason: "service_off" };
      saved[deviceId] = { added: true };
      write();
      guideOnLink.delete(deviceId);
      // D247: the tasks whose card the person tapped to turn it on go on now (that tap was their yes).
      for (const [taskId, s] of [...setups]) if (s.device === deviceId && s.go) setups.delete(taskId), void lend(taskId);
      changed();
      return { ok: true };
    },
    async stop(taskId, phone, why) {
      const ids = taskId ? [taskId] : phone ? [...loans.values()].filter((l) => l.device === phone).map((l) => l.taskId) : [];
      let any = false;
      for (const id of ids) {
        if (!loanOf(id) && !asking.has(id) && !toStart.has(id) && !granted.has(id) && !saidLooks.has(id)) continue;
        any = true;
        const w = why ?? "stop";
        // Stop interrupts the turn (the person said stop); a lock or a lost phone tells it (endLoan).
        if (w === "stop") await o.interrupt?.(id);
        // D255: the phone said why it lost the loan, and it is saying so now (it answers).
        const viaNative = links.get(phone ?? "")?.state.link === "native";
        if (w === "taken" || w === "expired") endLoan(id, w, !phone);
        else if (w === "lost" || w === "network") endLoan(id, "lost", !phone, w === "network" ? "network" : viaNative ? "quiet" : "paused", !!phone);
        else endLoan(id, w, !phone);
      }
      return any;
    },
    view(deviceId, platform) {
      const l = links.get(deviceId);
      if (!isAndroidApp(platform) && !l) return undefined;
      const loan = loans.get(deviceId);
      return {
        added: !!saved[deviceId]?.added,
        able: !!l && l.state.bridge >= HANDSET_BRIDGE,
        ...(l ? { state: { sdk: l.state.sdk, model: l.state.model, ...(l.state.foldable ? { foldable: true } : {}), service: l.state.service, ...(l.state.restricted !== undefined ? { restricted: l.state.restricted } : {}), pictures: l.state.pictures } } : {}),
        linked: !!l,
        ...(pages.get(deviceId)?.state.dial ? { dial: true } : {}),
        ...(loan ? { using: { taskId: loan.taskId, title: taskTitle(loan.taskId), ...(loan.app ? { app: loan.app } : {}), ...(loan.paused ? { paused: loan.pausedAs ?? "locked" } : quiet.has(deviceId) || !l ? { quiet: true } : {}) } } : {}),
      };
    },
    any: () => !!choose(),
    async dial(device, d) {
      const id = device && dialers().includes(device) ? device : device ? undefined : dialers()[0];
      if (!id) return { ok: false, reason: "no_phone" };
      const page = pages.get(id)!;
      const rid = `dial_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
      const r = await new Promise<{ ok: boolean; how?: DialHow; error?: string }>((done) => {
        const timer = setTimeout(() => (dials.delete(rid), done({ ok: false, error: "timeout" })), DIAL_MS);
        (timer as { unref?: () => void }).unref?.();
        dials.set(rid, { device: id, done, timer });
        try {
          page.sock.send({ t: "handset_dial_req", id: rid, callId: d.callId, to: d.to, name: d.name, sheet: d.sheet });
        } catch (err) {
          clearTimeout(timer);
          dials.delete(rid);
          done({ ok: false, error: (err as Error).message });
        }
      });
      if (r.ok) return { ok: true, device: id, phone: name(id), how: r.how ?? "rang" };
      return { ok: false, reason: r.error === "timeout" ? "timeout" : "failed", phone: name(id), ...(r.error && r.error !== "timeout" ? { error: r.error.slice(0, 200) } : {}) };
    },
    dialed(deviceId, r) {
      const w = dials.get(String(r.id ?? ""));
      if (!w || w.device !== deviceId) return;
      clearTimeout(w.timer);
      dials.delete(String(r.id));
      w.done({ ok: r.ok === true, ...(r.how ? { how: r.how } : {}), ...(r.error ? { error: r.error } : {}) });
    },
    dialers: () => dialers().map((d) => ({ device: d, name: name(d) })),
    offer() {
      const list = [...links.keys()].filter(offerable);
      list.sort((a, b) => (lastLinked.get(b) ?? 0) - (lastLinked.get(a) ?? 0));
      return list[0];
    },
    forTask(taskId, wantsPhone, opts) {
      // D253: a task's phone is bound for its life, whatever happens to it afterwards (taken off its
      // card, away, said no to): a phone task never moves to another phone by itself. Before, an
      // "any" task whose phone was removed (or went away while 用这台手机 was being turned on)
      // fell back to Ducter's phone mid-task.
      const b = bound.get(taskId);
      if (b) return b;
      if (!wantsPhone) return undefined;
      const card = o.tasks.get(taskId);
      if (!card || !ACTIVE.has(String(card.attention))) return undefined;
      const d = choose() ?? (opts?.offer || opts?.mine ? api.offer() : undefined);
      if (d) bound.set(taskId, d);
      if (d && opts?.mine) mine.add(taskId);
      return d;
    },
    device: deviceFor,
    blind: (taskId) => theirTurn.has(taskId) || recs.get(taskId)?.state === "asking",
    blindText: (taskId) => (recs.get(taskId)?.state === "asking" && !theirTurn.has(taskId) ? HANDSET_RECORD_BLIND(name(bound.get(taskId) ?? "")) : HANDSET_BLIND),
    async record(taskId) {
      const device = bound.get(taskId);
      if (!device || !loanOf(taskId)) throw new Error("this task doesn't have the user's phone lent right now");
      const phone = name(device);
      const cur = recs.get(taskId);
      if (cur?.state === "on") return `Already recording ${phone}'s screen. Call phone_record_stop when what should be in the video is done.`;
      if (cur?.state === "asking") throw new Error(HANDSET_RECORD_BLIND(phone));
      if (cur?.state === "saving") throw new Error(`The last recording is still on its way to the home: a message says when it is saved. Wait for it before starting another.`);
      const st = links.get(device)?.state;
      if (!st || st.bridge < HANDSET_BRIDGE_NATIVE) throw new Error(`The Ducter app on ${phone} is too old to record its screen: the user updates Ducter there. Say so in one line in your report; don't ask them to start Android's own recorder.`);
      const r = await call<{ id: string; state?: string }>(device, "record", { session: taskId, maxMs: RECORD_MAX_MS });
      if (!r?.id) throw new Error(`${phone} didn't start a recording.`);
      const rec: Rec = { id: r.id, device, state: r.state === "on" ? "on" : "asking", waiters: [] };
      recs.set(taskId, rec);
      if (rec.state === "asking") askRecord(taskId, device, rec);
      changed();
      return r.state === "on" ? HANDSET_RECORDING(phone) : HANDSET_RECORD_ASKED(phone);
    },
    async giveBack(taskId) {
      const device = bound.get(taskId);
      if (!device) throw new Error("This task doesn't have the user's own phone: nothing to give back.");
      const phone = name(device);
      recall(taskId);
      const was = stopped.get(taskId);
      if (was) return was;
      if (!loanOf(taskId)) {
        // Not lent now: a card still asking for it is withdrawn, so it never lends it after all.
        if (asking.has(taskId) || toStart.has(taskId) || granted.has(taskId)) {
          endLoan(taskId, "given", true);
          return `You no longer need ${phone}: the card asking the user to lend it is closed. If the work needs it again, your next phone tool asks with a new card.`;
        }
        return `${phone} isn't lent to you right now: nothing to give back.`;
      }
      const rec = recs.get(taskId);
      if (rec?.state === "on") throw new Error(`A screen recording is running on ${phone}: phone_record_stop first (so the video comes back whole), then give it back.`);
      endLoan(taskId, "given", false);
      // Answered once the phone has let go (its pill gone); a phone that doesn't answer ends it by itself (no beat).
      if (links.has(device)) await call(device, "stop", { session: taskId }).catch(() => {});
      return HANDSET_GIVEN(phone);
    },
    recordingNow: (taskId) => /^(asking|on)$/.test(recs.get(taskId)?.state ?? ""),
    async recordStop(taskId) {
      const rec = recs.get(taskId);
      const phone = name(rec?.device ?? bound.get(taskId) ?? "");
      if (!rec) throw new Error("No recording is running in this task: phone_record_start first (or the one before was already said to be saved).");
      if (rec.state === "asking") throw new Error(HANDSET_RECORD_BLIND(phone));
      if (rec.state === "on") {
        if (!loanOf(taskId)) throw new Error(`The loan of ${phone} ended; the recording stopped with it and comes back by itself: a message says when it is saved.`);
        await call(rec.device, "record_stop", { session: taskId, id: rec.id });
        rec.state = "saving";
      }
      // The video comes back on its own request (POST /api/handset/recording); wait for it a while.
      const got = await new Promise<{ path: string; ms: number; bytes: number; partial?: boolean } | { error: string }>((res) => {
        rec.waiters.push(res);
        const t = setTimeout(() => res({ error: "timeout" }), recordWaitMs);
        (t as { unref?: () => void }).unref?.();
      });
      if ("error" in got) {
        if (got.error !== "timeout") throw new Error(`The recording didn't come back: ${got.error}.`);
        rec.waiters = [];
        return `Stopped recording ${phone}'s screen. The video is still on its way to the home: a message says when it is saved and checked. Don't say it was recorded until then.`;
      }
      return HANDSET_RECORD_SAVED({ ...got, ...(rec.why ? { why: rec.why } : {}) });
    },
    recording(deviceId, meta, bytes) {
      const rec = recs.get(meta.session);
      if (!rec || rec.device !== deviceId || rec.id !== meta.id) return { ok: false, status: 404, error: "no such recording" };
      if (bytes.length !== meta.bytes) return { ok: false, status: 422, error: `the phone said ${meta.bytes} bytes, ${bytes.length} arrived` };
      const ms = mp4Duration(bytes);
      if (ms === undefined) return { ok: false, status: 422, error: "not an MP4 video" };
      if (ms <= 0) return { ok: false, status: 422, error: "an empty video" };
      const dir = join(o.dataDir, "evidence", meta.session);
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `phone-recording-${now()}.mp4`);
      writeFileSync(path, bytes);
      const saved = { path, ms, bytes: bytes.length, ...(meta.partial || rec.partial ? { partial: true } : {}) };
      recs.delete(meta.session);
      const waiting = rec.waiters.splice(0);
      if (waiting.length) for (const w of waiting) w(saved);
      else if (bound.has(meta.session)) o.tell?.(meta.session, HANDSET_RECORD_SAVED({ ...saved, ...(rec.why ? { why: rec.why } : {}) }));
      changed();
      return { ok: true, path };
    },
    note(taskId, d) {
      const l = loanOf(taskId);
      if (!l || quiet.has(l.device)) return;
      // The pill's second line says what it is doing now, in the person's words (never awaited).
      const line = doingLine(d);
      if (line) void call(l.device, "doing", { session: taskId, line }).catch(() => {});
      // D275: the line says what it is doing *now*: after a while with no step it says it's waiting,
      // never a stale "在看屏幕" while the agent sits still (a timed wait, thinking, a long test).
      const prev = idleTimers.get(taskId);
      if (prev) clearTimeout(prev);
      const t = setTimeout(() => {
        idleTimers.delete(taskId);
        const still = loanOf(taskId);
        if (still && !quiet.has(still.device)) void call(still.device, "doing", { session: taskId, line: IDLE_LINE }).catch(() => {});
      }, idleMs);
      (t as { unref?: () => void }).unref?.();
      idleTimers.set(taskId, t);
    },
    where(taskId) {
      const d = bound.get(taskId);
      return d ? { device: d, name: name(d) } : undefined;
    },
    decorate(on) {
      for (const c of on.tasks) {
        const l = loanOf(c.taskId);
        if (l) c.handset = { device: l.device, ...(l.app ? { app: l.app } : {}), ...(l.paused ? { paused: l.pausedAs ?? "locked" } : quiet.has(l.device) || !links.has(l.device) ? { quiet: true } : {}) };
        else {
          // D331: a Go given and the loan not on yet: said as it stands (locked, away, starting); the card says asking.
          const w = waitOf(c.taskId);
          const d = bound.get(c.taskId);
          if (w && d && w.wait !== "asking") c.handset = { device: d, wait: w.wait, ...(w.away ? { away: w.away } : {}) };
        }
      }
      return on;
    },
    onChange(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
    stopAll() {
      offLog();
      for (const p of pending.values()) clearTimeout(p.timer);
      pending.clear();
      for (const t of idleTimers.values()) clearTimeout(t);
      idleTimers.clear();
      for (const l of loans.values()) if (l.beat) clearInterval(l.beat);
      for (const g of graces.values()) clearTimeout(g);
      graces.clear();
    },
  };
  return api;
}
