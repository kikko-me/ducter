// D1248: a build tree that is kept somewhere else than the copy it was built from. Bazel writes each workspace's
// output base to `<cache>/bazel/_bazel_<user>/<md5 of the workspace's path>`, so a copy that went left it behind for
// ever: 28 of 33 on one worker, some 95 GB, for copies the tidy had long removed.
//
// Ours is only one that proves it: it names its workspace (DO_NOT_BUILD_HERE), its own name is the MD5 of that very
// path, and that path, links resolved, lies in a task's scratch folder. Everything else stays: what can't be read, what
// all workspaces share (`cache`, `install`, the disk cache), and every copy outside scratch. Ducter's worktrees are
// outside: a person can put a checkout of their own there by hand, and the path alone can't tell the two apart.
//
//   - its workspace is gone: it goes an hour after the last write;
//   - its workspace is there: after a day, as a waiting task's build folder does; on a nearly full disk, after an hour.
//
// One a program names (the tree or its workspace) or holds open, or a container could reach by a mount, stays, and nothing is ever stopped for it:
// Bazel's server ends by itself after three idle hours. Not looked for: an output base put elsewhere by a .bazelrc,
// and Windows. Xcode's DerivedData has the same shape; it was 1 GB where this was 139, so it is left alone.
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath, rename, stat, utimes } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { type InUse, inUse } from "./copy-tidy.ts";
import { mountsIn, removeTree } from "./remove-tree.ts";
import { each, sh, within } from "./run-git.ts";

const HOUR = 3600_000;
export const TREE_GONE_MS = HOUR;
export const TREE_IDLE_MS = 24 * HOUR;
export const TREE_TIGHT_MS = HOUR;
/** Renamed to this and a number of its own before it is removed: a removal cut short is still known as ours, a build that
 *  starts meanwhile gets a new one, and one that can't be removed is in nobody's way. */
const GOING = ".ducter-gone-";
const LEFT = /^[0-9a-f]{32}\.ducter-gone-[0-9a-z]+$/;
/** A removal that failed is tried again this much later: it reads all of it each time. */
const LEFT_AGAIN_MS = 24 * HOUR;

export type TreeKeep = "not_ours" | "in_use" | "recent" | "not_removed";
export interface TreeLook {
  path: string;
  workspace: string;
  /** The workspace isn't there any more. */
  orphan: boolean;
  idleMs: number;
  bytes: number;
}
export interface TreesTidied {
  looked: number;
  /** What went, or on a plan would go. */
  gone: TreeLook[];
  kept: Partial<Record<TreeKeep, number>>;
  bytes: number;
}

/** Where Bazel keeps its output bases here (bazel.build/remote/output-directories). None in a test: it gives its own. */
export function bazelRoots(env: Record<string, string | undefined> = process.env, platform: string = process.platform): string[] {
  if (process.env.NODE_ENV === "test" && env === process.env) return [];
  if (platform !== "linux" && platform !== "darwin") return [];
  const home = env.HOME || homedir();
  const at = [
    ...(env.TEST_TMPDIR ? [env.TEST_TMPDIR] : []),
    ...(env.XDG_CACHE_HOME ? [join(env.XDG_CACHE_HOME, "bazel")] : []),
    // Bazel 8 and earlier on a Mac used /private/var/tmp.
    ...(platform === "darwin" ? [join(home, "Library/Caches/bazel"), "/private/var/tmp"] : [join(home, ".cache/bazel")]),
  ];
  return [...new Set(at.filter(isAbsolute).map((d) => join(d, `_bazel_${env.USER || userInfo().username}`)))];
}

/** A path with every link in it resolved, as far as it is there. Undefined: it can't be told. */
async function truePath(p: string): Promise<{ path: string; there: boolean } | undefined> {
  const rest: string[] = [];
  for (let cur = p; ; cur = dirname(cur)) {
    try {
      await lstat(cur);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT" || cur === dirname(cur)) return undefined;
      rest.unshift(basename(cur));
      continue;
    }
    // There, yet it leads nowhere: a link whose end is missing.
    const real = await realpath(cur).catch(() => undefined);
    return real === undefined ? undefined : { path: join(real, ...rest), there: !rest.length };
  }
}

/** The tasks' scratch folder, when it really is in this data folder. A link to anywhere else holds nothing of ours. */
export async function ownScratch(dataDir: string): Promise<string | undefined> {
  const [data, real] = await Promise.all([dataDir, join(dataDir, "scratch")].map((p) => realpath(p).catch(() => undefined)));
  return data && real === join(data, "scratch") ? real : undefined;
}

interface Tree {
  path: string;
  /** As Bazel wrote it, and with every link resolved. */
  workspace: string;
  real: string;
  orphan: boolean;
  /** The task whose scratch it was built in. */
  task: string;
}

/** The workspace an output base is for, when it is proven to be in a task's scratch here. */
async function ourTree(path: string, scratch: string): Promise<Tree | undefined> {
  const ws = await readFile(join(path, "DO_NOT_BUILD_HERE"), "utf8").catch(() => "");
  if (!isAbsolute(ws) || resolve(ws) !== ws || createHash("md5").update(ws).digest("hex") !== basename(path)) return undefined;
  const real = await truePath(ws);
  if (!real || real.path === scratch || !within(real.path, scratch)) return undefined;
  const task = relative(scratch, real.path).split(sep)[0]!;
  return /^[A-Za-z0-9_-]+$/.test(task) ? { path, workspace: ws, real: real.path, orphan: !real.there, task } : undefined;
}

const NAME = /^[0-9a-f]{32}$/;
/** The folders in Bazel's roots that carry `name`'s shape: real ones of this user's, never a link. */
async function foldersIn(roots: string[], name: (n: string) => boolean, uid = process.getuid?.()): Promise<string[]> {
  const out = new Set<string>();
  for (const r of roots) {
    const root = await realpath(r).catch(() => undefined);
    if (!root || (await stat(root).catch(() => undefined))?.uid !== uid) continue;
    for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && name(e.name)) out.add(join(root, e.name));
  }
  return [...out];
}

/** Every program here and how it was started; undefined when it can't be known. */
async function programs(): Promise<Map<number, string> | undefined> {
  const out = new Map<number, string>();
  if (process.platform === "linux") {
    for (const pid of await readdir("/proc").catch(() => [] as string[])) if (/^\d+$/.test(pid)) out.set(Number(pid), (await readFile(`/proc/${pid}/cmdline`, "utf8").catch(() => "")).replaceAll("\0", " ").trim());
  } else {
    const r = await sh(["ps", "-axww", "-o", "pid=,command="]);
    if (r.ok) for (const l of r.out.split("\n")) {
      const m = /^\s*(\d+)\s+(.*)$/.exec(l);
      if (m) out.set(Number(m[1]), m[2]!);
    }
  }
  return out.size ? out : undefined;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== "ESRCH";
  }
};
/** A program was started with this tree's own name in its words, as Bazel's server is, or with its workspace's (a built
 *  program run through `bazel-bin`); or the server it wrote down lives and can't be read. */
async function served({ path, workspace, real }: Tree, progs: Map<number, string>): Promise<boolean> {
  const name = basename(path);
  for (const cmd of progs.values()) if (cmd.includes(name) || cmd.includes(workspace) || cmd.includes(real)) return true;
  const pid = Number((await readFile(join(path, "server/server.pid.txt"), "utf8").catch(() => "")).trim());
  // Read, and it names no such tree: the number is another program's by now.
  return pid > 0 && alive(pid) && !progs.get(pid);
}

/** The last write: every command leaves one in the first two levels (its profile, the action cache, the server's log). */
async function lastWrite(path: string): Promise<number | undefined> {
  let last = 0;
  const see = async (p: string) => {
    const s = await lstat(p);
    last = Math.max(last, s.mtimeMs);
    return s.isDirectory();
  };
  try {
    await see(path);
    for (const n of await readdir(path)) if (await see(join(path, n))) for (const m of await readdir(join(path, n))) await see(join(path, n, m));
    return last;
  } catch {
    return undefined; // changing under us, or unreadable
  }
}

const sizeOf = async (path: string) => (Number((await sh(["du", "-sk", path], { ms: 10 * 60_000 })).out.split(/\s/)[0]) || 0) * 1024;

export interface TidyTreesOpts {
  /** Tasks with a turn or a job under way. */
  busy?: string[];
  /** Only say what would go. */
  plan?: boolean;
  /** The disk is nearly full. */
  tight?: boolean;
  /** Copies that went, or on a plan would go, in this same pass. */
  going?: string[];
  now?: number;
  roots?: string[];
  /** Tests: whose the roots must be, what is in use and what runs here, and how a tree is removed. */
  uid?: number;
  used?: () => Promise<InUse | undefined>;
  programs?: () => Promise<Map<number, string> | undefined>;
  remove?: (path: string) => Promise<boolean>;
}

/** One pass over this computer's build trees of the copies in tasks' scratch. */
export async function tidyTrees(dataDir: string, o: TidyTreesOpts = {}): Promise<TreesTidied> {
  const now = o.now ?? Date.now();
  const res: TreesTidied = { looked: 0, gone: [], kept: {}, bytes: 0 };
  const roots = o.roots ?? bazelRoots();
  const clear = async (p: string) => (await (o.remove ?? removeTree)(p)) || (await utimes(p, new Date(now), new Date(now)).catch(() => {}), false);
  // What a removal cut short left, or couldn't take the last time.
  if (!o.plan) for (const p of await foldersIn(roots, (n) => LEFT.test(n), o.uid)) if (now - ((await lstat(p).catch(() => undefined))?.mtimeMs ?? now) >= LEFT_AGAIN_MS) await clear(p);
  const all = await foldersIn(roots, (n) => NAME.test(n), o.uid);
  const scratch = await ownScratch(dataDir);
  const ours = scratch ? (await each(all, 8, (p) => ourTree(p, scratch))).filter((t) => t !== undefined) : [];
  res.looked = all.length;
  const keep = (k: TreeKeep, n = 1) => n && (res.kept[k] = (res.kept[k] ?? 0) + n);
  keep("not_ours", all.length - ours.length);
  if (!ours.length) return res;
  const usedNow = async () => {
    const u = await (o.used ?? inUse)();
    return u && { held: u.held, mounts: [...u.mounts, ...(await Promise.all(u.mounts.map((m) => realpath(m).catch(() => m))))] };
  };
  const first = await usedNow();
  const orphaned = (t: Tree) => t.orphan || !!o.going?.some((c) => within(t.workspace, c));
  /** Why it stays; else how long nothing was written in it. */
  const judge = async (t: Tree, used: InUse | undefined): Promise<TreeKeep | number> => {
    const progs = used && (await (o.programs ?? programs)());
    if (!progs || used.held.some((u) => within(u, t.path)) || used.mounts.some((m) => within(m, t.path) || within(t.path, m)) || (await served(t, progs))) return "in_use";
    const orphan = orphaned(t);
    if (!orphan && (o.busy?.includes(t.task) || [...used.held, ...used.mounts].some((u) => within(u, t.real)))) return "in_use";
    const last = await lastWrite(t.path);
    if (last === undefined) return "in_use";
    const idle = now - last;
    return idle < (orphan ? TREE_GONE_MS : o.tight ? TREE_TIGHT_MS : TREE_IDLE_MS) ? "recent" : idle;
  };
  for (const t of ours) {
    const idle = await judge(t, first);
    if (typeof idle === "string") {
      keep(idle);
      continue;
    }
    const bytes = await sizeOf(t.path);
    if (!o.plan) {
      // Measuring took time: whose it is and who uses it are read again right before it goes.
      const again = scratch && (await ourTree(t.path, scratch));
      const still = again ? await judge(again, await usedNow()) : "not_ours";
      if (typeof still === "string") {
        keep(still);
        continue;
      }
      const to = `${t.path}${GOING}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      // D1304: with a disk mounted in it, it stays as it is.
      if ((await mountsIn(t.path))?.length !== 0 || !(await rename(t.path, to).then(() => true, () => false)) || !(await clear(to))) {
        keep("not_removed");
        continue;
      }
    }
    res.gone.push({ path: t.path, workspace: t.workspace, orphan: orphaned(t), idleMs: idle, bytes });
    res.bytes += bytes;
  }
  return res;
}

/** What the trees built from each task's scratch take. Reads only. */
export async function treeSizes(dataDir: string, roots = bazelRoots()): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const all = await foldersIn(roots, (n) => NAME.test(n));
  if (!all.length) return out;
  const scratch = await ownScratch(dataDir);
  for (const p of scratch ? all : []) {
    const task = (await ourTree(p, scratch!))?.task;
    if (task) out.set(task, (out.get(task) ?? 0) + (await sizeOf(p)));
  }
  return out;
}
