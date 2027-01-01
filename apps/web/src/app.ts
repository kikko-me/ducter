// The phone app's state and actions (the views read it and call these). One store, one socket.
import type { TabTo } from "./desk-model.ts";
import { unsavedEdits } from "./edits-kept.ts";
import { ACT_WAIT_MS, Acts } from "./acts.ts";
import { onWbFrame } from "./workbench-ask.ts";
import { askFilesAgain, onFileOpenFrame } from "./filelink-ask.ts";
import { likelyOpens } from "@ducter/protocol/src/likely-opens.ts";
import { onMemFileFrame } from "./mem-keep-state.ts";
import { onPastFrame, openPast } from "./past.tsx";
import { onStepsFrame } from "./past-preview.tsx";
import { onMadeFrame } from "./made.tsx";
import { onAppsFrame, openApp } from "./apps.tsx";
import { onDidFrame, openDid } from "./did.tsx";
import { onUsageFrame } from "./usage-week.tsx";
import { say } from "./set-grid.tsx";
import type { AgentModels, AgentReason, MemPluginReason, BrainNow, BrainOption, Brain, BridgeView, HarnessId, Candidate, ModelChoice, ClientFrame, Place, PlaceChoice, ConnectionReason, ConnectionView, DeviceHarness, DeviceView, DucterFolderView, GhInstallPlan, GitLoginState, MemCheckAnswer, MemDoneOp, MemDoneWhy, MemItem, MemView, OoDetect, Reach, SubjectCard, KindDefault, RuleView, ServerFrame, StandingView, ConnNever, Settings, StandInKindView, StandInPrepared, SettingsPatch, UpdateAllView, UpdateReason } from "@ducter/protocol";
import { GROUP_FULL, patchTaskAccount, tasksDevice, type TaskAccounts, APP_POINTS_MAX, MEDIA_LIMITS, QUOTES_MAX, TUWA_MCP, WATCH_LIVE, liveRefs, type MediaRef, type FileOpenError, type LineNear, type LinePlace, linePart, type QuoteLines, type QuoteWant } from "@ducter/protocol";
import { PINS_MAX, type PinView } from "@ducter/protocol/src/pins.ts";
import { keepLocal, noteFlights, prepare, tooBigWords, upload, type Pic, type ViewerState } from "./media-up.ts";
import { picturesIn } from "./media-keys.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import type { View } from "@ducter/protocol/src/session.ts";
import { Api, Connection, deviceName, movePin, myShape, pinFp, type ConnStatus, type Me, wsUrl } from "./conn.ts";
import { heard, LINK_QUIET_MS, LONG_OUTAGE_MS, linkState, memoStore, type LinkState } from "./link.ts";
import { undoLeft, wantAsk } from "./ask-run.ts"; // never ask-keys.ts: it draws, and the views need A first
import { ANSWER_TTL_MS, frameOf, Outbox, type OutItem } from "./outbox.ts";
import { taskWindows } from "./taskwin.ts";
import { destructiveChoice } from "@ducter/protocol/src/destructive.ts";
import { detectLang, langOfText, strings, TABLE_LANGS, type Handheld, type Lang, type Strings, type TableLang } from "./i18n.ts";
import { moveRefusedWords } from "./move-refused.ts";
import { askedHere, tellsWhy, type WhyPlace } from "./why-place.ts";
import { refusalSaid, waysOf, type ActHow, type Refusal } from "@ducter/protocol/src/refusals.ts";
import { prOf } from "@ducter/protocol/src/pr-state.ts";
import { takeWay } from "./refusal.tsx";
import { languageOfTexts, normalizeTag, yourLanguagesFor } from "@ducter/protocol/src/lang.ts";
import { pushState, type PushState } from "./push-client.ts";
import { isLayerEntry } from "./layer-history.ts";
import { haptic, inApp, nativeCall, nativeInfo, tellReach, tellWays } from "./native.ts";
import { copy } from "./conv-copy.ts";
import { applyLend, LEND_WAIT_MS, lendError, type LendKind, type LendState } from "./lend-view.ts";
import { attention, doneTodayOf, finished, LANE, laneOf, looksSecret, olderPage, placeOf, Store, title, windowAsk, type DecisionState, type Entry } from "./store.ts";
import { harnessName, learnModelLabels, modelName, noteAgentNames, shownDeviceName, spoken, stamp, withoutStaleAgentUpdate, withoutStaleFailure } from "./format.ts";
import { noteAcpAgents } from "./coin.tsx";
import { canFillNow, currentSplit, wideNow } from "./fold.ts";
import { kindOf, landMove, navMove, overLand, still, swapIn } from "./nav.ts";
import { forgetGlance, keepEvents, loadGlance, saveGlance, type Glance } from "./glance.ts";
import { gotKeys } from "./media-fresh.ts";
import { forgetCompose, keepCompose, keepDraft, keepLineQuotes, type LineDraft, readLineQuotes, keepTaskDrafts, readCompose, readDraft, readTaskDrafts, withoutGone } from "./follow.ts";
import type { AccountUsage, FormValues, LogEvent, PartnerAsk, ReplyWant } from "@ducter/protocol";
import { switchPlace } from "./conv-place.ts";
import { customFigureRules } from "./custom-figures.ts";
import { DEFAULT_PARTNER, normalizePartnerOrder, type CustomFigureInfo, type PartnerFigureId, type PartnerInfo, type PartnerLook, type PartnerTint } from "@ducter/protocol/src/partners.ts";
/** D565 / #374: how a partner's figure is drawn: its figure (absent: the pebble) in its clay (absent: as drawn) plus optional custom tint. */
export type Wear = { figure?: PartnerFigureId; look?: PartnerLook; tint?: PartnerTint };
/** D568: who a figure stands for (A.speakerFor). */
export type Speaker = { id?: string; name: string; wear: Wear; brand?: true };
/** D568: the product itself, for A.speakerFor. */
export const SPEAK_BRAND = "brand";
/** D1165: one account's limits: the agent, and its computer when that isn't the home. */
export const usageKey = (harness: string, device?: string) => (device && device !== "local" ? `${harness} ${device}` : harness);
import { peerInConversation, spokenPeers } from "./mem-view.ts";
import { decideAfter } from "./decide-now.ts";
import { bulkSaid } from "./bulk-said.ts";
import { firstResultSeen, markFirstResultSeen } from "./first-result.ts";

/** D543: a Map whose every change is kept a moment later (the task drafts, kept on this device). */
class KeptMap extends Map<string, string> {
  private timer?: ReturnType<typeof setTimeout>;
  private ready = false;
  constructor(
    init: Record<string, string>,
    private keep: (m: Record<string, string>) => void,
  ) {
    super(Object.entries(init));
    this.ready = true;
  }
  override set(k: string, v: string) {
    super.set(k, v);
    if (this.ready) this.later();
    return this;
  }
  override delete(k: string) {
    const had = super.delete(k);
    if (had) this.later();
    return had;
  }
  private later() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(Object.fromEntries([...this].filter(([, v]) => v.trim()))), 300);
  }
}

/** D1288: whether Tasks shows as the land, kept on this device. */
const LAND_KEY = "ducter.tasks.land";
function savedLand(): boolean {
  try {
    return localStorage.getItem(LAND_KEY) === "1";
  } catch {
    return false;
  }
}

/** D309: the partner whose conversation this device shows, kept on this device (another may show another). */
const PARTNER_KEY = "ducter.partner";
let lastPartner = DEFAULT_PARTNER;
export function savedPartner(): string {
  try {
    return localStorage.getItem(PARTNER_KEY) || lastPartner;
  } catch {
    return lastPartner;
  }
}
/** D545: how the list of partners stands beside the conversation on this device: "" as the width
 *  has it, "thin" (the faces and their numbers), "hidden". */
export type RailMode = "" | "thin" | "hidden";
const RAIL_KEY = "ducter.rail";
function savedRail(): RailMode {
  try {
    const v = localStorage.getItem(RAIL_KEY);
    return v === "thin" || v === "hidden" ? v : "";
  } catch {
    return "";
  }
}
function savePartner(id: string) {
  lastPartner = id;
  try {
    if (id === DEFAULT_PARTNER) localStorage.removeItem(PARTNER_KEY);
    else localStorage.setItem(PARTNER_KEY, id);
  } catch {}
}

/** D236: what the composer replies to: the message (a find or a part of it) and how its imprint reads. */
export interface Replying {
  seq: number;
  findId?: string;
  part?: string;
  /** D430: one line under the person's message, by its index (回复这一条 / Reply to this one). */
  ask?: number;
  from: "you" | "partner";
  quote: string;
  pics?: number;
  /** #329: one task's card under the message (D653), by its key; the imprint shows the card. */
  subject?: string;
  card?: ReplyCard;
}
/** #329: what a task card's imprint shows: its title, its state and its line, as the card said them. */
export interface ReplyCard {
  title: string;
  state: import("@ducter/protocol").SubjectState;
  line?: string;
  /** The card and its task, to say how it is now. */
  key?: string;
  taskId?: string;
}
/** #307 (D737): 引用 / Quote: a part of a message, quoted into the conversation's composer
 *  with an optional note (quotes.tsx), until the send carries it. */
export interface QuoteDraft {
  id: string;
  seq: number;
  findId?: string;
  /** The words as selected (a code block's keep their lines). */
  part: string;
  note: string;
  from: "you" | "partner";
  /** From a code block: its chip is drawn in the mono face. */
  code?: boolean;
}
export const quoteWant = (q: QuoteDraft): QuoteWant => ({ id: q.id, seq: q.seq, ...(q.findId ? { findId: q.findId } : {}), part: q.part, ...(q.note.trim() ? { note: q.note.trim() } : {}) });
export const wantOf = (r: Replying): ReplyWant => ({ seq: r.seq, ...(r.findId ? { findId: r.findId } : {}), ...(r.subject ? { subject: r.subject } : r.ask !== undefined ? { ask: r.ask } : r.part ? { part: r.part } : {}) });

/** D541: how many of another partner's newest events a peek asks for. */
const PEEK_SIZE = 50;
/** D664: the setup is looked at again at most this often when a pane opens or the person comes back. */
export const MEM_LOOK_MS = 20_000;
/** D664: how long the spinner waits for the home's answer before it lets go. */
export const MEM_LOOK_WAIT_MS = 15_000;
/** D552: how long a Mem install or update this window asked for reads busy without the home's word (the frame with its task comes in a second or two). */
const MEM_SENDING_MS = 15_000;
/** The most a cursor replay sends at once (core's ws.ts REPLAY_MAX). */
const REPLAY_MAX = 5000;
/** D284: an opened task's newest window, each older page after it, and how far the background pages. */
export const HISTORY_FIRST = 200;
export const HISTORY_PAGE = 300;
/** D509: an older page of the conversation (events; about a tenth are messages). */
export const OLDER_PAGE = 300;
export const HISTORY_LIMIT = 2000;

/** An iPad says "this iPad" where a phone says "this phone" (D176). */
/** D176, D330: what this browser is in the copy's own words: an iPad, a phone, or a computer. */
export const HANDHELD: Handheld = typeof navigator === "undefined" ? "phone" : deviceName().name.startsWith("iPad") ? "ipad" : /^(ios|android)/.test(deviceName().platform) ? "phone" : "computer";

/** full (D184): wide, the level takes the whole screen as the Mac shows it, instead of standing
 *  beside the conversation. A phone ignores it. */
export type Route = { name: "conv" } | { name: "onhand"; full?: boolean } | { name: "task"; id: string; full?: boolean; /** D1297: opened from the land. "over": as a panel over it; "page": the whole page, the land one step back. */ land?: "over" | "page" };

/** #onhand, #onhand/full, #task=<id>, #task=<id>/full (an id is encoded, so it holds no "/"). */
export function routeHash(r: Route): string {
  const full = r.name !== "conv" && r.full ? "/full" : "";
  return r.name === "onhand" ? `#onhand${full}` : r.name === "task" ? `#task=${encodeURIComponent(r.id)}${full}${r.land === "over" ? "/map" : r.land === "page" ? "/map-page" : ""}` : "";
}

/** D1297: the whole page's words, between it and its panel: "off" they go, "on" they come (app.css, data-leaf). Paper moves in between. */
export function leafing(how: "off" | "on", ms: number, then?: () => void) {
  const root = document.documentElement;
  root.dataset.leaf = how;
  leafing.busy = how === "off";
  setTimeout(() => {
    then?.();
    if (root.dataset.leaf === how) delete root.dataset.leaf;
    leafing.busy = false;
  }, ms);
}
leafing.busy = false;

const isFull = (r: Route) => r.name !== "conv" && !!r.full;
/** A move that changes the layout (beside ↔ whole screen) on a wide screen. */
export const morphs = (a: Route, b: Route) => isFull(a) !== isFull(b) && wideNow();

/** Runs a layout change inside a view transition where there is one: the panes slide to their new
 *  places (static/app.css, ::view-transition-*). Without one, or under reduced motion, at once. */
export function morph(apply: () => void) {
  const d = typeof document === "object" ? (document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown }) : undefined;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!d?.startViewTransition || still) return apply();
  d.startViewTransition(() => {
    apply();
    // Preact renders the new layout in a microtask (A.changed → the app's state); a timer runs
    // after it. Never wait for a frame here: WebKit holds frames while this callback runs, so a
    // requestAnimationFrame never came and every change waited out WebKit's 4 s timeout (D209).
    return new Promise<void>((r) => setTimeout(r, 0));
  });
}
/** Settings (D150) is a list of sections; page is the one pushed ("" is the list). */
export type SettingsPage = "" | "partner" | "memory" | "peers" | "notify" | "accounts" | "todos" | "import" | "chats" | "autofill" | "devices" | "phone" | "plugins";
export type Sheet = { kind: "decision"; id: string } | { kind: "settings"; page?: SettingsPage } | { kind: "newtask" } | { kind: "switch" } | { kind: "convfind" } | { kind: "past" } | { kind: "did" } | { kind: "pins" } | { kind: "app"; id: string } | { kind: "apps" } | { kind: "recall"; seq: number } | { kind: "learned" } | { kind: "shadow" } | { kind: "pile" } | { kind: "hand" } | { kind: "review"; groupId: string } | { kind: "addfolder" } | { kind: "keys" } | null;

/**
 * D455: what is typed over the folder browser: a path (it starts with / or ~) names the folder to
 * list, ending in what to narrow it to; anything else narrows the folder shown. dir is "" when
 * the folder shown is the one to narrow. The Mac's browseNeedle.
 */
export function browseNeedle(typed: string, shown: string, home: string): { dir: string; needle: string } {
  let s = typed.trim();
  if (!s.startsWith("/") && !s.startsWith("~")) return { dir: "", needle: s };
  if (s === "~") s = "~/";
  if (s.startsWith("~/") && home) s = home.replace(/\/+$/, "") + s.slice(1);
  const i = s.lastIndexOf("/");
  let dir = s.slice(0, i) || "/";
  const needle = s.slice(i + 1);
  if (dir.replace(/\/+$/, "") === shown.replace(/\/+$/, "")) dir = "";
  return { dir, needle };
}

/** 开一个任务 / New task's sheet (D128): what the user chose and typed, and how starting went. */
export interface NewTaskDraft {
  words: string;
  /** D285: 带着它开新任务 / New task from this: the earlier task its brief carries findings from. */
  from?: { taskId: string; title: string };
  /** D341: picked from 待办来源 / To-do sources: the task is bound to this to-do. */
  item?: import("@ducter/protocol").SourceItemRef;
  placeKey: string; // the folder picked by hand; "none" = No folder picked; "" = nothing picked: their words decide
  /** D1266: the folder their words are about, as the home read it: the words it answers, the ask in flight, the answer. */
  read?: { words: string; ask: string; place?: PlaceChoice };
  prefill?: Place;
  branch: string; // "" = the repo's default
  branchOpen: boolean;
  pick: string; // a candidate key; "" = the top one
  sending: string; // the clientId in flight
  err: string;
  computer?: string; // D157: the computer chosen (a device id); "" = the suggested one
  computerOpen?: boolean;
  // D185: the one list open under the pills ("place", "who", "when"; the branch and computer
  // keep their own flags), when it starts ("" now, "at", "every", "when", "until") with its
  // day (0 today, 1 tomorrow, 2 the day after), time, schedule (0 every day, 1 weekdays,
  // 2 weekly on weekday, 3 every few hours, hours an index of EVERY_HOURS) and condition;
  // again keeps the sheet after a start (⇧⌘⏎), started says what just started.
  list?: string;
  when?: "" | "at" | "every" | "when" | "until";
  atDay?: number;
  atTime?: string;
  every?: number;
  weekday?: number;
  hours?: number;
  condition?: string;
  again?: boolean;
  started?: string;
  startedTask?: string;
  /** D1154: asked for beside an open task: which one, and where it stands there. */
  beside?: { with: string; to: TabTo };
  // D202: the model and effort picked for the chosen agent ("" = the remembered one, else the
  // suggestion and the model's own default); pending: an agent on another computer waiting for a
  // folder there (the place list then shows only that computer's, placeOnly its device id).
  model?: string;
  effort?: string;
  pending?: string;
  placeOnly?: string;
  // D203: 找一个文件夹… / Find a folder… (list "browse"): the computer looked through (a device
  // id), the folder asked for, the answer once it lands; adding: the clientId of its project_add;
  // wantBranch: the branch to keep once the copy picked on another computer says its branches.
  // D455: filter, what is typed over the list (a name to narrow it, or a path).
  browse?: { device: string; cid: string; path?: string; res?: Extract<ServerFrame, { t: "folder_browse_result" }>; filter?: string; at?: number; lastOk?: string };
  adding?: string;
  // D204: 从 Git 地址加… / Add from a Git address… (list "clone"): the computer it clones on (a
  // device id), the address typed, the clientId of the clone in flight (busy), and why it failed.
  // D272: failedAccess: the last clone failed for access (a sign-in then retries it); signedIn: the
  // one-time line after a sign-in there.
  clone?: { device: string; address: string; cid?: string; err?: string; failedAccess?: boolean; signedIn?: string };
  wantBranch?: string;
  /** D1142: the chosen repo on a computer with no copy yet: its code goes there first. */
  clonePlace?: PlaceChoice;
  // D272: 加一个文件夹… on that computer (list "add"): the three ways; 新建一个文件夹 (list "newfolder").
  add?: { device: string };
  newFolder?: { device: string; name: string; cid?: string; err?: string };
  // D272: where each computer stands with GitHub (key: the frame's device, "" for the home), and the
  // sign-in panel (list "gh"): its clientId, the code and link once gh gives them, the token mode.
  gh?: Record<string, GitLoginState>;
  ghPanel?: GhPanel;
}

/** D272/D345: which sign-in panel: New task's, Settings › 待办来源's 连上 GitHub, or (D1145) a computer's own card. */
export type GhWhich = "nt" | "todos" | "dev";

/**
 * D272: a GitHub sign-in panel in flight: its clientId, the code and link once gh gives them, the
 * token mode. D345: for "todos" (连上 from 待办来源: signed in, the home adds GitHub); install: no gh
 * on the home and how Ducter would put it there; installing: it is being put there; reason: why the
 * last try failed (each with its own next step); sending: a pasted token is with gh.
 */
export interface GhPanel {
  device: string;
  cid: string;
  for?: "todos";
  code?: string;
  url?: string;
  err?: string;
  nogh?: boolean;
  install?: GhInstallPlan;
  installing?: { how: GhInstallPlan["how"]; where: string; progress?: number };
  reason?: GitLoginState["reason"];
  /** What this panel last asked of the home (再试一次 asks it again). */
  via?: "install" | "start";
  token?: boolean;
  tokenText?: string;
  sending?: boolean;
  copied?: boolean;
}

/** D185: the "every few hours" the sheet offers. */
export const EVERY_HOURS = [1, 2, 4, 8];
const WHO = "ducter.newtask.who";
const TUNE = "ducter.newtask.tune";

/** A typed time as "HH:MM" (9, 9:00, 21:30, 9.30, 9：30), or "" when it isn't one. */
export function parseClock(s: string | undefined): string {
  const m = /^\s*(\d{1,2})(?:\s*[:.：]\s*(\d{2}))?\s*$/.exec(s ?? "");
  if (!m) return "";
  const h = Number(m[1]), mm = Number(m[2] ?? 0);
  return h > 23 || mm > 59 ? "" : `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

const tzNow = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const placeKey = (p: Place): string =>
  p.kind === "repo" ? `${p.device || "local"} ${p.repoPath.replace(/\/+$/, "")}` : p.kind === "folder" ? `${p.device || "local"} ${p.path.replace(/\/+$/, "")}` : "none";
/** A home path as ~/…: shorter, and no user name on screen. ~ is the home folder of the computer
 *  the path is on, read from the path itself (D197); the Mac app uses the same rule. */
export const tilde = (p: string) => p.replace("/.worktrees.noindex/", "/worktrees/").replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, "~"); // D1002: the link's name
/** D272: an address GitHub answers (or the field still empty): the GitHub sign-in line shows for it. */
export const ntGitHubish = (a: string) => !a.trim() || /github\.com/i.test(a) || /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]+$/.test(a.trim());
/** A place's second line in the New task list: its path, and its computer when the places span more than one (D197): two facts, drawn apart (D291). */
export const placeLine = (p: PlaceChoice): { path: string; computer: string } => {
  const path = p.place.kind === "repo" ? p.place.repoPath : p.place.kind === "folder" ? p.place.path : "";
  return path ? { path: tilde(path), computer: p.computer ?? "" } : { path: "", computer: "" };
};
export const candKey = (c: Candidate) => `${c.device ? c.device + "|" : ""}${c.harness}/${c.model ?? ""}`;
/** D202: one agent on one computer (the Who list has one row each; its model is picked under it). */
export const agentKey = (c: Candidate) => `${c.device ? c.device + "|" : ""}${c.harness}`;
/** An agent key from what was remembered (before D202 it held the model too). */
const asAgentKey = (k: string) => k.replace(/\/.*$/, "");
/** D202: an effort level in the user's words (低 / Low …); a level Ducter has no word for, as the agent says it. */
export const effortWord = (L: Strings, e: string) => {
  const w = L.t(`effort.${e}`);
  return w === `effort.${e}` ? e : w;
};
/** D202: the last model and effort picked for each AI agent on this client. */
type Tune = Record<string, { model?: string; effort?: string }>;
let lastTune: Tune = {};
const rememberedTune = (): Tune => {
  try {
    const v = JSON.parse(localStorage.getItem(TUNE) ?? "null");
    return v && typeof v === "object" ? v : lastTune;
  } catch {
    return lastTune;
  }
};
/** D202: same repo on another computer: by its origin when both know one, else (neither does) by the folder's exact name. */
export const sameRepo = (a: PlaceChoice, b: PlaceChoice) => {
  if (a.place.kind !== "repo" || b.place.kind !== "repo") return false;
  if (a.remote || b.remote) return !!a.remote && a.remote === b.remote;
  const base = (p: PlaceChoice) => (p.place.kind === "repo" ? p.place.repoPath.replace(/\/+$/, "").split("/").pop() : "");
  return !!base(a) && base(a) === base(b);
};
// Kept here too: storage can be missing or refuse (a private window).
let lastWho = "";
const rememberedWho = () => {
  try {
    return localStorage.getItem(WHO) ?? lastWho;
  } catch {
    return lastWho;
  }
};
/** D1266: fewer letters than this name nothing yet. */
const PLACE_WORDS_MIN = 4;
const freshDraft = (words = ""): NewTaskDraft => ({ words, placeKey: "", branch: "", branchOpen: false, pick: asAgentKey(rememberedWho()), sending: "", err: "", when: "", atDay: 1, atTime: "9:00", every: 0, weekday: 1, hours: 1, condition: "" });

export interface Toast {
  id: number;
  text: string;
  /** Lines under the words, each its own element (a batch's skips, D676). */
  lines?: string[];
  action?: { label: string; run: () => void };
}

export const READ_AFTER_MS = 1200;

/** This phone's own interface language (Settings sheet): "auto" follows the system, then the user's words. */
export type UiLang = "auto" | TableLang;
const UI_LANG = "ducter.lang";
export function savedUiLang(): UiLang {
  try {
    const v = localStorage.getItem(UI_LANG);
    return (TABLE_LANGS as readonly (string | null)[]).includes(v) ? (v as TableLang) : "auto";
  } catch {
    return "auto";
  }
}
export const UNDO_MS = 10_000;
/** D262: the longest a first open waits on the home before showing its words. */
export const SETTLE_MS = 1500;

/** D262: the language this page last followed from the person's words, so the next open starts in
 *  it instead of switching once the conversation arrives. */
const SPOKE = "ducter.spoke";
export function savedSpoke(): Lang | undefined {
  try {
    return normalizeTag(localStorage.getItem(SPOKE)); // D292: any language
  } catch {
    return undefined;
  }
}
function saveSpoke(l: Lang) {
  try {
    if (localStorage.getItem(SPOKE) !== l) localStorage.setItem(SPOKE, l);
  } catch {}
}
/** The language a page opens in: the one chosen on this device, else the one it followed last, else the system's. */
export function startLang(ui: UiLang = savedUiLang()): Lang {
  return ui === "auto" ? (savedSpoke() ?? detectLang()) : ui;
}

/** 对话里的细节 / Details in the conversation (D104): folded (the default) or shown, per client. */
const DETAILS = "ducter.details";
export type DetailsPref = "folded" | "shown";
export function savedDetails(): DetailsPref {
  try {
    return localStorage.getItem(DETAILS) === "shown" ? "shown" : "folded";
  } catch {
    return "folded";
  }
}
export const DONE_GLOW_MS = 6_000;

/** How long the live view waits for its first page before it says the browser didn't answer. */
export const LIVE_STUCK_MS = 40_000;

class AppState {
  S = new Store();
  uiLang: UiLang = savedUiLang();
  details: DetailsPref = savedDetails();
  /** When this client sent the message it is waiting on (the Presence clock before a step). */
  thinkingSince?: number;
  /** Messages whose Details the person flipped from the default (D104). */
  flipped = new Set<string>();
  L: Strings = strings(startLang(this.uiLang), HANDHELD);
  localeSet = this.uiLang !== "auto";
  /** The partner's settings (D71), once the server sent them; mem is what it remembers. */
  settings?: Settings;
  mem?: MemView;
  /** D321: Settings › 记忆's search: what was asked, and what Mem found for it. */
  memQuery = "";
  memFound?: { q: string; ok: boolean; items: MemItem[] };
  /** D617: the memory Settings › 记忆 should open on, when a task's recalled line links to one. */
  memFocus = "";
  /** D465: the ask Nowledge Mem didn't take (it's back on the page, with a line to settle it in Mem). */
  memSettleFailed?: string;
  /** D652: the memory row 改 / 忘掉 is waiting on Nowledge Mem for (its said line comes only after). */
  memBusy?: { id: string; op: MemDoneOp; title: string };
  /** D652: Mem didn't take 改 / 忘掉: the row is as it was, with one line in the failed ink. */
  memFailed?: { id: string; op: MemDoneOp; why: MemDoneWhy };
  /** D895: memories fixed in place on an opened task (its recalled row), by the id the row was given:
   *  the corrected words and the new memory's id, for this page's life. */
  memFixedHere = new Map<string, { title: string; id: string }>();
  /** D205: the persona's own Bridge connection, when the home's nmem can make one (or needs updating). */
  bridge?: BridgeView;
  /** D205: 断开 asks once more before it runs (a disconnected connection may need Mem to make again). */
  bridgeConfirm = false;
  /** D332: the AI agents the person runs themselves on the home (their records' file times), from the settings frame. */
  ownAgents: ("claude-code" | "codex" | "pi")[] = [];
  /** D494: the home's helpers (Settings › Agent 通信 shows them while there are any). */
  helpers: import("@ducter/protocol").HelperView[] = [];
  /** D332: 和你的其他 agent 通信 was opened from the Partner page's one line, so Settings lists it for now. */
  peersAsked = false;
  /** What the partner thinks with right now (D150), and the computer Ducter runs on. */
  brainNow?: BrainNow;
  /** D536: with more than one partner, what each one's own 想事情用 picker may offer. */
  brainOptions?: BrainOption[];
  homeName?: string;
  /** Who does the tasks (D89): Your rules, this Mac's AI agents (from devices), and who could
   *  do the task whose Switch who does it is open. */
  rules?: RuleView[];
  /** D413: 不用问我的 / Without asking, from the rules frame. */
  standing: StandingView[] = [];
  /** D774 (#353): connection writes set to Never (Settings lists them beside the goes). */
  nevers: ConnNever[] = [];
  /** D967: the stand-in's kinds of question (你交给它的 / What you've handed it), and the answers it has ready by question. */
  standInKinds: StandInKindView[] = [];
  /** D966: a sidebar part's fold the person asked for, shown at once until the home's sidebar agrees (a round trip to a far home is a second or more). */
  sbFold = new Map<string, boolean>();
  standInReady = new Map<string, StandInPrepared>();
  /** Answers whose why is open. */
  standInWhy = new Set<string>();
  /** D381: 置顶 / Pinned, newest first, from the home (the default conversation only). */
  pins: PinView[] = [];
  /** D372: the built-in default per kind of work, from the rules frame. */
  ruleDefaults: KindDefault[] = [];
  /** D1087 (#782): how many rules the home keeps at most (the rules frame's max). */
  rulesMax = 0;
  agents?: DeviceHarness[];
  /** D148: every device and every phone or window that reaches Ducter (Settings › Your devices), and
   *  why the last update or rename from here was refused. */
  devices?: DeviceView[];
  /** D611: each computer's Ducter folder row: its editor, the move in flight, the tasks that kept it
   *  and the line a move left. */
  folderRows: Record<string, { open?: boolean; busy?: boolean; ask?: boolean; cid?: string; err?: string; done?: string; tasks?: { taskId: string; title: string }[]; typed?: string }> = {};
  /** D296: one word the home owes after a consequential change, with the state that proves it landed.
   *  Never said on the tap: only a frame from the home can keep it (a change whose answer never came says
   *  nothing). `want` reads the state the home just sent; a stale entry is dropped after SAY_AFTER_MS. */
  private saidAfter: { key: string; text: string; want?: () => boolean; at: number }[] = [];
  /** D611: the computer whose folder row to open after a New task clone line tapped it. */
  folderFocus?: string;
  /** D151: the signed-in sites of Ducter's browser on the home, once asked for. */
  sites?: Extract<ServerFrame, { t: "browser_sites" }>;
  /** D840 (issue #433): 出口 / Exit on the computer whose card is open: its setting, or the answer to a change. */
  exit?: Extract<ServerFrame, { t: "browser_exit" }>;
  /** D191: 密码和银行卡 / Passwords & cards (D336; Autofill in code) (names, last four, where used; never a secret). */
  saved?: Extract<ServerFrame, { t: "saved" }>;
  /** D539: Ducter 存着的密钥 / Keys Ducter keeps, per computer (names only), as each last answered. */
  keptKeys = new Map<string, Extract<ServerFrame, { t: "kept_keys" }>>();
  /** The last save or remove from this window failed (its form shows why). */
  savedFailed = false;
  /** D1156: the link dropped before a save's answer came: the form says so and can be sent again. */
  savedLost = false;
  /** Settings pass 9: the kind the last put was, so a refusal speaks under that form's field. */
  savedKind = "";
  private savedDone?: () => void;
  reach?: Reach;
  /** D293: the ways to reach the home and its key, as it last said them (right after every welcome). */
  ways?: Extract<ServerFrame, { t: "ways" }>;
  /** D224: 全部更新 / Update all: what it would do, and the plan the home runs (devices frame). */
  updateAll?: UpdateAllView;
  /** D692 (issue #278): 装 cua-driver running on the home (devices frame). */
  cua?: Extract<ServerFrame, { t: "devices" }>["cua"];
  /** The last 全部更新 that didn't start, and why. */
  updateAllAnswer?: "nothing" | "running" | "failed";
  deviceAnswer?: { device: string; reason: UpdateReason | "name_taken" | "failed" };
  /** D156: the last agent update that was refused, on its row. */
  agentAnswer?: { device: string; harness: string; reason: AgentReason };
  /** D363: an agent_setup the device couldn't take (it's away, or its Ducter is too old). */
  setupAnswer?: { device: string; reason: "away" | "unknown" | "failed" };
  /** D366: a mem_setup the computer couldn't take. */
  memSetupAnswer?: { device: string; reason: "away" | "unknown" | "failed" };
  /** D377: a records_allow that computer couldn't take. */
  recordsAnswer?: { device: string; reason: "away" | "unknown" | "failed" };
  /** D169: the last 装上 / Install of Nowledge Mem that didn't start, and why. */
  memAnswer?: { device: string; harness: string; reason: MemPluginReason };
  /** D228: why 让 Ducter 帮我设好 didn't start (no agent signed in here, …). */
  anywhereAnswer?: string;
  /** D347: 加一台做事的电脑 / Add a computer for tasks, open in 你的设备 while defined. */
  lend?: LendState;
  candidates = new Map<string, Candidate[]>();
  /** D288: each agent's account usage limits by usageKey, as the home last answered (asked: when we asked). */
  accountUsage = new Map<string, { usage?: AccountUsage; why?: string; asked: number }>();
  /** New task (D128): what the sheet offers (places, who could), as last sent; the draft. */
  newTaskOptions?: { places: PlaceChoice[]; candidates: Candidate[]; models?: AgentModels[]; ducterFolders?: DucterFolderView[] };
  nt: NewTaskDraft = freshDraft();
  switchFor = "";
  switchView: "main" | "agents" = "agents";
  switching = "";
  private switchingFor = "";
  /** D1144: why the last move didn't happen, said in the card it was made from. */
  switchErr: { task: string; text: string; refusal?: Refusal } | undefined;
  /** What a choice at the composer did, per task: the chip's quiet line for a few seconds (D387). */
  tuneSaid = new Map<string, { text: string; at: number }>();
  /** The user's connections (D96) and what oo is set up with, once asked for. */
  connections?: ConnectionView[];
  /** D847: Settings › Accounts' three source tiles (contacts, notes, folders), once asked for. */
  library?: import("@ducter/protocol").LibraryView;
  oo?: OoDetect;
  /** A connection being checked (the add button waits). */
  connecting = false;
  /** D158: the last check's refusal, shown on the Accounts card in the failed look (never a toast). */
  connRefusal?: ConnectionReason;
  /** D193: the device sign-in in progress (or how it just ended), and the phone card's last refusal. */
  signIn?: import("@ducter/protocol").SignInView;
  voiceAnswer?: string;
  /** D218: the own-number card, and its last refusal (a word: number, key, busy). */
  ownPhone?: import("@ducter/protocol").OwnPhoneView;
  ownAnswer?: string;
  /** D166: 看了哪些 / What it read today, by connection, once asked for. */
  connReads = new Map<string, import("@ducter/protocol").ReadLine[]>();
  /** D226: 今天看了什么 / What it looked at today (asked when the switch's detail opens). */
  proactiveDay: import("@ducter/protocol").ProactiveDay | undefined;
  route: Route = { name: "conv" };
  sheet: Sheet = null;
  /** D455: On hand's 添加文件夹 / Add a folder sheet: the computer chosen (a device id) and the way. */
  addf: { device: string; way: "choose" | "clone" | "new"; forTask?: string } = { device: "local", way: "choose" };
  /** D457: the project just added from the sheet, for its arrival in On hand's column. */
  arrived?: { name: string; at: number };
  /** D309: every partner on the home (absent: a home without them, or one only). */
  partners?: PartnerInfo[];
  /** #374: validated custom clay figures registered on this home, keyed by slug. */
  customFigures = new Map<string, CustomFigureInfo>();
  /** D309: the partner this page shows; the hello asks for it. */
  partnerShown = savedPartner();
  /** D309: a partner_add, partner_set or partner_reorder on its way, and what came back for it. */
  partnerAsk?: { cid: string; kind: "add" | "set" | "reorder"; name?: string; order?: string[]; error?: string };
  /** D309: when a partner was last added from this page (Settings' form closes). */
  partnerAddedAt = 0;
  /** D151: the live view of Ducter's browser, while the user signs in (never stored). */
  live?: {
    decisionId: string;
    site: string;
    state: "opening" | "open";
    id?: string;
    src?: string;
    seq?: number;
    w?: number;
    h?: number;
    url?: string;
    title?: string;
    try?: boolean;
    browser?: import("@ducter/protocol").BrowserAbout;
    /** No page LIVE_STUCK_MS after it was asked for: the view says so, with 再试一次. */
    stuck?: boolean;
    size: { width: number; height: number; scale?: number };
    /** D190: 看它上网 / Watch it browse: the task whose tab this is. */
    watch?: boolean;
    taskId?: string;
    task?: import("@ducter/protocol").LiveTask;
    /** Try it on this computer (a device id); absent = the home's. */
    device?: string;
    /** Whose turn it is, and whether this window holds the user's. */
    turn?: import("@ducter/protocol").LiveTurn;
    /** #294 Phase 3: 点选 / Point is on in this watch (a click reads what is there, never input). */
    pointing?: boolean;
    /** #294 Phase 3: the rings of pins just dropped (fractions of the frame), each fading on its own. */
    rings?: { pin: string; n: number; box: { x: number; y: number; w: number; h: number }; at: number }[];
    here?: boolean;
    /** What the task just did (the watcher's line), and when it came. */
    doing?: import("@ducter/protocol").LiveDoing;
    doingAt?: number;
  };
  status: ConnStatus = "connecting";
  me?: Me;
  api!: Api;
  conn?: Connection;
  base!: URL;
  /** Messages sent and not yet echoed. pics (D206): pictures still going up; failed: one didn't, Retry sends. */
  pending: { clientId: string; text: string; pics?: Pic[]; failed?: boolean; reply?: Replying; refs?: import("@ducter/protocol").Ref[]; /** #307: the quotes that went with it. */ quotes?: QuoteDraft[]; /** D543: a message kept from an earlier page: its pictures' ids (they went up then). */ media?: string[] }[] = [];
  /** D543: what was sent and the home doesn't have yet, kept on this device (outbox.ts). */
  outbox = new Outbox();
  /** D543: the tasks opened lately, kept on this device (taskwin.ts). */
  taskWins = taskWindows();
  /** D543: ids unique across this person's devices, not only this page (a clientId is deduped by the home). */
  private pageTag = Math.random().toString(36).slice(2, 7);
  cid(kind: string) {
    return `${kind}${Date.now()}-${this.pageTag}-${++this.nextClient}`;
  }
  /** D866: set-said.tsx's applyOwnLines (a hook, so this file doesn't import the views). */
  ownLines?: (events: LogEvent[]) => void;
  /** D866: whether this page sent the words with this id (its cid carries the page's tag). */
  sentHere(clientId?: string) {
    return !!clientId && clientId.includes(`-${this.pageTag}-`);
  }
  /** D534: what was picked with @ or / into a composer's words ("" the partner's, else the task's id). */
  refsFor = new Map<string, import("@ducter/protocol").Ref[]>();
  /** D706 (#294, Phase 2): the pins pointed at in a task's preview, in the order they dropped, in
   *  that task's composer until the send (then they ride with it; the home cleans them). */
  previewPoints = new Map<string, import("@ducter/protocol").AppPoint[]>();
  /** D1160: the lines quoted in each task's composer, not sent yet; and the one whose note is open. */
  lineQuotes = new Map<string, LineDraft[]>(readLineQuotes());
  lineNote?: string;
  /** By task, its newest event when quoted lines last went to it (toldAndQuiet). */
  linesTold = new Map<string, number>();
  /** D534: the home's answers to the composers' @ and / lists (mentions.ts sets this; no import cycle). */
  mentionFrame?: (f: Extract<ServerFrame, { t: "mention_list" } | { t: "slash_list" }>) => void;
  /** #378: the quotes and the reply this partner's composer held when the page last closed. */
  private composeKept = readCompose(savedPartner());
  /** D236: the one message the composer replies to (its imprint sits above the field). */
  replying?: Replying = this.composeKept.replying as Replying | undefined;
  /** #307 (D737): the parts quoted into the conversation's composer, in the order made (at most QUOTES_MAX). */
  quotes: QuoteDraft[] = this.composeKept.quotes;
  /** #307: the quote whose note is open (its one-line field under the chips). */
  quoteNote?: string;
  /** D206: pictures picked for a message not sent yet: "" the conversation, a task id, "new" the New task card. */
  picks = new Map<string, Pic[]>();
  /** D206: the picture viewer, when open. */
  viewer?: ViewerState;
  /** D239: the file viewer, when open: a file a task showed, read inside Ducter. */
  fileView?: { ref: MediaRef; from?: DOMRect };
  /** D356: a file a link names, while the home fetches it (then fileView), or why it couldn't. */
  fileLink?: { path: string; taskId?: string; n: number; error?: FileOpenError; message?: string };
  /** D254: what is typed to the partner survives the app being closed (a phone's web view is
   *  often let go in the background): kept in this browser until it is sent or cleared. */
  private draftNow = readDraft(savedPartner());
  get draft() {
    return this.draftNow;
  }
  set draft(v: string) {
    this.draftNow = v;
    // #378: words that look like a key are held in memory only, never written down.
    keepDraft(looksSecret(v) ? "" : v, this.partnerShown);
  }
  /** #378: the composer's quotes (with their notes) and its reply, kept on this device beside its draft. */
  private keepCompose() {
    const quotes = this.quotes.map((q) => (looksSecret(q.note) ? { ...q, note: "" } : q));
    keepCompose({ quotes, ...(this.replying ? { replying: this.replying } : {}) }, this.partnerShown);
  }
  /** #378: a welcome says where the Log ends: a kept quote or reply past it names a message that
   *  is gone (the Log started over, or another home), and goes quietly. The home also drops a quote
   *  naming nothing in this conversation, and logs a reply to one it can't find as a plain message. */
  dropGoneCompose(head: number) {
    const now = withoutGone({ quotes: this.quotes, replying: this.replying }, head);
    if (now.quotes.length === this.quotes.length && now.replying === this.replying) return;
    this.quotes = now.quotes;
    this.replying = now.replying;
    if (this.quoteNote && !this.quotes.some((q) => q.id === this.quoteNote)) this.quoteNote = undefined;
    this.keepCompose();
  }
  /** D543: each partner's draft is its own, and a task's draft survives the page too. */
  taskDrafts: Map<string, string> = new KeptMap(readTaskDrafts(), keepTaskDrafts);
  replyOpen = new Set<string>();
  /** D382: the cards whose 晚点再问我 / Ask me later times are open; and the one picking its own time. */
  laterOpen = new Set<string>();
  laterPick = new Map<string, { day: number; clock: string }>();
  replyDraft = new Map<string, string>();
  /** D1077: a form's values while the person fills it, by decision (sent once with its Send). */
  formDraft = new Map<string, FormValues>();
  /** D1077: what this device sent, shown locked until the home's answer comes back. */
  formSent = new Map<string, FormValues>();
  held?: { taskId?: string; text: string };
  /** D1276: the next thing that needs the person (sidebar.tsx). */
  nextNeeds?: () => void;
  toasts: Toast[] = [];
  historyAsked = new Set<string>();
  livingAway = new Map<number, boolean>();
  readSent = 0;
  doneAt = 0;
  dropped?: { id: string; until: number };
  push: PushState = "unsupported";
  flash?: string; // a decision to highlight once (opened from a notification)
  private nextClient = 0;
  /** merge / open_pr written to this socket and not yet answered (task -> action). */
  private actSent = new Map<string, string>();
  /** D715 (tapnow): every tap that sent an action, by key, until its own outcome arrives. */
  readonly acts = new Acts();
  /** Those of the socket that went away, settled from the Log once the replay is in. */
  private inDoubt?: Map<string, string>;
  private nextToast = 0;
  private listeners = new Set<() => void>();
  private readTimer?: ReturnType<typeof setTimeout>;

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** D217: set by phone-use.tsx; takes every phone_* frame. */
  onPhoneFrame?: (f: import("@ducter/protocol").PhoneServerFrame) => void;
  /** D276: set by channels.tsx; takes the channels and channel_result frames. */
  onChannelFrame?: (f: import("@ducter/protocol").ChannelServerFrame) => void;
  /** D341: 待办来源 / To-do sources (todos.tsx keeps its own state). */
  onSourcesFrame?: (f: import("@ducter/protocol").SourcesServerFrame) => void;
  /** D655: Settings › 导入 / Import and Past tasks' offer (imports.tsx keeps its own state). */
  onImportsFrame?: (f: import("@ducter/protocol").ImportsServerFrame) => void;
  onThemesFrame?: (f: import("@ducter/protocol").ThemesServerFrame) => void;
  /** D830: Settings › Plugins › Sites (market.tsx keeps its own state). */
  onSourcePluginsFrame?: (f: import("@ducter/protocol").SourcePluginsServerFrame) => void;
  /** issue #343: a person's own local ACP agents (market.tsx keeps its own state). */
  onAgentsFrame?: (f: import("@ducter/protocol").AgentsServerFrame) => void;
  /** D674: shadow_review_result, handed to the review sheet (shadow-review.tsx sets it). */
  onShadowFrame?: (f: Extract<import("@ducter/protocol").ServerFrame, { t: "shadow_review_result" }>) => void;
  /** D357: a to-do handed over from Tasks (todos.tsx): true when the answer was its. */
  onHanded?: (f: Extract<ServerFrame, { t: "task_new_result" }>) => boolean;
  /** D345: Settings › 待办来源's 连上 GitHub in flight, and the account it just connected as (said once on GitHub's card). */
  ghTodo?: GhPanel;
  /** D1145: the sign-in open on a computer's own card in Your devices, and where each computer stands (key: the frame's device, "" for the home). */
  ghDev?: GhPanel;
  ghAt: Record<string, { state: "signed_in" | "signed_out" | "no_gh" | "offline" | "old" | "failed"; account?: string; install?: GitLoginState["install"] }> = {};
  ghConnected?: string;
  /** D238: this page as its phone's link (handset.tsx). */
  onHandsetFrame?: (f: import("@ducter/protocol").HandsetServerFrame) => void;
  onHandsetWelcome?: () => void;
  /** D306: after each frame, the glances the app shows are kept true (ambient.tsx). */
  onAmbient?: () => void;
  changed() {
    // D715 (tapnow): a tap core never answered is released at the wait, with a gentle line.
    if (this.L) for (const key of this.acts.sweep(Date.now(), this.L.t("act.timeout"))) this.neverLate(key);
    // A listener that throws must not keep the read receipts or the stale reload from running
    // (2026-11-19: a test file's leftover listener held the reload on CI).
    try {
      for (const fn of this.listeners) fn();
    } finally {
      this.scheduleRead();
      this.reloadIfStale();
    }
  }

  /** The home's version, when it isn't the one this page was built with (welcome.version). */
  staleFor = "";

  /**
   * The home updated while this page stayed open (a phone app in the background, 2026-11-11: the
   * 0.0.17 card on a 0.0.18 home had no 找一个文件夹… or 从 Git 地址加…): load the home's page
   * again, once nothing would be lost (no sheet, no live view, no unsent words), and only once per
   * version, so a page the home still serves old can't reload in a loop.
   */
  reloadIfStale() {
    if (!this.staleFor || this.sheet || this.live?.id || this.draft.trim()) return;
    if (typeof location === "undefined" || typeof sessionStorage === "undefined") return;
    try {
      if (sessionStorage.getItem("ducter.reloadedFor") === this.staleFor) return;
      sessionStorage.setItem("ducter.reloadedFor", this.staleFor);
    } catch {
      return;
    }
    location.reload();
  }

  /** D262: when this page started; a first open with nothing kept settles for at most SETTLE_MS. */
  startedAt = Date.now();

  /** D262: a first open on this device knows neither the conversation nor its language: until the
   *  home's first answer lands (at most SETTLE_MS) it shows only the calm ground, never the system's
   *  language switching to the person's. Any later open paints its kept screen at once (D209).
   *  D474: once it has said no, it says no for good. A page that painted its kept screen and then
   *  caught up (fromGlance cleared) with an empty conversation used to fall back to the ground after
   *  the last frame, with nothing left to draw it again: a blank page until the next hash change. */
  settling(now = Date.now()): boolean {
    if (this.settled) return false;
    const calm = !this.fromGlance && this.uiLang === "auto" && !savedSpoke() && now - this.startedAt < SETTLE_MS && (!this.S.welcomed || (this.S.headSeq > 0 && this.S.channel.length === 0));
    if (!calm) this.settled = true;
    return calm;
  }
  /** D474: the page has shown something other than the calm ground; it never goes back to it. */
  private settled = false;

  start(base: URL, api: Api, me: Me, token: () => string | undefined) {
    this.base = base;
    // D474: the ground's end draws the page whether or not it is settling right now (it may start
    // settling after this, when a replay closes the kept screen), a beat past the bound.
    const left = SETTLE_MS - (Date.now() - this.startedAt);
    if (left > 0) setTimeout(() => this.changed(), left + 50);
    this.api = api;
    this.me = me;
    if (me.personaName) this.S.personaName = me.personaName;
    // D224: reloaded at the end of 全部更新: back where the list was.
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem("ducter.reopen") === "devices") {
        sessionStorage.removeItem("ducter.reopen");
        this.sheet = { kind: "settings", page: "devices" };
      }
    } catch {}
    this.conn = new Connection(
      wsUrl(base),
      token,
      () => ({ t: "hello", ...(this.partnerShown !== DEFAULT_PARTNER ? { persona: this.partnerShown } : {}), ...(this.S.heldTo > 0 ? { cursor: this.S.heldTo } : {}), ...((m) => (m ? { missed: m } : {}))(this.takeMissed()), locale: this.L.locale, ...(zone() ? { tz: zone() } : {}), client: "web", ...(this.landOn ? { land: true } : {}), ...((s) => (s ? { shape: s } : {}))(myShape()), ...((n) => (n?.version ? { version: n.version } : {}))(nativeInfo()) }),
      (f) => this.receive(f),
      (s) => {
        this.status = s;
        if (s === "offline") this.switchSameSock = false;
        if (s !== "connected") this.savedDropped();
        // D209: the app, which opened this page from its cache, learns whether the home answers.
        // D543: a page that shows a kept screen never asks the app for its can't-reach screen: the
        // last screen stays readable and the page says the link itself. Only a page with nothing
        // kept to show does.
        if (s !== "connecting" && inApp() && (s === "connected" || !this.keptScreen())) tellReach(s === "connected");
        this.linkTick();
        this.changed();
        // D613: a socket coming back repaints an empty shell too (a page restored while it was down).
        if (s === "connected") this.ensureShellSoon();
      },
    );
    // D532: a socket refused before its welcome asks the home (main.tsx), never ends the pairing itself.
    this.conn.onRefused = () => (this.linkTick(), this.changed(), this.onLinkRefused?.());
    this.conn.onWritten = (f) => {
      if (f.t === "task_action" && (f.action === "merge" || f.action === "open_pr" || (f.action === "merge_pr" && f.how !== "stop"))) this.actSent.set(f.taskId, f.action);
    };
    this.conn.start();
    // D209: going to the background keeps the last screen at once (the app may not come back).
    // D613: coming back re-paints that last state and, when it is not all there, asks the home
    // again for the frames a fresh open gets; a bfcache restore is a resume too.
    if (typeof document === "object") document.addEventListener("visibilitychange", this.onVisibility);
    if (typeof addEventListener === "function") {
      addEventListener("pagehide", () => (this.sendAllHeld(), this.keepGlance(true)));
      addEventListener("pageshow", this.onPageShow);
      addEventListener("focus", this.onFocus);
    }
    void this.refreshPush();
  }

  /** Whether the page went to the background (so a visible turn is a resume). */
  private away = false;

  private onVisibility = () => {
    if (typeof document !== "object") return;
    if (document.visibilityState === "hidden") {
      this.away = true;
      this.keepGlance(true);
    } else if (this.away) {
      this.away = false;
      this.resume("visible");
    }
  };

  /** iOS restores a page from its back/forward cache without a visibilitychange: pageshow says so. */
  private onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) this.resume("pageshow");
  };

  /** A window coming to the front (a desktop browser, an iPad in Split View): repaint; one that
   *  lost the page's state asks again. The socket proves itself on its own (conn.ts wake). */
  private onFocus = () => {
    if (typeof document !== "object" || document.visibilityState === "visible") this.resume("focus");
  };

  /** D613: the page was in the background or came back from bfcache. Draw the last known state
   *  first (never an empty shell), then ask the home for the same frames a fresh open gets when
   *  the state is not all there; the hello carries the cursor, so nothing is applied twice. */
  resume(why: "visible" | "pageshow" | "focus" = "visible") {
    this.changed();
    const bare = !this.S.welcomed || !this.S.persona || !this.partners?.length || !this.S.onHand;
    if (bare && this.glanceDevice) {
      const g = loadGlance(this.glanceDevice, undefined, savedPartner());
      if (g) this.restore(g);
    }
    if (why !== "focus" || bare) {
      this.conn?.rehello();
      this.conn?.probe();
    }
    if (bare) this.changed();
    // The page came back with no bar at all (iOS dropped what it drew while suspended): draw the
    // whole page again from the state it still holds. A bar that is there is left alone.
    this.ensureShellSoon();
  }

  /** D613: after the state has had a frame to draw, a page with no bar (iOS dropped what it drew
   *  while suspended) is mounted again from the state it holds. */
  private ensureShellSoon() {
    setTimeout(() => {
      if (this.S.welcomed && !this.shellAlive()) this.onRepaint?.();
    }, 0);
  }

  /** D613: what a resume should find still drawn. A missing bar, or the partners beside the
   *  conversation gone, is an empty shell. */
  private shellAlive(): boolean {
    if (typeof document !== "object") return true;
    // D1211: the page of a move or a backup has the whole screen, and no bar.
    if (document.querySelector("#app > .mv")?.textContent?.trim()) return true;
    const top = document.querySelector("#app .top");
    if (!top || !top.textContent?.trim()) return false;
    const wantsList = this.route.name === "conv" && this.manyPartners() && this.railMode !== "hidden" && !this.partnersOpen && !currentSplit() && typeof innerWidth === "number" && innerWidth >= 700;
    return !wantsList || !!document.querySelector("#app .pane.partners .pl-row");
  }

  async refreshPush() {
    this.push = await pushState().catch(() => "unsupported" as PushState);
    this.changed();
  }

  /**
   * D743 (native feel; D543, D209): a tap let go at the wait whose frame never left this
   * device (the home was away the whole time) is taken back, so it never lands late; the control
   * is tappable again and one toast says why, as for every tap that can't wait for the link.
   */
  private neverLate(key: string) {
    if (!this.conn?.unsend(this.acts.idOf(key))) return;
    const why = this.L.t("conn.ask.again", this.linkHome());
    this.acts.fail(key, why);
    const m = /^task:(.+):(\w+)$/.exec(key);
    const t = m ? this.S.tasks.get(m[1]!) : undefined;
    if (t && t.acting === m![2]) t.acting = undefined;
    haptic("warning");
    this.toast(why);
  }

  /** D715 (tapnow): begins a tap and schedules its repaint at the wait; undefined while the
   *  same control is in flight, so a second tap is ignored. */
  private actBegin(key: string): string | undefined {
    const id = this.acts.begin(key, Date.now());
    if (id) setTimeout(() => this.changed(), ACT_WAIT_MS + 60);
    return id;
  }
  /** Whether the control at key is in flight now. */
  acting(key: string): boolean {
    return this.acts.busy(key);
  }
  /** The one-line why under a control that came back with no (undefined while it waits). */
  actErr(key: string): string | undefined {
    return this.acts.err(key);
  }
  /** One task_action from a tap: its own id, its own busy, and no second tap while it waits. */
  taskActionKey(key: string, taskId: string, action: string, extra: Record<string, unknown> = {}) {
    const id = this.actBegin(key);
    if (!id) return;
    this.send({ t: "task_action", taskId, action: action as never, clientId: id, ...extra } as never);
    this.changed();
  }
  /** 不用跟了 / Stop following on a Keep's item: the ask leaves at once (a dismiss), the row is
   *  busy until core's outcome carries this tap's id; a refusal brings its why back. */
  releaseItem(key: string, taskId: string) {
    this.taskActionKey(key, taskId, "end");
  }
  takeHandoff(key: string, id: string) {
    const aid = this.actBegin(key);
    if (!aid) return;
    this.send({ t: "handoff_take", id, clientId: aid });
    this.changed();
  }
  /** D1265: 撤回 on a letter to another agent that waits for Nowledge Mem. */
  takeBackLetter(id: string) {
    const aid = this.actBegin(`letter:${id}`);
    if (!aid) return;
    this.send({ t: "letter_take_back", id, clientId: aid });
    this.changed();
  }
  withdrawHandoff(key: string, id: string) {
    const aid = this.actBegin(key);
    if (!aid) return;
    this.send({ t: "handoff_withdraw", id, clientId: aid });
    this.changed();
  }
  /** One Keep gesture (pause, resume, look now, stop), with its own busy and id. */
  keepAction(key: string, id: string, a: import("@ducter/protocol").KeepAction) {
    const aid = this.actBegin(key);
    if (!aid) return;
    this.send({ t: "keep_action", id, clientId: aid, ...a });
    this.changed();
  }
  /** One Ongoing gesture (a wait's look or cancel, a routine's pause, resume or end). */
  ongoingAction(key: string, kind: "routine" | "task", id: string, a: { action: string } & Record<string, unknown>) {
    const aid = this.actBegin(key);
    if (!aid) return;
    this.send({ t: "ongoing_action", kind, id, clientId: aid, ...a } as never);
    this.changed();
  }
  /** 接着做 / Continue a task again (a stopped wait, a past task), matched by its own id. */
  continueTask(key: string, taskId: string, words?: string, harness?: string) {
    const aid = this.actBegin(key);
    if (!aid) return;
    // D1229: 接着做 / Continue as it stands is a tap; other words are said to the task.
    const tap = !words || words === this.L.t("onhand.quiet.go");
    this.send({ t: "past_continue", taskId, clientId: aid, ...(tap ? { tap } : {}), ...((s) => (tap && s ? { stop: s } : {}))(this.S.task(taskId)?.card?.truth?.held?.stop), ...(words ? { words } : {}), ...(harness ? { harness } : {}) } as never);
    this.changed();
  }

  /** Work over time (D112-D114, D279): Check now / Stop checking, Pause / Resume / End, Stop the loop. */
  waiterAction(waiterId: string, action: "look" | "cancel" | "rearm" | "handoff") {
    const id = this.actBegin(`w:${waiterId}:${action}`);
    if (!id) return;
    this.send({ t: "waiter_action", waiterId, action, clientId: id });
    this.changed();
  }
  routineAction(routineId: string, action: "pause" | "resume" | "end") {
    const id = this.actBegin(`routine:${routineId}:${action}`);
    if (!id) return;
    this.send({ t: "routine_action", routineId, action, clientId: id });
    this.changed();
  }
  untilAction(taskId: string) {
    const id = this.actBegin(`task:${taskId}:until-stop`);
    if (!id) return;
    this.send({ t: "until_action", taskId, action: "stop", clientId: id });
    this.changed();
  }

  send(f: ClientFrame) {
    this.conn?.send(f);
  }

  // ---------- the last screen, kept on this device (D209, glance.ts) ----------

  /** The channel events this page holds, by seq: what the glance keeps. */
  private kept = new Map<number, LogEvent>();
  /** The device the glance belongs to ("local" for this machine's own page). */
  glanceDevice = "";
  /** Painted from the glance and not yet caught up with the home (the replay closes it). */
  fromGlance = false;
  private bareGlance = false;
  /** Nobody has said anything in this conversation, as far as the home has told: now, or when the kept
   *  screen was kept (a second open before the first words, on a slow line, was a blank page until then). */
  bare(): boolean {
    if (this.S.channel.length || this.pending.length) return false;
    return this.S.welcomed ? !!this.S.onHand : this.fromGlance && this.bareGlance;
  }
  private glanceTimer?: ReturnType<typeof setTimeout>;

  /** Paints the last screen from the glance before the socket opens: the Store as the last replay
   *  left it, its cursor where the glance ends, so hello asks only for what is newer. */
  restore(g: Glance) {
    // D309: the last screen was another partner's conversation: start from this one's replay.
    if (g.persona && g.persona !== this.partnerShown) return;
    this.S.apply({ t: "welcome", persona: g.persona, personaName: g.personaName, headSeq: g.headSeq } as ServerFrame);
    this.S.welcomed = false; // nothing is sent before the home says welcome
    this.S.apply({ t: "events", events: g.events });
    this.S.heldTo = Math.max(this.S.heldTo, g.to ?? 0);
    if (g.onHand) this.S.apply({ t: "on_hand", onHand: g.onHand });
    // D513: the sidebar is named in the same first frame as the conversation; the socket's hello
    // refreshes it, but it is never an empty column while that answer is on its way.
    if (g.partners?.length) this.partners = g.partners;
    // #374: with the figure folders they wear, so a partner's own figure is in the first frame too
    // (else figArt can't place its slug and the pebble stands in until the partners frame).
    if (g.figures?.length && !this.customFigures.size) this.setCustomFigures(g.figures);
    if (g.partnerShown && (!g.persona || g.partnerShown === g.persona)) this.partnerShown = g.partnerShown;
    if (g.first) this.S.apply({ t: "first_screen", first: g.first });
    for (const ev of g.events) {
      this.kept.set(ev.seq, ev);
      // Seen before the app closed: never "arrived while away".
      if (ev.kind === "living_msg") this.livingAway.set(ev.seq, false);
    }
    this.fromGlance = g.events.length > 0 || !!g.onHand;
    this.bareGlance = !!g.bare && !g.events.length;
    // D262: the kept conversation already says which language to speak: the first frame is in it.
    this.followUserLanguage();
  }

  private filling = false;
  private filledAt = -1;
  /** D1183: what was missed since the last hello, for the home's log. */
  missedWhat = "";
  private takeMissed(): string {
    const m = this.missedWhat || this.conn?.notTaken || this.S.notRead;
    this.missedWhat = this.S.notRead = "";
    if (this.conn) this.conn.notTaken = "";
    return m;
  }

  /** Keeps the screen as it is now, a moment after it settles (and at once when the page hides). */
  keepGlance(now = false) {
    if (!this.glanceDevice || !this.S.persona || this.switchTo) return;
    clearTimeout(this.glanceTimer);
    const save = () => {
      this.glanceTimer = undefined;
      const events = keepEvents(this.kept.values(), undefined, { from: this.S.older.from, to: this.S.heldTo });
      // The map stays bounded: what the glance dropped is gone from it too.
      if (this.kept.size > events.length + 200) this.kept = new Map(events.map((e) => [e.seq, e]));
      saveGlance({
        v: 2,
        to: this.S.heldTo,
        device: this.glanceDevice,
        persona: this.S.persona,
        personaName: this.S.personaName,
        headSeq: this.S.headSeq,
        events,
        ...(this.S.onHand ? { onHand: this.S.onHand } : {}),
        ...(this.partners?.length ? { partners: this.partners } : {}),
        ...(this.customFigures.size ? { figures: [...this.customFigures.values()] } : {}),
        ...(this.partnerShown ? { partnerShown: this.partnerShown } : {}),
        ...(this.S.first ? { first: this.S.first } : {}),
        ...(this.bare() ? { bare: true as const } : {}),
        ...(this.me ? { me: this.me } : {}),
        savedAt: Date.now(),
      });
      this.keepTaskWindows(now);
    };
    if (now) save();
    else this.glanceTimer = setTimeout(save, 1200);
  }

  private buildChecked = false;
  /**
   * D209: the apps open this page from their cache first (no round trip before the first frame),
   * so once caught up the page asks its home for the page again: a page naming other code
   * (a home updated, or rebuilt under the same version) loads the home's, once nothing would be
   * lost (reloadIfStale). The answer also refreshes the cached page for the next open.
   */
  async checkBuild(fetcher: typeof fetch = fetch) {
    if (this.buildChecked || !inApp() || typeof document !== "object") return;
    this.buildChecked = true;
    const mine = /[?&]v=(\w+)/.exec(document.querySelector<HTMLScriptElement>('script[src*="app.js"]')?.src ?? "")?.[1];
    if (!mine) return;
    try {
      const html = await (await fetcher(new URL("app", this.base), { cache: "no-cache" })).text();
      const now = /app\.js\?v=(\w+)/.exec(html)?.[1];
      if (now && now !== mine) {
        this.staleFor ||= `build ${now}`;
        this.reloadIfStale();
      }
    } catch {}
  }

  /** Forgets everything this page holds (a Log that started over, a device revoked). */
  private startOver(forget = true) {
    this.S = new Store();
    this.convs.clear(); // D541: what was held came from a Log that is no more
    this.switchTo = undefined;
    this.kept.clear();
    this.fromGlance = false;
    if (forget) forgetGlance();
  }

  /** What this page held came from another Log (its data was reset, or D1211 a moved Ducter took its place). */
  private anotherLog() {
    this.startOver();
    this.pending = [];
    // D543: what was kept for that Log (its waiting messages, its tasks' windows) belongs to it.
    this.outbox.clear();
    void this.taskWins.clear();
    this.actSent.clear();
    this.inDoubt = undefined;
    this.historyAsked.clear();
    this.livingAway.clear();
    // #378: the quotes and replies kept named its messages; the words typed stay.
    forgetCompose();
    this.quotes = [];
    this.replying = undefined;
    this.quoteNote = undefined;
    this.route = { name: "conv" };
  }

  /** D1211: the moved Ducter runs at this address now: nothing the new one said before it stays, and it is dialled at once. */
  movedIn() {
    this.anotherLog();
    this.partnerShown = DEFAULT_PARTNER;
    savePartner(DEFAULT_PARTNER);
    this.partners = undefined;
    this.devices = undefined;
    this.connections = undefined;
    this.settings = undefined;
    this.bridge = undefined;
    this.mem = undefined;
    this.saved = undefined;
    this.pins = [];
    this.ghAt = {};
    this.ghDev = undefined;
    this.homeName = undefined;
    this.linkMemo.set({});
    this.conn?.stop();
    this.conn?.start();
    this.changed();
  }

  receive(f: ServerFrame) {
    // D405: the apps list, an opened app, its keys and the answers to its asks.
    if (onAppsFrame(f)) return;
    if (f.t === "partner_peek") return void this.tookPeek(f);
    // D541: until a switch's welcome, what comes of the conversation it left is not this one's.
    // #382: the home answers each hello with one welcome, in order: a welcome that leaves a hello
    // owed answers an earlier one (the person switched again before it came), so it and what
    // follows it belong to a conversation no longer asked for. The last one is the answer, even
    // when it names another partner than asked (that one was removed: the home shows the default's).
    const earlier = f.t === "welcome" && (this.conn?.helloOwed ?? 0) > 0;
    const switched = f.t === "welcome" && !!this.switchTo && !earlier && f.persona === this.switchTo && this.switchSameSock;
    if (this.switchTo) {
      if (f.t === "welcome") {
        if (earlier) return;
        this.switchTo = undefined;
        this.switchSameSock = false;
      } else if (f.t === "activity" || f.t === "first_screen" || f.t === "channel_history" || f.t === "pins" || f.t === "apps") return;
      else if (f.t === "events") {
        const evs = f.events.filter((e) => e.stream !== "channel");
        if (!evs.length) return;
        f = { t: "events", events: evs };
      }
    }
    // D1183: whatever lost a stretch of the conversation (a frame that didn't unzip, a page put to
    // sleep half way), the next frame shows it: say hello again from what is held whole, once for
    // each place, and take only the tasks' events until that hello is answered.
    if (f.t === "welcome" && !(this.conn?.helloOwed ?? 0)) this.filling = false;
    if (f.t === "events" && (this.filling || (this.S.hole(f) && this.filledAt !== this.S.heldTo))) {
      if (!this.filling) {
        this.filling = true;
        this.filledAt = this.S.heldTo;
        this.missedWhat ||= `the conversation from ${this.S.heldTo} to ${f.prev}`;
        this.conn?.rehello();
      }
      const evs = f.events.filter((e) => e.stream !== "channel");
      if (!evs.length) return;
      f = { t: "events", events: evs };
    }
    // A cursor replay as long as the home sends at once: the glance is too old to catch up from.
    // Start from the home's own fresh replay instead (it ends with on_hand, like any replay).
    if (f.t === "events" && this.fromGlance && f.events.length >= REPLAY_MAX) {
      this.startOver();
      this.conn?.rehello();
      return;
    }
    // D309: the home shows another partner than the one this page holds (a switch elsewhere, one
    // gone): forget this one's conversation and hear that one's from the start.
    if (f.t === "welcome" && this.S.persona && f.persona !== this.S.persona) {
      this.startOver();
      this.pending = [];
      this.switchTo = this.partnerShown;
      this.conn?.rehello();
      return;
    }
    if (this.S.stale(f)) {
      // The Log started over (its data was reset): forget everything and say hello from scratch.
      this.anotherLog();
      this.conn?.rehello();
    }
    if (f.t === "welcome") this.dropGoneCompose(f.headSeq);
    if (f.t === "live" || f.t === "live_frame" || f.t === "live_turn" || f.t === "live_doing") return this.liveFrame(f);
    if (f.t === "live_point") return this.livePointFrame(f);
    // D217: Ducter's phone (phone-use.tsx keeps its own state).
    if (f.t.startsWith("phone_")) return void this.onPhoneFrame?.(f as import("@ducter/protocol").PhoneServerFrame);
    // D276: 聊天软件 / Chat apps (channels.tsx keeps its own state).
    if (f.t === "channels" || f.t === "channel_result") return void this.onChannelFrame?.(f);
    if (f.t === "imports" || f.t === "import_answer") return void this.onImportsFrame?.(f as import("@ducter/protocol").ImportsServerFrame);
    if (f.t === "themes" || f.t === "theme_answer") return void this.onThemesFrame?.(f as import("@ducter/protocol").ThemesServerFrame);
    if (f.t === "source_plugins" || f.t === "source_plugin_answer") return void this.onSourcePluginsFrame?.(f as import("@ducter/protocol").SourcePluginsServerFrame);
    if (f.t === "agents" || f.t === "agents_found" || f.t === "agent_added") return void this.onAgentsFrame?.(f as import("@ducter/protocol").AgentsServerFrame);
    if (f.t === "sources" || f.t === "source_items_result" || f.t === "source_result" || f.t === "pile_items_result" || f.t === "pile_result" || f.t === "pile_find_result" || f.t === "pile_how_result" || f.t === "group_review_result") return void this.onSourcesFrame?.(f);
    // D238: the person's own phone (handset.tsx relays the home's calls to this phone's app).
    if (f.t.startsWith("handset_")) return void this.onHandsetFrame?.(f as import("@ducter/protocol").HandsetServerFrame);
    if (f.t === "task_agreed_done") return void (f.ok || this.toast(this.L.t("agreed.gone")));
    if (f.t === "task_list_done") return void (f.ok || this.toast(this.L.t(f.op === "rest" || f.op === "again" ? "pieces.untold" : "pieces.gone")));
    if (f.t === "browser_sites") {
      if (f.ok === false && f.message) this.toast(f.message);
      return void ((this.sites = f), this.changed());
    }
    // D840: the Exit on one computer's card, as that computer stores it (or why a change was refused).
    if (f.t === "browser_exit") return void ((this.exit = f), this.changed());
    if (f.t === "kept_keys") return void (this.keptKeys.set(f.device, f), this.changed());
    if (f.t === "saved") {
      this.saved = f;
      if (f.ok !== undefined) this.savedLost = false;
      if (f.ok === true) (this.savedFailed = false), this.savedDone?.(), (this.savedDone = undefined);
      else if (f.ok === false) this.savedFailed = true;
      return void this.changed();
    }
    if (f.t === "settings") return this.applySettings(f);
    // D321: only the answer to what is asked now (a later word replaced an earlier one).
    if (f.t === "mem_answered") return void ((this.memSettleFailed = f.ok ? undefined : f.id), this.changed());
    // D652: 改 / 忘掉 answers only when Nowledge Mem did (or refused). The said line is the
    // success's; a refusal leaves the row as it was and one line in the failed ink, with why.
    if (f.t === "mem_done") {
      const was = this.memBusy;
      this.memBusy = undefined;
      if (f.ok) {
        this.memFailed = undefined;
        // A fix is a new memory: a search result shows the corrected one, under its new id; a
        // forgotten one leaves the search too, now that Mem did it.
        if (f.op === "fix" && this.memFound) {
          const title = f.title || was?.title || "";
          this.memFound = { ...this.memFound, items: this.memFound.items.map((x) => (x.id === f.id ? { ...x, ...(f.newId ? { id: f.newId } : {}), title } : x)) };
        }
        // D895: a task's recalled row shows what it now says (Mem keeps it under the new id).
        if (f.op === "fix" && !f.seq) {
          const title = f.title || was?.title || "";
          const given = [...this.memFixedHere].find(([, v]) => v.id === f.id)?.[0] ?? f.id;
          if (title) this.memFixedHere.set(given, { title, id: f.newId ?? f.id });
        }
        if (f.op === "forget" && this.memFound) this.memFound = { ...this.memFound, items: this.memFound.items.filter((x) => x.id !== f.id) };
        // D708: a fix from the 想起了 card's own change is its confirmation (the corrected
        // reading and its quiet 你改过), so no standing said line is added for it.
        if (!f.seq) say("mem-about", this.L.t(f.op === "fix" ? "said.mem.fix" : "said.mem.forget", f.title || was?.title || ""));
      } else {
        this.memFailed = { id: f.id, op: f.op, why: f.why ?? "refused" };
      }
      this.changed();
      return;
    }
    if (f.t === "mem_found") return void (f.q === this.memQuery && ((this.memFound = { q: f.q, ok: f.ok, items: f.items }), this.changed()));
    if (f.t === "partners") return this.applyPartners(f);
    if (f.t === "rules") {
      this.rules = f.rules;
      this.ruleDefaults = f.defaults ?? [];
      this.rulesMax = f.max ?? 0;
      this.standing = f.standing ?? [];
      this.nevers = f.nevers ?? [];
      this.flushSaidAfter(); // D296: a rule's removal is said once the home's rules no longer have it
      return void this.changed();
    }
    if (f.t === "standin") {
      this.standInKinds = f.kinds;
      this.standInReady = new Map((f.prepared ?? []).map((p) => [p.decisionId, p]));
      return void this.changed();
    }
    if (f.t === "sidebar_result") {
      // D966: the home's no to a sidebar change: the folds asked for go back to how the home has them.
      if (!f.ok) this.sbFold.clear(), this.deskRefused?.(), this.toast(this.L.t("sidebar.refused"));
      return void this.changed();
    }
    if (f.t === "pins") {
      this.pins = f.pins;
      if (f.refused) this.toast(this.L.t(`pin.refused.${f.refused}`, PINS_MAX));
      return void this.changed();
    }
    if (f.t === "ways") {
      if (f.was && f.fp) movePin(f.was, f.fp); // D1211
      this.ways = f;
      if (inApp()) tellWays({ ways: f.ways, ...(f.key ? { key: f.key } : {}), ...(f.fp ? { fp: f.fp } : {}) });
      return void this.changed();
    }
    if (f.t === "devices") {
      const home = f.devices.find((d) => d.home);
      // A failure the device (or the agent's copy) has moved past is dropped (D167, D156).
      // D291: a name from before shows as the model alone ("iPad · Ducter" → "iPad").
      const devices = f.devices.map((d) => ({ ...d, name: shownDeviceName(d.name), ...(d.update ? { update: withoutStaleFailure(d.update) } : {}), harnesses: d.harnesses.map(withoutStaleAgentUpdate) }));
      learnModelLabels(devices.flatMap((d) => d.harnesses)); // D355: a model in its agent's own words
      // D772: each computer's own ACP agents wear ACP's coin (D760) and say their plugin's name.
      const acps = devices.flatMap((d) => d.harnesses.filter((h) => h.acp));
      noteAcpAgents(acps.map((h) => h.harness));
      noteAgentNames(acps.filter((h) => h.name).map((h): [string, string] => [h.harness, h.name!]));
      this.updateAll = f.updateAll;
      this.cua = f.cua;
      this.afterUpdateAll(f.updateAll);
      // D532: the home's name, for the link's words on a later open while it can't be reached.
      if (home?.name && this.linkMemo.get().home !== home.name) this.linkMemo.set({ ...this.linkMemo.get(), home: home.name });
      // The open switch's group heads read this frame; refresh its candidates too, whose waits
      // were computed from the device states in the previous one.
      if (this.switchFor) this.send({ t: "candidates", taskId: this.switchFor });
      return void ((this.agents = devices.find((d) => d.home)?.harnesses ?? home?.harnesses ?? []), (this.homeName = home?.name), (this.devices = devices), (this.reach = f.reach && { ...f.reach, clients: f.reach.clients.map((c) => ({ ...c, name: shownDeviceName(c.name) })) }), this.changed());
    }
    if (f.t === "lend") return void ((this.lend = applyLend(this.lend, f)), this.changed());
    // D358: the code for a phone, a tablet or a window, asked from 加一台设备.
    if (f.t === "pair_code") return void (this.lend?.pair && ((this.lend = { ...this.lend, pair: f }), this.changed()));
    if (f.t === "update_all_result") return void ((this.updateAllAnswer = f.ok || f.reason === "nothing" ? undefined : (f.reason ?? "failed")), this.changed());
    // D228: on with no tunnel made yet starts the guided setup; a setup that couldn't start says why.
    if (f.t === "ability_result" && f.ability === "remote" && f.on && !f.ok && f.reason === "no_address") return void this.beginAnywhere();
    if (f.t === "anywhere_setup_result" && !f.step) return void ((this.anywhereAnswer = f.ok || f.reason === "running" ? undefined : (f.reason ?? "failed")), this.changed());
    // D552: a no ends the busy at once; a yes keeps it a moment, until the devices frame carries the task.
    if (f.t === "mem_plugin_result") return void (f.ok || this.memSent.delete(`${f.device}:${f.harness}`), (this.memAnswer = f.ok ? undefined : { device: f.device, harness: f.harness, reason: f.reason ?? "failed" }), this.changed());
    // "Nothing newer" answers a stale view, never a failure: the devices frame that follows has the version there now.
    if (f.t === "mem_setup_result") return void ((this.memSetupAnswer = f.ok ? undefined : { device: f.device, reason: f.reason ?? "failed" }), this.changed());
    if (f.t === "records_allow_result") return void ((this.recordsAnswer = f.ok ? undefined : { device: f.device, reason: f.reason ?? "failed" }), this.changed());
    if (f.t === "agent_setup_result") return void (f.action !== "look" && ((this.setupAnswer = f.ok ? undefined : { device: f.device, reason: f.reason ?? "failed" }), this.changed()));
    if (f.t === "agent_update_result") return void ((this.agentAnswer = f.ok || f.reason === "no_update" ? undefined : { device: f.device, harness: f.harness, reason: f.reason ?? "failed" }), this.changed());
    if (f.t === "update_result") return void ((this.checkingUpdates = false), (this.deviceAnswer = f.ok || f.update || f.reason === "no_release" ? undefined : { device: f.device, reason: f.reason ?? "failed" }), this.changed());
    if (f.t === "disconnect_result" || f.t === "rename_result") return void ((this.deviceAnswer = f.ok ? undefined : { device: f.device, reason: f.reason === "name_taken" ? "name_taken" : "failed" }), this.changed());
    if (f.t === "candidates") return void (this.candidates.set(f.taskId, f.candidates), this.changed());
    if (f.t === "account_usage") return void (this.accountUsage.set(usageKey(f.harness, f.device), { ...(f.usage ? { usage: f.usage } : {}), ...(f.why ? { why: f.why } : {}), asked: this.accountUsage.get(usageKey(f.harness, f.device))?.asked ?? Date.now() }), this.changed());
    if (f.t === "task_new_place") {
      const nt = this.nt;
      if (nt.read?.ask !== f.clientId || nt.placeKey) return;
      const was = placeKey(this.chosenPlace().place);
      nt.read = { words: nt.read.words, ask: "", ...(f.place ? { place: f.place } : {}) };
      const now = this.chosenPlace().place;
      // The folder's branches, and who can work on its computer, are asked for as after a pick.
      if (placeKey(now) !== was) (nt.branch = ""), this.send({ t: "task_new_options", ...(now.kind === "none" ? {} : { place: now }) });
      return this.changed();
    }
    if (f.t === "task_new_options") {
      this.newTaskOptions = { places: f.places, candidates: f.candidates, ...(f.models ? { models: f.models } : {}), ...(f.ducterFolders ? { ducterFolders: f.ducterFolders } : {}) };
      learnModelLabels(f.models);
      // D203: the copy picked on another computer says its branches now: keep the branch it has.
      const want = this.nt.wantBranch;
      const ch = want ? this.chosenPlace() : undefined;
      if (want && ch?.branches) {
        if (ch.branches.includes(want) && want !== ch.defaultBranch) this.nt.branch = want;
        this.nt.wantBranch = "";
      }
      return this.changed();
    }
    if (f.t === "folder_change_result") return this.folderChangeDone(f);
    if (f.t === "folder_browse_result") {
      const b = this.nt.browse;
      if (b && f.clientId === b.cid) (b.res = f), f.ok && f.path && ((b.path = f.path), (b.lastOk = f.path)), this.changed();
      return;
    }
    if (f.t === "project_add_result") return this.folderAdded(f);
    if (f.t === "project_clone_result") return this.cloneDone(f);
    if (f.t === "project_new_result") return this.newFolderDone(f);
    if (f.t === "git_login_state") return this.ghState(f);
    if (f.t === "task_new_result") return void (this.onHanded?.(f) || this.newTaskResult(f));
    // D285: 做过的事 / Past tasks (past.tsx).
    // D300: 替你做过的 / Done for you (did.tsx).
    if (f.t === "did_result") return onDidFrame(f);
    if (f.t === "shadow_review_result") return void this.onShadowFrame?.(f);
    // D591: the week's count for Overview and the limit card (usage-week.tsx).
    if (f.t === "usage_days_result") return onUsageFrame(f);
    // D391: the find-anything field asks with its own ids (k…): its answers are its own.
    if (f.t === "past_result" && f.id?.startsWith("find")) return void this.foundPast?.(f); // D1099: the board's Find
    if ((f.t === "made_result" || f.t === "past_result") && f.id?.startsWith("k")) return void this.palette?.frame(f);
    if (f.t === "conv_find_result" && f.id?.startsWith("k")) return void this.palette?.frame(f);
    if (f.t === "conv_find_result" && f.id?.startsWith("cf")) return void this.convFind?.frame(f);
    if (f.t === "made_result") return onMadeFrame(f);
    if (f.t === "task_terminal") {
      if (f.ok) return;
      const card = this.S.tasks.get(f.taskId)?.card;
      if (card?.terminal?.state === "closing") delete card.terminal; // it was never theirs
      this.toast(this.L.t(`term.why.${f.why ?? "failed"}`));
      return void this.changed();
    }
    if (f.t === "past_result" || f.t === "past_marked" || f.t === "ongoing_result" || f.t === "outside_adopted" || f.t === "outside_hidden") return onPastFrame(f);
    if (f.t === "keep_result") return this.onKeepFrame?.(f);
    // D533: an edit's result and the rules read from edited words, for the Keep's page.
    if (f.t === "keep_changed" || f.t === "keep_proposal") return this.onKeepEdit?.(f);
    if (f.t === "chat_groups") return this.onChatGroups?.(f);
    // D534: the composers' @ and / lists (mentions.ts).
    if (f.t === "mention_list" || f.t === "slash_list") return void this.mentionFrame?.(f);
    // D391: a task's steps and a redo's new task (past-preview.tsx); the palette's own past/made answers.
    if (f.t === "past_steps_result" || f.t === "past_forked") return onStepsFrame(f);
    // `ducter open <task>` (D128): show it as if tapped; back returns.
    if (f.t === "open_task") return void ((this.sheet = null), this.go({ name: "task", id: f.taskId }));
    if (f.t === "open_result") return;
    // D214: a workbench answer (workbench.tsx asked for it).
    if (f.t === "wb") return onWbFrame(f as Parameters<typeof onWbFrame>[0]);
    // D356: a linked file the viewer asked for (fileview.tsx).
    if (f.t === "file_open") return onFileOpenFrame(f as Parameters<typeof onFileOpenFrame>[0]);
    // D566: a file kept in Nowledge Mem, or why not (mem-keep-state.ts).
    if (f.t === "mem_file_save") return onMemFileFrame(f as Parameters<typeof onMemFileFrame>[0]);
    if (f.t === "connections") return (this.connections = f.connections), (this.oo = f.oo), (this.ownPhone = f.ownPhone), this.changed();
    if (f.t === "library") return (this.library = f), this.changed();
    if (f.t === "own_phone_result") return (this.ownAnswer = f.reason ?? "phone"), this.changed();
    if (f.t === "connection_reads") return void (this.connReads.set(f.id, f.reads), this.changed());
    if (f.t === "media_keys") return gotKeys(f.mediaKeys);
    if (f.t === "proactive_day") return void ((this.proactiveDay = f.day), this.changed());
    // D193: the device sign-in: the code and link, then done (a toast) or why not.
    if (f.t === "connection_signin") {
      this.signIn = f.signIn;
      if (f.signIn.state !== "waiting") this.connecting = false;
      if (f.signIn.state === "done") (this.signIn = undefined), this.toast(this.L.t(f.signIn.kind === "browser" ? "conn.signin.done" : "call.signin.done", f.signIn.name));
      return this.changed();
    }
    if (f.t === "phone_voice_result") {
      this.voiceAnswer = f.ok ? undefined : this.L.t(`call.voice.err.${f.reason ?? "provider"}`);
      // The recording page is the provider's own: the owner agrees and records there (D189 (6)).
      if (f.ok && f.url) window.open(f.url, "_blank", "noopener");
      return this.changed();
    }
    if (f.t === "connection_result") {
      this.connecting = false;
      // D158: a refusal stays on the Accounts card in the failed look; an add says what it reads now.
      // D193: signing_in is no refusal: the sign-in panel takes over.
      this.connRefusal = !f.ok && f.reason !== "signing_in" ? f.reason : undefined;
      const added = f.ok && this.connections?.find((c) => c.id === f.id);
      if (added) {
        const r = f.readable;
        const name = added.source === "oo" ? this.L.t("acct.oo.name") : added.name; // never the record name "oo"
        // D468 (D459's leftover): the partner's one word under the sources, as a source stopped is; never a toast.
        say(
          "acct-added",
          r && !r.length
            ? this.L.t("acct.added.empty", name)
            : r?.length
              ? this.L.t("acct.added.apps", name, r.map((a) => a.title).join(this.L.t("acct.sep")))
              : this.L.t("acct.added", name),
        );
      }
      return this.changed();
    }
    const before = new Map([...this.S.tasks].map(([id, t]) => [id, attention(t)]));
    this.S.apply(f);
    if (this.heldAnswers.size) this.dropSettledAnswers();
    // D866: a device's own setting said from this page changes it here.
    if (f.t === "events") this.ownLines?.(f.events);
    this.settleOutbox(f);
    this.onAmbient?.();
    if (f.t === "task_history" || f.t === "task_index") this.pageHistory(f.taskId);
    for (const [id, t] of this.S.tasks) if (finished(t) && before.has(id) && !["done", "done_claimed", "failed"].includes(before.get(id)!)) this.doneAt = Date.now();
    if (f.t === "task_bulk_result") return this.bulkToast(f);
    if (f.t === "task_bulk_undone") {
      if (f.ok) this.toast(this.L.t("onhand.bulk.undone", f.undone));
      else if (f.message) this.toast(f.message);
      return;
    }
    if (f.t === "action_result") {
      this.actSent.delete(f.taskId);
      // D715 (tapnow): the tap whose id it echoes is released (or comes back with its why).
      this.acts.resolve(f.clientId, f.ok, f.message, this.L.t("act.refused"));
    }
    // D521: a stop the agent refused: the row runs on, and says so once.
    if (f.t === "action_result" && f.action === "stop_background" && !f.ok) {
      for (const k of this.bgStopping.keys()) if (k.startsWith(`${f.taskId}|`)) this.bgStopping.delete(k);
      this.toast(this.L.t("bg.stop.failed"));
    }
    // D325: a held message that already went (another window said it, or the turn ended first).
    if (f.t === "error" && f.message.startsWith("task_held:")) this.toast(this.L.t("held.gone"));
    // D1257: more tasks than a group holds: nothing changed, and it is said.
    if (f.t === "error" && f.message.startsWith(GROUP_FULL)) this.toast(this.L.t("group.full"));
    // D961: Mem didn't take an Undo on two memories the partner settled.
    if (f.t === "error" && f.message.startsWith("mem_undo:")) this.toast(this.L.t("did.mem.refused"));
    if (f.t === "error" && f.message.startsWith("lend_code:")) (this.lend = lendError(this.lend, f.message)), this.changed();
    if (f.t === "welcome" && switched) {
      // D541: a switch on a socket that stayed up: what it asked for it still hears; only this
      // partner's unsent messages go (the home drops a repeat).
      this.pins = [];
      const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
      const resent = new Set<string>();
      for (const r of this.S.resends(this.pending.filter((p) => !p.pics || p.pics.every((x) => x.ref)).map((p) => ({ ...p, persona, media: p.pics ? p.pics.map((x) => x.ref!.id) : p.media, ...(p.reply ? { reply: wantOf(p.reply) } : {}), ...(p.quotes?.length ? { quotes: p.quotes.map(quoteWant) } : {}) })))) {
        if ("clientId" in r && r.clientId) resent.add(r.clientId);
        this.send(r);
      }
      for (const p of this.pending) resent.add(p.clientId);
      this.flushOutbox(resent);
    } else if (f.t === "welcome") {
      this.peeked.clear(); // D541: a new socket asks again
      askFilesAgain(); // D1068: and a file the old one never answered
      this.memBusy = undefined; // D652: the socket that was waiting for Mem is gone; a fresh page asks again
      // D532: the home answered this device: pin its key if pairing didn't, and end an old home's run of 401s.
      if (f.fp) pinFp(f.fp);
      if (f.moving) this.onMove?.(); // D1211: a move began, or ended, on another screen
      this.homeCan = f.can ?? [];
      this.noteOpened();
      heard(this.linkMemo);
      this.onLinkHeard?.();
      if (typeof f.version === "string" && f.version !== DUCTER_VERSION) this.staleFor = f.version;
      // D381: what is pinned comes right after, for the default conversation only.
      this.pins = [];
      // D190: a new socket (the phone came back from the background, the link dropped): the old
      // socket's live view closed with it on the home, so the view that's still on screen opens
      // again, the same way (a watch stays a watch; the user's turn ended with the old socket).
      if (this.live?.id) queueMicrotask(() => this.retryLive());
      // D238: a new socket: the phone's app says again what it can do (and whether it holds a loan).
      queueMicrotask(() => this.onHandsetWelcome?.());
      // D391: Past tasks open over a new socket (or opened from a link before it was up): asked again.
      queueMicrotask(() => this.onPastWelcome?.());
      this.readSent = 0;
      // What the old socket left unanswered: actions are settled from the Log after the replay;
      // messages go again, in order (core dedupes them, so none shows or lands twice).
      if (this.actSent.size) this.inDoubt = new Map([...(this.inDoubt ?? []), ...this.actSent]);
      this.actSent.clear();
      this.acts.clear(); // D715 (tapnow): a new socket will carry no older tap's outcome
      // A message whose pictures are still going up goes when they are (afterUpload).
      const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
      const resent = new Set<string>();
      for (const r of this.S.resends(this.pending.filter((p) => !p.pics || p.pics.every((x) => x.ref)).map((p) => ({ ...p, persona, media: p.pics ? p.pics.map((x) => x.ref!.id) : p.media, ...(p.reply ? { reply: wantOf(p.reply) } : {}), ...(p.quotes?.length ? { quotes: p.quotes.map(quoteWant) } : {}) })))) {
        if ("clientId" in r && r.clientId) resent.add(r.clientId);
        this.send(r);
      }
      // D543: and what an earlier page left in the outbox (a card's answer, another partner's waits for its own socket).
      for (const p of this.pending) resent.add(p.clientId);
      this.flushOutbox(resent);
      // D204: a clone in flight goes again with its id: the home answers the same clone, not a second.
      const k = this.nt.clone;
      if (k?.cid) {
        const dev = this.ntDeviceArg(k.device);
        this.send({ t: "project_clone", address: k.address, clientId: k.cid, ...(dev ? { device: dev } : {}) });
      }
      // D272: an open sign-in asks again on the new socket: the code in flight comes back (the
      // computer answers the same sign-in) and its end reaches this socket; else where it stands.
      const g = this.nt.ghPanel;
      if (g && this.nt.list === "gh") {
        const dev = this.ntDeviceArg(g.device);
        this.send({ t: "git_login", action: g.code ? "start" : "status", clientId: g.cid, ...(dev ? { device: dev } : {}) });
      } else if (k && this.nt.list === "clone") this.ntGhStatus(k.device);
      // D345: 连上 GitHub in flight: the install or the code in flight comes back on the new socket.
      const gt = this.ghTodo;
      if (gt && (gt.installing || gt.code)) this.ghSend(gt, gt.installing ? "install" : "start");
      const gd = this.ghDev;
      if (gd && !gd.err && !gd.token) this.ghSend(gd, gd.installing ? "install" : "start");
      if (this.route.name === "task") this.history(this.route.id, true);
      // D967: the answers the stand-in has ready ride on the cards: know them on every socket.
      this.send({ t: "standin_view" });
      // Settings are pushed only to sockets that asked: ask again on a new one.
      if (this.settings || this.sheet?.kind === "settings") this.askLoadout();
      // D157: every task says which computer it runs on once there are two: know them. D435: and the
      // settings, so the header says when the partner answers again while its own agent is held.
      else this.send({ t: "devices" }), this.send({ t: "settings" });
      // D673 (private research, 2026-11-28) phase 1): the active theme applies on every open, not just in Settings.
      this.send({ t: "themes" });
      if (this.connections || this.sheet?.kind === "settings") this.send({ t: "connections" });
      // D226: the day, and the reading problem that shows without opening, once asked: a
      // restarted home may read again (or no longer).
      if (this.proactiveDay) this.askDay();
    }
    if (f.t === "welcome") this.peekOthers();
    // on_hand closes the replay that follows a welcome.
    if (f.t === "on_hand" && this.inDoubt) this.S.settleInDoubt(this.inDoubt), (this.inDoubt = undefined);
    // D685: a column that ended or was removed drops out of the row quietly.
    if (f.t === "on_hand") this.deskSettle?.();
    // D481: questions this page and the home disagree about: the home's own events for them.
    if (f.t === "on_hand" && this.S.welcomed && this.conn) {
      const ids = this.S.takeAsksWanted();
      if (ids.length) this.send({ t: "asks_get", ids });
    }
    // D209: the last screen follows what the home sent (on_hand closes a replay: caught up).
    if (f.t === "events") for (const ev of f.events) if (ev.stream === "channel") this.kept.set(ev.seq, ev);
    if (f.t === "on_hand") (this.fromGlance = false), void this.checkBuild();
    if (f.t === "on_hand" && this.S.welcomed) this.aheadSoon(); // D1068
    if (f.t === "events" || f.t === "on_hand" || f.t === "first_screen" || f.t === "welcome" || f.t === "task_history") this.keepGlance();
    if (f.t === "events") this.noteFirstResult(f.events);
    if (f.t === "events") for (const ev of f.events) if (!this.livingAway.has(ev.seq) && ev.kind === "living_msg") this.livingAway.set(ev.seq, (ev.seq <= this.S.headSeq && ev.seq > this.S.readUpTo) || (typeof document === "object" && document.hidden));
    this.followUserLanguage();
    this.drainActionResults();
    this.changed();
  }

  applySettings(f: Extract<ServerFrame, { t: "settings" }>) {
    this.settings = f.settings;
    this.mem = f.mem;
    this.bridge = f.bridge;
    // D664: the home's answer to a look again (or any fresher frame) ends the setup's spinner.
    this.memChecking = false;
    this.ownAgents = f.ownAgents ?? [];
    this.helpers = f.helpers ?? [];
    if (f.bridge?.state !== "connected") this.bridgeConfirm = false;
    if (f.bridge?.state !== "elsewhere" && !(f.bridge?.state === "connected" && f.bridge.others?.length)) this.bridgeHere = false;
    this.brainNow = f.brainNow;
    this.brainOptions = f.brainOptions;
    if (f.settings.name && this.showsDefault()) this.S.personaName = f.settings.name; // D309: the default's name
    // D329: an Undo Mem didn't take: said quietly on that line until the next settings frame.
    this.undoFailed = f.undid && !f.undid.ok ? f.undid.seq : undefined;
    if (f.forgot) {
      const title = this.forgetting.get(f.forgot.seq) ?? "";
      this.forgetting.delete(f.forgot.seq);
      this.toast(this.L.t(f.forgot.how === "mem" ? "partner.memory.forgot" : "partner.memory.hidden", title));
    }
    // D304: a correction says whether Nowledge Mem took it too.
    if (f.corrected) this.toast(this.L.t(f.corrected.how === "mem" ? "learned.fixed.mem" : "learned.fixed.here"));
    // D296: a trust change's word waits for this frame, the home's answer, never the tap.
    this.flushSaidAfter();
    this.changed();
  }

  /** Opens this phone's Settings sheet, asking for the partner's settings. */
  /** The first hour (research/264): the first task this person sees finish, as it happens (never a
   *  replay, never when the Log already held a finished one): one line over the composer, once ever
   *  on this device, as the Mac's (views/welcome.go noteFirstResult). */
  firstDone?: { taskId: string; at: number };
  noteFirstResult(evs: readonly LogEvent[]) {
    if (this.firstDone || firstResultSeen()) return;
    for (const ev of evs) {
      if (ev.kind !== "task_state" || ev.seq <= this.S.headSeq) continue;
      const id = (ev.body as { taskId?: string }).taskId;
      const task = id ? this.S.tasks.get(id) : undefined;
      if (!id || !task || attention(task) !== "done") continue;
      markFirstResultSeen();
      if ([...this.S.tasks.values()].some((x) => x !== task && attention(x) === "done")) return;
      this.firstDone = { taskId: id, at: Date.now() };
      return;
    }
  }

  openSettings(page: SettingsPage = "") {
    this.lend = undefined;
    this.sheet = { kind: "settings", page };
    if (this.S.welcomed) this.askLoadout();
    // D582: the list's 能看的 says what is read: ask for the accounts with the page, not only when
    // Accounts is opened (it said 还没有 over six watched ones until then).
    if (!this.connections) this.askConnections();
    this.changed();
  }

  /**
   * D444: 问问它记得你什么 / Ask what it remembers about you: back to the conversation with the question
   * in the composer (never sent: the person sends it, and the partner answers from Mem in a few lines).
   */
  askAboutMe(words: string) {
    this.sheet = null;
    this.draft = words;
    this.changed();
    queueMicrotask(() => document.getElementById("composer")?.focus());
  }

  /**
   * D617: open one memory the task's recalled line names. Mem has no per-memory deep link
   * (research/136 G6), so Settings › 记忆 opens with it: the inventory row when it is there, else
   * the search finds it by its title.
   */
  openMemory(id: string, title: string) {
    if (!id) return this.openSettings("memory");
    const known = !!this.mem?.glance?.about?.some((m) => m.id === id);
    this.memFocus = id;
    this.openSettings("memory");
    if (!known && title) {
      this.memQuery = title;
      this.memFind(title);
    }
    this.changed();
  }

  /** D296: keep a word to say once the home's next settings frame (or rules frame) proves the change
   *  landed. The words say what will now happen, never "done" for the tap. */
  sayAfter(key: string, text: string, want?: () => boolean) {
    this.saidAfter.push({ key, text, ...(want ? { want } : {}), at: Date.now() });
  }

  /** D296: the home answered; say the words whose change it shows, once. Stale words are dropped: a
   *  change whose answer never came is silent, never said later over something else. */
  private flushSaidAfter() {
    if (!this.saidAfter.length) return;
    const now = Date.now();
    const rest: typeof this.saidAfter = [];
    for (const p of this.saidAfter) {
      if (now - p.at > 15_000) continue;
      if (p.want && !p.want()) {
        rest.push(p);
        continue;
      }
      say(p.key, p.text);
    }
    this.saidAfter = rest;
  }

  /** The settings, Your rules and this Mac's AI agents (each socket asks for itself). */
  askLoadout() {
    this.send({ t: "settings" });
    this.send({ t: "rules" });
    this.send({ t: "devices" });
    this.send({ t: "standin_view" });
  }

  /** 换谁来做 / Switch who does it: opens (or closes) the list for a task, asking who could. */
  /** D288: the agent's account limits for the context card (the home reads them at most every few minutes). */
  askAccountUsage(harness: string, device?: string, fresh = false) {
    const key = usageKey(harness, device);
    const had = this.accountUsage.get(key);
    if (!fresh && had && Date.now() - had.asked < 60_000) return;
    this.accountUsage.set(key, { ...(had ?? {}), asked: Date.now() });
    this.send({ t: "account_usage", harness, ...(device && device !== "local" ? { device } : {}), ...(fresh ? { fresh: true } : {}) });
  }

  /** D354: the agents' own model lists, for the chips under an opened task's composer (once per task opened). */
  private modelsAskedFor = "";
  askTaskModels(taskId: string) {
    // Painted from the glance before the socket opens, a frame would go nowhere: ask after welcome.
    if (this.modelsAskedFor === taskId || !this.S.welcomed) return;
    this.modelsAskedFor = taskId;
    this.send({ t: "task_new_options" });
  }

  /** D1144: the one card at the task's composer (who, model, computer), on its first page or, from
   *  换谁来做 anywhere else, on who; again, it closes. */
  openSwitch(taskId: string, view: "main" | "agents" = "agents") {
    if (this.switchFor === taskId) return this.closeSwitch();
    (this.switchFor = taskId), (this.switchView = view), (this.switchErr = undefined);
    // D282: and the agents' own model lists, for the in-place model and effort picker.
    this.send({ t: "candidates", taskId }), this.send({ t: "task_new_options" });
    this.changed();
  }
  closeSwitch() {
    this.switchFor = "";
    this.changed();
  }

  /** 开一个任务 / New task (D128): opens the sheet, at a place when given, asking what it offers. */
  /** D1012: an app opened New task: closing the sheet comes back to that app. */
  ntBack?: () => void;

  openNewTask(at?: Place, harness?: string) {
    this.nt = freshDraft(this.nt.words);
    this.ntBack = undefined;
    // D677: a project's ＋ names the agent that worked there last (matched by agent, any computer).
    if (harness) this.nt.pick = harness;
    let ask: Place | undefined;
    if (at?.kind === "none") this.nt.placeKey = "none";
    if (at?.kind === "repo") {
      ask = { kind: "repo", device: at.device, repoPath: at.repoPath };
      this.nt.prefill = ask;
      this.nt.placeKey = placeKey(ask);
      if (at.baseBranch) this.nt.branch = at.baseBranch;
    }
    if (at?.kind === "folder") {
      ask = { kind: "folder", device: at.device, path: at.path };
      this.nt.prefill = ask;
      this.nt.placeKey = placeKey(ask);
    }
    this.sheet = { kind: "newtask" };
    this.send({ t: "task_new_options", ...(ask ? { place: ask } : {}) });
    this.changed();
  }

  /** The app's menu commands and their keys (D176), the Mac's set (D71): ⌘N New task (inside an
   *  opened task, at its place), ⌘1 the conversation, ⌘2 On hand (wide: the whole screen, and
   *  again back to the two panes; D184), ⌘3 your devices, ⌘4 the
   *  partner, ⌘, Settings, ⌘K the composer of the level shown. Unknown names do nothing. */
  /** D244: opens the next (1) or the previous (-1) task in On hand's order (onhand.tsx sets it). */
  walk?: (by: number) => void;
  /** D391: the find-anything field's own answers and its reset (palette.tsx sets them; no import cycle). */
  /** D1099: past tasks for the board's Find (find-past.tsx sets it, so nothing here loads the board first). */
  foundPast?: (f: Extract<ServerFrame, { t: "past_result" }>) => void;
  palette?: { frame: (f: Extract<ServerFrame, { t: "past_result" } | { t: "made_result" } | { t: "conv_find_result" }>) => void; reset: () => void };
  /** D838: the conversation find's own answers (conv-find.tsx sets it; no import cycle). */
  convFind?: { frame: (f: Extract<ServerFrame, { t: "conv_find_result" }>) => void; reset: () => void };
  /** D956: pose-viewer.tsx registers D867's opener, so Settings' partner row opens a figure large (no import cycle). */
  openPoses?: (set: NonNullable<ViewerState["poses"]>, pose: import("@ducter/protocol/src/partners.ts").PartnerPose) => void;
  /** D391: past.tsx registers its opener, so a link (#past, #past=words) opens Past tasks. */
  openPast?: (q?: string, tab?: "past" | "made" | "ongoing") => void;
  /** D535: set by keep.tsx: On hand was left, its Keep's page closes. */
  leftOnHand?: () => void;
  /** D1122: where the opened task was opened from. On one pane, Back goes there (the bar, the swipe,
   *  Android's Back and Esc alike); task to task keeps it, and the page's history entry holds it. */
  taskFrom: "onhand" | "conv" = "conv";
  /** D1122: how far down 任务 / Tasks was when a task was opened from it, until it is drawn again. */
  onhandTop?: { win: number; box: number };
  /** D1122: the sidebar's order (sidebar.tsx), which ⌘⇧[ and ⌘⇧] walk; ⌃1–⌃9 its pinned things. */
  taskOrder?: () => string[];
  openNth?: (n: number) => boolean;
  /** D1154 (desk.tsx): a task beside the open one, or put where a new one was asked for; the chooser of
   *  one; a step from column to column; the home's word on a change, and its no; the task a device that
   *  looked at Tasks in 专注 opens on, once. */
  openBeside?: (id: string) => void;
  deskPut?: (withId: string, id: string, to: TabTo) => void;
  pickBeside?: () => void;
  deskStep?: (by: 1 | -1) => void;
  deskSettle?: () => void;
  deskRefused?: () => void;
  deskFirst?: () => string | undefined;
  /** All tasks narrowed to a project or a group: back to the whole of it (true when it was). */
  wholeTasks?: () => boolean;
  /** D535: set by keep.tsx: Esc inside On hand closes its Keep's page first (true when it did). */
  upInPlace?: () => boolean;
  /** Set by workbench.tsx while a phone/fold Workbench sheet is mounted: Back closes it first. */
  closeBenchSheet?: () => boolean;
  /** Task id whose browser watch is currently embedded in Workbench (not a standalone LiveView overlay). */
  liveInBenchId = "";
  /** D613: main.tsx remounts the page from the last state when a resume finds an empty shell. */
  onRepaint?: () => void;
  /** D511: set by keep.tsx (a Keep's page and its frames). */
  openKeep?: (id: string) => void;
  /** D1153: the Auto page. */
  openAutos?: () => void;
  onKeepFrame?: (f: Extract<ServerFrame, { t: "keep_result" }>) => void;
  onKeepEdit?: (f: Extract<ServerFrame, { t: "keep_changed" | "keep_proposal" }>) => void;
  /** D893: the channels the Auto page's picker offers. */
  onChatGroups?: (f: Extract<ServerFrame, { t: "chat_groups" }>) => void;
  onPastWelcome?: () => void;

  command(c: string) {
    const r = this.route;
    if (c === "new") {
      if (this.sheet?.kind === "newtask") return;
      const task = r.name === "task" ? this.S.tasks.get(r.id) : undefined;
      return this.openNewTask(task ? placeOf(task) : undefined);
    }
    if (c === "conv") return (this.sheet = null), this.go({ name: c });
    // D244: ⌘⇧] / ⌘⇧[, 下一个任务 / 上一个任务: the next or the previous task in On hand's order.
    if (c === "next" || c === "prev") return void this.walk?.(c === "next" ? 1 : -1);
    // D300: 替你做过的 / Done for you (the Mac menu).
    if (c === "did") return void (this.sheet?.kind === "did" ? ((this.sheet = null), this.changed()) : openDid());
    // D410: 你的小应用 / Your apps (the Mac menu, ⌘K): pressed again, closed.
    if (c === "apps") return void (this.sheet?.kind === "apps" ? ((this.sheet = null), this.changed()) : ((this.sheet = { kind: "apps" }), this.send({ t: "apps" }), this.changed()));
    // D285: 做过的事 / Past tasks (the Mac's ⌘Y).
    if (c === "past") return void (this.sheet?.kind === "past" ? ((this.sheet = null), this.changed()) : openPast());
    // D216: ⌘O, 打开任务 / Open a task: the switcher (pressed again, closed).
    if (c === "switch") {
      if (this.sheet?.kind === "newtask") return;
      this.sheet = this.sheet?.kind === "switch" ? null : { kind: "switch" };
      if (this.sheet) this.palette?.reset();
      return this.changed();
    }
    if (c === "onhand") {
      this.sheet = null;
      // D184: wide, ⌘2 is the Mac's On hand: the whole screen, and pressed again, back to the two
      // panes. Where it can't take the whole screen (a phone, a tabletop fold), On hand as there.
      if (!canFillNow("onhand")) return this.go({ name: "onhand" });
      return r.name === "onhand" && r.full ? this.go({ name: "conv" }) : this.goTasks();
    }    if (c === "devices" || c === "partner") return this.openSettings(c);
    if (c === "settings") return this.openSettings();
    if (c === "composer") {
      this.sheet = null;
      if (r.name === "onhand") this.go({ name: "conv" });
      else this.changed();
      requestAnimationFrame(() => document.getElementById(r.name === "task" ? "composer-task" : "composer")?.focus());
    }
  }

  /** The places the sheet offers: the server's, a prefilled one first when it isn't listed. */
  newTaskPlaces(): PlaceChoice[] {
    const places = [...(this.newTaskOptions?.places ?? [])];
    const pre = this.nt.prefill;
    if (pre && (pre.kind === "repo" || pre.kind === "folder") && !places.some((p) => placeKey(p.place) === placeKey(pre)))
      places.unshift({ place: pre, name: (pre.kind === "repo" ? pre.repoPath : pre.path).replace(/\/+$/, "").split("/").pop() ?? "" });
    if (this.nt.clonePlace) places.unshift(this.nt.clonePlace);
    const read = this.nt.read?.place;
    if (read && !places.some((p) => placeKey(p.place) === placeKey(read.place))) places.unshift(read);
    if (!places.length || places[places.length - 1]!.place.kind !== "none") places.push({ place: { kind: "none" }, name: "" });
    return places;
  }

  /** D1266: the folder picked by hand; else the one their words are about; else none. Never the last one used. */
  chosenPlace(places = this.newTaskPlaces()): PlaceChoice {
    const key = this.nt.placeKey || (this.nt.read?.place ? placeKey(this.nt.read.place.place) : "none");
    return places.find((p) => placeKey(p.place) === key) ?? places.find((p) => p.place.kind === "none") ?? places[0]!;
  }

  /** D1266: the folder most of their own work was in lately, to tap while there is none; never chosen for them. */
  ntOften(places = this.newTaskPlaces()): PlaceChoice | undefined {
    const on = this.nt.computer;
    if (this.nt.placeKey || this.nt.read?.place || this.nt.item?.where) return undefined;
    return places.find((p) => p.often && (!on || this.placeComputer(p.place) === on));
  }

  /** D1266: the computer they picked themselves for No folder, as a place names it: a folder is read only there. */
  private ntReadOn(): string | undefined {
    const d = this.nt.computer ? (this.devices ?? []).find((x) => x.id === this.nt.computer) : undefined;
    return d && (d.home ? "local" : d.name);
  }

  /** D1266: their words paused: which folder they are about. Nothing is asked once they picked one. */
  readPlaceOfWords() {
    const nt = this.nt;
    const words = nt.words.trim();
    if (nt.placeKey) return;
    // A to-do from a repository says which one it is; its title is never read for another.
    const repo = nt.item?.kind === "github" && nt.item.where ? nt.item.where.toLowerCase() : "";
    if (repo) {
      const on = nt.computer;
      const place = (this.newTaskOptions?.places ?? []).find((p) => p.remote?.toLowerCase().endsWith(`/${repo}`) && (!on || this.placeComputer(p.place) === on));
      if (nt.read?.words === words && !nt.read.ask && placeKey(nt.read.place?.place ?? { kind: "none" }) === placeKey(place?.place ?? { kind: "none" })) return;
      return (nt.read = { words, ask: "", ...(place ? { place } : {}) }), this.changed();
    }
    if (nt.read?.words === words) return;
    if (words.length < PLACE_WORDS_MIN || this.status !== "connected") return void (nt.read && !words && ((nt.read = undefined), this.changed()));
    const ask = `p${++this.nextClient}`;
    nt.read = { words, ask, ...(nt.read?.place ? { place: nt.read.place } : {}) };
    const device = this.ntReadOn();
    this.send({ t: "task_new_place", words, clientId: ask, ...(device ? { device } : {}) });
    setTimeout(() => nt.read?.ask === ask && ((nt.read.ask = ""), this.changed()), 20_000); // no answer: no folder, and nothing goes on turning
    this.changed();
  }

  /** D202: the computer a place is on (a device id): "local" is the home; else the worker by id or name. */
  placeComputer(p: Place): string {
    const dev = p.kind === "repo" || p.kind === "folder" ? p.device || "local" : "";
    if (!dev) return "";
    const ds = this.devices ?? [];
    if (dev === "local") return ds.find((d) => d.home)?.id ?? "local";
    return ds.find((d) => d.id === dev || d.name === dev)?.id ?? dev;
  }

  /** D157: the computer New task starts the task on: a folder's own; else the user's pick, else where the best agent that can start now is. */
  ntComputer(): string {
    const list = this.newTaskOptions?.candidates ?? [];
    const cp = this.chosenPlace().place;
    if ((cp.kind === "repo" || cp.kind === "folder") && list.some((c) => c.device)) return this.placeComputer(cp);
    const pick = this.nt.computer;
    if (pick && (this.devices ?? []).some((d) => d.id === pick)) return pick;
    // D1266: the computer their words name, which has no copy of what they are about.
    const said = !this.nt.placeKey ? this.nt.read?.place?.place : undefined;
    const on = said?.kind === "none" && said.device ? (this.devices ?? []).find((d) => (said.device === "local" ? d.home : d.id === said.device || d.name === said.device)) : undefined;
    if (on) return on.id;
    return list.find((c) => !c.blocked && !c.waits && c.device)?.device ?? (this.devices ?? []).find((d) => d.home)?.id ?? "";
  }

  /**
   * D157, D202: who New task offers, one row per agent: those on the chosen computer that can,
   * then every agent that can't there but can on another computer (elsewhere: picking it moves the
   * folder or the computer with it), then the ones that can't anywhere, greyed with why.
   */
  ntCands(): { list: Candidate[]; elsewhere: Set<string> } {
    const all = this.newTaskOptions?.candidates ?? [];
    const elsewhere = new Set<string>();
    const seen = new Set<string>();
    const firsts = all.filter((c) => !seen.has(agentKey(c)) && !!seen.add(agentKey(c)));
    if (!all.some((c) => c.device)) return { list: firsts, elsewhere };
    const comp = this.ntComputer();
    const here = firsts.filter((c) => c.device === comp);
    const can = new Set(here.filter((c) => !c.blocked).map((c) => c.harness));
    const away: Candidate[] = [];
    for (const c of firsts) {
      if (c.device === comp || can.has(c.harness) || (c.blocked && c.blocked !== "elsewhere") || away.some((x) => x.harness === c.harness)) continue;
      away.push(c);
      elsewhere.add(agentKey(c));
    }
    const moved = new Set(away.map((c) => c.harness));
    return { list: [...here.filter((c) => !c.blocked), ...away, ...here.filter((c) => c.blocked && !moved.has(c.harness))], elsewhere };
  }

  /** Who does it: the user's pick, else the top candidate that can (never one on another computer by itself). */
  chosenCandidate(): { c?: Candidate; picked: boolean } {
    const { list } = this.ntCands();
    const top = list.find((c) => !c.blocked);
    const p = this.nt.pick;
    // D677: a pick by agent alone (a project's ＋) takes that agent where the place is.
    const pick = p ? (list.find((c) => !c.blocked && agentKey(c) === p) ?? (p.includes("|") ? undefined : list.find((c) => !c.blocked && c.harness === p))) : undefined;
    if (pick) return { c: pick, picked: !top || agentKey(top) !== agentKey(pick) };
    return { c: top, picked: false };
  }

  /** D202: the copy of the chosen repo on that computer, among the places offered. */
  ntCopyOn(device: string, chosen = this.chosenPlace()): PlaceChoice | undefined {
    return this.newTaskPlaces().find((p) => !(p.place.kind === "repo" && p.place.clone) && this.placeComputer(p.place) === device && sameRepo(p, chosen));
  }

  /** D1142: the chosen repo on a computer without a copy: its code is cloned there first. None without an address, or when its Ducter is too old. */
  ntCloneOn(device: string, chosen = this.chosenPlace()): PlaceChoice | undefined {
    if (chosen.place.kind !== "repo" || !chosen.remote || !device || this.ntFolder(device)?.old) return undefined;
    const name = (this.devices ?? []).find((d) => d.id === device)?.name;
    return {
      place: { kind: "repo", device: this.ntDeviceArg(device) ?? "local", repoPath: `~/ducter/projects/${chosen.remote.split("/").pop()}`, clone: `https://${chosen.remote}` },
      name: chosen.name,
      remote: chosen.remote,
      ...(chosen.defaultBranch ? { defaultBranch: chosen.defaultBranch } : {}),
      ...(chosen.branches ? { branches: chosen.branches } : {}),
      ...(name ? { computer: name } : {}),
    };
  }

  /** D1142: the task goes on that computer: No folder moves there; a repo goes to its copy there, or its code goes there first. */
  pickComputer(device: string, suggested?: string) {
    const nt = this.nt;
    nt.computerOpen = false;
    const chosen = this.chosenPlace();
    if (chosen.place.kind !== "repo") {
      nt.computer = device === suggested ? "" : device;
      nt.pick = "";
      return this.changed();
    }
    if (this.placeComputer(chosen.place) === device) return this.changed();
    const to = this.ntCopyOn(device, chosen) ?? (nt.clonePlace = this.ntCloneOn(device, chosen));
    if (!to) return this.changed();
    nt.pick = "";
    this.pickRepoOn(to, nt.branch);
  }

  /** The same repo on another computer, keeping the branch when it has it. */
  private pickRepoOn(to: PlaceChoice, branch: string) {
    const nt = this.nt;
    this.pickPlace(to);
    if (branch && branch !== to.defaultBranch && to.branches?.includes(branch)) nt.branch = branch;
    // D203: a repo that computer reported says its branches once asked: keep the branch then.
    else if (branch && !to.branches) nt.wantBranch = branch;
    this.changed();
  }

  /** D203: the computers of the home (and each worker that is reachable); D204: only those that can look and clone (not old). */
  ntBrowsable(old = false): DeviceView[] {
    const cs = (this.devices ?? []).filter((d) => d.kind !== "phone" && (d.home || d.state !== "unreachable"));
    const all = cs.length ? cs : [{ id: "local", name: this.homeName ?? "", kind: "server" as const, home: true, state: "awake" as const, harnesses: [], abilities: [] }];
    return all.filter((d) => this.ntFolder(d.id)?.old === (old || undefined));
  }

  /** D204: what that computer (a device id) said of its Ducter folder on the last options: its path, or that it is old. */
  ntFolder(device: string): DucterFolderView | undefined {
    const dev = this.ntDeviceArg(device) ?? "local";
    return (this.newTaskOptions?.ducterFolders ?? []).find((f) => f.device === dev);
  }

  /** D204: 从 Git 地址加… / Add from a Git address… on that computer: the field in place of the list. */
  ntCloneOpen(device: string) {
    const nt = this.nt;
    nt.clone = { device, address: nt.clone?.device === device ? nt.clone.address : "" };
    nt.list = "clone";
    nt.branchOpen = nt.computerOpen = false;
    nt.err = "";
    // D272: where that computer stands with GitHub, for the line under the address.
    this.ntGhStatus(device);
    this.changed();
  }

  ntCloneInput(v: string) {
    if (!this.nt.clone || this.nt.clone.cid) return;
    this.nt.clone.address = v;
    this.nt.clone.err = "";
    this.changed();
  }

  /** D204: the computer clones the address into its Ducter folder (minutes for a big repo); the field says so meanwhile. */
  ntCloneGo() {
    const k = this.nt.clone;
    if (!k || k.cid || !k.address.trim()) return;
    if (this.status !== "connected" || !this.S.welcomed) return (k.err = this.L.t("newtask.err.conn")), this.changed();
    this.nextClient++;
    k.cid = `k${Date.now()}-${this.nextClient}`;
    k.signedIn = undefined;
    k.err = "";
    const dev = this.ntDeviceArg(k.device);
    this.send({ t: "project_clone", address: k.address.trim(), clientId: k.cid, ...(dev ? { device: dev } : {}) });
    this.changed();
  }

  /** D204: why a clone or a look on that computer didn't happen, in the user's words. */
  cloneWhy(reason: string | undefined, message: string | undefined, name: string): string {
    switch (reason) {
      case "invalid":
      case "timeout":
        return this.L.t(`newtask.clone.err.${reason}`);
      case "not_found":
      case "no_access":
      case "network":
        return this.L.t(`newtask.clone.err.${reason}`, name);
      case "offline":
        return this.L.t("newtask.find.offline", name);
      case "old":
        return this.L.t("newtask.old", name);
    }
    return this.L.t("newtask.clone.err.failed", (message || "").replace(/[.。]\s*$/, ""));
  }

  /** D204: the clone landed: it is the card's place (and picks the agent that waited for a folder there). */
  cloneDone(f: Extract<ServerFrame, { t: "project_clone_result" }>) {
    const nt = this.nt;
    const k = nt.clone;
    if (!k?.cid || f.clientId !== k.cid) return;
    k.cid = undefined;
    if (!f.ok || !f.place) {
      const name = this.ntComputerName(k.device);
      k.failedAccess = (f.reason === "no_access" || f.reason === "not_found") && ntGitHubish(k.address);
      // D272: a GitHub repository this computer can't reach for want of a sign-in: say the way in.
      k.err = k.failedAccess && this.ntGh(k.device)?.state !== "signed_in" ? this.L.t("newtask.clone.err.no_access.gh", name) : this.cloneWhy(f.reason, f.message, name);
      if (k.failedAccess) this.ntGhStatus(k.device);
      return this.changed();
    }
    const p = f.place;
    nt.clone = undefined;
    this.pickPlace(p);
    if (p.place.kind === "repo" || p.place.kind === "folder") nt.prefill = p.place;
    this.afPlaced(p);
  }

  /** D204: a computer's name by its device id ("local" or the home's id: the home's). */
  ntComputerName(device: string): string {
    const d = (this.devices ?? []).find((x) => x.id === device || x.name === device);
    return d?.name ?? (device === "local" || !device ? (this.homeName ?? "") : device);
  }

  /** D203: 找一个文件夹… / Find a folder… on that computer (a device id): its folders, from `path` (absent: ~). */
  ntBrowse(device: string, path?: string, filter?: string) {
    const nt = this.nt;
    this.nextClient++;
    const cid = `b${Date.now()}-${this.nextClient}`;
    const same = nt.browse?.device === device ? nt.browse : undefined;
    const keep = same?.path;
    // D457: where it last looked (a missing folder offers the way back there); the keys' row starts over.
    nt.browse = { device, cid, ...(path ?? keep ? { path: path ?? keep } : {}), ...(filter ? { filter } : {}), ...(same?.lastOk ? { lastOk: same.lastOk } : {}) };
    nt.list = "browse";
    nt.branchOpen = nt.computerOpen = false;
    nt.err = "";
    const dev = this.ntDeviceArg(device);
    this.send({ t: "folder_browse", clientId: cid, ...(dev ? { device: dev } : {}), ...(path ? { path } : {}) });
    this.changed();
  }

  /** D203: the folder being looked at becomes a project on that computer (D186, D197) and the card's place. */
  ntBrowseUse() {
    const nt = this.nt;
    const b = nt.browse;
    if (!b?.res?.ok || !b.res.path || nt.adding) return;
    this.nextClient++;
    nt.adding = `p${Date.now()}-${this.nextClient}`;
    nt.err = "";
    const dev = this.ntDeviceArg(b.device);
    this.send({ t: "project_add", path: b.res.path, clientId: nt.adding, ...(dev ? { device: dev } : {}) });
    this.changed();
  }

  /** D203: the folder list again, from the browser (an agent waiting for a folder keeps waiting). */
  ntBrowseBack() {
    if (this.sheet?.kind === "addfolder") return this.closeAddFolder();
    // D272: the browser and the clone field are reached through 加一个文件夹…: back goes there.
    this.nt.list = this.nt.add ? "add" : "place";
    this.changed();
  }

  /** The device a frame names for that computer: none for the home, else its id. */
  ntDeviceArg(device: string): string | undefined {
    const d = (this.devices ?? []).find((x) => x.id === device || x.name === device);
    return !device || device === "local" || d?.home ? undefined : (d?.id ?? device);
  }

  /** D203: a folder found there was added: it is the card's place (and picks the agent that waited for it). */
  folderAdded(f: Extract<ServerFrame, { t: "project_add_result" }>) {
    const nt = this.nt;
    if (!nt.adding || f.clientId !== nt.adding) return;
    nt.adding = "";
    if (!f.ok || !f.place) {
      nt.err = f.reason === "offline" ? this.L.t("newtask.find.offline", this.ntBrowseName()) : f.reason === "old" ? this.L.t("newtask.old", this.ntBrowseName()) : (f.message ? this.L.t("newtask.err.failed", f.message) : this.L.t("newtask.err.failed.bare"));
      return this.changed();
    }
    const p = f.place;
    nt.browse = undefined;
    this.pickPlace(p);
    // Shown at once, before the next options list it.
    if (p.place.kind === "repo" || p.place.kind === "folder") nt.prefill = p.place;
    this.afPlaced(p);
  }

  /** D203: the name of the computer being looked through. */
  ntBrowseName(): string {
    return this.ntComputerName(this.nt.browse?.device ?? "");
  }

  /** D272: 加一个文件夹… on that computer: its three ways (new folder, choose one there, clone) in place of the list. */
  ntAddOpen(device: string) {
    const nt = this.nt;
    nt.add = { device };
    nt.list = "add";
    nt.branchOpen = nt.computerOpen = false;
    nt.err = "";
    this.changed();
  }

  /** D272: back to that computer's three ways (from the new folder, the browser or the clone field). */
  ntAddBack() {
    if (this.sheet?.kind === "addfolder") return this.closeAddFolder();
    this.nt.list = this.nt.add ? "add" : "place";
    this.changed();
  }

  /** D611: that computer's folder row state. */
  folderRow(device: string) {
    return (this.folderRows[device] ??= {});
  }

  /** D611: move that computer's Ducter folder to `to`; the row says 在搬… until the answer. */
  folderMove(device: string, to: string) {
    const st = this.folderRow(device);
    if (st.busy) return;
    const path = to.trim();
    if (!path) return void ((st.err = this.L.t("settings.folder.err.invalid")), (st.tasks = undefined), (st.done = ""), this.changed());
    this.nextClient++;
    st.cid = `fd${Date.now()}-${this.nextClient}`;
    st.busy = true;
    st.err = "";
    st.done = "";
    st.tasks = undefined;
    this.send({ t: "folder_change", path, clientId: st.cid, ...(this.ntDeviceArg(device) ? { device: this.ntDeviceArg(device) } : {}) });
    this.changed();
  }

  /** D611: the home answered a move: the new path, the tasks still working there, or why not. */
  folderChangeDone(f: Extract<ServerFrame, { t: "folder_change_result" }>) {
    const dev = f.device || "local";
    const hit = Object.entries(this.folderRows).find(([, st]) => st.cid && st.cid === f.clientId);
    const st = hit?.[1] ?? this.folderRow(dev);
    st.cid = undefined;
    st.busy = false;
    if (!f.ok) {
      st.done = "";
      if (f.reason === "tasks_running") {
        st.tasks = f.tasks ?? [];
        st.err = "";
        st.open = true;
      } else {
        st.tasks = undefined;
        st.err = this.folderWhy(f);
      }
      return void this.changed();
    }
    st.tasks = undefined;
    st.err = "";
    st.open = false;
    if (f.path) {
      st.done = this.L.t("settings.folder.done", tilde(f.path), f.projects ?? 0, f.worktrees ?? 0);
      st.typed = f.path;
      // D296: what will now happen, said on the home's own answer (the row keeps the counts).
      say(`folder:${hit?.[0] ?? dev}`, this.L.t("said.folder.moved", tilde(f.path)));
    }
    void this.changed();
  }

  /** D611: a refused move in the person's words. */
  folderWhy(f: Extract<ServerFrame, { t: "folder_change_result" }>): string {
    switch (f.reason) {
      case "env":
        return this.L.t("settings.folder.env");
      case "exists":
        return this.L.t("settings.folder.err.exists");
      case "inside":
        return this.L.t("settings.folder.err.inside");
      case "data":
        return this.L.t("settings.folder.err.data");
      case "cross_device":
        return this.L.t("settings.folder.err.cross");
      case "offline":
        return this.L.t("settings.folder.err.offline");
      case "old":
        return this.L.t("settings.folder.err.old");
      case "invalid":
      case "not_dir":
        return this.L.t("settings.folder.err.invalid");
      case "busy":
        return this.L.t("settings.folder.err.busy");
    }
    return this.L.t("settings.folder.err.failed", (f.message ?? "").replace(/[. 。]+$/, ""));
  }

  /** D1145: the home's card in Your devices opens (a found setting that lives on a computer's card). */
  focusHomeCard() {
    this.folderFocus = (this.devices ?? []).find((d) => d.home)?.id ?? "local";
  }

  /** D611: show a computer's folder row (the home's in Where it runs, a worker's on its card). */
  openFolderRow(device: string) {
    const d = (this.devices ?? []).find((x) => x.id === device || x.name === device);
    const id = d ? d.id : "local";
    this.folderFocus = id;
    this.sheet = { kind: "settings", page: "devices" };
    const st = this.folderRow(id);
    st.open = true;
    st.err = "";
    st.tasks = undefined;
    st.done = "";
    if (d?.folder) st.typed = d.folder.path;
    this.changed();
  }

  /** D272: that computer's <Ducter folder>/projects, as ~/… (where a new folder or a clone goes). */
  ntProjectsPath(device: string): string {
    const folder = this.ntFolder(device)?.path;
    return folder ? tilde(folder.replace(/\/+$/, "") + "/projects") : "~/ducter/projects";
  }

  /** D272: 在 {computer} 上新建一个文件夹: the name field in place of the list. */
  ntNewOpen(device: string) {
    const nt = this.nt;
    nt.newFolder = { device, name: nt.newFolder?.device === device && !nt.newFolder.cid ? nt.newFolder.name : "" };
    nt.list = "newfolder";
    nt.err = "";
    this.changed();
  }

  ntNewInput(v: string) {
    const n = this.nt.newFolder;
    if (!n || n.cid) return;
    n.name = v;
    n.err = "";
    this.changed();
  }

  /** D272: that computer makes the folder in its Ducter folder; the home adds it; it is the card's place. */
  ntNewGo() {
    const n = this.nt.newFolder;
    if (!n || n.cid || !n.name.trim()) return;
    if (this.status !== "connected" || !this.S.welcomed) return (n.err = this.L.t("newtask.err.conn")), this.changed();
    this.nextClient++;
    n.cid = `n${Date.now()}-${this.nextClient}`;
    n.err = "";
    const dev = this.ntDeviceArg(n.device);
    this.send({ t: "project_new", name: n.name.trim(), clientId: n.cid, ...(dev ? { device: dev } : {}) });
    this.changed();
  }

  newFolderDone(f: Extract<ServerFrame, { t: "project_new_result" }>) {
    const nt = this.nt;
    const n = nt.newFolder;
    if (!n?.cid || f.clientId !== n.cid) return;
    n.cid = undefined;
    if (!f.ok || !f.place) {
      const name = this.ntComputerName(n.device);
      n.err =
        f.reason === "invalid"
          ? this.L.t("newtask.new.err.invalid")
          : f.reason === "offline"
            ? this.L.t("newtask.find.offline", name)
            : f.reason === "old"
              ? this.L.t("newtask.old", name)
              : this.L.t("newtask.new.err.failed", (f.message || "").replace(/[.。]\s*$/, ""));
      return this.changed();
    }
    const p = f.place;
    nt.newFolder = nt.add = undefined;
    this.pickPlace(p);
    if (p.place.kind === "repo" || p.place.kind === "folder") nt.prefill = p.place;
    this.afPlaced(p);
  }

  /**
   * D455: 添加文件夹 / Add a folder from Tasks: one sheet, the computer first (the one the latest
   * work was on), then the folder there: chosen in that computer's own folders through Ducter (the
   * browser), cloned there, or new. The ways are the New task card's own panels.
   */
  openAddFolder() {
    const nt = this.nt;
    nt.browse = nt.clone = nt.newFolder = nt.add = undefined;
    nt.adding = nt.err = "";
    this.addf = { device: this.afDefault(), way: "choose" };
    this.sheet = { kind: "addfolder" };
    this.send({ t: "task_new_options" });
    this.afWay("choose");
  }

  closeAddFolder() {
    const nt = this.nt;
    nt.browse = nt.clone = nt.newFolder = nt.add = undefined;
    nt.list = nt.err = "";
    if (this.sheet?.kind === "addfolder") this.sheet = null;
    this.changed();
  }

  /** D455: one way on the chosen computer. */
  afWay(way: "choose" | "clone" | "new") {
    const nt = this.nt;
    this.addf.way = way;
    nt.browse = nt.clone = nt.newFolder = nt.add = undefined;
    nt.err = "";
    if (way === "clone") this.ntCloneOpen(this.addf.device);
    else if (way === "new") this.ntNewOpen(this.addf.device);
    else this.ntBrowse(this.addf.device);
  }

  afPick(device: string) {
    this.addf.device = device;
    this.afWay(this.addf.way);
  }

  /** D455: the computer the latest task with a folder was on, if it can take a folder now; else the home. */
  afDefault(): string {
    const can = this.ntBrowsable();
    const tasks = [...this.S.tasks.values()].filter((x) => {
      const p = placeOf(x);
      return p.kind === "repo" || p.kind === "folder";
    });
    tasks.sort((a, b) => (b.card?.updatedAt ?? "").localeCompare(a.card?.updatedAt ?? ""));
    for (const x of tasks) {
      const id = this.placeComputer(placeOf(x));
      const d = can.find((c) => c.id === id || (c.home && (id === "local" || !id)));
      if (d) return d.id;
    }
    return (can.find((c) => c.home) ?? can[0])?.id ?? "local";
  }

  /** D455: added while the sheet was open: it closes and On hand shows that project. */
  afPlaced(p: PlaceChoice) {
    if (this.sheet?.kind !== "addfolder") return;
    const forTask = this.addf.forTask;
    this.closeAddFolder();
    // D472: chosen for a task that couldn't start: it starts there; the lens stays where it was.
    if (forTask) {
      this.addf.forTask = undefined;
      this.cantAction(forTask, "start_in", undefined, p.place);
      return;
    }
    try {
      if (p.name) localStorage.setItem("ducter.onhand.lens", p.name);
    } catch {}
    // D457: the project arrives in the column (or the lens row) with a moment of its own.
    if (p.name) {
      this.arrived = { name: p.name, at: Date.now() };
      setTimeout(() => (this.arrived?.name === p.name && (this.arrived = undefined), this.changed()), 2200);
    }
    this.changed();
  }

  /** D457: the browser's row the keys are on (↑↓). */
  ntBrowseAt(i: number) {
    const b = this.nt.browse;
    if (!b || b.at === i) return;
    b.at = i;
    this.changed();
  }

  /** D455: what is typed over the browser: a path lists that folder (keeping what is typed); a name narrows it. */
  ntBrowseFilter(v: string) {
    const b = this.nt.browse;
    if (!b) return;
    b.filter = v;
    b.at = undefined;
    const r = b.res;
    const { dir } = browseNeedle(v, r?.ok ? (r.path ?? "") : "", r?.ok ? (r.home ?? "") : "");
    if (dir && r) return this.ntBrowse(b.device, dir, v);
    this.changed();
  }

  /** D272: what that computer last said of its GitHub sign-in (undefined: not heard yet). */
  ntGh(device: string): GitLoginState | undefined {
    return this.nt.gh?.[this.ntDeviceArg(device) ?? ""];
  }

  /** D272: ask where that computer stands with GitHub. */
  ntGhStatus(device: string) {
    this.nextClient++;
    const dev = this.ntDeviceArg(device);
    this.send({ t: "git_login", action: "status", clientId: `g${Date.now()}-${this.nextClient}`, ...(dev ? { device: dev } : {}) });
  }

  /**
   * D272: the sign-in panel in flight: New task's (which "nt", on any computer) or, D345, Settings ›
   * 待办来源's 连上 GitHub (which "todos", the home's own): one panel, one set of words, two places.
   */
  ghp(which: GhWhich = "nt"): GhPanel | undefined {
    return which === "todos" ? this.ghTodo : which === "dev" ? this.ghDev : this.nt.ghPanel;
  }

  private ghSend(g: GhPanel, action: "start" | "token" | "cancel" | "install" | "status", token?: string) {
    const dev = g.for === "todos" ? undefined : this.ntDeviceArg(g.device);
    this.send({ t: "git_login", action, clientId: g.cid, ...(dev ? { device: dev } : {}), ...(token ? { token } : {}), ...(g.for ? { for: g.for } : {}) });
  }

  /** D272: 在 {computer} 上登录 GitHub: the sign-in panel, and that computer's gh starts GitHub's device flow. D345: which "todos" is 连上 GitHub on the home. */
  ntGhStart(device: string, which: GhWhich = "nt") {
    const nt = this.nt;
    if (this.status !== "connected" || !this.S.welcomed) {
      if (which === "nt" && nt.clone) nt.clone.err = this.L.t("newtask.err.conn");
      return this.changed();
    }
    this.nextClient++;
    const g: GhPanel = { device, cid: `g${Date.now()}-${this.nextClient}`, ...(which === "todos" ? { for: "todos" as const } : {}) };
    if (which === "todos") this.ghTodo = g;
    else if (which === "dev") {
      // One at a time: another computer's sign-in still waiting is stopped there.
      if (this.ghDev?.code) this.ghSend(this.ghDev, "cancel");
      this.ghDev = g;
    } else (nt.ghPanel = g), (nt.list = "gh");
    this.ghSend(g, "start");
    this.changed();
  }

  /** D345: 装上 gh / Install gh on the home: it is put there, then the sign-in goes on by itself. */
  ntGhInstall(which: GhWhich = "nt") {
    const g = this.ghp(which);
    if (!g || g.installing) return;
    this.nextClient++;
    g.cid = `g${Date.now()}-${this.nextClient}`;
    g.err = "";
    g.nogh = false;
    g.installing = { how: g.install?.how ?? "release", where: g.install?.where ?? "" };
    g.via = "install";
    this.ghSend(g, "install");
    this.changed();
  }

  /** D272: the token fallback, shown or hidden; the token typed is never kept past sending it. */
  ntGhTokenMode(on: boolean, which: GhWhich = "nt") {
    const g = this.ghp(which);
    if (!g) return;
    g.token = on;
    g.tokenText = "";
    g.err = "";
    this.changed();
  }

  ntGhTokenInput(v: string, which: GhWhich = "nt") {
    const g = this.ghp(which);
    if (!g) return;
    g.tokenText = v;
    g.err = "";
    this.changed();
  }

  /** D272: the pasted token goes to gh on that computer, once; the field is cleared at once. */
  ntGhTokenGo(which: GhWhich = "nt") {
    const g = this.ghp(which);
    const tok = (g?.tokenText ?? "").trim();
    if (!g || !tok) return;
    this.nextClient++;
    g.cid = `g${Date.now()}-${this.nextClient}`;
    g.tokenText = "";
    g.err = "";
    g.code = undefined;
    g.sending = true;
    this.ghSend(g, "token", tok);
    this.changed();
  }

  /** D272: stop the sign-in (its gh is stopped there) and go back to the clone field (or close 连上). */
  ntGhCancel(which: GhWhich = "nt") {
    const nt = this.nt;
    const g = this.ghp(which);
    if (g?.code) this.ghSend(g, "cancel");
    if (which === "todos") this.ghTodo = undefined;
    else if (which === "dev") this.ghDev = undefined;
    else {
      nt.ghPanel = undefined;
      nt.list = nt.clone ? "clone" : "place";
    }
    this.changed();
  }

  /** D272: GitHub's device page, in a new tab on this device (the code can be entered on any device). */
  ntGhOpen(which: GhWhich = "nt") {
    const g = this.ghp(which);
    window.open(g?.url || "https://github.com/login/device", "_blank", "noopener");
  }

  /** D272: copy the one-time code (with the old way where the Clipboard API isn't there, research/83). */
  async ntGhCopy(which: GhWhich = "nt") {
    const g = this.ghp(which);
    if (!g?.code) return;
    if (await copy(g.code)) {
      g.copied = true;
      this.changed();
      setTimeout(() => ((g.copied = false), this.changed()), 1600);
    }
  }

  /** D272: an answer about a computer's GitHub sign-in: kept for its line; the sign-in panel moves on. */
  ghState(f: Extract<ServerFrame, { t: "git_login_state" }>) {
    const nt = this.nt;
    const key = f.device ?? "";
    if (f.state === "signed_in" || f.state === "signed_out" || f.state === "no_gh") nt.gh = { ...(nt.gh ?? {}), [key]: { state: f.state, ...(f.account ? { account: f.account } : {}), ...(f.install ? { install: f.install } : {}) } };
    // D1145: its row says every answer, an away or older Ducter too.
    if (f.state === "signed_in" || f.state === "signed_out" || f.state === "no_gh" || f.state === "offline" || f.state === "old" || (f.state === "failed" && !this.ghAt[key])) this.ghAt = { ...this.ghAt, [key]: { state: f.state, ...(f.account ? { account: f.account } : {}), ...(f.install ? { install: f.install } : {}) } };
    const which: GhWhich | undefined = this.ghTodo && f.clientId === this.ghTodo.cid ? "todos" : this.ghDev && f.clientId === this.ghDev.cid ? "dev" : nt.ghPanel && f.clientId === nt.ghPanel.cid ? "nt" : undefined;
    const g = which && this.ghp(which);
    if (!g || !which) return this.changed();
    const name = which === "todos" ? (this.homeName ?? "") : this.ntComputerName(g.device);
    g.sending = false;
    if (f.state !== "installing") g.installing = undefined;
    switch (f.state) {
      case "installing":
        g.installing = { how: f.install?.how ?? g.installing?.how ?? "release", where: f.install?.where ?? g.installing?.where ?? "", ...(f.progress !== undefined ? { progress: f.progress } : {}) };
        g.err = "";
        break;
      case "code":
        g.code = f.code;
        g.url = f.url || "https://github.com/login/device";
        g.err = "";
        g.nogh = false;
        break;
      case "signed_in": {
        if (which === "todos") {
          // D345: GitHub is a source now (the home added it); its card says so with the count.
          this.ghTodo = undefined;
          this.ghConnected = f.account ?? "";
          setTimeout(() => ((this.ghConnected = undefined), this.changed()), 15_000);
          break;
        }
        if (which === "dev") {
          this.ghDev = undefined; // its row says as whom
          break;
        }
        nt.ghPanel = undefined;
        const k = nt.clone;
        nt.list = k ? "clone" : "place";
        if (k) {
          k.signedIn = this.L.t("newtask.gh.done", name, f.account ?? "");
          k.err = "";
          // The clone that failed for want of this sign-in goes again by itself.
          if (k.failedAccess) (k.failedAccess = false), this.ntCloneGo();
        }
        break;
      }
      case "cancelled":
        if (which === "todos") this.ghTodo = undefined;
        else if (which === "dev") this.ghDev = undefined;
        else (nt.ghPanel = undefined), (nt.list = nt.clone ? "clone" : "place");
        break;
      case "signed_out":
        break; // a socket that came back before the code: the panel waits
      default:
        g.code = undefined;
        g.nogh = f.state === "no_gh" || f.reason === "unsupported";
        // D345: no gh on the home, and Ducter can put it there: the offer, not an error.
        g.install = f.state === "no_gh" ? f.install : f.reason === "install" || f.reason === "network" ? (f.install ?? g.install) : g.install;
        g.reason = f.state === "failed" ? f.reason : undefined;
        g.err =
          f.state === "no_gh"
            ? f.install
              ? ""
              : this.L.t("newtask.gh.nogh", name)
            : f.state === "offline"
              ? this.L.t("newtask.find.offline", name)
              : f.state === "old"
                ? this.L.t("newtask.old", name)
                : f.reason === "expired" || f.reason === "denied"
                  ? this.L.t(`newtask.gh.err.${f.reason}`)
                  : f.reason === "network" || f.reason === "unsupported"
                    ? this.L.t(`newtask.gh.err.${f.reason}`, name)
                    : f.reason === "install"
                      ? this.L.t("newtask.gh.err.install", (f.message || "").replace(/[.。]\s*$/, ""))
                      : f.reason === "bad_token"
                        ? this.L.t("newtask.gh.err.bad_key", (f.message || "").replace(/[.。]\s*$/, ""))
                        : this.L.t("newtask.gh.err.failed", (f.message || "").replace(/[.。]\s*$/, ""));
    }
    this.changed();
  }

  /** D202: the Model and Effort rows of an agent: its models, which is chosen, and the effort. */
  ntTune(c: Candidate | undefined): { models: ModelChoice[]; model?: ModelChoice; suggested?: ModelChoice; efforts: string[]; effort: string; live: boolean } {
    const none = { models: [] as ModelChoice[], efforts: [] as string[], effort: "", live: false };
    if (!c) return none;
    const row: AgentModels | undefined = (this.newTaskOptions?.models ?? []).find((m) => m.harness === c.harness && (m.device ?? "") === (c.device ?? ""));
    if (!row?.models.length) return none;
    const kept = rememberedTune()[c.harness] ?? {};
    const by = (id?: string) => (id ? row.models.find((m) => m.id === id) : undefined);
    const suggested = row.models.find((m) => m.suggested);
    const model = by(this.nt.model) ?? by(kept.model) ?? suggested ?? row.models.find((m) => m.default);
    const efforts = model?.efforts ?? [];
    // "default": the user picked the model's own default (over a remembered level).
    const dflt = model?.defaultEffort && efforts.includes(model.defaultEffort) ? model.defaultEffort : "";
    const effort = this.nt.effort === "default" ? dflt : ([this.nt.effort, kept.effort].find((e) => !!e && efforts.includes(e)) ?? dflt);
    return { models: row.models, ...(model ? { model } : {}), ...(suggested ? { suggested } : {}), efforts, effort, live: row.from === "live" };
  }

  /** D202: the model and effort the frame carries: only what differs from the suggestion and the model's own default. */
  ntSendTune(c: Candidate | undefined): { model?: string; effort?: string; listed: boolean } {
    const tune = this.ntTune(c);
    const model = tune.model && tune.model.id !== tune.suggested?.id ? tune.model.id : undefined;
    const effort = tune.effort && tune.effort !== tune.model?.defaultEffort ? tune.effort : undefined;
    return { ...(model ? { model } : {}), ...(effort ? { effort } : {}), listed: tune.models.length > 0 };
  }

  /** D202: who does it as the pill shows it: the agent, its model and its effort, each its own word (D291); without a model list, the agent and the model it would use. */
  ntWhoParts(c: Candidate): string[] {
    const tu = this.ntTune(c);
    if (!tu.models.length) return [harnessName(c.harness), c.model && modelName(c.model)].filter((x): x is string => !!x);
    return [harnessName(c.harness), tu.model?.label ?? (c.model && modelName(c.model)), tu.effort && effortWord(this.L, tu.effort)].filter((x): x is string => !!x);
  }

  /** The pill's facts read aloud (Claude Code，Opus 5.5，高): its accessible name. */
  ntWhoLabel(c: Candidate): string {
    return spoken(this.L, ...this.ntWhoParts(c));
  }

  /** D202: the model or effort picked under the chosen agent, remembered for this agent on this client. */
  pickTune(c: Candidate, part: "model" | "effort", v: string) {
    if (part === "model") (this.nt.model = v), (this.nt.effort = "");
    else this.nt.effort = v;
    const t = this.ntTune(c);
    const all = rememberedTune();
    all[c.harness] = { ...(t.model ? { model: t.model.id } : {}), ...(t.effort && t.effort !== t.model?.defaultEffort ? { effort: t.effort } : {}) };
    lastTune = all;
    try {
      localStorage.setItem(TUNE, JSON.stringify(all));
    } catch {}
    this.changed();
  }

  pickPlace(p: PlaceChoice) {
    const nt = this.nt;
    nt.list = "";
    // D202: the agent that waited for a folder on its computer is picked with it.
    if (nt.pending) {
      const on = nt.placeOnly ?? "";
      if (p.place.kind === "none" && on) nt.computer = on;
      if (p.place.kind === "none" || this.placeComputer(p.place) === on) this.pickWho(nt.pending);
    }
    nt.pending = nt.placeOnly = undefined;
    nt.wantBranch = "";
    // D1266: the folder their words gave, tapped, is their pick from here on.
    if (nt.placeKey ? placeKey(p.place) === nt.placeKey : p.place.kind !== "none" && placeKey(p.place) === placeKey(this.chosenPlace().place)) return (nt.placeKey = placeKey(p.place)), this.changed();
    nt.placeKey = placeKey(p.place);
    nt.branch = "";
    nt.branchOpen = false;
    nt.err = "";
    this.send({ t: "task_new_options", ...(p.place.kind === "repo" || p.place.kind === "folder" ? { place: p.place } : {}) });
    this.changed();
  }

  /** D202: the folder list closes (or opens): an agent waiting for a folder stops waiting. */
  togglePlaces() {
    const nt = this.nt;
    nt.list = ["place", "browse", "clone", "add", "newfolder", "gh"].includes(nt.list ?? "") ? "" : "place";
    nt.pending = nt.placeOnly = undefined;
    nt.branchOpen = nt.computerOpen = false;
    this.changed();
  }

  /**
   * D202: an agent picked in Who. One on another computer brings its computer along: No folder
   * moves there; a repo switches to its copy there (and the same branch when that copy has it);
   * else the folder list opens on that computer's places, the agent waiting for one.
   */
  pickAgent(c: Candidate) {
    const nt = this.nt;
    const { list, elsewhere } = this.ntCands();
    const key = agentKey(c);
    nt.model = nt.effort = "";
    if (!elsewhere.has(key) || !c.device) {
      const top = list.find((x) => !x.blocked);
      return this.pickWho(top && agentKey(top) === key ? "" : key);
    }
    const chosen = this.chosenPlace();
    if (chosen.place.kind === "none") {
      nt.computer = c.device;
      return this.pickWho(key);
    }
    const copy = this.ntCopyOn(c.device, chosen) ?? this.ntCloneOn(c.device, chosen);
    if (copy) {
      const branch = nt.branch || chosen.defaultBranch || "";
      if (copy.place.kind === "repo" && copy.place.clone) nt.clonePlace = copy;
      this.pickWho(key);
      return this.pickRepoOn(copy, branch);
    }
    nt.pending = key;
    nt.placeOnly = c.device;
    nt.list = "place";
    this.changed();
  }

  /** D185: who the user picked, remembered for the next sheet ("" = the suggested one). */
  pickWho(key: string) {
    this.nt.pick = key;
    this.nt.list = "";
    lastWho = key;
    try {
      localStorage.setItem(WHO, key);
    } catch {}
    this.changed();
  }

  /** D185: the sheet's when as the frame says it (undefined: now), or a line saying what is missing. */
  ntWhen(): { when?: Extract<ClientFrame, { t: "task_new" }>["when"]; bad?: string } {
    const nt = this.nt;
    if (nt.when === "at" || nt.when === "every") {
      const time = parseClock(nt.atTime);
      if (nt.when === "every" && nt.every === 3) return { when: { kind: "every", every: "hours", hours: EVERY_HOURS[nt.hours ?? 1], time: "00:00", tz: tzNow() } };
      if (!time) return { bad: this.L.t("newtask.err.time") };
      if (nt.when === "at") {
        const d = new Date();
        d.setDate(d.getDate() + (nt.atDay ?? 1));
        return { when: { kind: "at", date: ymd(d), time, tz: tzNow() } };
      }
      const every = (["day", "weekday", "week"] as const)[nt.every ?? 0]!;
      return { when: { kind: "every", every, time, tz: tzNow(), ...(every === "week" ? { days: [nt.weekday ?? 1] } : {}) } };
    }
    if (nt.when === "when" || nt.when === "until") {
      const condition = (nt.condition ?? "").trim();
      if (!condition) return { bad: this.L.t("newtask.err.no_condition") };
      return { when: { kind: nt.when, condition } };
    }
    return {};
  }

  /** The line under Start: why it didn't open. "Say what it should do first" holds only while
   *  there are no words. */
  newTaskError(): string {
    const nt = this.nt;
    if (nt.err && nt.err === this.L.t("newtask.err.empty") && nt.words.trim()) nt.err = "";
    return nt.err;
  }

  /** Start: sends task_new; the result opens the task or says why not, on the sheet. */
  startNewTask(again = false): boolean {
    const nt = this.nt;
    if (nt.sending) return false;
    const words = nt.words.trim();
    if (!words) return (nt.err = this.L.t("newtask.err.empty")), this.changed(), false;
    if (this.status !== "connected" || !this.S.welcomed) return (nt.err = this.L.t("newtask.err.conn")), this.changed(), false;
    const { when, bad } = this.ntWhen();
    if (bad) return (nt.err = bad), this.changed(), false;
    nt.again = again;
    nt.started = nt.startedTask = "";
    nt.list = "";
    nt.branchOpen = nt.computerOpen = false;
    const chosen = this.chosenPlace();
    const cp = chosen.place;
    // D1266: nothing picked: the folder the sheet shows for these very words, else the home takes it from them
    // once the task has started. Start never waits for it.
    const known = !nt.placeKey && nt.read?.words === words && !nt.read.ask;
    const on = this.ntReadOn();
    const find = nt.placeKey ? undefined : on ? { device: on } : (true as const);
    // D157: No folder with two or more computers: the chosen (or suggested) computer goes with it.
    const comp = cp.kind !== "repo" && (this.newTaskOptions?.candidates ?? []).some((c) => c.device) ? (this.devices ?? []).find((d) => d.id === this.ntComputer()) : undefined;
    const place: Place | undefined =
      find && !(known && cp.kind !== "none")
        ? undefined
        : cp.kind === "repo"
        ? { kind: "repo", device: cp.device, repoPath: cp.repoPath, ...(cp.clone ? { clone: cp.clone } : {}), ...(nt.branch && nt.branch !== chosen.defaultBranch ? { baseBranch: nt.branch } : {}) }
        : cp.kind === "folder"
          ? { kind: "folder", device: cp.device || "local", path: cp.path }
          : comp
            ? { kind: "none", device: comp.home ? "local" : comp.name }
            : undefined;
    const { c, picked } = this.chosenCandidate();
    // D202: the model and effort go only when they differ from the suggestion and the model's own default.
    const { model, effort, listed } = this.ntSendTune(c);
    const sendModel = model ?? (listed ? undefined : c?.model);
    const who = c && (picked || (nt.pick && nt.computer) || model || effort) ? { harness: c.harness, ...(sendModel ? { model: sendModel } : {}), ...(effort ? { effort } : {}) } : {};
    const sending = (nt.sending = `n${Date.now()}-${++this.nextClient}`);
    nt.err = "";
    // #295: what the words refer to with @ and / (a skill as a reference) rides with the opening:
    // the home resolves it into the brief, fenced after the words.
    const refs = liveRefs(words, this.refsFor.get("new") ?? []);
    this.refsFor.delete("new");
    // D206: the pictures on the What row go with the words, once they are up.
    this.afterUpload(
      this.picks.get("new") ?? [],
      (media) => nt.sending === sending && this.send({ t: "task_new", words, ...(place ? { place } : {}), ...(find ? { find } : place ? { picked: true as const } : {}), ...who, clientId: sending, ...(when ? { when } : {}), ...(media.length ? { media } : {}), ...(nt.from ? { from: nt.from.taskId } : {}), ...(nt.item ? { item: nt.item } : {}), ...(refs.length ? { refs } : {}) }),
      () => nt.sending === sending && ((nt.sending = ""), (nt.err = this.L.t("media.failed")), this.changed()),
    );
    this.changed();
    return true;
  }

  private newTaskResult(f: Extract<ServerFrame, { t: "task_new_result" }>) {
    if (!this.nt.sending || f.clientId !== this.nt.sending) return;
    this.nt.sending = "";
    if (f.ok && (f.taskId || f.routineId)) {
      const nt = this.nt;
      if (nt.again) {
        // ⇧⌘⏎ (D185): the sheet stays, empty, with the same place, who and when, saying what started.
        if (nt.beside && f.taskId) this.deskPut?.(nt.beside.with, f.taskId, nt.beside.to);
        nt.words = nt.condition = nt.err = "";
        nt.read = undefined;
        this.picks.delete("new");
        if (f.routine) nt.started = this.L.t("newtask.scheduled", f.routine.triggerWords, f.routine.name);
        else (nt.started = this.L.t("newtask.opened", f.card?.title ?? "")), (nt.startedTask = f.taskId ?? "");
        return this.changed();
      }
      this.nt = freshDraft();
      this.picks.delete("new");
      this.sheet = null;
      if (nt.beside && f.taskId) return void this.deskPut?.(nt.beside.with, f.taskId, nt.beside.to);
      // A start later or on a schedule lives on On hand (its routine card).
      return f.taskId ? this.go({ name: "task", id: f.taskId }) : this.go({ name: "onhand" });
    }
    const r = f.reason;
    this.nt.err =
      r === "empty" || r === "no_agent" || r === "not_repo" || r === "offline" || r === "past" || r === "no_condition" || r === "ducter_data"
        ? this.L.t(`newtask.err.${r}`)
        : f.message
          ? this.L.t("newtask.err.failed", f.message.replace(/[.\s]+$/, ""))
          : this.L.t("newtask.err.unknown");
    this.changed();
  }

  /** D282: the same agent with another model or effort, in place (its own session carries on). */
  retuneTask(taskId: string, harness: string, model: string, effort?: string) {
    this.send({ t: "task_switch", taskId, harness, model, ...(effort ? { effort } : {}) });
    this.changed();
  }

  /** 换到 X 接着做 / Continue on X. */
  switchTask(taskId: string, harness: string, model: string | undefined, name: string, device?: string) {
    (this.switching = name), (this.switchingFor = taskId), (this.switchErr = undefined);
    this.send({ t: "task_switch", taskId, harness, ...(model ? { model } : {}), ...(device ? { device } : {}) });
    this.changed();
  }

  /** 跟 Ducter 说一条规则… / Tell Ducter a rule…: the conversation, with the words started. */
  tellRule() {
    this.sheet = null;
    this.draft = this.L.t("loadout.rule.prefill");
    this.go({ name: "conv" });
    setTimeout(() => document.getElementById("composer")?.focus(), 50);
  }

  /** D309: whether this page shows the default partner (the one Settings › 伙伴's name and rules are). */
  showsDefault(): boolean {
    return (this.S.persona || this.partnerShown) === DEFAULT_PARTNER;
  }

  /** D309: the default partner's name (the one Settings › 伙伴 renames), whoever is shown. */
  defaultName(): string {
    return this.partners?.find((p) => p.id === DEFAULT_PARTNER)?.name ?? this.settings?.name ?? this.S.personaName;
  }

  /** D309: more than one partner, so the bar shows whose conversation this is and the others. */
  manyPartners(): boolean {
    return (this.partners?.length ?? 0) > 1;
  }

  /** D312: every other partner's own open questions, which On hand lists (the shown one's are in its conversation). */
  otherAsks(): PartnerAsk[] {
    if (!this.manyPartners()) return [];
    const shown = this.S.persona || this.partnerShown;
    return (this.S.onHand?.asks ?? []).filter((a) => a.persona !== shown && this.partners!.some((p) => p.id === a.persona));
  }

  /** D1194: a message went to the wrong work: this one has it, or Ducter itself. */
  straightMove(msgSeq: number, taskId?: string) {
    this.send({ t: "straight_move", msgSeq, ...(taskId ? { taskId } : {}) });
    haptic("light");
  }

  /** D497: whose a task is: its card's partner, else the default's. */
  taskPartner(t: { card?: { persona?: string } }): string {
    const p = t.card?.persona;
    return p && this.partners?.some((x) => x.id === p) ? p : DEFAULT_PARTNER;
  }

  /** D497: the board the bar's counts line speaks for: the shown partner's own tasks with more than one partner. */
  barBoard(): ReturnType<Store["board"]> {
    const b = this.S.board();
    if (!this.manyPartners()) return b;
    const shown = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    return { ...b, lanes: b.lanes.map((l) => l.filter((t) => this.taskPartner(t) === shown)) } as ReturnType<Store["board"]>;
  }

  /** D517: each partner's number as the switch began, until the new welcome. */
  railHeld?: Record<string, number>;
  /** D517: when this page last switched partner (the list's figures don't hop while it settles). */
  partnerSwitchedAt = 0;

  /** D517: the person's one count's items (onhand.tsx needsYouItems, set when On hand's module loads):
   *  every "needs you" number reads them, and On hand draws each under 等你. */
  needsItems?: () => { partner: string; key: string }[];

  /** D535: opens the next item of a needs-you count where it lives (onhand.tsx openDoor). */
  openDoor?: (partner?: string) => boolean;

  /** D517: the person's one count, or one partner's part of it. */
  needsCount(partner?: string): number {
    // D517: while a switch waits for its welcome (the store starts over), the list keeps its numbers.
    if (partner && this.railHeld && !this.S.welcomed) return this.railHeld[partner] ?? 0;
    if (this.S.welcomed) this.railHeld = undefined;
    const items = this.needsItems?.();
    if (!items) return partner ? (this.partners?.find((p) => p.id === partner)?.asks ?? 0) : this.S.board().lanes[LANE.needs]!.length + this.S.partnerDecisions().length;
    return partner ? items.filter((i) => i.partner === partner).length : items.length;
  }

  /** D497, D517: what waits on the person from one partner: its part of the one count. */
  partnerNeeds(p: PartnerInfo): number {
    return this.needsCount(p.id);
  }

  /** D309: the partner shown, as the partners frame says it (undefined with one partner). */
  shownPartner(): PartnerInfo | undefined {
    if (!this.manyPartners()) return undefined;
    return this.partners!.find((p) => p.id === (this.S.persona || this.partnerShown));
  }

  /** D546: the partner that owns an object (a task's card.persona, a Keep's, a group's, a routine's):
   *  absent or no longer a partner reads as the default. Undefined with one partner. */
  ownerOf(persona?: string): PartnerInfo | undefined {
    // D568: with one partner, that one (it may have been given its own figure).
    if (this.partners?.length === 1) return this.partners[0];
    if (!this.manyPartners()) return undefined;
    return this.partners!.find((p) => p.id === persona) ?? this.partners!.find((p) => p.id === DEFAULT_PARTNER);
  }

  /** D546: the owner's clay for an object's art (data-look on its root): undefined with one partner,
   *  so the art is as drawn; never the shown partner's unless it is the owner. */
  lookOf(persona?: string): PartnerLook | undefined {
    return this.ownerOf(persona)?.look;
  }

  /** #374, D791 (e): "none" when the partner's figure is a custom one painted in its own colours (no look tints it). */
  tintOf(p?: { figure?: PartnerFigureId }): PartnerTint | undefined {
    return this.customFig(p?.figure)?.tint;
  }

  /** D565: the owner's figure and clay for an object's art (an opened task's mark, a row's face, a
   *  wait's figure): undefined with one partner, so the art is the pebble as drawn. */
  wearOf(persona?: string): Wear | undefined {
    const p = this.ownerOf(persona);
    if (!p) return undefined;
    const tint = this.tintOf(p);
    return { figure: p.figure, look: p.look, ...(tint !== undefined ? { tint } : {}) };
  }

  /** D565: the page's own figure: the shown partner's figure and clay (D568: speakerFor's, with one partner too). */
  shownWear(): Wear | undefined {
    return this.partners?.length ? this.speakerFor().wear : undefined;
  }

  /**
   * D568: whom a figure, a clay and a name stand for, the one resolver (the Mac's speakerFor):
   * "brand" is the product (the brand pebble, as drawn, and the name Ducter: an update's or the
   * app's own mark, never a partner's); "" is the partner you are talking with (a page that says
   * 「我…」 speaks as it: its name, figure and clay, with one partner too); an id is that partner (its
   * row, an object it owns). A figure never wears one partner's clay beside another partner's name.
   */
  speakerFor(who: string = ""): Speaker {
    if (who === SPEAK_BRAND) return { name: "Ducter", wear: { look: "sand" }, brand: true };
    const id = who || this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    const p = this.partners?.find((x) => x.id === id) ?? (who ? this.partners?.find((x) => x.id === DEFAULT_PARTNER) : undefined);
    if (p) {
      const tint = this.tintOf(p);
      return { id: p.id, name: p.name, wear: { figure: p.figure, look: p.look, ...(tint !== undefined ? { tint } : {}) } };
    }
    return { id: DEFAULT_PARTNER, name: this.S.personaName || this.defaultName() || "Ducter", wear: {} };
  }

  /** D568: what a partner thinks with, as its own words say it: its own agent when it has one (D536), else the default's. */
  speakerBrain(sp: Speaker): Brain | undefined {
    const p = sp.id && sp.id !== DEFAULT_PARTNER ? this.partners?.find((x) => x.id === sp.id) : undefined;
    return p?.brain ?? undefined;
  }

  /** D565: a partner made here a moment ago, walking into its conversation (its id and when). */
  meet?: { id: string; at: number };

  /** D808: drawn partners' figures while they are drafts (their cards), by draft slug: drawn
   *  like the person's own figures, never offered among them. */
  draftFigures = new Map<string, CustomFigureInfo>();
  /** D808: a drawn partner's Add it tapped here: it walks into its conversation when it arrives. */
  drawnAdd?: { name: string; at: number };

  /** #374, D808: a figure folder the home lists, or a drawn partner's draft. */
  customFig(slug: string | undefined): CustomFigureInfo | undefined {
    return slug ? (this.customFigures.get(slug) ?? this.draftFigures.get(slug)) : undefined;
  }

  /** D808: a draft's figure, as its card shows it (its frames' stand rules with the others'). */
  noteDraftFigure(fig: CustomFigureInfo) {
    if (this.draftFigures.has(fig.slug)) return;
    this.draftFigures.set(fig.slug, fig);
    this.applyFigureRules();
  }

  /** D808: Add it on a drawn partner's card: the person's own Go, and the walk when it comes. */
  addDrawn(decisionId: string, name: string) {
    this.drawnAdd = { name, at: Date.now() };
    this.decide(decisionId, "go");
  }

  /** #374: each custom figure frame (a folder's, a draft's) stands where a built-in one does. */
  private applyFigureRules() {
    if (typeof document === "undefined") return;
    const rules = customFigureRules([...this.customFigures.values(), ...this.draftFigures.values()]);
    let st = document.querySelector<HTMLStyleElement>("style[data-custom-figures]");
    if (rules) {
      if (!st) {
        st = document.createElement("style");
        st.dataset.customFigures = "";
        document.head.append(st);
      }
      st.textContent = rules;
    } else if (st) {
      st.remove();
    }
  }

  /** D546: the owner's name for an object's words (「小玛交给它的事」); with one partner the one
   *  partner's own name, whatever it was given. */
  nameOf(persona?: string): string {
    return this.ownerOf(persona)?.name ?? (this.S.personaName || this.defaultName());
  }

  /** D513: #partners came before the home said who its partners are. */
  partnersAsked = false;

  /** #374: the home's figure folders by slug, and the stylesheet that stands each frame on its feet
   *  (from the partners frame, or the kept last screen before it). */
  private setCustomFigures(figs: readonly CustomFigureInfo[]) {
    this.customFigures = new Map(figs.map((fig) => [fig.slug, fig]));
    this.applyFigureRules();
  }

  private applyPartners(f: Extract<ServerFrame, { t: "partners" }>) {
    const before = new Set((this.partners ?? []).map((p) => p.id));
    // D513: a home always has at least its default partner. An empty snapshot (a socket answer
    // mid-restart, a page resuming) never blanks a sidebar that already had names: keep the last.
    if (!f.partners.length && this.partners?.length) return;
    // D975: an order this page sent and the home has not answered yet stays drawn
    // through any partners frame that comes first (a count changing, another device's frame).
    const pendingReorder = this.partnerAsk?.kind === "reorder" && f.clientId !== this.partnerAsk.cid ? this.partnerAsk.order : undefined;
    if (pendingReorder?.length) {
      const byId = new Map(f.partners.map((p) => [p.id, p]));
      this.partners = normalizePartnerOrder(pendingReorder, f.partners.map((p) => p.id))
        .map((id) => byId.get(id)!)
        .filter(Boolean);
    } else {
      this.partners = f.partners;
    }
    this.setCustomFigures(f.figures ?? []);
    // D808: the partner drawn and added from its card here walks into its own conversation (D565).
    const drawn = this.drawnAdd && Date.now() - this.drawnAdd.at < 60_000 ? f.partners.find((p) => p.name === this.drawnAdd!.name) : undefined;
    if (drawn) {
      this.drawnAdd = undefined;
      this.meet = { id: drawn.id, at: Date.now() };
      this.partnersOpen = false;
      this.sheet = null;
      this.route = { name: "conv" };
      this.partners = f.partners;
      this.switchPartner(drawn.id);
    }
    if (this.partnersAsked) (this.partnersAsked = false), (this.partnersOpen = this.manyPartners() && !wideNow());
    // D513: back to one partner (another removed): no list stands in for the conversation.
    if (!this.manyPartners()) this.partnersOpen = false;
    const ask = this.partnerAsk;
    if (ask && f.clientId === ask.cid) {
      // D975: a refused order is let go; the home's order (this frame's) stands.
      if (f.error && ask.kind === "reorder") this.partnerAsk = undefined;
      else if (f.error) ask.error = f.error;
      else {
        this.partnerAsk = undefined;
        if (ask.kind === "add" && ask.name) {
          this.partnerAddedAt = Date.now();
          // D565: the one just met walks into its own conversation, where it greets the person by the
          // name they gave it (its first screen); no toast over it.
          const made = f.partners.find((p) => !before.has(p.id) && p.name === ask.name);
          if (made) {
            this.meet = { id: made.id, at: Date.now() };
            this.partnersOpen = false;
            this.sheet = null;
            this.route = { name: "conv" };
            this.switchPartner(made.id);
          } else this.toast(this.L.t("partners.added", ask.name));
        }
      }
    }
    // The partner this page asked for is gone (or never was): the home showed the default's.
    // D486: one removed while it was shown: this page starts over on the default's conversation.
    if (this.partnerShown !== f.shown && !f.partners.some((p) => p.id === this.partnerShown)) {
      const wasShowing = this.S.persona === this.partnerShown;
      if (wasShowing && f.partners.some((p) => p.id === DEFAULT_PARTNER)) return void this.switchPartner(DEFAULT_PARTNER);
      savePartner((this.partnerShown = f.shown));
    }
    const shownId = this.S.persona || this.partnerShown || f.shown;
    const shown = f.partners.find((p) => p.id === shownId);
    if (shown && shown.name !== this.S.personaName) this.S.personaName = shown.name;
    this.peekOthers();
    // D770 (#361): a partner's task default is said once the home's partners frame has it.
    this.flushSaidAfter();
    this.changed();
  }

  /** D513: on a phone with more than one partner, the list of partners stands in for the
   *  conversation (the level above it, as a messaging app's chats); wide, it is a column beside. */
  partnersOpen = false;
  /** D1183: the phone's Back went up to the list (then it is the top), not the person's tap or swipe. */
  partnersByBack = false;

  /** D545: the list beside the conversation: as the width has it, thin, or hidden (this device's). */
  railMode: RailMode = savedRail();
  /** D545: when it last changed, for its slide (app.css .rail-in). */
  railAt = 0;
  setRail(mode: RailMode) {
    if (mode === this.railMode) return;
    this.railMode = mode;
    this.railAt = Date.now();
    try {
      if (mode) localStorage.setItem(RAIL_KEY, mode);
      else localStorage.removeItem(RAIL_KEY);
    } catch {}
    this.changed();
  }
  /** D545: the header's toggle: as wide as the width has it, then thin, then hidden, then back. */
  nextRail(): RailMode {
    return this.railMode === "" ? "thin" : this.railMode === "thin" ? "hidden" : "";
  }

  /** D513: up to the list of partners (a phone's ‹, its edge swipe, #partners). */
  showPartners(byBack = false) {
    if (!this.manyPartners() || this.partnersOpen) return;
    this.partnersByBack = byBack;
    const go = () => {
      this.partnersOpen = true;
      this.sheet = null;
      this.route = { name: "conv" };
      this.changed();
    };
    if (!wideNow()) return navMove("back", go);
    go();
  }

  /** D1183: the list is over the conversation (it stands on the conversation's place, never on another). */
  partnersUp(): boolean {
    return this.partnersOpen && this.route.name === "conv" && this.manyPartners();
  }
  /** D1183: back to the conversation the list was opened from, with nothing chosen. */
  hidePartners() {
    if (this.partnersUp()) this.openPartner(this.S.persona || this.partnerShown);
  }

  /** D513: a partner's row in the list: its conversation (the same one: just back into it). */
  openPartner(id: string) {
    const go = () => {
      const was = this.partnersOpen;
      this.partnersOpen = false;
      if (id !== (this.S.persona || this.partnerShown)) this.switchPartner(id);
      else if (was || this.route.name !== "conv" || this.sheet) (this.route = { name: "conv" }), (this.sheet = null), this.changed();
    };
    if (this.partnersOpen && !wideNow()) return navMove("deeper", go);
    go();
  }

  /** D541: each partner's conversation this page has shown (or peeked), held aside with its draft,
   *  its staged attachments, its unsent messages and its reply, by partner. */
  private convs = new Map<string, { S: Store; kept: Map<number, LogEvent>; pending: AppState["pending"]; draft: string; picks?: Pic[]; refs?: import("@ducter/protocol").Ref[]; replying?: Replying; quotes?: QuoteDraft[]; readSent?: number }>();
  /** D541: the partner a switch's hello went for, until its welcome: frames of the conversation it
   *  left that were already on their way are dropped. */
  private switchTo?: string;
  /** D541: the switch went out on a live socket that stayed up (cleared if the socket drops). */
  private switchSameSock = false;
  /** D541: the partners whose newest stretch this socket asked for. */
  private peeked = new Set<string>();

  /** D309, D541: shows another partner's conversation at once: the one held (or peeked) is drawn in
   *  this frame, and the hello carries its cursor, so the home sends only what is newer. */
  switchPartner(id: string) {
    if (id === (this.S.persona || this.partnerShown) || !this.partners?.some((p) => p.id === id)) return;
    this.sendAllHeld(); // D1276: an answer that waits belongs to the partner being left
    this.partnersOpen = false;
    // D722: a lens is about one partner's subject: a switch leaves it.
    this.lens = undefined;
    // D517: a partner never shown and not peeked waits for its welcome: the rows keep their numbers.
    if (this.S.welcomed) this.railHeld = Object.fromEntries(this.partners.map((p) => [p.id, this.needsCount(p.id)]));
    this.partnerSwitchedAt = Date.now();
    const from = this.S.persona || this.partnerShown;
    // D543: the partner left keeps its last screen under its own name (a cold start, or a switch
    // back after this page is gone, shows it with the link down).
    if (this.S.persona) this.keepGlance(true);
    const sameSock = this.S.welcomed && this.status !== "offline";
    savePartner((this.partnerShown = id));
    const fromPicks = this.picks.get("");
    const fromRefs = this.refsFor.get("");
    this.convs.set(from, { S: this.S, kept: this.kept, pending: this.pending, draft: this.draft, ...(fromPicks?.length ? { picks: fromPicks } : {}), ...(fromRefs?.length ? { refs: fromRefs } : {}), replying: this.replying, quotes: this.quotes, readSent: this.readSent });
    const next = this.convs.get(id);
    this.convs.delete(id);
    const S = next?.S ?? new Store();
    // The person's own (On hand and its tasks, waits) stays as it is, live: never a partner's.
    S.onHand = this.S.onHand;
    S.awayNow = this.S.awayNow;
    S.tasks = this.S.tasks;
    S.waiters = this.S.waiters;
    S.missed = this.S.missed;
    S.arrived = this.S.arrived;
    S.persona = id;
    S.personaName = this.partners.find((p) => p.id === id)!.name;
    this.S = S;
    this.kept = next?.kept ?? new Map();
    // D543: a partner this page holds nothing of reads from its kept last screen at once.
    const g = !next && this.glanceDevice ? loadGlance(this.glanceDevice, undefined, id) : undefined;
    if (g?.events.length && (!g.persona || g.persona === id)) {
      S.apply({ t: "events", events: g.events });
      S.heldTo = Math.max(S.heldTo, g.to ?? 0);
      for (const ev of g.events) this.kept.set(ev.seq, ev);
    }
    this.pending = next?.pending ?? [];
    // #407: how far a read was sent is this conversation's own. Seqs are global across the Log, so
    // the last partner's (often higher) number kept here would hold back every read of this one,
    // and its dot in the list would never clear (the Mac keeps it per partner the same way).
    this.readSent = next?.readSent ?? 0;
    if (next?.picks?.length) this.picks.set("", next.picks);
    else this.picks.delete("");
    if (next?.refs?.length) this.refsFor.set("", next.refs);
    else this.refsFor.delete("");
    // D543: its draft is its own, kept on this device (the setter would write this one's as "").
    this.draftNow = next?.draft ?? readDraft(id);
    // #378: and its quotes and reply too, held by this page or kept on this device.
    const kept = next ? undefined : readCompose(id);
    this.replying = next ? next.replying : (kept!.replying as Replying | undefined);
    this.quotes = next ? (next.quotes ?? []) : kept!.quotes;
    this.quoteNote = undefined;
    // D543: what waited for this partner in the outbox shows again with its pending mark.
    this.restoreOutbox();
    switchPlace(from, id);
    this.route = { name: "conv" };
    this.sheet = null;
    this.switchTo = id;
    this.switchSameSock = sameSock;
    this.conn?.rehello();
    this.changed();
  }

  /** D541: once a socket is up, the newest stretch of each other partner this page holds nothing of. */
  private peekOthers() {
    if (!this.manyPartners() || !this.S.welcomed || this.switchTo) return;
    const shown = this.S.persona || this.partnerShown;
    for (const p of this.partners!) {
      if (p.id === shown || this.convs.has(p.id) || this.peeked.has(p.id)) continue;
      this.peeked.add(p.id);
      this.send({ t: "partner_peek", persona: p.id, limit: PEEK_SIZE });
    }
  }

  /** D541: a peek's conversation, held for a switch (unless it is shown or held already). */
  private tookPeek(f: Extract<ServerFrame, { t: "partner_peek" }>) {
    if (f.persona === (this.S.persona || this.partnerShown) || this.convs.has(f.persona)) return;
    const S = new Store();
    S.apply({ t: "welcome", persona: f.persona, personaName: this.partners?.find((p) => p.id === f.persona)?.name ?? "", headSeq: f.headSeq } as ServerFrame);
    S.apply({ t: "events", events: f.events });
    if (!f.more) S.older.done = true;
    this.convs.set(f.persona, { S, kept: new Map(f.events.map((e) => [e.seq, e])), pending: [], draft: "" });
  }

  /** D309: 再加一个伙伴 / Add a partner; D486: with what it looks after. */
  addPartner(name: string, look: PartnerLook, about = "", figure?: PartnerFigureId, talks?: "other") {
    const cid = `pa-${Date.now().toString(36)}`;
    this.partnerAsk = { cid, kind: "add", name: name.trim() };
    this.send({ t: "partner_add", name, look, ...(figure ? { figure } : {}), ...(about.trim() ? { about: about.trim() } : {}), ...(talks ? { talks } : {}), clientId: cid });
    this.changed();
  }

  /** D486: removes another partner (its conversation stays; its tasks become the default's). */
  removePartner(id: string) {
    if (id === DEFAULT_PARTNER) return;
    const cid = `pr-${Date.now().toString(36)}`;
    this.partnerAsk = { cid, kind: "set" };
    this.send({ t: "partner_remove", id, clientId: cid });
    this.changed();
  }

  /** D309: a partner's new name or look (the default's name is setSettings'). */
  setPartner(id: string, patch: { name?: string; look?: PartnerLook; /** D565 / #374 */ figure?: PartnerFigureId; about?: string; /** D536: null: the same as the default partner's. */ brain?: Brain | null; /** D770: null: the same as New tasks start. */ taskAgent?: HarnessId | null; /** D1085: null: New tasks start's effort. */ taskEffort?: string | null; /** D967: 谁在跟它说话 */ talks?: "me" | "other"; /** D958 */ looksOut?: string[] }) {
    if (id === DEFAULT_PARTNER && patch.name) {
      this.setSettings({ name: patch.name });
      const { name: _n, ...rest } = patch;
      if (!Object.keys(rest).length) return;
      patch = rest;
    }
    const cid = `ps-${Date.now().toString(36)}`;
    this.partnerAsk = { cid, kind: "set" };
    const { brain, taskAgent, taskEffort, talks, ...words } = patch;
    if (this.partners)
      this.partners = this.partners.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...words };
        if (talks === "me") delete next.talks;
        else if (talks) next.talks = talks;
        if (brain === null) delete next.brain;
        else if (brain) next.brain = brain;
        if (taskAgent === null) delete next.taskAgent;
        else if (taskAgent) next.taskAgent = taskAgent;
        if (taskEffort === null) delete next.taskEffort;
        else if (taskEffort) next.taskEffort = taskEffort;
        return next;
      });
    this.send({ t: "partner_set", id, ...patch, clientId: cid });
    this.changed();
  }

  /** D975: the person's order of partners, drawn at once and kept on the home
   *  (partners.json), so every device and ⌥⌘1–⌥⌘8 follow it. */
  reorderPartners(ids: readonly string[]) {
    if (!this.partners || this.partners.length < 2) return;
    const currentIds = this.partners.map((p) => p.id);
    const nextIds = normalizePartnerOrder(ids, currentIds);
    if (nextIds.every((id, i) => id === currentIds[i])) return;
    const byId = new Map(this.partners.map((p) => [p.id, p]));
    this.partners = nextIds.map((id) => byId.get(id)!).filter(Boolean);
    const cid = `po-${Date.now().toString(36)}`;
    this.partnerAsk = { cid, kind: "reorder", order: nextIds };
    this.send({ t: "partner_reorder", ids: nextIds, clientId: cid });
    this.changed();
  }

  /** Changes partner settings: shown at once, then confirmed by the server's frame. */
  setSettings(patch: SettingsPatch) {
    if (this.settings) {
      // Issue #340: languages go as a list and come back as the person's (chosen, else inferred again).
      // D969: the key is never kept here; only the switch shows at once.
      const { languages, taskAccounts, decide, ...rest } = patch;
      const mergedTa = taskAccounts
        ? Object.entries(taskAccounts).reduce(
            // D1218: the home's own merge, shown at once; its frame has the last word.
            (acc, [k, v]) => (v ? { ...acc, [k]: patchTaskAccount((acc as TaskAccounts)[k], v, this.devices?.filter((d) => d.kind !== "phone").map(tasksDevice)) } : acc),
            { ...(this.settings.taskAccounts ?? {}) },
          )
        : this.settings.taskAccounts;
      this.settings = {
        ...this.settings,
        ...rest,
        ...(mergedTa ? { taskAccounts: mergedTa } : {}),
        ...(languages?.length ? { languages: { tags: languages, by: "chosen" as const } } : {}),
        ...(decide && this.settings.decide ? { decide: decideAfter(this.settings.decide, decide) } : {}),
      };
    }
    if (patch.name && this.showsDefault()) this.S.personaName = patch.name;
    this.send({ t: "settings_set", patch });
    this.changed();
  }

  /** Connections (D96): ask once; the server keeps this socket up to date. */
  askConnections() {
    if (this.S.welcomed) this.send({ t: "connections" });
  }
  /** D847: the three source tiles (contacts, notes, folders); the server keeps this socket up to date. */
  askLibrary() {
    if (this.S.welcomed) this.send({ t: "library" });
  }
  refreshLibrary(what: "contacts" | "notes") {
    this.send({ t: "library_refresh", what });
  }
  setLibraryRoot(kind: "notes" | "folders", op: "add" | "remove", path: string) {
    this.send({ t: "library_root", kind, op, path });
  }
  addConnection(url: string, token: string) {
    this.connecting = true;
    this.connRefusal = undefined;
    this.send({ t: "connection_add", url, ...(token ? { token } : {}) });
    this.changed();
  }
  /**
   * D199: 打电话 on the home's sheet goes where calls are kept: Settings › Accounts, at the phone
   * card. Adding starts the same Tuwa sign-in as the offer there (never a second flow).
   */
  openCalls(add: boolean) {
    this.openSettings("accounts");
    this.askConnections();
    if (add && !this.connecting && this.signIn?.state !== "waiting") this.addConnection(TUWA_MCP, "");
    setTimeout(() => globalThis.document?.getElementById("acct-phone")?.scrollIntoView({ block: "start", behavior: "smooth" }), 160);
  }
  /** D193: the device sign-in and the phone card. */
  cancelSignIn() {
    this.signIn = undefined;
    this.connecting = false;
    this.send({ t: "connection_signin_cancel" });
    this.changed();
  }
  reauth(id: string) {
    this.send({ t: "connection_reauth", id });
  }
  phoneVoice(action: "record" | "on" | "off" | "delete" | "refresh") {
    this.voiceAnswer = undefined;
    this.send({ t: "phone_voice", action });
    this.changed();
  }
  phoneCap(usd: number) {
    this.send({ t: "phone_cap", usd });
  }
  /** D218: a step on the own-number card (the key goes to the home only). */
  ownPhoneAct(a: import("@ducter/protocol").OwnPhoneAction) {
    this.ownAnswer = undefined;
    this.send({ t: "own_phone", ...a } as ClientFrame);
    this.changed();
  }
  callCancel(callId: string) {
    this.send({ t: "call_cancel", callId });
  }
  /** D208: 现在就打 / Call now on a Go card that waits for the callee's hours: the Go, now. */
  callNow(decisionId: string, callId: string) {
    // D543: a call placed late is not what was asked for: with the link down it asks again.
    if (!this.linkUp()) return this.askAgainLater();
    const d = this.S.decisions.get(decisionId);
    if (d) d.pending = "go";
    if (navigator.vibrate) navigator.vibrate(8);
    haptic("success");
    this.markRead();
    this.send({ t: "call_now", callId });
    this.changed();
  }
  useOoConnection() {
    this.connecting = true;
    this.connRefusal = undefined;
    this.send({ t: "connection_oo" });
    this.changed();
  }
  /** D148: the device card's actions. */
  renameDevice(device: string, name: string) {
    this.send({ t: "rename_device", device, name });
  }
  disconnectDevice(device: string) {
    this.send({ t: "disconnect_device", device });
  }
  /** D344: 看看都改了什么 / See what changed was opened for v: the partner's line for it stays unsaid today. */
  notesSeen(version: string) {
    this.send({ t: "notes_seen", version, ...(zone() ? { tz: zone() } : {}) });
  }
  updateDevice(device: string) {
    this.deviceAnswer = undefined;
    this.send({ t: "device_update", device });
    this.changed();
  }
  /** D224: 全部更新 / Update all: the home makes the plan and runs it; its list comes back in devices frames. */
  startUpdateAll() {
    this.updateAllAnswer = undefined;
    this.send({ t: "update_all" });
    haptic("light");
    this.changed();
  }
  /** 停止剩下的 / Stop the rest: what hasn't started stays as it is. */
  stopUpdateAll() {
    this.send({ t: "update_all", stop: true });
  }
  /** 完成 / Done: put a finished plan away. */
  dismissUpdateAll() {
    if (this.updateAll) this.updateAll = { ...this.updateAll, plan: undefined };
    this.send({ t: "update_all", dismiss: true });
    this.changed();
  }
  /**
   * The apps' own last step (D224): once a plan this page saw running is over, the Android app
   * checks for its own update, and a page the home now serves newer reloads itself, back on
   * Settings › 你的设备 where the list was. Once per plan; the plan's id survives the reload.
   */
  afterUpdateAll(v: UpdateAllView | undefined) {
    const p = v?.plan;
    if (!p || typeof sessionStorage === "undefined") return;
    const key = "ducter.updateAll";
    let seen = "";
    try {
      seen = sessionStorage.getItem(key) ?? "";
      if (!p.finishedAt) {
        if (seen !== `${p.id}:running`) sessionStorage.setItem(key, `${p.id}:running`);
        return;
      }
      if (seen !== `${p.id}:running`) return; // finished before this page saw it run, or handled
      sessionStorage.setItem(key, `${p.id}:over`);
    } catch {
      return;
    }
    if (p.items.some((i) => i.state === "done")) haptic("success");
    if (nativeInfo()?.platform === "android") void nativeCall({ t: "update.check" });
    if (this.staleFor && typeof location !== "undefined") {
      try {
        if (sessionStorage.getItem("ducter.reloadedFor") === this.staleFor) return;
        sessionStorage.setItem("ducter.reloadedFor", this.staleFor);
        sessionStorage.setItem("ducter.reopen", "devices");
      } catch {
        return;
      }
      setTimeout(() => location.reload(), 1200); // the last tick is seen first
    }
  }
  /** 现在检查 / Check now: the home reads the latest release again; fresh devices frames follow. */
  checkingUpdates = false;
  checkUpdates(device: string) {
    this.checkingUpdates = true;
    this.send({ t: "device_update", device, check: true });
    this.changed();
  }
  /** D205: 接上 / Connect: the home's nmem connects the persona (the frame shows each step). */
  /** D494: 停下 / Stop and 接着收 / Take work again on a helper's row: the tap is the Go. */
  stopHelper(id: string, on: boolean) {
    this.helpers = this.helpers.map((h) => (h.id === id ? { ...h, state: on ? "on" : "stopped" } : h));
    this.send(on ? { t: "helper_resume", id } : { t: "helper_stop", id });
    this.changed();
  }
  connectBridge() {
    if (this.bridge) this.bridge = { ...this.bridge, state: "connecting" };
    this.send({ t: "bridge_connect" });
    this.changed();
  }
  /** D324: 改由这台收 / 只留这台 asks in place first (bridgeHere), then this home alone receives. */
  bridgeHere = false;
  onlyHereBridge() {
    if (!this.bridgeHere) {
      this.bridgeHere = true;
      return this.changed();
    }
    this.bridgeHere = false;
    if (this.bridge) this.bridge = { ...this.bridge, state: "connecting" };
    this.send({ t: "bridge_only_here" });
    this.changed();
  }
  /** D225: 装上 / 更新: the home puts in (or updates) its own Nowledge Mem command line. */
  installBridgeMem() {
    // D229: a quiet upkeep under a working row is an update too (a move keeps its own words).
    const b = this.bridge;
    if (b) this.bridge = { ...b, state: b.state === "install_mem" ? "installing" : "updating", detail: undefined, kept: undefined, done: undefined, ...(b.upkeep ? { upkeep: { kind: b.upkeep.kind } } : {}) };
    this.send({ t: "bridge_mem_install" });
    this.changed();
  }
  /** D225: 登录: a one-time connect link, handed to the home's nmem (never kept here). */
  signInBridgeMem(link: string) {
    if (this.bridge) this.bridge = { ...this.bridge, state: "signing_in" };
    this.send({ t: "bridge_mem_sign_in", link });
    this.changed();
  }
  /** D205: 断开 / Disconnect: the first tap asks, the second runs it. */
  disconnectBridge() {
    if (!this.bridgeConfirm) {
      this.bridgeConfirm = true;
      return this.changed();
    }
    this.bridgeConfirm = false;
    if (this.bridge) this.bridge = { ...this.bridge, state: "disconnecting" };
    this.send({ t: "bridge_disconnect" });
    this.changed();
  }
  /** D705 (issue 284): the person picked which "Only me" place the home uses for the connect.
   *  The tap is answered at once: the setup's next step shows the shared spinner until the home's
   *  frame arrives (then the picked place is done); an older home that never answers leaves none. */
  pickBridgeSpace(spaceId: string) {
    this.memChecking = true;
    this.send({ t: "bridge_pick_space", spaceId });
    this.changed();
    setTimeout(() => {
      if (this.memChecking) (this.memChecking = false), this.changed();
    }, MEM_LOOK_WAIT_MS);
  }
  /** D347: 加一台做事的电脑 / Add a computer for tasks: the sheet in 你的设备 (its entry, or the partner's card). */
  openLend() {
    this.openSettings("devices");
    this.lend = {};
    this.changed();
  }
  /** D347: the kind chosen (or 换一个新码 / New code): a fresh code and its line. */
  /** D358: 加一台设备 / Add a device: the sheet in 你的设备 at its first step, what it is for. */
  openAdd() {
    this.openSettings("devices");
    this.lend = { add: true };
    this.changed();
  }
  /** D358: to talk with the partner from a phone, a tablet or another window: a one-time code. */
  addPair() {
    this.lend = { pair: "asking", fromAdd: true, pairFrom: this.reach?.clients.length ?? 0 };
    this.send({ t: "pair_code" });
    this.changed();
  }
  /** D358: back one step in the sheet: from the line to the question, from the question or the code to 加一台设备. */
  lendBack() {
    const l = this.lend;
    if (!l) return;
    this.lend = l.kind ? { fromAdd: l.fromAdd } : l.fromAdd ? { add: true } : undefined;
    this.changed();
  }
  lendAsk(kind: LendKind) {
    this.lend = { kind, awaiting: true, askedAt: Date.now(), ...(this.lend?.fromAdd ? { fromAdd: true } : {}) };
    this.send({ t: "lend_code" });
    this.changed();
    // No answer is said once the wait is over (the sheet reads the clock), never an endless wait.
    setTimeout(() => this.lend?.awaiting && this.changed(), LEND_WAIT_MS + 50);
  }
  closeLend() {
    this.lend = undefined;
    this.changed();
  }
  /** D228: 让 Ducter 帮我设好 / Set it up for me: one task on the home sets up the person's own Cloudflare tunnel. */
  beginAnywhere() {
    this.anywhereAnswer = undefined;
    this.send({ t: "anywhere_setup", op: "begin" });
    this.changed();
  }
  /** D228: 从外面连 on again (the tunnel made before), or the setup when there is none yet. */
  anywhereOn(on: boolean) {
    this.anywhereAnswer = undefined;
    this.send({ t: "ability", device: "local", ability: "remote", on });
    this.changed();
  }
  anywhereCancel() {
    this.send({ t: "anywhere_setup", op: "cancel" });
  }
  /** Opens a task (the setup task from the device card). */
  openTaskPage(taskId: string) {
    this.sheet = null;
    this.go({ name: "task", id: taskId });
  }
  /** D169, D375: Mem's own command (else one task on that device) puts Nowledge Mem into that agent. */
  installMem(device: string, harness: string) {
    // D552: one tap is one ask: the button reads busy from here until the home's line does.
    if (this.memSending(device, harness)) return;
    this.memAnswer = undefined;
    this.memSent.set(`${device}:${harness}`, Date.now());
    setTimeout(() => this.changed(), MEM_SENDING_MS + 50);
    this.send({ t: "mem_plugin_install", device, harness });
    this.changed();
  }
  /** D552: the Mem installs and updates this window asked for, and when (until the home answers). */
  memSent = new Map<string, number>();
  memSending(device: string, harness: string): boolean {
    const at = this.memSent.get(`${device}:${harness}`);
    return at !== undefined && Date.now() - at < MEM_SENDING_MS;
  }
  /** D470: the request lines the partner's next words already say (hidden), and the message each one stands over (origin). */
  peerSpoken = new Set<number>();
  peerOrigin = new Map<number, NonNullable<Entry["peer"]>>();
  /** D363: put agents on a device, sign one in there, a pasted code, cancel, or look again. */
  agentSetup(device: string, action: "install" | "login" | "code" | "cancel" | "look" | "logout", o: { harnesses?: string[]; harness?: string; code?: string; slot?: number | "new" } = {}) {
    if (action !== "look") this.setupAnswer = undefined;
    this.send({ t: "agent_setup", device, action, ...o });
    if (action !== "look") this.changed();
  }
  /** D366: Nowledge Mem on a computer for tasks: put its command line there, or sign it in with a one-time link. */
  memSetup(device: string, action: "install" | "connect" | "look", link?: string) {
    this.memSetupAnswer = undefined;
    this.send({ t: "mem_setup", device, action, ...(link ? { link } : {}) });
    this.changed();
  }
  /** D375: 再看一次 / Check again: read Mem's own doctor on the home now (the settings frame follows). */
  checkMemHealth() {
    this.send({ t: "mem_health" });
  }
  /** D664: a look again at Nowledge Mem's setup is under way (the next step shows the spinner). */
  memChecking = false;
  private memLookedAt = 0;
  /**
   * D664: look at Nowledge Mem's setup again on the home (read-only): when its pane opens, when the
   * person comes back to it, and on 再看一次. The home answers with a fresh settings frame, which ends
   * the spinner. At most once in MEM_LOOK_MS unless asked by a tap; never a loop.
   */
  lookAtMemSetup(tap = false) {
    const now = Date.now();
    // A look stamped in the future (the clock moved back) is stale, never a hold until it catches up.
    if (!tap && now >= this.memLookedAt && now - this.memLookedAt < MEM_LOOK_MS) return;
    this.memLookedAt = now;
    this.memChecking = true;
    this.send({ t: "mem_health", setup: true });
    this.changed();
    // A home that never answers (an older one) leaves no spinner behind.
    setTimeout(() => {
      if (this.memChecking && Date.now() - this.memLookedAt >= MEM_LOOK_WAIT_MS) (this.memChecking = false), this.changed();
    }, MEM_LOOK_WAIT_MS);
  }
  /** D377: 读它们留下的记录 / 别再看了 for the person's own agents' records on a computer for tasks. */
  recordsAllow(device: string, on: boolean) {
    this.recordsAnswer = undefined;
    this.send({ t: "records_allow", device, on });
    this.changed();
  }
  /** D156: update one AI agent on a device with its own updater. */
  updateAgent(device: string, harness: string) {
    this.agentAnswer = undefined;
    this.send({ t: "agent_update", device, harness });
    this.changed();
  }

  /** D166: a tile's 自己留意 / 不让 Ducter 看这个. */
  setApp(id: string, service: string, account: string | undefined, patch: { watch?: boolean; excluded?: boolean }) {
    const c = this.connections?.find((x) => x.id === id);
    const a = c?.look?.apps.find((x) => x.service === service && (x.account ?? "") === (account ?? ""));
    if (a) Object.assign(a, patch);
    this.send({ t: "app_watch", id, service, ...(account ? { account } : {}), ...patch });
    this.changed();
  }
  /** D222: 看哪些日历 / Calendars it reads: one calendar in a calendar account, on or off. */
  pickCalendar(id: string, service: string, account: string | undefined, calendarId: string, seen: boolean) {
    const c = this.connections?.find((x) => x.id === id);
    const a = c?.look?.apps.find((x) => x.service === service && (x.account ?? "") === (account ?? ""));
    const row = a?.calendars?.find((r) => r.id === calendarId);
    if (row) row.seen = seen;
    this.send({ t: "cal_pick", id, service, ...(account ? { account } : {}), calendarId, seen });
    this.changed();
  }
  /** Words put in the conversation's composer (a starter, 试试 / Try it): never sent. */
  fillComposer(text: string) {
    this.sheet = null;
    this.draft = text;
    this.go({ name: "conv" });
    setTimeout(() => document.getElementById("composer")?.focus(), 50);
  }
  askReads(id: string) {
    this.send({ t: "connection_reads", id });
  }
  /** D226: 今天看了什么 / What it looked at today. */
  askDay() {
    this.send({ t: "proactive_day" });
  }
  /** D165: 有用 / 这类不用告诉我 under a find, and a note's ask. */
  reactFind(findId: string, reaction: "useful" | "mute") {
    this.S.findStates.set(findId, { findId, kind: this.S.findStates.get(findId)?.kind ?? "deadline", state: reaction === "mute" ? "muted" : "useful" });
    this.send({ t: "find_react", findId, reaction });
    this.changed();
  }
  /** D464: 怎么知道的 opened under a find, or 还有几条 brought these into view (the home logs each once). */
  openFinds(findIds: string[], what: import("@ducter/protocol").FindOpenWhat) {
    if (findIds.length) this.send({ t: "find_open", findIds, what });
  }
  /** D403: 撤回 / Undo on a drafted reply inside its window. */
  undoFind(findId: string) {
    haptic("light");
    this.send({ t: "find_undo", findId });
  }
  answerNote(noteId: string, ask: import("@ducter/protocol").ProactiveYesNo, yes: boolean) {
    this.send({ t: "proactive_answer", noteId, ask, yes });
  }
  removeConnection(id: string) {
    if (this.connections) this.connections = this.connections.filter((c) => c.id !== id);
    this.send({ t: "connection_remove", id });
    this.changed();
  }
  /**
   * For the devices stage (Isles, being rebuilt on the isles branch): the mailboxes that stand on
   * the island of the computer Ducter runs on. Connections always live there (D96).
   */
  homeMailboxes(): { id: string; name: string; source: ConnectionView["source"]; trouble: boolean }[] {
    return (this.connections ?? []).map((c) => ({ id: c.id, name: c.name, source: c.source, trouble: c.state === "unreachable" || c.state === "unauthorized" }));
  }

  /** Titles of the noted lines being forgotten, for the toast that answers. */
  private forgetting = new Map<number, string>();
  /** D304: 想起了 lines forgotten from this client, before the home's frame says so. */
  forgottenHere = new Set<number>();
  /** D304: the 想起了 line under this message, unless it was forgotten. */
  recalledUnder(seq: number) {
    const r = this.S.recalled.get(seq);
    if (!r || this.forgottenHere.has(r.seq) || this.mem?.forgotten?.includes(r.seq)) return undefined;
    return r;
  }
  /** D689: the whole-list line under an answer about what it remembers, if any. */
  memoryListedUnder(seq: number) {
    return this.S.listed.get(seq);
  }
  /** D304: opens what it remembered (the line under a reply). */
  openRecall(seq: number) {
    this.sheet = { kind: "recall", seq };
    this.changed();
  }
  /** D304: 这周记下的 / What it learned this week, from the week's morning note. */
  openLearned() {
    this.sheet = { kind: "learned" };
    this.send({ t: "settings" });
    this.changed();
  }
  /** D304: the person says a noted line is right. */
  confirmNoted(seq: number) {
    if (this.mem) this.mem = { ...this.mem, noted: this.mem.noted.map((n) => (n.seq === seq ? { ...n, confirmed: true } : n)) };
    this.send({ t: "memory_confirm", seq });
    this.changed();
  }
  /** D304: the person corrects a noted line's words (written back to Mem by the home). */
  correctNoted(seq: number, title: string) {
    const words = title.replace(/\s+/g, " ").trim();
    if (!words) return;
    if (this.mem) this.mem = { ...this.mem, noted: this.mem.noted.map((n) => (n.seq === seq ? { ...n, title: words, corrected: true, confirmed: true } : n)) };
    this.send({ t: "memory_correct", seq, title: words });
    this.changed();
  }
  /**
   * D321: Settings › 记忆's own rows, by Mem's id. D652: nothing changes on the page at the tap;
   * the row waits, and mem_done settles it (the partner's word on success, the row as it was with why
   * on a refusal). The page never says 好 for a change Mem didn't take.
   */
  memForget(id: string, title: string) {
    this.memFailed = undefined;
    this.memBusy = { id, op: "forget", title };
    this.send({ t: "mem_forget", id });
    this.changed();
  }
  memFix(id: string, title: string, kind?: MemItem["kind"], seq?: number) {
    const words = title.replace(/\s+/g, " ").trim();
    if (!words) return;
    this.memFailed = undefined;
    this.memBusy = { id, op: "fix", title: words };
    this.send({ t: "mem_fix", id, title: words, ...(kind ? { kind } : {}), ...(seq ? { seq } : {}) });
    this.changed();
  }
  /**
   * D465: settle one of Nowledge Mem's asks (or turn an on rule off): it leaves the page at once (a
   * rule turned on joins the rules on); the home's frame settles it, mem_answered says if Mem refused.
   */
  memSettle(id: string, answer: MemCheckAnswer) {
    const c = this.mem?.check;
    if (this.mem && c) {
      const ask = c.asks.find((x) => x.id === id);
      const rules = answer === "not" ? c.rules.filter((r) => r.id !== id) : answer === "use" && ask?.title ? [{ id, title: ask.title, ...(ask.body ? { body: ask.body } : {}) }, ...c.rules] : c.rules;
      this.mem = { ...this.mem, check: { ...c, asks: c.asks.filter((x) => x.id !== id), rules } };
    }
    if (this.memSettleFailed === id) this.memSettleFailed = undefined;
    this.send({ t: "mem_answer", id, answer });
    this.changed();
  }
  /** D321: search Mem from Settings › 记忆; "" clears it. The answer comes as mem_found. */
  memFind(q: string) {
    const words = q.replace(/\s+/g, " ").trim();
    this.memQuery = words;
    if (!words) this.memFound = undefined;
    else this.send({ t: "mem_find", q: words });
    this.changed();
  }
  /** D329: the Noted line's state: taken back (undone), waiting for Mem, and whether Undo is still offered. */
  undoFailed: number | undefined;
  private memAsked = false;
  notedState(seq: number): { undone: boolean; waiting: boolean; fresh: boolean; failed: boolean } {
    const m = this.mem;
    // The lines' state is the settings frame's: asked once, the first time a Noted line shows.
    if (!m && !this.memAsked && this.S.welcomed) {
      this.memAsked = true;
      queueMicrotask(() => this.send({ t: "settings" }));
    }
    return { undone: !!m?.undone?.includes(seq), waiting: !!m?.waiting?.includes(seq), fresh: this.S.lastUserSeq < seq, failed: this.undoFailed === seq };
  }
  /** D329: 撤销 / Undo on a fresh Noted line: no question asked (it is the undo). */
  undoNoted(seq: number) {
    this.undoFailed = undefined;
    this.send({ t: "memory_undo", seq });
    this.changed();
  }
  /** D329: the home opens the Nowledge Mem app (mem_closed with canOpen). */
  openBridgeMem() {
    this.send({ t: "bridge_mem_open" });
  }
  forget(seq: number) {
    const n = this.mem?.noted.find((x) => x.seq === seq);
    const rc = [...this.S.recalled.values()].find((x) => x.seq === seq);
    if (rc) this.forgottenHere.add(seq);
    const title = n?.title ?? this.S.noted.find((x) => x.seq === seq)?.title ?? rc?.title;
    if (title) this.forgetting.set(seq, title);
    this.S.noted = this.S.noted.filter((x) => x.seq !== seq);
    if (this.mem) this.mem = { ...this.mem, noted: this.mem.noted.filter((n) => n.seq !== seq) };
    this.send({ t: "memory_forget", seq });
    this.changed();
  }

  /** The 记下了 / Noted lines a message's Details carry: those answering the same user message,
   *  under the last partner message that answers it (D104). */
  notedFor(e: Entry): { seq: number; title: string; replaced?: string; waiting?: true }[] {
    const replyTo = e.ai?.replyTo ?? e.job?.ack?.replyTo;
    if (replyTo == null) return [];
    const last = [...this.S.channel].reverse().find((x) => (x.ai?.replyTo ?? x.job?.ack?.replyTo) === replyTo);
    return last === e ? this.S.noted.filter((n) => n.replyTo === replyTo) : [];
  }

  /** Is this message's Details open? The preference, flipped where the person tapped. */
  detailsOpen(key: string): boolean {
    return (this.details === "shown") !== this.flipped.has(key);
  }
  toggleDetails(key: string) {
    this.flipped.has(key) ? this.flipped.delete(key) : this.flipped.add(key);
    this.changed();
  }
  setDetails(v: DetailsPref) {
    this.details = v;
    this.flipped.clear();
    try {
      localStorage.setItem(DETAILS, v);
    } catch {}
    this.changed();
  }

  /** This phone's interface language; "auto" follows the system (then the user's first words). */
  setUiLang(v: UiLang) {
    this.uiLang = v;
    try {
      if (v === "auto") localStorage.removeItem(UI_LANG);
      else localStorage.setItem(UI_LANG, v);
    } catch {}
    this.localeSet = v !== "auto";
    this.L = strings(v === "auto" ? startLang(v) : v, HANDHELD);
    if (v === "auto") this.followUserLanguage();
    this.changed();
  }

  private followUserLanguage() {
    if (this.localeSet) return;
    const first = this.S.channel.find((e) => e.user);
    if (!first) return;
    const l = langOfText(first.user!.text);
    if (l) {
      this.localeSet = true;
      saveSpoke(l); // D262: the next open starts in it
      if (l !== this.L.locale) this.L = strings(l, HANDHELD); // D292: any tag; its table by the fallback chain
    }
  }

  private convKey = "";
  private convVal?: Lang;
  /** D292: the conversation's language, from the person's own messages (oldest first). */
  get convLang(): Lang | undefined {
    const ch = this.S.channel;
    // Issue #340: within the person's languages where the script is shared.
    const mine = yourLanguagesFor(this.settings?.languages);
    const key = `${ch.length}:${ch[0]?.firstSeq ?? 0}:${ch[ch.length - 1]?.firstSeq ?? 0}:${ch[ch.length - 1]?.revision ?? 0}:${mine?.join(",") ?? ""}`;
    if (key !== this.convKey) {
      this.convKey = key;
      this.convVal = languageOfTexts(
        ch.flatMap((e) => (e.user?.text ? [e.user.text] : [])),
        undefined,
        mine,
      );
    }
    return this.convVal;
  }

  /** D292: the language a task's report is read in: the task's, else the conversation's, else the interface's. */
  readerLang(task?: { open?: { language?: Lang } }): Lang {
    return task?.open?.language ?? this.convLang ?? this.L.locale;
  }

  private drainActionResults() {
    for (const f of this.S.actionResults.splice(0)) {
      const t = this.S.tasks.get(f.taskId);
      const name = t ? title(t) : "";
      if (f.ok && f.action === "merge_pr") {
        // Taken back, or it waits: the task's own line says it; from elsewhere, one toast.
        const num = `#${(prOf(t?.card?.prs)?.pr ?? "").split("#").at(-1)}`;
        if (f.ref) this.toast(this.L.t("pr.merge.done", num));
        else if (f.waiting) this.toast(this.L.t("pr.merge.waits", num));
      } else if (!f.ok && (f.action === "merge" || f.action === "open_pr" || f.action === "merge_pr")) this.actionRefused(f);
      else if (f.ok && f.action === "merge") this.toast(this.L.t("result.merged.toast", name, short(f.ref ?? "")));
      else if (f.ok && f.action === "open_pr") this.toast(this.L.t("result.pr.toast", f.ref ?? ""));
      else if (f.action === "drop" && f.already === "put_down") this.toast(this.L.t("undo.already"));
      else if (f.ok && f.action === "drop") {
        // D454's usual undo moment, now on the answer: On hand's Put down gets it too (issue #293).
        this.dropped = { id: f.taskId, until: Date.now() + UNDO_MS };
        this.toast(this.L.t("undo.dropped", name), { label: this.L.t("undo.action"), run: () => this.undoDrop() }, UNDO_MS);
      } else if (f.action === "switch") {
        // D354: an in-place model or effort (nothing named as switching) is said by its own quiet line, not a toast.
        // D1144: a move is said the same way, by the chip; one refused, in the card it was made from.
        const to = this.switchingFor === f.taskId ? this.switching : "";
        if (to) this.switching = this.switchingFor = "";
        const here = this.switchFor === f.taskId;
        if (f.ok) {
          if (to) this.tuneSaid.set(f.taskId, { text: this.L.t("who.done", to), at: Date.now() });
          if (to && here) this.switchFor = "";
        } else {
          const way = f.refusal && waysOf(f.refusal, this.L.locale)[0];
          const said = !f.moveRefused && f.refusal ? refusalSaid(f.refusal, this.L.locale) : undefined;
          const why = said ? this.L.t("who.failed", said) : this.L.t("who.failed", f.moveRefused ? moveRefusedWords(this.L, f.moveRefused) : (f.message ?? ""));
          this.tuneSaid.delete(f.taskId); // what was said of the model or effort didn't happen
          if (here) this.switchErr = { task: f.taskId, text: why, ...(f.refusal ? { refusal: f.refusal } : {}) };
          else this.toast(why, way ? { label: way.label, run: () => takeWay(f.taskId, f.refusal!, way.way) } : undefined, way ? 10_000 : 4000);
        }
      } else if (!f.ok) this.toast(this.L.t("result.action.failed", f.message ?? ""));
    }
  }

  toast(text: string, action?: Toast["action"], ms = 4000, lines?: string[]) {
    const id = ++this.nextToast;
    this.toasts.push({ id, text, action, ...(lines?.length ? { lines } : {}) });
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.changed();
    }, ms);
    this.changed();
    return id;
  }

  // ---------- reading ----------

  /** The user has seen the conversation so far. */
  markRead() {
    const up = this.S.channelSeq;
    if (up > this.S.readUpTo && up > this.readSent) {
      this.readSent = up;
      this.send({ t: "read", upToSeq: up });
    }
  }

  /** The conversation, in front and visible, counts as read after READ_AFTER_MS. */
  /** D254: the reader is scrolled up the conversation (conv-follow.tsx): nothing new is read yet. */
  convAway = false;
  /** D1266: messages still showing a card that moved on, for the reader looking at it (conv-follow.tsx). */
  cardsStay: ReadonlyMap<number, SubjectCard[]> = new Map();
  /** The cards of work drawn under a message. */
  cardsUnder(e: Entry): SubjectCard[] {
    return this.cardsStay.get(e.firstSeq) ?? e.cards ?? [];
  }
  /**
   * D722 — the subject lens: while it is on, the one conversation keeps only this subject's
   * lines (everything else folds to a count in place, never removed). It is a lens on the one
   * conversation, never a page of its own; the chip at the head of the conversation and Esc leave it.
   */
  lens?: { key: string; title: string; thread: number[] };
  /** The chip at the conversation's head: the subject it shows, its own words. */
  lensOn(): boolean {
    return !!this.lens;
  }
  lensSet(l: { key: string; title: string; thread: number[] } | undefined): void {
    this.lens = l;
    this.changed();
  }
  private scheduleRead() {
    if (this.readTimer) return;
    // D254: not while the reader is up the conversation: what came is read when it is seen.
    const want = () => this.status === "connected" && this.route.name === "conv" && !this.sheet && !this.convAway && typeof document === "object" && document.visibilityState === "visible" && this.S.channelSeq > Math.max(this.S.readUpTo, this.readSent);
    if (!want()) return;
    this.readTimer = setTimeout(() => {
      this.readTimer = undefined;
      if (want()) this.markRead();
    }, READ_AFTER_MS);
  }

  // ---------- navigation ----------

  /** D1092: a tab takes the front of its column and the keyboard: nothing travels, and
   *  Back leaves the layout rather than walking its tabs. */
  showTab(id: string): void {
    if (this.route.name === "task" && this.route.id === id) return;
    const full = this.route.name === "task" ? this.route.full : canFillNow("task");
    const r: Route = { name: "task", id, ...(full ? { full: true } : {}) };
    const hash = routeHash(r);
    if (location.hash !== hash) history.replaceState(history.state, "", hash);
    if (this.agentView && this.agentView.taskId !== id) this.agentView = undefined;
    this.route = r;
    this.markRead();
    this.history(id);
    this.changed();
  }
  /** 任务 / Tasks: 全部任务 / All tasks. A device that looked at it in 专注 opens once on what was in front. */
  goTasks(): void {
    const id = canFillNow("onhand") ? this.deskFirst?.() : undefined;
    if (id) return this.go({ name: "task", id, full: true });
    this.go({ name: "onhand", ...(canFillNow("onhand") ? { full: true } : {}) });
  }

  /** over: the route takes the shown place's own entry, with nothing travelling (D1121). */
  go(r: Route, over = false) {
    // D184: a task opened from the whole-screen On hand (or from another whole-screen task) opens
    // at the whole screen too, as on the Mac; one opened from the conversation stands beside it.
    // D1297: from the land every way into a task opens over it; from a page that came out of it, the next one is such a page too.
    if (r.name === "task" && !r.land && this.route.name !== "conv" && this.landUp?.()) {
      if (this.route.name === "onhand" || overLand(this.route)) return this.openOver(r.id);
      if (this.route.land) r = { ...r, land: "page" };
    }
    if (r.name === "task" && r.full === undefined && this.route.name !== "conv" && this.route.full) r = { ...r, full: true };
    if (r.name === "task" && this.route.name !== "task") this.taskFrom = this.route.name === "onhand" ? "onhand" : "conv";
    const was0 = this.route, stepIn = r.name === "task" && !!r.land && (r.land === "over" ? was0.name === "onhand" : overLand(was0));
    const mark = r.name === "task" ? { from: this.taskFrom, ...(stepIn ? { map: 1 } : {}) } : null;
    const hash = routeHash(r);
    // D578: a sheet's own entry on top (a task chosen in a sheet) gives its place to the route, so
    // Back from the task goes to the place under the sheet, never to a step with nothing on it.
    if (location.hash !== hash) {
      if (over || isLayerEntry(history.state)) history.replaceState(over && r.name === "task" && r.land && history.state ? history.state : mark, "", hash || location.pathname);
      else history.pushState(mark, "", hash || location.pathname);
    }
    if (over) return this.applyRoute(r);
    const was = this.route;
    // Taking the whole screen, or going back beside the conversation, morphs rather than jumps
    // (a view transition where the browser has one; none under reduced motion).
    if (overLand(was) || overLand(r)) return landMove(was, r, () => this.applyRoute(r));
    if (morphs(was, r)) return morph(() => this.applyRoute(r));
    // D290: a level deeper, back, or one task to the next moves as its kind says (nav.ts).
    // Wide, the conversation and On hand beside it look the same: nothing moves between them.
    const k = wideNow() && was.name !== "task" && r.name !== "task" ? undefined : kindOf(was, r);
    if (k === "task" || (k && isFull(was) && isFull(r))) return swapIn(() => this.applyRoute(r), r.name === "task" ? r.id : undefined);
    if (k) return navMove(k, () => this.applyRoute(r), r.name === "task" ? r.id : was.name === "task" ? was.id : undefined);
    this.applyRoute(r);
  }

  /** D1297: a thing on the land opens over it; another one takes its place there. */
  landUp?: () => boolean;
  /** The panel that stands now was the whole page a moment ago. */
  fromPage = false;
  openOver(id: string) {
    const r = this.route;
    this.go({ name: "task", id, ...(r.name !== "conv" && r.full ? { full: true } : {}), land: "over" }, overLand(r));
  }
  /** The panel as the whole page, workbench and all. */
  overToPage() {
    if (overLand(this.route)) this.go({ ...(this.route as Route & { name: "task" }), land: "page" });
  }
  /** One step back towards the land: the whole page into its panel, the panel into its house. */
  landBack() {
    const r = this.route;
    if (r.name !== "task" || !r.land) return;
    if (r.land === "page" && !leafing.busy && !still()) return leafing("off", 60, () => this.landBack());
    leafing.busy = false;
    // The step in was an entry of its own: Back and this are the same step, also after a reload.
    if ((history.state as { map?: number } | null)?.map) return history.back();
    const to: Route = r.land === "page" ? { ...r, land: "over" } : { name: "onhand", ...(r.full ? { full: true } : {}) };
    history.replaceState(null, "", routeHash(to));
    landMove(r, to, () => this.applyRoute(to));
  }

  /** D184: the level shown takes the whole screen (on) or goes back beside the conversation. */
  fill(on: boolean) {
    const r = this.route;
    if (r.name === "conv") return on ? this.go({ name: "onhand", full: true }) : undefined;
    if (on) return this.go({ ...r, full: true });
    this.go(r.name === "task" ? { name: "task", id: r.id, full: false } : { name: "onhand" });
  }

  /** D1288: this device shows Tasks as the land. Off until the person presses it. */
  landOn = savedLand();
  /** A home that has no land (an older one) isn't offered it; before it answers, what this page kept says. */
  landKnown() {
    return this.homeCan ? this.homeCan.includes("land") : !!this.S.onHand?.land;
  }
  showLand(on: boolean) {
    if (on === this.landOn) return;
    this.landOn = on;
    try {
      if (on) localStorage.setItem(LAND_KEY, "1");
      else localStorage.removeItem(LAND_KEY);
    } catch {}
    this.send({ t: "land_show", on });
    this.changed();
  }

  /** D1280: Tasks was opened and the home doesn't know yet. */
  private openedOwed = false;
  private noteOpened() {
    if (!this.openedOwed || !this.homeCan?.includes("tasks_opened")) return;
    this.openedOwed = false;
    this.send({ t: "tasks_opened", face: "list" });
  }

  applyRoute(r: Route) {
    if (r.name !== "onhand") this.openedOwed = false;
    else if (this.route.name !== "onhand") {
      this.openedOwed = true;
      this.noteOpened();
    }
    // D535: the drill-ins are true to the place shown: once On hand is left, a Keep's page open
    // there closes, so On hand opens on its overview next time (a deep link opens the page straight).
    if (r.name !== "onhand") this.leftOnHand?.();
    const box = () => (typeof document === "object" ? document.querySelector?.<HTMLElement>("main.scroll") : undefined);
    if (this.route.name === "onhand" && r.name === "task") this.onhandTop = { win: globalThis.scrollY ?? 0, box: box()?.scrollTop ?? 0 };
    else if (r.name === "conv") this.onhandTop = undefined;
    // D813: a subagent's conversation belongs to its task: another place closes it.
    if (this.agentView && (r.name !== "task" || r.id !== this.agentView.taskId)) this.agentView = undefined;
    // D548: every way into the conversation (对话, ‹ 对话, ⌘1, back from a task or On hand) is the
    // conversation of the partner shown last; the list of partners opens only from its own control
    // (the others' faces), the edge swipe or #partners.
    if (r.name === "conv") this.partnersOpen = false;
    this.fromPage = overLand(r) && this.route.name === "task" && this.route.land === "page" && this.route.id === (r as { id: string }).id;
    this.route = r;
    if (r.name !== "conv") this.markRead();
    if (r.name === "task") this.history(r.id);
    scrollTo(0, 0);
    this.changed();
  }

  /** #onhand, #task=<id>, #d=<id> (a decision, opened from a notification), #settings. */
  fromHash(hash = location.hash) {
    // D548: a hash other than #partners never lands on the list of partners (the browser's back, a
    // push, a link): the list is no page of its own, so back never bounces into it.
    if (hash !== "#partners") this.partnersOpen = false;
    // D497: a push about another partner's own question names it first: #p=<partner>/d=<id>.
    // D1031 (#736): #p=<partner>/ alone is that partner's conversation (an Auto's round said there).
    const pm = /^#p=([^/]{1,64})\/(.*)$/.exec(hash);
    if (pm) {
      const id = decodeURIComponent(pm[1]!);
      hash = pm[2] ? `#${pm[2]}` : "";
      if (this.partners) this.switchPartner(id);
      else if (id !== this.partnerShown) savePartner((this.partnerShown = id)); // before the first hello
      if (!hash) {
        history.replaceState(null, "", location.pathname);
        this.route = { name: "conv" };
        return this.changed();
      }
    }
    const task = /^#task=(.+)$/.exec(hash);
    const d = /^#d=(.+)$/.exec(hash);
    if (task) {
      const [id, ...parts] = task[1]!.split("/");
      const land = parts.includes("map") ? "over" : parts.includes("map-page") ? "page" : undefined;
      const from = (history.state as { from?: string } | null)?.from;
      if (from === "onhand" || from === "conv") this.taskFrom = from;
      else if (this.route.name !== "task") this.taskFrom = "conv"; // a link or a push: the conversation is under it
      return this.applyRoute({ name: "task", id: decodeURIComponent(id!), ...(parts.includes("full") ? { full: true } : {}), ...(land ? { land } : {}) });
    }
    // D513: #partners: a phone's list of partners (wide, the list is always beside: the conversation).
    if (hash === "#partners") {
      history.replaceState(null, "", location.pathname);
      this.route = { name: "conv" };
      this.partnersOpen = this.manyPartners() && !wideNow();
      if (!this.partners) this.partnersAsked = true;
      return this.changed();
    }
    if (hash === "#onhand") return this.applyRoute({ name: "onhand" });
    // D511: #keep=<id> opens that Keep's page in On hand's place (a push, a shot).
    const keep = /^#keep=(.+)$/.exec(hash);
    if (keep) {
      const full = keep[1]!.endsWith("/full");
      this.applyRoute({ name: "onhand", ...(full ? { full: true } : {}) });
      return this.openKeep?.(decodeURIComponent(keep[1]!.replace(/\/full$/, "")));
    }
    if (hash === "#onhand/full") return this.applyRoute({ name: "onhand", full: true });
    // D391: links straight to Past tasks (with words) and to 找什么都行 / Find anything.
    const past = /^#past(?:=(.*))?$/.exec(hash);
    // D427: #ongoing opens 一直在跑的 / Ongoing (the partner's link, a shot).
    // D1153: #auto and #ongoing open the Auto page: who is on duty.
    if ((hash === "#ongoing" || hash === "#auto") && this.openPast) {
      this.route = { name: "conv" };
      history.replaceState(null, "", location.pathname);
      this.openPast("", "ongoing");
      return this.changed();
    }
    if ((past || hash === "#find") && this.openPast) {
      this.route = { name: "conv" };
      history.replaceState(null, "", location.pathname);
      if (past) this.openPast(decodeURIComponent(past[1] ?? ""));
      else this.sheet = { kind: "switch" };
      return this.changed();
    }
    this.route = { name: "conv" };
    // D410: #apps opens the shelf.
    if (hash === "#apps") {
      history.replaceState(null, "", location.pathname);
      this.sheet = { kind: "apps" };
      this.send({ t: "apps" });
      return this.changed();
    }
    // D405: #app=<id> opens one of the person's apps (a link from the Mac, a push, a bookmark).
    const app = /^#app=([a-z0-9]{1,16})$/.exec(hash);
    if (app) {
      history.replaceState(null, "", location.pathname);
      return openApp(app[1]!);
    }
    // D562: ?app=<id> is an app put on the Home Screen (its own start, straight into it).
    const own = /^\?app=([a-z0-9]{1,16})$/.exec(location.search);
    if (own && !(this.sheet?.kind === "app" && this.sheet.id === own[1])) return openApp(own[1]!);
    const set = /^#settings(?:=(partner|memory|peers|notify|accounts|todos|import|chats|autofill|devices|phone|plugins))?$/.exec(hash);
    if (set) {
      history.replaceState(null, "", location.pathname);
      return this.openSettings((set[1] ?? "") as SettingsPage);
    }
    if (d) {
      this.sheet = { kind: "decision", id: decodeURIComponent(d[1]!) };
      this.flash = this.sheet.id;
      history.replaceState(null, "", location.pathname);
    }
    this.changed();
  }

  /**
   * D284: a task's history, newest first. What the store holds shows at once; the newest window
   * (HISTORY_FIRST events) is asked when it was never loaded or a new socket may have left a gap,
   * with its session index (D320); after that, pages come for what is on screen (windowStep).
   */
  history(id: string, force = false) {
    const t = this.S.tasks.get(id);
    // D543: a task opened lately reads from its kept window at once (the link down, or before the
    // home's own answer lands); the home's history replaces it when it comes.
    this.openedLately(id);
    if (!t?.historyLoaded) void this.hydrateTask(id);
    if (!this.S.welcomed) return;
    // D1068: the newest window first (unless it is here or on its way), then the session index
    // (D320: all of it, or from its last turn after a new socket), so a task opened the first
    // time never waits behind its index being made on the home.
    const ask = !t?.histPending && (force || !(this.historyAsked.has(id) || t?.historyLoaded) || !!t?.histStale);
    if (ask) this.historyAsked.add(id), this.askHistory(id, 0);
    if (!t?.indexPending && (!t?.index || t.indexStale)) {
      const from = t?.index && t.indexStale ? t.index.turns.at(-1)?.seq : undefined;
      this.S.task(id).indexPending = true;
      this.send({ t: "task_index", taskId: id, ...(from ? { fromSeq: from } : {}) });
    }
    if (!ask && !t?.histPending) this.windowStep(id);
  }

  /** D1068: the tasks likely opened next, their newest windows fetched ahead (and kept on the device). */
  private likely: string[] = [];
  private aheadTimer?: ReturnType<typeof setTimeout>;
  private aheadSoon() {
    if (this.aheadTimer) return;
    // a moment after the screen settles, never in the way of what the person asked for
    this.aheadTimer = setTimeout(() => {
      this.aheadTimer = undefined;
      if (!this.S.welcomed) return;
      this.likely = likelyOpens(this.S.onHand);
      for (const id of this.likely) {
        const t = this.S.tasks.get(id);
        if (this.historyAsked.has(id) || t?.historyLoaded || t?.histPending) continue;
        this.historyAsked.add(id);
        this.S.historyAsked(id, HISTORY_FIRST);
        this.send({ t: "task_history", taskId: id, limit: HISTORY_FIRST, ahead: true });
      }
    }, 1500);
  }

  /** D543: the tasks opened on this page, the newest first (their windows are kept with the glance). */
  private opened: string[] = [];
  private openedLately(id: string) {
    if (this.opened[0] === id) return;
    this.opened = [id, ...this.opened.filter((x) => x !== id)].slice(0, 6);
  }
  private hydrated = new Set<string>();
  /** D543: a kept window, applied as the pages the store already takes, marked stale so the home is asked again. */
  async hydrateTask(id: string) {
    if (this.hydrated.has(id) || !this.glanceDevice) return;
    this.hydrated.add(id);
    const w = await this.taskWins.get(this.glanceDevice, id);
    const t = this.S.tasks.get(id);
    if (!w || t?.historyLoaded) return;
    this.S.apply({ t: "task_history", taskId: id, events: w.events, more: true });
    const now = this.S.task(id);
    now.histStale = true;
    if (w.index && !now.index) this.S.apply({ t: "task_index", taskId: id, index: w.index }), (now.indexStale = true);
    this.changed();
  }
  /** D543: keeps the windows of the tasks opened lately (with the glance: a moment after it settles, and on hide). */
  private keptWinAt = new Map<string, number>();
  private keepTaskWindows(now = false) {
    if (!this.glanceDevice) return;
    for (const id of new Set([...this.opened, ...this.likely])) {
      const t = this.S.tasks.get(id);
      if (!t?.historyLoaded || !t.events.length) continue;
      // A task at work changes all the time: its window is written at most every 30 s (and on hide).
      const sig = t.version;
      if (!now && (this.keptWinAt.get(id) ?? 0) > Date.now() - 30_000) continue;
      if (this.keptWinAt.get(`${id}#v`) === sig) continue;
      this.keptWinAt.set(id, Date.now()).set(`${id}#v`, sig);
      void this.taskWins.keep({ device: this.glanceDevice, taskId: id, events: t.events, ...(t.index ? { index: t.index } : {}), at: Date.now() });
    }
  }

  private askHistory(id: string, beforeSeq: number) {
    const limit = beforeSeq ? HISTORY_PAGE : HISTORY_FIRST;
    this.S.historyAsked(id, limit);
    this.send({ t: "task_history", taskId: id, limit, ...(beforeSeq ? { beforeSeq } : {}) });
  }

  /** D320: what is on screen of each open task (index turns), from its page. */
  private views = new Map<string, View>();

  /**
   * D320: the page says which turns are on screen and which way the reader moves; the window
   * follows: far events are let go, and the next page ahead of the scroll is asked.
   */
  view(id: string, v: View) {
    const o = this.views.get(id);
    if (o && o.first === v.first && o.last === v.last && o.dir === v.dir) return;
    this.views.set(id, v);
    this.windowStep(id);
  }

  /**
   * D320: one step of an open task's window: let go of what is far from the screen, then ask the
   * next page it needs (one at a time). Without a session index yet (or from a home before D320),
   * nothing: what is held shows, and the head asks for more (moreAtHead).
   */
  private windowStep(id: string) {
    if (!this.S.welcomed) return;
    const a = windowAsk(this.S, id, this.views.get(id));
    if (!a) return;
    this.S.historyAsked(id, a.limit);
    this.send({ t: "task_history", taskId: id, ...a });
  }

  private pageHistory(id: string) {
    if (this.route.name === "task" && this.route.id === id) this.windowStep(id);
  }

  /** D284: the reader reached the head of a task with no session index (a home before D320): an older page. */
  moreAtHead(id: string) {
    const t = this.S.tasks.get(id);
    if (t?.index) return;
    const before = olderPage(t);
    if (before) this.askHistory(id, before);
  }

  /**
   * D509: the reader is near the top of the conversation: the page before the oldest event held.
   * One at a time; the next is asked as they keep going up.
   */
  moreOlder() {
    if (!this.S.moreOlder()) return;
    const before = this.S.older.from;
    this.S.older.asked = before;
    this.send({ t: "channel_history", beforeSeq: before, limit: OLDER_PAGE });
    this.changed();
  }

  // ---------- actions ----------

  /** D838 (#437): the find sheet, a fresh field each time. */
  openConvFind() {
    this.convFind?.reset();
    this.sheet = { kind: "convfind" };
    this.changed();
  }

  /**
   * D838: open at a message: switch to its partner first (when another), then page back until the
   * seq is held and land on it. The reply imprint's "further back than this screen goes" comes here.
   */
  openAtSeq(seq: number, partner?: string) {
    this.landAt = { seq, ...(partner ? { partner } : {}), tries: 0, until: Date.now() + 12_000 };
    if (partner && partner !== (this.S.persona || this.partnerShown)) this.switchPartner(partner);
    this.tryLand();
  }
  /** The message being paged back to, until it is held (or the home has no older ones). */
  private landAt?: { seq: number; partner?: string; tries: number; until: number };

  private tryLand() {
    const land = this.landAt;
    if (!land) return;
    const shown = this.S.persona || this.partnerShown;
    // A switch's welcome has not landed yet: wait for it, never land in the partner we left.
    if (land.partner && shown !== land.partner) return void this.landSoon();
    const el = document.querySelector<HTMLElement>(`[data-seq="${land.seq}"]`) ?? document.querySelector<HTMLElement>(`[data-seqs~="${land.seq}"]`);
    if (el) {
      this.landAt = undefined;
      this.convFound(el);
      return;
    }
    if (this.S.older.asked) return void this.landSoon();
    if (this.S.moreOlder()) {
      this.moreOlder();
      return void this.landSoon();
    }
    if (Date.now() < land.until && land.tries < 12) return void this.landSoon(); // the home had nothing older: let the page draw once, then say so
    this.landAt = undefined;
    this.toast(this.L.t("reply.gone"));
  }

  private landSoon() {
    const land = this.landAt;
    if (!land) return;
    land.tries++;
    setTimeout(() => this.tryLand(), 80);
  }

  /** The found tint, once (D236's jump; the same mark the find's results land with). */
  private convFound(el: HTMLElement) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    el.classList.remove("found");
    void el.offsetWidth;
    el.classList.add("found");
    setTimeout(() => el.classList.remove("found"), 1600);
  }

  /** D838: Esc / Back from the find comes back to the latest message. */
  toLatestConversation() {
    if (this.route.name !== "conv") return;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(".scroll");
      if (!el) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
    });
  }

  /** D236: reply to this message: its imprint slides into the composer and the field takes focus. */
  startReply(r: Replying) {
    this.replying = r;
    this.keepCompose();
    haptic("light");
    this.changed();
    requestAnimationFrame(() => (document.getElementById("composer") as HTMLTextAreaElement | null)?.focus());
  }
  cancelReply() {
    if (!this.replying) return;
    this.replying = undefined;
    this.keepCompose();
    this.changed();
  }
  /** #307: parts quoted into the composer (one per message a selection touched), in order; the
   *  last one's note opens. Past QUOTES_MAX the rest are left and the composer says so. */
  addQuotes(parts: Omit<QuoteDraft, "id" | "note">[]) {
    if (!parts.length) return;
    const room = QUOTES_MAX - this.quotes.length;
    if (room <= 0 || parts.length > room) this.toast(this.L.t("quote.max"));
    const add = parts.slice(0, Math.max(0, room)).map((q) => ({ ...q, id: `q${Date.now().toString(36)}${++this.nextClient}`, note: "" }));
    if (!add.length) return;
    this.quotes.push(...add);
    this.quoteNote = add.at(-1)!.id;
    this.keepCompose();
    haptic("light");
    this.changed();
  }
  removeQuote(id?: string) {
    this.quotes = id ? this.quotes.filter((q) => q.id !== id) : [];
    if (!id || this.quoteNote === id) this.quoteNote = undefined;
    this.keepCompose();
    this.changed();
  }
  noteQuote(id: string, note: string) {
    const q = this.quotes.find((x) => x.id === id);
    if (q) (q.note = note), this.keepCompose(), this.changed();
  }
  openQuoteNote(id: string | undefined) {
    this.quoteNote = id;
    this.changed();
  }
  /** D236: tap an imprint: the message it quotes comes into view and is found (its own tint
   *  deepens once, and it settles). One no longer on this screen says so in a toast. */
  jumpTo(seq: number): boolean {
    const el = document.querySelector<HTMLElement>(`[data-seq="${seq}"]`) ?? document.querySelector<HTMLElement>(`[data-seqs~="${seq}"]`);
    if (el) {
      this.convFound(el);
      return true;
    }
    // D838: not on this screen: page back until it is, instead of saying it can't be reached.
    this.openAtSeq(seq);
    return false;
  }

  /** D946: 改这条规则 / Change this rule, pressed on an Auto's stop card: said for the person, with that card,
   *  so the partner hears which rule (code's words) and asks what it should say. */
  sendRuleChange(decisionId: string, text: string) {
    const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    const clientId = this.cid("p");
    this.pending.push({ clientId, text });
    this.thinkingSince = Date.now();
    this.markRead();
    this.sendKept({ t: "send", persona, text, clientId, ruleOf: decisionId }, undefined, persona);
    haptic("light");
    this.changed();
  }
  /** D303: words a tap says for the person (a choice, a checklist's progress): sent as their reply,
   *  without the composer's pictures or its reply-to. */
  sendWords(text: string, corrects?: string) {
    text = text.trim();
    if (!text) return;
    const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    const clientId = this.cid("p");
    this.pending.push({ clientId, text });
    this.thinkingSince = Date.now();
    this.markRead();
    this.sendKept({ t: "send", persona, text, clientId, ...(corrects ? { corrects } : {}) }, undefined, persona);
    haptic("light");
    this.changed();
  }

  /**
   * D543: a message to the partner or a task: written to the outbox (outbox.ts) first, so it
   * survives the page, then sent if the link is up. After every welcome what the home hasn't
   * echoed or acked goes again (core dedupes by clientId); its echo takes it out of the outbox.
   */
  sendKept(f: Extract<ClientFrame, { t: "send" } | { t: "task_send" }>, quote?: Replying, targetPersona?: string) {
    const device = this.glanceDevice || "local";
    if (f.t === "send") {
      const persona = targetPersona || f.persona || this.S.persona || this.partnerShown || DEFAULT_PARTNER;
      const frame = f.persona ? f : { ...f, persona };
      this.outbox.put({ kind: "send", device, persona, clientId: frame.clientId, text: frame.text, ...(frame.media?.length ? { media: frame.media } : {}), ...(frame.reply ? { reply: frame.reply } : {}), ...(quote ? { quote: { from: quote.from, quote: quote.quote, seq: quote.seq } } : {}), ...(frame.refs?.length ? { refs: frame.refs } : {}), ...(frame.corrects ? { corrects: frame.corrects } : {}), ...(frame.quotes?.length ? { quotes: frame.quotes } : {}), at: Date.now() });
      this.send(frame);
      return;
    } else if (f.clientId) this.outbox.put({ kind: "task_send", device, taskId: f.taskId, clientId: f.clientId, text: f.text, ...(f.media?.length ? { media: f.media } : {}), ...(f.mode ? { mode: f.mode } : {}), ...(f.refs?.length ? { refs: f.refs } : {}), ...(f.points?.length ? { points: f.points } : {}), ...(f.quotes?.length ? { quotes: f.quotes } : {}), ...(f.piece ? { piece: f.piece } : {}), at: Date.now() });
    this.send(f);
  }

  /**
   * D638: the hand-over sheet's Go. Core answers it in a moment (the group is made, the tasks
   * open after), so it is kept on this device like a message: a phone that dropped the link sends
   * the same Go after the next welcome, and core answers one clientId once (never a second group).
   */
  sendHand(f: Extract<ClientFrame, { t: "pile_hand" }>) {
    const device = this.glanceDevice || "local";
    if (f.clientId) this.outbox.put({ kind: "hand", device, clientId: f.clientId, frame: f, at: Date.now() });
    this.send(f);
  }

  /** D638: this Go reached the home (its answer came): it leaves the outbox. */
  settleHand(clientId: string) {
    this.outbox.drop((i) => i.kind === "hand" && i.clientId === clientId);
  }

  /** D543: a card's answer that is safe to apply late (the home still checks the card is open). */
  private safeLate(d: DecisionState | undefined, option: "go" | "hold" | "reply"): boolean {
    // D340: a Go that deletes something is never sent late: the person looks again.
    if (option === "go" && d && destructiveChoice(d.question, d.goLabel)) return false;
    return true;
  }

  /** D543: a tap that can't wait for the link: the card stays open, and one toast says why. */
  private askAgainLater() {
    haptic("warning");
    this.toast(this.L.t("conn.ask.again", this.linkHome()));
    this.changed();
  }

  /** D543: the link is up and the home has said welcome: a tap now reaches it now. */
  linkUp(): boolean {
    return this.status === "connected" && this.S.welcomed;
  }

  /**
   * D543: after a welcome, what the outbox holds that this page hasn't sent again already (kept
   * from an earlier page): messages for the partner this socket speaks for and for tasks, and the
   * answers still young enough to send. An answer kept too long opens its card again.
   */
  private flushOutbox(sent: Set<string>) {
    const now = Date.now();
    const persona = this.S.persona || this.partnerShown;
    const stale: string[] = [];
    // A card shown as answered whose answer isn't kept (a payment, a key, a call, lost with the old
    // socket) opens again: the replay closes it if the home did get it.
    const kept = new Set(this.outbox.items.flatMap((i) => (i.kind === "decide" ? [i.decisionId] : [])));
    for (const d of this.S.decisions.values()) if (d.pending && !d.resolved && !kept.has(d.decisionId) && !this.heldAnswers.has(d.decisionId)) d.pending = undefined;
    for (const i of this.outbox.items) {
      if (i.kind === "decide") {
        if (now - i.at > ANSWER_TTL_MS) {
          stale.push(i.decisionId);
          continue;
        }
        const d = this.S.decisions.get(i.decisionId);
        if (d && !d.resolved && !d.pending) (d.pending = i.option), (d.pendingText = i.text);
        this.send(frameOf(i));
        continue;
      }
      if (sent.has(i.clientId)) continue;
      if (i.kind === "hand") {
        this.send(frameOf(i));
        continue;
      }
      if (i.kind === "send" && i.persona !== persona) continue; // another partner's: when its conversation is shown
      this.send(frameOf(i));
    }
    if (stale.length) {
      this.outbox.dropAnswer(stale);
      for (const id of stale) {
        const d = this.S.decisions.get(id);
        if (d && !d.resolved) d.pending = undefined;
      }
      this.toast(this.L.t("conn.answer.stale"));
    }
  }

  /** D543: what the home now has (an echo, a task's "sent", a card's resolution) leaves the outbox. */
  private settleOutbox(f: ServerFrame) {
    if (!this.outbox.items.length) return;
    if (f.t === "sent" && f.clientId) return void this.outbox.dropClient([f.clientId]);
    if (f.t !== "events") return;
    const ids: string[] = [];
    const answered: string[] = [];
    for (const e of f.events) {
      if (e.kind === "user_msg") {
        const c = (e.body as { clientId?: string }).clientId;
        if (c) ids.push(c);
      } else if (e.kind === "task_event") {
        const c = (e.body as { clientId?: string }).clientId;
        if (c) ids.push(c);
      } else if (e.kind === "decision_resolved") answered.push((e.body as { decisionId: string }).decisionId);
    }
    this.outbox.dropClient(ids);
    this.outbox.dropAnswer(answered);
  }

  /**
   * D543: what an earlier page left in the outbox shows again at once, with its pending mark: the
   * messages for the partner shown here, a task's messages on its task, an answer on its card.
   */
  restoreOutbox() {
    const persona = this.S.persona || this.partnerShown;
    const have = new Set(this.pending.map((p) => p.clientId));
    for (const i of this.outbox.items) {
      if (i.kind === "send") {
        if (i.persona !== persona || have.has(i.clientId)) continue;
        have.add(i.clientId);
        this.pending.push({ clientId: i.clientId, text: i.text, ...(i.media?.length ? { media: i.media } : {}), ...(i.refs?.length ? { refs: i.refs } : {}), ...(i.quotes?.length ? { quotes: i.quotes.map((q) => ({ ...q, note: q.note ?? "", from: "partner" as const })) } : {}), ...(i.quote ? { reply: { ...i.quote, ...(i.reply?.findId ? { findId: i.reply.findId } : {}), ...(i.reply?.part ? { part: i.reply.part } : {}), ...(i.reply?.ask !== undefined ? { ask: i.reply.ask } : {}) } } : {}) });
      } else if (i.kind === "task_send") {
        const t = this.S.task(i.taskId);
        if (t.sends.some((s) => s.clientId === i.clientId)) continue;
        const sd = this.S.addSend(i.taskId, i.text, i.at, i.clientId);
        if (i.media?.length) sd.media = i.media;
        if (i.mode) sd.mode = i.mode;
        if (i.refs?.length) sd.refs = i.refs;
        if (i.points?.length) sd.points = i.points;
        if (i.quotes?.length) sd.quotes = i.quotes;
      } else if (i.kind === "decide") {
        const d = this.S.decisions.get(i.decisionId);
        if (d && !d.resolved && !d.pending) (d.pending = i.option), (d.pendingText = i.text);
      }
      // A kept Go (kind "hand") has no row: its sheet is gone; it goes on the next welcome.
    }
  }

  /** spoken (D876): said aloud in a hands-free talk, so the partner answers to be heard. */
  sendMessage(text: string, force = false, spoken = false, dictated = false): boolean {
    text = text.trim();
    const pics = this.picks.get("") ?? [];
    const quotes = this.quotes;
    if (!text && !pics.length && !quotes.length) return false;
    if (text && !force && looksSecret(text)) {
      this.held = { text };
      this.changed();
      return false;
    }
    this.held = undefined;
    const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    const clientId = this.cid("p");
    const reply = this.replying;
    this.replying = undefined;
    this.quotes = [];
    this.quoteNote = undefined;
    this.keepCompose(); // #378: sent, so it never comes back
    const refs = liveRefs(text, this.refsFor.get("") ?? []);
    this.refsFor.delete("");
    const p: AppState["pending"][number] = { clientId, text, ...(pics.length ? { pics } : {}), ...(reply ? { reply } : {}), ...(refs.length ? { refs } : {}), ...(quotes.length ? { quotes } : {}) };
    noteFlights(pics);
    this.picks.delete("");
    this.pending.push(p);
    this.thinkingSince = Date.now();
    this.markRead();
    haptic("light"); // D758: a message sent, the one light tap a messaging app gives
    // D206: the pictures went up when they were picked; one still going holds the message (with its words).
    // Pin the target partner at send time so switching partners mid-upload never misroutes it.
    const want = reply ? { reply: wantOf(reply) } : {};
    this.afterUpload(pics, (media) => this.sendKept({ t: "send", persona, text, clientId, ...(media.length ? { media } : {}), ...want, ...(refs.length ? { refs } : {}), ...(quotes.length ? { quotes: quotes.map(quoteWant) } : {}), ...(spoken ? { spoken: true as const } : dictated ? { dictated: true as const } : {}) }, reply, persona), () => ((p.failed = true), this.changed()));
    this.changed();
    return true;
  }

  /**
   * D869 phase 2: Settings › 导入's 从 ChatGPT 带进来: the export goes into the default conversation as
   * the person's own message (only the file), as if dropped there; the card comes under it. False:
   * over the home's cap (the row says to send its conversations.json instead).
   */
  sendExport(file: File): boolean {
    if (file.size > MEDIA_LIMITS.file) return false;
    const key = "move-in";
    this.picks.delete(key);
    this.addFiles(key, [file]);
    const pics = this.picks.get(key) ?? [];
    this.picks.delete(key);
    if (!pics.length) return false;
    const persona = DEFAULT_PARTNER;
    const clientId = this.cid("p");
    const p: AppState["pending"][number] = { clientId, text: "", pics };
    noteFlights(pics);
    this.pending.push(p);
    this.thinkingSince = Date.now();
    this.sheet = null;
    this.afterUpload(pics, (media) => this.sendKept({ t: "send", persona, text: "", clientId, ...(media.length ? { media } : {}) }, undefined, persona), () => ((p.failed = true), this.changed()));
    this.changed();
    return true;
  }

  // ---------- pictures (D206) ----------

  /** Pictures and files picked, pasted or dropped: a picture made ready on this phone, a file as it
   *  is (D259), and sent up at once. A file over the home's cap is said, never added. */
  addFiles(where: string, files: File[]) {
    const { pics, files: docs } = picturesIn(files);
    const big = docs.filter((f) => f.size > MEDIA_LIMITS.file);
    const all = [...pics.map((file) => ({ file, kind: "picture" as const })), ...docs.filter((f) => f.size <= MEDIA_LIMITS.file).map((file) => ({ file, kind: "file" as const }))];
    if (big.length) this.toast(tooBigWords());
    const list = this.picks.get(where) ?? [];
    const room = MEDIA_LIMITS.perMessage - list.length;
    if (all.length > room) this.toast(this.L.t("media.tooMany", MEDIA_LIMITS.perMessage));
    if (!all.length) return;
    for (const { file, kind } of all.slice(0, Math.max(0, room))) {
      const pic: Pic = { key: `m${Date.now()}-${++this.nextClient}`, kind, name: file.name || (kind === "file" ? "file" : "image.jpg"), local: kind === "picture" ? URL.createObjectURL(file) : "", w: 4, h: 3, state: kind === "file" ? "uploading" : "preparing", progress: 0, file };
      list.push(pic);
      void this.lift(pic);
    }
    this.picks.set(where, list);
    haptic("light");
    this.changed();
  }

  private async lift(pic: Pic) {
    pic.error = undefined;
    if (pic.kind === "picture" && !pic.prepared) {
      // A picture this browser can't read (a TIFF in Chrome, a broken one) goes as the file it is.
      try {
        pic.state = "preparing";
        this.changed();
        pic.prepared = await prepare(pic.file);
      } catch {
        if (pic.local) URL.revokeObjectURL(pic.local);
        if (pic.file.size > MEDIA_LIMITS.file) {
          pic.state = "failed";
          pic.error = tooBigWords();
          this.toast(pic.error);
          this.changed();
          for (const fn of this.lifted.splice(0)) fn();
          return;
        }
        (pic.kind = "file"), (pic.local = "");
      }
    }
    if (pic.kind === "file") {
      pic.state = "uploading";
      pic.progress = 0;
      this.changed();
      try {
        pic.ref = await upload(pic.file, pic.name, (f) => ((pic.progress = f), this.changed()));
        pic.progress = 1;
        pic.state = "done";
      } catch (err) {
        pic.state = "failed";
        pic.error = (err as Error).message;
        if (pic.error === tooBigWords()) this.toast(pic.error);
      }
      this.changed();
      for (const fn of this.lifted.splice(0)) fn();
      return;
    }
    pic.state = "preparing";
    this.changed();
    try {
      pic.prepared ??= await prepare(pic.file);
      pic.w = pic.prepared.w;
      pic.h = pic.prepared.h;
      pic.state = "uploading";
      this.changed();
      const name = pic.name.replace(/\.(heic|heif)$/i, ".jpg");
      pic.ref = await upload(pic.prepared, name, (f) => ((pic.progress = f), this.changed()));
      pic.progress = 1;
      pic.state = "done";
      keepLocal(pic);
    } catch (err) {
      pic.state = "failed";
      pic.error = (err as Error).message;
    }
    this.changed();
    for (const fn of this.lifted.splice(0)) fn();
  }
  private lifted: (() => void)[] = [];

  /** Runs `then` with the ids once every picture is up; `fail` once one didn't make it (Retry tries again). */
  afterUpload(pics: Pic[], then: (media: string[]) => void, fail: () => void) {
    const check = () => {
      if (pics.every((p) => p.state === "done" && p.ref)) return then(pics.map((p) => p.ref!.id)), true;
      if (pics.some((p) => p.state === "failed")) return fail(), true;
      return false;
    };
    if (check()) return;
    const wait = () => {
      if (!check()) this.lifted.push(wait);
    };
    this.lifted.push(wait);
  }

  removePic(where: string, key: string) {
    const list = (this.picks.get(where) ?? []).filter((p) => {
      if (p.key === key && p.local) URL.revokeObjectURL(p.local);
      return p.key !== key;
    });
    if (list.length) this.picks.set(where, list);
    else this.picks.delete(where);
    this.changed();
  }

  retryPic(where: string, key: string) {
    const p = this.picks.get(where)?.find((x) => x.key === key);
    if (p) void this.lift(p);
  }

  /** A message held for a picture that didn't go up: try that picture again, then send it all. */
  retryPending(clientId: string) {
    const p = this.pending.find((x) => x.clientId === clientId);
    if (!p?.pics) return;
    const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    p.failed = false;
    for (const x of p.pics) if (x.state === "failed") void this.lift(x);
    this.afterUpload(p.pics, (media) => this.sendKept({ t: "send", persona, text: p.text, clientId, ...(media.length ? { media } : {}), ...(p.reply ? { reply: wantOf(p.reply) } : {}), ...(p.refs?.length ? { refs: p.refs } : {}), ...(p.quotes?.length ? { quotes: p.quotes.map(quoteWant) } : {}) }, p.reply, persona), () => ((p.failed = true), this.changed()));
    this.changed();
  }

  /** The New task card's pictures, once up (D206: they go to the task with the words). */
  newTaskMedia(): { ready: boolean; ids: string[] } {
    const pics = this.picks.get("new") ?? [];
    return { ready: pics.every((p) => p.state === "done" && p.ref), ids: pics.flatMap((p) => (p.ref ? [p.ref.id] : [])) };
  }

  /** D706 (#294, Phase 2): one pin the preview page posted — kept by its id, in the order they
   *  dropped, at most APP_POINTS_MAX (the oldest gives way) — until the task's send carries them as
   *  one turn. */
  addPreviewPoint(taskId: string, p: import("@ducter/protocol").AppPoint) {
    const list = this.previewPoints.get(taskId) ?? [];
    const i = list.findIndex((x) => x.id === p.id);
    if (i >= 0) list[i] = p;
    else list.push(p);
    while (list.length > APP_POINTS_MAX) list.shift();
    this.previewPoints.set(taskId, list);
    this.changed();
  }

  /** D706: drop one pin (its chip's ×), or all of them (the preview opened a page again, or Clear). */
  removePreviewPoint(taskId: string, id?: string) {
    const list = this.previewPoints.get(taskId);
    if (!list) return;
    if (!id) {
      this.previewPoints.delete(taskId);
      this.changed();
      return;
    }
    const next = list.filter((p) => p.id !== id);
    if (next.length) this.previewPoints.set(taskId, next);
    else this.previewPoints.delete(taskId);
    this.changed();
  }

  // ---------- D1160: 引用 / Quote, lines of a task's files (line-quotes.tsx) ----------

  private setLineQuotes(taskId: string, list: LineDraft[]) {
    if (list.length) this.lineQuotes.set(taskId, list);
    else this.lineQuotes.delete(taskId);
    if (this.lineNote && !list.some((q) => q.id === this.lineNote)) this.lineNote = undefined;
    // Kept on this device like the words beside them; what looks like a key never is.
    keepLineQuotes([...this.lineQuotes].map(([t, l]) => [t, l.filter((q) => !looksSecret(q.part) && !looksSecret(q.note ?? ""))]));
  }
  /**
   * Quotes the lines picked, their note open under them. The same lines again open their own note;
   * `extend` (a drag, Shift, a second tap) with an open quote still without a note grows that one.
   */
  quoteLines(taskId: string, lines: QuoteLines, code: string[], extend = false, near?: LineNear) {
    const list = this.lineQuotes.get(taskId) ?? [];
    const same = list.find((q) => q.lines.path === lines.path && q.lines.side === lines.side && q.lines.from === lines.from && q.lines.to === lines.to);
    const open = extend ? list.find((q) => q.id === this.lineNote && !q.note?.trim() && q.lines.path === lines.path) : undefined;
    if (same) this.lineNote = same.id;
    else if (open) (open.lines = lines), (open.part = linePart(code)), (open.near = near), delete open.gone, this.setLineQuotes(taskId, list);
    else if (list.length >= QUOTES_MAX) return this.toast(this.L.t("quote.max"));
    else {
      const q: LineDraft = { id: `l${Date.now().toString(36)}${++this.nextClient}`, lines, part: linePart(code), ...(near ? { near } : {}) };
      this.lineNote = q.id;
      this.setLineQuotes(taskId, [...list, q]);
      haptic("light");
    }
    this.changed();
  }
  noteLines(taskId: string, id: string, note: string) {
    const q = this.lineQuotes.get(taskId)?.find((x) => x.id === id);
    if (q) (q.note = note), this.setLineQuotes(taskId, this.lineQuotes.get(taskId)!), this.changed();
  }
  removeLines(taskId: string, id?: string) {
    this.setLineQuotes(taskId, id ? (this.lineQuotes.get(taskId) ?? []).filter((q) => q.id !== id) : []);
    this.changed();
  }
  openLineNote(id: string | undefined) {
    this.lineNote = id;
    this.changed();
  }
  /** Where the quoted lines stand now: moved ones take their new numbers, changed ones say so. */
  placeLineQuotes(taskId: string, places: ReadonlyMap<string, LinePlace>) {
    const list = this.lineQuotes.get(taskId);
    if (!list) return;
    let any = false;
    for (const q of list) {
      const p = places.get(q.id);
      if (!p || p.state === "unread") continue;
      if (p.state === "moved") (q.lines = { ...q.lines, from: p.from, to: p.to }), (any = true);
      const gone = p.state === "changed";
      if (!!q.gone !== gone) (any = true), gone ? (q.gone = true) : delete q.gone;
    }
    if (any) this.setLineQuotes(taskId, list), this.changed();
  }

  /** D1285: a button's own words to a task: what is begun in its composer stays there. */
  sayToTask(id: string, text: string) {
    const clientId = this.cid("t"), sd = this.S.addSend(id, text, Date.now(), clientId), had = this.S.tasks.get(id);
    haptic("light");
    // Told this, its result isn't offered as it was.
    this.linesTold.set(id, Math.max(had?.events.at(-1)?.seq ?? 0, had?.lastReportSeq ?? 0));
    const mode = had && ["working", "queued"].includes(attention(had)) ? "steer" : undefined;
    if (mode) sd.mode = mode;
    this.sendKept({ t: "task_send", taskId: id, text, clientId, ...(mode ? { mode } : {}) });
    this.changed();
  }
  /** D268: while the task works a message steers it (it reads it at its next step) unless `mode`
   *  `queue` (After this, ⌥↩: it waits until the task is done). */
  /** Work with a list: the one thing what they say next is about; its maker answers. By task. */
  about = new Map<string, { id: string; name: string }>();
  sendToTask(id: string, text: string, force = false, queue = false): boolean {
    text = text.trim();
    const pics = this.picks.get(id) ?? [];
    const points = this.previewPoints.get(id) ?? [];
    const quotes = (this.lineQuotes.get(id) ?? []).map(({ gone: _, ...q }) => ({ ...q, note: q.note?.trim() || undefined }));
    if (!text && !pics.length && !points.length && !quotes.length) return false;
    if (quotes.length && this.homeTooOld("line_quotes")) return false; // they stay in the composer
    if (text && !force && looksSecret(text)) {
      this.held = { taskId: id, text };
      this.changed();
      return false;
    }
    this.held = undefined;
    const clientId = this.cid("t");
    haptic("light"); // D758: a message sent to a task, the same one light tap
    const sd = this.S.addSend(id, text, Date.now(), clientId);
    if (pics.length) noteFlights(pics), (sd.pics = pics), this.picks.delete(id);
    // D706 (#294, Phase 2): the pins leave the composer with the words; a resend carries them too
    // (they are the anchors the task lands the edit on, never left to dangle).
    if (points.length) (sd.points = points), this.previewPoints.delete(id);
    if (quotes.length) {
      const had = this.S.tasks.get(id);
      this.linesTold.set(id, Math.max(had?.events.at(-1)?.seq ?? 0, had?.lastReportSeq ?? 0));
      (sd.quotes = quotes), this.setLineQuotes(id, []);
    }
    const refs = liveRefs(text, this.refsFor.get(id) ?? []);
    this.refsFor.delete(id);
    if (refs.length) sd.refs = refs;
    const task = this.S.tasks.get(id);
    const busy = !!task && ["working", "queued"].includes(attention(task));
    const mode = queue ? "queue" : busy ? "steer" : undefined;
    if (mode) sd.mode = mode;
    const piece = this.about.get(id)?.id;
    if (piece) (sd.piece = piece), this.about.delete(id);
    const go = () =>
      this.afterUpload(
        pics,
        (media) => {
          sd.failed = undefined;
          if (media.length) sd.media = media;
          this.sendKept({ t: "task_send", taskId: id, text, clientId, ...(media.length ? { media } : {}), ...(mode ? { mode } : {}), ...(refs.length ? { refs } : {}), ...(points.length ? { points } : {}), ...(quotes.length ? { quotes } : {}), ...(piece ? { piece } : {}) });
        },
        () => ((sd.failed = this.L.t("media.failed")), (sd.retry = () => (pics.forEach((p) => p.state === "failed" && void this.lift(p)), (sd.failed = undefined), go(), this.changed())), this.changed()),
      );
    go();
    this.changed();
    return true;
  }

  /**
   * D325: one of the person's held messages (the card's held): changed, taken back, or said now
   * (steered in while it works, else the next turn). Shown at once; the home's next card confirms.
   */
  heldOp(taskId: string, id: string, op: "edit" | "drop" | "now", text?: string) {
    const card = this.S.tasks.get(taskId)?.card;
    const held = card?.held ?? [];
    const i = held.findIndex((h) => h.id === id);
    if (!card || i < 0) return;
    const h = held[i]!;
    if (op === "edit") {
      text = (text ?? "").trim();
      if (!text || text === h.text) return;
      card.held = held.map((x, j) => (j === i ? { ...x, text: text! } : x));
    } else {
      card.held = held.filter((_, j) => j !== i);
      // Said now: a bubble at once, like anything sent (it is acked by its own id).
      if (op === "now") {
        const sd = this.S.addSend(taskId, h.text, Date.now(), id);
        if (h.media?.length) sd.media = h.media.map((m) => m.id);
        sd.mode = "steer";
      }
    }
    if (!card.held.length) delete card.held;
    this.send({ t: "task_held", taskId, id, op, ...(op === "edit" ? { text } : {}) });
    haptic("light");
    this.changed();
  }

  sendHeld() {
    const h = this.held;
    if (!h) return;
    if (h.taskId) this.sendToTask(h.taskId, h.text, true), this.taskDrafts.set(h.taskId, "");
    else this.sendMessage(h.text, true), (this.draft = "");
  }

  /** D151: open the live view of Ducter's browser for a sign-in card, sized to this screen. */
  openLive(decisionId: string, site: string, size: { width: number; height: number; scale?: number }, tryIt = false, device?: string) {
    // D154: Try it is the same view on a harmless page, with no card behind it.
    const lv: NonNullable<AppState["live"]> = { decisionId, site, state: "opening", size, ...(tryIt ? { try: true } : {}), ...(device ? { device } : {}) };
    this.live = lv;
    // The server gives up on its own steps well before (a launch 20 s, each step 15 s).
    setTimeout(() => {
      if (this.live === lv && !lv.src) (lv.stuck = true), this.changed();
    }, LIVE_STUCK_MS);
    this.send({ t: "live_open", decisionId, width: Math.round(size.width), height: Math.round(size.height), ...(size.scale ? { scale: size.scale } : {}), ...(tryIt ? { try: true } : {}), ...(device ? { device } : {}) });
    haptic("light");
    this.changed();
  }

  /** D190, 看它上网 / Watch it browse: the tab this task is working in, live, in its turn. */
  watchLive(taskId: string, size: { width: number; height: number; scale?: number }) {
    const card = this.S.onHand?.tasks.find((c) => c.taskId === taskId);
    const lv: NonNullable<AppState["live"]> = { decisionId: WATCH_LIVE, site: "", state: "opening", size, watch: true, taskId, turn: "agent", ...(card ? { task: { title: card.title, harness: card.harness } } : {}) };
    this.live = lv;
    setTimeout(() => {
      if (this.live === lv && lv.state === "opening") (lv.stuck = true), this.changed();
    }, LIVE_STUCK_MS);
    this.send({ t: "live_open", decisionId: WATCH_LIVE, taskId, width: Math.round(size.width), height: Math.round(size.height), ...(size.scale ? { scale: size.scale } : {}) });
    haptic("light");
    this.changed();
  }

  /** D190: 换我来 / My turn, or 还给它 / Hand it back. */
  liveTurn(mine: boolean) {
    if (!this.live?.id) return;
    this.send({ t: "live_turn", id: this.live.id, mine });
    haptic(mine ? "light" : "success");
  }

  /** D190: out of sight (the app in the background), no frames; back, they come again. */
  livePause(paused: boolean) {
    if (this.live?.id) this.send({ t: "live_pause", id: this.live.id, paused });
  }

  /** 再试一次 after the view got stuck: the same open again. */
  retryLive() {
    const lv = this.live;
    if (lv?.watch && lv.taskId) this.watchLive(lv.taskId, lv.size);
    else if (lv) this.openLive(lv.decisionId, lv.site, lv.size, !!lv.try, lv.device);
  }

  liveFrame(f: Extract<ServerFrame, { t: "live" | "live_frame" | "live_turn" | "live_doing" }>) {
    const lv = this.live;
    if (f.t === "live_turn") {
      if (!lv || lv.id !== f.id) return;
      lv.turn = f.turn;
      lv.here = f.here;
      if (f.turn === "you") lv.doing = undefined;
      return this.changed();
    }
    if (f.t === "live_doing") {
      if (!lv || lv.id !== f.id) return;
      lv.doing = f.doing ?? undefined;
      lv.doingAt = Date.now();
      return this.changed();
    }
    if (f.t === "live") {
      if (!lv || lv.decisionId !== f.decisionId) return;
      if (f.state === "open") Object.assign(lv, { id: f.id, state: "open", url: f.url, title: f.title, w: f.width, h: f.height, ...(f.browser ? { browser: f.browser } : {}), ...(f.turn ? { turn: f.turn, here: !!f.here } : {}), ...(f.task ? { task: f.task } : {}) });
      else {
        // Done answers the card; anything else just closes the view (the card stays).
        if (f.reason === "failed" && f.message) this.toast(this.L.t("live.failed", f.message));
        if (f.reason === "replaced") this.toast(this.L.t("live.replaced"));
        this.live = undefined;
      }
      return this.changed();
    }
    if (!lv || lv.id !== f.id) return;
    lv.src = `data:image/jpeg;base64,${f.data}`;
    lv.seq = f.seq;
    lv.w = f.width;
    lv.h = f.height;
    if (f.url) lv.url = f.url;
    this.changed();
  }

  /** The frame is on screen: ask for the next (one frame in flight). */
  liveShown(seq: number) {
    if (this.live?.id) this.send({ t: "live_ack", id: this.live.id, seq });
  }

  /** #294 Phase 3: 点选 / Point in the workbench's Browser page: on, a click reads what is there
   *  (live_point); off, the page takes input again. Only a watch of a task's tab. */
  livePointing(on: boolean) {
    const lv = this.live;
    if (!lv?.watch || !lv.taskId) return;
    lv.pointing = on;
    if (!on) lv.rings = undefined;
    this.changed();
  }

  /** #294 Phase 3: what is at x/y (fractions of the frame) — the home reads it, nothing goes in. */
  livePoint(x: number, y: number) {
    const lv = this.live;
    if (!lv?.id || !lv.pointing) return;
    this.send({ t: "live_point", id: lv.id, x, y, pin: `b${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}` });
    haptic("light");
  }

  /** #294 Phase 3: the home's answer: the pin joins the task's chips (the same as the Preview's,
   *  sent with the task's next words), and a ring marks it on the frame for a moment. */
  livePointFrame(f: Extract<ServerFrame, { t: "live_point" }>) {
    const lv = this.live;
    if (!lv || lv.id !== f.id || !lv.taskId) return;
    if (!f.point) return void this.toast(this.L.t("live.point.none"));
    this.addPreviewPoint(lv.taskId, f.point);
    const n = (this.previewPoints.get(lv.taskId) ?? []).findIndex((p) => p.id === f.point!.id) + 1;
    if (f.box && n > 0) {
      const ring = { pin: f.pin, n, box: f.box, at: Date.now() };
      lv.rings = [...(lv.rings ?? []).filter((r) => r.pin !== f.pin), ring];
      setTimeout(() => {
        if (this.live?.rings) (this.live.rings = this.live.rings.filter((r) => r !== ring)), this.changed();
      }, 2400);
    }
    this.changed();
  }

  liveInput(input: import("@ducter/protocol").LiveInput) {
    if (this.live?.id) this.send({ t: "live_input", id: this.live.id, input });
  }

  /** 好了 / Done (done) or 先不登了 / Not now. */
  closeLive(done: boolean) {
    const lv = this.live;
    if (!lv) return;
    if (lv.id) this.send({ t: "live_close", id: lv.id, done });
    if (done) haptic("success");
    this.live = undefined;
    this.changed();
  }

  /** D191: save one sign-in, card or the details; `done` runs when the home says it is saved. */
  savedPut(item: import("@ducter/protocol").SavedInput, done?: () => void) {
    this.savedAsks(item.kind, done);
    this.send({ t: "saved_put", item });
  }
  savedRemove(id: string, done?: () => void) {
    this.savedAsks("", done);
    haptic("warning");
    this.send({ t: "saved_remove", id });
  }
  /** D1156: 从 1Password 用 / Use from 1Password: the token goes once, in connect; the answer never holds it. */
  savedOnePassword(o: { do: "connect"; token: string } | { do: "look" | "remove" } | { do: "use"; path: string }, done?: () => void) {
    this.savedAsks("onepassword", done);
    this.send({ t: "saved_onepassword", ...o });
  }
  private savedAsks(kind: string, done?: () => void) {
    this.savedFailed = this.savedLost = false;
    this.savedKind = kind;
    this.savedDone = done ?? (() => {});
    // These frames are never kept to send late (a secret may be in one): with the link down it says so now.
    if (this.conn && !this.linkUp()) this.savedDropped();
  }
  /** The link went down with a save's answer still owed: no answer to it can come now. */
  private savedDropped() {
    if (!this.savedDone) return;
    this.savedDone = undefined;
    this.savedFailed = this.savedLost = true;
    this.changed();
  }
  /** D191: Go on a 付款 / Pay card, with the card's security code (it goes with this Go only). */
  pay(id: string, cvc: string) {
    // D543: a payment carries the card's security code: never kept to send late. With the link down it asks again.
    if (!this.linkUp()) return this.askAgainLater();
    const d = this.S.decisions.get(id);
    if (d) d.pending = "go";
    if (navigator.vibrate) navigator.vibrate(8);
    haptic("success");
    this.markRead();
    this.send({ t: "decide", decisionId: id, option: "go", ...(cvc ? { cvc } : {}) });
    this.changed();
  }
  /** D233: 保存，继续 / Save and continue on a key card: the key goes with this Go only (kept unless once). */
  giveKey(id: string, key: string, once: boolean) {
    // D543: a key is never written down to wait for the link: with it down, this asks again later.
    if (!this.linkUp()) return this.askAgainLater();
    const d = this.S.decisions.get(id);
    if (d) d.pending = "go";
    if (navigator.vibrate) navigator.vibrate(8);
    haptic("success");
    this.markRead();
    this.send({ t: "decide", decisionId: id, option: "go", key, once });
    this.changed();
  }
  /** D539: Copy on a 复制密钥 card: the copy runs at the home; the card says what came of it. */
  copyKey(id: string) {
    const d = this.S.decisions.get(id);
    if (d) d.pending = "go";
    this.S.keyCopies.delete(id);
    if (navigator.vibrate) navigator.vibrate(8);
    haptic("success");
    this.markRead();
    this.send({ t: "decide", decisionId: id, option: "go" });
    this.changed();
  }
  /** D539: the keys Ducter keeps on a computer (asked fresh each time the list is shown). */
  askKeptKeys(device: string) {
    this.send({ t: "kept_keys", device });
  }
  removeKeptKey(device: string, env: string) {
    this.send({ t: "kept_key_remove", device, env });
  }
  /** D233: 让任务向我要密钥 / Let tasks ask me for keys. */
  setAskKeys(on: boolean) {
    if (this.saved) this.saved = { ...this.saved, askKeys: on };
    this.send({ t: "saved_ask_keys", on });
    this.changed();
  }
  decide(id: string, option: "go" | "hold" | "reply", text?: string, form?: FormValues) {
    const d = this.S.decisions.get(id);
    // D543: with the link down, an answer that is safe late waits in the outbox (its card shows it
    // given); one that isn't (a Go that deletes something) asks again once the link is back.
    if (!this.linkUp() && !this.safeLate(d, option)) return this.askAgainLater();
    if (d) {
      d.pending = option;
      d.pendingText = text;
      d.answeredAt = Date.now();
    }
    this.outbox.put({ kind: "decide", device: this.glanceDevice || "local", decisionId: id, option, ...(text ? { text } : {}), ...(form ? { form } : {}), at: Date.now() });
    this.replyOpen.delete(id);
    if (navigator.vibrate) navigator.vibrate(8);
    haptic(option === "go" ? "success" : "light");
    this.markRead();
    this.send({ t: "decide", decisionId: id, option, ...(text ? { text } : {}), ...(form ? { form } : {}) });
    this.changed();
  }

  /** D1276: answers given by key that can still be taken back: they stay on this device until the moment is over. */
  private heldAnswers = new Map<string, { option: "go" | "hold"; toast: number; timer: ReturnType<typeof setTimeout> }>();
  decideHeld(id: string, option: "go" | "hold", said: () => { words: string; name?: string }) {
    const d = this.S.decisions.get(id);
    if (!d) return;
    const ms = undoLeft(d.defaultAt, Date.now());
    if (!ms) return this.decide(id, option);
    d.pending = option;
    d.answeredAt = Date.now();
    this.replyOpen.delete(id);
    haptic(option === "go" ? "success" : "light");
    this.markRead();
    const { words, name } = said();
    const toast = this.toast(words, { label: this.L.t("undo.action"), run: () => this.takeBackAnswer(id) }, ms, name ? [name] : undefined);
    this.heldAnswers.set(id, { option, toast, timer: setTimeout(() => this.letAnswerGo(id), ms) });
  }
  /** Settled from elsewhere meanwhile: there is nothing left to take back. */
  private dropSettledAnswers() {
    for (const [id, h] of this.heldAnswers) {
      if (!this.S.decisions.get(id)?.resolved) continue;
      clearTimeout(h.timer);
      this.heldAnswers.delete(id);
      this.toasts = this.toasts.filter((x) => x.id !== h.toast);
    }
  }
  private letAnswerGo(id: string) {
    const h = this.heldAnswers.get(id);
    if (!h) return;
    clearTimeout(h.timer);
    this.heldAnswers.delete(id);
    const d = this.S.decisions.get(id);
    if (!d || d.resolved) return;
    delete d.pending; // decide() may still refuse (the link went): the question then stands open again
    this.decide(id, h.option);
  }
  /** The page is going: nothing waits any longer. */
  sendAllHeld() {
    for (const id of [...this.heldAnswers.keys()]) this.letAnswerGo(id);
  }
  takeBackAnswer(id: string) {
    const h = this.heldAnswers.get(id);
    const d = this.S.decisions.get(id);
    if (!h || !d) return;
    clearTimeout(h.timer);
    this.heldAnswers.delete(id);
    delete d.pending;
    delete d.answeredAt;
    wantAsk(id);
    if (d.taskId) return this.go({ name: "task", id: d.taskId, full: true });
    this.flash = id;
    this.go({ name: d.keep ? "onhand" : "conv" });
  }

  /**
   * D601: 以后这类直接做 / Always do this: Go now, and the home keeps a standing permission where the
   * card acted. Never kept for later in the outbox: a lasting choice is made with the link up.
   */
  decideAlways(id: string) {
    const d = this.S.decisions.get(id);
    if (!d?.always && !d?.handFrom) return;
    if (!this.linkUp()) return this.askAgainLater();
    d.pending = "go";
    this.replyOpen.delete(id);
    if (navigator.vibrate) navigator.vibrate(8);
    haptic("success");
    this.markRead();
    this.send({ t: "decide", decisionId: id, option: "go", always: true });
    this.changed();
  }

  /** D481: the words left in a card's reply box after it was answered elsewhere: sent as a message quoting the card. */
  sendLeftDraft(d: DecisionState, text: string) {
    this.replyDraft.delete(d.decisionId);
    const persona = this.S.persona || this.partnerShown || DEFAULT_PARTNER;
    const clientId = this.cid("p");
    const reply: Replying | undefined = d.seq ? { seq: d.seq, from: "partner", quote: (d.said || d.question).slice(0, 120) } : undefined;
    this.pending.push({ clientId, text, ...(reply ? { reply } : {}) });
    this.thinkingSince = Date.now();
    this.markRead();
    this.sendKept({ t: "send", persona, text, clientId, ...(reply ? { reply: wantOf(reply) } : {}) }, reply, persona);
    haptic("light");
    this.changed();
  }

  /** D382: 晚点再问我 / Ask me later (a time), or 现在就定 / Decide now (null). */
  later(id: string, until: Date | null) {
    const d = this.S.decisions.get(id);
    if (d) {
      if (until) (d.later = until.toISOString()), delete d.backAt;
      else delete d.later;
    }
    this.laterOpen.delete(id);
    this.replyOpen.delete(id);
    haptic("light");
    this.markRead();
    this.send({ t: "later", decisionId: id, until: until ? until.toISOString() : null });
    this.changed();
  }

  /** D602: the task whose 结束任务 asks in place (its one line under the head), or none. */
  ending?: string;
  /** D1276: the opened task being renamed under its head, and the words so far. */
  naming?: { id: string; draft: string };
  /** What this home can do that an older one can't (welcome.can); undefined until one has answered. */
  homeCan?: readonly string[];
  /** An older home would drop it without a word: said instead. */
  private homeTooOld(what: "terminal" | "line_quotes"): boolean {
    if (!this.homeCan || this.homeCan.includes(what)) return false;
    this.toast(this.L.t("home.old"));
    return true;
  }
  /** D1161: the task whose 在你的终端里接着做 / Continue in your terminal is asked where its words go. */
  terminalAsk?: string;
  askTerminal(id: string) {
    this.terminalAsk = id;
    this.changed();
  }
  takeTerminal(id: string) {
    this.terminalAsk = undefined;
    if (this.homeTooOld("terminal")) return this.changed();
    const card = this.S.tasks.get(id)?.card;
    if (card) card.terminal = { state: "closing", at: new Date().toISOString() }; // at once; the home's card settles it
    this.send({ t: "task_terminal", taskId: id, op: "take" });
    this.changed();
  }

  /** D662: how a saved view is applied (onhand-list.tsx). */
  applyView?: (v: import("@ducter/protocol").BoardView) => void;

  /** D602: 结束任务 / End task: a finished task an open PR still holds lets each one go (it stays open on GitHub). */
  endTask(id: string) {
    this.ending = undefined;
    this.taskActionKey(`task:${id}:end`, id, "end"); // D715 (tapnow): its own id and busy
  }

  /** What was asked of a task and waits for their word about it. */
  private heldForEdits = new Map<string, () => void>();
  /** They go on without what they typed and didn't save. */
  goOnUnsaved(id: string) {
    this.heldForEdits.get(id)?.();
  }

  taskAction(id: string, action: "interrupt" | "drop" | "reopen" | "merge" | "open_pr" | "merge_pr", how?: ActHow, saw?: { pr?: string; head?: string; base?: string }, unsaved = false) {
    const t = this.S.tasks.get(id);
    if (action === "merge" || action === "open_pr" || action === "merge_pr") askedHere(id);
    if (t && how !== "stop" && (action === "merge" || action === "open_pr" || action === "merge_pr")) {
      // D1285: it would go without what they typed and didn't save: said first, nothing asked of anyone.
      const files = unsaved ? [] : unsavedEdits(id);
      if (files.length) {
        const refusal: Refusal = { code: action === "open_pr" ? "edit_unsaved_pr" : "edit_unsaved", facts: { files }, ways: [{ do: "changes" }, { do: "act", action, how: "as_is" }] };
        this.heldForEdits.set(id, () => this.taskAction(id, action, how, saw, true));
        const message = refusalSaid(refusal, this.L.locale) ?? "";
        t.acted = { action, ok: false, message, refusal };
        this.actionRefused({ t: "action_result", taskId: id, action, ok: false, message, refusal });
        return this.changed();
      }
      this.heldForEdits.delete(id);
    }
    if (t && (action === "merge" || action === "open_pr" || action === "merge_pr")) (t.acting = how === "stop" ? undefined : action), (t.acted = undefined);
    // D1159: the PR the tap was made on, never another the task opened since, and the commit and base
    // they saw it at: what a refusal's words said (saw), else what the card shows. Anything else there now is refused.
    const shown = action === "merge_pr" ? (saw?.pr ? t?.card?.prs?.find((p) => p.pr === saw.pr) : prOf(t?.card?.prs)) : undefined;
    const pr = shown?.pr;
    const at = how === "stop" ? undefined : saw?.head ? saw : shown?.standing;
    this.taskActionKey(`task:${id}:${action}`, id, action, { ...(how ? { how } : {}), ...(pr ? { pr } : {}), ...(pr && at?.head ? { head: at.head } : {}), ...(pr && at?.base ? { base: at.base } : {}) }); // D715 (tapnow): its own id and busy
  }

  /** D1159: a computer's GitHub sign-in (absent: the home's), on its own card in Your devices. */
  signInGitHub(device?: string) {
    const dv = device ? this.devices?.find((d) => d.id === device || d.name === device) : undefined;
    this.openSettings("devices");
    this.ntGhStart(dv && !dv.home ? dv.id : "local", "dev");
  }

  /** D1159: whether the task's own refusal line is on screen: then a toast would say it twice. */
  private saysWhy(id: string): boolean {
    if (typeof document !== "object") return false;
    return [...document.querySelectorAll<HTMLElement>("[data-says]")].some((el) => {
      const r = el.getBoundingClientRect();
      return el.dataset.says === id && tellsWhy(id, (el.dataset.place as WhyPlace) ?? "page") && r.height > 0 && r.top < innerHeight && r.bottom > 0;
    });
  }

  /** D1159: a merge or a PR that didn't go: said where it was asked for, else in a toast with its first way on. */
  private actionRefused(f: Extract<ServerFrame, { t: "action_result" }>) {
    const task = this.S.tasks.get(f.taskId);
    // A home from before merge_pr: the merge is still one tap away, on GitHub.
    const old = f.action === "merge_pr" && !f.refusal && f.message?.startsWith("unknown action");
    const url = old ? prOf(task?.card?.prs)?.url : undefined;
    const r: Refusal | undefined = old ? { code: "home_old", ...(url ? { ways: [{ do: "open", url }] } : {}) } : f.refusal;
    if (r && task?.acted) task.acted.refusal = r;
    if (this.saysWhy(f.taskId)) return;
    const way = r && waysOf(r, this.L.locale)[0];
    const why = (r && refusalSaid(r, this.L.locale)) ?? this.L.t(f.action === "open_pr" ? "result.pr.failed" : "result.action.failed", f.message ?? "");
    this.toast(why, r && way ? { label: way.label, run: () => takeWay(f.taskId, r, way.way) } : undefined, way ? 10_000 : 6000);
  }

  /** D662 (private research, 2026-11-27 §3.5): one gesture on a selection; core runs each through its own
   *  path and answers once. The bar asks first; this only sends. */
  bulk(taskIds: string[], op: import("@ducter/protocol").BulkOp, opts: { device?: string; harness?: string; model?: string } = {}) {
    if (!taskIds.length) return;
    this.send({ t: "task_bulk", taskIds, op, ...opts });
  }

  /** The batch's own Undo, good for ten seconds. */
  bulkUndo(batchId: string) {
    this.send({ t: "task_bulk_undo", batchId });
  }

  /** D662 (private research, 2026-11-27 §3.5): 存成视图 / Save as view, and removing one of the person's own. */
  viewSave(view: import("@ducter/protocol").BoardView, remove = false) {
    this.send({ t: "view_save", view, ...(remove ? { remove: true } : {}) });
  }

  private bulkToast(f: Extract<ServerFrame, { t: "task_bulk_result" }>) {
    if (f.message) {
      this.toast(f.message);
      return;
    }
    // D676 (research/247 §5.3): what was done, what finishes its round, and what was left and why.
    const said = bulkSaid(f, (k, ...a) => this.L.t(k, ...a), (k, c, ...a) => this.L.n(k, c, ...a));
    this.toast(said.head, said.undo ? { label: this.L.t("undo.action"), run: () => this.bulkUndo(f.batchId) } : undefined, said.lines.length ? 12_000 : 10_000, said.lines);
  }

  /** D521: one background job of a task stopped through its agent's own stop; the row says 在停… until its end arrives. */
  bgStopping = new Map<string, number>();
  stopBackground(id: string, job: string) {
    const k = `${id}|${job}`;
    if (this.bgStopping.has(k)) return;
    this.bgStopping.set(k, Date.now());
    this.taskActionKey(`task:${id}:sb:${job}`, id, "stop_background", { job }); // D715 (tapnow)
  }

  /** D813: the subagent whose own conversation stands in its task's place (Esc, Back or its back row close it). */
  agentView: { taskId: string; job: string } | undefined;
  openAgent(taskId: string, job: string) {
    if (this.agentView?.taskId === taskId && this.agentView.job === job) return;
    this.agentView = { taskId, job };
    this.changed();
  }
  closeAgent() {
    if (!this.agentView) return;
    this.agentView = undefined;
    this.changed();
  }

  /** D395: a task that couldn't start: start it on another computer's copy, clone it here, or ask again. */
  cantAction(id: string, action: "start_at" | "clone_here" | "reopen" | "clear_lock" | "start_in", device?: string, place?: Place) {
    // D472: one tap is one start: a second within a moment (a double click, the brief and the page) is the same.
    const now = Date.now();
    if ((this.cantSent.get(id) ?? 0) > now - 2000) return;
    this.cantSent.set(id, now);
    this.taskActionKey(`task:${id}:${action}`, id, action, { ...(device ? { device } : {}), ...(place ? { place } : {}) });
  }
  private cantSent = new Map<string, number>();

  /** D472: the device id a can't-start's computer has in this client's list ("local" is the home's). */
  cantDevice(dev: string | undefined): string {
    const ds = this.devices ?? [];
    if (!dev || dev === "local") return ds.find((d) => d.home)?.id ?? "local";
    return ds.find((d) => d.id === dev || d.name === dev)?.id ?? dev;
  }

  /**
   * D472: 选 {computer} 上的文件夹 / Choose a folder on {computer}: D455's sheet on that computer, and
   * the folder chosen, cloned or made there is where the task that couldn't start starts.
   */
  openFolderFor(taskId: string, device: string | undefined, way: "choose" | "clone" = "choose") {
    this.openAddFolder();
    this.addf = { device: this.cantDevice(device), way, forTask: taskId };
    this.afWay(way);
  }

  /** D472: a fix done on that computer's card in Settings (install or sign in its agent there). */
  cantSetup(device: string | undefined, action: "install" | "login", harness: string) {
    const dev = this.cantDevice(device);
    this.agentSetup(dev, action, action === "install" ? { harnesses: [harness] } : { harness });
    this.openSettings("devices");
  }

  /** D142, a folder task: 改回去 / Undo all changes (path: one entry; force: after confirming),
   *  or 就这样 / Keep the changes. The list comes back fresh after either. */
  /** D965: 撤回 / Take back an answer given as the person said; the question comes back to them. */
  /** D967: the person's tap on a kind: up (以后这类我直接答) or down (降一级). */
  standInMove(kind: string, dir: "up" | "down") {
    this.send({ t: "standin_rung", kind, dir });
  }

  standInUndo(decisionId: string) {
    const d = this.S.decisions.get(decisionId);
    if (d) d.takenBack = true;
    this.send({ t: "standin_undo", decisionId });
    this.toast(this.L.t("standin.undo.sent"));
    this.changed();
  }

  folderAction(id: string, action: "undo" | "keep", o: { path?: string; force?: boolean } = {}) {
    const t = this.S.tasks.get(id);
    if (t) (t.confirm = undefined), (t.acting = o.path ? undefined : action);
    this.taskActionKey(`task:${id}:${action}${o.path ? `:${o.path}` : ""}`, id, action, o);
  }

  /** D142: ask for a folder task's list (a walk of the folder on the machine that holds it). */
  folderChanges(id: string) {
    if (this.S.welcomed) this.send({ t: "folder_changes", taskId: id });
  }

  /** Sends an action again after its result was lost (unsure). */
  retryAction(id: string) {
    const t = this.S.tasks.get(id);
    const action = t?.unsure;
    if (!t || (action !== "merge" && action !== "open_pr" && action !== "merge_pr")) return;
    t.unsure = undefined;
    this.taskAction(id, action);
  }

  /**
   * D454: 移走 / Remove a finished card (its tasks) or a group from Tasks: it leaves at once, the
   * home keeps it off every device, and the toast's 撤销 puts it back.
   */
  putAway(o: { taskIds?: string[]; groupId?: string; name: string }) {
    const keys = [...(o.taskIds ?? []), ...(o.groupId ? [o.groupId] : [])];
    if (!keys.length) return;
    for (const k of keys) this.S.awayNow.add(k);
    const frame = { ...(o.taskIds?.length ? { taskIds: o.taskIds } : {}), ...(o.groupId ? { groupId: o.groupId } : {}) };
    this.send({ t: "onhand_away", ...frame });
    this.toast(
      this.L.t("away.done", o.name),
      {
        label: this.L.t("undo.action"),
        run: () => {
          for (const k of keys) this.S.awayNow.delete(k);
          this.send({ t: "onhand_away", ...frame, back: true });
          this.changed();
        },
      },
      UNDO_MS,
    );
  }

  /** D454: 再试一次 / Try again: each task that didn't work out goes back to work (its card comes back to On hand). */
  retry(taskIds: string[]) {
    for (const id of taskIds) {
      this.S.awayNow.delete(id);
      this.send({ t: "past_continue", taskId: id, tap: true, words: this.L.t("group.retry") });
    }
    this.changed();
  }

  drop(id: string) {
    // Issue #293: the undo moment and the "already put down" answer come from the home's
    // action_result, so On hand's Put down and ⋯'s Cancel task behave the same and neither
    // claims a drop that did not happen.
    this.taskAction(id, "drop");
  }

  undoDrop() {
    if (!this.dropped || Date.now() > this.dropped.until) return;
    this.taskAction(this.dropped.id, "reopen");
    this.dropped = undefined;
  }

  // ---------- derived ----------

  /** The partner owes an answer: the user's last message has no ack or reply after it. */
  thinking(): boolean {
    // A message held for a picture that didn't go up isn't with the partner yet (D206).
    // D543: not while the link is down: the message waits on this device (it says so), nobody thinks yet.
    if (this.pending.some((p) => !p.failed)) return this.link() === "up";
    // D435: nobody can answer until its own agent is back: the messages wait, it isn't thinking (the header says when).
    if (this.brainNow?.held?.waits) return false;
    // D712: the partner is thinking only when a turn is really under way — the home's own
    // activity fact (the partner sets it when its turn starts, and only for a turn the person is
    // owed: their message, or an answer to the partner's own ask). Never "the person just said
    // something": an answer to a task's own question wakes no turn, so nothing is being thought of
    // (the card alone says 在做).
    return this.S.activity != null;
  }

  presence(): "idle" | "working" | "needsyou" | "done" | "napping" | "waiting" {
    // D543: a drop too short to say doesn't put the partner to sleep either.
    if (this.status === "offline" && this.link() !== "up") return "napping";
    if (this.S.openDecisions().length) return "needsyou";
    const b = this.S.board();
    if (b.lanes[LANE.working]!.length || this.thinking()) return "working";
    // Nothing moving, something it waits for (D112): it sits and looks out. D435: its own agent, too.
    if (this.brainNow?.held?.waits || b.lanes[LANE.waiting]!.length || this.S.armedWaiters().some((w) => w.check || w.event)) return "waiting";
    if (this.doneAt && Date.now() - this.doneAt < DONE_GLOW_MS) {
      setTimeout(() => this.changed(), DONE_GLOW_MS);
      return "done";
    }
    return "idle";
  }

  // ---------- the link to the home (D532, the web's D520) ----------

  /** What this device remembers of its home's answers (link.ts). */
  linkMemo = memoStore(typeof localStorage === "undefined" ? undefined : localStorage);
  /** The link as the person meets it now. */
  link(now = Date.now()): LinkState {
    return linkState(this.status, this.conn?.downSince ?? 0, now, this.conn?.backSoon ?? 0);
  }
  /** The home in the link's words: its own name when it is elsewhere ("hel"), else Ducter. */
  linkHome(): string {
    if (this.me?.via === "local") return "Ducter";
    const name = this.homeName || this.linkMemo.get().home;
    if (name) return name;
    const h = this.base?.hostname ?? "";
    return h && !/^(localhost|127\.|\[?::1\]?$)/.test(h) ? h : "Ducter";
  }
  /** The home is another computer than this page's (a phone, or a browser elsewhere). */
  linkElsewhere(): boolean {
    return this.me?.via !== "local";
  }
  /** Retry now: a fresh dial, and a fresh question to the home if it refuses. */
  linkRetry() {
    this.conn?.retryNow();
    this.onLinkRetry?.();
    this.changed();
  }
  /** main.tsx: asks the home whether this device still stands there (Retry now asks at once). */
  onLinkRetry?: () => void;
  /** main.tsx: a socket was refused before its welcome. */
  onLinkRefused?: () => void;
  /** D1211: main's look at `/move`, when a welcome says there is one. */
  onMove?: () => void;
  /** main.tsx: the home said welcome (it learns once whether the home can say a standing). */
  onLinkHeard?: () => void;
  /** main.tsx: 用连接码连接…, the pair screen over the app (a home whose key changed: no signature reaches it). */
  onLinkAgain?: () => void;
  private linkTimer?: ReturnType<typeof setTimeout>;
  /** A quiet loss becomes a plain one by itself: one redraw when LONG_OUTAGE_MS is up. */
  private linkTick() {
    clearTimeout(this.linkTimer);
    const down = this.conn?.downSince ?? 0;
    if (this.status === "connected" || !down) return;
    // D543: one redraw when a quiet drop becomes worth saying, one when it becomes a long one.
    const quiet = LINK_QUIET_MS - (Date.now() - down);
    const left = LONG_OUTAGE_MS - (Date.now() - down);
    // D1057: and one when a restart's wait is up (restarting becomes the plain loss).
    const soon = (this.conn?.backSoon ?? 0) - Date.now();
    if (quiet > 0) this.linkTimer = setTimeout(() => (this.changed(), this.linkTick()), quiet + 20);
    else if (soon > 0) this.linkTimer = setTimeout(() => (this.changed(), this.linkTick()), soon + 20);
    else if (left > 0) this.linkTimer = setTimeout(() => this.changed(), left + 20);
  }

  /** D543: the page shows something it kept (a last screen, a conversation): readable while the link is down. */
  keptScreen(): boolean {
    return this.fromGlance || this.S.channel.length > 0 || !!this.S.onHand;
  }

  /** 今天做完 / Done today over the whole board, the same count On hand and the menu bar say (D310). */
  doneToday(): number {
    return doneTodayOf(this.S.board().lanes[LANE.done]!);
  }

  summary(): string {
    return this.summaryParts().words;
  }

  /** The counts line, and where it leads (D270): link is false while it says connecting or
   *  offline; filter is the strip's (1–4) when it names one thing only, else 0 (all of On hand). */
  summaryParts(): { words: string; parts?: string[]; link: boolean; filter: number; needs?: string } {
    const L = this.L;
    // D532: a lost link is said quietly, then plainly after LONG_OUTAGE_MS (the notice says the rest).
    const ls = this.link();
    if (ls === "back") return { words: L.t("conn.reconnecting", this.linkHome()), link: false, filter: 0 };
    if (ls === "restarting") return { words: this.linkElsewhere() ? L.t("conn.restarting", this.linkHome()) : L.t("conn.restarting.local"), link: false, filter: 0 };
    if (ls === "lost") return { words: L.t("conn.offline", this.linkHome()), link: false, filter: 0 };
    // D209: painted from the last screen, the line it showed then stands until the home answers
    // (a second at most), rather than "connecting" on every open.
    if (!this.S.welcomed && !this.fromGlance) return { words: L.t("conn.connecting"), link: false, filter: 0 };
    const b = this.barBoard();
    const parts: string[] = [];
    const kinds: number[] = [];
    const add = (kind: number, words: string) => (parts.push(words), kinds.push(kind));
    // D309: one count across partners: On hand is everyone's already; the others' own questions join it.
    // D435: nobody can answer now (its own agent held, no other to take over): said first, so a message
    // sent meanwhile is never met by silence alone.
    const held = this.brainNow?.held;
    if (held?.waits) add(0, held.resetKnown ? L.t("header.held", stamp(L, held.until)) : L.t(held.yours ? "header.held.yours" : "header.held.soon"));
    // D497: with more than one partner the line speaks for the partner it sits under (the others' own
    // numbers are on their faces beside it); with one, it is the person's one count (D309).
    // D517: the same items as On hand's 等你 and the badges (a stop, a failure and a PR to merge too).
    const needs = this.manyPartners() ? this.needsCount(this.S.persona || this.partnerShown || DEFAULT_PARTNER) : this.needsCount();
    if (needs) add(1, L.n("header.needs", needs, needs));
    // #363: what didn't work out is said here as Tasks' own head says it, never "nothing on hand":
    // the one truth keeps failures out of needs-you (D661), so they are named apart (the old split
    // already counts them in needs).
    const truth = this.S.onHand?.truth;
    if (truth) {
      const onBoard = new Set(b.lanes.flat().map((x) => x.id));
      const failed = truth.failed.filter((x) => x.taskId && onBoard.has(x.taskId)).length;
      if (failed) add(0, L.t("header.failed", failed));
    }
    // What a turn is doing is said where the reply will appear (Presence, D104), not here; with nothing
    // else to say the line only stops claiming there is nothing on (D1274).
    if (b.lanes[LANE.working]!.length) add(2, L.t("header.working", b.lanes[LANE.working]!.length));
    // What it waits for is felt here, not in the conversation (D104, D115).
    const waiting = b.lanes[LANE.waiting]!.length + this.S.armedWaiters().filter((w) => !w.taskId).length;
    if (waiting && parts.length < 2) add(3, L.t("header.waiting", waiting));
    const done = doneTodayOf(b.lanes[LANE.done]!);
    // A phone header has room for two things: what needs you and what's moving come first.
    if (done && parts.length < 2) add(4, L.t("header.done", done));
    return { words: parts.length ? spoken(L, ...parts) : L.t(this.thinking() ? "header.summary.turn" : "header.summary.none"), parts, link: true, filter: kinds.length === 1 ? kinds[0]! : 0, ...(needs ? { needs: L.n("header.needs", needs, needs) } : {}) };
  }

  /** The conversation's rows (desktop rows()): decisions inside a living message show once,
   * a task's chip shows under the newest message about it, a done line the partner already
   * reported is left out, and messages not yet echoed come last. */
  rows() {
    const S = this.S;
    const echoed = new Set<string>();
    let rows: Entry[] = [];
    for (const e of S.channel) {
      if (e.user?.clientId) echoed.add(e.user.clientId);
      if (e.decision && S.decisionShownInLiving(e.decision.decisionId)) continue;
      rows.push(e);
    }
    const resultShown = new Set<string>();
    // D385: plan first's own task says its result as the plan card; its done line would say it twice.
    for (const g of S.onHand?.groups ?? []) if (g.hand?.plan?.taskId && g.hand.plan.state !== "failed") resultShown.add(g.hand.plan.taskId);
    for (const e of rows) if (e.ai?.replyTo) for (const id of S.tasksOfReply(e.ai.replyTo)) if (S.tasks.get(id) && finished(S.tasks.get(id)!)) resultShown.add(id);
    const livingNewest = new Map<string, number>();
    const key = (it: { taskId: string; kind: string; text: string }) => `${it.taskId}|${it.kind}|${it.text}`;
    for (const e of rows) for (const it of e.living?.items ?? []) livingNewest.set(key(it), Math.max(livingNewest.get(key(it)) ?? 0, e.firstSeq));
    const livingItems = (e: Entry) =>
      (e.living?.items ?? []).filter((it) => !((it.kind === "done" || it.kind === "failed") && resultShown.has(it.taskId)) && (it.kind === "decision" || (livingNewest.get(key(it)) ?? 0) <= e.firstSeq));
    rows = rows.filter((e) => !e.living || livingItems(e).length > 0);
    const chipOwner = new Map<string, number>();
    // The action row shows once, under the newest message about the task: the ack, then the
    // living message's done line, then the partner's own result.
    for (const e of rows) {
      if (e.job?.status?.taskId) chipOwner.set(e.job.status.taskId, e.firstSeq);
      else if (e.ai?.replyTo || e.ai?.aboutTask) for (const id of aiTasks(e.ai!)) chipOwner.set(id, e.firstSeq);
      else if (e.living) for (const it of livingItems(e)) if (it.kind === "done" || it.kind === "failed") chipOwner.set(it.taskId, e.firstSeq);
    }
    this.pending = this.pending.filter((p) => !echoed.has(p.clientId));
    // D470: a request the partner's own next words already say gives way to one quiet origin line over them.
    const spoken = spokenPeers(rows, (id) => [...S.decisions.values()].some((d) => d.asker?.messageId === id));
    this.peerSpoken = spoken.hidden;
    this.peerOrigin = spoken.origin;
    rows = rows.filter((e) => !this.drawsNothing(e, chipOwner));
    return { rows, livingItems, chipOwner };
  }

  /** D1209: an entry the conversation has nothing to say for (Ducter's own traffic with its tasks
   *  and helpers, a request the partner's words already say, a send that failed, a job's status its
   *  task's newer message took) is no row at all: it takes no room, no time line and never counts as
   *  something new. The Mac's: drawsNothing in views/conversation.go. */
  private drawsNothing(e: Entry, chipOwner: Map<string, number>): boolean {
    const S = this.S;
    if (e.peer) {
      const p = e.peer;
      if (!peerInConversation(p)) return true;
      if (p.direction === "in" && p.first) return false;
      return this.peerSpoken.has(e.ev.seq) || (p.state === "ping" && !!S.pings.get(e.ev.seq)?.told) || (p.direction === "in" && [...S.decisions.values()].some((d) => d.asker?.messageId === p.messageId));
    }
    if (e.words) return S.wordsSends.get(e.words.callId)?.state === "failed";
    if (e.decision) {
      const d = S.decisions.get(e.decision.decisionId);
      return !d || (S.retriedBy.has(d.decisionId) && !!(d.resolved || d.pending));
    }
    if (e.job && !e.job.ack) {
      const st = e.job.status;
      const task = st?.taskId ? S.tasks.get(st.taskId) : undefined;
      return !st || (!!task && !!title(task) && chipOwner.get(task.id) !== e.firstSeq && !this.notedFor(e).length);
    }
    return false;
  }
}

/** The tasks a partner line leads to: those its reply started, or the one whose report it said
 *  (D1021). */
export function aiTasks(ai: { replyTo?: number; aboutTask?: string; by?: { taskId: string } }): string[] {
  const ids = ai.replyTo ? A.S.tasksOfReply(ai.replyTo) : [];
  const own = ai.aboutTask ?? ai.by?.taskId;
  return own && !ids.includes(own) ? [...ids, own] : ids;
}

function short(ref: string) {
  return ref.length > 7 && !ref.includes("/") ? ref.slice(0, 7) : ref;
}

export const A = new AppState();
export { laneOf };

/** This device's time zone: personal-time routines follow it (D114). */
function zone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
