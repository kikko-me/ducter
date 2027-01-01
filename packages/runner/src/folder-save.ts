// D1303: a working copy saved as the folder it is, for what the usual save (copy-tidy.ts) can't carry: halfway through a merge, a
// repository inside it, files marked so git hides them, or a git that can't read it. Nothing in it is understood or listed by
// kind, so there is no kind to forget: every file, folder and link goes into one archive, git's own among them, except what a
// build makes again (proven, as scratch-tidy.ts proves it). The proof of the save is the way back: the folder is built again
// beside it and compared, each name and byte.
//
// A file git has word for word in the history that goes along isn't packed a second time: it is written out of that history again, and
// compared like the rest. Measured on a worker, 2027-01-01: three quarters of what such copies hold.
//
// A worktree has its git data in the clone it hangs on. So a clone and its worktrees are one save, each as the folder it is, in an
// archive of its own; "outside" is outside all of them. Their histories go along whole, and are kept once for all copies of a project (object-pool.ts).  What is refused stays: a mount, something unreadable, or git data that lies outside.
import { chmod, type FileHandle, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rm, statfs, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { sameEntry } from "./only-here.ts";
import { intoPool, notPooled, OBJECT_FILE, outOfPool } from "./object-pool.ts";
import { mountsIn } from "./remove-tree.ts";
import { each, git, isThere, must, names, none, packs, sh, Unsure, unpacks, within, words, zs } from "./run-git.ts";
import { NoRoom } from "./save-store.ts";
import { holdsWork, rebuildable } from "./scratch-tidy.ts";

const ENTRIES = 600_000;
const GB = 1024 ** 3;
/** The most one save may hold: a hundredth of the disk, 2 GB at least and 10 at most. */
export async function saveMost(dir: string): Promise<number> {
  const s = await statfs(dir).catch(() => undefined);
  return Math.min(10 * GB, Math.max(2 * GB, s ? (s.blocks * s.bsize) / 100 : 0));
}

export interface FolderLook {
  /** Every name in it, with its kind, its rights, its size and its two times; `git`: git says it has this file, by that name. */
  list: { at: string; mark: string; size: number; mode: number; git?: InGit }[];
  /** The repositories in it, by where their objects are. */
  gits: string[];
  /** Without what git has, and without its objects. */
  bytes: number;
  touched: number;
}
/** A file in a history that goes along: where that has its objects, from the top of its own folder, which of the folders saved together that is, and the file's name there. */
interface InGit {
  in: number;
  objects: string;
  id: string;
}
/** Whether this is where the repository with these `objects` has them, or what git makes of them. */
const isObject = (at: string, objects: string) => at.startsWith(`${objects}/`) && OBJECT_FILE.test(at.slice(objects.length + 1));
/** What is in a folder; throws with the reason where it can't be saved as it is. `all`: every folder saved together with it. */
export async function lookFolder(copy: string, scratch: string, most: number, all: string[] = [copy]): Promise<FolderLook> {
  const no = (why: string): never => {
    throw new Unsure(why);
  };
  const mounts = await mountsIn(copy);
  if (!mounts) return no("what is mounted there can't be told");
  if (mounts.length) return no("a disk or another folder is mounted in it");
  const top = await lstat(copy);
  const real = await realpath(copy);
  const reals = await Promise.all(all.map((x) => realpath(x)));
  const r: FolderLook = { list: [], gits: [], bytes: 0, touched: top.mtimeMs };
  const had = new Map<string, InGit>();
  /** What the repository here says it has of its files. One that doesn't answer, or that borrows, has none: then all is packed. */
  const has = async (dir: string, rel: string): Promise<void> => {
    const ask = (args: string[]) => git(dir, args, 5 * 60_000, undefined, { GIT_NO_LAZY_FETCH: "1" });
    const at = await ask(["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"]);
    const [own, common] = at.out.trim().split("\n");
    if (!at.ok || !own || !common || (await realpath(own).catch(() => "")) !== (await realpath(dir))) return;
    const objects = await realpath(join(common, "objects")).catch(() => "");
    const n = reals.findIndex((x) => within(objects, x));
    if (n < 0 || (await isThere(join(objects, "info/alternates")))) return;
    const listed = await ask(["ls-files", "-s", "-z"]);
    if (listed.ok) for (const l of zs(listed.out)) {
      const m = /^100\d{3} ([0-9a-f]{40,64}) 0\t/.exec(l);
      if (m) had.set((rel ? `${rel}/` : "") + l.slice(m[0].length), { in: n, objects: relative(reals[n]!, objects), id: m[1]! });
    }
  };
  const walk = async (dir: string, rel: string, open: boolean): Promise<void> => {
    const es = await readdir(dir, { withFileTypes: true }).catch(() => no(`${rel || "it"} can't be read`));
    const here = new Set(es.map((e) => e.name));
    if (here.has("HEAD") && here.has("objects") && (here.has("refs") || here.has("packed-refs"))) {
      await wholeGit(dir, rel);
      if (es.find((e) => e.name === "objects")!.isDirectory()) r.gits.push(rel ? `${rel}/objects` : "objects");
    }
    if (here.has(".git")) await has(dir, rel);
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
      const known = kind === "file" && open && s.size && s.mode & 0o200 ? had.get(at) : undefined;
      if (kind === "file" && !known && !r.gits.some((o) => isObject(at, o))) r.bytes += s.size;
      if (r.bytes > most) no(`it holds more than ${Math.round(most / GB)} GB that no build is known to make again`);
      // git shares its files between clones on one disk: one of those going changes this one's own time, and nothing in it.
      r.list.push({ at, size: kind === "file" ? s.size : 0, mode: s.mode & 0o7777, ...(known ? { git: known } : {}), mark: `${kind} ${s.mode} ${kind === "dir" ? 0 : s.size} ${s.mtimeMs} ${kind === "file" && s.nlink > 1 ? "" : s.ctimeMs}` });
      if (r.list.length > ENTRIES) no("it holds too many files to be saved as a folder");
      // A worktree, or a submodule, of a repository somewhere else has its index and its HEAD there.
      if (e.name === ".git" && kind !== "dir") {
        const to = kind === "file" ? /^gitdir: (.+)$/m.exec(await words(p))?.[1]?.trim() : p;
        if (!to || !(await inside(resolve(dir, to)))) no(`the git data of ${rel || "it"} is somewhere else`);
      }
      if (kind === "dir") await walk(p, at, !!(s.mode & 0o200));
    });
  };
  /** In this folder; or nowhere any more, which is nothing to lose. */
  const inside = (p: string) => realpath(p).then((x) => reals.some((y) => within(x, y)), (e) => none(e) || no(`${p} can't be read`));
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
  await walk(copy, "", !!(top.mode & 0o200));
  r.list.sort((a, b) => (a.at < b.at ? -1 : 1));
  return r;
}
/** The same folders, with nothing in them changed. */
export const printFolder = (fs: FolderLook[]): string => Bun.hash(JSON.stringify(fs.map((f) => f.list.map((e) => [e.at, e.mark])))).toString(36);

/** The archive of each folder of a save, and the list of what is in git's history of them. The first is named as it was when a save had only one. */
const packed = (n: number, pool: boolean) => (pool ? `tree-${n}.tgz` : n ? `folder-${n}.tgz` : "folder.tgz"); // by another name without its objects: an older Ducter then says it can't put it back, never half
const inPools = (at: string) => isThere(join(at, "pool.json"));
const listed = (n: number) => `in-git-${n}.json.gz`;
type Listed = [at: string, mode: number, size: number, from: InGit][];
/** At most this much is written out of git at a time, to be compared. */
const TURN = 256 * 1024 ** 2;

/** Saves the folders into `at`, and proves it; throws where it can't, and then nothing may go. */
export async function saveFolders(all: { path: string; look: FolderLook }[], at: string, most: number, room: (bytes: number, more: number) => Promise<void>): Promise<void> {
  const own: Listed[] = [];
  let bytes = 0, objects = 0;
  for (const { path, look } of all) {
    const said = look.list.filter((e) => e.git && !/^"|[\r\n]/.test(e.at));
    // What git says it has is only where to look: each is asked by what is in the file now.
    const ids = said.length ? (await git(path, ["hash-object", "--no-filters", "--stdin-paths"], 60 * 60_000, said.map((e) => `${e.at}\n`).join(""))).out.split("\n") : [];
    const same = said.filter((e, i) => ids[i] === e.git!.id);
    const lost = new Set<string>(); // named there, and not in there
    for (const x of new Set(same.map((e) => `${e.git!.in}|${e.git!.objects}`))) {
      const its = same.filter((e) => `${e.git!.in}|${e.git!.objects}` === x).map((e) => e.git!);
      const r = await git(path, ["cat-file", "--batch-check"], 10 * 60_000, its.map((e) => `${e.id}\n`).join(""), { GIT_OBJECT_DIRECTORY: join(all[its[0]!.in]!.path, its[0]!.objects), GIT_NO_LAZY_FETCH: "1" });
      const there = new Set(r.out.split("\n").filter((l) => l.includes(" blob ")).map((l) => l.split(" ")[0]!));
      for (const e of its) if (!there.has(e.id)) lost.add(e.id);
    }
    own.push(same.filter((e) => !lost.has(e.git!.id)).map((e) => [e.at, e.mode, e.size, e.git!]));
    for (const e of look.list) look.gits.some((o) => isObject(e.at, o)) ? (objects += e.size) : (bytes += e.size);
    bytes -= own.at(-1)!.reduce((n, e) => n + e[2], 0);
  }
  const fits = (n: number) => {
    if (n > most) throw new Unsure(`it holds more than ${Math.round(most / GB)} GB that no build is known to make again`);
  };
  fits(bytes);
  const sources = all.flatMap(({ path, look }, n) => look.gits.map((o) => ({ in: n, objects: o, path: join(path, o), git: dirname(join(path, o)) })));
  // A history git can't read through goes along as the files it is.
  const pool = await intoPool(at, sources, async (fresh, whole) => (fits(bytes + fresh), await room(bytes + fresh, TURN + whole))).catch(async (e) => {
    await notPooled(at);
    if (e instanceof NoRoom || !(e instanceof Unsure)) throw e;
    return [];
  });
  if (!pool.length) {
    await notPooled(at);
    fits(bytes + objects);
    await room(bytes + objects, TURN);
  }
  const elsewhere = (n: number, x: string) => pool.some((p) => p.in === n && isObject(x, p.objects));
  for (const [n, { path, look }] of all.entries()) {
    const skip = new Set(own[n]!.map((e) => e[0]));
    const list = look.list.filter((e) => !skip.has(e.at) && !elsewhere(n, e.at)).map((e) => `./${e.at}`);
    if (!(await sh(["tar", ...(await packs()), "-C", path, "--null", "--no-recursion", "-czf", join(at, packed(n, !!pool.length)), "-T", "-"], { ms: 60 * 60_000, input: list.join("\0") })).ok) throw new Unsure("it can't be packed");
    await writeFile(join(at, listed(n)), Bun.gzipSync(JSON.stringify(own[n])), { mode: 0o600 });
  }
  const again = join(at, "check");
  try {
    await mkdir(again);
    const to = all.map((_, n) => join(again, `${n}`));
    await unpack(at, to);
    for (const [n, { path, look }] of all.entries()) {
      const skip = new Set(own[n]!.map((e) => e[0]));
      const same = async (x: string) => {
        if (!(await sameEntry(join(path, x), join(to[n]!, x)))) throw new Unsure(`${x} isn't the same in the save`);
      };
      for (const e of look.list) if (!skip.has(e.at) && !elsewhere(n, e.at)) await same(e.at);
      // The way back itself, a stretch at a time: all of it at once would need the copy's room once more.
      await outOfGit(at, n, to, async (x) => (await same(x), await rm(join(to[n]!, x))));
    }
  } finally {
    await sh(["chmod", "-R", "u+rwX", again]);
    await rm(again, { recursive: true, force: true }).catch(() => {});
  }
}
async function unpack(at: string, to: string[]): Promise<void> {
  const pool = await inPools(at);
  for (const [n, x] of to.entries()) {
    await mkdir(x);
    if (!(await sh(["tar", ...(await unpacks()), "-C", x, "-xzf", join(at, packed(n, pool))], { ms: 60 * 60_000 })).ok) throw new Unsure("it can't be unpacked again");
  }
  await outOfPool(at, to);
}
/** Writes the files of one folder that are only in git's history out of the histories unpacked beside it. */
async function outOfGit(at: string, n: number, to: string[], done: (x: string) => Promise<void> = async () => {}): Promise<void> {
  const file = join(at, listed(n));
  if (!(await isThere(file))) return; // saved before there was one
  const list = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await readFile(file)))) as Listed;
  const turns: Listed[] = [];
  let size = 0;
  for (const e of list) {
    const last = turns.at(-1)?.at(-1);
    if (!last || last[3].in !== e[3].in || last[3].objects !== e[3].objects || size + e[2] > TURN || turns.at(-1)!.length >= 5000) turns.push([]), (size = 0);
    turns.at(-1)!.push(e), (size += e[2]);
  }
  const tmp = await mkdtemp(join(at, "out-"));
  try {
    for (const turn of turns) {
      // A repository of its own that only reads theirs: nothing of their settings, nor of where they lay, counts.
      const from = turn[0]![3];
      const bare = join(tmp, from.id.length === 64 ? "b" : "a");
      if (!(await isThere(bare))) await must(tmp, ["init", "-q", "--bare", "--template=", `--object-format=${from.id.length === 64 ? "sha256" : "sha1"}`, bare]);
      const out = join(tmp, "out");
      const r = await sh(["sh", "-c", 'exec git --git-dir "$0" cat-file --batch > "$1"', bare, out], { ms: 60 * 60_000, input: turn.map((e) => `${e[3].id}\n`).join(""), env: { GIT_OBJECT_DIRECTORY: join(to[from.in]!, from.objects), GIT_ALTERNATE_OBJECT_DIRECTORIES: "", GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" } });
      if (!r.ok) throw new Unsure("its files can't be read out of its history");
      const f = await open(out);
      try {
        let pos = 0;
        for (const [x, mode, bytes, { id }] of turn) {
          const head = Buffer.from(`${id} blob ${bytes}\n`);
          const got = Buffer.alloc(head.length);
          await f.read(got, 0, head.length, pos);
          if (!got.equals(head)) throw new Unsure(`${x} isn't in its history`);
          await part(f, pos + head.length, bytes, join(to[n]!, x));
          await chmod(join(to[n]!, x), mode);
          pos += head.length + bytes + 1;
        }
      } finally {
        await f.close();
      }
      for (const e of turn) await done(e[0]);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
async function part(from: FileHandle, pos: number, bytes: number, to: string): Promise<void> {
  const f = await open(to, "wx", 0o600);
  try {
    const b = Buffer.alloc(Math.min(1 << 20, bytes));
    for (let n = 0; n < bytes; ) {
      const { bytesRead } = await from.read(b, 0, Math.min(b.length, bytes - n), pos + n);
      if (!bytesRead) throw new Unsure("its history was cut off");
      for (let w = 0; w < bytesRead; ) w += (await f.write(b, w, bytesRead - w, n + w)).bytesWritten;
      n += bytesRead;
    }
  } finally {
    await f.close();
  }
}
/** Builds the folders again, each at its `to`, which isn't there yet. */
export async function buildFolders(at: string, to: string[]): Promise<boolean> {
  try {
    await unpack(at, to);
    for (const n of to.keys()) await outOfGit(at, n, to);
    return true;
  } catch {
    return false;
  }
}
