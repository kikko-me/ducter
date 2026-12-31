// D1285: 直接改 / a small edit in place. The file is written where the task works (runner workbench.ts, `edit`); here
// the home keeps which lines the person wrote, under <dataDir>/edits/<task>/ (edits.json and the files as they left
// them, gzipped, readable by them alone), so that the page can say it when the task writes over one of them later. A
// day after the task is closed they are removed.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { realClock, type Clock } from "./clock.ts";
import type { WbAnswer, WbEdit, WbRequest } from "@ducter/protocol/src/workbench.ts";

export const EDITS_DIR = "edits";
const DAY = 24 * 3_600_000, MONTH = 30 * DAY, MOST = 50;
/** Words, not code: no test speaks for them. */
const PROSE = /\.(?:mdx?|txt|rst|adoc)$/i;

type Edited = Extract<WbAnswer, { op: "edit" }>;
type EditReq = Extract<WbRequest, { op: "edit" }>;
/** from and to: its lines in the file as they left it (`base`, that file's version). */
interface Kept extends Omit<WbEdit, "now" | "out"> {
  base: string;
}

export interface Edits {
  /** They wrote it, and its computer has said so. */
  saved(taskId: string, req: EditReq, a: Edited, look: Look): Promise<void>;
  /** Their lines as they stand now; pr: a pull request is open, so whether each is in it is told, too. */
  standing(taskId: string, look: Look, pr: boolean): Promise<WbEdit[]>;
  /** Their edits, saved after `since`, that the pull request (at `head`, when it is known) doesn't have: in which files, or that it can't be told. */
  leftOut(taskId: string, look: Look, head: string | undefined, since: number): Promise<{ files: string[]; unsure?: true }>;
  done(taskId: string, id: string): Promise<void>;
  /** When they last edited code there. */
  lastCode(taskId: string): number | undefined;
}
export type Look = (req: Extract<WbRequest, { op: "edit_look" }>) => Promise<Edited>;

export function createEdits(o: { dataDir: string; clock?: Pick<Clock, "now">; closed: (taskId: string) => boolean }): Edits {
  const root = join(o.dataDir, EDITS_DIR), clock = o.clock ?? realClock;
  const dirOf = (id: string) => (/^[\w-]{1,120}$/.test(id) ? join(root, id) : undefined);
  const busy = new Map<string, Promise<unknown>>();
  let swept = 0;
  /** One at a time for a task. */
  const inTurn = <T>(id: string, run: () => Promise<T>): Promise<T> => {
    const next = (busy.get(id) ?? Promise.resolve()).then(run, run);
    const free = () => void (busy.get(id) === next && busy.delete(id));
    busy.set(id, next);
    next.then(free, free);
    return next;
  };
  const load = (id: string): Kept[] => {
    const dir = dirOf(id);
    try {
      const k = dir && (JSON.parse(readFileSync(join(dir, "edits.json"), "utf8")) as { edits?: Kept[] });
      return k && Array.isArray(k.edits) ? k.edits.filter((e) => typeof e?.id === "string" && typeof e.path === "string" && (e.text === null || typeof e.text === "string") && typeof e.base === "string") : [];
    } catch {
      return [];
    }
  };
  const safe = (v: string) => /^[\w-]{1,40}$/.test(v);
  const text = (id: string, base: string): string | undefined => {
    try {
      return safe(base) ? Buffer.from(Bun.gunzipSync(readFileSync(join(dirOf(id)!, `${base}.gz`)))).toString("utf8") : undefined;
    } catch {
      return undefined;
    }
  };
  const keep = (id: string, edits: Kept[]) => {
    const dir = dirOf(id)!;
    if (!edits.length) return rmSync(dir, { recursive: true, force: true });
    const tmp = join(dir, "edits.json.tmp");
    writeFileSync(tmp, JSON.stringify({ edits }), { mode: 0o600 });
    renameSync(tmp, join(dir, "edits.json"));
    const held = new Set(edits.map((e) => `${e.base}.gz`));
    for (const n of readdirSync(dir)) if (n.endsWith(".gz") && !held.has(n)) rmSync(join(dir, n), { force: true });
  };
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
        if (now - statSync(join(root, id, "edits.json")).mtimeMs > (o.closed(id) ? DAY : MONTH)) rmSync(join(root, id), { recursive: true, force: true });
      } catch {
        rmSync(join(root, id), { recursive: true, force: true });
      }
  };

  return {
    saved: (id, req, a, look) =>
      inTurn(id, async () => {
        const dir = dirOf(id);
        if (!dir || !a.saved || !safe(a.version)) return;
        const at = new Date(clock.now()).toISOString(), key = typeof req.id === "string" ? req.id.slice(0, 64) : `e${clock.now().toString(36)}`;
        // The others of this file are held against it as it is now; what this one covers, or undoes, is gone with it.
        const out: Kept[] = [];
        for (const e of load(id)) {
          if (e.id === key) continue;
          if (e.path !== a.path) {
            out.push(e);
            continue;
          }
          const covered = (from: number, to: number) => from <= a.to && to >= a.from;
          if (e.base === a.version) {
            if (!covered(e.from, e.to)) out.push(e);
            continue;
          }
          const was = text(id, e.base);
          if (was === undefined) continue;
          try {
            const now = await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text });
            if (covered(now.from, now.to)) continue;
            // Written over by the task: said when the page is next read, from where it was.
            out.push(now.now !== undefined ? e : { ...e, from: now.from, to: now.to, base: a.version });
          } catch {
            out.push(e);
          }
        }
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(join(dir, `${a.version}.gz`), Bun.gzipSync(Buffer.from(a.text)), { mode: 0o600 });
        if (!req.undo) {
          const before = req.to < req.from ? null : req.was.split("\n").slice(req.from - 1, req.to).join("\n").replace(/\r$/gm, "");
          out.push({ id: key, path: a.path, from: a.from, to: a.to, text: req.text, before, at, base: a.version });
        }
        keep(id, out.slice(-MOST));
        sweep();
      }),
    standing: (id, look, pr) =>
      inTurn(id, async () => {
        const out: WbEdit[] = [];
        for (const { base, ...e } of load(id)) {
          const was = text(id, base);
          if (was === undefined) continue;
          try {
            const a = await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text, ...(pr ? { out: true } : {}) });
            out.push({ ...e, from: a.from, to: a.to, ...(a.now !== undefined ? { now: a.now } : {}), ...(pr && a.out && a.now === undefined ? { out: true as const } : {}) });
          } catch (err) {
            // The task took the file away. Anything else, its computer away or older: nothing is said.
            if ((err as { code?: string }).code === "missing") out.push({ ...e, now: null });
          }
        }
        return out;
      }),
    leftOut: (id, look, head, since) =>
      inTurn(id, async () => {
        const files = new Set<string>();
        let unsure = false;
        for (const e of load(id)) {
          if (!(Date.parse(e.at) > since)) continue;
          const was = text(id, e.base);
          if (was === undefined) continue;
          try {
            const a = await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text, out: true, ...(head ? { head } : {}) });
            // Written over by the task: its page says so, with both, and theirs isn't in the file to be left behind.
            if (a.now !== undefined) continue;
            if (a.out) files.add(e.path);
            else if (a.unsure) unsure = true;
          } catch (err) {
            if ((err as { code?: string }).code !== "missing") unsure = true;
          }
        }
        return { files: [...files], ...(unsure ? { unsure } : {}) };
      }),
    done: (id, key) =>
      inTurn(id, async () => {
        const all = load(id), left = all.filter((e) => e.id !== key);
        if (left.length < all.length) keep(id, left);
      }),
    lastCode: (id) => {
      const t = load(id).filter((e) => !PROSE.test(e.path)).map((e) => Date.parse(e.at)).filter(Number.isFinite);
      return t.length ? Math.max(...t) : undefined;
    },
  };
}
