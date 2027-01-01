// In-process module boundaries for v1-tonight (one Bun process: `bun run up`).
//   core    owns: Log (SQLite), bus, task registry + state machine, decisions, living message,
//                 WS server (/ws), MCP HTTP server (/mcp), main.ts wiring.
//   runner  owns: HarnessPort over OAR, worktrees, task sessions, event normalization.
//   partner owns: the main AI (persona prompt, projection, turn loop) on any first-wave harness (D85) via runner's HarnessPort.
import type { HarnessId } from "./harnesses.ts";
import type { CallBody, DraftRequest, DraftResult } from "./phone.ts";
import type { AccountUsage, Attention, Bodies, BodyWhy, BranchChanges, Delivery, FolderChanges, UndoConfirm, EventKind, LogEvent, OnHand, Origin, PartnerActivity, Place, Residency, PeersSettings, Settings, TaskCard, TaskNeeds, WorkKind } from "./index.ts";
import type { MediaRef } from "./media.ts";
import type { LangTag } from "./lang.ts";
import type { RuleView } from "./loadout.ts";

// ---------- core ----------

/** D435: what the partner reaches of core's hold on its own agent (core/src/brain-hold.ts). */
export interface BrainHoldPort {
  /** The hold on the agent it thinks with: who answers meanwhile (to), or nobody (waits). */
  now(): { from: HarnessId; why: "quota" | "rate_limited" | "error"; until: string; resetKnown: boolean; waits?: true; to?: HarnessId; free?: import("./free-budget.ts").FreeProvider; trouble?: import("./ai-trouble.ts").AiTrouble; say?: { zh: string; en: string }; yours?: true } | undefined;
  /** A turn failed on its agent (a limit as D297 reads it, or an error): hold it. tell: as owed(). */
  hit(h: { harness: string; failure: "quota" | "rate_limited" | "error"; resetsAt?: string; source?: string; said?: string; free?: import("./free-budget.ts").FreeProvider; trouble?: import("./ai-trouble.ts").AiTrouble }): Promise<{ now?: ReturnType<BrainHoldPort["now"]>; tell: boolean }>;
  /** D1224: the person hasn't heard of the hold as it is now: owed until told() or an answer gets through, over a restart too. */
  owed(): boolean;
  /** D1224: it was just said to them; called by the one function that says the line. */
  told(): void;
  /**
   * D446: before a turn: a task on the home already waits for the reset of the same agent's
   * account, so the account is read and the agent held now, not after one failed turn. held: a hold
   * was made just now.
   */
  ahead?(): Promise<{ now?: ReturnType<BrainHoldPort["now"]>; tell: boolean; held: boolean }>;
  /** A turn on this agent went through: its hold, if any, is over. */
  ok(harness: string): void;
  /** D1224 (#980): the person changed the key or the model of an agent that keeps failing: try it now. */
  again?(harness: string): void;
  /** A hold was set or ended, or its time came (D440: or something to think with arrived). */
  onChange(fn: () => void): () => void;
  /**
   * D440: nothing on the home can think at all (its agents were read, and none that may be the
   * partner is installed and signed in): a message waits for the first one, said once by code.
   */
  blind?(): boolean;
  /** D536: the same holds for a partner that thinks with its own agent (base: that agent). */
  as?(base: () => HarnessId): Omit<BrainHoldPort, "as">;
}

export interface AppendInput<K extends EventKind = EventKind> {
  persona?: string; // default persona if omitted
  stream: string;
  origin: Origin;
  kind: K;
  body: Bodies[K];
  supersedes?: number;
}

export interface LogStore {
  append<K extends EventKind>(e: AppendInput<K>): LogEvent<K>;
  /** has: only events whose body names at least one of these JSON keys (`"key"`), checked by the store before any is parsed (D1055).
   *  text: only events whose body holds this plain text somewhere (D1058; a tool name with its server's prefix). The caller still checks what it reads.
   *  lines (D1242): of a task's events, only what was said to it (role user) or noted by Ducter (role system), and a review's report, never its agent's other steps: read from a place of their own, so a long task costs no more than a short one. A step that quotes such a line may come along. */
  read(opts: { stream?: string; fromSeq?: number; beforeSeq?: number; limit?: number; kinds?: EventKind[]; /** Written by this one only. */ origin?: LogEvent["origin"]; has?: string[]; text?: string; lines?: boolean }): LogEvent[];
  /** D1279 (core's kept.ts): said by whoever answers a view from memory instead of reading this. */
  /** D1303: one stretch of the Log read for who names what: every word in any stream but an agent's own steps, and with `steps`, of those
   *  the ones that name a scratch folder. `text` is the body as it is kept. Ask for short stretches: each is one read of the store. */
  words?(fromSeq: number, beforeSeq: number, steps: boolean): { seq: number; stream: string; kind: string; step: boolean; text: string }[];
  wouldRead?(opts: Parameters<LogStore["read"]>[0]): void;
  // FTS5 over CJK bigrams + exact substrings, rank-fused (core/src/search.ts); best match first.
  search(query: string, opts?: { stream?: string; limit?: number; beforeSeq?: number }): LogEvent[];
  head(): number;
  subscribe(fn: (e: LogEvent) => void): () => void;
  /**
   * D327: the one exception to append-only: what Ducter read from outside the conversation and said is
   * forgotten: all of it, or what was read in one folder. Written down for good, so it holds for whatever
   * comes back later too (D1212). Never the person's words or the partner's, except content brought in
   * from another app (D651, private research, 2026-11-28): said elsewhere and read from outside, it is
   * forgotten when the person removes that source.
   */
  forget?(o: { folder?: string; home?: string } | { /** What was forgotten before, exactly as it was written down then (forget.ts). */ again: { id: string; until: string; folder?: string; home?: string }[] }): void;
  /** D1100: which session each task has on another computer, and how far the Log got in it. */
  sessionLinks?: SessionLinks;
}

/** D1100 (design/link.md): one task's session on another computer, as the home knows it. */
export interface SessionLinkRow {
  taskId: string;
  /** The computer's device id. */
  device: string;
  /** The session's key on the link. */
  key: string;
  /** The last of its frames the Log holds. */
  n: number;
  /** What the runner must remember of the turn under way (its own shape). */
  state?: unknown;
}

export interface SessionLinks {
  get(taskId: string): SessionLinkRow | undefined;
  put(row: SessionLinkRow): void;
  /** Runs fn (which writes to the Log) and moves the session on, both or neither. */
  advance(taskId: string, key: string, n: number, state: () => unknown, fn?: () => void): void;
  /** Only when the task still has this session. */
  drop(taskId: string, key: string): void;
}

// ---------- the main AI's spine (design/memory.md) ----------

/** One frozen digest: a closed segment of the channel, or an epoch rolled up from segments. */
export interface SpineRecord {
  id: string; // "S0001" / "E0001"
  kind: "segment" | "epoch";
  fromSeq: number; // channel seq range it covers, inclusive
  toSeq: number;
  createdAt: string;
  body: unknown; // the digest (partner/src/spine/digest.ts); never changed once stored
}

/** One try at writing a digest, kept for diagnostics (an audit that failed is never frozen). */
export interface SpineAttempt {
  fromSeq: number;
  toSeq: number;
  n: number;
  ok: boolean;
  writer: string;
  reasons: string[];
  at?: string;
}

/** Append-only: frozen digests are never regenerated, updated or deleted. */
export interface SpineStore {
  list(): SpineRecord[]; // by fromSeq, an epoch before the segments it covers
  freeze(r: Omit<SpineRecord, "createdAt">): SpineRecord; // throws on a duplicate id
  /** D948 (#541): whether the raw table already holds `id` (a filtered view may not list it). */
  has?(id: string): boolean;
  attempt(a: SpineAttempt): void;
  attempts(limit?: number): SpineAttempt[];
  /** Automatic recall offered to the model (model-visible means logged). */
  recalled(r: { query: string; hits: number[]; admitted: boolean; turnSeq?: number }): void;
  /** D822: the segments already settled for the person's Mem, by digest id: "sent:<thread id>" or why it stays here. */
  memSettled?(): Map<string, string>;
  /** D822: one segment settled for Mem. The first outcome for an id stands (idempotent by id). */
  memSettle?(id: string, outcome: string): void;
}

export interface TaskRegistry {
  get(taskId: string): TaskCard | undefined;
  list(): TaskCard[];
  /** D1055: the tasks bound to a to-do (all bound ones without a ref), copied alone: never every card copied to find a few. */
  sourced?(ref?: string): TaskCard[];
  /** D1093: every listed task's id and place, nothing else copied (a file link's owner looked up on each open). */
  places?(): { taskId: string; place?: TaskCard["place"] }[];
  /** D1226: what lists call this partner's tasks under way now (absent in stubs); `not` leaves that task's out. */
  namesNow?(persona: string, not?: string): string[];
  /** D1229: the person's Stop that stands on it, and what came in under it (stands.ts); undefined: none. The one place it is asked. */
  stopOf(taskId: string): import("./stands.ts").TaskStop | undefined;
  onHand(): OnHand;
  setState(taskId: string, attention: Attention, residency: Residency, reason?: string, cant?: import("./index.ts").CantStart, waitsFor?: string): void; // appends task_state
}

// D312: persona: the partner calling (absent: the default), or for a task-role call the partner the task is for.
export type ToolHandler = (args: any, ctx: { role: string; taskId?: string; persona?: string }) => Promise<unknown>;

export interface McpHub {
  // Registers a tool for a role ("partner" or "task"). Core serves them at /mcp.
  // inputSchema may be a function, read on every tools/list (a property that exists only while
  // something is on, e.g. Bridge's forMessage, D205).
  register(role: "partner" | "task", name: string, description: string, inputSchema: object | (() => object), handler: ToolHandler): void;
  // Listed only while `visible` holds (checked on each tools/list); D205: Bridge's tools while it is on.
  registerWhen?(role: "partner" | "task", name: string, description: string, inputSchema: object | (() => object), handler: ToolHandler, visible: (ctx: { role: "partner" | "task"; taskId?: string; persona?: string }) => boolean): void;
  // D1262: every tool the partner is handed, as its agent reads them (to size a session by).
  described?(role: "partner"): string;
  // MCP server config to inject into a harness session for this role. gen: the task's session
  // generation (D778 fencing), minted into the token; absent for a task that never moved.
  configFor(role: "partner" | { taskId: string; gen?: number }): { name: string; url: string; headers: Record<string, string> };
  /** D1281: the partner's own way in for one session. Once `end` was called, nothing that session still asks for is done. */
  partnerSession?(): { config: { name: string; url: string; headers: Record<string, string> }; end(): void };
  // D778 (fencing): the runner's word on each task-role call that came over HTTP: a refusal
  // (the reason the old session reads) for a session the task moved on from, else undefined.
  setTaskFence?(fn: (taskId: string, gen: number, tool: string) => string | undefined): void;
}

/**
 * The Nowledge Mem AI Identity a persona runs as (D141): bound once, kept in persona.json, and
 * named explicitly on every Mem call (memory_add --agent-id, a task's NMEM_AGENT_ID).
 */
export interface MemIdentity {
  agentId: string;
  /** The Space the user had chosen for Ducter (NMEM_SPACE when it was bound); absent: Mem's own default. */
  space?: string;
  /** Ducter enrolled it, so it keeps the identity's display name in step with the partner's name. */
  owned: boolean;
  /** The identity's display name in Mem, for one the user already had. */
  label?: string;
  /**
   * D229: the identity's own lane in Mem (its profile's default Space, an exact id), read from Mem
   * on each start. Recall reads it alongside where saves land, as Mem's plugin reads it for an
   * NMEM_AGENT_ID; absent: the identity has none, or Mem didn't say.
   */
  lane?: string;
}

/** What the partner needs of Settings › 导入 / Import (core/src/imports/sources.ts). */
export interface ImportSourcesPort {
  /** The person mentioned the app: 先不 is forgotten, so the offer may come once more. */
  mention(): void;
  /** One line's worth when a source is detected and nothing was brought in; else undefined. */
  offerLine(): { app: string; total?: number } | undefined;
}

export interface CoreApi {
  /** D1265: mail to other agents that waits, set by the partner. False: it isn't waiting any more. */
  letters?: { takeBack(opId: string): boolean };
  setLetters?(p: { takeBack(opId: string): boolean }, persona?: string): void;
  /** D1265: this letter is about to be handed to Mem (the Log's event says so): written down outside the Log first. */
  letterGoing?: (opId: string, seq: number) => void;
  /** D1265: letters under way at this event or before it may have gone since: this home was moved or put back from a copy. */
  lettersBefore?: () => number | undefined;
  /** D1303: up to this event the Log came back from an older copy: what was said of its tasks since is lost. 0: nothing was. */
  lostUpTo?: () => number;
  /** D1057: every client hears the home is stopping on purpose (a restart or an update). */
  goingAway?(): void;
  log: LogStore;
  tasks: TaskRegistry;
  mcp: McpHub;
  persona: {
    id: string;
    name: string;
    identity: string /* L1 text from Nowledge Mem or default */;
    /** The persona's Mem AI Identity (D141); absent until bound, or with Mem off or missing. */
    mem?: MemIdentity;
  };
  dataDir: string; // ~/.ducter
  /** D627: true while this home is frozen for a move (the partner holds its Bridge turns). */
  frozen?(): boolean;
  /** D1232: this container is about to be replaced: no turn starts until it is over (undefined: it isn't). */
  resting?(): Promise<void> | undefined;
  /** Paired worker machines (system.md "Workers"); absent in tests and stubs. */
  workers?: WorkerLinks;
  /**
   * D939 (A): the pushes a task opened for an Auto (its round or its item) may make by itself:
   * the applied file's `ducter: push`, never a newer file still waiting for the owner's Go.
   * Undefined for every other task, or when the Auto names none. Absent in tests and stubs.
   */
  pushAllowFor?(taskId: string, forAuto?: string): string[] | undefined;
  /** D1135: the person's goal a task about to open is part of, from facts its door knows (goal.ts). Absent in tests and stubs. */
  /** D1266: what started a task about to open, from what its door knows (core/src/cause.ts). */
  causeFor?(input: { own?: string; origin?: "you"; goalFrom?: import("./goal.ts").GoalFrom }): import("./cause.ts").TaskCause | undefined;
  /** D1292: this question asks the person now: not put off, not set aside with its task (core/src/decisions.ts). Absent in stubs. */
  asksNow?(decisionId: string): boolean;
  goalFor?(taskId: string, input: { own?: string; origin?: "you"; from?: string; adopt?: unknown; untrusted?: unknown; goalFrom?: import("./goal.ts").GoalFrom }): string | undefined;
  /** D1135: the partner's turn began, woken by these events; its goal, for its own question. */
  goalTurn?(persona: string, seqs: number[]): void;
  goalOfTurn?(seqs: number[]): string | undefined;
  /** D1119: a round of an Auto with a goal whose every open question holds one item only (D1117): it may
   *  report done with them open. Absent in tests and stubs (then: an open question always refuses done). */
  askedAside?(taskId: string): boolean;
  /** D1120: a task asks to mark PRs ready: done on the person's standing words for its Auto (`said`, back to the task; `left`, the questions still theirs), or undefined: all are their cards. */
  /** D1222: what this task settled without a question since the last report the person saw, in one line they can answer. */
  owedWords?(taskId: string): string | undefined;
  /** Work with a list: that task says which thing it is on now, by its name. False: nothing open there is called that. */
  onThing?(taskId: string, name: string): boolean;
  /** It has a list, or helps with work that does. */
  hasList?(taskId: string): boolean;
  readyOnWords?(taskId: string, body: import("./index.ts").Bodies["report"]): Promise<{ said: string; left: import("./index.ts").Bodies["report"]["questions"] } | undefined>;
  /** D1222: the partner's own question, read before it is asked (core's ask-door.ts): what it hears instead, or what is new since it was last asked; undefined: ask. */
  beforeAsking?(a: { question: string; goLabel: string; reversible?: boolean; goal?: string; persona: string; turn: readonly number[] }): Promise<{ said: string } | { question: string; askRead?: string; /** D1254: it was read, and nothing in it goes out: its default may go by itself. */ silent?: true } | undefined>;
  /**
   * D763 phase 2 (Option A): the partner's tools may name a task agent that is an installed &
   * consented custom ACP agent, not only a built-in harness. Absent in tests and stubs (then:
   * built-ins only). The shared check lives in protocol/src/harnesses.ts (taskAgentError).
   */
  taskAgentCheck?: import("./harnesses.ts").TaskAgentCheck;
  /** The partner's settings (D71); absent in tests and stubs (then: follow the user, remember). */
  settings?: SettingsApi;
  /** What the partner thinks with when the user hasn't chosen and the default (Claude Code)
   *  isn't signed in here: the first signed-in agent of PARTNER_FALLBACK, so a Codex-only (D143)
   *  or DeepSeek-only (D177) server just works. */
  partnerFallback?(): { harness: HarnessId; model?: string } | undefined;
  /** D1247: undefined when partnerFallback can be believed (they chose, or this computer's agents were read:
   *  devices.ts), else resolves when it can. Asked again while it is waited for: a choice ends the wait. */
  agentsKnown?(): Promise<void> | undefined;
  /** D435: the partner's own agent held after a turn failed on it (core/src/brain-hold.ts); absent in tests and stubs (then: as before). */
  brainHold?: BrainHoldPort;
  /** D449: a free key's day (core/src/free-budget.ts): a partner turn's requests on its agent are counted. Absent in tests and stubs. */
  freeBudget?: { spend(harness: string, requests: number): void; frugal?(harness: string): boolean; low?(): boolean; view?(): import("./free-budget.ts").FreeBudget | undefined; mark?(provider: string, free: boolean): void; onChange?(fn: () => void): () => void };
  /** D437: another AI's one look before a result goes out (core/src/fresh-look.ts); absent in tests and stubs. */
  freshLook?: { take(taskId: string, body: import("./index.ts").Bodies["report"], also?: { words: string; found: string }): boolean; readonly heldWords: string; readonly heldWithDocWords?: string; waiting?(taskId: string): boolean };
  /** D439: a document a done report shows, checked page by page (core/src/doc-check.ts); absent in tests and stubs. */
  docCheck?(taskId: string, body: import("./index.ts").Bodies["report"]): Promise<{ again?: string; againFound?: string; doc?: import("./doc-bar.ts").DocCheck; media?: import("./media.ts").MediaRef[] } | undefined>;
  /** D946: an Auto's run's stop, named (core/src/auto-stop.ts); undefined when the task isn't an Auto's run or nothing names it. */
  autoStop?(taskId: string, body: import("./index.ts").Bodies["report"]): Promise<import("./auto-stop.ts").AutoStop | undefined>;
  /** D946: a run of a file-bound Auto: its rule files and the commit they are read at (the brief's section). */
  autoRunOf?(taskId: string, forAuto?: string): { title: string; repo: string; files: string[]; commit: string } | undefined;
  /** D946 phase 2: a rule the owner said in an Auto's run's thread, opened as a pull request; the words back to the task. */
  autoRuleChange?(taskId: string, change: NonNullable<import("./index.ts").Bodies["report"]["ruleChange"]>): Promise<string>;
  /** D444: the memories Ducter took back at this user message's words (别记这个), for the partner's line under them. D669 (#4): failed marks one Mem refused, so it is still kept. */
  takenBackFrom?(seq: number): { seq: number; title: string; failed?: true }[];
  /** D669 (#4): resolves when the take-back's undo calls for these words have answered (at once for any other message), so the partner's fact is never a guess. */
  takenBackSettled?(seq: number): Promise<void>;
  /** Who does a new task (D89, core/src/loadout.ts); absent in tests and stubs (then: the runner's default). */
  bodies?: BodyChooser;
  /** D395: where a repository task works, resolved by code (core/src/repo-where.ts); absent in tests and stubs. */
  places?: PlacesPort;
  /**
   * D633's one end, for the partner (#371): the person asked to put a task down. Finished work is
   * done (its open PRs let go); unfinished work, a failed task's too, is put down. Its agent is never
   * woken. Absent in tests and stubs.
   */
  endTask?(taskId: string, reason?: string): Promise<"done" | "dropped" | "ended">;
  /** D593: whether an Auto drives this task in rounds: its wake already says what the person asks now. */
  inRounds?(taskId: string): boolean;
  /**
   * D1220: the record of what the person has said about a task that still holds, for any task: its text whole,
   * with the pictures they gave to go by (`files`: on the home; a worker's session brings them there and
   * names its own paths), and what changed since `since` (the `mark` it came with). The runner alone
   * decides which of the two a session gets (runner/src/told.ts). Absent in tests and stubs.
   */
  record?(taskId: string, o?: { without?: number[]; since?: unknown; /** The message this goes with: `news` leaves out a line it says whole. */ saying?: string }): { text: string; pictures: string; files: SendFile[]; news: string; mark: unknown; /** The page of what was agreed it holds or brings up to date, by its version (core/src/agreed.ts): written down once the session has read it. */ page?: string };
  /** The version of the agreed page a task's session was last seen to have read (core/src/agreed.ts). */
  pageRead?(taskId: string): string | undefined;
  /** D1194: a task's own words as it says them, a whole piece at a time, for a message of the person's that went straight to it (core/src/straight.ts). */
  taskSaid?(taskId: string, text: string, end?: "theirs" | "own"): void;
  /** D1194: a message of theirs was meant for other work (or, with no task, for Ducter). */
  straightMove?(msgSeq: number, taskId?: string): Promise<void>;
  /** D1194: what the person was last shown about this task in the conversation, which its agent never saw. */
  /** D1194: this message is being read whose it is right now; it reaches the partner by itself if it is Ducter's. */
  straightHeld?(msgSeq: number): boolean;
  /**
   * D1236: why the partner has this message, worked out now: its task couldn't answer in time, or the person
   * has that task stopped; without a task, it is all the partner's (the task never heard it, or they moved it here).
   * `answered`: the partner has replied to this very message. `said`: what they have seen from the task.
   */
  straightHelps?(msgSeq: number): { taskId?: string; title?: string; stopped?: true; said?: string; answered?: true; unheard?: true; moved?: true } | undefined;
  /** The partner is about to answer such a message: false when it is answered already, or somebody else's now. */
  straightStill?(msgSeq: number): boolean;
  /** Its turn on such a message ended: it had its say (over), or broke off and comes again. */
  straightHelped?(msgSeq: number, over: boolean): void;
  taskShown?(taskId: string): string | undefined;
  /** D522: one short, tool-less question on the cheapest model of the agent the partner thinks with, for a new task's branch words (runner/src/branch-name.ts); absent in tests and stubs (then: the fallback name). */
  branchAsk?(prompt: string): Promise<string>;
  /** D654 (private research, 2026-11-27 §3.2): a place's project identity, read once in core: the
   *  repository's normalized origin (else its computer and path), and the short name to show.
   *  Absent in tests and stubs: the card falls back to its place's folder name. */
  projectKeyFor?(place: Place): Promise<{ key: string; name: string; remote?: string }>;
  /** D654 (private research, 2026-11-27 §3.2): the partner's one way to change projects in words: rename,
   *  merge (an alias, undoable), hide, pin, or set the order. */
  projectChange?(change: import("./index.ts").ProjectChange): { ok: true; changed: import("./index.ts").ProjectChange } | { ok: false; error: string };
  /** D654: the project rows as they stand (for the partner's answer and the project_change tool). */
  projectList?(): import("./index.ts").ProjectLens[];
  /** D662 (private research, 2026-11-27 §3.5): the person's saved views on the home (views.json). */
  views?(): import("./views.ts").BoardView[];
  /** Save one (or remove one of the person's own): the views after the change. */
  viewSave?(view: import("./views.ts").BoardView, remove?: boolean): { ok: true; views: import("./views.ts").BoardView[] } | { ok: false; error: string };
  /** One action on a selection, each task through its own path, logged once as a batch. */
  bulk?(req: { op: import("./views.ts").BulkOp; taskIds: string[]; device?: string; harness?: string; model?: string }): Promise<{ batchId: string; op: import("./views.ts").BulkOp; total: number; done: number; skipped: number; pending: number; keeps: number; undoUntil: string; message?: string }>;
  /** Undo one batch within its ten seconds. */
  bulkUndo?(batchId: string): Promise<{ ok: boolean; undone: number; message?: string }>;

  /** D476: the home itself as the partner's [devices] line names it: its name, its other names, its agents as last probed. */
  homeDevice?(): { name: string; aliases?: string[]; harnesses?: { id: string; installed?: boolean; loggedIn: boolean; version?: string; /** D733: plan or usage (an API key), so the cache TTL can follow the sign-in. */ billing?: "plan" | "usage"; /** D549 */ trouble?: { kind: string } }[]; /** D538 */ resources?: import("./index.ts").DeviceResources } | undefined;
  /**
   * D538: where work goes, as the person said it and as it stands: their computer rules (多放 / 少放 a
   * computer for heavy, web or all work), what Mem holds about computers not kept as a rule here yet
   * (offered once), and the heavy tasks running per computer ("local" the home).
   */
  placement?(): { rules: { device: string; text: string; avoid?: boolean; heavy?: boolean; web?: boolean }[]; hints?: { text: string }[]; heavy?: Record<string, number> };
  /**
   * D560 (was D480): facts about the person's own agents' mail, for the partner: an agent whose replies
   * wait for its next session (next) or its plugin's update (old). Only what isn't whole.
   */
  agentMail?(): { harness: string; back: "next" | "old"; version?: string; update?: true }[];
  /** D477: the code Ducter knows is on each computer (device "local" for the home): the person's projects and the places tasks worked in, with origins when known. */
  codeOn?(): { device: string; name: string; remote?: string }[];
  /** D486: the person's partners (with what each looks after) and which one this is; for the [partners] line. */
  partnersNow?(): { me: string; list: import("./partners.ts").PartnerInfo[] };
  /** D478: each agent's usage limit per computer (device "local" for the home): used up (until when, the tasks resting on it) or room left, from the runner's hits, the limit waits and the home's account reads. */
  agentLimits?(): { device: string; harness: string; state: "used_up" | "room"; until?: string; waiting?: string[] }[];
  /** D483: what each task declared it owns outside and Ducter watches for it (PRs as owner/repo#123). */
  /** D483; D496: `said` is where each PR stands at the last look, as short facts. */
  owned?(): { taskId: string; refs: string[]; said?: Record<string, string> }[];
  /** D379: memories the partner's recall returned, read by code for who-does-which-work the person said. */
  said?: {
    fromMemory(hits: { id?: string; title: string; content: string; date?: string }[]): void;
    /** D401: the rules Ducter kept by itself from this user message (seq). */
    keptFrom?(seq: number): RuleView[];
  };
  /** D815: 说一声就改: what can be set by talk (true world state) and one change, through Settings' own write. */
  settingTalk?: {
    list(): unknown;
    change(a: { id: string; value?: string; persona?: string; replyTo?: number }): Record<string, unknown>;
    /** 撤销 / Undo on a fresh line: true when the setting went back. */
    undo(seq: number): boolean;
    /** D1073 (#782): rules the person said to drop this turn. */
    removeRules(a: { ids: string[]; persona?: string; replyTo?: number }): Record<string, unknown>;
  };
  /**
   * D856: a Slack channel bound to an Auto's inbox. A reply to a message it delivered goes into
   * the thread (never through Mem); for an Auto on another runtime the partner's Bridge client sends the
   * mail, and that Auto's answer is posted into the thread.
   */
  channelBind?: {
    owns(messageId: string): boolean;
    reply(messageId: string, text: string): Promise<boolean>;
    answers(inReplyTo: string): boolean;
    relay(inReplyTo: string, text: string): Promise<boolean>;
    setMail(fn: ((inbox: string, text: string, messageId: string) => Promise<{ ok: true; messageId: string } | { ok: false; unknown?: boolean }>) | undefined): void;
  };
  /** D883: the tasks working on a bound channel's item (core/src/channel-door.ts); their outcome goes into the thread by code. */
  channelDoor?: { taskOf(taskId: string | undefined): { messageId: string; helper: string } | undefined; /** D939 (D): the partner took an ended item's task up again (D934). */ reopened?(taskId: string): void; /** D939 (2026-12-09): the partner asked the owner about this run: said in its thread too. */ partnerAsked?(taskId: string, decisionId: string, question: string): Promise<boolean> };
  /** D413: what the person said may go without asking. D495: recorded by the partner's without_asking tool. */
  standing?: {
    list(): import("./standing.ts").StandingView[];
    hear(
      key: string,
      s:
        | { kind: "grant"; action: import("./standing.ts").StandingAction; orgs?: string[]; quote: string; taskId?: string; taskTitle?: string; conn?: import("./standing.ts").ConnGo }
        | { kind: "revoke"; action: import("./standing.ts").StandingAction; quote: string; taskId?: string; conn?: { connectionId: string; action: string; account?: string } },
      at: string,
      seq?: number,
    ): { kept?: import("./standing.ts").StandingView; revoked?: import("./standing.ts").StandingView[] } | undefined;
    /** D499: the permission covering this step of this task, if any. */
    covers?(action: import("./standing.ts").StandingAction, at: { taskId: string; owner?: string; repo?: string }): import("./standing.ts").StandingView | undefined;
    /** D596: true the first time this key is asked on this home (kept in standing.json), then false. */
    once?(key: string): boolean;
    /** D774 (#353): the go kept for this connection write, if any. */
    coversWrite?(connectionId: string, action: string, account?: string): import("./standing.ts").StandingView | undefined;
    /** D1120: one Auto's reviewed PRs in named repositories may leave draft without asking; its kept words; taken back by id. */
    keepReady?(a: { keepId: string; keepTitle: string; repos: string[]; quote: string; at: string; seq?: number }): import("./standing.ts").StandingView | undefined;
    readyGoes?(keepId: string): import("./standing.ts").StandingView[];
    revoke?(id: string): boolean;
  };
  /** D1227: puts up the card that keeps `pr_finish`, for owners or repositories said by their whole names; undefined: one wasn't. */
  finishCard?(a: { orgs: string[]; said: string; persona?: string; seq?: number }): { orgs: string[]; already?: true } | undefined;
  /**
   * D499: a task's open ask answered Go for the person under a kept permission (code checks the ask
   * is a task's plain question, not the floor, and that a kept permission covers the step there).
   */
  /** D965: the stand-in (代你答): take back an answer it gave; whether its guard stopped it; settle what is in flight (tests). */
  standIn?: { undo(decisionId: string): { ok: true; again: string } | { ok: false; error: string }; narrowed(): boolean; kinds(): import("./stand-in.ts").StandInKindView[]; prepared(): import("./stand-in.ts").StandInPrepared[]; move(kind: string, dir: "up" | "down"): { ok: true } | { ok: false; error: string }; idle(): Promise<void>; stop(): void };
  answerFor?(decisionId: string, action: import("./standing.ts").StandingAction): { ok: true; standing: import("./standing.ts").StandingView; question: string } | { ok: false; error: string };
  /**
   * D601: 以后这类直接做 / Always do this on a card that offers it: keeps the standing permission
   * where the card acted (by "tap") and says Go to it once.
   */
  always?: { tap(decisionId: string): { ok: true; standing: import("./standing.ts").StandingView } | { ok: false; error: string } };
  /**
   * D774 (#353), D1301 (#1054): Without asking for connection writes, one answer for the partner
   * and for a task. check: the kept go that lets this write run now (only on the person's own
   * words with nothing outside read, never the floor, not after a failure, not past a burst), or the
   * card's Always do this. attempt: check, then the write under that go, one at a time. ran: after a
   * covered write (two errors in a row stop the go). firstUse: the go's one-time line.
   */
  writeGoes?: {
    check(q: WriteAsked): Promise<WriteChecked>;
    attempt(q: WriteAsked, what: string): Promise<WriteChecked & { ran?: ConnectionOutcome & { lost?: boolean; says?: boolean; unsure?: true }; stopped?: "errors" }>;
    ran(go: import("./standing.ts").StandingView, ok: boolean): { stopped?: "errors" };
    firstUse(id: string): boolean;
  };
  /** D528: the person's time zone (IANA), so a task writes the times they read in it. */
  zone?(): string;
  /**
   * D655 (private research, 2026-11-28): Settings › 导入 / Import: the one source's state and the offer the
   * partner may say once when the person mentions the app. Absent in tests and stubs.
   */
  importSources?: () => ImportSourcesPort;
  /**
   * D539: keys copied to a computer for Ducter's tasks there: which variables a task holds (its
   * session gets them at start, read on the computer it runs on), and the home's own shelf, which
   * puts them in a session on the home.
   */
  keyCopy?: { refsFor(taskId: string): string[]; withKeys(spec: SessionSpec): SessionSpec };
  /** D499: the kept permissions covering a task's own steps (for its brief and the partner's report line). */
  goesFor?(taskId: string): import("./standing.ts").StandingView[];
  /** D499: the task an open ask is from, its title and its repo's owner (for keeping a go for one task). */
  askOf?(decisionId: string): { taskId: string; title: string; owner?: string; open: boolean } | undefined;
  /** The user's connections (D96, core/src/connections.ts); absent in tests and stubs. */
  connections?: ConnectionsApi;
  /**
   * D835 (research/271 §4.4): the user's contacts, read-only (core/src/contacts.ts): the partner
   * looks someone up through it, and own-words traces a `named` recipient's name through it.
   * Absent in tests and stubs (then: no look-up, and a name traces only through threads).
   */
  contacts?: {
    list(): import("./sources.ts").Contact[];
    find(nameOrAddress: string): import("./sources.ts").Contact[];
    sources(): import("./sources.ts").ContactsSourceView[];
    refresh(): Promise<void>;
    refreshIfStale(): Promise<void>;
  };
  /**
   * D835 (research/271 §4.4): the user's notes, read-only (core/src/notes.ts): a Markdown folder
   * they picked and Apple Notes through the Mac app. The partner searches and reads (capped); the
   * watch reads changed notes into the ledger as facts. A note is evidence, never authority.
   * Absent in tests and stubs.
   */
  notes?: {
    roots(): string[];
    setRoots(list: string[]): void;
    search(query: string, limit?: number): Promise<import("./sources.ts").NoteCard[]>;
    read(id: string, maxChars?: number): Promise<import("./sources.ts").NoteDoc | undefined>;
    sources(): import("./sources.ts").NotesSourceView[];
    count(): number;
  };
  /**
   * D847 (D835 slice 3): the folders the user allowed, read-only (core/src/folders.ts): the partner
   * finds a file by its name or the words in it; attaching one to a send stays a Go card. Absent in
   * tests and stubs.
   */
  folders?: {
    roots(): string[];
    setRoots(list: string[]): void;
    sources(): import("./sources.ts").FoldersSourceView[];
    find(query: string, limit?: number): Promise<import("./sources.ts").FileCard[]>;
    read(id: string, maxChars?: number): Promise<{ card: import("./sources.ts").FileCard; text: string; truncated?: boolean } | undefined>;
    allow(id: string): string | undefined;
  };
  /** D847: what Settings › Accounts' three source tiles show (library.ts); absent in tests and stubs. */
  library?(): import("./library.ts").LibraryView;
  /**
   * D832 (research/271 §4.1): your own words are the Go. check: whether the partner's claim
   * holds from facts (a send, never the floor; the person's own turn; their quote; every recipient
   * traced by its basis; no added meaning, no doubt). Absent in tests and stubs: then every write
   * takes the card, as before.
   */
  ownWords?: { check(q: { connection: string; action: string; account?: string; input: unknown; claim: OwnWordsClaim }, turn: { triggers: import("./index.ts").LogEvent[]; readOutside?: boolean } | null | undefined): Promise<OwnWordsCheck> };
  /** What the partner is doing while the user waits (D104); absent in tests and stubs. */
  activity?: { set(a: PartnerActivity | null): void };
  /** Frozen digests of the channel (design/memory.md), in the Log's own database; absent in stubs. */
  spine?: SpineStore;
  /** D151: Ducter's own browser (a server's 上网); absent in tests and stubs. */
  browser?: DucterBrowserPort;
  /** D168: memory for tasks, from the partner's own Mem client; absent in tests, stubs and with no partner. */
  taskMemory?: TaskMemoryPort;
  /** D448: Bridge for a task on an agent with no Bridge of its own (agent_message), carried by the
   *  partner's own client: on while Bridge is on and the task is one it relays for. Absent: no partner, tests. */
  taskBridge?: { on(taskId: string): boolean };
  /** D193: phone calls through the calling connection (core/src/phone.ts); absent in tests and stubs. */
  phone?: PhonePort;
  /** D168: the user's Nowledge Mem plugin for this agent is on that device in any form but absent (by id or name; undefined = the home), as Mem's own check last said (research/48 M1). */
  memPluginIn?(device: string | undefined, harness: string): boolean;
  /**
   * D393: Mem carried to tasks from the home's one connection (core/src/mem-relay.ts): the relay
   * env a task elsewhere gets (NMEM_API_URL to the home, a per-task key that dies with the task),
   * and the home's copy of Mem's plugin for an agent, by URL, for a session that lacks its own.
   * Absent: no Mem connected on the home, memory off, or a test without it.
   */
  memCarry?: MemCarry;
  /**
   * #386: the words a task is sent once the computer it runs on is known (device undefined: the
   * home), each skill reference's SKILL.md made readable there: that computer's own path, or the
   * home's text carried in the words (scripts never). Nothing is written on that computer. Absent:
   * the words go as written (tests and stubs).
   */
  skillCarry?(text: string, device?: { id: string; name: string }): string;
  /** D1164: a task that kept stopping without a report (core/src/stalls.ts): whether it is paused, and what starts its count over: the person's word, or a turn that ended as it should. */
  stalls?: { paused(taskId: string): boolean; asked(taskId: string): void };
  /** D1214: the person stopped, paused or ended it, or a part of it, and has said nothing to it since. */
  stoppedByThem?(taskId: string): boolean;
  /** D1229: whether what the person said at this point of the Log came after their Stop of it, or after it was paused (nothing holds it: true). */
  saidSinceStop?(taskId: string, seq: number): boolean;
  /** D1229: the one Continue (core's go-on.ts), whoever's button it was. */
  goOn?(taskId: string, o?: { words?: string; stop?: number }): Promise<{ ok: true; did: "back" | "told" | "nothing"; delivered?: Delivery } | { ok: false; message: string }>;
  /** D1229: the person's word in the turn each partner is in, by persona: where it is in the Log. With a task: only what may be about it. */
  turnWords?: Map<string, (taskId?: string) => number | undefined>;
  /** D1229: the task has a wait of its own armed (waiters.ts wakesTask). */
  waitsItself?: (taskId: string) => boolean;
  /** D1253: its own checks that have seen the same answer for at least this long, with what they last saw. */
  waitsStuck?: (taskId: string, ms: number) => { id: string; reason: string; saw: string; hours: number }[];
  /** D1230: the reason on a task held until its computer's browser can start again (core browser/mend.ts). */
  browserHeld?: (taskId: string) => string | undefined;
  /** D566: keeps a file Ducter made (by its media id) in the person's Nowledge Mem (core/src/mem-files.ts); absent in stubs. */
  memFiles?: {
    save(mediaId: string, by?: "tap" | "partner" | "auto", pick?: "personal" | "shared"): Promise<({ ok: true; saved: import("./index.ts").MemFileSaved }) | { ok: false; why: import("./index.ts").MemFileWhy; message?: string; shared?: import("./index.ts").MemFileShared }>;
    /** D803: where future files go, changed in Settings (D575's answer again); no pick: read Mem's Spaces again. */
    choose?(pick?: "personal" | "shared"): Promise<{ ok: boolean; place?: import("./index.ts").MemFilesPlace }>;
  };
  /** D205: the persona's own Bridge connection, made from Settings › 伙伴 (core/src/bridge-link.ts); absent in tests and stubs. */
  bridgeLink?: BridgeLinkApi;
  /** D494: 帮手 / Helpers, the person's named addresses in Bridge that this home owns (core/src/helpers.ts). */
  helpers?: HelpersApi;
  /** D927: where an inbox Auto's items run, from its file's computer and agent
   *  (core/src/auto-where.ts); undefined: its file names neither. `said`: what couldn't hold, said once on the item. */
  autoWhere?: (helperId: string) => Promise<{ device?: string; deviceName?: string; harness?: string; said?: string } | undefined>;
  /** D609: a hand-off as one record with an owner (core/src/handoffs.ts); absent in tests and stubs. */
  handoffs?: import("./handoff.ts").HandoffsApi;
  /** D511: 照看 / Looking after, every Keep on the home (core/src/keeps.ts); absent in tests and stubs. */
  keeps?: import("./keeps.ts").KeepsApi;
  /** D806, D931: the review Keep that covers a review request on ref (owner/repo#n), paused by Ducter or on. */
  reviewCover?(ref: string): { keepId: string; title: string; paused?: true } | undefined;
  /**
   * D514: what holds a task's working copy beyond its own state (a wait of its own, a Keep on or
   * paused, an open PR it owns, the person's star or keep); undefined: nothing does. Absent in
   * tests and stubs (then only the task's state, the copy's git and the windows decide).
   */
  tidyHold?(taskId: string): import("./tidy.ts").TidyHold | undefined;
  /** D1303: another task of the same piece of work isn't over, or waits its turn. */
  tidyGroup?(taskId: string): boolean;
  /** D1161: the person has this task's session in their own terminal (or it is on its way there or back): nothing here opens it. */
  lent?(taskId: string): boolean;
  /** D1107: what a computer has and has free, as it last said ("local": the home); undefined when it is away or never said. */
  deviceLook?(device: string): import("./index.ts").DeviceResources | undefined;
  /** The language the partner talks with the person in now. */
  talkLang?(): string;
  /** D206: pictures and files on the home (core/src/media.ts); absent in tests and stubs. */
  media?: MediaApi;
  /** D288: account limits a running session said, kept with the agent's last read (core/src/account-usage.ts); absent in tests and stubs. */
  limits?: { seen(harness: string, limits: NonNullable<HarnessEvent["limits"]>, device?: string): void };
  /**
   * D312: with more than one partner, what is this partner's own: an event (its conversation, its
   * tasks, its waits, its routines) and a task. Absent: everything (one partner, tests, stubs).
   */
  mine?: { event(e: LogEvent): boolean; task(c: TaskCard): boolean };
  /** D312: the partner a task is for, by its persona id: its name (the task's brief) and Mem identity (NMEM_AGENT_ID). */
  personaFor?(id: string | undefined): { name: string; mem?: MemIdentity };
  /** D368: Nowledge Mem's Working Memory, read-only (core/src/working-memory.ts); absent in tests and stubs, or with memory off. */
  workingMemory?: WorkingMemoryPort;
  /**
   * D458: the partner hands core its own read of Mem (memory_search's path: the same switch and
   * identity) for the morning's offers; read-only. Never set: offers never read Mem.
   */
  setMemLook?(m: MemLookPort | undefined): void;
  /**
   * D869 phase 2: the partner hands core its Mem client's add (the same switch, identity and outbox
   * as remember) for 从 ChatGPT 带进来's Go. Never set: the Go says memory isn't set up.
   */
  setMoveInMem?(m: import("./move-in.ts").MoveInMemoryAdd | undefined): void;
  /** D869 phase 2, tests: every export read and Go in flight has finished. */
  moveInIdle?(): Promise<void>;
  /** D380: a quick web look for one live fact (core/src/web-look.ts); absent in tests and stubs (then a browsing task does it). */
  webLook?: WebLookPort;
  /**
   * D388: the pages the last `noticed` call's answers rest on (each find's web source), so a reply to
   * "how did you know?" carries them even when the model leaves them out. Cleared at each turn. A
   * holder object: the Core the partner gets is a copy of the api, so a field set later wouldn't reach it.
   */
  noticedSources?: { links?: { label: string; url: string }[]; whys?: { text: string; why: string }[] };
  /**
   * D381: 置顶 / Pinned, the default conversation's (core/src/pins.ts). The partner sees them in a
   * line each turn and claims a block's "pin" before writing its message; absent for a second
   * partner (preview) and in stubs.
   */
  pins?: {
    list(): import("./pins.ts").PinView[];
    claim(asks: readonly import("./rich.ts").RichPinAsk[]): Map<number, string>;
    put(seq: number, ui: readonly import("./rich.ts").RichUi[], asks: readonly import("./rich.ts").RichPinAsk[]): void;
  };
  /**
   * D405: 小应用 / Apps (core/src/apps.ts). The partner makes and changes them with its app tool and
   * sees them in a line each turn; absent for a second partner (preview) and in stubs.
   */
  apps?: {
    list(persona: string): import("./apps.ts").AppMeta[];
    get(id: string): import("./apps.ts").AppMeta | undefined;
    html(id: string): string | undefined;
    data(id: string): Record<string, unknown>;
    make(persona: string, a: { name: string; html: string; ask?: string; note?: string; task?: import("./apps.ts").AppTask; keep?: import("./apps.ts").AppTask; kind?: import("./apps.ts").AppMeta["kind"]; snapshot?: true; data?: Record<string, unknown>; summary?: string; icon?: import("./apps.ts").AppIcon }): { ok: true; app: import("./apps.ts").AppMeta; lifted?: string[] } | { ok: false; error: string };
    /** D612: the Keep whose rounds fill it. */
    giveKeep?(id: string, keep: import("./apps.ts").AppTask | undefined): boolean;
    /** D410: deleted on the person's word, kept a while to bring back (the card's 撤销 / Undo). */
    remove?(id: string): boolean;
    /** D410: the app's one line for its shelf tile. */
    summarize?(id: string, text: string): boolean;
    change(id: string, c: { html?: string; edits?: { find: string; replace: string }[]; name?: string; note?: string }): { ok: true; app: import("./apps.ts").AppMeta; lifted?: string[] } | { ok: false; error: string };
    put(id: string, key: string, value: unknown, by: "app" | "partner"): { ok: true } | { ok: false; error: string };
    answered(id: string, ref?: string): void;
    /** D407: the routine task that keeps the app current. */
    give?(id: string, task: import("./apps.ts").AppTask | undefined): boolean;
    /** D422: a new mark for an app the partner changes. */
    set?(id: string, c: { icon?: import("./apps.ts").AppIcon; reads?: import("./apps.ts").AppRead[] }): { ok: boolean };
    /** D990: the bar, checked as the person's device would open it: findings for the partner to fix. */
    check?(id: string, o?: { lang?: string }): Promise<string[]>;
  };
  /** D1044: after an app's reads were set, the card that asks the person's Go for them. */
  appReads?: { consider(appId: string): void; waiting(appId: string): boolean };
}

/** D380: what a quick web look came back with: typed and clipped by Ducter, never page text. */
export type WebLookResult = { state: "found" | "unsettled" } & Pick<import("./index.ts").WebLook, "answer" | "sources" | "confidence" | "why" | "harness" | "model" | "ms">;
export interface WebLookPort {
  /** A look can run now: the agent the partner thinks with can hold a session to its web tools alone. */
  can(): boolean;
  /** One look, settled within its time budget; never throws (a failure is unsettled). */
  look(q: { question: string; lang: string }): Promise<WebLookResult>;
}

/**
 * D368: the person's Working Memory in Nowledge Mem (their daily focus surface), as the partner may
 * see it: their own notes kept by another app, so data, never instructions; one line each, clipped.
 */
export interface WorkingMemoryView {
  /** The day Mem wrote it for (YYYY-MM-DD). */
  date: string;
  /** Changes when what is here changes: the partner is given it again then, and once per session. */
  key: string;
  focus: { name: string; about?: string }[];
  briefing?: string;
  /** What waits for the person's decision, in Mem's words (at most 3); awaitingMore counts the rest. */
  awaiting: string[];
  awaitingMore?: number;
  flags: string[];
}

/** D393: what the home carries to a task so Mem works there with nothing set up on that computer. */
export interface MemCarry {
  /** The env that points a task's nmem (and Mem's plugin) at the home's relay: NMEM_API_URL, NMEM_API_KEY (a task token, never Mem's key). undefined: nothing to carry. */
  envFor(taskId: string, base: string): Record<string, string> | undefined;
  /** URLs of Mem's plugin for this agent, as the home has it, for `--plugin-url` (Claude Code); [] when the home has none for it. */
  kitFor(taskId: string, harness: string, base: string): string[];
  /** Whether that computer has an nmem the plugin's hooks can run (a worker's Mem look; the home: true). */
  nmemIn(device: string | undefined): boolean;
  /** D938: that computer's own Mem is signed in and its check passes (its hello's mem state is
   *  "ready"): a task there uses it, not the relay. A sandbox or a computer without one still gets the relay. */
  ownMem?(device: string | undefined): boolean;
}

/** D458: one memory as the offers read it (the partner's MemoryHit). Someone else's words: data. */
export interface MemLookHit {
  id?: string;
  title: string;
  content: string;
  /** YYYY-MM-DD it was recorded. */
  date?: string;
  /** preference, decision, fact, … */
  kind?: string;
  /** Who saved it: "ducter", an AI tool ("codex"), the person's own. */
  source?: string;
}
/** D458: one past conversation with another AI tool that Mem keeps (the partner's ThreadHit). */
export interface MemLookThread {
  id?: string;
  title: string;
  source?: string;
  date?: string;
  lines: { who: "user" | "assistant"; text: string }[];
}
/** D458: Mem, read-only, for the offers; undefined when memory is off, not connected or slow. */
export interface MemLookPort {
  /** D461: `unitType` asks Mem for one kind of memory (`--unit-type`). */
  search(query: string, n: number, opts?: { unitType?: "decision" | "plan" | "preference" | "fact" }): Promise<MemLookHit[] | undefined>;
  /** D461: `scan`: read that many conversations (Mem ranks by match, not date) and return them all. */
  threads?(query: string, n: number, opts?: { scan?: number }): Promise<MemLookThread[] | undefined>;
}

export interface WorkingMemoryPort {
  /** What is known now (never older than a few days); a stale read is refreshed in the background. */
  get(): WorkingMemoryView | undefined;
  /** Read now (one read in flight at a time). */
  refresh(): Promise<WorkingMemoryView | undefined>;
  /** Fresh if a read is due, waiting at most ms for it; else what is known. */
  ready(ms: number): Promise<WorkingMemoryView | undefined>;
}

/** D206: the home's media store as the runner and the partner use it. */
export interface MediaApi {
  get(id: string): import("./media.ts").MediaRef | undefined;
  /** The file the bytes are in, on the home. */
  path(id: string): string | undefined;
  /** D259: the same bytes under the file's own name, for an agent to read (falls back to path). */
  named?(id: string): string | undefined;
  /** A file on the home (a task's report): copied in. files: besides pictures. Throws when it isn't one Ducter shows. */
  putFile(path: string, o?: { name?: string; from?: { taskId: string }; files?: boolean }): import("./media.ts").MediaRef;
  put(bytes: Uint8Array, o?: { name?: string; from?: { taskId: string }; files?: boolean; sent?: boolean }): import("./media.ts").MediaRef;
  /** D242: v with every media ref in it carrying a fresh, expiring key (what a client gets). */
  fresh?<T>(v: T): T;
  /** D242: fresh keys for the ids the home holds. */
  keysFor?(ids: unknown): Record<string, string>;
}

/**
 * D205: the Agent Context the persona's Bridge connection saved (`nmem bridge connections connect
 * --context <name>`), once the user connected it in Settings › 伙伴 and Mem confirmed it; undefined
 * when not connected. onChange fires on connect and disconnect, so the partner turns Bridge on or
 * off without a restart.
 */
export interface BridgeLinkApi {
  context(): string | undefined;
  onChange(fn: () => void): () => void;
  /**
   * D334: where the home reads the identity's mailbox: the connection's own context first, then one
   * local context per other Space the identity is reachable in. wide: Mem reads every Space with one
   * inbox (nowledge-co/mem#10402), so the first context alone reads them all. Undefined while not connected.
   */
  places?(): BridgeWhere | undefined;
  /**
   * D444: the pane was looked at and Mem's grouped contact list is older than 30 minutes (or never
   * read): true once, then false until it is set again. The partner's Bridge client reads it then.
   */
  takeMailboxWant?(): boolean;
  /** D444: the person's own agents Mem lists, by tool, and whether their mailboxes take messages. */
  setMailboxes?(list: { harness: string; open: boolean }[]): void;
  /** D480: the last list setMailboxes was given (undefined: never read). */
  mailboxesNow?(): { harness: string; open: boolean }[] | undefined;
  /**
   * mem#11928 (#284): the partner says a Local send or reply's outcome is unknown (true) and when
   * Mem has answered (false). While one is outstanding, core runs no `agents context select` for
   * the Spaces it reads: a reselected Context refuses the exact replay and hides the original
   * (D730). It waits, and says nothing new.
   */
  holdSelect?(on: boolean): void;
}

/** D494: the home's helpers, as the partner uses them (core/src/helpers.ts has the whole of it). */
export interface HelpersApi {
  list(): import("./helpers.ts").Helper[];
  get(id: string): import("./helpers.ts").Helper | undefined;
  byName(name: string): import("./helpers.ts").Helper | undefined;
  make(a: { name: string; about: string; brief: string; persona?: string }): { ok: true; helper: import("./helpers.ts").Helper } | { ok: false; error: "empty" | "taken" | "full" };
  set(id: string, a: { about?: string; brief?: string }): import("./helpers.ts").Helper | undefined;
  stop(id: string): Promise<import("./helpers.ts").Helper | undefined>;
  resume(id: string): import("./helpers.ts").Helper | undefined;
  /** On, with a confirmed address: whose mail the home reads now. */
  listening(): { id: string; name: string; context: string }[];
  /** D604: the Spaces its mailbox was just read in (Mem's identity inbox); kept only when they changed. */
  setSpaces?(id: string, spaces: { id: string; label: string }[]): void;
  onChange(fn: () => void): () => void;
}

/** D334: one Space the home reads the partner's mailbox in, through its own local Agent Context. */
export interface BridgePlace {
  context: string;
  spaceId?: string;
  spaceLabel?: string;
  /** Mem's kind for the Space ("personal" = Only me, "team", ...), when known. */
  kind?: string;
}
export interface BridgeWhere {
  places: BridgePlace[];
  wide: boolean;
}

/** One memory as a task sees it: its id (to look closer), title, a clipped content, when. */
export interface TaskMemoryNote {
  id?: string;
  title: string;
  content: string;
  date?: string;
  /** D304: another AI tool saved it (its name, "Claude Code"); absent: the person or the partner. */
  from?: string;
  /** D617: the Space Mem keeps it in (its exact id), as Mem answered. */
  space?: string;
  /** D617: Mem's unit type (preference, decision, fact, …), when it named one. */
  kind?: string;
  /** D617: one of the person's stated preferences (Mem's `preference` kind), else the brief's search found it. */
  via?: "preferences" | "search";
}

/**
 * D168 (design/memory.md "Mem and tasks"): memory inside Ducter's tasks comes from Ducter. The
 * partner owns the Mem client and the switch; the runner asks this for the few memories that
 * matter to a task's brief, once, before its first turn.
 */
export interface TaskMemoryPort {
  /** Memory is on (Settings › 记得什么 and the run): tasks get it, and the user's own Mem plugin is off inside them. */
  on(): boolean;
  /** The few memories that matter here; undefined: off, Mem down or slow, or nothing fits. Never throws. */
  recall(work: { taskId: string; persona: string; title: string; brief: string }): Promise<TaskMemoryNote[] | undefined>;
}

/**
 * Who does a new task and why. undefined: nothing to choose by (no device info), the runner keeps
 * its own default; { none }: no AI agent can take it, the open fails with that reason.
 */
export interface BodyChooser {
  // by "you": the user picked harness/model themselves (D128 New task): the pin's why says so.
  // D157: needs say what the task needs of its computer; the pick says which computer (device:
  // its name, "local" for the home), whether it waits there, and what it uses.
  // D202: effort, the user's pick, is checked against the chosen model's levels on its computer.
  choose(work: { title: string; brief?: string; place?: Place; harness?: import("./harnesses.ts").TaskAgentId; model?: string; effort?: string; by?: "you"; needs?: TaskNeeds; workKind?: WorkKind; /** D476 */ bound?: import("./index.ts").TaskBound; /** D770: whose task it is */ persona?: string; /** D770: a routine's or a Keep's run */ unattended?: true }): Promise<BodyChoice | { none: string; /** D777 (#365): the refusal's facts, for the person's line in their language. */ said?: import("./refusal.ts").NoAgent } | undefined>;
  /**
   * D538: whether that computer ("local" for the home, else a worker's id) has room for heavy work
   * now (its memory free and its heavy tasks under its share). A task waiting for room asks this.
   */
  room?(device: string): Promise<boolean>;
  /**
   * D1216: the task's computer while far more runs there than its cores can take, and the person's
   * others with room for heavy work now that may take this task's; undefined: it isn't, or not known.
   */
  load?(taskId: string, device: string): Promise<ComputerLoad | undefined>;
}

/** D1216: an overloaded computer, by its name, and the free ones (most free cores first). */
export interface ComputerLoad {
  name: string;
  load: number;
  cores: number;
  free: { name: string; load: number; cores: number }[];
}

/** D157: who does a new task, on which computer, and why. */
export interface BodyChoice {
  harness: string;
  model?: string;
  /** D820: the agent's extra account on that computer the ranking chose (its own room); absent: the person's own. */
  account?: number;
  why: BodyWhy;
  device?: string;
  deviceId?: string;
  home?: boolean;
  /** D538: room: heavy work, and that computer hasn't the memory free for it now (it waits for room). */
  waits?: "asleep" | "unreachable" | "room";
  uses?: "chrome" | "ducter";
  needsSignIn?: boolean;
  now?: { device: string; deviceId: string; name: string; harness: string; model?: string; uses?: "chrome" | "ducter"; needsSignIn?: boolean };
  /** D202: the effort asked for, when the chosen model offers it. */
  effort?: string;
  /** D202: the effort asked for was dropped (the model doesn't list it, or its list couldn't be read): why, in words. */
  effortDropped?: string;
  /** D372: the kind of work the pick was ranked for (the partner's word, else read from its needs and place). */
  workKind?: WorkKind;
}

/** Who is calling into a connection: the partner, or one task (which must have been granted it). */
// "watch" (D165): Ducter's own looks on a schedule, model-free. Reads only (a write is refused
// like a task's), logged on the "watch" stream so the conversation and the partner never see them.
export type ConnectionCaller = { role: "partner" } | { role: "task"; taskId: string } | { role: "watch" };

export interface ConnectionInfo {
  id: string;
  name: string;
  /** public (D830): an installed source plugin, a public place read with no account; every task may read it. */
  source: "oomol" | "self" | "mcp" | "oo" | "public";
  /** public: the one host it reads. */
  host?: string;
  /** Source oo: the services in it, and each one's accounts (pass a name as `account`; the default is used without one). */
  services?: { service: string; accounts: { name: string; label: string; default: boolean }[] }[];
  /** For a task: whether it may read this one. */
  granted?: boolean;
}

export type ConnectionOutcome =
  | { ok: true; op: "read" | "write"; result: unknown; /** D1301: a look, as the next write weighs it; never the model's. */ look?: WriteLook }
  | { ok: false; error: string; op?: "read" | "write" };

/** The broker as the partner and tasks see it (design/connectors.md §4). */
export interface ConnectionsApi {
  list(who: ConnectionCaller): ConnectionInfo[];
  /** Find actions (OpenConnector) or tools (other MCP servers), each marked read or write. */
  search(who: ConnectionCaller, query: string, opts?: { connection?: string; service?: string }): Promise<ConnectionOutcome>;
  /** One action's guide: its input, and whether it reads or writes. */
  guide(who: ConnectionCaller, connection: string, action: string): Promise<ConnectionOutcome>;
  /** read or write, from the server's own metadata; unknown counts as write. */
  classify(connection: string, action: string): Promise<"read" | "write">;
  /**
   * Before a write is staged: what the action's own published input schema says is wrong with
   * this input (a missing required field, a wrong plain type), with the action's guide, as one
   * text for the model. Undefined when it fits or when nothing can tell.
   */
  inputProblem?(connection: string, action: string, input: unknown): Promise<string | undefined>;
  /** Runs a read. A write is refused here: it needs stage() and the user's Go. */
  read(who: ConnectionCaller, connection: string, action: string, input: unknown, account?: string): Promise<ConnectionOutcome>;
  /** Records a write that waits for Go on decisionId (the partner made the card). */
  stage(connection: string, action: string, input: unknown, decisionId: string, account?: string, o?: { wake?: "always" | "fail" | "none" | "quietDone"; /** D1134: the task that asked: the outcome goes to it. */ taskId?: string; /** D1301: the run it belongs to, when nothing outside was read before it. */ run?: number; /** D1301: its Go lets the run go on. */ more?: boolean }): { ok: true; callId: string; write: { connection: string; action: string }; /** D1134: the files that go with it, for the card. */ media?: import("./media.ts").MediaRef[] } | { ok: false; error: string };
  /** Runs the write staged on decisionId, once, only if the user said Go. */
  runApproved(decisionId: string): Promise<ConnectionOutcome>;
  /**
   * D701 (#292): the full result of a staged write that just ran, as the model would have seen it
   * from a direct call, for the woken turn of the partner that staged it. In memory, keyed by
   * decisionId; returned once, then cleared (and gone after a short TTL or a restart). Never the
   * Log's: the Log keeps its `summary` only. Empty when the partner is not the one that staged it.
   */
  stagedResult(decisionId: string, who: { persona: string }): string | undefined;
  /** Lets a task read one connection (the partner decides; recorded). */
  grant(taskId: string, connection: string): { ok: true } | { ok: false; error: string };
  /**
   * D774 (#353): what the service declares about one write, and Ducter's own classification of
   * it (code, never the model): whether it stays in the person's own data, is marked destructive,
   * or is the floor. Undefined: no such connection.
   */
  facts?(connection: string, action: string, /** D1301: asked of the service now, not from what it said before. */ fresh?: boolean): Promise<WriteFacts | undefined>;
  /**
   * D1301: the account a write goes to now, looked up fresh: `who` changes when another account
   * stands behind the same name, `pin` is how the write names it. Undefined: it can't be told.
   */
  accountNow?(connection: string, action: string, account?: string): Promise<{ who: string; pin?: string } | undefined>;
  /** D1301: what a look said the thing with this id is called. In memory only. */
  nameOf?(connection: string, id: string): string | undefined;
  /**
   * D774 (#353): a write a standing go covers, run now with no card, once (never retried):
   * recorded as a connection_call with the go's id and words, in Done for you. `lost`: the service
   * didn't answer, so it may or may not have happened.
   */
  runCovered?(connection: string, action: string, input: unknown, account: string | undefined, go: { standing: string; said: string; tapped?: boolean; inverse?: string; what?: string; run?: number; taskId?: string; pin?: string }, stream?: string): Promise<(ConnectionOutcome & { lost?: boolean; callId?: string; summary?: string; /** D1301: it was refused, in the service's own words. */ says?: boolean; /** D1301: it ran, and nobody can tell whether all of it was written. */ unsure?: true })>;
  /** D774 (#353): Never for one write: an exact policy.deny entry on that connection (on) or taken back (off). */
  setNever?(connection: string, action: string, on: boolean): boolean;
  /**
   * D832 (research/271 §4.1): a send the person's own words in this turn allowed, with no
   * card. The write is recorded as `sending` with its `words`, waits SEND_UNDO_MS (撤回 / Undo,
   * `words_undo`), then runs once through the same path runCovered uses, recorded done or failed
   * with the same callId. `until`: when its window ends, ISO. The check (core/src/own-words.ts)
   * has already said the claim holds; this guards the floor again by the write's own facts.
   */
  runWords?(connection: string, action: string, input: unknown, account: string | undefined, go: { quote: string; recipients: { address: string; basis: "named" | "thread" | "group" | "rule"; name?: string }[]; text: string; what?: string }, stream?: string): Promise<{ ok: true; callId: string; until: string } | { ok: false; error: string; op?: "read" | "write" }>;
  /**
   * D832 (research/271 §4.1): at start, every send in the person's own words still "sending"
   * (a restart inside its window) is recorded failed, never sent on its own; how many.
   */
  recoverWords?(): number;
  /** D1134: at a start: a task's write whose Go was given and whose outcome a restart lost: recorded as not known, never run again. */
  recoverTaskWrites?(): number;
  /** D832 (research/271 §4.1): 撤回 / Undo inside the window: true when it was still waiting (nothing sent). */
  undoWords?(callId: string): boolean;
}

/**
 * D832 (research/271 §4.1): the partner's claim that the person's own words in this turn
 * are the Go for one send: their quote, each recipient with the basis the partner traces it by,
 * and the partner's own flags — `added`: the send goes beyond what they said (a new commitment,
 * a number, a claim); `unsure`: it isn't certain what they meant. The model judges; code guards.
 */
export interface OwnWordsClaim {
  quote: string;
  recipients: { address: string; basis: "named" | "thread" | "group" | "rule" }[];
  added?: boolean;
  unsure?: boolean;
}

/** Why a claim doesn't hold: each means the card, as today. */
export type OwnWordsWhy = "floor" | "not_a_send" | "quote" | "turn" | "recipient" | "added" | "unsure";

/**
 * Held: the exact text that goes out (read from the write's own input, never the model's word for
 * it) and every recipient as checked. Not held: why, and the write takes the card.
 */
export type OwnWordsCheck =
  | { ok: true; text: string; recipients: { address: string; basis: "named" | "thread" | "group" | "rule"; name?: string }[] }
  | { ok: false; why: OwnWordsWhy };

/**
 * D1301 (#1054): one look in a connection as the next write sees it: where it looked, and whether
 * all it brought back was names (titles, ids, dates; measured by code). Names from the same service and
 * account are how the write finds its place; anything else is text from outside.
 */
export interface WriteLook {
  connectionId: string;
  /** The service inside the connection (an action id's first part: notion), when it has several. */
  service?: string;
  /** The account, as the opaque word a go keeps (ConnGo.who), when it is known. */
  who?: string;
  names?: true;
}

/** D1301: a write about to be made, and what Ducter knows of how it came about (facts, never the model's word). */
export interface WriteAsked {
  connection: string;
  action: string;
  account?: string;
  input: unknown;
  /** It comes from the person's own words: nothing outside was read before it, looks aside. */
  own: boolean;
  /** Those words came through another program (the CLI) or a small app: enough for a write its service says is theirs, never for an unsaid one. */
  lent?: boolean;
  /** What was looked up before it in the same turn (the partner's; a task's are read from the Log). */
  looks?: WriteLook[];
  /** The run it belongs to: the seq of the person's words it began with. */
  run?: number;
  /** This turn was woken by the run's own earlier write, so what came in since the run began counts too. */
  chained?: boolean;
  /** The task that writes. */
  taskId?: string;
}

export interface WriteChecked {
  facts?: WriteFacts;
  covered?: import("./standing.ts").StandingView;
  always?: import("./standing.ts").AlwaysAsk;
  /**
   * Why a kept go doesn't run it now. read: something outside was read; failed, lost: its last try;
   * burst: this run wrote many, and `more` is the one question; stopped: that question is open or
   * they said to stop.
   */
  held?: "read" | "failed" | "lost" | "burst" | "stopped";
  more?: import("./standing.ts").WriteMore;
  /** D1301: the place the paused run writes to by its name; the connection's for a write its service vouches for. */
  where?: string;
  /** What was written since this run began, in the cards' words, oldest first. */
  wrote?: string[];
  /** The account that will be written to, pinned. */
  account?: string;
  run?: number;
}

/** D774 (#353): one connection write, as its service declares it and as Ducter classifies it. */
export interface WriteFacts {
  connectionId: string;
  connection: string;
  action: string;
  /**
   * own: the service declares it stays in the person's own data (an MCP tool's `openWorldHint:
   * false`) and Ducter's effect classification doesn't say it reaches people. unsaid (D1301): the
   * service says nothing, and nothing in its name or its input's schema shows that it reaches
   * people or takes something away: the person may allow it, told so. people: anything else.
   */
  reach: "own" | "people" | "unsaid";
  /** D1301, of an unsaid one: its input's schema, and a mark of the catalog's words for it (ConnGo.form). */
  schema?: unknown;
  form?: string;
  /** The service marks it destructive (MCP `destructiveHint`, OpenConnector `operationType: destructive`). */
  destructive: boolean;
  /** The floor (D61 GQ5): paying, passwords and sign-ins, deleting. */
  floor: boolean;
  /** The service's own inverse (an MCP tool's `_meta.inverse`), when it names one on the same connection. */
  inverse?: string;
  /** D774 (#353): the action as the service names it, when it does. */
  title?: string;
  /** Done for you's classification, for words when there is no title. */
  kind: import("./standing.ts").WriteKindWord;
}

/** What a write to Nowledge Mem answered: taken, or why not (D652: the page says which). */
export interface MemWriteOutcome {
  ok: boolean;
  reason?: string;
  why?: "missing" | "signed_out" | "off";
  message?: string;
  /** D764 (#354): a correction's own copy left beside the other one (its id); `changed`: the memory already reads the new words. */
  left?: string;
  changed?: boolean;
}

/** What the partner reads of the settings, and how it lets the user forget a memory. */
export interface SettingsApi {
  /** D1264: Mem answers and is in trouble itself, as last seen. */
  memTrouble?(): boolean;
  /** D1224 (#980): the next model Ducter would pick when the provider retired the one it picked; undefined: the person's own, or none left. */
  modelGone?(harness: string, model: string | undefined): string | undefined;
  get(): Settings;
  /** The partner registers how to forget a memory in Mem; taken, or why not. */
  setForgetter(fn: (memoryId: string) => Promise<MemWriteOutcome>): void;
  /** D304: how to correct a memory's words in Mem (这周记下的); true when Mem took it. */
  setCorrector?(fn: (memoryId: string, title: string) => Promise<boolean>): void;
  /** D652: how to replace a memory the person corrected by id (new memory + `m supersede`). */
  setReplacer?(fn: (memoryId: string, title: string, kind?: "preference" | "decision" | "fact" | "other") => Promise<MemWriteOutcome>): void;
  /** D652: tell Mem a recall was wrong, once its nmem has `m feedback`; false when it can't. */
  setFeedback?(fn: (memoryId: string, note?: string) => Promise<boolean>): void;
  /**
   * D329: how to take a Noted line's save back (撤销 / Undo): archived in Mem (or dropped from the
   * outbox while it waits), and a memory it replaced written back; true when it was. waiting: the
   * outbox keys still waiting for Mem; changed: the outbox moved (a fresh settings frame follows).
   */
  setMemHooks?(h: { undo(noted: { memoryId?: string; waiting?: string; replaced?: { id?: string; title: string } }): Promise<boolean>; waiting(): Set<string> }): void;
  memChanged?(): void;
  /** D1264: a real search in Mem answered (true) or Mem couldn't (false): what may be said about looking back while it is in trouble. */
  memSearched?(ok: boolean): void;
  /** The partner says whether Mem answers (connected) or not (missing), as it finds out. */
  setMemState(state: "connected" | "missing"): void;
  /** D170: the partner keeps the learned rules (trusted) and the muted senders here. */
  setPeers?(peers: Partial<PeersSettings>): void;
  /** D369: Mem said the partner's mailbox needs sorting out on Mem's side (its code), or that is over (undefined). */
  setBridgeTrouble?(t: { code: string } | undefined): void;
  /** D204: keeps the Ducter folder the person chose for a computer (the move itself is already done there). */
  setFolder?(device: string, path: string): void;
  /** D822: the Log seq memTalk was turned on at, or undefined when it is off: only parts that close after it go to Mem (no backfill). */
  memTalkFrom?(): number | undefined;
  /** D822: an answer leaned on another AI tool's memory (its 想起了 line's seq): memTalk's one offer goes under it, if it never went anywhere. */
  offerMemTalk?(seq: number): void;
}

// ---------- workers (main ↔ worker over the worker's outbound /worker socket) ----------

/** One frame the worker sends up about a remote harness session. */
/** D1165: the commands a session's agent announced, as its computer says them over a link (HarnessSession.commands, .announced). */
export interface OwnCommands {
  commands?: NativeEntry[];
  announced?: NativeEntry[];
}
export type WorkerSessionFrame =
  // D1100: `n` numbers a session's frames (1, 2, 3 …); absent from a computer before it.
  | { t: "ev"; key: string; ev: HarnessEvent; busy: boolean; sessionId?: string; /** D1165: the agent's own commands, when they changed. */ own?: OwnCommands; n?: number }
  | { t: "end"; key: string; error?: string; offline?: boolean; n?: number }
  // D293: the worker's socket dropped and the worker keeps the session for a grace (away), or it
  // came back within it and still has the session (back). Made by the home; never on the wire.
  | { t: "away"; key: string }
  | { t: "back"; key: string }
  // D157: Ducter's own browser on a worker. One CDP message (an event) from the browser there,
  // or the browser's connection closed (closed: true); the main drives it with cdpSend.
  | { t: "cdp"; key: string; msg?: { method: string; params?: unknown; sessionId?: string }; closed?: boolean }
  // D772: an ACP agent there asked for permission (issue #343): held for the person on the
  // home like any other; the person's words go back down as the session's next `send`.
  | { t: "perm"; key: string; p: import("./acp.ts").AcpPermission; n?: number };

export interface WorkerInfo {
  id: string; // device id
  name: string;
  online: boolean;
  os?: string;
  arch?: string;
  harnesses?: { id: string; installed: boolean; loggedIn: boolean; /** D549 */ trouble?: { kind: string } }[];
  /** D157: it said it was going to sleep before its socket went (online false). */
  asleep?: boolean;
  /** D1306: its host name, and the folder its tasks' scratch folders are in (an older one says neither). */
  host?: string;
  scratch?: string;
  /** D157: how it browses for tasks (its 上网), when it is on. */
  web?: "chrome" | "ducter";
  /** D157: it doesn't sleep. */
  alwaysOn?: boolean;
  /** D538: what it has and has free now, from its heartbeat (only while it is connected). */
  resources?: import("./index.ts").DeviceResources;
}

/** The main's handle on one worker. Stable across reconnects. */
export interface WorkerLink {
  readonly id: string;
  readonly name: string;
  online(): boolean;
  /** One request; rejects with a WorkerOfflineError when the worker is (or goes) away. */
  /** `id` (D1155): this request's own id, for one a restarted home may ask again; else a new one. */
  call<T = unknown>(op: string, args: unknown, timeoutMs?: number, id?: string): Promise<T>;
  /** Frames for one remote session; an `end` with offline:true arrives when the socket drops. */
  onSession(key: string, fn: (f: WorkerSessionFrame) => void, from?: number): () => void;
  /** D1100: it keeps a numbered journal of its sessions (false: one from before). */
  numbered?(): boolean;
  /** D1253: it passes on that background jobs live (false: one from before). */
  life?(): boolean;
  /** D1100: the home has written down everything up to `n` of that session. */
  ack?(key: string, n: number): void;
  /** Runs fn each time the worker (re)connects and says hello. */
  onOnline(fn: () => void): () => void;
}

/**
 * D151: Ducter's own browser, owned by the main process: Chrome for Testing headless, one
 * profile per persona, driven by Ducter's own browser tools on its MCP (core/src/browser).
 */
export interface DucterBrowserPort {
  /** Installed and able to start here, or why not (words for the partner and the task). */
  status(): Promise<{ ok: true; version: string } | { ok: false; why: string }>;
  /** Turns the task's browser tools on (listed on Ducter's MCP) for this profile. Downloads land in `downloads`. */
  attach(taskId: string, a: { profile: string; evidenceDir: string; downloads: string }): void;
  /** The task is done with the browser: quits it cleanly (sign-ins saved) when nobody else uses it. */
  release(taskId: string): Promise<boolean>;
  /** D191: this task fills from Autofill (its brief names a saved handle): Ducter's own browser
   *  first, wherever it runs, since only there is a fill by reference possible. */
  wants?(taskId: string, brief?: string, needs?: import("./loadout.ts").TaskNeeds): boolean;
}

export interface WorkerLinks {
  /** By device id or name; undefined when no such worker was ever paired. */
  link(device: string): WorkerLink | undefined;
  list(): WorkerInfo[];
}

// ---------- runner ----------

/** A per-task MCP sidecar the harness starts over stdio (e.g. cua-driver for a browser place). */
export interface StdioMcpConfig {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export interface SessionSpec {
  harness: HarnessId;
  /**
   * D820 (where.md §21): the agent's extra account this session runs on (2, 3…): its config
   * folder in Ducter's data folder is named to it (harnesses.ts ACCOUNT_HOME_ENV, accounts.ts).
   * Absent: the person's own sign-in.
   */
  account?: number;
  model?: string;
  // D202: the reasoning effort (one of the model's own levels, checked before it gets here); a
  // resume passes it again (Claude Code keeps no effort per session).
  effort?: string;
  cwd: string;
  systemPrompt?: string; // replaces the harness default where supported
  appendSystemPrompt?: string;
  mcp: (ReturnType<McpHub["configFor"]> | StdioMcpConfig)[];
  permissionMode: "bypass"; // D16: no per-call approvals
  // Leave out the user's own harness config (global CLAUDE.md, user settings, plugins and their
  // hooks, user MCP servers). The partner always isolates; tasks keep it by default (system.md).
  isolateUserConfig?: boolean;
  env?: Record<string, string>; // extra env for the harness process (never logged)
  /** D1111: the task whose scratch holds this session's temporary files (its TMPDIR), on the computer it runs on. */
  tmpFor?: string;
  /** D539: keys Ducter keeps on the computer this runs on, by variable: that computer puts their values in env at start (never carried in the spec). */
  keyRefs?: string[];
  resumeSessionId?: string;
  /**
   * D804: how long each of the open's readbacks may take, in ms (Claude Code: initialize,
   * get_settings, get_status, get_usage). Absent: the runtime's own (30 s). A resume waits longer,
   * and the retry after an open that took too long longer still (runner/src/open-wait.ts).
   */
  openWaitMs?: number;
  // Per-task narrowing (e.g. a browser place): extra denied tools, and for claude-code only,
  // extra launch flags and whether to leave out the user's own Claude config.
  disallowedTools?: string[];
  launchArgs?: string[];
  // claude-code: leave out the user's own Claude config. codex: Ducter's clean setup, keeping
  // Codex's own browser and Computer Use plugins (a browser place on Codex's own tools, D130).
  // deepseek-harness: a home of Ducter's for the task, DSH's own tools kept (a browser place, D241).
  userConfiguration?: "include" | "exclude";
  // D135: the window the session runs on (standard-window models, never a 1M variant when it
  // fits) and where the harness's own compactor may fire. The partner keeps its compactor above
  // the re-cut (research/11 §7.3.7); a task compacts at its compaction point. Each harness maps
  // them in runner/oar.ts from protocol/harness-facts.ts.
  contextWindow?: number;
  harnessCompactAt?: number;
  // Tasks (D130): under the clean setup, Codex keeps its own browser and Computer Use plugins.
  // The partner and the judge leave it unset (their clean setup turns them off).
  keepNativeTools?: boolean;
  /**
   * D985: a task's session never runs without Ducter's own MCP server ("ducter"): where
   * the agent can require a server at its start (Codex `required = true`), it is required, so a
   * server that didn't come up fails the start instead of leaving the task blind.
   */
  requireOwnTools?: boolean;
  /** D168: the user's plugins to turn off by id in this session only (their Mem plugin, when memory is off in Ducter). */
  disablePlugins?: string[];
  /** D393: plugins this session loads for itself only, by URL (Claude Code `--plugin-url`): Mem's plugin the home carries where the computer has none. */
  pluginUrls?: string[];
  /**
   * D417: Mem's two lifecycle steps, run by Ducter around a session whose agent can't load Mem's
   * plugin for one session (harness-facts memSteps: Antigravity): the Context Bundle read before
   * the first turn, the thread saved after each turn ends, both by Mem's own `nmem` on the
   * computer the agent runs on, in the session's env (runner/src/mem-steps.ts).
   */
  memSteps?: boolean;
  /** D175 (3): a one-shot that needs no tools at all (the judge, the digest writer); the adapter maps it per harness (harness-facts noTools). */
  noTools?: boolean;
  // Tasks only (D135): what the harness keeps when it compacts (Claude Code's PreCompact hook
  // prints it as compact instructions). Absent: the partner's setup (no hook).
  preCompactNote?: string;
  // The partner only (principle 6: the in-turn executor has no environment and only reads): no
  // native tool that writes or runs anything; Ducter's MCP tools stay. Each harness maps it in
  // runner/oar.ts (Claude Code and pi deny the tools, Codex runs its read-only sandbox).
  readOnly?: boolean;
  // The partner only (D378): none of the harness's own web tools (search, fetch). What a site or
  // the web says is read by a task, and only its report reaches the partner. Each harness maps it
  // by its own switch (harness-facts noWeb, runner/oar.ts).
  noWeb?: boolean;
  // D380, a quick web look only: the harness's own web tools and nothing else (no files, shell, MCP
  // or memory), mapped per harness from harness-facts webLook; never set where it isn't supported.
  webOnly?: boolean;
  // D142, a folder place: writes stay inside cwd where the harness can enforce it (Codex: its
  // workspace-write sandbox, network on). Claude Code has no such switch under bypass; its brief
  // asks it, and the folder's copy makes what it changed there undoable.
  confineWrites?: boolean;
}

export interface HarnessEvent {
  role: "assistant" | "user" | "tool" | "system";
  text?: string;
  tool?: { name: string; input?: unknown; output?: string; ok?: boolean; };
  thinking?: string[]; // the headings of a stretch of thinking (D127)
  // Totals are the session's running bill. contextTokens is what the context held at the turn's
  // last model call, as the harness reported it (input + cache read + cache write), when it did.
  // D288: contextWindow, the window the harness read it against; turn, this turn alone (on a
  // turn end: the totals' difference since the previous one, in this session).
  usage?: { inputTokens?: number; cacheRead?: number; cacheWrite?: number; outputTokens?: number; contextTokens?: number; contextWindow?: number; turn?: { input: number; output: number; cached?: number } };
  // D288: the account's usage limits as a running session said them (Claude Code
  // rate_limit_event, Codex account/rateLimits/updated): the windows it named.
  limits?: Pick<AccountUsage, "windows" | "limited" | "plan">;
  turnEnd?: boolean;
  raw?: unknown;
  /** D1100: its number in its session's journal (a session on another computer). */
  at?: number;
}

/** How a turn ended, in OAR's words (runner/normalize.ts holds the two to each other): what a turn end's `raw` is. */
export type TurnOutcome = "completed" | "aborted" | "failed";
export interface TurnEnded {
  kind: "turn_ended";
  outcome: TurnOutcome;
  failure?: string;
  reason?: string;
  resetsAt?: string;
  status?: number;
  type?: string;
}

/** D206: one picture handed to an agent with its input: a file on the home. */
export interface SendImage {
  path: string;
  mediaType: string;
}

/**
 * D259: one file (not a picture) the user sent, handed to an agent: the text names `path`; an agent
 * on the home reads it there, and a worker's session gets the bytes, writes them on its side and
 * says its own path in the text instead.
 */
export interface SendFile {
  path: string;
  name: string;
}

/**
 * D1155: the session itself is over (its process ended, it was disposed of, or its computer has no such
 * session any more): nothing said to it can arrive, now or later. Said by the harness layer from
 * what it knows (OAR's rejection code, a session host's own list), carried over the link as `gone`,
 * never read from an error's words. Anything else a session refuses is only that one refusal.
 */
export class SessionGoneError extends Error {
  readonly gone = true;
}
export const isGone = (err: unknown): boolean => (err as { gone?: unknown } | undefined)?.gone === true;
/** An error as a `res` frame says it, and back. */
/** D1155: the running turn can't take words now; nothing was kept of them, and they are its next turn. */
export class NotNowError extends Error {
  readonly notNow = true;
}
export const isNotNow = (err: unknown): boolean => (err as { notNow?: unknown } | undefined)?.notNow === true;
/** D1163: `code`: why, as the error itself had it (a file that can't be shown); a computer from before says only its words. */
export const saidError = (err: unknown): { ok: false; error: string; gone?: true; notNow?: true; code?: string; trouble?: object } => ({ ok: false, error: err instanceof Error ? err.message : String(err), ...(isGone(err) ? { gone: true as const } : {}), ...(isNotNow(err) ? { notNow: true as const } : {}), ...(typeof (err as { code?: unknown } | undefined)?.code === "string" ? { code: (err as { code: string }).code } : {}), ...(err instanceof Error && typeof (err as { trouble?: unknown }).trouble === "object" ? { trouble: (err as unknown as { trouble: object }).trouble } : {}) });
/** What a session host answers for a key it doesn't hold. */
export const NO_SESSION = "no such session on this worker (it may have restarted)";
/** What OAR's rejections of an ended session read as, word for word, from a process older than D1155. */
const OLD_GONE: ReadonlySet<string> = new Set(["prompt", "steer", "queue"].flatMap((op) => ["runtime exited", "session disposed", "Session is closing", "session released; its runtime process may still be running"].map((why) => `${op} rejected: ${why}`)));
/** D1155: nobody answered a request in time: what it asked for may have been done. */
export class UnansweredError extends Error {
  readonly unanswered = true;
}
/**
 * D1100, D1161: a session a restarted home can neither take up nor say has ended: its computer answered
 * neither question. Nothing opens beside it; `shut` asks again, true once its computer said it is closed.
 */
export class UnclosedError extends Error {
  constructor(readonly shut: () => Promise<boolean>) {
    super("its computer hasn't said whether its last session ended");
  }
}
export const isUnanswered = (err: unknown): boolean => (err as { unanswered?: unknown } | undefined)?.unanswered === true;
/** A computer whose Ducter is from before an op says so with these words (worker-host.ts, holder.ts). */
export const isOldOp = (err: unknown): boolean => /^unknown op\b/i.test(String((err as Error | undefined)?.message ?? err));
/** A computer whose Ducter is older than D1155 says it only with those words. */
export const heardError = (f: { error?: unknown; gone?: unknown; notNow?: unknown; code?: unknown; trouble?: unknown }): Error => {
  const words = String(f.error ?? "failed");
  if (f.notNow === true) return new NotNowError(words);
  return f.gone === true || words === NO_SESSION || OLD_GONE.has(words) ? new SessionGoneError(words) : typeof f.code === "string" ? Object.assign(new Error(words), { code: f.code, ...(f.trouble && typeof f.trouble === "object" ? { trouble: f.trouble } : {}) }) : new Error(words);
};

/**
 * D1155: which of a task's accepted words a send is (their seqs in the Log), under an id that is the same
 * when a home that restarted asks again. A session kept on a computer with a request ledger (D1100)
 * runs it once and answers `took`: the words that first asking held.
 */
export interface SendOnce {
  id: string;
  seqs: number[];
}

/** D1155: what a session says as it takes words. */
export interface SendTaken {
  /** A computer asked again under the same id: the words that first asking held. */
  took?: number[];
  /** Events of before that nobody has read yet: a turn's end among them never heard these words. */
  behind?: number;
  /** The same as the number of an event in its computer's journal, where it counts them. */
  since?: number;
}

export interface HarnessSession {
  id: string; // native session id, resumable
  readonly canSteer: boolean; // harness accepts input mid-turn
  busy(): boolean; // a turn is in progress
  // D206: images ride with the text as the runtime's own image input (OAR InputOptions.images):
  // files on the home; a worker's session gets their bytes and writes them on its side. D259:
  // files are named in the text; `files` only lets a worker's session bring them across. D325:
  // `inputId` (a UUID) is OAR's input id; the agent's echo of the words names it where it keeps one.
  // D1155: "steer" is into the turn that runs, now; where the agent can't take it now it rejects with
  // NotNowError and nothing was kept. Ducter never leaves words in an agent's own queue: they wait in the task's.
  send(text: string, mode?: "turn" | "steer", images?: SendImage[], files?: SendFile[], inputId?: string, once?: SendOnce): Promise<void | SendTaken>;
  interrupt(): Promise<void>;
  close(): Promise<void>;
  /** D1161: after close(): whether its computer said it closed, asked again if it didn't. Absent: close() itself says so. */
  shut?(): Promise<boolean>;
  events(): AsyncIterable<HarnessEvent>;
  /** D1155: whether its process is known to have ended though its stream never said so. Asked while words wait for its turn. */
  gone?(): Promise<boolean>;
  /** D282: the agent's own manual compaction, where the runtime has one (Codex through OAR). */
  compact?(): Promise<void>;
  /**
   * D1151: another model or effort between two turns, in the same process with nothing read again
   * (OAR's Session.configure). Resolves only when the agent itself says it runs with them; rejects
   * when it doesn't, or when more than those two would change: then the session is opened again.
   */
  tune?(to: { model?: string; effort?: string }): Promise<void>;
  /** D521: stop one background job by its id (OAR's stopTask), where the runtime has it; rejects with its reason. Absent: nothing here can stop one. */
  stopBackground?(id: string): Promise<void>;
  /** D293: a session on a worker: its worker dropped and holds it (away), or came back with it (back). */
  onLink?(fn: (state: "away" | "back") => void): void;
  /** D769 (#295's remainder): the slash commands the agent itself announced in this session
   *  (ACP `available_commands_update`), undefined until it announces any. Only ACP sessions have it. */
  commands?(): NativeEntry[] | undefined;
  /** D782: the slash commands a session announced itself when it started (Claude Code's
   *  system/init `slash_commands`, names only), undefined until it has. Not ACP's (that is `commands`). */
  announced?(): NativeEntry[] | undefined;
  /**
   * D1165: a session on a link that never said whether its agent can compact: the no when its computer runs
   * an older Ducter, "reopen" when only the process it is in is older (opened again, it can say).
   */
  older?(): Promise<import("./refusals.ts").Refusal | "reopen">;
  /** D1165: a session on a link: asks its computer for what it announced since the last event (commands, announced). */
  look?(): Promise<void>;
  /** D1100: its key on the link, when its computer keeps a numbered journal for it. */
  linkKey?: string;
  /** D1100: everything up to this number is in the Log. */
  took?(n: number): void;
  /** D994: how long each step of this session's start took, in order (where it started:
   *  the home's own runtime, or a worker's, said back with its answer). Absent from an older worker. */
  openSteps?: OpenStep[];
}

/** D994: one step of a session's start and how long it took. */
export interface OpenStep {
  step: string;
  ms: number;
}

/** "8 m 41 s", "2.1 s", "340 ms": a duration for a log line (never the person's words). */
export function spanText(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  const s = Math.round(ms / 1000);
  if (s < 3600) return `${Math.floor(s / 60)} m ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} m`;
}

/** The steps as one log fragment: "runtime 12 ms, open 8 m 41 s". */
export const stepsText = (steps: OpenStep[]): string => steps.map((s) => `${s.step} ${spanText(s.ms)}`).join(", ");

export interface HarnessPort {
  /** D1146: its sessions are the agents' own files, in their own folders on this computer, so one can
   *  be taken to another computer or written for another agent (runner carry.ts). */
  nativeSessions?: true;
  start(spec: SessionSpec): Promise<HarnessSession>;
  /** D1100: a session still kept on that computer, taken up after number `n`; undefined when it is gone.
   *  `more`: it said things after n that are still to come. */
  attach?(key: string, n: number): Promise<{ session: HarnessSession; more: boolean } | undefined>;
  available(): Promise<{ harness: string; installed: boolean; loggedIn: boolean; models?: string[] }[]>;
  /** D202: the models this account offers here now (the agent's own list, token-free), or
   *  undefined when it can't say (not installed, signed out, no listing). Never throws. */
  models?(harness: string): Promise<ListedModel[] | undefined>;
  /** D288: the account's usage limits as the agent reports them (OAR accountUsage, no model
   *  call), or why not. Never throws. D820: `harness` may be an account key (`codex@2`,
   *  harnesses.ts accountKey): that account's folder is read the same way. */
  accountUsage?(harness: string): Promise<{ usage?: AccountUsage; why?: "unsupported" | "signed_out" | "unavailable" }>;
  /** D416: the agent's own sign-out (OAR runtime logout: Antigravity's ACP logout), confirmed by its own status. Never throws. */
  logout?(harness: string): Promise<{ ok: boolean; detail?: string }>;
  /**
   * D630: an agent's own sign-in Ducter can carry (Cursor's OAR login: a cursor.com link,
   * no code pasted back). The link reaches `onUrl` as soon as the runtime has it; the promise
   * settles when the person finishes or `signal` aborts. Never returns or logs a credential.
   */
  login?(harness: string, interaction: { signal: AbortSignal; onUrl: (url: string) => void }): Promise<{ ok: boolean; detail?: string }>;
  /** D534: the agent's own slash commands or skills in that folder (OAR's inventories, token-free),
   *  or undefined when it can't say (no catalog, not installed, signed out). Never throws. */
  inventory?(harness: string, kind: "commands" | "skills", cwd: string): Promise<NativeEntry[] | undefined>;
}

/** D534: one command or skill an agent lists (OAR CommandEntry / SkillEntry). */
export interface NativeEntry {
  name: string;
  description?: string;
  source?: string;
  /** false: the agent says a person can't run it by name (a skill reference still reads its SKILL.md). */
  userInvocable?: boolean;
  /** false: the agent says this skill is not enabled; never offered, as a command or a reference. */
  enabled?: boolean;
  /** #295: a skill's SKILL.md path on the computer that listed it (OAR SkillEntry.path), for a
   *  skill reference: the task reads it there. Commands carry none. */
  path?: string;
  /** #295: what the agent reports as the skill's home (builtin | user | project | managed |
   *  other), for the deterministic order of a merged list (project before user before plugin). */
  scope?: "builtin" | "user" | "project" | "managed" | "other";
}

/** D202: one model as an AI agent lists it (OAR listModels), the disabled ones left out. */
export interface ListedModel {
  id: string;
  label: string;
  efforts?: string[];
  defaultEffort?: string;
  /** What it runs when no model is named, where the agent says so. */
  default?: true;
  /** D352: its context window: the registry's (harness-facts) when Ducter knows the model, else what the agent's own catalog says. */
  window?: number;
  /** D352: the agent lists it but Ducter's registry doesn't know it yet (a model newer than this Ducter): its facts are the agent's own. */
  fresh?: true;
}

/** D299: what carrying on an outside session hands the runner. */
export interface AdoptSession {
  agent: string;
  sessionId: string;
  startedAt: string;
  turns: { role: "user" | "assistant"; text: string; at?: string }[];
  /** D376: what the person asks of it now (carried on from the conversation), sent with its first turn. */
  ask?: string;
  /** D809: the session's own hand-over (交给 Ducter): the task's first checkpoint, and its first turn's. */
  note?: string;
  /** D809: its standing goal and rhythm, when it said it keeps going on its own. */
  ongoing?: string;
  /** D809: the session's own newest compaction summary (Claude Code's), for a new session that carries it on. */
  summary?: string;
  /**
   * D809: "large": its transcript is too big to resume (LARGE_TRANSCRIPT_BYTES): a new session of
   * the same agent carries it on from its summary, the hand-over and its last turns, never `--resume`.
   */
  fresh?: "large";
}

/** How words are sent to a task (Runner.send). */
export interface SendOpts {
  cause: import("./turn-door.ts").TurnCause;
  asksNothing?: boolean;
  wanted?: boolean;
  conversation?: boolean | "once";
  /** What an open question waits for, though the person gave none (a default, D1254): kept and accounted for as their answer is, its turn none of theirs. */
  answer?: true;
  logged?: number;
  keep?: true;
  /** The thing of the list these words of theirs were said about, by its name (said_so_far's `thing`): a fact beside the words. */
  thing?: string;
}

/** D1266: a folder read from the person's words, with the project it belongs to. */
export interface PlaceFound {
  place: Place;
  project?: string;
  projectKey?: string;
  projectName?: string;
  /** The folder's name, when it isn't there any more: the place is none. */
  gone?: string;
}

export interface Runner {
  harness: HarnessPort;
  /** D1227: notes the commits made in this task's own copies until now (`commits_made`), none too; also done as each of its turns ends. */
  noteMade?(taskId: string): Promise<void>;
  // language: the language the user reads the task's report in (from the conversation or their setting).
  // origin "you" (D128): the user opened it themselves; logged on task_open, and a harness given is their pick.
  // needs (D157): what the task needs of its computer; Ducter picks the computer (a place.device
  // the user named stays a pin).
  // media (D206): the pictures the brief carries; the first turn hands them to the agent.
  // adopt (D299): a session the person ran in their own agent outside Ducter, carried on as this
  // task in its own folder: its conversation (the person's words and the agent's) goes into the
  // task's history; the same agent resumes it by id, another agent starts from what it said.
  openTask(input: { persona: string; title: string; brief: string; /** D1198: its brief was put together by markWords; any other's marks are made plain text */ marked?: true; place?: Place; project?: string; /** D654 private research, 2026-11-27 §3.2): core's project identity, stamped at open. */ projectKey?: string; projectName?: string; projectGroup?: "computer" | "none"; harness?: string; model?: string; effort?: string; language?: LangTag; origin?: "you"; /** D1221: the person's own words in its brief, when code knows them */ own?: string; needs?: TaskNeeds; workKind?: WorkKind; media?: MediaRef[]; from?: string; fromStep?: number; fromCommit?: string; adopt?: AdoptSession; /** D476 */ bound?: import("./index.ts").TaskBound; /** D479 */ replaces?: string; /** D1226: what lists call it, and the work it reviews or tests */ name?: string; checks?: import("./task-name.ts").TaskChecks; /** D522: the to-do's number(s) its branch starts with (`11028`, `11028-11029`) */ todo?: string; /** D770: a run nobody asked for in the moment (a routine's, a Keep's): never on an agent that works only when asked (D594) */ unattended?: true; /** D780: its brief carries untrusted content (set by code) */ untrusted?: import("./untrusted.ts").TaskUntrusted; /** D890: an Auto's Ready check: it changes nothing outside its scratch folder */ readyCheck?: true; /** D939 (research/304 row 16): work for an Auto (its run, or an item opened for it): never in the person's own copy of a repository; it clones fresh in its scratch folder */ forAuto?: string; /** D1135: what its door knows of where the work came from */ /** D1266: its folder, still being read from the person's words: it is shown at once and opens there when it is known */ placing?: Promise<PlaceFound | undefined>; /** D1266: the folder it was for is gone (its name) */ placeGone?: string; placeBy?: "words"; goalFrom?: import("./goal.ts").GoalFrom }): Promise<TaskCard>;
  // Optional (D120, ack and go): open a task while its brief is still being written. The card,
  // the place and the session start now; the brief becomes the session's first turn when it
  // settles. If it rejects, the task is dropped before it did anything.
  // media (D206): settles with the brief (the call's last part), the pictures the brief carries.
  openTaskEarly?(input: { persona: string; marked?: true; goalFrom?: import("./goal.ts").GoalFrom; title: string; place?: Place; project?: string; harness?: string; model?: string; language?: LangTag; needs?: TaskNeeds; workKind?: WorkKind; /** D1226 */ name?: string; checks?: import("./task-name.ts").TaskChecks }, brief: Promise<string>, media?: Promise<MediaRef[]>): Promise<TaskCard>;
  // Logs the text as task_event {role:"user", from, clientId} before delivering it.
  // media (D206): pictures that go with the text (an agent that can't see them gets a line saying so).
  // conversation: the partner's own words in the conversation (task_send), the only partner-origin
  // input that may answer the person's open decision; wakes and watcher news leave it unset.
  // "once" (D1192): the same, for one time only: it is no lasting word about the work.
  // D1155: resolving means the words are taken: on the Log, and said to the task once, in order,
  // whatever happens to its session, its computer's link or this home meanwhile ("queued" while they
  // wait; its card says why when it can't carry on). Rejecting means they never will be.
  // D1229: a sender with another way to go when they can't be said now never sends with less than `keep`: it calls
  // `offer` (offer.ts) and says what it does for each reason. The partner's words say keep: true themselves (D974).
  // answer (#363): the person's answer to the task's own question, carried by Ducter (a Go, a
  // reply on the card): never given up, whatever refuses it. logged: the seq of an answer logged
  // before D1155 and not delivered (a restart's re-send).
  /** D1229: whether a turn of this cause would wait now, and why (turn-door.ts). Asked before a sender gathers what it would say. */
  atDoor?(taskId: string, cause: import("./turn-door.ts").TurnCause): import("./turn-door.ts").HeldWhy | undefined;
  // cause (D1229, turn-door.ts): why the turn starts; asksNothing: news its bringer knows asks for nothing.
  // wanted: the person asked for this after their Stop, and it came by itself: it ends the hold, and stays none of their words.
  // Held words resolve as "queued": they go with the next turn.
  send(taskId: string, text: string, mode: "steer" | "queue" | undefined, from: "user" | "ducter", clientId: string | undefined, media: MediaRef[] | undefined, opts: SendOpts): Promise<{ delivered: Delivery }>;
  send(taskId: string, text: string, mode: "steer" | "queue" | undefined, from: "partner" | undefined, clientId: string | undefined, media: MediaRef[] | undefined, opts: SendOpts & { keep: true }): Promise<{ delivered: Delivery }>;
  // D325: the person's held words (TaskCard.held): change one, take it back, or say it now.
  // Throws when that id is no longer held (it already went).
  held?(taskId: string, id: string, op: "edit" | "drop" | "now", text?: string): Promise<{ delivered?: Delivery }>;
  // own (D1155): Ducter's own stop (a budget, a time limit), not the person's: the next words of anyone end it.
  // said (D1229): where in the Log the person's message is that the partner stops it for: what else they asked for there comes after the Stop.
  interrupt(taskId: string, opts?: { own?: true; said?: number }): Promise<void>;
  /** D1229: they stopped it while its computer is away and something may still run there: that computer's name. It is stopped once back. */
  runsThere?(taskId: string): string | undefined;
  /** D1229: their Resume: the hold of a Stop is over, and what it held goes. */
  endStop?(taskId: string): void;
  // Optional (D521): stop one of the task's background jobs (TaskCard.background) through its agent's own stop.
  stopBackground?(taskId: string, jobId: string): Promise<{ ok: boolean; message?: string }>;
  // Optional: resume (or start) a finished/dropped task's session and tell it to carry on.
  reopen?(taskId: string): Promise<{ delivered: Delivery }>;
  /** D395: a task that couldn't start starts in this place instead (its brief and agent stay). */
  /** D415: clearLock: 清掉旧的再试, the lock git left there is cleared first (when no git is running). */
  /** over (D1266): it runs already, in a folder the person changed: its session ends and it starts over from its brief. */
  restartAt?(taskId: string, place: Place, o?: { clearLock?: boolean; over?: Omit<PlaceFound, "place"> }): Promise<{ ok: boolean; message?: string }>;
  // Optional: Undo a drop; merge the task branch into its base in the user's checkout; push +
  // open a draft PR (an outside effect). Each resolves with a user-facing message.
  undrop?(taskId: string): Promise<{ ok: boolean; message: string; ref?: string }>;
  /** D514: every working copy Ducter made, what goes when and what stays and why (`ducter worktrees`); changes nothing. */
  tidyPlan?(): Promise<import("./tidy.ts").TidyPlan>;
  /** D1214: commits and changed files that are only in a task's own working copy. */
  onlyHere?(taskId: string): Promise<{ unpushed: number; dirty: number; commits?: string[]; head?: string } | undefined>;
  merge?(taskId: string, how?: { /** D1202: the task asked, in its own turn. */ byTask?: true; /** D1159: what is uncommitted goes in under this title. */ commit?: string; /** D1159: new files that look like keys stay out of it. */ without?: boolean }): Promise<{ ok: boolean; message: string; ref?: string; /** D1159 */ refusal?: import("./refusals.ts").Refusal }>;
  /** D596: pr: the title, body and ready-for-review of a PR opened under the person's standing go. */
  openPr?(taskId: string, pr?: { title?: string; body?: string; ready?: boolean; /** D1277: only to this repository. */ to?: string; /** D1159: the person tapped: what is uncommitted is committed under this first. */ commit?: string; /** D1159: new files that look like keys stay out of it. */ without?: boolean }): Promise<{ ok: boolean; message: string; ref?: string; /** D1159 */ refusal?: import("./refusals.ts").Refusal }>;
  /** D780: push the task's own branch to origin (never the base, never --force), as Ducter, in its own environment. D939: `clone`, the task's own clone in its scratch folder its question named (and, with pr, a draft PR too). */
  pushBranch?(taskId: string, clone?: { at: { dir: string; branch: string }; pr?: boolean; fromClone?: boolean }, /** D1277: the repository it may go to, and no other; first: what the card said of it. */ to?: string, first?: import("./untrusted.ts").FirstPush): Promise<{ ok: boolean; message: string; ref?: string; sha?: string; elsewhere?: true }>;
  /** D1120: a PR as GitHub has it now. */
  readPr?(pr: string): Promise<{ open: boolean; draft: boolean; head: string; labels: string[]; branch?: string } | undefined>;
  /** D1065: mark a PR the task owns (owner/repo#n) ready for review, as Ducter, on the person's Go. */
  markReady?(taskId: string, pr: string, head?: string): Promise<{ ok: boolean; message: string; ref?: string }>;
  // Optional (D89): move a task to another AI agent. A running task is handed off: its session
  // closes and the new one starts from the brief, the saved progress and the task's own history
  // condensed (D282), or resumes that agent's own earlier session on the task. The same agent
  // with another model or effort (D282) keeps its native session: it reopens with them for the
  // next turn. ok:false with a user-facing message when it can't. own: Ducter's own idea, nobody's ask (D1155).
  switchBody?(taskId: string, harness: string, model?: string, effort?: string, o?: { own?: boolean }): Promise<{ ok: boolean; message?: string }>;
  /** Its session doesn't move when called: it is let go (kept on disk), and the next words begin a new one of the same agent from the record. */
  renew?(taskId: string): Promise<{ ok: boolean; message?: string }>;
  /**
   * Optional (D820, where.md §21): the same agent and model on another of its accounts on the
   * same computer (slot 2, 3…; undefined: the person's own). The session file is carried into that
   * account's folder first (account-carry.ts), so the session resumes in place, by id. `who` names
   * the account in the task's line when known. A task that was working carries on at once.
   */
  switchAccount?(taskId: string, slot: number | undefined, who?: string): Promise<{ ok: boolean; message?: string }>;
  // Optional (D157, E3): move a task to another computer (to.device: its name, "local" for the
  // home), with who does it there. A repo task's branch is pushed first; a folder never moves.
  /** signIn (D505): Ducter moved it there for a sign-in the person already has there (site, and what it browses with); always (D505 rev.): the site is on their straight-to-Chrome list. */
  /**
   * #371: fromPushed: the person's Go to move a repo task from its branch as origin has it, when the
   * computer it leaves can't push; ok:false with `behind` asks for that Go (what would stay behind).
   */
  moveTask?(taskId: string, to: { device: string; name: string; homeName?: string; signIn?: { site: string; uses: "chrome" | "ducter"; always?: boolean }; fromPushed?: boolean; /** D1277: the person moved it themselves: its branch may be the first of an empty repository. */ byPerson?: boolean }, harness?: string, model?: string): Promise<{ ok: boolean; message?: string; behind?: MoveBehind; refused?: import("./index.ts").MoveRefused }>;
  drop(taskId: string): Promise<void>;
  /**
   * D1161: a task that is lent (CoreApi.lent) closes its session, so the person can open it: ok only once
   * its process is known to have ended, on its computer. Else what it waits for: a turn (or a step of
   * Ducter's own), background work, its computer.
   */
  letGo?(taskId: string): Promise<{ ok: true } | { ok: false; why: import("./in-terminal.ts").TerminalWaits }>;
  /**
   * D1161: the session a task would go on in, as whoever holds the task has it: its agent, id, account
   * and folder there. undefined: none yet. The Log is not asked: it says what was, on other computers and accounts too.
   */
  sessionOf?(taskId: string): { harness: string; id: string; cwd: string; account?: number; device: string } | undefined;
  /** D1161: the task whose session this is, now or before it changed agents. */
  taskOfSession?(id: string): string | undefined;
  /** D1161: it is lent no longer: what waited for it is said. */
  goOn?(taskId: string): void;
  /** D1161: how many words wait for it. */
  waiting?(taskId: string): number;
  // Optional: what a repo task's branch holds that its base doesn't, with its diff stat (D128:
  // On hand by project). Undefined when not a repo task or it can't tell.
  branchChanges?(taskId: string): Promise<BranchChanges | undefined>;
  // Optional (D142): a non-git folder task's changes against the copy Ducter kept (files: with
  // the list); undefined when not a folder task or nothing was ever kept. undoFolder puts the
  // folder back (path: one entry only; force: even though it changed after the task finished);
  // keepFolder frees the copy. Each resolves with a user-facing message.
  folderChanges?(taskId: string, opts?: { files?: boolean }): Promise<FolderChanges | undefined>;
  undoFolder?(taskId: string, opts?: { path?: string; force?: boolean }): Promise<{ ok: boolean; message: string; confirm?: UndoConfirm }>;
  keepFolder?(taskId: string): Promise<{ ok: boolean; message: string }>;
  // Optional (D148): what a restart mustn't cut short right now (a merge, an undo, a keep, an
  // archive), as task ids; and, while an update restarts Ducter, a reason new ones are refused
  // with (undefined lets them through again).
  critical?(): string[];
  // Optional (D1232): the tasks no restart may come between: in a turn (or a moment before one), or
  // resting on a job of their agent's; on any computer, wherever the session is kept. A turn whose session outlives
  // the restart (D1100, D1103) still loses the call to Ducter's tools it is in. asking: not in it any more, a turn that
  // has waited 12 hours for a person's answer to a permission question; its computer ("local": here), one entry each.
  cut?(): { turn: string[]; background: string[]; asking: string[] };
  holdCritical?(why: string | undefined): void;
  // Optional (D156): while an AI agent's updater runs on this machine, a session on it waits to start.
  holdHarness?(harness: string, on: boolean): void;
  // Optional (D156): park idle sessions on this harness before/after an in-place update so the next
  // turn resumes on the new copy instead of reusing a stale process. device: a worker's id; absent: this computer.
  parkHarness?(harness: string, device?: string): Promise<void>;
  // Optional (D214): the opened task's workbench, on the computer that holds its working copy.
  // A refusal rejects with { code: WbError }. said: ports the task's own output named (the home
  // reads the Log); exclude: ports never offered (Ducter's own). A write or a revert is the
  // user's own change: the task hears of it with its next turn.
  workbench?(taskId: string, req: import("./workbench.ts").WbRequest, o?: { said?: number[]; exclude?: number[]; simSaid?: boolean }): Promise<import("./workbench.ts").WbAnswer>;
  // Optional (D534): the task's agent's own commands and skills in its place (HarnessPort.inventory
  // with the task's folder), for the / list in its composer. Undefined when it can't say.
  // partial (#295): the read couldn't run yet (the place isn't provisioned, or the computer is
  // away): show what the registry fixes, but never keep it as the answer.
  native?(taskId: string): Promise<{ harness: string; commands?: NativeEntry[]; skills?: NativeEntry[]; partial?: true; live?: true } | undefined>;
  // Optional (D782): the commands the task's live session announced itself when it started
  // (Claude Code's system/init slash_commands), at once and without a process: names only (the
  // catalog read gives the descriptions). Undefined with no session open or nothing announced.
  announced?(taskId: string): { harness: string; commands?: NativeEntry[] } | undefined;
  // Optional (D534): an agent's own skills or commands in a folder on the home (the person's own,
  // for the partner's / list), through the runner's harness port.
  inventory?(harness: string, kind: "commands" | "skills", cwd: string): Promise<NativeEntry[] | undefined>;
  // Optional (#295): one agent's skills or commands in a folder on another computer of this home,
  // for the New task composer's / (Where + Who): the worker's own inventory, read there.
  nativeOn?(harness: string, kind: "commands" | "skills", device: string, cwd: string): Promise<NativeEntry[] | undefined>;
  // Optional (D214): where a task's page is reached from the home: "here" (this machine's
  // loopback), or a fetch that carries the request to its worker. undefined: no such task.
  pageRoute?(taskId: string): { here: true } | { here: false; fetch(a: { port: number; method: string; path: string; headers: [string, string][]; body?: string }): Promise<{ status: number; headers: [string, string][]; body: string }> } | undefined;
  // Optional (D356): a file a link in a task's or the partner's words points at, read on the
  // computer the task works on from its own folders (D206's shown rules) and kept in the home's
  // media for the viewer. taskId: the task the link was shown in (a hint; the path decides).
  // Throws an Error whose `code` is a FileOpenError.
  fileOpen?(path: string, taskId?: string, /** D1221: only this task's own folders, no other task's. */ only?: boolean): Promise<import("./media.ts").MediaRef>;
  /** D1094: files the words name, brought to the home before anybody taps them: only those on another computer, small ones, one after the other. */
  filesAhead?(paths: string[], taskId?: string): Promise<void>;
}

export function createRunnerSignature(_core: CoreApi): Runner {
  throw new Error("signature only: runner exports createRunner(core: CoreApi): Runner");
}

// ---------- partner ----------

export interface Partner {
  // Called by core for: user_msg, report (done/failed/needs_input), decision_resolved, waiter fired.
  /** D1224: the home is stopping: nothing new starts, and a turn cut off from here on is left for the next start. */
  stop?(): void;
  /** D1232: in a turn, or about to be. */
  atWork?(): boolean;
  onTrigger(e: LogEvent): void; // must not block; queues and coalesces (principle 6)
  // Optional (D156): close an idle session running on this harness (or mark a busy one to drop
  // before its next turn) when the agent is updated in place on this computer.
  dropIdleHarness?(harness: string): Promise<void>;
}

export function createPartnerSignature(_core: CoreApi, _runner: Runner): Partner {
  throw new Error("signature only: partner exports createPartner(core: CoreApi, runner: Runner): Partner");
}

/** D193: what the partner's phone_call tool reaches (core/src/phone.ts). */
export interface PhonePort {
  available(): { connectionId: string; provider: string } | undefined;
  draft(req: DraftRequest, o: { lang: LangTag; callId?: string; answers?: string }): Promise<DraftResult>;
  answer(text: string, callId?: string): { ok: true } | { ok: false; error: string };
  cancel(callId: string, by: "owner" | "ducter"): Promise<boolean>;
  block(number: string, why?: string): { ok: true; number: string } | { ok: false; error: string };
  /** D215: how a call the user made themselves from a call sheet went, in their words (reached false: nobody answered). */
  result(callId: string, outcome: string, reached?: boolean): { ok: true } | { ok: false; error: string };
  get(callId: string): CallBody | undefined;
  calls(): (CallBody & { updatedAt: string })[];
}

/** D395: task_open's pre-flight answer: the place to open in (checked, replaced, or a clone first), or what to tell the model. */
export type PreflightResult =
  | { ok: true; place: Place; how?: "given" | "named" | "rule" | "prefer" | "found" | "clone"; computer?: string; repo?: string; /** A line Ducter says itself (the clone). */ said?: string; /** D476: the person's word on where this work runs, kept on the task. */ bound?: import("./index.ts").TaskBound }
  | { ok: false; error: string };

/** D395: where a repository task works, resolved by code from the repository (core/src/repo-where.ts). */
/**
 * #371: a repo task's move that would leave work behind: the computer it leaves couldn't push its
 * branch, and origin has it at `sha`. ahead: that computer holds commits origin hasn't (known);
 * unknown: it can't be reached, so whether it does isn't known; uncommitted: changes no commit holds.
 */
export interface MoveBehind {
  branch: string;
  sha: string;
  from: string;
  why: string;
  ahead?: true;
  unknown?: true;
  uncommitted?: true;
}

export interface PlacesPort {
  /**
   * Before a task exists: a repository place is checked (there, a git repository, that origin),
   * replaced by the resolver's answer when it isn't, or planned as a clone; a place that can't be
   * fixed is an error the partner can act on. remote: the repository the work is on (the partner's
   * place.remote, the to-do it took, an address in the words).
   */
  preflight(a: {
    place: Place;
    remote?: string;
    texts: string[];
    userTexts: string[];
    /** D477: the person's word on where this work runs, as the partner recorded it (computer names): held on this task and whatever replaces it. */
    where?: { on?: string; only?: boolean; not?: string[] };
    /** D477: the task this one opens again (a rethink): its recorded word on where carries over. */
    replaces?: string;
    /** D538: what the task needs (heavy work and the person's placement rules are checked against the computer). */
    needs?: TaskNeeds;
  }): Promise<PreflightResult>;
  /** D120's early open: a place on this computer that is that repository now (read at once, no git). */
  quick(place: Place, remote?: string): boolean;
  /** Why a task couldn't start and the fixes, in the task's language (the runner asks before it marks it failed). */
  cantStart(taskId: string, p: { why: import("./index.ts").CantStart["why"]; path: string; device: string; /** D1127: its download broke off. */ download?: boolean; /** D1127: git couldn't make its working copy. */ copy?: boolean; /** #363: it had run and couldn't carry on (没能接着做). */ resume?: boolean }): Promise<import("./index.ts").CantStart & { line: string }>;
  /** 再试一次 / 在 X 上做 / 拉一份到这里 on a task that couldn't start: the place it starts in now. */
  replan(taskId: string, how: { action: "reopen" | "start_at" | "clone_here" | "clear_lock"; device?: string }, by?: "ducter" | "person"): Promise<{ ok: true; place: Place } | { ok: false; message: string }>;
  /**
   * #371: a repository task moving to another computer (the person's Go): its repository there, found
   * by its origin (that computer's copy, or a clone planned there), never by the path it had on the
   * computer it leaves (a Windows path means nothing on a Mac). undefined: its origin isn't known.
   */
  moveTarget?(taskId: string, device: string): Promise<{ ok: true; place: Place } | { ok: false; message: string } | undefined>;
  /** D1127: the home's own copy of the repository at this address, the one to use, when it has any. */
  ownCopy?(address: string): Promise<{ path: string; defaultBranch?: string } | undefined>;
  /** D476: the person's word on where this task's work runs (its own words, and the task it carries on). */
  boundOf?(taskId: string): import("./index.ts").TaskBound | undefined;
  /** D476: a computer's name, for words (its device id; "local" for the home). */
  nameOf?(device: string): string;
}
