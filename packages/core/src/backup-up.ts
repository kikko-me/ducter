// D1256 (design/backup.md "A folder is not a drive"): a backup in a drive's folder has left this computer only when the
// drive's own app sent it up. The system says so of each file, the drive's app is never opened or asked; where it doesn't
// say, nobody claims it. Read in a job's own process (backup-job.ts), never in the one that serves: an app can hang.
//
//   backup-up.json      how much of the last one had gone up at the last look, and which was the last that all did
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { Backed, Trouble, Up } from "@ducter/protocol/src/backup.ts";
import { BACKUP_UP, type BackupConfig, type BackupStatus, type EngineOpts, readConfig, readStatus, TOO_LONG } from "./backup-home.ts";
import { writeDurable } from "./move-state.ts";

export { BACKUP_UP };
const DAY = 86_400_000;

/** What the system says of a file or folder. `synced`: a drive's app keeps it. `up`: what is in it now is in the cloud. Undefined: this system never says. */
export type Cloud = (path: string) => { synced: boolean; up?: boolean } | undefined;

interface UpRecord {
  /** Of which place, and of which backup (`at`). */
  mark: string;
  of: string;
  at: Up["at"];
  /** So many files are still here. Absent: nobody can count them. */
  files?: number;
  /** The system has said of this folder that a drive keeps it. When it stops saying so, the drive is gone, not out of sight. */
  seen?: true;
  /** When the first one was made that isn't up, since the last that was. */
  since?: string;
  last?: Backed;
}
const read = (dataDir: string): UpRecord | undefined => {
  try {
    const r = JSON.parse(readFileSync(join(dataDir, BACKUP_UP), "utf8")) as UpRecord;
    return r?.mark && r.of ? r : undefined;
  } catch {
    return undefined;
  }
};

/** The folder's files one by one, half-written and hidden ones left out. */
async function look(root: string, cloud: Cloud, alive?: () => void): Promise<{ how: "up" | "unseen" | "gone" } | { how: "here"; files: number }> {
  const top = cloud(root);
  if (!top) return { how: "unseen" };
  if (!top.synced) return { how: "gone" };
  let here = 0, unsaid = 0, n = 0;
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || f.name.startsWith(".")) continue;
    const up = cloud(join(f.parentPath, f.name))?.up;
    if (up === undefined) unsaid++;
    else if (!up) here++;
    if (++n % 200 === 0) alive?.(), await Bun.sleep(0);
  }
  return here ? { how: "here", files: here } : { how: unsaid || !n ? "unseen" : "up" };
}

/** Looks, and writes down what it saw. Nothing to see in a place that is no drive. */
export async function readUp(dataDir: string, o: Pick<EngineOpts, "now" | "cloud" | "alive"> = {}): Promise<void> {
  const on = readConfig(dataDir)?.on;
  const s = readStatus(dataDir);
  if (on?.place.kind !== "drive" || !("root" in on.where) || !s.last || s.mark !== on.mark) return;
  const { last } = s;
  const had = ((r) => (r?.mark === on.mark ? r : undefined))(read(dataDir));
  // The system says nothing of a path that goes through a link.
  const is = await look(realpathSync(on.where.root), o.cloud ?? systemCloud(), o.alive);
  const now = (o.now ?? Date.now)();
  const up: UpRecord = { mark: on.mark, of: last.at, at: "here", ...(had?.seen || is.how === "up" || is.how === "here" ? { seen: true } : {}), ...(had?.last ? { last: had.last } : {}) };
  if (is.how === "up") Object.assign(up, { at: "up", last: { at: last.at, sent: last.sent } });
  else if (is.how === "unseen" || (is.how === "gone" && !had?.seen)) up.at = "unseen";
  else {
    if (is.how === "here") up.files = is.files;
    // By a clock that ran ahead nobody would hear of it until then.
    up.since = had?.since && Date.parse(had.since) <= now ? had.since : last.at;
  }
  if (readConfig(dataDir)?.on?.mark === on.mark) writeDurable(join(dataDir, BACKUP_UP), up);
}

export interface Standing {
  /** The last one that is off this computer, or in a place that is no drive the last there is. */
  last?: Backed;
  up?: Up;
  trouble?: Trouble;
}
/** What may be said of the last backup, by the last look at it. */
export function standing(dataDir: string, s: BackupStatus, c: BackupConfig | undefined, now: number): Standing {
  if (!s.last) return {};
  const made = { at: s.last.at, sent: s.last.sent };
  if (c?.on?.place.kind !== "drive") return { last: made };
  const r = ((x) => (x?.mark === s.mark ? x : undefined))(read(dataDir));
  if (r?.at === "unseen") return { last: made, up: { at: "unseen" } };
  const same = r?.of === made.at;
  if (same && r.at === "up") return { last: made, up: { at: "up" } };
  const since = r?.since ?? made.at;
  const late = now - Date.parse(since);
  return {
    ...(r?.last ? { last: r.last } : {}),
    up: { at: "here", of: made.at, ...(same && r.files ? { files: r.files } : {}) },
    ...(late >= DAY ? { trouble: { why: "not_up", since, ...(late >= TOO_LONG * DAY ? { long: true } : {}) } } : {}),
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
