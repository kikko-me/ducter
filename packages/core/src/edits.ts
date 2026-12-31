// D1285: 直接改 / a small edit in place. The file is written where the task works (runner edit-in-place.ts); here the home
// keeps two things under <dataDir>/edits/<task>/ (edits.json, and the files as they left them, gzipped, readable by them
// alone). Which files they touched, by an edit or by taking one back, noted before anything is sent: no merge of a pull
// request goes past one that isn't in it. And which lines they wrote, so that the page can say it when the task writes
// over one of them later. A day after the task is closed, its pull request merged, they are removed.
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { realClock, type Clock } from "./clock.ts";
import { cleanRel, type WbAnswer, type WbEdit, type WbRequest } from "@ducter/protocol/src/workbench.ts";

export const EDITS_DIR = "edits";
const DAY = 24 * 3_600_000;
/** Lines the page holds against what the task writes. The files they are in are kept without end. */
const MOST = 50;
/** Words, not code: no test speaks for them. */
const PROSE = /\.(?:mdx?|txt|rst|adoc)$/i;

type Edited = Extract<WbAnswer, { op: "edit" }>;
type EditReq = Extract<WbRequest, { op: "edit" }>;
/** from and to: its lines in the file as they left it (`base`, that file's version). */
interface Kept extends Omit<WbEdit, "now" | "out"> {
  base: string;
  /** What it stands in for: back when it is taken back. */
  under?: Kept[];
}
/** A file they touched: when last, the commit the copy stood on, and the file as they left it. */
interface Touched {
  at: number;
  head?: string;
  version?: string;
  /** Whether it was written was never heard. */
  lost?: true;
  /** What was noted of it can't be read, or never came: that it is in can't be told. */
  unknown?: true;
}
interface Of {
  edits: Kept[];
  files: Map<string, Touched>;
}
/** Any other way they change a file of the copy: the whole-file editor, and putting a file back. */
export interface Touch { path: string; version?: string; head?: string; /** Nothing was written: they choose first. */ clashes?: unknown }
/** Nothing was written, for certain. */
const NOT = new Set(["outside", "missing", "too_big", "binary", "not_text", "conflict", "merging", "busy"]);
const unwritten = (e: unknown) => ((x) => NOT.has(x.code ?? "") || x.sent === false)(e as { code?: string; sent?: boolean });

export interface LeftFile {
  path: string;
  /** When they last touched it. */
  at: number;
}
export interface Edits {
  /** An edit, or one taken back: noted, sent, and kept once its computer has said it is written. */
  write(taskId: string, req: EditReq, send: () => Promise<Edited>, look: Look): Promise<Edited>;
  /** The same for a file they changed whole. */
  whole<T extends Touch>(taskId: string, path: string, send: () => Promise<T>, look: Look): Promise<T>;
  /** Their lines as they stand now; over: files where they are gone, whatever the lines look like. */
  standing(taskId: string, look: Look, over?: readonly string[]): Promise<WbEdit[]>;
  /** The files they touched after `since` that aren't in the pull request (at `head`; none: as this copy last heard of
   *  it) as they are in the copy. unsure: that can't be told of these.
   *  over: the task changed it since, so it is in neither; by its lines, too, where `look` is given. A path of "":
   *  what was noted of this task can't be read at all. */
  leftOut(taskId: string, ask: AskIn, head: string | undefined, since: number, look?: Look): Promise<{ out: LeftFile[]; unsure: LeftFile[]; over: LeftFile[] }>;
  /** Every task whose files they touched. */
  tasks(): string[];
  /** When they last touched a file there; 0: never. */
  touched(taskId: string): number;
  done(taskId: string, id: string): Promise<void>;
  /** When they last edited code there. */
  lastCode(taskId: string): number | undefined;
}
export type AskIn = (req: Extract<WbRequest, { op: "edits_in" }>) => Promise<Extract<WbAnswer, { op: "edits_in" }>>;
export type Look = (req: Extract<WbRequest, { op: "edit_look" }>) => Promise<Edited>;

/** What a merge would leave behind of theirs, in every one of these copies. */
export async function leftIn(edits: Edits, copies: readonly string[], run: (taskId: string, req: WbRequest) => Promise<WbAnswer>, head: string, since: number): Promise<(LeftFile & { taskId: string; unsure?: true; over?: true })[]> {
  const out: (LeftFile & { taskId: string; unsure?: true; over?: true })[] = [];
  for (const taskId of copies) {
    const l = await edits.leftOut(taskId, async (q) => (await run(taskId, q)) as Extract<WbAnswer, { op: "edits_in" }>, head, since, async (q) => (await run(taskId, q)) as Edited);
    out.push(...l.out.map((f) => ({ taskId, ...f })), ...l.over.map((f) => ({ taskId, ...f, over: true as const })), ...l.unsure.map((f) => ({ taskId, ...f, unsure: true as const })));
  }
  return out;
}

export function createEdits(o: { dataDir: string; clock?: Pick<Clock, "now">; /** Nothing is left to merge of it, and its copy is gone. */ closed: (taskId: string) => boolean; /** The files they touched there as the Log has them, for when the notes here can't be read. */ named?: (taskId: string) => string[] }): Edits {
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
  const okay = (e: Kept) => typeof e?.id === "string" && typeof e.path === "string" && (e.text === null || typeof e.text === "string") && typeof e.base === "string";
  const load = (id: string): Of => {
    const dir = dirOf(id);
    let k: { edits?: Kept[]; files?: Record<string, Touched> } = {};
    if (!dir) return { edits: [], files: new Map() };
    const p = join(dir, "edits.json");
    try {
      k = JSON.parse(readFileSync(p, "utf8"));
      if (!k || typeof k !== "object" || !k.files || typeof k.files !== "object") throw new Error("not what Ducter wrote");
    } catch (e) {
      if ((e as { code?: string }).code === "ENOENT") return { edits: [], files: new Map() };
      // Something was noted and can't be read: never taken for nothing.
      console.warn(`[edits] ${id}: ${(e as Error).message}`);
      let at = clock.now();
      try {
        at = statSync(p).mtimeMs;
      } catch {}
      const names = o.named?.(id) ?? [];
      return { edits: [], files: new Map((names.length ? names : [""]).map((x) => [x, { at, unknown: true as const }])) };
    }
    return { edits: (Array.isArray(k.edits) ? k.edits : []).filter(okay), files: new Map(Object.entries(k.files ?? {}).filter(([, t]) => typeof t?.at === "number")) };
  };
  const safe = (v: string) => /^[\w-]{1,40}$/.test(v);
  const text = (id: string, base: string): string | undefined => {
    try {
      return safe(base) ? Buffer.from(Bun.gunzipSync(readFileSync(join(dirOf(id)!, `${base}.gz`)))).toString("utf8") : undefined;
    } catch {
      return undefined;
    }
  };
  const keep = (id: string, k: Of) => {
    const dir = dirOf(id)!;
    if (!k.edits.length && !k.files.size) return rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = join(dir, "edits.json.tmp"), fd = openSync(tmp, "w", 0o600);
    try {
      writeFileSync(fd, JSON.stringify({ edits: k.edits, files: Object.fromEntries(k.files) }));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, join(dir, "edits.json"));
    const held = new Set(k.edits.flatMap((e) => [e, ...(e.under ?? [])]).map((e) => `${e.base}.gz`));
    for (const n of readdirSync(dir)) if (n.endsWith(".gz") && !held.has(n)) rmSync(join(dir, n), { force: true });
  };
  /** Later than any before it, so that two in one moment are two. */
  const touch = (k: Of, path: string, as: Omit<Touched, "at">) => {
    const at = Math.max(clock.now(), ...[...k.files.values()].map((t) => t.at + 1)), h = as.head ?? k.files.get(path)?.head;
    k.files.set(path, { ...as, at, ...(h ? { head: h } : {}) });
  };
  /** Noted before it is sent; taken back only when nothing was written for certain. */
  const around = async <T>(id: string, raw: string, as: Omit<Touched, "at">, send: () => Promise<T>, after: (path: string, a: T) => Promise<boolean>): Promise<T> => {
    const path = cleanRel(raw);
    if (!dirOf(id) || !path) return send();
    const k = load(id), was = k.files.get(path);
    touch(k, path, as);
    keep(id, k);
    const back = () => {
      const k = load(id);
      if (was) k.files.set(path, was);
      else k.files.delete(path);
      keep(id, k);
    };
    let a: T;
    try {
      a = await send();
    } catch (e) {
      // Whether it was written can't be told: it stays noted, and is asked about by file.
      if (unwritten(e)) back();
      throw e;
    }
    if (!(await after(path, a))) back();
    return a;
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
        if (o.closed(id) && now - statSync(join(root, id, "edits.json")).mtimeMs > DAY) rmSync(join(root, id), { recursive: true, force: true });
      } catch {
        rmSync(join(root, id), { recursive: true, force: true });
      }
  };

  /** It is written: which lines are theirs now. */
  const wrote = async (id: string, req: EditReq, a: Edited, look: Look) => {
    const k = load(id);
    touch(k, a.path, { version: a.version, ...(a.head ? { head: a.head } : {}) });
    // Down before the rest is worked out: whatever happens to that, the file is known.
    keep(id, k);
    if (!safe(a.version)) return;
    const at = new Date(clock.now()).toISOString(), key = typeof req.id === "string" ? req.id.slice(0, 64) : `e${clock.now().toString(36)}`;
    // The others of this file are held against it as it is now; what this one covers is under it, and back when it goes.
    const out: Kept[] = [], under: Kept[] = [];
    for (const e of k.edits) {
      if (e.id === key) {
        if (req.undo) out.push(...(e.under ?? []));
        else under.push(...(e.under ?? []));
        continue;
      }
      if (e.path !== a.path) {
        out.push(e);
        continue;
      }
      const covered = (from: number, to: number) => from <= a.to && to >= a.from;
      const { under: _, ...one } = e;
      if (e.base === a.version) {
        if (!req.undo && covered(e.from, e.to)) under.push(one);
        else out.push(e);
        continue;
      }
      const was = text(id, e.base);
      if (was === undefined) continue;
      try {
        const now = await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text });
        // Taking one back covers nothing: another that stood there is still theirs.
        if (!req.undo && covered(now.from, now.to)) under.push(one);
        // Written over by the task: said when the page is next read, from where it was.
        else out.push(now.now !== undefined ? e : { ...e, from: now.from, to: now.to, base: a.version });
      } catch {
        out.push(e);
      }
    }
    writeFileSync(join(dirOf(id)!, `${a.version}.gz`), Bun.gzipSync(Buffer.from(a.text)), { mode: 0o600 });
    if (!req.undo) {
      const before = req.to < req.from ? null : req.was.split("\n").slice(req.from - 1, req.to).join("\n").replace(/\r$/gm, "");
      out.push({ id: key, path: a.path, from: a.from, to: a.to, text: req.text, before, at, base: a.version, ...(under.length ? { under: under.slice(-MOST) } : {}) });
    }
    keep(id, { ...k, edits: out.slice(-MOST) });
    sweep();
  };

  return {
    // Whole in its turn: a merge that asks what is left out hears of it only once this one is over.
    write: (id, req, send, look) =>
      inTurn(id, () =>
        around(id, req.path, { lost: true }, send, async (_, a) => {
          if (a.saved) await wrote(id, req, a, look).catch((e) => console.warn(`[edits] ${(e as Error).message}`));
          return !!a.saved;
        }),
      ),
    whole: (id, path, send, look) =>
      inTurn(id, async () => {
        // What the task wrote over before this isn't by their hand: the page goes on saying it.
        const over = new Set<string>();
        for (const e of load(id).edits) {
          const was = e.path === cleanRel(path) ? text(id, e.base) : undefined;
          if (was !== undefined) await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text }).then((x) => x.now !== undefined && over.add(e.id), () => {});
        }
        return around(id, path, { unknown: true }, send, async (_, a) => {
          if (a.clashes) return false;
          const k = load(id);
          touch(k, a.path, { ...(a.version === undefined ? {} : { version: a.version }), ...(a.head ? { head: a.head } : {}) });
          keep(id, k);
          // A line of theirs that is gone by this went by their own hand: nobody wrote over it.
          const left: Kept[] = [];
          for (const e of k.edits) {
            const was = e.path === a.path && !over.has(e.id) ? text(id, e.base) : undefined;
            const gone = was !== undefined && (await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text }).then((x) => x.now !== undefined, (err) => (err as { code?: string }).code === "missing"));
            if (!gone) left.push(e);
          }
          if (left.length < k.edits.length) keep(id, { ...k, edits: left });
          return true;
        });
      }),
    standing: (id, look, over = []) =>
      inTurn(id, async () => {
        const out: WbEdit[] = [], there = new Map<WbEdit, string | null>();
        for (const { base, under: _, ...e } of load(id).edits) {
          const was = text(id, base);
          if (was === undefined) continue;
          try {
            const a = await look({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text });
            const one: WbEdit = { ...e, from: a.from, to: a.to, ...(a.now !== undefined ? { now: a.now } : {}) };
            out.push(one);
            there.set(one, a.to < a.from ? null : a.text.split("\n").slice(a.from - 1, a.to).join("\n").replace(/\r$/gm, ""));
          } catch (err) {
            // The task took the file away. Anything else, its computer away or older: nothing is said.
            if ((err as { code?: string }).code === "missing") out.push({ ...e, now: null });
          }
        }
        // Put aside among lines like it: which of them is gone can't be seen, so the last one says it.
        for (const path of over) {
          const its = out.filter((e) => e.path === path), last = its.at(-1);
          if (last && its.every((e) => e.now === undefined) && there.has(last) && there.get(last) !== last.text) last.now = there.get(last)!;
        }
        return out;
      }),
    leftOut: (id, ask, head, since, look) =>
      inTurn(id, async () => {
        const all = [...load(id).files].filter(([, t]) => t.at > since);
        if (!all.length) return { out: [], unsure: [], over: [] };
        const of = (names: string[]) => all.filter(([p]) => names.includes(p)).map(([path, t]) => ({ path, at: t.at }));
        try {
          const a = await ask({ op: "edits_in", files: all.map(([path, { at: _, unknown: __, ...t }]) => ({ path, ...t })), ...(head !== undefined ? { head } : {}) });
          if (a.gone) return { out: [], unsure: [], over: [] };
          const out = new Set(a.out), over = new Set(a.aside), unsure = new Set(a.unsure);
          for (const [p, t] of all) if (t.unknown && !out.has(p) && !over.has(p)) unsure.add(p);
          // In by its file; the lines they wrote may have been written over in a commit of the task's since.
          for (const e of look ? load(id).edits : []) {
            if (!all.some(([p]) => p === e.path) || [out, over, unsure].some((l) => l.has(e.path))) continue;
            const was = text(id, e.base);
            try {
              if (was === undefined) unsure.add(e.path);
              else if ((await look!({ op: "edit_look", path: e.path, was, from: e.from, to: e.to, text: e.text })).now !== undefined) over.add(e.path);
            } catch (err) {
              // Under another name now, which git followed.
              if ((err as { code?: string }).code !== "missing") unsure.add(e.path);
            }
          }
          return { out: of([...out]), unsure: of([...unsure]), over: of([...over]) };
        } catch {
          return { out: [], unsure: of(all.map(([p]) => p)), over: [] };
        }
      }),
    tasks: () => {
      try {
        return readdirSync(root);
      } catch {
        return [];
      }
    },
    touched: (id) => Math.max(0, ...[...load(id).files.values()].map((t) => t.at)),
    done: (id, key) =>
      inTurn(id, async () => {
        const k = load(id), left = k.edits.filter((e) => e.id !== key);
        if (left.length < k.edits.length) keep(id, { ...k, edits: left });
      }),
    lastCode: (id) => {
      const t = load(id).edits.filter((e) => !PROSE.test(e.path)).map((e) => Date.parse(e.at)).filter(Number.isFinite);
      return t.length ? Math.max(...t) : undefined;
    },
  };
}
