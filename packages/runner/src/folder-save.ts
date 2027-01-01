// D1303: a working copy saved as the folder it is, for what the usual save (copy-tidy.ts) can't carry: halfway through a merge, a
// repository inside it, files marked so git hides them, or a git that can't read it. Nothing in it is understood or listed by
// kind, so there is no kind to forget: every file, folder and link goes into one archive, git's own among them, except what a
// build makes again (proven, as scratch-tidy.ts proves it). The proof of the save is the way back: the folder is built again
// beside it and compared, each name and byte.
//
// Its history goes along whole, so ten such copies of a project cost ten times as much, which the time saved work is kept
// (saved-tidy.ts) bounds. What is refused stays: a mount, something unreadable, or git data that lies outside the folder.
import { lstat, mkdir, readFile, readdir, realpath, rm, statfs } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { sameEntry } from "./only-here.ts";
import { mountsIn } from "./remove-tree.ts";
import { each, isThere, names, none, packs, sh, Unsure, unpacks, within, words } from "./run-git.ts";
import { holdsWork, rebuildable } from "./scratch-tidy.ts";

const ENTRIES = 600_000;
const GB = 1024 ** 3;
/** The most one save may hold: a hundredth of the disk, 2 GB at least and 10 at most. */
export async function saveMost(dir: string): Promise<number> {
  const s = await statfs(dir).catch(() => undefined);
  return Math.min(10 * GB, Math.max(2 * GB, s ? (s.blocks * s.bsize) / 100 : 0));
}
/** Room for the archive and for building it again beside it, with some left. */
export async function roomToSave(dir: string, bytes: number): Promise<boolean> {
  const s = await statfs(dir).catch(() => undefined);
  return !!s && s.bavail * s.bsize > bytes * 2 + 2 * GB;
}

export interface FolderLook {
  /** Every name in it, with its kind, its rights, its size and its two times. */
  list: { at: string; mark: string }[];
  bytes: number;
  touched: number;
}
/** What is in a folder; throws with the reason where it can't be saved as it is. */
export async function lookFolder(copy: string, scratch: string, most: number): Promise<FolderLook> {
  const no = (why: string): never => {
    throw new Unsure(why);
  };
  const mounts = await mountsIn(copy);
  if (!mounts) return no("what is mounted there can't be told");
  if (mounts.length) return no("a disk or another folder is mounted in it");
  const top = await lstat(copy);
  const real = await realpath(copy);
  const r: FolderLook = { list: [], bytes: 0, touched: top.mtimeMs };
  const walk = async (dir: string, rel: string): Promise<void> => {
    const es = await readdir(dir, { withFileTypes: true }).catch(() => no(`${rel || "it"} can't be read`));
    const has = new Set(es.map((e) => e.name));
    if (has.has("HEAD") && has.has("objects") && (has.has("refs") || has.has("packed-refs"))) await wholeGit(dir, rel);
    await each(es, 8, async (e) => {
      const at = rel ? `${rel}/${e.name}` : e.name;
      const p = join(dir, e.name);
      const s = await lstat(p).catch(() => no(`${at} can't be read`));
      if (s.dev !== top.dev) no("another disk is in it");
      if (s.isSocket()) return; // what a program listened on: nothing is in it
      const kind = s.isDirectory() ? "dir" : s.isFile() ? "file" : s.isSymbolicLink() ? "link" : no(`${at} is neither a file nor a folder`);
      if (kind === "dir" && (await rebuildable(p, e.name)) && !(await holdsWork(scratch, dir, e.name))) return;
      if (e.name.includes("\ufffd")) no(`${at} has a name that can't be written down`); // one not in UTF-8 can't be told from another
      r.touched = Math.max(r.touched, s.mtimeMs);
      if (kind === "file") r.bytes += s.size;
      if (r.bytes > most) no(`it holds more than ${Math.round(most / GB)} GB that no build is known to make again`);
      // git shares its files between clones on one disk: one of those going changes this one's own time, and nothing in it.
      r.list.push({ at, mark: `${kind} ${s.mode} ${kind === "dir" ? 0 : s.size} ${s.mtimeMs} ${kind === "file" && s.nlink > 1 ? "" : s.ctimeMs}` });
      if (r.list.length > ENTRIES) no("it holds too many files to be saved as a folder");
      // A worktree, or a submodule, of a repository somewhere else has its index and its HEAD there.
      if (e.name === ".git" && kind !== "dir") {
        const to = kind === "file" ? /^gitdir: (.+)$/m.exec(await words(p))?.[1]?.trim() : p;
        if (!to || !(await inside(resolve(dir, to)))) no(`the git data of ${rel || "it"} is somewhere else`);
      }
      if (kind === "dir") await walk(p, at);
    });
  };
  /** In this folder; or nowhere any more, which is nothing to lose. */
  const inside = (p: string) => realpath(p).then((x) => within(x, real), (e) => none(e) || no(`${p} can't be read`));
  /** A git folder that stands by itself: nothing of it lies elsewhere, and nothing elsewhere hangs on it. */
  const wholeGit = async (dir: string, rel: string) => {
    for (const x of ["objects", "refs", "logs", "modules", "worktrees"]) if ((await isThere(join(dir, x))) && !(await inside(join(dir, x)))) no(`the history of ${rel} is somewhere else`);
    for (const l of (await words(join(dir, "objects/info/alternates"))).split("\n")) if (l && !l.startsWith("#") && !(await inside(isAbsolute(l) ? l : join(dir, "objects", l)))) no(`it borrows the history of ${l}`);
    const up = (await words(join(dir, "commondir"))).trim();
    if (up && !(await inside(resolve(dir, up)))) no(`the history of ${rel} is somewhere else`);
    for (const w of await names(join(dir, "worktrees"))) {
      const tree = dirname((await words(join(dir, "worktrees", w, "gitdir"))).trim());
      if (isAbsolute(tree) && !(await inside(tree))) no(`${tree} hangs on it`);
    }
  };
  await walk(copy, "");
  r.list.sort((a, b) => (a.at < b.at ? -1 : 1));
  return r;
}
/** The same folder, with nothing in it changed. */
export const printFolder = (f: FolderLook): string => Bun.hash(JSON.stringify(f.list)).toString(36);

/** Saves the folder into `at`, and proves it; throws where it can't, and then nothing may go. */
export async function saveFolder(copy: string, look: FolderLook, at: string): Promise<void> {
  if (!(await roomToSave(at, look.bytes))) throw new Unsure("the disk has no room to save it");
  if (!(await sh(["tar", ...(await packs()), "-C", copy, "--null", "--no-recursion", "-czf", join(at, "folder.tgz"), "-T", "-"], { ms: 60 * 60_000, input: look.list.map((e) => `./${e.at}`).join("\0") })).ok) throw new Unsure("it can't be packed");
  const again = join(at, "check");
  try {
    if (!(await buildFolder(at, again))) throw new Unsure("it can't be unpacked again");
    for (const e of look.list) if (!(await sameEntry(join(copy, e.at), join(again, e.at)))) throw new Unsure(`${e.at} isn't the same in the save`);
  } finally {
    await sh(["chmod", "-R", "u+rwX", again]);
    await rm(again, { recursive: true, force: true }).catch(() => {});
  }
}
/** Builds the folder again at `to`, which isn't there yet. */
export async function buildFolder(at: string, to: string): Promise<boolean> {
  await mkdir(to);
  return (await sh(["tar", ...(await unpacks()), "-C", to, "-xzf", join(at, "folder.tgz")], { ms: 60 * 60_000 })).ok;
}
