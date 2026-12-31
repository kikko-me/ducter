// D1212 (design/backup.md "Keys"): a place's own key, and the passphrases that open it. One file for each passphrase, in
// more than one copy: `key-<whose>-<n>-<which>-<copy>.json`. They are added and never written over: one that is empty or
// damaged is no key file, and the next copy goes beside it. One goes only by the person's word for the one after it, once that was read back.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ID_WORDS } from "@ducter/runner/src/word-id.ts";
import type { PieceStore } from "./backup-pieces.ts";
import { StoreError } from "./backup-store.ts";
import { normalizePassphrase } from "./move-bundle.ts";

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const IV = 12;
const TAG = 16;
export interface BackupKey {
  seal: Buffer;
  name: Buffer;
}
const part = (master: Buffer, what: string) => Buffer.from(hkdfSync("sha256", master, "", `ducter-backup-v1 ${what}`, 32));
export const newMaster = (): Buffer => randomBytes(32);
export const keyFrom = (master: Buffer): BackupKey => ({ seal: part(master, "seal"), name: part(master, "name") });
/** Says whose backups these are, to whoever has the key, and nothing else. */
export const idOf = (master: Buffer) => part(master, "id").toString("hex").slice(0, 32);
/** The same id as people read it: `calm-otter-lamp`. */
export const wordsOf = (id: string) => ID_WORDS.map((l, i) => l[Number.parseInt(id.slice(i * 8, i * 8 + 8), 16) % l.length]!).join("-");

export function encrypt(key: Buffer, name: string, plain: Uint8Array): Buffer {
  const iv = randomBytes(IV);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(name));
  return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]);
}
/** Throws when the bytes are not what was sealed under this name. */
export function decrypt(key: Buffer, name: string, bytes: Uint8Array): Buffer {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < IV + TAG) throw new Error("damaged");
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, IV), { authTagLength: TAG });
  d.setAAD(Buffer.from(name));
  d.setAuthTag(b.subarray(-TAG));
  return Buffer.concat([d.update(b.subarray(IV, -TAG)), d.final()]);
}

/** One passphrase's way to the key. `n`: counts up, for its name. Nothing is ever decided by it. */
export interface Lock {
  n: number;
  N: number;
  r: number;
  p: number;
  salt: string;
  key: string;
  /** All of the above, signed with the key itself: nobody without it can make one. */
  mac: string;
}
/** This lock holds this very key. The one proof of it without the passphrase: nothing is locked with one that has none. */
export const isLockOf = (master: Buffer, l: Lock): boolean => l.mac === macOf(master, l);
const macOf = (master: Buffer, l: Omit<Lock, "mac">) => createHmac("sha256", part(master, "lock")).update(JSON.stringify([l.n, l.N, l.r, l.p, l.salt, l.key])).digest("hex");
export const tagOf = (l: Pick<Lock, "salt">) => createHash("sha256").update(l.salt).digest("hex").slice(0, 8);
const LOCKED_AS = "key.json";
/** As it was written down, whatever keyboard it is typed on: full-width letters, and any dash or space between the groups. */
const typed = (passphrase: string) => normalizePassphrase(passphrase.normalize("NFKC").replace(/[\p{Pd}\p{Z}\p{Cf}\u2212\u30fc\u4e00\u2500]/gu, " "));
export function makeLock(master: Buffer, passphrase: string, n: number): Lock {
  const { N, r, p } = SCRYPT;
  const salt = randomBytes(16);
  const lock = { n, N, r, p, salt: salt.toString("base64"), key: encrypt(scryptSync(typed(passphrase), salt, 32, SCRYPT), LOCKED_AS, master).toString("base64") };
  return { ...lock, mac: macOf(master, lock) };
}

/** One key file: whose backups these are, and one passphrase's lock. */
export interface KeyFile {
  id: string;
  lock: Lock;
}
const sumOf = (f: KeyFile) => createHash("sha256").update(JSON.stringify([f.id, f.lock])).digest("hex");
export const packKey = (id: string, lock: Lock): Buffer => Buffer.from(JSON.stringify({ v: 1, id, lock, sum: sumOf({ id, lock }) }));
/** Undefined: cut short, empty, written over, or never one. What is wrong is the file then, never a passphrase. */
export function readKeyFile(file: Uint8Array | undefined): KeyFile | undefined {
  try {
    const f = JSON.parse(Buffer.from(file!).toString("utf8")) as KeyFile & { sum?: unknown };
    return typeof f.id === "string" && typeof f.lock?.salt === "string" && f.sum === sumOf(f) ? { id: f.id, lock: f.lock } : undefined;
  } catch {
    return undefined;
  }
}
/** The key, when it is this passphrase's. The file comes from the place: it may not ask for more work than ours does. */
export function openLock({ lock: l }: KeyFile, passphrase: string): Buffer | undefined {
  try {
    if (l.N > SCRYPT.N || l.r > SCRYPT.r || l.p > SCRYPT.p) return undefined;
    return decrypt(scryptSync(typed(passphrase), Buffer.from(l.salt, "base64"), 32, { N: l.N, r: l.r, p: l.p, maxmem: SCRYPT.maxmem }), LOCKED_AS, Buffer.from(l.key, "base64"));
  } catch {
    return undefined;
  }
}

const COPIES = 2;
const NAME = /^key-([0-9a-f]{8})-(\d{1,9})-([0-9a-f]{8})-\d{1,2}\.json$/;
export const keyName = (id: string, l: Lock, copy: number) => `key-${id.slice(0, 8)}-${l.n}-${tagOf(l)}-${copy}.json`;
/** By its name alone: a key file of this one's. */
export const isKeyOf = (id: string, name: string) => NAME.exec(name)?.[1] === id.slice(0, 8);
/** Which passphrase a key file is for, by its name alone. */
export const tagIn = (name: string): string | undefined => NAME.exec(name)?.[3];
/** A key file is judged by itself: an empty one is none, also where nothing else is there yet to say that the place answers. */
const only = <T>(p: Promise<T>): Promise<T | "shut"> => p.catch((e) => (e instanceof StoreError && (e.one || e.empty) ? ("shut" as const) : Promise.reject(e)));

/** Key files that are read from a place, and passphrases tried on them. Nobody has so many: whoever put them there may cost us some seconds, not a night. */
const MOST = { read: 200, tried: 60 };
/** Taken in turn from each home's: many of one, or many homes that never were, don't crowd out the others. */
function inTurn(names: string[]): string[] {
  const by = new Map<string, string[]>();
  const nth = (n: string) => Number(NAME.exec(n)?.[2] ?? 0);
  for (const n of names.sort((a, b) => nth(a) - nth(b))) ((id) => by.set(id, [...(by.get(id) ?? []), n]))(NAME.exec(n)?.[1] ?? "");
  const all = [...by.values()];
  return Array.from({ length: Math.max(0, ...all.map((x) => x.length)) }, (_, i) => all.flatMap((x) => x[i] ?? [])).flat();
}
/**
 * Whatever opens this place, under any name a drive gave it. `shut`: some couldn't be read; `damaged`: some are no key files any more; `many`:
 * there are more than are ever read. `folder`: what it is called; the home it was made for has its words in there, and that one's come first.
 */
export async function keysIn(store: PieceStore, folder = ""): Promise<{ files: KeyFile[]; shut: boolean; damaged: boolean; many: boolean }> {
  const all = (await store.list("key")).filter((x) => (x.size ?? 0) < 65_536).map((x) => x.name);
  const own = (n: string) => ((id) => Boolean(id && folder.includes(wordsOf(id.padEnd(32, "0")).split("-")[0]!)))(NAME.exec(n)?.[1]);
  const names = [...inTurn(all.filter(own)), ...inTurn(all.filter((n) => !own(n)))];
  const out = { files: [] as KeyFile[], shut: false, damaged: false, many: names.length > MOST.read };
  for (const name of names.slice(0, MOST.read)) {
    let got = await only(store.get(name));
    if (got && got !== "shut" && !readKeyFile(got)) got = await only(store.get(name)); // cut short once isn't damage
    const f = got === "shut" ? undefined : readKeyFile(got);
    if (got === "shut" || !got) out.shut = true; // named, and nothing of it to be had
    else if (!f) out.damaged = true;
    else if (!out.files.some((x) => x.id === f.id && x.lock.salt === f.lock.salt)) out.files.push(f);
  }
  const its = (f: KeyFile) => /^[0-9a-f]{32}$/.test(f.id) && folder.includes(wordsOf(f.id));
  out.files = [...out.files.filter(its), ...out.files.filter((f) => !its(f))];
  return out;
}
/** The key behind this passphrase. `many`: there are more than were tried, so nobody can say that it is a wrong one. */
export function openAny(files: KeyFile[], passphrase: string): { master?: Buffer; /** What opened it. */ lock?: Lock; many: boolean } {
  for (const f of files.slice(0, MOST.tried)) {
    const master = openLock(f, passphrase);
    if (master && idOf(master) === f.id && isLockOf(master, f.lock)) return { master, lock: f.lock, many: false };
  }
  return { many: files.length > MOST.tried };
}

/** What a place has to open with, and what not any more. */
export interface Ways {
  lock: Lock;
  /** A new one that isn't written down yet: both open it until then. */
  fresh?: Lock;
  /** What else opens it, of another home's or another time's: this one can't make them, so it has them by heart for when their files are spoilt. */
  others?: Lock[];
  /** By their `tagOf`: replaced on the person's word, or never written down. Only these are ever taken out. */
  retired?: string[];
}
/** Two copies that read back the same, or one when the place takes no more. Throws why there is none. `saw`: what it read. */
async function putWay(store: PieceStore, id: string, lock: Lock, saw: Map<string, Uint8Array | "shut" | undefined>): Promise<void> {
  const file = packKey(id, lock);
  const isIt = (b: Uint8Array | "shut" | undefined) => b !== undefined && b !== "shut" && file.equals(b);
  let good = 0;
  let vain = 0; // a place that takes them and gives nothing back isn't filled with them
  let no: unknown;
  for (let copy = 1; copy < 100 && good < COPIES && vain < COPIES; copy++) {
    const name = keyName(id, lock, copy);
    let there = await only(store.get(name));
    const free = there === undefined;
    if (free)
      try {
        await store.put(name, file);
        there = await only(store.get(name));
      } catch (e) {
        if (good) break; // one is there: a place that takes no more is said by what it was to take next
        throw e;
      }
    saw.set(name, there);
    if (isIt(there)) good++;
    else if (free) vain++;
    if (!isIt(there)) no ??= new StoreError(there === "shut" ? "unreachable" : "failed", "a key file there doesn't read back");
  }
  if (!good) throw no;
}
/**
 * The place opens with what the person has: proven by reading it back, or this throws. What is taken out is what the person's own word
 * replaced (`retired`), in whatever file it lies, and nothing else: a lock nobody here knows stays, whatever it is, as it can be the one on
 * somebody's paper. `may`: a drive sends what is new in its own time, and one that can't be read (`unread`) is looked at again first; absent, nothing is taken out yet. `opens`: something replaced still opens it.
 */
export async function settleWays(store: PieceStore, master: Buffer, ways: Ways, may?: (name: string, unread: boolean) => boolean): Promise<{ opens: boolean; others: Lock[] }> {
  const id = idOf(master);
  const keep = [ways.lock, ...(ways.fresh ? [ways.fresh] : [])];
  if (!keep.every((l) => isLockOf(master, l))) throw new Error("a lock of another key");
  // Its own by their names, and any other there is: a drive's app gives a second one of a name another ("conflicted copy"), and it opens the place all the same.
  const all = (await store.list("key")).filter((x) => (x.size ?? 0) < 65_536).map((x) => x.name);
  const names = [...all.filter((n) => isKeyOf(id, n)), ...all.filter((n) => !isKeyOf(id, n)).slice(0, MOST.read)];
  const saw = new Map<string, Uint8Array | "shut" | undefined>();
  for (const l of keep) await putWay(store, id, l, saw);
  const kept = new Set(keep.map(tagOf));
  const goes = (tag: string | undefined) => tag !== undefined && !kept.has(tag) && Boolean(ways.retired?.includes(tag));
  const others = new Map((ways.others ?? []).map((l) => [tagOf(l), l]));
  const hurt = new Set<string>();
  let opens = false;
  for (const n of names) {
    const named = isKeyOf(id, n) ? NAME.exec(n)![3]! : undefined;
    // Nothing goes now: what is in one that was replaced by its name needn't be read, however many tries left some.
    if (!may && goes(named)) {
      opens = true;
      continue;
    }
    const got = saw.has(n) ? saw.get(n) : await only(store.get(n));
    const f = got === "shut" ? undefined : readKeyFile(got);
    const tag = f && f.id === id && isLockOf(master, f.lock) ? tagOf(f.lock) : undefined;
    if (tag) others.set(tag, f!.lock);
    if (named && named !== tag) hurt.add(named);
    // By what is in it; by its name when nothing can be read.
    if (goes(tag ?? (f ? undefined : named)) && (!may?.(n, !f) || (await store.del(n).then(() => false, (e) => (e instanceof StoreError ? true : Promise.reject(e)))))) opens = true; // the next night again
  }
  const rest = [...others].filter(([tag]) => !kept.has(tag) && !goes(tag));
  // Only what is spoilt is made again: one that is gone was taken out by somebody's word. It holds up no backup.
  for (const [tag, l] of rest) if (hurt.has(tag)) await putWay(store, id, l, saw).catch((e) => (e instanceof StoreError ? undefined : Promise.reject(e)));
  return { opens, others: rest.map(([, l]) => l) };
}

// ---------- this home's own ----------

export const BACKUP_KEY = "backup.key";
/** "gone": there is none any more (nobody can go on with those backups from here). "shut": it is there and can't be read just now. */
export function readKey(dataDir: string): Buffer | "gone" | "shut" {
  try {
    const b = Buffer.from(readFileSync(join(dataDir, BACKUP_KEY), "utf8").trim(), "base64");
    return b.length === 32 ? b : "gone";
  } catch (e) {
    return (e as { code?: string }).code === "ENOENT" ? "gone" : "shut";
  }
}
export const readMaster = (dataDir: string): Buffer | undefined => ((k) => (typeof k === "string" ? undefined : k))(readKey(dataDir));
