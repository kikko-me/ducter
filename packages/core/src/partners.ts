// D309: 伙伴们 / Partners. The partners on this home: the default (its name is persona.json's,
// Settings › 伙伴's rename) and up to three more, kept in partners.json. Each has its own
// conversation (channelOf(id) in the one Log), a name and a look; devices, projects, accounts
// and On hand are the person's and shared (design/personas.md).
//
// D486: on for every home (DUCTER_PARTNERS=off turns it off; opts.on in tests). With one partner
// nothing about partners shows. D312: a second partner answers in its own session, on its own view
// of core (partner-view.ts). D486: each has what it looks after (`about`, the person's words), and
// another can be removed: its id is never given again, so its conversation is never inherited.
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HARNESSES, brainAfter, brainAtSite, isHarnessId, type Bodies, type Brain, type HarnessId, type KeyProvider, type LogEvent, type PartnerAsk, type PickedBy, type TaskAgentId } from "@ducter/protocol";
import { agentIdOk } from "@ducter/protocol/src/harnesses.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { DEFAULT_PARTNER, PARTNERS_MAX, channelOf, cleanAbout, cleanPartnerProfile, isCustomFigureSlug, isFigure, isLook, lookForFigure, nextFigure, normalizePartnerOrder, partnerNameProblem, lastLine, type PartnerFigure, type PartnerFigureId, type PartnerInfo, type PartnerLast, type PartnerLook, type PartnerProfile } from "@ducter/protocol/src/partners.ts";
import { askOpen } from "@ducter/protocol/src/open-asks.ts";
import { createKept, past, type Kept as KeptViews } from "./kept.ts";
import { NEW_TASK_EFFORTS } from "./settings.ts";

export const PARTNERS_FILE = "partners.json";
/** How often a listened-to home looks whether another process changed partners.json. */
export const PARTNERS_LOOK_MS = 1000;

interface Kept {
  id: string;
  name: string;
  look: PartnerLook;
  /** D565 / #374: its figure (built-in or registered custom figure slug); absent: the pebble. */
  figure?: PartnerFigureId;
  createdAt: string;
  /** D486: what it looks after, in the person's words. */
  about?: string;
  /** #374: what the person's partner file says of how it talks, how it works and how its conversation opens (never the default's, D791 (f)). */
  profile?: PartnerProfile;
  /** D536: what it thinks with, when the person gave it its own (absent: the default partner's). */
  brain?: Brain;
  /** D1224: who picked it (absent: kept by a Ducter from before this was). */
  brainBy?: PickedBy;
  /** D770: the agent its tasks go to, when the person gave it its own (absent: New tasks start). */
  taskAgent?: TaskAgentId;
  /** D1085 (#771): the effort its tasks think at, when the person gave it its own (absent: New tasks start's). */
  taskEffort?: string;
  /** D967: someone else talks to it (absent: the person themself). */
  talks?: "other";
  /** D958: the kinds of things from the accounts the person gave it to tell them about. */
  looksOut?: string[];
}

/** D958: a few short kinds in the person's words ("出行"), each once; anything else is dropped. */
export function cleanLooksOut(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: string[] = [];
  for (const x of v) {
    const k = typeof x === "string" ? x.trim().slice(0, 24) : "";
    if (k && !out.some((o) => o.toLowerCase() === k.toLowerCase())) out.push(k);
  }
  return out.length ? out.slice(0, 12) : undefined;
}

/** D770: an agent another partner's tasks may go to: a built-in task harness, or a consented custom ACP agent when allowed. */
export function cleanTaskAgent(v: unknown, allowAgent?: (id: string) => boolean): TaskAgentId | undefined {
  if (typeof v !== "string") return undefined;
  if (isHarnessId(v)) return HARNESSES[v].task ? v : undefined;
  return agentIdOk(v) && !!allowAgent?.(v) ? v : undefined;
}

/** D536: a model or effort id as kept: one short token, no spaces or control characters. */
const shortId = (x: unknown, n: number): string | undefined => {
  if (typeof x !== "string") return undefined;
  const v = x.trim();
  return v && v.length <= n && !/[\s\p{Cc}]/u.test(v) ? v : undefined;
};

/** D536: a partner's own brain as kept: an agent that may be the partner, its model and effort; else none. */
export function cleanBrain(v: unknown): Brain | undefined {
  const b = v as { harness?: unknown; model?: unknown; effort?: unknown } | null | undefined;
  if (!b || typeof b !== "object" || typeof b.harness !== "string" || !isHarnessId(b.harness) || !HARNESSES[b.harness].partner) return undefined;
  const model = shortId(b.model, 80);
  const effort = shortId(b.effort, 20);
  return { harness: b.harness, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
}
interface File {
  defaultLook?: PartnerLook;
  /** D565 / #374: the default partner's figure, once the person changed it (absent: the pebble). */
  defaultFigure?: PartnerFigureId;
  /** D486: what the default partner looks after (once there are others), in the person's words. */
  defaultAbout?: string;
  others: Kept[];
  /** Custom display and shortcut order of partner ids (default included); absent: default first, then others. */
  order?: string[];
  /** D486: ids of removed partners: never given again (their conversations stay in the Log). */
  gone?: string[];
}

export type PartnerError = "empty" | "long" | "taken" | "full" | "unknown";

export interface Partners {
  /** Whether more than one partner is offered on this home (the preview flag). */
  on(): boolean;
  /** Every partner, the default first, with its conversation's open questions. */
  list(): PartnerInfo[];
  /** How many partners there are (no Log read; for a cheap "more than one" check). */
  count(): number;
  /** A partner by id (the default included). */
  get(id: string): PartnerInfo | undefined;
  /** Whether a client may show this partner's conversation. */
  has(id: string): boolean;
  add(input: { name: string; look?: unknown; /** D565 / #374 */ figure?: unknown; about?: unknown; /** #374 */ profile?: unknown; /** D536 */ brain?: unknown; /** D967 */ talks?: unknown }): { ok: true; partner: PartnerInfo } | { ok: false; error: PartnerError };
  /** A rename, a new look, what it looks after, or custom persona profile. The default's rename goes through settings (persona.json), not here. */
  set(id: string, patch: { name?: string; look?: unknown; /** D565 / #374 */ figure?: unknown; about?: unknown; /** #374: null clears it. */ profile?: unknown; /** D536: null: the default's again. */ brain?: unknown; /** D770: null: New tasks start again. */ taskAgent?: unknown; /** D1085: null: New tasks start's again. */ taskEffort?: unknown; /** D967: "me" | "other" */ talks?: unknown; /** D958: the kinds it looks out for ([] clears). */ looksOut?: unknown }): { ok: true; partner: PartnerInfo } | { ok: false; error: PartnerError };
  /** D1224: its own model is gone at the provider: the next one, set on its own record, when Ducter picked it. */
  modelGone(id: string, harness: string, model: string | undefined): string | undefined;
  /** D1224: a key for the other site of the same service was kept: those on it ask for the same model there. */
  brainToSite(provider: KeyProvider): void;
  /** D486: removes another partner (never the default). Its conversation stays in the Log; its tasks become the default's. */
  remove(id: string): { ok: true; partner: PartnerInfo } | { ok: false; error: PartnerError };
  /** Reorders partners for display and shortcuts (default included); persists in partners.json. */
  reorder(ids: readonly string[]): { ok: true; partners: PartnerInfo[] } | { ok: false; error: PartnerError };
  /** D967, D1222: who talked to it when the event `seq` was written (now, without one); undefined: not known. */
  talkedBy(id: string | undefined, seq?: number): "me" | "other" | undefined;
  /** D486: a partner by its name (trimmed, case folded), the default included. */
  byName(name: string): PartnerInfo | undefined;
  /** The name to say for an event's partner (push, the menu bar): its conversation's, else the default's. */
  nameOf(persona: string | undefined): string;
  /** D312: every partner's own open questions (On hand lists another partner's). */
  questions(): PartnerAsk[];
  /** D513: the last thing said in a partner's conversation, for the person's list of partners. */
  last(id: string): PartnerLast | undefined;
  /** #407: its conversation has words of its own the person hasn't read (the list's dot). */
  unread(id: string): boolean;
  /** Called after every change (ws sends every socket a fresh partners frame). */
  onChange(fn: () => void): () => void;
}

export function openPartners(opts: {
  /** D1279: what is kept of each one's questions, with what it was read from. */
  kept?: KeptViews;
  dataDir: string;
  log: LogStore;
  /** The default partner (core's persona): its name is read live (a rename shows at once). */
  persona: { id: string; name: string };
  on?: boolean;
  now?: () => Date;
  /** #374: optional registry of validated custom clay figures under <dataDir>/figures/. */
  customFigures?: { has(slug: string): boolean };
  /** D763 phase 2: optional validator allowing installed & consented custom ACP agent ids. */
  allowAgent?: (id: string) => boolean;
}): Partners {
  const path = join(opts.dataDir, PARTNERS_FILE);
  const now = opts.now ?? (() => new Date());
  const on = opts.on ?? process.env.DUCTER_PARTNERS !== "off";
  const listeners = new Set<() => void>();
  const validFigure = (v: unknown): v is PartnerFigureId => isFigure(v) || (typeof v === "string" && !!opts.customFigures?.has(v));
  // #374: preserve any valid custom figure slug already stored in partners.json even if its pack is
  // temporarily invalid or missing at read time; clients fall back to pebble only when drawing.
  const keepFigure = (v: unknown): v is PartnerFigureId => isFigure(v) || isCustomFigureSlug(v);

  const stamp = (): string => {
    try {
      const st = statSync(path);
      return `${st.ino}:${st.mtimeMs}:${st.ctimeMs}:${st.size}`;
    } catch {
      return "";
    }
  };

  const read = (): File => {
    try {
      if (!existsSync(path)) return { others: [] };
      const raw = JSON.parse(readFileSync(path, "utf8"));
      const others = (Array.isArray(raw?.others) ? raw.others : [])
        .filter((p: any) => typeof p?.id === "string" && /^[a-z0-9-]{1,40}$/.test(p.id) && p.id !== DEFAULT_PARTNER && typeof p?.name === "string" && p.name.trim())
        .slice(0, PARTNERS_MAX - 1)
        .map((p: any): Kept => {
          const profile = cleanPartnerProfile(p.profile);
          return {
            id: p.id,
            name: String(p.name).trim(),
            look: isLook(p.look) ? p.look : "sage",
            ...(keepFigure(p.figure) && p.figure !== "pebble" ? { figure: p.figure } : {}),
            createdAt: typeof p.createdAt === "string" ? p.createdAt : now().toISOString(),
            ...(cleanAbout(p.about) ? { about: cleanAbout(p.about) } : {}),
            ...(profile ? { profile } : {}),
            ...(cleanBrain(p.brain) ? { brain: cleanBrain(p.brain) } : {}),
            ...(p.brainBy === "you" || p.brainBy === "ducter" ? { brainBy: p.brainBy as PickedBy } : {}),
            ...(cleanTaskAgent(p.taskAgent, agentIdOk) ? { taskAgent: cleanTaskAgent(p.taskAgent, agentIdOk) } : {}),
            ...(typeof p.taskEffort === "string" && NEW_TASK_EFFORTS.includes(p.taskEffort) ? { taskEffort: p.taskEffort } : {}),
            ...(cleanLooksOut(p.looksOut) ? { looksOut: cleanLooksOut(p.looksOut) } : {}),
            ...(p.talks === "other" ? { talks: "other" as const } : {}),
          };
        });
      const gone = (Array.isArray(raw?.gone) ? raw.gone : []).filter((g: unknown): g is string => typeof g === "string" && /^[a-z0-9-]{1,40}$/.test(g));
      const rawOrder: string[] = (Array.isArray(raw?.order) ? raw.order : []).filter(
        (id: unknown): id is string => typeof id === "string" && (id === DEFAULT_PARTNER || /^[a-z0-9-]{1,40}$/.test(id)),
      );
      const order: string[] | undefined = rawOrder.length ? [...new Set<string>(rawOrder)].slice(0, PARTNERS_MAX) : undefined;
      return {
        ...(isLook(raw?.defaultLook) ? { defaultLook: raw.defaultLook } : {}),
        ...(keepFigure(raw?.defaultFigure) && raw.defaultFigure !== "pebble" ? { defaultFigure: raw.defaultFigure } : {}),
        ...(cleanAbout(raw?.defaultAbout) ? { defaultAbout: cleanAbout(raw.defaultAbout) } : {}),
        others,
        ...(order ? { order } : {}),
        ...(gone.length ? { gone } : {}),
      };
    } catch (err) {
      console.warn("[partners] couldn't read partners.json:", (err as Error).message);
      return { others: [] };
    }
  };
  let file = read();
  /** Who talked to each partner, and since which event: kept in the Log, for one that was changed or removed since. */
  const talked = new Map<string, { seq: number; talks: "me" | "other"; found?: true }[]>();
  const heard = (seq: number, b: Bodies["partner_talks"]) => void talked.set(b.id, [...(talked.get(b.id) ?? []), { seq, talks: b.talks, ...(b.found ? { found: true as const } : {}) }]);
  for (const e of opts.log.read({ stream: "partners", kinds: ["partner_talks"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) heard(e.seq, e.body as Bodies["partner_talks"]);
  /** made: the partner made here just now; before it, nobody talked to it. */
  const noteTalks = (made?: string) => {
    for (const p of file.others) {
      const talks = p.talks === "other" ? ("other" as const) : ("me" as const);
      const had = talked.get(p.id);
      if (had?.at(-1)?.talks === talks) continue;
      const body = { id: p.id, talks, ...(had || p.id === made ? {} : { found: true as const }) };
      heard(opts.log.append({ stream: "partners", origin: "system", kind: "partner_talks", body }).seq, body);
    }
  };
  noteTalks();
  let lastStamp = stamp();
  let syncing = false;
  let watcher: ReturnType<typeof setInterval> | undefined;

  const notifyListeners = () => {
    syncing = true;
    try {
      for (const fn of listeners) fn();
    } finally {
      syncing = false;
    }
  };

  /** Re-reads partners.json when an external writer (e.g. `ducter partner import`) updated it on disk. */
  const sync = (notify = true): boolean => {
    if (syncing) return false;
    const cur = stamp();
    if (cur === lastStamp) return false;
    lastStamp = cur;
    file = read();
    noteTalks();
    if (notify && listeners.size) notifyListeners();
    return true;
  };

  // An external writer (`ducter partner import` in another process) is noticed by a 1 s look at
  // partners.json's stamp while someone listens, and by every read. Not fs.watch on the data dir: it
  // fired on every Log write there and its close hung the home's stop (#376: core.stop() never
  // resolved in every startCore test).
  const ensureWatcher = () => {
    if (watcher || !listeners.size) return;
    watcher = setInterval(() => sync(true), PARTNERS_LOOK_MS);
    (watcher as { unref?: () => void }).unref?.();
  };

  const stopWatcher = () => {
    if (!watcher) return;
    clearInterval(watcher);
    watcher = undefined;
  };

  const save = (made?: string) => {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(file, null, 2), { mode: 0o600 });
    renameSync(tmp, path);
    lastStamp = stamp();
    noteTalks(made);
    notifyListeners();
  };

  /** Open questions of a partner's own conversation: its decisions minus their resolutions (no task's). */
  const clock = { now: () => now().getTime() };
  const kept = opts.kept ?? createKept({ clock });
  // What needs the person hurts most when it is old: read anew one time in twenty (three reads of the Log, 5 ms on a big home).
  const questions = kept.view("a partner's open questions", (id): PartnerAsk[] => {
    const stream = channelOf(id);
    const open = new Map<string, PartnerAsk>();
    for (const e of opts.log.read({ stream, kinds: ["decision"], limit: 500 }) as LogEvent<"decision">[]) {
      const d = e.body as Bodies["decision"];
      // D517, D608: an offer never needs the person (D453), and neither does a default already
      // due: the one shared predicate says so everywhere (open-asks.ts).
      const due = askOpen(d, { now: 0 }) && !askOpen(d, { now: Number.POSITIVE_INFINITY }) ? Date.parse(d.defaultAt!) : undefined;
      if (!d.taskId && askOpen(d, { now: 0 }) && !(due !== undefined && past(clock, due - 1))) open.set(d.decisionId, { persona: id, decisionId: d.decisionId, question: d.question, at: e.ts });
    }
    if (!open.size) return [];
    // D517: a question put off till later (晚点再问我, D382) needs the person again only at its time.
    for (const s of stream === "channel" ? ["channel"] : [stream, "channel"])
      for (const e of opts.log.read({ stream: s, kinds: ["decision_later"], limit: 2000 })) {
        const l = e.body as Bodies["decision_later"];
        const until = Date.parse(l.until);
        if (open.has(l.decisionId) && until && !past(clock, until - 1)) open.delete(l.decisionId); // a time nobody can read puts nothing off
      }
    // D312: a resolution lands in its question's own conversation; before D312 in the default's.
    const streams = stream === "channel" ? ["channel"] : [stream, "channel"];
    for (const s of streams) for (const e of opts.log.read({ stream: s, kinds: ["decision_resolved"], limit: 2000 })) open.delete((e.body as Bodies["decision_resolved"]).decisionId);
    return [...open.values()];
  }, { check: 20 });
  const asks = (id: string): number => questions(id).length;

  const defaultInfo = (): PartnerInfo => ({ id: DEFAULT_PARTNER, name: opts.persona.name, look: file.defaultLook ?? "sand", ...(file.defaultFigure ? { figure: file.defaultFigure } : {}), asks: asks(DEFAULT_PARTNER), ...(file.defaultAbout ? { about: file.defaultAbout } : {}) });
  const info = (p: Kept): PartnerInfo => ({ id: p.id, name: p.name, look: p.look, ...(p.figure ? { figure: p.figure } : {}), asks: asks(p.id), ...(p.about ? { about: p.about } : {}), ...(p.profile ? { profile: p.profile } : {}), ...(p.brain ? { brain: p.brain } : {}), ...(p.taskAgent ? { taskAgent: p.taskAgent } : {}), ...(p.taskEffort ? { taskEffort: p.taskEffort } : {}), ...(p.talks ? { talks: p.talks } : {}), ...(p.looksOut?.length ? { looksOut: p.looksOut } : {}) });
  const naturalIds = (others = file.others): string[] => [DEFAULT_PARTNER, ...(on ? others.map((p) => p.id) : [])];
  const orderedIds = (): string[] => (on && file.others.length ? normalizePartnerOrder(file.order, naturalIds()) : [DEFAULT_PARTNER]);
  const listOrdered = (): PartnerInfo[] => {
    if (!on || !file.others.length) return [defaultInfo()];
    const byId = new Map<string, PartnerInfo>([[DEFAULT_PARTNER, defaultInfo()], ...file.others.map((p): [string, PartnerInfo] => [p.id, info(p)])]);
    return orderedIds().map((id) => byId.get(id)!).filter(Boolean);
  };
  const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
  const names = (except?: string) => [opts.persona.name, ...file.others.map((p) => p.name)].filter((_, i) => (i === 0 ? except !== DEFAULT_PARTNER : file.others[i - 1]!.id !== except));
  const takenLooks = () => [file.defaultLook ?? "sand", ...file.others.map((p) => p.look)];
  const takenFigures = (): PartnerFigure[] =>
    [file.defaultFigure ?? "pebble", ...file.others.map((p) => p.figure ?? "pebble")].filter((f): f is PartnerFigure => isFigure(f));
  const newId = () => {
    for (let n = file.others.length + 2; ; n++) {
      const id = `p${n}`;
      if (!file.others.some((p) => p.id === id) && !(file.gone ?? []).includes(id)) return id;
    }
  };

  return {
    on: () => on,
    count: () => (on ? 1 + file.others.length : 1),
    list: () => {
      sync(true);
      return listOrdered();
    },
    get(id) {
      sync(true);
      if (id === DEFAULT_PARTNER) return defaultInfo();
      const p = on ? file.others.find((o) => o.id === id) : undefined;
      return p && info(p);
    },
    has: (id) => {
      sync(true);
      return id === DEFAULT_PARTNER || (on && file.others.some((p) => p.id === id));
    },
    add(input) {
      sync(false);
      if (!on || file.others.length >= PARTNERS_MAX - 1) return { ok: false, error: "full" };
      const name = String(input.name ?? "").trim();
      const why = partnerNameProblem(name, names());
      if (why) return { ok: false, error: why };
      const about = cleanAbout(input.about);
      const profile = cleanPartnerProfile(input.profile);
      const brain = input.brain !== undefined ? cleanBrain(input.brain) : undefined;
      if (input.figure !== undefined && !validFigure(input.figure)) return { ok: false, error: "unknown" };
      // D565: a new partner arrives as the first figure nobody has, in that figure's own clay unless taken.
      const figure: PartnerFigureId = validFigure(input.figure) ? input.figure : nextFigure(takenFigures());
      const look = isLook(input.look) ? input.look : isFigure(figure) ? lookForFigure(figure, takenLooks()) : lookForFigure("bun", takenLooks());
      const kept: Kept = {
        id: newId(),
        name,
        look,
        ...(figure !== "pebble" ? { figure } : {}),
        createdAt: now().toISOString(),
        ...(about ? { about } : {}),
        ...(profile ? { profile } : {}),
        ...(brain ? { brain, brainBy: "you" as const } : {}),
        ...(input.talks === "other" ? { talks: "other" as const } : {}),
      };
      const others = [...file.others, kept];
      const nextOrder = file.order ? normalizePartnerOrder([...file.order, kept.id], naturalIds(others)) : undefined;
      const { order: _wasOrder, ...rest } = file;
      file = { ...rest, others, ...(nextOrder && !sameIds(nextOrder, naturalIds(others)) ? { order: nextOrder } : {}) };
      save(kept.id);
      return { ok: true, partner: info(kept) };
    },
    set(id, patch) {
      sync(false);
      if (id === DEFAULT_PARTNER) {
        if (patch.name !== undefined) return { ok: false, error: "unknown" }; // settings_set renames the default
        if (patch.brain !== undefined) return { ok: false, error: "unknown" }; // D536: the default's is Settings.brain
        if (patch.taskAgent !== undefined) return { ok: false, error: "unknown" }; // D770: the default's is New tasks start
        if (patch.taskEffort !== undefined) return { ok: false, error: "unknown" }; // D1085: so is its effort
        if (patch.looksOut !== undefined) return { ok: false, error: "unknown" }; // D958: the default's is everything not given
        if (patch.talks !== undefined) return { ok: false, error: "unknown" }; // D967: the default partner is the person's own
        // D791 (f): the default's character is its Mem identity and Settings, never a profile.
        if (patch.profile !== undefined) return { ok: false, error: "unknown" };
        if (patch.look === undefined && patch.about === undefined && patch.figure === undefined) return { ok: false, error: "unknown" };
        if (patch.look !== undefined && !isLook(patch.look)) return { ok: false, error: "unknown" };
        if (patch.figure !== undefined && !validFigure(patch.figure)) return { ok: false, error: "unknown" };
        const about = patch.about !== undefined ? cleanAbout(patch.about) : file.defaultAbout;
        const figure = patch.figure !== undefined ? (patch.figure as PartnerFigureId) : file.defaultFigure;
        const { defaultAbout: _was, defaultFigure: _fig, ...rest } = file;
        file = {
          ...rest,
          ...(patch.look !== undefined ? { defaultLook: patch.look as PartnerLook } : {}),
          ...(figure && figure !== "pebble" ? { defaultFigure: figure } : {}),
          ...(about ? { defaultAbout: about } : {}),
        };
        save();
        return { ok: true, partner: defaultInfo() };
      }
      const at = on ? file.others.findIndex((p) => p.id === id) : -1;
      if (at < 0) return { ok: false, error: "unknown" };
      const was = file.others[at]!;
      let next = was;
      if (patch.name !== undefined) {
        const name = String(patch.name).trim();
        const why = partnerNameProblem(name, names(id));
        if (why) return { ok: false, error: why };
        next = { ...next, name };
      }
      if (patch.look !== undefined) {
        if (!isLook(patch.look)) return { ok: false, error: "unknown" };
        next = { ...next, look: patch.look };
      }
      if (patch.figure !== undefined) {
        if (!validFigure(patch.figure)) return { ok: false, error: "unknown" };
        const { figure: _was, ...rest } = next;
        next = patch.figure === "pebble" ? rest : { ...rest, figure: patch.figure };
      }
      if (patch.about !== undefined) {
        const about = cleanAbout(patch.about);
        const { about: _was, ...rest } = next;
        next = about ? { ...rest, about } : rest;
      }
      if (patch.profile !== undefined) {
        const profile = patch.profile === null ? undefined : cleanPartnerProfile(patch.profile);
        const { profile: _was, ...rest } = next;
        next = profile ? { ...rest, profile } : rest;
      }
      if (patch.brain !== undefined) {
        // D536: null is the default partner's again; anything it can't think with is refused.
        const brain = patch.brain === null ? undefined : cleanBrain(patch.brain);
        if (patch.brain !== null && !brain) return { ok: false, error: "unknown" };
        const { brain: was, brainBy, ...rest } = next;
        const by = was && brain && was.harness === brain.harness && was.model === brain.model && was.effort !== brain.effort ? brainBy : "you";
        next = brain ? { ...rest, brain, ...(by ? { brainBy: by } : {}) } : rest;
      }
      if (patch.taskAgent !== undefined) {
        // D770: null is New tasks start again; an agent that doesn't do tasks is refused.
        const taskAgent = patch.taskAgent === null ? undefined : cleanTaskAgent(patch.taskAgent, opts.allowAgent);
        if (patch.taskAgent !== null && !taskAgent) return { ok: false, error: "unknown" };
        const { taskAgent: _was, ...rest } = next;
        next = taskAgent ? { ...rest, taskAgent } : rest;
      }
      if (patch.taskEffort !== undefined) {
        // D1085: null is New tasks start's effort again; a word that is no level is refused.
        const taskEffort = patch.taskEffort === null ? undefined : typeof patch.taskEffort === "string" && NEW_TASK_EFFORTS.includes(patch.taskEffort) ? patch.taskEffort : undefined;
        if (patch.taskEffort !== null && !taskEffort) return { ok: false, error: "unknown" };
        const { taskEffort: _was, ...rest } = next;
        next = taskEffort ? { ...rest, taskEffort } : rest;
      }
      if (patch.looksOut !== undefined) {
        const looksOut = cleanLooksOut(patch.looksOut);
        const { looksOut: _was, ...rest } = next;
        next = looksOut ? { ...rest, looksOut } : rest;
      }
      if (patch.talks !== undefined) {
        // D967: 谁在跟它说话: someone else's words are never quoted for the owner.
        if (patch.talks !== "me" && patch.talks !== "other") return { ok: false, error: "unknown" };
        const { talks: _was, ...rest } = next;
        next = patch.talks === "other" ? { ...rest, talks: "other" } : rest;
      }
      file = { ...file, others: file.others.map((p, i) => (i === at ? next : p)) };
      save();
      return { ok: true, partner: info(next) };
    },
    modelGone(id, harness, model) {
      sync(false);
      const p = file.others.find((x) => x.id === id);
      const brain = p && brainAfter(p.brain, p.brainBy, harness, model);
      if (!brain) return undefined;
      file = { ...file, others: file.others.map((x) => (x.id === id ? { ...x, brain, brainBy: "ducter" as const } : x)) };
      save();
      return brain.model;
    },
    brainToSite(provider) {
      sync(false);
      const others = file.others.map((p) => ({ ...p, ...((b) => (b ? { brain: b } : {}))(brainAtSite(p.brain, provider)) }));
      if (JSON.stringify(others) === JSON.stringify(file.others)) return;
      file = { ...file, others };
      save();
    },
    remove(id) {
      sync(false);
      const at = on && id !== DEFAULT_PARTNER ? file.others.findIndex((p) => p.id === id) : -1;
      if (at < 0) return { ok: false, error: "unknown" };
      const was = file.others[at]!;
      const others = file.others.filter((_, i) => i !== at);
      const natural = naturalIds(others);
      const nextOrder = file.order && others.length ? normalizePartnerOrder(file.order.filter((x) => x !== id), natural) : undefined;
      const { order: _wasOrder, ...rest } = file;
      file = { ...rest, others, ...(nextOrder && !sameIds(nextOrder, natural) ? { order: nextOrder } : {}), gone: [...new Set([...(file.gone ?? []), id])] };
      save();
      return { ok: true, partner: info(was) };
    },
    reorder(ids) {
      sync(false);
      if (!on || !file.others.length || !Array.isArray(ids)) return { ok: false, error: "unknown" };
      const natural = naturalIds();
      const valid = new Set(natural);
      let matched = 0;
      for (const id of ids) if (typeof id === "string" && valid.has(id)) matched++;
      if (!matched) return { ok: false, error: "unknown" };
      const nextOrder = normalizePartnerOrder(ids, natural);
      const currentOrder = orderedIds();
      if (!sameIds(nextOrder, currentOrder)) {
        const { order: _wasOrder, ...rest } = file;
        file = sameIds(nextOrder, natural) ? rest : { ...rest, order: nextOrder };
        save();
      }
      return { ok: true, partners: listOrdered() };
    },
    talkedBy(id, seq) {
      if (!id || id === DEFAULT_PARTNER) return "me";
      sync(true);
      const had = talked.get(id) ?? [];
      if (seq === undefined) return had.at(-1)?.talks;
      const then = had.findLast((x) => x.seq <= seq);
      return then?.talks ?? (had[0]?.found ? undefined : had[0]?.talks);
    },
    byName(name) {
      sync(true);
      const n = name.trim().toLocaleLowerCase();
      if (!n) return undefined;
      if (opts.persona.name.trim().toLocaleLowerCase() === n) return defaultInfo();
      const p = on ? file.others.find((o) => o.name.toLocaleLowerCase() === n) : undefined;
      return p && info(p);
    },
    nameOf(persona) {
      sync(true);
      if (!persona || persona === DEFAULT_PARTNER) return opts.persona.name;
      return file.others.find((p) => p.id === persona)?.name ?? opts.persona.name;
    },
    last(id) {
      // The newest words of its conversation: the person's, its replies, its acks, its questions.
      const [e] = opts.log.read({ stream: channelOf(id), kinds: ["user_msg", "ai_msg", "ack", "decision"], limit: 1 });
      if (!e) return undefined;
      const b = e.body as { text?: unknown; question?: unknown };
      const text = lastLine(e.kind === "decision" ? b.question : b.text);
      return text ? { text, at: e.ts, ...(e.kind === "user_msg" ? { you: true } : {}) } : undefined;
    },
    unread(id) {
      // #407: the partner's own newest words (a reply, an ack, a report, a question) against how far
      // the person has read that conversation: its own read_receipt, or their own words after it
      // (written from a chat app, they had read it there). Typing, states and receipts never count.
      const stream = channelOf(id);
      const [said] = opts.log.read({ stream, kinds: ["ai_msg", "ack", "decision"], limit: 1 });
      if (!said) return false;
      const [read] = opts.log.read({ stream, kinds: ["read_receipt"], limit: 1 });
      const [own] = opts.log.read({ stream, kinds: ["user_msg"], limit: 1 });
      const upTo = Math.max(read ? (read.body as { upToSeq: number }).upToSeq : 0, own?.seq ?? 0);
      return said.seq > upTo;
    },
    questions: () => {
      sync(true);
      return on && file.others.length ? orderedIds().flatMap(questions) : [];
    },
    onChange(fn) {
      listeners.add(fn);
      ensureWatcher();
      return () => {
        listeners.delete(fn);
        if (!listeners.size) stopWatcher();
      };
    },
  };
}
