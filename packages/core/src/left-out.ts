// D1212 (design/backup.md "What didn't come back"): what this home came back, or moved here, without. The one record of it:
// every screen says what is in here, and only the person's own "Try again" goes on with it. No night ever does.
//
// Try again has two halves. While Ducter runs, what the place gives by now is read beside the home (backup-back.ts `tryAgain`);
// at the next start, before anything opens the Log, `settleAgain` puts it in. A kill anywhere in between is done again.
import { Database } from "bun:sqlite";
import { chmodSync, closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import type { Left, Missing } from "@ducter/protocol/src/backup.ts";
import { DamagedError, type FilePart, type LogPart, type LogRow, MISSING, readPiece, type Shelf, type Stretch, within } from "./backup-pieces.ts";
import type { Forget } from "./forget.ts";
import { bringWords, putRows } from "./log.ts";
import { noSuchName } from "./move-bundle.ts";
import { FROM, syncDir, whatIs, writeDurable } from "./move-state.ts";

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
}
export interface LeftOut {
  v: 1;
  /** When this home came back. What nothing can bring is said for a month from then. */
  since?: string;
  files: LeftFile[];
  missing?: LeftHole[];
  /** What each of those places is called, by its mark. */
  places?: Record<string, string>;
  /** What the backup had only as it was at another time, or as parts of several. */
  older?: { path: string; at?: string; torn?: true }[];
  /** What was put in FROM: what is there is said by the folder itself. `at`: as it was then. */
  came?: { as: string; at: string; torn?: true }[];
  /** It is there and says nothing, and nor does the copy of it; or the backup's own was so: nobody knows what came along. */
  damaged?: true;
}
const copyOf = (dir: string) => join(dir, "backup-work", LEFT_OUT);
export function readLeft(dir: string): LeftOut | undefined {
  const there = [join(dir, LEFT_OUT), copyOf(dir)].filter((x) => existsSync(x));
  for (const x of there)
    try {
      const l = JSON.parse(readFileSync(x, "utf8")) as LeftOut;
      if (Array.isArray(l.files)) return l;
    } catch {}
  return there.length ? { v: 1, files: [], damaged: true } : undefined;
}
/** Written also when nothing is in it: only that says that everything came along. */
export function writeLeft(dir: string, l: LeftOut): void {
  const used = new Set([...l.files.map((x) => x.in), ...(l.missing ?? []).flatMap((m) => m.parts?.map((p) => p.in))]);
  const places = Object.entries(l.places ?? {}).filter(([mark]) => used.has(mark));
  const is = { ...l, missing: l.missing?.length ? l.missing : undefined, places: places.length ? Object.fromEntries(places) : undefined } satisfies LeftOut;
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
/** As a screen has it. `whole`: worked out from what is here, never remembered: the record is there, and nothing was ever less than it should be, or all of that came. `mark`: where backups go now. */
export function leftView(dir: string, mark?: string, now = Date.now()): Left {
  const l = readLeft(dir);
  if (!l) return {};
  const some = <T>(all: T[]) => ({ n: all.length, some: all.slice(0, 5) });
  const lately = !l.since || now - Date.parse(l.since) < SAY_DAYS;
  const without = [...new Set(l.files.filter((x) => x.part || lately).map((x) => x.path))];
  const lies = lying(dir);
  const came = (lies ?? []).map((path) => ({ path, was: l.came?.find((x) => x.as === path), what: kindOf(path) }));
  const others = Object.entries(l.places ?? {}).filter(([m]) => mark && m !== mark).map(([, name]) => name);
  const ready = readAgain(dir);
  return {
    ...(!l.files.length && !l.missing?.length && !l.older?.length && !l.damaged && lies && !came.length ? { whole: true } : {}),
    ...(without.length ? { without: some(without) } : {}),
    ...(l.older?.length && lately ? { older: some(l.older) } : {}),
    ...(l.missing?.length ? { missing: l.missing.map(({ entries, from, to }) => ({ entries, ...(from ? { from } : {}), to })) } : {}),
    ...(others.length ? { in: others } : {}),
    ...(came.length ? { came: some(came.map(({ path, was, what }) => ({ path, ...(was ? { at: was.at } : {}), ...(was?.torn ? { torn: true as const } : {}), ...(what ? { what } : {}) }))) } : {}),
    ...(l.damaged ? { damaged: true } : {}),
    ...(mark && l.places?.[mark] !== undefined ? { again: true } : {}),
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
/** There under this name, or false: something has it already. */
function put(from: string, to: string): boolean {
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  if (lstatSync(to, { throwIfNoEntry: false })) return false;
  renameSync(from, to);
  syncDir(dirname(to)); // before the record says that it is here
  return true;
}
/** Named by its own content, or beside it under the same name. */
const BY_CONTENT = /^media\/([0-9a-f]{64}\.\w+|named\/[0-9a-f]{12}\/[^/]+)$/;

// ---------- Try again: the second half ----------

/** What was read from the place and waits for a start: each file as `f<n>` by its `f`, and the Log's rows. */
export interface Again {
  v: 1;
  files: (LeftFile & { f: number })[];
  entries: number;
  /** What the place knows to be forgotten. This home's own is read when it is put in. */
  forgets: Forget[];
}
const ROWS = "rows.json";
const READY = "ready.json";
/** `coming`: while it is being read. Only a whole one gets the other name. */
export const againOf = (dir: string, coming?: true) => join(dir, "backup-work", coming ? "again.coming" : "again");
export const readAgain = (dir: string): Again | undefined => {
  try {
    return JSON.parse(readFileSync(join(againOf(dir), READY), "utf8")) as Again;
  } catch {
    return undefined;
  }
};
export function readyAgain(dir: string, a: Again, rows: LogRow[]): void {
  const from = againOf(dir, true);
  writeDurable(join(from, ROWS), rows);
  writeDurable(join(from, READY), a);
  rmSync(againOf(dir), { recursive: true, force: true });
  renameSync(from, againOf(dir));
}
/** Before the Log is opened, with nothing running in this folder. Each step can be done twice, and what says to do it goes last. */
export function settleAgain(dir: string): void {
  const [a, l] = [readAgain(dir), readLeft(dir)];
  if (a && l) {
    const from = againOf(dir);
    const rows = JSON.parse(readFileSync(join(from, ROWS), "utf8")) as LogRow[];
    using db = new Database(join(dir, "ducter.db"));
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL");
    bringWords(db, () => putRows(db, rows, MISSING), a.forgets);
    const holes = holesIn(db);
    l.missing = (l.missing ?? []).flatMap((m) => ((n) => (n ? [{ ...m, entries: n }] : []))(within(holes, m.at.from, m.at.to).reduce((n, x) => n + x.to - x.from + 1, 0)));
    writeLeft(dir, l);
    for (const e of a.files) {
      try {
        if (existsSync(join(from, `f${e.f}`))) putFile(dir, join(from, `f${e.f}`), e, l);
      } catch (x) {
        if (noSuchName(x)) continue; // it stays in the list
        throw x;
      }
      l.files = l.files.filter((x) => x.path !== e.path || x.part?.pieces.join() !== e.part!.pieces.join());
      writeLeft(dir, l);
    }
  }
  for (const x of [againOf(dir), againOf(dir, true)]) rmSync(x, { recursive: true, force: true });
}
/** In its own place when nothing is there and no later one of it is still to come: nothing runs, so nothing has read or written it as anything else. Otherwise beside, in FROM, and what is here stays. */
function putFile(dir: string, from: string, e: LeftFile, l: LeftOut): void {
  const later = l.files.some((x) => x.path === e.path && x.at && x.at > e.at!);
  if ((!later && put(from, join(dir, e.path))) || BY_CONTENT.test(e.path)) return;
  const at = e.part!.asOf ?? e.at!;
  const path = e.path.startsWith(`${FROM}/`) ? e.path : `${FROM}/${e.path}`; // it lay there then
  const ext = extname(path);
  for (let n = 1; n < 100; n++) {
    const as = n === 1 ? path : `${path.slice(0, path.length - ext.length)} (${at.slice(0, 10)}${n > 2 ? `, ${n - 1}` : ""})${ext}`;
    if (!put(from, join(dir, as))) continue;
    l.came = [...(l.came ?? []).filter((x) => x.as !== as), { as, at, ...(e.part!.torn ? { torn: true as const } : {}) }];
    return;
  }
}
/** What this Log lost before it came here. */
export function holesIn(db: Database): Stretch[] {
  const out: Stretch[] = [];
  for (const [seq] of db.query("SELECT seq FROM events WHERE kind = ? ORDER BY seq").values(MISSING) as [number][])
    if (out.at(-1)?.to === seq - 1) out.at(-1)!.to = seq;
    else out.push({ from: seq, to: seq });
  return out;
}
