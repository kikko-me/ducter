// fw_candidates v0 (D89, design/focus-window.md "Choosing a body"): who could do a task, best
// first, with a reason each. Deterministic: hard filters (installed, signed in, 用它做事 / Use it
// for tasks, the partner's reserve, a model picked), then the person's rules, then the shipped
// tier table, then the limit left. A pin (the partner's or the person's choice) wins over all of
// it unless a hard filter says no, and then the move is said, never silent.
//
// D157 (design/where.md §4): where is part of who. With two or more computers the ranking is over
// (computer × agent × model): hard filters (the task's needs, then the agent's own), then rows
// that can start now over rows that wait, then the person's word (a computer they named, a rule),
// then the least access that does the job, then a computer that doesn't sleep for long work, then
// continuity, then the agent's own rank, then the home. One reason says why that computer.
import { directOnly, HARNESSES, HARNESS_IDS, harnessName, isHarnessId, isWorkKind, PARTNER_RESERVE, tasksDevice, tasksOn, type BodyWhy, type Candidate, type CandidateBlock, type DeviceHarness, type DeviceView, type HarnessId, type KindDefault, type Place, type RuleView, type Settings, type TaskNeeds, type WhereBlock, type WhereWhy, type WorkKind } from "@ducter/protocol";
import { HARNESS_FACTS } from "@ducter/protocol/src/harness-facts.ts";
import { neverFor, placeRulesFor, ruleFor, rulesOut, type RuleWork } from "./rules.ts";
import { diskLow, diskShort, loadFull, roomFor, type CpuLook } from "@ducter/protocol/src/room.ts";
import type { NoAgent } from "@ducter/protocol/src/refusal.ts";

/** One AI agent and model, as the tier table knows it. smart: the strongest; fast: quick and light on the limit. */
interface Tier {
  harness: string;
  model?: string;
  kind: "smart" | "fast";
  /** Only when the home lists the model: pi's models depend on the providers it is signed in to. */
  listed?: true;
  /** The model in plain words, where its id isn't one (DeepSeek's provider/model ids). */
  label?: string;
  /** D372: the tier comes from this table (a named model), not a guess from the order of a list. */
  known?: true;
}

/**
 * The shipped tier table: curated data, refreshed with Ducter (no learned router). A harness
 * whose models aren't listed here runs on its own default model (one row, no model).
 * D177: DeepSeek's two official models, smart and fast, on DeepSeek Harness and on pi.
 */
const TIERS: Tier[] = [
  { harness: "claude-code", model: "opus", kind: "smart" },
  { harness: "claude-code", model: "sonnet", kind: "fast" },
  { harness: "codex", kind: "smart" },
  { harness: "deepseek-harness", model: "deepseek-official/deepseek-v4-pro", kind: "smart", label: "V4 Pro" },
  { harness: "deepseek-harness", model: "deepseek-official/deepseek-flash", kind: "fast", label: "Flash" },
  // D371: the same two on the DeepSeek account's route, as its listing names them when only the account is signed in.
  { harness: "deepseek-harness", model: "deepseek-account/deepseek-v4-pro", kind: "smart", listed: true, label: "V4 Pro" },
  { harness: "deepseek-harness", model: "deepseek-account/deepseek-flash", kind: "fast", listed: true, label: "Flash" },
  { harness: "pi", model: "deepseek/deepseek-v4-pro", kind: "smart", listed: true, label: "V4 Pro" },
  { harness: "pi", model: "deepseek/deepseek-flash", kind: "fast", listed: true, label: "Flash" },
  { harness: "pi", kind: "fast" },
];

/**
 * D157: one computer that runs tasks, as the ranking sees it (from the devices frame: computersOf).
 * sites: the sites Ducter's own browser there is signed in to (Signed-in sites, D151).
 */
export interface Computer {
  id: string;
  name: string;
  home: boolean;
  state: "awake" | "asleep" | "unreachable";
  alwaysOn: boolean;
  mac: boolean;
  harnesses: DeviceHarness[];
  web?: { on: boolean; /** Not there to be turned on (as against off by the person). */ cannot?: true; where?: "chrome" | "ducter"; /** The agents whose own Chrome tools are ready there; absent: not said. */ agents?: string[] };
  /** Seen signed in there. */
  sites?: string[];
  /** D1235: the person said so (or was there) and no task has seen it: good enough to start there as before, never to keep the offer back. */
  saidSites?: string[];
  /** D217: Ducter's phone is on here (用手机). */
  phone?: boolean;
  /** D235: 用电脑 / Use the computer is on here (with macOS's two switches). */
  computer?: boolean;
  /** D538: its memory as it measured it (bytes); absent: not known (a worker before D538), no opinion. */
  mem?: { total: number; free: number };
  /** D1216: its cores and load as it measured them; absent, or a load not known: no opinion. */
  cpu?: CpuLook;
  /** D1174: its disk is nearly full: another computer that can do the work comes first, under the person's own word. */
  diskLow?: true;
  /** D1303: nearly nothing left there, whatever Ducter cleared: heavy work goes elsewhere or waits. */
  diskShort?: true;
  /** D538: heavy tasks running or starting there now (the home counts them). */
  heavyNow?: number;
}

export { HEAVY_FREE, HEAVY_PER, heavySlots, roomFor } from "@ducter/protocol/src/resources.ts";

/** Whose Chrome tools are ready there: as it says, or, from an older Ducter, the one its detail names. */
const chromeAgents = (web: DeviceView["abilities"][number]): string[] | undefined =>
  web.where !== "chrome" ? undefined : web.agents ?? (web.detail === "codex" ? ["codex"] : web.detail === "claude" ? ["claude-code"] : undefined);

/** The computers that run tasks (the home and its workers), from the devices frame. */
export function computersOf(devices: DeviceView[], sites?: (deviceId: string) => string[], said?: (deviceId: string) => string[]): Computer[] {
  return devices
    .filter((d) => d.kind !== "phone")
    .map((d) => {
      const web = d.abilities.find((a) => a.id === "web");
      const phone = d.abilities.find((a) => a.id === "phone");
      const computer = d.abilities.find((a) => a.id === "computer");
      const mac = d.platform ? d.platform.startsWith("darwin") : d.kind !== "server";
      return {
        id: d.id,
        name: d.name,
        home: d.home,
        state: d.state,
        alwaysOn: d.alwaysOn ?? (d.kind === "server" || d.kind === "mini"),
        mac,
        // D820: each other account of an agent is its own row to rank (its own room).
        harnesses: d.accounts?.length ? [...d.harnesses, ...d.accounts] : d.harnesses,
        ...(web ? { web: { on: web.state === "on", ...(web.state === "unavailable" && web.reason !== "env_off" ? { cannot: true as const } : {}), ...(web.where ? { where: web.where } : {}), ...((a) => (a ? { agents: a } : {}))(chromeAgents(web)) } } : {}),
        ...(sites ? { sites: sites(d.id) } : {}),
        ...(said ? { saidSites: said(d.id) } : {}),
        ...(phone?.state === "on" && !phone.setup ? { phone: true } : {}),
        ...(computer?.state === "on" ? { computer: true } : {}),
        ...(d.resources && d.state === "awake" ? { mem: { total: d.resources.memTotal, free: d.resources.memFree }, cpu: { cores: d.resources.cores, ...(d.resources.load !== undefined ? { load: d.resources.load } : {}), ...(d.resources.load5 !== undefined ? { load5: d.resources.load5 } : {}) }, ...(diskLow(d.resources) ? { diskLow: true as const } : {}), ...(diskShort(d.resources) ? { diskShort: true as const } : {}) } : {}),
      };
    });
}

export interface CandidateInput {
  /** kind (D372): the kind of work, for the rules that name one and the built-in tier by kind. */
  work: RuleWork;
  /** The AI agents on the device the task runs on (one computer; the old input, kept for callers without computers). */
  harnesses?: DeviceHarness[];
  /** D157: every computer that runs tasks; the ranking is over (computer × agent × model). */
  computers?: Computer[];
  /** D157: what the task needs of its computer. */
  needs?: TaskNeeds;
  /** The task's place: a repo or folder fixes its computer. */
  place?: Place;
  /** D157: a computer the user named ("在 MacBook 上做"), by name or id. */
  pinDevice?: string;
  /** D510: newTasks, the person's New tasks start (where and who, preferred whenever they can do it). */
  settings: Pick<Settings, "brain" | "taskAccounts" | "newTasks">;
  /**
   * D770 (#361): the partner the task is for, when the person gave it its own task default
   * (PartnerInfo.taskAgent): after the person's word and their rules, before New tasks start.
   */
  partner?: { name: string; agent: string };
  /**
   * D770: a run nobody asked for in the moment (a routine's run, a Keep's round): an agent that
   * works only when the person asks (D594) can't take it (block direct_only).
   */
  unattended?: true;
  rules: RuleView[];
  /** Who does it now (the switch sheet marks it), and on which computer. */
  current?: { harness: string; model?: string; device?: string; uses?: "chrome" | "ducter" };
  /** D202: the New task card: every agent on every computer, an agent on another computer than the folder's included (one row each). */
  every?: true;
  /**
   * D785 (issue #371): an existing task the person may move (the Switch sheet, task_switch): a
   * repo goes to another computer through its pushed branch (E3), so other computers are offered; a
   * folder never moves (D142). Absent for new work: a repo's computer is where its copy is.
   */
  moves?: true;
}

/**
 * D868 (#469): whether this agent may take a task that reads web pages. An agent held
 * to D241 there always may; one marked `noWebTasks` (D416) only after the person's own opt-in on
 * its row (`settings.taskAccounts[harness].web === true`), so the default stays fail-closed.
 */
export function webAllowed(harness: string, s: CandidateInput["settings"]): boolean {
  if (!isHarnessId(harness) || !HARNESSES[harness].noWebTasks) return true;
  return s.taskAccounts?.[harness]?.web === true;
}

/**
 * Why this agent can't take a task on this computer (tasksDevice) now, if it can't. D1218: the one
 * door for Use it for tasks; `asIfOn`: what would stop it with that switch on.
 */
export function blockOf(h: DeviceHarness | undefined, s: CandidateInput["settings"], device: string, asIfOn?: true): CandidateBlock | undefined {
  if (!h || !h.installed) return "not_installed";
  // D549: there and maybe signed in, but it won't run as root, and Ducter runs as root there.
  if (h.trouble?.kind === "root") return "refuses_root";
  if (!h.loggedIn) return h.harness === "pi" ? "no_model" : "signed_out";
  // D820: an extra account has its own Use it for tasks beside its agent's.
  if (!asIfOn && isHarnessId(h.harness) && !tasksOn(s.taskAccounts, h.harness, h.slot, device)) return "off";
  // Tasks never eat the part of the partner's own account kept for its answers (an extra account
  // isn't the partner's: it thinks on the person's own sign-in).
  if (h.harness === s.brain.harness && !h.slot && h.allowance && h.allowance.left <= PARTNER_RESERVE) return "reserve";
  return undefined;
}

const rows = (h: DeviceHarness): Tier[] => {
  if (h.models?.length) {
    const known = TIERS.filter((t) => t.harness === h.harness && t.model);
    return h.models.map((m, i) => {
      const k = known.find((x) => x.model === m.id);
      return { harness: h.harness, model: m.id, kind: k?.kind ?? (i === 0 ? "smart" : "fast"), ...(k?.label ? { label: k.label } : {}), ...(k ? { known: true as const } : {}) };
    });
  }
  const own = TIERS.filter((t) => t.harness === h.harness && !t.listed).map((t) => (t.model ? { ...t, known: true as const } : t));
  return own.length ? own : [{ harness: h.harness, kind: "fast" }];
};

/**
 * D372: the kind of work, as the partner said it; else what its needs and place say (web pages,
 * a phone app: an errand; a repo: code); else none (ranked as before: the smartest first).
 */
export function kindOf(said: unknown, needs?: TaskNeeds, place?: Place): WorkKind | undefined {
  if (isWorkKind(said)) return said;
  if (place?.kind === "repo") return "code";
  if (needs?.browse || needs?.signedIn || needs?.buy || needs?.phone || place?.kind === "browser") return "errand";
  return undefined;
}

/**
 * D372: the built-in tier for a kind of work, before the plan and the limit left. Errands (booking,
 * comparing prices, forms, looking things up) go to a fast tier the table knows (Claude Code ·
 * Sonnet, DeepSeek Flash), so the smartest and its limit are kept for code; every other kind, and
 * a fast tier only guessed from a list's order, the smartest first (as before D372).
 */
function tierScore(t: Tier, kind: WorkKind | undefined): number {
  if (kind === "errand") return t.kind === "fast" && t.known ? 100 : t.kind === "smart" ? 75 : 50;
  return t.kind === "smart" ? 100 : 50;
}

/**
 * The models the partner may think with on an AI agent (D150): what the home's account lists,
 * else the tier table's models for it (Claude Code: Opus, Sonnet), kept to names the harness
 * facts know. None: it runs on its own default model.
 */
export function brainModelRows(harness: string, h: DeviceHarness | undefined): { id: string; label: string; kind: "smart" | "fast" }[] {
  const facts = isHarnessId(harness) ? HARNESS_FACTS[harness]?.models.value : undefined;
  const known = (id: string) => !facts || !Object.keys(facts).length || id in facts;
  const listed = h?.models?.length ? h.models : undefined;
  return rows(h ?? { harness, installed: true, loggedIn: true, canBePartner: true })
    .filter((t): t is Tier & { model: string } => !!t.model && known(t.model))
    .map((t) => ({ id: t.model, label: t.label || listed?.find((m) => m.id === t.model)?.label || t.model[0]!.toUpperCase() + t.model.slice(1), kind: t.kind }));
}

/** D390: what the tier table says of one named model (its kind and plain words), if it names it. */
export function tierOf(harness: string, model: string): { kind: "smart" | "fast"; label?: string } | undefined {
  const t = TIERS.find((x) => x.harness === harness && x.model === model);
  return t ? { kind: t.kind, ...(t.label ? { label: t.label } : {}) } : undefined;
}

const same = (a: { harness: string; model?: string }, b?: { harness: string; model?: string }) =>
  !!b && a.harness === b.harness && (a.model ?? "") === (b.model ?? "");

/** A computer named by name or id ("local" and "" are the home). */
const isComputer = (c: Computer, name: string | undefined) => {
  const n = (name ?? "").trim().toLowerCase();
  if (!n || n === "local") return c.home;
  return c.id.toLowerCase() === n || c.name.toLowerCase() === n;
};

/** What a computer can do for these needs: why not, or what it would use. */
function fit(c: Computer, needs: TaskNeeds | undefined, place: Place | undefined, moves?: true): { block?: WhereBlock; uses?: "chrome" | "ducter"; needsSignIn?: boolean } {
  // A folder lives on one computer and never moves (D142). A repo's new work runs where its copy
  // is; a task on it already moves through its pushed branch (E3, #371), so a move may go elsewhere.
  if (place && (place.kind === "folder" || (place.kind === "repo" && !moves)) && !isComputer(c, place.device)) return { block: "elsewhere" };
  if (needs?.app && !c.mac) return { block: "no_app" };
  // D217: work on an app on a phone runs where Ducter's phone is.
  if (needs?.phone && !c.phone) return { block: "no_phone" };
  const browses = !!(needs?.browse || needs?.signedIn || needs?.buy || place?.kind === "browser");
  if (!browses) return {};
  if (!c.web?.on) return { block: needs?.signedIn ? "no_chrome" : "no_browser" };
  // D436: buying or booking runs in Ducter's own browser there, never the person's Chrome (the stop and the pay gate are code only there).
  if (c.web.where === "chrome" && !needs?.buy) return { uses: "chrome" };
  // Ducter's own browser: the user's sign-ins only where they signed in there (D151); else they would sign in first.
  const site = needs?.site?.replace(/^www\./, "").toLowerCase();
  const signed = !!site && [...(c.sites ?? []), ...(c.saidSites ?? [])].some((s) => s === site || site.endsWith("." + s));
  return { uses: "ducter", ...(needs?.signedIn && !signed ? { needsSignIn: true } : {}) };
}

interface Row extends Candidate {
  /** Higher is better, compared step by step (design/where.md §4.3). */
  key: number[];
  comp: Computer;
  /** D372: the row's tier, as the table knows it. */
  tier: Tier;
  /**
   * D777 (issue #365): blocked only by its Use it for tasks switch: turned back on, it could
   * take this task (it can do the work, its computer fits, no rule rules it out).
   */
  offOnly?: true;
  /** D1218: off on this computer, while the agent may do tasks on another one it is ready on. */
  offHere?: true;
  /** D777 (#365): switched off, and it couldn't take this task with the switch on either: why not (said instead of "off"). */
  under?: CandidateBlock;
}

/**
 * Steps of the ranking, in order; the index into Row.key. D538: avoid (the person's 少放 rule for this
 * work) comes right after what it needs, so an avoided computer takes it only when no other can;
 * now includes room for heavy work; word includes a 多放 rule's computer; load (D1216) is heavy work's
 * other half of room, a computer with a core to give: under the person's word and what the work needs,
 * over the defaults, and never a wait; disk (D1174) is one not nearly full.
 */
const STEP = { ok: 0, avoid: 1, now: 2, word: 3, access: 4, load: 5, prefer: 6, disk: 7, keeps: 8, continuity: 9, agent: 10, home: 11 } as const;

/** D510: the ruleId a pick's why carries when the person's New tasks start set it. */
export const NEW_TASKS = "new_tasks";
/** D770: the ruleId a pick's why carries when the partner's own task default set it (text: the partner's name). */
export const PARTNER_TASKS = "partner_tasks";

/** Every (computer, agent, model) row, best first. */
function rank(inp: CandidateInput): { rows: Row[]; multi: boolean } {
  const comps: Computer[] = inp.computers ?? [{ id: "local", name: "", home: true, state: "awake", alwaysOn: false, mac: true, harnesses: inp.harnesses ?? [] }];
  const multi = (inp.computers?.length ?? 0) > 1;
  const rule = ruleFor(inp.rules, inp.work);
  // D372: "别用 Claude Code 订酒店": the rows a rule rules out for this work (a pin still may).
  const nevers = neverFor(inp.rules, inp.work);
  // D538: the person's placement rules for this work: 多放 and 少放 a computer, newest first.
  const places = placeRulesFor(inp.rules, inp.work, inp.needs, inp.place);
  // #781: 多放 rules for different computers never tie: the most specific, newest one counts most,
  // and the next ones less, so an older, broader rule still beats a computer no rule names.
  const prefers = places.filter((r) => !r.where?.avoid);
  const preferWeight = (r: (typeof places)[number] | undefined) => (r && !r.where?.avoid ? 1 - prefers.indexOf(r) / (prefers.length + 1) : 0);
  const all: Row[] = [];
  for (const c of comps) {
    const f = fit(c, inp.needs, inp.place, inp.moves);
    for (const h of c.harnesses) {
      // issue #343: an ACP agent plugin is a task agent too; its row says its own name.
      const builtin = isHarnessId(h.harness);
      const info = isHarnessId(h.harness) ? HARNESSES[h.harness] : undefined;
      if (builtin ? !info!.task : !h.acp) continue;
      // D206: a picture to make goes only to an agent that makes pictures. D416: web pages only to
      // an agent whose session can be held to the browser's rules (D241).
      const browses = browsing(inp);
      const work0 = (b: CandidateBlock | undefined) =>
        b ??
        (browses && !webAllowed(h.harness, inp.settings) ? ("no_web" as const) : undefined) ??
        f.block ??
        (inp.needs?.draw && !info?.draws ? ("no_draw" as const) : undefined) ??
        // D770: a run nobody asked for in the moment never goes to an agent that works only when asked (D594).
        (inp.unattended && directOnly(h.harness) ? ("direct_only" as const) : undefined);
      const blocked0 = work0(blockOf(h, inp.settings, tasksDevice(c)));
      // D777 (#365): what would stop it with its Use it for tasks switch on.
      const switchedOn = blocked0 === "off" ? work0(blockOf(h, inp.settings, tasksDevice(c), true)) : "off";
      const offHere = blocked0 === "off" && comps.some((x) => x !== c && x.harnesses.some((y) => y.harness === h.harness && y.installed && y.loggedIn && tasksOn(inp.settings.taskAccounts, y.harness, y.slot, tasksDevice(x))));
      for (const t of rows(h)) {
        const out = nevers.find((r) => rulesOut(r, t));
        const blocked = blocked0 ?? (out ? ("ruled_out" as const) : undefined);
        const offOnly = blocked0 === "off" && !switchedOn && !out;
        const under = blocked0 === "off" ? (switchedOn !== "off" ? switchedOn : undefined) ?? (out ? ("ruled_out" as const) : undefined) : undefined;
        const ruled = !!rule && rule.harness === t.harness && (!rule.model || rule.model === t.model);
        const left = h.allowance?.left;
        // D538: heavy work waits for room where there is none (the runner starts it when there is).
        const waits = c.state === "awake" ? (inp.needs?.heavy && !roomFor(c) ? ("room" as const) : undefined) : c.state;
        const pinned = !!inp.pinDevice && isComputer(c, inp.pinDevice);
        // D538: the newest placement rule for this computer says which way (a pin in the moment passes 少放).
        const placed = places.find((r) => isComputer(c, r.device));
        const avoided = !!placed?.where?.avoid && !pinned;
        // The person's word: their pin of a computer, then their rule (its agent, its computer; D538: a 多放 rule's).
        const word = (pinned ? 4 : 0) + (ruled ? 2 : 0) + (rule?.device && isComputer(c, rule.device) ? 1 : preferWeight(placed));
        // Least access that does the job: Ducter's own browser (signed in where needed) over the user's Chrome.
        // D235: work in a Mac app goes to a Mac where the person added 用电脑 / Use the computer.
        const access = f.uses === "ducter" && !f.needsSignIn ? 2 : f.uses === "chrome" ? 1 : inp.needs?.app && c.computer ? 1 : 0;
        // Strongest (D372: the tier for this kind of work); plan before pay-per-use; then the most
        // limit left (the agent's own rank, D89).
        // D416: an agent that is picked, never chosen, comes after every other one that can take it.
        // D868: an agent opted into web pages (it can't be held to D241 there) still
        // ranks after every agent that can on a browsing task; the person's own choice (a pin, a
        // rule, this partner's default, New tasks start) ranks above STEP.agent and wins.
        const heldLess = browses && info?.noWebTasks ? 500 : 0;
        const agent = tierScore(t, inp.work.kind) + (h.billing === "usage" ? -30 : 0) + (left ?? 0.5) * 20 - (info?.pickOnly ? 1000 : 0) - heldLess;
        // D510: New tasks start, under the person's word in the moment and their rules, and under
        // what the task needs (least access): their computer, then their agent. D770: this
        // partner's own task default comes before New tasks start's agent (its computer still holds).
        const nt = inp.settings.newTasks;
        const prefer = (nt?.where && isComputer(c, nt.where) ? 4 : 0) + (inp.partner && t.harness === inp.partner.agent ? 2 : 0) + (nt?.agent && t.harness === nt.agent ? 1 : 0);
        const key = [blocked ? 0 : 1, avoided ? 0 : 1, waits ? 0 : 1, word, access, inp.needs?.heavy && loadFull(c.cpu) ? 0 : 1, prefer, c.diskLow ? 0 : 1, inp.needs?.long && c.alwaysOn ? 1 : 0, inp.current?.device && isComputer(c, inp.current.device) ? 1 : 0, agent, c.home ? 1 : 0];
        const reason: Candidate["reason"] = ruled ? { kind: "rule", ruleId: rule!.id, text: rule!.text } : { kind: t.kind === "smart" ? "fit" : t.model ? "fast" : "left" };
        all.push({
          harness: t.harness,
          ...(t.model ? { model: t.model } : {}),
          // D820 (where.md §21): one of the agent's extra accounts here, its own room.
          ...(h.slot ? { account: h.slot } : {}),
          ...(h.who && c.harnesses.some((x) => x !== h && x.harness === h.harness) ? { who: h.who } : {}),
          reason,
          ...(left != null ? { left } : {}),
          ...(h.allowance?.resetsAt ? { resetsAt: h.allowance.resetsAt } : {}),
          ...(h.billing ? { billing: h.billing } : {}),
          ...(blocked ? { blocked } : {}),
          ...(multi ? { device: c.id, deviceName: c.name } : {}),
          // D1303: on somebody's only computer too, once its disk is nearly gone.
          ...((multi || (waits === "room" && c.diskShort)) && waits ? { waits } : {}),
          ...(f.uses ? { uses: f.uses } : {}),
          ...(f.needsSignIn ? { needsSignIn: true } : {}),
          // A plugin agent's picture input is only known once it negotiated; until then it is
          // never assumed (a picture's work waits for a session's own answer).
          ...(!info?.images ? { noImages: true as const } : {}),
          ...(h.name ? { name: h.name } : {}),
          ...(f.uses === "chrome" && inp.current && inp.current.uses !== "chrome" && (inp.current.uses || inp.place?.kind === "browser") ? { widens: true } : {}),
          key,
          comp: c,
          tier: t,
          ...(offOnly ? { offOnly: true as const } : {}),
          ...(offHere ? { offHere: true as const } : {}),
          ...(under ? { under } : {}),
        });
      }
    }
  }
  all.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i]! - a.key[i]!;
    return 0;
  });
  return { rows: all, multi };
}

const strip = ({ key: _k, comp: _c, tier: _t, offOnly: _o, offHere: _h, under: _u, ...c }: Row): Candidate => c;

/** D416: the task reads web pages (it browses, uses the person's sign-ins, buys, or its place is the browser). */
const browsing = (inp: Pick<CandidateInput, "needs" | "place">) => !!(inp.needs?.browse || inp.needs?.signedIn || inp.needs?.buy || inp.place?.kind === "browser");

/**
 * Everyone who could do this work, best first: the one doing it now, then others who can take it,
 * then (greyed) those who can't, with why. With two or more computers (D157) the rows say which
 * computer, and each computer keeps a few of its own so the sheet can group them.
 */
export function fwCandidates(inp: CandidateInput): Candidate[] {
  const { rows: all, multi } = rank(inp);
  const isCur = (c: Row) => same(c, inp.current) && (!multi || !inp.current?.device || isComputer(c.comp, inp.current.device));
  const cur = all.find(isCur);
  const perComp = new Map<string, number>();
  const free = inp.every ? all.filter((c) => !c.blocked && c !== cur) : all.filter((c) => !c.blocked && c !== cur && (perComp.set(c.comp.id, (perComp.get(c.comp.id) ?? 0) + 1).get(c.comp.id)! <= 3)).slice(0, multi ? 9 : 3);
  // A row whose only difference is a model of an agent already listed as blocked says nothing new.
  const seenBlocked = new Set<string>();
  const blocked = all.filter((c) => c.blocked && c !== cur && !seenBlocked.has(c.comp.id + c.harness) && seenBlocked.add(c.comp.id + c.harness)).slice(0, inp.every ? undefined : multi ? 6 : 3);
  return [...(cur ? [{ ...strip(cur), current: true, reason: { kind: "current" as const } }] : []), ...free.map(strip), ...blocked.map(strip)];
}

/** Why the first choice moved: a short limit, or whatever else stops it (said, never silent). */
function movedWhy(from: string, b: CandidateBlock, rule?: RuleView): BodyWhy {
  const r = rule ? { ruleId: rule.id, text: rule.text } : {};
  return b === "reserve" ? { kind: "limit", from, ...r } : { kind: "unavailable", from, blocked: b, ...r };
}

const DRAW_CAPABLE_WORDS = (() => {
  const names = HARNESS_IDS.filter((id) => HARNESSES[id].draws).map((id) => HARNESSES[id].name);
  if (!names.length) return "";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return ` (only ${list} can)`;
})();

const BLOCK_WORDS: Record<CandidateBlock, string> = {
  not_installed: "it isn't installed on that device",
  signed_out: "it isn't signed in",
  refuses_root: "it refuses to run as root, and Ducter runs as root on that computer (Ducter installed as an ordinary user there fixes it; another agent works now)",
  off: "Use it for tasks is off for it",
  reserve: "only the part of its limit kept for the partner is left",
  no_model: "no model is picked for it yet",
  offline: "its device can't be reached",
  ruled_out: "the user's rule says not to use it for this kind of work",
  direct_only: "it works only when the user asks, and this run is one Ducter starts by itself (a routine or a Keep)",
  no_browser: "no computer it is on can browse the web",
  no_chrome: "it needs the user's Chrome, and no computer it is on has it",
  no_app: "it needs a Mac app, and it isn't on a Mac",
  elsewhere: "the folder is on another computer",
  no_draw: `it can't make pictures${DRAW_CAPABLE_WORDS}`,
  no_web: "it can't keep the user's own setup out of web pages, and Work on web pages too is off for it in Settings › Your devices",
  no_phone: "it needs a phone, and none is set up yet: the user adds 用这台手机 / Use this phone on their Android phone (in the Ducter app there), or 用手机 / Use a phone on their Mac in 设备 / Devices (a one-time download of about 2.3 GB)",
};

/** The one line the New task card / `ducter task --agent` shows when the person's own pick can't run. */
/** D247: never the person's phone over adb, a cable or Developer options. */
const NO_ADB = "Never suggest adb, USB or wireless debugging, a cable or Developer options.";

/** D217, D247: what the partner hears when work needs a phone and none can serve it (no Android app connected). */
export const NO_PHONE = `no phone to work on yet: the user installs Ducter on their own Android phone (from this home's web page there), opens it, and adds 用这台手机 / Use this phone on that phone's card (one switch in Android, once); or on their Mac 用手机 / Use a phone (Ducter's own phone, a one-time download of about 2.3 GB). Tell the user that in one line; no task was opened. ${NO_ADB}`;

/**
 * D247: the line for work that needs a phone when none can serve it now. A paired Android phone
 * whose app isn't open (or is too old) is named, so the person knows the one thing to do; with no
 * Android phone at all, NO_PHONE. (A connected one never gets here: the task opens and its card
 * offers to turn 用这台手机 on.)
 */
export function noPhoneLine(clients: { name: string; platform: string; connected: boolean; handset?: { added: boolean; able: boolean; linked: boolean } }[] | undefined, which?: "mine" | "ducter" | "any"): string {
  if (which === "ducter") return DUCTER_NO_PHONE;
  const androids = (clients ?? []).filter((c) => /android/i.test(c.platform) || c.handset);
  const nm = (c: { name: string }) => c.name.replace(/\s*·\s*Ducter$/, "").trim() || "their Android phone";
  const old = androids.find((c) => c.handset?.linked && !c.handset.able);
  if (old) return `no phone to work on yet: the Ducter app on ${nm(old)} is too old for 用这台手机 / Use this phone. Tell the user in one line to update Ducter on ${nm(old)}, then ask again; no task was opened. ${NO_ADB}`;
  const away = androids.find((c) => c.handset?.added) ?? androids[0];
  if (away) return `no phone to work on yet: Ducter isn't open on ${nm(away)} right now. Tell the user in one line to open Ducter on ${nm(away)} and ask again${away.handset?.added ? "" : "; it then offers to turn on 用这台手机 / Use this phone there (one switch in Android, once)"}; no task was opened. ${NO_ADB}`;
  return which === "mine" ? MINE_NO_PHONE : NO_PHONE;
}

/** D251: work on the person's own phone, and no Android phone of theirs is paired. Ducter's phone never stands in by itself. */
export const MINE_NO_PHONE = `no phone of the user's to work on: Ducter works on their own Android phone through the Ducter app there (用这台手机 / Use this phone), and none is paired; iPhones can't be lent. Tell the user in one line: install Ducter on their Android phone (from this home's web page there) and add 用这台手机 there. Only if the work needs none of their apps or accounts, you may ask whether to do it on Ducter's own phone instead (then needs.phone "ducter"); never open it there by yourself. No task was opened. ${NO_ADB}`;

/** D251: work for Ducter's own phone (a clean one), and 用手机 isn't on any computer. */
export const DUCTER_NO_PHONE = `Ducter's own phone isn't set up yet: the user adds 用手机 / Use a phone on their Mac in 设备 / Devices (a one-time download of about 2.3 GB). Tell the user that in one line; no task was opened. ${NO_ADB}`;

export function pinProblem(harness: string, b: CandidateBlock, offOn?: string): string {
  return `${harnessName(harness)} can't take this task: ${BLOCK_WORDS[b]}${b === "off" && offOn ? ` on ${offOn}` : ""}. Pick another AI agent, or fix that first.`;
}

function activeBlocked<T extends { blocked?: CandidateBlock }>(rows: T[]): T[] {
  return rows.filter((r) => r.blocked !== "not_installed" && r.blocked !== "signed_out" && r.blocked !== "no_model");
}

function blockReason(blocked?: CandidateBlock): string {
  return blocked ? BLOCK_WORDS[blocked] : "can't do what this task needs there";
}

/**
 * D777 (issue #365): the signed-in agents that only their Use it for tasks switch keeps from
 * this task, said as the one thing that brings it back (for a task that reads web pages, naming
 * that they can work on web pages). "" when there are none. offOn (D1218): the computers it is off
 * on, when that is only some of them: the switch to turn back on is in their card.
 */
function switchBackOn(names: string[], browses: boolean, alone: boolean, offOn: string[] = []): string {
  if (!names.length) return "";
  const list = (and: string) => (names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`);
  const can = browses ? "can work on web pages" : "could take it";
  const there = offOn.length ? ` on ${offOn.join(", ")}` : "";
  const where = offOn.length ? `Settings › Your devices${offOn.length === 1 ? ` › ${offOn[0]}` : ""}` : "Settings › Partner";
  // Alone: nothing else stands in the way, so the switch is the whole reason.
  if (alone) return `Use it for tasks is off${there} for ${list("and")}, which ${can}; turn it back on${there ? "" : ` for ${list("or")}`} in ${where}.`;
  return `${list("and")} ${can}${there}: turn Use it for tasks back on for ${list("or")} in ${where}.`;
}

type OffRow = { harness: string; offOnly?: true; offHere?: true; comp?: Pick<Computer, "name"> };
const offOnlyNames = (rows: OffRow[]) => [...new Set(rows.filter((r) => r.offOnly).map((r) => harnessName(r.harness)))];
/** D1218: the computers those switches are off on; none when they are off everywhere (Settings › Partner has that one). */
const offOnNames = (rows: OffRow[], pin?: string) => {
  const off = rows.filter((r) => r.offOnly);
  return off.some((r) => r.offHere) ? [...new Set(off.map((r) => pin ?? r.comp?.name ?? "").filter(Boolean))] : [];
};

/** D353: the computer the user named has no agent that can take the task (none signed in there, or each one blocked). */
export function devicePinProblem(c: Pick<Computer, "name">, rows0: (OffRow & { blocked?: CandidateBlock; under?: CandidateBlock })[], browses = false): string {
  return devicePinRefusal(c, rows0, browses).problem;
}

/** devicePinProblem's line for the partner, and (D777, #365) its facts for the person's line (protocol refusal.ts). */
export function devicePinRefusal(c: Pick<Computer, "name">, rows0: (OffRow & { blocked?: CandidateBlock; under?: CandidateBlock })[], browses = false): { problem: string; said: NoAgent } {
  // D777 (#365): an agent switched off that couldn't take it anyway is said by the deeper reason.
  const rows = rows0.map((r) => (r.under ? { ...r, blocked: r.under } : r));
  const active = activeBlocked(rows);
  const signedIn = active.length > 0;
  // D777 (#365): an agent kept off only by its switch is the fix to name, said once (not also
  // as a reason) and before "Tell the user", so the person reads it too.
  const offs = offOnlyNames(active);
  const offOn = offOnNames(active, c.name);
  const rest = offs.length ? active.filter((r) => !r.offOnly) : active;
  const back = switchBackOn(offs, browses, !rest.length, offOn);
  const why = !signedIn ? "no AI agent is signed in there yet." : rest.length ? `${[...new Map(rest.map((r) => [r.harness, r.blocked])).entries()].map(([h, b]) => `${harnessName(h)}: ${blockReason(b)}`).join("; ")}.` : "";
  const fix = back ? "turn that switch back on" : signedIn ? "fix that" : `sign in an AI agent on ${c.name} (for example run claude or codex in a terminal there)`;
  const said: NoAgent = {
    pin: c.name,
    ...(browses ? { web: true as const } : {}),
    ...(!signedIn ? { empty: "signed_in" as const } : {}),
    why: [...new Map(rest.map((r) => [r.harness, r.blocked])).entries()].map(([h, b]) => ({ agent: harnessName(h), ...(b ? { block: b } : {}) })),
    off: offs,
    ...(offOn.length ? { offOn } : {}),
  };
  return { problem: `${c.name} can't take this task: ${[why, back].filter(Boolean).join(" ")} No task was opened. Tell the user in one line: ${fix} and ask again, or say to do it on another computer.`, said };
}

const AGENT_WIDE_BLOCKS = new Set<CandidateBlock>(["no_web", "no_draw", "ruled_out"]);

export function noAgentProblem(inp: Omit<CandidateInput, "current">): string {
  return noAgentRefusal(inp).none;
}

/** noAgentProblem's line for the partner, and (D777, #365) its facts for the person's line (protocol refusal.ts). */
export function noAgentRefusal(inp: Omit<CandidateInput, "current">): { none: string; said: NoAgent } {
  const { rows: all, multi } = rank(inp);
  const web = browsing(inp) ? { web: true as const } : {};
  const uniq: Row[] = [];
  const seen = new Set<string>();
  for (const r of all) {
    const k = `${r.comp.id}\0${r.harness}`;
    if (!seen.has(k)) {
      seen.add(k);
      // D777 (#365): switched off and unable to take it anyway: said by the deeper reason.
      uniq.push(r.under ? { ...r, blocked: r.under } : r);
    }
  }
  const installed = uniq.filter((r) => r.blocked !== "not_installed");
  if (!installed.length) {
    return { none: "no AI agent can take this task right now (no AI agent is installed yet). Tell the user in one line and offer what would make one available.", said: { ...web, empty: "installed", why: [], off: [] } };
  }
  const active = activeBlocked(installed);
  if (!active.length) {
    return { none: "no AI agent can take this task right now (no AI agent is signed in yet). Tell the user in one line and offer what would make one available.", said: { ...web, empty: "signed_in", why: [], off: [] } };
  }
  // D777 (#365): the agents only their switch keeps from it, named once as the one thing to do
  // (before "Tell the user", so the person reads it too), not also as a reason.
  const offs = offOnlyNames(active);
  const offOn = offOnNames(active);
  // D1218: an agent that could take it but for its switch on one computer isn't also told by what the others lack.
  const fixable = new Set(active.filter((r) => r.offOnly).map((r) => r.harness));
  const rest = active.filter((r) => !fixable.has(r.harness));
  const back = switchBackOn(offs, browsing(inp), !rest.length, offOn);
  const groups = new Map<string, { harness: string; blocked?: CandidateBlock; devices: string[] }>();
  for (const r of rest) {
    const k = `${r.harness}\0${r.blocked ?? ""}`;
    let g = groups.get(k);
    if (!g) {
      g = { harness: r.harness, blocked: r.blocked, devices: [] };
      groups.set(k, g);
    }
    if (r.comp.name && !g.devices.includes(r.comp.name)) g.devices.push(r.comp.name);
  }
  const items = [...groups.values()].map(({ harness, blocked, devices }) => ({ agent: harnessName(harness), ...(blocked ? { block: blocked } : {}), ...(multi && devices.length && (!blocked || !AGENT_WIDE_BLOCKS.has(blocked)) ? { devices } : {}) }));
  const why = items.map(({ agent, block, devices }) => `${agent}${devices ? ` on ${devices.join(", ")}` : ""}: ${blockReason(block)}`).join("; ");
  const head = "no AI agent can take this task right now";
  return { none: `${why ? `${head} (${why}).${back ? ` ${back}` : ""}` : `${head}: ${back}`} Tell the user in one line and offer what would make one available.`, said: { ...web, why: items, off: offs, ...(offOn.length ? { offOn } : {}) } };
}

/**
 * D157: the one reason the top row is on its computer: the first step of the ranking that set it
 * apart from the best row on another computer (design/where.md §4.3). Undefined with one computer.
 */
function whereWhy(top: Row, all: Row[], inp: CandidateInput, rule: RuleView | undefined): WhereWhy | undefined {
  const c = top.comp;
  const needs = inp.needs;
  const uses: WhereWhy["uses"] = top.uses ?? (needs?.app ? "app" : undefined);
  const base = { device: c.name, ...(uses ? { uses } : {}), ...(uses === "app" && needs?.app ? { app: needs.app } : {}) };
  const other = all.find((r) => !r.blocked && r.comp.id !== c.id);
  if (!other) {
    // Nobody else can. Say what only this computer has.
    // D510: a repository placed on the computer New tasks start names (its copy there, or cloned there).
    const nt = inp.settings.newTasks;
    if (inp.place?.kind === "repo") {
      // D538: a repository placed here by the person's 多放 rule, or because another hadn't the room.
      const r = placeRulesFor(inp.rules, inp.work, needs, inp.place).find((x) => !x.where?.avoid && isComputer(c, x.device));
      if (r) return { ...base, kind: "you", ruleId: r.id, text: r.text };
      const short = needs?.heavy && roomFor(c) ? inp.computers?.find((x) => x.id !== c.id && x.state === "awake" && !roomFor(x)) : undefined;
      if (short) return { ...base, kind: short.diskShort ? "disk" : "room", other: short.name };
    }
    if (inp.place?.kind === "repo" && nt?.where && isComputer(c, nt.where)) return { ...base, kind: "you", ruleId: NEW_TASKS };
    if (inp.place?.kind === "repo") {
      // D1216: the same for load.
      const busy = needs?.heavy && !loadFull(c.cpu) ? inp.computers?.find((x) => x.id !== c.id && x.state === "awake" && loadFull(x.cpu)) : undefined;
      if (busy) return { ...base, kind: "busy", other: busy.name };
    }
    if (inp.place && (inp.place.kind === "repo" || inp.place.kind === "folder")) return { ...base, kind: "changes_here" };
    if (needs?.app) return { ...base, kind: "only_here", thing: "app", app: needs.app };
    if (needs?.phone) return { ...base, kind: "only_here", thing: "phone" };
    if (needs?.signedIn && top.uses === "chrome") return { ...base, kind: "signed_in", ...(needs.site ? { site: needs.site } : {}) };
    if (needs?.browse || needs?.signedIn) return { ...base, kind: "only_here", thing: top.uses === "chrome" ? "chrome" : "browser" };
    const elsewhere = all.some((r) => r.comp.id !== c.id && r.harness === top.harness && !r.blocked);
    if (!elsewhere && all.some((r) => r.comp.id !== c.id)) return { ...base, kind: "agent_here", agent: top.harness };
    return { ...base, kind: c.home ? "home" : "only_here", ...(c.home ? {} : { thing: "agent" as const, agent: top.harness }) };
  }
  const step = top.key.findIndex((v, i) => v !== other.key[i]);
  // D538: the person's placement rules for this work (多放 here, or 少放 the other one).
  const places = placeRulesFor(inp.rules, inp.work, needs, inp.place);
  switch (step) {
    case STEP.avoid: {
      const r = places.find((x) => x.where?.avoid && isComputer(other.comp, x.device));
      return r ? { ...base, kind: "you", ruleId: r.id, text: r.text } : { ...base, kind: "agent_here", agent: top.harness };
    }
    case STEP.now:
      // D538: the other computer is awake but hasn't the memory free for heavy work.
      if (other.waits === "room") return { ...base, kind: other.comp.diskShort ? "disk" : "room", other: other.comp.name };
      return { ...base, kind: "awake", other: other.comp.name };
    case STEP.word: {
      if (inp.pinDevice && isComputer(c, inp.pinDevice)) return { ...base, kind: "you" };
      if (rule?.device && isComputer(c, rule.device)) return { ...base, kind: "you", ruleId: rule.id, text: rule.text };
      const r = places.find((x) => !x.where?.avoid && isComputer(c, x.device));
      if (r) return { ...base, kind: "you", ruleId: r.id, text: r.text };
      return { ...base, kind: "agent_here", agent: top.harness };
    }
    case STEP.access:
      if (top.uses === "chrome") return { ...base, kind: "signed_in", ...(needs?.site ? { site: needs.site } : {}) };
      if (needs?.signedIn) return { ...base, kind: "signed_in", ...(needs.site ? { site: needs.site } : {}) };
      return { ...base, kind: "no_signin" };
    case STEP.load: // D1216
      return { ...base, kind: "busy", other: other.comp.name };
    case STEP.prefer:
      if (inp.settings.newTasks?.where && isComputer(c, inp.settings.newTasks.where)) return { ...base, kind: "you", ruleId: NEW_TASKS };
      return { ...base, kind: "agent_here", agent: top.harness };
    case STEP.disk: // D1174
      return { ...base, kind: "disk", other: other.comp.name };
    case STEP.keeps:
      return { ...base, kind: "always_on", other: other.comp.name };
    case STEP.continuity:
      return { ...base, kind: "changes_here" };
  }
  // An agent's own rank, or nothing at all, set them apart: the home is one hop fewer.
  const has = all.some((r) => r.comp.id !== c.id && r.harness === top.harness && !r.blocked);
  if (!has) return { ...base, kind: "agent_here", agent: top.harness };
  return { ...base, kind: c.home ? "home" : "always_on", ...(c.home ? {} : { other: other.comp.name }) };
}

/** The site a host belongs to, as Signed-in sites keep it (www. off, lower case). */
const siteKey = (s: string) => s.replace(/^www\./, "").toLowerCase();
const signedInto = (c: Computer, site: string) => (c.sites ?? []).some((s) => s === site || site.endsWith("." + s));

/**
 * D505: a task's browser needs the person signed in to a site, on a computer the person doesn't
 * sit at (a server home: no Chrome of theirs, and typing a password there would hand it to the
 * server). Where the step goes instead, if anywhere: another computer that is awake and browses
 * with the person's sessions already there. Least access first (where.md §4.3 step 4): Ducter's own
 * browser there already signed in to the site, then the person's own Chrome. Buying or booking
 * (D436) never goes to their Chrome: the stop and the pay gate are code only in Ducter's browser.
 * `asleep`: no awake computer can, and one that could is asleep (said, never waited on silently).
 * D1235: `missing`: a Mac is awake, but no agent there can use the person's Chrome;
 * `refused`: the site turned this computer's browser away, whatever is signed in there. Undefined:
 * nothing to carry it to; the sign-in card stays where the task is (D151).
 */
export function signInRoute(o: { computers: Computer[]; here: string | undefined; site: string; buy?: boolean; refused?: boolean }): { to: Computer; uses: "chrome" | "ducter" } | { asleep: Computer } | { missing: Computer } | undefined {
  const here = o.computers.find((c) => isComputer(c, o.here));
  // A Mac is where the person sits: signing in there stays on that Mac (today's card).
  if (!here || here.mac) return undefined;
  const site = siteKey(o.site);
  if (!site || (!o.refused && signedInto(here, site))) return undefined;
  const can = (c: Computer): "chrome" | "ducter" | undefined => {
    if (c.id === here.id || !c.web?.on) return undefined;
    if (signedInto(c, site)) return "ducter";
    if (!o.buy && c.mac && c.web.where === "chrome" && c.web.agents?.length !== 0) return "chrome";
    return undefined;
  };
  const rows = o.computers
    .map((c) => ({ c, uses: can(c) }))
    .filter((r): r is { c: Computer; uses: "chrome" | "ducter" } => !!r.uses)
    .sort((a, b) => (a.uses === b.uses ? 0 : a.uses === "ducter" ? -1 : 1));
  const awake = rows.find((r) => r.c.state === "awake");
  if (awake) return { to: awake.c, uses: awake.uses };
  const asleep = rows.find((r) => r.c.state === "asleep");
  if (asleep) return { asleep: asleep.c };
  if (o.buy) return undefined;
  // Web turned off there is the person's own choice, not something missing.
  const up = o.computers.find((c) => c.mac && c.id !== here.id && c.state === "awake" && (c.web?.on || c.web?.cannot));
  return up ? { missing: up } : undefined;
}

/** A pick: who, on which computer, and why. */
export interface BodyPick {
  harness: string;
  model?: string;
  /** D820: one of the agent's extra accounts on that computer (2, 3…). */
  account?: number;
  why: BodyWhy;
  /** D157: the computer (name; "local" for the home with one computer) and what it uses there. */
  device?: string;
  deviceId?: string;
  home?: boolean;
  waits?: "asleep" | "unreachable" | "room";
  uses?: "chrome" | "ducter";
  needsSignIn?: boolean;
  /** D157: the best row on another computer that can start now, when the pick waits (the ask's other choice). */
  now?: { device: string; deviceId: string; name: string; harness: string; model?: string; uses?: "chrome" | "ducter"; needsSignIn?: boolean };
}

/**
 * Who does a new task, on which computer, and why (the body_selected the card shows). pinned: a
 * choice in the moment, the partner's or the person's own (pinnedBy "you": the New task card,
 * `--agent`). The partner's pin or a rule that can't run moves to the next best, with why. The
 * person's own pick never moves silently: `problem` is the one line to show them. Undefined when
 * no AI agent can take it: the caller says so in one line.
 */
export function chooseBody(inp: Omit<CandidateInput, "current"> & { pinned?: { harness: string; model?: string }; pinnedBy?: "you" }): BodyPick | { problem: string; said?: NoAgent } | undefined {
  const { rows: all, multi } = rank(inp);
  // A computer the user named holds, even asleep: the task waits there (never moved silently).
  const named = inp.pinDevice ? all.filter((c) => !c.blocked && isComputer(c.comp, inp.pinDevice)) : [];
  // D353: a computer the user named where no agent can take it (a lent server with none signed
  // in): their one line, never a silent move to another computer.
  const there = inp.pinDevice ? inp.computers?.find((c) => isComputer(c, inp.pinDevice)) : undefined;
  if (there && !named.length) return devicePinRefusal(there, all.filter((r) => r.comp.id === there.id), browsing(inp));
  const ok = named.length ? named : all.filter((c) => !c.blocked);
  const rule = ruleFor(inp.rules, inp.work);
  const pick = (c: Row, why: BodyWhy): BodyPick => {
    const where = multi ? whereWhy(c, all, inp, rule) : undefined;
    // The one that can start now, for the ask (never one that widens access silently: the ask says so).
    const now = c.waits && !named.length ? all.find((r) => !r.blocked && !r.waits && r.comp.id !== c.comp.id) : undefined;
    return {
      harness: c.harness,
      ...(c.model ? { model: c.model } : {}),
      ...(c.account ? { account: c.account } : {}),
      why: where ? { ...why, where } : why,
      ...(multi ? { device: c.comp.home ? "local" : c.comp.name, deviceId: c.comp.id, home: c.comp.home } : {}),
      ...(c.waits ? { waits: c.waits } : {}),
      ...(c.uses ? { uses: c.uses } : {}),
      ...(c.needsSignIn ? { needsSignIn: true } : {}),
      ...(now ? { now: { device: now.comp.home ? "local" : now.comp.name, deviceId: now.comp.id, name: now.comp.name, harness: now.harness, ...(now.model ? { model: now.model } : {}), ...(now.uses ? { uses: now.uses } : {}), ...(now.needsSignIn ? { needsSignIn: true } : {}) } } : {}),
    };
  };
  if (inp.pinned) {
    // D353: when a computer is explicitly pinned, never let an agent pin escape to another computer.
    const pool = there ? all.filter((c) => c.comp.id === there.id) : all;
    const mine = pool.filter((c) => c.harness === inp.pinned!.harness);
    // D372: a pin in the moment ("这次就用 Claude Code") goes past a rule's never.
    const free = (c: Row) => !c.blocked || c.blocked === "ruled_out";
    // On the named computer, one that can start without a rule's never comes first.
    const usable = [...mine.filter((c) => free(c) && named.includes(c)), ...mine.filter(free)];
    const best = usable.find((c) => !inp.pinned!.model || c.model === inp.pinned!.model) ?? usable[0];
    if (best) {
      // D128: the user picked it on the New task card (or `ducter task --agent`): "…，是你选的".
      const why: BodyWhy = inp.pinnedBy === "you" ? { kind: "you" } : rule && rule.harness === inp.pinned.harness ? { kind: "rule", ruleId: rule.id, text: rule.text } : { kind: "partner" };
      const p = pick(best, why);
      // The pinned model rides along even when the tier table doesn't list it.
      return { ...p, ...(inp.pinned.model ? { model: inp.pinned.model } : {}) };
    }
    // D1218: what one switch would bring back is the reason, before what another computer lacks.
    const why = mine.find((c) => c.offOnly) ?? mine[0];
    const b = why?.blocked ?? "not_installed";
    if (inp.pinnedBy === "you") return { problem: pinProblem(inp.pinned.harness, b, why?.offHere && why.comp.name) };
    const next = ok[0];
    if (!next) return undefined;
    return pick(next, movedWhy(inp.pinned.harness, b));
  }
  if (rule) {
    const theirs = ok.filter((c) => c.harness === rule.harness);
    const mine = [...theirs.filter((c) => !rule.model || c.model === rule.model), ...theirs];
    if (mine[0]) return { ...pick(mine[0], { kind: "rule", ruleId: rule.id, text: rule.text }), ...(rule.model ? { model: rule.model } : {}) };
    const b = (all.find((c) => c.harness === rule.harness && c.offOnly) ?? all.find((c) => c.harness === rule.harness))?.blocked ?? "not_installed";
    const next = ok[0];
    if (!next) return undefined;
    return pick(next, movedWhy(rule.harness, b, rule));
  }
  let best = ok[0];
  if (!best) {
    // D372: only the person's own never rule stands in the way: say so, never run it silently.
    const out = all.filter((c) => c.blocked === "ruled_out");
    if (out.length && !all.some((c) => !c.blocked)) {
      const names = [...new Set(out.map((c) => harnessName(c.harness)))].join(", ");
      return { problem: `the user's rule says not to use ${names} for this kind of work, and no other AI agent can take it. No task was opened. Ask the user in one line whether to use ${names} this once (then open it with that harness), or wait.` };
    }
    return undefined;
  }
  // D157 (where.md §4.4): the best computer for the task is asleep, and another can start now.
  // Never ask between equal computers: the awake one just does it. When what the user would see
  // differs (other sign-ins; they'd sign in there first) or the awake one widens access (their
  // Chrome instead of Ducter's own browser), the pick waits by default and the ask offers now.
  const ideal = [...ok].sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) if (i !== STEP.now && a.key[i] !== b.key[i]) return b.key[i]! - a.key[i]!;
    return 0;
  })[0]!;
  if (multi && ideal.waits && ideal.comp.id !== best.comp.id && !best.waits) {
    const visible = !!best.needsSignIn || best.uses !== ideal.uses || (best.uses === "chrome" && ideal.uses !== "chrome");
    if (visible) best = ideal;
  }
  // D770: this partner's own task default, then New tasks start (D510): the task says whose default
  // it followed, and says it when that one couldn't take it here (D594's direct_only among the reasons).
  const own = inp.partner;
  const agent = own?.agent ?? inp.settings.newTasks?.agent;
  if (agent) {
    const by = own ? { ruleId: PARTNER_TASKS, text: own.name } : { ruleId: NEW_TASKS, text: harnessName(agent) };
    if (best.harness === agent) return pick(best, { kind: "rule", ...by });
    const b = all.find((c) => c.harness === agent && c.comp.id === best!.comp.id)?.blocked ?? all.find((c) => c.harness === agent)?.blocked ?? "not_installed";
    return pick(best, { ...movedWhy(agent, b), ...by });
  }
  // The brain's own account was the natural first choice but only its reserve is left: say it.
  const brain = best.comp.harnesses.find((x) => x.harness === inp.settings.brain.harness);
  if (best.harness !== inp.settings.brain.harness && brain && blockOf(brain, inp.settings, tasksDevice(best.comp)) === "reserve") {
    return pick(best, { kind: "limit", from: inp.settings.brain.harness });
  }
  // D372: an errand on a fast tier by the built-in default, with the smartest kept for harder work.
  const kind = inp.work.kind;
  if (kind === "errand" && best.tier.kind === "fast" && best.tier.known) {
    const smart = ok.find((c) => c.tier.kind === "smart" && c !== best);
    if (smart) return pick(best, { kind: "kind", work: kind, keeps: { harness: smart.harness, ...(smart.model ? { model: smart.model } : {}) } });
  }
  // The model the ranking chose goes with it, so the card says what runs (the runner may put
  // DUCTER_TASK_MODEL in its place for a default pick, and logs what it actually ran).
  return pick(best, { kind: "default" });
}

/**
 * D372 (the safety net): the smartest that can take this task now, other than the one on it: the
 * ranking as for code (the tier by kind left out), the rules' nevers kept.
 */
export function smartestFor(inp: CandidateInput & { current: { harness: string; model?: string; device?: string } }): { harness: string; model?: string } | undefined {
  const { work, ...rest } = inp;
  const { rows: all, multi } = rank({ ...rest, work: { title: work.title, ...(work.brief ? { brief: work.brief } : {}) } });
  const nevers = neverFor(inp.rules, work);
  // On the computer it is on: the retry carries on there, from its saved progress.
  const r = all.find((c) => !c.blocked && !c.waits && c.tier.kind === "smart" && !same(c, inp.current) && (!multi || isComputer(c.comp, inp.current.device)) && !nevers.some((n) => rulesOut(n, c)));
  return r ? { harness: r.harness, ...(r.model ? { model: r.model } : {}) } : undefined;
}

/**
 * D372: the built-in default per kind of work (no rules), for the Partner page: errands, and every
 * other kind. Empty when they are the same (one agent, no fast tier the table knows).
 */
export function kindDefaults(inp: Omit<CandidateInput, "work" | "rules">): KindDefault[] {
  const top = (kind: WorkKind) => {
    // D510: Ducter's own default, without New tasks start (the pane shows that apart).
    const p = chooseBody({ ...inp, settings: { brain: inp.settings.brain, ...(inp.settings.taskAccounts ? { taskAccounts: inp.settings.taskAccounts } : {}) }, work: { title: "", kind }, rules: [] });
    return p && !("problem" in p) ? { harness: p.harness, ...(p.model ? { model: p.model } : {}) } : undefined;
  };
  const errand = top("errand");
  const rest = top("code");
  if (!errand || !rest || same(errand, rest)) return [];
  return [
    { work: "errand", ...errand },
    { work: "rest", ...rest },
  ];
}
