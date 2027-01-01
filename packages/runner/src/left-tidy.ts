// D1303: what a finished task leaves that no build makes again: its big loose files, and the containers it made.
//
// The home decides which tasks are long over and which files nobody was given (left-over.ts); this runs on the computer that
// has them and believes nothing it is told about a file without reading it again. It is the one removal that isn't made again
// by a build and isn't saved first (the author, 2027-01-01), so each file is written down by one pass and goes with a later
// one only when it is the very same: its place, its number on the disk, its size and its last write.
//
// What stays, always: a file reached through a link, one with another name somewhere else, one in something that looks like a
// repository or a place work is saved in, one a program or a container has, and every file of a task that is at work.
import { lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { asksNow, type InUse, inUse, sh, wentOn, within } from "./copy-tidy.ts";
import { homeMark } from "./docker-mark.ts";
import { BIG_FILE, type BigFile, newestOf, store } from "./scratch-size.ts";
import { isThere, none } from "./run-git.ts";
import { GOING, goingName, scratchInHand } from "./scratch-tidy.ts";
import { type Went, book, mayGo, readClock, withBook } from "./tidy-book.ts";
import { ownScratch } from "./tree-tidy.ts";

const HOUR = 3600_000;
/** The author's rule: a task finished at least this long ago, and a file as old. */
export const LEFT_OVER_MS = 7 * 24 * HOUR;
/** A container is looked at from a day after it ended. */
const ENDED_MS = 24 * HOUR;

export interface LeftFile extends BigFile {
  task: string;
}
export interface LeftBox {
  id: string;
  name: string;
  task: string;
  bytes: number;
  /** When it was made, for the home to hold against the task's own life. */
  created: string;
}
export type LeftKeep = "changed" | "recent" | "linked" | "repository" | "in_use" | "not_removed";
export interface LeftTidied {
  /** Written down by this pass: these go with a later one. */
  would: LeftFile[];
  /** What went, this time or an earlier one the home may not have heard of. */
  gone: Went[];
  kept: Partial<Record<LeftKeep, number>>;
  /** Ended containers of the tasks asked about, for the home to say which may go. */
  boxes: LeftBox[];
}
export interface LeftAsk {
  files: LeftFile[];
  /** Tasks long over, whose ended containers are to be named. */
  ended?: string[];
  /** Containers the home has seen named before and lets go, by id. */
  boxes?: string[];
  /** Only name the containers that would go; nothing else is done. */
  plan?: true;
}
export interface LeftDeps {
  now?: number;
  used?: () => Promise<InUse | undefined>;
  docker?: (args: string[]) => Promise<{ ok: boolean; out: string }>;
}

const sigOf = (f: { ino: number; size: number; mtimeMs: number }) => `${f.ino}|${f.size}|${f.mtimeMs}`;
const sane = (f: LeftFile) => /^[A-Za-z0-9_-]+$/.test(f.task) && !!f.path && !f.path.startsWith("/") && f.path.split("/").every((x) => x && x !== "." && x !== "..");

export async function tidyLeft(dataDir: string, ask: LeftAsk, d: LeftDeps = {}): Promise<LeftTidied> {
  const now = d.now ?? Date.now();
  const began = asksNow();
  const atWork = (task: string) => scratchInHand(dataDir, task) || wentOn(dataDir, task, began);
  const res: LeftTidied = { would: [], gone: [], kept: {}, boxes: [] };
  const keep = (k: LeftKeep) => void (res.kept[k] = (res.kept[k] ?? 0) + 1);
  if (ask.plan) {
    if (ask.ended?.length) await boxes(dataDir, { ...ask, boxes: [] }, res, now, d, atWork);
    return res;
  }
  const scratch = await ownScratch(dataDir);
  await book(dataDir, (b) => readClock(b, now));
  if (scratch) await finish(dataDir, scratch);
  const files = scratch ? ask.files.filter(sane) : [];
  /** As it was told, and nothing in the way of it: else why it stays. */
  const same = async (f: LeftFile, used: InUse | undefined): Promise<LeftKeep | undefined> => {
    if (!used || atWork(f.task)) return "in_use";
    const top = join(scratch!, f.task);
    let at = top;
    for (const part of ["", ...f.path.split("/").slice(0, -1)]) {
      at = part ? join(at, part) : at;
      if (!(await lstat(at).catch(() => undefined))?.isDirectory()) return "linked";
      if (await store(at, await readdir(at).catch(() => []))) return "repository";
    }
    const p = join(top, f.path);
    const s = await lstat(p).catch(() => undefined);
    if (!s?.isFile()) return "changed";
    if (s.ino !== f.ino || s.size !== f.size || s.mtimeMs !== f.mtimeMs || Math.min(s.size, s.blocks * 512) < BIG_FILE) return "changed";
    if (now - newestOf(s) < LEFT_OVER_MS) return "recent"; // copied in yesterday with its old date, too
    // Another name for it that isn't among these: removing this one frees nothing, and whose the other is can't be told.
    if (s.nlink > files.filter((x) => x.task === f.task && x.ino === f.ino).length) return "linked";
    // A mount counts when it is in the tasks' scratch; one of the whole disk (a monitor's) says nothing about this file.
    return used.held.includes(p) || used.mounts.some((u) => within(u, scratch!) && within(p, u)) ? "in_use" : undefined;
  };
  const key = (f: LeftFile) => `file:${f.task}/${f.path}`;
  const first = files.length ? await (d.used ?? inUse)() : undefined;
  const due: LeftFile[] = [];
  for (const f of files) {
    const why = await same(f, first);
    if (why) keep(why);
    else if (await book(dataDir, (b) => mayGo(b, key(f), sigOf(f), now))) due.push(f);
    else res.would.push(f);
  }
  for (const f of due) {
    const why = await same(f, await (d.used ?? inUse)());
    if (why) {
      keep(why);
      continue;
    }
    // Moved aside in one step and read once more there, where nobody writes to it by its name: put back when it isn't the one.
    // Written down before the move: stopped at any point, the next pass knows where it stood (`halfway`).
    const p = join(scratch!, f.task, f.path);
    const to = goingName(dataDir, f.task);
    await mkdir(dirname(to), { recursive: true }).catch(() => {});
    const went: Went = { id: basename(to), task: f.task, path: f.path, bytes: f.bytes, at: new Date(now).toISOString(), halfway: true, sig: sigOf(f) };
    const noted = await withBook(dataDir, (b) => (b.gone.push(went), true)).catch(() => false);
    const moved = noted && !atWork(f.task) && (await rename(p, to).then(() => true, () => false));
    const s = moved ? await lstat(to).catch(() => undefined) : undefined;
    if (!s?.isFile() || sigOf(s) !== sigOf(f)) {
      if (moved) await rename(to, (await lstat(p).catch(() => undefined)) ? `${p}.ducter-kept` : p).catch(() => {});
      await book(dataDir, (b) => (b.gone = b.gone.filter((x) => x.id !== went.id)));
      keep(moved ? "changed" : "not_removed");
      continue;
    }
    await rm(to, { force: true }).catch(() => {});
    await book(dataDir, (b) => {
      delete b.plans[key(f)];
      for (const x of b.gone) if (x.id === went.id) delete x.halfway, delete x.sig, s.nlink > 1 && (x.bytes = 0); // its other name here goes too, and frees the room
    });
  }
  res.gone = await book(dataDir, (b) => b.gone.filter((x) => !x.halfway));
  if (ask.ended?.length) await boxes(dataDir, ask, res, now, d, atWork);
  return res;
}

/** A pass that was stopped between its note and the end: what was moved aside goes, what never moved is forgotten, and another file that had taken its place in that very moment goes back. */
async function finish(dataDir: string, scratch: string) {
  const open = await book(dataDir, (b) => b.gone.filter((x) => x.halfway));
  for (const x of open) {
    const aside = join(scratch, GOING, x.id);
    const at = join(scratch, x.task, x.path);
    const s = await lstat(aside).catch((e) => (none(e) ? undefined : null));
    const forget = () => book(dataDir, (b) => (b.gone = b.gone.filter((y) => y.id !== x.id)));
    if (s === null) continue; // it can't be told now
    if (s && (!s.isFile() || sigOf(s) !== x.sig)) {
      // Its folder may have gone since. Where it can't go back it stays aside, and is tried again.
      await mkdir(dirname(at), { recursive: true }).catch(() => {});
      if (await rename(aside, (await isThere(at).catch(() => true)) ? `${at}.ducter-kept` : at).then(() => true, () => false)) await forget();
      continue;
    }
    if (!s && (await isThere(at).catch(() => true))) {
      await forget();
      continue;
    }
    if (s && !(await rm(aside).then(() => true, () => false))) continue;
    await book(dataDir, (b) => b.gone.forEach((y) => y.id === x.id && (delete y.sig, delete y.halfway)));
  }
}

interface Box {
  Id?: string;
  Name?: string;
  Image?: string;
  Created?: string;
  SizeRw?: number;
  State?: { Status?: string; FinishedAt?: string };
  HostConfig?: { RestartPolicy?: { Name?: string } };
  Config?: { Labels?: Record<string, string> };
}
/**
 * Containers a task made, known by the label its own `docker` put on them (docker-mark.ts) and by nothing else: ended a day ago,
 * never to start again by themselves. An image made of such a container hands its labels on to everybody's containers, so the
 * mark each start gets of its own must not be its image's. `docker rm -v`, never forced: docker itself refuses one that runs, and takes along only
 * the volumes without a name that nobody else uses.
 */
async function boxes(dataDir: string, ask: LeftAsk, res: LeftTidied, now: number, d: LeftDeps, atWork: (task: string) => boolean) {
  if (!d.docker && !Bun.which("docker", { PATH: process.env.PATH ?? "" })) return;
  const docker = d.docker ?? ((args: string[]) => sh(["docker", ...args], { ms: 60_000 }));
  const home = homeMark(dataDir);
  const read = async (ids: string[]): Promise<LeftBox[]> => {
    const r = await docker(["inspect", "--type", "container", "--size", ...ids]);
    let all: Box[] = [];
    try {
      all = JSON.parse(r.out || "[]") as Box[];
    } catch {}
    const images = new Map<string, string | undefined>();
    for (const i of new Set(all.map((b) => b.Image).filter((x) => x !== undefined))) {
      const m = await docker(["image", "inspect", i]);
      try {
        const [one] = JSON.parse(m.ok ? m.out : "[]") as { Config?: { Labels?: Record<string, string> | null } }[];
        if (one) images.set(i, one.Config?.Labels?.["ducter.made"]);
      } catch {}
    }
    return all.flatMap((b) => {
      const l = b.Config?.Labels ?? {};
      const task = l["ducter.task"];
      const st = b.State?.Status ?? "";
      const at = Date.parse(st === "created" ? (b.Created ?? "") : (b.State?.FinishedAt ?? ""));
      const again = b.HostConfig?.RestartPolicy?.Name ?? "";
      const made = l["ducter.made"];
      const own = !!made && !!b.Image && images.has(b.Image) && images.get(b.Image) !== made;
      const ok = own && b.Id && task && l["ducter.home"] === home && ask.ended!.includes(task) && !scratchInHand(dataDir, task) && ["exited", "created", "dead"].includes(st) && now - at >= ENDED_MS && ["", "no", "on-failure"].includes(again);
      return ok ? [{ id: b.Id!, name: (b.Name ?? "").replace(/^\//, ""), task, bytes: Number(b.SizeRw) || 0, created: b.Created ?? "" }] : [];
    });
  };
  const ids = (await docker(["ps", "-aq", "--no-trunc", "--filter", `label=ducter.home=${home}`])).out.trim().split(/\s+/).filter(Boolean);
  if (!ids.length) return;
  for (const b of await read(ids)) {
    // The home has seen it named nowhere, and a pass before this one wrote it down.
    if (ask.plan || !(await book(dataDir, (k) => mayGo(k, `box:${b.id}`, b.created, now))) || !ask.boxes?.includes(b.id)) {
      res.boxes.push(b);
      continue;
    }
    // Read again right before it goes.
    if (atWork(b.task) || !(await read([b.id])).length || !(await docker(["rm", "-v", b.id])).ok) {
      keepBox(res);
      continue;
    }
    const went: Went = { id: b.id.slice(0, 16), task: b.task, path: b.name, bytes: b.bytes, at: new Date(now).toISOString(), container: true };
    res.gone.push(went);
    await book(dataDir, (k) => k.gone.push(went));
  }
}
const keepBox = (r: LeftTidied) => void (r.kept.not_removed = (r.kept.not_removed ?? 0) + 1);
