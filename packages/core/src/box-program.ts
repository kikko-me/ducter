// D1300 (design/box.md "It updates itself"): a newer Ducter for a container, kept in the person's folder.
//
//   <data>/program/<the image's version>/<version>/ducter   a whole, checked program
//                                                 /ok       it has been up here (docker/keep.py)
//                                                 /bad      it didn't run here, and why (docker/keep.py); not told yet
//                                                 /no       never chosen again by itself: told, or put aside for an older one
//
// The folder's own names say everything, so there is no record to read: docker/keep.py picks the newest without a mark
// that is newer than the image, and only under the image it was put over. Another image, newer or older, finds
// nothing under its own version: what the person does with the image always counts.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareVersions, isVersion } from "@ducter/protocol/src/version.ts";
import { inImage, readImageMark } from "@ducter/protocol/src/image.ts";
import { syncDir, syncFile } from "./move-state.ts";
import type { BoxHello } from "./workers.ts";
import { judgeResult, readResult, writeResult, type UpdateSys } from "./update.ts";

const KEEP = "/usr/local/lib/ducter/keep.py";
const OWN = "/usr/local/lib/ducter/ducter";
/** What is left of older ones is tidied this long after a start. */
const TIDY_MS = 5 * 60_000;

export interface Box {
  dataDir: string;
  /** The image's own version: what runs when nothing newer is here. */
  image: string;
  /** What the image provides (IMAGE_LEVEL). */
  gives: number;
  /** Whether this process is started again when it ends with EXIT_UPDATE: it is docker/keep.py's own child. */
  kept: boolean;
  /** How docker/keep.py is asked which program starts next. */
  pick: string[];
}

/** This Ducter's container, when its image can run a newer program from the folder. */
export function boxOf(dataDir: string, env: Record<string, string | undefined> = process.env, ppid = process.ppid): Box | undefined {
  const mark = inImage() ? readImageMark() : undefined;
  if (!mark?.gives || !isVersion(mark.version)) return undefined;
  return { dataDir, image: mark.version, gives: mark.gives, kept: env.DUCTER_KEPT === String(ppid), pick: [KEEP, "--pick", OWN] };
}

/** What a worker says of its container (WorkerHello.box). */
export const boxSays = (b: Box): BoxHello => ({ gives: b.gives, tried: triedIn(b) });
/** The same, as the home reads it from another computer's word. */
export function boxHeard(x: unknown): BoxHello | undefined {
  const b = x as { gives?: unknown; tried?: unknown } | undefined;
  if (typeof b?.gives !== "number") return undefined;
  return { gives: b.gives, tried: Array.isArray(b.tried) ? b.tried.filter((v): v is string => typeof v === "string").slice(0, 50) : [] };
}

const root = (b: Box) => join(b.dataDir, "program");
const over = (b: Box) => join(root(b), b.image);
export const programOf = (b: Box, version: string) => join(over(b), version, "ducter");
const has = (b: Box, version: string, name: string) => existsSync(join(over(b), version, name));
/** What is in our two folders, and never what a link in their place leads to. */
const names = (b: Box, dir: string): string[] => {
  try {
    return [root(b), over(b)].every((d) => !lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink()) ? readdirSync(dir) : [];
  } catch {
    return [];
  }
};
/** Newest first. */
const versions = (b: Box) => names(b, over(b)).filter(isVersion).sort((x, y) => compareVersions(y, x));
const good = (b: Box, v: string) => has(b, v, "ducter") && !has(b, v, "bad") && !has(b, v, "no");

/** A version that didn't run here: only a person has it tried again. */
export const triedIn = (b: Box): string[] => versions(b).filter((v) => has(b, v, "bad") || has(b, v, "no"));

function mark(b: Box, v: string, name: "no") {
  const file = join(over(b), v, name);
  writeFileSync(file, "", { mode: 0o600 });
  syncDir(join(over(b), v));
}

/** Newer ones than `version` are put aside, so that it is the one chosen: going back is a person's own word. */
export function putAside(b: Box, version: string): void {
  for (const v of versions(b)) if (compareVersions(v, version) > 0 && good(b, v)) mark(b, v, "no");
}

/** It is here already, whole and good (the one before). */
export const isHere = (b: Box, version: string) => good(b, version);

/** A checked program goes in by one rename: a kill anywhere leaves the choice as it was, or made. */
export function putIn(b: Box, staged: string, version: string): void {
  for (const d of [root(b), over(b)]) if (lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(d);
  const dir = join(over(b), version);
  const [next, old] = [`${dir}.new`, `${dir}.old`];
  for (const d of [next, old]) rmSync(d, { recursive: true, force: true });
  mkdirSync(next, { recursive: true, mode: 0o700 });
  const file = join(next, "ducter");
  try {
    renameSync(staged, file);
  } catch {
    copyFileSync(staged, file); // another disk
  }
  syncFile(file);
  syncDir(next);
  if (existsSync(dir)) renameSync(dir, old);
  renameSync(next, dir);
  syncDir(over(b));
  rmSync(old, { recursive: true, force: true });
}

/** What would start next, as docker/keep.py itself sees it; undefined: it can't be asked. */
export async function nextProgram(b: Box, sys: UpdateSys): Promise<string | undefined> {
  const r = await sys.run(b.pick, { timeoutMs: 20_000 });
  return r.code === 0 ? r.out.trim() : undefined;
}

/**
 * At a start: one that didn't run here becomes the outcome every other failed update leaves (result.json), which the home
 * or the worker's hello then says once. Older ones go a little later.
 */
export function settlePrograms(b: Box, version: string): void {
  try {
    const bad = versions(b).filter((v) => has(b, v, "bad"));
    if (bad[0]) {
      const why = readFileSync(join(over(b), bad[0], "bad"), "utf8").replace(/[^\x20-\x7e]/g, "").slice(0, 200);
      writeResult(b.dataDir, { from: version, to: bad[0], ok: false, rolledBack: true, reason: "health", ...(why ? { detail: why } : {}), at: new Date().toISOString() });
    } else {
      // Put in place, and then the image was changed or the start never came: it is over, and nothing failed.
      const r = readResult(b.dataDir);
      if (r?.ok && !r.reported && judgeResult(r, version) === "pending") writeResult(b.dataDir, { ...r, reported: true });
    }
    for (const v of bad) renameSync(join(over(b), v, "bad"), join(over(b), v, "no"));
  } catch (err) {
    console.warn("[update] could not read the programs in the folder:", (err as Error).message);
  }
  (setTimeout(() => tidyPrograms(b, version), TIDY_MS) as { unref?: () => void }).unref?.();
}

/** The one that runs and the one before it stay; of one that is marked only the mark does; what was for another image goes. */
export function tidyPrograms(b: Box, version: string): void {
  try {
    for (const n of names(b, root(b))) if (n !== b.image) rmSync(join(root(b), n), { recursive: true, force: true });
    const keep = new Set(versions(b).filter((v) => good(b, v) && compareVersions(v, version) <= 0).slice(0, 2));
    for (const n of names(b, over(b))) {
      if (!isVersion(n)) rmSync(join(over(b), n), { recursive: true, force: true });
      else if (has(b, n, "bad") || has(b, n, "no")) rmSync(join(over(b), n, "ducter"), { force: true });
      else if (!keep.has(n) && compareVersions(n, version) < 0) rmSync(join(over(b), n), { recursive: true, force: true });
    }
  } catch (err) {
    console.warn("[update] could not tidy older programs:", (err as Error).message);
  }
}
