// D1285: what the person saw of a task's change, so that coming back they read what changed since and not all of it
// again. Per task in <dataDir>/seen/<task>/: which files stood on their screen to the end, at which version, and those
// texts, zipped. On the home only, for its owner's eyes (0600), until the task is closed or left alone for a month.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cleanRel, type WbAnswer, type WbChange, type WbLook } from "@ducter/protocol/src/workbench.ts";
import { realClock, type Clock } from "./clock.ts";

export const SEEN_DIR = "seen";
/** The texts of one task's look, at most; past it a changed file is shown whole. */
export const SEEN_BYTES = 20 * 1024 * 1024;
const MONTH = 30 * 86_400_000, DAY = 86_400_000;
const MAX_FILES = 1000;

interface Look {
  at: string;
  /** Read to the end, by version. */
  files: Record<string, string>;
  /** Every file the change had then, by version. */
  listed: Record<string, string>;
}
interface Kept {
  visit: string;
  /** The look before `visit`: what "since" is told against while it lasts. */
  before?: Look;
  now: Look;
}

export interface Seen {
  /** Notes what the change holds, and tells it against the look before this visit. */
  listed(taskId: string, visit: string, files: readonly WbChange[], /** Changed files past the list's end. */ more?: number): WbLook | undefined;
  /** The text they saw of a file before this visit. */
  was(taskId: string, visit: string, path: string): string | undefined;
  /** Files read to the end; read(): what the file is now. Answers with those kept. */
  saw(taskId: string, visit: string, files: readonly { path: string; version: string }[], read: (path: string) => Promise<Extract<WbAnswer, { op: "read" }>>): Promise<string[]>;
}

const obj = <T>(v: Record<string, T> | undefined): Record<string, T> => Object.assign(Object.create(null), v ?? {});
const lookOf = (v: Look | undefined): Look | undefined => (v && typeof v.at === "string" ? { at: v.at, files: obj(v.files), listed: obj(v.listed) } : undefined);

export function createSeen(o: { dataDir: string; clock?: Pick<Clock, "now">; /** Merged, put down or replaced: nothing to come back to. */ closed: (taskId: string) => boolean }): Seen {
  const root = join(o.dataDir, SEEN_DIR), clock = o.clock ?? realClock;
  const dirOf = (id: string) => (/^[\w-]{1,120}$/.test(id) ? join(root, id) : undefined);
  /** The change as it was last read, by task: what a look is a look at. */
  const lists = new Map<string, Record<string, string>>();
  const busy = new Map<string, Promise<unknown>>();
  let swept = 0;

  const load = (id: string): Kept | undefined => {
    const dir = dirOf(id);
    if (!dir) return undefined;
    try {
      const k = JSON.parse(readFileSync(join(dir, "look.json"), "utf8")) as Kept;
      const now = lookOf(k.now), before = lookOf(k.before);
      return now && typeof k.visit === "string" ? { visit: k.visit, now, ...(before ? { before } : {}) } : undefined;
    } catch {
      return undefined; // never looked, or half written: as if never looked
    }
  };
  const base = (id: string, visit: string): Look | undefined => {
    const k = load(id);
    return k && (k.visit === visit ? k.before : k.now);
  };
  const textFile = (dir: string, version: string) => join(dir, `${version}.gz`);
  const safe = (version: unknown): version is string => typeof version === "string" && /^[\w-]{1,40}$/.test(version);

  /** Once a day: the looks at tasks closed since yesterday (one may be given more to do), and those left alone for a month. */
  const sweep = () => {
    const now = clock.now();
    if (now - swept < DAY) return;
    swept = now;
    let ids: string[] = [];
    try {
      ids = readdirSync(root);
    } catch {
      return;
    }
    for (const id of ids)
      try {
        if (now - statSync(join(root, id, "look.json")).mtimeMs > (o.closed(id) ? DAY : MONTH)) rmSync(join(root, id), { recursive: true, force: true });
      } catch {
        rmSync(join(root, id), { recursive: true, force: true });
      }
  };

  return {
    listed(id, visit, files, more = 0) {
      const now: Record<string, string> = obj(undefined);
      for (const f of files) if (safe(f.version)) now[f.path] = f.version;
      lists.delete(id);
      lists.set(id, now);
      if (lists.size > 50) lists.delete(lists.keys().next().value!);
      const b = base(id, visit);
      // A computer with an older Ducter says no versions: nothing can be told, so nothing is.
      if (!b || (files.length && !Object.keys(now).length)) return undefined;
      const look: WbLook = { at: b.at, changed: [], fresh: [], unseen: [], gone: [] };
      const here = new Set(files.map((f) => f.path));
      for (const f of files) {
        const v = now[f.path], saw = b.files[f.path], had = b.listed[f.path];
        if (!v) continue;
        if (saw === undefined && had === undefined) look.fresh.push(f.path);
        else if ((saw ?? had) !== v) look.changed.push(f.path);
        else if (saw === undefined) look.unseen.push(f.path);
      }
      if (!more) for (const p of Object.keys(b.files)) if (!here.has(p)) look.gone.push(p); // else it may stand past the end
      return look;
    },
    was(id, visit, path) {
      const dir = dirOf(id), v = base(id, visit)?.files[path];
      if (!dir || !v || !safe(v)) return undefined;
      try {
        return Buffer.from(Bun.gunzipSync(readFileSync(textFile(dir, v)))).toString("utf8");
      } catch {
        return undefined; // not text, or too much of it: shown whole
      }
    },
    saw(id, visit, files, read) {
      const dir = dirOf(id);
      if (!dir || typeof visit !== "string" || !visit) return Promise.resolve([]);
      const run = async () => {
        const got: { path: string; version: string; text?: string }[] = [];
        for (const f of files.slice(0, 100)) {
          if (typeof f?.path !== "string" || cleanRel(f.path) !== f.path || !safe(f.version)) continue;
          // It moved on while they read: what they saw isn't there to keep, and they haven't seen what is.
          try {
            const r = await read(f.path);
            if (!r.tooBig && r.version !== f.version) continue;
            got.push({ path: f.path, version: f.version, ...(r.text !== undefined ? { text: r.text } : {}) });
          } catch (e) {
            const code = (e as { code?: string }).code;
            // Deleted, or a link out of the working copy: known by its version. Anything else, its computer away: not kept.
            if (code === "missing" ? f.version === "gone" : code === "outside") got.push({ path: f.path, version: f.version });
          }
        }
        if (!got.length) return [];
        const old = load(id), at = new Date(clock.now()).toISOString();
        const k: Kept = !old
          ? { visit, now: { at, files: obj(undefined), listed: obj(undefined) } }
          : old.visit === visit
            ? old
            : { visit, before: old.now, now: { at, files: obj(old.now.files), listed: obj(old.now.listed) } };
        k.now.at = at;
        const list = lists.get(id);
        if (list) {
          k.now.listed = obj(list);
          for (const p of Object.keys(k.now.files)) if (!(p in list)) delete k.now.files[p]; // back as it was, and said so
        }
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        let left = SEEN_BYTES;
        for (const n of readdirSync(dir)) if (n.endsWith(".gz")) left -= statSync(join(dir, n)).size;
        for (const f of got) {
          if (Object.keys(k.now.files).length >= MAX_FILES && !(f.path in k.now.files)) break;
          k.now.files[f.path] = k.now.listed[f.path] = f.version;
          if (f.text === undefined || existsSync(textFile(dir, f.version))) continue;
          const zip = Bun.gzipSync(Buffer.from(f.text));
          if (zip.length > left) continue;
          left -= zip.length;
          writeFileSync(textFile(dir, f.version), zip, { mode: 0o600 });
        }
        const tmp = join(dir, "look.json.tmp");
        writeFileSync(tmp, JSON.stringify(k), { mode: 0o600 });
        renameSync(tmp, join(dir, "look.json"));
        // Texts neither look has any more.
        const held = new Set([...Object.values(k.now.files), ...Object.values(k.before?.files ?? {})].map((v) => `${v}.gz`));
        for (const n of readdirSync(dir)) if (n.endsWith(".gz") && !held.has(n)) unlinkSync(join(dir, n));
        sweep();
        return got.map((f) => f.path);
      };
      // One at a time for a task: two devices reading it keep both.
      const next = (busy.get(id) ?? Promise.resolve()).then(run, run);
      busy.set(id, next);
      void next.then(() => busy.get(id) === next && busy.delete(id), () => busy.get(id) === next && busy.delete(id));
      return next;
    },
  };
}
