// Client WebSocket protocol (ClientFrame / ServerFrame) over Bun's built-in WS.
import { actOf } from "./said-since.ts";
import { isPress } from "./go-on.ts";
import { RefusedError, refuse, saidThere, type Refusal, type RefusalWay } from "@ducter/protocol/src/refusals.ts";
import { importerInstalledLine, lookInstalledLine } from "./plugins/said.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { brainNow, brainOptions } from "./brain.ts";
import { CLIENT_SHAPES, FILE_INLINE_MAX, HARNESSES, harnessName, isHarnessId, KEEP_SAID_MAX, isProactiveYesNo, PILE_GROUPS, prLink, readBack, shapeOfModel, TRY_LIVE, WATCH_LIVE } from "@ducter/protocol";
import type { ServerWebSocket } from "bun";
import { readFileSync } from "node:fs";
import type { Bodies, ClientFrame, KeepChange, ClientKind, Delivery, FileOpenError, LogEvent, MediaRef, MemCheckAnswer, MemItem, MoveRefused, OoApp, PartnerActivity, Place, ServerFrame, UndoConfirm } from "@ducter/protocol";
import type { NewTaskInput, NewTaskResult } from "./newtask.ts";
import type { CoreApi, LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import type { Decisions } from "./decisions.ts";
import { logUserMessage } from "./reply.ts";
import { talkLang } from "./lang.ts";
import { words as wordsIn, APP_ASK_MAX, keyRoutes, shareMessage, type ShareRequest } from "@ducter/protocol";

/** Said when no runner is up, in the conversation's language (a zh screen never reads it in English). */
const NO_RUNNER = { en: "Tasks can't run right now.", zh: "现在开不了任务。" };
import type { DevicesView } from "./devices.ts";
import { redactDeep } from "@ducter/protocol/src/redact.ts";
import { PROJECTED_KINDS, isActive, taskStream } from "./registry.ts";
import { briefOf, placeForRepo } from "./task-sources/index.ts";
import { sessionIndexes } from "./session-index.ts";
import { indexFrom } from "@ducter/protocol/src/session.ts";
import { machineId } from "./machine.ts";
import { isOldOp, spanText } from "@ducter/protocol/src/internal.ts";

/** D1072: a paired device's socket coming and going, in the home's log (never in tests' output). */
const clientLine = (line: string) => {
  if (process.env.NODE_ENV !== "test") console.log(`[clients] ${line}`);
};
const deviceName = (ws: ServerWebSocket<WsData>) => ws.data.device?.name || ws.data.device?.id || "a device";
import type { SettingsStore } from "./settings.ts";
import { MAX_RULES, tidyRules, placeRuleText, type RulesStore } from "./rules.ts";
import type { Loadout } from "./loadout.ts";
import type { ConnectionsStore } from "./connections.ts";
import { firstScreen, partnerScreen, starters, type FirstScreenInput } from "./first-screen.ts";
import { firstWords, lookWords } from "./first-words.ts";
import { addKey } from "./api-key.ts";
import { KEY_PROVIDER_INFO, keyProviderOf, keyWords, normalizeTag } from "@ducter/protocol";
import type { FirstFolder } from "./first-words.ts";
import type { FirstScreen, OnHand } from "@ducter/protocol";
import type { DucterBrowser } from "./browser/index.ts";
import type { LiveSink } from "./browser/live.ts";
import { profileName } from "@ducter/protocol/src/browser-profile.ts";
import { DEFAULT_PARTNER, channelOf, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { findConversation } from "./conv-find.ts";
import type { Partners } from "./partners.ts";
import { actAs } from "./acting.ts";
import { cleanRefs, liveRefs, refsFence, withRefs } from "@ducter/protocol/src/mentions.ts";
import { cleanPoints, pagePointFence } from "@ducter/protocol/src/app-point.ts";
import { cleanLineQuotes, lineQuotesFence, placeQuotes } from "@ducter/protocol/src/line-quote.ts";
import { cleanQuotes } from "@ducter/protocol/src/quote.ts";
import { onHandChange, onHandParts, type OnHandParts } from "@ducter/protocol/src/on-hand-change.ts";
import { appIdeas } from "./app-ideas.ts";

const firstOffer = (places: readonly { place: Place }[]): Place | undefined => places.find((p) => !(p.place.kind === "repo" && p.place.clone))?.place;
const samePlace = (a: Place, b: Place | undefined): boolean => !!b && a.kind === b.kind && ("device" in a ? a.device || "local" : "local") === ("device" in b ? b.device || "local" : "local") && (a.kind === "repo" ? a.repoPath === (b as typeof a).repoPath : a.kind === "folder" && a.path === (b as typeof a).path);
export interface WsData {
  live: boolean;
  /** D309: the partner whose conversation this socket shows (hello.persona); absent: the default. */
  partner?: string;
  buf: LogEvent[];
  onHandDirty: boolean;
  /** Asked for devices: gets a fresh devices frame whenever one changes. */
  devices?: boolean;
  /** D1266: the first folder New task last offered here: what an app from before sends when nobody picked one. */
  firstOffer?: Place;
  /** Asked for settings: gets a fresh settings frame whenever they change. */
  settings?: boolean;
  /** Asked for rules: gets a fresh rules frame whenever they change. */
  rules?: boolean;
  /** Asked for connections: gets a fresh connections frame whenever they change. */
  connections?: boolean;
  /** The task whose list it shows, and the list it was last sent. */
  list?: { taskId: string; sent: string };
  /** D276: asked for the chat apps: gets a fresh channels frame whenever they change. */
  channels?: boolean;
  /** D341: subscribed to 待办来源 / To-do sources. */
  sources?: boolean;
  /** D847: subscribed to the three source tiles. */
  library?: boolean;
  /** D655: subscribed to Settings › 导入 / Import and Past tasks' offer. */
  imports?: boolean;
  /** D673: subscribed to Settings › 外观和声音 / Look and sound's themes. */
  themes?: boolean;
  /** The paired device behind a remote socket (core.ts). */
  device?: { id: string; name?: string };
  /** D1072: when a paired device's socket opened, for its closing line. */
  openedAt?: number;
  /** D741: the socket came in over this computer's loopback with no device token (core.ts). */
  local?: boolean;
  /** Settles when this socket's hello is handled: frames sent right behind it wait for it. */
  greeting?: Promise<void>;
  /** What connected (hello.client); absent = an app. */
  client?: ClientKind;
  /** D284: the client reads a large frame as one binary message, its JSON gzipped (hello.gzip). */
  gzip?: boolean;
  /** D1095: the client reads On hand as changes (hello.changes), and On hand as it was last sent it. */
  changes?: boolean;
  onHandWas?: OnHandParts;
  /** D1288: it shows the land, so its On hand has it. */
  land?: boolean;
  /** D1183: the last conversation event sent to this socket in order (hello's replay, then live). */
  sentTo?: number;
  /** D1105: what the small app open here read of Ducter's, and what it said then (app id + name → its stamp). */
  appWatch?: Map<string, string>;
  /** D298: the language and zone the client said in its hello (the first words, a key's result). */
  locale?: import("@ducter/protocol").LangTag;
  tz?: string;
  /** D151: this socket's end of its live views (frames go only to the socket that opened one). */
  sink?: LiveSink;
  /** D217: this socket's end of its phone views. */
  phoneSink?: import("./android/live.ts").PhoneSink;
  /** D238: the page on the person's own phone, relaying its app (handset_hello). */
  handset?: import("./handset/index.ts").HandsetSocket;
  /** D277: this Mac app's iMessage bridge, as it last said (channel_status). */
  imessage?: "on" | "needs_permission" | "not_signed_in" | "off" | "error";
  /** D323: the Mac that bridge runs on, as the Mac app named it (its Computer Name). */
  imessageOn?: string;
  /** D293: how this socket reached the home (core reads it off the upgrade request). */
  via?: import("@ducter/protocol").DeviceVia & { url?: string };
  /**
   * D955: the address this socket's client reached the home at (its upgrade's Origin: the
   * page's own for a browser, the address dialed for the Mac app), so a browser on that device can
   * come back to it from a server's sign-in page. Absent: a client that sent none.
   */
  origin?: string;
  /** D651 (private research, 2026-11-28): an import's stream while its chunks arrive. */
  importBuf?: string;
}

// D988: a checkpoint changes what an Auto's round at work says it is doing now.
/** D1159: the way on from a task put down. */
const PUT_BACK: RefusalWay[] = [{ do: "act", action: "undrop" }];
const ON_HAND_KINDS = new Set<string>([...PROJECTED_KINDS, "phone_call", "checkpoint", "thing_link", "next_step", "wait_said"]);
/** D284: frames longer than this go gzipped to a client that asked (hello.gzip). */
const GZIP_MIN = 16 * 1024;
const REDACTED = new Set<string>(["events", "channel_history", "task_history", "task_index", "on_hand", "on_hand_change", "task_new_result", "action_result"]);
/** D390: how long a Settings frame waits on the partner's agent to list its models before giving up on pushing them. */
const BRAIN_MODELS_WAIT_MS = 30_000;
const REPLAY_FRESH = 200; // channel events replayed when hello has no cursor
const REPLAY_MAX = 5000; // cap for a cursor replay
const CHANNEL_PAGE = 300; // D509: an older page of the conversation, by default
const CHANNEL_PAGE_MAX = 2000;
const SEEN_WINDOW = 2000; // user messages (by clientId) remembered for idempotent send
const TASK_SEEN_WINDOW = 500; // task_event lines scanned for a task_send resend

const DELIVERED: Record<string, Delivery> = { turn: "prompted", steer: "steered", queue: "queued" };

export interface WsDeps {
  /** D1200: an app (not the CLI) came up on a socket. */
  opened?: () => void;
  /**
   * D293: the home's key fingerprint and its ways (sent after every welcome), and what to do when a
   * Mac app says its computer is going to sleep. Absent in tests that don't need them.
   */
  home?: { fp: string; ways(): ServerFrame & { t: "ways" }; sleeping?(device: { id: string }): void; socketsChanged?(): void; /** D1211: the key this device knew this address by before the move it asked for. */ was?(device: string | undefined): string | undefined; /** D1211: what its first screen is, if not the conversation. */ move?(): "new" | "arrived" | "leaving" | undefined };
  core: CoreApi;
  /** D627: freeze / status / unfreeze for `ducter move`; absent in tests that don't need it. */
  move?: import("@ducter/protocol").MoveControl;
  decisions: Decisions;
  runner: () => Runner | undefined;
  /** Your devices and abilities (devices.ts); absent in tests that don't need it. */
  devices?: () => DevicesView | undefined;
  /** D840 (issue #433): 出口 / Exit on one computer's card, kept on that computer. */
  exit?: () => import("./browser/exit.ts").ExitApi | undefined;
  /** D651 (private research, 2026-11-28): `ducter import`'s reader stream, appended by core's import service. */
  imports?: (data: string) => Promise<import("@ducter/protocol").ImportAnswer>;
  /** D655 (private research, 2026-11-28): Settings › 导入 / Import's one source, the offer and removal. */
  importSources?: () => import("./imports/sources.ts").ImportSources | undefined;
  /** D673 (private research, 2026-11-28) phase 1): Settings › 外观和声音 / Look and sound's installed themes. */
  themes?: () => import("./plugins/theme.ts").ThemeRuntime | undefined;
  /** D830: Settings › Plugins › Sites, public places Ducter reads (source plugins). */
  sources?: import("./plugins/source.ts").SourcesStore;
  /** D941: connector plugins (added and removed through the connections broker). */
  connectors?: import("./plugins/connector.ts").ConnectorsStore;
  /** issue #343: the person's own local ACP agents (plugin kind `agent`). */
  agentPlugins?: () => import("./plugins/agent.ts").AgentPluginRuntime | undefined;
  /** D769: a command on this home's agent PATH (Plugins' Add sheet finds agents with it; never runs one). Tests inject it. */
  agentWhich?: (cmd: string) => string | null;
  /** D772: one computer's ACP agents: the home answers itself, a worker over its socket. */
  acpAgents?: (device: string | undefined, f: import("./plugins/acp-ops.ts").AcpOp) => Promise<import("./plugins/acp-ops.ts").AcpOpAnswer & { cant?: import("@ducter/protocol").AcpDeviceCant }>;
  /** D741: `ducter plugin dev`'s local look (plugins/dev.ts). */
  pluginDev?: () => import("./plugins/dev.ts").DevLook | undefined;
  /** D347: 加一台做事的电脑 / Add a computer for tasks (lend.ts); absent in tests that don't need it. */
  lend?: () => import("./lend.ts").Lend | undefined;
  /** D205: the persona's Bridge connection (bridge-link.ts); absent in tests that don't need it. */
  bridgeLink?: import("./bridge-link.ts").BridgeLink;
  /** D494: the home's helpers as Settings › Agent 通信 shows them, and their stop and resume. */
  helpers?: { views(): import("@ducter/protocol").HelperView[]; stop(id: string): Promise<unknown>; resume(id: string): unknown };
  /** The partner's settings (settings.ts); absent in tests that don't need it. */
  settings?: SettingsStore;
  /** Your rules and who does the tasks (D89); absent in tests that don't need them. */
  rules?: RulesStore;
  /** D1086 (#782): the person's computers, so a rule for one that is gone says so on its row. */
  ruleComputers?: () => { id: string; name: string; home: boolean; aliases?: string[] }[];
  /** D413: 不用问我的 / Without asking, listed with the rules; absent in tests that don't need it. */
  standing?: import("./standing.ts").StandingStore;
  /** D965: take back an answer the stand-in gave. */
  standIn?: { undo(decisionId: string): { ok: true; again: string } | { ok: false; error: string }; kinds?(): import("@ducter/protocol").StandInKindView[]; prepared?(): import("@ducter/protocol").StandInPrepared[]; move?(kind: string, dir: "up" | "down"): { ok: true } | { ok: false; error: string } };
  /** D381: 置顶 / Pinned (pins.ts); absent in tests that don't need it. */
  pins?: import("./pins.ts").PinsStore;
  /** D405: 小应用 / Apps (apps.ts); absent in tests that don't need them. */
  apps?: import("./apps.ts").AppsStore;
  /** D1044: what a mini app reads through the home (ducter.read). */
  appReads?: import("./app-reads.ts").AppReads;
  /** D1105: how long changes gather before an open app is told to read again (tests: short). */
  appStaleMs?: number;
  loadout?: Loadout;
  /** D1159 */
  prMerges?: import("./pr-merges.ts").PrMerges;
  /** D1285: a merge was refused: what the branch holds, and what is in its way, counted again. */
  recount?: (taskId: string) => void;
  /** D390: each agent's live models (models.ts, D202): the partner's on the home, for Settings › Partner; absent in tests that don't need it. */
  models?: import("./models.ts").ModelCatalog;
  /** D288: each agent's account usage limits (account-usage.ts); absent in tests that don't need it. */
  accountUsage?: import("./account-usage.ts").AccountUsageBook;
  /** D157: Move before closing (closing.ts); absent in tests that don't need it. */
  closing?: import("./closing.ts").Closing;
  /** The user's connections (connections.ts); absent in tests that don't need it. */
  connections?: ConnectionsStore;
  /** D193: phone calls (phone.ts); absent in tests that don't need it. */
  phone?: import("./phone.ts").Phone;
  /** D218: the owner's own Android phone and SIM for calls (phone-own/). */
  ownNumber?: import("./phone-own/index.ts").OwnPhone;
  /** Work over time (D112-D114): waiters, until loops, routines; absent in tests that don't need it. */
  work?: WorkFrames;
  /** 开一个任务 / New task (D128, newtask.ts); absent in tests that don't need it. */
  newTask?: NewTaskFrames;
  /** D148: updating devices in place (updates.ts); absent in tests that don't need it. */
  updates?: () => import("./updates.ts").Updates | undefined;
  /**
   * research/244 rule 6: the update note waits for a quiet moment. Core says it now, or holds it
   * until the person is no longer in the middle of something (and not quiet hours).
   */
  sayUpdate?: (o: { lang: string; tz?: string }) => void;
  /** D156: updating the AI agents on each device (agents.ts); absent in tests that don't need it. */
  agents?: () => import("./agents.ts").AgentUpdates | undefined;
  /** D363: putting an agent on a device, signing it in there, looking again (core.ts routes it). */
  agentSetup?: (device: string, f: { action: import("@ducter/protocol").AgentSetupAction; harnesses?: string[]; harness?: string; code?: string; /** D820 */ slot?: number | "new" }) => Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }>;
  /** D366: Nowledge Mem on a computer for tasks: put its command line there, or sign it in (core.ts routes it). */
  memSetup?: (device: string, action: import("@ducter/protocol").DeviceMemAction, link?: string) => Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }>;
  /** D377: 读它们留下的记录 / 别再看了 on a computer for tasks, saved on that computer (its records_allow op). */
  recordsAllow?: (device: string, on: boolean) => Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }>;
  /** D224: 全部更新 / Update all. */
  updateAll?: () => import("./update-all.ts").UpdateAll | undefined;
  /** D169: Nowledge Mem in each device's own agents (mem-plugins.ts); absent in tests that don't need it. */
  memPlugins?: () => import("./mem-plugins.ts").MemPlugins | undefined;
  /** D375: Mem's own health on the home (Settings › 记忆). */
  memHealth?: { refresh(): Promise<void> };
  /** D228: 从外面连's guided setup (anywhere.ts). */
  anywhere?: () => import("./anywhere.ts").AnywhereCtl | undefined;
  /** D276: 聊天软件 / Chat apps (channels/); absent in tests that don't need it. */
  channels?: import("./channels/index.ts").Channels;
  /** D151: Ducter's own browser (live view, Sites); absent in tests that don't need it. */
  browser?: DucterBrowser;
  /** D214: the opened task's workbench (workbench.ts); absent in tests that don't need it. */
  workbench?: import("./workbench.ts").WbFrames;
  /** D217: Ducter's phone (用手机): install, erase, live view; absent in tests that don't need it. */
  ownPhone?: import("./android/index.ts").DucterPhone;
  /** D235: 用电脑 / Use the computer. */
  computer?: import("./computer/index.ts").ComputerUse;
  /** D238: 用这台手机 / Use this phone. */
  handsets?: import("./handset/index.ts").Handsets;
  /** D1189: which paired device a message to a partner was typed on (none: this computer). */
  typedOn?(seq: number, device: string | undefined): void;
  /** D191: 密码和银行卡 / Passwords & cards (D336; Autofill in code); absent in tests that don't need it. */
  autofill?: import("./saved/index.ts").Autofill;
  /** D539: keys copied between the person's computers (the card's Go, Settings' lists). */
  keyCopy?: import("./key-copy.ts").KeyCopy;
  bringFiles?: import("./bring-files.ts").BringFiles;
  /** D837: a teammate's ask to hand work to an Auto, and the quiet rule that takes it (the card's
   *  Always take tap, and the Auto page's 移除 / Remove). */
  teamHands?: import("./team-hands.ts").TeamHands;
  /** D893: the Auto page's 「让群里的人直接交给它…」: the channels it may connect, 连上 and 移除. */
  chatGroups?: import("./chat-groups.ts").ChatGroups;
  /** D165/D166: what Ducter notices in the accounts; absent in tests that don't need it. */
  proactive?: () => import("./proactive/engine.ts").Proactive | undefined;
  /** D388: `ducter proactive replay`: a dry engine over the last days of the real accounts. */
  replay?: (o: { days?: number; web?: boolean }) => Promise<import("@ducter/protocol").ReplayReport>;
  /** D464: `ducter proactive week`: the offers of the last weeks, counted from the Log. */
  week?: (weeks?: number) => import("@ducter/protocol").WeekReport;
  /** D829 (research/266): a Keep declared in a file: export, and adopt behind the person's Go. */
  keepSpecs?: () => import("./keep-specs.ts").KeepSpecs | undefined;
  /** D928: Autos as skills, imported and exported by `ducter auto import|export`. */
  skillAutos?: () => import("./skill-autos.ts").SkillAutos | undefined;
  /** D473: `ducter repairs`: failures and self-repairs counted from the Log. */
  repairs?: (weeks?: number) => import("@ducter/protocol").RepairReport;
  /** D588: `ducter usage`: what the tasks used over the last days, counted from the Log. */
  usage?: (o: { days?: number; tzOffsetMin?: number; top?: number }) => import("@ducter/protocol").UsageReport;
  /** D222: the person's calendars (Accounts' calendar rows, today's line, cal_pick). */
  calendar?: () => import("./calendar.ts").Calendar | undefined;
  /** D341: 待办来源 / To-do sources (task-sources/). */
  taskSources?: () => import("./task-sources/index.ts").TaskSources | undefined;
  /** D847: Settings › Accounts' three source tiles (contacts, notes, folders). */
  library?: () => import("@ducter/protocol/src/library.ts").LibraryView | undefined;
  /** D360: groups of tasks that are one piece of work (task-groups.ts). */
  taskGroups?: () => import("./task-groups.ts").TaskGroups | undefined;
  /** The list of a task with many things in it (pieces.ts). whole: the task whose list this one's news change. */
  /** D1259: the Tasks page came in front of the person or left, and a task put on its own. */
  things?: { look(who: object, on: boolean): void; apart(taskId: string, on: boolean): boolean; placed(taskIds: readonly string[]): void; put(taskIds: readonly string[]): void };
  land?: { of(o: OnHand): import("@ducter/protocol").LandView; opened(): void };

  taskList?: { of(taskId: string): import("@ducter/protocol").TaskListView | undefined; whole(taskId: string): string; visit(taskId: string): void; /** How the work stands changed with no line of the Log: a wait ran out, its computer went. */ onRest(fn: () => void): () => void; act(taskId: string, op: "off" | "on" | "good" | "again" | "rest", id?: string): boolean | Promise<boolean>; /** The person's change on 说好的 / What we agreed (agreed.ts), or their answer to a line Ducter suggests. */ agreed(taskId: string, op: "edit" | "yes" | "no" | "both", o: { id?: string; text?: string; clientId?: string }): boolean };
  /** D966: the person's sidebar of Tasks. */
  sidebar?: import("./sidebar.ts").Sidebar;
  /** D1137: after a group changed: a pin whose group holds one task or none is that task's again. */
  settlePins?: () => Promise<void>;
  /** D1099: the person said a task is still going, or finished. */
  going?: (taskId: string, on: boolean) => void;
  /** D1161: a task's own session in the person's terminal. */
  inTerminal?: import("./in-terminal.ts").InTerminal;
  /** D454: 移走 / Remove, finished cards taken off On hand. */
  onHandAway?: import("./onhand-away.ts").OnHandAway;
  /** D285: 做过的事 / Past tasks (past.ts); absent in tests that don't need it. */
  /** D309: 伙伴们 / Partners (partners.ts); absent in tests that don't need them. */
  partners?: Partners;
  /** D1280: notes that Tasks was opened (tasks-opened.ts). */
  tasksOpened?: (face: "list") => void;
  /** #374: validated local custom clay figures under <dataDir>/figures/. */
  customFigures?: import("./partner-kit.ts").CustomFigures;
  /** D486: removes another partner (core's: its session ends too); absent: partners.remove alone. */
  removePartner?: (id: string) => { ok: true } | { ok: false; error: import("./partners.ts").PartnerError };
  past?: import("./past.ts").Past & { marks: import("./past.ts").Marks; persona: () => string; ongoing?: import("./ongoing.ts").Ongoing; /** D511 */ keeps?: import("./keeps.ts").Keeps; outside?: import("./outside.ts").Outside; /** D809 */ handovers?: import("./handovers.ts").Handovers; made?: import("./made.ts").Made; redo?: import("./redo.ts").Redo; /** D890: an Auto's Ready check */ ready?: () => import("./auto-ready.ts").AutoReadies | undefined };
  /** D534: @ and / in the composers (mentions.ts); absent in tests that don't need them. */
  mentions?: import("./mentions.ts").Mentions;
  /** D300: 替你做过的 / Done for you (did.ts); absent in tests that don't need it. */
  did?: import("./did.ts").Did;
  /**
   * D298: the partner's first words, said once when an app first opens a fresh conversation;
   * projects: the person's recent folders from their own agents' records (local-agents/), read
   * only while settings.localAgents() is on. Absent: no first words (tests that don't need them).
   */
  firstWords?: {
    projects: () => FirstFolder[];
    home?: string;
    /** D327: the agents that wrote records here in the last 14 days, by their files' times alone (nothing in them read). */
    has?: () => import("./local-agents/index.ts").LocalAgent[];
    /** D327: the home's own name, said where the records were read. */
    computer?: () => string | undefined;
    /** D327: drop every summary read so far (looking turned off). */
    forget?: () => void;
  };
  /** D332: the AI agents the person runs themselves here (their records, by file times alone); [] when not looking. */
  ownAgents?: () => import("./local-agents/index.ts").LocalAgent[];
  /** D298: pasted API keys (api-key.ts): where they are kept, and the network and agent seams for tests. */
  keys?: { dataDir: string; fetch?: typeof fetch; canRun?: (h: import("@ducter/protocol").HarnessId) => boolean; /** D440: put the agent a key needs on the home (pi, into its tools folder). */ prepare?: (h: import("@ducter/protocol").HarnessId) => Promise<boolean>; /** D440: tests: the home's time zone. */ tz?: () => string | undefined };
  batchMs?: number;
}

/** What the New task frames do (core.ts wires them to newtask.ts). */
export interface NewTaskFrames {
  open(input: NewTaskInput): Promise<NewTaskResult>;
placeOf?(words: string, device?: string): Promise<import("@ducter/protocol").PlaceChoice | undefined>;
  /** D1266: a repository's copy on one computer; undefined: none there. */
  placeOfRepo?(repo: string, device: string): Promise<import("@ducter/protocol").Place | undefined>;
  changePlace?(taskId: string, place: Place): Promise<{ ok: boolean; message?: string }>;
  options(place?: Place): Promise<Omit<Extract<ServerFrame, { t: "task_new_options" }>, "t">>;
  /** D186: add a folder as a project; absent where projects aren't kept. device (D197): a worker it is on. */
  addProject?(path: string, device?: string): Promise<Omit<Extract<ServerFrame, { t: "project_add_result" }>, "t" | "clientId">>;
  /** D203: a folder's subfolders on that computer (the home's own without device). */
  browse?(device: string | undefined, path: string | undefined): Promise<Omit<Extract<ServerFrame, { t: "folder_browse_result" }>, "t" | "clientId" | "device">>;
  /** D204: clone a Git address on that computer (the home's own without device) and add it as a project. */
  clone?(device: string | undefined, address: string): Promise<Omit<Extract<ServerFrame, { t: "project_clone_result" }>, "t" | "clientId" | "device">>;
  /** D272: make a folder in that computer's Ducter folder and add it as a project. */
  newFolder?(device: string | undefined, name: string): Promise<Omit<Extract<ServerFrame, { t: "project_new_result" }>, "t" | "clientId" | "device">>;
  /** D204: move that computer's Ducter folder to the path the person chose. */
  changeFolder?(device: string | undefined, path: string): Promise<Omit<Extract<ServerFrame, { t: "folder_change_result" }>, "t" | "clientId" | "device">>;
  /** D272: a GitHub sign-in step on that computer (git-login.ts); wait: the end of the one in flight. */
  gitLogin?(device: string | undefined, action: "status" | "start" | "wait" | "token" | "cancel", token?: string): Promise<import("@ducter/protocol").GitLoginState>;
  /** D345: put gh on the home (each step through onState); ends signed_out when it is there, else why not. */
  ghInstall?(onState: (s: import("@ducter/protocol").GitLoginState) => void): Promise<import("@ducter/protocol").GitLoginState>;
}

/** What the client frames for work over time do (core.ts wires them to waiters, untils, routines). */
export interface WorkFrames {
  zone(tz: string): void;
  /** handoff (D297): a limit wait's task goes to another agent now. */
  waiter(waiterId: string, action: "look" | "cancel" | "rearm" | "handoff"): Promise<boolean>;
  routine(routineId: string, action: "pause" | "resume" | "end"): boolean | Promise<boolean>;
  until(taskId: string, action: "stop"): boolean;
  /** D931: the person opened an Auto's page (keepId) or a task (one of its rounds): what it reported is read. */
  seen?(of: { keepId?: string; taskId?: string }): void;
  /** D633: the person's end (结束任务, 不用跟了, keep_change stop): finished → done, at work → put down. */
  end?(taskId: string): Promise<import("./end-task.ts").EndTaskOutcome>;
}

/** Drops living_msg revisions that a later event in the same batch supersedes. */
export function dropSuperseded(events: LogEvent[]): LogEvent[] {
  const replaced = new Set(events.map((e) => e.supersedes).filter((s) => s != null));
  return events.filter((e) => !replaced.has(e.seq));
}

/**
 * D509: a page of the conversation before `beforeSeq`, oldest first, and whether older events remain.
 * What a newer event superseded is left out: a revision inside the page, and the page's newest
 * living message when the first one after the page revised it (one message is open at a time per
 * conversation, so its next revision is the next living message there).
 */
export function channelPage(log: Pick<LogStore, "read">, stream: string, beforeSeq: number, limit = CHANNEL_PAGE): { events: LogEvent[]; more: boolean } {
  const n = Math.max(1, Math.min(Math.floor(limit) || CHANNEL_PAGE, CHANNEL_PAGE_MAX));
  const page = log.read({ stream, beforeSeq, limit: n + 1 });
  const more = page.length > n;
  let events = dropSuperseded(more ? page.slice(1) : page);
  const next = log.read({ stream, fromSeq: beforeSeq, limit: 1, kinds: ["living_msg"] })[0];
  if (next?.supersedes != null) events = events.filter((e) => e.seq !== next.supersedes);
  return { events, more };
}

/**
 * D638: pile_hand is answered at once and may be sent twice (the phone's outbox after a drop
 * whose answer was lost). One clientId is one hand-over: a second copy gets the first answer back,
 * never a second group.
 */
const HAND_REPLIES = new Map<string, ServerFrame>();
const HAND_REPLIES_MAX = 100;

/** D1160: how long a message waits for its quoted lines to be read again where the files are. */
const LINE_PLACE_MS = 4_000;
/** What comes in time, else undefined (the work goes on by itself). */
const soon = async <T>(p: Promise<T>, ms: number): Promise<T | undefined> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((res) => (timer = setTimeout(() => res(undefined), ms)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
};

export function createWsHandler(deps: WsDeps) {
  /** A workbench read as its answer, or its error thrown. */
  const wbAnswer = async (taskId: string, req: import("@ducter/protocol/src/workbench.ts").WbRequest) => {
    const a = await deps.workbench?.handle(taskId, req);
    if (!a?.ok) throw { error: a?.error ?? "unsupported" };
    return a.answer;
  };
  const { core, decisions } = deps;
  const noRunnerLine = () => wordsIn(NO_RUNNER, talkLang(deps.settings, core.log));
  /** D206: the refs for the ids a client sent (throws on one the home doesn't hold). */
  const mediaOf = (ids: unknown): MediaRef[] => {
    if (ids === undefined || ids === null || (Array.isArray(ids) && !ids.length)) return [];
    if (!core.media) throw new Error("Pictures and files can't be sent here.");
    return (core.media as unknown as { refs(ids: unknown): MediaRef[] }).refs(ids);
  };
  const { log, tasks } = core;
  const sockets = new Set<ServerWebSocket<WsData>>();
  // Set by stop(). Work started before it (a frame awaiting a probe) may land after the Log and the
  // devices database are closed: it is dropped quietly, never left to reject unhandled.
  let stopped = false;
  /** A background push's failure: said while the home runs, silent once it stopped. */
  const pushFailed = (what: string) => (err: unknown) => {
    if (!stopped) console.warn(`[ws] ${what}:`, (err as Error).message);
  };
  // D320: each opened task's session index, kept as the Log grows.
  const indexes = sessionIndexes(log);
  const batchMs = deps.batchMs ?? 50;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;

  // What the Log holds goes out with every key in it hidden (D152): the Log keeps them (a task
  // needs the key it was given), no client ever shows one. The frames that carry Log text: events,
  // a task's history, On hand (titles, reports, questions).
  // D242: and with every media ref signed afresh: a client gets keys that open for about a day,
  // whatever key the Log kept.
  const fresh = <T>(v: T): T => (core.media?.fresh ? core.media.fresh(v) : v);
  const opConnects = new WeakMap<object, number>(); // D1156: which of a client's own connects to 1Password is its latest
  /** D1095: one On hand's parts, made once for every window it goes to. */
  const parts = new WeakMap<OnHand, OnHandParts>();
  const partsOf = (o: OnHand) => {
    let p = parts.get(o);
    if (!p) parts.set(o, (p = onHandParts(o)));
    return p;
  };
  const send = (ws: ServerWebSocket<WsData>, f: ServerFrame) => {
    if (f.t === "on_hand") {
      const { onHand } = f;
      const land = ws.data.land ? deps.land?.of(onHand) : undefined; // D1288
      if (land) f = { t: "on_hand", onHand: { ...onHand, land } };
      if (ws.data.changes) {
        const was = ws.data.onHandWas, all = partsOf(onHand);
        const now = (ws.data.onHandWas = land ? { ...all, keys: new Map(all.keys).set("land", JSON.stringify(land)) } : all);
        if (was) f = onHandChange(f.onHand, was, now);
      }
    }
    const s = JSON.stringify(fresh(REDACTED.has(f.t) ? redactDeep(f) : f));
    // D284: a task's history over a slow link (a VPS behind a tunnel) is mostly tool output that
    // gzips several times over; a client that asked for it gets a large frame gzipped.
    if (ws.data.gzip && s.length > GZIP_MIN) ws.sendBinary(Bun.gzipSync(Buffer.from(s)));
    else ws.send(s);
  };

  /** D1183: a socket's waiting live events, saying what its conversation was sent through before them. */
  const sendBuf = (ws: ServerWebSocket<WsData>) => {
    const events = ws.data.buf.splice(0);
    const prev = ws.data.sentTo ?? 0;
    for (const e of events) if (e.stream === "channel") ws.data.sentTo = Math.max(ws.data.sentTo ?? 0, e.seq);
    send(ws, { t: "events", events, prev });
  };

  /** D285, D966, D1099: a task's marks changed (a window's menu, D1105: an app's act): kept, and every window told. */
  function markTask(taskId: string, patch: import("@ducter/protocol").PastMarkPatch, card: import("@ducter/protocol").TaskCard | undefined, routine = false) {
    const past = deps.past!;
    const mark = past.marks.set(card?.persona ?? past.persona(), taskId, patch);
    if (card && typeof patch.going === "boolean") deps.going?.(taskId, patch.going); // D1099
    // D966: the star is the sidebar's pin (one fact): starring pins it, unstarring unpins it.
    if (card && typeof patch.starred === "boolean") deps.sidebar?.change({ t: "sidebar", op: patch.starred ? "pin" : "unpin", ref: { kind: "task", id: taskId } });
    // Every window: the card here, the same task's title in On hand and the task's head.
    for (const s of sockets) if (s.data.live && s.data.client !== "cli") send(s, { t: "past_marked", taskId, mark: mark ?? null });
    if (routine) return ongoingChanged();
    for (const s of sockets) if (s.data.live) s.data.onHandDirty = true;
    if (!flushTimer) flushTimer = setTimeout(flush, batchMs);
  }

  // D1105: a small app that read something of Ducter's hears once when it is no longer so, and reads
  // again (which arms it again; an app that closed doesn't, so nothing is kept for it). Looked at at
  // most once a second, and only while an app that read something is open.
  let staleTimer: ReturnType<typeof setTimeout> | undefined;
  const lookStale = () => {
    if (staleTimer || !deps.appReads || ![...sockets].some((s) => s.data.appWatch?.size)) return;
    staleTimer = setTimeout(() => {
      staleTimer = undefined;
      const now = new Map<string, string>();
      for (const s of sockets) {
        const by = new Map<string, string[]>();
        for (const [key, was] of s.data.appWatch ?? []) {
          const [id, name] = key.split("\n") as [string, string];
          if (!now.has(key)) now.set(key, deps.appReads!.stamp(id, name));
          if (now.get(key) === was) continue;
          s.data.appWatch!.delete(key);
          by.set(id, [...(by.get(id) ?? []), name]);
        }
        for (const [id, names] of by) send(s, { t: "app_stale", id, names });
      }
    }, deps.appStaleMs ?? 1000);
  };

  const flush = () => {
    flushTimer = undefined;
    lookStale();
    // D952: one On hand per flush for every window that needs it (it is the same for
    // all of them), never one per window.
    let onHand: OnHand | undefined;
    for (const ws of sockets) {
      if (!ws.data.live) continue;
      if (ws.data.buf.length) sendBuf(ws);
      if (ws.data.onHandDirty) {
        ws.data.onHandDirty = false;
        send(ws, { t: "on_hand", onHand: (onHand ??= tasks.onHand()) });
      }
    }
  };

  // Devices: subscribers get a fresh frame on every change; a socket that comes or goes changes
  // who is connected (Reach), so it is a change too.
  const devicesView = () => deps.devices?.();
  const pushDevices = async () => {
    const v = devicesView();
    if (!v) return;
    const subs = [...sockets].filter((ws) => ws.data.devices);
    if (!subs.length) return;
    const frame = await v.frame();
    for (const ws of subs) if (sockets.has(ws)) send(ws, frame);
  };
  let offDevices: (() => void) | undefined;
  const watchDevices = () => {
    if (offDevices) return;
    const v = devicesView();
    if (v)
      offDevices = v.onChange(() => {
        void pushDevices().catch(pushFailed("devices"));
        // A sign-in on the home can change what the partner thinks with (brainNow).
        const subs = [...sockets].filter((ws) => ws.data.settings);
        if (subs.length && deps.settings) pushSettings(subs);
      });
  };

  // D390: the partner's agent's live list on the home, read while Settings is open. The catalog
  // answers from what it holds while the list is fresh, so a frame built from a landed list doesn't
  // ask again; a list that differs from what the frame showed pushes one more frame to every
  // subscriber.
  const brainReading = new Set<string>();
  const modelsKey = (l: { id: string; label: string }[] | undefined) => (l ?? []).map((m) => `${m.id}=${m.label}`).join("|");
  const refreshBrainModels = (harness: string) => {
    const cat = deps.models;
    if (!cat?.peek || brainReading.has(harness)) return;
    const had = modelsKey(cat.peek("local", harness));
    brainReading.add(harness);
    void cat
      .get("local", harness, BRAIN_MODELS_WAIT_MS)
      .then(async (list) => {
        if (!list?.length || modelsKey(list) === had) return;
        const subs = [...sockets].filter((ws) => ws.data.settings);
        if (!subs.length || !deps.settings) return;
        const f = await settingsFrame();
        subs.forEach((ws) => sockets.has(ws) && send(ws, f));
      })
      .catch(pushFailed("brain models"))
      .finally(() => brainReading.delete(harness));
  };
  // Settings: every subscriber gets a fresh frame on every change (another window, the phone).
  const settingsFrame = async (forgot?: { seq: number; how: "mem" | "hidden" }, corrected?: { seq: number; how: "mem" | "here" }): Promise<ServerFrame> => {
    const v = await deps.settings!.view();
    // D150: the brain actually in use (core's Codex-only fallback included), so no client claims one
    // the home doesn't have.
    const home = devicesView() ? (await devicesView()!.frame()).devices.find((d) => d.home)?.harnesses : undefined;
    // D390: the partner's models from its agent's live list on the home, as last read (no wait);
    // a read under way, or one the list is due for, pushes a fresh frame when it lands with news.
    const held = brainNow(v.settings.brain, deps.settings!.brainChosen(), home, (h) => deps.models?.peek?.("local", h), deps.core.brainHold?.now());
    // D449: on a free key, the day's readout (only then).
    const budget = deps.core.freeBudget?.view?.();
    const now = budget ? { ...held, budget } : held;
    refreshBrainModels(now.harness);
    const bridge = await deps.bridgeLink?.view().catch(() => undefined);
    const own = deps.ownAgents?.() ?? [];
    const helpers = deps.helpers?.views() ?? [];
    // D536: with more than one partner, what each one's own 想事情用 picker may offer.
    const many = (deps.partners?.list().length ?? 1) > 1;
    const options = many ? brainOptions(home, (h) => deps.models?.peek?.("local", h)) : [];
    if (many) for (const o of options) if (o.harness !== now.harness) refreshBrainModels(o.harness);
    return { t: "settings", ...v, brainNow: now, ...(options.length ? { brainOptions: options } : {}),...(forgot ? { forgot } : {}), ...(corrected ? { corrected } : {}), ...(bridge ? { bridge } : {}), ...(own.length ? { ownAgents: own } : {}), ...(helpers.length ? { helpers } : {}) };
  };
  /** A fresh settings frame to these subscribers, from a change rather than a frame they sent. */
  const pushSettings = (subs: ServerWebSocket<WsData>[]) => {
    if (stopped) return;
    void settingsFrame()
      .then((f) => subs.forEach((ws) => !stopped && sockets.has(ws) && send(ws, f)))
      .catch(pushFailed("settings"));
  };
  const offSettings = deps.settings?.onChange(() => {
    const subs = [...sockets].filter((ws) => ws.data.settings);
    if (subs.length) pushSettings(subs);
  });
  // D669 (#4): an undo Mem refused, whoever asked (the tap or 别记这个 said): every window
  // draws it in the failed ink on that Noted line, not only the socket that tapped.
  const offUndoFailed = deps.settings?.onUndoFailed?.((seq) => {
    const subs = [...sockets].filter((ws) => ws.data.settings);
    if (!subs.length) return;
    void settingsFrame()
      .then((f) => subs.forEach((ws) => !stopped && sockets.has(ws) && send(ws, { ...f, undid: { seq, ok: false } } as ServerFrame)))
      .catch(pushFailed("settings"));
  });
  // D435: the partner's own agent held, back, or its time came: Settings › Partner and the header say so.
  const offBrainHold = deps.core.brainHold?.onChange(() => {
    const subs = [...sockets].filter((ws) => ws.data.settings);
    if (subs.length) pushSettings(subs);
    // research/264 finding 5: an agent signed in (not only a pasted key) makes the home able to
    // think: every app's first screen hears it, so the key card and the hello's blind line go.
    if (!noBrain()) refreshFirstScreens();
  });
  // D449: a free key's count moved (or its day came back): the readout follows, at most every few seconds.
  let budgetPush: ReturnType<typeof setTimeout> | undefined;
  const offBudget = deps.core.freeBudget?.onChange?.(() => {
    if (budgetPush) return;
    budgetPush = setTimeout(() => {
      budgetPush = undefined;
      const subs = [...sockets].filter((ws) => ws.data.settings);
      if (subs.length) pushSettings(subs);
    }, 3000);
    (budgetPush as { unref?: () => void }).unref?.();
  });
  // D372: with the built-in default per kind of work (a probe that fails leaves them out).
  const rulesFrame = async (): Promise<ServerFrame> => {
    const defaults = (await deps.loadout?.defaults().catch(() => undefined)) ?? [];
    const standing = deps.standing?.list() ?? [];
    const nevers = deps.connections?.nevers() ?? [];
    return { t: "rules", rules: tidyRules(deps.rules!.list(), deps.ruleComputers?.()), max: MAX_RULES, ...(defaults.length ? { defaults } : {}), ...(standing.length ? { standing } : {}), ...(nevers.length ? { nevers } : {}) };
  };
  // D381: the pinned blocks go to every socket on the default conversation, after the welcome and on
  // each change (a tap on any device, the partner changing one, a tick).
  const pinsFrame = (refused?: "full" | "gone" | "kind"): ServerFrame => ({ t: "pins", pins: deps.pins!.list(), ...(refused ? { refused } : {}) });
  // D830: the Sites shelf hears every install and removal (a rare change: every live socket).
  const offSourcePlugins = deps.sources?.onChange(() => {
    const f: ServerFrame = { t: "source_plugins", rows: deps.sources!.rows() };
    for (const ws of sockets) if (ws.data.live) send(ws, f);
  });
  const offPins = deps.pins?.onChange(() => {
    const f = pinsFrame();
    for (const ws of sockets) if (ws.data.live && !ws.data.partner) send(ws, f);
  });
  // D405: the apps list goes with the pins (default conversation), and a key an app or the partner
  // wrote reaches every device that may have it open.
  const appsPersona = () => deps.past?.persona() ?? "";
  // D1032 (#739): one Your apps for the home. An app is the home's when the default made it or a
  // partner that is still here did; its ask and its changes go to and from that partner.
  const homeApp = (m: { persona: string } | undefined): boolean => !!m && (m.persona === appsPersona() || (m.persona !== DEFAULT_PARTNER && !!deps.partners?.get(m.persona)));
  const makerStream = (m: { persona: string }): string | undefined => (m.persona === appsPersona() ? undefined : channelOf(m.persona));
  // D410: an empty shelf comes with up to three first ideas from what the home noted (a trip coming up).
  const appsFrame = (): ServerFrame => {
    const apps = deps.apps!.all().filter(homeApp);
    if (apps.length) return { t: "apps", apps };
    const p = deps.proactive?.();
    return { t: "apps", apps, ideas: appIdeas(p?.ledger.all() ?? [], Date.now(), p?.clientZone()) };
  };
  const offApps = deps.apps?.onChange((c) => {
    if (c.kind === "give") return; // its list frame went with it
    const f: ServerFrame = c.kind === "list" ? appsFrame() : { t: "app_data", id: c.id, key: c.key, value: c.value, by: c.by };
    for (const ws of sockets) if (ws.data.live && !ws.data.partner) send(ws, f);
  });
  const pushRules = () => {
    if (stopped) return;
    void rulesFrame()
      .then((f) => {
        for (const ws of sockets) if (!stopped && ws.data.rules) send(ws, f);
      })
      .catch(pushFailed("rules"));
  };
  const offRules = deps.rules?.onChange(pushRules);
  const offStanding = deps.standing?.onChange(pushRules);
  // Connections: same pattern. The frame never carries a token.
  const connectionsFrame = (): ServerFrame => {
    const p = deps.proactive?.();
    const cal = deps.calendar?.();
    const list = deps.connections!.view().map((c) => {
      let look = p?.look(c.id);
      // D222: a calendar account's tile carries its calendars and which it reads.
      if (look && cal)
        look = {
          ...look,
          apps: look.apps.map((w) => {
            if (!/calendar/.test(w.service)) return w;
            const rows = cal.rows({ connectionId: c.id, service: w.service, account: deps.connections!.apps(c.id).find((a) => a.service === w.service && (a.label ?? a.account) === w.account)?.account, label: w.account });
            return rows ? { ...w, calendars: rows } : w;
          }),
        };
      const phone = deps.phone?.view(c.id);
      return { ...c, ...(look ? { look } : {}), ...(phone ? { phone } : {}) };
    });
    const own = deps.ownNumber?.view();
    return { t: "connections", connections: list, oo: deps.connections!.oo(), ...(own ? { ownPhone: own } : {}) };
  };
  const offConnections = deps.connections?.onChange(() => {
    for (const ws of sockets) if (ws.data.connections) send(ws, connectionsFrame());
  });
  // D222: the calendar module is made after this handler; subscribe on the first Accounts frame.
  let offCalendar: (() => void) | undefined;
  const watchCal = () => {
    if (offCalendar) return;
    offCalendar = deps.calendar?.()?.onChange(() => {
      for (const ws of sockets) if (ws.data.connections) send(ws, connectionsFrame());
    });
  };
  // D323: which Macs carry iMessage now (a Mac app's bridge that isn't off), for every Chat apps
  // page: the person's own Mac and the web say "on, at the Mac mini" instead of offering a setup.
  const imessageCarriers = (me: ServerWebSocket<WsData>) => {
    const out: { computer: string; state: Exclude<NonNullable<WsData["imessage"]>, "off">; here?: true }[] = [];
    for (const s of sockets) {
      const st = s.data.imessage;
      if (!st || st === "off") continue;
      const computer = s.data.imessageOn ?? "";
      const here = s === me;
      const same = computer ? out.find((c) => c.computer === computer) : undefined;
      if (same) {
        if (here) same.here = true;
        if (st === "on") same.state = "on";
        continue;
      }
      out.push({ computer, state: st, ...(here ? { here: true as const } : {}) });
    }
    return out;
  };
  const channelsFrame = (ws: ServerWebSocket<WsData>) => {
    const f = deps.channels!.frame();
    const im = imessageCarriers(ws);
    return im.length ? { ...f, imessage: im } : f;
  };
  const channelsChanged = () => {
    if (!deps.channels) return;
    for (const ws of sockets) if (ws.data.channels) send(ws, channelsFrame(ws));
  };
  // D276: 聊天软件 / Chat apps: every subscriber gets a fresh frame on every change.
  const offChannels = deps.channels?.onChange(channelsChanged);
  // D655 (private research, 2026-11-28): Settings › 导入 / Import: subscribed on its first frame.
  let offImports: (() => void) | undefined;
  const importsChanged = () => {
    const imp = deps.importSources?.();
    if (!imp) return;
    const v = imp.view();
    for (const ws of sockets) if (ws.data.imports) send(ws, { t: "imports", ...v });
  };
  const watchImports = () => {
    if (offImports) return;
    offImports = deps.importSources?.()?.onChange(importsChanged);
    if (offImports) for (const ws of sockets) if (ws.data.imports) send(ws, { t: "imports", ...deps.importSources!()!.view() });
  };
  // D673 (private research, 2026-11-28) phase 1): Settings › 外观和声音 / Look and sound's themes.
  let offThemes: (() => void) | undefined;
  const themesChanged = () => {
    const th = deps.themes?.();
    if (!th) return;
    for (const ws of sockets) if (ws.data.themes) send(ws, { t: "themes", ...th.view() });
  };
  const watchThemes = () => {
    if (offThemes) return;
    offThemes = deps.themes?.()?.onChange(themesChanged);
    if (offThemes) for (const ws of sockets) if (ws.data.themes) send(ws, { t: "themes", ...deps.themes!()!.view() });
  };
  // D341: 待办来源 / To-do sources: made after this handler; subscribed on the first sources frame.
  let offSources: (() => void) | undefined;
  const sourcesChanged = () => {
    const ts = deps.taskSources?.();
    if (!ts) return;
    const v = ts.view();
    for (const ws of sockets) if (ws.data.sources) send(ws, { t: "sources", ...v });
  };
  /** D847: the three tiles' view, to every socket that asked (a refresh, a folder added or removed). */
  const libraryChanged = () => {
    const v = deps.library?.();
    if (!v) return;
    for (const ws of sockets) if (ws.data.library) send(ws, { t: "library", ...v });
  };
  // D218: the own-number card follows the phone (plugged in, allowed, the test call, a live call).
  let ownTimer: ReturnType<typeof setTimeout> | undefined;
  const offOwn = deps.ownNumber?.onChange(() => {
    if (ownTimer || !deps.connections) return;
    ownTimer = setTimeout(() => {
      ownTimer = undefined;
      for (const ws of sockets) if (ws.data.connections) send(ws, connectionsFrame());
    }, 150);
  });
  // While Settings › Accounts is open somewhere, look for the phone every few seconds (plugging it
  // in, tapping Allow on it), so the card moves on by itself.
  let ownScan: ReturnType<typeof setInterval> | undefined;
  const watchOwn = () => {
    if (ownScan || !deps.ownNumber) return;
    void deps.ownNumber.scan().catch(() => undefined);
    ownScan = setInterval(() => {
      if (![...sockets].some((ws) => ws.data.connections)) return void (clearInterval(ownScan), (ownScan = undefined));
      void deps.ownNumber!.scan().catch(() => undefined);
    }, 4000);
  };
  // D193: the device sign-in: every socket that has Settings › Accounts open sees the code and the end.
  const offSignIn = deps.connections?.onSignIn((signIn) => {
    for (const ws of sockets) if (ws.data.connections) send(ws, { t: "connection_signin", signIn });
    if (signIn.state === "done") for (const ws of sockets) if (ws.data.connections) send(ws, connectionsFrame());
  });
  // D166: a look, a find or a tile changes the card's status line: coalesced to one frame.
  let lookTimer: ReturnType<typeof setTimeout> | undefined;
  let offLook: (() => void) | undefined;
  const watchLook = () => {
    if (offLook) return;
    const p = deps.proactive?.();
    if (p)
      offLook = p.onChange(() => {
        if (lookTimer) return;
        lookTimer = setTimeout(() => {
          lookTimer = undefined;
          for (const ws of sockets) if (ws.data.connections) send(ws, connectionsFrame());
        }, 250);
      });
  };
  // Memory_noted lines change the noted list: subscribers hear about it too.
  // D967: the stand-in's kinds and ready answers, pushed when it keeps or scores a verdict or a kind moves.
  const standInFrame = (): ServerFrame => ({ t: "standin", kinds: deps.standIn?.kinds?.() ?? [], prepared: deps.standIn?.prepared?.() ?? [] });
  const offStandIn = log.subscribe((e) => {
    if (e.stream !== "standin" && !(e.kind === "decision_resolved" || e.kind === "decision")) return;
    if (!deps.standIn?.kinds || stopped) return;
    if (e.stream !== "standin" && !deps.standIn.prepared?.().length) return;
    const f = standInFrame();
    for (const ws of sockets) if (ws.data.live && !ws.data.partner) send(ws, f);
  });
  const sendList = (ws: ServerWebSocket<WsData>) => {
    const l = ws.data.list;
    if (!l) return;
    const list = deps.taskList?.of(l.taskId);
    const sent = JSON.stringify(list) ?? "none";
    if (sent === l.sent) return;
    l.sent = sent;
    send(ws, { t: "task_list", taskId: l.taskId, ...(list ? { list } : {}) });
  };
  const listDue = new Set<string>();
  const offRest = deps.taskList?.onRest(() => stopped || [...sockets].forEach(sendList));
  const offLists = log.subscribe((e) => {
    if (!deps.taskList || stopped || !["pieces", "task_state", "decision", "decision_resolved", "waiter", "said_read", "agreed"].includes(e.kind) && !(e.kind === "task_event" && typeof ((e.body as Bodies["task_event"]).raw as { readPage?: unknown } | undefined)?.readPage === "string")) return;
    const taskId = (e.body as { taskId?: string }).taskId;
    const shows = [...sockets].some((ws) => ws.data.list && (!taskId || ws.data.list.taskId === taskId || ws.data.list.taskId === deps.taskList!.whole(taskId)));
    if (!shows || listDue.size) return;
    listDue.add("due");
    queueMicrotask(() => (listDue.clear(), stopped || [...sockets].forEach(sendList)));
  });
  const offNoted = log.subscribe((e) => {
    if (e.kind !== "memory_noted" || !deps.settings) return;
    const subs = [...sockets].filter((ws) => ws.data.settings);
    if (subs.length) pushSettings(subs);
  });

  // Idempotent send: <stream>|<clientId> -> seq of its user_msg. Seeded from the Log's recent
  // window across all partner channels, so a resend after a restart is recognised per partner
  // without a clientId on one partner ever swallowing a send on another.
  const seen = new Map<string, number>();
  const seenKey = (stream: string, clientId: string) => `${stream}|${clientId}`;
  const remember = (stream: string, clientId: string | undefined, seq: number) => {
    if (!clientId) return;
    const key = seenKey(stream, clientId);
    if (seen.has(key)) return;
    seen.set(key, seq);
    if (seen.size > SEEN_WINDOW) seen.delete(seen.keys().next().value!);
  };
  for (const e of log.read({ kinds: ["user_msg"], limit: SEEN_WINDOW }))
    remember(e.stream, (e.body as Bodies["user_msg"]).clientId, e.seq);
  // task_new results by clientId (D128): a resend opens nothing twice. In memory, recent only.
  const newTaskSeen = new Map<string, Promise<NewTaskResult>>();
  // D204: a clone in flight by clientId: a resend (the socket came back) waits for the same one.
  const cloneSeen = new Map<string, Promise<Omit<Extract<ServerFrame, { t: "project_clone_result" }>, "t" | "clientId" | "device">>>();
  // task_send ids being delivered right now (the runner logs them after it awaits the session).
  const taskSending = new Map<string, Promise<Delivery>>();
  /** D1160: a message whose quotes or references are still being looked at holds the task's later ones: said in the order sent. */
  const taskQueue = new Map<string, Promise<unknown>>();
  /** The task_event a task_send with this clientId already logged, if any (recent window). */
  const loggedTaskSend = (taskId: string, clientId: string) =>
    log
      .read({ stream: taskStream(taskId), kinds: ["task_event"], limit: TASK_SEEN_WINDOW })
      .find((e) => (e.body as Bodies["task_event"]).clientId === clientId);

  /**
   * D309: an event as this socket sees it: a conversation only when it is the partner the socket
   * shows (as "channel"), another partner's never; everything else (tasks, On hand) as it is.
   */
  const forSocket = (ws: ServerWebSocket<WsData>, e: LogEvent): LogEvent | undefined => {
    const of = partnerOfStream(e.stream);
    if (of === undefined) return e;
    if (of !== (ws.data.partner ?? DEFAULT_PARTNER)) return undefined;
    return e.stream === "channel" ? e : { ...e, stream: "channel" };
  };
  // D513: with more than one partner, each carries the last thing said in its conversation, for the
  // person's list of partners (this socket is the person's; no partner's own turn ever sees it).
  const partnersList = () => {
    const ps = deps.partners?.list() ?? [];
    if (ps.length < 2 || !deps.partners?.last) return ps;
    return ps.map((p) => {
      const last = deps.partners!.last(p.id);
      // #407: the quiet dot's fact, kept per conversation (never a count).
      const unread = deps.partners!.unread?.(p.id) === true;
      return last || unread ? { ...p, ...(last ? { last } : {}), ...(unread ? { unread } : {}) } : p;
    });
  };
  const partnersFrame = (ws: ServerWebSocket<WsData>): ServerFrame & { t: "partners" } => {
    const figs = deps.customFigures?.list();
    return { t: "partners", partners: partnersList(), shown: ws.data.partner ?? DEFAULT_PARTNER, ...(figs?.length ? { figures: figs } : {}) };
  };
  let partnersTimer: ReturnType<typeof setTimeout> | undefined;
  /** Every live socket gets a fresh partners frame (soon, once for a burst). */
  const partnersChanged = () => {
    if (partnersTimer) return;
    partnersTimer = setTimeout(() => {
      partnersTimer = undefined;
      for (const s of sockets) {
        if (!s.data.live) continue;
        if (s.data.buf.length) send(s, { t: "events", events: s.data.buf.splice(0) });
        // D486: the partner it showed was removed: it shows the default's (the client says hello again).
        if (s.data.partner && !deps.partners?.has(s.data.partner)) delete s.data.partner;
        send(s, partnersFrame(s));
      }
      // D536: a second partner made (or the last other removed): Settings' pickers come (or go).
      const many = (deps.partners?.list().length ?? 1) > 1;
      if (many !== wasMany && deps.settings) {
        wasMany = many;
        const subs = [...sockets].filter((ws) => ws.data.settings);
        if (subs.length) pushSettings(subs);
      }
    }, batchMs);
  };
  let wasMany = (deps.partners?.list().length ?? 1) > 1;
  const offPartners = deps.partners?.onChange(partnersChanged);

  const unsubscribe = log.subscribe((e) => {
    if (e.kind === "user_msg") remember(e.stream, (e.body as Bodies["user_msg"]).clientId, e.seq);
    let any = false;
    for (const ws of sockets) {
      if (!ws.data.live) continue;
      // Channel events and live task events (task_event/task_state/...) for every task.
      // D309: a conversation only to the sockets showing that partner, as its "channel".
      const shown = forSocket(ws, e);
      if (shown) ws.data.buf.push(shown), (any = true);
      if (ON_HAND_KINDS.has(e.kind)) (ws.data.onHandDirty = true), (any = true);
    }
    if (any && !flushTimer) flushTimer = setTimeout(flush, batchMs);
    // D309: a question opened or answered in any conversation changes the partners' counts.
    // D513: with more than one, words said in any conversation change its last line in the list.
    if (deps.partners?.on() && partnerOfStream(e.stream) && (e.kind === "decision" || e.kind === "decision_resolved" || ((e.kind === "user_msg" || e.kind === "ai_msg" || e.kind === "ack" || e.kind === "read_receipt") && deps.partners.list().length > 1))) partnersChanged(); // #407: a read clears the dot
  });

  // What the partner is doing while the user waits (D104). Presence, not history: never logged.
  // Buffered events go first, so a reply and the activity that ends with it arrive in order.
  // D312: each partner's own, sent only to the sockets showing it.
  const activities = new Map<string, PartnerActivity>();
  const activityOf = (ws: ServerWebSocket<WsData>) => activities.get(ws.data.partner ?? DEFAULT_PARTNER) ?? null;
  /** D1194: whose a message is, is being read: shown as thinking, unless its partner is in a turn of its own. */
  const reading = (persona: string) => {
    if (activities.has(persona)) return () => {};
    const at = new Date(Date.now()).toISOString();
    const mine: PartnerActivity = { step: "thinking", since: at, stepSince: at };
    setActivity(mine, persona);
    const end = () => void (activities.get(persona) === mine && setActivity(null, persona));
    // The partner's turn takes it over; one that never comes leaves nothing thinking.
    return (passed: boolean) => void (passed ? setTimeout(end, 3_000).unref?.() : end());
  };
  const setActivity = (a: PartnerActivity | null, persona: string = DEFAULT_PARTNER) => {
    const was = activities.get(persona) ?? null;
    if (a === null && was === null) return;
    if (a && was && a.step === was.step && a.since === was.since && a.saying === was.saying) return;
    if (a) activities.set(persona, a);
    else activities.delete(persona);
    for (const ws of sockets) {
      if (!ws.data.live || (ws.data.partner ?? DEFAULT_PARTNER) !== persona) continue;
      if (ws.data.buf.length) sendBuf(ws);
      send(ws, { t: "activity", activity: a });
    }
  };

  /**
   * D440: where the home is, for the ways to a key: the key is used from the home's network, so its
   * own time zone; a server on UTC says nothing, so then the app's.
   */
  const keyZone = (clientTz?: string): string | undefined => {
    const own = deps.keys?.tz?.() ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return own && !/^(?:Etc\/)?(?:UTC|GMT|Universal|Zulu)$/i.test(own) ? own : clientTz;
  };

  // D149: what the empty conversation says, from names and metadata the home already has.
  const firstScreenFor = async (tz?: string, partner?: string): Promise<FirstScreen> => {
    // D497: a second partner's empty conversation says who it is and starts from its own part.
    const other = partner && partner !== DEFAULT_PARTNER ? deps.partners?.get(partner) : undefined;
    if (other) {
      const own = tasks.list().filter((t) => t.persona === other.id);
      return partnerScreen({
        tasks: own,
        onHand: { missed: [] },
        noted: [],
        apps: [],
        computers: [],
        talked: log.read({ stream: channelOf(other.id), kinds: ["user_msg"], limit: 1 }).length > 0,
        now: new Date(),
        ...(tz ? { tz } : {}),
        about: other.about ?? "",
        defaultName: deps.partners?.nameOf(DEFAULT_PARTNER) || core.persona.name,
        ...(other.profile?.starters?.length ? { customStarters: other.profile.starters } : {}),
      });
    }
    const noted = deps.settings ? (await deps.settings.view()).mem.noted : [];
    const apps: FirstScreenInput["apps"] = [];
    for (const c of deps.connections?.view() ?? []) {
      if (c.state === "unauthorized" || c.state === "unreachable") continue;
      if (c.apps?.length) apps.push(...c.apps);
      else if (c.source !== "oo") apps.push({ service: c.name, title: c.name });
    }
    // Devices probe harnesses (cached); never let a slow probe hold the first screen up.
    const v = devicesView();
    const devs = v ? await Promise.race([v.frame().then((x) => x.devices), new Promise<[]>((r) => setTimeout(() => r([]), 1500))]).catch(() => []) : [];
    const computers = devs
      .filter((d) => (d.kind === "laptop" || d.kind === "mini") && d.state !== "unreachable")
      .sort((a, b) => Number(b.home) - Number(a.home))
      .map((d) => ({ name: d.name, home: d.home }));
    const fs = firstScreen({
      tasks: tasks.list(),
      onHand: tasks.onHand(),
      noted,
      apps,
      computers,
      talked: log.read({ stream: "channel", kinds: ["user_msg"], limit: 1 }).length > 0,
      now: new Date(),
      ...(tz ? { tz } : {}),
    });
    const nb = noBrain();
    const hidden = deps.past?.outside?.hidden() ?? [];
    const o = deps.past?.outside;
    const folders = o ? o.hiddenFolders().map((p) => o.tilde(p)) : [];
    const computer = deps.firstWords?.computer?.();
    const lookDone = log.read({ stream: "channel", kinds: ["ai_msg"], limit: 200 }).some((e) => (e.body as Bodies["ai_msg"]).first?.look);
    return { ...fs, ...(deps.firstWords && deps.settings ? { looks: deps.settings.localAgents() } : {}), ...(nb ? { noBrain: true, keyRoutes: keyRoutes({ tz: keyZone(tz) }) } : {}), ...(hidden.length ? { outsideHidden: hidden } : {}), ...(folders.length ? { outsideFolders: folders } : {}), ...(computer ? { computer } : {}), ...(lookDone ? { lookDone: true as const } : {}) };
  };

  /**
   * D298: nothing on the home can think: its agents were probed and none is signed in. D440: and
   * can run here and may be the partner (a key kept for a pi that isn't there yet thinks nothing).
   */
  const noBrain = (): boolean => {
    const h = devicesView()?.harnessesNow();
    return !!h && !h.some((x) => x.loggedIn && x.installed !== false && isHarnessId(x.harness) && HARNESSES[x.harness].partner);
  };

  /**
   * D298: the partner's first words, once, when an app opens a conversation that has never had a
   * word in it. Synchronous, so the events the hello sends already hold them.
   */
  const sayFirstWords = (lang: import("@ducter/protocol").LangTag, tz: string | undefined) => {
    const fw = deps.firstWords;
    if (!fw) return;
    if (log.read({ stream: "channel", kinds: ["user_msg", "ai_msg"], limit: 1 }).length) return;
    // D327 (amends D298): nothing inside the records is read before the person asks. Their file
    // times say whether there is anything; if so, the first start asks to look (its tap is the yes).
    let canLook: import("./local-agents/index.ts").LocalAgent[] = [];
    if (!deps.settings || deps.settings.localAgents()) {
      try {
        canLook = fw.has?.() ?? [];
      } catch (err) {
        console.warn("[ws] first words: the agents' records:", (err as Error).message);
      }
    }
    const now = new Date();
    const everyday = starters({ tasks: [], onHand: { missed: [] }, noted: [], apps: [], computers: [{ name: "", home: true }], talked: false, now, ...(tz ? { tz } : {}) }).map((s) => s.words);
    // D329: the person's Nowledge Mem answers here (the last look said so): one line, one start; nothing in it read.
    const mem = !!deps.settings?.get().memory && !!deps.bridgeLink?.memSignedIn();
    const out = firstWords({ name: core.persona.name, lang, now, ...(tz ? { tz } : {}), projects: [], everyday, noBrain: noBrain(), canLook, ...(mem ? { mem } : {}), ...(fw.home ? { home: fw.home } : {}) });
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: out.text, first: out.first, ...(out.inLang ? { inLang: out.inLang } : {}) } });
  };

  /**
   * D327: forget what the records said: every message holding it is rewritten without it (the Log's
   * one exception to append-only), and every summary read is dropped. `folder`: only that folder's.
   */
  const forgetRecords = (folder?: string) => {
    log.forget?.({ ...(folder ? { folder } : {}), ...(deps.firstWords?.home ? { home: deps.firstWords.home } : {}) });
    if (!folder) deps.firstWords?.forget?.();
  };

  /** D327: the person tapped "look": read their agents' records now and answer with what they offer. */
  const lookNow = (lang: import("@ducter/protocol").LangTag, tz: string | undefined) => {
    const fw = deps.firstWords;
    if (!fw || (deps.settings && !deps.settings.localAgents())) return;
    let projects: FirstFolder[] = [];
    try {
      projects = fw.projects();
    } catch (err) {
      console.warn("[ws] look: the agents' records:", (err as Error).message);
    }
    const agents = fw.has?.() ?? [];
    const computer = fw.computer?.();
    const out = lookWords({ lang, now: new Date(), ...(tz ? { tz } : {}), projects, agents, ...(computer ? { computer } : {}), ...(fw.home ? { home: fw.home } : {}) });
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: out.text, first: out.first, ...(out.inLang ? { inLang: out.inLang } : {}) } });
  };

  /** Every app's first screen again (the key made it able to think, or looking was turned off). */
  const refreshFirstScreens = () => {
    for (const ws of sockets) {
      if (!ws.data.live || ws.data.client === "cli" || ws.data.client === "handset") continue;
      void firstScreenFor(ws.data.tz, ws.data.partner)
        .then((first) => sockets.has(ws) && send(ws, { t: "first_screen", first }))
        .catch(() => undefined);
    }
  };

  // Computed once, now: on macOS it shells out (ioreg) with Bun.spawnSync, which runs the event
  // loop, so doing it inside the first hello let the next frame in before hello had finished.
  machineId();

  const handle = async (ws: ServerWebSocket<WsData>, f: ClientFrame) => {
    // D255: the Android app's own link while its phone is lent speaks only handset frames, and is never
    // "live" (no conversation, no presence: the person isn't in Ducter because their phone is lent).
    if (f.t !== "hello" && f.t !== "ping" && !ws.data.live && !(ws.data.client === "handset" && f.t.startsWith("handset_"))) throw new Error("send hello first");
    // D1277: whatever they do to a task that asks before it sends anything is in its record, whichever button it is:
    // it ends what an earlier Go still allows.
    const did = actOf(f);
    for (const taskId of did?.tasks ?? [])
      if (tasks.get(taskId)?.untrusted) log.append({ stream: `task:${taskId}`, origin: "user", kind: "task_event", body: { taskId, role: "system", from: "runner", raw: { did: did!.act } } });
    switch (f.t) {
      case "hello": {
        if (f.gzip === true) ws.data.gzip = true;
        ws.data.changes = f.changes === true;
        ws.data.land = f.land === true;
        ws.data.onHandWas = undefined; // each hello starts from the whole
        if (typeof f.missed === "string" && f.missed) clientLine(`${deviceName(ws)}: asks again for what it missed (${f.missed.replace(/\s+/g, " ").slice(0, 160)})`); // D1183
        if (f.client === "handset") {
          if (!ws.data.device) throw new Error("a paired phone only");
          ws.data.client = "handset";
          send(ws, { t: "welcome", persona: core.persona.id, personaName: core.persona.name, headSeq: log.head(), version: DUCTER_VERSION });
          return;
        }
        const machine = machineId();
        // D309: which partner's conversation this socket shows (one it may show, else the default's).
        const asked = typeof f.persona === "string" && f.persona !== DEFAULT_PARTNER && deps.partners?.has(f.persona) ? f.persona : undefined;
        if (asked) ws.data.partner = asked;
        else delete ws.data.partner;
        const tag = typeof f.locale === "string" ? normalizeTag(f.locale) : undefined;
        if (tag) ws.data.locale = tag;
        // D750 (issue #340): the interface's language is one of the person's (an app, not the CLI).
        if (tag && f.client !== "cli") deps.settings?.sawLocale?.(tag);
        if (typeof f.tz === "string" && f.tz) ws.data.tz = f.tz;
        // D298: the first words go in before the read below, so this hello already carries them.
        if (f.client === "desktop" || f.client === "web") {
          try {
            sayFirstWords(ws.data.locale ?? "en", ws.data.tz);
          } catch (err) {
            console.warn("[ws] first words:", (err as Error).message);
          }
        }
        // D344: an app that updated says so in its hello; the person is back: the partner's one
        // line about the update, once per version, in the default conversation (before the read
        // below, so this hello carries it).
        const told = deps.updates?.()?.told;
        if (told && f.client !== "cli") {
          try {
            if (ws.data.device && typeof f.version === "string") told.sawApp(ws.data.device.id, f.version);
            if (!ws.data.partner && (f.client === "desktop" || f.client === "web")) {
              // research/244 rule 6: not in the middle of a subject, not at night: core holds it.
              deps.sayUpdate?.({ lang: ws.data.locale ?? "en", ...(ws.data.tz ? { tz: ws.data.tz } : {}) });
            }
          } catch (err) {
            console.warn("[ws] updated line:", (err as Error).message);
          }
        }
        const shownId = ws.data.partner ?? core.persona.id;
        const shownName = ws.data.partner ? (deps.partners?.nameOf(ws.data.partner) ?? core.persona.name) : core.persona.name;
        ws.data.buf.length = 0; // a hello again (a switch, D309): what was queued was for the other conversation
        send(ws, { t: "welcome", persona: shownId, personaName: shownName, headSeq: log.head(), ...(machine ? { machine } : {}), version: DUCTER_VERSION, ping: true, can: ["terminal", "line_quotes", "tasks_per_computer", "tasks_opened", "land"], ...(deps.home ? { fp: deps.home.fp } : {}), ...((m) => (m ? { moving: m } : {}))(f.client === "cli" ? undefined : deps.home?.move?.()) });
        if (deps.partners?.on()) send(ws, partnersFrame(ws));
        // D293: the ways to reach the home, so a device can follow it to another one.
        if (deps.home) send(ws, { ...deps.home.ways(), ...((was) => (was ? { was } : {}))(deps.home.was?.(ws.data.device?.id)) });
        // Channel only: task streams are pulled with task_history.
        const stream = channelOf(ws.data.partner);
        // D481: everything since the cursor, in frames of REPLAY_MAX. Before, one read of the first
        // REPLAY_MAX was all a long-away client got: what came after it (a resolution among it) never
        // arrived, and the live events moved its cursor past the gap for good.
        const asChannel = (evs: LogEvent[]) => dropSuperseded(evs).map((e) => (stream === "channel" ? e : { ...e, stream: "channel" }));
        if (f.cursor != null && f.cursor >= 0) {
          let from = f.cursor + 1;
          for (;;) {
            const page = log.read({ stream, fromSeq: from, limit: REPLAY_MAX });
            send(ws, { t: "events", events: asChannel(page), prev: from - 1 });
            ws.data.sentTo = page.at(-1)?.seq ?? from - 1;
            if (page.length < REPLAY_MAX) break;
            from = page[page.length - 1]!.seq + 1;
          }
        } else {
          const page = log.read({ stream, limit: REPLAY_FRESH });
          ws.data.sentTo = page.at(-1)?.seq ?? 0;
          send(ws, { t: "events", events: asChannel(page), prev: 0 });
        }
        send(ws, { t: "on_hand", onHand: tasks.onHand() });
        if (deps.pins && !ws.data.partner) send(ws, pinsFrame());
        if (deps.apps && !ws.data.partner) send(ws, appsFrame());
        const doing = activityOf(ws);
        if (doing) send(ws, { t: "activity", activity: doing });
        ws.data.live = true; // synchronous since the read: no event can be missed in between
        if (f.client === "desktop" || f.client === "web" || f.client === "cli") ws.data.client = f.client;
        if (f.client !== "cli") deps.opened?.();
        // D263: a paired page says what its device is shaped like (a tablet, a foldable), for its clay.
        if (ws.data.device && (CLIENT_SHAPES as readonly unknown[]).includes(f.shape)) devicesView()?.shaped(ws.data.device.id, f.shape!);
        if (typeof f.tz === "string" && f.tz) deps.work?.zone(f.tz);
        // An app newer than the latest release the home knows: that answer is stale.
        if (typeof f.version === "string") deps.updates?.()?.sawVersion(f.version);
        // The empty conversation's words (D149), for the apps only; a failure leaves the client's own.
        if (f.client !== "cli") deps.proactive?.()?.hello(typeof f.tz === "string" ? f.tz : undefined);
        if (f.client !== "cli") {
          const helloPartner = ws.data.partner;
          void firstScreenFor(f.tz, helloPartner)
            .then(async (first) => {
              if (!sockets.has(ws) || ws.data.partner !== helloPartner) return;
              send(ws, { t: "first_screen", first });
              // D222: what is still on today, as a second frame once the calendars answered (they read
              // through oo, which takes seconds; the greeting never waits for it).
              const cal = deps.calendar?.();
              if (!cal?.accounts().length) return;
              let today = cal.today();
              // A read only when today wasn't read in the last half hour (never on every hello).
              if (!today && Date.now() - (cal.readAt() ?? 0) > 30 * 60_000) {
                const d = new Intl.DateTimeFormat("en-CA", { timeZone: f.tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
                await cal.glance(d, d).catch(() => undefined);
                today = cal.today();
              }
              if (today && sockets.has(ws) && ws.data.partner === helloPartner) send(ws, { t: "first_screen", first: { ...first, today } });
            })
            .catch(pushFailed("first screen"));
        }
        return;
      }
      case "send": {
        // Target partner: explicit persona on the frame wins over the socket's current partner
        // so an async upload finishing after a partner switch still lands in the intended partner.
        let targetPartner: string | undefined;
        if (typeof f.persona === "string" && f.persona) {
          if (f.persona === DEFAULT_PARTNER) targetPartner = undefined;
          else if (deps.partners?.has(f.persona)) targetPartner = f.persona;
          else throw new Error("unknown partner");
        } else if (ws.data.partner && deps.partners?.has(ws.data.partner)) {
          targetPartner = ws.data.partner;
        }
        const typed = (e: { seq: number }) => deps.typedOn?.(e.seq, ws.data.device?.id); // D1189
        const targetStream = channelOf(targetPartner);
        const dup = f.clientId ? seen.get(seenKey(targetStream, f.clientId)) : undefined;
        if (dup != null) {
          // A resend (the client never saw its echo): don't append again, echo the original.
          send(ws, { t: "events", events: log.read({ fromSeq: dup, limit: 1 }).flatMap((e) => forSocket(ws, e) ?? []) });
          return;
        }
        // D206: pictures come as ids the upload answered; words may be empty then.
        const media = mediaOf(f.media);
        // #307: 引用 / Quote: quotes alone are a message ("say more about these"), as pins alone are.
        const qs = cleanQuotes(f.quotes);
        const quotes = qs.length ? { quotes: qs } : {};
        if (!f.text?.trim() && !media.length && !("quotes" in quotes)) throw new Error("empty message");
        // D236: a reply carries its quote from the Log; one to an open question answers it.
        // D277: only the Mac app's iMessage bridge says via (a desktop socket); anything else is dropped.
        const via = f.via === "imessage" && (ws.data.client ?? "desktop") === "desktop" ? f.via : undefined;
        // D534: what the words refer to with @ or /, resolved to the real objects (only the ones still in the words).
        const wanted = liveRefs(f.text ?? "", cleanRefs(f.refs));
        const held = wanted.length && deps.mentions ? await deps.mentions.resolve(wanted).catch(() => []) : [];
        const refs = held.length ? { refs: held } : {};
        // D704 (#294): the pins the person pointed at in the app (点选), cleaned here; only in an
        // app's own sheet do they ride (the partner reads them fenced, as data).
        const pts = typeof f.app === "string" ? cleanPoints(f.points) : [];
        const points = pts.length ? { points: pts } : {};
        // D652: the id the person's 这条不对 tap named, for the partner's correction; shaped here.
        const corrects = typeof f.corrects === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(f.corrects) ? { corrects: f.corrects } : {};
        // D876: said aloud in a hands-free talk, so the partner answers to be heard.
        const spoken = f.spoken === true ? { spoken: true as const } : f.dictated === true ? { dictated: true as const } : {};
        // D943: words through the CLI (`ducter say`) may be another program's, relayed for the
        // person: marked, so a standing go never rests on them as theirs.
        const relayed = ws.data.client === "cli" ? { relayed: "cli" as const } : {};
        // D309: words to a second partner go into its own conversation; D312: a reply quotes within it.
        if (targetPartner) {
          // D516: iMessage on a Mac showing it: the bridge marks the turn by its via and answers there.
          typed(logUserMessage(log, decisions, { text: f.text ?? "", clientId: f.clientId, media, ...(f.reply ? { reply: f.reply } : {}), ...(via ? { via } : {}), ...refs, ...points, ...quotes, ...corrects, ...spoken, ...relayed, stream: targetStream }));
          return;
        }
        // D405: typed in an app's sheet: about that app.
        const about = typeof f.app === "string" ? deps.apps?.get(f.app) : undefined;
        const app = about && homeApp(about) ? { app: { id: about.id, name: about.name } } : {};
        // D511: typed on a Keep's page: about that Keep (the partner changes it with keep_change).
        // D946: 改这条规则 / Change this rule on an Auto's stop card: about that Auto, with the rule that stopped it.
        const ruleStop = typeof f.ruleOf === "string" ? (log.read({ stream: "channel", kinds: ["decision"], limit: 5000 }).find((e) => (e.body as Bodies["decision"]).decisionId === f.ruleOf)?.body as Bodies["decision"] | undefined)?.stop : undefined;
        const kp = typeof f.keep === "string" ? deps.past?.keeps?.get(f.keep) : ruleStop ? deps.past?.keeps?.get(ruleStop.keepId) : undefined;
        const keep = kp ? { keep: { id: kp.keepId, title: kp.title, ...(ruleStop && ruleStop.keepId === kp.keepId ? { rule: ruleStop } : {}) } } : {};
        // D1032: typed in another partner's app: to that partner, in its own conversation.
        const toMaker = about && homeApp(about) ? makerStream(about) : undefined;
        typed(logUserMessage(log, decisions, { text: f.text ?? "", clientId: f.clientId, media, ...(f.reply ? { reply: f.reply } : {}), ...(via ? { via } : {}), ...app, ...keep, ...points, ...quotes, ...refs, ...corrects, ...spoken, ...relayed, ...(toMaker ? { stream: toMaker } : {}) }));
        return; // the partner is triggered by core's user_msg subscription
      }
      case "partners": {
        if (!deps.partners) throw new Error("partners unavailable");
        return send(ws, partnersFrame(ws));
      }
      case "partner_add": {
        if (!deps.partners) throw new Error("partners unavailable");
        const r = deps.partners.add({ name: String(f.name ?? ""), look: f.look, ...(f.figure !== undefined ? { figure: f.figure } : {}), ...(f.about !== undefined ? { about: f.about } : {}), ...(f.profile !== undefined ? { profile: f.profile } : {}), ...(f.talks !== undefined ? { talks: f.talks } : {}) });
        // A made one: every socket hears it (onChange); this one also gets its clientId back.
        return send(ws, { ...partnersFrame(ws), ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), ...(r.ok ? {} : { error: r.error }) });
      }
      case "partner_set": {
        if (!deps.partners) throw new Error("partners unavailable");
        const r = deps.partners.set(String(f.id ?? ""), { ...(f.name !== undefined ? { name: String(f.name) } : {}), ...(f.look !== undefined ? { look: f.look } : {}), ...(f.figure !== undefined ? { figure: f.figure } : {}), ...(f.about !== undefined ? { about: f.about } : {}), ...(f.profile !== undefined ? { profile: f.profile } : {}), ...(f.brain !== undefined ? { brain: f.brain } : {}), ...(f.taskAgent !== undefined ? { taskAgent: f.taskAgent } : {}), ...(f.taskEffort !== undefined ? { taskEffort: f.taskEffort } : {}), ...(f.talks !== undefined ? { talks: f.talks } : {}), ...(f.looksOut !== undefined ? { looksOut: f.looksOut } : {}) });
        return send(ws, { ...partnersFrame(ws), ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), ...(r.ok ? {} : { error: r.error }) });
      }
      case "partner_remove": {
        if (!deps.partners) throw new Error("partners unavailable");
        const id = String(f.id ?? "");
        const r = deps.removePartner ? deps.removePartner(id) : deps.partners.remove(id);
        if (ws.data.partner === id && r.ok) delete ws.data.partner;
        return send(ws, { ...partnersFrame(ws), ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), ...(r.ok ? {} : { error: r.error }) });
      }
      case "partner_reorder": {
        if (!deps.partners) throw new Error("partners unavailable");
        const ids = Array.isArray(f.ids) ? f.ids.filter((id): id is string => typeof id === "string") : [];
        const r = deps.partners.reorder(ids);
        return send(ws, { ...partnersFrame(ws), ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), ...(r.ok ? {} : { error: r.error }) });
      }
      case "channel_status": {
        // D277: how this Mac app's iMessage bridge stands; gone with the socket.
        // D323: and on which Mac, so every Chat apps page can say where it is on.
        if (f.channel !== "imessage") return;
        const on = typeof f.computer === "string" ? f.computer.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().slice(0, 64) : "";
        const changed = ws.data.imessage !== f.state || (!!on && ws.data.imessageOn !== on);
        ws.data.imessage = f.state;
        if (on) ws.data.imessageOn = on;
        if (changed) channelsChanged();
        return;
      }
      case "decide": {
        // D191: a pay card's Go carries the card's security code (never kept, never logged): it
        // waits in memory for that one fill. Go without it is refused, so nothing is half-paid.
        // D233: a key card: Go carries the key (into Autofill and the task's key file, never the
        // Log); Hold is 不给 / Don't give. Either answers the task, in its waiting call or by resuming it.
        // D539: a copy card: Go copies the key between the person's computers (the card stays, saying
        // why, when nothing could go); Hold doesn't. Its Go is only ever this tap.
        if (deps.keyCopy?.isCopyAsk(f.decisionId)) {
          if (f.option !== "go" && f.option !== "hold") throw new Error("a copy card is answered with Copy or Not now");
          void deps.keyCopy.answer(f.decisionId, f.option).catch((err) => console.warn(`[keys] copy ${f.decisionId}: ${(err as Error).message}`));
          return;
        }
        // D1021: a bring card: Go reads the files on the computer that has them and sends them to the task.
        // Its buttons only: words typed under Reply… go to the task as on any card, and bring nothing.
        if (f.option !== "reply" && deps.bringFiles?.isBringAsk(f.decisionId)) {
          // D1175: Always do this: from that computer without asking from now on, and these now.
          if (f.always === true && f.option === "go") return void deps.bringFiles.always(f.decisionId).catch((err) => console.warn(`[bring] ${f.decisionId}: ${(err as Error).message}`));
          void deps.bringFiles.answer(f.decisionId, f.option).catch((err) => console.warn(`[bring] ${f.decisionId}: ${(err as Error).message}`));
          return;
        }
        const keys = deps.autofill?.keys;
        if (keys?.isKeyAsk(f.decisionId)) {
          if (f.option === "go") keys.answer(f.decisionId, { value: String(f.key ?? ""), once: f.once === true });
          else if (f.option === "hold") keys.answer(f.decisionId, "refuse");
          else throw new Error("a key card is answered with the key or 不给 / Don't give");
          return;
        }
        // D481: answered already, somewhere else (another window, a chat app, its default, its task
        // ending): this client learns how at once, and words typed into its reply box are not lost:
        // they go to the partner as a message quoting the card.
        if (decisions.get(f.decisionId) && !decisions.isPending(f.decisionId)) {
          const seqs = decisions.seqsOf(f.decisionId);
          const r = decisions.resolution(f.decisionId);
          const text = f.option === "reply" ? String(f.text ?? "").trim() : "";
          if (text && text !== r?.text?.trim() && seqs[0]) logUserMessage(log, decisions, { text, reply: { seq: seqs[0] }, stream: channelOf(ws.data.partner) });
          send(ws, { t: "events", events: seqs.flatMap((s) => log.read({ fromSeq: s, limit: 1 })).flatMap((e) => forSocket(ws, e) ?? []) });
          return;
        }
        const pay = deps.autofill?.fill;
        if (f.option === "go" && pay?.needsCvc(f.decisionId)) {
          if (!f.cvc) throw new Error("this payment needs the card's security code");
          pay.holdCvc(f.decisionId, f.cvc);
        }
        // D601: 以后这类直接做 / Always do this: the permission kept where the card acted, and Go once.
        if (f.always === true && f.option === "go") {
          // D837: on a teammate's ask, the same tap keeps the rule for that teammate and that Auto
          // (以后 {name} 交来的都接 / Always take from {name}) and takes this one.
          if (deps.teamHands?.isAsk(f.decisionId)) {
            const r = deps.teamHands.always(f.decisionId);
            if (!r.ok) throw new Error(r.error ?? "That card was answered already.");
            return;
          }
          // D1301: a permission is kept by the person's own tap, never through the CLI (a task can run that).
          if (ws.data.client === "cli") throw new Error("Only the user's own tap on the card keeps this. Nothing changed; the card is still open in Ducter.");
          const r = deps.core.always?.tap(f.decisionId);
          if (!r) throw new Error("This one is asked each time.");
          if (!r.ok) throw new Error(r.error);
          return;
        }
        decisions.decide(f.decisionId, f.option, f.text, { ...(ws.data.client === "cli" ? { relayed: "cli" as const } : {}), ...(f.form !== undefined ? { form: f.form } : {}) });
        return;
      }
      case "later": {
        // D382: 晚点再问我 / Ask me later (until), or 现在就定 / Decide now (null).
        const until = f.until === null ? null : Date.parse(String(f.until ?? ""));
        decisions.later(f.decisionId, until);
        return;
      }
      case "asks_get": {
        // D481: the questions a client and On hand's openAsks disagree about: each one's own events
        // (its decision, later/back/seen, its resolution), in seq order, in one events frame.
        const ids = Array.isArray(f.ids) ? f.ids.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
        const seqs = [...new Set(ids.flatMap((id) => decisions.seqsOf(id)))].sort((a, b) => a - b);
        const events = seqs.flatMap((s) => log.read({ fromSeq: s, limit: 1 })).flatMap((e) => forSocket(ws, e) ?? []);
        send(ws, { t: "events", events });
        return;
      }
      case "key_add": {
        // D298: the one frame that carries a pasted key. Never logged; the answer never carries it.
        const k = deps.keys;
        const clientId = typeof f.clientId === "string" ? f.clientId.slice(0, 80) : "";
        if (!k) throw new Error("Keys can't be added here");
        const lang = ws.data.locale ?? "en";
        const wasBlind = noBrain();
        let stays: { zh: string; en: string } | undefined; // D1224: what the partner goes on thinking with, when not this key
        // D440: a good key that needs pi here: the person hears it works at once, then pi is put in the home's tools folder.
        const result = await addKey(typeof f.key === "string" ? f.key : "", {
          dataDir: k.dataDir,
          lang,
          ...(k.fetch ? { fetch: k.fetch } : {}),
          ...(k.canRun ? { canRun: k.canRun } : {}),
          ...(k.prepare ? { prepare: k.prepare, onPreparing: (r: import("@ducter/protocol").KeyResult) => send(ws, { t: "key_add_result", clientId, result: { ...r, say: keyWords(r) } }) } : {}),
        });
        // D449: a free key's day is paced from now on; a paid one for the same provider ends it.
        if (result.ok && result.provider) deps.core.freeBudget?.mark?.(result.provider, !!result.free);
        if (result.ok && result.harness && !result.needs) {
          // The person's own choice stays; with nothing chosen and nothing signed in, think with this.
          if (wasBlind) deps.settings?.brainFromKey(result.harness, result.model);
          else {
            // D1224 (#980): it takes over only for a pasted key that stopped working with nobody else
            // answering; for the same provider or agent it is simply tried now, with what was chosen.
            const held = deps.core.brainHold?.now();
            const t = held?.trouble;
            const same = !!t?.provider && t.provider === result.provider;
            // Kimi's two sites share one name in the key file: the old site's key is gone, whoever answers now.
            const moved = !!result.provider && !!deps.settings?.brainToSite(result.provider);
            if (result.provider) deps.partners?.brainToSite(result.provider);
            const instead = !same && !moved && !!t?.provider && (t.kind === "auth" || t.kind === "balance") && !!held?.waits;
            if (instead) deps.settings?.brainToKey(result.harness, result.model);
            if (held && (same || instead || (!t?.provider && held.from === result.harness))) deps.core.brainHold?.again?.(held.from);
            const brain = deps.settings?.get().brain;
            const own = brain?.harness === "pi" ? keyProviderOf(brain.model) : undefined;
            if (brain && (own ? own !== result.provider : brain.harness !== result.harness)) stays = own ? KEY_PROVIDER_INFO[own].name : { zh: harnessName(brain.harness), en: harnessName(brain.harness) };
          }
          devicesView()?.refresh();
        }
        send(ws, { t: "key_add_result", clientId, result: { ...result, say: keyWords(result, stays) } });
        if (result.ok) {
          void devicesView()
            ?.frame()
            .catch(() => undefined)
            .finally(refreshFirstScreens);
        }
        return;
      }
      case "notes_seen": {
        // D344: read from a card: the partner's line for that version stays unsaid today.
        if (typeof f.version === "string") deps.updates?.()?.told.sawNotes(f.version, typeof f.tz === "string" && f.tz ? f.tz : ws.data.tz);
        return;
      }
      case "local_agents": {
        deps.settings?.setLocalAgents(f.on === true);
        // D327: off is off everywhere, and what was read is forgotten, not only hidden.
        if (f.on !== true) forgetRecords();
        refreshFirstScreens();
        return;
      }
      case "local_agents_look": {
        lookNow(ws.data.locale ?? "en", typeof f.tz === "string" ? f.tz : ws.data.tz);
        refreshFirstScreens();
        return;
      }
      case "outside_folder": {
        const o = deps.past?.outside;
        if (!o) throw new Error("past tasks are not available");
        const path = String(f.path ?? "").slice(0, 1024);
        o.hideFolder(path, !!f.hidden);
        if (f.hidden) forgetRecords(path);
        refreshFirstScreens();
        return;
      }
      case "kept_keys":
      case "kept_key_remove": {
        // D539: the names a computer keeps for Ducter's tasks there, read there; remove forgets one there.
        const kc = deps.keyCopy;
        const device = String(f.device ?? "local").slice(0, 120);
        if (!kc) return send(ws, { t: "kept_keys", device, ok: false, why: "unsupported" });
        if (f.t === "kept_key_remove") {
          const r = await kc.remove(device, String(f.env ?? ""));
          if (!r.ok) return send(ws, { t: "kept_keys", device, ok: false, why: r.why });
        }
        send(ws, { t: "kept_keys", device, ...(await kc.list(device)), ...(f.t === "kept_key_remove" ? { removed: String(f.env ?? "") } : {}) });
        return;
      }
      case "saved":
      case "saved_put":
      case "saved_remove":
      case "saved_forget_site":
      case "saved_ask_keys": {
        // D191: the Autofill list. A put is the one frame that carries a secret; the answer never does.
        const af = deps.autofill;
        if (!af) throw new Error("Passwords & cards aren't available here");
        try {
          if (f.t === "saved_put") af.store.put(f.item);
          else if (f.t === "saved_ask_keys") af.store.setAskKeys(f.on !== false);
          else if (f.t === "saved_remove") af.store.remove(String(f.id ?? ""));
          else if (f.t === "saved_forget_site") af.store.forgetSite(String(f.id ?? ""), String(f.site ?? ""));
          send(ws, af.frame(f.t === "saved" ? {} : { ok: true }));
          // D1156: the vault's sign-ins as they are now: said again once 1Password has answered.
          if (f.t === "saved" && af.onePassword.view().on) {
            const was = JSON.stringify(af.frame());
            void af.onePassword.fresh().then(() => JSON.stringify(af.frame()) !== was && send(ws, af.frame()));
          }
        } catch (err) {
          const e = err as Error & { reason?: "invalid" | "not_found" | "failed"; code?: import("@ducter/protocol").SavedErrorCode; arg?: string };
          send(ws, af.frame({ ok: false, reason: e.reason ?? "failed", ...(e.code ? { code: e.code } : {}), ...(e.arg ? { arg: e.arg } : {}), message: e.message }));
        }
        return;
      }
      case "saved_onepassword": {
        // D1156: connect is the other frame that carries a secret (the token, once); no answer ever does.
        const af = deps.autofill;
        if (!af) throw new Error("Passwords & cards aren't available here");
        const no = (code: import("@ducter/protocol").SavedErrorCode, message: string) => send(ws, af.frame({ ok: false, reason: "invalid", code, message }));
        try {
          if (f.do === "connect") {
            const token = typeof f.token === "string" ? f.token.trim() : "";
            if (!token) return no("op_token_missing", "paste the service account's token");
            // 1Password's own format for one (its docs): the prefix, then one unbroken word.
            if (!/^ops_[A-Za-z0-9+/_=.-]{20,8192}$/.test(token)) return no("op_token_shape", "that isn't a service account token: it starts with ops_");
            const mine = (opConnects.get(ws) ?? 0) + 1;
            opConnects.set(ws, mine);
            try {
              await af.onePassword.connect(token);
            } catch (err) {
              // This client sent another token meanwhile: that one's answer is the one it waits for.
              if (opConnects.get(ws) !== mine) return;
              throw err;
            }
          } else if (f.do === "use") {
            await af.onePassword.use(String(f.path ?? ""));
          } else if (f.do === "look") {
            await af.onePassword.look();
          } else if (f.do === "remove") {
            // Its own connect under way ends with this, and has nothing left to say.
            opConnects.set(ws, (opConnects.get(ws) ?? 0) + 1);
            af.onePassword.remove();
          }
          else throw new Error("unknown action");
          send(ws, af.frame({ ok: true }));
        } catch (err) {
          const why = (err as { why?: import("@ducter/protocol").OnePasswordProblem }).why;
          if (why) return no(`op_${why}`, (err as Error).message);
          send(ws, af.frame({ ok: false, reason: "failed", message: "couldn't be kept" }));
        }
        return;
      }
      case "task_send": {
        const target = tasks.get(f.taskId);
        // D1159: refused before it was taken: whose words, why, and the way on; the sentence keeps the
        // frame's name in front, by which an older client knows a send failed.
        const no = (x: { message: string; refusal: Refusal }) => send(ws, { t: "error", message: `task_send: ${x.message}`, taskId: f.taskId, ...(f.clientId ? { clientId: f.clientId } : {}), refusal: x.refusal });
        if (!target) return no(refuse("task_gone"));
        // D651 (private research, 2026-11-28): what another app had is read only; typing in it is a Continue.
        if (target.imported) return no(refuse("task_imported", { app: target.imported.app }));
        const r = deps.runner();
        if (!r) throw new Error("runner is not available");
        const media = mediaOf(f.media);
        // D706 (#294, Phase 2): the pins the person pointed at in the workbench's preview ride as
        // fenced data after their words, the same rules as D704's app pins plus each page's url,
        // route and viewport. A send whose only content is pins is allowed (the notes carry the ask).
        const points = cleanPoints(f.points);
        // D1160: 引用 / Quote, lines of its files with a note each: chips alone are a message too.
        const lineQuotes = cleanLineQuotes(f.quotes);
        if (!f.text?.trim() && !media.length && !points.length && !lineQuotes.length) throw new Error("empty message");
        // Before answeredByMessage: a dropped task's question must not be answered by a message
        // the runner then refuses to deliver.
        if (target.attention === "dropped") return no(refuse("task_dropped", undefined, PUT_BACK));
        const key = f.clientId ? `${f.taskId} ${f.clientId}` : undefined;
        if (key) {
          // A resend of a message already delivered: the same ack, nothing delivered twice.
          const prior = loggedTaskSend(f.taskId, f.clientId!);
          if (prior) {
            const mode = ((prior.body as Bodies["task_event"]).raw as { delivered?: string } | undefined)?.delivered;
            send(ws, { t: "sent", taskId: f.taskId, delivered: DELIVERED[mode ?? ""] ?? "prompted", clientId: f.clientId });
            return;
          }
          // The first copy is still on its way (the runner logs it once the session is up).
          const inFlight = taskSending.get(key);
          if (inFlight) return void send(ws, { t: "sent", taskId: f.taskId, delivered: await inFlight, ...(f.clientId ? { clientId: f.clientId } : {}) });
        }
        // D1301: another program's words (a task can run the CLI too) are no go for a write nobody vouches for.
        if (ws.data.client === "cli") log.append({ ...(target.persona ? { persona: target.persona } : {}), stream: `task:${f.taskId}`, origin: "system", kind: "task_event", body: { taskId: f.taskId, role: "system", from: "ducter", raw: { carries: ["cli"] } } });
        // Answering the task directly answers its open question too (no later Go re-wakes it).
        decisions.answeredByMessage(f.taskId, f.text ?? "", "user");
        // D268: sent while it works, it steers by default; "queue" waits for the turn to end.
        const mode = f.mode === "queue" || f.mode === "steer" ? f.mode : undefined;
        // D534: what the words refer to with @, resolved (a task's report and changes), read by the task after the words.
        const wanted = liveRefs(f.text ?? "", cleanRefs(f.refs));
        const words = (held: Awaited<ReturnType<NonNullable<typeof deps.mentions>["resolve"]>>, places?: Awaited<ReturnType<typeof placeQuotes>>) => {
          const said = (withRefs(f.text ?? "", held) + (points.length ? `\n\n${pagePointFence(points)}` : "")).trim();
          return lineQuotes.length ? `${said}\n\n${lineQuotesFence(lineQuotes, places, points.length + 1)}`.trim() : said;
        };
        // Work with a list: what is said on one thing's page goes to its maker with the thing's name above it.
        const thing = typeof f.piece === "string" ? deps.taskList?.of(f.taskId)?.items.find((i) => i.id === f.piece)?.name : undefined;
        const say = (text: string) => r.send(f.taskId, thing ? `> ${thing}\n\n${text}` : text, mode, "user", f.clientId, media.length ? media : undefined, { cause: "person", ...(thing ? { thing } : {}) });
        const before = taskQueue.get(f.taskId);
        let delivering: Promise<Delivery>;
        if (!before && !wanted.length && !lineQuotes.length) delivering = say(words([])).then((x) => x.delivered);
        else {
          // The files may have moved on since the person looked: each place is read again as it goes,
          // never for long (a computer that doesn't answer leaves the numbers as the person saw them).
          const looked = Promise.all([
            wanted.length && deps.mentions ? soon(deps.mentions.resolve(wanted, { forTask: f.taskId }), LINE_PLACE_MS).then((x) => x ?? [], () => []) : [],
            lineQuotes.length ? soon(placeQuotes(lineQuotes, (q) => wbAnswer(f.taskId, q)), LINE_PLACE_MS) : undefined,
            before,
          ]);
          // The next one waits until this one is handed over, not until it is answered.
          const handed = looked.then(([held, places]) => ({ sent: say(words(held, places)) }));
          const turn = handed.then((x) => void x.sent.catch(() => {}), () => {});
          taskQueue.set(f.taskId, turn);
          void turn.then(() => taskQueue.get(f.taskId) === turn && taskQueue.delete(f.taskId));
          delivering = handed.then((x) => x.sent).then((x) => x.delivered);
        }
        if (key) taskSending.set(key, delivering);
        try {
          send(ws, { t: "sent", taskId: f.taskId, delivered: await delivering, ...(f.clientId ? { clientId: f.clientId } : {}) });
          return;
        } catch (err) {
          if (err instanceof RefusedError) return no({ message: err.message, refusal: err.refusal }); // D1165
          throw err;
        } finally {
          if (key) taskSending.delete(key);
        }
      }
      case "straight_move": {
        // D1194: the message under their words went to the wrong work.
        if (!deps.core.straightMove || !Number.isInteger(f.msgSeq)) throw new Error("unknown message");
        await deps.core.straightMove(f.msgSeq, typeof f.taskId === "string" && f.taskId ? f.taskId : undefined);
        return;
      }
      case "task_held": {
        // D325: one of the person's held messages: changed, taken back, or said now. The card's
        // next on_hand shows it; said now, the words are acked like a task_send.
        const r = deps.runner();
        if (!r?.held) throw new Error("runner is not available");
        if (f.op !== "edit" && f.op !== "drop" && f.op !== "now") throw new Error("unknown op");
        if (!tasks.get(f.taskId)) throw new Error(`unknown task ${f.taskId}`);
        const out = await r.held(f.taskId, f.id, f.op, typeof f.text === "string" ? f.text.slice(0, 16 * 1024) : undefined);
        if (out.delivered) send(ws, { t: "sent", taskId: f.taskId, delivered: out.delivered, clientId: f.id });
        return;
      }
      case "task_action": {
        // What the user did by button is part of the conversation: the partner must know it
        // (live: after a Merge click it told the user "I didn't merge this; check who did").
        // Logged as a user-origin job_status on the channel; it does not wake the partner.
        const noteUserAction = (taskId: string, text: string, act?: { act: "merge" | "open_pr"; ref?: string }) =>
          log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${taskId}_${f.action}`, taskId, state: "done", text, ...(act ? { act: act.act, ...(act.ref ? { ref: act.ref } : {}) } : {}) } });
        // Every task_action is acked with action_result (ok or a user-facing reason). The tap's
        // own id comes back, so the pressed control is released by its own outcome (D715).
        const result = (ok: boolean, message?: string, ref?: string, confirm?: UndoConfirm, more?: { refusal?: Refusal; waiting?: true }) =>
          send(ws, { t: "action_result", taskId: f.taskId, action: f.action, ok, ...(more?.refusal ? { refusal: more.refusal } : {}), ...(more?.waiting ? { waiting: true } : {}), ...(f.clientId ? { clientId: f.clientId } : {}), ...(message ? { message } : {}), ...(ref ? { ref } : {}), ...(confirm ? { confirm } : {}) });
        const no = (x: { message: string; refusal: Refusal }) => result(false, x.message, undefined, undefined, x);
        const card = tasks.get(f.taskId);
        if (!card) return no(refuse("task_gone"));
        // D651 (private research, 2026-11-28): a task brought in from another app is read only: no action on
        // it can make it work again (open it, or start a new task from it).
        if (card.imported) return no(refuse("task_imported", { app: card.imported.app }));
        const r = deps.runner();
        // D1159: a no from the worker the task is on names that computer and its own sign-in.
        const link = card.place.device && card.place.device !== "local" ? core.workers?.link(card.place.device) : undefined;
        const there = (x: { refusal?: Refusal }) => (x.refusal ? { refusal: saidThere(x.refusal, link && { id: link.id, name: link.name }) } : {});
        try {
          switch (f.action) {
            case "interrupt":
              if (!r) return result(false, noRunnerLine());
              await r.interrupt(f.taskId);
              return result(true);
            case "stop_background": {
              // D521: one background job, through its agent's own stop; its end comes as its own act.
              if (!r?.stopBackground) return result(false, noRunnerLine());
              if (typeof f.job !== "string" || !f.job) return result(false, "Which one?");
              const s = await r.stopBackground(f.taskId, f.job);
              return result(s.ok, s.message);
            }
            case "drop": {
              // Issue #293: Put down on a task already put down is not a second drop and not a
              // silent success: the asker hears the fact in one line, and nothing is logged.
              if (card.attention === "dropped") {
                send(ws, { t: "action_result", taskId: f.taskId, action: "drop", ok: true, ...(f.clientId ? { clientId: f.clientId } : {}), already: "put_down", message: "It's already put down." });
                return;
              }
              // D715 (tapnow): the card is put down at once and the runner's drop follows in
              // the background. The person's 放下去 used to wait for the agent's session to end
              // before anything changed; the card's state is not the session's to decide.
              const now = tasks.get(f.taskId);
              if (now && now.attention !== "dropped") tasks.setState(f.taskId, "dropped", now.residency);
              if (r?.drop) void r.drop(f.taskId).catch((err) => console.warn(`[ws] runner.drop(${f.taskId}) failed; marked dropped anyway:`, (err as Error).message));
              return result(true);
            }
            case "end": {
              // D633/D602: 结束任务 / End task, and a Keep's 不用跟了, mean the task is done if its
              // work finished (its open PRs let go, never closed) and put down if it is still at work.
              // One path with the partner's keep_change stop and the task's own report (core/end-task.ts).
              if (!deps.work?.end) return result(false, "Ending a task isn't available here.");
              await deps.work.end(f.taskId);
              return result(true);
            }
            case "undrop": {
              if (!r?.undrop) return result(false, "Undo isn't available.");
              const u = await r.undrop(f.taskId);
              return result(u.ok, u.message);
            }
            case "start_in": {
              // D472: 选 {computer} 上的文件夹: the folder the person chose there (D455's sheet) is where it starts.
              const pl = f.place;
              // D1266: one whose folder Ducter took from the person's words starts over where they say, no folder too.
              if ((card.placeBy || card.placing || card.placeGone) && isActive(card.attention) && deps.newTask?.changePlace) {
                if (!pl) return result(false, "Choose a folder for it.");
                const s = await deps.newTask.changePlace(f.taskId, pl);
                return result(s.ok, s.message);
              }
              if (!card.cant || !r?.restartAt) return result(false, "That only applies to a task that couldn't start.");
              if (!pl || (pl.kind !== "repo" && pl.kind !== "folder")) return result(false, "Choose a folder for it.");
              const s = await r.restartAt(f.taskId, pl);
              return result(s.ok, s.message);
            }
            case "start_at":
            case "clone_here":
            case "clear_lock":
            case "reopen": {
              // D395: a task that couldn't start where it was to work: 再试一次 asks the computers
              // again (it never repeats the same failure), 在 X 上做 starts on X's copy, 拉一份到这里
              // clones it where it was; the place is re-resolved by core, then started there.
              // #363: one that had run and couldn't carry on resumes where it is (reopen below), its held answer first.
              if (card.cant && !card.cant.resume && core.places && r?.restartAt) {
                const p = await core.places.replan(f.taskId, { action: f.action, ...(f.device ? { device: f.device } : {}) });
                if (!p.ok) return result(false, p.message);
                const s = await r.restartAt(f.taskId, p.place, f.action === "clear_lock" ? { clearLock: true } : undefined);
                return result(s.ok, s.message);
              }
              if (f.action !== "reopen") return result(false, "That only applies to a task that couldn't start.");
              // Truthful state only: the runner resumes the session and the task goes back to work.
              const w = await core.goOn!(f.taskId); // the one Continue (go-on.ts): pressed twice, it goes on once
              if (!w.ok) return result(false, w.message);
              if (w.delivered) send(ws, { t: "sent", taskId: f.taskId, delivered: w.delivered });
              return result(true);
            }
            case "merge": {
              if (!r?.merge) return result(false, "Merging isn't available.");
              if (card.attention === "dropped") return no(refuse("task_dropped", undefined, PUT_BACK));
              if (card.attention === "working") return no(refuse("still_working"));
              const m = await r.merge(f.taskId, { commit: card.title, ...(f.how === "without" ? { without: true } : {}) });
              if (!m.ok) deps.recount?.(f.taskId);
              // D973: merged only with the merge commit git gave back.
              const merged = m.ok ? readBack(m.ref) : undefined;
              if (merged) noteUserAction(f.taskId, `the user merged this task's branch into its base branch (${merged.slice(0, 7)})`, { act: "merge", ref: merged });
              return result(m.ok, m.message, m.ref, undefined, m.ok ? undefined : there(m));
            }
            case "open_pr": {
              if (!r?.openPr) return result(false, "Opening a PR isn't available.");
              if (card.attention === "dropped") return no(refuse("task_dropped", undefined, PUT_BACK));
              if (card.attention === "working") return no(refuse("still_working"));
              // D1159: the tap means the work as it stands: what is uncommitted is committed first.
              const plain = f.how === "not_draft";
              const o = await r.openPr(f.taskId, { commit: card.title, ...(f.how === "without" ? { without: true } : {}), ...(plain ? { ready: true } : {}) });
              // D973: opened only with the PR's link GitHub gave back.
              const opened = o.ok ? prLink(o.ref) : undefined;
              if (opened) noteUserAction(f.taskId, `the user opened a ${plain ? "" : "draft "}PR for this task: ${opened}`, { act: "open_pr", ref: opened });
              return result(o.ok, o.message, o.ref, undefined, o.ok ? undefined : there(o));
            }
            case "merge_pr": {
              // D1159: only ever the person's own tap (this frame); what it may do is pr-merge.ts's.
              if (!deps.prMerges) return result(false, "Merging isn't available.");
              const m = await deps.prMerges.act(f.taskId, { ...(typeof f.pr === "string" ? { pr: f.pr } : {}), ...(f.how ? { how: f.how } : {}), ...(typeof f.head === "string" ? { head: f.head } : {}), ...(typeof f.base === "string" ? { base: f.base } : {}) });
              return result(m.ok, m.message, m.ref, undefined, m.ok ? (m.waiting ? { waiting: true } : undefined) : { ...(m.refusal ? { refusal: m.refusal } : {}) });
            }
            // D142: a folder that isn't a repo. 改回去 / Undo all changes (or one entry, path), and
            // 就这样 / Keep the changes. An undo of a folder changed since the task finished
            // comes back with confirm; the client asks, then sends force.
            case "undo": {
              if (!r?.undoFolder) return result(false, "Undo isn't available.");
              const u = await r.undoFolder(f.taskId, { ...(f.path ? { path: f.path } : {}), ...(f.force ? { force: true } : {}) });
              if (u.ok) noteUserAction(f.taskId, f.path ? `the user put one file back as it was before this task (${f.path})` : "the user undid all of this task's changes to the folder: it is exactly as it was before the task");
              return result(u.ok, u.message, undefined, u.confirm);
            }
            case "keep": {
              if (!r?.keepFolder) return result(false, "Keeping isn't available.");
              const k = await r.keepFolder(f.taskId);
              if (k.ok) noteUserAction(f.taskId, "the user kept this task's changes to the folder (they can't be undone any more)");
              return result(k.ok, k.message);
            }
            default:
              return result(false, `unknown action ${(f as { action?: string }).action}`);
          }
        } catch (err) {
          if (link && (err as { offline?: boolean }).offline && !(err as { interrupted?: boolean }).interrupted) return no(refuse("device_away", { device: link.name }));
          if (link && isOldOp(err)) return no(refuse("device_old", { device: link.name }, [{ do: "update", device: link.id }]));
          if (err instanceof RefusedError) return no({ message: err.message, refusal: err.refusal }); // D1165
          return result(false, (err as Error).message);
        }
      }
      case "read":
        log.append({ stream: channelOf(ws.data.partner), origin: "user", kind: "read_receipt", body: { upToSeq: f.upToSeq } }); // D312: the conversation it shows
        // D388: the person is looking (not a socket that reconnected): an early morning may be assembled now.
        if (ws.data.client !== "cli") deps.proactive?.()?.hello(undefined, true);
        return;
      case "devices": {
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        watchDevices();
        ws.data.devices = true;
        if (f.refresh) v.refresh();
        deps.updates?.()?.freshen(); // "up to date" is never older than 15 min when someone looks
        send(ws, await v.frame());
        return;
      }
      case "ability": {
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        watchDevices();
        send(ws, await v.setAbility(f.device, f.ability, f.on, f.named && typeof f.named.token === "string" && typeof f.named.hostname === "string" ? f.named : undefined, f.anyway === true));
        return; // the change pushes a fresh devices frame to every subscriber
      }
      case "cua_setup": {
        // D692 (issue #278): 装 cua-driver on the home from the 用电脑 card. The person's tap
        // is the Go; the installer runs here, and its progress arrives in devices frames.
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        watchDevices();
        if (f.op === "install") v.cuaSetup?.install();
        else if (f.op === "cancel") v.cuaSetup?.cancel();
        return;
      }
      case "pair_code": {
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        send(ws, await v.pairCode());
        return;
      }
      case "lend_code": {
        const l = deps.lend?.();
        if (!l) throw new Error("lending is not available");
        watchDevices(); // the computer that arrives shows in the devices frames this socket gets
        ws.data.devices = true;
        send(ws, l.mint());
        return;
      }
      case "rename_device": {
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        watchDevices();
        send(ws, v.rename(String(f.device ?? ""), String(f.name ?? "")));
        return; // a rename pushes a fresh devices frame to every subscriber
      }
      case "disconnect_device": {
        const v = devicesView();
        if (!v) throw new Error("devices are not available");
        watchDevices();
        send(ws, v.disconnect(String(f.device ?? "")));
        return; // pushes a fresh devices frame to every subscriber
      }
      case "device_update": {
        const u = deps.updates?.();
        const device = String(f.device ?? "local");
        if (!u) return send(ws, { t: "update_result", device, ok: false, reason: "failed", detail: "updates are not available" });
        watchDevices();
        if (f.check) {
          await u.check();
          const v = devicesView();
          const view = v ? (await v.frame()).devices.find((x) => x.id === device || x.name === device)?.update : undefined;
          return send(ws, { t: "update_result", device, ok: true, ...(view ? { update: view } : {}) });
        }
        const r = await u.start(device, typeof f.to === "string" && f.to ? { to: f.to } : {});
        send(ws, r.ok ? { t: "update_result", device, ok: true } : { t: "update_result", device, ok: false, reason: r.reason, ...(r.detail ? { detail: r.detail } : {}) });
        return; // progress pushes fresh devices frames to every subscriber
      }
      case "agent_update": {
        const ag = deps.agents?.();
        const device = String(f.device ?? "local");
        const harness = String(f.harness ?? "");
        if (!ag) return send(ws, { t: "agent_update_result", device, harness, ok: false, reason: "failed", detail: "agent updates are not available" });
        watchDevices();
        if (f.check) {
          await ag.check();
          devicesView()?.changed();
          return send(ws, { t: "agent_update_result", device, harness, ok: true });
        }
        const r = await ag.start(device, harness, { by: "user" });
        send(ws, r.ok ? { t: "agent_update_result", device, harness, ok: true } : { t: "agent_update_result", device, harness, ok: false, reason: r.reason, ...(r.detail ? { detail: r.detail } : {}) });
        return; // progress pushes fresh devices frames to every subscriber
      }
      case "agent_setup": {
        // D363: the device answers with fresh devices frames as each step happens.
        const device = String(f.device ?? "local");
        const action = f.action as import("@ducter/protocol").AgentSetupAction;
        if (!["install", "login", "code", "cancel", "look", "logout"].includes(action)) throw new Error("unknown action");
        watchDevices();
        ws.data.devices = true;
        const strs = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : undefined);
        const hs = strs(f.harnesses);
        const r = deps.agentSetup ? await deps.agentSetup(device, { action, ...(hs ? { harnesses: hs } : {}), ...(typeof f.harness === "string" ? { harness: f.harness } : {}), ...(typeof f.code === "string" ? { code: f.code } : {}), ...(f.slot === "new" || (typeof f.slot === "number" && Number.isInteger(f.slot) && f.slot > 1) ? { slot: f.slot as number | "new" } : {}) }) : { ok: false, reason: "failed" as const };
        if (!r.ok) send(ws, { t: "agent_setup_result", device, action, ok: false, ...(r.reason ? { reason: r.reason } : {}) });
        return;
      }
      case "mem_setup": {
        // D366: Nowledge Mem on a computer for tasks. The connect link goes to that computer's nmem
        // only: never logged, kept or sent back. Progress arrives as fresh devices frames.
        const device = String(f.device ?? "");
        const action = f.action as import("@ducter/protocol").DeviceMemAction;
        if (!["install", "connect", "look"].includes(action)) throw new Error("unknown action");
        watchDevices();
        ws.data.devices = true;
        const link = typeof f.link === "string" && f.link.trim() ? f.link.trim() : undefined;
        const r = deps.memSetup ? await deps.memSetup(device, action, link) : { ok: false, reason: "failed" as const };
        if (!r.ok) send(ws, { t: "mem_setup_result", device, action, ok: false, ...(r.reason ? { reason: r.reason } : {}) });
        return;
      }
      case "records_allow": {
        // D377: the person's yes (or 别再看了) for their own agents' records on a computer for tasks.
        const device = String(f.device ?? "");
        const on = f.on === true;
        watchDevices();
        ws.data.devices = true;
        const r = deps.recordsAllow ? await deps.recordsAllow(device, on) : { ok: false, reason: "failed" as const };
        if (!r.ok) send(ws, { t: "records_allow_result", device, on, ok: false, ...(r.reason ? { reason: r.reason } : {}) });
        return;
      }
      case "update_all": {
        // D224: 全部更新 / Update all (stop: 停止剩下的; dismiss: put a finished plan away).
        const ua = deps.updateAll?.();
        if (!ua) return send(ws, { t: "update_all_result", ok: false, reason: "failed", detail: "updates are not available" });
        watchDevices();
        if (f.stop) return send(ws, { t: "update_all_result", ok: ua.stop(), ...(ua.plan() ? { id: ua.plan()!.id } : {}) });
        // D362: 停止 on one slow agent step; the rest goes on.
        if (typeof f.stopItem === "string") return send(ws, { t: "update_all_result", ok: await ua.stopItem(f.stopItem), ...(ua.plan() ? { id: ua.plan()!.id } : {}) });
        if (f.dismiss) {
          const ok = ua.dismiss();
          devicesView()?.changed();
          return send(ws, { t: "update_all_result", ok });
        }
        const r = await ua.start(f.by === "cli" ? "cli" : "user");
        send(ws, r.ok ? { t: "update_all_result", ok: true, id: r.id } : { t: "update_all_result", ok: false, reason: r.reason, ...(r.detail ? { detail: r.detail } : {}) });
        return; // progress pushes fresh devices frames to every subscriber
      }
      case "mem_plugin_install": {
        // D169: the user tapped 装上 / Install: that is their Go for this one setup task.
        const device = String(f.device ?? "local");
        const harness = String(f.harness ?? "");
        const mp = deps.memPlugins?.();
        if (!mp) return send(ws, { t: "mem_plugin_result", device, harness, ok: false, reason: "failed" });
        watchDevices();
        // D470; D480: the Space the person chose in place, by Mem's exact id.
        const space = f.what === "mailbox" && f.space && typeof f.space.id === "string" && f.space.id ? { id: f.space.id, label: String(f.space.label ?? f.space.id) } : undefined;
        const r = await mp.install(device, harness, f.what === "mailbox" ? "mailbox" : undefined, space);
        return send(ws, r.ok ? { t: "mem_plugin_result", device, harness, ok: true, ...(r.taskId ? { taskId: r.taskId } : {}) } : { t: "mem_plugin_result", device, harness, ok: false, reason: r.reason });
      }
      case "anywhere_setup": {
        // D228: 让 Ducter 帮我设好 (the person's tap is the Go for this one task), and the steps its
        // agent runs through `ducter anywhere step`. Progress reaches every client in devices frames.
        const any = deps.anywhere?.();
        if (!any) return send(ws, { t: "anywhere_setup_result", ok: false, reason: "not_home" });
        watchDevices();
        if (f.op === "begin") {
          const r = await any.begin();
          return send(ws, r.ok ? { t: "anywhere_setup_result", ok: true, taskId: r.taskId } : { t: "anywhere_setup_result", ok: false, reason: r.reason === "failed" ? "failed" : r.reason, ...(r.taskId ? { taskId: r.taskId } : {}) });
        }
        if (f.op === "cancel") return any.cancel(), send(ws, { t: "anywhere_setup_result", ok: true });
        if (f.op === "step" && (f.step === "login" || f.step === "create" || f.step === "run")) {
          const r = await any.step(f.step, typeof f.hostname === "string" ? { hostname: f.hostname } : {});
          return send(ws, { t: "anywhere_setup_result", ok: r.state !== "failed", step: r });
        }
        return send(ws, { t: "anywhere_setup_result", ok: false, reason: "failed", detail: "op" });
      }
      case "helper_stop":
      case "helper_resume": {
        // D494: the person's tap on a helper's row is the Go; the settings frame follows the change.
        if (!deps.helpers || typeof f.id !== "string") throw new Error("helpers are not available");
        ws.data.settings = true;
        await (f.t === "helper_stop" ? deps.helpers.stop(f.id) : deps.helpers.resume(f.id));
        return;
      }
      case "bridge_connect":
      case "bridge_only_here":
      case "bridge_disconnect": {
        // D205: the user's tap on 接上 / 断开 in Settings › 伙伴 is their Go for this one call.
        // D324: 改由这台收 / 只留这台 is the Go for connecting here and ending the other homes' connections.
        if (!deps.settings || !deps.bridgeLink) throw new Error("settings are not available");
        ws.data.settings = true;
        // Each step pushes a fresh settings frame (connecting…, then connected or Mem's refusal).
        await (f.t === "bridge_connect" ? deps.bridgeLink.connect() : f.t === "bridge_only_here" ? deps.bridgeLink.onlyHere() : deps.bridgeLink.disconnect());
        return;
      }
      case "bridge_pick_space": {
        // D705 (issue 284): the person picked which of several "Only me" places the home uses for
        // the connect. A local write for this home; the connect itself still runs only on their tap.
        if (!deps.settings || !deps.bridgeLink || typeof f.spaceId !== "string") throw new Error("settings are not available");
        ws.data.settings = true;
        await deps.bridgeLink.pickSpace(f.spaceId);
        return;
      }
      case "bridge_mem_open": {
        // D329: the Nowledge Mem app on the home isn't open: the tap opens it there.
        if (!deps.settings || !deps.bridgeLink) throw new Error("settings are not available");
        ws.data.settings = true;
        await deps.bridgeLink.openMem();
        return;
      }
      case "bridge_mem_install":
      case "bridge_mem_sign_in": {
        // D225: the tap on 装上 / 更新 / 登录 is the user's Go for this one step on the home. The
        // link is passed straight to nmem: never logged, kept or sent back.
        if (!deps.settings || !deps.bridgeLink) throw new Error("settings are not available");
        ws.data.settings = true;
        await (f.t === "bridge_mem_install" ? deps.bridgeLink.installMem() : deps.bridgeLink.signInMem(typeof f.link === "string" ? f.link : ""));
        // D375: what Mem's doctor says follows a new sign-in or a new nmem at once.
        void deps.memHealth?.refresh();
        return;
      }
      case "mem_health": {
        // D375: 再看一次 / Check again on Settings › 记忆: read-only; the settings frame follows when it changed.
        ws.data.settings = true;
        if (!f.setup) {
          await deps.memHealth?.refresh();
          return;
        }
        // D664: the setup's look again (its pane opened, the person came back, 再看一次): Mem's doctor
        // and the home's own look at nmem (version, sign-in, the place, the connection), both read-only,
        // then this socket hears the result even when nothing changed, so its spinner ends.
        await Promise.all([deps.memHealth?.refresh(), deps.bridgeLink?.lookAgain()]);
        if (deps.settings) send(ws, await settingsFrame());
        return;
      }
      case "settings": {
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        send(ws, await settingsFrame());
        return;
      }
      case "settings_set": {
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        // What it thinks with must be an AI agent signed in on the Mac Ducter runs on, and one
        // that can be the partner (D89).
        const b = f.patch?.brain;
        if (b && devicesView()) {
          const home = (await devicesView()!.frame()).devices.find((d) => d.home);
          const h = home?.harnesses.find((x) => x.harness === b.harness);
          if (!h?.canBePartner) {
            // D150: never an agent the home doesn't have signed in (it would break the partner).
            const name = isHarnessId(b.harness) ? harnessName(b.harness) : b.harness;
            send(ws, { t: "error", message: `${name} isn't signed in on ${home?.name ?? "the computer Ducter runs on"}, so it can't be what ${deps.core.persona.name} thinks with.` });
            send(ws, await settingsFrame());
            return;
          }
        }
        // A change pushes a fresh frame to every subscriber; nothing changed: answer this one.
        if (!deps.settings.set(f.patch ?? {}).length) send(ws, await settingsFrame());
        return;
      }
      case "memory_forget": {
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        const how = await deps.settings.forget(f.seq);
        send(ws, await settingsFrame(how ? { seq: f.seq, how } : undefined));
        return;
      }
      case "memory_undo": {
        // D329: 撤销 / Undo on a fresh Noted line. Taken back: every subscriber gets the frame (undone);
        // not: D669 (#4) settings' undoFailed listeners push `undid.ok false` to every subscriber,
        // so the line stays as it was and every window says why.
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        await deps.settings.undo(Number(f.seq));
        return;
      }
      case "setting_undo": {
        // D815: 撤销 / Undo on a fresh setting line: back through Settings' own write. The
        // settings frame and the line's undone event reach every subscriber; nothing to answer.
        deps.core.settingTalk?.undo(Number(f.seq));
        return;
      }
      case "memory_confirm": {
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        // A change pushes a fresh frame to every subscriber; nothing changed: answer this one.
        if (!deps.settings.confirm(Number(f.seq))) send(ws, await settingsFrame());
        return;
      }
      case "memory_correct": {
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        const how = await deps.settings.correct(Number(f.seq), String(f.title ?? ""));
        send(ws, await settingsFrame(undefined, how ? { seq: f.seq, how } : undefined));
        return;
      }
      case "mem_forget":
      case "mem_fix": {
        // D321: the Memory page's own rows. D652: the page hears from Mem, not from its own tap:
        // a success (the fresh settings frame already follows) says the partner's line; a refusal
        // answers this socket alone with the row as it was and why, in D590's words. No optimistic
        // change is the page's, so a refusal has nothing to undo.
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        const op = f.t === "mem_fix" ? "fix" : "forget";
        const seq = f.t === "mem_fix" && typeof f.seq === "number" && Number.isInteger(f.seq) && f.seq > 0 ? f.seq : undefined;
        const r =
          f.t === "mem_fix"
            ? seq !== undefined
              ? // D708: the 想起了 card's 改, kept against that line's seq so every client reads the
                // corrected words and 忘掉 names the memory that now holds them.
                await deps.settings.fixRecall(seq, String(f.title ?? ""), f.kind && ["preference", "decision", "fact", "other"].includes(f.kind) ? (f.kind as MemItem["kind"]) : undefined)
              : await deps.settings.fixMem(String(f.id ?? ""), String(f.title ?? ""), f.kind && ["preference", "decision", "fact", "other"].includes(f.kind) ? (f.kind as MemItem["kind"]) : undefined)
            : await deps.settings.forgetMem(String(f.id ?? ""));
        send(ws, { t: "mem_done", id: String(f.id ?? ""), op, ok: r.ok, ...(r.ok ? { ...(r.title ? { title: r.title } : {}), ...(r.id ? { newId: r.id } : {}) } : { why: r.why }), ...(seq !== undefined ? { seq } : {}) } as ServerFrame);
        return;
      }
      case "mem_answer": {
        // D465: one of Mem's asks settled from the page. Mem took it: a fresh frame reaches every
        // subscriber (the ask leaves); it didn't: this socket hears so, and the ask stays.
        if (!deps.settings) throw new Error("settings are not available");
        ws.data.settings = true;
        const answer = String(f.answer ?? "") as MemCheckAnswer;
        const ok = await deps.settings.answerMem(String(f.id ?? ""), answer);
        send(ws, { t: "mem_answered", id: String(f.id ?? ""), answer, ok });
        if (!ok) send(ws, await settingsFrame());
        return;
      }
      case "mem_undo": {
        // D961: 撤销 / Undo on two memories the partner settled. Mem took it: the Log says so
        // and Done for you reads it again (撤回了); it didn't: this socket hears one line, the item stays.
        if (!deps.settings) throw new Error("settings are not available");
        const ok = await deps.settings.undoMem(Number(f.seq));
        if (!ok) send(ws, { t: "error", message: "mem_undo:refused" });
        return;
      }
      case "mem_find": {
        if (!deps.settings) throw new Error("settings are not available");
        const q = String(f.q ?? "").slice(0, 120);
        const items = await deps.settings.findMem(q);
        send(ws, { t: "mem_found", q, ok: items !== undefined, items: items ?? [] });
        return;
      }
      case "rules": {
        if (!deps.rules) throw new Error("rules are not available");
        ws.data.rules = true;
        send(ws, await rulesFrame());
        return;
      }
      case "pin": {
        if (!deps.pins) throw new Error("pins are not available");
        if (ws.data.partner) throw new Error("pinning is only in the default conversation for now");
        const r = deps.pins.pin(Number(f.seq), Number(f.index));
        // A new pin reaches every socket through onChange; a refusal (or one already pinned) only this one.
        if (!r.ok) send(ws, pinsFrame(r.error));
        else if (r.already) send(ws, pinsFrame());
        return;
      }
      case "unpin": {
        if (!deps.pins) throw new Error("pins are not available");
        if (!deps.pins.unpin(String(f.id ?? ""))) send(ws, pinsFrame("gone"));
        return;
      }
      case "apps": {
        if (!deps.apps) throw new Error("apps are not available");
        return send(ws, appsFrame());
      }
      case "app_open": {
        // D405: the document a client runs, composed with its bridge for that client's transport.
        if (!deps.apps) throw new Error("apps are not available");
        const id = String(f.id ?? "");
        const m = deps.apps.get(id);
        if (!homeApp(m)) return send(ws, { t: "app_open", id, gone: true });
        const app = deps.apps.open(id, { transport: f.transport === "fetch" ? "fetch" : "message", dark: f.dark === true, lang: typeof f.lang === "string" ? f.lang.slice(0, 16) : "en" });
        deps.apps.touch(id);
        // The web frames it from this home by a one-app token (its page forbids inline scripts in srcdoc).
        const token = f.transport === "fetch" ? undefined : deps.apps.frameToken(id, { dark: f.dark === true, ...(typeof f.lang === "string" ? { lang: f.lang.slice(0, 16) } : {}) });
        return send(ws, app ? { t: "app_open", id, app: { ...app, ...(token ? { src: `/app-frame/${token}` } : {}) } } : { t: "app_open", id, gone: true });
      }
      case "app_put": {
        if (!deps.apps) throw new Error("apps are not available");
        const r = deps.apps.put(String(f.id ?? ""), String(f.key ?? ""), f.value ?? null, "app");
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "app_ask": {
        // D405: the app's ducter.ask: the person's message from that app (they tapped in it), once
        // at a time and at most APP_ASKS_PER_HOUR an hour. Its answer is the partner's next message.
        if (!deps.apps) throw new Error("apps are not available");
        const id = String(f.id ?? "");
        const ref = String(f.ref ?? "").slice(0, 40);
        const text = String(f.text ?? "").replace(/[\p{Cc}]/gu, (c) => (c === "\n" ? c : " ")).trim().slice(0, APP_ASK_MAX);
        const m = deps.apps.get(id);
        const may = !homeApp(m) ? "gone" : !text ? "empty" : deps.apps.mayAsk(id);
        if (may !== "ok") return send(ws, { t: "app_ask_refused", id, ref, why: may });
        deps.apps.asked(id, ref);
        const toMaker = makerStream(m!);
        logUserMessage(log, decisions, { text, app: { id, name: m!.name, ask: ref }, ...(toMaker ? { stream: toMaker } : {}) });
        return;
      }
      case "app_read": {
        // D1044: ducter.read(name): one of the app's declared reads, run by the home on the person's Go.
        if (!deps.apps) throw new Error("apps are not available");
        const id = String(f.id ?? "");
        const ref = String(f.ref ?? "").slice(0, 40);
        const m = deps.apps.get(id);
        if (!homeApp(m) || !deps.appReads) return send(ws, { t: "app_read_result", id, ref, ok: false, why: "gone" });
        const name = String(f.name ?? "").slice(0, 40);
        // D1105: stamped before it is read, so a change in between is told, never missed.
        const watch = (ws.data.appWatch ??= new Map());
        if (watch.size < 64) watch.set(`${id}\n${name}`, deps.appReads.stamp(id, name));
        const r = await deps.appReads.read(id, name);
        return send(ws, r.ok ? { t: "app_read_result", id, ref, ok: true, value: r.value, at: r.at } : { t: "app_read_result", id, ref, ok: false, why: r.why, ...(r.message ? { message: r.message } : {}) });
      }
      case "app_act": {
        // D1105: ducter.act: one of the person's own task gestures, by their hand in the app, once they
        // said Go to it. Each goes through the same door the Tasks page uses, and comes back in one tap.
        const id = String(f.id ?? "");
        const ref = String(f.ref ?? "").slice(0, 40);
        const no = (why: "unknown" | "waiting" | "limit" | "failed" | "gone", message?: string) => send(ws, { t: "app_read_result", id, ref, ok: false, why, ...(message ? { message } : {}) });
        if (!deps.apps || !deps.appReads || !homeApp(deps.apps.get(id))) return no("gone");
        const undo = typeof f.undo === "string" ? f.undo.slice(0, 80) : undefined;
        const task = typeof f.task === "string" ? f.task.slice(0, 64) : "";
        const may = deps.appReads.mayAct(id, undo ? undefined : task);
        if (may !== "ok") return no(may, may === "waiting" ? "waits for the person's Go" : may === "limit" ? "too many at once" : "no such task, or this app may not change tasks");
        try {
          if (undo) {
            const [kind, t] = undo.split(":");
            const card = t ? tasks.get(t) : undefined;
            if (kind === "going" || kind === "round" || kind === "pin" || kind === "unpin") {
              if (!card || !deps.past || deps.appReads.mayAct(id, t) !== "ok") return no("unknown");
              markTask(t!, kind === "going" || kind === "round" ? { going: kind === "round" } : { starred: kind === "unpin" }, card);
            } else {
              const r = core.bulkUndo ? await core.bulkUndo(undo) : { ok: false, undone: 0 };
              if (!r.ok) return no("failed", "too late to undo");
            }
            return send(ws, { t: "app_read_result", id, ref, ok: true, value: {} });
          }
          const card = tasks.get(task)!;
          const act = f.act as import("@ducter/protocol").AppAct | undefined;
          if (act === "keep_going" || act === "pin" || act === "unpin") {
            if (!deps.past) return no("failed");
            markTask(task, act === "keep_going" ? { going: true } : { starred: act === "pin" }, card);
            return send(ws, { t: "app_read_result", id, ref, ok: true, value: { undo: `${act === "keep_going" ? "going" : act}:${task}` } });
          }
          // D1099: its round is done and they were still in it: finishing is their word alone.
          if (act === "finish" && card.going && deps.past && card.attention !== "working" && card.attention !== "queued") {
            markTask(task, { going: false }, card);
            return send(ws, { t: "app_read_result", id, ref, ok: true, value: { undo: `round:${task}` } });
          }
          const op = act === "finish" ? "end" : act === "put_down" ? "drop" : act === "continue" || act === "pause" ? act : undefined;
          if (!op || !core.bulk) return no("unknown", "no such act");
          const r = await core.bulk({ op, taskIds: [task] });
          if (!r.done && !r.pending) return no("failed", "nothing to do");
          // later: it is at work, and finishes when this round ends.
          return send(ws, { t: "app_read_result", id, ref, ok: true, value: { undo: r.batchId, ...(r.pending ? { later: true } : {}) } });
        } catch (e) {
          return no("failed", (e as Error).message.slice(0, 200));
        }
      }
      case "app_back": {
        if (!deps.apps) throw new Error("apps are not available");
        const r = deps.apps.back(String(f.id ?? ""));
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "app_remove": {
        if (!deps.apps) throw new Error("apps are not available");
        deps.apps.remove(String(f.id ?? ""));
        return;
      }
      case "app_restore": {
        // D410: 撤销 / Undo a delete (the shelf's toast, the card's Undo).
        if (!deps.apps) throw new Error("apps are not available");
        const r = deps.apps.restore(String(f.id ?? ""));
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "project_change": {
        // D654 (private research, 2026-11-27 §3.2): the project row's ⋯, kept on the home so every device sees it.
        const r = core.projectChange?.(f.change);
        if (!r) throw new Error("projects can't be changed here");
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "view_save": {
        // D662 (private research, 2026-11-27 §3.5): a view saved on the home (views.json), so every device has it.
        const r = core.viewSave?.(f.view, f.remove === true);
        if (!r) throw new Error("views can't be kept here");
        if (!r.ok) throw new Error(r.error);
        return send(ws, { t: "view_saved", views: r.views });
      }
      case "task_bulk": {
        // D662 (private research, 2026-11-27 §3.5): the selection's one gesture. Every task goes through its
        // own door in core; the batch is logged once and its undo lasts ten seconds.
        if (!core.bulk) throw new Error("Many at once isn't available here.");
        const r = await core.bulk({ op: f.op, taskIds: Array.isArray(f.taskIds) ? f.taskIds.filter((x): x is string => typeof x === "string") : [], ...(typeof f.device === "string" && f.device ? { device: f.device } : {}), ...(typeof f.harness === "string" && f.harness ? { harness: f.harness } : {}), ...(typeof f.model === "string" && f.model ? { model: f.model } : {}) });
        return send(ws, { t: "task_bulk_result", ...r });
      }
      case "task_bulk_undo": {
        const r = core.bulkUndo ? await core.bulkUndo(String(f.batchId ?? "")) : { ok: false, undone: 0, message: "Undo isn't available here." };
        return send(ws, { t: "task_bulk_undone", batchId: String(f.batchId ?? ""), ...r });
      }
      case "app_set": {
        // D410: the shelf's 「⋯」: rename, pin, stop a routine updating it.
        if (!deps.apps) throw new Error("apps are not available");
        const id = String(f.id ?? "");
        const m = deps.apps.get(id);
        if (!homeApp(m)) throw new Error("gone");
        const r = deps.apps.set(id, { ...(typeof f.name === "string" ? { name: f.name } : {}), ...(typeof f.pinned === "boolean" ? { pinned: f.pinned } : {}), ...(f.untask === true ? { untask: true } : {}) });
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "app_summary": {
        // D410: the app's own line for its tile (ducter.summary), from whichever device has it open.
        if (!deps.apps) return;
        const id = String(f.id ?? "");
        const m = deps.apps.get(id);
        if (homeApp(m)) deps.apps.summarize(id, String(f.text ?? ""));
        return;
      }
      case "app_error": {
        // D422: the app's page threw on a device: kept on that version, its tile and window say so with a fix.
        if (!deps.apps) return;
        const id = String(f.id ?? "");
        const m = deps.apps.get(id);
        if (homeApp(m) && typeof f.version === "number") deps.apps.broke(id, f.version, String(f.text ?? ""));
        return;
      }
      case "pin_tick": {
        if (!deps.pins) throw new Error("pins are not available");
        if (!deps.pins.tick(String(f.id ?? ""), String(f.item ?? ""), f.on === true)) send(ws, pinsFrame("gone"));
        return;
      }
      case "standin_undo": {
        if (!deps.standIn) throw new Error("answers for you are not available");
        const r = deps.standIn.undo(String(f.decisionId ?? ""));
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "standin_view": {
        send(ws, standInFrame());
        return;
      }
      case "standin_rung": {
        if (!deps.standIn?.move) throw new Error("answers for you are not available");
        const r = deps.standIn.move(String(f.kind ?? ""), f.dir === "down" ? "down" : "up");
        if (!r.ok) throw new Error(r.error);
        send(ws, standInFrame());
        return;
      }
      case "standing_revoke": {
        if (!deps.standing || !deps.rules) throw new Error("standing permissions are not available");
        ws.data.rules = true;
        // A revoke pushes a fresh frame to every subscriber; an unknown id: answer this one.
        if (!deps.standing.revoke(String(f.id ?? ""))) send(ws, await rulesFrame());
        return;
      }
      case "connection_never": {
        // D774 (#353): Never taken back for one write: its exact deny entry goes; it asks again.
        if (!deps.connections || !deps.rules) throw new Error("connections are not available");
        ws.data.rules = true;
        deps.connections.setNever?.(String(f.connectionId ?? ""), String(f.action ?? ""), false);
        send(ws, await rulesFrame());
        return;
      }
      case "write_undo": {
        // D774 (#353): Undo on a write done without asking: its inverse, once, on this tap; never retried.
        if (!deps.connections) throw new Error("connections are not available");
        // The inverse travels on the write's own record (the service's, or the one the person named).
        const r = await deps.connections.undo(String(f.callId ?? ""));
        if (!r.ok) throw new Error(r.error);
        return;
      }
      case "words_undo": {
        // D832 (research/271 §4.1): 撤回 / Undo on a send the person's own words allowed, inside its window (a no-op after).
        if (!deps.connections) throw new Error("connections are not available");
        deps.connections.undoWords?.(String(f.callId ?? ""));
        return;
      }
      case "rule_where": {
        // D538: 关于这台 / About this computer: a placement rule added, or one changed (多放 / 少放, which work).
        if (!deps.rules) throw new Error("rules are not available");
        ws.data.rules = true;
        const device = String(f.device ?? "").trim();
        const work = f.work === "heavy" || f.work === "web" ? f.work : "all";
        if (!device) return send(ws, await rulesFrame());
        // #781: a rule narrowed to some words keeps them, in its words too.
        const lang = typeof f.lang === "string" ? f.lang : undefined;
        const was = typeof f.id === "string" && f.id ? deps.rules.list().find((r) => r.id === f.id && r.where) : undefined;
        const text = placeRuleText(lang, device, f.avoid === true, work) + (was?.match.length ? ((lang ?? "").toLowerCase().startsWith("zh") ? `（${was.match.slice(0, 3).join("、")}）` : ` (${was.match.slice(0, 3).join(", ")})`) : "");
        deps.rules.addWhere({ text, device, ...(f.avoid === true ? { avoid: true } : {}), ...(work === "heavy" ? { heavy: true } : work === "web" ? { web: true } : {}), ...(typeof f.id === "string" && f.id ? { id: f.id } : {}) });
        return;
      }
      case "rule_remove": {
        if (!deps.rules) throw new Error("rules are not available");
        ws.data.rules = true;
        // A removal pushes a fresh frame to every subscriber; an unknown id: answer this one.
        if (!deps.rules.remove(String(f.id ?? ""))) send(ws, await rulesFrame());
        return;
      }
      case "candidates": {
        if (!deps.loadout) throw new Error("candidates are not available");
        send(ws, { t: "candidates", taskId: f.taskId, candidates: await deps.loadout.candidates(f.taskId, { every: true }) }); // D1144: every agent, not the first three
        return;
      }
      case "account_usage": {
        // D288: the agent's own limits for a task's context card.
        const h = String(f.harness ?? "");
        const device = typeof f.device === "string" && f.device ? f.device : undefined;
        const a = deps.accountUsage ? await deps.accountUsage.get(h, f.fresh === true, device) : { why: "unsupported" as const };
        send(ws, { t: "account_usage", harness: h, ...(device ? { device } : {}), ...(a.usage ? { usage: a.usage } : {}), ...(a.why ? { why: a.why } : {}) });
        return;
      }
      case "task_switch": {
        if (!deps.loadout) throw new Error("switching is not available");
        let r: { ok: boolean; message?: string; refused?: MoveRefused; refusal?: Refusal };
        try {
          r = await deps.loadout.switchTask(f.taskId, String(f.harness ?? ""), f.model || undefined, deps.runner(), typeof f.device === "string" && f.device ? f.device : undefined, typeof f.effort === "string" && f.effort ? f.effort : undefined, undefined, { byPerson: true });
        } catch (err) {
          r = { ok: false, message: (err as Error).message };
        }
        send(ws, { t: "action_result", taskId: f.taskId, action: "switch", ok: r.ok, ...(r.message ? { message: r.message } : {}), ...(r.refused ? { moveRefused: r.refused } : {}), ...(!r.ok && r.refusal ? { refusal: r.refusal } : {}) });
        return;
      }
      case "close_computer": {
        if (!deps.closing) throw new Error("closing is not available");
        // D292: the conversation's language (the setting, else what the person writes in).
        const r = await deps.closing.ask(String(f.device ?? ""), talkLang(deps.settings, deps.core.log) ?? "en");
        send(ws, r.ok ? { t: "close_result", device: String(f.device ?? ""), ok: true, ...(r.none ? { none: true } : {}), ...(r.decisionId ? { decisionId: r.decisionId } : {}) } : { t: "close_result", device: String(f.device ?? ""), ok: false, message: r.message });
        return;
      }
      case "connections": {
        if (!deps.connections) throw new Error("connections are not available");
        ws.data.connections = true;
        watchLook();
        watchOwn();
        send(ws, connectionsFrame());
        // D222: list the calendar accounts' calendars (cached); the frame follows when they change.
        watchCal();
        void deps.calendar?.()?.refresh().catch(() => {});
        const si = deps.connections.signInView();
        if (si) send(ws, { t: "connection_signin", signIn: si });
        // D222: a cold home lists its accounts only after the recheck; read the calendar lists then.
        void deps.connections
          .recheck()
          .then(() => deps.calendar?.()?.refresh())
          .catch(() => {});
        return;
      }
      case "connection_signin_cancel": {
        deps.connections?.cancelSignIn();
        return;
      }
      case "connection_reauth": {
        if (!deps.connections) throw new Error("connections are not available");
        ws.data.connections = true;
        const r = await deps.connections.reauth(String(f.id ?? ""), ws.data.origin);
        if (!r.ok) send(ws, { t: "connection_result", ok: false, reason: r.reason });
        return;
      }
      case "phone_voice": {
        if (!deps.phone) throw new Error("calls are not available");
        ws.data.connections = true;
        const action = f.action;
        if (!["record", "on", "off", "delete", "refresh"].includes(action)) throw new Error("unknown voice action");
        // The owner's own tap on the phone card is their yes; these are the words passed with it.
        const words = `Yes. (The person tapped "${action === "on" ? "use my voice" : action === "off" ? "stop using my voice" : action === "delete" ? "delete my voice" : "record my voice"}" in Ducter's settings.)`;
        const r = await deps.phone.voice(action, words);
        send(ws, { t: "phone_voice_result", action, ok: r.ok, ...(r.url ? { url: r.url } : {}), ...(r.reason ? { reason: r.reason } : {}), ...(r.message ? { message: r.message } : {}) });
        send(ws, connectionsFrame());
        return;
      }
      case "phone_cap": {
        if (!deps.phone) throw new Error("calls are not available");
        ws.data.connections = true;
        const usd = Number(f.usd);
        if (!Number.isFinite(usd) || usd <= 0) throw new Error("a cap is a positive amount");
        await deps.phone.setCap(usd, `Yes. (The person set the daily limit to $${usd} in Ducter's settings.)`);
        send(ws, connectionsFrame());
        return;
      }
      case "own_phone": {
        // D218: the own-number card. The key goes to the home only and never comes back in a frame.
        if (!deps.ownNumber || !deps.connections) throw new Error("calls from your own number are not available here");
        ws.data.connections = true;
        watchOwn();
        const { t: _t, ...a } = f;
        const r = await deps.ownNumber.act(a);
        if (!r.ok) send(ws, { t: "own_phone_result", ok: false, action: a.action, ...(r.error ? { reason: r.error } : {}) });
        send(ws, connectionsFrame());
        return;
      }
      // D278: 在 Pixel Fold 上拨打 / Call on Pixel Fold: a call sheet's own number, dialled by the
      // Ducter app on the person's phone. Only a sheet still open; the do-not-call list holds.
      case "handset_dial": {
        const callId = String(f.callId ?? "");
        const c = deps.phone?.get(callId);
        const result = (r: Omit<Extract<import("@ducter/protocol").ServerFrame, { t: "handset_dial_result" }>, "t" | "callId">) => send(ws, { t: "handset_dial_result", callId, ...r });
        if (!c || c.plan.from !== "self" || !c.plan.sheet || c.state !== "needs_go" || deps.phone?.blocked(c.plan.to)) return result({ ok: false, reason: "no_sheet" });
        if (!deps.handsets) return result({ ok: false, reason: "no_phone" });
        const sh = c.plan.sheet;
        const r = await deps.handsets.dial(typeof f.device === "string" && f.device ? f.device : undefined, { callId, to: c.plan.to, name: c.plan.name, sheet: { goal: c.plan.goal, open: sh.open, ask: sh.ask, dont: sh.dont, note: sh.note } });
        return result(r.ok ? { ok: true, phone: r.phone, how: r.how } : { ok: false, reason: r.reason, ...(r.phone ? { phone: r.phone } : {}), ...(r.error ? { error: r.error } : {}) });
      }
      case "handset_dial_res": {
        const me = ws.data.device?.id;
        if (me) deps.handsets?.dialed(me, { id: String(f.id ?? ""), ok: f.ok === true, ...(f.how === "rang" || f.how === "dialer" || f.how === "note" ? { how: f.how } : {}), ...(typeof f.error === "string" ? { error: f.error.slice(0, 200) } : {}) });
        return;
      }
      case "call_now": {
        if (!deps.phone) throw new Error("calls are not available");
        const r = deps.phone.callNow(String(f.callId ?? ""));
        if (!r.ok) throw new Error(r.error);
        send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      }
      case "call_cancel": {
        if (!deps.phone) throw new Error("calls are not available");
        await deps.phone.cancel(String(f.callId ?? ""), "owner");
        send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      }
      case "connection_add":
      case "connection_oo": {
        if (!deps.connections) throw new Error("connections are not available");
        ws.data.connections = true;
        const r = f.t === "connection_add" ? await deps.connections.add({ url: String(f.url ?? ""), token: f.token, name: f.name, ...(ws.data.origin ? { callbackBase: ws.data.origin } : {}) }) : await deps.connections.addFromOo();
        // D158: what it can read now goes with the answer (the oo kind's from the connections view).
        const apps: OoApp[] | undefined = r.ok ? (("apps" in r ? (r.apps as OoApp[] | undefined) : undefined) ?? deps.connections.view().find((c) => c.id === r.id)?.apps) : undefined;
        send(ws, r.ok ? { t: "connection_result", ok: true, id: r.id, ...(apps ? { readable: apps } : {}) } : { t: "connection_result", ok: false, reason: r.reason });
        if (!r.ok) send(ws, connectionsFrame());
        // D165 §11: the partner speaks in the conversation, once, at the first add.
        else deps.proactive?.()?.added(r.id);
        return;
      }
      case "app_watch": {
        if (!deps.connections) throw new Error("connections are not available");
        ws.data.connections = true;
        const p = deps.proactive?.();
        const patch = { ...(typeof f.watch === "boolean" ? { watch: f.watch } : {}), ...(typeof f.excluded === "boolean" ? { excluded: f.excluded } : {}) };
        const ok = p ? p.setApp(String(f.id ?? ""), String(f.service ?? ""), f.account, patch) : deps.connections.setApp(String(f.id ?? ""), String(f.service ?? ""), f.account, patch);
        if (!ok) send(ws, connectionsFrame());
        return;
      }
      case "cal_pick": {
        const cal = deps.calendar?.();
        if (!cal) throw new Error("calendars are not available");
        ws.data.connections = true;
        if (!cal.pick(String(f.id ?? ""), String(f.service ?? ""), f.account, String(f.calendarId ?? ""), f.seen === true)) send(ws, connectionsFrame());
        return;
      }
      case "media_keys": {
        // D242: a client whose keys ran out (a window left open for a day) asks for new ones.
        send(ws, { t: "media_keys", mediaKeys: core.media?.keysFor?.(f.ids) ?? {} });
        return;
      }
      case "proactive_day": {
        // D226: 今天看了什么 / What it looked at today, under the switch.
        const p = deps.proactive?.();
        if (p) send(ws, { t: "proactive_day", day: p.day() });
        return;
      }
      case "proactive_replay": {
        // D388: minutes, not seconds: answered when done, on this socket only.
        if (!deps.replay) throw new Error("not available");
        const days = typeof f.days === "number" && Number.isFinite(f.days) ? f.days : undefined;
        void deps
          .replay({ ...(days !== undefined ? { days } : {}), web: f.web !== false })
          .then((report) => send(ws, { t: "proactive_replay_result", report }))
          .catch((err: Error) => send(ws, { t: "proactive_replay_result", error: err.message.slice(0, 200) }));
        return;
      }
      case "proactive_week": {
        // D464: read-only, from the Log; answered on this socket only.
        if (!deps.week) throw new Error("not available");
        const weeks = typeof f.weeks === "number" && Number.isFinite(f.weeks) ? f.weeks : undefined;
        try {
          send(ws, { t: "proactive_week_result", report: deps.week(weeks) });
        } catch (err) {
          send(ws, { t: "proactive_week_result", error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "proactive_cross": {
        // D502: one shadow pass now, logged like the daily one; answered on this socket only, never said.
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        void p
          .cross("asked")
          .then((run) => send(ws, { t: "proactive_cross_result", run }))
          .catch((err: Error) => send(ws, { t: "proactive_cross_result", error: err.message.slice(0, 200) }));
        return;
      }
      case "shadow_review": {
        // D674: the review of what the shadow noticed (the card and `ducter proactive review`); read-only, this socket only.
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        try {
          send(ws, { t: "shadow_review_result", review: p.shadowReview(f.week === true) });
        } catch (err) {
          send(ws, { t: "shadow_review_result", error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "shadow_label": {
        // D674: one verdict, kept once in the Log (partner stream); never wakes the partner, never said.
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        const verdict = f.verdict === "yes" || f.verdict === "no" || f.verdict === "stop" ? f.verdict : undefined;
        if (!verdict || typeof f.findingId !== "string") {
          send(ws, { t: "shadow_review_result", error: "bad_label" });
          return;
        }
        const r = p.shadowLabel(f.findingId, verdict);
        send(ws, "review" in r ? { t: "shadow_review_result", review: r.review } : { t: "shadow_review_result", error: r.error });
        return;
      }
      case "keep_export": {
        // D829 (research/266): read-only; answered on this socket only.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "keep_export_result", error: "not available" });
        const r = await s.exportText(String(f.keep ?? "").slice(0, 200)).catch((err: Error) => ({ ok: false as const, error: err.message.slice(0, 200) }));
        send(ws, r.ok ? { t: "keep_export_result", id: r.id, text: r.text } : { t: "keep_export_result", error: r.error });
        return;
      }
      case "keep_adopt": {
        // D829: without go, the plan (reads the file, changes nothing); with go and the sha the
        // plan showed, the person's Go from their own terminal: the Keep is bound to that file.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "keep_adopt_result", error: "not available" });
        const repo = String(f.repo ?? "").slice(0, 200);
        const path = String(f.path ?? "").slice(0, 400);
        const keep = typeof f.keep === "string" && f.keep.trim() ? f.keep.slice(0, 200) : undefined;
        const r = f.go === true && typeof f.sha === "string" ? await s.adopt(repo, path, keep, f.sha) : await s.plan(repo, path, keep);
        send(ws, r.ok ? { t: "keep_adopt_result", plan: r.plan, ...(f.go === true ? { bound: true } : {}), ...("waitsForGo" in r && r.waitsForGo ? { waitsForGo: true } : {}) } : { t: "keep_adopt_result", error: r.error });
        return;
      }
      case "auto_plan": {
        // D831 (design/auto.md §8.1): what merging the working tree would do, computed
        // by the home; read-only, answered on this socket only.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "auto_plan_result", me: "", rows: [], error: "not available" });
        const me = await s.me().catch(() => "");
        try {
          const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 64 * 1024) : null);
          const rows = await s.planFiles(
            String(f.repo ?? "").slice(0, 200),
            String(f.head ?? "").slice(0, 80),
            (f.files ?? []).map((x) => ({ path: String(x.path ?? "").slice(0, 400), text: text(x.text), base: text(x.base) })),
          );
          send(ws, { t: "auto_plan_result", me, rows });
        } catch (err) {
          send(ws, { t: "auto_plan_result", me, rows: [], error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "auto_apply": {
        // D831: without go, the rows; with go and the head they were shown at, the keeper's
        // own act from their client (terminal true binds, applies what narrows and prunes; false
        // only looks and files the asks). Never applies a widening.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "auto_apply_result", me: "", head: "", rows: [], error: "not available" });
        const me = await s.me().catch(() => "");
        const paths = (f.paths ?? []).map((x) => String(x ?? "").slice(0, 400)).filter(Boolean);
        const r = await s.apply(String(f.repo ?? "").slice(0, 200), { ...(paths.length ? { paths } : {}), ...(f.go === true ? { go: true as const } : {}), ...(typeof f.head === "string" ? { head: f.head.slice(0, 80) } : {}), ...(f.prune === true ? { prune: true as const } : {}), ...(f.terminal === true ? { terminal: true as const } : {}) });
        send(ws, r.ok ? { t: "auto_apply_result", me, head: r.result.head, rows: r.result.rows, ...(r.result.done ? { done: r.result.done } : {}) } : { t: "auto_apply_result", me, head: "", rows: [], error: r.error });
        return;
      }
      case "auto_pull": {
        // D831 §8.3: the keeper's pending changes brought into the checkout's files.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "auto_pull_result", files: [], error: "not available" });
        try {
          const files = await s.pull(String(f.repo ?? "").slice(0, 200), (f.files ?? []).map((x) => ({ path: String(x.path ?? "").slice(0, 400), text: String(x.text ?? "").slice(0, 64 * 1024) })));
          send(ws, { t: "auto_pull_result", files });
        } catch (err) {
          send(ws, { t: "auto_pull_result", files: [], error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "auto_export_all": {
        // D831 §8.4: every unbound Auto on this home, runs-on filled; writes nothing.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "auto_export_all_result", me: "", files: [], error: "not available" });
        const r = await s.exportAll();
        send(ws, r.ok ? { t: "auto_export_all_result", me: r.me, files: r.files } : { t: "auto_export_all_result", me: "", files: [], error: r.error });
        return;
      }
      case "auto_whoami": {
        // D831 (brief e §7): the exact runs-on value this home writes in a file.
        const s = deps.keepSpecs?.();
        if (!s) return send(ws, { t: "auto_whoami_result", reason: "signed_out" });
        const r = await s.whoami().catch(() => ({ reason: "signed_out" as const }));
        send(ws, { t: "auto_whoami_result", ...r });
        return;
      }
      case "auto_skill_export": {
        // D928: Autos as their SKILL.md; the CLI writes them where it was told.
        const s = deps.skillAutos?.();
        if (!s) return send(ws, { t: "auto_skill_export_result", files: [], error: "not available" });
        try {
          const names = f.all ? undefined : (f.names ?? []).map((x) => String(x ?? "").slice(0, 200)).filter(Boolean);
          const r = await s.exportFiles(names);
          send(ws, { t: "auto_skill_export_result", files: r.files, ...(r.missing.length ? { missing: r.missing } : {}) });
        } catch (err) {
          send(ws, { t: "auto_skill_export_result", files: [], error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "auto_import": {
        // D928: SKILL.md files taken in; what does more only ever becomes its owner's ask.
        const s = deps.skillAutos?.();
        if (!s) return send(ws, { t: "auto_import_result", rows: [], error: "not available" });
        try {
          const files = (f.files ?? []).slice(0, 200).map((x) => ({ path: String(x.path ?? "").slice(0, 400), text: String(x.text ?? "").slice(0, 64 * 1024) }));
          send(ws, { t: "auto_import_result", rows: await s.importFiles(files, f.plan === true) });
        } catch (err) {
          send(ws, { t: "auto_import_result", rows: [], error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "worktrees_plan": {
        // D514: read-only; answered on this socket only.
        const r = deps.runner();
        if (!r?.tidyPlan) {
          send(ws, { t: "worktrees_plan_result", error: "not available" });
          return;
        }
        r.tidyPlan()
          .then((plan) => send(ws, { t: "worktrees_plan_result", plan }))
          .catch((err: Error) => send(ws, { t: "worktrees_plan_result", error: err.message.slice(0, 200) }));
        return;
      }
      case "repairs_week": {
        // D473: read-only, from the Log; answered on this socket only.
        if (!deps.repairs) throw new Error("not available");
        const weeks = typeof f.weeks === "number" && Number.isFinite(f.weeks) ? f.weeks : undefined;
        try {
          send(ws, { t: "repairs_week_result", report: deps.repairs(weeks) });
        } catch (err) {
          send(ws, { t: "repairs_week_result", error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "profile": {
        // D1053: the home's own CPU over the asked seconds; answered on this socket only, one at a time.
        const seconds = typeof f.seconds === "number" && Number.isFinite(f.seconds) ? f.seconds : 30;
        void import("./sampler.ts")
          .then((m) => m.profileFor(seconds, deps.keys?.dataDir))
          .then((report) => send(ws, { t: "profile_result", report }))
          .catch((err: Error) => send(ws, { t: "profile_result", error: err.message.slice(0, 200) }));
        return;
      }
      case "usage_days": {
        // D588: read-only, from the Log; answered on this socket only.
        if (!deps.usage) throw new Error("not available");
        const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
        const days = n(f.days), tz = n(f.tz), top = n(f.top);
        try {
          send(ws, { t: "usage_days_result", report: deps.usage({ ...(days !== undefined ? { days } : {}), ...(tz !== undefined ? { tzOffsetMin: tz } : {}), ...(top !== undefined ? { top } : {}) }) });
        } catch (err) {
          send(ws, { t: "usage_days_result", error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "move_freeze":
      case "move_status":
      case "move_unfreeze":
      case "move_still": {
        // D627: answered on the asking socket only; the CLI (`ducter move`) is the caller.
        if (!deps.move) throw new Error("not available");
        const t = `${f.t}_result` as const;
        try {
          if (f.t === "move_still" && !ws.data.local) throw new Error("only from this computer");
          const move = f.t === "move_freeze" ? deps.move.freeze() : f.t === "move_unfreeze" ? deps.move.unfreeze() : f.t === "move_still" ? deps.move.still() : deps.move.status();
          send(ws, { t, move });
        } catch (err) {
          send(ws, { t, error: (err as Error).message.slice(0, 200) });
        }
        return;
      }
      case "connection_reads": {
        const p = deps.proactive?.();
        send(ws, { t: "connection_reads", id: String(f.id ?? ""), reads: p ? p.reads(String(f.id ?? "")) : [] });
        return;
      }
      case "find_react": {
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        p.react(String(f.findId ?? ""), f.reaction === "mute" ? "mute" : "useful");
        return;
      }
      case "find_open": {
        // D464: 怎么知道的 opened, or 还有几条 brought these finds into view: counted, never learned from.
        const p = deps.proactive?.();
        if (!p) return;
        const ids = Array.isArray(f.findIds) ? f.findIds.filter((x: unknown): x is string => typeof x === "string") : [];
        p.opened(ids, f.what === "more" ? "more" : "how");
        return;
      }
      case "find_undo": {
        // D403: 撤回 / Undo on a drafted reply inside its window (a no-op once it went).
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        p.undo(String(f.findId ?? ""));
        return;
      }
      case "proactive_answer": {
        const p = deps.proactive?.();
        if (!p) throw new Error("not available");
        if (!isProactiveYesNo(f.ask)) throw new Error("unknown ask");
        void p.answer(String(f.noteId ?? ""), f.ask, f.yes === true).catch((err) => console.warn("[ws] proactive:", (err as Error).message));
        return;
      }
      case "connection_remove": {
        if (!deps.connections) throw new Error("connections are not available");
        ws.data.connections = true;
        const ok = deps.connections.remove(String(f.id ?? ""));
        send(ws, ok ? { t: "connection_result", ok: true, id: f.id } : { t: "connection_result", ok: false, reason: "unknown_connection" });
        if (!ok) send(ws, connectionsFrame());
        return;
      }
      case "waiter_action":
      case "routine_action":
      case "until_action": {
        if (!deps.work) throw new Error("work over time is not available");
        const id = f.t === "waiter_action" ? f.waiterId : f.t === "routine_action" ? f.routineId : f.taskId;
        const action = f.action;
        const ok =
          f.t === "waiter_action" ? await deps.work.waiter(String(id ?? ""), f.action)
          : f.t === "routine_action" ? await deps.work.routine(String(id ?? ""), f.action)
          : deps.work.until(String(id ?? ""), f.action);
        send(ws, { t: "action_result", taskId: String(id ?? ""), action, ok, ...(ok ? {} : { message: "not found or already finished" }) });
        // A look that changed nothing logs nothing: send the fresh view anyway.
        if (f.t === "waiter_action") send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      }
      case "task_new_place": {
        const words = typeof f.words === "string" ? f.words.slice(0, 40_000) : "";
        const place = await deps.newTask?.placeOf?.(words, typeof f.device === "string" && f.device ? f.device : undefined);
        return send(ws, { t: "task_new_place", clientId: String(f.clientId ?? ""), ...(place ? { place } : {}) });
      }
      case "task_new_options": {
        if (!deps.newTask) throw new Error("new tasks are not available");
        const offered = await deps.newTask.options(f.place);
        ws.data.firstOffer = firstOffer(offered.places);
        send(ws, { t: "task_new_options", ...offered });
        return;
      }
      case "task_new": {
        if (!deps.newTask) throw new Error("new tasks are not available");
        const id = typeof f.clientId === "string" && f.clientId ? f.clientId : undefined;
        // D341: picked from 待办来源 / To-do sources: a to-do with a live task opens that task, never a second one.
        const ts = deps.taskSources?.();
        const pick = f.item && typeof f.item === "object" && typeof f.item.ref === "string" && typeof f.item.source === "string" ? f.item : undefined;
        const already = pick && ts ? ts.taskOf(pick.ref) : undefined;
        if (already && isActive(already.attention)) return send(ws, { t: "task_new_result", ok: true, ...(id ? { clientId: id } : {}), taskId: already.taskId, card: already });
        const full = pick && ts ? await ts.item(pick.ref, pick.source).catch(() => undefined) : undefined;
        const srcBrief = pick ? briefOf(full ?? pick) : undefined;
        // D357: handed over from Tasks (no place given): the repository's own folder when there is one.
        // D395: the one resolver task_open uses: the computer with its code (or a clone there first).
        const handedTo = async () => {
          // D1266: on the computer they picked, only a copy there.
          if (typeof f.find === "object" && f.find.device) return pick?.where ? deps.newTask!.placeOfRepo?.(pick.where, f.find.device).catch(() => undefined) : undefined;
          const r = pick?.where ? await core.places?.preflight({ place: { kind: "none" }, remote: pick.where, texts: [pick.title ?? ""], userTexts: [] }).catch(() => undefined) : undefined;
          return r?.ok && r.place.kind === "repo" ? r.place : placeForRepo((await deps.newTask!.options().catch(() => ({ places: [] }))).places, pick?.where)?.place;
        };
        // D1266: an app from before sent the first folder on the list as if a hand had picked it. A place that isn't
        // that one was picked; with the first, nobody can tell: the words decide, and the task says so.
        const given = f.place;
        if (given && !f.picked && !f.find && !pick && ws.data.client !== "cli" && (given.kind === "repo" || given.kind === "folder") && !(given.kind === "repo" && (given.clone || given.baseBranch)))
          if (samePlace(given, ws.data.firstOffer ?? firstOffer((await deps.newTask.options().catch(() => ({ places: [] }))).places))) (f.place = undefined), (f.find = true);
        const place = f.place ?? (pick?.kind === "github" && (f.handed === true || f.find) ? await handedTo() : undefined);
        // #295: what the words refer to with @ and / in a New task (a skill as a reference): the
        // brief carries it fenced after the words, as a task's message does.
        const wordsIn = String(f.words ?? "");
        const wanted = liveRefs(wordsIn, cleanRefs(f.refs));
        const held = wanted.length && deps.mentions ? await deps.mentions.resolve(wanted).catch(() => []) : [];
        const withRefBlock = held.length ? withRefs(srcBrief ? `${wordsIn}\n\n${srcBrief}` : wordsIn, held) : undefined;
        // A resend (the client never saw its result): the same answer, nothing opened twice.
        const prior = id ? newTaskSeen.get(id) : undefined;
        const pending =
          prior ??
          // D312: a task or routine made from another partner's conversation is that partner's.
          actAs(ws.data.partner, () => deps.newTask!.open({
            words: wordsIn,
            ...(!pick && ws.data.client !== "cli" ? { typed: true as const } : {}),
            ...(place ? { place } : {}),
            // D1266: a to-do from a repository says which one it is; with no copy of that here, its title is not read for another.
            ...(f.find && (f.place || !place) && !(pick?.kind === "github" && pick.where) ? { find: typeof f.find === "object" && typeof f.find.device === "string" ? { device: f.find.device } : (true as const) } : {}),
            ...(typeof f.harness === "string" && f.harness ? { harness: f.harness } : {}),
            ...(typeof f.model === "string" && f.model ? { model: f.model } : {}),
            ...(typeof f.effort === "string" && f.effort ? { effort: f.effort } : {}),
            ...(f.when && typeof f.when === "object" && typeof f.when.kind === "string" ? { when: f.when } : {}),
            ...(f.media?.length ? { media: mediaOf(f.media) } : {}),
            ...(typeof f.from === "string" && f.from ? { from: f.from } : {}),
            ...(withRefBlock ? { brief: withRefBlock } : srcBrief ? { brief: `${wordsIn}\n\n${srcBrief}` } : {}),
          }));
        if (id && !prior) {
          newTaskSeen.set(id, pending);
          if (newTaskSeen.size > 200) newTaskSeen.delete(newTaskSeen.keys().next().value!);
        }
        const r = await pending;
        const cid = id ? { clientId: id } : {};
        if (!r.ok) send(ws, { t: "task_new_result", ok: false, ...cid, reason: r.reason, message: r.message });
        else if ("routine" in r) {
          send(ws, { t: "task_new_result", ok: true, ...cid, routineId: r.routine.routineId, routine: r.routine });
          // A routine lives outside the channel: push On hand so its shelf shows it now.
          send(ws, { t: "on_hand", onHand: tasks.onHand() });
        } else {
          if (pick && ts && !prior) ts.bind(r.card.taskId, full ?? pick, "you");
          send(ws, { t: "task_new_result", ok: true, ...cid, taskId: r.card.taskId, card: tasks.get(r.card.taskId) ?? r.card });
        }
        return;
      }
      case "project_add": {
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        if (!deps.newTask?.addProject) return send(ws, { t: "project_add_result", ok: false, ...cid, reason: "failed", message: "Projects can't be added here." });
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        send(ws, { t: "project_add_result", ...cid, ...(await deps.newTask.addProject(String(f.path ?? ""), device)) });
        return;
      }
      case "project_clone": {
        const id = typeof f.clientId === "string" && f.clientId ? f.clientId : "";
        const cid = id ? { clientId: id } : {};
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        const dev = device ? { device } : {};
        if (!deps.newTask?.clone) return send(ws, { t: "project_clone_result", ok: false, ...cid, ...dev, reason: "failed", message: "Projects can't be cloned here." });
        let pending = id ? cloneSeen.get(id) : undefined;
        if (!pending) {
          pending = deps.newTask.clone(device, typeof f.address === "string" ? f.address : "");
          if (id) {
            cloneSeen.set(id, pending);
            if (cloneSeen.size > 50) cloneSeen.delete(cloneSeen.keys().next().value!);
          }
        }
        send(ws, { t: "project_clone_result", ...cid, ...dev, ...(await pending) });
        return;
      }
      case "project_new": {
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        const dev = device ? { device } : {};
        if (!deps.newTask?.newFolder) return send(ws, { t: "project_new_result", ok: false, ...cid, ...dev, reason: "failed", message: "Folders can't be made here." });
        send(ws, { t: "project_new_result", ...cid, ...dev, ...(await deps.newTask.newFolder(device, typeof f.name === "string" ? f.name : "")) });
        return;
      }
      case "folder_change": {
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        const dev = device ? { device } : {};
        if (!deps.newTask?.changeFolder) return send(ws, { t: "folder_change_result", ok: false, ...cid, ...dev, reason: "failed", message: "Ducter's folder can't be changed here." });
        const r = await deps.newTask.changeFolder(device, typeof f.path === "string" ? f.path : "");
        send(ws, { t: "folder_change_result", ...cid, ...dev, ...r });
        // The settings store's onChange pushes a fresh settings frame (folderPaths); On hand reads
        // its task places again on the next snapshot.
        if (r.ok) send(ws, { t: "on_hand", onHand: tasks.onHand() } as never);
        return;
      }
      case "git_login": {
        // D272: the token (action token) goes to that computer's gh and nowhere else: never logged.
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        const head = { t: "git_login_state" as const, host: "github.com" as const, ...cid, ...(device ? { device } : {}) };
        const g = deps.newTask?.gitLogin;
        if (!g) return send(ws, { ...head, state: "failed", reason: "failed", message: "GitHub sign-in isn't available here." });
        // D345: 待办来源's 连上 / Connect: signed in on the home, GitHub becomes a source (the same tap asked for it).
        const forTodos = f.for === "todos" && !device;
        const said = async (s: import("@ducter/protocol").GitLoginState) => {
          if (forTodos && s.state === "signed_in") await deps.taskSources?.()?.add("github").catch(() => undefined);
          send(ws, { ...head, ...s });
        };
        if (f.action === "install") {
          // D345: gh isn't on the home: put it there (each step said), then sign in as start does.
          const inst = deps.newTask?.ghInstall;
          if (device || !inst) return send(ws, { ...head, state: "failed", reason: "unsupported", message: "Only the home can put gh on itself." });
          const got = await inst((s) => send(ws, { ...head, ...s }));
          if (got.state !== "signed_out") return said(got);
        }
        const action = f.action === "start" || f.action === "token" || f.action === "cancel" || f.action === "install" ? (f.action === "install" ? "start" : f.action) : "status";
        const first = await g(device, action, action === "token" && typeof f.token === "string" ? f.token : undefined);
        await (action === "status" || action === "cancel" ? send(ws, { ...head, ...first }) : said(first));
        // A sign-in waiting for its code to be entered: its end goes to the same socket.
        if (action === "start" && first.state === "code") await said(await g(device, "wait"));
        return;
      }
      case "folder_browse": {
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        const device = typeof f.device === "string" && f.device && f.device !== "local" ? f.device : undefined;
        const dev = device ? { device } : {};
        if (!deps.newTask?.browse) return send(ws, { t: "folder_browse_result", ok: false, ...cid, ...dev, reason: "failed", message: "Folders can't be looked through here." });
        const path = typeof f.path === "string" && f.path ? f.path : undefined;
        send(ws, { t: "folder_browse_result", ...cid, ...dev, ...(await deps.newTask.browse(device, path)) });
        return;
      }
      // D847: Settings › Accounts' three source tiles (contacts, notes, folders). Every action
      // reads or changes only a local choice; the view comes back to every subscribed socket.
      case "library":
      case "library_refresh":
      case "library_root": {
        const v = deps.library?.();
        if (!v) throw new Error("the source tiles aren't available here");
        ws.data.library = true;
        if (f.t === "library") {
          send(ws, { t: "library", ...v });
          // A contacts tile with sources but no cache yet reads once in the background: a read,
          // never a write, and the tile's line says when it last read.
          if (v.contacts.sources.length && !v.contacts.refreshedAt) void deps.core?.contacts?.refresh().catch(() => undefined);
          return;
        }
        if (f.t === "library_refresh") {
          // Only the contacts cache is read ahead; notes are searched when asked (their tile
          // says how many there are, not when they were read).
          if (f.what === "contacts") await deps.core?.contacts?.refresh().catch(() => undefined);
          libraryChanged();
          return;
        }
        if (f.t === "library_root") {
          const path = typeof f.path === "string" ? f.path.trim() : "";
          if (!path) return;
          const store = f.kind === "notes" ? deps.core?.notes : deps.core?.folders;
          if (!store) return;
          const cur = store.roots();
          store.setRoots(f.op === "add" ? [...new Set([...cur, path])] : cur.filter((x) => x !== path));
          libraryChanged();
          return;
        }
        return;
      }
      // D300: 替你做过的 / Done for you.
      // D341: 待办来源 / To-do sources (task-sources/).
      case "sources":
      case "source_add":
      case "source_set":
      case "source_remove":
      case "source_items": {
        const ts = deps.taskSources?.();
        if (!ts) throw new Error("to-do sources aren't available here");
        offSources ??= ts.onChange(sourcesChanged);
        if (f.t === "sources") {
          ws.data.sources = true;
          send(ws, { t: "sources", ...ts.view() });
          void ts.look().catch(() => {});
          return;
        }
        if (f.t === "source_items" && typeof f.page === "number") {
          // D357: On hand's fold, a page at a time.
          const r = await ts.browse({
            page: f.page,
            ...(typeof f.id === "string" && f.id ? { source: f.id } : {}),
            ...(typeof f.query === "string" ? { query: f.query.slice(0, 200) } : {}),
            ...(typeof f.where === "string" ? { where: f.where.slice(0, 200) } : {}),
            ...(typeof f.tag === "string" && f.tag ? { tag: f.tag.slice(0, 60) } : {}),
            ...(f.review === true ? { review: true } : {}),
          });
          return send(ws, { t: "source_items_result", ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), items: r.items, page: r.page, more: r.more, wheres: r.wheres, tags: r.tags, ...(r.errors.length ? { errors: r.errors } : {}), ...(r.limited ? { limited: true } : {}) });
        }
        if (f.t === "source_items") {
          const r = await ts.items({ ...(typeof f.id === "string" && f.id ? { source: f.id } : {}), ...(typeof f.query === "string" ? { query: f.query.slice(0, 200) } : {}) });
          return send(ws, { t: "source_items_result", ...(typeof f.clientId === "string" ? { clientId: f.clientId.slice(0, 64) } : {}), items: r.items, ...(r.errors.length ? { errors: r.errors } : {}) });
        }
        if (f.t === "source_add") {
          const kind = f.kind === "github" || f.kind === "obsidian" ? f.kind : undefined;
          if (!kind) return send(ws, { t: "source_result", op: "add", ok: false, reason: "unknown" });
          const r = await ts.add(kind, typeof f.path === "string" ? f.path : undefined);
          return send(ws, { t: "source_result", op: "add", ok: r.ok, ...(r.id ? { id: r.id } : {}), ...(r.reason ? { reason: r.reason } : {}) });
        }
        const sid = String(f.id ?? "");
        if (f.t === "source_remove") return send(ws, { t: "source_result", op: "remove", ok: ts.remove(sid), id: sid });
        const ok = ts.set(sid, {
          ...(typeof f.whenNew === "string" ? { whenNew: f.whenNew } : {}),
          ...(typeof f.whenDone === "string" ? { whenDone: f.whenDone } : {}),
          ...(typeof f.folder === "string" ? { folder: f.folder } : {}),
          ...(typeof f.label === "string" ? { label: f.label } : {}),
          ...(Array.isArray(f.repos) ? { repos: f.repos.map(String) } : {}),
        });
        return send(ws, { t: "source_result", op: "set", ok, id: sid });
      }
      // D360: a group of tasks (task-groups.ts): made, renamed, reordered, taken apart, its line moved on.
      case "sidebar": {
        // D966: the person's sidebar: pins, drag orders, folds and to-dos, kept on the home.
        const sb = deps.sidebar;
        if (!sb) throw new Error("the sidebar isn't kept here");
        const cid = typeof f.clientId === "string" && f.clientId ? { clientId: f.clientId } : {};
        if (f.op === "todo_hand") {
          // 交给{name}去做 / Have {name} do it: the line becomes the task's ask, in the same place.
          const todo = sb.todo(String(f.todoId ?? ""));
          if (!todo) return send(ws, { t: "sidebar_result", ok: false, ...cid, error: "That to-do isn't there any more." });
          if (!deps.newTask) throw new Error("new tasks are not available");
          const r = await actAs(ws.data.partner, () => deps.newTask!.open({ words: todo.text }));
          if (!r.ok) return send(ws, { t: "sidebar_result", ok: false, ...cid, todoId: todo.id, error: r.message });
          if ("routine" in r) {
            // The line read as something to do every so often: it became a routine, so it lets go too.
            sb.change({ t: "sidebar", op: "todo_remove", todoId: todo.id });
            return send(ws, { t: "sidebar_result", ok: true, ...cid, todoId: todo.id });
          }
          const taskId = r.card.taskId;
          if (todo.groupId) deps.taskGroups?.()?.attach(todo.groupId, taskId, false);
          sb.handed(todo.id, taskId);
          return send(ws, { t: "sidebar_result", ok: true, ...cid, todoId: todo.id, taskId });
        }
        const r = sb.change(f);
        return send(ws, { t: "sidebar_result", ok: r.ok, ...cid, ...(r.ok && r.todoId ? { todoId: r.todoId } : {}), ...(!r.ok ? { error: r.error } : {}) });
      }
      case "task_group": {
        const g = deps.taskGroups?.();
        if (!g) throw new Error("groups aren't available here");
        const were = f.op === "dissolve" && f.groupId ? (g.get(f.groupId)?.members ?? []).flatMap((m) => ("taskId" in m ? [m.taskId] : [])) : [];
        const r = await g.frame(f);
        // D1036: a change that carried its id is answered with it (the client showed it at once).
        const gcid = typeof f.clientId === "string" && f.clientId ? f.clientId : "";
        if (!r.ok) return send(ws, gcid ? { t: "task_group_result", ok: false, clientId: gcid, error: r.error } : { t: "error", message: r.error });
        // D966: a group taken apart lets go of its pin and its place; its to-dos go back to 最近.
        if (f.op === "dissolve" && f.groupId) deps.sidebar?.forget({ kind: "group", id: f.groupId });
        else await deps.settlePins?.();
        if ((f.op === "make" || f.op === "add") && Array.isArray(f.taskIds)) deps.things?.placed(f.taskIds.filter((x) => typeof x === "string"));
        deps.things?.put([...were, ...(Array.isArray(f.taskIds) ? f.taskIds : []), f.member].filter((x): x is string => typeof x === "string"));
        if (gcid) send(ws, { t: "task_group_result", ok: true, clientId: gcid, ...("group" in r && r.group ? { groupId: (r.group as { id: string }).id } : {}) });
        return;
      }
      // D454: 移走 / Remove a finished card or group from Tasks (back: 撤销 / Undo).
      case "onhand_away": {
        const away = deps.onHandAway;
        if (!away) throw new Error("removing isn't available here");
        const atWork = (id: string) => ["queued", "working", "needs_you", "blocked"].includes(tasks.get(id)?.attention ?? "");
        const ids = (Array.isArray(f.taskIds) ? f.taskIds : []).filter((id): id is string => typeof id === "string" && !!tasks.get(id));
        if (!f.back && ids.some(atWork)) return send(ws, { t: "error", message: "It's still at work; it leaves Tasks once it's finished." });
        let groupIds: string[] = [];
        if (typeof f.groupId === "string" && f.groupId) {
          const groups = deps.taskGroups?.();
          const g = groups?.get(f.groupId);
          if (g) {
            const members = g.members.flatMap((m) => ("taskId" in m ? [m.taskId] : []));
            if (!f.back && members.some(atWork)) return send(ws, { t: "error", message: "Part of it is still at work; it leaves Tasks once it's finished." });
            // What waits in line after a stopped part is dropped with it (nothing of it ever started).
            if (!f.back && g.members.some((m) => "key" in m)) await groups!.frame({ t: "task_group", op: "drop_rest", groupId: g.id });
            ids.push(...members.filter((id) => !ids.includes(id)));
          }
          groupIds = [f.groupId];
        }
        away.put({ taskIds: ids, groupIds, back: !!f.back });
        return;
      }
      // D359: the pile (task-sources/pile.ts).
      case "pile_sort":
      case "pile_items":
      case "pile_hand":
      case "pile_choose":
      case "pile_close":
      case "pre_read":
      case "pre_read_send":
      case "pile_find":
      case "pile_how":
      case "pile_subject":
      case "plan_answer":
      case "group_review":
      case "group_review_send": {
        const ts = deps.taskSources?.();
        if (!ts) throw new Error("to-do sources aren't available here");
        const pile = ts.pile;
        const id0 = (f as { clientId?: unknown }).clientId;
        const cid = typeof id0 === "string" ? { clientId: id0.slice(0, 64) } : {};
        const refs = (xs: unknown) => (Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string").slice(0, 200) : []);
        if (f.t === "pile_sort") return void pile.sort("asked").catch(() => {});
        if (f.t === "pile_items") {
          const group = (PILE_GROUPS as readonly string[]).includes(f.group) ? f.group : "do";
          return send(ws, { t: "pile_items_result", ...cid, group, items: pile.items(group) });
        }
        // D385: handing several over (task-sources/handover.ts).
        const ho = ts.handover;
        const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
        const notesOf = (v: unknown) => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string").slice(0, 60)) as Record<string, string> : undefined);
        if (f.t === "pile_find") {
          if (!ho) return;
          const r = await ho.find({ ...(str(f.query, 200) ? { query: str(f.query, 200)! } : {}), ...(str(f.words, 400) ? { words: str(f.words, 400)! } : {}),...(str(f.subject, 60) ? { subject: str(f.subject, 60)! } : {}), ...(str(f.setId, 64) ? { setId: str(f.setId, 64)! } : {}), ...(Array.isArray(f.drop) ? { drop: f.drop.filter((k): k is string => typeof k === "string").slice(0, 20).map((k) => k.slice(0, 120)) } : {}) });
          return send(ws, { t: "pile_find_result", ...cid, ...r });
        }
        // D415: the person's own subjects (分类).
        if (f.t === "pile_subject") {
          if (!["put", "take", "rename", "remove", "make"].includes(f.op) || typeof f.name !== "string") return;
          const r = pile.subject({ op: f.op, name: f.name, ...(str(f.to, 80) ? { to: str(f.to, 80)! } : {}), refs: refs(f.refs) });
          return send(ws, { t: "pile_result", ...cid, op: "subject", ok: r.ok, ...(r.n !== undefined ? { done: r.n } : {}), ...(r.name ? { name: r.name } : {}), ...(r.error ? { error: r.error } : {}) });
        }
        if (f.t === "pile_how") {
          if (!ho) return;
          const how = await ho.how({ refs: refs(f.refs), ...(str(f.note, 2000) ? { note: str(f.note, 2000)! } : {}), ...(f.bySubject === true ? { bySubject: true } : {}), ...(str(f.subject, 60) ? { subject: str(f.subject, 60)! } : {}) });
          return send(ws, { t: "pile_how_result", ...cid, how });
        }
        if (f.t === "plan_answer") {
          if (!ho || typeof f.groupId !== "string" || !["go", "hold", "reply"].includes(f.option)) return;
          const r = await ho.answerPlan(f.groupId, f.option, { ...(str(f.text, 2000) ? { text: str(f.text, 2000)! } : {}), ...(notesOf(f.notes) ? { notes: notesOf(f.notes)! } : {}) });
          return send(ws, { t: "pile_result", ...cid, op: "plan", ok: r.ok, groupId: f.groupId, ...(r.error ? { error: r.error } : {}) });
        }
        if (f.t === "group_review") {
          if (!ho || typeof f.groupId !== "string") return;
          const review = await ho.review(f.groupId);
          return send(ws, { t: "group_review_result", ...cid, ...(review ? { review } : { error: "That group isn't there any more." }) });
        }
        if (f.t === "group_review_send") {
          if (!ho || typeof f.groupId !== "string") return;
          const r = await ho.reviewSend(f.groupId, refs(f.keep));
          return send(ws, { t: "pile_result", ...cid, op: "group_review", ok: r.ok, done: r.done, failed: r.failed, groupId: f.groupId, ...(r.error ? { error: r.error } : {}) });
        }
        if (f.t === "pile_hand") {
          // D638: the same Go sent twice (a phone's outbox after a lost answer) is answered
          // once, with the first answer.
          const handCid = typeof id0 === "string" ? id0.slice(0, 64) : "";
          // One device's page, one Go: two phones may pick the same millisecond-made clientId.
          const handKey = handCid ? `${ws.data.device?.id ?? "local"}\u0000${handCid}` : "";
          const had = handKey ? HAND_REPLIES.get(handKey) : undefined;
          if (had) return send(ws, had);
          let out: ServerFrame;
          if (ho && (f.sheet === true || f.shape || f.note || f.notes || f.group || f.device || f.harness || f.setId || f.subject)) {
            const shape = (["plan", "one", "one_by_one", "side_by_side"] as const).find((s) => s === f.shape);
            // #295 phase 3: what the note refers to with @ and / (a skill as a reference, read on
            // the chosen Who's catalog), only those still in its words, fenced after it in each brief.
            const noteIn = str(f.note, 2000) ?? "";
            const wantedRefs = noteIn ? liveRefs(noteIn, cleanRefs(f.noteRefs)) : [];
            const heldRefs = wantedRefs.length && deps.mentions ? await deps.mentions.resolve(wantedRefs).catch(() => []) : [];
            const refBlock = refsFence(heldRefs);
            const r = await ho.hand({ refs: refs(f.refs), ...(refBlock ? { refBlock } : {}), ...(str(f.note, 2000) ? { note: str(f.note, 2000)! } : {}), ...(notesOf(f.notes) ? { notes: notesOf(f.notes)! } : {}), ...(shape ? { shape } : {}), ...(str(f.group, 64) ? { group: str(f.group, 64)! } : {}), ...(str(f.device, 64) ? { device: str(f.device, 64)! } : {}), ...(str(f.harness, 40) ? { harness: str(f.harness, 40)! } : {}), ...(str(f.subject, 60) ? { subject: str(f.subject, 60)! } : {}), ...(f.bySubject === true ? { bySubject: true } : {}), ...(str(f.setId, 64) ? { setId: str(f.setId, 64)! } : {}) });
            out = { t: "pile_result", ...cid, op: "hand", ok: r.ok, done: r.handed, ...(r.groupId ? { groupId: r.groupId } : {}), ...(r.asked ? { asked: r.asked } : {}), ...(r.planning ? { planning: true } : {}), ...(r.error ? { error: r.error } : {}) };
          } else {
            const r = await pile.hand(refs(f.refs));
            out = { t: "pile_result", ...cid, op: "hand", ok: r.queued > 0 && !r.error, done: r.queued, ...(r.error ? { error: r.error } : {}) };
          }
          if (handKey) {
            HAND_REPLIES.set(handKey, out);
            while (HAND_REPLIES.size > HAND_REPLIES_MAX) HAND_REPLIES.delete(HAND_REPLIES.keys().next().value!);
          }
          return send(ws, out);
        }
        if (f.t === "pile_choose") {
          if (typeof f.ref !== "string" || !["hand", "close", "later", "keep"].includes(f.pick)) return;
          return void (await pile.choose(f.ref, f.pick));
        }
        if (f.t === "pile_close") {
          const r = await pile.close(refs(f.refs));
          return send(ws, { t: "pile_result", ...cid, op: "close", ok: r.done > 0 && !r.failed, done: r.done, failed: r.failed });
        }
        if (f.t === "pre_read") {
          if (typeof f.ref !== "string") return;
          const read = pile.read(f.ref) ?? (await pile.preRead(f.ref));
          return send(ws, { t: "pile_result", ...cid, op: "pre_read", ok: !!read, ...(read ? { read } : {}) });
        }
        if (f.t !== "pre_read_send" || typeof f.ref !== "string") return;
        const r = await pile.sendRead(f.ref, Array.isArray(f.keep) ? f.keep.filter((k): k is number => typeof k === "number") : []);
        return send(ws, { t: "pile_result", ...cid, op: "review", ok: r.ok, ...(r.error ? { error: r.error } : {}) });
      }
      case "did": {
        if (!deps.did) throw new Error("the record is not available");
        const q = f.query && typeof f.query === "object" ? f.query : {};
        send(ws, { t: "did_result", ...(typeof f.id === "string" ? { id: f.id.slice(0, 64) } : {}), ...deps.did.query(q) });
        return;
      }
      // D285: 做过的事 / Past tasks.
      case "mention_find": {
        // D534: the @ list for what is typed after @.
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        const q = typeof f.q === "string" ? f.q.slice(0, 80) : "";
        const items = deps.mentions ? await deps.mentions.find(q, typeof f.taskId === "string" ? f.taskId : undefined) : [];
        return send(ws, { t: "mention_list", id, items });
      }
      case "slash_find": {
        // D534: the / list: the partner's (no taskId) or that task's. #295: a New task's composer
        // names the chosen agent and computer (and its folder, as cwd) instead of a task.
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        const taskId = typeof f.taskId === "string" ? f.taskId : undefined;
        const harness = typeof f.harness === "string" ? f.harness : undefined;
        const cwd = typeof f.cwd === "string" ? f.cwd : undefined;
        // D782: answered at once with what the home knows; while the agent's own catalog is
        // still being read the answer says pending, and the full one follows under the same id.
        const frame = (r: { entries: import("@ducter/protocol").SlashEntry[]; harness?: string; device?: string; pending?: true }): ServerFrame => ({ t: "slash_list", id, ...(taskId ? { taskId } : {}), entries: r.entries, ...(r.harness ? { harness: r.harness } : {}), ...(r.device ? { device: r.device } : {}), ...(cwd ? { cwd } : {}), ...(r.pending ? { pending: true } : {}) });
        const later = (r: { entries: import("@ducter/protocol").SlashEntry[]; harness?: string; device?: string }) => {
          try {
            if (sockets.has(ws)) send(ws, frame(r));
          } catch {
            /* the socket closed while the read ran: the next / asks again */
          }
        };
        const r = deps.mentions
          ? taskId
            ? await deps.mentions.slash(taskId, later)
            : harness
              ? await deps.mentions.slashFor({ harness, ...(typeof f.device === "string" && f.device ? { device: f.device } : {}), ...(cwd ? { cwd } : {}) }, later)
              : await deps.mentions.slash(undefined, later)
          : { entries: [] };
        return send(ws, frame(r));
      }
      // D655 (private research, 2026-11-28): Settings › 导入 / Import: the pane, the consent, 再带一次,
      // 删掉这个来源 and Past tasks' one line.
      case "imports":
      case "import_consent":
      case "import_run":
      case "import_remove":
      case "import_update":
      case "import_rollback":
      case "import_offer":
      case "import_source_add":
      case "import_source_remove":
      case "import_install": {
        const imp = deps.importSources?.();
        if (!imp) throw new Error("import isn't available here");
        if (f.t === "imports") {
          ws.data.imports = true;
          watchImports();
          send(ws, { t: "imports", ...imp.view() });
          void imp.look().catch(() => undefined);
          return;
        }
        // D670: the repositories' own actions; they don't name an installed source.
        if (f.t === "import_source_add") {
          const r = imp.addSource(typeof f.url === "string" ? f.url : "");
          send(ws, { t: "import_answer", id: r.id ?? "source", op: "source_add", ok: r.ok, ...(r.id ? { sourceId: r.id } : {}), ...(r.error ? { error: r.error } : {}), ...(r.detail ? { detail: r.detail } : {}) });
          // A new repository's index is read now, so its plugins are in the frame that follows.
          if (r.ok) await imp.look(true).catch(() => undefined);
          return send(ws, { t: "imports", ...imp.view() });
        }
        if (f.t === "import_source_remove") {
          const r = imp.removeSource(typeof f.id === "string" ? f.id : "");
          send(ws, { t: "import_answer", id: typeof f.id === "string" ? f.id : "source", op: "source_remove", ok: r.ok, ...(r.error ? { error: r.error } : {}) });
          return send(ws, { t: "imports", ...imp.view() });
        }
        if (f.t === "import_install") {
          const source = typeof f.source === "string" ? f.source : "";
          const id = typeof f.id === "string" ? f.id : "";
          // D678 (D677 part 4): Plugins' consent sheet already had the yes: keep it and bring them in.
          const yes = f.consent === true ? { online: f.online === true } : undefined;
          const r = await imp.install(source, id, yes);
          send(ws, { t: "import_answer", id, op: yes ? "consent" : "install", ok: r.ok, ...(r.error ? { error: r.error } : {}), ...(r.needsConsent ? { needsConsent: true } : {}), ...(r.threads ? { threads: r.threads } : {}), ...(r.messages ? { messages: r.messages } : {}) });
          if (yes && !r.error) {
            const app = imp.view().sources.find((s) => s.id === id)?.app;
            if (app) deps.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: importerInstalledLine(app, r.threads ?? 0, ws.data.locale) } });
          }
          return send(ws, { t: "imports", ...imp.view() });
        }
        const known = imp.view().sources.find((s) => s.id === f.id)?.id;
        if (!known) return send(ws, { t: "import_answer", id: typeof f.id === "string" ? f.id : "lody", op: "run", ok: false, error: "unknown_source" });
        const id = known;
        if (f.t === "import_offer") {
          if (id !== "lody") return send(ws, { t: "import_answer", id, op: "run", ok: false, error: "unknown_source" });
          if (f.action === "seen" || f.action === "begin") imp.offerSeen(id);
          else imp.offerDecline(id);
          return send(ws, { t: "imports", ...imp.view() });
        }
        if (f.t === "import_remove") {
          const n = imp.view().sources.find((s) => s.id === id)?.imported ?? 0;
          const removed = imp.remove(id);
          send(ws, { t: "import_answer", id, op: "remove", ok: removed.ok, removed: n, ...(removed.error ? { error: removed.error } : {}) });
          return send(ws, { t: "imports", ...imp.view() });
        }
        // D742 (research/257 #3): 回到上一个版本 / Go back to the previous version.
        if (f.t === "import_rollback") {
          const r = await imp.rollback(id);
          send(ws, { t: "import_answer", id, op: "rollback", ok: r.ok, ...(r.error ? { error: r.error } : {}), ...(r.version ? { version: r.version } : {}), ...(r.from ? { from: r.from } : {}) });
          return send(ws, { t: "imports", ...imp.view() });
        }
        if (f.t === "import_update") {
          const r = await imp.update(id);
          send(ws, {
            t: "import_answer",
            id,
            op: "update",
            ok: r.ok,
            ...(r.error ? { error: r.error } : {}),
            ...(r.needsConsent ? { needsConsent: true } : {}),
            ...(r.widened ? { widened: true } : {}),
            ...(r.upToDate ? { upToDate: true } : {}),
          });
          return send(ws, { t: "imports", ...imp.view() });
        }
        const r = f.t === "import_consent" ? await imp.accept(id, f.online === true) : await imp.run(id);
        send(ws, { t: "import_answer", id, op: f.t === "import_consent" ? "consent" : "run", ok: r.ok, ...(r.threads ? { threads: r.threads } : {}), ...(r.messages ? { messages: r.messages } : {}), ...(r.skipped ? { skipped: r.skipped } : {}), ...(r.error ? { error: r.error } : {}), ...(r.stopped ? { stopped: true } : {}) });
        return send(ws, { t: "imports", ...imp.view() });
      }
      // D741 (research/257 #4): `ducter plugin dev <dir>` wears a local look. Only the CLI on
      // this computer (loopback, no device token) holding the home's dev key may start or stop it;
      // an app's page, a paired device and a plugin are refused.
      case "plugin_dev": {
        const op = f.op === "stop" ? "stop" : "wear";
        const dv = deps.pluginDev?.();
        if (!dv) return send(ws, { t: "plugin_dev_answer", op, ok: false, error: "not_available" });
        if (ws.data.client !== "cli" || !ws.data.local || ws.data.device || !dv.keyOk(f.key))
          return send(ws, { t: "plugin_dev_answer", op, ok: false, error: "not_allowed", detail: "only `ducter plugin dev` on the home's own computer can wear a local look" });
        if (op === "stop") {
          // Its own Ctrl+C releases quietly; a `--stop` from another terminal tells the running one.
          if (!dv.release(ws)) dv.stop("cli");
          return send(ws, { t: "plugin_dev_answer", op: "stop", ok: true });
        }
        if (typeof f.dir !== "string" || !f.dir.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(f.dir)) return send(ws, { t: "plugin_dev_answer", op, ok: false, error: "bad_dir", detail: "the folder is a full path" });
        const r = dv.start(f.dir, (fr) => void (sockets.has(ws) && send(ws, fr)), ws);
        const name = deps.themes?.()?.devLook()?.name;
        return send(ws, { t: "plugin_dev_answer", op: "wear", ok: r.ok, ...(r.ok && name ? { name } : {}), ...(r.error ? { error: r.error } : {}), ...(r.detail ? { detail: r.detail } : {}) });
      }
      // D741: Plugins' 停止 / Stop on the dev look's line (any client: it takes off something temporary).
      case "theme_dev_stop": {
        deps.pluginDev?.()?.stop("settings");
        return;
      }
      // issue #343, D772: one computer's own ACP agents (kind `agent`): its agents, what is
      // found on it, an add, the Go (names only), turning off and removal. The home answers for
      // itself; a worker answers for its own disk (core.ts acpAgentsOp). Finding runs nothing.
      case "agents":
      case "agents_find":
      case "agent_add":
      case "agent_consent":
      case "agent_off":
      case "agent_remove": {
        const device = typeof f.device === "string" && f.device ? f.device : undefined;
        const on = deps.acpAgents;
        let a: import("./plugins/acp-ops.ts").AcpOpAnswer & { cant?: import("@ducter/protocol").AcpDeviceCant };
        if (on) a = await on(device, f as import("./plugins/acp-ops.ts").AcpOp);
        else {
          const ap = deps.agentPlugins?.();
          if (!ap) throw new Error("agent plugins aren't available here");
          const { acpOp } = await import("./plugins/acp-ops.ts");
          a = await acpOp(ap, f as import("./plugins/acp-ops.ts").AcpOp, deps.agentWhich ? { which: deps.agentWhich } : {});
        }
        const dev = device ? { device } : {};
        const cant = a.cant ? { cant: a.cant } : {};
        // The rows first, so the tile the client selects for a new id is there.
        send(ws, { t: "agents", ...dev, agents: a.agents, ...cant });
        if (f.t === "agents_find") return send(ws, { t: "agents_found", ...dev, found: a.found ?? [], ...cant });
        if (f.t === "agent_add") {
          const r = a.added ?? { ok: false, error: a.cant ?? "failed" };
          return send(ws, { t: "agent_added", ...dev, ok: r.ok, ...(r.id ? { id: r.id } : {}), ...(r.error ? { error: r.error } : {}), ...(r.detail ? { detail: r.detail } : {}) });
        }
        if (a.error) throw new Error(a.error);
        return;
      }
      // D673 (private research, 2026-11-28 phase 1): Settings › 外观和声音 / Look and sound's themes.
      // D830: Settings › Plugins › Sites: the shelf, 装上 / Install and 移除 / Remove. The row
      // said what it may do before the tap (only reads that one public site), so there is no sheet.
      case "source_plugins":
      case "source_plugin_install":
      case "source_plugin_remove": {
        const src = deps.sources;
        if (!src) throw new Error("sources aren't available here");
        if (f.t === "source_plugins") return send(ws, { t: "source_plugins", rows: src.rows() });
        const id = typeof f.id === "string" ? f.id : "";
        const op = f.t === "source_plugin_install" ? "install" : "remove";
        const r = op === "install" ? src.install(id) : src.remove(id);
        return send(ws, { t: "source_plugin_answer", id, op, ok: r.ok, ...(r.ok ? {} : { error: r.error }) });
      }
      // D941: a connector plugin: its manifest adds one connection through the broker, with the
      // plugin's id on it; removing it removes that connection (its token revoked). The same rights
      // as connection_add (any connection the person may add, they may add as a plugin). Phase 1's
      // caller is `ducter plugin add <folder>`; the shelf's card comes with its shots.
      case "connector_plugins":
      case "connector_install":
      case "connector_remove": {
        const cs = deps.connectors;
        if (!cs) throw new Error("connector plugins aren't available here");
        if (f.t === "connector_plugins") return send(ws, { t: "connector_plugins", rows: cs.rows() });
        // Phase 2: a folder is read on the home's computer and its server runs there, so only the
        // command line on that computer may name one (as `plugin dev`; the shelf's card comes later).
        if (f.t === "connector_install" && f.dir !== undefined && (ws.data.client !== "cli" || !ws.data.local || ws.data.device))
          return send(ws, { t: "connector_answer", id: "", op: "install", ok: false, error: "not_allowed", detail: "a connector's folder is added with `ducter plugin add` on the home's own computer" });
        const r = f.t === "connector_install" ? await cs.install(f.manifest, { ...(typeof f.token === "string" ? { token: f.token } : {}), ...(ws.data.origin ? { callbackBase: ws.data.origin } : {}), ...(typeof f.dir === "string" ? { dir: f.dir } : {}) }) : cs.remove(typeof f.id === "string" ? f.id : "");
        const op = f.t === "connector_install" ? "install" : "remove";
        return send(ws, r.ok ? { t: "connector_answer", id: r.id, op, ok: true, ...(r.connectionId ? { connectionId: r.connectionId } : {}), ...(r.signingIn ? { signingIn: true as const } : {}) } : { t: "connector_answer", id: r.id, op, ok: false, error: r.error, ...(r.detail ? { detail: r.detail } : {}) });
      }
      case "themes":
      case "theme_set":
      case "theme_consent":
      case "theme_remove":
      case "theme_rollback":
      case "theme_install": {
        const th = deps.themes?.();
        if (!th) throw new Error("themes aren't available here");
        if (f.t === "themes") {
          ws.data.themes = true;
          watchThemes();
          return send(ws, { t: "themes", ...th.view() });
        }
        const id = typeof f.id === "string" ? f.id : "";
        // D741: a look picked (or installed and worn) in Settings ends a dev look first.
        if ((f.t === "theme_set" || f.t === "theme_consent" || f.t === "theme_install") && th.devLook()) deps.pluginDev?.()?.stop("look");
        // D678 (D677 part 4): Plugins' 装上 / Install or 留着 / Keep on a look a repository
        // lists: install at the pin, keep the consent (a look reads nothing; its card said so), wear
        // it, and the partner says so once in the conversation.
        if (f.t === "theme_install") {
          const imp = deps.importSources?.();
          if (!imp) return send(ws, { t: "theme_answer", id, op: "install", ok: false, error: "not_found" });
          const updating = !!th.get(id);
          const r = await imp.installLook(typeof f.source === "string" ? f.source : "", id);
          if (!r.ok) return send(ws, { t: "theme_answer", id, op: "install", ok: false, ...(r.error ? { error: r.error } : {}), ...(r.detail ? { detail: r.detail } : {}) });
          th.consent(id);
          if (!updating || th.activeId() === id) th.activate(id);
          send(ws, { t: "theme_answer", id, op: "install", ok: true, active: th.activeId() });
          const name = th.get(id)?.manifest?.name;
          if (name && !updating) deps.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: lookInstalledLine(name, ws.data.locale) } });
          return;
        }
        // A locked look (its files changed after the pin) is never worn.
        if ((f.t === "theme_set" || f.t === "theme_consent") && id !== "pebble" && th.get(id)?.problem) {
          return send(ws, { t: "theme_answer", id, op: f.t === "theme_set" ? "set" : "consent", ok: false, error: th.get(id)!.problem, active: th.activeId() });
        }
        if (f.t === "theme_set") {
          th.activate(id);
          return send(ws, { t: "theme_answer", id, op: "set", ok: true, active: th.activeId() });
        }
        if (f.t === "theme_consent") {
          th.consent(id);
          th.activate(id);
          return send(ws, { t: "theme_answer", id, op: "consent", ok: true, active: th.activeId() });
        }
        // D742 (research/257 #3): 回到上一个版本 / Go back to the previous version. The look
        // keeps its id, so one in use stays worn and the themes frame carries its previous tokens.
        if (f.t === "theme_rollback") {
          const r = th.rollback(id);
          return send(ws, { t: "theme_answer", id, op: "rollback", ok: r.ok, active: th.activeId(), ...(r.error ? { error: r.error } : {}), ...(r.version ? { version: r.version } : {}), ...(r.from ? { from: r.from } : {}) });
        }
        const r = th.remove(id);
        return send(ws, { t: "theme_answer", id, op: "remove", ok: r.ok, active: th.activeId(), ...(r.error ? { error: r.error } : {}) });
      }
      case "import": {
        // D651 (private research, 2026-11-28): the reader's stream arrives in chunks and the home's own
        // import service is the one that writes it, so every open client sees it at once.
        if (!deps.imports) throw new Error("import is not available");
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        if (f.op === "begin") {
          ws.data.importBuf = "";
          return;
        }
        if (f.op === "chunk") {
          if (typeof f.data !== "string") throw new Error("an import chunk needs data");
          const grown = (ws.data.importBuf?.length ?? 0) + f.data.length;
          if (grown > 512 * 1024 * 1024) {
            ws.data.importBuf = undefined;
            send(ws, { t: "import_result", ...(id ? { id } : {}), ok: false, threads: 0, messages: 0, skipped: 0, error: "the stream is too large (over 512 MB)" });
            return;
          }
          ws.data.importBuf = (ws.data.importBuf ?? "") + f.data;
          return;
        }
        const data = ws.data.importBuf ?? "";
        ws.data.importBuf = undefined;
        const r = await deps.imports(data);
        send(ws, { t: "import_result", ...(id ? { id } : {}), ...r });
        return;
      }
      case "past": {
        if (!deps.past) throw new Error("past tasks are not available");
        const query = f.query && typeof f.query === "object" ? f.query : {};
        const r = deps.past.query(deps.past.persona(), query);
        // D299: the sessions the person ran in their own agents here, beside Ducter's tasks.
        const o = deps.past.outside?.list(query);
        send(ws, { t: "past_result", ...(typeof f.id === "string" ? { id: f.id.slice(0, 64) } : {}), ...r, ...(o ? { outside: o.items, sources: o.sources } : {}) });
        return;
      }
      case "made": {
        // D383: 给你做的 / Made for you: what Ducter made, by words, kind and time.
        if (!deps.past?.made) throw new Error("made things are not available");
        const query = f.query && typeof f.query === "object" ? f.query : {};
        send(ws, { t: "made_result", ...(typeof f.id === "string" ? { id: f.id.slice(0, 64) } : {}), ...deps.past.made.query(deps.past.persona(), query) });
        return;
      }
      case "task_terminal": {
        // D1161: 在你的终端里接着做 / Continue in your terminal, and 接回来 / Take it back.
        if (!deps.inTerminal) throw new Error("not available");
        if (f.op !== "take" && f.op !== "back") throw new Error("unknown op");
        send(ws, f.op === "take" ? await deps.inTerminal.take(f.taskId) : await deps.inTerminal.back(f.taskId, f.sure === true));
        return;
      }
      case "past_mark": {
        if (!deps.past) throw new Error("past tasks are not available");
        // A task's marks, or (D285, Ongoing) a routine's: the persona's own.
        const card = tasks.get(f.taskId);
        const routine = !card && deps.past.ongoing?.list(deps.past.persona()).some((i) => i.kind === "routine" && i.id === f.taskId);
        if (!card && !routine) throw new Error("I can't find that task.");
        markTask(f.taskId, f.patch && typeof f.patch === "object" ? f.patch : {}, card, !!routine);
        if (!sockets.has(ws)) send(ws, { t: "past_marked", taskId: f.taskId, mark: deps.past.marks.get(card?.persona ?? deps.past.persona(), f.taskId) ?? null });
        return;
      }
      case "ongoing": {
        const o = deps.past?.ongoing;
        if (!o) throw new Error("ongoing work is not available");
        send(ws, { t: "ongoing_result", ...(typeof f.id === "string" ? { id: f.id.slice(0, 64) } : {}), items: o.list(deps.past!.persona()) });
        return;
      }
      case "keep": {
        // D511: one Keep's page.
        const k = deps.past?.keeps;
        if (!k) throw new Error("Auto is not available");
        const id = String(f.id ?? "").slice(0, 64);
        const page = k.page(id);
        // D931: the person opened its page: what its rounds reported is read.
        if (page && ws.data.client !== "cli") deps.work?.seen?.({ keepId: id });
        // D620: a URL a partner turned on is revealed to the page once (the plaintext is not
        // in the Log or the sheet); a later open says it is on and offers a new one.
        const bell = k.takeBell(id);
        const keep = page && bell && page.bell ? { ...page, bell: { ...page.bell, url: bell.url } } : page;
        send(ws, { t: "keep_result", id, ...(keep ? { keep } : {}) });
        return;
      }
      case "chat_groups": {
        // D893: the picker on an Auto's page: the Slack channels Ducter's app can see.
        const g = deps.chatGroups;
        const r = g ? await g.list() : ({ ok: false, reason: "not_connected" } as const);
        send(ws, r.ok ? { t: "chat_groups", kind: "slack", ok: true, list: r.list, app: r.app, ...(r.update ? { update: true } : {}) } : { t: "chat_groups", kind: "slack", ok: false, reason: r.reason });
        return;
      }
      case "keep_change": {
        // D533: an edit on a Keep's page: the same path as the partner's keep_change, checked in core.
        const k = deps.past?.keeps;
        if (!k) throw new Error("Auto is not available");
        const kid = String(f.id ?? "").slice(0, 64);
        const c0 = (f.change ?? {}) as Record<string, unknown>;
        const str = (v: unknown) => (typeof v === "string" ? v.slice(0, KEEP_SAID_MAX + 400) : undefined);
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
        // D837: the Auto page's 移除 / Remove on a quiet rule that takes what a teammate hands it.
        const handRuleRemove = typeof c0.handRuleRemove === "string" ? c0.handRuleRemove.slice(0, 64) : undefined;
        if (handRuleRemove) {
          deps.teamHands?.removeRule(kid, handRuleRemove);
          send(ws, { t: "keep_changed", id: kid, ok: true, edits: [] });
          const fresh = k.page(kid);
          send(ws, { t: "keep_result", id: kid, ...(fresh ? { keep: fresh } : {}) });
          return;
        }
        // D893: 连上 / Connect a Slack channel to this Auto, or 移除 / Remove one connected here.
        // The page is the home's own person's: their tap is the owner's Go (D883).
        const gc = c0.groupConnect && typeof c0.groupConnect === "object" ? (c0.groupConnect as { chat?: unknown }) : undefined;
        const groupRemove = typeof c0.groupRemove === "string" ? c0.groupRemove.slice(0, 64) : undefined;
        if (gc || groupRemove) {
          const g = deps.chatGroups;
          let ok = false;
          let error: string | undefined;
          if (!g) error = "off";
          else if (gc) {
            const r = await g.connect(kid, { chat: String(gc.chat ?? "").slice(0, 32) });
            ok = r.ok;
            // A code the page words itself, with the Auto it already goes to (file / taken) or the channel.
            if (!r.ok) error = [r.error, r.auto ?? r.channel ?? ""].filter(Boolean).join(":");
          } else ok = g.remove(kid, groupRemove!);
          send(ws, { t: "keep_changed", id: kid, ok, ...(ok ? { edits: [] } : { error: error ?? "failed" }) });
          const fresh = k.page(kid);
          send(ws, { t: "keep_result", id: kid, ...(fresh ? { keep: fresh } : {}) });
          return;
        }
        const at = c0.at && typeof c0.at === "object" ? (c0.at as KeepChange["at"]) : undefined;
        const change: KeepChange = Object.fromEntries(
          Object.entries({ title: str(c0.title), until: str(c0.until), speaks: str(c0.speaks), limits: str(c0.limits), said: str(c0.said), where: str(c0.where), agent: str(c0.agent), address: str(c0.address), everyMinutes: num(c0.everyMinutes), cap: num(c0.cap), at, bell: str(c0.bell) }).filter(([, v]) => v !== undefined),
        );
        const r = await k.change(kid, change, { by: "you", undo: f.undo === true }).catch((err: Error) => ({ ok: false as const, error: err.message }));
        send(ws, { t: "keep_changed", id: kid, ok: r.ok, ...(r.ok ? { edits: r.edits, ...(r.undo ? { undo: r.undo } : {}), ...(r.bell ? { bell: r.bell } : {}), ...(f.undo === true ? { undone: true } : {}) } : { error: r.error }) });
        const page = k.page(kid);
        send(ws, { t: "keep_result", id: kid, ...(page ? { keep: page } : {}) });
        ongoingChanged();
        return;
      }
      case "handoff_take": {
        // D616: 让它现在接 / Take it now: a fresh arrival wakes the helper's round for this record.
        // D715 (tapnow): every tap that goes to core answers, with its own id, before the
        // fresh page: the pressed control knows when it may be tapped again.
        const h = deps.core.handoffs?.get(String(f.id ?? "").slice(0, 64));
        if (!h) {
          send(ws, { t: "action_result", taskId: String(f.id ?? ""), action: "take", ok: false, ...(f.clientId ? { clientId: f.clientId } : {}), message: "I can't find that hand-off." });
          return;
        }
        deps.core.handoffs?.wake(h.handoffId);
        send(ws, { t: "action_result", taskId: h.handoffId, action: "take", ok: true, ...(f.clientId ? { clientId: f.clientId } : {}) });
        const keep = deps.past?.keeps?.all().find((k) => k.from.kind === "helper" && k.from.helperId === h.to.helper);
        if (keep) {
          const page = deps.past!.keeps!.page(keep.keepId);
          send(ws, { t: "keep_result", id: keep.keepId, ...(page ? { keep: page } : {}) });
        }
        return;
      }
      case "letter_take_back": {
        const id = String(f.id ?? "").slice(0, 64);
        // Refused: it isn't waiting any more, and its row says what became of it.
        const ok = !!deps.core.letters?.takeBack(id);
        send(ws, { t: "action_result", taskId: id, action: "take_back", ok, ...(f.clientId ? { clientId: f.clientId } : {}) });
        return;
      }
      case "handoff_withdraw": {
        // D616: 不用跟了 / Stop following: the record is withdrawn and the sender hears it once.
        const h = deps.core.handoffs?.get(String(f.id ?? "").slice(0, 64));
        if (!h) {
          send(ws, { t: "action_result", taskId: String(f.id ?? ""), action: "withdraw", ok: false, ...(f.clientId ? { clientId: f.clientId } : {}), message: "I can't find that hand-off." });
          return;
        }
        let why: string | undefined;
        try {
          await deps.core.handoffs?.withdraw(h.handoffId, { say: true });
        } catch (err) {
          why = (err as Error).message;
        }
        send(ws, { t: "action_result", taskId: h.handoffId, action: "withdraw", ok: !why, ...(f.clientId ? { clientId: f.clientId } : {}), ...(why ? { message: why } : {}) });
        const keep = deps.past?.keeps?.all().find((k) => k.from.kind === "helper" && k.from.helperId === h.to.helper);
        if (keep) {
          const page = deps.past!.keeps!.page(keep.keepId);
          send(ws, { t: "keep_result", id: keep.keepId, ...(page ? { keep: page } : {}) });
        }
        return;
      }
      case "keep_words": {
        // D533: edited words read once into the rules they change; nothing applies until the person's Go.
        const k = deps.past?.keeps;
        if (!k) throw new Error("Auto is not available");
        const kid = String(f.id ?? "").slice(0, 64);
        const proposal = await k.propose(kid, String(f.said ?? "").slice(0, KEEP_SAID_MAX + 400)).catch((err: Error) => ({ ok: false as const, said: String(f.said ?? ""), error: err.message }));
        send(ws, { t: "keep_proposal", id: kid, proposal });
        return;
      }
      case "keep_action": {
        const k = deps.past?.keeps;
        if (!k) throw new Error("Auto is not available");
        const { t: _t, id, ...a } = f;
        const kid = String(id ?? "").slice(0, 64);
        const act = a.action === "pause" ? { action: "pause" as const, ...(typeof a.until === "string" ? { until: a.until } : {}) } : a.action === "resume" || a.action === "look_now" || a.action === "stop" ? { action: a.action } : undefined;
        // D890: 再查一次 / Check again, and the one Go on 我来 / I can do it.
        const ready = deps.past?.ready?.();
        const r =
          a.action === "ready_check"
            ? ready
              ? await ready.check(kid, "asked").then((x) => (x.error ? { ok: false, message: x.error } : { ok: true }))
              : { ok: false, message: "Ready check is not available" }
            : a.action === "ready_fix"
              ? ready
                ? await ready.fix(kid, String((a as { computer?: unknown }).computer ?? "").slice(0, 80))
                : { ok: false, message: "Ready check is not available" }
              : act
                ? await k.act(kid, act, "tap").catch((err: Error) => ({ ok: false, message: err.message }))
                : { ok: false, message: "unknown action" };
        send(ws, { t: "action_result", taskId: kid, action: String(a.action ?? ""), ok: r.ok, ...(f.clientId ? { clientId: f.clientId } : {}), ...(r.message ? { message: r.message } : {}) });
        const page = k.page(kid);
        send(ws, { t: "keep_result", id: kid, ...(page ? { keep: page } : {}) });
        ongoingChanged();
        return;
      }
      case "ongoing_action": {
        const o = deps.past?.ongoing;
        if (!o) throw new Error("ongoing work is not available");
        const { t: _t, kind, id, ...a } = f;
        const r = await o.act(kind === "routine" ? "routine" : "task", String(id ?? ""), a as import("@ducter/protocol").OngoingAction, "tap").catch((err: Error) => ({ ok: false, message: err.message }));
        send(ws, { t: "action_result", taskId: String(id ?? ""), action: a.action, ok: r.ok, ...(f.clientId ? { clientId: f.clientId } : {}), ...(r.message ? { message: r.message } : {}) });
        ongoingChanged();
        return;
      }
      case "outside_continue": {
        // D299: a session from outside Ducter carried on as a task (the same agent resumes it).
        const o = deps.past?.outside;
        const done = (r: { ok: boolean; taskId?: string; message?: string; open?: "running" | "recent"; waiting?: true }) => send(ws, { t: "outside_adopted", agent: f.agent, id: f.id, ok: r.ok, ...(r.taskId ? { taskId: r.taskId } : {}), ...(r.message ? { message: r.message } : {}), ...(r.open ? { open: r.open } : {}), ...(r.waiting ? { waiting: true as const } : {}) });
        if (!o) return done({ ok: false, message: "Past tasks are not available." });
        // D809: 等你在那边退出就接上 / Pick it up when you close it there: it is carried on once it closes there.
        if (f.wait) {
          const h = deps.past?.handovers;
          if (!h) return done({ ok: false, message: "Past tasks are not available." });
          const w = await h.wait({ agent: f.agent, id: String(f.id ?? ""), device: "local" });
          return done(w.ok ? { ok: true, waiting: true } : { ok: false, ...(w.message ? { message: w.message } : {}) });
        }
        const harness = typeof f.harness === "string" && f.harness ? f.harness : undefined;
        const model = typeof f.model === "string" && f.model ? f.model : undefined;
        const r = await o.adopt(deps.runner(), deps.past!.persona(), f.agent, String(f.id ?? ""), harness, model);
        if (r.ok && r.taskId) log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${r.taskId}_continue`, taskId: r.taskId, state: "running", text: `the user carried on a ${f.agent} session they had run outside Ducter${harness && harness !== f.agent ? `, with ${harness}` : ""}` } });
        return done(r);
      }
      case "outside_hide": {
        const o = deps.past?.outside;
        if (!o) throw new Error("past tasks are not available");
        o.hide(f.agent, !!f.hidden);
        for (const s of sockets) if (s.data.live && s.data.client !== "cli") send(s, { t: "outside_hidden", agent: f.agent, hidden: !!f.hidden });
        if (!sockets.has(ws)) send(ws, { t: "outside_hidden", agent: f.agent, hidden: !!f.hidden });
        refreshFirstScreens(); // D307: Settings shows what is not shown, and its way back
        return;
      }
      case "past_steps": {
        // D391: a task's steps, for 停在哪儿 / Where it stopped and 从这一步重来 / Redo from here.
        const redo = deps.past?.redo;
        if (!redo) throw new Error("past tasks are not available");
        const card = tasks.get(String(f.taskId ?? ""));
        if (!card || card.persona !== deps.past!.persona()) throw new Error("I can't find that task.");
        const r = await redo.steps(card.taskId);
        send(ws, { t: "past_steps_result", ...(typeof f.id === "string" ? { id: f.id.slice(0, 64) } : {}), taskId: card.taskId, ...r });
        return;
      }
      case "past_fork": {
        // D391: 从这一步重来 / Redo from here: a new task; the original is not touched.
        const redo = deps.past?.redo;
        const step = Number(f.step) || 0;
        const done = (r: { ok: boolean; taskId?: string; message?: string; step?: number }) => send(ws, { t: "past_forked", from: String(f.taskId ?? ""), step: r.step ?? step, ok: r.ok, ...(r.taskId ? { taskId: r.taskId } : {}), ...(r.message ? { message: r.message } : {}) });
        if (!redo) return done({ ok: false, message: "Past tasks are not available." });
        const card = tasks.get(String(f.taskId ?? ""));
        if (!card || card.persona !== deps.past!.persona()) return done({ ok: false, message: "I can't find that task." });
        const r = await redo.fork({ taskId: card.taskId, ...(step ? { step } : {}), ...(typeof f.harness === "string" && f.harness ? { harness: f.harness } : {}), ...(typeof f.model === "string" && f.model ? { model: f.model } : {}), ...(typeof f.words === "string" ? { words: f.words.slice(0, 16_000) } : {}) }).catch((err: Error) => ({ ok: false as const, step, message: err.message }));
        if (!r.ok) return done({ ok: false, step: r.step, message: r.message });
        // The partner knows (it never wakes for this): the person redid an earlier task from a step.
        log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${r.card.taskId}_redo`, taskId: r.card.taskId, state: "running", text: `the user redid step ${r.step} of an earlier task (${card.title}) as this new one${r.card.harness !== card.harness ? `, with ${r.card.harness}` : ""}` } });
        return done({ ok: true, taskId: r.card.taskId, step: r.step });
      }
      case "past_continue": {
        // 接着做 / Continue: the same task goes back to work. Another agent first when picked
        // (its saved progress carries over, D89); then the person's words, or Ducter's own
        // "carry on". A session that can't be resumed, or a worktree removed after a merge, is
        // the runner's to handle (resumeOrSeed, provision).
        const result = (ok: boolean, message?: string) => send(ws, { t: "action_result", taskId: f.taskId, action: "continue", ok, ...(f.clientId ? { clientId: f.clientId } : {}), ...(message ? { message } : {}) });
        const card = tasks.get(f.taskId);
        if (!card) return result(false, "I can't find that task.");
        // D651 (private research, 2026-11-28): a task brought in from another app is read only: no client's
        // Continue (a keyboard's too) can make it work again.
        if (card.imported) return result(false, `This task was brought in from ${card.imported.app} and is read only; open it, or start a new task from it.`);
        const r = deps.runner();
        if (!r?.reopen) return result(false, noRunnerLine());
        const reopen = r.reopen.bind(r);
        try {
          const harness = typeof f.harness === "string" && f.harness ? f.harness : "";
          const words = typeof f.words === "string" ? f.words.trim() : "";
          // The partner knows (it never wakes for this): the person took up an earlier task.
          const tookUp = () =>
            log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${f.taskId}_continue`, taskId: f.taskId, state: "running", text: `the user took this earlier task up again from Past tasks${harness && harness !== card.harness ? ` with ${harness}` : ""}` } });
          // D1229: a press of Continue is one thing wherever it is pressed (go-on.ts); words of theirs are words.
          if (!harness && isPress({ ...(f.tap ? { tap: true } : {}), words })) {
            const w = await core.goOn!(f.taskId, { ...(words ? { words } : {}), ...(typeof f.stop === "number" ? { stop: f.stop } : {}) });
            if (!w.ok) return result(false, w.message);
            if (w.delivered) send(ws, { t: "sent", taskId: f.taskId, delivered: w.delivered });
            if (w.did !== "nothing") tookUp();
            return result(true);
          }
          const active = ["queued", "working", "needs_you", "blocked", "done_claimed"].includes(card.attention);
          // A dropped task comes back first (a switch refuses a dropped one).
          const reopened = card.attention === "dropped";
          if (reopened) send(ws, { t: "sent", taskId: f.taskId, delivered: (await reopen(f.taskId)).delivered });
          if (harness && (harness !== card.harness || (f.model && f.model !== card.model))) {
            if (!deps.loadout) return result(false, "Switching isn't available.");
            const sw = await deps.loadout.switchTask(f.taskId, harness, f.model || undefined, r);
            if (!sw.ok) return result(false, sw.message);
          }
          if (words) {
            const { delivered } = await r.send(f.taskId, words, reopened ? "queue" : undefined, "user", `past_${Date.now().toString(36)}`, undefined, { cause: "person" });
            send(ws, { t: "sent", taskId: f.taskId, delivered });
          } else if ((!active || core.stalls?.paused(f.taskId)) && !reopened) {
            send(ws, { t: "sent", taskId: f.taskId, delivered: (await reopen(f.taskId)).delivered });
          }
          tookUp();
          return result(true);
        } catch (err) {
          return result(false, (err as Error).message);
        }
      }
      case "open_task": {
        // `ducter open <task>`: every connected app shows it; a CLI socket never does.
        if (!tasks.get(f.taskId)) return send(ws, { t: "open_result", taskId: f.taskId, ok: false, apps: 0, message: "I can't find that task." });
        let apps = 0;
        for (const s of sockets) {
          if (s === ws || !s.data.live || s.data.client === "cli") continue;
          if (s.data.buf.length) send(s, { t: "events", events: s.data.buf.splice(0) });
          send(s, { t: "open_task", taskId: f.taskId });
          apps++;
        }
        send(ws, { t: "open_result", taskId: f.taskId, ok: true, apps });
        return;
      }
      case "conv_find": {
        // D838 (#437): find in the conversation. The shown partner by default; "all" scopes to
        // the person's own partners (D312), never another partner's when a partner asks (a partner
        // has no socket of its own: these frames are the person's clients).
        const id = typeof f.id === "string" ? f.id.slice(0, 80) : "";
        const q = String(f.q ?? "").slice(0, 200);
        const shown = ws.data.partner ?? DEFAULT_PARTNER;
        const own = deps.partners?.list().map((p) => p.id) ?? [shown];
        let scope: string[];
        if (f.partner === "all") scope = own.length ? own : [shown];
        else if (typeof f.partner === "string" && f.partner !== "") {
          if (f.partner !== DEFAULT_PARTNER && !deps.partners?.has(f.partner)) throw new Error("no such partner");
          scope = [f.partner];
        } else scope = [shown];
        const beforeSeq = typeof f.beforeSeq === "number" && Number.isFinite(f.beforeSeq) && f.beforeSeq > 0 ? Math.floor(f.beforeSeq) : undefined;
        const { hits, more } = findConversation(log, { q, partners: scope, ...(beforeSeq != null ? { beforeSeq } : {}) });
        send(ws, { t: "conv_find_result", id, q, hits, more, ...(beforeSeq != null ? { beforeSeq } : {}), partner: f.partner === "all" ? "all" : scope[0]!, all: f.partner === "all" });
        return;
      }
      case "channel_history": {
        // D509: an older page of the conversation this socket shows, as the reader nears its top.
        const before = Math.floor(Number(f.beforeSeq));
        if (!Number.isFinite(before) || before < 1) throw new Error("channel_history needs beforeSeq");
        const stream = channelOf(ws.data.partner);
        const { events, more } = channelPage(log, stream, before, f.limit);
        send(ws, { t: "channel_history", events: events.map((e) => (stream === "channel" ? e : { ...e, stream: "channel" })), beforeSeq: before, more });
        return;
      }
      case "partner_peek": {
        // D541: another partner's newest stretch, for the person's own client to draw a switch at once.
        const id = String(f.persona ?? "");
        if (id !== DEFAULT_PARTNER && !deps.partners?.has(id)) throw new Error("no such partner");
        const stream = channelOf(id === DEFAULT_PARTNER ? undefined : id);
        const head = log.head();
        const { events, more } = channelPage(log, stream, head + 1, Math.max(1, Math.min(Math.floor(Number(f.limit)) || 50, 200)));
        send(ws, { t: "partner_peek", persona: id, events: events.map((e) => (stream === "channel" ? e : { ...e, stream: "channel" })), headSeq: head, more });
        return;
      }
      case "task_history": {
        // D284: a page of the task's stream, newest first by its index (stream, seq): the newest
        // window when the task opens, then older pages before beforeSeq. `more`: older ones remain.
        const stream = taskStream(f.taskId);
        const limit = Math.max(1, Math.min(f.limit ?? 200, 2000));
        // D320: afterSeq: the page after a far stretch the client holds, oldest first; more: newer remain.
        if (typeof f.afterSeq === "number") {
          const page = log.read({ stream, fromSeq: f.afterSeq + 1, limit: limit + 1 });
          const more = page.length > limit;
          send(ws, { t: "task_history", taskId: f.taskId, events: more ? page.slice(0, limit) : page, more, afterSeq: f.afterSeq });
          return;
        }
        const page = log.read({ stream, beforeSeq: f.beforeSeq, limit: limit + 1 });
        const more = page.length > limit;
        const events = more ? page.slice(1) : page;
        // D931: the person opened the task (its newest window): a routine's round read there is read.
        // D1068: not when the client fetched it ahead, before the person opened anything.
        if (f.beforeSeq == null && !f.ahead && ws.data.client !== "cli") deps.work?.seen?.({ taskId: f.taskId });
        send(ws, { t: "task_history", taskId: f.taskId, events, more, ...(f.beforeSeq != null ? { beforeSeq: f.beforeSeq } : {}) });
        return;
      }
      case "task_index": {
        // D320: the task's session index, made once and kept as the Log grows; from fromSeq on
        // when the client holds the turns before it.
        if (typeof f.taskId !== "string" || !f.taskId) return;
        const ix = indexes.get(f.taskId);
        const from = typeof f.fromSeq === "number" && f.fromSeq > 0 ? f.fromSeq : undefined;
        send(ws, { t: "task_index", taskId: f.taskId, index: from ? indexFrom(ix, from) : ix, ...(from ? { fromSeq: from } : {}) });
        return;
      }
      case "task_list": {
        if (typeof f.taskId !== "string" || !f.taskId) return;
        deps.taskList?.visit(f.taskId);
        ws.data.list = { taskId: f.taskId, sent: "" };
        sendList(ws);
        return;
      }
      case "land_show":
        if (typeof f.on !== "boolean" || ws.data.client === "cli") return;
        ws.data.land = f.on;
        if (f.on) deps.land?.opened();
        send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      case "things_look":
        if (typeof f.on === "boolean" && ws.data.client !== "cli") {
          if (f.on && !f.again && ws.data.land) deps.land?.opened(); // D1288: the first time in a day it is tidied
          deps.things?.look(ws, f.on);
        }
        return;
      case "thing_apart":
        if (typeof f.taskId === "string" && typeof f.on === "boolean") deps.things?.apart(f.taskId, f.on);
        return;
      case "task_list_act": {
        const op = (["off", "on", "good", "again", "rest"] as const).find((x) => x === f.op);
        if (!op || typeof f.taskId !== "string") return;
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : undefined;
        const { taskId } = f;
        const done = (ok: boolean) => (sendList(ws), send(ws, { t: "task_list_done", taskId, op, ...(id ? { id } : {}), ok }));
        const got = deps.taskList?.act(taskId, op, id) ?? false;
        if (typeof got === "boolean") return void done(got);
        sendList(ws); // how it stands now, before its maker has answered
        return void got.then(done);
      }
      case "task_agreed": {
        const op = (["edit", "yes", "no", "both"] as const).find((x) => x === f.op);
        if (!op || typeof f.taskId !== "string") return;
        const id = typeof f.id === "string" ? f.id.slice(0, 80) : undefined;
        const clientId = typeof f.clientId === "string" ? f.clientId.slice(0, 80) : undefined;
        const ok = deps.taskList?.agreed(f.taskId, op, { ...(id ? { id } : {}), ...(typeof f.text === "string" ? { text: f.text } : {}), ...(clientId ? { clientId } : {}) }) ?? false;
        sendList(ws);
        send(ws, { t: "task_agreed_done", taskId: f.taskId, op, ...(id ? { id } : {}), ...(clientId ? { clientId } : {}), ok });
        return;
      }
      case "wb": {
        // D214: one workbench op; a CLI never opens one.
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        const answer = deps.workbench && ws.data.client !== "cli" ? await deps.workbench.handle(String(f.taskId ?? ""), f.req) : { ok: false as const, error: "unsupported" as const };
        send(ws, { t: "wb", id, taskId: String(f.taskId ?? ""), ...answer });
        return;
      }
      case "file_open": {
        // D356: a link to a file on the home or a worker, opened in the client's own viewer.
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        const r = deps.runner();
        if (!r?.fileOpen || ws.data.client === "cli") return send(ws, { t: "file_open", id, ok: false, error: "unsupported" });
        try {
          const from = performance.now();
          const file = await r.fileOpen(String(f.path ?? ""), typeof f.taskId === "string" && f.taskId ? f.taskId : undefined);
          // D1093: a small file rides whole in the answer: the client shows it without asking again.
          const at = file.bytes <= FILE_INLINE_MAX ? deps.core.media?.path(file.id) : undefined;
          let inline: string | undefined;
          try {
            if (at) inline = Buffer.from(readFileSync(at)).toString("base64");
          } catch {}
          const ms = performance.now() - from;
          if (ms > 1000) console.log(`[files] a linked file took ${(ms / 1000).toFixed(2)}s to read (${file.bytes} bytes)`);
          send(ws, { t: "file_open", id, ok: true, file, ...(inline ? { inline } : {}) });
        } catch (e) {
          const code = (e as { code?: unknown })?.code;
          const known: FileOpenError[] = ["missing", "outside", "too_big", "offline", "unsupported", "failed"];
          const error = known.includes(code as FileOpenError) ? (code as FileOpenError) : "failed";
          const message = error === "failed" && (e as Error)?.message ? String((e as Error).message).slice(0, 200) : undefined;
          send(ws, { t: "file_open", id, ok: false, error, ...(message && message !== "failed" ? { message } : {}) });
        }
        return;
      }
      case "mem_file_save": {
        // D566: 存到 Nowledge Mem / Save to Nowledge Mem: the home keeps the file in the person's Mem.
        const id = typeof f.id === "string" ? f.id.slice(0, 64) : "";
        const mediaId = typeof f.media === "string" ? f.media.slice(0, 64) : "";
        const mf = deps.core.memFiles;
        if (!mf || ws.data.client === "cli") return send(ws, { t: "mem_file_save", id, media: mediaId, ok: false, why: "missing" });
        const pick = f.space === "personal" || f.space === "shared" ? f.space : undefined; // D575
        const r = await mf.save(mediaId, "tap", pick);
        send(ws, { t: "mem_file_save", id, media: mediaId, ...r });
        return;
      }
      case "mem_files_place": {
        // D803: Settings › Memory changes where future files go (D575's answer again), or reads
        // Mem's Spaces again; the settings frame (mem.filesPlace) carries what it now is.
        const mf = deps.core.memFiles;
        if (!mf?.choose || ws.data.client === "cli") return;
        const pick = f.pick === "personal" || f.pick === "shared" ? f.pick : undefined;
        await mf.choose(pick);
        return;
      }
      case "folder_changes": {
        // D142: the list behind a folder task's Changes (a walk of the folder, so on request).
        const r = deps.runner();
        const changes = (await r?.folderChanges?.(f.taskId, { files: true }).catch(() => undefined)) ?? null;
        send(ws, { t: "folder_changes", taskId: f.taskId, changes });
        return;
      }
      // D151: the live view of Ducter's browser, and its signed-in sites.
      case "live_open":
      case "live_input":
      case "live_ack":
      case "live_close":
      case "live_turn":
      case "live_pause":
      case "live_point": {
        const b = deps.browser;
        // A view that can't open says so in its own frame (the client closes it with the
        // reason), never only as a generic error that leaves it at "Opening…".
        const refuse = (message: string) => f.t === "live_open" && send(ws, { t: "live", id: "", decisionId: f.try ? TRY_LIVE : f.taskId ? WATCH_LIVE : String(f.decisionId ?? ""), state: "closed", reason: "failed", message });
        // D190: frames of a page are for the user's own apps, never a CLI.
        if (f.t === "live_open" && ws.data.client === "cli") return void refuse("the browser shows in the Mac app or the phone");
        if (!b) {
          if (f.t === "live_open") return void refuse("Ducter's browser isn't available here");
          throw new Error("Ducter's browser isn't available here");
        }
        ws.data.sink ??= { send: (fr) => sockets.has(ws) && send(ws, fr) };
        const sink = ws.data.sink;
        const size = f.t === "live_open" ? { ...(f.width ? { width: f.width } : {}), ...(f.height ? { height: f.height } : {}), ...(f.scale ? { scale: f.scale } : {}) } : undefined;
        if (f.t === "live_open") {
          try {
            if (f.try) await b.live.tryIt(sink, size, typeof f.device === "string" ? f.device : undefined);
            else if (typeof f.taskId === "string" && f.taskId) await b.live.watch(sink, f.taskId, size);
            else await b.live.open(sink, String(f.decisionId ?? ""), size);
          } catch (e) {
            refuse((e as Error).message);
          }
        } else if (f.t === "live_input") await b.live.input(sink, String(f.id ?? ""), f.input);
        else if (f.t === "live_ack") b.live.ack(sink, String(f.id ?? ""), Number(f.seq));
        else if (f.t === "live_turn") await b.live.turn(sink, String(f.id ?? ""), !!f.mine);
        else if (f.t === "live_pause") await b.live.pause(sink, String(f.id ?? ""), !!f.paused);
        else if (f.t === "live_point") {
          // #294 Phase 3: 点选 / Point in Ducter's browser — a read, answered to this socket only.
          const pin = typeof f.pin === "string" ? f.pin.slice(0, 24) : "";
          const r = await b.live.point(sink, String(f.id ?? ""), Number(f.x), Number(f.y), pin || undefined);
          send(ws, { t: "live_point", id: String(f.id ?? ""), pin, ...r });
        } else await b.live.close(sink, String(f.id ?? ""), !!f.done);
        return;
      }
      // D217: 用手机 / Use a phone: install (with the licenses accepted), erase, and its live view.
      case "phone_terms":
      case "phone_install":
      case "phone_erase":
      case "phone_open":
      case "phone_input":
      case "phone_ack":
      case "phone_turn":
      case "phone_pause":
      case "phone_wake":
      case "phone_close": {
        const p = deps.ownPhone;
        const where = typeof (f as { device?: unknown }).device === "string" ? String((f as { device?: string }).device) : "local";
        // D234: on a worker Mac it is that Mac's phone: the request goes there.
        if (f.t === "phone_terms") {
          if (!p) return void send(ws, { t: "phone_terms", ok: false, reason: "not_mac_arm" });
          return void send(ws, { t: "phone_terms", ...(await p.terms(where)) });
        }
        if (f.t === "phone_install") {
          if (!p) return void send(ws, { t: "phone_install_result", ok: false, reason: "not_mac_arm" });
          const accepted = Array.isArray(f.accepted) ? f.accepted.filter((a) => a && typeof a.id === "string" && typeof a.sha256 === "string").map((a) => ({ id: a.id, sha256: a.sha256 })) : [];
          // It takes minutes: the card shows the progress; the result says only whether it started.
          const started = p.install(accepted, where);
          const quick = await Promise.race([started, Bun.sleep(300).then(() => undefined)]);
          if (quick && !quick.ok) return void send(ws, { t: "phone_install_result", ok: false, reason: quick.reason, message: quick.message });
          return void send(ws, { t: "phone_install_result", ok: true });
        }
        if (f.t === "phone_erase") {
          if (!p) return void send(ws, { t: "phone_erase_result", ok: false, message: "Ducter's phone isn't here" });
          const r = await p.erase(!!f.keepSdk, where);
          return void send(ws, { t: "phone_erase_result", ok: r.ok, ...(r.message ? { message: r.message } : {}) });
        }
        if (f.t === "phone_open" && (ws.data.client === "cli" || !p)) return void send(ws, { t: "phone_view", id: "", state: "closed", mode: f.mode ?? "watch", turn: "agent", here: false, device: "", reason: "failed", message: !p ? "Ducter's phone isn't available here" : "the phone shows in the Mac app or the phone" });
        if (!p) throw new Error("Ducter's phone isn't available here");
        ws.data.phoneSink ??= { send: (fr) => sockets.has(ws) && send(ws, fr) };
        const sink = ws.data.phoneSink;
        if (f.t === "phone_open") {
          const mode = f.mode === "takeover" || f.mode === "signin" ? f.mode : "watch";
          // D234: the phone of the computer named, else the one the task (or the card's task) runs on.
          const decTask = typeof f.decisionId === "string" && f.decisionId ? decisions.get(f.decisionId)?.taskId : undefined;
          const taskFor = (typeof f.taskId === "string" && f.taskId) || decTask;
          const on = typeof (f as { device?: unknown }).device === "string" && (f as { device?: string }).device ? where : taskFor ? p.computerOf(taskFor) : "local";
          const lv = p.liveFor(on);
          if (!lv) return void send(ws, { t: "phone_view", id: "", state: "closed", mode, turn: "agent", here: false, device: "", reason: "failed", message: "that computer's phone can't be reached right now" });
          await lv.open(sink, { mode, ...(typeof f.taskId === "string" && f.taskId ? { taskId: f.taskId } : {}), ...(typeof f.decisionId === "string" && f.decisionId ? { decisionId: f.decisionId } : {}) });
          return;
        }
        const lv = p.liveOf(String(f.id ?? "")) ?? p.live;
        if (f.t === "phone_input") await lv.input(sink, String(f.id ?? ""), f.input);
        else if (f.t === "phone_ack") lv.ack(sink, String(f.id ?? ""), Number(f.seq));
        else if (f.t === "phone_turn") await lv.turn(sink, String(f.id ?? ""), !!f.mine);
        else if (f.t === "phone_pause") lv.pause(sink, String(f.id ?? ""), !!f.paused);
        else if (f.t === "phone_wake") await lv.wake(sink, String(f.id ?? ""));
        else await lv.close(sink, String(f.id ?? ""), !!f.done);
        return;
      }
      // D276: 聊天软件 / Chat apps. Tokens come in once and never go back out.
      case "channels":
      case "channel_connect":
      case "channel_code":
      case "channel_unlink":
      case "channel_unbind":
      case "channel_forget": {
        const ch = deps.channels;
        if (!ch) throw new Error("chat apps aren't available here");
        if (f.t === "channels") {
          ws.data.channels = true;
          return send(ws, channelsFrame(ws));
        }
        const kind = f.kind === "slack" ? "slack" : f.kind === "telegram" ? "telegram" : f.kind === "feishu" ? "feishu" : f.kind === "dingtalk" ? "dingtalk" : f.kind === "wecom" ? "wecom" : f.kind === "wechat" ? "wechat" : undefined;
        if (!kind) throw new Error("which chat app?");
        if (f.t === "channel_connect") {
          const r = await ch.connect(kind, {
            token: f.token,
            botToken: f.botToken,
            appToken: f.appToken,
            ...(f.appId ? { appId: String(f.appId) } : {}),
            ...(f.appSecret ? { appSecret: String(f.appSecret) } : {}),
            ...(f.domain === "lark" || f.domain === "feishu" ? { domain: f.domain } : {}),
            ...(f.verifyCode ? { verifyCode: String(f.verifyCode) } : {}),
          });
          return send(ws, { t: "channel_result", kind, op: "connect", ok: r.ok, ...(r.reason ? { reason: r.reason } : {}) });
        }
        if (f.t === "channel_code") {
          const r = ch.code(kind);
          return send(ws, r.ok ? { t: "channel_result", kind, op: "code", ok: true, code: r.code, expiresAt: new Date(r.expiresAt).toISOString(), ...(r.link ? { link: r.link } : {}) } : { t: "channel_result", kind, op: "code", ok: false, reason: r.reason });
        }
        if (f.t === "channel_unlink") return send(ws, { t: "channel_result", kind, op: "unlink", ok: ch.unlink(kind) });
        if (f.t === "channel_unbind") return send(ws, { t: "channel_result", kind, op: "unbind", ok: ch.unbind(kind, String(f.id ?? "").slice(0, 64)) });
        ch.forget(kind);
        return send(ws, { t: "channel_result", kind, op: "forget", ok: true });
      }
      // D235: 用电脑 / Use the computer: open the guide to macOS's two switches on that Mac; Stop a task in the person's apps.
      case "computer_grant": {
        const c = deps.computer;
        const device = String(f.device ?? "local") || "local";
        if (!c) return void send(ws, { t: "computer_grant_result", device, ok: false, reason: "not_mac" });
        const r = await c.grant(device);
        deps.devices?.()?.refresh();
        send(ws, { t: "computer_grant_result", device, ok: r.ok, ...(r.reason ? { reason: r.reason } : {}), ...(r.message ? { message: r.message } : {}) });
        return;
      }
      // D238: 用这台手机 / Use this phone. Only the page on that phone (a paired device) speaks for it.
      case "handset_hello": {
        const h = deps.handsets;
        const me = ws.data.device?.id;
        if (!h || !me || !f.state || typeof f.state !== "object") return;
        const s = f.state;
        // D263: the model Android names (a Pixel Fold) says the phone's shape more exactly than its page can.
        const byModel = s.foldable === true ? "foldable" : shapeOfModel(String(s.model ?? "").slice(0, 60)); // D317: its hinge first
        if (byModel) devicesView()?.shaped(me, byModel);
        // D255: the app's own link (hello.client "handset") is preferred over its page's while it is up.
        ws.data.handset ??= { send: (fr) => sockets.has(ws) && send(ws, fr), ...(ws.data.client === "handset" ? { native: true } : {}) };
        const rec = s.recording && typeof s.recording === "object" ? s.recording : undefined;
        h.hello(me, ws.data.handset, {
          bridge: Number(s.bridge) || 0,
          sdk: Number(s.sdk) || 0,
          model: String(s.model ?? "").slice(0, 60),
          ...(s.foldable === true ? { foldable: true } : {}),
          service: s.service === true,
          ...(typeof s.restricted === "boolean" ? { restricted: s.restricted } : {}),
          pictures: s.pictures === true,
          ...(typeof s.session === "string" && s.session ? { session: s.session } : {}),
          // D253: what the phone says of its screen, its background limits, and the loan it ended last.
          ...(typeof s.awake === "boolean" ? { awake: s.awake } : {}),
          ...(typeof s.locked === "boolean" ? { locked: s.locked } : {}),
          ...(s.asleep === true ? { asleep: true } : {}),
          // D331: a loan paused by the person's lock, and a Go waiting for the unlock.
          ...(s.paused === "locked" || s.paused === "asking" ? { paused: s.paused } : {}),
          ...(typeof s.waiting === "string" && s.waiting ? { waiting: s.waiting.slice(0, 64) } : {}),
          ...(typeof s.limited === "boolean" ? { limited: s.limited } : {}),
          ...(s.ended && typeof s.ended === "object" && typeof s.ended.session === "string" && ["stop", "service", "locked", "lost", "network", "taken", "expired"].includes(String(s.ended.why)) ? { ended: { session: s.ended.session, why: s.ended.why } } : {}),
          // D255: the app's run and link, and a recording asked for in a loan.
          ...(typeof s.boot === "string" && s.boot ? { boot: s.boot.slice(0, 40) } : {}),
          ...(s.link === "native" || s.link === "page" ? { link: s.link } : {}),
          ...(typeof s.gen === "number" ? { gen: s.gen } : {}),
          // D278: whether its app can dial a call sheet's number.
          ...(s.dial === "granted" || s.dial === "ask" || s.dial === "denied" ? { dial: s.dial } : {}),
          ...(rec && typeof rec.id === "string" && typeof rec.session === "string" && ["asking", "on", "saving", "saved", "declined", "failed"].includes(String(rec.state))
            ? {
                recording: {
                  id: rec.id.slice(0, 64),
                  session: rec.session.slice(0, 64),
                  state: rec.state,
                  ...(typeof rec.since === "number" ? { since: rec.since } : {}),
                  ...(typeof rec.name === "string" ? { name: rec.name.slice(0, 120) } : {}),
                  ...(typeof rec.ms === "number" ? { ms: rec.ms } : {}),
                  ...(typeof rec.bytes === "number" ? { bytes: rec.bytes } : {}),
                  ...(rec.partial === true ? { partial: true } : {}),
                  ...(typeof rec.error === "string" ? { error: rec.error.slice(0, 200) } : {}),
                },
              }
            : {}),
        });
        return;
      }
      case "handset_res": {
        const me = ws.data.device?.id;
        if (me) deps.handsets?.answer(me, { id: String(f.id ?? ""), ok: f.ok === true, ...(f.result !== undefined ? { result: f.result } : {}), ...(typeof f.error === "string" ? { error: f.error } : {}) });
        return;
      }
      case "handset_set": {
        const device = (typeof f.device === "string" && f.device) || ws.data.device?.id || "";
        const h = deps.handsets;
        // Adding it is done on that phone itself (its switch is there); removing it, from anywhere.
        const r = !h ? { ok: false, reason: "not_android" as const } : f.on && device !== ws.data.device?.id ? { ok: false, reason: "not_android" as const } : h.set(device, !!f.on);
        send(ws, { t: "handset_set_result", device, on: !!f.on, ...r });
        return;
      }
      case "handset_stop": {
        const fromPhone = f.from === "phone" ? ws.data.device?.id : undefined;
        // D253: the phone says why it ended a loan by itself (locked, its switch went off, the home went quiet).
        // D255: network (its own link couldn't reach the home).
        const why = fromPhone && (f.why === "locked" || f.why === "service" || f.why === "lost" || f.why === "network" || f.why === "stop" || f.why === "taken" || f.why === "expired") ? f.why : undefined;
        const ok = deps.handsets ? await deps.handsets.stop(typeof f.taskId === "string" && f.taskId ? f.taskId : undefined, fromPhone, why) : false;
        send(ws, { t: "handset_stop_result", ...(f.taskId ? { taskId: f.taskId } : {}), ok });
        if (ws.data.client !== "handset") send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      }
      case "computer_stop": {
        const ok = deps.computer ? await deps.computer.stop(String(f.taskId ?? "")) : false;
        send(ws, { t: "computer_stop_result", taskId: String(f.taskId ?? ""), ok });
        send(ws, { t: "on_hand", onHand: tasks.onHand() });
        return;
      }
      case "browser_exit": {
        // D840: the Exit on one computer's card. It is that computer's own setting; the browser
        // there reads it at its next start (said while it is running).
        const e = deps.exit?.();
        if (!e) throw new Error("Ducter's browser isn't available here");
        const r = f.exit ? await e.set(f.device, f.exit) : e.view(f.device);
        send(ws, { t: "browser_exit", ...(f.device ? { device: f.device } : {}), ...(r.exit ? { exit: r.exit } : {}), ...(f.exit ? { ok: !!(r as { ok?: boolean }).ok } : {}), ...(r.problem ? { problem: r.problem } : {}) });
        return;
      }
      case "browser_check": {
        // D154: one look at Ducter's own browser (`ducter browser check`), no task.
        const b = deps.browser;
        if (!b) throw new Error("Ducter's browser isn't available here");
        send(ws, { t: "browser_check", ...(await b.check(typeof f.url === "string" && f.url ? f.url : undefined)) });
        return;
      }
      case "browser_sites":
      case "browser_site_signout":
      case "browser_sites_clear": {
        const b = deps.browser;
        if (!b) throw new Error("Ducter's browser isn't available here");
        const profile = profileName(core.persona.id);
        const ready = b.setup().state === "ready";
        let message: string | undefined;
        let ok = true;
        try {
          if (f.t === "browser_site_signout") await b.sites.signOut(profile, String(f.site ?? ""));
          else if (f.t === "browser_sites_clear") await b.sites.clearAll(profile);
        } catch (err) {
          ok = false;
          message = (err as Error).message;
        }
        const sites = ready ? await b.sites.list(profile).catch(() => []) : [];
        send(ws, { t: "browser_sites", ready, sites, ...(f.t !== "browser_sites" ? { ok } : {}), ...(message ? { message } : {}) });
        return;
      }
      // D293: liveness, and the Mac app's "going to sleep" (its socket closes right after).
      case "tasks_opened":
        if (ws.data.client !== "cli" && f.face === "list") deps.tasksOpened?.(f.face);
        return;
      case "ping":
        send(ws, { t: "pong" });
        return;
      case "sleep":
        if (ws.data.device) deps.home?.sleeping?.(ws.data.device);
        return;
      default:
        throw new Error(`unknown frame ${(f as { t?: string }).t}`);
    }
  };

  /** D285: every window's Ongoing, fresh after a change (a pause, a resume, a run). */
  function ongoingChanged() {
    const o = deps.past?.ongoing;
    if (!o) return;
    const items = o.list(deps.past!.persona());
    for (const s of sockets) if (s.data.live && s.data.client !== "cli") send(s, { t: "ongoing_result", items });
    for (const s of sockets) if (s.data.live) s.data.onHandDirty = true;
    if (!flushTimer) flushTimer = setTimeout(flush, batchMs);
  }

  return {
    setActivity,
    reading,
    ongoingChanged,
    /** Something On hand shows changed outside the Log (D128: a task's diff stat): push it. */
    onHandChanged() {
      let any = false;
      for (const ws of sockets) if (ws.data.live) (ws.data.onHandDirty = true), (any = true);
      if (any && !flushTimer) flushTimer = setTimeout(flush, batchMs);
    },
    newData: (): WsData => ({ live: false, buf: [], onHandDirty: false }),
    websocket: {
      open(ws: ServerWebSocket<WsData>) {
        sockets.add(ws);
        // D1072: a paired device's socket (a phone, a Mac app, a page) says it came and went, so
        // "my phone can't connect" is answered from the home's own log: it never arrived, or it
        // came and dropped, and how.
        if (ws.data.device) (ws.data.openedAt = Date.now()), clientLine(`${deviceName(ws)}: connected via ${ws.data.via?.kind ?? "?"}`);
        if (ws.data.device) devicesView()?.changed();
        deps.home?.socketsChanged?.();
      },
      close(ws: ServerWebSocket<WsData>, code?: number, reason?: string) {
        sockets.delete(ws);
        deps.things?.look(ws, false);
        if (ws.data.device) clientLine(`${deviceName(ws)}${ws.data.client ? ` (${ws.data.client})` : ""}: closed (${code ?? "?"}${reason ? ` ${reason.slice(0, 60)}` : ""}) after ${ws.data.openedAt ? spanText(Date.now() - ws.data.openedAt) : "?"}`);
        if (ws.data.sink) void deps.browser?.live.drop(ws.data.sink);
        if (ws.data.phoneSink) void deps.ownPhone?.drop(ws.data.phoneSink);
        // D741: the CLI running `plugin dev` went away (Ctrl+C): the look before comes back.
        if (ws.data.client === "cli") deps.pluginDev?.()?.release(ws);
        if (ws.data.handset && ws.data.device) deps.handsets?.gone(ws.data.device.id, ws.data.handset);
        if (ws.data.device) devicesView()?.changed();
        if (ws.data.imessage && ws.data.imessage !== "off") channelsChanged(); // D323: that Mac no longer carries it
        deps.home?.socketsChanged?.();
      },
      async message(ws: ServerWebSocket<WsData>, raw: string | Buffer) {
        let f: ClientFrame;
        try {
          f = JSON.parse(String(raw));
        } catch {
          send(ws, { t: "error", message: "invalid JSON" });
          return;
        }
        // A frame sent right behind hello waits for it: hello may yield mid-way (Bun.spawnSync
        // runs the event loop on macOS), and the next frame must not find the socket not live.
        let greeted: (() => void) | undefined;
        if (f?.t === "hello") ws.data.greeting = new Promise<void>((r) => (greeted = r));
        else if (!ws.data.live && ws.data.greeting) await ws.data.greeting;
        try {
          await handle(ws, f);
        } catch (err) {
          send(ws, { t: "error", message: `${f?.t ?? "frame"}: ${(err as Error).message}` });
        } finally {
          greeted?.();
        }
      },
    },
    /** D165: an app (not a CLI) is open on some socket now: the person is in Ducter. */
    present(): boolean {
      for (const ws of sockets) if (ws.data.live && ws.data.client !== "cli") return true;
      return false;
    },
    /**
     * D537: POST /api/share, something sent from another app through the phone's share sheet:
     * the person's note and the shared thing as one message, in the conversation of the partner it
     * was for (the default's when that one is gone). The send frame's own path: its clientId
     * appends once (a phone's outbox may send again), its media are ids the upload answered.
     */
    share(b: Record<string, unknown>): { ok: true; seq: number; partner: string } | { ok: false; status: number; error: string } {
      const clientId = typeof b.clientId === "string" ? b.clientId.slice(0, 64) : "";
      if (!clientId) return { ok: false, status: 400, error: "invalid" };
      const asked = typeof b.partner === "string" ? b.partner : "";
      const partner = asked && asked !== DEFAULT_PARTNER && deps.partners?.has(asked) ? asked : DEFAULT_PARTNER;
      const stream = partner !== DEFAULT_PARTNER ? channelOf(partner) : "channel";
      const dup = seen.get(seenKey(stream, clientId));
      if (dup != null) return { ok: true, seq: dup, partner };
      let media: MediaRef[];
      try {
        media = mediaOf(b.media);
      } catch (err) {
        return { ok: false, status: 400, error: (err as Error).message };
      }
      const m = shareMessage(b as Partial<ShareRequest>, media.length);
      if (!m) return { ok: false, status: 400, error: "empty" };
      const e = logUserMessage(log, decisions, { text: m.text, clientId, media, via: "share", shared: m.shared, ...(partner !== DEFAULT_PARTNER ? { stream } : {}) });
      remember(stream, clientId, e.seq);
      return { ok: true, seq: e.seq, partner };
    },
    /** D537: the person's partners for the share sheet's picker (id, name, look); the default first. */
    partnerList(): { id: string; name: string; look: string }[] {
      const ps = deps.partners?.list() ?? [];
      return ps.map((p) => ({ id: p.id, name: p.name, look: p.look }));
    },
    /** D277: a chat app reaches the person now (a Mac app's iMessage bridge says on). */
    channelUp(via: string): boolean {
      if (via !== "imessage") return false;
      for (const ws of sockets) if (ws.data.imessage === "on") return true;
      return false;
    },
    /** D293: every greeted socket hears that the ways to reach the home changed. */
    broadcast(f: ServerFrame) {
      for (const ws of sockets) if (ws.data.live && ws.data.client !== "handset") send(ws, f);
    },
    /** D293: how each connected client device reaches the home (its newest socket). */
    vias(): Map<string, import("@ducter/protocol").DeviceVia & { url?: string }> {
      const out = new Map<string, import("@ducter/protocol").DeviceVia & { url?: string }>();
      for (const ws of sockets) if (ws.data.device && ws.data.via) out.set(ws.data.device.id, ws.data.via);
      return out;
    },
    /** Paired client devices with a live socket now. */
    connected(): Set<string> {
      const out = new Set<string>();
      for (const ws of sockets) if (ws.data.device) out.add(ws.data.device.id);
      return out;
    },
    stop() {
      stopped = true;
      offPins?.();
      offSourcePlugins?.();
      offApps?.();
      offDevices?.();
      offSettings?.();
      offUndoFailed?.();
      offBrainHold?.();
      offBudget?.();
      if (budgetPush) clearTimeout(budgetPush);
      offRules?.();
      offStanding?.();
      offConnections?.();
      offCalendar?.();
      offChannels?.();
      offSources?.();
      offOwn?.();
      if (ownScan) clearInterval(ownScan);
      if (ownTimer) clearTimeout(ownTimer);
      offLook?.();
      if (lookTimer) clearTimeout(lookTimer);
      offRest?.(), offLists();
      offNoted();
      offStandIn();
      indexes.close();
      unsubscribe();
      offPartners?.();
      if (partnersTimer) clearTimeout(partnersTimer);
      if (flushTimer) clearTimeout(flushTimer);
      for (const ws of sockets) ws.close(1001, "shutting down");
    },
  };
}
