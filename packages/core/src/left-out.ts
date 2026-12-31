// D1212 (design/backup.md "What didn't come back"): what this home came back, or moved here, without. The one record of it:
// every screen says what is in here, and only the person's own "Try again" goes on with it. No night ever does.
//
// Try again has two halves. While Ducter runs, what the place gives by now is read beside the home (backup-back.ts `tryAgain`);
// at the next start, before anything opens the Log, `settleAgain` puts it in. A kill anywhere in between is done again.
import { type Met, withKnown } from "./media-met.ts";
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, constants, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import type { Left, Missing } from "@ducter/protocol/src/backup.ts";
import { DamagedError, type FilePart, type LogPart, type LogRow, MISSING, readPiece, type Shelf, type Stretch, within } from "./backup-pieces.ts";
import { AGAIN_ROWS, againOf, type AgainRows, type Forget } from "./forget.ts";
import { bringWords, putRows } from "./log.ts";
import { FROM, sameFile, syncDir, syncFile, whatIs, writeDurable } from "./move-state.ts";

export const LEFT_OUT = "left-out.json";
export { FROM };
export interface LeftFile {
  /** `ducter.db`: the Log's small tables. */
  path: string;
  /** What is to come, exactly as the backup it came back from names it. Absent: nothing could bring it, or no backup is known to have it. */
  part?: FilePart;
  /** When that backup was made, and the place it is in, by its mark. */
  at?: string;
  in?: string;
}
export interface LeftHole extends Missing {
  at: Stretch;
  /** The pieces that hold it, each in its place. */
  parts?: (LogPart & { in: string })[];
  /** And its entries whose words lie apart, as `Backup.words` names them. */
  words?: [seq: number, name: string, line: string][];
}
export interface LeftOut {
  v: 1;
  /** When this home came back. What nothing can bring is said for a month from then. */
  since?: string;
  files: LeftFile[];
  /** Which entry shows each of the first few (media-met.ts). */
  met?: Met;
  missing?: LeftHole[];
  /** Each of those places by its mark: what it is called, where it is, and whose key opens it (`idOf`). */
  places?: Record<string, { name: string; at: string; key: string }>;
  /** What the backup had only as it was at another time, or as parts of several. `since`: when that came, later than the rest. */
  older?: { path: string; at?: string; torn?: true; since?: string }[];
  /** The last Try again found something that this computer couldn't take. */
  stuck?: true;
  /** What was put in FROM: what is there is said by the folder itself. `at`: as it was then. */
  came?: { as: string; at: string; torn?: true }[];
  /** It is there and says nothing, and nor does the copy of it; or the backup's own was so: nobody knows what came along. */
  damaged?: true;
}
/** Each thing once. Every restore adds what the backup says to what its home had said before, and one part holds many entries: said again each time, it grew by itself. */
const once = <T>(all: T[]): T[] => [...new Map(all.map((x) => [JSON.stringify(x), x])).values()];
export const collapsed = (l: LeftOut): LeftOut => ({
  ...l,
  files: once(l.files),
  ...(l.missing ? { missing: once(l.missing.map((m) => ({ ...m, ...(m.parts ? { parts: once(m.parts) } : {}), ...(m.words ? { words: once(m.words) } : {}) }))) } : {}),
  ...(l.older ? { older: once(l.older) } : {}),
  ...(l.came ? { came: once(l.came) } : {}),
});
const copyOf = (dir: string) => join(dir, "backup-work", LEFT_OUT);
export function readLeft(dir: string): LeftOut | undefined {
  const there = [join(dir, LEFT_OUT), copyOf(dir)].filter((x) => existsSync(x));
  for (const x of there)
    try {
      const l = JSON.parse(readFileSync(x, "utf8")) as LeftOut;
      if (Array.isArray(l.files)) return collapsed(l);
    } catch {}
  return there.length ? { v: 1, files: [], damaged: true } : undefined;
}
/** Written also when nothing is in it: only that says that everything came along. */
export function writeLeft(dir: string, l: LeftOut): void {
  const used = new Set([...l.files.map((x) => x.in), ...(l.missing ?? []).flatMap((m) => m.parts?.map((p) => p.in))]);
  const places = Object.entries(l.places ?? {}).filter(([mark]) => used.has(mark));
  const o = collapsed(l);
  const is = { ...o, missing: o.missing?.length ? o.missing : undefined, places: places.length ? Object.fromEntries(places) : undefined, stuck: places.length ? l.stuck : undefined } satisfies LeftOut;
  mkdirSync(dirname(copyOf(dir)), { recursive: true, mode: 0o700 });
  for (const x of [copyOf(dir), join(dir, LEFT_OUT)]) writeDurable(x, is);
}

const SAY_DAYS = 30 * 86_400_000;
/** What lies in FROM, whoever put it there. Undefined: it is there, and nobody can look. */
function lying(dir: string): string[] | undefined {
  try {
    return readdirSync(join(dir, FROM), { recursive: true, withFileTypes: true }).filter((x) => x.isFile() && x.name !== ".DS_Store").map((x) => relative(dir, join(x.parentPath, x.name)).split(sep).join("/")).sort();
  } catch (e) {
    return (e as { code?: string }).code === "ENOENT" ? [] : undefined;
  }
}
/** What it is, for whoever finds it: keys, sign-ins that are locked, a list of Ducter's own, or (absent) somebody's file. */
const kindOf = (path: string) => ({ keys: "keys", saved: "saved", list: "own", content: undefined } as const)[whatIs(path) ?? "content"];
/** Where backups go now: by its mark, and the key they are made with. */
export interface Now {
  mark?: string;
  key?: string;
}
/** As a screen has it. `whole`: worked out from what is here, never remembered: the record is there, and nothing was ever less than it should be, or all of that came. `at` absent: nobody asks about places. */
export function leftView(dir: string, at?: Now, now = Date.now()): Left {
  const l = readLeft(dir);
  if (!l) return {};
  const some = <T>(all: T[]) => ({ n: all.length, some: all.slice(0, 5) });
  const isLate = (since = l.since) => !since || now - Date.parse(since) < SAY_DAYS;
  const lately = isLate();
  const older = (l.older ?? []).filter((x) => isLate(x.since)).map(({ since: _, ...x }) => x);
  const without = [...new Set(l.files.filter((x) => x.part || lately).map((x) => x.path))];
  const lies = lying(dir);
  const came = (lies ?? []).map((path) => ({ path, was: l.came?.find((x) => x.as === path), what: kindOf(path) }));
  // Asked again (`again`), chosen again (`in`: the key here opens it), or only opened with the passphrase from then (`old`).
  const others = at ? Object.entries(l.places ?? {}).filter(([m]) => m !== at.mark).map(([, p]) => p) : [];
  const own = others.filter((p) => p.key === at!.key).map((p) => p.name);
  const old = others.filter((p) => p.key !== at!.key).map(({ name, at }) => ({ name, at }));
  const ready = readAgain(dir);
  return {
    ...(!l.files.length && !l.missing?.length && !l.older?.length && !l.damaged && lies && !came.length ? { whole: true } : {}),
    ...(without.length ? { without: withKnown(dir, some(without), l.met) } : {}),
    ...(older.length ? { older: some(older) } : {}),
    ...(l.missing?.length ? { missing: l.missing.map(({ entries, from, to }) => ({ entries, ...(from ? { from } : {}), to })) } : {}),
    ...(own.length ? { in: own } : {}),
    ...(old.length ? { old } : {}),
    ...(came.length ? { came: some(came.map(({ path, was, what }) => ({ path, ...(was ? { at: was.at } : {}), ...(was?.torn ? { torn: true as const } : {}), ...(what ? { what } : {}) }))) } : {}),
    ...(l.damaged ? { damaged: true } : {}),
    ...(at?.mark && l.places?.[at.mark] ? { again: true } : {}),
    ...(l.stuck ? { stuck: true } : {}),
    ...(ready ? { ready: { files: ready.files.length, entries: ready.entries } } : {}),
  };
}

/** One file from its pieces, each written as it is read, so it may be larger than what this computer can hold. */
export async function writePieces(shelf: Pick<Shelf, "store" | "key">, f: FilePart, to: string, each?: (bytes: number) => Promise<void> | void): Promise<void> {
  const fd = openSync(to, "wx", 0o600);
  try {
    let size = 0;
    for (const p of f.pieces) {
      const b = await readPiece(shelf.store, shelf.key, p);
      for (let at = 0; at < b.length; ) at += writeSync(fd, b, at);
      size += b.length;
      await each?.(b.length);
    }
    if (size !== f.size) throw new DamagedError(f.path);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // Nobody else is let in, whoever was before.
  if (f.run) chmodSync(to, 0o700);
  if (f.time) utimesSync(to, f.time / 1000, f.time / 1000);
}
/** There under this name, or false: something else has it already. The same is as good. Twice is once: it can be killed anywhere. */
function put(from: string, to: string): boolean {
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  const [is, its] = [lstatSync(to, { throwIfNoEntry: false }), lstatSync(from)];
  if (is && !sameFile(from, to, its, is)) return false;
  if (is) return rmSync(from), true;
  try {
    renameSync(from, to);
  } catch (e) {
    if ((e as { code?: string }).code !== "EXDEV") throw e;
    // A folder of ours may be a link to another disk. Under its name only once all of it is there.
    const tmp = join(dirname(to), `.ducter-${createHash("sha256").update(to).digest("hex").slice(0, 16)}.tmp`);
    try {
      rmSync(tmp, { force: true });
      copyFileSync(from, tmp, constants.COPYFILE_EXCL);
      chmodSync(tmp, its.mode & 0o700);
      utimesSync(tmp, its.atimeMs / 1000, its.mtimeMs / 1000);
      syncFile(tmp);
      renameSync(tmp, to);
    } catch (x) {
      rmSync(tmp, { force: true });
      throw x;
    }
    syncDir(dirname(to));
    return rmSync(from), true;
  }
  syncDir(dirname(to)); // before the record says that it is here
  return true;
}

// ---------- Try again: the second half ----------

/** What was read from the place and waits for a start: each file as `f<n>` by its `f`, and the Log's rows. */
export interface Again {
  v: 1;
  files: (LeftFile & { f: number })[];
  entries: number;
  /** What the place knows to be forgotten. This home's own is read when it is put in. */
  forgets: Forget[];
}
const READY = "ready.json";
export { againOf };
export const readAgain = (dir: string): Again | undefined => {
  try {
    return JSON.parse(readFileSync(join(againOf(dir), READY), "utf8")) as Again;
  } catch {
    return undefined;
  }
};
/** Not to be put in any more, all of it in one step: what is left of it half-way must never look like something to put in. */
function dropAgain(dir: string): void {
  const [is, gone] = [againOf(dir), `${againOf(dir)}.gone`];
  rmSync(gone, { recursive: true, force: true });
  try {
    renameSync(is, gone);
  } catch (e) {
    if ((e as { code?: string }).code !== "ENOENT") throw e;
  }
  rmSync(gone, { recursive: true, force: true });
}
export function readyAgain(dir: string, a: Again, rows: LogRow[], done: Map<number, string[]>): void {
  const from = againOf(dir, true);
  dropAgain(dir);
  writeDurable(join(from, AGAIN_ROWS), { rows, done: [...done] } satisfies AgainRows);
  writeDurable(join(from, READY), a);
  renameSync(from, againOf(dir));
}
/**
 * Before the Log is opened, with nothing running in this folder. A kill anywhere is done again at the next start; anything else ends
 * here, once: each thing by itself goes in or stays on the list, that it couldn't is said (`stuck`), and what was found is gone. So
 * there is never a start that does the same for ever, and the person's next Try again begins anew.
 */
export function settleAgain(dir: string): void {
  const [a, l] = [readAgain(dir), readLeft(dir)];
  if (a && l) {
    const from = againOf(dir);
    let stuck = false;
    const each = (f: () => void) => {
      try {
        f();
      } catch (e) {
        stuck = true;
        console.warn("[backup] this was found and couldn't be put in:", (e as Error).message);
      }
    };
    each(() => {
      const { rows, done } = JSON.parse(readFileSync(join(from, AGAIN_ROWS), "utf8")) as AgainRows;
      using db = new Database(join(dir, "ducter.db"));
      db.exec("PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL; PRAGMA secure_delete = ON");
      bringWords(db, () => (putRows(db, rows as LogRow[], MISSING), new Map(done)), a.forgets);
      l.missing = stillMissing(l, holesIn(db));
      writeLeft(dir, l);
    });
    for (const e of a.files)
      each(() => {
        const is = join(from, `f${e.f}`);
        if (existsSync(is)) putFile(dir, is, e, l);
        else if (!lstatSync(join(dir, e.path), { throwIfNoEntry: false })) return; // put before a kill, or nobody knows
        l.files = l.files.filter((x) => x.path !== e.path || x.part?.pieces.join() !== e.part!.pieces.join());
        writeLeft(dir, l);
      });
    if (stuck !== Boolean(l.stuck)) each(() => writeLeft(dir, { ...l, stuck: stuck || undefined } as LeftOut));
  }
  dropAgain(dir);
  rmSync(againOf(dir, true), { recursive: true, force: true });
}
/** In its own place when nothing is there and no later one of it is still to come: nothing runs, so nothing has read or written it as anything else. Otherwise beside, in FROM, and what is here stays; also when its place can't take it, and under a plain name when that one can't be there either. */
function putFile(dir: string, from: string, e: LeftFile, l: LeftOut): void {
  const { asOf, torn: parts } = e.part!;
  const [at, torn] = [asOf ?? e.at!, parts ? { torn: true as const } : {}];
  /** Undefined: that place can't take it. */
  const may = (to: string) => {
    try {
      return put(from, join(dir, to));
    } catch {
      return undefined;
    }
  };
  if (!l.files.some((x) => x.path === e.path && x.at && x.at > e.at!) && may(e.path)) {
    // Not as it last was, and nobody can give a better one: said as of a restore.
    if (asOf || parts) l.older = [...(l.older ?? []).filter((x) => x.path !== e.path), { path: e.path, ...(asOf ? { at: asOf } : {}), ...torn, since: new Date().toISOString() }];
    return;
  }
  const path = e.path.startsWith(`${FROM}/`) ? e.path : `${FROM}/${e.path}`; // it lay there then
  const ext = extname(path);
  const plain = `${FROM}/${createHash("sha256").update(e.path).digest("hex").slice(0, 12)}${/^\.\w{1,10}$/.test(ext) ? ext : ""}`;
  for (let n = 1, as = path; n < 100; as = `${path.slice(0, path.length - ext.length)} (${at.slice(0, 10)}${n > 1 ? `, ${n}` : ""})${ext}`, n++) {
    const is = may(as) ?? put(from, join(dir, (as = plain)));
    if (!is) continue;
    l.came = [...(l.came ?? []).filter((x) => x.as !== as), { as, at, ...torn }];
    return;
  }
  throw new Error("no name left for it");
}
/** As the Log is, whatever the record says: it can have been written before those came, when the disk was full just then. */
export const stillMissing = (l: LeftOut | undefined, holes: Stretch[]): LeftHole[] => (l?.missing ?? []).flatMap((m) => ((n) => (n ? [{ ...m, entries: n }] : []))(within(holes, m.at.from, m.at.to).reduce((n, x) => n + x.to - x.from + 1, 0)));
/** What this Log lost before it came here. */
export function holesIn(db: Database): Stretch[] {
  const out: Stretch[] = [];
  for (const [seq] of db.query("SELECT seq FROM events WHERE kind = ? ORDER BY seq").values(MISSING) as [number][])
    if (out.at(-1)?.to === seq - 1) out.at(-1)!.to = seq;
    else out.push({ from: seq, to: seq });
  return out;
}
