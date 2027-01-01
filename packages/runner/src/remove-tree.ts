// D1304: a folder is removed on its own disk only. A disk, a share or another folder mounted inside one is somebody else's, and
// a removal that walks into it empties it. So: what the computer says is mounted there (a folder bound onto another has the same
// device number, so the number alone doesn't tell), and, folder by folder while removing, that it is still the same disk.
import { constants } from "node:fs";
import { userInfo } from "node:os";
import { access, chmod, lstat, readdir, readFile, realpath, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { each, sh, within } from "./run-git.ts";

/** What is mounted at or under this folder; undefined: the computer doesn't say, so nothing there may be removed. */
export async function mountsIn(path: string, read: () => Promise<string | undefined> = table, platform: string = process.platform): Promise<string[] | undefined> {
  if (platform === "win32") return [];
  const real = await realpath(path).catch(() => undefined);
  if (!real) return undefined;
  const t = await read();
  if (!t) return undefined;
  const lines = t.split("\n").filter(Boolean);
  if (platform !== "linux") return lines.filter((l) => l.includes(` on ${real}/`) || l.includes(` on ${real} (`));
  return lines.map((l) => (l.split(" ")[4] ?? "").replace(/\\([0-7]{3})/g, (_, o: string) => String.fromCharCode(Number.parseInt(o, 8)))).filter((m) => within(m, real));
}
async function table(): Promise<string | undefined> {
  if (process.platform === "linux") return readFile("/proc/self/mountinfo", "utf8").catch(() => undefined);
  const r = await sh(["/sbin/mount"], { ms: 20_000 });
  return r.ok ? r.out : undefined;
}

/** Removes a folder whole, a read-only one too. Never follows a link, never enters another disk. False: some or all of it is still there. */
export async function removeTree(path: string): Promise<boolean> {
  const top = await lstat(path).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? undefined : null));
  if (top === undefined) return true;
  if (!top) return false;
  if (!top.isDirectory()) return unlink(path).then(() => true, () => false);
  if ((await mountsIn(path))?.length !== 0) return false;
  const folder = async (d: string): Promise<boolean> => {
    const s = await lstat(d).catch(() => undefined);
    if (!s?.isDirectory() || s.dev !== top.dev) return false;
    let open = false;
    /** Bazel leaves its trees read-only, and so do others: opened once, when something in it says so. */
    const opened = async () => open || (open = await chmod(d, 0o755).then(() => true, () => false));
    const again = async <T>(f: () => Promise<T>): Promise<T> => {
      try {
        return await f();
      } catch (e) {
        if (!(await opened())) throw e;
        return f();
      }
    };
    try {
      let odd = false;
      const left = await each(await again(() => readdir(d, { withFileTypes: true })), 8, async (e) => {
        // A name that isn't UTF-8 reads as another one: those go last, by a program that doesn't read them.
        if (e.name.includes("\ufffd")) return (odd = true);
        const p = join(d, e.name);
        if (!e.isDirectory()) return again(() => unlink(p)).then(() => true, () => false);
        if (!(await folder(p))) return false;
        return again(() => rmdir(p)).then(() => true, () => false);
      });
      return left.every(Boolean) && (!odd || (await sh(["find", d, "-xdev", "-mindepth", "1", "-delete"], { ms: 10 * 60_000 })).ok);
    } catch {
      return false;
    }
  };
  return (await folder(path)) && rmdir(path).then(() => true, () => false);
}

/** D1303: whether another user's folders in here (a container's) are what stops Ducter; then who they would have to belong to. */
export async function ownedByOther(path: string, me = process.getuid?.(), mounted = mountsIn): Promise<string | undefined> {
  if (!me) return undefined; // root may do all of it, Windows has none of this
  if ((await mounted(path))?.length !== 0) return undefined; // never a line that would reach into a disk mounted there
  const dev = (await lstat(path).catch(() => undefined))?.dev;
  const other = async (d: string): Promise<boolean> => {
    const s = await lstat(d).catch(() => undefined);
    if (!s?.isDirectory() || s.dev !== dev) return false;
    if (s.uid !== me && !(await access(d, constants.R_OK | constants.W_OK | constants.X_OK).then(() => true, () => false))) return true;
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && (await other(join(d, e.name)))) return true;
    return false;
  };
  return (await other(path)) ? userInfo().username : undefined;
}
