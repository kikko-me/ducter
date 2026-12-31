// Who does the tasks (D89): picks who does a new task (fw_candidates v0), lists who else could
// (换谁来做 / Switch who does it), moves a task when the person switches it, keeps 你的规则 / Your
// rules, and after two switches the same way asks the partner to offer a rule once.
import { moveRefusal, refuse, type Refusal } from "@ducter/protocol/src/refusals.ts";
import { NEW_TASK_EFFORTS } from "./settings.ts";
import type { Bodies, BodyWhy, Candidate, DeviceHarness, RuleView, KindDefault, LogEvent, MoveRefused, NewTasks, Place, TaskBound, TaskNeeds, WorkKind } from "@ducter/protocol";
import { allowedBy } from "./bound.ts";
import { HARNESSES, HARNESS_IDS, PARTNER_NAMED_HARNESS_IDS, harnessName, isHarnessId, isWorkKind, NO_LOOK_KIND, tasksOn, whichPhone, WORK_KINDS, taskAgentError, type HarnessId, type TaskAgentCheck, type TaskAgentId } from "@ducter/protocol";
import { effectiveBrain } from "./brain.ts";
import { resolveModel } from "@ducter/protocol/src/harness-facts.ts";
import type { BodyChoice, ComputerLoad, LogStore, MoveBehind, Runner } from "@ducter/protocol/src/internal.ts";
import { blockOf, chooseBody, computersOf, fwCandidates, kindDefaults, kindOf, noAgentRefusal, roomFor, signInRoute, smartestFor, type Computer, noPhoneLine } from "./candidates.ts";
import { loadFull, loadOver } from "@ducter/protocol/src/room.ts";
import { checkEffort, type ModelCatalog } from "./models.ts";

/** D395: the levels tried, in order, when the model doesn't offer the one asked for in words. */
const NEAR_EFFORT: Record<string, string[]> = { high: ["medium"], low: ["minimal", "medium"] };

/** D202: how long a task's open waits for the chosen model's effort levels it doesn't have yet. */
const EFFORT_CHECK_MS = 10_000;
import type { DevicesView } from "./devices.ts";
import type { CoreMcpHub } from "./mcp.ts";
import { taskStream, type CoreRegistry } from "./registry.ts";
import { tidyRules, neverFor, placeRulesFor, rulesOut, type RuleWork, type RulesStore } from "./rules.ts";
import type { SaidStore } from "./said.ts";
import type { SettingsStore } from "./settings.ts";
import type { Partners } from "./partners.ts";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import type { AccountUsage } from "@ducter/protocol";
import type { AgentLimit } from "./agent-limits.ts";
import { overReserve, sameModelRoutes } from "./routes.ts";

/** The agents that can have Chrome tools of their own (devices.ts). */
const CHROME_AGENTS = ["codex", "claude-code"];

/** A hidden channel note of a switch (clients skip job_status ids with this prefix). */
export const BODY_NOTE_PREFIX = "body_";
/** The note that wakes the partner to offer a rule (core.ts triggersPartner). */
export const RULE_HINT_SUFFIX = "_rule_hint";

export type { TaskAgentCheck } from "@ducter/protocol";

/**
 * The computer explicitly pinned for a place that can otherwise run anywhere.
 * - `kind: "none"`: `device` is optional (absent = auto), so any non-empty value including
 *   `"local"` is an explicit pin (e.g. a Keep/routine locked to the home computer).
 * - `kind: "browser"`: `device` is required in the Place schema and defaults to `"local"` when
 *   unspecified (`resolvePlace`), so `"local"` on a browser place is only a pin when `bound`
 *   explicitly names or restricts it.
 * - `kind: "repo" | "folder"`: fixed to its computer by `fit()` (`elsewhere`), not `pinDevice`.
 */
export function pinOf(place?: Place, bound?: TaskBound): string | undefined {
  if (place && (place.kind === "repo" || place.kind === "folder")) return undefined;
  if (bound?.only) return bound.only;
  const d = place?.device?.trim();
  if (place?.kind === "none") return d || bound?.named || undefined;
  if (d && d.toLowerCase() !== "local") return d;
  return bound?.named || undefined;
}

export interface Loadout {
  /** Who does a new task: the pick and why, "none" with a reason when nobody can, undefined without device info. */
  choose(work: { title: string; brief?: string; place?: Place; harness?: TaskAgentId; model?: string; effort?: string; by?: "you"; needs?: TaskNeeds; workKind?: WorkKind; /** D476: the person's word on where it runs */ bound?: TaskBound; /** D770: whose task it is (its own task default) */ persona?: string; /** D770: a run nobody asked for in the moment (a routine's, a Keep's) */ unattended?: true }): Promise<BodyChoice | { none: string } | undefined>;
  /** every (#371): every row, not the sheet's first few per computer (a move checks the one it names). */
  candidates(taskId: string, opts?: { every?: true }): Promise<Candidate[]>;
  /** D538: whether that computer ("local" the home) has room for heavy work now (a task waiting for room asks). */
  room(device: string): Promise<boolean>;
  /** D1216: this computer while it is overloaded, and which others are free for this task (BodyChooser.load). */
  load(taskId: string, device: string): Promise<ComputerLoad | undefined>;
  /** D538: heavy tasks at work or starting now, per computer ("local" the home). */
  heavyNow(): Map<string, number>;
  /** D128: who could do new work at this place, best first (the New task card's 谁来做 / Who does it).
   *  D157: with two or more computers, on every computer (anyComputer: a No folder card). */
  candidatesFor(work: { title: string; brief?: string; place?: Place; needs?: TaskNeeds }, opts?: { every?: true }): Promise<Candidate[]>;
  /** D157: the computers that run tasks, as the ranking sees them (undefined without device info). */
  computers(needs?: TaskNeeds): Promise<Computer[] | undefined>;
  /** 换到 X 接着做 / Continue on X; D157: on another computer (device: its id or name), the task moves there. */
  // effort (D282): the same agent with another model or effort keeps its native session.
  // by (D376): the partner moved it for the person's follow-up (the note says so); D503 "limit": Ducter moved it, same agent and model, off a used-up account; else the person did.
  // fromPushed (#371): the person's Go to move a repo task from its branch as origin has it (the computer it leaves can't push); `behind` asks for it.
  switchTask(taskId: string, harness: TaskAgentId, model: string | undefined, runner: Runner | undefined, device?: string, effort?: string, by?: "partner" | "limit", move?: { fromPushed?: boolean; /** The person started this move themselves: only their own doors say it (D1277). */ byPerson?: true }): Promise<{ ok: boolean; message?: string; behind?: MoveBehind; refused?: MoveRefused; /** D1159: the no as a code with its ways on. */ refusal?: Refusal }>;
  /**
   * D505: a task's browser asked for the person's sign-in to a site on a computer they don't sit at
   * (a server home). `to`: an awake computer already has that sign-in (Ducter's browser signed in
   * there, or their own Chrome); `move` carries the task there (call it after the tool answers).
   * `asleep`: one could, but it is asleep. Undefined: nowhere else; the sign-in card stays.
   */
  // D505 (rev.): move({ always }): the site (as remembered) is on the person's straight-to-Chrome list; the move line says so.
  signInElsewhere(taskId: string, site: string, runner: Runner | undefined, how?: { refused?: boolean }): Promise<{ to: string; uses: "chrome" | "ducter"; move(o?: { always?: string }): Promise<{ ok: boolean; message?: string }> } | { asleep: string } | { missing: string; signIn?: string } | undefined>;
  /** D372: the built-in default per kind of work on the home (the Partner page's rules list). */
  defaults(): Promise<KindDefault[]>;
  /**
   * D372 (the safety net): an errand on a fast tier failed or stalled: it carries on on the
   * smartest, once, by itself (said in the task). False when there is no smarter one to take it.
   */
  retry(taskId: string, how: { stalled?: boolean; summary?: string }, runner: Runner | undefined): Promise<{ ok: boolean; message?: string }>;
  /** The home stopped: devices reads after it are dropped quietly. */
  stop(): void;
}

const isHere = (c: Computer, place: Place) => ((d) => (d && d !== "local" ? c.id === d || c.name === d : c.home))("device" in place ? place.device : undefined);

export function createLoadout(o: {
  log: LogStore;
  tasks: CoreRegistry;
  settings: SettingsStore;
  rules: RulesStore;
  /** D379: who does which work, said by the person and never saved as a rule. */
  said?: SaidStore;
  devices: () => DevicesView | undefined;
  /** D157: the sites Ducter's own browser on a computer is signed in to. */
  sites?: (deviceId: string) => string[];
  /** D1235: and the ones the person only said so of. */
  saidSites?: (deviceId: string) => string[];
  /** D202: each agent's models on each computer, to check an effort against the chosen model. */
  models?: ModelCatalog;
  /** D238: the person's own phone is added (用这台手机): work on a phone app can run on any computer. */
  handset?: () => boolean;
  /** D247: the person's Android app is connected without 用这台手机: a phone task opens and its card offers to turn it on. */
  handsetOffer?: () => string | undefined;
  /** D503: the agent the partner thinks with and its account on the home as last read (no read here). */
  /** D503: the agent the partner thinks with and its account on the home as last read (no read here); D536: one per agent any partner thinks with. */
  reserve?: () => { harness: string; usage?: AccountUsage } | { harness: string; usage?: AccountUsage }[] | undefined;
  /** D503: every agent's limit per computer, as last known. */
  limitsNow?: () => AgentLimit[];
  /** D770 (#361): a partner's own task default (PartnerInfo.taskAgent) and its name; undefined: New tasks start. */
  partnerTasks?: (persona: string | undefined) => { name: string; agent: string } | undefined;
  /** D1085 (#771): a partner's own task effort; undefined: New tasks start's. */
  partnerEffort?: (persona: string | undefined) => string | undefined;
}): Loadout {
  /** Set at stop: a devices read still in flight (or begun after) is dropped quietly, not warned. */
  let stopped = false;
  /** A probe that fails must never stop a task from opening: no info, no opinion (said while the home runs). */
  const frameOf = (v: DevicesView) =>
    stopped ? Promise.resolve(undefined) : v.frame().catch((err) => (stopped || console.warn("[loadout] devices:", (err as Error).message), undefined));
  /** The paired clients (phones among them), from the last devices frame read. */
  let clients: Parameters<typeof noPhoneLine>[0];
  /** D157: every computer that runs tasks, from the devices frame. */
  /** D251: `phone` on each computer means "can serve this phone work": which phone the work needs decides it. */
  const computers = async (needs?: TaskNeeds): Promise<Computer[] | undefined> => {
    const v = o.devices();
    if (!v) return undefined;
    const f = await frameOf(v);
    if (!f) return undefined;
    clients = f.reach?.clients;
    // D538: each computer's heavy tasks at work or starting now, beside its measured memory.
    const heavy = heavyOn();
    const comps = computersOf(f.devices, o.sites, o.saidSites).map((c) => (heavy.get(c.id) ? { ...c, heavyNow: heavy.get(c.id)! } : c));
    const which = whichPhone(needs);
    // D251: Ducter's own phone only where it is on (用手机); the person's phone never stands in.
    if (which === "ducter") return comps;
    // D238: the tools drive the person's own phone from the home, wherever the task runs.
    if (o.handset?.()) return comps.map((c) => ({ ...c, phone: true }));
    // D251: their own phone: their Android app connected without 用这台手机 opens the task, and its
    // card offers to turn it on there, even where Ducter's phone could do it; else no computer can.
    if (which === "mine") return comps.map((c) => ({ ...c, phone: !!o.handsetOffer?.() }));
    // D247: no phone anywhere, but their Android app is here: the task opens, and offers it there.
    if (!comps.some((c) => c.phone) && o.handsetOffer?.()) return comps.map((c) => ({ ...c, phone: true }));
    return comps;
  };
  /**
   * D538: heavy tasks (the partner's needs.heavy, kept on the task's own task_open) at work or about
   * to start, per computer ("local" for the home). A task waiting for room isn't one of them.
   */
  const heavyOn = (): Map<string, number> => {
    const n = new Map<string, number>();
    for (const c of o.tasks.list?.() ?? []) {
      if (c.attention !== "working" && c.attention !== "queued") continue;
      const open = o.log.read({ stream: taskStream(c.taskId), kinds: ["task_open"], limit: 50 }).at(-1)?.body as Bodies["task_open"] | undefined;
      if (!open?.needs?.heavy) continue;
      const d = ("device" in c.place && c.place.device) || "local";
      n.set(d, (n.get(d) ?? 0) + 1);
    }
    return n;
  };
  /** The AI agents on the device a task runs on (home unless the place names a worker). */
  const harnessesFor = async (device?: string): Promise<DeviceHarness[] | undefined> => {
    const v = o.devices();
    if (!v) return undefined;
    const f = await frameOf(v);
    if (!f) return undefined;
    const d = !device || device === "local" ? f.devices.find((x) => x.home) : f.devices.find((x) => x.id === device || x.name === device);
    // A worker that doesn't say what it has: nothing to choose by, so no opinion (the runner decides).
    // D820: the agents' other accounts there rank as rows of their own.
    return d?.harnesses.length ? (d.accounts?.length ? [...d.harnesses, ...d.accounts] : d.harnesses) : undefined;
  };

  /** D202: the effort asked for, kept only when the chosen model on its computer offers it. */
  const withEffort = async <P extends { harness: string; model?: string; deviceId?: string }>(pick: P, effort: string): Promise<P & { effort?: string; effortDropped?: string }> => {
    const list = await o.models?.get(pick.deviceId ?? "local", pick.harness, EFFORT_CHECK_MS);
    const r = checkEffort(pick.harness, pick.model, effort, list);
    if (r.ok) return { ...pick, effort };
    // D395: "仔细" / "carefully" asks for high, "快速" for low: a model without exactly that level
    // takes the nearest one on its own side (never an extreme one: xhigh, max).
    const near = (NEAR_EFFORT[effort] ?? []).find((e) => checkEffort(pick.harness, pick.model, e, list).ok);
    return near ? { ...pick, effort: near } : { ...pick, effortDropped: `effort ${effort} was left out: ${r.why}` };
  };

  // D698 (#289): an explicit model the agent's own live list on that computer doesn't have is
  // refused with one clear line, never silently replaced by another. When no list was read (the
  // card showed Ducter's tier table), it is passed as said and the agent refuses an unknown one
  // at start, as task_switch does.
  const withModel = async (h: string, model: string, device?: string): Promise<string | "ok"> => {
    const list = await o.models?.get(device ?? "local", h, EFFORT_CHECK_MS);
    if (!list?.length) return "ok";
    if (list.some((m) => m.id === model)) return "ok";
    return `${harnessName(h)} has no model "${model}" there. It offers: ${list.map((m) => m.id).join(", ")}.`;
  };

  /** D479: the agent's id for a model said by its name; undefined when there is no list to read it against (passed as said). */
  const idOfModel = async (h: HarnessId, said: string, device: string | undefined): Promise<{ id: string } | { none: string } | undefined> => {
    const list = await o.models?.get(device ?? "local", h, EFFORT_CHECK_MS);
    if (!list?.length || list.some((m) => m.id === said)) return undefined;
    const r = resolveModel(h, said, list);
    if ("id" in r) return r;
    if ("ambiguous" in r) return { none: `"${said}" could be ${r.ambiguous.join(", ")} on ${harnessName(h)}. Ask the user which, in one line.` };
    return { none: `${harnessName(h)} has no model "${said}" there. It offers: ${r.none.join(", ")}.` };
  };

  /** D372: a task of this kind was put on a fast tier by the default before (the line was said). */
  const routedBefore = (work: WorkKind | undefined) =>
    o.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["body_selected"] }).some((e) => {
      const w = (e.body as Bodies["body_selected"]).why;
      return w.kind === "kind" && w.work === work;
    });

  /** The person's rules, and (D379) what they said and never saved that decides this kind of work now. */
  const rulesWith = (kind: WorkKind | undefined) => {
    const said = o.said?.rulesFor(kind) ?? [];
    return said.length ? [...o.rules.list(), ...said] : o.rules.list();
  };

  /**
   * D503: the partner's own account is left to the partner. A new task the ranking put on the home's
   * account the partner thinks with, while that account is down to its reserve (D89), goes to the same
   * agent and model signed in to another account elsewhere when there is one; else it stays.
   */
  const keepForPartner = async <P extends BodyChoice>(pick: P, work: Parameters<Loadout["choose"]>[0], comps: Computer[] | undefined): Promise<P> => {
    // D820: an extra account is never the partner's (it thinks on the person's own sign-in).
    if (pick.account) return pick;
    const rs = o.reserve?.();
    const r = (Array.isArray(rs) ? rs : rs ? [rs] : []).find((x) => x.harness === pick.harness);
    if (!r || !comps || comps.length < 2) return pick;
    const onHome = pick.home ?? (!pick.deviceId || comps.find((c) => c.id === pick.deviceId)?.home === true);
    if (!overReserve({ harness: pick.harness, partnerHarness: r.harness, onHome, usage: r.usage })) return pick;
    const candidates = await api.candidatesFor({ title: work.title, ...(work.brief ? { brief: work.brief } : {}), ...(work.place ? { place: work.place } : {}), ...(work.needs ? { needs: work.needs } : {}) }).catch(() => [] as Candidate[]);
    const home = comps.find((c) => c.home);
    const route = sameModelRoutes({ harness: pick.harness, ...(pick.model ? { model: pick.model } : {}), ...(home ? { from: home.id } : {}), computers: comps, candidates, limits: o.limitsNow?.() ?? [], now: Date.now() })[0];
    if (!route) return pick;
    return { ...pick, device: route.deviceName, deviceId: route.device, home: false };
  };

  const api: Loadout = {
    computers,
    heavyNow: () => heavyOn(),

    async room(device) {
      const comps = await computers();
      const c = comps?.find((x) => x.id === device || (device === "local" && x.home));
      // Gone from the frame, or no frame at all: no opinion; the task starts and its computer says.
      return !c || (c.state === "awake" && roomFor(c));
    },

    async load(taskId, device) {
      const comps = await computers();
      const c = comps?.find((x) => x.id === device || (device === "local" && x.home));
      if (!comps || !c || c.state !== "awake" || !loadOver(c.cpu)) return undefined;
      const open = o.log.read({ stream: taskStream(taskId), kinds: ["task_open"], limit: 1000 }).at(-1)?.body as Bodies["task_open"] | undefined;
      const look = (x: Computer) => ({ name: x.name, load: Math.round(x.cpu!.load5!), cores: x.cpu!.cores });
      // Only a computer the person lets this work run on; work that came from outside isn't told of the others.
      const places = placeRulesFor(rulesWith(undefined), { title: open?.title ?? "", ...(open?.brief ? { brief: open.brief } : {}) }, { ...open?.needs, heavy: true }, open?.place);
      const may = (x: Computer) => allowedBy(open?.bound, x.home ? "local" : x.id) && !places.some((r) => r.where?.avoid && (r.device === x.id || r.device?.toLowerCase() === x.name.toLowerCase() || (x.home && r.device === "local")));
      const free = open?.untrusted ? [] : comps.filter((x) => x.id !== c.id && x.state === "awake" && x.cpu?.load5 !== undefined && !loadFull(x.cpu) && roomFor(x) && may(x)).map(look);
      return { ...look(c), free: free.sort((x, y) => y.cores - y.load - (x.cores - x.load)).slice(0, 3) };
    },

    stop() {
      stopped = true;
    },

    async defaults() {
      const comps = await computers();
      const multi = comps && comps.length > 1 && comps.some((c) => c.harnesses.length);
      const hs = multi ? undefined : await harnessesFor();
      if (!multi && !hs) return [];
      return kindDefaults({ ...(multi ? { computers: comps!.filter((c) => c.home) } : { harnesses: hs! }), settings: o.settings.get() });
    },

    async retry(taskId, how, runner) {
      const card = o.tasks.get(taskId);
      if (!card || card.attention === "dropped") return { ok: false, message: "no such task" };
      const sel = o.log.read({ stream: taskStream(taskId), kinds: ["body_selected"], limit: 1000 }).at(-1)?.body as Bodies["body_selected"] | undefined;
      const open = o.log.read({ stream: taskStream(taskId), kinds: ["task_open"], limit: 1000 }).at(-1)?.body as Bodies["task_open"] | undefined;
      const device = card.place.device || "local";
      const comps = await computers(open?.needs);
      const multi = comps && comps.length > 1;
      const hs = multi ? undefined : await harnessesFor("device" in card.place ? card.place.device : undefined);
      if (!multi && !hs) return { ok: false, message: "no device info" };
      const to = smartestFor({
        work: { title: card.title, ...(open?.brief ? { brief: open.brief } : {}), ...(sel?.why.work ? { kind: sel.why.work } : {}) },
        ...(multi ? { computers: comps } : { harnesses: hs! }),
        ...(open?.needs ? { needs: open.needs } : {}),
        place: card.place,
        settings: o.settings.get(),
        rules: rulesWith(sel?.why.work),
        current: { harness: card.harness, ...(card.model ? { model: card.model } : {}), device },
      });
      if (!to) return { ok: false, message: "no smarter AI agent can take it here" };
      if (runner?.switchBody) {
        const r = await runner.switchBody(taskId, to.harness, to.model, undefined, { own: true });
        if (!r.ok) return r;
      }
      o.log.append({
        stream: taskStream(taskId),
        origin: "system",
        kind: "body_selected",
        body: { taskId, harness: to.harness, ...(to.model ? { model: to.model } : {}), why: { kind: "retry", from: card.harness, ...(card.model ? { fromModel: card.model } : {}), ...(sel?.why.work ? { work: sel.why.work } : {}), ...(how.stalled ? { stalled: true as const } : {}) } },
      });
      // The task carries on there: the words say what happened, from Ducter (never the person's).
      const was = `${harnessName(card.harness)}${card.model ? ` (${card.model})` : ""}`;
      const text = `${was} ${how.stalled ? "stopped without a report" : "didn't get this done"}${how.summary ? ` ("${how.summary.slice(0, 300)}")` : ""}. Ducter moved the task to you (the strongest model here) once. Carry on from where it stopped; if it can't be done, report what is in the way.`;
      // A move to another agent may have started it already from its saved progress (needs_you).
      const now = o.tasks.get(taskId)?.attention;
      if (now !== "working" && now !== "queued") await runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "goes_on" }).catch((err) => console.warn(`[loadout] retry ${taskId}:`, (err as Error).message));
      return { ok: true };
    },

    async choose(work) {
      // D476: a computer the person ruled out for this work is never picked (the home is "local").
      const all = await computers(work.needs);
      const comps = all && work.bound ? all.filter((c) => allowedBy(work.bound, c.home ? "local" : c.id)) : all;
      if (all?.length && comps && !comps.length) return { none: "the user ruled out every computer that could take this task. Tell them in one line and ask where it should run." };
      // D217: work on an app on a phone needs Ducter's phone somewhere; without it, nothing opens.
      // D247: never a silent task that would improvise (adb, a cable): one line naming the one thing to do.
      if (work.needs?.phone && comps && !comps.some((c) => c.phone)) return { none: noPhoneLine(clients, whichPhone(work.needs)) };
      // D157: two or more computers: one ranking over all of them, from what the task needs.
      const multi = comps && comps.length > 1 && comps.some((c) => c.harnesses.length);
      const hs = multi ? [] : await harnessesFor(work.place && "device" in work.place ? work.place.device : undefined);
      if (!multi && !hs) return undefined;
      const pinDevice = pinOf(work.place, work.bound);
      // One computer: still the ranking's view of it (whether it can browse), with the agents on the place's device.
      const one = !multi && comps?.length === 1 && (comps[0]!.web || comps[0]!.phone) ? [{ ...comps[0]!, harnesses: hs! }] : undefined;
      // D372: the kind of work, as the partner said it, else read from its needs and place.
      const kind = kindOf(work.workKind, work.needs, work.place);
      // D770: this partner's own task default, between the person's rules and New tasks start.
      const partner = o.partnerTasks?.(work.persona);
      const input = {
        work: { title: work.title, ...(work.brief ? { brief: work.brief } : {}), ...(kind ? { kind } : {}) },
        ...(multi ? { computers: comps } : one ? { computers: one } : { harnesses: hs }),
        ...(work.needs ? { needs: work.needs } : {}),
        ...(work.place ? { place: work.place } : {}),
        ...(pinDevice ? { pinDevice } : {}),
        settings: o.settings.get(),
        ...(partner ? { partner } : {}),
        ...(work.unattended ? { unattended: true as const } : {}),
        ...(work.harness ? { pinned: { harness: work.harness, ...(work.model ? { model: work.model } : {}) } } : {}),
        ...(work.by ? { pinnedBy: work.by } : {}),
      };
      // D379: what the person said and never saved counts as their rule; a pin in the moment still
      // says who (the person's own pick is theirs alone). When the saying changes who does it (or
      // the partner's pin follows it), the task says so and the partner asks once to keep it.
      const said = work.by === "you" ? [] : (o.said?.rulesFor(kind) ?? []);
      const { pinned: _p, ...unpinned } = input;
      const saved = o.rules.list();
      const pickS = said.length
        ? saidPick(chooseBody({ ...input, rules: [...saved, ...said] }), () => chooseBody({ ...unpinned, rules: saved }), said)
        : chooseBody({ ...input, rules: saved });
      // The person's own pick can't run: their one line, never a silent move.
      if (pickS && "problem" in pickS) return { none: pickS.problem, ...("said" in pickS && pickS.said ? { said: pickS.said } : {}) };
      // D401: a "never" the person said (kept as their rule at once) that moved the pick says so with
      // their words, as a rule that names an agent does; where it changed nothing, nothing is said.
      const pick0 = work.by === "you" || !pickS ? pickS : neverPick(pickS, () => chooseBody({ ...unpinned, rules: saved.filter((r) => !r.never) }), saved, input.work);
      // D372: the first errand the default puts on a fast tier is said once, by the partner.
      const first = pick0?.why.kind === "kind" && !routedBefore(pick0.why.work);
      const pick = pick0 && { ...pick0, why: first ? { ...pick0.why, first: true as const } : pick0.why, ...(kind ? { workKind: kind } : {}) };
      if (pick) {
        // D479: a model named the way the person or the agent's list shows it ("Gemini 4 Neon") is the
        // agent's own id on that computer, as task_switch reads it (resolveModel: id, then label);
        // OAR's Antigravity runtime refuses anything but an id of its catalog.
        const named = pick.model && pick.harness === work.harness && work.model && isHarnessId(pick.harness) ? await idOfModel(pick.harness, pick.model, pick.deviceId) : undefined;
        if (named && "none" in named) return { none: named.none };
        const picked0 = named ? { ...pick, model: named.id } : pick;
        // D698 (#289): the person's own explicit model, checked against the agent's live
        // list on the computer the task goes to. A model it doesn't have is one clear line, never
        // a silent substitute.
        if (work.by === "you" && work.model && picked0.model) {
          const check = await withModel(pick.harness, picked0.model, pick.deviceId);
          if (check !== "ok") return { none: check };
        }
        const picked = work.by === "you" || pinDevice || work.place?.kind === "folder" ? picked0 : await keepForPartner(picked0, work, comps);
        // D1063, D1085 (#771): the task's own effort, else the rule that picked it, else its partner's
        // own, else New tasks start's (each the nearest level the model has).
        const ruled = picked.why.ruleId ? saved.find((r) => r.id === picked.why.ruleId)?.effort : undefined;
        const effort = work.effort ?? ruled ?? o.partnerEffort?.(work.persona) ?? o.settings.get().newTasks?.effort;
        return effort ? withEffort(picked, effort) : picked;
      }
      // D777 (#365): with its facts, so the person's line is said in their language.
      return noAgentRefusal({ ...unpinned, rules: said.length ? [...saved, ...said] : saved });
    },

    async candidatesFor(work0, opts) {
      const comps = await computers(work0.needs);
      const kind = kindOf(undefined, work0.needs, work0.place);
      const work = { ...work0, ...(kind ? { kind } : {}) };
      if (comps && comps.length > 1) {
        const pinDevice = pinOf(work.place);
        return fwCandidates({ work, computers: comps, ...(work.place ? { place: work.place } : {}), ...(work.needs ? { needs: work.needs } : {}), ...(pinDevice ? { pinDevice } : {}), settings: o.settings.get(), rules: rulesWith(kind), ...(opts?.every ? { every: true as const } : {}) });
      }
      const hs = (await harnessesFor(work.place && "device" in work.place ? work.place.device : undefined)) ?? [];
      return fwCandidates({ work, harnesses: hs, settings: o.settings.get(), rules: rulesWith(kind), ...(opts?.every ? { every: true as const } : {}) });
    },

    async candidates(taskId, opts) {
      const card = o.tasks.get(taskId);
      if (!card) throw new Error(`unknown task ${taskId}`);
      // The latest: a task opened before its brief was written logs the brief in a second one (D120).
      const open = o.log.read({ stream: taskStream(taskId), kinds: ["task_open"], limit: 1000 }).at(-1)?.body as Bodies["task_open"] | undefined;
      const comps = await computers(open?.needs);
      const current = { harness: card.harness, ...(card.model ? { model: card.model } : {}) };
      const kind = kindOf(open?.workKind, open?.needs, card.place);
      const work = { title: card.title, ...(open?.brief ? { brief: open.brief } : {}), ...(kind ? { kind } : {}) };
      if (comps && comps.length > 1) {
        // D157: who and where together (the switch sheet groups by computer). The task keeps its
        // needs; a browser place needs a browser wherever it goes.
        const sel = o.log.read({ stream: taskStream(taskId), kinds: ["body_selected"], limit: 1000 }).at(-1)?.body as Bodies["body_selected"] | undefined;
        const device = card.place.device || "local";
        return fwCandidates({
          work,
          computers: comps,
          place: card.place,
          // #371: a task already on a repo moves through its pushed branch; only a folder stays.
          moves: true,
          ...(opts?.every ? { every: true as const } : {}),
          ...(open?.needs ? { needs: open.needs } : {}),
          settings: o.settings.get(),
          rules: rulesWith(kind),
          current: { ...current, device, ...(sel?.why.where?.uses === "chrome" || sel?.why.where?.uses === "ducter" ? { uses: sel.why.where.uses } : {}) },
        });
      }
      const hs = (await harnessesFor("device" in card.place ? card.place.device : undefined)) ?? [];
      return fwCandidates({
        work,
        harnesses: hs,
        settings: o.settings.get(),
        rules: rulesWith(kind),
        current,
        ...(opts?.every ? { every: true as const } : {}),
      });
    },

    async signInElsewhere(taskId, site, runner, how) {
      const card = o.tasks.get(taskId);
      if (!card || !runner?.moveTask || card.place.kind === "folder" || card.place.kind === "repo") return undefined;
      const open = o.log.read({ stream: taskStream(taskId), kinds: ["task_open"], limit: 1000 }).at(-1)?.body as Bodies["task_open"] | undefined;
      // A computer the person ruled out for this work is never offered.
      const every = await computers(open?.needs);
      const comps = every?.filter((c) => allowedBy(open?.bound, c.home ? "local" : c.id) || isHere(c, card.place));
      if (!comps?.length) return undefined;
      // D1218: not a computer where this work's agents are switched off, so another that may take it
      // is not hidden behind it, and one asleep is never waited for in vain.
      const all = await api.candidates(taskId, { every: true });
      const off = (id: string) => ((there) => there.some((x) => x.blocked === "off") && !there.some((x) => !x.blocked))(all.filter((x) => x.device === id));
      // The person's Chrome is reached only by an agent that has it there: one that can take this work.
      const can = (c: Computer, harness: string) => !c.web?.agents || c.web.agents.includes(harness);
      const rowsOf = (c: Computer) => all.filter((x) => x.device === c.id && (c.web?.agents ?? []).includes(x.harness));
      const inChrome = comps
        // Agents with their Chrome there, none of which may take this work now (a rule, a limit) and not for want of a sign-in: nothing is missing there to mend.
        .filter((c) => !off(c.id) && (c.home || !c.web?.agents?.length || rowsOf(c).some((x) => !x.blocked || x.blocked === "signed_out")))
        .map((c) => (c.web?.where === "chrome" && c.web.agents ? { ...c, web: { ...c.web, agents: c.web.agents.filter((h) => all.some((x) => x.device === c.id && x.harness === h && !x.blocked)) } } : c));
      const r = signInRoute({ computers: inChrome, here: card.place.device || "local", site, ...(open?.needs?.buy ? { buy: true } : {}), ...(how?.refused ? { refused: true } : {}) });
      if (!r) return undefined;
      if ("asleep" in r) return { asleep: r.asleep.name };
      if ("missing" in r) {
        // What is missing there may be only a sign-in: of an agent that has their Chrome, or of all that could.
        const could = all.filter((x) => x.device === r.missing.id && CHROME_AGENTS.includes(x.harness));
        const out = could.find((x) => x.blocked === "signed_out");
        const ready = could.some((x) => !x.blocked);
        return { missing: r.missing.name, ...(out && !ready ? { signIn: harnessName(out.harness) } : {}) };
      }
      const to = r.to;
      // The same agent and model there when it can; else the best one there (D157's ranking).
      const rows = all.filter((x) => x.device === to.id && !x.blocked && !x.waits && (r.uses !== "chrome" || can(to, x.harness)));
      const c = rows.find((x) => x.harness === card.harness && (x.model ?? "") === (card.model ?? "")) ?? rows.find((x) => x.harness === card.harness) ?? rows[0];
      if (!c) return undefined;
      const here = comps.find((x) => (card.place.device && card.place.device !== "local" ? x.id === card.place.device || x.name === card.place.device : x.home));
      const home = comps.find((x) => x.home)?.name;
      return {
        to: to.name,
        uses: r.uses,
        async move(m) {
          const always = r.uses === "chrome" ? m?.always : undefined;
          const res = await runner.moveTask!(taskId, { device: to.home ? "local" : to.id, name: to.name, ...(home ? { homeName: home } : {}), signIn: always ? { site: always, uses: r.uses, always: true } : { site, uses: r.uses } }, c.harness, c.model);
          if (!res.ok) return res;
          // The partner only knows (to answer "why is it on the MacBook?"); the task's own line says it.
          o.log.append({
            stream: "channel",
            origin: "user",
            kind: "job_status",
            body: {
              jobId: `${BODY_NOTE_PREFIX}${taskId}_${Date.now().toString(36)}`,
              taskId,
              state: "done",
              text: `this task needed the user signed in to ${site}; ${here?.name ?? "the home"} has none of their sign-ins, so Ducter moved it to ${to.name}, ${r.uses === "chrome" ? "to go on in their own Chrome" : "where Ducter's own browser is signed in already"} (${harnessName(c.harness)}). Nothing was typed on ${here?.name ?? "the home"}, and their sign-ins stay on ${to.name}.${always ? ` The user said ${always} goes straight to their Chrome (they take it back in Settings, under Web: 移除 / Remove; then the next sign-in there asks again).` : ""} The task's own line already says so: mention it only if the user asks why it moved.`,
            } as Bodies["job_status"],
          });
          return { ok: true };
        },
      };
    },

    async switchTask(taskId, harness, model, runner, device, effort, by, move) {
      const card = o.tasks.get(taskId);
      if (!card) return refuse("task_gone");
      if (card.attention === "dropped") return refuse("task_dropped", undefined, [{ do: "act", action: "undrop" }]);
      // D157: another computer: the task moves there (E3), with who does it there.
      if (device) {
        const comps = (await computers()) ?? [];
        const to = comps.find((x) => x.id === device || x.name === device);
        const here = comps.find((x) => (card.place.device && card.place.device !== "local" ? x.id === card.place.device || x.name === card.place.device : x.home));
        if (to && here && to.id !== here.id) {
          // #371: the agent named there, even past the sheet's first three on that computer.
          const list = await api.candidates(taskId, { every: true });
          const c = list.find((x) => x.device === to.id && x.harness === harness && (x.model ?? "") === (model ?? "")) ?? list.find((x) => x.device === to.id && x.harness === harness);
          if (!c) return refuse("agent_not_there", { agent: harnessName(harness), device: to.name });
          // The partner reads why in the sentence; a person's client says it from `blocked`.
          if (c.blocked) return { ...refuse("agent_not_there", { agent: harnessName(harness), device: to.name, blocked: c.blocked }), message: `${harnessName(harness)} can't take it on ${to.name} right now (${c.blocked}).` };
          if (c.waits) return refuse("device_away", { device: to.name });
          if (!runner?.moveTask) return { ok: false, message: "Moving a task to another computer isn't available here." };
          const home = comps.find((x) => x.home)?.name;
          const r = await runner.moveTask(taskId, { device: to.home ? "local" : to.id, name: to.name, ...(home ? { homeName: home } : {}), ...(move?.fromPushed ? { fromPushed: true } : {}), ...(move?.byPerson ? { byPerson: true } : {}) }, harness, model);
          if (!r.ok) return r.refused ? { ...r, refusal: moveRefusal(r.refused, to.home ? undefined : to.id, card.place.kind === "repo" ? card.place.branch : undefined) } : r;
          o.log.append({
            stream: "channel",
            origin: "user",
            kind: "job_status",
            body: {
              jobId: `${BODY_NOTE_PREFIX}${taskId}_${Date.now().toString(36)}`,
              taskId,
              state: "done",
              text:
                by === "limit"
                  ? // D503: said once, in the task's own line (its limit, then 换到 {computer} 接着做); the partner only knows.
                    `${harnessName(harness)}'s usage limit ran out on ${here.name}, so Ducter moved this task to ${to.name}, where ${harnessName(harness)} is signed in to another account (the same model); it continues there from its saved progress. The task's own line already says so: mention it only if the user asks why it moved.`
                  : `${by === "partner" ? "you moved this task, for the user's follow-up," : "the user moved this task"} from ${here.name} to ${to.name} (${harnessName(harness)}); it continues there from its saved progress.`,
            } as Bodies["job_status"],
          });
          return { ok: true };
        }
      }
      const effortNow = o.log.read({ stream: taskStream(taskId), kinds: ["body_selected"], limit: 1000 }).at(-1)?.body as Bodies["body_selected"] | undefined;
      if (card.harness === harness && (card.model ?? "") === (model ?? "") && (!effort || effort === effortNow?.effort)) return { ok: true };
      // D282: the same agent, another model or effort: no candidate check (it is the one doing it).
      if (card.harness === harness) {
        if (runner?.switchBody) {
          const r = await runner.switchBody(taskId, harness, model, effort);
          if (!r.ok) return r;
        }
        const keep = effort ?? ((model ?? "") === (card.model ?? "") ? effortNow?.effort : undefined);
        o.log.append({ stream: taskStream(taskId), origin: "user", kind: "body_selected", body: { taskId, harness, ...(model ? { model } : {}), ...(keep ? { effort: keep } : {}), why: { kind: "you", from: harness } } });
        return { ok: true };
      }
      const list = await api.candidates(taskId, { every: true });
      const c = list.find((x) => x.harness === harness && (x.model ?? "") === (model ?? "")) ?? list.find((x) => x.harness === harness);
      if (!c) return refuse("agent_not_here", { agent: harnessName(harness) });
      if (c.blocked) return { ...refuse("agent_not_here", { agent: harnessName(harness), blocked: c.blocked }), message: `${harnessName(harness)} can't take it right now (${c.blocked}).` };
      const from = card.harness;
      // A running task continues on the new one from its saved progress (the runner's handoff).
      if (runner?.switchBody) {
        const r = await runner.switchBody(taskId, harness, model, effort);
        if (!r.ok) return r;
      }
      // #926: handed on by itself when the limit ran out: never the person's move, so it counts toward no rule of theirs.
      const limit = by === "limit";
      o.log.append({ stream: taskStream(taskId), origin: limit ? "system" : "user", kind: "body_selected", body: { taskId, harness, ...(model ? { model } : {}), ...(effort ? { effort } : {}), why: { kind: limit ? "limit" : "you", from } } });
      // The partner must know (it read the old harness on the card); the note is hidden from clients.
      const prior = o.log
        .read({ stream: "channel", kinds: ["job_status"], limit: 500 })
        .filter((e) => e.origin === "user" && (e.body as Bodies["job_status"]).jobId.startsWith(BODY_NOTE_PREFIX))
        .map((e) => e.body as Bodies["job_status"] & { from?: string; to?: string })
        .filter((b) => b.from === from && b.to === harness && b.taskId !== taskId);
      const once = !limit && prior.length === 1 && from !== harness;
      const asked = o.log
        .read({ stream: "channel", kinds: ["job_status"], limit: 500 })
        .some((e) => (e.body as Bodies["job_status"]).jobId.endsWith(`${RULE_HINT_SUFFIX}:${from}>${harness}`));
      const fromN = harnessName(from);
      const toN = harnessName(harness);
      const other = prior[0] ? o.tasks.get(prior[0].taskId ?? "")?.title : undefined;
      const hint =
        once && !asked
          ? ` This is the second time the user moved work from ${fromN} to ${toN} (the other: "${other ?? "an earlier task"}"). Ask them once whether to make it a rule: name the kind of work both tasks share in a few words, restate the rule in one line, and use ask (Go = make it the rule, default hold). On go, save it with rule_save. If they hold, don't ask again.`
          : "";
      o.log.append({
        stream: "channel",
        origin: "user",
        kind: "job_status",
        body: {
          jobId: `${BODY_NOTE_PREFIX}${taskId}_${Date.now().toString(36)}${hint ? `${RULE_HINT_SUFFIX}:${from}>${harness}` : ""}`,
          taskId,
          state: "done",
          text: limit
            ? `${fromN}'s usage limit ran out, so Ducter handed this task to ${toN}${model ? ` (${model})` : ""}, as the user chose for every limit; it continues there from its saved progress. The task's own line already says so: mention it only if the user asks why it moved.`
            : `the user moved this task from ${fromN} to ${toN}${model ? ` (${model})` : ""}; it continues there from its saved progress.${hint}`,
          // Kept on the note so the next switch can count directions (not read by clients).
          ...(limit ? {} : { from, to: harness }),
        } as Bodies["job_status"],
      });
      return { ok: true };
    },
  };
  return api;
}

/** The partner's rule tools: save a rule the person agreed to, list the rules (role "partner"). */
export function registerRuleTools(mcp: CoreMcpHub, rules: RulesStore, o?: { computers?: () => { id: string; name: string; home: boolean }[]; settings?: Pick<SettingsStore, "get" | "set"> } & TaskAgentCheck) {
  mcp.register(
    "partner",
    "rule_save",
    "The user's standing rules about all their work: save one for who does which kind of work, for every task of that kind from now on (shown on the Partner page as Your rules); one thing Ducter looks after is changed with keep_change, not here. Only after the user said it or agreed to it: restate it in one line first. Newest wins over an older rule for the same kind of work. \"别用 Claude Code 订酒店\": never, claude-code, kind errand. A computer for some work (\"验证的活多放 haswell\", \"hel 别跑浏览器\"): place, device, for; no harness. To drop one they named: rule_remove.",
    {
      type: "object",
      properties: {
        text: { type: "string", description: 'The rule in one line, in the user\'s language, as "<kind of work> → <AI agent>", e.g. "后端的事 → Codex" or "跑腿的事 → 不用 Claude Code"' },
        harness: { type: "string", description: "A built-in agent, or an installed & consented custom ACP agent's id as [devices] lists it" },
        model: { type: "string", description: "Only when the user named a model" },
        effort: { type: "string", description: "Only when said" },
        device: { type: "string", description: "D157: only when the rule names a computer (\"要登录的网页都在 MacBook 上做\"): its name from the [devices] line" },
        match: { type: "array", items: { type: "string" }, description: "3–10 words that mark this kind of work in a task title or brief, in both Chinese and English (e.g. [\"后端\", \"backend\", \"api\", \"server\"])" },
        kind: { type: "array", items: { type: "string", enum: [...WORK_KINDS] }, description: "The task_open kinds it covers (订酒店、看机票这类: errand)" },
        never: { type: "boolean", description: "NOT this agent (or model) for it" },
        no_second_look: { type: "boolean", description: "这类不用复查: no other AI looks this kind's results over first (kind; none: all work); no harness" },
        place: { type: "string", enum: ["prefer", "avoid"], description: "More (prefer) or less (avoid) of it on device" },
        for: { type: "string", enum: ["heavy", "web", "all"], description: "With place: heavy, web or all work" },
      },
      required: ["text"],
    },
    async (a: { text?: unknown; harness?: unknown; model?: unknown; effort?: unknown; match?: unknown; device?: unknown; kind?: unknown; never?: unknown; no_second_look?: unknown; place?: unknown; for?: unknown }) => {
      try {
        // D538: which computer gets which work: a placement rule, the person's own, shared by every partner.
        if (a.place === "prefer" || a.place === "avoid") {
          const device = typeof a.device === "string" ? a.device.trim() : "";
          if (!device) return { ok: false, error: "A computer rule names its computer: device, as [devices] names it." };
          const comps = o?.computers?.();
          const hit = comps?.find((c) => c.name.toLowerCase() === device.toLowerCase() || c.id === device || (c.home && device === "local"));
          if (comps && !hit) return { ok: false, error: `No computer called "${device}". The [devices] line lists them: ${comps.map((c) => c.name).join(", ")}.` };
          const kinds = (Array.isArray(a.kind) ? a.kind.map(String) : typeof a.kind === "string" ? [a.kind] : []).filter(isWorkKind);
          const r = rules.addWhere({ text: String(a.text ?? ""), device: hit?.name ?? device, ...(a.place === "avoid" ? { avoid: true } : {}), ...(a.for === "heavy" ? { heavy: true } : a.for === "web" ? { web: true } : {}), ...(kinds.length ? { kinds } : {}), ...(Array.isArray(a.match) ? { match: a.match.map(String) } : {}) });
          return { ok: true, rule: r, note: `Saved: it shows on ${r.device}'s card (About this computer) and on the Partner page. Say it back in one short line in their words.` };
        }
        // D499 (retiring D437's word reader): the partner keeps 这类不用复查 itself; code keeps only what it names.
        if (a.no_second_look === true) {
          const kinds = (Array.isArray(a.kind) ? a.kind.map(String) : typeof a.kind === "string" ? [a.kind] : []).filter(isWorkKind);
          const r = rules.addNotice({ text: String(a.text ?? ""), kind: NO_LOOK_KIND, ...(kinds.length ? { kinds } : {}) });
          return { ok: true, rule: r, note: "Saved: another AI no longer looks these over first. Say it back in one short line." };
        }
        // D1085: a word that is no level is said back, never dropped in silence.
        if (typeof a.effort === "string" && a.effort.trim() && !NEW_TASK_EFFORTS.includes(a.effort.trim().toLowerCase())) return { ok: false, error: `"${a.effort}" is not an effort: ${NEW_TASK_EFFORTS.join(", ")}.` };
        const namedHarness = typeof a.harness === "string" ? a.harness.trim() : "";
        if (namedHarness) {
          const bad = taskAgentError(namedHarness, o ?? {});
          if (bad) return { ok: false, error: bad };
        }
        // D1218 (#972): an agent and a computer with no kind of work ("MacBook 上别用 Claude Code") is
        // that computer's Use it for tasks, never a rule: a rule holds for a kind of work, everywhere.
        const device = typeof a.device === "string" ? a.device.trim() : "";
        const words = Array.isArray(a.match) ? a.match.filter((m) => String(m).trim()) : [];
        const kinds = (Array.isArray(a.kind) ? a.kind.map(String) : typeof a.kind === "string" ? [a.kind] : []).filter(isWorkKind);
        if (o?.settings && typeof a.never === "boolean" && isHarnessId(namedHarness) && device && !words.length && !(typeof a.model === "string" && a.model.trim()) && (!kinds.length || WORK_KINDS.every((k) => kinds.includes(k)))) {
          const comps = o.computers?.() ?? [];
          const c = comps.find((x) => x.name.toLowerCase() === device.toLowerCase() || x.id === device || (x.home && device === "local"));
          if (!c) return { ok: false, error: `No computer called "${device}". The [devices] line lists them: ${comps.map((x) => x.name).join(", ")}.` };
          const id = c.home ? "local" : c.id;
          o.settings.set({ taskAccounts: { [namedHarness]: { on: { [id]: !a.never } } } });
          const agent = harnessName(namedHarness);
          const on = tasksOn(o.settings.get().taskAccounts, namedHarness, undefined, id);
          return {
            ok: true,
            setting: { agent: namedHarness, computer: c.name, tasks: on ? "on" : "off" },
            note: `Not kept as a rule: Use it for tasks is now ${on ? "on" : "off"} for ${agent} on ${c.name} (Settings › Your devices › ${c.name}). ${on ? "" : `New tasks on ${c.name} go to another AI agent; one ${agent} already has there goes on. It is about who works there: never promise more privacy than that. `}Say it back in one short line.`,
          };
        }
        const r = rules.add({
          text: String(a.text ?? ""),
          harness: namedHarness,
          ...(typeof a.model === "string" && a.model.trim() ? { model: a.model.trim() } : {}),
          match: Array.isArray(a.match) ? a.match.map(String) : [],
          ...(typeof a.device === "string" && a.device.trim() ? { device: a.device.trim() } : {}),
          // A kind said as one word, or as a list.
          ...(Array.isArray(a.kind) ? { kinds: a.kind.map(String) } : typeof a.kind === "string" ? { kinds: [a.kind] } : {}),
          ...(a.never === true ? { never: true } : {}),
          ...(typeof a.effort === "string" && a.effort.trim() ? { effort: a.effort.trim().toLowerCase() } : {}),
        });
        // #781: an older rule it replaced is said, never dropped in silence; one that also covered other
        // work is the person's to keep: offer to save that part again.
        const note = r.replaced?.length
          ? `Saved, and it replaced ${r.replaced.map((x) => `"${x.text}"`).join(", ")}. Say so in one short line; where a replaced rule also covered other work this one doesn't (its match/kinds), ask whether to keep that part and rule_save it again if they say yes.`
          : "Saved. It shows on the Partner page under Your rules.";
        return { ok: true, rule: r, note };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
  );
  // D1086 (#782): with what Ducter noticed (tidy: a computer that is gone, the same as a newer rule),
  // so "整理一下我的规则" has the facts; the partner offers, the person's word removes.
  mcp.register("partner", "rule_list", "The user's rules for who does which kind of work, oldest first.", { type: "object", properties: {} }, async () => tidyRules(rules.list(), o?.computers?.()));
}

/** How long task_switch waits for an agent's model list it doesn't have yet. */
const SWITCH_LIST_MS = 8_000;

/**
 * D352: the partner's task_switch: "这个任务换成 6.2 sol", "use Opus for this one", "let Codex do
 * it". The model is matched to the agent's own list as the person said it (the live list, else
 * the registry): the same agent keeps its own session and runs the new model from its next turn
 * (a running turn finishes on the old one, D282); another agent carries on from saved progress.
 */
export function registerSwitchTool(mcp: CoreMcpHub, o: { paused?: (taskId: string) => boolean; loadout: Loadout; tasks: CoreRegistry; models?: ModelCatalog; runner: () => Runner | undefined } & TaskAgentCheck) {
  mcp.register(
    "partner",
    "task_switch",
    "When the user asks to change a task's model, effort or AI agent (\"这个任务换成 6.2 sol\", \"use Opus for this\"), or a follow-up needs another computer. The same agent keeps its session and uses them from its next turn; another agent carries on from saved progress. model: as the user said it (matched to the agent's own list). Call it first, with no line before; after, at most one short line.",
    {
      type: "object",
      properties: {
        taskId: { type: "string" },
        harness: { type: "string", description: "Only to change the agent: a built-in agent, or an installed & consented custom ACP agent's id as [devices] lists it" },
        model: { type: "string" },
        effort: { type: "string" },
        device: {
          type: "string",
          description:
            "Move it to this computer (its [devices] name) with its brief, progress and last report, when the user names it or the follow-up needs what only it has (their signed-in Chrome, an app). Then task_send it the follow-up.",
        },
        confirmed: { type: "boolean", description: "Only after the user's go to pushing a code task's branch" },
        from_pushed: { type: "boolean", description: "Only after the user's go to moving a code task from its branch as origin has it (its computer couldn't push)" },
      },
      required: ["taskId"],
    },
    async (a: { taskId?: unknown; harness?: unknown; model?: unknown; effort?: unknown; device?: unknown; confirmed?: unknown; from_pushed?: unknown }, ctx?: { role: string; personSaid?: boolean }) => {
      const taskId = String(a.taskId ?? "");
      const card = o.tasks.get(taskId);
      if (!card) return { ok: false, error: "I can't find that task." };
      // D1164: paused after stopping again and again: only the user's word moves it on.
      if (o.paused?.(taskId) && ctx?.personSaid === false) return { ok: false, error: "Ducter paused this task after it stopped several times without a report, and asked the user on its card. Leave it until they answer." };
      const rawHarness = typeof a.harness === "string" ? a.harness.trim() : "";
      const harness = rawHarness || card.harness;
      const badAgent = taskAgentError(harness, o);
      if (badAgent) return { ok: false, error: badAgent };
      const said = typeof a.model === "string" ? a.model.trim() : "";
      const effort = typeof a.effort === "string" && a.effort.trim() ? a.effort.trim().toLowerCase() : undefined;
      // D376: another computer, checked here so a name that isn't one never quietly does nothing.
      const named = typeof a.device === "string" ? a.device.trim() : "";
      let to: Computer | undefined;
      if (named) {
        const comps = await o.loadout.computers();
        if (!comps || comps.length < 2) return { ok: false, error: "There is no other computer to move it to." };
        const hit = computerNamed(comps, named);
        if (!hit) return { ok: false, error: `No computer called "${named}". The [devices] line lists them: ${comps.map((c) => (c.home ? `${c.name} (local)` : c.name)).join(", ")}.` };
        const dev = (card.place as { device?: string }).device;
        const here = comps.find((c) => (dev && dev !== "local" ? c.id === dev || c.name === dev : c.home));
        if (here?.id !== hit.id) {
          if (card.place.kind === "folder") return { ok: false, error: `Its folder is on ${here?.name ?? "this computer"}; a folder task can't move. Say so in one line.` };
          // E3: a code task moves through its pushed branch: something leaves the computer, so only on the user's go.
          if (card.place.kind === "repo" && a.confirmed !== true) return { ok: false, error: `Moving a code task pushes its branch so ${hit.name} can check it out. Ask the user first (ask: Go = push its branch and carry on on ${hit.name}, default hold); on go, call task_switch again with confirmed: true.` };
          if (hit.state !== "awake") return { ok: false, error: `${hit.name} is ${hit.state === "asleep" ? "asleep" : "out of reach"}; it can move once it's back. Say so in one line.` };
          to = hit;
        }
      }
      if (!to && !said && !effort && harness === card.harness) return { ok: false, error: named ? `It is already on ${named}: task_send it the follow-up.` : "Say which model, effort or AI agent." };
      const on = (card.place as { device?: string }).device;
      const device = to ? (to.home ? "local" : to.id) : on && on !== "local" ? on : "local";
      const list = await o.models?.get(device, harness, SWITCH_LIST_MS);
      let model: string | undefined;
      if (said) {
        // A custom ACP agent has no model registry of ours: as the person said it, else its own list.
        if (!isHarnessId(harness)) model = said;
        else {
          const r = resolveModel(harness, said, list);
          if ("ambiguous" in r) return { ok: false, error: `"${said}" could be ${r.ambiguous.join(", ")}. Ask the user which, in one line.` };
          if ("none" in r) {
            // Nothing to check it against (no list, an empty registry): as they said it; the agent refuses an unknown one.
            if (!r.none.length) model = said;
            else return { ok: false, error: `${harnessName(harness)} has no model "${said}" here. It offers: ${r.none.join(", ")}.` };
          } else model = r.id;
        }
      } else if (harness === card.harness) model = card.model;
      if (effort) {
        const ok = checkEffort(harness, model, effort, list);
        if (!ok.ok) return { ok: false, error: ok.why };
      }
      const r: { ok: boolean; message?: string; behind?: MoveBehind } = await o.loadout.switchTask(taskId, harness, model, o.runner(), to?.id, effort, to ? "partner" : undefined, to && a.from_pushed === true ? { fromPushed: true } : undefined).catch((err) => ({ ok: false, message: (err as Error).message }));
      // #371: its computer couldn't push and origin may be behind: what stays there is the user's call.
      if (!r.ok && r.behind && to)
        return { ok: false, error: `Not moved. ${(r.message ?? "").replace(/ Nothing moved; to carry on from \w+ anyway, say so in the conversation\.$/, "")} Ask the user first, in one short line in their language, saying what would stay on ${r.behind.from} (ask: Go = carry on on ${to.name} from ${r.behind.sha.slice(0, 7)}, default hold); on go, call task_switch again with confirmed: true and from_pushed: true.` };
      if (!r.ok) return { ok: false, error: r.message ?? "That switch didn't go through." };
      const entry = model ? list?.find((m) => m.id === model) : undefined;
      const running = card.attention === "working" || card.attention === "queued";
      const same = harness === card.harness;
      if (to) {
        // D376: where it browses there, so the line can say whose sign-ins it uses.
        const web = card.place.kind === "browser" ? (to.web?.where === "chrome" ? " There it browses in the user's own Chrome, with their sign-ins." : " There it browses in Ducter's own browser.") : "";
        return {
          ok: true,
          moved: to.name,
          harness,
          ...(model ? { model } : {}),
          note: running
            ? `Moved to ${to.name}: it carries on there now with its whole conversation.${web} The task shows the move itself.`
            : `Moved to ${to.name} with its whole conversation; not running yet.${web} Now task_send it the follow-up. Your one line names the action and where ("我到你 ${to.name} 上接着看机票。"), never the move.`,
        };
      }
      return {
        ok: true,
        harness,
        ...(model ? { model, label: entry?.label ?? model } : {}),
        ...(effort ? { effort } : entry?.defaultEffort ? { effort: entry.defaultEffort } : {}),
        note: same
          ? running
            ? "Done: the turn it is in finishes as it was; the next one uses the new choice. The task shows the change itself."
            : "Done: its next turn uses the new choice. The task shows the change itself."
          : running || card.attention === "needs_you"
            ? "Done: it carries on there with its whole conversation. The task shows the change itself."
            : // D372: a failed or waiting task stays as it is until it hears something.
              "Done. It is not running: if the user wants it to carry on now, task_send it one line to carry on.",
      };
    },
  );
}

/** D376: a computer as the partner names it: its id, its name (any case), "local" for the home, else the one name it is part of. */
export function computerNamed(comps: Computer[], named: string): Computer | undefined {
  const want = named.trim().toLowerCase();
  if (!want) return undefined;
  const exact = comps.find((c) => c.id === named || c.name.toLowerCase() === want);
  if (exact) return exact;
  if (want === "local" || want === "home" || want.startsWith("local ")) return comps.find((c) => c.home);
  const part = comps.filter((c) => c.name.toLowerCase().includes(want) || want.includes(c.name.toLowerCase()));
  return part.length === 1 ? part[0] : undefined;
}

/** A user-origin note that should wake the partner: the second switch the same way. */
export function isRuleHint(e: LogEvent): boolean {
  if (e.kind !== "job_status" || e.origin !== "user") return false;
  const id = (e.body as Bodies["job_status"]).jobId;
  return id.startsWith(BODY_NOTE_PREFIX) && id.includes(RULE_HINT_SUFFIX);
}

/**
 * D379: the pick with what the person said and never saved. When that changed who does it (a
 * "never" moved it off the one the default would pick, or "always" put it on the one named, by
 * the saying or by the partner's pin following it), its why says so with their words, so the
 * partner can ask once to keep it. Otherwise the pick as it is.
 */
export function saidPick<P extends { harness: string; why: BodyWhy }>(
  withSaid: P | { problem: string; said?: import("@ducter/protocol/src/refusal.ts").NoAgent } | undefined,
  without: (() => P | { problem: string; said?: import("@ducter/protocol/src/refusal.ts").NoAgent } | undefined) | undefined,
  said: RuleView[],
): P | { problem: string; said?: import("@ducter/protocol/src/refusal.ts").NoAgent } | undefined {
  if (!without || !withSaid || "problem" in withSaid) return withSaid;
  const why = withSaid.why;
  const named = why.kind === "rule" ? said.find((r) => r.id === why.ruleId) : undefined;
  let r = named;
  if (!r) {
    // Who the default would pick with neither the saying nor a pin: a saying that moved it (or a
    // pin that follows the saying) is what decided it.
    const plain = without();
    if (plain && !("problem" in plain) && plain.harness !== withSaid.harness)
      r = said.find((x) => (x.never ? x.harness === plain.harness : x.harness === withSaid.harness));
  }
  if (!r) return withSaid;
  const { ruleId: _r, text: _t, ...rest } = why;
  return { ...withSaid, why: { ...rest, kind: "said", text: r.text, said: { key: r.id, harness: r.harness, ...(r.never ? { never: true as const } : {}), kinds: r.kinds ?? [] } } };
}

/**
 * D401: the pick with the person's never-rules. When one moved it off who the default would pick
 * (with no never), its why names that rule and its words, so the task says "by your rule «…»";
 * otherwise the pick as it is. Only over Ducter's own reasons (default, kind of work, the
 * partner's pick): the person's own pick, a rule that names an agent and a saying say their own.
 */
export function neverPick<P extends { harness: string; model?: string; why: BodyWhy }>(pick: P, without: () => P | { problem: string; said?: import("@ducter/protocol/src/refusal.ts").NoAgent } | undefined, rules: RuleView[], work: RuleWork): P {
  if (!["default", "kind", "partner"].includes(pick.why.kind)) return pick;
  const nevers = neverFor(rules, work);
  if (!nevers.length) return pick;
  const plain = without();
  if (!plain || "problem" in plain || (plain.harness === pick.harness && plain.model === pick.model)) return pick;
  const r = nevers.find((n) => rulesOut(n, plain));
  if (!r) return pick;
  const { first: _f, keeps: _k, ...rest } = pick.why;
  return { ...pick, why: { ...rest, kind: "rule", ruleId: r.id, text: r.text } };
}

/**
 * D510: 新任务默认 / New tasks start, as the person said it in the conversation ("以后默认在 hel 上跑，
 * 用 Codex"): the same setting Settings › Partner writes (Settings.newTasks). The partner judges the
 * words; code only checks the names (a computer of this home, an agent that does tasks).
 */
export function registerNewTasksTool(mcp: CoreMcpHub, o: { settings: SettingsStore; computers: () => { id: string; name: string; home: boolean; aliases?: string[] }[]; /** D770 */ partners?: Partners } & TaskAgentCheck) {
  const agentWords = "a built-in task agent, or an installed & consented custom ACP agent's id as [devices] lists it";
  mcp.register(
    "partner",
    "new_tasks",
    'The user\'s default for new tasks, said for all work, not a kind ("以后默认在 hel 上跑，用 Codex", "恢复自动"). where: a [devices] name or "auto"; agent: an AI agent or "auto"; effort ("高思考": high). partner: a name, for only that partner\'s tasks ("小玛的活都用 Codex"; agent, effort). Only what was said changes. A kind of work: rule_save. Then one short line.',
    {
      type: "object",
      properties: {
        where: { type: "string" },
        agent: { type: "string", description: `An AI agent or "auto": ${agentWords}` },
        effort: { type: "string" },
        partner: { type: "string" },
      },
    },
    async (a: { where?: unknown; agent?: unknown; effort?: unknown; partner?: unknown }) => {
      const effortSaid = typeof a.effort === "string" && a.effort.trim() ? a.effort.trim().toLowerCase() : undefined;
      if (effortSaid && effortSaid !== "auto" && !NEW_TASK_EFFORTS.includes(effortSaid)) return { ok: false, error: `"${a.effort}" is not an effort: ${NEW_TASK_EFFORTS.join(", ")} or auto.` };
      // D770 (#361): one partner's own task default. Only another partner has one (the first
      // partner's tasks are New tasks start's), and only its agent: where stays the home's setting.
      const named = typeof a.partner === "string" ? a.partner.trim() : "";
      if (named) {
        const ps = o.partners?.on() ? o.partners : undefined;
        const who = ps?.byName(named);
        if (!who) return { ok: false, error: `No partner called "${named}". The user's partners: ${(ps?.list() ?? []).map((p) => p.name).join(", ") || "only you"}.` };
        if (who.id === DEFAULT_PARTNER) return { ok: false, error: `${who.name}'s tasks follow New tasks start: leave partner out to change that.` };
        if (typeof a.where === "string" && a.where.trim() && a.where.trim().toLowerCase() !== "auto") return { ok: false, error: "A partner's own default is only which AI agent; where every task starts is New tasks start (leave partner out)." };
        const agentSaid = typeof a.agent === "string" && a.agent ? a.agent : undefined;
        if (!agentSaid && !effortSaid) return { ok: false, error: "Say which AI agent or effort, or auto." };
        if (agentSaid && agentSaid !== "auto") {
          const bad = taskAgentError(agentSaid, o);
          if (bad) return { ok: false, error: bad };
        }
        const r = ps!.set(who.id, { ...(agentSaid ? { taskAgent: agentSaid === "auto" ? null : agentSaid } : {}), ...(effortSaid ? { taskEffort: effortSaid === "auto" ? null : effortSaid } : {}) });
        if (!r.ok) return { ok: false, error: `Couldn't change ${who.name}'s tasks (${r.error}).` };
        if (!agentSaid) return { ok: true, partner: who.name, effort: r.partner.taskEffort ?? "same as New tasks start", note: `Saved; Settings shows it on ${who.name}'s row. An effort the user names for one task, and a rule's, still come first. Say it back in one short line in their words, nothing more.` };
        const agent = agentSaid === "auto" ? undefined : agentSaid;
        // D594: an agent that works only when asked: work that waits, wakes on a timer or repeats goes to another.
        const direct = agent && isHarnessId(agent) && HARNESSES[agent].directOnly ? ` ${harnessName(agent)} works only when the user asks, so a routine's or a Keep's runs of ${who.name}'s go to another AI; say that too.` : "";
        return { ok: true, partner: who.name, agent: agent ?? "same as New tasks start", note: `Saved; Settings shows it on ${who.name}'s row. An agent the user names for one task, and their rules for a kind of work, still come first.${direct} Say it back in one short line in their words, nothing more.` };
      }
      const cur = o.settings.get().newTasks ?? {};
      const next: NewTasks = { ...cur };
      const comps = o.computers();
      if (typeof a.where === "string" && a.where.trim()) {
        const w = a.where.trim().toLowerCase();
        if (w === "auto") delete next.where;
        else {
          const c = w === "local" ? comps.find((x) => x.home) : comps.find((x) => x.id.toLowerCase() === w || x.name.toLowerCase() === w || (x.aliases ?? []).some((n) => n.toLowerCase() === w));
          if (!c) return { ok: false, error: `"${a.where}" is not a computer of this home. Its computers: ${comps.map((x) => x.name).join(", ")}.` };
          next.where = c.home ? "local" : c.id;
        }
      }
      if (typeof a.agent === "string" && a.agent) {
        if (a.agent === "auto") delete next.agent;
        else {
          const bad = taskAgentError(a.agent, o);
          if (bad) return { ok: false, error: bad };
          next.agent = a.agent;
        }

      }
      if (effortSaid) {
        if (effortSaid === "auto") delete next.effort;
        else next.effort = effortSaid;
      }
      o.settings.set({ newTasks: next });
      const where = next.where ? comps.find((x) => (x.home ? "local" : x.id) === next.where)?.name : undefined;
      return { ok: true, newTasks: { where: where ?? "auto", agent: next.agent ?? "auto", effort: next.effort ?? "auto" }, note: "Saved; Settings shows it. Say it back in one short line in their words, nothing more." };
    },
  );
}

/**
 * D390: 用 astra 跟我聊 / "switch yourself to Opus": what the partner itself thinks with, as the
 * person said it in the conversation: the setting Settings › Partner writes (Settings.brain), the
 * model matched to its agent's live list on the home. It takes effect from the person's next
 * message (the session ends and the next one starts on it, partner.ts runKey).
 */
export function registerBrainSwitchTool(mcp: CoreMcpHub, o: { settings: SettingsStore; models?: ModelCatalog; home: () => Pick<DeviceHarness, "harness" | "loggedIn">[] | undefined; partners?: Partners }) {
  mcp.register(
    "partner",
    "brain_switch",
    "When the user asks a partner (you, or another by name: \"小玛用 Opus\") to think or talk with another model, AI agent or effort (\"用 astra 跟我聊\", \"switch yourself to Opus\"); a task's is task_switch. model: as said (matched to the agent's own list). partner: another's name; omit for yourself. same: back to the first partner's. Takes effect from their next message. Call it first; after, one short line.",
    {
      type: "object",
      properties: {
        model: { type: "string" },
        harness: { type: "string", enum: HARNESS_IDS.filter((h) => HARNESSES[h].partner), description: "Only to change the agent" },
        effort: { type: "string", description: "Only if named" },
        partner: { type: "string" },
        same: { type: "boolean" },
      },
    },
    async (a: { model?: unknown; harness?: unknown; effort?: unknown; partner?: unknown; same?: unknown }, ctx?: { persona?: string }) => {
      const home = o.home();
      // D536: whose brain: the partner named, else the caller. The first partner's is Settings.brain,
      // the default every other partner follows until it has its own (partners.json).
      const ps = o.partners?.on() ? o.partners : undefined;
      const named = typeof a.partner === "string" && a.partner.trim() ? a.partner.trim() : "";
      const who = named ? ps?.byName(named) : ps?.get(ctx?.persona ?? DEFAULT_PARTNER);
      if (named && !who) return { ok: false, error: `No partner called "${named}". The user's partners: ${(ps?.list() ?? []).map((p) => p.name).join(", ") || "only you"}.` };
      const other = who && who.id !== DEFAULT_PARTNER ? who : undefined;
      const base = effectiveBrain(o.settings.get().brain, o.settings.brainChosen(), home);
      if (a.same === true) {
        if (!other) return { ok: false, error: "The first partner's is the default the others follow: say which model or agent instead." };
        if (other.brain) o.partners!.set(other.id, { brain: null });
        return { ok: true, partner: other.name, same: true, note: `Done: ${other.name} thinks with what the first partner does again (${harnessName(base.harness)}). One short line.` };
      }
      const cur = other?.brain ? { ...other.brain, auto: false } : base;
      const harness = typeof a.harness === "string" && a.harness ? a.harness : cur.harness;
      if (!isHarnessId(harness) || !HARNESSES[harness].partner) return { ok: false, error: `${harness} can't be what you think with.` };
      if (home && !home.find((x) => x.harness === harness)?.loggedIn) return { ok: false, error: `${harnessName(harness)} isn't signed in on the computer Ducter runs on. Say so in one line.` };
      const said = typeof a.model === "string" ? a.model.trim() : "";
      const effortSaid = typeof a.effort === "string" ? a.effort.trim().toLowerCase() : "";
      if (!said && !effortSaid && harness === cur.harness) return a.harness ? { ok: true, already: true, harness, note: "Already so: say it in one short line." } : { ok: false, error: "Say which model, AI agent or effort." };
      const list = await o.models?.get("local", harness, SWITCH_LIST_MS);
      let model: string | undefined;
      if (said) {
        const r = resolveModel(harness, said, list);
        if ("ambiguous" in r) return { ok: false, error: `"${said}" could be ${r.ambiguous.join(", ")}. Ask the user which, in one line.` };
        if ("none" in r) {
          if (!r.none.length) model = said;
          else return { ok: false, error: `${harnessName(harness)} has no model "${said}" here. It offers: ${r.none.join(", ")}.` };
        } else model = r.id;
      }
      // A model said keeps no effort of the old one; an effort alone keeps the model.
      if (!said && harness === cur.harness) model = cur.model;
      let effort: string | undefined;
      if (effortSaid) {
        const e = checkEffort(harness, model, effortSaid, list);
        if (!e.ok) return { ok: false, error: `Not set: ${e.why}. Say so in one line.` };
        effort = effortSaid;
      } else if (!said && harness === cur.harness) effort = cur.effort;
      const label = model ? (list?.find((m) => m.id === model)?.label ?? model) : undefined;
      const shown = { ...(who && ps && ps.list().length > 1 ? { partner: who.name } : {}), harness, ...(model ? { model, label } : {}), ...(effort ? { effort } : {}) };
      const brain = { harness, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
      const mine = !named || who?.id === (ctx?.persona ?? DEFAULT_PARTNER);
      if (other?.brain && harness === cur.harness && model === cur.model && effort === cur.effort) return { ok: true, already: true, ...shown, note: "Already so: say it in one short line." };
      if (!other && harness === cur.harness && model === cur.model && effort === cur.effort && !cur.auto) return { ok: true, already: true, ...shown, note: "Already so: say it in one short line." };
      if (other) {
        const r = o.partners!.set(other.id, { brain });
        if (!r.ok) return { ok: false, error: `Not set (${r.error}).` };
        return { ok: true, ...shown, note: mine ? "Done: from the user's next message you think with it; your name, memory and this conversation stay. One short line, nothing about sessions." : `Done: ${other.name} thinks with it from its next message; its own memory and conversation stay. One short line.` };
      }
      o.settings.set({ brain });
      const followers = (ps?.list() ?? []).filter((p) => p.id !== DEFAULT_PARTNER && !p.brain).map((p) => p.name);
      return { ok: true, ...shown, ...(followers.length ? { alsoFor: followers } : {}), note: `Done: from the user's next message ${mine ? "you think" : `${who?.name ?? "it"} thinks`} with it; name, memory and conversation stay.${followers.length ? ` It is the default, so ${followers.join(", ")} (no own setting) follow it too.` : ""} One short line, nothing about sessions.` };
    },
  );
}
