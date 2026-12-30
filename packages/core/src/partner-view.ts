// D312: a second partner answers. Two pieces:
//
// 1. whose (createWhose): which partner an event belongs to, and where core's own writes to the
//    conversation go. Every core module still writes to "channel"; with more than one partner the
//    Log's append routes such a write to the conversation of the partner it is for: a task's (its
//    card's persona), a question's, a wait's, a call's or a routine's (the partner that started
//    it: its first event was in that partner's conversation), or the partner whose tool call core
//    is handling (acting.ts). Anything else stays the default's (proactive notes, chat apps, the
//    first words, the home's own questions).
//
// 2. partnerView: the core a second partner's session runs on (createPartner(view, runner)). It
//    reads and writes "channel" and "partner" as its own streams (channel:<id>, partner:<id>), sees
//    only its own tasks, conversation and waits, registers its tools on its own partner role, and
//    keeps its own digests, activity and memory port. The default partner keeps the core itself.
import type { Brain, HarnessId, LogEvent, TaskCard } from "@ducter/protocol";
import type { AppendInput, BrainHoldPort, CoreApi, LogStore, MemIdentity, SpineStore, TaskMemoryPort, TaskRegistry } from "@ducter/protocol/src/internal.ts";
import type { KeepsApi } from "@ducter/protocol/src/keeps.ts";
import { DEFAULT_PARTNER, channelOf, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { actingPersona } from "./acting.ts";
import type { CoreMcpHub } from "./mcp.ts";

/** Body fields that tie later events to the partner whose conversation the first one was in. */
const KEYS = ["decisionId", "waiterId", "callId", "routineId", "noteId", "keepId"] as const;
/** The kinds that carry those keys, read once at start (a restart keeps routing). */
const KEYED_KINDS = ["decision", "waiter", "phone_call", "routine", "finds", "connection_call", "keep"] as const;

export interface Whose {
  /** The partner an event is for: another partner's id, or DEFAULT_PARTNER. */
  ofEvent(e: LogEvent): string;
  /** The partner a task is for. */
  ofTask(taskId: string | undefined): string;
  /** Where a write goes: a write to "channel" that belongs to another partner goes to its conversation. */
  route<K extends AppendInput>(input: K): K;
  /** Learns the keys of an event just written (wired to the Log's subscribe). */
  learn(e: LogEvent): void;
}

export function createWhose(o: { log: LogStore; tasks: Pick<TaskRegistry, "get">; isOther: (id: string | undefined) => boolean }): Whose {
  const keys = new Map<string, string>(); // `${field}:${value}` -> another partner's id
  const ofTask = (taskId: string | undefined): string => {
    const p = taskId ? o.tasks.get(taskId)?.persona : undefined;
    return o.isOther(p) ? p! : DEFAULT_PARTNER;
  };
  const ofStream = (stream: string): string | undefined => {
    const conv = partnerOfStream(stream);
    if (conv !== undefined) return o.isOther(conv) ? conv : DEFAULT_PARTNER;
    if (stream === "partner") return DEFAULT_PARTNER;
    if (stream.startsWith("partner:")) return o.isOther(stream.slice(8)) ? stream.slice(8) : DEFAULT_PARTNER;
    if (stream.startsWith("task:")) return ofTask(stream.slice(5));
    // A Keep's stream says whose it is once its `keep` event was learned (D713 persoffer).
    if (stream.startsWith("keep:")) return keys.get(`keepId:${stream.slice(5)}`);
    return undefined;
  };
  /** Another partner named by a body's task or keys; undefined: none (the default's, or nobody's). */
  const ofBody = (body: unknown): string | undefined => {
    if (!body || typeof body !== "object") return undefined;
    const b = body as Record<string, unknown>;
    if (typeof b.taskId === "string") {
      const t = ofTask(b.taskId);
      if (t !== DEFAULT_PARTNER) return t;
      if (o.tasks.get(b.taskId)) return undefined; // the default's task
    }
    if (o.isOther(b.persona as string | undefined) && typeof b.routineId === "string") return b.persona as string;
    for (const k of KEYS) {
      const v = b[k];
      if (typeof v === "string") {
        const p = keys.get(`${k}:${v}`);
        if (p) return p;
      }
    }
    return undefined;
  };
  const learn = (e: LogEvent) => {
    const b = e.body as Record<string, unknown> | undefined;
    if (!b || typeof b !== "object") return;
    // A routine and a Keep name their owner in the body; everything else learns it from the stream
    // its first event landed on.
    const owner = e.kind === "routine" || e.kind === "keep" ? (o.isOther(b.persona as string) ? (b.persona as string) : undefined) : (() => {
      const s = ofStream(e.stream);
      return s && s !== DEFAULT_PARTNER ? s : undefined;
    })();
    if (!owner) return;
    for (const k of KEYS) if (typeof b[k] === "string") keys.set(`${k}:${b[k]}`, owner);
  };
  for (const e of o.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: [...KEYED_KINDS] })) learn(e);

  return {
    ofTask,
    ofEvent(e) {
      const s = ofStream(e.stream);
      if (s !== undefined) return s;
      if (e.kind === "routine") return o.isOther((e.body as { persona?: string }).persona) ? (e.body as { persona: string }).persona : DEFAULT_PARTNER;
      return ofBody(e.body) ?? (o.isOther(e.persona) ? e.persona : DEFAULT_PARTNER);
    },
    route(input) {
      if (input.stream !== "channel") {
        // D713 (persoffer): a stream that is not the default conversation keeps its stream, but
        // a write about another partner's work is stamped with that partner — before, every such event
        // (a waiter's look, a task_state, a Keep's round, a living message, a subject_info…) fell back
        // to the home's persona and read "default" on a task or Keep of another partner's. Once a
        // write names a partner (its caller passed the persona), it is never restamped.
        const owner = ofBody(input.body) ?? ofStream(input.stream);
        if (!owner || !o.isOther(owner) || input.persona != null) return input;
        return { ...input, persona: owner };
      }
      // D486: words passed on by another partner are for the conversation they were addressed to.
      if ((input.body as { passed?: unknown } | undefined)?.passed) return input;
      const acting = actingPersona();
      const owner = ofBody(input.body) ?? (o.isOther(acting) ? acting : undefined);
      if (!owner || !o.isOther(owner)) return input;
      return { ...input, stream: channelOf(owner), persona: input.persona ?? owner };
    },
    learn,
  };
}

/** An event as another partner's session sees it: its own conversation as "channel", its own stream as "partner". */
export function asSeenBy<E extends LogEvent>(id: string, e: E): E {
  if (e.stream === channelOf(id)) return { ...e, stream: "channel" };
  if (e.stream === `partner:${id}`) return { ...e, stream: "partner" };
  return e;
}

/** D312: a second partner's digests, kept in the one spine table under ids of its own (`<id>/S0001`). */
export function scopedSpine(spine: SpineStore, persona: string): SpineStore {
  const pre = `${persona}/`;
  return {
    list: () => spine.list().filter((r) => r.id.startsWith(pre)).map((r) => ({ ...r, id: r.id.slice(pre.length) })),
    freeze: (r) => {
      const rec = spine.freeze({ ...r, id: pre + r.id });
      return { ...rec, id: r.id };
    },
    has: (id) => (spine.has ? spine.has(pre + id) : spine.list().some((r) => r.id === pre + id)),
    attempt: (a) => spine.attempt({ ...a, writer: `${persona}:${a.writer}` }),
    attempts: (limit) => spine.attempts(limit),
    recalled: (r) => spine.recalled(r),
  };
}

/**
 * D948 (#541): the default partner's own digests in the one spine table. A sub-partner's rows are
 * under `<id>/`; an epoch frozen before this fix may have rolled their parts into the default's
 * list. `list()` hides both. A dropped epoch's own segments stay listed (active again), so the next
 * roll-up writes a clean epoch; the frozen rows are never touched. `has()` asks the raw table, so an
 * id hidden from the list still blocks reuse.
 */
export function defaultSpine(spine: SpineStore): SpineStore {
  return {
    list() {
      const own = spine.list().filter((r) => !r.id.includes("/"));
      const segments = own.filter((r) => r.kind === "segment");
      return own.filter((r) => {
        if (r.kind !== "epoch") return true;
        const ids = (r.body as { segments?: unknown } | undefined)?.segments;
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) return false;
        const inside = new Set(segments.filter((s) => s.fromSeq >= r.fromSeq && s.toSeq <= r.toSeq).map((s) => s.id));
        if (ids.length !== inside.size) return false;
        const seen = new Set<string>();
        for (const id of ids) {
          if (seen.has(id) || !inside.has(id)) return false;
          seen.add(id);
        }
        return true;
      });
    },
    freeze: (r) => spine.freeze(r),
    has: (id) => (spine.has ? spine.has(id) : spine.list().some((r) => r.id === id)),
    attempt: (a) => spine.attempt(a),
    attempts: (limit) => spine.attempts(limit),
    recalled: (r) => spine.recalled(r),
    ...(spine.memSettled ? { memSettled: () => spine.memSettled!() } : {}),
    ...(spine.memSettle ? { memSettle: (id, outcome) => spine.memSettle!(id, outcome) } : {}),
  };
}

/** D631 (#243): another partner's own Keeps: its reads return only its own, and a make is its own. */
function scopedKeeps(keeps: KeepsApi, id: string): KeepsApi {
  const own = (id: string) => {
    const k = keeps.get(id);
    return k && k.persona === id ? k : undefined;
  };
  const mine = (keepId: string) => !!own(keepId);
  return {
    all: () => keeps.all().filter((k) => k.persona === id),
    get: (keepId) => own(keepId),
    ofTask: (taskId) => {
      const found = keeps.ofTask(taskId);
      return found && mine(found.id) ? found : undefined;
    },
    isRound: (taskId) => mine(keeps.ofTask(taskId)?.id ?? "") && keeps.isRound(taskId),
    sheets: (persona) => (persona === id ? keeps.sheets(id) : []),
    ended: (persona) => (persona === id ? keeps.ended(id) : []),
    page: (keepId) => (mine(keepId) ? keeps.page(keepId) : undefined),
    act: (keepId, a, by) => (mine(keepId) ? keeps.act(keepId, a, by) : Promise.resolve({ ok: false as const, message: "That one isn't this partner's." })),
    make: (input) => keeps.make({ ...input, persona: id }),
    change: (keepId, c, o) => (mine(keepId) ? keeps.change(keepId, c, o) : Promise.resolve({ ok: false as const, error: "That one isn't this partner's." })),
    ring: (token, label) => keeps.ring(token, label),
    takeBell: (keepId) => (mine(keepId) ? keeps.takeBell(keepId) : undefined),
    propose: (keepId, said) => (mine(keepId) ? keeps.propose(keepId, said) : Promise.resolve({ ok: false as const, said, error: "That one isn't this partner's." })),
    sync: () => keeps.sync(),
    say: (keepId) => (mine(keepId) ? keeps.say(keepId) : ""),
    stop: () => keeps.stop(),
  };
}

export interface PartnerViewOptions {
  core: CoreApi;
  id: string;
  whose: Whose;
  mcp: CoreMcpHub;
  /** The partner's name now (a rename shows at its next session). */
  name: () => string;
  /** Its L1 identity text. */
  identity: () => string;
  /** Its own Mem identity, once bound (D18, D141). */
  mem: () => MemIdentity | undefined;
  /**
   * D948 (#541): the raw spine table, before the default's own filter. A sub-partner's rows live
   * under `<id>/`, so wrapping this is what keeps every sub-partner's digests; absent: core.spine.
   */
  spine?: SpineStore;
  /** What it is doing while the person waits: to the sockets showing it only. */
  activity: CoreApi["activity"];
  /** Its memory for its own tasks (createPartner sets it). */
  setTaskMemory: (port: TaskMemoryPort | undefined) => void;
  /** D536: what it thinks with when the person gave it its own (read live); absent: the default partner's. */
  brain?: () => Brain | undefined;
  /** D1224: its own model is gone at the provider: the next one, when Ducter picked it (partners.modelGone). */
  modelGone?: (harness: string, model: string | undefined) => string | undefined;
}

/** The core as another partner's session sees it. */
export function partnerView(o: PartnerViewOptions): CoreApi {
  const { core, id, whose } = o;
  const conv = channelOf(id);
  const own = `partner:${id}`;
  const raw = core.log;
  // D948: a sub-partner always wraps the unfiltered table, never the default's own view.
  const rawSpine = o.spine ?? core.spine;
  const toRaw = (s: string | undefined) => (s === "channel" ? conv : s === "partner" ? own : s);
  const fromRaw = <E extends LogEvent>(e: E): E => (e.stream === conv ? { ...e, stream: "channel" } : e.stream === own ? { ...e, stream: "partner" } : e);
  const mine = (e: LogEvent) => whose.ofEvent(e) === id;
  /** A stream read by name: another partner's conversation or task is none of its business. */
  const readable = (s: string) => {
    if (s === conv || s === own) return true;
    if (partnerOfStream(s) !== undefined || s === "partner" || s.startsWith("partner:")) return false;
    if (s.startsWith("task:")) return whose.ofTask(s.slice(5)) === id;
    return true;
  };
  const log: LogStore = {
    append(input) {
      const s = toRaw(input.stream)!;
      return fromRaw(raw.append({ ...input, stream: s, persona: input.persona ?? id }));
    },
    read(q) {
      const s = toRaw(q.stream);
      if (s !== undefined) return readable(s) ? raw.read({ ...q, stream: s }).map(fromRaw) : [];
      return raw.read(q).filter(mine).map(fromRaw);
    },
    search(query, q) {
      const s = toRaw(q?.stream);
      if (s !== undefined) return readable(s) ? raw.search(query, { ...q, stream: s }).map(fromRaw) : [];
      return raw.search(query, q).filter(mine).map(fromRaw);
    },
    head: () => raw.head(),
    subscribe: (fn) => raw.subscribe((e) => (mine(e) ? fn(fromRaw(e)) : undefined)),
  };
  const ownTask = (c: TaskCard | undefined) => (c && whose.ofTask(c.taskId) === id ? c : undefined);
  const tasks: TaskRegistry = {
    get: (t) => ownTask(core.tasks.get(t)),
    list: () => core.tasks.list().filter((c) => whose.ofTask(c.taskId) === id),
    stopOf: (t) => (ownTask(core.tasks.get(t)) ? core.tasks.stopOf(t) : undefined),
    onHand: () => core.tasks.onHand(),
    namesNow: (_persona, not) => core.tasks.namesNow?.(id, not) ?? [], // D1226: its own rows only
    setState: (t, a, r, why) => core.tasks.setState(t, a, r, why),
  };
  // D536: its own brain, when the person gave it one: its session, digests and looks run on it.
  const ownBrain = () => o.brain?.();
  const settings = core.settings && {
    get: () => {
      const s = core.settings!.get();
      const b = ownBrain();
      return b ? { ...s, brain: b } : s;
    },
    modelGone: (h: string, m: string | undefined) => (ownBrain() ? o.modelGone?.(h, m) : core.settings!.modelGone?.(h, m)),
    // Forgetting, correcting and the trusted agents are the default's (Settings › 伙伴), for now.
    setForgetter: () => {},
    setCorrector: () => {},
    setReplacer: () => {},
    setFeedback: () => {},
    setMemState: (s: "connected" | "missing") => core.settings!.setMemState(s),
  };
  // D536: the holds as seen from its own agent while it has one, else the default's view of them.
  const hold = core.brainHold;
  const asOwn = hold?.as?.(() => ownBrain()?.harness ?? ("claude-code" as HarnessId));
  const ownHold = () => (ownBrain() && asOwn ? asOwn : undefined);
  const pick = () => ownHold() ?? hold!;
  const holdPort: BrainHoldPort | undefined = hold && {
    now: () => pick().now(),
    hit: (h) => pick().hit(h),
    owed: () => pick().owed(),
    told: () => pick().told(),
    ...(hold.ahead ? { ahead: () => (pick().ahead ?? hold.ahead!)() } : {}),
    ok: (h) => hold.ok(h),
    ...(hold.again ? { again: (h: string) => hold.again!(h) } : {}),
    onChange: (fn) => hold.onChange(fn),
    ...(hold.blind ? { blind: () => hold.blind!() } : {}),
  };
  let taskMemory: TaskMemoryPort | undefined;
  const view: CoreApi = {
    log,
    tasks,
    ...(core.keeps ? { keeps: scopedKeeps(core.keeps, id) } : {}),
    mcp: o.mcp.forPersona(id),
    persona: {
      id,
      get name() {
        return o.name();
      },
      get identity() {
        return o.identity();
      },
      get mem() {
        return o.mem();
      },
    } as CoreApi["persona"],
    dataDir: core.dataDir,
    ...(core.workers ? { workers: core.workers } : {}),
    ...(settings ? { settings } : {}),
    // D1032 (#739): it makes and changes its own small apps (the store is the home's; the app tool
    // lists and changes only the apps whose persona is this partner's id).
    ...(core.apps ? { apps: core.apps } : {}),
    // D536: with its own brain no D150 fallback applies (it was chosen); only its own agent's hold.
    ...(core.partnerFallback || core.brainHold
      ? {
          partnerFallback: () => {
            if (!ownBrain()) return core.partnerFallback?.();
            const to = ownHold()?.now()?.to;
            return to ? { harness: to } : undefined;
          },
        }
      : {}),
    ...(core.agentsKnown ? { agentsKnown: async () => (ownBrain() ? undefined : core.agentsKnown!()) } : {}),
    // D435: one hold per agent account, whichever partner's turn found it out (D536: seen from its own agent).
    ...(core.brainHold ? { brainHold: holdPort } : {}),
    ...(core.bodies ? { bodies: core.bodies } : {}),
    ...(core.connections ? { connections: core.connections } : {}),
    // D774 (#353): the person's kept goes for connection writes are theirs, like the connections
    // they cover: a write staged by any partner gets Always do this, and a kept go covers it.
    ...(core.writeGoes ? { writeGoes: core.writeGoes } : {}),
    // The one list of what goes without asking (Settings › Partner): any partner keeps or takes
    // back a go in the person's own words to it (without_asking, checked against its conversation).
    ...(core.standing ? { standing: core.standing } : {}),
    // #384 (D499): a task's ask answered for the person under a kept go, and the goes a task's
    // brief lists, for this partner's own tasks only: another partner's asks stay out of its reach.
    ...(core.askOf ? { askOf: (d: string) => ((a) => (a && whose.ofTask(a.taskId) === id ? a : undefined))(core.askOf!(d)) } : {}),
    ...(core.answerFor && core.askOf
      ? {
          answerFor: (d: string, action: Parameters<NonNullable<CoreApi["answerFor"]>>[1]) =>
            ((a) => (a && whose.ofTask(a.taskId) === id ? core.answerFor!(d, action) : { ok: false as const, error: "That isn't a question from one of this partner's tasks." }))(core.askOf!(d)),
        }
      : {}),
    ...(core.goesFor ? { goesFor: (taskId: string) => (whose.ofTask(taskId) === id ? core.goesFor!(taskId) : []) } : {}),
    ...(o.activity ? { activity: o.activity } : {}),
    ...(core.saidSinceStop ? { saidSinceStop: core.saidSinceStop } : {}),
    ...(core.turnWords ? { turnWords: core.turnWords } : {}),
    ...(rawSpine ? { spine: scopedSpine(rawSpine, id) } : {}),
    ...(core.browser ? { browser: core.browser } : {}),
    ...(core.phone ? { phone: core.phone } : {}),
    ...(core.memPluginIn ? { memPluginIn: core.memPluginIn } : {}),
    ...(core.media ? { media: core.media } : {}),
    ...(core.limits ? { limits: core.limits } : {}),
    // D368: the person's day's focus is theirs, whichever partner they talk to.
    ...(core.workingMemory ? { workingMemory: core.workingMemory } : {}),
    // D380: a quick web look holds nothing of either partner's, so they share the one service.
    ...(core.webLook ? { webLook: core.webLook } : {}),
    // D486: the person's computers, their agents, the code on each and the agents' limits are the
    // person's, so every partner's [devices] line says the same.
    ...(core.homeDevice ? { homeDevice: () => core.homeDevice!() } : {}),
    ...(core.codeOn ? { codeOn: () => core.codeOn!() } : {}),
    // D538: the person's computer rules and the heavy work on each computer are the household's, not one partner's.
    ...(core.placement ? { placement: () => core.placement!() } : {}),
    ...(core.agentLimits ? { agentLimits: () => core.agentLimits!() } : {}),
    // D486: who the person's partners are, as this one sees them.
    ...(core.partnersNow ? { partnersNow: () => ({ ...core.partnersNow!(), me: id }) } : {}),
    // Bridge is the default's own connection (D205): a second partner has none yet.
    // Events it is handed carry its own streams as "channel" and "partner".
    mine: { event: (e) => mine(e.stream === "channel" ? { ...e, stream: conv } : e.stream === "partner" ? { ...e, stream: own } : e), task: (c) => whose.ofTask(c.taskId) === id },
  };
  Object.defineProperty(view, "taskMemory", {
    enumerable: true,
    get: () => taskMemory,
    set: (p: TaskMemoryPort | undefined) => {
      taskMemory = p;
      o.setTaskMemory(p);
    },
  });
  return view;
}
