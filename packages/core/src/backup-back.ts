// D1212 (design/backup.md "Bringing it back"): what a place holds for this passphrase, and one of those backups put
// beside this folder as a bundle is (`<folder>.coming`, then `.incoming`; move-state.ts). Everything is read, checked
// and made whole there, search too; from then on it is an arrival like any other. In a process of its own.
import { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { LangTag } from "@ducter/protocol";
import { words } from "@ducter/protocol/src/lang.ts";
import type { BackupDay } from "@ducter/protocol/src/arrive.ts";
import type { Again as Tried, BackupPlace, BackupWhy, Left, PlacePick, Some } from "@ducter/protocol/src/backup.ts";
import { keySource } from "@ducter/protocol/src/lock-key.ts";
import type { Bodies } from "@ducter/protocol/src/index.ts";
import type { MediaRef } from "@ducter/protocol/src/media.ts";
import { DEFAULT_PARTNER, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { type BackupConfig, BACKUP_FILE, BACKUP_LOCK, BACKUP_STATUS, type BackupStatus, type EngineOpts, inLog, marksIn, newMark, newWriter, openWhere, OWN, ownPlace, PlaceError, putTables, readConfig, rememberPlace, spotsOf, type Where, whyOf, writeBucketKey, writeMaster } from "./backup-home.ts";
import { saneNow } from "./backup-clock.ts";
import { idOf, isLockOf, keyFrom, keysIn, openAny } from "./backup-keys.ts";
import { apartThere, type Backup, DamagedError, entryOf, type FilePart, firstSeen, lacksOf, lineOf, type LogRow, logRows, MISSING, newSeen, numberOf, type PieceStore, readPiece, rowsIn, sharedTo, Shelf, type Stretch, TABLES, tablesFor, whole, within, withWords, type Wrong } from "./backup-pieces.ts";
import { type BucketKey, StoreError } from "./backup-store.ts";
import { foundOf } from "./conv-find.ts";
import { againOf, fillDigests, type Forget, forgetAgain, forgetsIn } from "./forget.ts";
import { collapsed, holesIn, type LeftFile, type LeftHole, type LeftOut, leftView, readLeft, readyAgain, stillMissing, writePieces } from "./left-out.ts";
import { bringWords, indexEvents, openLog, SCHEMA_VERSION } from "./log.ts";
import { metIn, withKnown } from "./media-met.ts";
import { type BundleReadInput, encryptSaved, finishReceived, freeBytes, isSafeRel, logFacts, noSuchName, RECEIVE_HEADROOM, SAVED_LATE, someOf } from "./move-bundle.ts";
import { comingLock, comingOf, incomingOf, incomingStand, isNewHome, NOT_CARRIED, moveStand, sendLock, sweepComing, writeDurable, pidAlive, putDurable, syncFile, whatIs } from "./move-state.ts";
import { PARTNERS_FILE } from "./partners.ts";

/** Where the backups that were found are, for `bringBack`. Holds the bucket's key: never in a view. */
export interface FoundAt {
  where: Where;
  place: BackupPlace;
  key?: BucketKey;
}
/** `unread`: about when a newer one was made that can't be read or can't come back. */
export interface FoundThere {
  at: FoundAt;
  from: string;
  backups: BackupDay[];
  unread?: string;
}
/** `more`: the other folders there that this passphrase opens, the one that was last first. */
export type Looked = ({ ok: true; more?: FoundThere[] } & FoundThere) | { ok: false; why: BackupWhy };
/** The backup with this id, and the folder it is in. */
export function dayOf(l: Extract<Looked, { ok: true }>, id: string): { there: FoundThere; day: BackupDay } | undefined {
  for (const there of [l, ...(l.more ?? [])]) for (const day of there.backups) if (day.id === id) return { there, day };
  return undefined;
}

const dayIn = ({ name, b, missing, without, older }: Awaited<ReturnType<typeof whole>>[number]): BackupDay => ({ id: name, at: b.at, entries: b.log.events, bytes: b.bytes, ...(without.length ? { without: without.length } : {}), ...(older.length ? { older: older.length } : {}), ...(missing ? { missing } : {}) });

export async function lookBack(dataDir: string, pick: PlacePick, passphrase: string, o: EngineOpts = {}): Promise<Looked> {
  try {
    const at = await spotsOf(dataDir, pick, o);
    if (!at.spots.length) return { ok: false, why: "nothing" };
    let opened = false;
    let damaged = false;
    /** Something is there that can't be read just now: not that it is damaged. */
    let shut = false;
    let many = false;
    let newer: string | undefined;
    /** Why a folder couldn't be looked into. Whose it is, nobody knows: said only when none opens. The one that opened counts most. */
    let no: { why: BackupWhy; opened: boolean } | undefined;
    const found: FoundThere[] = [];
    for (const s of at.spots) {
      let master: Buffer | undefined;
      try {
        const keys = await openIn(s.where, s.store, passphrase);
        shut ||= keys.shut;
        damaged ||= !keys.shut && !keys.files.length;
        ({ master } = keys);
        if (!master) {
          many ||= keys.many;
          continue;
        }
        opened = true;
        const shelf = await new Shelf(s.store, keyFrom(master)).open();
        const late = shelf.lists.find(({ b }) => b.about.schema > SCHEMA_VERSION);
        if (late) {
          newer = late.b.at;
          continue;
        }
        const all = await whole(shelf);
        const good = all.filter((x) => !x.broken);
        // The place's own time of a list that doesn't open is about when it was made.
        const bad = [...all.filter((x) => x.broken).map((x) => ({ name: x.name, at: x.b.at })), ...shelf.damaged.map((x) => ({ name: x.name, at: new Date(x.at).toISOString() }))].sort((a, b) => (a.name < b.name ? 1 : -1))[0];
        damaged ||= all.some((x) => x.broken && !x.shut) || shelf.damaged.some((x) => x.how !== "shut");
        shut ||= all.some((x) => x.broken && x.shut) || shelf.damaged.some((x) => x.how === "shut");
        if (!good.length) continue;
        const place = { ...at.place, at: at.at(s.where) };
        found.push({
          at: { where: s.where, place, ...(at.key ? { key: at.key } : {}) },
          from: good[0]!.b.about.computer,
          backups: good.map(dayIn),
          ...(bad && numberOf(bad.name) > numberOf(good[0]!.name) ? { unread: bad.at } : {}),
        });
      } catch (e) {
        if (!no || (master && !no.opened)) no = { why: whyOf(e), opened: Boolean(master) };
      }
    }
    // The one that was last first; never a word less about the others: only the person knows which is theirs.
    found.sort((a, b) => (a.backups[0]!.at < b.backups[0]!.at ? 1 : -1));
    const ids = new Set<string>();
    // A folder that was copied has the same names in it.
    for (const [i, f] of found.entries()) for (const b of f.backups) ids.has(b.id) ? (b.id = `${b.id}#${i}`) : ids.add(b.id);
    const [first, ...more] = found;
    if (first && newer && newer > first.backups[0]!.at) first.unread ??= newer;
    if (first) return { ok: true, ...first, ...(more.length ? { more } : {}) };
    if (no && (no.opened || !opened)) return { ok: false, why: no.why };
    return { ok: false, why: newer ? "newer" : shut ? "unreachable" : opened ? (damaged ? "damaged" : "nothing") : many ? "too_many_keys" : damaged ? "damaged" : "passphrase" };
  } catch (e) {
    return { ok: false, why: whyOf(e) };
  }
}

/** With what isn't here, or not as it was then, by the new home's own record. */
export type Brought = ({ ok: true; events: number; files: number; at: string } & Left) | { ok: false; why: BackupWhy | "not_empty" /** Another one is being brought to this folder right now. */ | "busy"; need?: number; free?: number };

export interface BringInput extends EngineOpts {
  dataDir: string;
  at: FoundAt;
  passphrase: string;
  id: string;
  move?: BundleReadInput["move"];
  /** `checking`: every byte is here; search is being made. */
  said?: (got: number, size: number, checking: boolean) => void;
  still?: () => boolean;
  freeBytes?: number;
  machine?: string;
  platform?: NodeJS.Platform;
}

/** A disk's own fault, told apart from the place's. */
class DiskError extends Error {
  constructor(
    readonly full: boolean,
    /** Only this name can't be here: it is another one's already (a Mac's disk doesn't tell a.jpg from A.jpg), or not one at all. */
    readonly name_: boolean,
  ) {
    super("disk");
  }
}
const asDisk = (e: unknown) => new DiskError((e as { code?: string }).code === "ENOSPC" || /disk is full/i.test((e as Error).message), noSuchName(e));
const disk = <T>(f: () => T): T => {
  try {
    return f();
  } catch (e) {
    throw asDisk(e);
  }
};

/** The key this passphrase opens there: first by the files whose words the folder has in its name. */
async function openIn(where: Where, store: PieceStore, passphrase: string) {
  const keys = await keysIn(store, "root" in where ? basename(where.root) : where.bucket.prefix);
  const { master, lock, many } = openAny(keys.files, passphrase);
  return { ...keys, master, lock, many: keys.many || many };
}
/** What the passphrase or this home's own key (`own`) opens there, and the one backup that is meant. */
async function pick(o: EngineOpts & { at: FoundAt; id: string; /** What this home knows itself to be forgotten. */ had?: Forget[] }, by: { own: Buffer } | { passphrase: string }) {
  const store = openWhere(o.at.where, o.at.key, o);
  const keys = "own" in by ? { files: [], shut: false, damaged: false, many: false, master: by.own } : await openIn(o.at.where, store, by.passphrase);
  const { master } = keys;
  if (!master) return { why: (keys.shut ? "unreachable" : keys.many ? "too_many_keys" : keys.files.length ? "passphrase" : keys.damaged ? "damaged" : "nothing") as BackupWhy };
  const id = o.id.split("#")[0]!;
  let latest = 0;
  const shelf = await new Shelf(store, keyFrom(master), () => saneNow((o.now ?? Date.now)(), latest)).open([id]);
  latest = Math.max(0, ...shelf.lists.map((x) => Date.parse(x.b.at)));
  const b = shelf.lists.find((x) => x.name === id)?.b;
  if (!b) {
    if (shelf.damaged.some((x) => x.name === id && x.how === "shut")) throw new StoreError("unreachable", "it can't be read just now");
    throw new GoneThere(id);
  }
  if (b.about.schema > SCHEMA_VERSION) return { why: "newer" as const };
  const lock = "lock" in keys ? keys.lock : undefined;
  // Before anything is put back: what was forgotten since, by whatever way of this home.
  await shelf.learn(o.had ?? []);
  const others = keys.files.flatMap((f) => (isLockOf(master, f.lock) && f.lock.salt !== lock?.salt ? [f.lock] : []));
  return { store, lock, others, master, id, shelf, b, had: o.had ?? [] };
}
/** Cleared since it was offered: a night can be at it meanwhile, on a computer that still runs. */
class GoneThere extends Error {}

interface Fetched {
  /** What can't be had now, by its path. */
  left: LeftFile[];
  older: NonNullable<LeftOut["older"]>;
  missing: LeftHole[];
  saved: Map<string, Uint8Array>;
  bad: Map<string, Wrong>;
  badLog: Map<string, Wrong>;
}
/** What a folder to look into has: only what is known to be the person's own (move-state.ts). Anything else may open something, or sign in to it. */
const isOpen = (path: string) => whatIs(path) === "content";
/** What a file or a folder with nothing in it is on the way. */
type Entry = FilePart | { path: string; empty: true };
/** Not a name that would be a path of its own on this system, nor one no backup has: what would be this home's own already. */
const mayLie = (f: Entry, platform?: NodeJS.Platform) => isSafeRel(f.path, platform) && !OWN.has(f.path) && f.path !== "saved/key" && ("saved" in f && f.saved ? f.path.startsWith("saved/") || SAVED_LATE.test(f.path) : !NOT_CARRIED.has(f.path.split("/")[0]!) || f.path === "devices.db");
/**
 * The one way files leave a place for this computer's disk: a restore, a folder to look into, Try again. What the place doesn't give, or
 * that has no name here, comes back as `no`: that is its own matter, and the others go on. Saved sign-ins and cards are only ever handed over
 * (`saved`), never on the disk open, not for a moment and not after a kill.
 */
async function bringFiles(shelf: Shelf, all: Entry[], to: (f: Entry) => string, o: { saved(f: FilePart, bytes: Buffer): void; have(bytes: number): void | Promise<void>; bad: Map<string, Wrong> }): Promise<Entry[]> {
  const no: Entry[] = [];
  const bring = async (some: Entry[]) => {
    const again: Entry[] = [];
    for (const f of some) {
      const path = to(f);
      try {
        if ("empty" in f) disk(() => mkdirSync(path, { recursive: true, mode: 0o700 }));
        else if (f.saved) {
          const parts: Buffer[] = [];
          for (const p of f.pieces) parts.push(await readPiece(shelf.store, shelf.key, p)), await o.have(parts.at(-1)!.length);
          const bytes = Buffer.concat(parts);
          if (bytes.length !== f.size) throw new DamagedError(f.path);
          o.saved(f, bytes);
        } else disk(() => mkdirSync(dirname(path), { recursive: true, mode: 0o700 })), await writePieces(shelf, f, path, o.have).catch((e) => Promise.reject(e instanceof DamagedError || e instanceof StoreError || !(e as { code?: string }).code ? e : asDisk(e)));
      } catch (e) {
        if (e instanceof DamagedError) rmSync(path, { force: true }), again.push(f), "pieces" in f && f.pieces.includes(e.message) && o.bad.set(e.message, e.how);
        else if (!(e instanceof DiskError && e.name_)) throw e;
        else no.push(f);
      }
    }
    return again;
  };
  const failed = await bring(all);
  // Once more when all the rest is here: a place that was asleep, or asked too much, gives it now.
  o.bad.clear();
  return [...no, ...(await bring(failed))];
}
/** Everything of one backup into a folder that is just being made: its files into `files`, and the Log made whole as `log`. */
async function fetchAll(o: EngineOpts & Pick<BringInput, "said" | "freeBytes" | "platform">, { shelf, b, had }: { shelf: Shelf; b: Backup; had: Forget[] }, to: { staging: string; files: string; log: string; taken(): boolean; mark: string; /** Everything, or what `isOpen` lets out. */ all: boolean }): Promise<Fetched | { why: "no_space"; need: number; free: number }> {
  const log = b.log.parts.reduce((n, p) => n + p.size, 0);
  // The events, and as much again twice for search and its indexes (research/335 §4), or what it was there.
  const need = b.bytes - log + Math.max(3 * log, b.log.file ?? 0) + RECEIVE_HEADROOM;
  const free = o.freeBytes ?? freeBytes(dirname(to.staging));
  if (free !== undefined && free < need) return { why: "no_space", need, free };
  disk(() => mkdirSync(to.files, { recursive: true, mode: 0o700 }));
  let got = 0;
  const have = (n: number) => {
    if (to.taken()) throw new Error("not any more");
    o.said?.((got += n), b.bytes, false);
  };
  const lacks = lacksOf(b);
  const out: Fetched = { left: lacks.without.flatMap((path) => ((x) => (x?.length ? x : [{ path }]))(b.left?.files.filter((f) => f.path === path))), older: lacks.older, missing: [], saved: new Map(), bad: new Map(), badLog: new Map() };
  // The devices of a home that runs are its own by then: nothing could put these in later.
  const isn = (f: Entry) => void (out.left.push("empty" in f ? { path: `${f.path}/` } : f.path === "devices.db" ? { path: f.path } : { path: f.path, part: f, at: b.at, in: to.mark }), (out.older = out.older.filter((x) => x.path !== f.path)));
  const files = b.files.filter((f) => to.all || isOpen(f.path));
  const entries: Entry[] = [...files, ...(b.empty ?? []).filter((p) => to.all || isOpen(`${p}/x`)).map((path) => ({ path, empty: true as const }))];
  entries.filter((f) => !mayLie(f, o.platform)).forEach(isn);
  (await bringFiles(shelf, entries.filter((f) => mayLie(f, o.platform)), (f) => join(to.files, f.path), { saved: (f, bytes) => void out.saved.set(f.path, bytes), have, bad: out.bad })).forEach(isn);

  const tables = join(to.staging, "tables.db");
  let from: Backup | undefined;
  for (const x of tablesFor(shelf.lists, b)) {
    try {
      await writePieces(shelf, x.tables, tables, x === b ? have : undefined);
      from = x;
      break;
    } catch (e) {
      if (!(e instanceof DamagedError)) throw e;
      rmSync(tables, { force: true });
    }
  }
  // What its home had come back without already is missing, and said once.
  if (from && from !== b && !out.left.some((x) => x.path === TABLES)) out.older = [...out.older.filter((x) => x.path !== TABLES), { path: TABLES, at: from.at }];
  // None at all: nothing later could put them into a Log that is lived in.
  if (!from && b.tables.pieces.length) (out.older = out.older.filter((x) => x.path !== TABLES)), out.left.some((x) => x.path === TABLES) || out.left.push({ path: TABLES });
  const make = () => makeLog(to.log, from && { path: tables, upto: sharedTo(from, b) }, b, shelf, had, () => logRows(shelf.store, shelf.key, b, shelf.lists, out.badLog), have, () => o.said?.(b.bytes, b.bytes, true));
  for (let n = 1; ; n++) {
    const sure = !shelf.unsure;
    // Nothing of it, and some of that only can't be read just now: it isn't known to be damaged.
    out.missing = await make().catch((e) => Promise.reject(e instanceof DamagedError && [...out.badLog.values()].includes("shut") ? new DamagedError(e.message, "shut") : e));
    const shut = [...out.badLog].find(([, how]) => how === "shut")?.[0];
    // Made again when a stretch is to be had by now, or a forget turned up meanwhile that can't be read: what is in it can't be trusted then.
    if (n === 3 || !((shut && !(await readPiece(shelf.store, shelf.key, shut).then(() => false, (e) => (e instanceof DamagedError ? true : Promise.reject(e))))) || (sure && shelf.unsure))) break;
    for (const f of ["", "-wal", "-shm"]) rmSync(to.log + f, { force: true });
    out.badLog.clear();
  }
  rmSync(tables, { force: true });
  // Every one of them, as long as it was.
  const no = new Set(out.left.map((x) => x.path));
  for (const f of files) if (!f.saved && !no.has(f.path) && lstatSync(join(to.files, f.path), { throwIfNoEntry: false })?.size !== f.size) throw new DamagedError(f.path);
  return out;
}

const why = (e: unknown): BackupWhy => (e instanceof DiskError ? (e.full ? "no_space" : "failed") : e instanceof GoneThere ? "failed" : e instanceof StoreError || whyOf(e) === "newer" ? whyOf(e) : e instanceof DamagedError && e.how === "shut" ? "unreachable" : "damaged");

export async function bringBack(o: BringInput): Promise<Brought> {
  const target = resolve(o.dataDir);
  const taken = () => moveStand(target) === "held" || (moveStand(target) === "home" && !isNewHome(target)) || incomingStand(target) === "arrived" || o.still?.() === false;
  if (taken()) return { ok: false, why: "not_empty" };
  const staging = comingOf(target);
  let unlock: (() => void) | undefined;
  try {
    unlock = comingLock(target);
  } catch (e) {
    return { ok: false, why: whyOf(e) };
  }
  if (!unlock) return { ok: false, why: "busy" };
  let done = false;
  let cleared: () => Promise<boolean> = async () => false;
  try {
    const at = await pick(o, { passphrase: o.passphrase });
    if ("why" in at) return { ok: false, why: at.why! };
    const { store, lock, others, master, id, shelf, b } = at;
    cleared = async () => !(await store.get(id));
    const mark = (await marksIn(store))[0] ?? newMark();
    sweepComing(target);
    const got = await fetchAll(o, at, { staging, files: staging, log: join(staging, "ducter.db"), taken, mark, all: true });
    if ("why" in got) return { ok: false, ...got };
    const { bad, badLog, saved } = got;

    // It goes on from the backup it was made of, in the same place, as a writer of its own.
    writeMaster(staging, master);
    writeBucketKey(staging, o.at.key);
    // Those there now are of the one that is gone, newer than this one or not: they are nobody at work.
    const n = Math.max(...shelf.lists.map((x) => numberOf(x.name)), numberOf(id));
    const now = (o.now ?? Date.now)();
    // What its home had lost already isn't in its own pieces: only the record it had says where that is.
    const [its, before] = [b.log.parts.map((p) => ({ ...p, in: mark })), (b.left ? (collapsed(b.left).missing ?? []) : [])];
    const has = (p: Stretch, at: Stretch) => ((x) => x.from <= x.to && within(b.log.holes, x.from, x.to).reduce((n, h) => n + h.to - h.from + 1, 0) < x.to - x.from + 1)({ from: Math.max(p.from, at.from), to: Math.min(p.to, at.to) });
    const missing = got.missing.map((m) => ({ ...m, parts: [...its.filter((p) => has(p, m.at)), ...before.flatMap((x) => x.parts ?? []).filter((p) => p.from <= m.at.to && p.to >= m.at.from)], words: [...(b.words ?? []), ...before.flatMap((x) => x.words ?? [])].filter(([seq]) => seq >= m.at.from && seq <= m.at.to) }));
    const came = { mark, n: numberOf(id), at: b.at, when: now, seen: shelf.lists.map((x) => x.name).filter((x) => numberOf(x) > numberOf(id)) };
    writeDurable(join(staging, BACKUP_FILE), { v: 1, on: { place: o.at.place, where: o.at.where, mark }, writer: newWriter(), began: { [mark]: { n, at: now } }, ways: { lock: lock!, ...(others.length ? { others } : {}) }, written: true, ...(b.about.former ? { former: b.about.former.filter((x) => x.mark !== mark) } : {}), came } satisfies BackupConfig);
    writeDurable(join(staging, BACKUP_STATUS), { mark, last: { at: b.at, sent: 0, name: id } } satisfies BackupStatus);
    const wrong = (is: boolean) => Object.fromEntries([...badLog, ...bad].filter(([, how]) => (how === "shut") === is).map(([x]) => [x, firstSeen(now)]));
    if (badLog.size || bad.size) rememberPlace(staging, mark, { ...newSeen(), shut: wrong(true), bad: wrong(false) });

    const facts = logFacts(join(staging, "ducter.db"));
    const { computer, os, partner, redo } = b.about;
    // Everything the backup was less than whole, and what of it couldn't be had now: this home is no more whole than that.
    const record: LeftOut = { v: 1, since: new Date(now).toISOString(), files: got.left, met: metIn(staging, [...new Set(got.left.map((x) => x.path))].slice(0, 5)), missing, ...(got.older.length ? { older: got.older.map(({ since: _, ...x }) => x) } : {}), ...(lacksOf(b).damaged ? { damaged: true } : {}), places: { ...b.left?.places, [mark]: { name: o.at.place.name, at: o.at.place.at, key: idOf(master) } } };
    const isn = (path: string): LeftFile => ({ path, part: b.files.find((f) => f.path === path)!, at: b.at, in: mark });
    const fin = finishReceived({ target, staging, about: { createdAt: b.at, from: { computer, os, partner }, left: b.about.left, log: facts, redo }, saved: [...saved.keys()], open: saved, left: record, isn, backup: true, taken, ...(o.move ? { move: o.move } : {}), ...(o.machine ? { machine: o.machine } : {}) });
    if (!fin.ok) return { ok: false, why: fin.error === "not_empty" ? "not_empty" : "failed" };
    done = true;
    return { ok: true, events: b.log.events, files: b.files.length, at: b.at, ...leftView(incomingOf(target), undefined, now) };
  } catch (e) {
    if (taken()) return { ok: false, why: "not_empty" };
    if (why(e) !== "damaged") return { ok: false, why: why(e) };
    try {
      return { ok: false, why: (await cleared()) ? "failed" : "damaged" };
    } catch (x) {
      return { ok: false, why: whyOf(x) };
    }
  } finally {
    if (!done) rmSync(staging, { recursive: true, force: true });
    unlock();
  }
}

// ---------- to look into ----------

/** This home's own backups, the newest first: its key opens them. */
export async function daysHere(dataDir: string, o: EngineOpts = {}): Promise<{ ok: true; backups: BackupDay[] } | { ok: false; why: BackupWhy }> {
  try {
    const { at, master } = ownPlace(dataDir);
    const shelf = await new Shelf(openWhere(at.where, at.key, o), keyFrom(master)).open();
    return { ok: true, backups: (await whole(shelf, await inLog(dataDir, forgetsIn))).filter((x) => !x.broken && x.b.about.schema <= SCHEMA_VERSION).map(dayIn) };
  } catch (e) {
    return { ok: false, why: whyOf(e) };
  }
}
export type Opened = { ok: true; /** The folder. */ at: string; of: string; without?: Some; /** There, and only as they were at another time, or in parts of several. */ older?: Some; /** What it says nobody but Ducter should have lying about: it stays in the backup. */ shut?: Some; missing?: number } | { ok: false; why: BackupWhy; need?: number; free?: number };
/**
 * One backup as a folder to look into, beside whatever runs here: its files, and the conversation as text. It is no home and never
 * becomes one (nothing in it is where a Ducter looks for its own), and nothing is written to the place. What isn't known to be
 * the person's own stays shut in the backup, and is named: sign-ins, keys, and Ducter's own lists, which can have some in them.
 */
export async function openBackup(dataDir: string, o: EngineOpts & Pick<BringInput, "said" | "freeBytes" | "platform"> & { id: string; lang?: LangTag; /** From another computer: where, and the passphrase. */ from?: { at: FoundAt; passphrase: string }; /** Which folder it goes in. */ in?: string }): Promise<Opened> {
  let staging: string | undefined;
  try {
    const own = o.from ? undefined : ownPlace(dataDir);
    const had = own ? await inLog(dataDir, forgetsIn) : [];
    const at = await pick({ ...o, had, at: o.from?.at ?? own!.at }, own ? { own: own.master } : { passphrase: o.from!.passphrase });
    if ("why" in at) return { ok: false, why: at.why! };
    const { b } = at;
    const under = o.in ?? openedIn(o);
    sweepOpening(o);
    const name = `Ducter backup ${new Date(b.at).toLocaleString("sv-SE").slice(0, 16).replace(":", ".")}`; // by the clock here, as it is shown
    staging = join(under, `.${name}.${process.pid}.${randomBytes(4).toString("hex")}`);
    const got = await fetchAll(o, at, { staging, files: join(staging, "Files"), log: join(staging, "ducter.db"), taken: () => false, mark: "", all: false });
    if ("why" in got) return { ok: false, ...got };
    const made = staging;
    const others = await othersIn(at);
    const without = got.left.map((x) => x.path).filter((x) => isOpen(x.endsWith("/") ? `${x}x` : x));
    const lacks = ((s) => withKnown(made, s, metIn(made, s.some)))(someOf(without)); // while its Log is here
    disk(() => writeConversation(made, { name: b.about.partner, others }, o.lang ?? "en"));
    // Beside one that is there already, never into it.
    for (let n = 1; ; n++) {
      const to = join(under, n === 1 ? name : `${name} (${n})`);
      if (existsSync(to)) continue;
      disk(() => renameSync(made, to));
      staging = undefined;
      const shut = b.files.map((f) => f.path).filter((x) => !isOpen(x));
      const missing = got.missing.reduce((n, m) => n + m.entries, 0);
      const older = got.older.map((x) => x.path).filter(isOpen);
      return { ok: true, at: to, of: b.at, ...(without.length ? { without: lacks } : {}), ...(older.length ? { older: someOf(older) } : {}), ...(shut.length ? { shut: someOf(shut) } : {}), ...(missing ? { missing } : {}) };
    }
  } catch (e) {
    return { ok: false, why: e instanceof PlaceError ? e.why : why(e) };
  } finally {
    if (staging) rmSync(staging, { recursive: true, force: true });
  }
}
const openedIn = (o: EngineOpts) => o.places?.home ?? homedir();
/** What one that was stopped half way had fetched: it may be as large as the whole. */
export function sweepOpening(o: EngineOpts = {}): void {
  const under = openedIn(o);
  try {
    for (const f of readdirSync(under)) {
      const pid = /^\.Ducter backup [\d. -]+\.(\d+)\.[0-9a-f]{8}$/.exec(f)?.[1];
      if (pid && !pidAlive(Number(pid))) rmSync(join(under, f), { recursive: true, force: true });
    }
  } catch {} // the next one does it
}
/** The other partners by their ids, and whether somebody else talks to one, as this backup's own list has them. */
async function othersIn({ shelf, b }: { shelf: Shelf; b: Backup }): Promise<Map<string, { name?: string; talks?: string }>> {
  const f = b.files.find((x) => x.path === PARTNERS_FILE);
  try {
    const all: Uint8Array[] = [];
    for (const p of f?.pieces ?? []) all.push(await readPiece(shelf.store, shelf.key, p));
    const { others } = JSON.parse(Buffer.concat(all).toString("utf8")) as { others?: { id: string; name?: string; talks?: string }[] };
    return new Map((others ?? []).map((x) => [x.id, x]));
  } catch {
    return new Map(); // said without their names, never under another's
  }
}
/** The few words the text has of its own. */
const TALK = {
  zh: { file: "对话.txt", go: "好", hold: "先不用", picture: "图片", other: "文件", partner: "另一个伙伴", them: "对方", you: "你", to: (who: string, partner: string) => `${who}对 ${partner} 说` },
  en: { file: "Conversation.txt", go: "Go", hold: "Not now", picture: "Picture", other: "File", partner: "Another partner", them: "Them", you: "You", to: (who: string, partner: string) => `${who} to ${partner}` },
};
/** What the person answered to a question: typed, or by the button they pressed. */
const answerOf = (r: Bodies["decision_resolved"], w: typeof TALK.en) => (r.by === "user" ? { who: "you", text: r.text?.trim() || (r.option === "go" ? w.go : r.option === "hold" ? w.hold : "") } : undefined);
/** What was said, for whoever has no Ducter to read the Log with: whatever a conversation shows (conv-find.ts), each under who said it. */
function writeConversation(dir: string, first: { name: string; others: Awaited<ReturnType<typeof othersIn>> }, lang: LangTag): void {
  const w = words(TALK, lang);
  const db = new Database(join(dir, "ducter.db"));
  const fd = openSync(join(dir, w.file), "wx", 0o600);
  try {
    // One file by itself, for whatever opens it: the entries, and none of the Log's own small tables.
    db.query("ATTACH ? AS o").run(join(dir, "Log.sqlite"));
    db.exec("CREATE TABLE o.events AS SELECT * FROM events ORDER BY seq");
    db.exec("DETACH o");
    const revised = new Set((db.query("SELECT supersedes AS n FROM events WHERE kind = 'living_msg' AND supersedes IS NOT NULL").all() as { n: number }[]).map((x) => x.n));
    for (const r of db.query("SELECT seq, ts, stream, kind, body FROM events WHERE stream LIKE 'channel%' ORDER BY seq").iterate() as Iterable<{ seq: number; ts: string; stream: string; kind: string; body: string }>) {
      const id = partnerOfStream(r.stream);
      const body = JSON.parse(r.body);
      const said = !id || revised.has(r.seq) || r.kind === "subject_card" ? undefined : r.kind === "decision_resolved" ? answerOf(body, w) : foundOf({ read: () => [] }, { ...r, body } as never);
      const sent = r.kind === "user_msg" ? ((body.media ?? []) as MediaRef[]).map((m) => `[${m.name ?? (m.type?.startsWith("image/") ? w.picture : w.other)}]`) : [];
      const text = [said?.text, ...sent].filter((x) => x?.trim()).join("\n");
      if (!said || !text) continue;
      const it = id === DEFAULT_PARTNER ? undefined : (first.others.get(id!) ?? {});
      const partner = it ? (it.name ?? w.partner) : first.name;
      const you = it?.talks === "other" ? w.them : w.you;
      const who = said.who === "partner" ? partner : it ? w.to(you, partner) : you;
      writeSync(fd, `${new Date(r.ts).toLocaleString("sv-SE").slice(0, 16)}  ${who}\n${text}\n\n`);
    }
  } finally {
    closeSync(fd);
    db.close();
  }
  for (const f of ["", "-wal", "-shm"]) rmSync(join(dir, `ducter.db${f}`), { force: true });
}

/** The Log's file, from its events and its small tables. What couldn't be read is held by entries that say nothing, so every number after it is what it was. */
async function makeLog(path: string, tables: { path: string; upto: number } | undefined, b: Backup, shelf: Shelf, had: Forget[], rows: () => ReturnType<typeof logRows>, have: (bytes: number) => void, checking: () => void): Promise<LeftHole[]> {
  const missing: LeftHole[] = [];
  const done = new Map<number, string[]>();
  disk(() => openLog({ path, persona: "" }).close()); // its tables and indexes, as this version makes them
  const db = new Database(path);
  try {
    // Nothing counts before the last sync, so nothing on the way is waited for.
    db.exec("PRAGMA synchronous = OFF; PRAGMA cache_size = -131072; PRAGMA secure_delete = ON");
    const add = db.prepare("INSERT INTO events (seq, ts, persona, stream, origin, kind, body, supersedes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const held = db.prepare("INSERT OR IGNORE INTO events (seq, ts, persona, stream, origin, kind, body, supersedes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const holes: Stretch[] = [];
    const hole = (from: number, to: number) => (holes.at(-1)?.to === from - 1 ? (holes.at(-1)!.to = to) : holes.push({ from, to }));
    for await (const { from, to, size, rows: some } of rows()) {
      const got = some && (await withWords(shelf, some));
      if (got) disk(() => db.transaction(() => got.rows.forEach((r) => add.run(...r)))());
      else hole(from, to);
      for (const [seq, x] of got?.done ?? []) done.set(seq, x);
      // What the Log it was made from had lost already is as much missing here, and said.
      for (const r of some ?? []) if (r[5] === MISSING || got!.out.includes(r)) hole(r[0], r[0]);
      have(size);
    }
    const near = (how: string, seq: number) => db.query(`SELECT ts, persona FROM events WHERE kind != '${MISSING}' AND seq ${how} LIMIT 1`).get(seq) as { ts: string; persona: string } | null;
    const line = new Map([...(b.left?.missing ?? []).flatMap((m) => m.words ?? []), ...(b.words ?? [])].map(([seq, , x]) => [seq, x]));
    const lastIsHole = holes.at(-1)?.to === b.log.events;
    if (holes.length && !near("> ? ORDER BY seq", 0)) throw new DamagedError("nothing of the Log");
    for (const { from, to } of holes) {
      const before = near("< ? ORDER BY seq DESC", from);
      const after = near("> ? ORDER BY seq", to);
      missing.push({ entries: to - from + 1, ...(before ? { from: before.ts } : {}), to: after?.ts ?? b.at, at: { from, to } });
      const { ts, persona } = (before ?? after)!;
      disk(() => db.transaction(() => { for (let n = from; n <= to; n++) held.run(n, ts, persona, "backup", "system", MISSING, JSON.stringify({ ...(n === b.log.events ? { last: b.log.last } : {}), ...(line.has(n) ? { line: line.get(n) } : {}) }), null); })());
    }
    if (tables) {
      {
        using small = new Database(tables.path);
        await fillDigests(small, tables.upto, async (entry) => (await apartThere(shelf, entryOf(shelf.key, entry)))?.body);
      }
      disk(() => putTables(db, tables.path));
    }
    checking();
    const last = db.query("SELECT seq, ts, origin, kind FROM events ORDER BY seq DESC LIMIT 1").get() as { seq: number; ts: string; origin: string; kind: string } | null;
    if ((last?.seq ?? 0) !== b.log.events || (last && !lastIsHole && lineOf(last.seq, last.ts, last.origin, last.kind) !== b.log.last)) throw new DamagedError("the end");
    disk(() => indexEvents(db));
    await shelf.hear(had); // somebody may have had something forgotten since this began
    disk(() => bringWords(db, () => done, shelf.forgets, []));
    disk(() => db.exec("PRAGMA synchronous = FULL; PRAGMA wal_checkpoint(TRUNCATE)"));
  } finally {
    db.close();
  }
  for (const f of [`${path}-wal`, `${path}-shm`]) if (existsSync(f) && !statSync(f).size) rmSync(f, { force: true });
  syncFile(path);
  return missing;
}

// ---------- Try again ----------

/**
 * What this home came back without, asked for once more on the person's word: read from the place backups go to, by the same ways a
 * restore reads (`bringFiles`, `rowsIn`, `withWords`), into a folder beside. Nothing of the home changes here: that is `settleAgain`'s, at a start.
 */
export async function tryAgain(dataDir: string, o: EngineOpts & Pick<BringInput, "said" | "freeBytes" | "platform"> = {}): Promise<Tried> {
  let unlock: (() => void) | undefined;
  const dir = againOf(dataDir, true);
  try {
    // A night that was just stopped for this takes a moment to be gone.
    for (const until = performance.now() + 10_000; !(unlock = sendLock(dataDir, BACKUP_LOCK)); await Bun.sleep(100)) if (performance.now() > until) return { ok: false, why: "failed" };
    const [l, { at, master }] = [readLeft(dataDir), ownPlace(dataDir)];
    const { mark } = readConfig(dataDir)!.on!;
    const store = openWhere(at.where, at.key, o);
    const marks = await marksIn(store);
    if (marks.length && !marks.includes(mark)) throw new PlaceError("not_there"); // none at all: somebody took its mark, and the next night puts it back
    const shelf = await new Shelf(store, keyFrom(master), o.now).open();
    const files = (l?.files ?? []).filter((x) => x.part && x.in === mark && mayLie(x.part, o.platform)).sort((a, b) => (a.at! > b.at! ? -1 : 1)); // the latest of a name first
    const parts = [...new Map((l?.missing ?? []).flatMap((m) => m.parts ?? []).filter((p) => p.in === mark).map((p) => [p.piece, p])).values()];
    const need = files.reduce((n, x) => n + x.part!.size, 0) + parts.reduce((n, p) => n + 3 * p.size, 0) + RECEIVE_HEADROOM;
    const free = o.freeBytes ?? freeBytes(dataDir);
    if (free !== undefined && free < need) return { ok: false, why: "no_space" };
    rmSync(dir, { recursive: true, force: true });
    disk(() => mkdirSync(dir, { recursive: true, mode: 0o700 }));
    let got = 0;
    const have = (n: number) => void o.said?.((got += n), need - RECEIVE_HEADROOM, false);
    const holes = await inLog(dataDir, holesIn);
    const lines: LogRow[] = [];
    for (const p of parts) {
      const some = await rowsIn(store, shelf.key, p);
      if (typeof some !== "string") lines.push(...some.filter((r) => r[5] !== MISSING && within(holes, r[0], r[0]).length));
      have(p.size);
    }
    const as = new Map(files.map((x, i) => [x.part as Entry, join(dir, `f${i}`)]));
    const no = await bringFiles(shelf, [...as.keys()], (f) => as.get(f)!, {
      have,
      bad: new Map(),
      saved(f, bytes) {
        const key = keySource({ dataDir, dir: join(dataDir, "saved"), platform: process.platform, env: process.env }).get(true);
        if (!key) throw new DamagedError(f.path);
        disk(() => putDurable(as.get(f)!, Buffer.from(encryptSaved(bytes, key))));
      },
    });
    const came = files.filter((x) => !no.includes(x.part!));
    // Last, by all that is known to be forgotten by now, here and there.
    await shelf.hear(await inLog(dataDir, forgetsIn));
    const { rows, done } = await withWords(shelf, lines);
    // Those that are here already and the record doesn't know of: it is put right by the same way.
    const known = (l?.missing ?? []).reduce((n, m) => n + m.entries, 0) - stillMissing(l, holes).reduce((n, m) => n + m.entries, 0);
    const entries = rows.length + known;
    if (!came.length && !entries) return { ok: true, files: 0, entries: 0 };
    disk(() => readyAgain(dataDir, { v: 1, files: came.map((x) => ({ ...x, f: files.indexOf(x) })), entries, forgets: shelf.forgets }, rows, done));
    // Forgotten while this was written down, by somebody who looked before it lay there; until nothing is new.
    for (let n = shelf.forgets.length, all: Forget[]; (all = [...new Map([...shelf.forgets, ...(await inLog(dataDir, forgetsIn))].map((f) => [f.id, f])).values()]).length > n; n = all.length) disk(() => forgetAgain(dataDir, all, new Date((o.now ?? Date.now)()).toISOString()));
    return { ok: true, files: came.length, entries };
  } catch (e) {
    return { ok: false, why: e instanceof PlaceError ? e.why : why(e) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    unlock?.();
  }
}
