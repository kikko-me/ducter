// Device auth for remote clients and workers (D54, design/system.md "Remote access").
//
// - One code for every kind of device (D83): a code carries no kind; whoever redeems it says
//   which role it joins as (`role: "worker"` from `ducter worker`, else an app). A worker gets
//   strictly less than an app (/worker and /mcp only), so choosing it grants nothing new.
// - Clients on this machine (loopback peer, loopback Host, no proxy headers) stay token-free.
// - Everyone else pairs once: `ducter pair` mints a one-time code (10 min); the client trades it
//   at POST /pair for a long-lived device token. Only a SHA-256 of each code and token is kept,
//   in <dataDir>/devices.db (0600), which the CLI and the server share (`ducter devices revoke`
//   works while the service runs).
// - Remote /ws needs `Authorization: Bearer dvc.…` (or X-Ducter-Device); remote /mcp needs
//   X-Ducter-Device next to its own role bearer.
// Tokens and codes are never logged.
import { fromOurs } from "@ducter/protocol/src/local-key.ts";
import { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { CLIENT_SHAPES, computerKey, computerName, undomainedName, type ClientShape } from "@ducter/protocol";

export const CODE_TTL_MS = 10 * 60_000;
/** No I, L, O, U, 0, 1: nothing to misread when typed from a terminal. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const CODE_LEN = 8;
const MAX_FAILS_PER_KEY = 10; // wrong codes per client address per window
const MAX_FAILS_GLOBAL = 30; // then every pending code is void (`ducter pair` prints a new one)
const FAIL_WINDOW_MS = 10 * 60_000;
const SEEN_EVERY_MS = 60_000;

export type DeviceKind = "client" | "worker";
/** A code's kind: "any" (the default, D83) lets the device choose; a fixed kind is kept for `ducter pair --worker`. */
export type CodeKind = DeviceKind | "any";

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  platform: string;
  createdAt: string;
  lastSeenAt?: string;
  revokedAt?: string;
  /** D155: "cli" for the command line on a computer (`ducter connect`, or the Mac app's pairing for it). */
  form?: DeviceForm;
  /** D155: the computer it runs on (its host name), when it said. A CLI belongs to its computer's card. */
  computer?: string;
  /** D263: a phone, tablet or foldable, as it last said (its page's hello, its Android app's model). */
  shape?: ClientShape;
}

/** What kind of client a device is (D155). Only "cli" changes how it shows; the rest are apps. */
export type DeviceForm = "cli" | "app";

/** A device's form and computer, also for a CLI paired before D155 by its name "CLI on <computer>". */
let refusedAt = 0;
function refusedLine(ip: string | undefined) {
  const now = Date.now();
  if (now - refusedAt < 60_000 || process.env.NODE_ENV === "test") return;
  refusedAt = now;
  console.log(`[clients] a device's sign-in was refused (not paired with this home any more)${ip ? ` from ${ip}` : ""}`);
}

export function deviceForm(d: Pick<Device, "name" | "kind" | "form" | "computer">): { form?: DeviceForm; computer?: string } {
  const legacy = /^CLI on (.+)$/.exec(d.name);
  const form = d.form ?? (d.kind === "client" && legacy ? "cli" : undefined);
  const computer = d.computer || (form === "cli" && legacy ? legacy[1]!.trim() : undefined);
  return { ...(form ? { form } : {}), ...(computer ? { computer } : {}) };
}

export type RedeemError = "invalid" | "expired" | "locked";
export type RenameError = "unknown_device" | "empty" | "name_taken";

export interface DeviceAuth {
  /** A fresh one-time code, shown to the user once. Older pending codes stay valid until they expire. */
  createCode(opts?: { ttlMs?: number; kind?: CodeKind }): { code: string; expiresAt: number };
  /**
   * Trades a code for a device token. `key` identifies the caller for rate limiting. `role` is
   * what the device joins as when the code leaves it open (no role = an app, "client").
   */
  redeem(code: string, info: { name: string; platform?: string; role?: DeviceKind; form?: DeviceForm; computer?: string }, key?: string): { token: string; device: Device } | { error: RedeemError };
  /** The live (not revoked) device a token belongs to. */
  verify(token: string): Device | undefined;
  /**
   * D520: what this home says of a credential: live, revoked (the right secret of a device
   * disconnected here), or unknown (no such device, or not its secret: nothing is told about a
   * device to someone without its secret). `device` is the id the token names when it is ours.
   */
  standing(token: string): { standing: "live" | "revoked" | "unknown"; device: string };
  list(opts?: { all?: boolean }): Device[];
  /** Revokes by id, or by name when the name is unique among live devices. Returns what it revoked. */
  revoke(idOrName: string): Device[];
  /**
   * Renames a live device (by id, or by a unique name). Its former names keep resolving through
   * `formerly`, so tasks placed by the old name still find it (D84).
   */
  rename(idOrName: string, name: string): { device: Device } | { error: RenameError };
  /** The device (live or revoked) that was once called `name`, newest rename first. */
  formerly(name: string): Device | undefined;
  /** D263: keeps what a client said it is shaped like; true when that changed. */
  setShape?(id: string, shape: ClientShape): boolean;
  pendingCodes(): number;
  /** The device exists and isn't revoked (cheap; used to close live sockets after a revoke). */
  isLive(id: string): boolean;
  close(): void;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Uppercase, drop spaces and dashes: "k7qm 4xpa" and "K7QM-4XPA" are the same code. */
export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatCode(raw: string): string {
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

function newCode(): string {
  let s = "";
  for (let i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

const newId = () => randomBytes(5).toString("hex"); // 10 hex chars, shown in `ducter devices`
/** Control and format characters (ANSI escapes, newlines, bidi overrides) out, whitespace collapsed. */
const cleanName = (s: string) => s.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim();

/** A name not yet taken: the name itself, else "<name> 2", "<name> 3"… (D155, D291). */
export function numbered(name: string, taken: Set<string>): string {
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${name.slice(0, 56)} ${n}`;
  return out;
}

/** The name a client paired before D291 should have: "iPad · Ducter" → "iPad", "iPhone · Safari"
 *  → "iPhone", "iPhone · Safari · 2" → "iPhone 2". Only the suffixes Ducter's own pairing added; a
 *  name the person chose is theirs and stays. */
export function unjoinedName(name: string): string {
  const m = /^(.+?)(?: · (?:Ducter|Safari|Chrome|Firefox|Edge))?(?: · (\d+))?$/.exec(name);
  if (!m || m[1] === name) return name;
  return m[2] ? `${m[1]} ${m[2]}` : m[1]!;
}

/** D291, once per database: rename devices named by the old joined pattern. The old name stays a
 *  former name (D84), so anything that still says it finds the device. */
function renameJoined(db: Database, at: number) {
  const rows = db.query("SELECT id, name, kind, platform FROM devices WHERE revoked_at IS NULL AND name LIKE '% · %'").all() as { id: string; name: string; kind: string; platform: string }[];
  for (const r of rows) {
    const want = unjoinedName(r.name);
    if (want === r.name) continue;
    // An app paired before its platform said so (D178) was known by the name alone: keep that.
    if (r.name.endsWith(" · Ducter") && !r.platform.includes("app")) db.run("UPDATE devices SET platform = ? WHERE id = ?", [`${r.platform || "ios"}-app`, r.id]);
    const taken = new Set((db.query("SELECT name FROM devices WHERE revoked_at IS NULL AND kind = ? AND id != ?").all(r.kind, r.id) as { name: string }[]).map((x) => x.name));
    const name = numbered(want, taken);
    db.run("INSERT INTO former_names (name, device_id, renamed_at) VALUES (?, ?, ?)", [r.name, r.id, at]);
    db.run("UPDATE devices SET name = ? WHERE id = ?", [name, r.id]);
  }
}

/** D310, once per database (user_version 1): a device named by its host name with a DNS domain
 *  ("Mac.lan") is renamed to the name without it, the old one kept as a former name (D84) so a task
 *  placed by it still finds the device; the computer it says it runs on loses the domain too. */
function renameDomained(db: Database, at: number) {
  if ((db.query("PRAGMA user_version").get() as { user_version: number }).user_version >= 1) return;
  db.transaction(() => {
    const rows = db.query("SELECT id, name, kind, computer FROM devices WHERE revoked_at IS NULL").all() as { id: string; name: string; kind: string; computer: string }[];
    for (const r of rows) {
      const computer = computerName(r.computer);
      if (computer !== r.computer) db.run("UPDATE devices SET computer = ? WHERE id = ?", [computer, r.id]);
      const want = undomainedName(r.name);
      if (want === r.name) continue;
      const taken = new Set((db.query("SELECT name FROM devices WHERE revoked_at IS NULL AND kind = ? AND id != ?").all(r.kind, r.id) as { name: string }[]).map((x) => x.name));
      db.run("INSERT INTO former_names (name, device_id, renamed_at) VALUES (?, ?, ?)", [r.name, r.id, at]);
      db.run("UPDATE devices SET name = ? WHERE id = ?", [numbered(want, taken), r.id]);
    }
    db.exec("PRAGMA user_version = 1");
  })();
}

/** D1139, once per database (user_version 2): the Mac app paired the command line again whenever the
 *  home was slow to answer (an update's restart), and each left a live record. One whose last use is
 *  before the next pairing from the same computer was replaced by it, and is revoked. One used since
 *  (another computer of the same name) stays. */
function dropReplacedClis(db: Database, at: number) {
  if ((db.query("PRAGMA user_version").get() as { user_version: number }).user_version >= 2) return;
  db.transaction(() => {
    const rows = (db.query("SELECT id, name, kind, form, computer, created_at, last_seen_at FROM devices WHERE revoked_at IS NULL AND kind = 'client' ORDER BY created_at").all() as { id: string; name: string; kind: DeviceKind; form: string; computer: string; created_at: number; last_seen_at: number | null }[])
      .map((r) => ({ ...r, ...deviceForm({ name: r.name, kind: r.kind, form: r.form === "cli" || r.form === "app" ? r.form : undefined, computer: r.computer }) }))
      .filter((r) => r.form === "cli" && r.computer);
    rows.forEach((r, i) => {
      const next = rows.slice(i + 1).find((x) => computerKey(x.computer!) === computerKey(r.computer!));
      if (next && (r.last_seen_at ?? 0) <= next.created_at) db.run("UPDATE devices SET revoked_at = ? WHERE id = ?", [at, r.id]);
    });
    db.exec("PRAGMA user_version = 2");
  })();
}

export function openDeviceAuth(dataDir: string, opts: { now?: () => number } = {}): DeviceAuth {
  const now = opts.now ?? Date.now;
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const path = join(dataDir, "devices.db");
  const fresh = !existsSync(path);
  const db = new Database(path, { create: true });
  if (fresh) chmodSync(path, 0o600);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, platform TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen_at INTEGER, revoked_at INTEGER);
    CREATE TABLE IF NOT EXISTS pair_codes (
      code_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS former_names (
      name TEXT NOT NULL, device_id TEXT NOT NULL, renamed_at INTEGER NOT NULL);
  `);

  // D155: what kind of client, and which computer it runs on (older databases gain the columns).
  const cols = new Set((db.query("PRAGMA table_info(devices)").all() as { name: string }[]).map((c) => c.name));
  if (!cols.has("form")) db.exec("ALTER TABLE devices ADD COLUMN form TEXT NOT NULL DEFAULT ''");
  if (!cols.has("computer")) db.exec("ALTER TABLE devices ADD COLUMN computer TEXT NOT NULL DEFAULT ''");
  if (!cols.has("shape")) db.exec("ALTER TABLE devices ADD COLUMN shape TEXT NOT NULL DEFAULT ''"); // D263
  renameJoined(db, now());
  renameDomained(db, now());
  dropReplacedClis(db, now());

  const fails = new Map<string, number[]>();
  const seenAt = new Map<string, number>();
  const iso = (ms: number | null | undefined) => (ms == null ? undefined : new Date(ms).toISOString());
  const row = (r: any): Device => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    platform: r.platform,
    createdAt: iso(r.created_at)!,
    ...(r.last_seen_at != null ? { lastSeenAt: iso(r.last_seen_at) } : {}),
    ...(r.revoked_at != null ? { revokedAt: iso(r.revoked_at) } : {}),
    ...(r.form === "cli" || r.form === "app" ? { form: r.form } : {}),
    ...(r.computer ? { computer: r.computer } : {}),
    ...(CLIENT_SHAPES.includes(r.shape) ? { shape: r.shape as ClientShape } : {}),
  });

  const recentFails = (key: string) => {
    const cut = now() - FAIL_WINDOW_MS;
    const list = (fails.get(key) ?? []).filter((t) => t > cut);
    fails.set(key, list);
    // Keys come from callers: drop stale ones so a flood of addresses can't grow this forever.
    if (fails.size > 1000) for (const [k, v] of fails) if (k !== key && !v.some((t) => t > cut)) fails.delete(k);
    return list;
  };
  const fail = (key: string) => {
    recentFails(key).push(now());
    const all = recentFails("*");
    all.push(now());
    if (all.length >= MAX_FAILS_GLOBAL) {
      db.run("DELETE FROM pair_codes");
      fails.set("*", []);
    }
  };

  const insertDevice = db.transaction((codeHash: string, d: { id: string; name: string; platform: string; tokenHash: string; role?: DeviceKind; form?: string; computer?: string }) => {
    const c = db.query("SELECT kind, expires_at FROM pair_codes WHERE code_hash = ?").get(codeHash) as any;
    if (!c) return { error: "invalid" as const };
    db.run("DELETE FROM pair_codes WHERE code_hash = ?", [codeHash]);
    if (c.expires_at <= now()) return { error: "expired" as const };
    // An open code takes the role the device asked for; a fixed one (pair --worker) keeps its own.
    const kind: DeviceKind = c.kind === "any" ? (d.role === "worker" ? "worker" : "client") : c.kind;
    // D155: a default name another live device of the same kind already has gets a number, the
    // way people tell two of a thing apart ("iPhone 2", D291: never "iPhone · 2"). An app window
    // and a worker on one computer may share their computer's name: they show as one computer.
    const taken = new Set((db.query("SELECT name FROM devices WHERE revoked_at IS NULL AND kind = ?").all(kind) as { name: string }[]).map((r) => r.name));
    const name = numbered(d.name, taken);
    db.run("INSERT INTO devices (id, name, kind, platform, token_hash, created_at, form, computer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
      d.id, name, kind, d.platform, d.tokenHash, now(), d.form ?? "", d.computer ?? "",
    ]);
    return { kind };
  });

  return {
    createCode(o = {}) {
      db.run("DELETE FROM pair_codes WHERE expires_at <= ?", [now()]);
      const raw = newCode();
      const expiresAt = now() + (o.ttlMs ?? CODE_TTL_MS);
      db.run("INSERT INTO pair_codes (code_hash, kind, created_at, expires_at) VALUES (?, ?, ?, ?)", [sha(raw), o.kind ?? "any", now(), expiresAt]);
      return { code: formatCode(raw), expiresAt };
    },
    redeem(code, info, key = "?") {
      if (recentFails(key).length >= MAX_FAILS_PER_KEY) return { error: "locked" };
      const raw = normalizeCode(code);
      if (raw.length !== CODE_LEN) {
        fail(key);
        return { error: "invalid" };
      }
      const id = newId();
      const secret = randomBytes(32).toString("base64url");
      // Names are printed in terminals (`ducter devices`) and shown to the partner.
      // D310: a computer from an older Ducter may still say its host name with the network's domain.
      const name = undomainedName(cleanName(info.name || "device")).slice(0, 64) || "device";
      const platform = cleanName(info.platform ?? "").slice(0, 32);
      const form = info.form === "cli" || info.form === "app" ? info.form : undefined;
      const computer = computerName(cleanName(info.computer ?? "")).slice(0, 64);
      const r = insertDevice(sha(raw), { id, name, platform, tokenHash: sha(secret), role: info.role, form, computer }) as { error: RedeemError } | { kind: DeviceKind };
      if ("error" in r) {
        fail(key);
        return { error: r.error };
      }
      const d = db.query("SELECT * FROM devices WHERE id = ?").get(id);
      return { token: `dvc.${id}.${secret}`, device: row(d) };
    },
    verify(token) {
      const m = /^dvc\.([0-9a-f]{10})\.([A-Za-z0-9_-]{43})$/.exec(token.trim());
      if (!m) return;
      const r = db.query("SELECT * FROM devices WHERE id = ? AND revoked_at IS NULL").get(m[1]!) as any;
      if (!r) return;
      const want = Buffer.from(r.token_hash, "hex");
      const got = Buffer.from(sha(m[2]!), "hex");
      if (want.length !== got.length || !timingSafeEqual(want, got)) return;
      const t = now();
      if (t - (seenAt.get(r.id) ?? 0) > SEEN_EVERY_MS) {
        seenAt.set(r.id, t);
        db.run("UPDATE devices SET last_seen_at = ? WHERE id = ?", [t, r.id]);
        r.last_seen_at = t;
      }
      return row(r);
    },
    standing(token) {
      const m = /^dvc\.([0-9a-f]{10})\.([A-Za-z0-9_-]{43})$/.exec(token.trim());
      if (!m) return { standing: "unknown", device: "" };
      const r = db.query("SELECT token_hash, revoked_at FROM devices WHERE id = ?").get(m[1]!) as { token_hash: string; revoked_at: number | null } | null;
      if (!r) return { standing: "unknown", device: m[1]! };
      const want = Buffer.from(r.token_hash, "hex");
      const got = Buffer.from(sha(m[2]!), "hex");
      if (want.length !== got.length || !timingSafeEqual(want, got)) return { standing: "unknown", device: m[1]! };
      return { standing: r.revoked_at == null ? "live" : "revoked", device: m[1]! };
    },
    list(o = {}) {
      const q = o.all ? "SELECT * FROM devices ORDER BY created_at" : "SELECT * FROM devices WHERE revoked_at IS NULL ORDER BY created_at";
      return db.query(q).all().map(row);
    },
    revoke(idOrName) {
      const live = db.query("SELECT * FROM devices WHERE revoked_at IS NULL").all() as any[];
      let hit = live.filter((r) => r.id === idOrName);
      if (!hit.length) {
        const byName = live.filter((r) => r.name === idOrName);
        if (byName.length === 1) hit = byName;
      }
      for (const r of hit) {
        r.revoked_at = now();
        db.run("UPDATE devices SET revoked_at = ? WHERE id = ?", [r.revoked_at, r.id]);
      }
      return hit.map(row);
    },
    rename(idOrName, newName) {
      const name = cleanName(newName).slice(0, 64);
      if (!name) return { error: "empty" };
      const live = db.query("SELECT * FROM devices WHERE revoked_at IS NULL").all() as any[];
      let hit = live.find((r) => r.id === idOrName);
      if (!hit) {
        const byName = live.filter((r) => r.name === idOrName);
        if (byName.length === 1) hit = byName[0];
      }
      if (!hit) return { error: "unknown_device" };
      if (hit.name === name) return { device: row(hit) };
      // Names are how the partner places tasks: two live devices never share one.
      if (live.some((r) => r.id !== hit.id && r.name === name)) return { error: "name_taken" };
      db.transaction(() => {
        db.run("INSERT INTO former_names (name, device_id, renamed_at) VALUES (?, ?, ?)", [hit.name, hit.id, now()]);
        db.run("DELETE FROM former_names WHERE device_id = ? AND name = ?", [hit.id, name]);
        db.run("UPDATE devices SET name = ? WHERE id = ?", [name, hit.id]);
      })();
      hit.name = name;
      return { device: row(hit) };
    },
    formerly(name) {
      const r = db
        .query("SELECT d.* FROM former_names f JOIN devices d ON d.id = f.device_id WHERE f.name = ? ORDER BY d.revoked_at IS NOT NULL, f.renamed_at DESC LIMIT 1")
        .get(name);
      return r ? row(r) : undefined;
    },
    setShape(id, shape) {
      if (!CLIENT_SHAPES.includes(shape)) return false;
      return db.run("UPDATE devices SET shape = ? WHERE id = ? AND shape != ?", [shape, id, shape]).changes > 0;
    },
    isLive: (id) => db.query("SELECT 1 FROM devices WHERE id = ? AND revoked_at IS NULL").get(id) != null,
    pendingCodes() {
      return (db.query("SELECT COUNT(*) AS n FROM pair_codes WHERE expires_at > ?").get(now()) as any).n;
    },
    close: () => db.close(),
  };
}

// ---------- D1211: a device's place, given or taken by a move (move-state.ts), never by a code ----------

const withDevices = <T>(dataDir: string, fn: (db: Database) => T): T => {
  openDeviceAuth(dataDir).close(); // made, or brought up to today's columns
  const db = new Database(join(dataDir, "devices.db"));
  try {
    db.exec("PRAGMA busy_timeout=3000");
    return fn(db);
  } finally {
    db.close();
  }
};
const nameFree = (db: Database, name: string, kind: string, id: string) =>
  numbered(name, new Set((db.query("SELECT name FROM devices WHERE revoked_at IS NULL AND kind = ? AND id != ?").all(kind, id) as { name: string }[]).map((r) => r.name)));
const COLUMNS = ["id", "name", "kind", "platform", "token_hash", "created_at", "last_seen_at", "form", "computer", "shape"] as const;

/** One device's own row to another data folder: the token it holds works there too. Twice is once. */
export function carryDevice(from: string, to: string, id: string): boolean {
  const r = withDevices(from, (db) => db.query(`SELECT ${COLUMNS.join(", ")} FROM devices WHERE id = ? AND revoked_at IS NULL`).get(id)) as Record<string, string | number | null> | null;
  if (!r) return false;
  withDevices(to, (db) => db.run(`INSERT OR REPLACE INTO devices (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map(() => "?").join(", ")})`, COLUMNS.map((c) => (c === "name" ? nameFree(db, String(r.name), String(r.kind), id) : r[c]!))));
  return true;
}
export const newPlace = () => ((id) => ({ id, token: `dvc.${id}.${randomBytes(32).toString("base64url")}` }))(newId());
/** A place for a device nobody pairs (newPlace's id and token). */
export function addDevice(dataDir: string, p: { id: string; token: string }, d: { name: string; kind: DeviceKind; platform: string; computer: string; form?: DeviceForm }): void {
  withDevices(dataDir, (db) =>
    db.run("INSERT INTO devices (id, name, kind, platform, token_hash, created_at, form, computer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [p.id, nameFree(db, d.name, d.kind, p.id), d.kind, d.platform, sha(p.token.split(".")[2]!), Date.now(), d.form ?? "", d.computer]),
  );
}
/** Their places are over, without a trace: they were this move's own. */
export const forgetDevices = (dataDir: string, ids: string[]) => withDevices(dataDir, (db) => void ids.forEach((id) => db.run("DELETE FROM devices WHERE id = ?", [id])));

// ---------- the HTTP gate in front of core's routes ----------

const LOOPBACK_IP = /^(127\.\d{1,3}\.\d{1,3}\.\d{1,3}|::1|::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/;
const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
/** A reverse proxy or tunnel on this box connects from loopback; these headers give it away. */
const PROXY_HEADERS = ["forwarded", "x-forwarded-for", "x-forwarded-host", "x-real-ip", "via", "cf-connecting-ip", "tailscale-user-login"];

/** Ours, on this machine: the peer and the Host are loopback, no proxy says otherwise, and in the
 *  container image it shows this folder's key (local-key.ts): Ducter's Chrome is on that loopback too. */
export const isLocalRequest = (req: Request, peerIp: string | undefined): boolean => onLoopback(req, peerIp) && fromOurs(req.headers);

function onLoopback(req: Request, peerIp: string | undefined): boolean {
  if (!peerIp || !LOOPBACK_IP.test(peerIp)) return false;
  if (!LOOPBACK_HOST.test(req.headers.get("host") ?? "")) return false;
  for (const name of req.headers.keys()) if (isProxyHeader(name.toLowerCase())) return false;
  return true;
}

const isProxyHeader = (h: string) => PROXY_HEADERS.includes(h) || h.startsWith("x-forwarded-") || h === "true-client-ip" || h === "x-client-ip";

/**
 * Who a /pair attempt counts against. X-Forwarded-For is believed only from a proxy on this box
 * (loopback peer), and then only its last hop: the address that proxy itself saw (Caddy
 * replaces the header; nginx appends to whatever the client sent). A caller reaching a public
 * bind directly can't choose its own key and so can't spread guesses over made-up addresses.
 */
export function rateKey(req: Request, peerIp: string | undefined): string {
  if (peerIp && LOOPBACK_IP.test(peerIp)) {
    const last = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
    if (last) return last;
  }
  return peerIp || "?";
}

/**
 * No Origin (a native client), or this server's own origin as the browser reached it: the Host
 * itself, or another loopback name for it on the same port (localhost vs 127.0.0.1).
 */
export function sameOriginWs(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin == null) return true;
  try {
    const o = new URL(origin);
    const h = new URL(`http://${req.headers.get("host") ?? ""}`);
    if ((o.protocol !== "http:" && o.protocol !== "https:") || o.pathname !== "/") return false;
    if (o.host === h.host) return true;
    const loop = (n: string) => n === "127.0.0.1" || n === "localhost" || n === "[::1]";
    return loop(o.hostname) && loop(h.hostname) && o.port === h.port;
  } catch {
    return false;
  }
}

/** The device token a browser offered as a WebSocket subprotocol, if any. */
export function wsProtocolToken(req: Request): string | undefined {
  const offered = (req.headers.get("sec-websocket-protocol") ?? "").split(",").map((p) => p.trim());
  return offered.find((p) => p.startsWith("dvc."));
}

export type GateResult = { pass: true; via: "local" } | { pass: true; via: "device"; device: Device } | { pass: false; response: Response };

export interface Gate {
  check(req: Request, peerIp: string | undefined): Promise<GateResult>;
  /** The paired device whose token this request offers, if any (whether or not it is local). */
  deviceOf(req: Request): Device | undefined;
}

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function createGate(opts: { auth: DeviceAuth; trustLoopback?: boolean; personaName?: () => string; /** D293: the home's key and its ways, in the pairing answer (a device pins the key). */ pairExtra?: () => Record<string, unknown>; /** D347: a code was traded for a device (a lend follows its own). */ onRedeemed?: (code: string, device: Device) => void }): Gate {
  const trust = opts.trustLoopback ?? process.env.DUCTER_LOCAL_TRUST !== "off";
  const tokenOf = (req: Request, path: string) => {
    const dev = req.headers.get("x-ducter-device");
    if (dev) return dev;
    // On /mcp, Authorization carries the MCP role token, never a device token.
    const a = req.headers.get("authorization") ?? "";
    if (path !== "/mcp" && a.startsWith("Bearer ")) return a.slice(7).trim();
    // A browser can't set headers on a WebSocket: the web client offers its token as a
    // subprotocol (`new WebSocket(url, ["ducter", token])`); core answers with "ducter".
    if (path === "/ws") return wsProtocolToken(req);
  };
  return {
    deviceOf(req) {
      const t = tokenOf(req, new URL(req.url).pathname);
      return t ? opts.auth.verify(t) : undefined;
    },
    async check(req, peerIp) {
      const url = new URL(req.url);
      const local = trust && isLocalRequest(req, peerIp);
      if (url.pathname === "/pair") {
        if (req.method !== "POST") return { pass: false, response: new Response("Open the Ducter app and choose “Connect to your Ducter”.\n", { status: 200 }) };
        let body: any;
        try {
          body = await req.json();
        } catch {
          return { pass: false, response: json(400, { error: "invalid" }) };
        }
        const key = rateKey(req, peerIp);
        // role: "worker" from `ducter worker`; anything else (or nothing: web, iOS, desktop) is an app.
        const role = body?.role === "worker" ? "worker" : "client";
        // D155: form "cli" = the command line on a computer; computer = the host it runs on.
        const form = body?.form === "cli" || body?.form === "app" ? body.form : undefined;
        const computer = typeof body?.computer === "string" ? body.computer : undefined;
        const r = opts.auth.redeem(String(body?.code ?? ""), { name: String(body?.name ?? ""), platform: String(body?.platform ?? ""), role, form, computer }, key);
        if ("error" in r) return { pass: false, response: json(r.error === "locked" ? 429 : 401, { error: r.error }) };
        // D1139: a command line paired again hands in the credential it had: that record goes with it.
        if (r.device.form === "cli" && typeof body?.replaces === "string") {
          const old = opts.auth.standing(body.replaces);
          if (old.standing === "live" && old.device !== r.device.id && opts.auth.list().some((d) => d.id === old.device && deviceForm(d).form === "cli")) opts.auth.revoke(old.device);
        }
        opts.onRedeemed?.(String(body?.code ?? ""), r.device);
        return { pass: false, response: json(200, { token: r.token, deviceId: r.device.id, name: r.device.name, personaName: opts.personaName?.() ?? "Ducter", ...(opts.pairExtra?.() ?? {}) }) };
      }
      // A worker is always a paired device, also when it dials in over loopback (same box, or
      // through an SSH tunnel): its token decides, or /worker refused it as "local" (soak).
      if (local && url.pathname === "/worker") {
        const t = tokenOf(req, url.pathname);
        const d = t ? opts.auth.verify(t) : undefined;
        if (d) return { pass: true, via: "device", device: d };
      }
      if (local) return { pass: true, via: "local" };
      if (url.pathname === "/health") return { pass: false, response: json(200, { ok: true }) };
      // An agent on this machine has its own key for its tools, which /mcp reads itself.
      if (trust && url.pathname === "/mcp" && onLoopback(req, peerIp)) return { pass: true, via: "local" };
      const token = tokenOf(req, url.pathname);
      const device = token ? opts.auth.verify(token) : undefined;
      // D1072: a device that offers a token the home no longer knows (removed, or paired with
      // another home) is said in the log, at most once a minute, so "it won't connect" has a why.
      if (!device && token && url.pathname === "/ws") refusedLine(peerIp);
      if (!device) return { pass: false, response: json(401, { error: "unauthorized" }) };
      return { pass: true, via: "device", device };
    },
  };
}
