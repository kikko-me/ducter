// D1256 (design/backup.md "A folder is not a drive"): a backup in a drive's folder has left this computer only when the
// drive's own app sent it up. The system says so of each file, the drive's app is never opened or asked; where it doesn't
// say, nobody claims it. Read in a job's own process (backup-job.ts), never in the one that serves: an app can hang.
//
//   backup-up.json      how much of the last one had gone up at the last look, and which was the last that all did
//
// And as an app takes away what is gone here while it sends nothing new (a full drive), nothing goes from such a folder
// before what stands for it has left (`mayLeave`).
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Backed, Trouble, Up } from "@ducter/protocol/src/backup.ts";
import { BACKUP_UP, type BackupConfig, type BackupStatus, type EngineOpts, readConfig, readStatus, TOO_LONG } from "./backup-home.ts";
import { tagOf, tagIn } from "./backup-keys.ts";
import { filesOf, type Shelf } from "./backup-pieces.ts";
import { writeDurable } from "./move-state.ts";

export { BACKUP_UP };
const DAY = 86_400_000;

/** What the system says of a file or folder. `synced`: a drive's app keeps it. `up`: what is in it now is in the cloud. Undefined: this system never says. */
export type Cloud = (path: string) => { synced: boolean; up?: boolean } | undefined;

interface UpRecord {
  /** Of which place, and of which backup (`at`). */
  mark: string;
  of: string;
  /** Seen in this folder (`folderOf`). */
  folder: string;
  at: Up["at"];
  /** So many files are still here. Absent: nobody can count them. */
  files?: number;
  /** On this system it was said of this folder that a drive keeps it. When that stops, the drive is gone or stuck, not out of sight. */
  seen?: string;
  /** When the first one was made that isn't up, since the last that was. */
  since?: string;
  last?: Backed & { name?: string };
  /** The passphrases (`tagOf`) whose key files were looked for. Another one since: nobody knows whether that one is up. */
  opens?: string[];
}
const read = (dataDir: string): UpRecord | undefined => {
  try {
    const r = JSON.parse(readFileSync(join(dataDir, BACKUP_UP), "utf8")) as UpRecord;
    return r?.mark && r.of ? r : undefined;
  } catch {
    return undefined;
  }
};
const locks = (c: BackupConfig | undefined): string[] => (c ? [c.ways.lock, ...(c.ways.fresh ? [c.ways.fresh] : [])].map(tagOf) : []);
const system_ = (o: Pick<EngineOpts, "places">) => o.places?.platform ?? process.platform;
/** Of the drive this home's backups go to. */
function here(dataDir: string): { c: BackupConfig; s: BackupStatus; root: string; mark: string } | undefined {
  const c = readConfig(dataDir);
  const on = c?.on;
  return on?.place.kind === "drive" && "root" in on.where ? { c: c!, s: readStatus(dataDir), root: on.where.root, mark: on.mark } : undefined;
}

/** The folder's files one by one, half-written and hidden ones left out. */
async function look(root: string, opens: string[], cloud: Cloud, alive?: () => void): Promise<{ how: "up" | "unseen" | "gone" } | { how: "here"; files: number }> {
  const top = cloud(root);
  if (!top) return { how: "unseen" };
  if (!top.synced) return { how: "gone" };
  let here = 0, unsaid = 0, n = 0;
  const keys = new Set<string>();
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || f.name.startsWith(".")) continue;
    keys.add(tagIn(f.name) ?? "");
    const up = cloud(join(f.parentPath, f.name))?.up;
    if (up === undefined) unsaid++;
    else if (!up) here++;
    if (++n % 200 === 0) alive?.(), await Bun.sleep(0);
  }
  if (!here && !unsaid && opens.some((x) => !keys.has(x))) here++; // what opens it isn't even written there
  return here ? { how: "here", files: here } : { how: unsaid || !n ? "unseen" : "up" };
}

/** The folder itself, whatever it is called now. */
const folderOf = (root: string): string => ((x) => `${x.dev}-${x.ino}`)(statSync(root, { bigint: true }));
/**
 * What is known of this very folder. A copy that somebody made by hand calls itself the same, and it goes on there when the first one was deleted;
 * but a drive sends a copy from its beginning, so nothing that left from the first one is said of it.
 */
function knownOf(dataDir: string, at: { root: string; mark: string }): UpRecord | undefined {
  const r = read(dataDir);
  if (r?.mark !== at.mark) return undefined;
  if (r.folder === folderOf(at.root)) return r;
  const { last: _, ...rest } = r;
  return { ...rest, at: "here" };
}

/** Looks, and writes down what it saw. Nothing to see in a place that is no drive. */
export async function readUp(dataDir: string, o: Pick<EngineOpts, "now" | "cloud" | "alive" | "places"> = {}): Promise<void> {
  const at = here(dataDir);
  if (!at?.s.last || at.s.mark !== at.mark) return;
  const { last } = at.s;
  const had = knownOf(dataDir, at);
  const opens = locks(at.c);
  // The system says nothing of a path that goes through a link.
  const is = await look(realpathSync(at.root), opens, o.cloud ?? systemCloud(), o.alive);
  const now = (o.now ?? Date.now)();
  const was = had?.seen === system_(o);
  const up: UpRecord = { mark: at.mark, of: last.at, folder: folderOf(at.root), at: "here", opens, ...(was || is.how === "up" || is.how === "here" ? { seen: system_(o) } : {}), ...(had?.last ? { last: had.last } : {}) };
  if (is.how === "up") Object.assign(up, { at: "up", last });
  else if (is.how !== "here" && !was) up.at = "unseen";
  else {
    if (is.how === "here") up.files = is.files;
    // By a clock that ran ahead nobody would hear of it until then. What came after one that was up is late from now: a new passphrase, or an app that fell silent.
    up.since = had?.since && Date.parse(had.since) <= now ? had.since : had?.at === "up" && had.of === last.at ? new Date(now).toISOString() : last.at;
  }
  // Another passphrase meanwhile: the next look.
  if (here(dataDir)?.mark === at.mark && locks(readConfig(dataDir)).join() === opens.join()) writeDurable(join(dataDir, BACKUP_UP), up);
}
/** One is made, and nobody has looked yet: until then it counts as still here, also when this process ends before. Where nothing is ever said, nothing is said here either. */
export function notYet(dataDir: string, last: { at: string; name: string }, o: Pick<EngineOpts, "cloud" | "places">): void {
  const at = here(dataDir);
  if (!at) return;
  const had = knownOf(dataDir, at);
  if (had?.seen === system_(o) ? false : !(o.cloud ?? systemCloud())(realpathSync(at.root))?.synced) return;
  const since = had?.at === "here" && had.since ? had.since : last.at;
  writeDurable(join(dataDir, BACKUP_UP), { mark: at.mark, of: last.at, folder: folderOf(at.root), at: "here", since, seen: system_(o), opens: locks(at.c), ...(had?.last ? { last: had.last } : {}) } satisfies UpRecord);
}

/** What may go from a place, asked once for everything that would. `sent`: the backups that have left whole. */
export interface Leaves {
  may(name: string): boolean;
  /** One entry's words, which lie under `to` as well by now, after one more thing that was forgotten: `forgotten`, when that was in them. What this lets go, `may` does. */
  words?(x: string, to: string | undefined, forgotten: boolean): boolean;
  sent?: Set<string>;
  /** Nobody can see here whether anything ever left. */
  blind?: true;
}
/** A place that holds what it was given the moment it says so. */
export const ANYTHING: Leaves = { may: () => true };
/**
 * The one rule for a drive's folder, for a backup, a piece, a key file and the place's own mark alike: nothing goes until a newer backup, whole,
 * and with it a key file for the passphrase the person has, was seen to have left. What was sent keeps its days among what was sent (`clear`),
 * and what replaced a passphrase counts its nights from then (`waited`, in runBackup). While a drive says that something is still here, nothing goes
 * at all: the folder grows, and the page says that the drive needs room.
 *
 * Where nobody can say (Windows, Linux, an app that fell silent) that would be for ever, and every folder would only grow. There the last one that
 * was known to have left stays with all it is made of, or, as none ever was, the oldest: it was the first in the queue, so if anything left it did.
 * And what opened them stays, however often it was replaced: a few hundred bytes each. The rest thins out as anywhere.
 *
 * What was forgotten is the one exception: an entry nothing is left of goes at the person's word, whatever has left. Of one that something is
 * left of, and of every other entry, the words are written anew then, under another name: the old ones stay until the new ones have left, and
 * until then it is said that the forgetting isn't finished. Where nobody can say what left, they go once the new ones were read back here.
 */
export function mayLeave(dataDir: string, shelf: Shelf, o: Pick<EngineOpts, "cloud">): Leaves {
  const at = here(dataDir);
  if (!at) return ANYTHING;
  const cloud = o.cloud ?? systemCloud();
  const root = realpathSync(at.root);
  const upAlready = new Set<string>();
  const isUp = (name: string): boolean | undefined => {
    if (upAlready.has(name)) return true;
    const path = join(root, name);
    // iCloud takes from this computer only what it has (backup-store.ts).
    const up = existsSync(path) || !existsSync(join(path, "..", `.${name.slice(name.lastIndexOf("/") + 1)}.icloud`)) ? cloud(path)?.up : true;
    if (up) upAlready.add(name);
    return up;
  };
  /** Undefined: of none it is said that it is still here, and not of all that it left. */
  const all = (names: string[]): boolean | undefined => {
    let unsaid = false;
    for (const n of names) {
      const up = isUp(n);
      if (up === false) return false;
      unsaid ||= up === undefined;
    }
    return unsaid ? undefined : true;
  };
  const said = cloud(root)?.synced ? true : undefined;
  const lock = tagOf(at.c.ways.lock);
  const opens = readdirSync(root).filter((n) => tagIn(n) === lock);
  const door = said && (opens.some(isUp) ? all([`place-${at.mark}`]) : opens.some((n) => isUp(n) === false) ? false : undefined);
  const own = shelf.lists.filter((x) => shelf.own.has(x.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  const how = said && new Map(own.map((x) => [x.name, all(filesOf(shelf, x))]));
  const sent = new Set(own.filter((x) => how?.get(x.name)).map((x) => x.name));
  const go = new Set<string>();
  const words = (x: string, to: string | undefined, forgotten: boolean) => {
    const is = to ? Boolean(isUp(to)) : forgotten;
    if (is) go.add(x);
    return is;
  };
  const [newest] = own.filter((x) => sent.has(x.name));
  if (door && newest) {
    const its = new Set(filesOf(shelf, newest));
    return { sent, words, may: (n) => go.has(n) || (!its.has(n) && !n.startsWith("place-") && (!n.startsWith("m/") || n < newest.name)) };
  }
  if (door === false || (how && [...how.values()].includes(false))) return { words, may: (n) => go.has(n) };
  const known = [...own, ...shelf.remembered];
  const was = read(dataDir)?.last?.name;
  const stays = known.find((x) => x.name === was) ?? own.at(-1);
  const its = new Set(stays && filesOf(shelf, stays));
  return {
    blind: true,
    // Of one entry the first there was, and the one of now: not one more with each forget.
    words(x, to, forgotten) {
      const first = shelf.words(`${x.split("/")[1]}`).reduce((a, b) => ((shelf.pieces.get(b)?.at ?? 0) < (shelf.pieces.get(a)?.at ?? 0) ? b : a));
      if (!forgotten && to && its.has(x) && x === first) return false;
      return go.add(x), true;
    },
    may: (n) => go.has(n) || (/^[mpf]\//.test(n) && !its.has(n)),
  };
}

export interface Standing {
  /** The last one that is off this computer, or in a place that is no drive the last there is. */
  last?: Backed;
  up?: Up;
  trouble?: Trouble;
  /** It just came here from there, and nobody has looked yet: nothing is known, and nothing said. */
  look?: true;
}
/** What may be said of the last backup, by the last look at it. */
export function standing(dataDir: string, s: BackupStatus, c: BackupConfig | undefined, now: number): Standing {
  if (!s.last) return {};
  const made = { at: s.last.at, sent: s.last.sent };
  if (c?.on?.place.kind !== "drive") return { last: made };
  const r = ((x) => (x?.mark === s.mark ? x : undefined))(read(dataDir));
  if (!r) return { last: made, look: true };
  if (r.at === "unseen") return { last: made, up: { at: "unseen" } };
  const same = r.of === made.at;
  const opens = !r.opens || r.opens.join() === locks(c).join();
  if (same && opens && r.at === "up") return { last: made, up: { at: "up" } };
  // A new passphrase since the last look: it is late from when it is seen not to be up.
  const since = r.since ?? (same ? undefined : made.at);
  const late = since ? now - Date.parse(since) : 0;
  return {
    ...(r.last ? { last: { at: r.last.at, sent: r.last.sent } } : {}),
    up: { at: "here", of: made.at, ...(same && opens && r.files ? { files: r.files } : {}) },
    ...(late >= DAY ? { trouble: { why: "not_up", since: since!, ...(late >= TOO_LONG * DAY ? { long: true } : {}) } } : {}),
  };
}

let system: Cloud | undefined;
/** macOS: the two attributes Finder's little cloud is drawn from. Anywhere else, and when they can't be asked for: it never says. */
function systemCloud(): Cloud {
  if (system) return system;
  const never: Cloud = () => undefined;
  if (process.platform !== "darwin" || process.env.NODE_ENV === "test") return never;
  try {
    return (system = macCloud());
  } catch (e) {
    console.warn(`[backup] can't ask what has gone up: ${(e as Error).message}`);
    return (system = never);
  }
}
function macCloud(): Cloud {
  const { dlopen, FFIType: T, ptr } = require("bun:ffi") as typeof import("bun:ffi");
  const cf = dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", {
    CFURLCreateFromFileSystemRepresentation: { args: [T.ptr, T.ptr, T.i64, T.bool], returns: T.ptr },
    CFURLCopyResourcePropertyForKey: { args: [T.ptr, T.ptr, T.ptr, T.ptr], returns: T.bool },
    CFBooleanGetValue: { args: [T.ptr], returns: T.bool },
    CFStringCreateWithCString: { args: [T.ptr, T.ptr, T.u32], returns: T.ptr },
    CFRelease: { args: [T.ptr], returns: T.void },
  }).symbols;
  const UTF8 = 0x08000100;
  const key = (s: string) => cf.CFStringCreateWithCString(null, ptr(Buffer.from(`${s}\0`)), UTF8);
  const SYNCED = key("NSURLIsUbiquitousItemKey"), UP = key("NSURLUbiquitousItemIsUploadedKey");
  const out = new BigUint64Array(1);
  return (path) => {
    const p = Buffer.from(path);
    const url = cf.CFURLCreateFromFileSystemRepresentation(null, ptr(p), p.length, false);
    if (!url) return { synced: false };
    const ask = (k: typeof SYNCED): boolean | undefined => {
      out[0] = 0n;
      if (!cf.CFURLCopyResourcePropertyForKey(url, k, ptr(out), null) || !out[0]) return undefined;
      const v = Number(out[0]) as unknown as typeof SYNCED;
      const is = cf.CFBooleanGetValue(v);
      cf.CFRelease(v);
      return is;
    };
    try {
      const up = ask(UP);
      return { synced: ask(SYNCED) === true, ...(up === undefined ? {} : { up }) };
    } finally {
      cf.CFRelease(url);
    }
  };
}
