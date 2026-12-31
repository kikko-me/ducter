// D809: 交给 Ducter / Hand it to Ducter. A conversation the person runs by hand in their own
// Claude Code (a terminal on the home, or on a computer for tasks) asks Ducter to carry it on as a
// task once it closes there. Two writers on one conversation would garble it for both (D376 (5)), so
// the hand-over waits for the person's own /exit, then the home adopts it on that computer (D377's
// path) with the session's own hand-over note as the task's brief and first checkpoint.
//
// The pending hand-over is a small file on the computer the session runs on
// (<dataDir>/handovers/<agent>-<id>.json): written by `ducter take` in that terminal (the person's
// ask there is the consent for that one session) or by the home after a Go on 等你在那边退出就接上 /
// Pick it up when you close it there. Only that computer can tell the process closed, so the watch
// runs there: in core on the home, in the worker on a computer for tasks (which sends what it sees
// up as a `handovers` frame). The home keeps one record per session (`handover` on stream
// "handover"), so a session is never adopted twice, and shows a waiting one on Tasks as a task-less
// wait (it ends quietly after a day, said once on Tasks as a wait that didn't happen).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fill, words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { harnessName, type Bodies, type OnHand, type WaiterView } from "@ducter/protocol";
import { isOldOp, type LogStore, type Runner, type WorkerLinks } from "@ducter/protocol/src/internal.ts";
import { redactKept } from "@ducter/protocol/src/redact.ts";
import { LOCAL_AGENTS, type LocalAgent, type LocalAgents } from "./local-agents/index.ts";
import type { Outside } from "./outside.ts";

/** How long a hand-over waits for the session to close there. */
export const HANDOVER_WAIT_MS = 24 * 3600_000;
/** How often the computer the session runs on looks whether it closed. */
export const HANDOVER_LOOK_MS = 5_000;
/** The hand-over note's longest (a checkpoint, not a document). */
export const NOTE_MAX = 12_000;
/** What keeps it going on its own, said by the session itself (its standing goal and rhythm). */
export const ONGOING_MAX = 600;

/** One pending hand-over, as kept on the computer the session runs on. */
export interface HandoverFile {
  version: 1;
  agent: LocalAgent;
  sessionId: string;
  /** The process that has it open (Claude Code's own pid): its end is the session's close. */
  pid?: number;
  /** The session's folder there, absolute. */
  cwd: string;
  /** The session's own hand-over: what it is doing, what background work it stopped or left, what is next. */
  note?: string;
  /** The session's standing goal and its rhythm, when it keeps going on its own (its words). */
  ongoing?: string;
  /** From the conversation (the pull path): what the person asks of it next, in their words. */
  ask?: string;
  at: string;
  until: string;
  /** Who asked: the session's own terminal, or a Go in Ducter. */
  by: "terminal" | "ducter";
}

/** What the watch on that computer sees of one hand-over. */
export type HandoverState = "waiting" | "closed" | "expired";
export type HandoverSeen = HandoverFile & { state: HandoverState };

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{3,127}$/;

export const handoversDir = (dataDir: string) => join(dataDir, "handovers");
const fileOf = (dataDir: string, agent: string, id: string) => join(handoversDir(dataDir), `${agent}-${id}.json`);

/** Checks and cleans a hand-over before it is kept: a known agent, an id that is a file name, the note clipped and its keys hidden. */
export function cleanHandover(h: Omit<Partial<HandoverFile>, "agent"> & { agent: string; sessionId: string; cwd: string }, now: number): HandoverFile | string {
  if (!(LOCAL_AGENTS as readonly string[]).includes(h.agent)) return `unknown agent ${h.agent}`;
  if (!ID_RE.test(h.sessionId)) return "not a session id";
  if (!h.cwd || !h.cwd.startsWith("/")) return "the session's folder must be absolute";
  const clip = (s: string | undefined, n: number) => {
    const t = s?.trim();
    if (!t) return undefined;
    return redactKept([...t].length > n ? `${[...t].slice(0, n - 1).join("")}…` : t);
  };
  const note = clip(h.note, NOTE_MAX);
  const ongoing = clip(h.ongoing, ONGOING_MAX);
  const ask = clip(h.ask, 2000);
  return {
    version: 1,
    agent: h.agent as LocalAgent,
    sessionId: h.sessionId,
    ...(typeof h.pid === "number" && h.pid > 1 ? { pid: Math.floor(h.pid) } : {}),
    cwd: h.cwd,
    ...(note ? { note } : {}),
    ...(ongoing ? { ongoing } : {}),
    ...(ask ? { ask } : {}),
    at: h.at ?? new Date(now).toISOString(),
    until: h.until ?? new Date(now + HANDOVER_WAIT_MS).toISOString(),
    by: h.by === "ducter" ? "ducter" : "terminal",
  };
}

/** Keeps a hand-over there (0600: the note is the person's work). One per session: a second ask replaces the first. */
export function writeHandover(dataDir: string, h: HandoverFile): string {
  const dir = handoversDir(dataDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = fileOf(dataDir, h.agent, h.sessionId);
  writeFileSync(`${file}.tmp`, JSON.stringify(h, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return file;
}

export function readHandovers(dataDir: string): HandoverFile[] {
  const dir = handoversDir(dataDir);
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out: HandoverFile[] = [];
  for (const n of names) {
    try {
      const j = JSON.parse(readFileSync(join(dir, n), "utf8")) as HandoverFile;
      if (j && j.version === 1 && typeof j.sessionId === "string" && (LOCAL_AGENTS as readonly string[]).includes(j.agent) && typeof j.cwd === "string") out.push(j);
    } catch {
      /* a file being written */
    }
  }
  return out;
}

export function removeHandover(dataDir: string, agent: string, id: string): boolean {
  const file = fileOf(dataDir, agent, id);
  if (!existsSync(file)) return false;
  rmSync(file, { force: true });
  return true;
}

/**
 * Whether the session closed where it runs. With its process known: closed once that process ended,
 * or once it has another session open (a /clear or /resume in the same terminal moved on). Without
 * one (the pull path on an agent with no per-process file): closed when the agent says nothing has
 * it open. Past the wait: expired.
 */
export function handoverState(h: HandoverFile, r: Pick<LocalAgents, "alive" | "sessionOfPid" | "openNow">, now: number): HandoverState {
  if (now >= Date.parse(h.until)) return "expired";
  if (h.pid !== undefined) {
    if (!r.alive(h.pid)) return "closed";
    const there = r.sessionOfPid(h.agent, h.pid);
    return there === undefined || there === h.sessionId ? "waiting" : "closed";
  }
  return r.openNow(h.agent, h.sessionId) === "running" ? "waiting" : "closed";
}

/**
 * The watch on the computer the session runs on: every few seconds, what each hand-over there is
 * now. `changed` hears the whole list whenever any state changed (the worker sends it up; the home
 * acts on it).
 */
export function createHandoverWatch(o: { dataDir: string; reader: Pick<LocalAgents, "alive" | "sessionOfPid" | "openNow">; now?: () => number; everyMs?: number; changed: (items: HandoverSeen[]) => void }) {
  const now = o.now ?? Date.now;
  let last = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  const scan = (): HandoverSeen[] => readHandovers(o.dataDir).map((h) => ({ ...h, state: handoverState(h, o.reader, now()) }));
  const look = (force = false) => {
    const items = scan();
    const key = JSON.stringify(items.map((x) => [x.agent, x.sessionId, x.state, x.at, x.until]));
    if (!force && key === last) return items;
    last = key;
    o.changed(items);
    return items;
  };
  return {
    scan,
    /** Looks now; tells `changed` only when something moved (or always, forced). */
    look,
    start() {
      if (timer) return;
      timer = setInterval(() => look(), o.everyMs ?? HANDOVER_LOOK_MS);
      (timer as { unref?: () => void }).unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
  };
}

// ---------- the home ----------

/** Everything the home keeps of one hand-over (`handover` on stream "handover", the latest per key wins). */
export type HandoverBody = Bodies["handover"];

const SAY = {
  en: {
    waiting: "Pick up your {agent} conversation in {folder} when you close it on {computer}",
    stayed: "it stayed open there",
    taken: "Carrying on your {agent} conversation in {folder} on {computer}.",
    offer: "It's still open in {agent} on {computer}.",
    go: "Pick it up when you close it there",
    away: "I can't reach {computer} right now.",
    old: "Ducter on {computer} is too old for this: update it first.",
    failed: "Couldn't carry on your {agent} conversation in {folder} on {computer}: {why}",
    failedStart: "Couldn't carry on: {agent} hit an error as it started on {computer}",
    retry: "Try again",
  },
  zh: {
    waiting: "等你在 {computer} 上退出 {agent}，就接着做 {folder} 里那段对话",
    stayed: "它在那边一直开着",
    taken: "接着做你 {computer} 上 {folder} 里那个 {agent} 对话了。",
    offer: "它还在 {computer} 的 {agent} 里开着。",
    go: "等你在那边退出就接上",
    away: "现在连不上 {computer}。",
    old: "{computer} 上的 Ducter 太旧了，先更新它。",
    failed: "没能接着做你 {computer} 上 {folder} 里那个 {agent} 对话：{why}",
    failedStart: "没能接着做：{agent} 在 {computer} 上一开始就出了错",
    retry: "再试一次",
  },
};
export const HANDOVER_WORDS = SAY;

/** A wait shown on Tasks for a hand-over: its id says whose it is. */
export const HANDOVER_WAITER = "handover:";

export interface Handovers {
  /** The home's own watch (sessions on the home itself). */
  start(): void;
  stop(): void;
  /** Looks at the home's own hand-overs now (tests; the timer does it every few seconds). */
  lookNow(): Promise<void>;
  /** What a computer for tasks saw of its hand-overs (its `handovers` frame). */
  fromWorker(device: string, items: unknown): Promise<void>;
  /**
   * The pull path: a Go on 等你在那边退出就接上 / Pick it up when you close it there. Writes the
   * hand-over where the session runs (here, or there through the worker).
   */
  wait(o: { agent: LocalAgent; id: string; device?: string; ask?: string; persona?: string }): Promise<{ ok: boolean; message?: string }>;
  /** Every hand-over the home knows, newest first (tests and the CLI's --json). */
  list(): HandoverBody[];
  /** Tasks' task-less waits: a waiting hand-over is one, a hand-over that ran out of time today one that didn't happen. */
  decorate(on: OnHand): OnHand;
  /** A tap on Tasks: 再等等 / Wait again on one that ran out; undefined when the id isn't a hand-over. */
  act(waiterId: string, action: string): Promise<boolean> | undefined;
  /** The card offered in the conversation for a session still open there (the decision's Go waits for it). */
  offer(o: { agent: LocalAgent; id: string; device?: string; computer: string; folder: string; ask?: string; persona?: string; lang?: LangTag }): string;
}

export function createHandovers(d: {
  dataDir: string;
  log: LogStore;
  reader: LocalAgents;
  outside: () => Outside | undefined;
  runner: () => Runner | undefined;
  persona: () => string;
  workers: () => WorkerLinks | undefined;
  homeName: () => string;
  language: () => LangTag;
  now?: () => number;
  onChange?: () => void;
}): Handovers {
  const now = d.now ?? Date.now;
  const keyOf = (device: string, agent: string, id: string) => `${device}:${agent}:${id}`;
  const recs = new Map<string, HandoverBody>();
  /** The Go cards offered, by decision id. */
  const offers = new Map<string, { agent: LocalAgent; id: string; device: string; ask?: string; persona?: string }>();
  /** Hand-overs being carried on right now: never twice. */
  const taking = new Set<string>();
  for (const e of d.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["handover", "decision", "decision_resolved"] })) {
    if (e.kind === "handover") {
      const b = e.body as HandoverBody;
      recs.set(keyOf(b.device, b.agent, b.sessionId), b);
    } else if (e.kind === "decision") {
      const h = (e.body as Bodies["decision"]).handover;
      if (h) offers.set((e.body as Bodies["decision"]).decisionId, { agent: h.agent as LocalAgent, id: h.sessionId, device: h.device, ...(h.ask ? { ask: h.ask } : {}) });
    } else offers.delete((e.body as Bodies["decision_resolved"]).decisionId);
  }
  const say = () => words(SAY, d.language());
  const nameOf = (device: string) => (device === "local" ? d.homeName() : (d.workers?.()?.link(device)?.name ?? device));
  const tilde = (device: string, cwd: string, home?: string) => {
    if (device === "local") return d.outside()?.tilde(cwd) ?? cwd;
    return home && (cwd === home || cwd.startsWith(`${home}/`)) ? `~${cwd.slice(home.length)}` : cwd;
  };
  const record = (b: HandoverBody) => {
    recs.set(keyOf(b.device, b.agent, b.sessionId), b);
    d.log.append({ stream: "handover", origin: "system", kind: "handover", body: b });
    d.onChange?.();
  };
  /** Forgets it on the computer it runs on (the file there). */
  const done = async (device: string, agent: string, id: string) => {
    if (device === "local") return void removeHandover(d.dataDir, agent, id);
    const link = d.workers?.()?.link(device);
    if (link?.online()) await link.call("handover_done", { agent, id }, 10_000).catch(() => undefined);
  };

  /** One hand-over seen on its computer: recorded while it waits, carried on once closed, ended when it ran out. */
  async function seen(device: string, h: HandoverSeen, home?: string) {
    const key = keyOf(device, h.agent, h.sessionId);
    const had = recs.get(key);
    const computer = nameOf(device);
    const folder = tilde(device, h.cwd, home);
    // Already a task: that computer still has its file (a lost handover_done): forget it there, once more.
    if (had?.state === "taken" && Date.parse(h.at) <= Date.parse(had.at)) return void (await done(device, h.agent, h.sessionId));
    if (h.state === "expired") {
      if (had?.state !== "expired" || had.at !== h.at) record({ device, computer, agent: h.agent, sessionId: h.sessionId, folder, at: h.at, until: h.until, state: "expired", endedAt: new Date(now()).toISOString(), by: h.by });
      return void (await done(device, h.agent, h.sessionId));
    }
    if (h.state === "waiting") {
      if (!had || had.state !== "waiting" || had.at !== h.at || had.until !== h.until) record({ device, computer, agent: h.agent, sessionId: h.sessionId, folder, at: h.at, until: h.until, state: "waiting", by: h.by, ...(h.ongoing ? { ongoing: true } : {}) });
      return;
    }
    // Closed there: carried on, once.
    if (taking.has(key)) return;
    taking.add(key);
    try {
      const out = d.outside();
      const r = out
        ? await out.adopt(d.runner(), d.persona(), h.agent, h.sessionId, undefined, undefined, { closed: true, device, handover: { ...(h.note ? { note: h.note } : {}), ...(h.ongoing ? { ongoing: h.ongoing } : {}) }, ...(h.ask ? { ask: h.ask } : {}) })
        : { ok: false, raw: true as const, message: "Past tasks are not available." };
      const w = say();
      const vars = { agent: harnessName(h.agent), folder, computer };
      if (r.ok && r.taskId) {
        record({ device, computer, agent: h.agent, sessionId: h.sessionId, folder, at: h.at, until: h.until, state: "taken", taskId: r.taskId, endedAt: new Date(now()).toISOString(), by: h.by, ...(h.ongoing ? { ongoing: true } : {}) });
        await done(device, h.agent, h.sessionId);
        if (!r.reused) {
          // One line in the conversation, its task's chip under it (the living message).
          const jobId = `act_${r.taskId}_handover`;
          d.log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId, text: fill(w.taken, vars), replyTo: d.log.head() } });
          d.log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId, taskId: r.taskId, state: "running", text: `the user handed their ${harnessName(h.agent)} conversation in ${folder} on ${computer} to Ducter; it closed there, and its task carries it on` } });
        }
      } else {
        // It closed but couldn't be carried on: its computer away is tried again at the next look (the
        // file stays). Else said once, on one card with 再试一次 / Try again, in a person's words (D415's
        // shape when the reason is the runner's own error); the raw text stays in the record only.
        if (!("away" in r && r.away)) {
          record({ device, computer, agent: h.agent, sessionId: h.sessionId, folder, at: h.at, until: h.until, state: "failed", endedAt: new Date(now()).toISOString(), by: h.by, ...(r.message ? { why: r.message } : {}) });
          const plain = ("raw" in r && r.raw) || !r.message ? fill(w.failedStart, vars) : fill(w.failed, { ...vars, why: r.message.replace(/[。.]$/, "") });
          card({ agent: h.agent, id: h.sessionId, device, folder, ...(h.ask ? { ask: h.ask } : {}) }, plain, w.retry);
          await done(device, h.agent, h.sessionId);
        }
      }
    } finally {
      taking.delete(key);
    }
  }

  /** One card in the conversation whose Go writes the hand-over again where it runs (the offer, 再试一次). */
  const card = (o: { agent: LocalAgent; id: string; device: string; folder: string; ask?: string; persona?: string }, question: string, go: string): string => {
    const decisionId = `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    offers.set(decisionId, { agent: o.agent, id: o.id, device: o.device, ...(o.ask ? { ask: o.ask } : {}), ...(o.persona ? { persona: o.persona } : {}) });
    d.log.append({
      ...(o.persona ? { persona: o.persona } : {}),
      stream: "channel",
      origin: "system",
      kind: "decision",
      body: { decisionId, question, goLabel: go, defaultOption: "hold", reversible: false, handover: { agent: o.agent, sessionId: o.id, device: o.device, folder: o.folder, ...(o.ask ? { ask: o.ask } : {}) } },
    } as never);
    return decisionId;
  };

  const watch = createHandoverWatch({
    dataDir: d.dataDir,
    reader: d.reader,
    now,
    changed: (items) => void Promise.all(items.map((h) => seen("local", h))).catch(() => undefined),
  });

  const self: Handovers = {
    start: () => (watch.start(), watch.look(true), undefined),
    stop: () => watch.stop(),
    async lookNow() {
      await Promise.all(watch.scan().map((h) => seen("local", h)));
    },
    async fromWorker(device, items) {
      if (!Array.isArray(items)) return;
      const home = (items as { home?: unknown }[]).find((x) => typeof x?.home === "string")?.home as string | undefined;
      for (const raw of items) {
        const x = raw as Partial<HandoverSeen> & { home?: string };
        if (!x || typeof x !== "object" || typeof x.sessionId !== "string" || typeof x.cwd !== "string" || !(LOCAL_AGENTS as readonly string[]).includes(String(x.agent))) continue;
        if (x.state !== "waiting" && x.state !== "closed" && x.state !== "expired") continue;
        const h = cleanHandover({ ...x, agent: String(x.agent), sessionId: x.sessionId, cwd: x.cwd }, now());
        if (typeof h === "string") continue;
        await seen(device, { ...h, state: x.state }, x.home ?? home);
      }
    },
    async wait(o) {
      const device = o.device ?? "local";
      const computer = nameOf(device);
      const w = say();
      if (device === "local") {
        const s = d.reader.summary(o.agent, o.id);
        if (!s) return { ok: false, message: "I can't find that session any more." };
        const pid = d.reader.pidOf(o.agent, o.id);
        const h = cleanHandover({ agent: o.agent, sessionId: o.id, cwd: s.cwd, ...(pid ? { pid } : {}), ...(o.ask ? { ask: o.ask } : {}), by: "ducter" }, now());
        if (typeof h === "string") return { ok: false, message: h };
        writeHandover(d.dataDir, h);
        await seen("local", { ...h, state: handoverState(h, d.reader, now()) });
        return { ok: true };
      }
      const link = d.workers?.()?.link(device);
      if (!link?.online()) return { ok: false, message: fill(w.away, { computer }) };
      try {
        const r = await link.call<{ items?: unknown }>("handover_wait", { agent: o.agent, id: o.id, ...(o.ask ? { ask: o.ask } : {}) }, 10_000);
        if (r?.items) await self.fromWorker(device, r.items);
        return { ok: true };
      } catch (err) {
        return { ok: false, message: isOldOp(err) ? fill(w.old, { computer }) : (err as Error).message };
      }
    },
    list: () => [...recs.values()].sort((a, b) => b.at.localeCompare(a.at)),
    decorate(on) {
      const w = say();
      const waits: WaiterView[] = [];
      const missed: (Bodies["waiter"] & { endedAt: string })[] = [];
      const day = new Date(now()).toDateString();
      for (const [key, b] of recs) {
        const reason = fill(w.waiting, { agent: harnessName(b.agent), folder: b.folder, computer: b.computer });
        const id = `${HANDOVER_WAITER}${key}`;
        if (b.state === "waiting" && Date.parse(b.until) > now()) waits.push({ waiterId: id, reason, state: "armed", until: b.until, armedAt: b.at });
        else if (b.state === "expired" && b.endedAt && new Date(b.endedAt).toDateString() === day) missed.push({ waiterId: id, reason, state: "expired", until: b.until, unmet: w.stayed, endedAt: b.endedAt });
      }
      if (!waits.length && !missed.length) return on;
      return { ...on, waiters: [...on.waiters, ...waits], missed: [...(on.missed ?? []), ...missed] };
    },
    act(waiterId, action) {
      if (!waiterId.startsWith(HANDOVER_WAITER)) return undefined;
      const b = recs.get(waiterId.slice(HANDOVER_WAITER.length));
      if (!b) return Promise.resolve(false);
      // 再等等 / Wait again: a day more, where it runs (the Go of the pull path, again).
      if (action === "rearm" && b.state === "expired") return self.wait({ agent: b.agent as LocalAgent, id: b.sessionId, device: b.device }).then((r) => r.ok);
      // 别等了 / Don't wait: forgotten there; nothing else happens.
      if (action === "cancel" && b.state === "waiting") {
        record({ ...b, state: "withdrawn", endedAt: new Date(now()).toISOString() });
        return done(b.device, b.agent, b.sessionId).then(() => true);
      }
      return Promise.resolve(false);
    },
    offer(o) {
      // In the language of the turn it answers (the partner's), else the conversation's.
      const w = o.lang ? words(SAY, o.lang) : say();
      return card({ agent: o.agent, id: o.id, device: o.device ?? "local", folder: o.folder, ...(o.ask ? { ask: o.ask } : {}), ...(o.persona ? { persona: o.persona } : {}) }, fill(w.offer, { agent: harnessName(o.agent), computer: o.computer }), w.go);
    },
  };

  // A Go on the offer card: wait for it there. Hold: nothing.
  d.log.subscribe((e) => {
    if (e.kind !== "decision_resolved") return;
    const b = e.body as Bodies["decision_resolved"];
    const o = offers.get(b.decisionId);
    if (!o) return;
    offers.delete(b.decisionId);
    if (b.option === "go") void self.wait(o);
  });
  return self;
}
