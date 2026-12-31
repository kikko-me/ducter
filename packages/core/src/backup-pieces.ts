// D1212 (design/backup.md): a backup as pieces, in any store that can put, get, list and delete (backup-store.ts).
//
//   key-…         the folder's own key, locked with the passphrase (backup-keys.ts)
//   p/ab/<name>   a piece: a stretch of the Log, or up to 8 MB of a file; named by its content, written once.
//                 In folders by its first two letters: a FAT32 disk takes some ten thousand such names in one
//   f/<entry>/…   the words of one entry that can be forgotten (forget.ts); the Log's stretch only has its place
//   f/000…/…      each time something was forgotten: what it holds for, never taken back
//   m/<n>-<who>   one backup: which pieces make it up. Written last, so what a kill leaves is only spare pieces
//
// A piece's name is a keyed hash, and everything is sealed together with its own name. The place is the truth (`Shelf`). A home
// deletes there only what its own record says it wrote there (`Own`) and what it has since proven unneeded by reading back; what it
// doesn't know, it never deletes. The one other ground is the person's own word: what they forgot, once what stands for it was read.
import { createHmac, randomBytes } from "node:crypto";
import type { BackupPlace } from "@ducter/protocol/src/backup.ts";
import { type BackupKey, decrypt, encrypt } from "./backup-keys.ts";
import { StoreError } from "./backup-store.ts";
import { type Apart, type Forget, type Forgettable, leftOf, lineOf, MISSING, UNREAD } from "./forget.ts";
import type { LeftOut } from "./left-out.ts";
import type { BundleItem } from "./move-bundle.ts";

export interface Entry {
  name: string;
  at: number;
  /** Its sealed bytes. Absent: the place can't say without fetching it. */
  size?: number;
}
export interface PieceStore {
  put(name: string, bytes: Uint8Array): Promise<void>;
  get(name: string): Promise<Uint8Array | undefined>;
  list(prefix: string): Promise<Entry[]>;
  del(name: string): Promise<void>;
  /** What time it is by the place's own clock, or by nothing at all. */
  time?(): Promise<number | undefined>;
}

export const PIECE_BYTES = 8 * 1024 * 1024;
/** A source file that isn't there any more. */
export class GoneError extends Error {}
/** A source file that is there and can't be read: this computer's trouble, never the place's. */
export class UnreadError extends Error {}
/** What is wrong with one name there. damaged: its bytes aren't what was sealed, twice. absent: nothing is there. shut: it is there and can't be read now, while others can (backup-store.ts `heard`). */
export type Wrong = "damaged" | "absent" | "shut";
/** One name that doesn't give what was put there. Its message is that name. Never the whole place's trouble: that is a StoreError. */
export class DamagedError extends Error {
  constructor(
    name: string,
    readonly how: Wrong = "damaged",
  ) {
    super(name);
  }
}
const placed = (hex: string) => `p/${hex.slice(0, 2)}/${hex}`;
const keyed = (key: BackupKey, x: string | Uint8Array) => createHmac("sha256", key.name).update(x).digest("hex");
export const pieceName = (key: BackupKey, plain: Uint8Array): string => placed(keyed(key, plain));
/** Where one entry's words are. */
export const entryOf = (key: BackupKey, entry: string) => keyed(key, `entry ${entry}`).slice(0, 32);
const bytesOf = (x: object) => Buffer.from(JSON.stringify(x));
/** What they are after comes first in their name, so what is there says by itself whether something is to be done to it still. */
const afterOf = (key: BackupKey, done: string[]) => keyed(key, `after ${[...done].sort()}`).slice(0, 16);
const apartName = (key: BackupKey, a: Apart) => `f/${entryOf(key, a.entry)}/${afterOf(key, a.done)}-${keyed(key, bytesOf(a))}`;
const FORGETS = "0".repeat(32);
const forgetName = (key: BackupKey, f: Forget) => `f/${FORGETS}/${keyed(key, bytesOf(f))}`;
/** All that a home has by itself there, by its names: what was forgotten first. */
const apartOf = (key: BackupKey, c: Forgettable | undefined): [string, Buffer][] => (c ? [...c.forgets.map((f): [string, Buffer] => [forgetName(key, f), bytesOf(f)]), ...[...c.now.map(({ seq: _, ...w }) => w), ...c.told].map((a): [string, Buffer] => [apartName(key, a), bytesOf(a)])] : []);
const apartIn = async <T = Apart>(shelf: Shelf, name: string) => JSON.parse((await readPiece(shelf.store, shelf.key, name)).toString("utf8")) as T;
/** The same bytes under other names: for a bucket whose lock keeps a piece that went bad under its first. */
const NAMES = 4;
const nameOf = (key: BackupKey, first: string, nth: number) => (!nth ? first : ((hex) => (first.startsWith("p/") ? placed(hex) : first.slice(0, -64) + hex))(keyed(key, `${first} ${nth}`)));
const namesOf = (key: BackupKey, first: string) => Array.from({ length: NAMES }, (_, nth) => nameOf(key, first, nth));
const isLocked = (e: unknown) => e instanceof StoreError && e.why === "locked";
export function seal(key: BackupKey, name: string, plain: Uint8Array): Buffer {
  const small = Bun.zstdCompressSync(plain as Uint8Array<ArrayBuffer>, { level: 3 });
  const packed = small.length < plain.length * 0.95;
  return encrypt(key.seal, name, Buffer.concat([Buffer.from([packed ? 1 : 0]), packed ? small : plain]));
}
export function unseal(key: BackupKey, name: string, bytes: Uint8Array): Buffer {
  const b = decrypt(key.seal, name, bytes);
  return b[0] === 1 ? Buffer.from(Bun.zstdDecompressSync(b.subarray(1) as Uint8Array<ArrayBuffer>)) : b.subarray(1);
}

/** Something that answers every name (a network's sign-in page, a store that is broken) has nothing to say about any of them. */
export async function askAbsent(store: PieceStore, name: string): Promise<void> {
  const got = await store.get(name).catch((e) => (e instanceof StoreError && e.one ? undefined : Promise.reject(e)));
  if (got) throw new StoreError("unreachable", "it answers for names nobody ever gave it");
}
const absentList = () => backupName(99_999_999, randomBytes(6).toString("hex"));

/** A row of the Log as it is stored: [seq, ts, persona, stream, origin, kind, body, supersedes]. An empty body: its words are apart, as they can be forgotten. */
export type LogRow = [number, string, string, string, string, string, string, number | null];
export interface LogPart {
  from: number;
  to: number;
  piece: string;
  /** Bytes of it as it is stored. */
  sealed: number;
  /** Bytes of it, open. */
  size: number;
  /** Full: never sent again. The last one grows until it is. */
  full?: boolean;
}
export interface FilePart {
  path: string;
  size: number;
  /** Its size and time where it was read: the same again, it isn't read again. */
  stamp?: string;
  /** Saved sign-ins, open: locked again where they arrive. */
  saved?: boolean;
  pieces: string[];
  /** Bytes of each as it is stored. */
  sealed: number[];
  /** It couldn't be read when the backup was made: this is how it was in the one of this time (ISO). */
  asOf?: string;
  /** Parts of it are of several moments: it was written to all the while. */
  torn?: true;
  /** When it was last written to, and whether it can be run. */
  time?: number;
  run?: true;
  /** It was written to while it was sent once: from then on only a copy of it is, so no night sends it more than once. */
  moves?: true;
}
/** Whose it is and what it was made with: what arriving needs to know, as in a bundle's manifest. */
export interface About {
  computer: string;
  os: string;
  partner: string;
  left: { dir: string; machine?: string };
  redo: BundleItem[];
  /** Where its backups went before, for whoever comes back from this one: `BackupConfig.former`. */
  former?: { place: BackupPlace; mark: string }[];
  /** The Ducter that made it, and its Log's schema: an older one opens nothing. */
  version: string;
  schema: number;
}
/** Entries of the Log, both ends with it. */
export interface Stretch {
  from: number;
  to: number;
}
export interface Backup {
  v: 1;
  n: number;
  at: string;
  /** Which running Ducter wrote it: made anew when one starts from a backup. */
  writer: string;
  about: About;
  /** Everything in it, open. */
  bytes: number;
  /** The Log's own small tables, read in the same moment as its last number. */
  tables: FilePart;
  /** `file`: how large the Log's whole file was, search and all: what it needs again. */
  log: { events: number; file?: number; last: string; parts: LogPart[]; /** Stretches its own Log had lost already (MISSING). */ holes?: Stretch[] };
  files: FilePart[];
  /** Folders with nothing in them. */
  empty?: string[];
  /** What has its words apart (f/), by the names there: entries of the Log with their numbers, and digests. */
  words?: [seq: number, name: string, line: string][];
  told?: string[];
  /** What couldn't be read when it was made ("folder/": all of it): in `files` as it last was, or not at all. */
  skipped?: string[];
  /** What its home had come back without, and that wasn't back yet: its own record, so whoever comes back from this one goes on with it. */
  left?: LeftOut;
}

export interface SourceFile {
  path: string;
  size: number;
  stamp?: string;
  time?: number;
  run?: true;
  saved?: boolean;
  /** Empty: there is no more of it. */
  read(offset: number, length: number): Promise<Uint8Array>;
  /** After the last read: was it one and the same file all the while? The next read begins anew. */
  same?(): boolean;
  /** `f` with a copy of its own on this computer, of one moment. Undefined: there is no such moment, or no room for it. */
  still?<T>(f: (copy: SourceFile) => Promise<T>): Promise<T | undefined>;
}
export interface BackupSource {
  about: About;
  log: {
    /** The last event, and the small tables as they were in that moment. */
    head(): { seq: number; tables: SourceFile };
    /** What the event at `seq` is known by (lineOf): whether a backup is this Log's own past. */
    line(seq: number): string | undefined;
    /** At most `limit` rows from `from` on, in order. Each call is its own short read. */
    rows(from: number, limit: number): LogRow[];
    /** What it lost before (MISSING), in order. */
    holes?(): Stretch[];
    /** About how large it is, for the bar. */
    size: number;
    file?: number;
    /** What can be forgotten, as it is now. */
    words?(): Forgettable;
  };
  files(): Iterable<SourceFile>;
  /** Files and folders ("folder/") that couldn't even be looked at. Known once `files` has ended. */
  unread?(): string[];
  /** Folders with nothing in them, the same. */
  empty?(): string[];
  /** What it came back without (left-out.ts). */
  left?: LeftOut;
  /** Of all the files, for the bar. */
  size: number;
}
export { lineOf, MISSING };

export const backupName = (n: number, writer: string) => `m/${String(n).padStart(8, "0")}-${writer}`;
/** Only these are ours: whatever else lies there is neither counted, read nor deleted. */
const LIST = /^m\/0\d{7}-[0-9a-f]{12}$/;
const PIECE = /^p\/([0-9a-f]{2})\/\1[0-9a-f]{62}$/;
const WORDS = /^f\/[0-9a-f]{32}\/([0-9a-f]{16}-)?[0-9a-f]{64}$/;
export const ours = (name: string) => LIST.test(name) || PIECE.test(name) || WORDS.test(name);
export const numberOf = (list: string) => Number(list.slice(2, 10));
export const writerOf = (list: string) => list.slice(11);
const DAY = 86_400_000;
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Made by a newer Ducter: nothing of it is touched. */
export class NewerError extends Error {
  constructor() {
    super("newer");
  }
}
export function openList(key: BackupKey, name: string, bytes: Uint8Array): Backup {
  const b = JSON.parse(unseal(key, name, bytes).toString("utf8")) as Backup;
  if (b.v !== 1) throw new NewerError();
  return b;
}
const shutIf = (e: unknown, name: string) => (e instanceof StoreError && e.one ? new DamagedError(name, "shut") : e);
/** What is stored under a name, opened. Bytes that don't open are asked for once more before the place is blamed. */
async function opened<T>(store: PieceStore, name: string, open: (bytes: Uint8Array) => T): Promise<T | undefined> {
  for (let again = false; ; again = true) {
    const bytes = await store.get(name).catch((e) => Promise.reject(shutIf(e, name)));
    try {
      if (bytes) return open(bytes);
    } catch (e) {
      if (e instanceof NewerError) throw e;
    }
    if (again) {
      if (!bytes) return undefined;
      throw new DamagedError(name);
    }
  }
}
export async function readBackup(store: PieceStore, key: BackupKey, name: string): Promise<Backup> {
  const b = await opened(store, name, (bytes) => openList(key, name, bytes));
  if (!b) throw new DamagedError(name, "absent");
  return b;
}
/** A piece as it was, or a DamagedError. */
export async function readPiece(store: PieceStore, key: BackupKey, name: string): Promise<Buffer> {
  const plain = await opened(store, name, (bytes) => unseal(key, name, bytes));
  if (!plain) throw new DamagedError(name, "absent");
  return plain;
}
/** What is wrong with it, if anything is. */
const wrongWith = (read: Promise<unknown>): Promise<Wrong | undefined> =>
  read.then(
    () => undefined,
    (e) => (e instanceof DamagedError ? e.how : Promise.reject(e)),
  );
const isGood = async (store: PieceStore, key: BackupKey, name: string) => !(await wrongWith(readPiece(store, key, name)));

/** Lists seen before, on this computer: a shortcut and never a proof. One counts only while the place still says the same time and size of it. */
export interface ListCache {
  get(e: Entry): Uint8Array | undefined;
  keep(e: Entry, bytes: Uint8Array): void;
  names(): string[];
  /** As it was when it was last read, whatever the place says now: what a list named never changes. */
  last(name: string): Uint8Array | undefined;
  drop(name: string): void;
}
/** What this home wrote into a place where nothing of that name was, and that has been there ever since. Lost, it begins again empty, and what was there by then stays. */
export interface Own {
  has(name: string): boolean;
  names(): string[];
  add(name: string): void;
  drop(...names: string[]): void;
}
export function ownOf(had: Iterable<string> = [], say: (how: "+" | "-", names: string[]) => void = () => {}): Own {
  const all = new Set(had);
  return {
    has: (name) => all.has(name),
    names: () => [...all],
    add: (name) => void (all.has(name) || (all.add(name), say("+", [name]))),
    drop: (...names) => ((is) => void (is.length && (is.forEach((x) => all.delete(x)), say("-", is))))(names.filter((x) => all.has(x))),
  };
}
export interface Listed {
  name: string;
  b: Backup;
}

/** What the place holds, as it says itself in this run. */
export class Shelf {
  /** Every backup that can be read, the newest first. */
  lists: Listed[] = [];
  /** Lists that don't open, or can't be read. */
  damaged: (Entry & { how: Wrong })[] = [];
  /** Those of them, and of the lists that are out of sight, that were read here once: what they name is still known. */
  remembered: Listed[] = [];
  readonly pieces = new Map<string, Entry>();
  /** What was put or read in this run. */
  readonly fresh = new Set<string>();
  /** What was read back in this run, and is right: only this is proof. */
  readonly read = new Set<string>();
  /** Pieces put in this run and not yet seen to be there. */
  private sent = new Set<string>();
  private readonly sizes = new Map<string, Set<number>>();
  /** Lists written in this run: one that arrived damaged is written again. */
  private readonly written = new Map<string, Backup>();
  /** What the place names itself tonight. */
  private readonly named = new Set<string>();
  readonly store: PieceStore;
  constructor(
    store: PieceStore,
    readonly key: BackupKey,
    readonly now: () => number = Date.now,
    private readonly cache?: ListCache,
    readonly own: Own = ownOf(),
  ) {
    // Gone is only what the place doesn't name. One it names and then has nothing of is there and can't be read, whatever the reason.
    const get = async (name: string) => (await store.get(name)) ?? (this.named.has(name) ? Promise.reject(Object.assign(new StoreError("unreachable", "it names it, and has nothing of it"), { one: true as const })) : undefined);
    this.store = { ...store, get };
  }
  /** `known`: names that must be there even if the place's own listing is late. */
  async open(known: string[] = []): Promise<this> {
    await this.look(known);
    this.pieces.clear();
    this.puts++;
    for (const x of await this.listed()) this.pieces.set(x.name, x), this.named.add(x.name);
    // Gone, and not by this home's hand: what comes under that name later is somebody else's.
    this.own.drop(...this.own.names().filter((x) => !LIST.test(x) && !this.pieces.has(x)));
    return this;
  }
  private async listed(): Promise<Entry[]> {
    return [...(await this.store.list("p/")).filter((x) => PIECE.test(x.name)), ...(await this.store.list("f/")).filter((x) => WORDS.test(x.name))];
  }
  /** All that is there of one entry's words. */
  words(entry: string): string[] {
    const all = new Map<string, string[]>();
    if (this.by?.size !== this.pieces.size || this.by.n !== this.puts) {
      for (const x of this.pieces.keys()) if (x.startsWith("f/")) ((e) => all.set(e, [...(all.get(e) ?? []), x]))(x.split("/")[1]!);
      this.by = { all, size: this.pieces.size, n: this.puts };
    }
    return this.by.all.get(entry) ?? [];
  }
  /** What was forgotten, by this home (`had`) and by the place. */
  forgets: Forget[] = [];
  /** Something was, and nobody knows what, as that can't be read there: nothing apart is trusted meanwhile, whenever it is from (the time a file has there is no proof of when it was said). */
  unsure = false;
  /** `lost`: whether a name there counts as lost (UNREAD). Returned: those that count so from now on. */
  async learn(had: Forget[], lost: (name: string) => boolean = () => false): Promise<Forget[]> {
    this.forgets = [...had];
    this.unsure = false;
    const known = new Set(had.flatMap((f) => namesOf(this.key, forgetName(this.key, f))));
    const shut: string[] = [];
    for (const x of this.words(FORGETS))
      if (!known.has(x))
        try {
          const f = await apartIn<Forget>(this, x);
          if (!this.forgets.some((y) => y.id === f.id)) this.forgets.push(f);
        } catch (e) {
          if (!(e instanceof DamagedError)) throw e;
          shut.push(x);
        }
    const anew = shut.filter((x) => lost(x) && !this.forgets.some((f) => f.id === x.slice(-64))).map((x): Forget => ({ id: x.slice(-64), until: UNREAD }));
    this.forgets.push(...anew);
    this.unsure = shut.some((x) => !this.forgets.some((f) => f.id === x.slice(-64)));
    return anew;
  }
  /** The same once more, with what was put there since it was opened. */
  async hear(had: Forget[]): Promise<void> {
    for (const x of await this.store.list(`f/${FORGETS}/`)) if (WORDS.test(x.name) && !this.pieces.has(x.name)) this.pieces.set(x.name, x), this.named.add(x.name), this.puts++;
    await this.learn(had);
  }
  private by?: { all: Map<string, string[]>; size: number; n: number };
  private puts = 0;
  async look(known: string[] = []): Promise<void> {
    const there = new Map((await this.store.list("m/")).filter((x) => LIST.test(x.name)).map((x) => [x.name, x]));
    const late = new Set<string>();
    for (const x of there.keys()) this.named.add(x);
    for (const name of [...known, ...(this.cache?.names() ?? []), ...this.lists.map((x) => x.name)]) if (LIST.test(name) && !there.has(name)) late.add(name), there.set(name, { name, at: this.now() });
    this.lists = [];
    this.damaged = [];
    this.remembered = [];
    const remember = (name: string) => {
      const bytes = this.cache?.last(name);
      try {
        if (!bytes) return;
        const b = openList(this.key, name, bytes);
        this.remembered.push({ name, b });
        this.names(b);
      } catch {
        this.cache?.drop(name);
      }
    };
    for (const e of [...there.values()].sort((a, b) => (a.name < b.name ? 1 : -1))) {
      let b: Backup | undefined;
      const had = late.has(e.name) ? undefined : this.cache?.get(e);
      try {
        if (had) b = openList(this.key, e.name, had);
      } catch (x) {
        if (x instanceof NewerError) throw x;
        this.cache?.drop(e.name);
      }
      if (!b)
        try {
          let raw: Uint8Array | undefined;
          b = await opened(this.store, e.name, (bytes) => ((raw = bytes), openList(this.key, e.name, bytes)));
          if (!b) {
            remember(e.name);
            continue;
          }
          this.fresh.add(e.name);
          if (!late.has(e.name)) this.cache?.keep(e, raw!);
        } catch (x) {
          if (!(x instanceof DamagedError)) throw x;
          if (late.has(e.name) && x.how !== "shut") await askAbsent(this.store, absentList());
          b = this.written.get(e.name);
          if (!b) {
            this.damaged.push({ ...e, how: x.how });
            remember(e.name);
            continue;
          }
          await this.putList(e.name, b);
          continue;
        }
      this.add(e.name, b);
    }
  }
  /** Is a list there under this name? One the listing left out is on the shelf from then on. */
  async met(name: string): Promise<boolean> {
    if (this.lists.some((x) => x.name === name) || this.damaged.some((x) => x.name === name)) return true;
    try {
      const there = await this.store.get(name).catch((e) => Promise.reject(shutIf(e, name)));
      if (!there) return false;
      this.add(name, await readBackup(this.store, this.key, name));
      return true;
    } catch (e) {
      if (!(e instanceof DamagedError)) throw e;
      if (e.how !== "shut") await askAbsent(this.store, absentList());
      this.damaged.push({ name, at: this.now(), how: e.how });
      return true;
    }
  }
  /** Everything sent is in the place, by its own listing or by its name: a store that says yes and keeps nothing is found out tonight. */
  async arrived(): Promise<void> {
    if (!this.sent.size) return;
    const there = new Map((await this.listed()).map((x) => [x.name, x]));
    for (const name of this.sent) {
      const e = there.get(name);
      if (e && (e.size === undefined || this.sizes.get(name)!.has(e.size))) continue;
      if (!(await isGood(this.store, this.key, name))) throw new StoreError("failed", "it didn't keep what it was given");
    }
    this.sent = new Set();
  }
  private add(name: string, b: Backup): void {
    this.lists.push({ name, b });
    this.lists.sort((x, y) => (x.name < y.name ? 1 : -1));
    this.names(b);
  }
  private names(b: Backup): void {
    for (const p of [...b.log.parts, ...[b.tables, ...b.files].flatMap((f) => f.pieces.map((piece, i) => ({ piece, sealed: f.sealed[i]! })))]) this.size(p.piece, p.sealed);
  }
  private size(name: string, n: number): void {
    const had = this.sizes.get(name);
    if (had) had.add(n);
    else this.sizes.set(name, new Set([n]));
  }
  /** How much room it takes there, as far as anything says. */
  sizeOf = (name: string): number => this.pieces.get(name)?.size ?? [...(this.sizes.get(name) ?? [])][0] ?? 0;
  /** There, and as long as it was when it was sent. */
  fits(name: string): boolean {
    const e = this.pieces.get(name);
    return Boolean(e && (e.size === undefined || !this.sizes.get(name) || this.sizes.get(name)!.has(e.size)));
  }
  /** A piece that is there under its name: its size when that is known to be right. */
  known(name: string, sealed: () => number): number | undefined {
    const e = this.pieces.get(name);
    if (!e) return undefined;
    const sizes = this.sizes.get(name);
    if (e.size === undefined) return sizes ? [...sizes][0] : sealed();
    // Sent by a night that was killed before its list: nothing says how long it has to be but the piece itself.
    return sizes?.has(e.size) || sealed() === e.size ? e.size : undefined;
  }
  async put(name: string, bytes: Uint8Array): Promise<void> {
    // One that a list there names already is only sent again: the first was somebody's, and may be on its way still.
    const anew = !this.pieces.has(name) && !this.sizes.has(name);
    await this.store.put(name, bytes);
    if (anew) this.own.add(name);
    this.named.delete(name); // from here on what is there is what we sent
    this.read.delete(name);
    this.pieces.set(name, { name, at: this.now(), size: bytes.length });
    this.puts++;
    this.size(name, bytes.length);
    this.fresh.add(name);
    this.sent.add(name);
  }
  /** Put where something was wrong before, and read back at once: what still isn't right isn't taken for good. */
  async putAgain(name: string, bytes: Uint8Array): Promise<Wrong | undefined> {
    await this.put(name, bytes);
    const how = await wrongWith(readPiece(this.store, this.key, name));
    if (how) this.fresh.delete(name), this.sent.delete(name);
    else this.read.add(name);
    return how;
  }
  /** These bytes as a piece there: one that is there and good, or sent now (`sent`). `bad`: known not to be good. */
  async keep(plain: Uint8Array, bad: Record<string, unknown>, first = pieceName(this.key, plain)): Promise<{ piece: string; sealed: number; sent: boolean }> {
    const names = namesOf(this.key, first);
    for (const piece of names) {
      const size = bad[piece] ? undefined : this.known(piece, () => seal(this.key, piece, plain).length);
      if (size !== undefined) return { piece, sealed: size, sent: false };
    }
    let no: unknown;
    for (const piece of names) {
      const bytes = seal(this.key, piece, plain);
      try {
        // It can't be written over, or can't be read all the same: beside it then.
        if (!bad[piece]) await this.put(piece, bytes);
        else if (await this.putAgain(piece, bytes)) continue;
      } catch (e) {
        no = e;
        if (isLocked(e)) continue;
        throw e;
      }
      delete bad[piece];
      return { piece, sealed: bytes.length, sent: true };
    }
    throw no ?? new StoreError("failed", "it doesn't give back what it was given");
  }
  async putList(name: string, b: Backup): Promise<number> {
    const bytes = seal(this.key, name, Buffer.from(JSON.stringify(b)));
    const anew = !this.lists.some((x) => x.name === name) && !this.damaged.some((x) => x.name === name) && !this.written.has(name);
    await this.store.put(name, bytes);
    if (anew) this.own.add(name);
    this.named.delete(name);
    this.lists = this.lists.filter((x) => x.name !== name);
    this.damaged = this.damaged.filter((x) => x.name !== name);
    this.add(name, b);
    this.written.set(name, b);
    this.fresh.add(name);
    return bytes.length;
  }
  async del(name: string): Promise<void> {
    await this.store.del(name);
    this.named.delete(name);
    this.pieces.delete(name);
    this.puts++;
    this.sent.delete(name);
    this.own.drop(name);
    this.lists = this.lists.filter((x) => x.name !== name);
    this.damaged = this.damaged.filter((x) => x.name !== name);
    this.cache?.drop(name);
  }
}
const rowLine = (r: LogRow) => lineOf(r[0], r[1], r[4], r[5]);
/** What a home says it still waits for, as a backup names what it has: whoever asks what a backup needs asks both. */
const waitsFor = (left: LeftOut | undefined): Named => ({ log: { parts: (left?.missing ?? []).flatMap((m) => m.parts ?? []) }, files: (left?.files ?? []).flatMap((x) => x.part ?? []), tables: { pieces: [] }, words: (left?.missing ?? []).flatMap((m) => m.words ?? []) });
type Named = { log: { parts: { piece: string }[] }; files: { pieces: string[] }[]; tables: { pieces: string[] } } & Pick<Backup, "words" | "told">;
const piecesOf = (b: Named): string[] => [...b.log.parts.map((p) => p.piece), ...b.files.flatMap((f) => f.pieces), ...b.tables.pieces];
const namedIn = (b: Named): string[] => [...(b.words ?? []).map((x) => x[1]), ...(b.told ?? [])];
/** Every file there without which this backup isn't whole, itself first. */
export const filesOf = (shelf: Shelf, x: { name: string; b: Named }): string[] => [x.name, ...piecesOf(x.b), ...[FORGETS, ...namedIn(x.b)].flatMap((e) => shelf.words(e))];
const logOf = (b: Backup): string[] => b.log.parts.map((p) => p.piece);
export const isPast = (b: Backup, log: Pick<BackupSource["log"], "line">) => b.log.events === 0 || log.line(b.log.events) === b.log.last;
/** The Log's small tables, as a person is told of them. */
export const TABLES = "ducter.db";
/** How far the Log of one is that of the other, as far as their lists tell: homes of one beginning can have gone different ways since. */
export const sharedTo = (a: Backup, b: Backup): number => (a === b ? a.log.events : (a.log.parts.filter((p, i) => a.log.parts.slice(0, i + 1).every((q, j) => q.piece === b.log.parts[j]?.piece)).at(-1)?.to ?? 0));
/** Whose small tables a backup comes back with, the first that can be read: its own, or the last ones before them. Digests are never changed, so what is missing then is only the newest. */
export const tablesFor = (lists: Listed[], of: Backup): Backup[] =>
  lists.map((x) => x.b).filter((b) => b.tables.pieces.length && (b === of || (b.n < of.n && b.log.events <= of.log.events && (b.writer === of.writer || b.log.parts[0]?.piece === of.log.parts[0]?.piece))));

/** Another night's piece of the same stretch, for one that went bad. Only of the same writer, and while its Log only grew: after a power cut the same numbers can be other entries. */
export function standIns(lists: Listed[], of: Backup, p: LogPart): (LogPart & { holes: Stretch[] })[] {
  const his = lists.filter((x) => x.b.writer === of.writer).sort((a, b) => a.b.n - b.b.n);
  const grew = (x: Backup) => {
    const between = his.filter(({ b }) => b.n >= Math.min(x.n, of.n) && b.n <= Math.max(x.n, of.n));
    return between.every(({ b }, i) => !i || b.log.events >= between[i - 1]!.b.log.events);
  };
  const all = his.filter(({ b }) => b.n !== of.n && grew(b)).flatMap(({ b }) => b.log.parts.filter((q) => q.from === p.from && q.piece !== p.piece).map((q) => ({ ...q, holes: within(b.log.holes, p.from, Math.min(q.to, p.to)) })));
  const has = (q: (typeof all)[number]) => Math.min(q.to, p.to) - countOf(q.holes);
  return [...new Map(all.map((q) => [q.piece, q])).values()].sort((x, y) => has(y) - has(x));
}

// ---------- what can be forgotten ----------
//
// What was forgotten is a list that only grows (`Forget`), here and there. Whatever lies there says which of them it is after;
// before anything of it is used or left there, the others are done to it.

/** One entry's words there (`entryOf`), or a digest's, after all that was forgotten. Undefined: not there, can't be read, or nothing of it is left. */
export async function apartThere(shelf: Shelf, entry: string): Promise<Apart | undefined> {
  const now = new Date(shelf.now()).toISOString();
  let got: Apart | undefined;
  for (const x of shelf.words(entry)) {
    const a = await apartIn(shelf, x).catch((e) => (e instanceof DamagedError ? undefined : Promise.reject(e)));
    // It comes once somebody knows what else was forgotten.
    const is = a && !shelf.unsure && leftOf(a, shelf.forgets, now);
    if (is && (!got || is.body.length < got.body.length)) got = is;
  }
  return got;
}
/** This home's own words as they go to the place: after all that was forgotten, whoever said it (`Shelf.forgets`). The home itself isn't touched. */
export function ownWords(shelf: Shelf, source: BackupSource): Forgettable | undefined {
  const c = source.log.words?.();
  if (!c) return undefined;
  const forgets = [...c.forgets, ...shelf.forgets.filter((f) => !c.forgets.some((x) => x.id === f.id))].sort((a, b) => (a.id < b.id ? -1 : 1));
  const [now, done, known] = [new Date(shelf.now()).toISOString(), forgets.map((f) => f.id), forgets.filter((f) => f.until !== UNREAD)];
  const after = <T extends Apart>(all: T[]) => all.flatMap((a) => ((x) => (x ? [{ ...a, ...x, done }] : []))(leftOf(a, known, now)));
  return { ...c, now: after(c.now), told: after(c.told), forgets };
}
/** What the place knows to be forgotten and this home still has: it was put back as it was before that. Only the person says it again here. */
export function backAgain(shelf: Shelf, source: BackupSource): { forgets: Forget[]; at: string[] } {
  const c = source.log.words?.();
  const now = new Date(shelf.now()).toISOString();
  const more = shelf.forgets.filter((f) => f.until !== UNREAD && !c?.forgets.some((x) => x.id === f.id));
  const at = [...(c?.now ?? []), ...(c?.told ?? [])].filter((a) => leftOf(a, more, now)?.body !== a.body).map((a) => a.ts);
  return { forgets: at.length ? more : [], at: at.sort() };
}
/** Everything there after all that was forgotten: this home's own as it goes there now, and the rest changed, or gone. False: something is there still that isn't. */
export async function forget(o: Work & { later?: Later; /** The place may show less than there is, or have a piece whole elsewhere that is bad here: a drive's folder, or one that may be. */ hides?: boolean; /** Whether these words may go, which lie under `to` as well (backup-up.ts `Leaves.words`). Absent: they may. */ mayGo?: (x: string, to: string | undefined, forgotten: boolean) => boolean }): Promise<boolean> {
  const { shelf, source, seen } = o;
  const c = ownWords(shelf, source);
  if (!c) return true;
  const { key } = shelf;
  const now = new Date(shelf.now()).toISOString();
  const own = new Map(apartOf(key, c).map(([x]) => [x.split("/")[1]!, namesOf(key, x)]));
  const after = afterOf(key, c.forgets.map((f) => f.id));
  // What goes is maybe the last good one: the other counts once it was read back tonight. That it was sent, or its size, says nothing.
  const isThere = async (names: string[]): Promise<string | undefined> => {
    for (const y of names) {
      if (!shelf.fits(y) || seen.bad[y]) continue;
      const how = shelf.read.has(y) ? undefined : await wrongWith(readPiece(shelf.store, key, y));
      if (!how) return shelf.fresh.add(y), shelf.read.add(y), y;
      note(seen, y, how, o.now);
    }
    return undefined;
  };
  let all = !shelf.unsure;
  // What stands for another's words is another's as well: a list that isn't to be seen here may need it.
  /** `to`: what stands for it from now on, read back whole tonight. None: all of it is forgotten. */
  const drop = async (x: string, to?: string, ...by: string[]) => {
    // Every other entry's words get a new name with each forget (`afterOf`). Where that takes time to leave this computer, only what nothing stands for goes at once.
    if (o.mayGo) {
      // One that can't be read here is not known to have anything forgotten in it, and in the cloud it may be the only one that is whole.
      let shut = false; // nor can one with bad bytes be told to hold nothing forgotten: whole elsewhere, it opens there
      const was = to ? await apartIn(shelf, x).catch((e) => (e instanceof DamagedError ? void (shut = true) : Promise.reject(e))) : undefined;
      const forgotten = !to || (was !== undefined && leftOf(was, by.length ? c.forgets.filter((f) => f.until !== UNREAD) : c.forgets, now)?.body !== was.body); // a note nobody can read may be about any words but this home's own
      if (!o.mayGo(x, to, forgotten)) return void (all &&= !shut && !forgotten); // what was forgotten is in it, or may be
    }
    if (!shelf.own.has(x)) shelf.own.drop(...(to ? [to] : []), ...by);
    all = (await gone(shelf, x, o.later)) && all;
    await o.rest?.();
  };
  for (const x of [...shelf.pieces.keys()].filter((x) => x.startsWith("f/"))) {
    const [, entry, name] = x.split("/") as [string, string, string];
    if (entry === FORGETS) continue; // it holds for as long as the place is there, also one that can't be read
    const mine = own.get(entry);
    if (mine) {
      if (mine.includes(x)) continue;
      const good = await isThere(mine);
      if (good) await drop(x, good, ...mine);
      else all = false;
    } else if (!name.startsWith(after))
      try {
        const is = leftOf(await apartIn(shelf, x), c.forgets, now);
        const to = is && apartName(key, is);
        if (to === x) continue;
        if (is && !(await isGood(shelf.store, key, (await shelf.keep(bytesOf(is), seen.bad, to)).piece))) {
          all = false;
          continue;
        }
        await drop(x, to);
      } catch (e) {
        if (!(e instanceof DamagedError)) throw e;
        note(seen, x, e.how, o.now);
        // Whose words, and which, nobody can tell: it stays. Spoilt for good it says nothing to anybody, but a drive may have it whole elsewhere; read again one day, it is changed that night.
        if (e.how === "shut" || o.hides || !lostFor(seen, x)) all = false;
      }
  }
  return all;
}
/** Rows with their words again, and what each of those is after (`done`). What isn't there, or can't be read, stays out: it is as missing as a stretch that is. */
export async function withWords(shelf: Shelf, rows: LogRow[]): Promise<{ rows: LogRow[]; out: LogRow[]; done: Map<number, string[]> }> {
  const out: LogRow[] = [];
  const done = new Map<number, string[]>();
  const all: LogRow[] = [];
  for (const r of rows) {
    const got = r[6] === "" ? await apartThere(shelf, entryOf(shelf.key, rowLine(r))) : undefined;
    if (r[6] === "" && !got) out.push(r);
    else got && done.set(r[0], got.done), all.push(got ? [r[0], r[1], r[2], r[3], r[4], r[5], got.body, r[7]] : r);
  }
  return { rows: all, out, done };
}

/** What of these lies between the two. */
export const within = (all: Stretch[] | undefined, from: number, to: number): Stretch[] => (all ?? []).flatMap((x) => (x.from > to || x.to < from ? [] : [{ from: Math.max(x.from, from), to: Math.min(x.to, to) }]));
const countOf = (all: Stretch[]) => all.reduce((n, x) => n + x.to - x.from + 1, 0);

/** What each backup lacks, as the place stands and as it was made: `missing` entries of the Log, `without` files, `older` ones it has only as they were at another time or in parts of several. `broken`: nothing of its Log can come back; `shut`: some of that can't be read just now, so nobody knows. Only what doesn't look right is read. */
export async function whole(shelf: Shelf, had: Forget[] = []): Promise<{ name: string; b: Backup; broken: boolean; shut: boolean; missing: number; without: string[]; older: string[] }[]> {
  const asked = new Map<string, Promise<Wrong | undefined>>();
  const good = async (name: string) => {
    if (shelf.fits(name)) return true;
    if (!asked.has(name)) asked.set(name, wrongWith(readPiece(shelf.store, shelf.key, name)));
    return !(await asked.get(name)!);
  };
  const all = async (names: string[]) => {
    for (const n of names) if (!(await good(n))) return false;
    return true;
  };
  await shelf.learn(had);
  // While something that was forgotten can't be read, only the words themselves tell whether they would come.
  const comes = new Map<string, Promise<unknown>>();
  const has = async (e: string) => (shelf.unsure ? Boolean(await (comes.get(e) ?? comes.set(e, apartThere(shelf, e)).get(e))) : shelf.words(e).length > 0);
  const out = [];
  for (const { name, b } of shelf.lists) {
    const gone: string[] = [];
    for (const f of b.files) if (!(await all(f.pieces))) gone.push(f.path);
    let from: Backup | undefined;
    for (const x of tablesFor(shelf.lists, b)) if (await all(x.tables.pieces)) { from = x; break; }
    const { without, older } = lacksNow(b, gone, from);
    const lost: Stretch[] = [];
    for (const p of b.log.parts) {
      let to = p.from - 1;
      let holes: Stretch[] = []; // of the one it comes from: another night's can still have what this one had lost
      if (await good(p.piece)) (to = p.to), (holes = within(b.log.holes, p.from, to));
      else
        for (const q of standIns(shelf.lists, b, p))
          if (await good(q.piece)) {
            to = Math.min(q.to, p.to); // the first that is good holds the most
            holes = q.holes;
            break;
          }
      if (to < p.to) lost.push({ from: to + 1, to: p.to });
      lost.push(...holes);
    }
    for (const [seq, e] of b.words ?? []) if (!within(lost, seq, seq).length && !(await has(e))) lost.push({ from: seq, to: seq });
    const missing = countOf(lost);
    let shut = false;
    for (const p of b.log.parts) shut ||= (await asked.get(p.piece)) === "shut";
    out.push({ name, b, broken: b.log.events > 0 && missing >= b.log.events, shut, missing, without, older: older.map((x) => x.path) });
  }
  return out;
}
/**
 * What a backup is less than its home should have been, by its own word: what it couldn't read itself, and what that home had come
 * back without. The one place that says it: what is offered, what comes back and what is written down there all ask here.
 */
export function lacksOf(b: Backup): { without: string[]; older: { path: string; at?: string; torn?: true }[]; damaged: boolean } {
  const unread = (b.skipped ?? []).filter((p) => !b.files.some((f) => isIn(f.path, p)));
  const without = [...new Set([...(b.left?.files ?? []).map((x) => x.path), ...unread])];
  const own = b.files.flatMap((f) => (f.asOf || f.torn ? [{ path: f.path, ...(f.asOf ? { at: f.asOf } : {}), ...(f.torn ? { torn: true as const } : {}) }] : []));
  const before = (b.left?.older ?? []).filter((x) => (x.path === TABLES || b.files.some((f) => f.path === x.path)) && !own.some((y) => y.path === x.path));
  return { without, older: [...own, ...before].filter((x) => !without.includes(x.path)), damaged: Boolean(b.left?.damaged) };
}
/** The same as the place stands: `gone` of its files aren't whole there, and its small tables are `from` that night's. What is offered and what is written down in the home that came back are both this. */
export function lacksNow(b: Backup, gone: string[], from: Backup | undefined): Omit<ReturnType<typeof lacksOf>, "damaged"> {
  const was = lacksOf(b);
  const without = [...new Set([...was.without, ...gone, ...(!from && b.tables.pieces.length ? [TABLES] : [])])];
  const older = from && from !== b ? [...was.older.filter((x) => x.path !== TABLES), { path: TABLES, at: from.at }] : was.older;
  return { without, older: older.filter((x) => !without.includes(x.path)) };
}
/** `p`: a file, a folder ("folder/"), or a link whose end isn't there now, so nobody knows which. */
const isIn = (path: string, p: string) => path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`);

export type BackupResult =
  | { ok: true; name: string; backup: Backup; sent: number; pieces: number; /** Files the one before had, and that aren't here any more. `of`: how many it had. */ away: { paths: string[]; of: number } }
  /** Another Ducter with the same key goes on there. Nothing was written. */
  | { ok: false; error: "another"; backup: Backup };

export interface Work {
  shelf: Shelf;
  source: BackupSource;
  now: number;
  /** Known to be damaged there: they don't count as sent. */
  seen: Seen;
  pieceBytes?: number;
  /** Waited for after each thing. */
  rest?: () => Promise<void>;
  /** `done` of `size` bytes looked through. */
  said?: (done: number, size: number) => void;
}

/** When a Ducter began in a place: the highest number there, and the time. Both, as the place's listing can be late. */
export interface Began {
  n: number;
  at: number;
  /** Who made the folder's key, for this very place: under that name nothing older can turn up there. Whoever arrives has another name. */
  by?: string;
}
/** Another Ducter's newest one, when it was made since this one began there. */
export async function anotherAt(newestFirst: string[], open: (name: string) => Backup | undefined | Promise<Backup | undefined>, me: { writer: string; began?: Began; now: number }, line: BackupSource["log"]["line"]): Promise<Backup | undefined> {
  // A clock that was ahead when it began says nothing about when that was.
  const began = me.began && me.began.at <= me.now ? me.began.at : -Infinity;
  for (const name of newestFirst) {
    if (writerOf(name) === me.writer || numberOf(name) <= (me.began?.n ?? 0)) return undefined;
    const b = await open(name);
    if (b) return isPast(b, { line }) || Date.parse(b.at) <= began ? undefined : b;
  }
  return undefined;
}

/** One backup. Killed anywhere, the next one finds the pieces already there. It goes on from the newest that is this Log's own past. `last`: the last name written here, should the place's listing be late. */
export async function writeBackup(o: Work & { writer: string; began?: Began; last?: string }): Promise<BackupResult> {
  const { shelf, source, seen } = o;
  const { key } = shelf;
  const most = o.pieceBytes ?? PIECE_BYTES;
  const other = await anotherAt(shelf.lists.map((x) => x.name), (name) => shelf.lists.find((x) => x.name === name)!.b, o, source.log.line);
  if (other) return { ok: false, error: "another", backup: other };
  const { b: before } = shelf.lists.find((x) => isPast(x.b, source.log)) ?? {};

  const doubt: Record<string, unknown> = { ...seen.bad, ...seen.shut };
  const good = (name: string) => shelf.fits(name) && !doubt[name];
  let sent = 0;
  let pieces = 0;
  let done = 0;
  const all = source.log.size + source.size;
  const did = (bytes: number) => o.said?.(Math.min((done += bytes), all), all);
  const keep = async (plain: Uint8Array, as?: string): Promise<{ piece: string; sealed: number }> => {
    const { piece, sealed, sent: now } = await shelf.keep(plain, doubt, as);
    if (now) (sent += sealed), pieces++;
    did(0);
    await o.rest?.();
    return { piece, sealed };
  };
  const once = async (f: SourceFile): Promise<{ part: FilePart; same: boolean }> => {
    const part: FilePart = { path: f.path, size: 0, ...(f.stamp ? { stamp: f.stamp } : {}), ...(f.saved ? { saved: true } : {}), ...(f.time ? { time: f.time } : {}), ...(f.run ? { run: f.run } : {}), pieces: [], sealed: [] };
    let same = false;
    try {
      for (let b: Uint8Array | undefined; !b || b.length === most; ) {
        b = await f.read(part.size, most);
        if (b.length < most) same = f.same?.() ?? true;
        if (!b.length) break;
        const { piece, sealed } = await keep(b);
        part.pieces.push(piece);
        part.sealed.push(sealed);
        part.size += b.length;
      }
    } finally {
      if (!same) f.same?.();
    }
    return { part, same };
  };
  /** `torn`: written to while it was read, and no copy of one moment could be made. Undefined: so it was the last time, and it isn't sent for that again. */
  const file = async (f: SourceFile, was?: FilePart): Promise<FilePart | undefined> => {
    const got = was?.moves && f.still ? undefined : await once(f);
    if (got?.same) return got.part;
    const copy = await f.still?.(once);
    return copy ? { ...copy.part, moves: true } : got && { ...got.part, torn: true, moves: true };
  };

  const { seq: head, tables } = source.log.head();
  const can = ownWords(shelf, source);
  // Before the list that names them, and what was forgotten before all else.
  for (const [name, bytes] of apartOf(key, can)) await keep(bytes, name);
  const words = (can?.now ?? []).filter((w) => w.seq <= head).map((w): [number, string, string] => [w.seq, entryOf(key, w.entry), w.entry]);
  const told = (can?.told ?? []).map((t) => entryOf(key, t.entry));
  const holes = (source.log.holes?.() ?? []).filter((x) => x.from <= head);
  const parts: LogPart[] = [];
  const logShare = source.log.size / Math.max(1, head);
  /** One piece from `from`: up to `to` when its ends are already set, else until it is full. */
  const cut = async (from: number, to?: number): Promise<LogPart> => {
    const { lines, size, last } = linesOf(source.log.rows, from, to ?? head, to === undefined ? most : Infinity);
    return { from, to: last, ...(await keep(Buffer.from(lines.join("\n")))), size, ...(to !== undefined || size >= most ? { full: true } : {}) };
  };
  for (const p of before?.log.parts ?? []) {
    if (!p.full) break;
    // A hole that was filled since, or that this Log came back with: it is made from here again.
    const holed = (of: Stretch[] | undefined) => JSON.stringify(within(of, p.from, p.to));
    parts.push(good(p.piece) && holed(holes) === holed(before!.log.holes) ? p : await cut(p.from, p.to));
    did((p.to - p.from + 1) * logShare);
  }
  for (let from = (parts.at(-1)?.to ?? 0) + 1; from <= head; from = parts.at(-1)!.to + 1) {
    parts.push(await cut(from));
    did((parts.at(-1)!.to - from + 1) * logShare);
  }

  const known = new Map(before?.files.map((f) => [f.path, f]));
  const files = new Map<string, FilePart>();
  const skipped: string[] = [];
  /** As it last was, if that is still there: also when it can't be read there just now, as nobody has it better. */
  const asItWas = (was: FilePart | undefined) => was && was.pieces.every((p) => shelf.fits(p) && !seen.bad[p]) && !files.has(was.path) && files.set(was.path, { ...was, asOf: was.asOf ?? before!.at });
  for (const f of source.files()) {
    const was = known.get(f.path);
    try {
      const is = was && f.stamp && was.stamp === f.stamp && !was.torn && was.pieces.every(good) ? { ...was, asOf: undefined } : await file(f, was);
      if (is && !is.torn) files.set(f.path, is);
      else skipped.push(f.path), asItWas(was) || (is && files.set(f.path, is)); // better than nothing, and it is said
    } catch (e) {
      if (e instanceof UnreadError) skipped.push(f.path), asItWas(was);
      else if (!(e instanceof GoneError)) throw e; // taken away while it was read: as if it had been a moment before
    }
    did(f.size);
  }
  for (const p of source.unread?.() ?? []) {
    skipped.push(p);
    for (const was of known.values()) if (isIn(was.path, p)) asItWas(was);
  }

  const { part: small } = await once(tables); // a copy of our own: nobody writes it
  const bytes = [...files.values(), small, ...parts].reduce((n, x) => n + x.size, 0);
  // Never over another one, whatever the listing left out; and what it names is needed too.
  let n = Math.max(0, ...[...shelf.lists, ...shelf.damaged].map((x) => numberOf(x.name)), o.last && LIST.test(o.last) ? numberOf(o.last) : 0) + 1;
  while (await shelf.met(backupName(n, o.writer))) n++;
  await shelf.arrived();
  const backup: Backup = { v: 1, n, at: new Date(o.now).toISOString(), writer: o.writer, about: source.about, bytes, tables: small, log: { events: head, ...(source.log.file ? { file: source.log.file } : {}), last: source.log.line(head) ?? "", parts, ...(holes.length ? { holes } : {}) }, files: [...files.values()], ...((x) => (x?.length ? { empty: x } : {}))(source.empty?.()), ...(words.length ? { words } : {}), ...(told.length ? { told } : {}), ...(skipped.length ? { skipped } : {}), ...(source.left ? { left: source.left } : {}) };
  const name = backupName(n, o.writer);
  // The first one here, with a key that was in use before: the place may not show yet what is there, and any of these pieces may be an older backup's. They stay.
  if (o.began?.by !== o.writer && !shelf.own.names().some((x) => LIST.test(x))) shelf.own.drop(...shelf.own.names());
  sent += await shelf.putList(name, backup);
  // Good only once the place gives it back by its name.
  if (!(await opened(shelf.store, name, (bytes) => openList(key, name, bytes)).catch((e) => (e instanceof DamagedError ? undefined : Promise.reject(e))))) throw new StoreError("failed", "it didn't keep the backup's own list");
  const away = [...known.keys()].filter((p) => !files.has(p) && ![...skipped, ...(source.left?.files.map((x) => x.path) ?? [])].some((x) => isIn(p, x)));
  return { ok: true, name, backup, sent, pieces, away: { paths: away, of: known.size } };
}

/** Rows as a piece holds them, from `from` to `to` or until `most` bytes are there. */
function linesOf(rows: BackupSource["log"]["rows"], from: number, to: number, most: number): { lines: string[]; size: number; last: number } {
  const lines: string[] = [];
  let size = 0;
  let at = from;
  while (at <= to && size < most) {
    const got = rows(at, 200);
    if (!got.length || got[0]![0] !== at) throw new Error("the Log has a hole"); // never sent as if it were whole
    for (const r of got) {
      if (r[0] > to || size >= most) break;
      const line = JSON.stringify(r);
      lines.push(line);
      size += Buffer.byteLength(line) + 1;
      at = r[0] + 1;
    }
  }
  return { lines, size, last: at - 1 };
}

// ---------- reading back ----------

/** Every piece is read again within this many days, oldest reading first (backups that run once a day: 30 with room to spare). */
export const READ_DAYS = 25;
/** Seen damaged on this many different days, it stays so. */
export const BAD_DAYS = 3;
/** So long a night asks again for what couldn't be read before. */
const SHUT_MS = 5 * 60_000;
/** A request costs something too, however small the piece. */
const ASK = 50_000;
/** What was read back, on this computer. Lost, it begins again. */
export interface Seen {
  /** The last time a night's share was read to its end. */
  at?: number;
  /** When each was last read back and was right. Below zero: it was only sent, then, and nobody has read it since. */
  read: Record<string, number>;
  /** Damaged in the place or not there, and not to be mended from here so far: for how long by now. */
  bad: Record<string, Wait>;
  /** There, and it couldn't be read, while others could: the same. Nobody knows yet whether it is good. */
  shut?: Record<string, Wait>;
  /** Locks that were replaced, in a drive's folder: how long they stay. */
  going?: Record<string, Wait>;
  /** The time for whatever deletes (`clockOf`): the last night's, its day, and the latest it can be on that day. */
  clock?: { at: number; day: string; most: number };
  /** The backups that were there at the last look. */
  lists?: string[];
  /** Backups there that nobody could ever read, and that are taken for lost by now: what was written before that may be theirs. */
  blind?: string[];
  /** When each of the lists there was made that this Ducter has opened once: its file's own time is when it was last written. */
  made?: Record<string, string>;
  /** Lists that went from sight and not by this Ducter's hand: the days it was seen so. `told`: since when they are said to be gone. */
  away?: Record<string, { at: string; days: string[]; told?: number }>;
}
/** A place that shows less than it holds (a drive still fetching, a listing that is late) looks like one that lost it. */
export const HIDDEN = { days: 30, nights: 7, step: 5 };
/** How long something has gone on, in nights seen and in time: counted from look to look, and never more than some days at once, as a clock that jumps isn't time that went by. */
export interface Wait {
  at: number;
  went: number;
  nights: number;
  day: string;
}
export const waited = (w: Wait | undefined, now: number): Wait => ({ at: now, went: w ? w.went + Math.min(Math.max(0, now - w.at), HIDDEN.step * DAY) : 0, nights: (w?.nights ?? 0) + Number(w?.day !== dayOf(now)), day: dayOf(now) });
/**
 * The one clock of all that deletes: never later than now, and never more than some days later than the last night's, so a night
 * with a clock that jumped can't take what only time may.
 */
export function clockOf(seen: Seen, now: number): number {
  const c = seen.clock;
  const most = !c ? now + DAY : c.day === dayOf(now) ? c.most : c.at + HIDDEN.step * DAY;
  seen.clock = { at: Math.min(now, most), day: dayOf(now), most };
  return seen.clock.at;
}
/** One name that isn't right, as `how` says, once more tonight. */
function note(seen: Seen, name: string, how: Wrong, now: number): void {
  if (how === "shut") return void ((seen.shut ??= {})[name] = waited(seen.shut?.[name], now));
  delete seen.shut?.[name];
  seen.bad[name] = waited(seen.bad[name], now);
}
export const firstSeen = (now: number): Wait => waited(undefined, now);
const well = (seen: Seen, name: string) => (delete seen.bad[name], delete seen.shut?.[name]);
/** A name that isn't right counts as lost: what was read and is wrong, after three days; what couldn't be read at all, after a month (HIDDEN). */
export const lostFor = (seen: Seen, name: string): boolean => (seen.bad[name]?.nights ?? 0) >= BAD_DAYS || ((w) => Boolean(w && w.nights >= HIDDEN.nights && w.went >= HIDDEN.days * DAY))(seen.shut?.[name]);
/** Tonight's look at the place: which backups went from sight, and not by this home's hand. */
function look(seen: Seen, shelf: Shelf, now: number): void {
  const there = new Set([...shelf.lists, ...shelf.damaged].map((x) => x.name));
  const away = { ...seen.away };
  for (const x of seen.lists ?? []) if (!there.has(x) && seen.made?.[x]) away[x] ??= { at: seen.made[x], days: [] };
  for (const x of Object.keys(away)) if (there.has(x)) delete away[x];
    else if (!away[x]!.days.includes(dayOf(now))) away[x] = { ...away[x]!, days: [...away[x]!.days, dayOf(now)].slice(-BAD_DAYS) };
  seen.away = away;
  seen.made = Object.fromEntries([...shelf.lists.map((x) => [x.name, x.b.at]), ...shelf.damaged.flatMap((x) => (seen.made?.[x.name] ? [[x.name, seen.made[x.name]]] : []))]);
  seen.lists = Object.keys(seen.made ?? {});
}
export const newSeen = (): Seen => ({ read: {}, bad: {} });

/** Some of what the lists name is read back, what came longest ago first; whatever doesn't look right or was bad before, always. A bad one is made again from here when the same bytes are still here. */
export async function check(o: Work & { save?: () => void }): Promise<{ read: number; mended: number }> {
  const { shelf, source, seen, now } = o;
  const most = o.pieceBytes ?? PIECE_BYTES;
  let mended = 0;
  for (const e of shelf.damaged) note(seen, e.name, e.how, now);

  interface Item {
    name: string;
    cost: number;
    log?: boolean;
    parts: LogPart[];
    files: { path: string; i: number }[];
  }
  const items = new Map<string, Item>();
  const item = (name: string, sealed: number) => items.get(name) ?? items.set(name, { name, cost: sealed + ASK, parts: [], files: [] }).get(name)!;
  for (const { name, b } of shelf.lists) {
    item(name, 0).log = true;
    for (const p of b.log.parts) {
      const it = item(p.piece, p.sealed);
      it.log = true;
      if (!it.parts.some((x) => x.from === p.from && x.to === p.to)) it.parts.push(p);
    }
    for (const x of [FORGETS, ...namedIn(b)].flatMap((e) => shelf.words(e))) item(x, shelf.pieces.get(x)?.size ?? 0).log = true;
    for (const f of [b.tables, ...b.files]) f.pieces.forEach((p, i) => ((it) => it.files.some((x) => x.path === f.path && x.i === i) || it.files.push({ path: f.path, i }))(item(p, f.sealed[i]!)));
  }
  for (const name of Object.keys(seen.read)) if (!items.has(name)) delete seen.read[name];
  // One that no list names now may be needed again: then it is sent, not trusted.
  for (const name of Object.keys({ ...seen.bad, ...seen.shut })) if (!items.has(name) && !shelf.pieces.has(name) && !shelf.damaged.some((x) => x.name === name)) well(seen, name);
  // Sent isn't read: what this night put there is read back before what was read once already.
  for (const name of shelf.fresh) if (items.has(name)) shelf.read.has(name) || LIST.test(name) /* read to be here at all */ ? ((seen.read[name] = now), well(seen, name)) : (seen.read[name] = -now);

  let sources: Map<string, SourceFile> | undefined;
  const remake = async (it: Item): Promise<Uint8Array | undefined> => {
    if (it.name.startsWith("f/")) return apartOf(shelf.key, ownWords(shelf, source)).find(([x]) => namesOf(shelf.key, x).includes(it.name))?.[1];
    const same = (b: Uint8Array) => namesOf(shelf.key, pieceName(shelf.key, b)).includes(it.name) ? b : undefined;
    for (const p of it.parts)
      try {
        const got = same(Buffer.from(linesOf(source.log.rows, p.from, p.to, Infinity).lines.join("\n")));
        if (got) return got;
      } catch {} // this Log doesn't go that far
    for (const { path, i } of it.files)
      try {
        const f = (sources ??= new Map([...source.files()].map((x) => [x.path, x]))).get(path);
        const got = f && same(await f.read(i * most, most).finally(() => f.same?.()));
        if (got) return got;
      } catch (e) {
        if (!(e instanceof UnreadError || e instanceof GoneError)) throw e;
      }
    return undefined;
  };

  const last = (it: Item) => ((t) => (t > now ? 0 : t))(Math.abs(seen.read[it.name] ?? 0));
  const wasRead = (it: Item) => (seen.read[it.name] ?? 0) > 0;
  const must = (it: Item) => Boolean(seen.bad[it.name] || (!LIST.test(it.name) && !shelf.fits(it.name)));
  const all = [...items.values()].filter((it) => !(LIST.test(it.name) ? shelf.fresh : shelf.read).has(it.name) || must(it));
  const due = all.filter((it) => !seen.shut?.[it.name]).sort((a, b) => Number(must(b)) - Number(must(a)) || last(a) - last(b) || Number(Boolean(b.log)) - Number(Boolean(a.log)));
  const closed = all.filter((it) => seen.shut?.[it.name]).sort((a, b) => seen.shut![a.name]!.at - seen.shut![b.name]!.at);
  let read = 0;
  const readBack = async (it: Item): Promise<void> => {
    read++;
    const list = shelf.lists.find((x) => x.name === it.name);
    const how = await wrongWith(list ? readBackup(shelf.store, shelf.key, it.name) : readPiece(shelf.store, shelf.key, it.name));
    if (how)
      try {
        const plain = list ? undefined : await remake(it);
        if (list) await shelf.putList(it.name, list.b);
        else if (plain) {
          const still = await shelf.putAgain(it.name, seal(shelf.key, it.name, plain));
          if (still) return note(seen, it.name, still, now);
        }
        else return note(seen, it.name, how, now);
        mended++;
      } catch (e) {
        // A bucket's lock keeps it as it is, and tonight's backup names good bytes beside it; or this one name takes nothing.
        if (!isLocked(e) && !(e instanceof StoreError && e.one)) throw e;
        return note(seen, it.name, how, now);
      }
    shelf.fresh.add(it.name), shelf.read.add(it.name);
    seen.read[it.name] = now;
    well(seen, it.name);
  };
  const days = seen.at === undefined || seen.at > now ? 1 : (now - seen.at) / DAY;
  const share = [...items.values()].reduce((n, x) => n + x.cost, 0) * Math.min(1, days / READ_DAYS);
  const next = async (it: Item) => {
    try {
      await readBack(it);
    } finally {
      if (read % 64 === 0 || seen.shut?.[it.name]?.at === now) o.save?.(); // what this night learned isn't lost with it
    }
    await o.rest?.();
  };
  // What was never read back has a share of its own, so what is new each night doesn't keep the rest from its turn; and as much more as a usual night sends, so it doesn't pile up.
  const anew = Math.min(4 * (most + ASK), all.reduce((n, it) => n + (shelf.fresh.has(it.name) ? it.cost : 0), 0));
  for (const [some, much] of [[due.filter(must), 0], [due.filter((it) => !must(it) && !wasRead(it)), share + anew], [due.filter((it) => !must(it) && wasRead(it)), share]] as const) {
    let left = much;
    for (const it of some) {
      if (!must(it) && (left -= it.cost) < -it.cost) break; // the one that goes over is still read
      await next(it);
    }
  }
  const from = performance.now();
  for (const it of closed) {
    if (performance.now() - from > SHUT_MS) break; // the others the next night: the one asked longest ago comes first
    await next(it);
  }
  seen.at = now;
  o.save?.();
  return { read, mended };
}

// ---------- what leaves ----------

/** An error that means "not yet": a bucket's own lock. */
type Later = (e: unknown) => boolean;
const gone = async (shelf: Shelf, name: string, later?: Later) => {
  try {
    await shelf.del(name);
    return true;
  } catch (e) {
    if (later?.(e)) return false;
    throw e;
  }
};

/** A piece's rows: one for each number, or what is wrong with it. */
export async function rowsIn(store: PieceStore, key: BackupKey, p: LogPart): Promise<LogRow[] | Wrong> {
  try {
    const rows = (await readPiece(store, key, p.piece)).toString("utf8").split("\n").map((l) => JSON.parse(l) as LogRow);
    return rows.length === p.to - p.from + 1 && rows.every((r, i) => r[0] === p.from + i) ? rows : "damaged";
  } catch (e) {
    if (e instanceof DamagedError) return e.how;
    if (e instanceof SyntaxError) return "damaged";
    throw e;
  }
}

/** The Log's stretches in order. `rows` absent: that one can't be read, nor any other night's piece of it. `bad`: pieces that weren't right on the way, and how. */
export async function* logRows(store: PieceStore, key: BackupKey, b: Backup, lists: Listed[] = [], bad = new Map<string, Wrong>()): AsyncGenerator<{ from: number; to: number; size: number; rows?: LogRow[] }> {
  const rowsOf = async (p: LogPart): Promise<LogRow[] | undefined> => {
    const rows = await rowsIn(store, key, p);
    if (typeof rows !== "string") return rows;
    bad.set(p.piece, rows);
  };
  const isLast = (r: LogRow) => r[0] !== b.log.events || rowLine(r) === b.log.last;
  let next = 1;
  for (const p of b.log.parts) {
    if (p.from !== next || p.to < p.from) throw new DamagedError("a hole");
    next = p.to + 1;
    let rows = await rowsOf(p);
    for (const q of rows ? [] : standIns(lists, b, p)) {
      const some = (await rowsOf(q))?.slice(0, p.to - p.from + 1);
      if (some?.length && isLast(some.at(-1)!)) {
        rows = some;
        break;
      }
    }
    const to = rows ? rows.at(-1)![0] : p.from - 1;
    if (rows) yield { from: p.from, to, size: to === p.to ? p.size : 0, rows };
    if (to < p.to) yield { from: to + 1, to: p.to, size: p.size };
  }
  if (next !== b.log.events + 1) throw new DamagedError("too short");
}

/** Which backups stay: the newest of each of the last days, weeks and months that have one. Those dated after `now` (some clock was wrong) are thinned the same way by themselves. */
export function kept(at: { name: string; at: number }[], many = { days: 7, weeks: 4, months: 6 }, now = Infinity): Set<string> {
  const out = new Set<string>();
  const newest = at.filter((x) => x.at <= now).sort((a, b) => b.at - a.at);
  const ahead = at.filter((x) => x.at > now);
  if (ahead.length) for (const x of kept(ahead, many)) out.add(x);
  for (const [of, most] of [[(t: number) => Math.floor(t / DAY), many.days], [(t: number) => Math.floor(t / DAY / 7), many.weeks], [(t: number) => new Date(t).toISOString().slice(0, 7), many.months]] as [(t: number) => number | string, number][]) {
    const seen = new Set<number | string>();
    for (const b of newest) {
      if (seen.has(of(b.at)) || seen.size >= most) continue;
      seen.add(of(b.at));
      out.add(b.name);
    }
  }
  if (newest[0]) out.add(newest[0].name);
  return out;
}

/**
 * Old backups, then the pieces no backup needs. Both only of what this home's own record says it wrote there (`Own`): everything else stays,
 * whatever its age or its name says, as a drive can bring an old piece before the list that names it. And of its own only what was proven unneeded:
 * - a backup, when newer ones of it take its days, those that are there and those of which every piece was read back and is right;
 * - a piece, when none of the lists there names it, nor any that was read once and is out of sight or spoilt now, nor what this home still waits for
 *   (`left`). A list nobody could ever read may name anything that was there before it: that is this home's own no more (`seen.blind`).
 * Nothing goes for being damaged: what is lost is said (`out`, `lost`), and what may only be on its way still, too (`again`).
 * `aside`: how much there is of no use to this home's own backups, and stays.
 */
export async function clear(o: Work & { later?: Later; /** Those of them that are known to have left this computer, where that takes time (backup-up.ts): they keep their days among themselves. */ sent?: Set<string>; save?: () => void; many?: Parameters<typeof kept>[1] }): Promise<{ backups: number; pieces: number; aside: number; gone: string[]; out: string[]; lost: string[]; again: { files: string[]; backups: string[] } }> {
  const { shelf, seen, now } = o;
  const { own } = shelf;
  await shelf.look(seen.lists); // another may have written since, and this night's own is read from the place too
  look(seen, shelf, now);
  const time = clockOf(seen, now);
  const said = (name: string) => lostFor(seen, name);
  /** Bad, and not for long enough yet to say so. */
  const looks = (name: string) => Boolean((seen.bad[name] || seen.shut?.[name]) && !said(name));
  // A list that was written again has a later time of its own: one never opened here was made before the one after it.
  const madeAt = (e: Entry) => seen.made?.[e.name] ?? new Date(Math.min(e.at, ...shelf.lists.filter((x) => x.name > e.name).map((x) => Date.parse(x.b.at) - 1))).toISOString();
  // Gone from sight, and not by us: waited for as long as a damaged one is, then said.
  const away = Object.values(seen.away ?? {});
  const gone_ = away.filter((x) => x.days.length >= BAD_DAYS && now - (x.told ??= now) < 29 * DAY).map((x) => x.at);
  const files = (is: (name: string) => boolean) => [...new Set(shelf.lists.flatMap(({ b }) => [...b.files.filter((f) => f.pieces.some(is)).map((f) => f.path), ...(b.tables.pieces.some(is) ? [TABLES] : [])]))];
  const lists = (is: (name: string) => boolean) => [...shelf.damaged.filter((e) => is(e.name)).map(madeAt), ...shelf.lists.filter(({ b }) => [...logOf(b), ...(b.words ?? []).flatMap(([, e]) => shelf.words(e))].some(is)).map(({ b }) => b.at)];
  const out = lists(said);
  const again = { files: files(looks), backups: [...new Set([...away.filter((x) => x.days.length < BAD_DAYS).map((x) => x.at), ...lists(looks)])].filter((x) => !out.includes(x)).sort() };

  const dated = (x: Listed) => ({ name: x.name, at: Date.parse(x.b.at) });
  const mine = [...shelf.lists, ...shelf.remembered.filter((x) => shelf.damaged.some((e) => e.name === x.name))].filter((x) => own.has(x.name)).map(dated);
  const good = (p: string) => shelf.pieces.has(p) && (seen.read[p] ?? 0) > 0 && !seen.bad[p] && !seen.shut?.[p];
  const there = shelf.lists.filter((x) => own.has(x.name));
  const proven = there.filter(({ b }) => piecesOf(b).every(good) && namedIn(b).every((e) => shelf.words(e).some(good)));
  // By this computer's time and by that clock: one goes only when both say so, for those that are there, those that are proven and those that were sent alike.
  const isKept = (x: (typeof mine)[number]) => [there, proven, ...(o.sent ? [there.filter((y) => o.sent!.has(y.name))] : [])].some((by) => [time, now].some((t) => kept([...by.filter((y) => y.name !== x.name).map(dated), x], o.many, t).has(x.name)));
  // The backups first: a kill in between leaves spare pieces, never a backup without its own. Written down before that, so that it doesn't make one look lost.
  let backups = 0;
  const go = mine.filter((x) => x.name !== shelf.lists[0]?.name && !isKept(x)).map((x) => x.name);
  seen.lists = seen.lists!.filter((x) => !go.includes(x));
  if (go.length) o.save?.();
  for (const name of go) (await gone(shelf, name, o.later)) ? backups++ : seen.lists.push(name), await o.rest?.();

  // What a list names that nobody here ever read, nobody can say.
  const known = new Set([...shelf.lists, ...shelf.remembered].map((x) => x.name));
  const away_ = own.names().filter((x) => LIST.test(x) && !known.has(x) && !shelf.damaged.some((y) => y.name === x));
  const closed = shelf.damaged.map((x) => x.name).filter((x) => !known.has(x));
  const blind = closed.filter(said);
  if (away_.length || blind.some((x) => !seen.blind?.includes(x))) own.drop(...away_, ...own.names().filter((x) => !LIST.test(x)));
  seen.blind = blind;

  let n = 0;
  let aside = 0;
  const all = [...shelf.lists, ...shelf.remembered];
  const needs = (of: Listed[]) => new Set([...shelf.words(FORGETS), ...of.flatMap(({ b }) => [b, waitsFor(b.left)].flatMap((x) => [...piecesOf(x), ...namedIn(x).flatMap((e) => shelf.words(e))]))]);
  const [used, ours] = [needs(all), needs(all.filter((x) => own.has(x.name)))];
  for (const x of [...shelf.pieces.keys()]) {
    if (!used.has(x) && own.has(x) && closed.length === blind.length) {
      if (await gone(shelf, x, o.later)) n++;
      await o.rest?.();
    } else if (!ours.has(x) && !own.has(x)) aside += shelf.sizeOf(x);
  }
  o.save?.();
  return { backups, pieces: n, aside, gone: gone_, out: [...new Set(out)], lost: files(said), again };
}
