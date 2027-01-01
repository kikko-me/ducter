// D1300 (design/box.md "It updates itself"): a newer Ducter for a container, kept in the person's folder.
//
//   <data>/program/<the image's version>/<version>/ducter   a whole, checked program
//                                                 /ok       it has been up here (docker/keep.py)
//                                                 /bad      it didn't run here, and why (docker/keep.py); not told yet
//                                                 /no       never chosen again by itself: told, or put aside for an older one
//
// The folder's own names say everything, so there is no record to read. One rule, docker/keep.py's: the newest runs, of
// the image's own and those here without a mark. Only what was put in over a newer image than this one is passed over:
// an image goes back only when the person names an older one.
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
  /** No program can run from the folder (askCan): the image's line stands in Update's place. */
  cant?: boolean;
}

/** This Ducter's container, when its image can run a newer program from the folder. */
export function boxOf(dataDir: string, env: Record<string, string | undefined> = process.env, ppid = process.ppid): Box | undefined {
  const mark = inImage() ? readImageMark() : undefined;
  if (!mark?.gives || !isVersion(mark.version)) return undefined;
  return { dataDir, image: mark.version, gives: mark.gives, kept: env.DUCTER_KEPT === String(ppid), pick: [KEEP, "--pick", OWN] };
}

/** What a worker says of its container (WorkerHello.box). */
export const boxSays = (b: Box): BoxHello => ({ gives: b.gives, tried: triedIn(b), ...(b.cant ? { cant: true as const } : {}) });
/** The same, as the home reads it from another computer's word. */
export function boxHeard(x: unknown): BoxHello | undefined {
  const b = x as { gives?: unknown; tried?: unknown; cant?: unknown } | undefined;
  if (typeof b?.gives !== "number") return undefined;
  return { gives: b.gives, tried: Array.isArray(b.tried) ? b.tried.filter((v): v is string => typeof v === "string").slice(0, 50) : [], ...(b.cant === true ? { cant: true as const } : {}) };
}

const root = (b: Box) => join(b.dataDir, "program");
const over = (b: Box) => join(root(b), b.image);
const isLink = (d: string) => lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
/** What is in our folder, or in one image's part of it, and never what a link in their place leads to. */
const names = (b: Box, image = "."): string[] => {
  try {
    return [root(b), join(root(b), image)].some(isLink) ? [] : readdirSync(join(root(b), image));
  } catch {
    return [];
  }
};
const newestFirst = (x: string, y: string) => compareVersions(y, x);
/** The images whose programs count: this one and older ones. */
const images = (b: Box) => names(b).filter((n) => isVersion(n) && compareVersions(n, b.image) <= 0).sort(newestFirst);
const dirOf = (b: Box, version: string) => join(root(b), images(b).find((i) => names(b, i).includes(version)) ?? b.image, version);
export const programOf = (b: Box, version: string) => join(dirOf(b, version), "ducter");
const has = (b: Box, version: string, name: string) => existsSync(join(dirOf(b, version), name));
/** Newest first. */
const versions = (b: Box) => [...new Set(images(b).flatMap((i) => names(b, i)))].filter((v) => isVersion(v) && compareVersions(v, b.image) > 0).sort(newestFirst);
const good = (b: Box, v: string) => has(b, v, "ducter") && !has(b, v, "bad") && !has(b, v, "no");

/** A version that didn't run here: only a person has it tried again. */
export const triedIn = (b: Box): string[] => versions(b).filter((v) => has(b, v, "bad") || has(b, v, "no"));

function mark(b: Box, v: string, name: "no") {
  const dir = dirOf(b, v);
  writeFileSync(join(dir, name), "", { mode: 0o600 });
  syncDir(dir);
}

/** Newer ones than `version` are put aside, so that it is the one chosen: going back is a person's own word. */
export function putAside(b: Box, version: string): void {
  // The one that runs is the newest, and is marked last: docker/keep.py goes back to it when this one doesn't run.
  for (const v of versions(b).reverse()) if (compareVersions(v, version) > 0 && good(b, v)) mark(b, v, "no");
}

/** It is here already, whole and good (the one before). */
export const isHere = (b: Box, version: string) => good(b, version);

/** A checked program goes in by one rename: a kill anywhere leaves the choice as it was, or made. */
export function putIn(b: Box, staged: string, version: string): void {
  for (const d of [root(b), over(b)]) if (isLink(d)) rmSync(d);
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
  for (const i of images(b)) if (i !== b.image) rmSync(join(root(b), i, version), { recursive: true, force: true }); // and its marks there
}

/** Whether a program could run from the folder, before one is downloaded: docker/keep.py tries a tiny one. */
export async function askCan(b: Box, sys: Pick<UpdateSys, "run">): Promise<boolean> {
  if (!b.pick.length) return true;
  const r = await sys.run(b.pick.map((x) => (x === "--pick" ? "--can" : x)), { timeoutMs: 20_000 });
  b.cant = r.code === 0 && r.out.trim() === "no";
  return !b.cant;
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
      const why = readFileSync(join(dirOf(b, bad[0]), "bad"), "utf8").replace(/[^\x20-\x7e]/g, "").slice(0, 200);
      writeResult(b.dataDir, { from: version, to: bad[0], ok: false, rolledBack: true, reason: "health", ...(why ? { detail: why } : {}), at: new Date().toISOString() });
    } else {
      const r = readResult(b.dataDir);
      if (r?.ok && !r.reported && judgeResult(r, version) === "pending")
        // Going back, and the older one couldn't open the conversation: this one went on. Else the image was changed, or
        // the start never came: it is over, and nothing failed.
        writeResult(b.dataDir, compareVersions(r.to, version) < 0 ? { ...r, ok: false, rolledBack: true, reason: "health", detail: `${r.to} is too old for what is in the folder` } : { ...r, reported: true });
    }
    for (const v of bad) {
      const dir = dirOf(b, v);
      renameSync(join(dir, "bad"), join(dir, "no"));
    }
  } catch (err) {
    console.warn("[update] could not read the programs in the folder:", (err as Error).message);
  }
  (setTimeout(() => tidyPrograms(b, version), TIDY_MS) as { unref?: () => void }).unref?.();
}

/** The one that runs and the one before it stay; of one that is marked only the mark does, but for the good one a person
 * left for this one, until this one has run well. */
export function tidyPrograms(b: Box, version: string): void {
  try {
    const gone = (...p: string[]) => rmSync(join(root(b), ...p), { recursive: true, force: true });
    const keep = new Set(versions(b).filter((v) => good(b, v) && compareVersions(v, version) <= 0).slice(0, 2));
    const count = images(b);
    const unsure = compareVersions(version, b.image) > 0 && !has(b, version, "ok");
    const wayBack = (v: string) => unsure && compareVersions(v, version) > 0 && has(b, v, "ok") && !has(b, v, "bad");
    // Worked out before anything goes: which of two copies counts mustn't hang on the order the disk lists them in.
    const there = names(b).map((i) => ({ i, all: names(b, i).map((v) => ({ v, second: join(root(b), i, v) !== dirOf(b, v), good: good(b, v), back: wayBack(v) })) }));
    for (const { i, all } of there) {
      if (!count.includes(i)) gone(i); // the person went back to an older image
      for (const x of all) {
        if (!isVersion(x.v) || compareVersions(x.v, b.image) <= 0 || x.second) gone(i, x.v);
        else if (!x.good) x.back || rmSync(join(root(b), i, x.v, "ducter"), { force: true });
        else if (!keep.has(x.v) && compareVersions(x.v, version) < 0) gone(i, x.v);
      }
      if (i !== b.image && !names(b, i).length) gone(i);
    }
  } catch (err) {
    console.warn("[update] could not tidy older programs:", (err as Error).message);
  }
}
