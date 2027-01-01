// Workers dial in at /worker with a worker device token (auth.ts) and stay connected. This file
// is the main's side of that socket: presence (who is online, with which harnesses) and a small
// request/response + session-frame transport (WorkerLink) that the runner uses to place tasks
// on a worker (runner/src/remote.ts; design/system.md "Workers").
import type { ServerWebSocket } from "bun";
import { createPartJoiner, createPartSender, PARTS, type PartSender } from "@ducter/protocol/src/frame-parts.ts";
import { heardError, spanText, UnansweredError, type WorkerInfo, type WorkerLink, type WorkerLinks, type WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import type { Device } from "./auth.ts";
import type { DeviceVia, ReachWay } from "@ducter/protocol/src/reach.ts";
import { READS } from "@ducter/protocol/src/link-store.ts";
import { parseResources, resourcesMoved } from "@ducter/protocol/src/resources.ts";

/** D293: a worker keeps its sessions this long after its socket drops; the home waits a little longer. */
export const HOLD_MS = 120_000;
const HOLD_SLACK_MS = 15_000;

/** D1100: the link both sides must speak before either numbers a session (runner/src/session-link.ts). */
const LINK = 2;
/** D1100: a request with an effect waits this long for its computer to come back with the answer. */
const EFFECT_WAIT_MS = 15 * 60_000;
/** D1100: a home just started knows its tasks' sessions only once its runner is up: an unknown one is closed after this. */
const ORPHAN_WAIT_MS = 5 * 60_000;
const ACK_MS = 200;

/** A request to a worker that is (or went) offline. The runner turns it into 连不上 / Can't reach. */
export class WorkerOfflineError extends Error {
  readonly offline = true;
  constructor(name: string) {
    super(`${name} is not connected`);
  }
}

/** D1100: the computer's Ducter restarted in the middle of a request: nobody knows whether it finished. */
export class WorkerInterruptedError extends Error {
  readonly offline = true;
  readonly interrupted = true;
}

export interface BoxHello {
  gives: number;
  tried: string[];
  /** No program can run from its folder. */
  cant?: true;
}

export interface WorkerHello {
  t: "hello";
  /** D1306: its host name, and the folder its tasks' scratch folders are in. */
  host?: string;
  scratch?: string;
  /** D1100: it numbers its sessions' frames and answers a request asked again (2). */
  link?: number;
  /** D1253: it passes on that a session's background jobs live. */
  life?: boolean;
  name?: string;
  os?: string;
  arch?: string;
  version?: string;
  /** laptop | mini | server: how the device is drawn on Your devices and abilities. */
  kind?: string;
  /** D156: version and how each agent was installed ride along. */
  harnesses?: { id: string; installed: boolean; loggedIn: boolean; version?: string; how?: string; account?: string; installable?: boolean; setup?: import("@ducter/protocol").AgentSetupState; login?: import("@ducter/protocol").AgentLoginState; /** D549 */ trouble?: import("@ducter/protocol").AgentTrouble; /** D772: an ACP agent plugin there, by its plugin name (an older Ducter says neither). */ name?: string; acp?: true }[];
  /** D148: how it updates (self · app · source), and the outcome of its last update when it restarted for one. */
  how?: string;
  /** D187: how "app", and it can ask the app on its Mac to update (app-update.ts). */
  asksApp?: boolean;
  /** D1300: in Ducter's container: what its image provides, and the versions that didn't run there. */
  box?: BoxHello;
  update?: import("./updates.ts").WorkerUpdateFrame;
  /** D157: what it can do for tasks, as its own probes say (上网 with where: chrome | ducter). */
  abilities?: import("@ducter/protocol").DeviceAbility[];
  /** D157: it doesn't sleep (a server, a desktop Mac). */
  alwaysOn?: boolean;
  /** D227: one id per worker process: another one means its Ducter restarted since the last hello. */
  boot?: string;
  /** D227: the agents this process is updating now. */
  agentUpdates?: string[];
  /** D366: where Nowledge Mem stands there (absent from a worker before D366, or before it looked). */
  mem?: import("@ducter/protocol").DeviceMemView;
  /** D377: the person's own agents' records there: their yes, and which agents wrote when (file times alone). */
  records?: import("@ducter/protocol").DeviceRecordsView;
  /**
   * D293: the sessions this worker still holds after its socket dropped (its grace, 2 min): the
   * home reattaches these and ends the rest. Absent (a worker before D293): every session ended.
   */
  held?: string[];
  /** D538: what that computer has and has free (its own look), updated on each heartbeat. */
  resources?: import("@ducter/protocol").DeviceResources;
  /** D840 (issue #433): this computer's Exit, as it stores it (the home fills in the kept password). */
  exit?: import("@ducter/protocol").ExitView;
  /** D204: its Ducter folder and why it is there (env means DUCTER_FOLDER is set there). */
  folder?: { path: string; why?: "env" | "chosen" | "data" | "default" | "fallback" };
}

/** What the main last knew of a worker that isn't connected now. */
export interface WorkerAway {
  lastSeen: string;
  /** The worker said it was going to sleep ({t:"sleep"}) before its socket went. */
  asleep: boolean;
  hello?: WorkerHello;
}

export interface OnlineWorker {
  deviceId: string;
  name: string;
  since: string;
  hello?: WorkerHello;
  /** D293: how it reaches the home now. */
  via?: DeviceVia & { url?: string };
}

export interface WorkerSocketData {
  worker: true;
  device: Device;
  since: string;
  /** D293: how it reached the home (core reads it off the upgrade request). */
  via?: DeviceVia & { url?: string };
}

export interface Workers extends WorkerLinks {
  online(): OnlineWorker[];
  /** Workers seen since the main started that aren't connected now, by device id. */
  away(): Map<string, WorkerAway>;
  /** Runs fn when a worker comes, goes, or says it is going to sleep. */
  onChange(fn: () => void): () => void;
  /** A paired worker got a new name (D84): links, tasks and frames use it from now on. */
  renamed(deviceId: string, name: string): void;
  /** D293: its computer is going to sleep (the Mac app said so on its own socket). */
  sleeping(deviceId: string): void;
  /** D293: the ways to reach the home changed: every connected worker hears them. */
  ways(frame: { t: "ways"; ways: ReachWay[]; key?: string; fp?: string }): void;
  websocket: {
    open(ws: ServerWebSocket<WorkerSocketData>): void;
    close(ws: ServerWebSocket<WorkerSocketData>, code?: number, reason?: string): void;
    message(ws: ServerWebSocket<WorkerSocketData>, raw: string | Buffer): void;
  };
  stop(): void;
}

type Handlers = { open(ws: any): void; close(ws: any, code?: number, reason?: string): void; message(ws: any, m: string | Buffer): void | Promise<void>; pong?(ws: any): void };

/** D293: every socket is pinged this often, and closed when nothing came from it for DEAD_MS. */
export const PING_MS = 15_000;
export const DEAD_MS = 45_000;
/**
 * D994 (research/316): the largest frame the home's sockets take. Bun's default is 16 MB,
 * and a bigger frame closes the socket (1006 "Received too big message"): a worker's answer to
 * `shown` (a file up to MEDIA_LIMITS.bytes, 25 MB, sent as base64) or `wbFetch` (WB_FETCH_CAP,
 * 16 MB, base64) cut its own link, and the retry cut it again. Room for the largest, as base64 in JSON.
 */
export const WS_MAX_FRAME = 64 * 1024 * 1024;

/** Close code for a socket that stopped answering. */
export const CLOSE_SILENT = 4408;

/**
 * D293: liveness for the home's side of every socket. heard() on anything that arrives (a frame,
 * a pong to the WebSocket ping every client answers by itself); sweep() pings the live ones and
 * cuts the ones silent for deadMs (a laptop that changed Wi-Fi leaves its socket half-open).
 */
export function createLiveness(o: { now?: () => number; deadMs?: number } = {}) {
  const now = o.now ?? Date.now;
  const heardAt = new Map<any, number>();
  return {
    heard: (ws: any) => void heardAt.set(ws, now()),
    /** A pong: counts only for a socket this tracks. */
    touch: (ws: any) => void (heardAt.has(ws) && heardAt.set(ws, now())),
    forget: (ws: any) => void heardAt.delete(ws),
    sweep() {
      for (const [ws, at] of heardAt) {
        if (now() - at > (o.deadMs ?? DEAD_MS)) {
          heardAt.delete(ws);
          try {
            if (typeof ws.terminate === "function") ws.terminate();
            else ws.close(CLOSE_SILENT, "no answer");
          } catch {}
        } else
          try {
            ws.ping?.();
          } catch {}
      }
    },
    size: () => heardAt.size,
  };
}

/** Close code sent to a socket whose device was disconnected (`ducter devices disconnect`). */
export const CLOSE_REVOKED = 4401;

/**
 * One Bun.serve socket handler for both kinds: client sockets (ws.ts) and worker sockets.
 * Sockets opened with a device token are re-checked every `sweepMs`: revoking happens in another
 * process (the CLI), so a live socket of a revoked device is closed here with CLOSE_REVOKED, and
 * a worker renamed there takes its new name.
 */
export function splitSockets(
  client: Handlers,
  workers: Workers,
  opts: { isLive?: (deviceId: string) => boolean; nameOf?: (deviceId: string) => string | undefined; sweepMs?: number; pingMs?: number } = {},
): Handlers & { stop(): void; pong(ws: any): void } {
  const alive = createLiveness();
  const pinger = setInterval(() => alive.sweep(), opts.pingMs ?? PING_MS);
  (pinger as any).unref?.();
  const isWorker = (ws: any) => ws.data?.worker === true;
  const withDevice = new Set<any>();
  const timer = opts.isLive
    ? setInterval(() => {
        for (const ws of withDevice) {
          if (!opts.isLive!(ws.data.device.id)) ws.close(CLOSE_REVOKED, "device disconnected");
          // Renamed from the CLI (another process): the worker's links pick up the new name.
          else if (isWorker(ws)) {
            const name = opts.nameOf?.(ws.data.device.id);
            if (name && name !== ws.data.device.name) workers.renamed(ws.data.device.id, name);
          }
        }
      }, opts.sweepMs ?? 10_000)
    : undefined;
  return {
    open: (ws) => {
      alive.heard(ws);
      if (ws.data?.device) withDevice.add(ws);
      return isWorker(ws) ? workers.websocket.open(ws) : client.open(ws);
    },
    close: (ws, code, reason) => {
      alive.forget(ws);
      withDevice.delete(ws);
      return isWorker(ws) ? workers.websocket.close(ws, code, reason) : client.close(ws, code, reason);
    },
    message: (ws, m) => (alive.heard(ws), isWorker(ws) ? workers.websocket.message(ws, m) : client.message(ws, m)),
    pong: (ws) => alive.touch(ws),
    stop: () => (clearInterval(timer), clearInterval(pinger)),
  };
}

type Gated = { pass: true; via: "local" } | { pass: true; via: "device"; device: Device };

/**
 * Routes that concern devices, after the gate let the request through. Returns undefined when
 * the path isn't one of them. A worker token opens only /worker; a client token never does.
 */
export function deviceRoutes(req: Request, g: Gated, srv: { upgrade(req: Request, o: { data: WorkerSocketData }): boolean }, workers: Workers, via?: () => DeviceVia & { url?: string }): Response | "upgraded" | undefined {
  const path = new URL(req.url).pathname;
  if (path === "/worker") {
    if (g.via !== "device" || g.device.kind !== "worker") return new Response("this device joined as an app; to run tasks here, join with: ducter worker <address> --code <code>", { status: 403 });
    const v = via?.();
    return srv.upgrade(req, { data: { worker: true, device: g.device, since: new Date().toISOString(), ...(v ? { via: v } : {}) } }) ? "upgraded" : new Response("upgrade failed", { status: 400, headers: { "x-ducter-worker-live": workers.online().some((w) => w.deviceId === g.device.id) ? "1" : "0" } }); // D1224: a replaced worker asks before it takes the place back (cli/src/stand-by.ts)
  }
  if (g.via === "device" && g.device.kind === "worker" && path !== "/mcp") return new Response("workers only use /worker and /mcp", { status: 403 });
  if (path === "/devices/online") {
    if (g.via !== "local") return new Response("not found", { status: 404 });
    return Response.json({ workers: workers.online() });
  }
}

export function createWorkers(opts: {
  personaName: () => string;
  now?: () => Date;
  /** Paired devices by id or name, for links to workers that are offline right now. */
  find?: (idOrName: string) => Device | undefined;
  /** D148: a worker said how its update goes (a frame, or the outcome in its hello). */
  onUpdate?: (deviceId: string, name: string, f: import("./updates.ts").WorkerUpdateFrame) => void;
  /** D156: a worker said how an agent update goes. */
  onAgentUpdate?: (deviceId: string, name: string, f: import("./agents.ts").WorkerAgentFrame) => void;
  /**
   * D227: a worker said hello; restarted when it is another process than the last hello's (its
   * boot id, or for a worker from before D227 another version than it said last).
   */
  onHello?: (deviceId: string, name: string, hello: WorkerHello, o: { restarted: boolean }) => void;
  /** D293: what the welcome carries besides: the ways to reach the home and its key. */
  welcome?: () => { ways?: ReachWay[]; key?: string; fp?: string };
  /** D293: how long a dropped worker's sessions are held for it (HOLD_MS plus a little). */
  holdMs?: number;
  /** D809: what a worker sees of the conversations handed to Ducter there (its hello, then a `handovers` frame per change). */
  onHandovers?: (deviceId: string, items: unknown) => void;
  /** D1100: how long a home just started waits before it closes a session it doesn't know. */
  orphanMs?: number;
  /** D994: a line for the home's own log when a worker's link comes or goes (default console.log). */
  log?: (line: string) => void;
}): Workers {
  const say = opts.log ?? ((line: string) => console.log(line));
  const now = opts.now ?? (() => new Date());
  type Live = { ws: ServerWebSocket<WorkerSocketData>; hello?: WorkerHello };
  /** D1175: a big frame crosses each socket in parts, so its pings are never stuck behind a file. */
  const wires = new WeakMap<object, { out: PartSender; join: ReturnType<typeof createPartJoiner> }>();
  const wire = (ws: ServerWebSocket<WorkerSocketData>) => {
    let w = wires.get(ws);
    if (!w) wires.set(ws, (w = { out: createPartSender((text) => void ws.send(text)), join: createPartJoiner((f) => void ws.send(JSON.stringify(f))) }));
    return w;
  };
  const live = new Map<string, Live>();
  const gone = new Map<string, WorkerAway>();
  const sleeping = new Set<string>();
  /** D538: the look each worker's card last showed (clients hear a new one only when it moved). */
  const shownRes = new Map<string, import("@ducter/protocol").DeviceResources>();
  const changeFns = new Set<() => void>();
  const changed = () => {
    for (const fn of changeFns) queueMicrotask(fn);
  };
  const send = (ws: ServerWebSocket<WorkerSocketData>, f: object) => wire(ws).out.say(f);

  interface Pending {
    resolve(v: unknown): void;
    reject(e: Error): void;
    timer: ReturnType<typeof setTimeout>;
    /** Its deadline while the computer is connected; D1100: what to ask again. */
    ms: number;
    op: string;
    args: unknown;
  }
  // Per worker: pending requests, session listeners, online listeners. Kept across reconnects.
  interface State {
    device: Device;
    pending: Map<number | string, Pending>;
    sessions: Map<string, (f: WorkerSessionFrame) => void>;
    /** D1100: the last frame of each session that arrived here, and the last the Log holds. */
    arrived: Map<string, number>;
    acks: Map<string, number>;
    ackTimer?: ReturnType<typeof setTimeout>;
    /** D1100: its last hello spoke the numbered link. */
    numbered?: boolean;
    life?: boolean;
    onOnline: Set<() => void>;
    link: WorkerLink;
    /** The last hello's boot id and version (D227), kept across reconnects. */
    boot?: string;
    version?: string;
    /** D293: its socket dropped with sessions open; they end when this fires unless it is back. */
    hold?: ReturnType<typeof setTimeout>;
  }
  const states = new Map<string, State>();
  let nextId = 0;
  // D1100: a request's id is never used again, by this home or the next one.
  const home = crypto.randomUUID();
  const startedAt = now().getTime();
  const clock = (p: { timer: ReturnType<typeof setTimeout> }, ms: number, fn: () => void) => {
    clearTimeout(p.timer);
    p.timer = setTimeout(fn, ms);
  };
  // The paired name is the worker's name: a hello can't rename it (or claim another worker's tasks).
  const nameOf = (st: State) => st.device.name;

  function stateFor(device: Device): State {
    let st = states.get(device.id);
    if (st) return st;
    const s: State = {
      device,
      pending: new Map(),
      sessions: new Map(),
      arrived: new Map(),
      acks: new Map(),
      onOnline: new Set(),
      link: undefined as unknown as WorkerLink,
    };
    s.link = {
      id: device.id,
      get name() {
        return nameOf(s);
      },
      online: () => Boolean(live.get(device.id)?.hello),
      call<T>(op: string, args: unknown, timeoutMs = 120_000, once?: string): Promise<T> {
        const l = live.get(device.id);
        if (!l?.hello) return Promise.reject(new WorkerOfflineError(nameOf(s)));
        const id = s.numbered ? (once ?? `${home}:${++nextId}`) : ++nextId;
        return new Promise<T>((resolve, reject) => {
          const p = { resolve: resolve as (v: unknown) => void, reject, timer: undefined as unknown as ReturnType<typeof setTimeout>, ms: timeoutMs, op, args };
          s.pending.set(id, p);
          arm(s, id, p);
          send(l.ws, { t: "req", id, op, args });
        });
      },
      onSession(key, fn, from = 0) {
        s.sessions.set(key, fn);
        s.arrived.set(key, from);
        const l = live.get(device.id);
        if (s.numbered && l?.hello) send(l.ws, { t: "from", key, n: from });
        return () => {
          if (s.sessions.get(key) !== fn) return false;
          s.arrived.delete(key);
          return s.sessions.delete(key);
        };
      },
      numbered: () => s.numbered === true,
      life: () => s.life === true,
      ack(key, n) {
        if (!s.numbered) return;
        s.acks.set(key, n);
        s.ackTimer ??= setTimeout(() => flushAcks(s), ACK_MS);
        (s.ackTimer as any).unref?.();
      },
      onOnline(fn) {
        s.onOnline.add(fn);
        return () => s.onOnline.delete(fn);
      },
    } as WorkerLink;
    states.set(device.id, s);
    return s;
  }

  /** The request's own deadline, counted while its computer is connected. */
  function arm(st: State, id: number | string, p: Pending) {
    clock(p, p.ms, () => {
      st.pending.delete(id);
      p.reject(new UnansweredError(`${nameOf(st)} didn't answer ${p.op} in ${Math.round(p.ms / 1000)} s`));
    });
  }

  function flushAcks(st: State) {
    clearTimeout(st.ackTimer);
    st.ackTimer = undefined;
    const l = live.get(st.device.id);
    if (l?.hello) for (const [key, n] of st.acks) send(l.ws, { t: "ack", key, n });
    // Away: what was read is said again by `from` when it is back.
    st.acks.clear();
  }

  /**
   * Fail what was in flight: its answer, if any, went with the socket. D1100: a request with an
   * effect may have run, so it waits for its computer and is asked again under the same id.
   */
  function failPending(st: State, wait = false) {
    for (const [id, p] of st.pending) {
      if (wait && typeof id === "string" && !READS.has(p.op)) {
        clock(p, EFFECT_WAIT_MS, () => {
          st.pending.delete(id);
          p.reject(new WorkerOfflineError(nameOf(st)));
        });
        continue;
      }
      clearTimeout(p.timer);
      p.reject(new WorkerOfflineError(nameOf(st)));
      st.pending.delete(id);
    }
  }

  /** The sessions are gone for good: end every remote session (offline), but those in keep. */
  function lost(st: State, keep?: Set<string>) {
    clearTimeout(st.hold);
    st.hold = undefined;
    failPending(st, st.numbered);
    for (const [key, fn] of [...st.sessions]) {
      if (keep?.has(key)) continue;
      st.sessions.delete(key);
      st.arrived.delete(key);
      fn({ t: "end", key, offline: true, error: `${nameOf(st)} disconnected` });
    }
  }

  /**
   * D293: the socket is gone, but the worker may be back within its grace with its sessions still
   * running: say so to each session (away), and end them only if it isn't back in time.
   */
  function away(st: State) {
    failPending(st, st.numbered);
    if (!st.sessions.size) return;
    for (const [key, fn] of st.sessions) fn({ t: "away", key });
    clearTimeout(st.hold);
    st.hold = undefined;
    // D1100: its computer keeps them however long it is away; only its hello says one is gone.
    if (st.numbered) return;
    st.hold = setTimeout(() => lost(st), opts.holdMs ?? HOLD_MS + HOLD_SLACK_MS);
    (st.hold as any).unref?.();
  }

  return {
    online: () =>
      [...live.values()].map(({ ws, hello }) => ({
        deviceId: ws.data.device.id,
        name: ws.data.device.name,
        since: ws.data.since,
        ...(hello ? { hello } : {}),
        ...(ws.data.via ? { via: ws.data.via } : {}),
      })),
    away: () => new Map(gone),
    renamed(deviceId, name) {
      const st = states.get(deviceId);
      if (st) st.device.name = name;
      const l = live.get(deviceId);
      if (l) l.ws.data.device.name = name;
      if (l?.hello) l.hello.name = name;
      const g = gone.get(deviceId);
      if (g?.hello) g.hello.name = name;
      changed();
    },
    onChange(fn) {
      changeFns.add(fn);
      return () => changeFns.delete(fn);
    },
    sleeping(deviceId) {
      if (!live.has(deviceId) || sleeping.has(deviceId)) return;
      sleeping.add(deviceId);
      changed();
    },
    ways(frame) {
      for (const { ws, hello } of live.values()) if (hello) send(ws, frame);
    },
    link(device) {
      const byLive = [...live.values()].find((l) => l.ws.data.device.id === device || l.ws.data.device.name === device);
      const d = byLive?.ws.data.device ?? [...states.values()].find((st) => st.device.id === device || st.device.name === device)?.device ?? opts.find?.(device);
      if (!d || d.kind !== "worker") return undefined;
      return stateFor(d).link;
    },
    list(): WorkerInfo[] {
      const info = (id: string, name: string, online: boolean, hello: WorkerHello, asleep?: boolean): WorkerInfo => {
        const web = hello.abilities?.find((a) => a.id === "web");
        return {
          id,
          name,
          online,
          ...(asleep ? { asleep: true } : {}),
          ...(typeof hello.host === "string" ? { host: hello.host } : {}),
          ...(typeof hello.scratch === "string" ? { scratch: hello.scratch } : {}),
          ...(hello.os ? { os: hello.os } : {}),
          ...(hello.arch ? { arch: hello.arch } : {}),
          ...(hello.harnesses ? { harnesses: hello.harnesses } : {}),
          ...(web?.state === "on" && web.where ? { web: web.where } : {}),
          ...(hello.alwaysOn != null ? { alwaysOn: hello.alwaysOn } : hello.kind ? { alwaysOn: hello.kind !== "laptop" } : {}),
          // D538: its memory now, for the partner's [devices] line (only while it is connected).
          ...(online && hello.resources ? { resources: hello.resources } : {}),
        };
      };
      const up = [...live.values()].filter((l) => l.hello).map(({ ws, hello }) => info(ws.data.device.id, ws.data.device.name, true, hello!));
      // D157: a worker that is away still runs tasks when it's back (asleep: a task can wait for it).
      const away = [...gone.entries()].filter(([id, g]) => g.hello && !live.has(id)).map(([id, g]) => info(id, states.get(id)?.device.name ?? g.hello!.name ?? id, false, g.hello!, g.asleep));
      return [...up, ...away];
    },
    websocket: {
      open(ws) {
        // A second connection from the same worker replaces the first.
        const old = live.get(ws.data.device.id);
        live.set(ws.data.device.id, { ws });
        sleeping.delete(ws.data.device.id);
        if (old) {
          say(`[workers] ${ws.data.device.name}: a new connection replaced the one open since ${old.ws.data.since}`);
          old.ws.close(4000, "replaced");
          // D293: the same worker on a new socket (it changed networks before the old one died):
          // its sessions wait for the hello, which says which it still has.
          away(stateFor(ws.data.device));
        }
      },
      close(ws, code, reason) {
        wire(ws).out.stop();
        const entry = live.get(ws.data.device.id);
        if (entry?.ws !== ws) return;
        // D994 (research/316): the home's journal said nothing of a worker's link.
        const upFor = Date.parse(ws.data.since);
        say(`[workers] ${ws.data.device.name}: link closed (${code ?? "?"}${reason ? ` ${reason}` : ""}) after ${Number.isFinite(upFor) ? spanText(now().getTime() - upFor) : "?"}`);
        live.delete(ws.data.device.id);
        gone.set(ws.data.device.id, { lastSeen: now().toISOString(), asleep: sleeping.delete(ws.data.device.id), ...(entry.hello ? { hello: entry.hello } : {}) });
        away(stateFor(ws.data.device));
        changed();
      },
      message(ws, raw) {
        let f: any;
        try {
          f = JSON.parse(String(raw));
        } catch {
          return send(ws, { t: "error", message: "invalid JSON" });
        }
        const st = stateFor(ws.data.device);
        if (f?.t === "part_got") return wire(ws).out.got(f);
        const part = wire(ws).join.take(f);
        if (part.part) {
          // An answer still arriving isn't late: its deadline starts again with each part.
          const p = part.re !== undefined ? st.pending.get(part.re) : undefined;
          if (p) arm(st, part.re!, p);
          if (!part.whole) return;
          try {
            f = JSON.parse(part.whole);
          } catch {
            return;
          }
        }
        if (f?.t === "hello") {
          wire(ws).out.able(f.parts === PARTS);
          const entry = live.get(ws.data.device.id);
          if (entry?.ws !== ws) return;
          entry.hello = f as WorkerHello;
          // D538: its look as it said hello (a worker before D538 sends none).
          const res = parseResources(f.resources);
          if (res) (entry.hello.resources = res), shownRes.set(ws.data.device.id, res);
          else delete entry.hello.resources;
          gone.delete(ws.data.device.id);
          say(`[workers] ${ws.data.device.name}: connected${typeof f.version === "string" ? ` (${f.version})` : ""}${ws.data.via?.kind ? ` via ${ws.data.via.kind}` : ""}`);
          const restarted = typeof f.boot === "string" && st.boot !== undefined ? st.boot !== f.boot : st.version !== undefined && typeof f.version === "string" && st.version !== f.version;
          st.boot = typeof f.boot === "string" ? f.boot : undefined;
          st.version = typeof f.version === "string" ? f.version : undefined;
          st.numbered = f.link === LINK;
          st.life = f.life === true;
          // D293: back within its grace: the sessions it still holds carry on, the rest end. A
          // worker from before D293 says nothing of them: it closed them all when it dropped.
          if (st.hold || st.sessions.size) {
            const held = Array.isArray(f.held) ? new Set<string>(f.held.filter((k: unknown) => typeof k === "string")) : undefined;
            lost(st, held);
            if (held) for (const [key, fn] of st.sessions) fn({ t: "back", key });
          }
          // D778 (fencing): a session it still holds that no task here listens for (the task
          // moved to another agent or computer while it was away, or the home restarted) is
          // nobody's: it is closed there, so it never runs on or reports late.
          if (Array.isArray(f.held)) {
            const held = f.held.filter((k: unknown): k is string => typeof k === "string");
            const orphans = () => {
              if (live.get(ws.data.device.id)?.ws !== ws) return;
              for (const key of held) if (!st.sessions.has(key)) send(ws, { t: "req", id: `orphan:${key}`, op: "close", args: { key } });
            };
            // D1100: a home just started may still take them up (its runner reads which are its tasks').
            const wait = st.numbered ? startedAt + (opts.orphanMs ?? ORPHAN_WAIT_MS) - now().getTime() : 0;
            if (wait > 0) (setTimeout(orphans, wait) as any).unref?.();
            else orphans();
          }
          send(ws, { t: "welcome", link: LINK, parts: PARTS, personaName: opts.personaName(), deviceId: ws.data.device.id, at: now().toISOString(), ...(opts.welcome?.() ?? {}) });
          // D1100: each session from where it stopped arriving, and each request with an effect again.
          if (st.numbered) {
            for (const key of st.sessions.keys()) send(ws, { t: "from", key, n: st.arrived.get(key) ?? 0 });
            for (const [id, p] of st.pending) if (typeof id === "string") arm(st, id, p), send(ws, { t: "req", id, op: p.op, args: p.args });
          }
          for (const fn of st.onOnline) queueMicrotask(fn);
          changed();
          if (f.update?.t === "update") opts.onUpdate?.(ws.data.device.id, nameOf(st), f.update);
          opts.onHello?.(ws.data.device.id, nameOf(st), f as WorkerHello, { restarted });
          if (Array.isArray(f.handovers)) opts.onHandovers?.(ws.data.device.id, f.handovers);
        } else if (f?.t === "ping") {
          send(ws, { t: "pong" });
          // D538: the computer's own look on its heartbeat: kept for placement on every beat, told
          // to the clients only when it moved enough to show.
          const entry = live.get(ws.data.device.id);
          const res = f.res ? parseResources(f.res) : undefined;
          if (entry?.hello && res) {
            entry.hello.resources = res;
            if (resourcesMoved(shownRes.get(ws.data.device.id), res)) shownRes.set(ws.data.device.id, res), changed();
          }
        }
        // The worker's OS is putting it to sleep: when its socket goes, it is 睡着了 / Asleep,
        // not 连不上 / Can't reach (A3: "Asleep" only when the device told us).
        else if (f?.t === "sleep") sleeping.add(ws.data.device.id), changed();
        else if (f?.t === "update") opts.onUpdate?.(ws.data.device.id, nameOf(st), f);
        // D156: an agent update on that worker, and its agents as they are after it.
        else if (f?.t === "agent_update") opts.onAgentUpdate?.(ws.data.device.id, nameOf(st), f);
        // D157: its abilities changed (上网 added or removed there, its browser installed).
        else if (f?.t === "abilities") {
          const entry = live.get(ws.data.device.id);
          if (entry?.hello && Array.isArray(f.abilities)) (entry.hello.abilities = f.abilities), changed();
        }
        // D840: its Exit changed (set from its card on the home, kept in its own file there).
        else if (f?.t === "exit") {
          const entry = live.get(ws.data.device.id);
          if (entry?.hello && f.exit && typeof f.exit === "object") (entry.hello.exit = f.exit), changed();
        }
        // D366: Nowledge Mem there changed (installed, signed in, its agents connected).
        else if (f?.t === "mem") {
          const entry = live.get(ws.data.device.id);
          if (entry?.hello && f.mem && typeof f.mem === "object") (entry.hello.mem = f.mem), changed();
        }
        // D377: the yes for the person's own agents' records there was given or taken back.
        else if (f?.t === "records") {
          const entry = live.get(ws.data.device.id);
          if (entry?.hello && f.records && typeof f.records === "object") (entry.hello.records = f.records), changed();
        }
        // D809: the conversations handed to Ducter there, as that computer sees them now.
        else if (f?.t === "handovers") opts.onHandovers?.(ws.data.device.id, f.items);
        else if (f?.t === "agents") {
          const entry = live.get(ws.data.device.id);
          if (entry?.hello && Array.isArray(f.harnesses)) (entry.hello.harnesses = f.harnesses), changed();
        }
        else if (f?.t === "res") {
          if (typeof f.id === "string") send(ws, { t: "got", id: f.id });
          const p = st.pending.get(f.id);
          if (!p) return;
          st.pending.delete(f.id);
          clearTimeout(p.timer);
          if (f.ok) p.resolve(f.result);
          else if (f.interrupted) p.reject(new WorkerInterruptedError(`${nameOf(st)}: ${f.error}`));
          else p.reject(heardError({ ...f, error: f.error ?? "worker error" }));
        }
        // D1127: a request it is still getting somewhere with (a download): the wait starts again from here.
        else if (f?.t === "going") {
          const p = st.pending.get(f.id);
          if (p) arm(st, f.id, p);
        } else if (f?.t === "ev" || f?.t === "end" || f?.t === "cdp" || f?.t === "perm") {
          // D1100: one that came twice (asked again after a cut) is taken once.
          if (typeof f.n === "number") {
            if (!st.sessions.has(f.key) || f.n <= (st.arrived.get(f.key) ?? 0)) return;
            st.arrived.set(f.key, f.n);
          }
          st.sessions.get(f.key)?.(f as WorkerSessionFrame);
          if (f.t === "end") st.sessions.delete(f.key), st.arrived.delete(f.key);
          else if (f.t === "cdp" && f.closed) st.sessions.delete(f.key);
        } else send(ws, { t: "error", message: `unknown frame ${f?.t}` });
      },
    },
    stop() {
      for (const { ws } of live.values()) ws.close(1001, "shutting down");
      live.clear();
      for (const st of states.values()) {
        clearTimeout(st.hold);
        clearTimeout(st.ackTimer);
        for (const p of st.pending.values()) clearTimeout(p.timer);
      }
    },
  };
}
