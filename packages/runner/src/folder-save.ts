// D1303: a working copy saved as the folder it is, for everything the usual save (copy-tidy.ts) can't carry: halfway through a
// merge, several stashes, repositories inside it, files marked, or a git that can't read it. Nothing in it is understood or listed
// by kind, so there is no kind to forget. Two parts hold all of it:
//
//   - every file, folder and link, packed (`folder.tgz`), except what a build makes again (proven, as scratch-tidy.ts proves it);
//   - every object of every git folder in it, by name. What its branches reach goes into the repository all copies here share
//     (`copies.git`), held by one commit, so ten copies of a project cost one; the rest (the index, reflogs) in a pack beside.
//     A git folder that can't be read that way (shallow, partial, broken, borrowing) has its objects packed as files.
//
// The proof is the way back itself: the folder is built again beside the save and compared, file by file and object by object.
// What it refuses stays: a mount, something unreadable, or git data that lies outside the folder.
import { copyFile, lstat, mkdir, open, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { mountsIn } from "./remove-tree.ts";
import { each, gitAt, sh, within } from "./run-git.ts";
import { holdsWork, rebuildable } from "./scratch-tidy.ts";

export const FOLDER_MAX = 2 * 1024 ** 3;
const ENTRIES = 600_000;

interface Entry {
  at: string;
  kind: "file" | "dir" | "link";
  mode: number;
  size: number;
  touched: number;
}
export interface FolderLook {
  list: Entry[];
  /** Its git folders; `shared`: their objects go by name. */
  gits: { at: string; shared: boolean }[];
  bytes: number;
  touched: number;
}
/** What is in a folder, or why it can't be saved as it is. */
export async function lookFolder(copy: string, scratch: string): Promise<FolderLook | { no: string }> {
  const mounts = await mountsIn(copy);
  if (!mounts) return { no: "what is mounted there can't be told" };
  if (mounts.length) return { no: "a disk or another folder is mounted in it" };
  const top = await lstat(copy).catch(() => undefined);
  if (!top?.isDirectory()) return { no: "it can't be read" };
  const real = await realpath(copy);
  const r: FolderLook = { list: [], gits: [], bytes: 0, touched: top.mtimeMs };
  let no: string | undefined;
  const walk = async (dir: string, rel: string): Promise<void> => {
    const es = await readdir(dir, { withFileTypes: true }).catch(() => undefined);
    if (!es) return void (no ??= `${rel || "it"} can't be read`);
    const names = new Set(es.map((e) => e.name));
    const isGit = names.has("HEAD") && names.has("objects") && (names.has("refs") || names.has("packed-refs"));
    if (isGit) r.gits.push({ at: rel, shared: true });
    await each(es, 8, async (e) => {
      if (no) return;
      const at = rel ? `${rel}/${e.name}` : e.name;
      const p = join(dir, e.name);
      const s = await lstat(p).catch(() => undefined);
      if (!s) return void (no = `${at} can't be read`);
      if (s.dev !== top.dev) return void (no = "another disk is in it");
      if (s.isSocket()) return; // what a program listens on: nothing is in it
      if (!s.isFile() && !s.isDirectory() && !s.isSymbolicLink()) return void (no = `${at} is neither a file nor a folder`);
      if (s.isDirectory() && (await rebuildable(p, e.name)) && !(await holdsWork(scratch, dir, e.name))) return;
      // A name with a line break or not in UTF-8 can't be told apart from another in a list.
      if (e.name.includes("\ufffd")) return void (no = `${at} has a name that can't be written down`);
      r.touched = Math.max(r.touched, s.mtimeMs);
      r.list.push({ at, kind: s.isDirectory() ? "dir" : s.isFile() ? "file" : "link", mode: s.mode & 0o7777, size: s.isFile() ? s.size : 0, touched: s.mtimeMs });
      if (r.list.length > ENTRIES) return void (no = "it holds too many files to be saved as a folder");
      // A worktree of a repository somewhere else has its index and its HEAD there.
      if (e.name === ".git" && s.isFile()) {
        const to = /^gitdir: (.+)$/m.exec(await readFile(p, "utf8").catch(() => ""))?.[1]?.trim();
        const on = to && resolve(dir, to);
        if (!on) return void (no = `${at} can't be read`);
        const is = await realpath(on).catch((x: NodeJS.ErrnoException) => (x.code === "ENOENT" ? "" : undefined));
        if (is === undefined || (is && !within(is, real))) return void (no = `the git data of ${rel || "it"} is in ${on}`);
      }
      if (s.isDirectory()) await walk(p, at);
    });
  };
  await walk(copy, "");
  for (const x of r.gits) {
    if (no) break;
    const dir = join(copy, x.at);
    const lent = (await readFile(join(dir, "objects/info/alternates"), "utf8").catch(() => "")).split("\n").filter((l) => l && !l.startsWith("#"));
    for (const l of lent) {
      const is = await realpath(isAbsolute(l) ? l : join(dir, "objects", l)).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? "" : undefined));
      if (is === undefined || (is && !within(is, real))) no = `it borrows the history of ${l}`;
    }
    if (await lstat(join(dir, "objects")).then((s) => s.isSymbolicLink(), () => true)) no ??= `the history of ${x.at} is somewhere else`;
    for (const w of await readdir(join(dir, "worktrees")).catch(() => [] as string[])) {
      const tree = dirname((await readFile(join(dir, "worktrees", w, "gitdir"), "utf8").catch(() => "")).trim());
      if (isAbsolute(tree) && !within(tree, copy) && !within(tree, real) && (await lstat(tree).catch(() => undefined))) no ??= `${tree} hangs on it`;
    }
    x.shared = !lent.length && !(await lstat(join(dir, "shallow")).catch(() => undefined)) && !/partialclonefilter|promisor/i.test(await readFile(join(dir, "config"), "utf8").catch(() => "promisor")) && /^sha1$/.test((await gitAt(dir, ["rev-parse", "--show-object-format"])).out.trim());
  }
  if (no) return { no };
  r.list.sort((a, b) => (a.at < b.at ? -1 : 1));
  r.bytes = r.list.reduce((n, e) => n + e.size, 0);
  return r.bytes > FOLDER_MAX ? { no: `it holds ${(r.bytes / 1024 ** 3).toFixed(1)} GB that no build makes again` } : r;
}
/** The same folder, with nothing in it changed. */
export const printFolder = (f: FolderLook): string => Bun.hash(JSON.stringify(f.list.map((e) => [e.at, e.kind, e.mode, e.size, e.touched]))).toString(36);

interface Saved {
  gits: { at: string; tips?: string[]; rest?: boolean }[];
}
const lines = (s: string) => s.split("\n").filter(Boolean);
/** The objects of a git folder, by name; undefined: it can't say. */
const objectsIn = async (dir: string): Promise<string[] | undefined> => ((r) => (r.ok && !r.err ? lines(r.out) : undefined))(await gitAt(dir, ["cat-file", "--batch-all-objects", "--batch-check=%(objectname)"], 10 * 60_000));
const objectFile = (git: string, at: string) => at.startsWith(`${git ? `${git}/` : ""}objects/`) && /^([0-9a-f]{2}(\/|$)|pack(\/|$))/.test(at.slice(git ? git.length + 9 : 8));

/** A git folder's objects: what its refs reach into `bare` under `ref`, the rest into a pack at `to`. Undefined: they go as files. */
async function shareObjects(dir: string, bare: string, ref: string, to: string): Promise<{ tips: string[]; rest: boolean } | undefined> {
  const all = await objectsIn(dir);
  const refs = await gitAt(dir, ["for-each-ref", "--format=%(objecttype) %(objectname)"]);
  if (!all || !refs.ok) return undefined;
  const head = (await gitAt(dir, ["rev-parse", "-q", "--verify", "HEAD^{commit}"])).out.trim();
  const tips = [...new Set([...lines(refs.out).filter((l) => l.startsWith("commit ")).map((l) => l.slice(7)), ...(head ? [head] : [])])];
  const reached = new Set<string>();
  // git begins a pack in the repository it reads: nothing is written in the copy, so it is told to begin it in ours.
  const env = { GIT_OBJECT_DIRECTORY: join(bare, "objects"), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(dir, "objects") };
  if (tips.length) {
    const r = await gitAt(dir, ["rev-list", "--objects", "--no-object-names", "--stdin"], 10 * 60_000, `${tips.join("\n")}\n`);
    if (!r.ok) return undefined;
    for (const l of lines(r.out)) reached.add(l);
    const have = await gitAt(bare, ["cat-file", "--batch-check=%(objectname)"], 10 * 60_000, `${[...reached].join("\n")}\n`);
    if (!have.ok) return undefined;
    const lacks = lines(have.out).filter((l) => l.endsWith(" missing")).map((l) => l.slice(0, -8));
    if (lacks.length) {
      const pack = join(bare, "objects/pack/tmp_ducter");
      const p = await gitAt(dir, ["pack-objects", "-q", pack], 15 * 60_000, `${lacks.join("\n")}\n`, env);
      const name = p.out.trim();
      if (!p.ok || !/^[0-9a-f]{40}$/.test(name) || !(await gitAt(bare, ["verify-pack", `${pack}-${name}.idx`], 15 * 60_000)).ok) return undefined;
      // The index last: git reads a pack by it.
      for (const x of ["pack", "idx"]) await rename(`${pack}-${name}.${x}`, join(bare, `objects/pack/pack-${name}.${x}`));
      for (const x of ["rev", "mtimes"]) await rm(`${pack}-${name}.${x}`, { force: true });
    }
    const tree = (await gitAt(bare, ["hash-object", "-w", "-t", "tree", "--stdin"], 60_000, "")).out.trim();
    const who = "Ducter <ducter@localhost> 0 +0000";
    const hold = (await gitAt(bare, ["hash-object", "-w", "-t", "commit", "--stdin"], 60_000, `tree ${tree}\n${tips.map((t) => `parent ${t}\n`).join("")}author ${who}\ncommitter ${who}\n\nheld\n`)).out.trim();
    if (!hold || !(await gitAt(bare, ["update-ref", ref, hold])).ok || !(await gitAt(bare, ["rev-list", "--objects", "--no-object-names", "--quiet", ref], 10 * 60_000)).ok) return undefined;
  }
  const rest = all.filter((x) => !reached.has(x));
  if (rest.length && !(await gitAt(dir, ["pack-objects", "-q", to], 15 * 60_000, `${rest.join("\n")}\n`, env)).ok) return undefined;
  return { tips, rest: rest.length > 0 };
}

let gnu: Promise<string[]> | undefined;
/** GNU's tar keeps extended attributes only when asked; a Mac's does by itself. */
const attrs = () => (gnu ??= sh(["tar", "--version"]).then((r) => (/GNU/.test(r.out) ? ["--xattrs"] : [])));

/** Saves the folder into `at`, and proves it. False: nothing may go. */
export async function saveFolder(copy: string, look: FolderLook, at: string, bare: string, id: string): Promise<boolean> {
  const meta: Saved = { gits: [] };
  const named: string[] = [];
  for (const [i, x] of look.gits.entries()) {
    const s = x.shared ? await shareObjects(join(copy, x.at), bare, `refs/keep/${id}/git${i}`, join(at, `objects-${i}`)) : undefined;
    meta.gits.push({ at: x.at, ...(s ?? {}) });
    if (s) named.push(x.at);
  }
  const files = look.list.filter((e) => !named.some((g) => objectFile(g, e.at)));
  const t = await sh(["tar", ...(await attrs()), "-C", copy, "--null", "--no-recursion", "-czf", join(at, "folder.tgz"), "-T", "-"], { ms: 30 * 60_000, input: files.map((e) => `./${e.at}`).join("\0") });
  if (!t.ok) return false;
  await writeFile(join(at, "objects.json"), JSON.stringify(meta));
  const again = join(at, "check");
  try {
    if (!(await buildFolder(at, bare, again))) return false;
    for (const e of files) if (!(await sameEntry(join(copy, e.at), join(again, e.at)))) return false;
    for (const g of named) {
      const [x, y] = await Promise.all([objectsIn(join(copy, g)), objectsIn(join(again, g))]);
      if (!x || !y) return false;
      const has = new Set(y);
      if (!x.every((o) => has.has(o))) return false;
    }
    return true;
  } finally {
    await sh(["chmod", "-R", "u+rwX", again]);
    await rm(again, { recursive: true, force: true }).catch(() => {});
  }
}

/** Builds the folder again at `to`, which isn't there yet. */
export async function buildFolder(at: string, bare: string, to: string): Promise<boolean> {
  try {
    const meta = JSON.parse(await readFile(join(at, "objects.json"), "utf8")) as Saved;
    await mkdir(to);
    if (!(await sh(["tar", ...(await attrs()), "-C", to, "-xpzf", join(at, "folder.tgz")], { ms: 30 * 60_000 })).ok) return false;
    for (const [i, g] of meta.gits.entries()) {
      if (!g.tips) continue;
      const pack = join(to, g.at, "objects/pack");
      await mkdir(pack, { recursive: true });
      if (g.tips.length && !(await gitAt(bare, ["pack-objects", "-q", "--revs", join(pack, "pack")], 15 * 60_000, `${g.tips.join("\n")}\n`)).ok) return false;
      for (const f of await readdir(at)) if (f.startsWith(`objects-${i}-`) && /\.(pack|idx)$/.test(f)) await copyFile(join(at, f), join(pack, f.replace(`objects-${i}-`, "pack-")));
    }
    return true;
  } catch {
    return false;
  }
}

async function sameEntry(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([lstat(a), lstat(b)]).catch(() => [undefined, undefined]);
  if (!x || !y || (x.mode & 0o170000) !== (y.mode & 0o170000)) return false;
  if (x.isSymbolicLink()) return (await readlink(a)) === (await readlink(b));
  if ((x.mode & 0o777) !== (y.mode & 0o777)) return false;
  return x.isDirectory() || (x.size === y.size && (await sameBytes(a, b)));
}
async function sameBytes(a: string, b: string): Promise<boolean> {
  const fs = await Promise.all([open(a), open(b)]).catch(() => undefined);
  if (!fs) return false;
  const [x, y] = [Buffer.alloc(1024 * 1024), Buffer.alloc(1024 * 1024)];
  try {
    for (;;) {
      const [n, m] = await Promise.all([fs[0].read(x, 0, x.length), fs[1].read(y, 0, y.length)]);
      if (n.bytesRead !== m.bytesRead || !x.subarray(0, n.bytesRead).equals(y.subarray(0, m.bytesRead))) return false;
      if (!n.bytesRead) return true;
    }
  } catch {
    return false;
  } finally {
    await Promise.all(fs.map((f) => f.close()));
  }
}
