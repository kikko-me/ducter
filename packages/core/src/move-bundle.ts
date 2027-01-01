// D621: the local bundle and receive slice of `ducter move` (D504, design/move.md §5).
//
// `--bundle <file>` writes one encrypted archive of what move.md says goes: a consistent SQLite
// snapshot of the Log and devices.db (the backup API, never a live file), the small JSON files,
// keys.env, the account connections, devices.db and the home's key, the chat apps and their
// cursors, notifications, the Mem identity binding, helpers, what Ducter made, the tunnel, and
// Autofill re-locked under the bundle key (decrypted with this home's key, which never leaves).
// A passphrase (shown once, or read from stdin) is the only way in: the file is AES-256-GCM with a
// key from scrypt, so a copy on a disk or on the wire opens nothing. The running home is only read.
//
// `--receive <file>` checks the passphrase, every file's SHA-256, and the Log's event count and
// last-event hash; refuses a data folder that already has work; imports into a fresh folder with
// 0600 files and 0700 folders; re-locks Autofill with the new home's own key; and writes a
// receiving marker (D1210, design/move.md §5a: received, and nobody's home until it is let in).
// D1211: it is checked as it comes in, from a file or straight from the other computer (move-wire.ts), into
// `<folder>.coming` on the data's own disk, and waits in `<folder>.incoming`: a Ducter here goes on meanwhile.
import { constants, Database } from "bun:sqlite";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import {
  chmodSync,
  closeSync,
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  statfsSync,
  type Stats,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, resolve, sep } from "node:path";
import { type FileHandle, open } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { addMove, renameInFiles } from "./home-moves.ts";
import { OPENS_SCHEMA, schemaIn } from "./log.ts";
import { addDevice, newPlace } from "./auth.ts";
import { machineId } from "./machine.ts";
import { thisComputer } from "./this-computer.ts";
import { comingLock, comingOf, incomingOf, incomingStand, isNewHome, isTransient, MOVE_FILES, MOVE_RECEIVED, moveStand, NOT_CARRIED, readAfter, syncDir, sweepComing, WORK, writeDurable, type MoveReceived } from "./move-state.ts";
import { HARNESS_IDS, harnessName } from "@ducter/protocol";
import type { MoveRedo } from "@ducter/protocol/src/arrive.ts";
import type { Some } from "@ducter/protocol/src/backup.ts";
import { keySource } from "@ducter/protocol/src/lock-key.ts";
import { type LeftFile, type LeftOut, readLeft, writeLeft } from "./left-out.ts";

export const MAGIC = Buffer.from("DUCTERMOVE1\n", "utf8");
const CIPHER = "aes-256-gcm";
const KDF = "scrypt";
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const CHECK = "ducter-move-check-v1";
const HEADER_MAX = 64 * 1024;
/** An empty receiving home needs this much room besides the files themselves. */
export const RECEIVE_HEADROOM = 32 * 1024 * 1024;

/** The passphrase's alphabet: no I, L, O, U, 0 or 1, as pairing codes (D83). */
export const PASSPHRASE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

/** Four groups of four: 16 characters, about 78 bits, then scrypt. */
export function newPassphrase(groups = 4, each = 4): string {
  const out: string[] = [];
  for (let g = 0; g < groups; g++) {
    let s = "";
    for (let i = 0; i < each; i++) s += PASSPHRASE_ALPHABET[randomInt(PASSPHRASE_ALPHABET.length)];
    out.push(s);
  }
  return out.join("-");
}

/** Case and the hyphens or spaces people add when copying do not matter. */
export function normalizePassphrase(s: string): string {
  return s.trim().toUpperCase().replace(/[\s-]+/g, "");
}

export interface BundleFile {
  path: string;
  size: number;
  sha256: string;
  mode: number;
  /** The bytes were opened with this home's key and are sealed under the bundle key. */
  relock?: "autofill";
}

export interface BundleItem {
  id: string;
  what: string;
  detail?: string;
  key?: string;
  detailKey?: string;
  vars?: Record<string, string | number>;
  bytes?: number;
}

export interface BundleNote {
  id: string;
  key: string;
  vars?: Record<string, string | number>;
}

export interface BundleManifest {
  v: 1;
  createdAt: string;
  from: { computer: string; os: string; partner: string };
  /** D1211: the computer it leaves, where its tasks' folders are: which it is, its data folder there, and what
   *  the new Ducter calls it (a move; a backup file is of a computer nobody knows of there). */
  left?: { dir: string; machine?: string; device?: string };
  log: { events: number; last: { seq: number; hash: string } };
  files: BundleFile[];
  goes: BundleItem[];
  redo: BundleItem[];
  stays: BundleItem[];
  notes: BundleNote[];
  /** What is deliberately not in the file, named plainly for the screen (D504 §2). */
  notCarried: string[];
  /** What should have come and couldn't: a link inside a folder, something that can't be read. */
  without?: string[];
}

export type BundleError =
  | "no_home"
  | "exists"
  | "inside"
  | "no_dir"
  | "write"
  | "changed"
  | "no_autofill_key"
  | "autofill_damaged"
  | "bad_file"
  | "broke_off"
  | "not_empty"
  | "wrong_passphrase"
  | "tampered"
  /** Its conversation is a newer Ducter's, which this one can't open (D1300). */
  | "older"
  | "no_space"
  | "autofill_key"
  | "passphrase";

export interface BundleWriteInput {
  dataDir: string;
  out: string;
  passphrase: string;
  from: { computer: string; os: string; partner: string };
  goes: BundleItem[];
  redo: BundleItem[];
  stays: BundleItem[];
  notes: BundleNote[];
  /** What the Ducter it goes to will call this computer. */
  device?: string;
  /** A test seam: which computer this is (machine.ts). */
  machine?: string;
  /** Stopped for good before this (held): its Log is read where it is, never copied first. */
  stopped?: boolean;
  /** True only when the plan says the browser profiles go (the same kind of system). */
  includeBrowser: boolean;
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  now?: number;
}

export type BundleWriteResult =
  | { ok: true; manifest: BundleManifest; bytes: number; files: number; events: number }
  | { ok: false; error: BundleError; detail?: string; file?: string };

export interface BundleReadInput {
  /** A file, or the bytes as they come from the other computer. */
  file: string | AsyncIterable<Uint8Array>;
  dataDir: string;
  passphrase: string;
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  /** D1210: what the received folder keeps of this move, to know its release by. */
  move?: Pick<MoveReceived, "id" | "release" | "ways" | "asked" | "listen">;
  /** D1211: how far it is; `checking`: every byte is here. */
  progress?(got: number, checking: boolean): void;
  /** The last look before it counts, in the same moment: false, and it is thrown away. */
  still?(): boolean;
  /** A test seam: which computer this is (machine.ts). */
  machine?: string;
  /** A test seam: bytes free where the data folder will go (else measured). */
  freeBytes?: number;
}

export type BundleReadResult =
  | { ok: true; manifest: BundleManifest; bytes: number; files: number; events: number; relocked: number; /** From a file, on another computer: its tasks' folders are on one that isn't connected. */ apart?: boolean; /** Files that couldn't come along. */ without?: Some }
  | { ok: false; error: BundleError; detail?: string; need?: number; free?: number };

interface SrcFile {
  path: string;
  abs?: string;
  data?: Buffer;
  relock?: "autofill";
}

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const sha256Text = (s: string) => createHash("sha256").update(s).digest("hex");

/** Never written from a bundle: the old home's own locks, keys and transients. */
export const FORBIDDEN_IN_BUNDLE = new Set(["saved/key", ...MOVE_FILES]);

function hashBytes(b: Buffer): string {
  return sha256(b);
}

/** Small files of Ducter's own that a running home rewrites whole; the person's work, media and a browser's own files are streamed. */
const REWRITTEN_MAX = 8 * 1024 * 1024;
const rewritten = (f: SrcFile): boolean =>
  !!f.abs && !WORK.has(f.path.split(sep)[0]!) && !f.path.startsWith(`browser-profiles${sep}`) && (!f.path.includes(sep) || f.path.endsWith(".json")) && statSync(f.abs).size <= REWRITTEN_MAX;

/** One whole version of a file that may be rewritten while it is read: looked at again a few times when it was. */
async function oneVersion(f: SrcFile): Promise<Buffer> {
  const stamp = () => ((s) => `${s.ino} ${s.size} ${s.mtimeMs}`)(statSync(f.abs!));
  for (let n = 1; ; n++) {
    const before = stamp();
    const data = readFileSync(f.abs!);
    const still = stamp() === before;
    // Written in place, it can be read empty or cut short; one that is damaged for good goes as it is.
    if (still && (n >= 20 || !f.path.endsWith(".json") || parses(data))) return data;
    if (n >= 20) throw Object.assign(new Error(`changed: ${f.path}`), { code: "changed", path: f.path });
    await Bun.sleep(10);
  }
}
function parses(b: Buffer): boolean {
  try {
    JSON.parse(b.toString("utf8"));
    return true;
  } catch {
    return false;
  }
}

async function hashFile(path: string): Promise<{ size: number; sha256: string }> {
  const h = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    const b = chunk as Buffer;
    size += b.length;
    h.update(b);
  }
  return { size, sha256: h.digest("hex") };
}

/** The Log's own count and last-event hash, read from a closed snapshot (never a live file). */
export function logFacts(path: string): { events: number; last: { seq: number; hash: string } } {
  // immutable: nothing else has it open, so SQLite makes no -wal or -shm beside it. Never read into
  // memory: a Log is gigabytes on a home that has run for months.
  const db = new Database(`file:${encodeURI(resolve(path)).replace(/[?#]/g, encodeURIComponent)}?immutable=1`, constants.SQLITE_OPEN_READONLY | constants.SQLITE_OPEN_URI);
  try {
    const events = (db.query("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
    const last = db.query("SELECT seq, kind, body FROM events ORDER BY seq DESC LIMIT 1").get() as
      | { seq: number; kind: string; body: string }
      | undefined;
    return { events, last: last ? { seq: Number(last.seq), hash: sha256Text(`${last.seq}\n${last.kind}\n${last.body}`) } : { seq: 0, hash: "" } };
  } finally {
    db.close();
  }
}

/** What a killed home left in the database's -wal, into the file itself. Nothing else may have it open. */
function foldWal(path: string): void {
  if (!existsSync(`${path}-wal`)) return;
  const db = new Database(path);
  try {
    const r = db.query("PRAGMA wal_checkpoint(TRUNCATE)").get() as { busy: number };
    if (r.busy) throw new Error("the Log is in use");
  } finally {
    db.close();
  }
}

const isSqlite = (path: string): boolean => {
  const fd = openSync(path, "r");
  try {
    const b = Buffer.alloc(16);
    return readSync(fd, b, 0, 16, 0) === 16 && b.toString("latin1") === "SQLite format 3\0";
  } finally {
    closeSync(fd);
  }
};

/** The backup API's snapshot of a SQLite file; a running home is only read. */
export function snapshotDb(src: string, dest: string): void {
  if (!existsSync(src)) throw new Error(`no database at ${src}`);
  // Bun exposes node:sqlite's synchronous backup (sqlite3_backup). It needs node:sqlite's own
  // DatabaseSync; bun:sqlite has no backup().
  const { DatabaseSync, backup } = require("node:sqlite") as {
    DatabaseSync: new (path: string, opts?: { readOnly?: boolean }) => { exec(sql: string): void; close(): void };
    backup: (db: unknown, path: string) => void;
  };
  const live = existsSync(`${src}-wal`);
  let last: unknown;
  for (let attempt = 0; attempt < 12; attempt++) {
    let done = false;
    const db = new DatabaseSync(src, live ? { readOnly: true } : {});
    try {
      db.exec("PRAGMA busy_timeout=5000");
      // One read held open: the copy is of this moment. Without it, every write by the running Ducter
      // starts the copy over, and a busy one never lets it end (research/335 §4).
      db.exec("BEGIN; SELECT count(*) FROM sqlite_master");
      backup(db, dest);
      db.exec("COMMIT");
      done = true;
    } catch (e) {
      last = e;
    } finally {
      db.close();
    }
    if (done) {
      // The destination may be a WAL-mode file with the pages still in its own -wal. Fold them in
      // and remove the sidecars, so the one file we hash, encrypt and receive is the whole DB.
      const d = new Database(dest);
      try {
        d.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      } finally {
        d.close();
      }
      for (const f of [`${dest}-wal`, `${dest}-shm`, `${dest}-journal`]) rmSync(f, { force: true });
      return;
    }
    if (!live) throw last;
    Bun.sleepSync(100);
  }
  throw last ?? new Error("couldn't snapshot the database");
}

interface Header {
  v: 1;
  kdf: typeof KDF;
  N: number;
  r: number;
  p: number;
  salt: string;
  cipher: typeof CIPHER;
  iv: string;
  check: string;
  createdAt: string;
}

const HEAD = MAGIC.length + 4;
/** The length of the header that follows the first bytes; undefined: not one of ours. */
function headerLength(first: Buffer): number | undefined {
  if (first.length < HEAD || !first.subarray(0, MAGIC.length).equals(MAGIC)) return undefined;
  const len = first.readUInt32BE(MAGIC.length);
  return len < 2 || len > HEADER_MAX ? undefined : len;
}
function parseHeader(bytes: Buffer): Header | undefined {
  let header: Header;
  try {
    header = JSON.parse(bytes.toString("utf8")) as Header;
  } catch {
    return undefined;
  }
  if (header?.v !== 1 || header.kdf !== KDF || header.cipher !== CIPHER) return undefined;
  if (!Number.isFinite(header.N) || header.N < 1 << 10 || header.N > 1 << 20) return undefined;
  if (!Number.isFinite(header.r) || header.r < 1 || header.r > 32) return undefined;
  if (!Number.isFinite(header.p) || header.p < 1 || header.p > 8) return undefined;
  if (typeof header.salt !== "string" || Buffer.from(header.salt, "base64").length < 16) return undefined;
  if (typeof header.iv !== "string" || Buffer.from(header.iv, "base64").length !== 12) return undefined;
  if (typeof header.check !== "string" || typeof header.createdAt !== "string") return undefined;
  return header;
}
function readHeader(file: string): Header | undefined {
  if (!existsSync(file)) return undefined;
  const fd = openSync(file, "r");
  try {
    const first = Buffer.alloc(HEAD);
    const len = readSync(fd, first, 0, HEAD, 0) === HEAD ? headerLength(first) : undefined;
    if (!len) return undefined;
    const bytes = Buffer.alloc(len);
    return readSync(fd, bytes, 0, len, HEAD) === len ? parseHeader(bytes) : undefined;
  } finally {
    closeSync(fd);
  }
}

function keyOf(passphrase: string, h: Pick<Header, "N" | "r" | "p" | "salt">): Buffer | undefined {
  const p = normalizePassphrase(passphrase);
  if (p.length < 8) return undefined;
  return scryptSync(p, Buffer.from(h.salt, "base64"), 32, { N: h.N, r: h.r, p: h.p, maxmem: SCRYPT.maxmem });
}

const checkOf = (key: Buffer) => createHmac("sha256", key).update(CHECK).digest("hex").slice(0, 16);

function sameCheck(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

function decryptSaved(path: string, key: Buffer): Buffer {
  const f = JSON.parse(readFileSync(path, "utf8")) as { v: 1; iv: string; tag: string; data: string };
  const d = createDecipheriv(CIPHER, key, Buffer.from(f.iv, "base64"));
  d.setAuthTag(Buffer.from(f.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(f.data, "base64")), d.final()]);
}

export function encryptSaved(plain: Buffer, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv(CIPHER, key, iv);
  const data = Buffer.concat([c.update(plain), c.final()]);
  return JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") });
}

type Unread = (path: string) => void;
/** What the system says about a file that isn't: it went away, or it is there and can't be read. */
const isGone = (e: unknown) => ["ENOENT", "ENOTDIR"].includes((e as { code?: string }).code ?? "");
/** Not as a name here: another one has it already (a Mac's disk doesn't tell a.jpg from A.jpg), or this system has no such names. */
export const noSuchName = (e: unknown) => ["EEXIST", "ENOTDIR", "EISDIR", "EINVAL", "EILSEQ", "ENAMETOOLONG"].includes((e as { code?: string }).code ?? "");
export const someOf = (all: string[]): Some => ({ n: all.length, some: all.slice(0, 5) });
const SIDES = ["-wal", "-shm", "-journal"];
/** A name whose bytes aren't text (from an old archive, on Linux): what stands for it here opens nothing, so it is there and can't be read. */
export const isGarbled = (name: string) => name.includes("\uFFFD");
/** A database somebody has open: its newest rows are in a file beside it. */
const inUse = (abs: string) => isDb(abs) && (lstatSync(`${abs}-wal`, { throwIfNoEntry: false })?.size ?? 0) > 0;
/** One that can't be looked into is a file like any other: whoever reads it finds that out, and says so. */
const isDb = (abs: string) => {
  try {
    return abs.endsWith(".db") && isSqlite(abs);
  } catch {
    return false;
  }
};

/** A picture this Ducter was putting down when it was stopped. No other name is ours to leave out in somebody's folders. */
const OURS = /^media[/\\](looks[/\\])?[0-9a-f]{64}\.\w+\.\d+\.tmp$/;
/**
 * Every regular file under a folder. A link in it isn't followed, and is named in `unread`. Left out without a word is only what nobody made:
 * the Finder's own, a half-written file of ours, and the packages a package.json beside them brings back. `not`: folders to pass over.
 */
function* walk(root: string, rel: string, unread?: Unread, not = new Set<string>(), empty?: Unread): Generator<{ path: string; abs: string; db?: true }> {
  if (not.has(rel)) return;
  let names: string[];
  try {
    names = readdirSync(join(root, rel)).sort();
  } catch (e) {
    if (!isGone(e)) unread?.(`${rel}/`);
    return;
  }
  if (!names.some((n) => n !== ".DS_Store")) empty?.(rel);
  const dbs = new Set(names.filter((n) => inUse(join(root, rel, n))));
  for (const name of names) {
    const path = join(rel, name);
    const abs = join(root, path);
    let st;
    try {
      st = lstatSync(abs);
    } catch (e) {
      if (!isGone(e) || isGarbled(name)) unread?.(path);
      continue;
    }
    if (st.isDirectory()) {
      if (name !== "node_modules" || !names.includes("package.json")) yield* walk(root, path, unread, not, empty);
    } else if (st.isSymbolicLink()) unread?.(path);
    else if (st.isFile() && name !== ".DS_Store" && !OURS.test(path) && !SIDES.some((x) => name.endsWith(x) && dbs.has(name.slice(0, -x.length)))) yield { path, abs, ...(dbs.has(name) ? { db: true } : {}) };
  }
}
/** What a name in the folder itself is, through a link too: a person puts media on a larger disk and links it back. Undefined: gone, or it can't go along, and then it is said. */
function topOf(dataDir: string, name: string, unread?: Unread): Stats | undefined {
  const abs = join(dataDir, name);
  const st = lstatSync(abs, { throwIfNoEntry: false });
  if (!st && isGarbled(name)) unread?.(name);
  if (!st?.isSymbolicLink()) return st;
  try {
    const to = realpathSync(abs);
    // One that leads back to this folder, or to one it is in, has no end.
    if (!(realpathSync(dataDir) + sep).startsWith(to.endsWith(sep) ? to : to + sep)) return statSync(to);
  } catch {}
  unread?.(name);
  return undefined;
}

type CarriedOpts = { includeBrowser: boolean; platform: NodeJS.Platform; env: Record<string, string | undefined>; /** What is there and can't be looked at ("folder/" for all of one). Without it, such a thing is passed over. */ unread?: Unread; /** Folders with nothing in them. */ empty?: Unread };
export interface Carried {
  /** As it is called there, with "/" between. */
  path: string;
  abs: string;
  /** db: a SQLite file besides the two of its own way. saved: opened by `plain`, and locked again where it arrives. */
  kind: "file" | "db" | "saved";
  plain?: () => Buffer;
}
const real = (p: string) => {
  try {
    return realpathSync.native(p);
  } catch {
    return undefined;
  }
};
/** Where this home's own backups are, left behind or about to be (backup-home.ts): not of the home, wherever a linked folder of it leads. */
function backupsAt(dataDir: string): string[] {
  const of = (f: string) => {
    try {
      return JSON.parse(readFileSync(join(dataDir, f), "utf8")) as { on?: { where?: { root?: unknown } }; left?: { where?: { root?: unknown } }; where?: { root?: unknown } };
    } catch {
      return {};
    }
  };
  const [is, next] = [of("backup.json"), of("backup-next.json")];
  return [is.on?.where?.root, is.left?.where?.root, next.where?.root].flatMap((p) => (typeof p === "string" ? (real(p) ?? []) : []));
}
/** As names below `name`, a folder of this home. */
const notIn = (dataDir: string, name: string, apart: string[]) => ((at) => new Set(apart.flatMap((p) => (at && (p + sep).startsWith(at + sep) ? [name + p.slice(at.length)] : []))))(apart.length ? real(join(dataDir, name)) : undefined);
/** Everything a move or a backup carries besides ducter.db and devices.db, one by one: this is the one list. */
export function* carried(dataDir: string, o: CarriedOpts): Generator<Carried> {
  const apart = backupsAt(dataDir);
  // A folder that can't be listed is a failure: never an empty one.
  for (const name of readdirSync(dataDir).sort()) {
    if (isTransient(name) || (name !== "saved" && NOT_CARRIED.has(name)) || (name === "browser-profiles" && !o.includeBrowser)) continue;
    const abs = join(dataDir, name);
    const st = topOf(dataDir, name, o.unread);
    if (!st) continue;
    if (name === "saved") {
      if (st.isDirectory()) yield* carriedSaved(dataDir, o);
    } else if (st.isDirectory()) {
      for (const f of walk(dataDir, name, o.unread, notIn(dataDir, name, apart), o.empty)) {
        const path = f.path.split(sep).join("/");
        // Sign-ins that came later lie there locked by this computer (left-out.ts): they go as the others do.
        yield { path, abs: f.abs, ...(SAVED_LATE.test(path) ? { kind: "saved", plain: plainOf(dataDir, o)(f.abs) } : { kind: f.db ? "db" : "file" }) };
      }
    } else if (st.isFile()) yield { path: name, abs, kind: isDb(abs) ? "db" : "file" };
  }
}
export const SAVED_LATE = /^From the backup\/saved\/[^/]+\.enc$/;
/** Opened with this home's key, which is asked for once and only when it is needed. */
function plainOf(dataDir: string, o: CarriedOpts): (p: string) => () => Buffer {
  let old: Buffer | undefined;
  return (p) => () => {
    old ??= keySource({ dataDir, dir: join(dataDir, "saved"), platform: o.platform, env: o.env }).get(false);
    if (!old) throw Object.assign(new Error("the Autofill key is missing"), { code: "no_autofill_key" });
    try {
      return decryptSaved(p, old);
    } catch {
      throw Object.assign(new Error("the saved Autofill file is damaged"), { code: "autofill_damaged" });
    }
  };
}
/** Autofill: opened with this home's key; the key itself (saved/key) never leaves, nor do the old encrypted bytes. */
function* carriedSaved(dataDir: string, o: CarriedOpts): Generator<Carried> {
  const dir = join(dataDir, "saved");
  const plain = plainOf(dataDir, o);
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch (e) {
    if (!o.unread) throw e;
    if (!isGone(e)) o.unread("saved/");
    return;
  }
  for (const f of names) {
    const abs = join(dir, f);
    if (f === "key") continue;
    const st = lstatSync(abs, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) o.unread?.(`saved/${f}`);
    if (!st?.isFile()) continue;
    yield { path: `saved/${f}`, abs, ...(f.endsWith(".enc") ? { kind: "saved", plain: plain(abs) } : { kind: "file" }) };
  }
}

function collect(dataDir: string, o: CarriedOpts & { stopped?: boolean }, work: string): { files: SrcFile[]; snapshots: SrcFile[] } {
  const files: SrcFile[] = [];
  const snapshots: SrcFile[] = [];
  // The two databases: a consistent snapshot through SQLite's own backup API.
  for (const db of ["ducter.db", "devices.db"]) {
    const src = join(dataDir, db);
    if (!existsSync(src)) continue;
    if (o.stopped && db === "ducter.db") {
      foldWal(src);
      snapshots.push({ path: db, abs: src });
      continue;
    }
    const dest = join(work, db);
    // Only the backup API's snapshot: a live file is never copied.
    snapshotDb(src, dest);
    snapshots.push({ path: db, abs: dest });
  }
  for (const c of carried(dataDir, o)) {
    const inside = c.path.includes("/");
    if (c.plain) files.push({ path: c.path, data: c.plain(), relock: "autofill" });
    else if (c.kind === "db")
      try {
        const to = join(work, c.path);
        // Its newest rows can be in a -wal beside it. One in somebody's work isn't ours to fold.
        if (o.stopped && !inside) foldWal(c.abs);
        else mkdirSync(dirname(to), { recursive: true }), snapshotDb(c.abs, to);
        files.push({ path: c.path, abs: o.stopped && !inside ? c.abs : to });
      } catch (e) {
        if (!inside) throw e;
        for (const x of ["", ...SIDES]) if (existsSync(c.abs + x)) files.push({ path: c.path + x, abs: c.abs + x });
      }
    else files.push({ path: c.path, abs: c.abs });
  }
  return { files, snapshots };
}

export function isSafeRel(p: string, platform: string = process.platform): boolean {
  if (!p || p.startsWith("/") || (platform === "win32" && p.includes("\\")) || p.includes("\0")) return false;
  const parts = p.split("/");
  return parts.every((x) => x && x !== "." && x !== "..") && posix.resolve("/", p).slice(1) === p;
}

/**
 * Write one encrypted bundle. The running home is read only: the databases are snapshotted, and
 * Ducter's own small files are read once, each as one of its versions; every other file is hashed
 * first, then streamed into the cipher, and one that changes in between aborts the write (nothing
 * is left behind).
 */
export async function writeBundle(i: BundleWriteInput): Promise<BundleWriteResult> {
  if (!existsSync(join(i.dataDir, "ducter.db"))) return { ok: false, error: "no_home" };
  if (normalizePassphrase(i.passphrase).length < 8) return { ok: false, error: "passphrase" };
  const out = resolve(i.out);
  const parent = dirname(out);
  if (!existsSync(parent)) return { ok: false, error: "no_dir", file: out };
  if (existsSync(out)) return { ok: false, error: "exists", file: out };
  const home = resolve(i.dataDir);
  if (out === home || out.startsWith(home + sep)) return { ok: false, error: "inside", file: out };

  // On the data's own disk: a system's temp folder is often memory, and a Log is gigabytes.
  const work = `${out}.${process.pid}.${randomBytes(4).toString("hex")}.work`;
  // Write a sibling and rename it into place, so a kill mid-write never leaves a half bundle
  // where the person would try to receive it.
  const tmp = `${out}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  let written = false;
  try {
    mkdirSync(work, { mode: 0o700 });
    const left: string[] = [];
    const { files, snapshots } = collect(i.dataDir, { unread: (p) => void left.push(p.split(sep).join("/")), includeBrowser: i.includeBrowser, ...(i.stopped ? { stopped: true } : {}), platform: i.platform ?? process.platform, env: i.env ?? process.env }, work);
    const all = [...snapshots, ...files];
    const manifestFiles: BundleFile[] = [];
    for (const f of all) {
      if (!f.data && rewritten(f)) f.data = await oneVersion(f);
      const h = f.data ? { size: f.data.length, sha256: hashBytes(f.data) } : await hashFile(f.abs!);
      manifestFiles.push({ path: f.path, size: h.size, sha256: h.sha256, mode: 0o600, ...(f.relock ? { relock: f.relock } : {}) });
    }
    const log = logFacts(snapshots[0]!.abs!);
    const manifest: BundleManifest = {
      v: 1,
      createdAt: new Date(i.now ?? Date.now()).toISOString(),
      from: i.from,
      left: { dir: home, ...((m) => (m ? { machine: m } : {}))(i.machine ?? machineId()), ...(i.device ? { device: i.device } : {}) },
      log,
      files: manifestFiles,
      goes: i.goes,
      redo: i.redo,
      stays: i.stays,
      notes: i.notes,
      ...(left.length ? { without: left } : {}),
      notCarried: ["browser-profiles when not the same system", "saved/key", "move-frozen.json", "kept-keys", "task-keys", "key-grants.json", "phone", "handsets.json", "holders", "in-terminal.json", "own-phone.json", "bin", "browser", "checks", "doctor-data", "scratch", "worktrees", "the Ducter folder", "accounts", "program", "tools", "updates", "web-look", "logs"],
    };
    const manifestBytes = Buffer.from(JSON.stringify(manifest), "utf8");
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(manifestBytes.length, 0);

    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const params = { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p };
    const key = keyOf(i.passphrase, { ...params, salt: salt.toString("base64") })!;
    // The header carries the KDF parameters and a short key check (wrong passphrase vs a changed
    // file); it carries no name, no count and no passphrase. AAD binds it to the ciphertext.
    const header: Header = { v: 1, kdf: KDF, ...params, salt: salt.toString("base64"), cipher: CIPHER, iv: iv.toString("base64"), check: checkOf(key), createdAt: manifest.createdAt };
    const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
    const hlen = Buffer.alloc(4);
    hlen.writeUInt32BE(headerBytes.length, 0);

    writeFileSync(tmp, Buffer.concat([MAGIC, hlen, headerBytes]), { flag: "wx", mode: 0o600 });
    const cipher = createCipheriv(CIPHER, key, iv);
    cipher.setAAD(headerBytes);

    async function* body() {
      yield lenBuf;
      yield manifestBytes;
      for (let n = 0; n < all.length; n++) {
        const f = all[n]!;
        const want = manifestFiles[n]!;
        if (f.data) {
          if (hashBytes(f.data) !== want.sha256) throw Object.assign(new Error(`changed: ${f.path}`), { code: "changed", path: f.path });
          yield f.data;
          continue;
        }
        const h = createHash("sha256");
        let size = 0;
        for await (const chunk of createReadStream(f.abs!)) {
          const b = chunk as Buffer;
          size += b.length;
          h.update(b);
          yield b;
        }
        if (size !== want.size || h.digest("hex") !== want.sha256) throw Object.assign(new Error(`changed: ${f.path}`), { code: "changed", path: f.path });
      }
    }

    const tagAdder = new Transform({
      transform(chunk, _enc, cb) {
        cb(null, chunk);
      },
      flush(cb) {
        this.push(cipher.getAuthTag());
        cb();
      },
    });
    await pipeline(Readable.from(body()), cipher, tagAdder, createWriteStream(tmp, { flags: "a" }));
    chmodSync(tmp, 0o600);
    if (existsSync(out)) return { ok: false, error: "exists", file: out };
    renameSync(tmp, out);
    written = true;
    return { ok: true, manifest, bytes: statSync(out).size, files: manifestFiles.length, events: log.events };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "changed") return { ok: false, error: "changed", detail: (e as { path?: string }).path };
    if (code === "no_autofill_key") return { ok: false, error: "no_autofill_key" };
    if (code === "autofill_damaged") return { ok: false, error: "autofill_damaged" };
    if ((e as { code?: string }).code === "EEXIST") return { ok: false, error: "exists", file: out };
    return { ok: false, error: "write", detail: (e as Error).message, file: out };
  } finally {
    rmSync(work, { recursive: true, force: true });
    if (!written) rmSync(tmp, { force: true });
  }
}

/** When a bundle was made and how big it is, without its passphrase (neither is secret). */
export function readBundleInfo(file: string): { createdAt: string; bytes: number } | undefined {
  try {
    const h = readHeader(resolve(file));
    return h ? { createdAt: h.createdAt, bytes: statSync(file).size } : undefined;
  } catch {
    return undefined;
  }
}

/** What a move carries from this folder, about: said to the new computer before anything stops. */
export function carriedBytes(dataDir: string, includeBrowser: boolean): number {
  let n = 0;
  const apart = backupsAt(dataDir);
  for (const name of readdirSync(dataDir)) {
    const db = /^(ducter|devices)\.db(-wal)?$/.test(name);
    if ((!db && name !== "saved" && (NOT_CARRIED.has(name) || isTransient(name))) || (name === "browser-profiles" && !includeBrowser)) continue;
    try {
      const st = topOf(dataDir, name);
      if (st?.isDirectory()) for (const f of walk(dataDir, name, undefined, notIn(dataDir, name, apart))) n += statSync(f.abs).size;
      else if (st?.isFile()) n += st.size;
    } catch {
      /* gone meanwhile */
    }
  }
  return n;
}

/** Room for `bytes` more in the folder's disk, with what is asked for in it; undefined: this system can't say. */
export function roomFor(dataDir: string, bytes: number): { ok: boolean; need: number; free: number } | undefined {
  const free = freeBytes(dirname(incomingOf(dataDir)));
  const need = bytes + RECEIVE_HEADROOM;
  return free === undefined ? undefined : { ok: free >= need, need, free };
}

export function freeBytes(dir: string): number | undefined {
  try {
    const s = statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return undefined;
  }
}

/** A small buffered reader over a stream of bytes. */
class Reader {
  private parts: Buffer[] = [];
  private have = 0;
  private done = false;
  private readonly it: AsyncIterator<Uint8Array>;
  constructor(from: AsyncIterable<Uint8Array>) {
    this.it = from[Symbol.asyncIterator]();
  }
  private async more(): Promise<boolean> {
    if (this.done) return false;
    const r = await this.it.next();
    if (r.done) return !(this.done = true);
    const b = Buffer.isBuffer(r.value) ? r.value : Buffer.from(r.value.buffer, r.value.byteOffset, r.value.byteLength);
    this.parts.push(b);
    this.have += b.length;
    return true;
  }
  private take(n: number): Buffer {
    const all = this.parts.length === 1 ? this.parts[0]! : Buffer.concat(this.parts);
    this.parts = n < all.length ? [all.subarray(n)] : [];
    this.have = all.length - n;
    return all.subarray(0, n);
  }
  async exact(n: number): Promise<Buffer> {
    while (this.have < n) if (!(await this.more())) throw new Error("short");
    return this.take(n);
  }
  /** What is there, leaving the last `hold` bytes; undefined at the end, when exactly those are left (`rest`). */
  async some(hold: number): Promise<Buffer | undefined> {
    while (this.have <= hold) if (!(await this.more())) return undefined;
    return this.take(this.have - hold);
  }
  rest(): Buffer {
    return this.take(this.have);
  }
  /** After the last file: the stream ends here. */
  async end(): Promise<void> {
    if (this.have || (await this.more())) throw new Error("trailing");
  }
  async stop(): Promise<void> {
    this.done = true;
    await this.it.return?.().catch(() => {});
  }
}

/** The other computer's bytes ended early: not a damaged bundle, a line that broke. */
const BROKE = "broke_off";

/** Receive one bundle beside the data folder. Nothing there counts until every check passes and it is renamed. */
export async function readBundle(i: BundleReadInput): Promise<BundleReadResult> {
  const target = resolve(i.dataDir);
  if (existsSync(target) && !statSync(target).isDirectory()) return { ok: false, error: "not_empty" };
  const taken = () => moveStand(target) === "held" || (moveStand(target) === "home" && !isNewHome(target)) || incomingStand(target) === "arrived" || i.still?.() === false;
  if (taken()) return { ok: false, error: "not_empty" };
  const wire = typeof i.file !== "string";
  const src = new Reader(typeof i.file === "string" ? (createReadStream(resolve(i.file)) as AsyncIterable<Uint8Array>) : i.file);
  const staging = comingOf(target);
  let broke = false;
  let unlock: (() => void) | undefined;
  /** Saved sign-ins and cards: never on the disk open, not for a moment and not after a kill. */
  const opened = new Map<string, Uint8Array>();
  /** The source's own end, told apart from what is wrong inside it. */
  const read = async <T>(p: Promise<T>): Promise<T> => p.catch((e) => ((broke = wire), Promise.reject(e)));
  try {
    let head: Buffer;
    let bytes: Buffer;
    let header: Header | undefined;
    try {
      head = await read(src.exact(HEAD));
      const len = headerLength(head);
      if (!len) return { ok: false, error: "bad_file" };
      bytes = Buffer.from(await read(src.exact(len)));
      header = parseHeader(bytes);
    } catch {
      return { ok: false, error: broke ? BROKE : "bad_file" };
    }
    if (!header) return { ok: false, error: "bad_file" };
    let key: Buffer | undefined;
    try {
      key = keyOf(i.passphrase, header);
    } catch {
      return { ok: false, error: "bad_file" };
    }
    if (!key || !sameCheck(checkOf(key), header.check)) return { ok: false, error: "wrong_passphrase" };

    // What a killed one left goes first: it can be the size of the whole Ducter.
    unlock = comingLock(target);
    if (!unlock) return { ok: false, error: "write" };
    sweepComing(target);
    mkdirSync(staging, { recursive: true, mode: 0o700 });
    chmodSync(staging, 0o700);
    const decipher = createDecipheriv(CIPHER, key, Buffer.from(header.iv, "base64"));
    decipher.setAAD(bytes);
    let got = HEAD + bytes.length;
    async function* plain(): AsyncGenerator<Buffer> {
      for (;;) {
        const b = await read(src.some(16));
        if (!b) break;
        got += b.length;
        i.progress?.(got, false);
        yield decipher.update(b);
      }
      const tag = src.rest();
      if (tag.length !== 16) throw ((broke = wire), new Error("short"));
      i.progress?.(got + 16, true);
      decipher.setAuthTag(tag);
      const last = decipher.final(); // throws when anything was changed
      if (last.length) yield last;
    }
    const reader = new Reader(plain());
    let manifest: BundleManifest;
    const without: string[] = [];
    try {
      const len = (await reader.exact(4)).readUInt32BE(0);
      if (len < 2 || len > 64 * 1024 * 1024) return { ok: false, error: "tampered" };
      manifest = JSON.parse((await reader.exact(len)).toString("utf8")) as BundleManifest;
      if (
        manifest?.v !== 1 ||
        !Array.isArray(manifest.files) ||
        !Array.isArray(manifest.redo) ||
        !Array.isArray(manifest.stays) ||
        !Array.isArray(manifest.notes) ||
        !manifest.from ||
        typeof manifest.from.computer !== "string" ||
        typeof manifest.from.partner !== "string" ||
        !manifest.log ||
        !manifest.log.last ||
        !Number.isSafeInteger(manifest.log.events) ||
        manifest.log.events < 0 ||
        !Number.isSafeInteger(manifest.log.last.seq) ||
        manifest.log.last.seq < 0 ||
        typeof manifest.log.last.hash !== "string"
      )
        return { ok: false, error: "tampered" };
      const seen = new Set<string>();
      for (const f of manifest.files) {
        if (!isSafeRel(f.path) || seen.has(f.path) || !Number.isSafeInteger(f.size) || f.size < 0 || (f.relock === "autofill" && !f.path.startsWith("saved/") && !SAVED_LATE.test(f.path))) return { ok: false, error: "tampered" };
        if (FORBIDDEN_IN_BUNDLE.has(f.path) || f.path.startsWith("kept-keys/") || f.path.startsWith("task-keys/")) return { ok: false, error: "tampered" };
        seen.add(f.path);
      }
      if (!seen.has("ducter.db")) return { ok: false, error: "tampered" };
      const need = manifest.files.reduce((n, f) => n + f.size, 0) + RECEIVE_HEADROOM;
      const free = i.freeBytes ?? freeBytes(dirname(staging));
      if (free !== undefined && free < need) return { ok: false, error: "no_space", need, free };
      // Write each file under the staging folder (saved sign-ins and cards only once they are locked again) while the ciphertext is still being authenticated.
      for (const f of manifest.files) {
        const dest = join(staging, f.path);
        const hh = createHash("sha256");
        let out: FileHandle | undefined;
        const held: Buffer[] | undefined = f.relock === "autofill" ? [] : undefined;
        try {
          if (!held) mkdirSync(dirname(dest), { recursive: true, mode: 0o700 }), (out = await open(dest, "wx", 0o600));
        } catch (e) {
          // One name that can't be here doesn't keep the rest from arriving: it is read past, and said.
          if (!noSuchName(e)) throw Object.assign(e as object, { disk: true });
          without.push(f.path);
        }
        try {
          for (let left = f.size; left > 0; ) {
            const b = await reader.exact(Math.min(1024 * 1024, left));
            left -= b.length;
            hh.update(b);
            held?.push(Buffer.from(b));
            for (let at = 0; out && at < b.length; ) at += (await disk(out.write(b, at))).bytesWritten;
          }
          // On the disk, not only handed to it: the old one lets go on this side's word.
          if (out) await disk(out.sync());
        } finally {
          await out?.close();
        }
        if (hh.digest("hex") !== f.sha256) return { ok: false, error: "tampered" };
        if (held) opened.set(f.path, Buffer.concat(held));
      }
      await reader.end();
      if (Array.isArray(manifest.without)) without.push(...manifest.without.filter((x) => typeof x === "string"));
    } catch (e) {
      if ((e as { disk?: boolean }).disk) return { ok: false, error: (e as { code?: string }).code === "ENOSPC" ? "no_space" : "write", detail: (e as Error).message };
      // A wrong tag, a short file and a changed manifest all land here. The passphrase's check has
      // already passed, so this is a damaged or changed bundle, unless the line broke.
      return { ok: false, error: broke ? BROKE : "tampered" };
    }

    // Said now, while the old one still has it all: this Ducter would only refuse it at its start (log.ts).
    if ((schemaIn(join(staging, "ducter.db")) ?? 0) > OPENS_SCHEMA) return { ok: false, error: "older", detail: DUCTER_VERSION };
    // The Log's own count and last-event hash, from the imported snapshot.
    const log = logFacts(join(staging, "ducter.db"));
    if (log.events !== manifest.log.events || log.last.seq !== manifest.log.last.seq || log.last.hash !== manifest.log.last.hash) return { ok: false, error: "tampered" };

    const fin = finishReceived({ target, staging, about: manifest, saved: manifest.files.filter((f) => f.relock === "autofill" && !without.includes(f.path)).map((f) => f.path), open: opened, without, taken, ...(i.move ? { move: i.move } : {}), ...(i.platform ? { platform: i.platform } : {}), ...(i.env ? { env: i.env } : {}), ...(i.machine ? { machine: i.machine } : {}) });
    if (!fin.ok) return fin;
    return { ...fin, manifest, ...(without.length ? { without: someOf(without) } : {}), bytes: manifest.files.reduce((n, f) => n + f.size, 0), files: manifest.files.length, events: log.events };
  } catch (e) {
    return { ok: false, error: "write", detail: (e as Error).message };
  } finally {
    await src.stop();
    if (unlock) rmSync(staging, { recursive: true, force: true }), unlock();
  }
}

/**
 * The last steps of everything that arrives, a bundle's or a backup's: all of it is in `staging`, checked. Nothing
 * counts until the rename at the end.
 */
export function finishReceived(o: {
  target: string;
  staging: string;
  about: Pick<BundleManifest, "createdAt" | "from" | "left" | "log" | "redo">;
  /** Saved sign-ins, still open: locked again here. */
  saved: string[];
  /** Their bytes: they are never written down open. */
  open: Map<string, Uint8Array>;
  /** Files that couldn't come along. From a backup, a sign-in that can't be locked here joins them: the one it is of is gone, and nothing is ever kept open. A move stops instead, and can be done again. */
  without?: string[];
  /** Its record as it begins here; absent: the one that came along. `isn`: a file that couldn't be put, as an entry in it. */
  left?: LeftOut;
  isn?: (path: string) => LeftFile;
  backup?: true;
  taken(): boolean;
  move?: BundleReadInput["move"];
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  machine?: string;
}): { ok: true; relocked: number; apart?: boolean } | { ok: false; error: BundleError } {
  const { target, staging, about, without = [] } = o;
  const isn = o.isn ?? ((path: string): LeftFile => ({ path }));
  const left = o.left ?? readLeft(staging) ?? { v: 1, files: [] };
  // Autofill: locked again under this computer's own key (the keychain on a Mac, a key file
  // elsewhere), never under the old home's key.
  let relocked = 0;
  if (o.saved.length) {
    let key: Buffer | undefined;
    try {
      const savedDir = join(staging, "saved");
      mkdirSync(savedDir, { recursive: true, mode: 0o700 });
      key = keySource({ dataDir: target, dir: savedDir, platform: o.platform ?? process.platform, env: o.env ?? process.env }).get(true);
    } catch {} // a keychain that is locked, or whose person said no
    for (const f of o.saved)
      try {
        const plain = o.open.get(f);
        if (!key || !plain) throw new Error(key ? "no bytes" : "no key");
        mkdirSync(dirname(join(staging, f)), { recursive: true, mode: 0o700 });
        writeFileSync(join(staging, f), encryptSaved(Buffer.from(plain), key), { mode: 0o600 });
        chmodSync(join(staging, f), 0o600);
        relocked++;
      } catch (e) {
        if (!o.backup && !noSuchName(e)) return { ok: false, error: "autofill_key" };
        if (!noSuchName(e)) rmSync(join(staging, f), { force: true });
        without.push(f);
      }
  }

  // The computer it left, by its name here, in everything that said "local" there. A backup file's isn't one of
  // this Ducter's yet: it gets a place in the list, away, so a task whose folder is on it says so. Back on the
  // same computer the folders are here.
  const mine = o.machine ?? machineId();
  const here = about.left?.machine ? about.left.machine === mine : !mine && thisComputer() === about.from.computer;
  let from = about.left?.device;
  if (!from && about.left && !here) {
    const p = newPlace();
    addDevice(staging, p, { name: about.from.computer, kind: "worker", platform: about.from.os, computer: about.from.computer });
    from = p.id;
  }
  if (from && about.left) {
    const to = moveStand(target) === "gone" ? readAfter(target)?.worker.id : undefined;
    const m = { from, dir: about.left.dir, ...(to ? { to } : {}), ...(about.left.device ? {} : { copy: true }) };
    addMove(join(staging, "ducter.db"), m);
    renameInFiles(staging, m, writeDurable);
  }

  // One that was let in is somebody's Ducter already, also before its first start.
  if (o.taken() || incomingStand(target) === "arrived") return { ok: false, error: "not_empty" };
  // Received, and nobody's home until it is let in (move-state.ts).
  writeDurable(join(staging, MOVE_RECEIVED), { v: 1, from: { computer: about.from.computer, partner: about.from.partner }, at: about.createdAt, log: about.log, redo: redoOf(about.redo), ...o.move } satisfies MoveReceived);
  writeLeft(staging, { ...left, files: [...left.files, ...without.map(isn)] });
  const incoming = incomingOf(target);
  rmSync(incoming, { recursive: true, force: true });
  renameSync(staging, incoming);
  syncDir(dirname(incoming));
  return { ok: true, relocked, ...(from && !about.left?.device ? { apart: true } : {}) };
}
/** A failed write is the disk's, never the bundle's. */
const disk = <T>(p: Promise<T>): Promise<T> => p.catch((e) => Promise.reject(Object.assign(e as object, { disk: true })));

/** The sign-ins on the bundle's own list, as the page opens them. */
function redoOf(items: BundleItem[]): MoveRedo[] {
  return items.flatMap((it): MoveRedo[] => {
    if (it.id === "github") return [{ id: "github", name: "GitHub" }];
    if (it.id === "mem-signin") return [{ id: "mem", name: "Nowledge Mem" }];
    const name = it.id.startsWith("agent:") ? it.id.slice(6) : "";
    const id = typeof it.vars?.harness === "string" ? it.vars.harness : HARNESS_IDS.find((h) => harnessName(h) === name);
    return name && id ? [{ id, name }] : [];
  });
}
