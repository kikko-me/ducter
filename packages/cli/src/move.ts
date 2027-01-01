// D504: `ducter move --plan [--to <computer>]`: what moving this computer's Ducter (the home) to
// another computer would do, before anything is done. Read-only: it opens the Log and devices.db
// read-only, reads the small JSON files for counts and names (never a token, a key's value or a
// message), sizes folders, and asks the AI agents on this computer whether they are signed in (as
// `uninstall --dry-run` does). It writes nothing, starts nothing and talks to no other computer.
//
// The plan says, in the person's language:
//   goes    what is carried over (the conversation, partners, settings, keys, devices, chat apps…), with sizes;
//   redo    what is done again on the new computer, and why it can't be carried;
//   follow  what finds the new address by itself, and what must be pointed at it;
//   work    tasks under way and routines, and what happens to each;
//   stays   what stays on this computer (it can keep doing tasks for the new home);
//   risks   what to know before going.
// D621 adds the local half: `--bundle <file>` writes one encrypted archive of what goes, and
// `--receive <file>` checks it into a fresh data folder and says what is still to be redone.
// D1210: the switch-over and the way back (design/move.md §5a). Who may run is decided only by
// packages/core/src/move-state.ts; this file asks, sends and says.
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import { Database } from "bun:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  arrive,
  giveRelease,
  heldBy,
  incomingOf,
  incomingStand,
  isNewHome,
  letGo,
  mintAfter,
  MOVE_NOW,
  MOVE_RECEIVED,
  moveStand,
  newRelease,
  outgoingOf,
  pidAlive,
  readArrived,
  readOut,
  readReceived,
  releaseHash,
  saveOut,
  sayProgress,
  sendLock,
  takeBack,
  takeOver,
  takeRelease,
  wayTo,
  writeDurable,
  type MoveProgress,
  type MoveReceived,
} from "@ducter/core/src/move-state.ts";
import { LEFT_OUT, leftView } from "@ducter/core/src/left-out.ts";
import { movedReader, readMoves } from "@ducter/core/src/home-moves.ts";
import { defaultBrain } from "@ducter/core/src/settings.ts";
import { brokeOf, CODE_ENV, DOOR_ENV, otherRuns, proves, type Broke } from "@ducter/core/src/move-door.ts";
import { isLoopbackHost, normalizeBase, onOwnCard } from "@ducter/core/src/move-net.ts";
import { openMove, type MoveChannel, type MoveSendResult } from "@ducter/core/src/move-wire.ts";
import { readAlive } from "@ducter/core/src/update.ts";
import { sameComputer } from "@ducter/protocol/src/computer-name.ts";
import { HARNESS_KEYS, isHarnessId } from "@ducter/protocol/src/harnesses.ts";
import { ducterFolder, worktreesRoots } from "@ducter/protocol/src/ducter-folder.ts";
import type { MoveView } from "@ducter/protocol/src/arrive.ts";
import type { Some } from "@ducter/protocol/src/backup.ts";
import { normalizeBase as wayBase, type ReachWay } from "@ducter/protocol/src/reach.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { leftOf } from "./backup-cmd.ts";
import type { MsgKey, T } from "./i18n.ts";
import {
  carriedBytes,
  newPassphrase,
  readBundle,
  roomFor,
  writeBundle,
  type BundleItem,
  type BundleNote,
  type BundleReadResult,
  type BundleWriteResult,
  someOf,
} from "@ducter/core/src/move-bundle.ts";
import { askDoor, localMoveHost, type MoveHost } from "./move-host.ts";
import { sizeOf } from "./uninstall.ts";

export type OsKind = "darwin" | "linux" | "other";
export interface MoveItem {
  id: string;
  what: string;
  detail?: string;
  bytes?: number;
  /** The table key and its variables, so a received home can say the same thing in its language. */
  key?: MsgKey;
  detailKey?: MsgKey;
  vars?: Record<string, string | number>;
}
export interface MoveWork {
  id: string;
  title: string;
  /** home: runs on this computer's Ducter; worker: on another computer that does tasks for it. */
  on: "home" | "worker";
  device?: string;
  /** goes_on: its files are on this computer, where it goes on, for the Ducter on the new one;
   *  keeps: nothing changes (its computer follows the new address). */
  then: "goes_on" | "keeps";
  line: string;
}
export interface MovePlan {
  ok: true;
  from: { computer: string; os: OsKind; partner: string };
  to?: { name: string; os: OsKind; known: boolean; assumed: boolean };
  goes: MoveItem[];
  redo: MoveItem[];
  follow: MoveItem[];
  work: MoveWork[];
  stays: MoveItem[];
  risks: MoveItem[];
  /** What the move waits for: nothing is bundled or sent while any of these stand. */
  stops: MoveItem[];
  bytes: number;
}
export type MovePlanResult = MovePlan | { ok: false; error: "no_home"; dataDir: string };

export interface PlanMoveInput {
  dataDir: string;
  t: T;
  /** This computer's name (the home's display name wins when the person gave one). */
  computer: string;
  platform: NodeJS.Platform;
  to?: string;
  /** The AI agents installed here, probed by the caller; absent: not probed, no line. */
  agents?: { name: string; harness?: string; signedIn: boolean }[];
  /** GitHub's CLI is signed in on this computer (probed by the caller). */
  github?: boolean;
  now?: number;
  /** For the Ducter folder (D204): the user's home folder and environment. Default: this process's. */
  home?: string;
  env?: Record<string, string | undefined>;
}

const osOf = (p: string): OsKind => (p === "darwin" || p === "macos" || p === "mac" ? "darwin" : p === "linux" ? "linux" : "other");
const DAY = 86_400_000;
const OPEN = new Set(["queued", "working", "needs_you", "blocked", "done_claimed"]);

function json(path: string): any {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}
const exists = (p: string) => {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
};
const text = (p: string) => {
  try {
    return readFileSync(p, "utf8").trim();
  } catch {
    return "";
  }
};
const listDir = (p: string) => {
  try {
    return readdirSync(p).filter((n) => !n.startsWith("."));
  } catch {
    return [];
  }
};

/**
 * A SQLite file opened for reading only. With a -wal beside it (the home is running) it is opened
 * read-only, through the -wal and -shm the home already made. With none (a stopped home, or a
 * database closed cleanly) the main file is the whole database: it is read into memory, its header
 * set back from WAL to rollback mode in that copy only, so SQLite makes no -wal or -shm beside it
 * (a read-only open in WAL mode would). Past COPY_MAX it is opened read-only instead.
 */
const COPY_MAX = 256 * 1024 * 1024;
export function openRead(path: string): Database {
  if (existsSync(`${path}-wal`) || statSync(path).size > COPY_MAX) return new Database(path, { readonly: true });
  const bytes = new Uint8Array(readFileSync(path));
  if (bytes.length >= 20 && bytes[18] === 2 && bytes[19] === 2) bytes[18] = bytes[19] = 1;
  return Database.deserialize(bytes, true);
}

/** The data folder holds a home: its Log. A worker or a CLI that follows a home elsewhere has none. */
export function isHome(dataDir: string): boolean {
  return existsSync(join(dataDir, "ducter.db"));
}

interface LogFacts {
  events: number;
  tasks: number;
  open: { taskId: string; title: string; place: any; attention: string }[];
  /** Every task's title and where it stands. */
  all: Map<string, { title: string; attention?: string }>;
  routines: { active: number; paused: number; here: number };
}

/** Reads the Log read-only: event and task counts, tasks still under way, routines by state. */
export function readLog(dataDir: string): LogFacts | undefined {
  const path = join(dataDir, "ducter.db");
  let db: Database | undefined;
  try {
    db = openRead(path);
    const events = (db.query("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
    // Read as the Ducter here reads them: what an earlier move left on another computer isn't here.
    const moved = movedReader(readMoves(db));
    const read = (kind: string, r: { seq: number; body: string }): any => (moved ? moved(r.seq, kind, r.body) : JSON.parse(r.body));
    const opens = new Map<string, any>();
    for (const r of db.query("SELECT seq, body FROM events WHERE kind = 'task_open' ORDER BY seq").all() as { seq: number; body: string }[]) {
      try {
        const b = read("task_open", r);
        if (b?.taskId) opens.set(b.taskId, b);
      } catch {}
    }
    const states = new Map<string, { attention: string; residency: string }>();
    for (const r of db.query("SELECT body FROM events WHERE kind = 'task_state' ORDER BY seq").all() as { body: string }[]) {
      try {
        const b = JSON.parse(r.body);
        if (b?.taskId) states.set(b.taskId, b);
      } catch {}
    }
    const open: LogFacts["open"] = [];
    for (const [id, o] of opens) {
      const s = states.get(id);
      if (!s || !OPEN.has(s.attention) || s.residency === "archived") continue;
      open.push({ taskId: id, title: String(o.title ?? id), place: o.place ?? { kind: "none" }, attention: s.attention });
    }
    const routines = new Map<string, any>();
    for (const r of db.query("SELECT seq, body FROM events WHERE kind = 'routine' ORDER BY seq").all() as { seq: number; body: string }[]) {
      try {
        const b = read("routine", r);
        if (b?.routineId) routines.set(b.routineId, b);
      } catch {}
    }
    let active = 0;
    let paused = 0;
    let here = 0;
    for (const r of routines.values()) {
      if (r.state === "active") active++;
      else if (r.state === "paused") paused++;
      else continue;
      const d = r.place?.device;
      if (r.place && r.place.kind !== "none" && (!d || d === "local")) here++;
    }
    const all = new Map([...opens].map(([id, o]) => [id, { title: String(o.title ?? id), ...(states.get(id) ? { attention: states.get(id)!.attention } : {}) }]));
    return { events, tasks: opens.size, open, all, routines: { active, paused, here } };
  } catch {
    return undefined;
  } finally {
    db?.close();
  }
}

interface Dev {
  name: string;
  platform: string;
  computer: string;
  /** A Ducter app or the command line (they race the home's ways); else a web page on one address. */
  app: boolean;
  lastSeen?: number;
}
interface DeviceFacts {
  clients: Dev[];
  workers: Dev[];
}

/** devices.db read-only: the paired devices that are still connected (not disconnected). */
export function readDevices(dataDir: string): DeviceFacts {
  const out: DeviceFacts = { clients: [], workers: [] };
  const path = join(dataDir, "devices.db");
  if (!existsSync(path)) return out;
  let db: Database | undefined;
  try {
    db = openRead(path);
    const cols = new Set((db.query("PRAGMA table_info(devices)").all() as { name: string }[]).map((c) => c.name));
    const extra = ["computer", "form"].filter((c) => cols.has(c));
    const rows = db.query(`SELECT name, kind, platform, last_seen_at${extra.map((c) => `, ${c}`).join("")} FROM devices WHERE revoked_at IS NULL`).all() as any[];
    for (const r of rows) {
      const platform = String(r.platform ?? "");
      const app = platform.endsWith("-app") || r.form === "app" || r.form === "cli" || /^CLI on /.test(String(r.name));
      const d: Dev = { name: String(r.name), platform, computer: String(r.computer ?? ""), app, ...(r.last_seen_at != null ? { lastSeen: Number(r.last_seen_at) } : {}) };
      (r.kind === "worker" ? out.workers : out.clients).push(d);
    }
  } catch {
  } finally {
    db?.close();
  }
  return out;
}

/** Names of the keys in keys.env (never their values). */
export function keyNames(dataDir: string): string[] {
  const t = text(join(dataDir, "keys.env"));
  return t
    .split("\n")
    .map((l) => /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(l)?.[1])
    .filter((x): x is string => Boolean(x) && !x!.startsWith("DUCTER_BACKUP_")); // the backups' own (D1212): they go, and say nothing to the person
}

const isHomeDevice = (d: string | undefined, homeNames: string[]) => !d || d === "local" || homeNames.some((n) => sameComputer(n, d));

export function planMove(i: PlanMoveInput): MovePlanResult {
  const { dataDir, t } = i;
  if (!isHome(dataDir)) return { ok: false, error: "no_home", dataDir };
  const now = i.now ?? Date.now();
  const from = osOf(i.platform);
  const at = (f: string) => join(dataDir, f);
  const size = (...fs: string[]) => fs.reduce((n, f) => n + (exists(at(f)) ? sizeOf(at(f)) : 0), 0);
  const persona = json(at("persona.json")) ?? {};
  const partner = typeof persona.name === "string" && persona.name.trim() ? persona.name.trim() : "Ducter";
  const computer = text(at("device-name")) || i.computer;
  const homeNames = [computer, i.computer];
  const devices = readDevices(dataDir);
  const log = readLog(dataDir);

  // Where it goes: a computer that already does tasks for this home is known (its system too).
  let to: MovePlan["to"];
  if (i.to) {
    const w = devices.workers.find((d) => sameComputer(d.name, i.to) || sameComputer(d.computer, i.to));
    to = w ? { name: w.name, os: osOf(w.platform), known: true, assumed: false } : { name: i.to, os: "linux", known: false, assumed: true };
  }
  const target = to?.name ?? t("move.to.new");
  const sameOs = to ? to.os === from : undefined;

  const sep = t("move.sep");
  const goes: MoveItem[] = [];
  const redo: MoveItem[] = [];
  const follow: MoveItem[] = [];
  const stays: MoveItem[] = [];
  const risks: MoveItem[] = [];

  // ---------- what goes with it ----------
  goes.push({ id: "log", what: t("move.goes.log"), detail: log ? t("move.goes.log.detail", { events: log.events, tasks: log.tasks }) : t("move.goes.log.unread"), bytes: size("ducter.db", "ducter.db-wal") });
  const others = Array.isArray(json(at("partners.json"))?.others) ? (json(at("partners.json")).others as any[]).map((p) => String(p?.name ?? "")).filter(Boolean) : [];
  goes.push({ id: "partners", what: t("move.goes.partners"), detail: [partner, ...others].join(sep), bytes: size("persona.json", "partners.json", "partners") });
  goes.push({ id: "settings", what: t("move.goes.settings"), bytes: size("settings.json", "projects.json", "marks.json", "ambient.json", "outside.json", "mem-plugins.json", "paused.json", "records.json", "app-offers.json", "web-look") });
  if (log && log.routines.active + log.routines.paused) goes.push({ id: "routines", what: t("move.goes.routines"), detail: t("move.goes.routines.detail", { active: log.routines.active, paused: log.routines.paused }) });
  const keys = keyNames(dataDir);
  if (keys.length) goes.push({ id: "keys", what: t("move.goes.keys", { n: keys.length }), detail: keys.join(sep), bytes: size("keys.env") });
  const conns = json(at("connection-tokens.json"));
  const nConns = conns && typeof conns === "object" ? Object.keys(conns).length : 0;
  if (nConns) goes.push({ id: "connections", what: t("move.goes.connections", { n: nConns }), bytes: size("connection-tokens.json") });
  if (exists(at("saved"))) goes.push({ id: "autofill", what: t("move.goes.autofill"), detail: t(from === "darwin" ? "move.goes.autofill.keychain" : "move.goes.autofill.file"), bytes: size("saved") });
  const paired = devices.clients.length + devices.workers.length;
  goes.push({ id: "devices", what: t("move.goes.devices", { n: paired }), detail: t("move.goes.devices.detail"), bytes: size("devices.db", "home-key.pem") });
  const ch = json(at("channels.json")) ?? {};
  const chats = (["telegram", "slack", "wechat"] as const).filter((k) => ch[k]?.token || ch[k]?.ctx || ch[k]?.base);
  const chatNames = chats.map((k) => t(`move.chat.${k}`)).join(sep);
  if (chats.length) goes.push({ id: "chats", what: t("move.goes.chats"), detail: chatNames, bytes: size("channels.json") });
  const push = json(at("push.json"));
  const subs = Array.isArray(push?.subs) ? push.subs.length : 0;
  if (subs || exists(at("apns.json"))) goes.push({ id: "push", what: t("move.goes.push", { n: subs }), bytes: size("push.json", "apns.json") });
  const mem = persona.mem && typeof persona.mem.agentId === "string" ? persona.mem.agentId : undefined;
  if (mem) goes.push({ id: "mem", what: t("move.goes.mem"), detail: mem });
  const helpers = Array.isArray(json(at("helpers.json"))?.helpers) ? (json(at("helpers.json")).helpers as any[]) : [];
  if (helpers.length) goes.push({ id: "helpers", what: t("move.goes.helpers", { n: helpers.length }), detail: helpers.map((h) => String(h?.name ?? "")).filter(Boolean).join(sep), bytes: size("helpers.json") });
  const made = size("media", "media-in", "apps", "evidence", "snapshots");
  if (made) goes.push({ id: "made", what: t("move.goes.made"), bytes: made });
  const tunnel = json(at(join("anywhere", "state.json")));
  if (tunnel?.on && tunnel.hostname) goes.push({ id: "tunnel", what: t("move.goes.tunnel"), detail: String(tunnel.hostname), bytes: size("anywhere") });
  // Ducter's own browser: its sign-ins (cookies) are locked with a key Chrome keeps per system.
  const profiles = listDir(at("browser-profiles"));
  const browserBytes = size("browser-profiles");
  if (profiles.length && sameOs === true) goes.push({ id: "browser", what: t("move.goes.browser", { n: profiles.length }), detail: t("move.goes.browser.sameOs"), bytes: browserBytes });

  // ---------- what is done again there ----------
  // The one the partner thinks with first: nothing works before it.
  const brain = json(at("settings.json"))?.brain?.harness ?? defaultBrain(i.env ?? process.env).harness;
  for (const a of [...(i.agents ?? [])].sort((x, y) => Number(y.harness === brain) - Number(x.harness === brain))) {
    if (!a.signedIn) continue;
    // An agent that signs in with a key in keys.env goes with it (the registry says which keys are whose).
    const viaKey = a.harness !== undefined && isHarnessId(a.harness) && HARNESS_KEYS[a.harness].some((k) => keys.includes(k));
    if (!viaKey) redo.push({ id: `agent:${a.name}`, what: t("move.redo.agent", { agent: a.name }), detail: t("move.redo.agent.why"), key: "move.redo.agent", detailKey: "move.redo.agent.why", vars: { agent: a.name, computer } });
  }
  if (i.github) redo.push({ id: "github", what: t("move.redo.github"), detail: t("move.redo.github.why", { computer }), key: "move.redo.github", detailKey: "move.redo.github.why", vars: { computer } });
  if (mem || exists(at("bridge-connection.json"))) redo.push({ id: "mem-signin", what: t("move.redo.mem"), detail: t("move.redo.mem.why"), key: "move.redo.mem", detailKey: "move.redo.mem.why" });
  if (profiles.length && sameOs !== true)
    redo.push({
      id: "browser",
      what: t("move.redo.browser", { n: profiles.length }),
      detail: t(sameOs === false ? "move.redo.browser.why" : "move.redo.browser.unknown"),
      key: "move.redo.browser",
      detailKey: sameOs === false ? "move.redo.browser.why" : "move.redo.browser.unknown",
      vars: { n: profiles.length },
    });

  // ---------- what follows the new address ----------
  const appClients = devices.clients.filter((d) => d.app);
  const webClients = devices.clients.length - appClients.length;
  if (appClients.length) follow.push({ id: "apps", what: t("move.follow.apps", { n: appClients.length }), detail: t("move.follow.apps.how") });
  if (webClients) follow.push({ id: "web", what: t("move.follow.web", { n: webClients }), detail: t(tunnel?.on && tunnel.hostname ? "move.follow.web.tunnel" : "move.follow.web.how") });
  if (devices.workers.length) follow.push({ id: "workers", what: t("move.follow.workers", { n: devices.workers.length }), detail: t("move.follow.workers.how") });
  if (chats.length) follow.push({ id: "chats", what: t("move.follow.chats", { apps: chatNames }), detail: t("move.follow.chats.how") });
  if (exists(at("bridge-connection.json"))) follow.push({ id: "bridge", what: t("move.follow.bridge"), detail: t("move.follow.bridge.how") });
  const linked = helpers.filter((h) => h?.link);
  if (linked.length) follow.push({ id: "helpers", what: t("move.follow.helpers", { n: linked.length }), detail: t("move.follow.helpers.how") });
  if (subs) follow.push({ id: "push", what: t("move.follow.push"), detail: t("move.follow.push.how") });
  const ways = json(at("reach.json"))?.ways;
  const wayKinds = Array.isArray(ways) ? ways.map((w: any) => String(w?.kind ?? "")) : [];
  if (wayKinds.includes("domain")) follow.push({ id: "domain", what: t("move.follow.domain"), detail: t("move.follow.domain.how") });
  if (wayKinds.includes("tailnet")) follow.push({ id: "tailnet", what: t("move.follow.tailnet"), detail: t("move.follow.tailnet.how") });
  if (from === "darwin") follow.push({ id: "imessage", what: t("move.follow.imessage"), detail: t("move.follow.imessage.how", { computer }) });

  // ---------- work under way ----------
  const work: MoveWork[] = [];
  for (const o of log?.open ?? []) {
    const p = o.place ?? { kind: "none" };
    const onHome = isHomeDevice(p.device, homeNames);
    if (!onHome) {
      work.push({ id: o.taskId, title: o.title, on: "worker", device: p.device, then: "keeps", line: t("move.work.keeps", { device: p.device }) });
      continue;
    }
    work.push({ id: o.taskId, title: o.title, on: "home", then: "goes_on", line: t("move.work.goesOn", { computer }) });
  }

  // ---------- what stays on this computer ----------
  const folders = worktreesRoots(ducterFolder({ ...(i.home ? { home: i.home } : {}), dataDir, env: i.env ?? process.env }).path); // D1002
  const hereTasks = work.filter((w) => w.on === "home").length + (log?.routines.here ?? 0);
  if (hereTasks) stays.push({ id: "local-work", what: t("move.stays.local", { n: hereTasks }), detail: t("move.stays.local.why", { computer }), key: "move.stays.local", detailKey: "move.stays.local.why", vars: { n: hereTasks, computer } });
  // D1161: the new home would open its session beside the person. A cancelled one is opened by nobody.
  const stops: MoveItem[] = [];
  for (const id of Object.keys(json(at("in-terminal.json"))?.tasks ?? {})) {
    const x = log?.all.get(id);
    if (!["dropped", "superseded"].includes(x?.attention ?? "")) stops.push({ id: `terminal:${id}`, what: x?.title ?? id, detail: t("move.stops.terminal"), detailKey: "move.stops.terminal" });
  }
  if (folders.some(exists)) stays.push({ id: "worktrees", what: t("move.stays.worktrees"), detail: t("move.stays.worktrees.why"), bytes: folders.reduce((a, f) => a + sizeOf(f), 0), key: "move.stays.worktrees", detailKey: "move.stays.worktrees.why" });
  if (from === "darwin" && to?.os !== "darwin") stays.push({ id: "mac", what: t("move.stays.mac"), detail: t("move.stays.mac.why", { computer, target }), key: "move.stays.mac", detailKey: "move.stays.mac.why", vars: { computer, target } });
  if (exists(at("phone"))) stays.push({ id: "phone", what: t("move.stays.phone"), detail: t("move.stays.phone.why", { computer, target }), key: "move.stays.phone", detailKey: "move.stays.phone.why", vars: { computer, target } });

  // ---------- worth knowing ----------
  const busy = work.filter((w) => w.on === "home").length;
  if (busy) risks.push({ id: "busy", what: t("move.risk.busy", { n: busy }) });
  const quiet = [...devices.clients, ...devices.workers].filter((d) => d.lastSeen !== undefined && now - d.lastSeen > 30 * DAY);
  if (quiet.length) risks.push({ id: "quiet", what: t("move.risk.quiet", { n: quiet.length, names: quiet.map((d) => d.name).join(sep) }) });
  if (chats.length) risks.push({ id: "chats", what: t("move.risk.chats") });
  if (exists(at("saved")) && to && to.os !== "darwin" && from === "darwin") risks.push({ id: "autofill", what: t("move.risk.autofill") });
  if (to?.assumed) risks.push({ id: "assumed", what: t("move.risk.assumed", { name: to.name }) });
  const bytes = goes.reduce((n, g) => n + (g.bytes ?? 0), 0);
  risks.push({ id: "space", what: t("move.risk.space", { size: human(bytes) }) });
  risks.push({ id: "back", what: t("move.risk.back", { computer }) });

  return { ok: true, from: { computer, os: from, partner }, ...(to ? { to } : {}), goes, redo, follow, work, stays, risks, stops, bytes };
}

export function human(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let k = 0;
  while (v >= 1024 && k < u.length - 1) (v /= 1024), k++;
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${u[k]}`;
}

interface RenderableItem {
  id: string;
  what: string;
  detail?: string;
  bytes?: number;
  key?: MsgKey;
  detailKey?: MsgKey;
  vars?: Record<string, string | number>;
}

const isAgentSignIn = (it: RenderableItem): boolean => it.key === "move.redo.agent" && it.detailKey === "move.redo.agent.why" && typeof it.vars?.agent === "string";

/** The names in a sentence, with the table's own separator and final "and" (zh uses 、 for both). */
function joinedNames(names: string[], t: T): string {
  if (names.length <= 1) return names[0] ?? "";
  return names.slice(0, -1).join(t("move.list.sep")) + t("move.list.and") + names[names.length - 1]!;
}

/**
 * One renderer for every list of move items: the plan, the bundle and the received home. Sign-ins
 * that share one reason are one line (D621); GitHub keeps its own (another reason, a command).
 */
function renderedItems<I extends RenderableItem>(items: I[], t: T): { what: string; detail?: string; bytes?: number }[] {
  const firstAgent = items.findIndex((it) => isAgentSignIn(it));
  const agents = items.filter((it) => isAgentSignIn(it));
  const out: { what: string; detail?: string; bytes?: number }[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    if (isAgentSignIn(it)) {
      if (i !== firstAgent) continue;
      if (agents.length > 1) {
        const names = agents.map((a) => String(a.vars?.agent ?? "")).filter(Boolean);
        out.push({ what: t("move.redo.agents", { agents: joinedNames(names, t) }), detail: t("move.redo.agents.why", { computer: String(agents[0]?.vars?.computer ?? "") }) });
      } else {
        out.push({
          what: it.key ? t(it.key, it.vars ?? {}) : it.what,
          ...(it.detailKey ? { detail: t(it.detailKey, it.vars ?? {}) } : it.detail ? { detail: it.detail } : {}),
        });
      }
      continue;
    }
    out.push({
      what: it.key ? t(it.key, it.vars ?? {}) : it.what,
      ...(it.detailKey ? { detail: t(it.detailKey, it.vars ?? {}) } : it.detail ? { detail: it.detail } : {}),
      ...(it.bytes ? { bytes: it.bytes } : {}),
    });
  }
  return out;
}

export function formatMovePlan(p: MovePlan, t: T): string {
  const out: string[] = [];
  out.push(p.to ? t("move.head.to", { name: p.from.partner, from: p.from.computer, to: p.to.name }) : t("move.head", { name: p.from.partner, from: p.from.computer }));
  if (p.to?.known) out.push("  " + t("move.to.known", { to: p.to.name }));
  const section = (title: string, items: MoveItem[]) => {
    if (!items.length) return;
    out.push("", title);
    for (const it of renderedItems(items as (BundleItem & { key?: MsgKey; detailKey?: MsgKey })[], t)) {
      out.push(`  ${it.what}${it.bytes ? `  (${human(it.bytes)})` : ""}`);
      if (it.detail) out.push(`    ${it.detail}`);
    }
  };
  section(t("move.section.stops"), p.stops);
  section(t("move.section.goes", { size: human(p.bytes) }), p.goes);
  section(t("move.section.redo"), p.redo);
  section(t("move.section.follow"), p.follow);
  if (p.work.length) {
    out.push("", t("move.section.work"));
    for (const w of p.work) out.push(`  ${w.title}`, `    ${w.line}`);
  }
  section(t("move.section.stays"), p.stays);
  section(t("move.section.risks"), p.risks);
  out.push("", t("move.footer"));
  return out.join("\n");
}

export interface MoveCtx {
  t: T;
  dataDir: string;
  json: boolean;
  plan: boolean;
  bundle?: string;
  receive?: string;
  listen?: boolean;
  unfreeze?: boolean;
  passphraseStdin?: boolean;
  code?: string;
  /** The running home's port; absent in tests that pass a fake host. */
  port?: number;
  /** `--host`: where a new one started here listens. */
  bindHost?: string;
  /** How long a send waits for running turns before asking (default 10 minutes). */
  waitMs?: number;
  /** How long a send itself offers the release before saying it for typing (default 15 s). */
  offerMs?: number;
  host?: MoveHost;
  ask?: (prompt: string) => Promise<string>;
  to?: string;
  computer: string;
  platform: NodeJS.Platform;
  /** Test seams for the passphrase and this home's Autofill lock. */
  stdin?: () => Promise<string>;
  stdinIsTTY?: boolean;
  env?: Record<string, string | undefined>;
  now?: number;
  probe?: () => Promise<{ agents?: { name: string; harness?: string; signedIn: boolean }[]; github?: boolean }>;
  print?: (s: string) => void;
  /** D1210: the person says the other one is gone, or will never run again. */
  otherGone?: boolean;
  yes?: boolean;
  /** Where devices reach the new one. */
  at?: string;
  version?: string;
  /** `ducter up` in this process, once this folder may run (or waits to). Absent: it is said instead. */
  up?: () => Promise<number | "running">;
  /** This computer has Ducter's own app, which gets a place in the moved list too. */
  app?: boolean;
  /** Ends the agents' sessions a killed home left running (hold.ts). */
  stopSessions?: () => Promise<void>;
  /** A test seam: called at each step of the switch-over. */
  step?: (at: "still" | "packed" | "sent" | "gone") => unknown;
}

/** Refused while a task is in the person's terminal, naming each. */
function stopped(c: MoveCtx, stops: MoveItem[]): number {
  const print = c.print ?? ((s: string) => console.log(s));
  print(c.json ? JSON.stringify({ ok: false, error: "in_terminal", tasks: stops.map((s) => ({ taskId: s.id.replace(/^terminal:/, ""), title: s.what })) }) : [c.t("move.stopped"), ...stops.map((s) => `  ${s.what}`), "", c.t("move.stopped.how")].join("\n"));
  return 1;
}
const lentStops = (lent: { taskId: string; title: string }[]): MoveItem[] => lent.map((x) => ({ id: `terminal:${x.taskId}`, what: x.title }));

/** The items that stay behind or are redone, carried into the bundle so the new home can say them. */
export function bundleItem(it: MoveItem): BundleItem {
  return {
    id: it.id,
    what: it.what,
    ...(it.detail ? { detail: it.detail } : {}),
    ...(it.key ? { key: it.key } : {}),
    ...(it.detailKey ? { detailKey: it.detailKey } : {}),
    ...(it.vars ? { vars: it.vars } : {}),
    ...(it.bytes ? { bytes: it.bytes } : {}),
  };
}

/** Plain words that travel with the bundle and are printed on both sides. */
function bundleNotes(dataDir: string): BundleNote[] {
  const at = (f: string) => join(dataDir, f);
  const notes: BundleNote[] = [];
  if (existsSync(at("kept-keys"))) notes.push({ id: "kept-keys", key: "move.bundle.notes.keptKeys" });
  if (existsSync(at("task-keys"))) notes.push({ id: "task-keys", key: "move.bundle.notes.taskKeys" });
  if (existsSync(at("key-grants.json"))) notes.push({ id: "grants", key: "move.bundle.notes.grants" });
  notes.push({ id: "caches", key: "move.bundle.notes.caches" });
  notes.push({ id: "running", key: "move.bundle.notes.running" });
  notes.push({ id: "next", key: "move.bundle.notes.next" });
  return notes;
}

function itemLines(items: BundleItem[], t: T): string[] {
  const out: string[] = [];
  for (const it of renderedItems(items as RenderableItem[], t)) {
    out.push(`  ${it.what}${it.bytes ? `  (${human(it.bytes)})` : ""}`);
    if (it.detail) out.push(`    ${it.detail}`);
  }
  return out;
}

function noteLines(notes: BundleNote[], t: T): string[] {
  return notes.map((n) => `  ${t(n.key as MsgKey, n.vars ?? {})}`);
}

function counts(t: T, files: number, entries: number): { files: string; entries: string } {
  return {
    files: t(files === 1 ? "move.count.file.one" : "move.count.file.many", { n: files }),
    entries: t(entries === 1 ? "move.count.entry.one" : "move.count.entry.many", { n: entries }),
  };
}

export function formatBundleResult(r: Extract<BundleWriteResult, { ok: true }>, t: T, file: string, passphrase: string, shown: boolean): string {
  const m = r.manifest;
  const out: string[] = [];
  out.push(t("move.bundle.head", { name: m.from.partner, computer: m.from.computer }));
  out.push(`  ${file}`);
  out.push(`  ${t("move.bundle.contents", { ...counts(t, r.files, r.events), size: human(r.bytes) })}`);
  out.push("");
  if (shown) {
    out.push(t("move.bundle.passphrase"));
    out.push(`  ${passphrase}`);
    out.push(t("move.bundle.passphrase.once"));
  } else {
    out.push(t("move.bundle.passphrase.stdin"));
  }
  out.push("");
  out.push(t("move.bundle.next", { file }));
  out.push("");
  if (m.redo.length) {
    out.push(t("move.section.redo"));
    out.push(...itemLines(m.redo, t));
    out.push("");
  }
  if (m.stays.length) {
    out.push(t("move.section.stays"));
    out.push(...itemLines(m.stays, t));
    out.push("");
  }
  if (m.without?.length) out.push(withoutLine(someOf(m.without), t), "");
  if (m.notes.length) {
    out.push(t("move.section.risks"));
    out.push(...noteLines(m.notes, t));
    out.push("");
  }
  out.push(t("move.bundle.footer"));
  return out.join("\n");
}

export function formatReceiveResult(r: Extract<BundleReadResult, { ok: true }>, t: T, dir: string): string {
  const m = r.manifest;
  const out: string[] = [];
  out.push(t("move.receive.head", { name: m.from.partner, computer: m.from.computer, dir }));
  out.push(`  ${t("move.receive.checked", counts(t, r.files, r.events))}`);
  if (r.relocked) out.push(`  ${t("move.receive.autofill")}`);
  if (r.without) out.push(`  ${withoutLine(r.without, t)}`);
  out.push(`  ${t("move.receive.notRunning", { computer: m.from.computer })}`);
  if (r.apart) out.push(`  ${t("move.receive.apart", { computer: m.from.computer })}`);
  if (m.redo.length) {
    out.push("", t("move.section.redo"));
    out.push(...itemLines(m.redo, t));
  }
  if (m.stays.length) {
    out.push("", t("move.receive.section.stays", { computer: m.from.computer }));
    out.push(...itemLines(m.stays, t));
  }
  out.push("", t("move.section.risks"));
  out.push(`  ${t("move.receive.devices")}`);
  out.push(`  ${t("move.receive.mem")}`);
  out.push(...noteLines(m.notes.filter((n) => n.id === "caches" || n.id === "kept-keys" || n.id === "task-keys" || n.id === "grants"), t));
  out.push("", t("move.receive.next", { computer: m.from.computer }), t("move.receive.delete"));
  return out.join("\n");
}
const withoutLine = (s: Some, t: T) => t("move.without", { n: s.n, names: `${s.some.join(", ")}${s.n > s.some.length ? ", …" : ""}` });
/** The same for one that came straight from the old computer: the rest is said there. */
function arrivedWords(r: MoveReceived, t: T, dir: string, letIn = false): string {
  const { without, ...rest } = leftView(existsSync(join(incomingOf(dir), LEFT_OUT)) ? incomingOf(dir) : dir);
  const out = [t("move.receive.head", { name: r.from.partner, computer: r.from.computer, dir }), `  ${t("move.receive.entries", { entries: counts(t, 0, r.log?.events ?? 0).entries })}`, ...(without ? [`  ${withoutLine(without, t)}`] : []), ...leftOf(rest, t).map((x) => `  ${x}`)];
  if (r.aside) out.push("", t("move.aside", { what: r.aside.what.map((x) => t(`move.aside.${x}`)).join(", "), dir: r.aside.at }));
  if (r.redo?.length) out.push("", t("move.section.redo"), ...r.redo.map((x) => `  ${x.name}`));
  if (!letIn) out.push("", t("move.receive.afterSend", { computer: r.from.computer }));
  return out.join("\n");
}

export function formatSentResult(p: MovePlan, sent: Extract<MoveSendResult, { ok: true }>, address: string, t: T, o: { taken: boolean; code: string; away: boolean }): string {
  const out: string[] = [];
  out.push(t("move.send.head", { name: p.from.partner, computer: p.from.computer, address }));
  out.push(`  ${t("move.send.checked", counts(t, sent.files, sent.events))}`);
  if (sent.relocked) out.push(`  ${t("move.send.autofill")}`);
  if (p.redo.length) {
    out.push("", t("move.section.redo"));
    out.push(...itemLines(p.redo.map(bundleItem), t));
  }
  if (p.stays.length) {
    out.push("", t("move.receive.section.stays", { computer: p.from.computer }));
    out.push(...itemLines(p.stays.map(bundleItem), t));
  }
  out.push("", ...(o.taken ? [t("move.gone.taken")] : [t("move.gone.untaken"), `  ducter move --code ${o.code}`]));
  out.push(sent.ways.length ? t("move.gone.devices", { address: sent.ways[0]!.url }) : t("move.gone.noAddress"));
  if (!o.away) out.push(t("move.gone.up"));
  out.push(t("move.gone.back"));
  return out.join("\n");
}

/** What ended a try, in words: the same reasons the app shows (arrive.ts). */
function brokeWords(b: Broke, t: T, detail = ""): string {
  switch (b.why) {
    case "wrong_code":
      return t("move.send.wrongCode");
    case "expired":
      return t("move.send.expired");
    case "unreachable":
      return t("move.send.connection", { detail: detail || "?" });
    case "broke_off":
      return t("move.send.brokeOff");
    case "not_home_network":
      return t("move.send.public");
    case "no_space":
      return b.need ? t(b.here ? "move.send.noSpaceHere" : "move.send.noSpace", { size: human(b.need), free: human(b.free ?? 0) }) : t("move.send.failed", { detail: detail || "no space" });
    case "older":
      return t("move.send.older", { version: b.version ?? "?" });
    case "damaged":
      return t("move.send.damaged");
    default:
      return t("move.send.failed", { detail: detail || b.why });
  }
}

async function answerYes(c: MoveCtx, prompt: string): Promise<boolean> {
  let answer = "";
  if (c.ask) answer = await c.ask(prompt);
  else {
    if (!process.stdin.isTTY) return false;
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      answer = await rl.question(prompt);
    } finally {
      rl.close();
    }
  }
  return /^(y|yes|是|好|发|send)/i.test(answer.trim());
}

type Here = { away?: string };
/** Whatever of Ducter runs in this folder now: a home, or the stand-in (`away`). */
async function runsHere(c: MoveCtx): Promise<Here | undefined> {
  if (!c.port) return undefined;
  try {
    const h = (await (await fetch(`http://127.0.0.1:${c.port}/health`, { headers: localHeaders(), signal: AbortSignal.timeout(1500) })).json()) as Here & { ok?: boolean };
    const pid = (readAlive(c.dataDir) as { pid?: number } | undefined)?.pid;
    return h.ok && pidAlive(pid) ? h : undefined;
  } catch {
    return undefined;
  }
}
const awayAt = async (c: MoveCtx) => (await runsHere(c))?.away;
/** The folder's own state, or what waits beside it. */
const standOf = (dataDir: string) => (incomingStand(dataDir) === "received" ? "received" : moveStand(dataDir));
const say = (c: MoveCtx) => c.print ?? ((s: string) => console.log(s));
/** One result, in words or as JSON. */
function said(c: MoveCtx, ok: boolean, error: string, words: string[]): number {
  say(c)(c.json ? JSON.stringify(ok ? { ok, state: standOf(c.dataDir) } : { ok, error, state: standOf(c.dataDir) }) : words.join("\n"));
  return ok ? 0 : 1;
}
/** This folder may run (or waits to): what runs here sees it by itself, else this command becomes it. */
async function goOn(c: MoveCtx, running: boolean): Promise<number | "running"> {
  if (running) return 0;
  if (c.up && !c.json) return c.up();
  if (!c.json) say(c)(c.t("move.runUp"));
  return 0;
}

/** Where this folder stands, and every way on from there. */
function standWords(c: MoveCtx): string[] {
  const { t } = c;
  const stand = standOf(c.dataDir);
  if (stand === "held") return [t("move.held"), t("move.held.ways")];
  if (stand === "received") {
    const r = readReceived(c.dataDir);
    const computer = r?.from?.computer ?? "?";
    return r?.release ? [t("move.received", { computer }), t("move.received.ways", { computer })] : [t("move.received.file", { computer }), t("move.received.file.ways", { computer })];
  }
  if (stand !== "gone") return [];
  const o = readOut(c.dataDir);
  return [
    t("move.gone", { address: o?.ways[0]?.url ?? o?.address ?? "?" }),
    ...(o && !o.taken ? [t("move.gone.untaken"), `  ducter move --code ${o.code}`] : []),
    ...(o && !o.ways.length ? [t("move.gone.noAddress")] : []),
    t("move.gone.back"),
  ];
}
export const standText = (t: T, dataDir: string): string => standWords({ t, dataDir } as MoveCtx).join("\n");

/** Asked for from the app, tasks may take this long to come to a stop; there they can be stopped at any moment. */
const WAIT_MS = 10 * 60_000;

async function cmdSend(c: MoveCtx, address: string): Promise<number> {
  const print = say(c);
  const { t, dataDir } = c;
  const env = c.env ?? process.env;
  const code_ = c.code ?? env[CODE_ENV];
  const door = env[DOOR_ENV] === "1";
  if (!code_) return said(c, false, "no_code", [t("move.send.noCode")]);
  const stand0 = standOf(dataDir);
  if (stand0 === "gone" || stand0 === "received") return said(c, false, stand0, standWords(c));
  const unlock = sendLock(dataDir);
  if (!unlock) return said(c, false, "sending", [t("move.send.already")]);
  const work = outgoingOf(dataDir);
  let host: MoveHost | undefined;
  let to: MoveChannel | undefined;
  let frozen = false;
  const now = (p: MoveProgress) => sayProgress(dataDir, { ...p, address });
  /** Before it stopped, whatever goes wrong leaves it running as it was. */
  const goesOn = async () => {
    if (frozen && moveStand(dataDir) === "home") await host?.unfreeze().catch(() => undefined);
    frozen = false;
  };
  /** What went wrong, and what is true now. */
  const fail = async (error: string, broke: Broke, words = brokeWords(broke, t)): Promise<number> => {
    await to?.bye();
    await goesOn();
    now({ at: "ended", broke });
    return said(c, false, error, [words, ...(moveStand(dataDir) === "held" ? standWords(c) : [t("move.send.unchanged")])]);
  };
  // Told to stop (the person stays after all, or Ctrl-C): the other one hears it, and nothing is left lying here.
  const quit = () =>
    void (async () => {
      if (moveStand(dataDir) !== "gone") await to?.bye();
      await goesOn();
      rmSync(work, { recursive: true, force: true });
      if (moveStand(dataDir) === "held") now({ at: "ended" }); // where it was going, for the next try
      else sayProgress(dataDir, undefined);
      unlock();
      process.exit(143);
    })();
  process.once("SIGTERM", quit);
  process.once("SIGINT", quit);
  try {
    now({ at: "connecting" });
    rmSync(join(dataDir, MOVE_NOW), { force: true });
    if (stand0 === "home") {
      host = c.host ?? (await localMoveHost(c.port ?? 7777));
      if (!host) return await fail("no_core", { why: "failed" }, t("move.send.noCore"));
    }
    const facts = (await c.probe?.().catch(() => ({}))) ?? {};
    const plan = () => planMove({ dataDir, t, computer: c.computer, platform: c.platform, ...facts, ...(c.now ? { now: c.now } : {}) });
    const lent = (stops: MoveItem[]) => (now({ at: "ended", broke: { why: "tasks_lent", tasks: stops.map((s) => s.what) } }), stopped(c, stops));
    let p = plan();
    if (!p.ok) return await fail("no_home", { why: "failed" }, t("move.noHome", { dir: dataDir }));
    if (p.stops.length) return lent(p.stops);
    // Room on both sides, before anything stops.
    const bytes = carriedBytes(dataDir, p.goes.some((g) => g.id === "browser"));
    const here = roomFor(dataDir, bytes);
    if (here && !here.ok) return await fail("no_space", { why: "no_space", need: here.need, free: here.free, here: true });
    // Both sides prove the code before anything changes here.
    const met = await openMove(address, code_, { version: c.version ?? DUCTER_VERSION });
    if ("ok" in met) return await fail(met.error, brokeOf(met), brokeWords(brokeOf(met), t, met.detail));
    to = met;
    const ready = await to.ready(bytes);
    if (!ready.ok) return await fail(ready.error, brokeOf(ready), brokeWords(brokeOf(ready), t, ready.detail));
    if (host) {
      let state: Awaited<ReturnType<MoveHost["freeze"]>>;
      try {
        state = await host.freeze();
      } catch {
        return await fail("no_core", { why: "failed" }, t("move.send.noCore"));
      }
      if (state.lent?.length) return await to.bye(), lent(lentStops(state.lent));
      frozen = true;
      const until = Date.now() + (c.waitMs ?? WAIT_MS);
      let nowSaid = false;
      while (state.running.length && Date.now() < until && !(nowSaid = existsSync(join(dataDir, MOVE_NOW)))) {
        now({ at: "finishing", running: state.running.map((r) => r.title) });
        await Bun.sleep(250);
        try {
          state = await host.status();
        } catch (e) {
          return await fail("no_core", { why: "failed" }, t("move.send.failed", { detail: (e as Error).message }));
        }
      }
      // The page said ten minutes at most before the person pressed Start, and they may have walked away.
      if (state.running.length && !nowSaid && !door) {
        if (!c.ask && !process.stdin.isTTY) return await fail("running", { why: "failed" }, t("move.send.stillRunning", { n: state.running.length }));
        if (!(await answerYes(c, t("move.send.ask", { n: state.running.length })))) {
          const n = await fail("cancelled", { why: "failed" }, t("move.send.cancelled"));
          sayProgress(dataDir, undefined); // their own word, nothing to explain later
          return n;
        }
      }
    }
    now({ at: "packing" });
    if (host) {
      // From here its folder says it is nobody's home, and it stops: what is packed is all there is.
      if (!c.json) print(t("move.send.stopping"));
      try {
        await host.still();
      } catch (e) {
        if (moveStand(dataDir) !== "held") return await fail("still", { why: "failed" }, t("move.send.failed", { detail: (e as Error).message }));
      }
      if (moveStand(dataDir) !== "held") return await fail("other_folder", { why: "failed" }, t("move.send.otherFolder", { dir: dataDir }));
    }
    for (const until = Date.now() + 40_000; pidAlive(heldBy(dataDir)) && !(await awayAt(c)); ) {
      if (Date.now() > until) return await fail("still", { why: "failed" }, t("move.send.notStopped"));
      await Bun.sleep(100);
    }
    await c.stopSessions?.();
    await c.step?.("still");
    // Its place in the list that is packed next: it does tasks for the new one, with nothing to pair.
    const after = mintAfter(dataDir, { computer: c.computer, platform: `${c.platform}-${process.arch}`, app: c.app === true });
    p = plan();
    if (!p.ok) return await fail("no_home", { why: "failed" }, t("move.noHome", { dir: dataDir }));
    if (!c.json) print(t("move.send.sending"));
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { mode: 0o700 });
    const file = join(work, "move.ducter");
    const passphrase = randomBytes(32).toString("hex");
    const w = await writeBundle({
      dataDir,
      out: file,
      passphrase,
      from: { computer: p.from.computer, os: p.from.os, partner: p.from.partner },
      goes: p.goes.map(bundleItem),
      redo: p.redo.map(bundleItem),
      stays: p.stays.map(bundleItem),
      notes: bundleNotes(dataDir),
      includeBrowser: p.goes.some((g) => g.id === "browser"),
      stopped: true,
      device: after.worker.id,
      platform: c.platform,
      env,
      ...(c.now ? { now: c.now } : {}),
    });
    if (!w.ok) return await fail(w.error, { why: "failed" }, t("move.send.bundleFailed", { detail: bundleError(w, t, file) }));
    await c.step?.("packed");
    const id = randomUUID();
    const code = newRelease();
    let shown = 0;
    const sent = await to.send(
      file,
      { passphrase, id, release: releaseHash(code) },
      {
        sent(n, size) {
          if (Date.now() - shown < 200) return;
          shown = Date.now();
          now({ at: "sending", sent: n, size });
        },
        checking: () => now({ at: "checking" }),
      },
    );
    if (!sent.ok) return await fail(sent.error, brokeOf(sent), brokeWords(brokeOf(sent), t, sent.detail));
    if (sent.events !== w.events) return await fail("refused", { why: "failed" }, t("move.send.refused", { detail: `${sent.events} / ${w.events}` }));
    await c.step?.("sent");
    // Written before letting go: from then on it is the only way in for the new one.
    const at = c.at ? normalizeBase(c.at) : undefined;
    const ways: ReachWay[] = [...(at ? [wayTo(at)] : []), ...sent.ways.filter((x) => !at || wayBase(x.url) !== at)];
    saveOut(dataDir, { v: 1, id, code, address: to.base, ways, events: w.events, at: new Date().toISOString(), carried: [...new Set(w.manifest.files.map((f) => f.path.split("/")[0]!))] });
    if (!letGo(dataDir)) return await fail("taken_back", { why: "failed" }, t("move.send.takenBack"));
    sayProgress(dataDir, undefined);
    await c.step?.("gone");
    let taken = false;
    for (const until = Date.now() + (c.offerMs ?? 15_000); !(taken = await giveRelease(dataDir, proves(dataDir), true)) && Date.now() < until; ) await Bun.sleep(500);
    const away = Boolean(await awayAt(c));
    if (c.json) print(JSON.stringify({ ok: true, address, taken, ...(taken ? {} : { code }), ways, files: sent.files, events: sent.events, relocked: sent.relocked, from: p.from, redo: p.redo, stays: p.stays }, null, 2));
    else print([formatSentResult(p, { ...sent, ways }, address, t, { taken, code, away }), ...(w.ok && w.manifest.without?.length ? [withoutLine(someOf(w.manifest.without), t)] : [])].join("\n"));
    return 0;
  } catch (e) {
    return await fail("failed", { why: "failed" }, t("move.send.failed", { detail: (e as Error).message }));
  } finally {
    process.off("SIGTERM", quit);
    process.off("SIGINT", quit);
    to?.close();
    host?.close();
    rmSync(work, { recursive: true, force: true });
    unlock();
  }
}

/** The one yes nobody can check for the person: the other computer is gone, or will never run it again. */
async function cmdOtherGone(c: MoveCtx): Promise<number | "running"> {
  const { t, dataDir } = c;
  const stand = standOf(dataDir);
  if (stand === "home") return said(c, false, "home", [t("move.otherGone.home")]);
  if (stand === "held") return said(c, false, "held", standWords(c));
  const unlock = sendLock(dataDir); // nobody is giving out the release meanwhile
  if (!unlock) return said(c, false, "sending", [t("move.send.already")]);
  try {
    const o = stand === "gone" ? readOut(dataDir) : undefined;
    const r = stand === "received" ? readReceived(dataDir) : undefined;
    const up = await otherRuns(dataDir);
    if (up) return said(c, false, "other_runs", [t("move.otherGone.runs", { address: up })]);
    const say_ = stand === "gone" ? [t("move.otherGone.back", { at: o ? new Date(o.at).toLocaleString() : "?" })] : [t("move.otherGone.start", { computer: r?.from.computer ?? "?" })];
    say_.push(t("move.otherGone.if"));
    if (!c.yes) {
      if (!c.json) say(c)(say_.join("\n"));
      if (!(await answerYes(c, t("move.otherGone.ask")))) return said(c, false, "not_confirmed", [t("move.otherGone.no")]);
    }
    const running = Boolean(await runsHere(c));
    if (r && c.at) {
      const at = normalizeBase(c.at);
      if (!at) return said(c, false, "bad_address", [t("move.at.bad")]);
      writeDurable(join(incomingOf(dataDir), MOVE_RECEIVED), { ...r, ways: [wayTo(at)] });
    }
    if (stand === "gone" && !running) await c.stopSessions?.(); // what this computer did for the other one
    if (!(stand === "gone" ? takeOver(dataDir) : arrive(dataDir))) return said(c, false, "changed", standWords(c));
    said(c, true, "", [t(stand === "gone" ? "move.otherGone.took" : "move.arrived")]);
    unlock();
    return await goOn(c, running);
  } finally {
    unlock();
  }
}

/** The release typed by hand on the new computer. */
async function cmdLetIn(c: MoveCtx): Promise<number | "running"> {
  if (standOf(c.dataDir) !== "received") return said(c, false, "not_received", [c.t("move.code.notHere")]);
  const running = Boolean(await runsHere(c));
  const got = takeRelease(c.dataDir, c.code!);
  if (got !== "ok") return said(c, false, "wrong_code", [c.t(got === "none" ? "move.code.none" : "move.code.wrong")]);
  said(c, true, "", [c.t("move.arrived")]);
  return goOn(c, running);
}

/** The old one is told where the new one is reached, so its devices are. */
async function cmdAt(c: MoveCtx): Promise<number> {
  const o = readOut(c.dataDir);
  if (moveStand(c.dataDir) !== "gone" || !o) return said(c, false, "not_gone", [c.t("move.at.notGone")]);
  const at = normalizeBase(c.at!);
  if (!at || !(await proves(c.dataDir)(at))) return said(c, false, "not_it", [c.t("move.at.notIt", { address: c.at! })]);
  saveOut(c.dataDir, { ...o, ways: [wayTo(at), ...o.ways.filter((w) => wayBase(w.url) !== at).map(({ kind, url }) => ({ kind, url }))], taken: o.taken ?? new Date().toISOString() });
  return said(c, true, "", [c.t("move.at.done", { address: at }), ...((await awayAt(c)) ? [] : [c.t("move.gone.up")])]);
}

/** The running Ducter here waits for the old one (it does the receiving, move-door.ts); this says how it goes. */
async function cmdListen(c: MoveCtx): Promise<number | "running"> {
  const print = say(c);
  const { t, dataDir } = c;
  if (c.receive) {
    print(t("move.listen.both"));
    return 2;
  }
  // One that let go takes the whole of it back here; one nobody has said anything to is replaced.
  const stand = standOf(dataDir);
  if (stand === "held" || (stand === "home" && !isNewHome(dataDir))) return said(c, false, "not_empty", [t("move.receive.notEmpty", { dir: dataDir })]);
  const at = c.at ? normalizeBase(c.at) : undefined;
  if (c.at && !at) return said(c, false, "bad_address", [t("move.at.bad")]);
  const running = Boolean(await runsHere(c));
  // Seen between two real computers: every device was sent to an address where nobody listened.
  if (at && !running && isLoopbackHost(c.bindHost ?? (c.env ?? process.env).DUCTER_HOST) && onOwnCard(at)) return said(c, false, "not_listening", [t("move.at.notListening", { address: at })]);
  if (!running && !c.up) return said(c, false, "no_core", [t("move.runUp")]);
  const port = c.port ?? 7777;
  // It runs here from now on, as `ducter up` would: this command becomes it.
  const up = running ? undefined : c.up!();
  let ended: number | "running" | undefined;
  void up?.then((n) => (ended = n), () => (ended = 1));
  let v: MoveView | undefined;
  for (const until = Date.now() + 60_000; !(v = await askDoor(port)) && Date.now() < until; await Bun.sleep(100)) {
    if (typeof ended === "number") return ended;
    if (running) break;
  }
  if (!v) return said(c, false, "no_answer", [t("move.listen.noAnswer")]);
  const host = c.bindHost && !["0.0.0.0", "::"].includes(c.bindHost) ? c.bindHost : undefined;
  v = await askDoor(port, { do: "wait", address: at ?? `http://${host ?? "127.0.0.1"}:${port}`, ...(at || host ? { exact: true } : {}) });
  if (v?.arriving?.at !== "waiting") return said(c, false, v?.broke?.why ?? "not_empty", [v?.broke ? t("move.listen.startFailed", { detail: dataDir }) : t("move.receive.notEmpty", { dir: dataDir })]);
  let code = "";
  let broke = "";
  let received = false;
  const had = readReceived(dataDir)?.id; // one that was never let in stays until another is here
  const before = readArrived(dataDir);
  /** Let in and in its place: the port is quiet while it starts, so the folder is asked. */
  const isIn = () => ((x) => !!x && (x.id !== before?.id || x.at !== before?.at))(readArrived(dataDir));
  for (;;) {
    const a = v?.arriving;
    if (a?.at === "waiting" && a.code !== code) {
      if (c.json) print(JSON.stringify({ waiting: true, address: a.address, code: a.code, until: a.until }));
      else {
        if (!code) print(t("move.listen.head"));
        print(`  ${t("move.listen.run", { address: a.address, code: a.code })}`);
        if (!code) print(t("move.listen.wait"));
      }
      code = a.code;
    }
    if (v?.broke && v.broke.why !== broke && !c.json) print(v.broke.why === "wrong_code" ? t("move.listen.missed") : brokeWords(v.broke, t));
    broke = v?.broke?.why ?? "";
    const r = received ? undefined : readReceived(dataDir);
    if (r && r.id !== had) {
      received = true;
      print(c.json ? JSON.stringify({ ok: true, dataDir, events: r.log?.events ?? 0, from: r.from, redo: r.redo ?? [] }) : arrivedWords(r, t, dataDir));
    }
    if (a?.at === "starting" || a?.at === "arrived" || incomingStand(dataDir) === "arrived" || isIn()) {
      // Let in between two looks: what came is said all the same.
      const came = received ? undefined : (readArrived(incomingOf(dataDir)) ?? readArrived(dataDir));
      if (came) print(c.json ? JSON.stringify({ ok: true, dataDir, events: came.log?.events ?? 0, from: came.from, redo: came.redo ?? [] }) : arrivedWords(came, t, dataDir, true));
      if (!c.json) print(t("move.arrived"));
      return up ?? 0;
    }
    if (a?.at === "choose" || (v?.leaving && !a)) return up ?? said(c, false, "stopped", [t("move.listen.stopped")]); // from the page
    if (typeof ended === "number") return ended;
    if (!v && !up && !(await runsHere(c))) return said(c, false, "no_answer", [t("move.listen.noAnswer")]);
    await Bun.sleep(300);
    v = await askDoor(port);
  }
}

async function cmdUnfreeze(c: MoveCtx): Promise<number | "running"> {
  const print = c.print ?? ((s: string) => console.log(s));
  const stand = standOf(c.dataDir);
  if (stand === "gone" || stand === "received") return said(c, false, stand, standWords(c));
  if (stand === "held") {
    const running = Boolean(await awayAt(c)) || pidAlive(heldBy(c.dataDir)); // still stopping: it sees this when it has
    if (!takeBack(c.dataDir)) return said(c, false, "changed", standWords(c));
    said(c, true, "", [c.t("move.unfreeze.done")]);
    return goOn(c, running);
  }
  const host = c.host ?? (await localMoveHost(c.port ?? 7777));
  if (!host) {
    print(c.json ? JSON.stringify({ ok: false, error: "no_core" }) : c.t("move.unfreeze.noCore"));
    return 1;
  }
  try {
    let st: Awaited<ReturnType<MoveHost["unfreeze"]>>;
    try {
      st = await host.unfreeze();
    } catch (e) {
      print(c.t("move.unfreeze.noCore"));
      return 1;
    }
    if (st.frozen) {
      print(c.json ? JSON.stringify({ ok: false, error: "still_frozen" }) : c.t("move.send.failed", { detail: "still frozen" }));
      return 1;
    }
    print(c.json ? JSON.stringify({ ok: true, frozen: false }) : c.t("move.unfreeze.done"));
    return 0;
  } finally {
    host.close();
  }
}

function bundleError(e: Extract<BundleWriteResult, { ok: false }>, t: T, file: string): string {
  switch (e.error) {
    case "no_home":
      return t("move.noHome", { dir: "" });
    case "exists":
      return t("move.bundle.exists", { file });
    case "inside":
      return t("move.bundle.inside", { file });
    case "no_dir":
      return t("move.bundle.noDir", { file });
    case "no_autofill_key":
      return t("move.bundle.noAutofillKey");
    case "autofill_damaged":
      return t("move.bundle.autofillDamaged");
    case "changed":
      return t("move.bundle.changed", { file: e.detail ?? "" });
    case "passphrase":
      return t("move.passphrase.empty");
    default:
      return t("move.bundle.write", { file, detail: e.detail ?? "" });
  }
}

function receiveError(e: Extract<BundleReadResult, { ok: false }>, t: T, file: string, dir: string): string {
  switch (e.error) {
    case "not_empty":
      return t("move.receive.notEmpty", { dir });
    case "bad_file":
      return t("move.receive.badFile", { file });
    case "wrong_passphrase":
      return t("move.receive.wrongPassphrase");
    case "tampered":
      return t("move.receive.tampered");
    case "older":
      return t("move.receive.older");
    case "no_space":
      return t("move.receive.noSpace", { size: human(e.need ?? 0), free: human(e.free ?? 0), dir });
    case "autofill_key":
      return t("move.receive.autofillKey");
    case "passphrase":
      return t("move.passphrase.empty");
    default:
      return t("move.receive.write", { dir, detail: e.detail ?? "" });
  }
}

/** A typed passphrase without echo on a terminal; stdin otherwise. Never an argument, never a file. */
async function readPassphrase(c: MoveCtx, prompt: string): Promise<string> {
  if (c.stdin) return (await c.stdin()).trim();
  if (c.passphraseStdin || c.stdinIsTTY === false || !process.stdin.isTTY) return (await Bun.stdin.text()).split(/\r?\n/)[0]!.trim();
  return (await readHidden(prompt)).trim();
}

export function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode?.(true);
    stdin.resume();
    let s = "";
    const done = (v: string) => {
      stdin.off("data", on);
      stdin.setRawMode?.(false);
      stdin.pause();
      process.stdout.write("\n");
      resolve(v);
    };
    const on = (b: Buffer) => {
      for (const ch of b.toString("utf8")) {
        if (ch === "\r" || ch === "\n") return done(s);
        if (ch === "\u0003") return done("");
        if (ch === "\u007f" || ch === "\b") s = s.slice(0, -1);
        else s += ch;
      }
    };
    stdin.on("data", on);
  });
}

async function cmdBundle(c: MoveCtx, file: string): Promise<number> {
  const print = c.print ?? ((s: string) => console.log(s));
  if (!isHome(c.dataDir)) {
    print(c.json ? JSON.stringify({ ok: false, error: "no_home", dataDir: c.dataDir }) : c.t("move.noHome", { dir: c.dataDir }));
    return 1;
  }
  const facts = (await c.probe?.().catch(() => ({}))) ?? {};
  const p = planMove({ dataDir: c.dataDir, t: c.t, computer: c.computer, platform: c.platform, ...(c.to ? { to: c.to } : {}), ...facts, ...(c.now ? { now: c.now } : {}) });
  if (!p.ok) return 1;
  if (p.stops.length) return stopped(c, p.stops);
  const fromStdin = Boolean(c.passphraseStdin || c.stdin);
  const passphrase = fromStdin ? await readPassphrase(c, c.t("move.receive.passphrasePrompt")) : newPassphrase();
  if (!passphrase) {
    print(c.json ? JSON.stringify({ ok: false, error: "passphrase" }) : c.t("move.passphrase.empty"));
    return 1;
  }
  const r = await writeBundle({
    dataDir: c.dataDir,
    out: file,
    passphrase,
    from: { computer: p.from.computer, os: p.from.os, partner: p.from.partner },
    goes: p.goes.map(bundleItem),
    redo: p.redo.map(bundleItem),
    stays: p.stays.map(bundleItem).map((x) => (x.id === "local-work" || x.id === "worktrees" ? { ...x, detailKey: "move.stays.notInFile" as const, detail: c.t("move.stays.notInFile") } : x)),
    notes: bundleNotes(c.dataDir),
    includeBrowser: p.goes.some((g) => g.id === "browser"),
    platform: c.platform,
    env: c.env ?? process.env,
    ...(c.now ? { now: c.now } : {}),
  });
  if (!r.ok) {
    print(c.json ? JSON.stringify({ ok: false, error: r.error, file }) : bundleError(r, c.t, file));
    return 1;
  }
  if (c.json) print(JSON.stringify({ ok: true, file, bytes: r.bytes, files: r.files, events: r.events, passphrase: fromStdin ? undefined : passphrase, manifest: r.manifest }, null, 2));
  else print(formatBundleResult(r, c.t, file, passphrase, !fromStdin));
  return 0;
}

async function cmdReceive(c: MoveCtx, file: string): Promise<number | "running"> {
  const print = c.print ?? ((s: string) => console.log(s));
  const stand = moveStand(c.dataDir);
  if (stand === "held" || (stand === "home" && !isNewHome(c.dataDir))) {
    print(c.json ? JSON.stringify({ ok: false, error: "not_empty", dataDir: c.dataDir }) : c.t("move.receive.notEmpty", { dir: c.dataDir }));
    return 1;
  }
  if (!existsSync(file)) {
    print(c.json ? JSON.stringify({ ok: false, error: "bad_file", file }) : c.t("move.receive.badFile", { file }));
    return 1;
  }
  const passphrase = await readPassphrase(c, c.t("move.receive.passphrasePrompt"));
  if (!passphrase) {
    print(c.json ? JSON.stringify({ ok: false, error: "passphrase" }) : c.t("move.passphrase.empty"));
    return 1;
  }
  const r = await readBundle({ file, dataDir: c.dataDir, passphrase, platform: c.platform, env: c.env ?? process.env });
  if (!r.ok) {
    print(c.json ? JSON.stringify({ ok: false, error: r.error, file, dataDir: c.dataDir, detail: r.detail }) : receiveError(r, c.t, file, c.dataDir));
    return 1;
  }
  if (c.json) print(JSON.stringify({ ok: true, dataDir: c.dataDir, files: r.files, events: r.events, relocked: r.relocked, manifest: r.manifest }, null, 2));
  else print(formatReceiveResult(r, c.t, c.dataDir));
  return c.otherGone ? cmdOtherGone(c) : 0;
}

export async function cmdMove(c: MoveCtx): Promise<number | "running"> {
  const print = c.print ?? ((s: string) => console.log(s));
  if (c.unfreeze) return cmdUnfreeze(c);
  if (c.listen) return cmdListen(c);
  if (c.bundle && c.receive) {
    print(c.t("move.oneAtATime"));
    return 2;
  }
  if (c.bundle) return cmdBundle(c, c.bundle);
  if (c.receive) return cmdReceive(c, c.receive);
  if (!c.plan && c.to && (c.code || (c.env ?? process.env)[CODE_ENV] || /^https?:\/\//i.test(c.to))) return cmdSend(c, c.to);
  if (!c.plan && c.otherGone) return cmdOtherGone(c);
  if (!c.plan && c.code && !c.to) return cmdLetIn(c);
  if (!c.plan && c.at) return cmdAt(c);
  if (!c.plan && !c.to && standOf(c.dataDir) !== "home") {
    print(c.json ? JSON.stringify({ ok: true, state: standOf(c.dataDir) }) : standWords(c).join("\n"));
    return 0;
  }
  if (!c.plan) {
    print(c.t("move.usage"));
    return 2;
  }
  if (!isHome(c.dataDir)) {
    print(c.json ? JSON.stringify({ ok: false, error: "no_home", dataDir: c.dataDir }) : c.t("move.noHome", { dir: c.dataDir }));
    return 1;
  }
  const facts = (await c.probe?.().catch(() => ({}))) ?? {};
  const p = planMove({ dataDir: c.dataDir, t: c.t, computer: c.computer, platform: c.platform, ...(c.to ? { to: c.to } : {}), ...facts, ...(c.now ? { now: c.now } : {}) });
  if (!p.ok) return 1;
  print(c.json ? JSON.stringify(p, null, 2) : formatMovePlan(p, c.t));
  return 0;
}
