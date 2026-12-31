// D1212 (design/backup.md): this Ducter's backups: where they go, one night's work, and the passphrase. Everything here
// runs in a process of its own (backup-job.ts), never in the one that serves: a disk that hangs, or a gigabyte to read,
// is nobody's wait. Killed at any moment, the next one goes on.
//
// A night reads this home and writes to the place. Into the home it writes its own few files below, and nothing else ever:
// no word, no file, no record of the person's. Only a restore and Try again do (backup-back.ts), at rest.
//
//   backup.json         where, and whose they are. Moves along
//   backup.key          the backups' own key, 0600: a night never asks for the passphrase. Moves along
//   backup-next.json    a new place with a key of its own (0600), until the person has written its passphrase down
//   backup-status.json  the last one, and what is in the way since
//   backup-said.json    what the partner has said of it, or has yet to. Moves along
//   backup-up.json      a drive's only: whether the last one has left this computer (backup-up.ts)
//   backup-work/        lists seen before, what was read back when, the small tables on their way: this computer's own,
//                       and only shortcuts: it can go at any moment
import { constants, Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, constants as fsConstants, copyFileSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmdirSync, rmSync, statSync, type Stats } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import type { BackupPlace, BackupWhy, Flaws, Left, PlacePick, Some } from "@ducter/protocol/src/backup.ts";
import { dropKey, readKeys, writeKey } from "@ducter/protocol/src/keys.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { describe, findPlaces, insides, isOurs, OUR_FOLDER, placeOf, type Found, type PlacesInput } from "./backup-places.ts";
import { BACKUP_KEY, type BackupKey, idOf, isKeyOf, isLockOf, keyFrom, keyName, type Lock, makeLock, newMaster, readKey, readMaster, settleWays, tagOf, type Ways, wordsOf } from "./backup-keys.ts";
import { type About, anotherAt, askAbsent, type Backup, BAD_DAYS, type Began, type BackupSource, check, clear, backAgain, clockOf, DamagedError, type Entry, forget, GoneError, isPast, lineOf, type ListCache, type Listed, type LogRow, lostFor, NewerError, newSeen, numberOf, type Own, ownOf, ours, type PieceStore, readBackup, type Seen, Shelf, type SourceFile, UnreadError, waited, type Work, writeBackup, writerOf } from "./backup-pieces.ts";
import { anewWriter, newWriter } from "./backup-writer.ts";
import { type Bucket, bucketAt, type BucketKey, type BucketOpts, bucketStore, findBucket, folderStore, heard, StoreError, sweepFolder } from "./backup-store.ts";
import { ANYTHING, type Cloud, type Leaves, mayLeave, notYet, readUp, standing } from "./backup-up.ts";
import { isClockRight, isDoubt } from "./backup-clock.ts";
import { canForget, emptyDigests, type Forget, wordsIn } from "./forget.ts";
import { holesIn, LEFT_OUT, leftView, type Now, readLeft } from "./left-out.ts";
import { SCHEMA_VERSION } from "./log.ts";
import { machineId } from "./machine.ts";
import { type Met, metIn, withKnown } from "./media-met.ts";
import { type BundleItem, carried, newPassphrase, snapshotDb, someOf } from "./move-bundle.ts";
import { besideOf, logFile, syncFile, moveStand, putDurable, sendLock, writeDurable } from "./move-state.ts";
import { thisComputer } from "./this-computer.ts";

export const BACKUP_FILE = "backup.json";
export const BACKUP_NEXT = "backup-next.json";
export const BACKUP_STATUS = "backup-status.json";
export const BACKUP_SAID = "backup-said.json";
/** A drive's: how much has gone up (backup-up.ts). */
export const BACKUP_UP = "backup-up.json";
export const BACKUP_WORK = "backup-work";
export const BACKUP_LOCK = "backup.lock";
/** In keys.env. `DUCTER_`: no agent is ever given one (child-env.ts). */
export const BUCKET_ID = "DUCTER_BACKUP_KEY_ID";
export const BUCKET_SECRET = "DUCTER_BACKUP_SECRET";

/** Where our own folder is, in that place. */
export type Where = { root: string } | { bucket: Bucket };
/** A place that is in use. `mark`: what tells it from another one at the same path, two disks of one name taken in turn: it lies in the folder itself. */
export interface Used {
  place: BackupPlace;
  where: Where;
  mark: string;
}
export interface Former {
  place: BackupPlace;
  mark: string;
}
export interface BackupConfig {
  v: 1;
  /** Absent: turned off. */
  on?: Used;
  /** Turned off: where they were. */
  /** `last`: the last one that had left this computer. `made`: the last one made, when that is another or none had. */
  left?: Used & { last?: string; made?: string };
  /** Which running Ducter writes: made anew when one starts from a backup. */
  writer: string;
  /** The Log's file that made the last backup in a folder, and that night's own mark, here and beside this home. */
  ran?: { file: string; born?: string; night?: string };
  /** By the place's mark, when this Ducter began there: those of others up to it aren't somebody at work now. */
  began?: Record<string, Began>;
  /** What the places open with: the passphrase the person has, and a new one (`fresh`) until it is written down. */
  ways: Ways;
  /** The person has written the (new) passphrase down. */
  written: boolean;
  /** Where backups went before, the latest last: nothing here writes, clears or locks anew what is there, so it opens with the passphrase from then and no other. */
  former?: Former[];
  /** Until then: that passphrase was handed to somebody. One that a kill kept from everybody can't have been written down. */
  handed?: true;
  /** The backup this Ducter came back from (`n`, made `at`), in the place `mark`, wherever it goes on now; when that was, and the newer ones there that it knew of. `late`: the newest that turned up only after that, and when. */
  came?: { mark: string; n: number; at: string; when: number; seen: string[]; late?: { at: string; found: string } };
}
export interface BackupStatus {
  last?: { at: string; sent: number; name: string };
  /** `days`: each with a try that failed. `tries`: how many in a row. */
  trouble?: { why: BackupWhy; since: string; days: string[]; tries: number };
  tried?: string;
  /** So many bytes there are of no use to this home's own backups, and stay (`clear`). */
  aside?: number;
  /** Which entry shows each file that `flaws` names (media-met.ts). */
  met?: Met;
  /** Of which place all this is. */
  mark?: string;
  /** What the last one had to leave out or found. `lost` and `gone` are of the place, `kept` since when something forgotten is still there. */
  flaws?: Pick<Flaws, "skipped" | "lost" | "opens" | "note" | "grows"> & { newer?: Flaws["newer"]; since?: string; gone?: { at: string; found: string }[]; /** Backups that can't come back as the place is now. */ out?: string[]; kept?: string; again?: Flaws["again"]; /** What the place knows to be forgotten and this home has again (it was put back as it was before): when each was said, and the forgets themselves, for the person's own word. */ here?: { at: string[]; forgets: Forget[] }; /** No night has read its share back to the end since then. */ unread?: string; /** Most of what was backed up isn't on this computer any more, since that night. */ away?: Some & { at: string } };
}
/** What there is to say, and what was said: each by the moment it began, so once. */
export interface BackupSaid {
  trouble?: string;
  skipped?: string;
  kept?: string;
  away?: string;
  newer?: string;
  /** That the clock can't be right, until a backup is made. */
  clock?: true;
  note?: string;
  /** The passphrase nobody has said is written down, since when, and whether that was said. */
  waits?: { id: string; since: string; said?: true };
  /** To be said yet: somebody made a new passphrase, or chose another place. */
  tell?: { what: "passphrase" } | { what: "place"; place: string; was: string };
}

const read = <T>(dataDir: string, name: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(join(dataDir, name), "utf8")) as T;
  } catch {
    return undefined;
  }
};
export const readConfig = (dataDir: string) => ((c) => (c?.ways && c.writer ? c : undefined))(read<BackupConfig>(dataDir, BACKUP_FILE));
/** There, and it says nothing: empty, damaged, or not to be read. Never "off". */
export const isShut = (dataDir: string): boolean => !readConfig(dataDir) && lstatSync(join(dataDir, BACKUP_FILE), { throwIfNoEntry: false }) !== undefined;
export const readStatus = (dataDir: string): BackupStatus => read<BackupStatus>(dataDir, BACKUP_STATUS) ?? {};
export const writeConfig = (dataDir: string, c: BackupConfig) => writeDurable(join(dataDir, BACKUP_FILE), c);
export const readSaid = (dataDir: string): BackupSaid => read<BackupSaid>(dataDir, BACKUP_SAID) ?? {};
export const writeSaid = (dataDir: string, s: BackupSaid) => writeDurable(join(dataDir, BACKUP_SAID), s);
export const writeStatus = (dataDir: string, s: BackupStatus) => writeDurable(join(dataDir, BACKUP_STATUS), s);
export { BACKUP_KEY, readKey, readMaster };
/** Where this home's backups are, and what opens them. */
export function ownPlace(dataDir: string): { at: { where: Where; place: BackupPlace; key?: BucketKey }; master: Buffer } {
  const c = readConfig(dataDir);
  if (!c?.on) throw new PlaceError("nothing");
  const key = bucketKey(dataDir);
  return { at: { where: c.on.where, place: c.on.place, ...(key ? { key } : {}) }, master: keyOf(dataDir, c) };
}
/** The key, proven by the lock whose passphrase the person has: one of another key would lock everything for nobody. Throws which it is. */
function keyOf(dataDir: string, c: Pick<BackupConfig, "ways">): Buffer {
  const k = readKey(dataDir);
  if (k === "shut") throw new PlaceError("key_shut");
  if (k === "gone" || !isLockOf(k, c.ways.lock)) throw new PlaceError("key_gone");
  return k;
}
export function writeMaster(dataDir: string, master: Buffer): void {
  // On the disk before anything there is locked with it: a power cut must not leave backups nobody can go on with.
  putDurable(join(dataDir, BACKUP_KEY), Buffer.from(`${master.toString("base64")}\n`));
}
export function writeBucketKey(dataDir: string, key: BucketKey | undefined): void {
  if (key) writeKey(dataDir, BUCKET_ID, key.id), writeKey(dataDir, BUCKET_SECRET, key.secret);
  else dropKey(dataDir, BUCKET_ID), dropKey(dataDir, BUCKET_SECRET);
}

/** A new place with a key of its own: proven, and not in use until the person says that its passphrase is written down. */
export interface NextPlace {
  place: BackupPlace;
  where: Where;
  mark: string;
  began: Began;
  master: string;
  lock: Lock;
  /** Made for it before that one, and never written down. */
  retired?: string[];
  key?: BucketKey;
  handed?: true;
  /** Written down: it is the one from here on, whatever cuts the change off. */
  ready?: true;
  /** Thought better of, or cut off while it was made: whoever has the time next takes its folder away (sweepNext). */
  dropped?: true;
  /** Settings that are known already (a bucket with the key this Ducter has, the first place of all): they and the keys change together, or not at all. */
  as?: { config: BackupConfig; status: BackupStatus; stays: boolean };
}
export function readNext(dataDir: string): NextPlace | undefined {
  const n = read<NextPlace>(dataDir, BACKUP_NEXT);
  if (n?.ready) takeNext(dataDir);
  return n?.ready || n?.dropped ? undefined : n;
}
const noNext = (dataDir: string) => rmSync(join(dataDir, BACKUP_NEXT), { force: true });
export function dropNext(dataDir: string): void {
  const n = readNext(dataDir);
  if (n) writeDurable(join(dataDir, BACKUP_NEXT), { ...n, dropped: true } satisfies NextPlace);
}
/** The folder of a new place nobody took holds two key files and a note, under a key nobody has: it doesn't stay behind. */
async function sweepNext(dataDir: string, o: EngineOpts): Promise<void> {
  const n = read<NextPlace>(dataDir, BACKUP_NEXT);
  if (!n || n.ready) return;
  try {
    const store = openWhere(n.where, n.key, o);
    const id = idOf(Buffer.from(n.master, "base64"));
    if (!(await store.list("m/")).some((x) => ours(x.name))) {
      // Under a key made for it that nothing else has, and a mark of its own. The note goes with the last of them: beside anything else it may be another's.
      for (const { name } of await store.list("")) if (isKeyOf(id, name) || name === `place-${n.mark}`) await store.del(name);
      if ((await store.list("")).every((x) => x.name === NOTE_FILE)) await store.del(NOTE_FILE);
      if ("root" in n.where) rmdirSync(n.where.root);
    }
    noNext(dataDir);
  } catch (e) {
    if (["ENOENT", "ENOTEMPTY"].includes((e as { code?: string }).code ?? "")) noNext(dataDir);
  }
}
/** Each step can be done twice, and the file that says to goes last. False: a night has the key file in hand; whoever comes next does it. */
function takeNext(dataDir: string): boolean {
  const unlock = sendLock(dataDir, "backup-key.lock");
  if (!unlock) return false;
  try {
    const n = read<NextPlace>(dataDir, BACKUP_NEXT);
    if (!n?.ready) return true;
    const was = readConfig(dataDir);
    if (was?.on && was.on.mark !== n.mark) writeSaid(dataDir, { ...readSaid(dataDir), tell: !n.as && was.on.place.name === n.place.name ? { what: "passphrase" } : { what: "place", place: n.place.name, was: was.on.place.name } });
    writeMaster(dataDir, Buffer.from(n.master, "base64"));
    writeBucketKey(dataDir, n.key);
    if (!n.as?.stays) forgetPlaces(dataDir);
    const writer = was?.writer ?? newWriter();
    const config: BackupConfig = n.as?.config ?? { v: 1, on: { place: n.place, where: n.where, mark: n.mark }, writer, began: { ...was?.began, [n.mark]: { ...n.began, by: writer } }, ways: { lock: n.lock, ...(n.retired ? { retired: n.retired } : {}) }, written: true, ...formerOf(was, n.mark, readStatus(dataDir)) };
    writeConfig(dataDir, config); // before the status: that says whether there is something to leave behind
    writeStatus(dataDir, n.as?.status ?? {});
    noNext(dataDir);
    return true;
  } finally {
    unlock();
  }
}

/** What a change of place to `mark` leaves behind: where there is a backup. */
function formerOf(was: BackupConfig | undefined, mark: string, s: BackupStatus): Pick<BackupConfig, "former"> {
  const left = was?.on ? (s.last ? [was.on] : []) : was?.left?.last || was?.left?.made ? [was.left] : [];
  const all = [...(was?.former ?? []), ...left.map(({ place, mark }) => ({ place, mark }))].filter((x) => x.mark !== mark);
  const former = [...new Map(all.map((x) => [x.mark, x])).values()];
  return former.length ? { former } : {};
}
/** Without those that somebody emptied: the folder is there, on a disk or a share, and nothing of a backup is in it. One that isn't there says nothing, nor does one that an app may still be bringing: any folder can be such an app's. */
async function stillThere(all: Former[]): Promise<Former[]> {
  const isEmpty = (at: string) => readdir(at).then((names) => !names.some((n) => /^(m|p|f|place-.*|key.*)$/.test(n)), () => false);
  const gone = await Promise.all(all.map(({ place: { kind, at } }) => (kind === "disk" || kind === "share") && Promise.race([isEmpty(at), Bun.sleep(3000).then(() => false)])));
  return all.filter((_, i) => !gone[i]);
}

/** Later, whoever looks first does it. */
async function nowNext(dataDir: string): Promise<void> {
  for (const until = performance.now() + 30_000; !takeNext(dataDir) && performance.now() < until; ) await Bun.sleep(50);
}

/** Whether a cloud drive's folder can be chosen for backups. False: drives aren't offered, and a folder in one is refused in one sentence. */
export const DRIVES = true;
export interface EngineOpts {
  /** For a test: instead of DRIVES. */
  drives?: boolean;
  store?: BucketOpts;
  /** How long to wait for a file that is only in the cloud (a test's own). */
  folder?: { waitMs?: number };
  places?: Omit<PlacesInput, "dataDir">;
  now?: () => number;
  /** When this Ducter was made (backup-clock.ts). */
  built?: number;
  /** How much of the time it works; the rest it sleeps. */
  share?: number;
  pieceBytes?: number;
  /** What to sign in to again after bringing it back, as a move lists it. */
  redo?: () => Promise<BundleItem[]>;
  /** Said before each thing asked of the place, each try and each list too: it gets on. */
  alive?: () => void;
  /** Whose half-written files these are: the night's that has the lock, so only it can say that one was left behind. */
  who?: string;
  /** What the system says of a drive's files (a test's own). */
  cloud?: Cloud;
  /** Test seams: before each thing asked of the place (not a list), and the place itself. */
  step?: (what: string) => Promise<void> | void;
  over?: (store: PieceStore, where: Where) => PieceStore;
}

/** What went wrong, in the word the screens have. */
export function whyOf(e: unknown): BackupWhy {
  if (e instanceof PlaceError) return e.why;
  if (e instanceof NewerError) return "newer";
  if (e instanceof StoreError) return e.why === "locked" ? "no_access" : e.why;
  return noRoom(e) ? "no_space" : "failed";
}
export class PlaceError extends Error {
  constructor(
    readonly why: BackupWhy,
    readonly last?: string,
  ) {
    super(why);
  }
}

/** So often one thing is asked of a place in one job, at most, by one that gets on. */
const SAME = 10;
export function openWhere(w: Where, key: BucketKey | undefined, o: EngineOpts = {}): PieceStore {
  // The same thing asked again and again is no sign of life, whatever answers.
  const asked = new Map<string, number>();
  let news = true;
  const alive = () => void (news && o.alive?.());
  const opts = { ...o.store, alive };
  const bare = "root" in w ? folderStore(w.root, { ...o.folder, ...(o.who ? { who: o.who } : {}) }) : key ? bucketStore(w.bucket, key, opts) : undefined;
  if (!bare) throw new StoreError("key_refused", "no key here");
  const store = o.over?.(bare, w) ?? bare;
  const ask = (what: string) => {
    asked.set(what, (asked.get(what) ?? 0) + 1);
    news = asked.get(what)! <= SAME;
    alive();
  };
  const before = async (what: string) => (ask(what), await o.step?.(what));
  return heard({
    get: async (n) => (await before(`get ${n}`), store.get(n)),
    put: async (n, b) => (await before(`put ${n}`), store.put(n, b)),
    del: async (n) => (await before(`del ${n}`), store.del(n)),
    list: async (p) => (ask(`list ${p}`), store.list(p)),
    ...(store.time ? { time: () => store.time!() } : {}),
  }, "root" in w ? { again: o.store ?? {} } : {});
}
/** For whoever finds the folder while they tidy up. */
export const NOTE_FILE = "README.txt";
const NOTE = `These are Ducter's backups. Please keep this whole folder.

Everything in it is locked, so the names say nothing and no other program can open it.
To bring Ducter back from it: start Ducter on a new computer, choose "The old computer is gone, I have a backup",
choose this place, and type the passphrase you wrote down.
In cloud storage of your own you also need its address, the bucket's name and an access key.
If you no longer need these backups, turn them off in Ducter first, then delete the folder.
https://ducter.ai/docs/backup

这里是 Ducter 的备份，请整个留着。

里面的东西都锁着，所以名字看不出是什么，别的程序也打不开。
要用它找回 Ducter：在新电脑上启动 Ducter，选“原来的电脑不在了，我有备份”，选这个地方，输入你抄下的口令。
放在自己的云存储里的话，还要有它的地址、存储桶的名字和钥匙。
不再需要的话，先在 Ducter 里停止备份，再删掉这个文件夹。
https://ducter.ai/docs/backup
`;
/** Nothing depends on it, so nothing stops for it. */
const leaveNote = async (store: PieceStore) => {
  try {
    if (!(await store.list(NOTE_FILE)).length) await store.put(NOTE_FILE, Buffer.from(NOTE));
  } catch {}
};
const MARK = /^place-([0-9a-f]{12})$/;
export const newMark = () => randomBytes(6).toString("hex");
/** What a place calls itself; two when a drive brought two of them together. */
export const marksIn = async (store: PieceStore): Promise<string[]> => (await store.list("place-")).flatMap((x) => MARK.exec(x.name)?.[1] ?? []).sort();
const putMark = (store: PieceStore, mark: string) => store.put(`place-${mark}`, Buffer.from("Ducter Backup\n"));

const bucketKey = (dataDir: string): BucketKey | undefined => {
  const k = readKeys(dataDir);
  return k[BUCKET_ID] && k[BUCKET_SECRET] ? { id: k[BUCKET_ID], secret: k[BUCKET_SECRET] } : undefined;
};

/** The lists, kept here once they opened. Its name holds the time and size the place says of it; another time or size and it is asked again. */
function listCache(dir: string): ListCache {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const of = (name: string) => readdirSync(dir).filter((f) => f.startsWith(`${basename(name)}.`) && !f.endsWith(".tmp"));
  const at = (e: Entry) => join(dir, `${basename(e.name)}.${e.size}.${Math.round(e.at)}`);
  const get = (path: string) => (existsSync(path) ? new Uint8Array(readFileSync(path)) : undefined);
  return {
    get: (e) => (e.size === undefined ? undefined : get(at(e))),
    keep(e, bytes) {
      if (e.size === undefined || existsSync(at(e))) return;
      for (const f of of(e.name)) rmSync(join(dir, f), { force: true });
      putDurable(at(e), bytes);
    },
    names: () => [...new Set(readdirSync(dir).map((f) => `m/${f.split(".")[0]}`))],
    last: (name) => ((f) => (f ? get(join(dir, f)) : undefined))(of(name)[0]),
    drop: (name) => of(name).forEach((f) => rmSync(join(dir, f), { force: true })),
  };
}
export { newWriter };
/** What this home wrote there: a line for each, as it happens. One that was cut short in the middle is no name. */
function wroteIn(path: string): Own {
  const all = new Set<string>();
  let n = 0;
  for (const x of existsSync(path) ? readFileSync(path, "utf8").split("\n") : []) if (ours(x.slice(1))) n++, x[0] === "+" ? all.add(x.slice(1)) : all.delete(x.slice(1));
  if (n > 2 * all.size + 1000) putDurable(path, Buffer.from([...all].map((x) => `+${x}\n`).join("")));
  // One that is lost costs room; one taken back must hold.
  return ownOf(all, (how, names) => (appendFileSync(path, names.map((x) => `\n${how}${x}`).join(""), { mode: 0o600 }), how === "-" && syncFile(path)));
}
/** What this computer remembers of a place, each a shortcut that can go at any time. What it wrote there it goes on knowing (`wroteIn`). */
const forgetPlaces = (dataDir: string) => {
  const work = join(dataDir, BACKUP_WORK);
  if (existsSync(work)) for (const f of readdirSync(work)) if (/^(lists|read)-/.test(f)) rmSync(join(work, f), { recursive: true, force: true });
};

const isAt = (c: BackupConfig | undefined, mark: string) => c?.on?.mark === mark;
/** Whoever writes key files has this: a night must not put back what a new passphrase just replaced. */
async function overKeys<T>(dataDir: string, f: () => Promise<T>): Promise<T> {
  let unlock: (() => void) | undefined;
  for (const until = performance.now() + 30_000; !(unlock = sendLock(dataDir, "backup-key.lock")); await Bun.sleep(50)) if (performance.now() > until) throw new StoreError("unreachable", "the key files are being written");
  try {
    return await f();
  } finally {
    unlock();
  }
}
/** The place opens with what the person has, read back, by what is so now and not when the night began. True: what the person replaced still opens it. `may`: settleWays; not before they have the new one. */
async function settleKeys(dataDir: string, mark: string, store: PieceStore, may?: (name: string, unread: boolean) => boolean): Promise<boolean> {
  return await overKeys(dataDir, async () => {
    const c = readConfig(dataDir);
    if (!c || !isAt(c, mark)) return false; // another place has another key
    // The one they have is written down: the first one, or the one before a new one that waits for that.
    const has = c.written || Boolean(c.ways.fresh);
    const { opens, others } = await settleWays(store, keyOf(dataDir, c), c.ways, has ? may : undefined);
    if (others.map(tagOf).join() !== (c.ways.others ?? []).map(tagOf).join()) writeConfig(dataDir, { ...c, ways: { ...c.ways, others } });
    await leaveNote(store);
    return opens && has;
  });
}
/** A drive's app sends what is new, and takes away what is gone, in its own time and order. So long what was replaced stays there: in nights that made a backup. */
const HOLD = 7;
const slow = (c: BackupConfig) => c.on?.place.kind === "drive";
/** A folder that may show less than there is: a drive's, also where nobody can tell that it is one. */
const mayHide = (c: BackupConfig) => ["drive", "folder"].includes(c.on?.place.kind ?? "");
/**
 * This home isn't the one that made the last backup from here, but a copy of it, an older one perhaps: put back in its place, over it
 * or elsewhere. The backups made since may lie there unseen, so what it remembers of the place says nothing of what they need.
 */
function isCopied(dataDir: string, { ran }: BackupConfig): boolean {
  if (!ran) return false;
  const { file, born } = logFile(dataDir);
  if (ran.file !== file || (ran.born && ran.born !== born)) return true;
  const beside = read<{ night: string; before?: string }>(dirname(besideOf(dataDir, "backups")), basename(besideOf(dataDir, "backups")));
  // None beside: the folder has another name now, or nothing can be written there. The file alone says it then, where it can.
  return Boolean(ran.night && (beside ? ![beside.night, beside.before].includes(ran.night) : !ran.born));
}
/** Before a night writes anything. Killed in between, a copy is still known as one, and a home as itself. */
function noteRan(dataDir: string, was: BackupConfig["ran"], write: (ran: NonNullable<BackupConfig["ran"]>) => void): void {
  const { file, born, sure } = logFile(dataDir);
  const path = besideOf(dataDir, "backups");
  let night: string | undefined = newMark();
  try {
    writeDurable(path, { night, ...(was?.night ? { before: was.night } : {}) });
  } catch {
    night = undefined;
  }
  write({ file, ...(sure ? { born } : {}), ...(night ? { night } : {}) });
  if (night) attemptTo("mark this night beside the home", () => writeDurable(path, { night }));
}
/** Which of the places this Ducter began in that one is: the one it was, or the other disk of the same name. Undefined: none of them, so the one that is meant isn't there. */
async function markOf(c: BackupConfig, store: PieceStore): Promise<string | undefined> {
  const marks = await marksIn(store);
  const mark = marks.length ? (marks.includes(c.on!.mark) ? c.on!.mark : marks.find((m) => c.began?.[m])) : c.on!.mark;
  if (mark && !marks.length) await putMark(store, mark); // somebody emptied the folder, or it isn't to be seen yet
  return mark;
}
export async function settlePlace(dataDir: string, o: EngineOpts = {}): Promise<void> {
  const c = readConfig(dataDir);
  if (!c?.on) return;
  const store = openWhere(c.on.where, bucketKey(dataDir), o);
  if ((await markOf(c, store)) === c.on.mark) await settleKeys(dataDir, c.on.mark, store, slow(c) ? undefined : (_, unread) => !unread); // what can't be read waits for the nights
}
const retire = (w: Ways, ...gone: (Lock | undefined)[]) => [...(w.retired ?? []), ...gone.flatMap((l) => (l ? [tagOf(l)] : []))];
/** "I've written it down": from here on it is the one, and the one before is on its way out (settleKeys). True: there is one to take out. */
export function confirmLock(dataDir: string): boolean {
  const next = readNext(dataDir);
  if (next) {
    writeDurable(join(dataDir, BACKUP_NEXT), { ...next, ready: true } satisfies NextPlace);
    takeNext(dataDir);
    return false; // what is in the old place stays as it is
  }
  const c = readConfig(dataDir);
  if (!c || c.written) return false;
  const { handed: _, ...rest } = c;
  const { fresh, ...ways } = c.ways;
  writeConfig(dataDir, { ...rest, written: true, ways: fresh ? { ...ways, lock: fresh, retired: retire(ways, ways.lock) } : ways });
  // Before the first backup it is only the page that was closed too early.
  if (fresh && readStatus(dataDir).last) writeSaid(dataDir, { ...readSaid(dataDir), tell: { what: "passphrase" } });
  return Boolean(fresh);
}
/** The passphrase that waits is on somebody's screen now. */
export function handOver(dataDir: string): void {
  const next = readNext(dataDir);
  const c = readConfig(dataDir);
  if (next) writeDurable(join(dataDir, BACKUP_NEXT), { ...next, handed: true } satisfies NextPlace);
  else if (c && !c.written) writeConfig(dataDir, { ...c, handed: true });
}
/** Can somebody have written down the one that waits? */
export const wasHanded = (dataDir: string): boolean => Boolean((readNext(dataDir) ?? readConfig(dataDir))?.handed);
/** A new passphrase nobody was shown: the one before is the one, as if nothing had been asked. */
export function dropNewLock(dataDir: string): void {
  if (readNext(dataDir)) return; // nothing goes there yet, whatever its passphrase is
  const c = readConfig(dataDir);
  if (!c?.ways.fresh) return;
  const { handed: _, ...rest } = c;
  const { fresh, ...ways } = c.ways;
  writeConfig(dataDir, { ...rest, ways: { ...ways, retired: retire(ways, fresh) }, written: true });
}

const readFileOf = (dataDir: string, mark: string) => join(dataDir, BACKUP_WORK, `read-${mark}.json`);
export function rememberPlace(dataDir: string, mark: string, seen: Seen): void {
  mkdirSync(join(dataDir, BACKUP_WORK), { recursive: true, mode: 0o700 });
  writeDurable(readFileOf(dataDir, mark), seen);
}

// ---------- what goes ----------

/** The events, and what is made from them again: everything else in the Log's file goes in the small copy, whatever its name. */
const derived = (table: string) => table === "events" || /^events_(fts|bg)|^task_lines/.test(table) || table.startsWith("sqlite_");
const quoted = (n: string) => `"${n.replaceAll('"', '""')}"`;
const uri = (path: string, how: string) => `file:${encodeURI(resolve(path)).replace(/[?#]/g, encodeURIComponent)}?${how}`;

/** The Log's small tables and its last number, of one moment. */
export function copyTables(log: string, dest: string, words: number[] = []): number {
  for (const f of [dest, `${dest}-journal`, `${dest}-wal`]) rmSync(f, { force: true });
  using db = new Database(dest, constants.SQLITE_OPEN_READWRITE | constants.SQLITE_OPEN_CREATE | constants.SQLITE_OPEN_URI);
  db.exec("PRAGMA synchronous = OFF; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON"); // what is emptied is nowhere in it
  db.query("ATTACH ? AS h").run(uri(log, "mode=ro"));
  return db.transaction(() => {
    const head = (db.query("SELECT COALESCE(MAX(seq), 0) AS n FROM h.events").get() as { n: number }).n;
    for (const t of db.query("SELECT name, sql FROM h.sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string; sql: string }[]) {
      if (derived(t.name)) continue;
      db.exec(t.sql);
      db.exec(`INSERT INTO main.${quoted(t.name)} SELECT * FROM h.${quoted(t.name)}`);
    }
    emptyDigests(db, words);
    return head;
  })();
}

/** This computer's own disk is full. */
const noRoom = (e: unknown) => ["ENOSPC", "EDQUOT", "SQLITE_FULL"].includes((e as { code?: string }).code ?? "") || /database or disk is full/i.test((e as Error).message ?? "");
/** Something of this computer's: gone, unreadable, or its disk is full. */
const here = <T>(path: string, f: () => T): T => {
  try {
    return f();
  } catch (e) {
    if (e instanceof GoneError || noRoom(e)) throw e;
    const code = (e as { code?: string }).code ?? "";
    throw code === "ENOENT" ? new GoneError(path) : new UnreadError(`${path}: ${code || (e as Error).message}`);
  }
};
const bytesOf = (fd: number, offset: number, length: number): Uint8Array => {
  const b = Buffer.alloc(Math.min(length, Math.max(0, fstatSync(fd).size - offset)));
  // A read may give less than there is (a share, a drive that is still fetching): only nothing at all is the end.
  let n = 0;
  for (let got: number; n < b.length && (got = readSync(fd, b, n, b.length - n, offset + n)); ) n += got;
  return b.subarray(0, n);
};
const part = (path: string, offset: number, length: number): Uint8Array =>
  here(path, () => {
    const fd = openSync(path, "r");
    try {
      return bytesOf(fd, offset, length);
    } finally {
      closeSync(fd);
    }
  });
/** Size and time are what whoever writes a file can set; the other two are the system's own. */
const stampOf = (st: Stats) => `${st.size}:${st.mtimeMs}:${st.ctimeMs}:${st.ino}`;
/** Read through one open file from its beginning to its end, so another put in its place meanwhile isn't mixed in. */
const fileAt = (path: string, abs: string, work: string): SourceFile => {
  const st = statSync(abs);
  let open: { fd: number; stamp: string; to: number } | undefined;
  const close = () => {
    if (open) closeSync(open.fd);
    open = undefined;
  };
  return {
    path,
    size: st.size,
    stamp: stampOf(st),
    time: Math.round(st.mtimeMs),
    ...(st.mode & 0o100 ? { run: true as const } : {}),
    read: async (o, l) =>
      here(abs, () => {
        if (!open) {
          const fd = openSync(abs, "r");
          open = { fd, stamp: stampOf(fstatSync(fd)), to: 0 };
        }
        const b = bytesOf(open.fd, o, l);
        open.to = Math.max(open.to, o + b.length);
        return b;
      }),
    same() {
      if (!open) return true;
      try {
        // Another one there by now is the next night's; this one is whole: all of its size was read, and nobody wrote to it.
        return fstatSync(open.fd).size === open.to && stampOf(fstatSync(open.fd)).split(":").slice(0, 2).join() === open.stamp.split(":").slice(0, 2).join();
      } catch {
        return false;
      } finally {
        close();
      }
    },
    async still(f) {
      const to = join(work, "still");
      try {
        rmSync(to, { force: true });
        const at = statSync(abs);
        copyFileSync(abs, to, fsConstants.COPYFILE_FICLONE); // on most disks the work of a moment, however large
        if (stampOf(statSync(abs)) !== stampOf(at)) return undefined;
        return await f({ ...fileAt(path, to, work), stamp: stampOf(at), time: Math.round(at.mtimeMs) });
      } catch (e) {
        if (e instanceof UnreadError || e instanceof GoneError || (e as { code?: string }).code) return undefined;
        throw e;
      } finally {
        rmSync(to, { force: true });
      }
    },
  };
};

/** A backup says nothing of itself: where it arrives, these are written anew (backup-back.ts). */
export const OWN = new Set([BACKUP_NEXT, BACKUP_FILE, BACKUP_KEY, BACKUP_STATUS, BACKUP_SAID, BACKUP_UP, LEFT_OUT]);

function lineAt(db: Database, seq: number): string | undefined {
  const r = db.query("SELECT ts, origin, kind FROM events WHERE seq = ?").get(seq) as { ts: string; origin: string; kind: string } | null;
  return r ? lineOf(seq, r.ts, r.origin, r.kind) : undefined;
}

function sourceOf(dataDir: string, work: string, about: About): BackupSource & { close(): void } {
  const path = join(dataDir, "ducter.db");
  const db = new Database(path, constants.SQLITE_OPEN_READWRITE); // to read it with its -wal; it writes nothing
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA query_only = 1");
  const rows = db.query("SELECT seq, ts, persona, stream, origin, kind, body, supersedes FROM events WHERE seq >= ? ORDER BY seq LIMIT ?");
  const [unread, empty]: string[][] = [[], []];
  const all = [...carried(dataDir, { includeBrowser: false, platform: process.platform, env: process.env, unread: (p) => void unread!.push(p.split(sep).join("/")), empty: (p) => void empty!.push(p.split(sep).join("/")) })].filter((f) => !OWN.has(f.path));
  const sizeAt = (p: string) => statSync(p, { throwIfNoEntry: false })?.size ?? 0;
  const snapshot = (name: string, abs: string): SourceFile => {
    const to = join(work, name.replaceAll("/", "_"));
    let made = false;
    const make = () => (rmSync(to, { force: true }), snapshotDb(abs, to), (made = true));
    return { path: name, size: sizeAt(abs), read: async (o, l) => (made || here(name, make), part(to, o, l)) };
  };
  const left = readLeft(dataDir);
  const words = () => wordsIn(db);
  return {
    about,
    ...(left ? { left } : {}),
    size: all.reduce((n, f) => n + sizeAt(f.abs), sizeAt(join(dataDir, "devices.db"))),
    log: {
      // The events are about a third of their file (research/335 §4).
      size: Math.round((sizeAt(path) + sizeAt(`${path}-wal`)) / 3),
      file: sizeAt(path),
      head() {
        const to = join(work, "tables.db");
        const seq = copyTables(path, to, words().over);
        return { seq, tables: { path: "tables.db", size: sizeAt(to), read: async (o, l) => part(to, o, l) } };
      },
      line: (seq) => lineAt(db, seq),
      rows: (from, limit) => (rows.values(from, limit) as LogRow[]).map((r) => (canForget(r[5], r[6]) ? [r[0], r[1], r[2], r[3], r[4], r[5], "", r[7]] : r)),
      words,
      holes: () => holesIn(db),
    },
    *files() {
      if (existsSync(join(dataDir, "devices.db"))) yield snapshot("devices.db", join(dataDir, "devices.db"));
      for (const f of all) {
        const is = lstatSync(f.abs, { throwIfNoEntry: false });
        if (!is) continue; // gone since
        if (f.kind === "db") yield snapshot(f.path, f.abs);
        else if (f.plain) {
          let open: Buffer | undefined;
          yield { ...fileAt(f.path, f.abs, work), saved: true, still: undefined, read: async (o, l) => (open ??= here(f.path, f.plain!)).subarray(o, o + l) };
        } else yield fileAt(f.path, f.abs, work);
      }
    },
    unread: () => unread!,
    empty: () => empty!,
    close: () => db.close(),
  };
}

export function aboutHome(dataDir: string, redo: BundleItem[]): About {
  const text = (f: string) => (existsSync(join(dataDir, f)) ? readFileSync(join(dataDir, f), "utf8").trim() : "");
  const partner = read<{ name?: unknown }>(dataDir, "persona.json")?.name;
  const machine = machineId();
  return {
    computer: text("device-name") || thisComputer(),
    os: process.platform === "darwin" || process.platform === "linux" ? process.platform : "other",
    partner: typeof partner === "string" && partner.trim() ? partner.trim() : "Ducter",
    left: { dir: resolve(dataDir), ...(machine ? { machine } : {}) },
    redo,
    version: DUCTER_VERSION,
    schema: SCHEMA_VERSION,
  };
}

/** This home's Log, for as long as `f` takes. It only reads (with its -wal, so it isn't opened as read only). */
export async function inLog<T>(dataDir: string, f: (db: Database) => T | Promise<T>): Promise<T> {
  using db = new Database(join(dataDir, "ducter.db"), constants.SQLITE_OPEN_READWRITE);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA query_only = 1");
  return await f(db);
}
/** The Log's small tables, from a file of them, into a Log that is just being made. */
export function putTables(db: Database, from: string): void {
  db.query("ATTACH ? AS s").run(from);
  const cols = (of: string, t: string) => (db.query("SELECT name FROM pragma_table_info(?, ?)").all(t, of) as { name: string }[]).map((c) => c.name);
  db.transaction(() => {
    for (const t of db.query("SELECT name, sql FROM s.sqlite_master WHERE type = 'table'").all() as { name: string; sql: string }[]) {
      if (!db.query("SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = ?").get(t.name)) db.exec(t.sql);
      const both = cols("s", t.name).filter((c) => cols("main", t.name).includes(c)).map(quoted).join(", ");
      db.exec(`INSERT OR REPLACE INTO main.${quoted(t.name)} (${both}) SELECT ${both} FROM s.${quoted(t.name)}`);
    }
  })();
  db.exec("DETACH s");
}
/** Asking every agent whether it is signed in starts each of their programs (20 s of a night): once a week is enough. */
async function redoOf(work: string, o: EngineOpts, now: number): Promise<BundleItem[]> {
  if (!o.redo) return [];
  const had = read<{ at: number; redo: BundleItem[] }>(work, "redo.json");
  if (had && Math.abs(now - had.at) < 7 * 86_400_000) return had.redo;
  const redo = await o.redo().catch(() => undefined);
  if (redo) writeDurable(join(work, "redo.json"), { at: now, redo });
  return redo ?? had?.redo ?? [];
}

// ---------- one night ----------

export type RunResult =
  | { ok: true; at: string; sent: number; name: string }
  /** `quiet`: nothing is wrong: another one is at it, this folder isn't a home now, or backups are off. */
  | { ok: false; quiet: true }
  | { ok: false; why: BackupWhy };

class Stopped extends Error {}
/** A night was missed. */
export const OVERDUE = 36 * 3_600_000;
/** So much that is left behind in a place is worth a word. */
const ASIDE = 100_000_000;
/** So many of the files that were there, and more than half of them, not here any more: worth a word. */
const MANY = 10;

/** Of a drive: what can't be seen holds up no backup, and lets nothing go. */
function attemptTo(what: string, f: () => void): void {
  try {
    f();
  } catch (e) {
    console.warn(`[backup] couldn't ${what}: ${(e as Error).message}`);
  }
}

/** Works for `share` of the time, so whatever else runs on this computer has the rest. */
function pace(share: number): () => Promise<void> {
  let from = performance.now();
  return async () => {
    const worked = performance.now() - from;
    if (share < 1) await Bun.sleep(Math.min(2000, worked * (1 / share - 1)));
    from = performance.now();
  };
}

export async function runBackup(dataDir: string, o: EngineOpts & { said?: (done: number, size: number) => void; /** The person asked for it now: that clock is right (never before `built`). */ sure?: boolean } = {}): Promise<RunResult> {
  const now = (o.now ?? Date.now)();
  /** Nobody knows yet that this clock is right: nothing gets a date from it. */
  let doubt = isDoubt(now, readStatus(dataDir).last?.at, o.built);
  const home = () => moveStand(dataDir) === "home" && existsSync(join(dataDir, "ducter.db"));
  let source: ReturnType<typeof sourceOf> | undefined;
  let unlock: (() => void) | undefined;
  let inUse: string | undefined;
  /** What is written down at the end is of that place, not of one that was chosen meanwhile. */
  const still = () => Boolean(inUse && isAt(readConfig(dataDir), inUse));
  try {
    if (!home()) return { ok: false, quiet: true };
    unlock = sendLock(dataDir, BACKUP_LOCK);
    if (!unlock) {
      // Somebody is at it. Not for days: then that one is stuck, and nobody else would say so.
      const c = readConfig(dataDir);
      const since = c?.on && (Date.parse(readStatus(dataDir).last?.at ?? "") || c.began?.[c.on.mark]?.at);
      if (!since || now - since < OVERDUE) return { ok: false, quiet: true };
      if (!doubt) noteTrouble(dataDir, "failed", now);
      return { ok: false, why: "failed" };
    }
    readNext(dataDir); // a change that was cut off is finished first
    if (read<NextPlace>(dataDir, BACKUP_NEXT)?.dropped) await sweepNext(dataDir, o);
    const c = readConfig(dataDir);
    if (isShut(dataDir)) throw new PlaceError("settings_shut");
    if (!c?.on || read<NextPlace>(dataDir, BACKUP_NEXT)?.ready) return { ok: false, quiet: true };
    inUse = c.on.mark;
    const work = join(dataDir, BACKUP_WORK);
    mkdirSync(work, { recursive: true, mode: 0o700 });
    const master = keyOf(dataDir, c);
    const { where } = c.on;
    const open = openWhere(where, bucketKey(dataDir), { ...o, who: c.writer });
    // The one door by which anything goes from there. Of a drive's nothing does until this night's own is made and what has left was looked at.
    let leaves: Leaves = slow(c) ? { may: () => false, words: () => false } : ANYTHING;
    /** Whether the key may delete there, by what the store said tonight. Its own lock is no refusal: that one ends. */
    let clears: boolean | undefined;
    const cleared = (is: Promise<void>) => is.then(() => void (clears ??= true), (e) => ((clears = e instanceof StoreError && e.why === "no_access" ? false : clears), Promise.reject(e)));
    const place: PieceStore = { ...open, del: async (n) => (leaves.may(n) ? cleared(open.del(n)) : Promise.reject(new StoreError("locked", "nothing newer is known to have left this computer"))) };
    // A folder on this computer's own disk, or a drive's, has its time from this very clock.
    const theirs = ["bucket", "share"].includes(c.on.place.kind) && place.time ? () => place.time!() : undefined;
    if (!(await isClockRight(now, readStatus(dataDir).last?.at, { ...(o.built ? { built: o.built } : {}), ...(o.sure ? { sure: true } : {}), ...(theirs ? { other: theirs } : {}) }))) throw new PlaceError("clock_here");
    doubt = false;
    const mark = await markOf(c, place);
    if (!mark) throw new PlaceError("not_there");
    if (mark !== inUse && still()) writeConfig(dataDir, { ...c, on: { ...c.on, mark: (inUse = mark) } });
    const own = wroteIn(join(work, `wrote-${mark}`));
    const copied = mayHide(c) && isCopied(dataDir, c);
    // It begins there as one that came from a backup does (`writeBackup`): nothing that was there before is its own to clear.
    const who = copied ? anewWriter(c, now) : c;
    // In every place: this night makes it a home of its own, and in the others it wouldn't be known as a copy any more.
    if (copied) own.drop(...own.names()), readdirSync(work).filter((f) => f.startsWith("wrote-") && f !== `wrote-${mark}`).forEach((f) => rmSync(join(work, f), { force: true }));
    // What is said of one disk says nothing of the other.
    const status = ((s) => (!s.mark || s.mark === mark ? s : {}))(readStatus(dataDir));
    const shelf = await new Shelf(place, keyFrom(master), o.now, listCache(join(work, `lists-${mark}`)), own).open(status.last ? [status.last.name] : []);
    // The same for every name, or bytes for one nobody gave: it is no place at all just now.
    if (shelf.damaged.some((x) => x.how === "damaged")) await askAbsent(place, `key-${newMark()}`);

    const seen = { ...newSeen(), ...read<Seen>(work, basename(readFileOf(dataDir, mark))) };
    const former = await stillThere(c.former ?? []);
    if (former.length !== (c.former ?? []).length && still()) writeConfig(dataDir, { ...readConfig(dataDir)!, former: former.length ? former : undefined });
    source = sourceOf(dataDir, work, { ...aboutHome(dataDir, await redoOf(work, o, now)), ...(former.length ? { former } : {}) });
    const sleep = pace(o.share ?? 0.25);
    const rest = async () => {
      if (!home()) throw new Stopped();
      await sleep();
    };
    const later = (e: unknown) => e instanceof StoreError && (e.why === "locked" || e.why === "no_access" || e.why === "key_refused" || Boolean(e.one));
    const w: Work = { shelf, source, now, seen, rest, ...(o.pieceBytes ? { pieceBytes: o.pieceBytes } : {}), ...(o.said ? { said: o.said } : {}) };
    /** `counting`: its nights go by. `stays`: nothing newer has left yet, or nobody can see it. */
    let counting = false, stays = false;
    const asked = new Set<string>();
    // A drive's app sends and takes away in its own order: what opened it stays for some nights in which the one that opens it now was seen up.
    // And one that can't be read is looked at again on as many, wherever it is: only then does its name say enough.
    const may = (name: string, unread: boolean) => {
      if (!slow(c) && !unread) return true;
      asked.add(name);
      if (!leaves.may(name)) return (stays = true), false;
      const is = ((seen.going ??= {})[name] = waited(seen.going[name], now)).nights > HOLD;
      if (slow(c)) counting ||= !is;
      return is;
    };
    const save = () => writeDurable(readFileOf(dataDir, mark), seen);
    // One under this name that isn't its past: this folder was put back as it was once, or a copy of it runs as well. Which, nobody
    // can tell yet. Under a name of its own from here on, the next one of the other is told apart (`strange`).
    // Asked as the one it was before it begins anew: its twin may have gone on there under another name.
    const me = { writer: c.writer, now, ...(c.began?.[mark] ? { began: c.began[mark]! } : {}) };
    const other = await anotherAt(shelf.lists.map((x) => x.name), (name) => shelf.lists.find((x) => x.name === name)!.b, me, source.log.line);
    // An older copy of this home, or the computer it left, changes nothing where another goes on: not who can open it either.
    if (other) throw new PlaceError("another", other.at);
    if (mayHide(c) && still()) noteRan(dataDir, copied ? undefined : c.ran, (ran) => writeConfig(dataDir, { ...readConfig(dataDir)!, writer: who.writer, ...(who.began ? { began: who.began } : {}), ran }));
    // Emptied since, damaged, or a new passphrase that was still on its way: what the person wrote down has to open it. No night is good without that.
    const others = await settleKeys(dataDir, mark, place);
    // Said for sure, whatever becomes of this night: once it lies there as such nobody finds it again.
    if ((await shelf.learn(source.log.words!().forgets, (name) => lostFor(seen, name))).length && still()) writeStatus(dataDir, { ...readStatus(dataDir), flaws: (status.flaws = { ...status.flaws, note: new Date(now).toISOString() }) });
    const strange = shelf.lists.some((x) => writerOf(x.name) === who.writer && !isPast(x.b, source!.log));
    const as = strange ? anewWriter(who, now) : who;
    const mine = strange ? { ...as, began: { ...as.began, [mark]: { n: Math.max(...shelf.lists.map((x) => numberOf(x.name))), at: now } } } : who;
    if (strange && still()) writeConfig(dataDir, { ...readConfig(dataDir)!, writer: mine.writer, began: mine.began! });
    const r = await writeBackup({ ...w, writer: mine.writer, ...(mine.began?.[mark] ? { began: mine.began[mark]! } : {}), ...(status.last ? { last: status.last.name } : {}) });
    if (!r.ok) throw new PlaceError("another", r.backup.at);
    const last = { at: r.backup.at, sent: r.sent, name: r.name };
    const at = last.at;
    const is: BackupStatus = { last, mark, tried: at, ...(status.aside ? { aside: status.aside } : {}), flaws: { ...status.flaws } };
    const flaws = is.flaws!;
    // Since a time that hasn't come yet, by a clock that ran ahead: nobody would hear of it until then.
    for (const k of ["since", "kept", "opens", "unread", "note", "grows"] as const) if (flaws[k] && Date.parse(flaws[k]!) > now) flaws[k] = at;
    delete flaws.skipped;
    if (r.backup.skipped) (flaws.skipped = someOf(r.backup.skipped)), (flaws.since ??= at);
    else delete flaws.since;
    if (r.away.paths.length >= MANY && r.away.paths.length > r.away.of / 2) flaws.away = { ...someOf(r.away.paths), at };
    // Each until it was done: a night that is cut short in between never says that it is.
    flaws.unread ??= at;
    if (source.log.words!().forgets.length || shelf.forgets.length) flaws.kept ??= at;
    if (others) flaws.opens ??= at;
    // One that is newer than the one this Ducter came back from, made before that, and wasn't to be seen then.
    const came = c.came?.mark === mark ? c.came : undefined;
    const late = came ? shelf.lists.filter((x) => numberOf(x.name) > came.n && !came.seen.includes(x.name) && writerOf(x.name) !== mine.writer && Date.parse(x.b.at) <= came.when) : [];
    if (!still()) throw new Stopped();
    const newest = late.map((x) => x.b.at).sort().at(-1);
    if (newest && newest > (came!.late?.at ?? "")) writeConfig(dataDir, { ...readConfig(dataDir)!, came: { ...came!, late: { at: newest, found: at } } });
    const turned = came && readConfig(dataDir)!.came!.late;
    const here = backAgain(shelf, source);
    if (here.at.length) flaws.here = here;
    else delete flaws.here;
    delete flaws.newer;
    if (turned && now - Date.parse(turned.found) <= 30 * 86_400_000) flaws.newer = { at: turned.at, of: came.at };
    if (slow(c)) attemptTo("say that it is still here", () => notYet(dataDir, last, o));
    writeStatus(dataDir, is);
    if (slow(c)) attemptTo("see what has left", () => (leaves = mayLeave(dataDir, shelf, o)));

    // It is made: what comes after is done again the next night if it doesn't work out now, and none of it holds up another.
    const after: [string, () => Promise<void>][] = [
      [
        "taking out of replaced passphrases",
        async () => {
          counting = stays = false;
          if (!others || !(await settleKeys(dataDir, mark, place, may))) delete flaws.opens;
          else if (counting && !stays) delete flaws.opens;
          else flaws.opens ??= at;
          for (const n of Object.keys(seen.going ?? {})) if (n.startsWith("key") && !asked.has(n)) delete seen.going![n];
        },
      ],
      ["forgetting", async () => void ((await forget({ ...w, later, hides: mayHide(c), ...(leaves.words ? { mayGo: leaves.words } : {}) })) ? delete flaws.kept : (flaws.kept ??= at))],
      ["reading back", async () => (await check({ ...w, save }), delete flaws.unread, undefined)],
      [
        "clearing",
        async () => {
          if ("root" in where) sweepFolder(where.root, c.writer);
          const { gone, out, lost, again, aside } = await clear({ ...w, later, save, ...(leaves.sent ? { sent: leaves.sent } : {}) });
          if (aside >= ASIDE) is.aside = aside;
          else delete is.aside;
          delete flaws.again;
          if (again.files.length || again.backups.length) flaws.again = { ...(again.files.length ? { files: someOf(again.files) } : {}), ...(again.backups.length ? { backups: again.backups } : {}) };
          if (lost.length) flaws.lost = someOf(lost);
          else delete flaws.lost;
          if (out.length) flaws.out = out;
          else delete flaws.out;
          const told = new Set(flaws.gone?.map((x) => x.at));
          if (gone.length) flaws.gone = [...(flaws.gone ?? []), ...gone.filter((x) => !told.has(x)).map((x) => ({ at: x, found: at }))];
        },
      ],
    ];
    for (const [what, f] of after)
      try {
        await f();
      } catch (e) {
        if (e instanceof Stopped) throw e;
        console.warn(`[backup] made, but the ${what} waits for the next one: ${(e as Error).message}`);
        if (e instanceof StoreError && (e.why === "unreachable" || e.why === "not_there")) break;
      }
    const there = new Set([...shelf.lists.map((x) => x.b.at), ...shelf.damaged.map((x) => seen.made?.[x.name])]);
    flaws.gone = flaws.gone?.filter((x) => !there.has(x.at) && now - Date.parse(x.found) < 30 * 86_400_000);
    if (!flaws.gone?.length) delete flaws.gone;
    if (clears === false) flaws.grows ??= at;
    else if (clears) delete flaws.grows;
    const met = metIn(dataDir, [...(flaws.lost?.some ?? []), ...(flaws.again?.files?.some ?? [])], status.met);
    if (Object.keys(met).length) is.met = met;
    else delete is.met;
    if (flaws.note && !(now - Date.parse(flaws.note) <= 30 * 86_400_000)) delete flaws.note;
    if (flaws.away && now - Date.parse(flaws.away.at) > 30 * 86_400_000) delete flaws.away;
    if (!Object.keys(flaws).length) delete is.flaws;
    if (!still()) throw new Stopped();
    writeStatus(dataDir, is);
    if (slow(c)) await readUp(dataDir, o).catch((e: Error) => console.warn(`[backup] made, and nobody could see whether it goes up: ${e.message}`));
    return { ok: true, ...last };
  } catch (e) {
    if (e instanceof Stopped || !home()) return { ok: false, quiet: true };
    const why = whyOf(e);
    if (why === "failed") console.warn(`[backup] ${(e as Error).message}`);
    try {
      if (inUse && !still()) return { ok: false, quiet: true };
      if (!doubt) noteTrouble(dataDir, why, now);
    } catch {} // a full disk: whoever started this keeps it in mind (backup-door.ts)
    return { ok: false, why };
  } finally {
    source?.close();
    unlock?.();
  }
}
/** `s` after one more try that failed. */
export function troubled(s: BackupStatus, why: BackupWhy, now: number): BackupStatus {
  const at = new Date(now).toISOString();
  return { ...s, tried: at, trouble: { why, since: s.trouble?.since ?? at, days: [...new Set([...(s.trouble?.days ?? []), at.slice(0, 10)])].slice(-30), tries: (s.trouble?.tries ?? 0) + 1 } };
}
export const noteTrouble = (dataDir: string, why: BackupWhy, now: number): void => writeStatus(dataDir, troubled(readStatus(dataDir), why, now));
/** Where backups go now, as what is missing here asks (left-out.ts). Off, the key still opens what was made with it; with settings nobody can read, the next one is a new one. */
const placeNow = (dataDir: string): Now => ({ ...((m) => (m ? { mark: m } : {}))(readConfig(dataDir)?.on?.mark), ...((k) => (k && !isShut(dataDir) ? { key: idOf(k) } : {}))(readMaster(dataDir)) });
/** What this home is without, whatever becomes of its backups. Undefined: nothing to say. */
export const leftHere = (dataDir: string, now: number): Left | undefined => ((l) => (Object.keys(l).some((k) => k !== "whole") ? l : undefined))(leftView(dataDir, placeNow(dataDir), now));
/** As a screen has it. What was to be forgotten is said once it has taken longer than a damaged piece takes to go. */
/** `dir`: this home, for what a person calls the files. */
export function flawsOf(s: BackupStatus, now: number, dir?: string): Flaws | undefined {
  const known = (x: Some) => (dir ? withKnown(dir, x, s.met) : x);
  const f = s.flaws ?? {};
  const long = (since: string | undefined) => (since && now - Date.parse(since) > (BAD_DAYS + 1) * 86_400_000 ? since : undefined);
  const [kept, opens] = [long(f.kept), long(f.opens)];
  // One night cut short is nothing: a laptop was closed. By the last backup, not by now: with none made there is other trouble to tell.
  const unread = f.unread && s.last && Date.parse(s.last.at) - Date.parse(f.unread) >= BAD_DAYS * 86_400_000 ? f.unread : undefined;
  const gone = [...new Set([...(f.gone ?? []).map((x) => x.at), ...(f.out ?? [])])].sort();
  const out: Flaws = { ...(f.skipped ? { skipped: f.skipped } : {}), ...(f.lost ? { lost: known(f.lost) } : {}), ...(gone.length ? { gone } : {}), ...(kept ? { kept } : {}), ...(opens ? { opens } : {}), ...(f.note ? { note: f.note } : {}), ...(f.again ? { again: { ...f.again, ...(f.again.files ? { files: known(f.again.files) } : {}) } } : {}), ...(f.grows ? { grows: f.grows } : {}), ...(unread ? { unread } : {}), ...(f.newer ? { newer: f.newer } : {}), ...(f.here ? { here: { n: f.here.at.length, days: [...new Set(f.here.at.map((x) => x.slice(0, 10)))] } } : {}) };
  return Object.keys(out).length ? out : undefined;
}
/** Seven days with a try in each, and none that worked. */
export const TOO_LONG = 7;

// ---------- where ----------

export interface Picked {
  place: BackupPlace;
  where: Where;
  key?: BucketKey;
}
/** A folder of a Ducter's, whoever's. */
export interface Spot {
  where: Where;
  store: PieceStore;
}

/** The folder or bucket a pick means. Nothing is made there. */
async function meant(dataDir: string, pick: PlacePick, o: EngineOpts): Promise<{ place: Omit<BackupPlace, "at">; dirs: string[]; /** That folder of ours itself was named. */ only?: string } | { place: BackupPlace; bucket: Omit<Bucket, "prefix">; key: BucketKey }> {
  if ("bucket" in pick) {
    const at = bucketAt(pick.bucket);
    const key = { id: pick.bucket.id.trim(), secret: pick.bucket.secret.trim() };
    if (!at || !key.id || !key.secret || /\s/.test(key.id + key.secret)) throw new PlaceError("bad_place");
    const bucket = await findBucket(at, key, o.store);
    return { place: { kind: "bucket", name: bucket.bucket, at: bucket.endpoint }, bucket, key };
  }
  const known = await findPlaces({ ...o.places, dataDir });
  if ("offer" in pick) {
    const f = known.find((k) => k.id === pick.offer);
    if (!f) throw new PlaceError("not_there");
    return { place: placeOf(f, dataDir), dirs: inside(f) };
  }
  let path = pick.folder.trim();
  if (!isAbsolute(path)) throw new PlaceError("bad_place");
  const st = attempt(() => statSync(path, { throwIfNoEntry: false }));
  if (!st) throw new PlaceError("not_there");
  if (!st.isDirectory()) throw new PlaceError("bad_place");
  path = realpathSync(path);
  const only = isPlace(path) ? path : undefined;
  if (only) path = resolve(path, "..");
  if (existsSync(dataDir) && (path + sep).startsWith(realpathSync(dataDir) + sep)) throw new PlaceError("bad_place"); // in what it keeps
  const drive = known.find((k) => k.path === path);
  return { place: describe(path, dataDir, known), dirs: drive && !only ? inside(drive) : [path], ...(only ? { only } : {}) };
}
/** The system's refusal, in our words. */
function attempt<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    const code = (e as { code?: string }).code;
    throw code === "EPERM" || code === "EACCES" ? new PlaceError("not_allowed") : code === "ENOENT" || code === "ENOTDIR" ? new PlaceError("not_there") : e;
  }
}
const inside = (f: Found) => attempt(() => insides(f));

/** A folder of a Ducter's, by its name or by the key files in it: people copy and rename folders. One that can't be looked into goes by its name. */
function isPlace(path: string): boolean {
  if (isOurs(basename(path))) return true;
  try {
    return lstatSync(path).isDirectory() && readdirSync(path).some((n) => /^key-[0-9a-f]{8}-/.test(n));
  } catch {
    return false;
  }
}
const PREFIX = (id: string) => `ducter-backup-${wordsOf(id)}/`;
const FOLDER = (id: string) => `${OUR_FOLDER} ${wordsOf(id)}`;

export interface Spots {
  place: Omit<BackupPlace, "at">;
  /** Every folder of a Ducter's there, by its name: nothing in any of them was looked at. */
  spots: Spot[];
  /** This key's own folder, made when it isn't there. `had`: a lock it may have in it already, should the listing be late. */
  own(id: string, had?: Lock): Promise<Spot>;
  key?: BucketKey;
  at(w: Where): string;
}
export async function spotsOf(dataDir: string, pick: PlacePick, o: EngineOpts): Promise<Spots> {
  const m = await meant(dataDir, pick, o);
  if ("bucket" in m) {
    const spot = (prefix: string): Spot => ((where) => ({ where, store: openWhere(where, m.key, o) }))({ bucket: { ...m.bucket, prefix } });
    const all = (await bucketStore({ ...m.bucket, prefix: "" }, m.key, { ...o.store, ...(o.alive ? { alive: o.alive } : {}) }).folders("ducter-backup")).filter((f) => /^ducter-backup[^/]*\/$/.test(f));
    const own = async (id: string, had?: Lock): Promise<Spot> => {
      return spot(PREFIX(id));
    };
    return {
      place: m.place,
      spots: all.map(spot),
      own,
      key: m.key,
      // Our folder in it too: two lots of backups in one bucket are told apart by it, and somebody who deletes one deletes the right one.
      at: (w) => ("bucket" in w ? `${m.place.at}/${w.bucket.bucket}/${w.bucket.prefix.replace(/\/$/, "")}` : m.place.at),
    };
  }
  const { only } = m;
  // A folder that was named is the one that is meant.
  const roots = only ? [only] : m.dirs.flatMap((dir) => attempt(() => readdirSync(dir)).map((n) => join(dir, n)).filter(isPlace));
  const own = async (id: string): Promise<Spot> => {
    let last: unknown;
    for (const dir of m.dirs)
      try {
        const root = join(dir, FOLDER(id));
        if (!existsSync(root)) mkdirSync(root, { mode: 0o700 });
        return { where: { root }, store: openWhere({ root }, undefined, o) };
      } catch (e) {
        last = e; // Google's own top levels take nothing: the next one
      }
    return attempt(() => {
      throw last;
    });
  };
  return { place: m.place, spots: roots.map((root) => ({ where: { root }, store: openWhere({ root }, undefined, o) })), own, at: (w) => ("root" in w ? w.root : "") };
}
/** Those of this key, by their name or by the names of the key files in them. One that can't be looked into isn't ours to judge. */
async function ownIn(at: Spots, id: string): Promise<(Spot & { marks: string[] })[]> {
  const out: (Spot & { marks: string[] })[] = [];
  for (const x of at.spots)
    try {
      const named = "root" in x.where ? basename(x.where.root) === FOLDER(id) : x.where.bucket.prefix === PREFIX(id);
      if (named || (await x.store.list("key-")).some((f) => isKeyOf(id, f.name))) out.push({ ...x, marks: await marksIn(x.store) });
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
    }
  return out;
}

/** The one that goes on in a folder of ours, when it isn't this one (anotherAt). */
async function goesOn(dataDir: string, x: Pick<Spot, "store">, key: BackupKey, me: { writer: string; began?: Began; now: number }): Promise<Backup | undefined> {
  const names = (await x.store.list("m/")).map((l) => l.name).filter(ours).sort().reverse();
  const of = (db?: Database) => anotherAt(names, (n) => readBackup(x.store, key, n).catch((e) => (e instanceof DamagedError ? undefined : Promise.reject(e))), me, (seq) => (db ? lineAt(db, seq) : undefined));
  return existsSync(join(dataDir, "ducter.db")) ? await inLog(dataDir, of) : await of();
}

export type SetUp = { ok: true; place: BackupPlace; /** Made now, to be shown once. */ passphrase?: string; /** It waits for that to be written down (NextPlace). */ next?: true } | { ok: false; why: BackupWhy; last?: string };

/** Checks a place and makes it the one. Until its last step nothing here changes, and backups go on where they were. */
export async function setUpBackup(dataDir: string, pick: PlacePick, o: EngineOpts & { /** A new key, and so a folder of its own (NextPlace). */ fresh?: boolean } = {}): Promise<SetUp> {
  try {
    const now = (o.now ?? Date.now)();
    const at = await spotsOf(dataDir, pick, o);
    if (at.place.kind === "drive" && !(o.drives ?? DRIVES)) throw new PlaceError("in_drive");
    // The key first, on this disk: one that is there and not here opens nothing.
    readNext(dataDir);
    const was = readConfig(dataDir);
    const key0 = readKey(dataDir);
    if (key0 === "shut") throw new PlaceError("key_shut");
    const master = key0 === "gone" || (was && !isLockOf(key0, was.ways.lock)) ? undefined : key0;
    // Another key is another folder and another passphrase, which waits to be written down: so also when the one there was is gone.
    // Nor does anybody know what the key here was for once there is no record of it: it is begun anew, and what lies there is left alone.
    if (!was || !master || o.fresh) return await newPlace(dataDir, at, o, was ? undefined : master ? await leftIn(at, master) : []);
    const id = idOf(master);
    const me = was.writer;
    // Of several (a folder that was copied) the one in use, or the one that was last.
    let spot: (Spot & { marks: string[] }) | undefined;
    let best = -1;
    let other: Backup | undefined;
    for (const x of await ownIn(at, id)) {
      const began = x.marks.map((m) => was.began?.[m]).find(Boolean);
      // Ours by its key, and yet somebody else's by now: a Ducter that was started from one of these goes on there.
      const taken = await goesOn(dataDir, x, keyFrom(master), { writer: me, now, ...(began ? { began } : {}) });
      if (taken) {
        other = !other || taken.at > other.at ? taken : other;
        continue;
      }
      // The one it was in, and of two that are (somebody copied the folder, mark and all) the one with the newest backup.
      // Newest by its number: a copy's files have the time of the copying.
      const last = Math.max(0, ...(await x.store.list("m/")).filter((l) => ours(l.name)).map((l) => numberOf(l.name)));
      const score = last && was.on && x.marks.includes(was.on.mark) ? 1e15 + last : last;
      if (score > best) (spot = x), (best = score);
    }
    const mine = Boolean(spot);
    // Nor is it begun again in an empty copy of what somebody else goes on in.
    if (best <= 0 && other) throw new PlaceError("another", other.at);
    spot ??= { ...(await at.own(id, was.ways.lock)), marks: [] };
    const { where, store, marks } = spot;
    const mark = marks.find((m) => m === was.on?.mark) ?? marks.find((m) => was.began?.[m]) ?? marks[0] ?? newMark();
    const place: BackupPlace = { ...at.place, at: at.at(where) };
    // The passphrase the person has goes on opening all of it, wherever they go next.
    const sure = was.written || was.ways.fresh ? was.ways.lock : undefined;
    const passphrase = sure ? undefined : newPassphrase();
    const key = master;
    // It takes, keeps and gives back. What opens it now stays until the first backup there: this may yet fail.
    const its: Ways = { lock: sure ?? makeLock(key, passphrase!, was.ways.lock.n + 1), retired: retire(was.ways, was.ways.fresh, sure ? undefined : was.ways.lock), ...(was.ways.others ? { others: was.ways.others } : {}) };
    // Whatever else opens it is known from here on, as after a night: its files may be spoilt before there is one.
    const { others } = await overKeys(dataDir, () => settleWays(store, key, its));
    const ways: Ways = { ...its, ...(others.length ? { others } : {}) };
    if (!marks.includes(mark)) await putMark(store, mark);
    await leaveNote(store);
    // The newest that opens.
    let newest: Listed | undefined;
    if (mine)
      for (const x of (await store.list("m/")).filter((x) => ours(x.name)).sort((a, b) => (a.name < b.name ? 1 : -1)))
        if ((newest = await readBackup(store, keyFrom(key), x.name).then((b) => ({ name: x.name, b }), (e) => (e instanceof DamagedError ? undefined : Promise.reject(e))))) break;
    const stays = was.on?.mark === mark;
    // When it began there before still counts. Its number only as far as there is one: in a folder made anew they start again.
    const top = newest ? numberOf(newest.name) : 0;
    const then = was.began?.[mark];
    const had = readStatus(dataDir);
    // It goes on under its name only where its own last one is. Anywhere else numbers begin again, or some of its own are still on their way: two of one name would be one file.
    const goes = stays && newest && had.last && numberOf(newest.name) >= numberOf(had.last.name);
    const as = goes ? was : anewWriter(was, now);
    const began: Began = goes ? { n: Math.min(top, then?.n ?? top), at: then?.at ?? now } : { n: top, at: now };
    const config: BackupConfig = { v: 1, on: { place, where, mark }, writer: as.writer, began: { ...as.began, [mark]: began }, ways, written: !passphrase, ...(was.ran ? { ran: was.ran } : {}), ...(was.came ? { came: was.came } : {}), ...formerOf(was, mark, had) };
    const status: BackupStatus = { mark, ...(newest ? { last: { at: newest.b.at, sent: 0, name: newest.name } } : {}), ...(stays && had.flaws ? { flaws: had.flaws } : {}) };
    await sweepNext(dataDir, o);
    if (at.key) {
      // Killed between the two, a night would go to one bucket with the other's key.
      writeDurable(join(dataDir, BACKUP_NEXT), { place, where, mark, began, master: key.toString("base64"), lock: ways.lock, key: at.key, ready: true, as: { config, status, stays } } satisfies NextPlace);
      await nowNext(dataDir);
    } else {
      if (!stays) forgetPlaces(dataDir);
      writeConfig(dataDir, config);
      writeBucketKey(dataDir, undefined);
      noNext(dataDir);
      // Maybe a copy of the folder that was: what had left from that one isn't said of this one, from its first moment here.
      if (stays && status.last && slow(config)) attemptTo("say that it is still here", () => notYet(dataDir, { at: newest!.b.at, name: newest!.name }, o));
      writeStatus(dataDir, status);
      if (was.on && !stays) writeSaid(dataDir, { ...readSaid(dataDir), tell: { what: "place", place: place.name, was: was.on.place.name } });
    }
    return { ok: true, place, ...(passphrase ? { passphrase } : {}) };
  } catch (e) {
    const why = whyOf(e);
    if (why === "failed") console.warn(`[backup] setting up: ${(e as Error).message}`);
    return { ok: false, why, ...(e instanceof PlaceError && e.last ? { last: e.last } : {}) };
  }
}
/** The backups of this key there, when nothing here says any more that they are this home's. */
async function leftIn(at: Spots, master: Buffer): Promise<Former[]> {
  const out: Former[] = [];
  for (const x of await ownIn(at, idOf(master))) if (await x.store.list("m/").then((all) => all.some((l) => ours(l.name)), () => true)) out.push({ place: { ...at.place, at: at.at(x.where) }, mark: x.marks[0] ?? newMark() });
  return out;
}
/** The new place with its new key, and proof that its passphrase opens what is there. What is in use stays so (NextPlace); `begins`: nothing is, so backups go there at once, beside those. */
async function newPlace(dataDir: string, at: Spots, o: EngineOpts, begins: Former[] | undefined): Promise<SetUp> {
  const [master, passphrase, mark] = [newMaster(), newPassphrase(), newMark()];
  const lock = makeLock(master, passphrase, 1);
  await sweepNext(dataDir, o);
  const { where, store } = await at.own(idOf(master));
  const next: NextPlace = { place: { ...at.place, at: at.at(where) }, where, mark, began: { n: 0, at: (o.now ?? Date.now)() }, master: master.toString("base64"), lock, ...(at.key ? { key: at.key } : {}) };
  const { place } = next;
  writeDurable(join(dataDir, BACKUP_NEXT), { ...next, dropped: true } satisfies NextPlace);
  try {
    await settleWays(store, master, { lock });
    await putMark(store, mark);
    await leaveNote(store);
  } catch (e) {
    await sweepNext(dataDir, o);
    throw e;
  }
  if (begins) {
    const writer = newWriter();
    const config: BackupConfig = { v: 1, on: { place, where, mark }, writer, began: { [mark]: { ...next.began, by: writer } }, ways: { lock }, written: false, ...(begins.length ? { former: begins } : {}) };
    writeDurable(join(dataDir, BACKUP_NEXT), { ...next, ready: true, as: { config, status: { mark }, stays: false } } satisfies NextPlace);
    await nowNext(dataDir);
    return { ok: true, place, passphrase };
  }
  writeDurable(join(dataDir, BACKUP_NEXT), next);
  return { ok: true, place, passphrase, next: true };
}
/** Another passphrase for the same key. The place opens with both until the person says the new one is written down (confirmLock). */
export async function newLock(dataDir: string, o: EngineOpts = {}): Promise<{ ok: true; passphrase: string } | { ok: false; why: BackupWhy }> {
  try {
    const passphrase = newPassphrase();
    const next = readNext(dataDir);
    if (next) {
      // Nobody has said they have the one it was made with, and nothing is there yet: only this one opens it.
      const key = Buffer.from(next.master, "base64");
      const lock = makeLock(key, passphrase, next.lock.n + 1);
      const retired = [...(next.retired ?? []), tagOf(next.lock)];
      await settleWays(openWhere(next.where, next.key, o), key, { lock, retired });
      if (!readNext(dataDir)) throw new Error("not any more");
      writeDurable(join(dataDir, BACKUP_NEXT), { ...next, handed: undefined, lock, retired } satisfies NextPlace);
      return { ok: true, passphrase };
    }
    const was = readConfig(dataDir);
    const on = was?.on;
    if (!on) throw new Error("backups are off");
    const master = keyOf(dataDir, was);
    const store = openWhere(on.where, bucketKey(dataDir), o);
    return await overKeys(dataDir, async () => {
      const c = readConfig(dataDir)!;
      if (!isAt(c, on.mark) || !readMaster(dataDir)?.equals(master)) throw new Error("not any more");
      if ((await markOf(c, store)) !== on.mark) throw new PlaceError("not_there");
      // Where another goes on, its person's passphrase isn't this one's to change.
      const began = c.began?.[on.mark];
      const other = await goesOn(dataDir, { store }, keyFrom(master), { writer: c.writer, now: (o.now ?? Date.now)(), ...(began ? { began } : {}) });
      if (other) throw new PlaceError("another", other.at);
      const { lock: had, fresh, ...rest } = c.ways;
      const lock = makeLock(master, passphrase, (fresh ?? had).n + 1);
      // The one that was never written down goes; the one the person has stays beside the new one.
      const ways: Ways = c.written || fresh ? { ...rest, lock: had, fresh: lock, retired: retire(c.ways, fresh) } : { ...rest, lock, retired: retire(c.ways, had) };
      writeConfig(dataDir, { ...c, ways, written: false, handed: undefined });
      try {
        await settleWays(store, master, ways);
      } catch (e) {
        // Whether it got there or not, the one before opens it.
        writeConfig(dataDir, { ...c, ways: { ...c.ways, retired: retire(c.ways, lock) } });
        throw e;
      }
      return { ok: true as const, passphrase };
    });
  } catch (e) {
    return { ok: false, why: whyOf(e) };
  }
}

/** No more backups. What is there stays, and so does its key here: turned on again there, they go on. */
export function stopBackups(dataDir: string): void {
  readNext(dataDir);
  dropNext(dataDir);
  const c = readConfig(dataDir);
  if (!c?.on) return;
  const s = readStatus(dataDir);
  const [last, made] = [standing(dataDir, s, c, 0).last?.at, s.last?.at];
  const { on, ...rest } = c;
  writeConfig(dataDir, { ...rest, left: { ...on, ...(last ? { last } : {}), ...(made && made !== last ? { made } : {}) } });
  writeBucketKey(dataDir, undefined);
  for (const f of [BACKUP_STATUS, BACKUP_UP]) rmSync(join(dataDir, f), { force: true });
}

/** What is here again and was forgotten once, on the person's word: `forget` is this home's own Log's (log.ts), and says it exactly as it was said then. */
export function forgetHere(dataDir: string, forget: (again: Forget[]) => void): void {
  const s = readStatus(dataDir);
  if (!s.flaws?.here) return;
  forget(s.flaws.here.forgets);
  const { here: _, ...flaws } = s.flaws;
  writeStatus(dataDir, { ...s, flaws });
}
