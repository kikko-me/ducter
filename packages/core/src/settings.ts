// The partner's settings (D71): the Partner page and the phone's Settings sheet read and change
// them over the client socket. Each lives where it already lived, so the CLI and the phone's own
// endpoints keep working: the name in persona.json (read by every `ducter up`), notifications
// and quiet hours in push.json (push.ts), the rest in settings.json.
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, DecideBackendKind, MemCheckAnswer, MemDoneOp, MemDoneWhy, MemItem, MemItemPast, MemView, NewTasks, PeersSettings, QuietHours, Settings, SettingsPatch, TalkLanguage, TaskAccount } from "@ducter/protocol";
import { accountOfKey, cleanOn, moreAccounts, patchTaskAccount, DEFAULT_PROACTIVE_BUDGET, FIRST_MEETS, isFirstMeet, DEFAULT_AFTER_CHOICES, DEFAULT_PROACTIVE, HARNESSES, PROACTIVE_MODES, baseTag, inferLanguages, isHarnessId, normalizeTag, brainAfter, brainAtSite, type Brain, type KeyProvider, type PickedBy, type HarnessId, type LangTag, type ProactiveMode, type YourLanguages } from "@ducter/protocol";
import { agentIdOk } from "@ducter/protocol/src/harnesses.ts";
import type { LogStore, MemIdentity, SettingsApi } from "@ducter/protocol/src/internal.ts";
import { resolveWindows, type WindowsInput } from "@ducter/protocol/src/harness-facts.ts";
import type { PushStore } from "./push.ts";
import { geminiDecisionKeyStore } from "./gemini-decision.ts";
import { jevKeyStore } from "./jev.ts";

/** D1222: on for everybody once the replay against the author's real answers held (research/339). */
export const HANDED_GO_DEFAULT = true;

export const SETTINGS_FILE = "settings.json";
export const PERSONA_FILE = "persona.json";
const NOTED_SHOWN = 12;
const HIDDEN_MAX = 500;

/** D321: what the Mem glance does for the page's own rows (mem-glance.ts). */
export interface GlanceOps {
  forgot(id: string): void;
  fixed(id: string, title: string): void;
  /** D652: a corrected row is a new memory (the old one superseded): its id changes. */
  replaced(oldId: string, newId: string, title: string, kind?: MemItem["kind"]): void;
  find(q: string): Promise<MemItem[] | undefined>;
  /** D710: the cached past for one memory, when Mem answered it (mem-past.ts); absent in a fake. */
  past?(id: string): MemItemPast | undefined;
}

/** D652: what the partner's Mem client answers for one write, before it is said to the page. */
export type MemWriteResult = { ok: boolean; id?: string; reason?: string; why?: "missing" | "signed_out" | "off"; message?: string; left?: string; changed?: boolean };
/** D652: the page's answer for 改 / 忘掉: Mem took it, or why not in D590's three words. */
export type MemDoneResult = { ok: true; title?: string; id?: string } | { ok: false; why: MemDoneWhy };

interface SettingsFile {
  language?: TalkLanguage;
  memory?: boolean;
  defaultAfterMin?: number;
  /** D85: what the partner thinks with, and which accounts tasks may use. */
  brain?: Brain;
  /** D1224: who picked that agent and model (absent: kept by a Ducter from before this was). */
  brainBy?: PickedBy;
  taskAccounts?: Partial<Record<HarnessId, TaskAccount>>;
  /** D135: context windows, in tokens (env DUCTER_PARTNER_* / DUCTER_TASK_* override them). */
  windows?: WindowsInput;
  /** 记下了 lines forgotten here, by seq (Mem forgot them, or they are only hidden); D304: 想起了 lines too. */
  hidden?: number[];
  /** D304: 记下了 lines the person said are right (这周记下的), by seq. */
  confirmed?: number[];
  /** D304: 记下了 lines the person corrected, by seq: their words now. D710: a correction that
   *  superseded carries the memory that now holds the words (its shape: string, or {words, memoryId}). */
  corrected?: Record<string, string | { words: string; memoryId?: string }>;
  /** D708: 想起了 lines corrected in the conversation, by their seq: the corrected words and the
   *  memory that now holds them (a fix supersedes the old id, so the id changes). */
  recallFixed?: Record<string, { title: string; memoryId?: string }>;
  /** D329: 记下了 lines taken back with 撤销 / Undo, by seq. */
  undone?: number[];
  /** D148: update at night (off by default). */
  autoUpdate?: boolean;
  /** D165: when it notices something (D250: absent = never chosen = DEFAULT_PROACTIVE). */
  proactive?: ProactiveMode;
  /** D250: who set it (absent with a mode: set before D250, source unknown). */
  proactiveBy?: "chosen" | "keep_note";
  /** The model tokens one proactive source may spend in a month. 0: no limit. Absent: the 4M default. */
  proactiveBudget?: number;
  /** D170: who of the user's other agents may reach the partner; learned rules; muted senders. */
  peers?: PeersSettings;
  /** D297: hand a task to another signed-in agent at once when a usage limit runs out (off by default). */
  limitHandoff?: boolean;
  /** D846: Autos beyond D61 (standing yes, examples), each off unless turned on. */
  autos?: { examples?: boolean };
  /** D566: a finished task's reports and documents kept in Nowledge Mem by themselves. D918: absent = on (the default), kept only in the person's own Space; false = the person turned it off. */
  memFiles?: boolean;
  /** D822: the conversation's summaries go to Nowledge Mem for parts that close after this Log seq (the head when it was turned on); absent: off (the default). */
  memTalk?: { at: number };
  /** D822: memTalk's one offer: the 想起了 line it sits under (seq), "no" after 不用了, "done" once settled in Settings. */
  memTalkOffer?: number | "no" | "done";
  /** D905: Ducter's few lines in the person's Working Memory (off by default). */
  memToday?: boolean;
  /** D969, D1158: typed decision backend at the chat-app doors (off by default; keys are in their own files). */
  decide?: { jev?: boolean; backend?: DecideBackendKind };
  /** D1222: goes ahead inside what they handed over; absent: HANDED_GO_DEFAULT. */
  handedGo?: boolean;
  /** D965: 代你答 (absent: on). off: the person turned it off; since: when they last turned it on (the guard counts from there). */
  standIn?: { off?: true; since?: string };
  /** D298: false after 别再看了 / Stop looking: the first words never read the person's own agents' records. */
  localAgents?: boolean;
  /** D451: the first-time lines already met, on any device. */
  met?: string[];
  /** D505 (rev.): sites whose sign-ins go straight to the person's own Chrome on their Mac. */
  chromeSites?: string[];
  /** D510: 新任务默认 / New tasks start (where: "local" or a worker's id; agent: a harness id). */
  newTasks?: NewTasks;
  /** D204: the Ducter folder the person chose per computer (device id; "local" for the home). */
  folderPaths?: Record<string, string>;
  /** D750 (issue #340): 我用的语言 / Languages I write in, as the person chose them (absent: inferred). */
  languages?: string[];
  /** D750: the interface languages the person's apps said hello in, newest first (at most 3). */
  uiLocales?: string[];
}

/** How many of the person's messages say which languages they write in, and how many languages they may choose. */
const LANG_READ = 200;
const LANGS_MAX = 8;

/** D750: languages as kept: canonical tags, no repeats, at most LANGS_MAX; junk dropped. */
export function cleanLanguages(v: unknown): LangTag[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: LangTag[] = [];
  for (const x of v) {
    const t = typeof x === "string" ? normalizeTag(x) : undefined;
    if (t && !out.includes(t)) out.push(t);
  }
  return out.slice(0, LANGS_MAX);
}

/** A list of agent names as kept: trimmed, one line, at most 80 characters, 50 names, no repeats. */
const agentList = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().replace(/\s+/g, " ").slice(0, 80)).filter(Boolean))].slice(0, 50) : undefined;

/** One account's switch in one order, to tell a change from the same said again. */
const sorted = (a: TaskAccount) => [a.enabled, a.web === true, Object.entries(a.on ?? {}).sort(([x], [y]) => (x < y ? -1 : 1))];

/** Non-destructive read projection for taskAccounts: ignores malformed fields without mutating disk. */
function cleanTaskAccounts(raw: unknown): Partial<Record<HarnessId, TaskAccount>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Partial<Record<HarnessId, TaskAccount>> = {};
  let any = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as { enabled?: unknown; web?: unknown; on?: unknown };
    const enabled = typeof o.enabled === "boolean" ? o.enabled : true;
    const web = isHarnessId(k) && HARNESSES[k].noWebTasks && o.web === true;
    const on = cleanOn(o.on);
    if (typeof o.enabled !== "boolean" && !web && !on) continue;
    (out as Record<string, TaskAccount>)[k] = { enabled, ...(web ? { web: true } : {}), ...(on ? { on } : {}) };
    any = true;
  }
  return any ? out : undefined;
}

/** D510: a New tasks start value as kept: a computer id (one line, ≤ 64) and a harness that runs tasks. */
export function cleanNewTasks(v: unknown, allowAgent?: (id: string) => boolean): NewTasks {
  const o = (v && typeof v === "object" ? v : {}) as { where?: unknown; agent?: unknown; effort?: unknown };
  const where = typeof o.where === "string" ? o.where.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64) : "";
  const agent = typeof o.agent === "string" && (isHarnessId(o.agent) ? HARNESSES[o.agent].task : agentIdOk(o.agent) && !!allowAgent?.(o.agent)) ? o.agent : undefined;
  // D1063 (#771): one of the level words agents share; a model without it gets the nearest (loadout).
  const effort = typeof o.effort === "string" && NEW_TASK_EFFORTS.includes(o.effort) ? o.effort : undefined;
  return { ...(where ? { where } : {}), ...(agent ? { agent } : {}), ...(effort ? { effort } : {}) };
}

/** D1063: the levels New tasks start may hold (Settings offers low, medium, high). */
export const NEW_TASK_EFFORTS: readonly string[] = ["minimal", "low", "medium", "high", "xhigh", "max"];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** One line, no control characters, at most 24 characters (as cleanName in the CLI's firstrun.ts). */
export function cleanName(raw: string): string {
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, 24).join("");
}

export interface SettingsStore extends SettingsApi {
  view(): Promise<{ settings: Settings; mem: MemView }>;
  /** Applies a patch; unknown or invalid fields are ignored. Returns what changed. A mode in a patch is the person's choice (D250). */
  set(patch: SettingsPatch): string[];
  /** D298: may the first words look at this computer's AI agents' own records (on unless the person said no). */
  localAgents(): boolean;
  /** D750 (issue #340): an app said hello in this interface language; it counts among the person's languages. */
  sawLocale(tag: LangTag): void;
  setLocalAgents(on: boolean): void;
  /** D298: a pasted key's brain, only when nothing was chosen (the person's own choice stays). */
  brainFromKey(harness: HarnessId, model?: string): boolean;
  /**
   * D1224 (#980): the model the partner thinks with is gone at the provider: when it was
   * Ducter's own pick, the next one it would pick, set now. Undefined: it was the person's, or none is left.
   */
  modelGone(harness: string, model: string | undefined): string | undefined;
  /** D1224 (#980): a key that works, pasted because the partner's own key stopped: it thinks with this one from now on (the same agent keeps how hard it thinks). */
  brainToKey(harness: HarnessId, model?: string): void;
  /** D1224: a key for the other site of the same service was kept over the old one: the same model there. */
  brainToSite(provider: KeyProvider): boolean;
  /** D250: the mode set by Ducter for a reason the person gave (不再需要 to the morning note). */
  setProactive(mode: ProactiveMode, by: "chosen" | "keep_note"): void;
  /** D295: the glance at Mem itself (mem-glance.ts), read on each view. */
  setGlance(fn: () => MemView["glance"], ops?: GlanceOps): void;
  /** D375: Mem's own health on the home (memory on and Mem connected), cached by its reader. */
  setHealth(fn: () => MemView["health"], searched?: (ok: boolean) => void): void;
  /** D1264: Mem answers and is in trouble itself, as last seen. */
  memTrouble?(): boolean;
  /** D465: what Nowledge Mem would like settled, and the rules on (mem-check.ts), read on each view. */
  setCheck(fn: () => MemView["check"], answer: (id: string, answer: MemCheckAnswer) => Promise<boolean>, undo?: (seq: number) => Promise<boolean>): void;
  /** D961: Undo on two memories the partner settled (the mem_settled event's seq); true when Mem took it. */
  undoMem(seq: number): Promise<boolean>;
  /** D465: settle one of Mem's asks; true when Mem took it. */
  answerMem(id: string, answer: MemCheckAnswer): Promise<boolean>;
  /** D321: Settings › 记忆's own rows, by Mem's id: forget one in Mem; fix its words in Mem. True when Mem did. */
  forgetMem(id: string): Promise<MemDoneResult>;
  /** D652: the corrected words replace the old memory by id (new memory + `m supersede`), same kind. */
  fixMem(id: string, title: string, kind?: MemItem["kind"]): Promise<MemDoneResult>;
  /** D708: the same correction, from the 想起了 line at seq: the corrected words follow that line on
   *  every client, and 忘掉 afterwards names the memory that now holds them. */
  fixRecall(seq: number, title: string, kind?: MemItem["kind"]): Promise<MemDoneResult>;
  /** D652: the partner's Mem client's own supersede, so the page's 改 retires a memory by id, whoever wrote it. */
  setReplacer(fn: (id: string, title: string, kind?: MemItem["kind"]) => Promise<MemWriteResult>): void;
  /** D652: Mem's feedback verb, once its nmem has one (`m feedback`); the intent is Logged either way. */
  setFeedback(fn: (id: string, note?: string) => Promise<boolean>): void;
  /** D321: search Mem for the page (titles only); undefined when Mem didn't answer. */
  findMem(q: string): Promise<MemItem[] | undefined>;
  /** Forgets one noted line (D304: or one 想起了 line's memory): in Mem when possible, else hidden here. */
  forget(seq: number): Promise<"mem" | "hidden" | undefined>;
  /** D329: 撤销 / Undo on a Noted line: true when the save was taken back (archived, or out of the outbox). */
  undo(seq: number): Promise<boolean>;
  /** D669 (#4): an undo Mem refused, by the Noted line's seq (the tap's and the spoken one). */
  onUndoFailed(fn: (seq: number) => void): () => void;
  setMemHooks(h: Parameters<NonNullable<import("@ducter/protocol/src/internal.ts").SettingsApi["setMemHooks"]>>[0]): void;
  memChanged(): void;
  /** D304: how many lines it noted in the 7 days before `at` that are still there (0 with memory off). */
  learnedThisWeek(at: number): number;
  /** D304: the person said a noted line is right. */
  confirm(seq: number): boolean;
  /** D304: the person corrected a noted line's words: in Mem when it has the id ("mem"), else only here. */
  correct(seq: number, title: string): Promise<"mem" | "here" | undefined>;
  onChange(fn: () => void): () => void;
  /** The persona's Mem identity was bound (D141): clients show whose name its memories are under. */
  memIdentityChanged(): void;
  /** D205: the persona's Bridge connection changed (bridge-link.ts): every settings frame again. */
  bridgeChanged(): void;
  /** Mem answered "not installed or not connected" the last time it was asked (D169: then nothing about its plugin shows). */
  memMissing(): boolean;
  /** D918: the person set 做好的文件也存进 Nowledge Mem themselves (else it is on by default, own Space only). */
  memFilesChosen(): boolean;
  /** D566: the files kept in Mem and the last one that wasn't kept by itself (mem-files.ts), read on each view. */
  setFiles(fn: () => Pick<MemView, "files" | "fileTrouble" | "filesPlace">): void;
  /** D905: Ducter's lines in Working Memory (wm-section.ts), read on each view. */
  setToday(fn: () => MemView["today"]): void;
  /** D369: Mem's code when the partner's mailbox needs sorting out on Mem's side, else undefined. */
  bridgeTrouble(): { code: string } | undefined;
  /** A reversible decision's wait, from the setting. */
  defaultAfterMs(): number;
  /** D969, D1158: the decision port's active backend and keys (stored in their own 0600 files). */
  decideBackend(): DecideBackendKind;
  decideJev(): boolean;
  jevKey(): string | undefined;
  geminiDecideKey(): string | undefined;
  /** The user (or DUCTER_PARTNER_HARNESS) chose what the partner thinks with; else it's the default. */
  brainChosen(): boolean;
  /** D505 (rev.): 换过去 / Move it there on a site's first sign-in card: its sign-ins go straight to the person's Chrome from now on. */
  rememberChrome(site: string): void;
  /** D204: keeps the Ducter folder the person chose for a computer (the move itself is done before this). */
  setFolder(device: string, path: string): void;
}

export function openSettings(opts: {
  dataDir: string;
  log: LogStore;
  push: PushStore;
  persona: { name: string; identity: string; mem?: MemIdentity };
  /** DUCTER_MEMORY=off pins memory off for this run. */
  memoryPinnedOff?: boolean;
  /** DUCTER_PARTNER_HARNESS picks the brain until the user sets one (default process.env). */
  env?: Record<string, string | undefined>;
  /** D763 phase 2: optional validator allowing installed & consented custom ACP agent ids. */
  allowAgent?: (id: string) => boolean;
  /** D1022: whether this home makes quick calls at all (a chat app linked, or several partners): the row shows then. */
  decideUsed?: () => boolean;
  /** D1218: the computers that run tasks now ("local" and the workers' ids), for Use it for tasks per computer; undefined: not known yet. */
  taskComputers?: () => string[] | undefined;
}): SettingsStore {
  const path = join(opts.dataDir, SETTINGS_FILE);
  // D969, D1158: the person's own typed-decision keys, apart from settings.json. D1022: the
  // row (Settings › Partner › More, 小判断交给 / Quick calls go to) shows wherever quick calls are
  // made, Jev marked a preview until E3; DUCTER_DECIDE_JEV=1 still shows it anywhere, for that test.
  const jevKeys = jevKeyStore(opts.dataDir);
  const geminiKeys = geminiDecisionKeyStore(opts.dataDir);
  const jevOffered = () => (opts.env ?? process.env).DUCTER_DECIDE_JEV === "1" || (opts.decideUsed?.() ?? false);
  /** Who the file says makes the quick calls; `backend` is written only for Gemini (D1158). */
  const decideWanted = (): DecideBackendKind => data.decide?.backend ?? (data.decide?.jev ? "jev" : "model");
  const decideReady = (b: DecideBackendKind) => b === "model" || (b === "jev" ? jevKeys : b === "gemini" ? geminiKeys : undefined)?.has() === true;
  /** Who makes them now: a typed one without its key is the person's own model. */
  const decideBackend = (): DecideBackendKind => (decideReady(decideWanted()) ? decideWanted() : "model");
  let data: SettingsFile = {};
  if (existsSync(path)) {
    try {
      data = JSON.parse(readFileSync(path, "utf8")) as SettingsFile;
    } catch (err) {
      console.warn(`[settings] ${path} is unreadable; using the defaults:`, (err as Error).message);
    }
  }
  const save = () => {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  };
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((fn) => fn());
  /** D669 (#4): an undo Mem refused, by seq, so every client can say it in the failed ink. */
  const undoFailed = new Set<(seq: number) => void>();
  let forgetter: ((id: string) => Promise<MemWriteResult>) | undefined;
  let memHooks: Parameters<NonNullable<import("@ducter/protocol/src/internal.ts").SettingsApi["setMemHooks"]>>[0] | undefined;
  let glance: (() => MemView["glance"]) | undefined;
  let glanceOps: GlanceOps | undefined;
  let health: (() => MemView["health"]) | undefined;
  let searched: ((ok: boolean) => void) | undefined;
  let check: (() => MemView["check"]) | undefined;
  let files: (() => Pick<MemView, "files" | "fileTrouble" | "filesPlace">) | undefined;
  let today: (() => MemView["today"]) | undefined;
  let checkAnswer: ((id: string, answer: MemCheckAnswer) => Promise<boolean>) | undefined;
  let checkUndo: ((seq: number) => Promise<boolean>) | undefined;
  let memSeen: "connected" | "missing" | undefined;
  let bridgeTrouble: { code: string } | undefined; // D369: the partner's word, never saved
  // D135: checked once at start (env + file); a value out of range is said once, then its default runs.
  const windowsNow = () => resolveWindows(data.windows, opts.env ?? process.env);
  for (const p of windowsNow().problems) console.warn(`[settings] windows: ${p}`);

  // D750 (issue #340): the person's languages, inferred from the Log (so a restart reads the
  // same) and the interface's, kept until the Log or the locales move.
  // D952: read again only when the person said something on the channel (the only
  // words it reads), never on every event: settings are read on each event (D905's switch), and
  // a reading per event kept a big home's event loop busy.
  let langKey = "";
  let langVal: YourLanguages = { tags: [], by: "inferred" };
  let seenHead = -1;
  let saidAt = 0;
  const yourLanguages = (): YourLanguages => {
    const chosen = cleanLanguages(data.languages);
    if (chosen?.length) return { tags: chosen, by: "chosen" };
    const ui = data.uiLocales ?? [];
    try {
      const head = opts.log.head();
      if (head !== seenHead) {
        // One row: the newest thing the person said (cheap beside reading and detecting LANG_READ).
        saidAt = opts.log.read({ stream: "channel", kinds: ["user_msg"], limit: 1 })[0]?.seq ?? 0;
        seenHead = head;
      }
      const key = `${saidAt}|${ui.join(",")}`;
      if (key !== langKey) {
        // Oldest first, so a tie between two languages goes to the one written first.
        const texts = opts.log.read({ stream: "channel", kinds: ["user_msg"], limit: LANG_READ }).map((e) => (e.body as Bodies["user_msg"]).text ?? "");
        const { tags, heard } = inferLanguages(texts, ui);
        langKey = key;
        langVal = { tags, by: "inferred", ...(heard.length ? { heard } : {}) };
      }
    } catch {
      // The Log is closed (the home is stopping): the last reading stands; settings never throw for it.
    }
    return langVal;
  };
  const get = (): Settings => {
    const p = opts.push.settings();
    return {
      name: opts.persona.name,
      language: data.language ?? "auto",
      memory: !opts.memoryPinnedOff && data.memory !== false,
      ...(opts.memoryPinnedOff ? { memoryPinned: true } : {}),
      notify: !p.off,
      quiet: p.quiet,
      defaultAfterMin: data.defaultAfterMin ?? 30,
      brain: data.brain ?? defaultBrain(opts.env ?? process.env),
      ...((ta) => (ta ? { taskAccounts: ta } : {}))(cleanTaskAccounts(data.taskAccounts)),
      windows: windowsNow().windows,
      autoUpdate: data.autoUpdate === true,
      ...(data.limitHandoff ? { limitHandoff: true } : {}),
      ...(data.autos?.examples ? { autos: { examples: true } } : {}),
      ...(data.memFiles !== false ? { memFiles: true } : {}),
      ...(data.memTalk ? { memTalk: true } : {}),
      ...(data.memToday ? { memToday: true } : {}),
      ...(jevOffered() || decideWanted() !== "model" ? { decide: { jev: decideBackend() === "jev", key: jevKeys.has(), backend: decideBackend(), ...(geminiKeys.has() ? { geminiKey: true as const } : {}), offered: true as const } } : {}),
      handedGo: data.handedGo ?? HANDED_GO_DEFAULT,
      ...(data.standIn?.off || data.standIn?.since ? { standIn: { ...(data.standIn.off ? { off: true as const } : {}), ...(data.standIn.since ? { since: data.standIn.since } : {}) } } : {}),
      // D822: the offer only while it waits: switch off, memory on, never answered.
      ...(typeof data.memTalkOffer === "number" && !data.memTalk && !opts.memoryPinnedOff && data.memory !== false ? { memTalkOffer: data.memTalkOffer } : {}),
      ...((nt) => (nt.where || nt.agent || nt.effort ? { newTasks: nt } : {}))(cleanNewTasks(data.newTasks, opts.allowAgent)),
      // D451: always sent (a client reads its absence as a home too old to keep it).
      met: FIRST_MEETS.filter((m) => data.met?.includes(m)),
      // D250: never chosen is the default (proactive with a morning note), said as such.
      ...(data.proactive ? { proactive: data.proactive, ...(data.proactiveBy ? { proactiveBy: data.proactiveBy } : {}) } : { proactive: DEFAULT_PROACTIVE, proactiveBy: "default" as const }),
      // D729 (research/255 A): the effective month budget is always sent (a client reads the
      // absence of the row as a home too old to have it); 0 is the person's 不限.
      proactiveBudget: data.proactiveBudget ?? DEFAULT_PROACTIVE_BUDGET,
      // D332: one switch; a stored "team" (D170) reads as on. D334: 答应 per sender.
      peers: { reach: (data.peers?.reach as string) === "off" ? "off" : "own", trusted: data.peers?.trusted ?? [], muted: data.peers?.muted ?? [], ...(data.peers?.allowed?.length ? { allowed: data.peers.allowed } : {}), ...(data.peers?.knowledgeAsks ? { knowledgeAsks: true } : {}) },
      // D505 (rev.): only when there is one (Settings › 上网 lists them, each with 移除 / Remove).
      ...(data.chromeSites?.length ? { chromeSites: data.chromeSites } : {}),
      ...(data.folderPaths && Object.keys(data.folderPaths).length ? { folderPaths: data.folderPaths } : {}),
      languages: yourLanguages(),
    };
  };
  /** D170: a change to who may reach the partner, from a client or from the partner itself. */
  const setPeers = (p: Partial<PeersSettings> | undefined): boolean => {
    if (!p || typeof p !== "object") return false;
    const cur = get().peers!;
    const next: PeersSettings = {
      reach: p.reach === "off" ? "off" : p.reach === "own" || (p.reach as unknown) === "team" ? "own" : cur.reach,
      trusted: agentList(p.trusted) ?? cur.trusted,
      muted: agentList(p.muted) ?? cur.muted,
    };
    // D334: teammates' agents let through on their first message's card (kept only while there is one).
    const allowed = agentList(p.allowed) ?? cur.allowed ?? [];
    if (allowed.length) next.allowed = allowed;
    // D846: 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for you (off unless said).
    const ka = typeof p.knowledgeAsks === "boolean" ? p.knowledgeAsks : cur.knowledgeAsks;
    if (ka) next.knowledgeAsks = true;
    if (JSON.stringify(next) === JSON.stringify(cur)) return false;
    data.peers = next;
    return true;
  };

  const rename = (name: string) => {
    const old = opts.persona.name;
    if (!name || name === old) return false;
    opts.persona.name = name;
    // The identity names the partner; later sessions read the new one.
    opts.persona.identity = opts.persona.identity.split(old).join(name);
    const p = join(opts.dataDir, PERSONA_FILE);
    let prev: Record<string, unknown> = {};
    try {
      if (existsSync(p)) prev = JSON.parse(readFileSync(p, "utf8"));
    } catch {
      /* rewritten below */
    }
    const tmp = `${p}.tmp`;
    writeFileSync(tmp, JSON.stringify({ ...prev, name, askedAt: prev.askedAt ?? new Date().toISOString() }, null, 2) + "\n");
    renameSync(tmp, p);
    return true;
  };

  const noted = (): MemView["noted"] => {
    const hidden = new Set(data.hidden ?? []);
    const confirmed = new Set(data.confirmed ?? []);
    const events = opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 200 });
    const out: MemView["noted"] = [];
    for (let i = events.length - 1; i >= 0 && out.length < NOTED_SHOWN; i--) {
      const e = events[i]!;
      if (hidden.has(e.seq)) continue;
      const b = e.body as Bodies["memory_noted"];
      const c = data.corrected?.[String(e.seq)];
      // D710: a correction can supersede (the memory's id changes); the line is bound to the memory
      // that now holds its words, so its past (what it replaced) shows when Mem answers it.
      const fixed = typeof c === "string" ? c : c?.words;
      const memoryId = (typeof c === "object" && c?.memoryId ? c.memoryId : b.memoryId) as string | undefined;
      const past = fixed && memoryId ? glanceOps?.past?.(memoryId) : undefined;
      out.push({ seq: e.seq, title: fixed ?? b.title, at: e.ts, ...(memoryId ? { memoryId } : {}), ...(confirmed.has(e.seq) ? { confirmed: true } : {}), ...(fixed ? { corrected: true } : {}), ...(past ? { past } : {}) });
    }
    return out;
  };
  /** D304: the 想起了 lines forgotten (their seqs), so every client stops showing them. */
  const forgottenRecalls = (): number[] => {
    const hidden = new Set(data.hidden ?? []);
    if (!hidden.size) return [];
    return opts.log.read({ stream: "channel", kinds: ["memory_recalled"], limit: 500 }).filter((e) => hidden.has(e.seq)).map((e) => e.seq);
  };
  let corrector: ((id: string, title: string) => Promise<boolean>) | undefined;
  let replacer: ((id: string, title: string, kind?: MemItem["kind"]) => Promise<MemWriteResult>) | undefined;
  let feeder: ((id: string, note?: string) => Promise<boolean>) | undefined;
  /**
   * D652: Mem's own reason in D590's words, for the page's failed line. D764 (#354): a verb the
   * store lacks is `unsupported` and a correction's leftover copy `copy_left`, never "can't be reached".
   */
  const memWhy = (r: { reason?: string; why?: string; left?: string }): MemDoneWhy =>
    r.left ? "copy_left" : r.why === "signed_out" ? "signed_out" : r.why === "off" ? "off" : r.why === "missing" ? "missing" : r.reason === "unsupported" ? "unsupported" : r.reason === "unavailable" ? "unreachable" : "refused";
  /** D764 (#354): a Mem write that didn't take is logged in Mem's own words (the client clipped and scrubbed them). */
  const memFailed = (what: string, r: { reason?: string; message?: string; left?: string }) =>
    console.warn(`[settings] ${what} in Mem didn't take (${r.reason ?? "refused"}${r.left ? `, left ${r.left}` : ""}): ${r.message ?? "no words"}`);
  /** D652: tell Mem the recall was wrong when it can; the Log holds the intent either way. */
  const feedbackMem = async (id: string, op: MemDoneOp, note?: string) => {
    const sent = feeder ? await feeder(id, note).catch((err) => (console.warn("[settings] telling Mem a memory was wrong failed:", (err as Error).message), false)) : false;
    opts.log.append({ stream: "channel", origin: "system", kind: "memory_feedback", body: { memoryId: id, op, ...(note ? { note } : {}), sent } });
    return sent;
  };

  return {
    get,
    brainChosen: () => data.brain !== undefined || Boolean(envHarness((opts.env ?? process.env).DUCTER_PARTNER_HARNESS)),
    setForgetter(fn) {
      forgetter = fn;
    },
    setCorrector(fn) {
      corrector = fn;
    },
    setReplacer(fn) {
      replacer = fn;
    },
    setFeedback(fn) {
      feeder = fn;
    },
    setMemHooks(h) {
      memHooks = h;
    },
    memChanged: changed,
    onUndoFailed(fn) {
      undoFailed.add(fn);
      return () => undoFailed.delete(fn);
    },
    async undo(seq) {
      // D329: 撤销 / Undo on a Noted line, no question asked (it is the undo): archived in Mem, or
      // taken out of the outbox while it waits; a memory it replaced comes back.
      const e = opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 1000 }).find((x) => x.seq === seq);
      if (!e) return false;
      if ((data.undone ?? []).includes(seq)) return true;
      const noted = e.body as Bodies["memory_noted"];
      const ok = memHooks ? await memHooks.undo(noted).catch((err) => (console.warn("[settings] undoing in Mem failed:", (err as Error).message), false)) : false;
      if (!ok) {
        // D669 (#4): the Log keeps the intent, and a failed one is not replayed; every client
        // hears the seq so the Noted line says still noted in the failed ink.
        if (noted.memoryId) opts.log.append({ stream: "channel", origin: "system", kind: "memory_feedback", body: { memoryId: noted.memoryId, op: "forget", sent: false, failed: true } });
        for (const fn of undoFailed) fn(seq);
        return false;
      }
      data.undone = [...(data.undone ?? []), seq].slice(-HIDDEN_MAX);
      save();
      changed();
      return true;
    },
    memTrouble: () => health?.()?.issue === "trouble",
    setHealth(fn, sawSearch) {
      health = fn;
      searched = sawSearch;
    },
    memSearched: (ok) => searched?.(ok),
    setCheck(fn, answer, undo) {
      check = fn;
      checkAnswer = answer;
      checkUndo = undo;
    },
    async undoMem(seq) {
      if (!checkUndo || !Number.isSafeInteger(seq) || seq < 1) return false;
      return checkUndo(seq).catch((err) => (console.warn("[settings] undoing a Mem settle failed:", (err as Error).message), false));
    },
    async answerMem(id, answer) {
      if (!checkAnswer || !/^(rule:)?[A-Za-z0-9_.:-]{1,130}$/.test(id) || !["newer", "older", "both", "use", "not"].includes(answer)) return false;
      return checkAnswer(id, answer).catch((err) => (console.warn("[settings] answering Mem failed:", (err as Error).message), false));
    },
    setGlance(fn, ops) {
      glance = fn;
      glanceOps = ops;
    },
    async forgetMem(id) {
      if (!forgetter || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return { ok: false, why: forgetter ? "refused" : "missing" };
      const title = glance?.()?.about.find((x) => x.id === id)?.title;
      const r = await forgetter(id).catch((err) => (console.warn("[settings] forgetting in Mem failed:", (err as Error).message), { ok: false as const, reason: "unavailable" as const }));
      if (!r.ok) {
        memFailed("forgetting", r);
        return { ok: false, why: memWhy(r) };
      }
      glanceOps?.forgot(id);
      void feedbackMem(id, "forget");
      return { ok: true, ...(title ? { title } : {}) };
    },
    async fixMem(id, title, kind) {
      const words = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!words || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return { ok: false, why: "refused" };
      // D652: the replacement supersedes that id (a memory another tool wrote included). An
      // older partner's client has only `correct`, which edits in place; the result is still a
      // correction that sticks, just without the two-copy audit trail.
      if (replacer) {
        const r: MemWriteResult = await replacer(id, words, kind).catch((err) => (console.warn("[settings] fixing in Mem failed:", (err as Error).message), { ok: false as const, reason: "unavailable" as const }));
        if (!r.ok) {
          memFailed("fixing", r);
          // D764 (#354): the memory itself already reads the new words (only a leftover copy is
          // said), so the row shows them.
          if (r.changed) glanceOps?.fixed(id, words);
          return { ok: false, why: memWhy(r) };
        }
        // D764 (#354): corrected in place (a store with no supersede) keeps its id.
        if ((r.id ?? id) === id) glanceOps?.fixed(id, words);
        else glanceOps?.replaced(id, r.id!, words, kind);
        void feedbackMem(id, "fix", words);
        return { ok: true, title: words, ...(r.id ? { id: r.id } : {}) };
      }
      if (!corrector) return { ok: false, why: "missing" };
      const ok = await corrector(id, words).catch((err) => (console.warn("[settings] fixing in Mem failed:", (err as Error).message), false));
      if (!ok) return { ok: false, why: "refused" };
      glanceOps?.fixed(id, words);
      void feedbackMem(id, "fix", words);
      return { ok: true, title: words };
    },
    async fixRecall(seq, title, kind) {
      // D708: the 想起了 card's 改, with the Settings row's exact meaning (D652): a new memory of
      // the same kind supersedes the one the answer leaned on, whoever wrote it. The corrected
      // words are kept against the line's seq, so every client reads them after a reload and
      // 忘掉 / Forget names the memory that now holds them.
      const words = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!words) return { ok: false, why: "refused" };
      const e = opts.log.read({ stream: "channel", kinds: ["memory_recalled"], limit: 1000 }).find((x) => x.seq === seq);
      const b = e?.body as Bodies["memory_recalled"] | undefined;
      // D433: a past conversation with another tool is that tool's; there is no memory to correct.
      if (!b || b.thread) return { ok: false, why: "refused" };
      const id = data.recallFixed?.[String(seq)]?.memoryId ?? b.memoryId;
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return { ok: false, why: "refused" };
      const k = kind ?? (b.kind && ["preference", "decision", "fact", "other"].includes(b.kind) ? b.kind : undefined);
      const remember = (nextId?: string) => {
        data.recallFixed = { ...(data.recallFixed ?? {}), [String(seq)]: { title: words, ...(nextId ? { memoryId: nextId } : {}) } };
        const keys = Object.keys(data.recallFixed);
        for (const old of keys.slice(0, Math.max(0, keys.length - HIDDEN_MAX))) delete data.recallFixed[old];
        save();
        changed();
      };
      if (replacer) {
        const r: MemWriteResult = await replacer(id, words, k).catch((err) => (console.warn("[settings] fixing a recalled memory failed:", (err as Error).message), { ok: false as const, reason: "unavailable" as const }));
        if (!r.ok) {
          memFailed("fixing a recalled memory", r);
          if (r.changed) remember();
          return { ok: false, why: memWhy(r) };
        }
        remember(r.id);
        void feedbackMem(id, "fix", words);
        return { ok: true, title: words, ...(r.id ? { id: r.id } : {}) };
      }
      if (!corrector) return { ok: false, why: "missing" };
      const ok = await corrector(id, words).catch((err) => (console.warn("[settings] fixing a recalled memory failed:", (err as Error).message), false));
      if (!ok) return { ok: false, why: "refused" };
      remember();
      void feedbackMem(id, "fix", words);
      return { ok: true, title: words };
    },
    async findMem(q) {
      return glanceOps ? glanceOps.find(q) : undefined;
    },
    setBridgeTrouble(t) {
      if (t?.code === bridgeTrouble?.code) return;
      bridgeTrouble = t;
      changed();
    },
    bridgeTrouble: () => bridgeTrouble,
    setMemState(s) {
      if (s === memSeen) return;
      memSeen = s;
      changed();
    },
    setPeers(p) {
      if (!setPeers(p)) return;
      save();
      changed();
    },
    defaultAfterMs: () => get().defaultAfterMin * 60_000,
    decideBackend,
    decideJev: () => decideBackend() === "jev",
    jevKey: () => jevKeys.get(),
    geminiDecideKey: () => geminiKeys.get(),
    rememberChrome(site) {
      const s = site.trim().toLowerCase().slice(0, 200);
      const had = data.chromeSites ?? [];
      if (!s || had.includes(s)) return;
      data.chromeSites = [...had, s].slice(-200);
      save();
      changed();
    },
    // D204: the chosen Ducter folder per computer. The computer itself keeps the path too (its
    // data folder's folder.json), so a runner there finds it without the home; the env still wins.
    setFolder(device, path) {
      const dev = device.trim().slice(0, 64) || "local";
      const p = path.trim();
      if (!p) return;
      const next = { ...(data.folderPaths ?? {}), [dev]: p };
      if (JSON.stringify(next) === JSON.stringify(data.folderPaths ?? {})) return;
      data.folderPaths = next;
      save();
      changed();
    },
    // D822: memTalk is read only while memory itself is on (memory off sends nothing).
    memTalkFrom: () => (data.memTalk && !opts.memoryPinnedOff && data.memory !== false ? data.memTalk.at : undefined),
    // D822: the one offer goes under the first 想起了 line from another AI tool, and only while it
    // could matter (memory on, the switch off); once placed, answered or settled it never moves.
    offerMemTalk(seq) {
      if (data.memTalkOffer !== undefined || data.memTalk || opts.memoryPinnedOff || data.memory === false) return;
      data.memTalkOffer = seq;
      save();
      changed();
    },
    localAgents: () => data.localAgents !== false,
    sawLocale(tag) {
      const n = normalizeTag(tag);
      const t = n && baseTag(n); // the interface says a language, not a region
      if (!t || data.uiLocales?.[0] === t) return;
      data.uiLocales = [t, ...(data.uiLocales ?? []).filter((x) => x !== t)].slice(0, 3);
      save();
      if (!cleanLanguages(data.languages)?.length) changed();
    },
    setLocalAgents(on) {
      if ((data.localAgents !== false) === on) return;
      if (on) delete data.localAgents;
      else data.localAgents = false;
      save();
      changed();
    },
    brainFromKey(harness, model) {
      if (data.brain !== undefined || !HARNESSES[harness]?.partner) return false;
      data.brain = { harness, ...(model ? { model } : {}) };
      data.brainBy = "ducter";
      save();
      changed();
      return true;
    },
    modelGone(harness, model) {
      const next = brainAfter(data.brain, data.brainBy, harness, model);
      if (!next) return undefined;
      data.brain = next;
      data.brainBy = "ducter";
      save();
      changed();
      return next.model;
    },
    brainToSite(provider) {
      const next = brainAtSite(data.brain, provider);
      if (!next) return false;
      data.brain = next;
      save();
      changed();
      return true;
    },
    brainToKey(harness, model) {
      if (!HARNESSES[harness]?.partner) return;
      const effort = data.brain?.harness === harness ? data.brain.effort : undefined;
      data.brain = { harness, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
      data.brainBy = "ducter";
      save();
      changed();
    },
    memMissing: () => memSeen === "missing",
    memFilesChosen: () => typeof data.memFiles === "boolean",
    setFiles(fn) {
      files = fn;
    },
    setToday(fn) {
      today = fn;
    },
    async view() {
      const s = get();
      const state: MemView["state"] = !s.memory ? "off" : memSeen ?? (forgetter ? "connected" : "missing");
      // An identity Ducter enrolled carries the partner's name (kept in step on rename, D141).
      const m = opts.persona.mem;
      const keptUnder = state === "connected" && m ? (m.owned ? opts.persona.name : m.label || m.agentId) : undefined;
      const g = state !== "off" ? glance?.() : undefined;
      const h = state === "connected" ? health?.() : undefined;
      const c = state === "connected" ? check?.() : undefined;
      const fv = state !== "off" ? files?.() : undefined;
      const tv = state === "connected" ? today?.() : undefined;
      const forgotten = forgottenRecalls();
      const undone = data.undone ?? [];
      // D708: the 想起了 lines the person corrected in the conversation, newest first (their card
      // reads the corrected words, and 忘掉 / Forget names the memory that now holds them).
      // D710: the corrected memory's past (what it replaced), when Nowledge Mem answered it.
      const recallFixed = Object.entries(data.recallFixed ?? {})
        .map(([seq, v]) => {
          const past = v.memoryId ? glanceOps?.past?.(v.memoryId) : undefined;
          return { seq: Number(seq), title: v.title, ...(v.memoryId ? { memoryId: v.memoryId, ...(past ? { past } : {}) } : {}) };
        })
        .filter((v) => Number.isFinite(v.seq) && v.seq > 0)
        .sort((a, b) => b.seq - a.seq)
        .slice(0, HIDDEN_MAX);
      const keys = memHooks?.waiting() ?? new Set<string>();
      const waiting = keys.size ? opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 500 }).filter((x) => keys.has(String((x.body as Bodies["memory_noted"]).waiting ?? "")) && !undone.includes(x.seq)).map((x) => x.seq) : [];
      return { settings: s, mem: { state, noted: noted(), ...(forgotten.length ? { forgotten } : {}), ...(recallFixed.length ? { recallFixed } : {}), ...(undone.length ? { undone } : {}), ...(waiting.length ? { waiting } : {}), ...(keptUnder ? { keptUnder } : {}), ...(g ? { glance: g } : {}), ...(h ? { health: h } : {}), ...(c ? { check: c } : {}), ...(fv?.files && Object.keys(fv.files).length ? { files: fv.files } : {}), ...(fv?.fileTrouble ? { fileTrouble: fv.fileTrouble } : {}), ...(fv?.filesPlace && state === "connected" ? { filesPlace: fv.filesPlace } : {}), ...(tv && (tv.cant || tv.at) ? { today: tv } : {}) } };
    },
    set(patch) {
      const did: string[] = [];
      if (typeof patch.name === "string") {
        const n = cleanName(patch.name);
        if (rename(n)) did.push("name");
      }
      // D292: "auto" or any language, stored as its canonical tag (zh-TW → zh-Hant); junk is refused.
      const language: TalkLanguage | undefined = patch.language === "auto" ? "auto" : typeof patch.language === "string" ? normalizeTag(patch.language) : undefined;
      if (language) {
        if ((data.language ?? "auto") !== language) (data.language = language), did.push("language");
      }
      // D750 (issue #340): the person's languages as they chose them; [] goes back to inferring them.
      const langs = cleanLanguages(patch.languages);
      if (langs && langs.join(",") !== (cleanLanguages(data.languages) ?? []).join(",")) {
        if (langs.length) data.languages = langs;
        else delete data.languages;
        did.push("languages");
      }
      if (typeof patch.memory === "boolean" && !opts.memoryPinnedOff) {
        if ((data.memory !== false) !== patch.memory) (data.memory = patch.memory), did.push("memory");
      }
      // D250: a mode from a client is the person's choice, even the one already on (it settles a default).
      if (typeof patch.proactive === "string" && (PROACTIVE_MODES as readonly string[]).includes(patch.proactive) && (data.proactive !== patch.proactive || data.proactiveBy !== "chosen"))
        (data.proactive = patch.proactive), (data.proactiveBy = "chosen"), did.push("proactive");
      // The proactive month budget: 0 = no limit; anything at least a clean token value is kept as
      // sent (the settings row offers 2M/4M/8M/不限, the raise card D650's clean number).
      if (typeof patch.proactiveBudget === "number" && Number.isFinite(patch.proactiveBudget) && patch.proactiveBudget >= 0 && patch.proactiveBudget <= 1e12) {
        const v = Math.round(patch.proactiveBudget);
        // Unset and 4M are the same budget, but 0 (不限) must be stored, not read as "unset".
        if ((data.proactiveBudget ?? DEFAULT_PROACTIVE_BUDGET) !== v) (data.proactiveBudget = v), did.push("proactiveBudget");
      }
      if (typeof patch.autoUpdate === "boolean" && (data.autoUpdate === true) !== patch.autoUpdate) (data.autoUpdate = patch.autoUpdate), did.push("autoUpdate");
      if (typeof patch.limitHandoff === "boolean" && (data.limitHandoff === true) !== patch.limitHandoff) (data.limitHandoff = patch.limitHandoff), did.push("limitHandoff");
      // D846: Autos' examples switch; off leaves no row at all (D909 retired standingYes:
      // an older file's value is dropped at the next write).
      if (patch.autos && typeof patch.autos === "object" && typeof patch.autos.examples === "boolean") {
        const cur = data.autos ?? {};
        if (!!patch.autos.examples !== !!cur.examples || "standingYes" in cur) {
          if (patch.autos.examples) data.autos = { examples: true };
          else delete data.autos;
          did.push("autos");
        }
      }
      // D918: on by default; the person's own answer is kept either way (it is then theirs, not the default).
      if (typeof patch.memFiles === "boolean" && (data.memFiles !== false) !== patch.memFiles) (data.memFiles = patch.memFiles), did.push("memFiles");
      // D822: the switch keeps since when it is on (only parts frozen after that go: no backfill);
      // either answer settles the one offer, so it never comes back.
      if (typeof patch.memTalk === "boolean" && !!data.memTalk !== patch.memTalk) {
        if (patch.memTalk) data.memTalk = { at: opts.log.head() };
        else delete data.memTalk;
        if (data.memTalkOffer !== "no") data.memTalkOffer = "done";
        did.push("memTalk");
      }
      // D905: Ducter's lines in Working Memory, the person's own switch.
      if (typeof patch.memToday === "boolean" && (data.memToday === true) !== patch.memToday) {
        if (patch.memToday) data.memToday = true;
        else delete data.memToday;
        did.push("memToday");
      }
      // D969, D1158: keys go to their own 0600 files (never data, never the Log); "" clears one. Then who
      // makes the calls, from who made them before this patch: the asked one when its key is there (an
      // older client's `jev: false` only turns Jev off), else the same as before, else the person's own
      // model when that key just went. So a key saved alone never turns on a backend that was waiting
      // for it in an old file: the person's words go somewhere new only when they pick it.
      if (patch.decide && typeof patch.decide === "object") {
        const { key, geminiKey, backend, jev } = patch.decide;
        const was = decideBackend();
        if (typeof key === "string") jevKeys.set(key.trim().slice(0, 400) || undefined), did.push("decideKey");
        if (typeof geminiKey === "string") geminiKeys.set(geminiKey.trim().slice(0, 400) || undefined), did.push("decideGeminiKey");
        const asked = backend === "model" || backend === "jev" || backend === "gemini" ? backend : jev === true ? "jev" : jev === false && was === "jev" ? "model" : undefined;
        const next = asked && decideReady(asked) ? asked : decideReady(was) ? was : "model";
        // Kept as `jev` for Jev and the model, so an older Ducter reads the same file the same way.
        const kept = next === "gemini" ? { jev: false, backend: next } : { jev: next === "jev" };
        if (next !== decideWanted()) (data.decide = kept), did.push("decide");
      }
      if (typeof patch.handedGo === "boolean" && patch.handedGo !== (data.handedGo ?? HANDED_GO_DEFAULT)) (data.handedGo = patch.handedGo), did.push("handedGo");
      // D965: the person's own switch; turning it on again starts the guard's count afresh.
      if (patch.standIn && typeof patch.standIn === "object" && !!data.standIn?.off !== !!patch.standIn.off) {
        data.standIn = patch.standIn.off ? { off: true } : { since: new Date().toISOString() };
        did.push("standIn");
      }
      if (patch.memTalkDecline === true && data.memTalkOffer !== "no" && !data.memTalk) (data.memTalkOffer = "no"), did.push("memTalkOffer");
      // D510: New tasks start: the whole object as sent ({} clears it); junk fields are dropped.
      if (patch.newTasks && typeof patch.newTasks === "object") {
        const next = cleanNewTasks(patch.newTasks, opts.allowAgent);
        if (JSON.stringify(next) !== JSON.stringify(cleanNewTasks(data.newTasks ?? {}, opts.allowAgent))) {
          if (next.where || next.agent || next.effort) data.newTasks = next;
          else delete data.newTasks;
          did.push("newTasks");
        }
      }
      // D451: names are added, never removed by a patch; an empty list starts them all over.
      if (Array.isArray(patch.met)) {
        const had = data.met ?? [];
        const next = patch.met.length ? [...new Set([...had, ...patch.met.filter(isFirstMeet)])] : [];
        if (next.length !== had.length) (data.met = next), did.push("met");
      }
      if (setPeers(patch.peers as Partial<PeersSettings> | undefined)) did.push("peers");
      // D505 (rev.): a patch only takes sites out (移除 / Remove); only the card's Go adds one.
      if (Array.isArray(patch.chromeSites)) {
        const had = data.chromeSites ?? [];
        const keep = new Set(patch.chromeSites.filter((x): x is string => typeof x === "string").map((x) => x.trim().toLowerCase()));
        const next = had.filter((x) => keep.has(x));
        if (next.length !== had.length) {
          if (next.length) data.chromeSites = next;
          else delete data.chromeSites;
          did.push("chromeSites");
        }
      }
      if (typeof patch.defaultAfterMin === "number" && (DEFAULT_AFTER_CHOICES as readonly number[]).includes(patch.defaultAfterMin)) {
        if ((data.defaultAfterMin ?? 30) !== patch.defaultAfterMin) (data.defaultAfterMin = patch.defaultAfterMin), did.push("defaultAfterMin");
      }
      // The brain: only a harness that can be the partner (v1: Claude Code, Codex). A model names
      // one harness's catalog, so a new harness without a model starts on its own default.
      const b = patch.brain as Partial<Brain> | undefined;
      if (b && typeof b === "object" && isHarnessId(b.harness) && HARNESSES[b.harness].partner) {
        const model = typeof b.model === "string" && b.model.trim() ? b.model.trim().slice(0, 120) : undefined;
        // D536: and how hard it thinks (one of the model's own levels; a short id, else none).
        const effort = typeof b.effort === "string" && /^[a-z0-9_-]{1,20}$/i.test(b.effort.trim()) ? b.effort.trim() : undefined;
        const next: Brain = { harness: b.harness, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
        const cur = get().brain;
        // D1224: an agent or model named here is the person's pick, the same one too; only how hard it thinks leaves whose pick it was.
        if ((cur.harness !== next.harness || cur.model !== next.model || cur.effort === next.effort) && data.brainBy !== "you") {
          data.brainBy = "you";
          save();
        }
        if (cur.harness !== next.harness || cur.model !== next.model || cur.effort !== next.effort) (data.brain = next), did.push("brain");
      }
      const ta = patch.taskAccounts;
      if (ta && typeof ta === "object") {
        const merged = { ...(cleanTaskAccounts(data.taskAccounts) ?? {}) } as Record<string, TaskAccount | undefined>;
        let touched = false;
        for (const [k, v] of Object.entries(ta)) {
          // D820: an agent, or one of its extra accounts (`claude-code@2`).
          const { harness, slot } = accountOfKey(k);
          if (!isHarnessId(harness) || (slot && !moreAccounts(harness)) || !v || typeof v !== "object") continue;
          const { web, ...rest } = v;
          const prev = merged[k];
          const next = patchTaskAccount(prev, { ...rest, ...(typeof web === "boolean" && !slot && HARNESSES[harness].noWebTasks ? { web } : {}) }, opts.taskComputers?.());
          if (JSON.stringify(sorted(next)) === JSON.stringify(sorted(prev ?? { enabled: true }))) continue;
          merged[k] = next;
          touched = true;
        }
        if (touched) (data.taskAccounts = merged as typeof data.taskAccounts), did.push("taskAccounts");
      }
      // D135: only a whole, valid pair of windows is kept (no client sets it yet; settings.json does).
      const w = patch.windows as WindowsInput | undefined;
      if (w && typeof w === "object") {
        const next: WindowsInput = { partner: { ...data.windows?.partner, ...w.partner }, tasks: { ...data.windows?.tasks, ...w.tasks } };
        if (resolveWindows(next).problems.length === 0 && JSON.stringify(next) !== JSON.stringify(data.windows ?? {})) (data.windows = next), did.push("windows");
      }
      const push: Parameters<PushStore["setSettings"]>[0] = {};
      if (typeof patch.notify === "boolean" && !opts.push.settings().off !== patch.notify) (push.off = !patch.notify), did.push("notify");
      if (patch.quiet === null || (patch.quiet && typeof patch.quiet === "object")) {
        const q = parseQuiet(patch.quiet);
        if (q !== undefined) (push.quiet = q), did.push("quiet");
      }
      if (Object.keys(push).length) opts.push.setSettings(push);
      if (did.some((k) => k !== "name" && k !== "notify" && k !== "quiet")) save();
      if (did.length) changed();
      return did;
    },
    async forget(seq) {
      // D304: a 想起了 line forgets the memory it names, the same way.
      const e = opts.log.read({ stream: "channel", kinds: ["memory_noted", "memory_recalled"], limit: 1000 }).find((x) => x.seq === seq);
      if (!e) return undefined;
      const b = e.body as Bodies["memory_noted"] | Bodies["memory_recalled"];
      // D433: a line about a past conversation with another tool only leaves the list: that conversation is the tool's.
      // D708: a recalled line the person corrected forgets the memory that now holds the words (a fix superseded the old id).
      const id = "thread" in b && b.thread ? undefined : (data.recallFixed?.[String(seq)]?.memoryId ?? b.memoryId);
      let how: "mem" | "hidden" = "hidden";
      if (id && forgetter) {
        try {
          if ((await forgetter(id)).ok) how = "mem";
        } catch (err) {
          console.warn("[settings] forgetting in Mem failed:", (err as Error).message);
        }
      }
      data.hidden = [...(data.hidden ?? []).filter((s) => s !== seq), seq].slice(-HIDDEN_MAX);
      save();
      changed();
      return how;
    },
    learnedThisWeek(at) {
      if (!get().memory) return 0;
      const hidden = new Set([...(data.hidden ?? []), ...(data.undone ?? [])]); // D444: one taken back (别记这个) was not kept
      return opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 200 }).filter((e) => !hidden.has(e.seq) && at - Date.parse(e.ts) < 7 * 86_400_000 && Date.parse(e.ts) <= at).length;
    },
    confirm(seq) {
      if (!opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 500 }).some((x) => x.seq === seq)) return false;
      if ((data.confirmed ?? []).includes(seq)) return true;
      data.confirmed = [...(data.confirmed ?? []), seq].slice(-HIDDEN_MAX);
      save();
      changed();
      return true;
    },
    async correct(seq, title) {
      const words = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
      const e = opts.log.read({ stream: "channel", kinds: ["memory_noted"], limit: 500 }).find((x) => x.seq === seq);
      if (!e || !words) return undefined;
      const id = (e.body as Bodies["memory_noted"]).memoryId;
      let how: "mem" | "here" = "here";
      let memoryId: string | undefined;
      // D710: the week's 改 is the same correction that sticks as everywhere else (D652): when the
      // home's client can, a new memory of the same kind supersedes the old id (its words become
      // the one every AI tool reads, and the memory keeps its past); the older in-place edit is
      // the fallback. The line is bound to the memory that now holds its words.
      if (id && replacer) {
        const r = await replacer(id, words).catch((err) => (console.warn("[settings] replacing a noted memory failed:", (err as Error).message), { ok: false as const, reason: "unavailable" as const }));
        if (r.ok) {
          how = "mem";
          memoryId = r.id;
        }
      }
      if (how !== "mem" && id && corrector) {
        try {
          if (await corrector(id, words)) how = "mem";
        } catch (err) {
          console.warn("[settings] correcting in Mem failed:", (err as Error).message);
        }
      }
      // Mem refused or has no id: said honestly ("here"), and the line still reads their words.
      data.corrected = { ...(data.corrected ?? {}), [String(seq)]: memoryId ? { words, memoryId } : words };
      // A corrected line is one they looked at: right as it reads now.
      data.confirmed = [...(data.confirmed ?? []).filter((s) => s !== seq), seq].slice(-HIDDEN_MAX);
      save();
      changed();
      return how;
    },
    setProactive(mode, by) {
      if (!(PROACTIVE_MODES as readonly string[]).includes(mode) || (data.proactive === mode && data.proactiveBy === by)) return;
      data.proactive = mode;
      data.proactiveBy = by;
      save();
      changed();
    },
    memIdentityChanged: changed,
    bridgeChanged: changed,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

const envHarness = (v: string | undefined): HarnessId | undefined => (isHarnessId(v) && HARNESSES[v].partner ? v : undefined);

/** Claude Code + opus, unless DUCTER_PARTNER_HARNESS names another partner harness (its own default model). */
export function defaultBrain(env: Record<string, string | undefined>): Brain {
  const h = envHarness(env.DUCTER_PARTNER_HARNESS);
  return h && h !== "claude-code" ? { harness: h } : { harness: "claude-code", model: "opus" };
}

function parseQuiet(q: unknown): QuietHours | null | undefined {
  if (q === null) return null;
  if (!q || typeof q !== "object") return undefined;
  const { start, end, tz } = q as Record<string, unknown>;
  if (typeof start !== "string" || typeof end !== "string" || !HHMM.test(start) || !HHMM.test(end)) return undefined;
  let zone = typeof tz === "string" && tz ? tz : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  return { start, end, tz: zone };
}
