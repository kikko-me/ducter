// How the tidy asks git and the computer's own programs: nothing it waits for can hold it for ever.
import { lstat, readFile, readdir } from "node:fs/promises";
import { sep } from "node:path";

export type Ran = { ok: boolean; code?: number; out: string; err: string };
/**
 * Runs a program and gives up on it at `ms`. D1304: git leaves the network to a helper of its own, which keeps the pipe open when
 * git alone is ended, so a remote that took the connection and said nothing held the whole pass. Each runs in a group of its own,
 * all of it is ended, and what it may still say isn't waited for.
 */
export async function sh(cmd: string[], o: { ms?: number; input?: string; cwd?: string; env?: Record<string, string> } = {}): Promise<Ran> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const grouped = process.platform !== "win32";
    const p = Bun.spawn(cmd, { cwd: o.cwd, stdin: o.input === undefined ? "ignore" : new Blob([o.input]), stdout: "pipe", stderr: "pipe", detached: grouped, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...o.env } });
    const said = Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    said.catch(() => {});
    const late = new Promise<undefined>((r) => {
      timer = setTimeout(() => {
        try {
          if (grouped) process.kill(-p.pid, "SIGKILL");
          else p.kill();
        } catch {
          p.kill("SIGKILL");
        }
        r(undefined);
      }, o.ms ?? 60_000);
    });
    const r = await Promise.race([said, late]);
    return r ? { ok: r[2] === 0, code: r[2], out: r[0], err: r[1] } : { ok: false, out: "", err: "no answer in time" };
  } catch (e) {
    return { ok: false, out: "", err: String(e) };
  } finally {
    clearTimeout(timer);
  }
}
/** Nothing the repository's own settings name is started (a file watcher, a hook), and a remote that sends nothing is given up after 20 s. */
const QUIET = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "diff.autoRefreshIndex=false", "-c", "core.trustctime=true", "-c", "core.checkStat=default", "-c", "core.ignoreStat=false", "-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=20"];
export const git = (dir: string, args: string[], ms?: number, input?: string, env?: Record<string, string>) => sh(["git", ...QUIET, "-C", dir, ...args], { ms, input, env });
/** What git, or the disk, didn't answer. It is never a no: whoever asked keeps what it asked about. */
export class Unsure extends Error {}
/** What git says to a question it may answer with "there is none" (it ends with 1 and not a word): that is undefined, and every other failure is no answer. */
export async function told(dir: string, args: string[], ms?: number): Promise<string | undefined> {
  const r = await git(dir, args, ms);
  if (r.ok) return r.out.trim();
  if (r.code === 1 && !r.out && !r.err) return undefined;
  throw new Unsure(`git ${args[0]}: ${r.err.split("\n")[0]}`);
}
/** What git says to a question it always has an answer for. */
export async function must(dir: string, args: string[], ms?: number, input?: string, env?: Record<string, string>): Promise<string> {
  const r = await git(dir, args, ms, input, env);
  if (!r.ok) throw new Unsure(`git ${args[0]}: ${r.err.split("\n")[0]}`);
  return r.out;
}
export const none = (e: NodeJS.ErrnoException) => e.code === "ENOENT" || e.code === "ENOTDIR";
/** What is in a folder; nothing when there is no such folder. */
export const names = (dir: string): Promise<string[]> => readdir(dir).catch((e) => (none(e) ? [] : Promise.reject(e)));
/** A file's text; empty when there is no such file. */
export const words = (file: string): Promise<string> => readFile(file, "utf8").catch((e) => (none(e) ? "" : Promise.reject(e)));
/** Whether something is there. */
export const isThere = (p: string): Promise<boolean> => lstat(p).then(() => true, (e) => (none(e) ? false : Promise.reject(e)));

/** The same of a repository known by its git folder alone, which is only read: a commit it lacks isn't fetched to answer. */
export const gitAt = (gitDir: string, args: string[], ms?: number, input?: string) => sh(["git", ...QUIET, "--git-dir", gitDir, ...args], { ms, input, env: { GIT_NO_LAZY_FETCH: "1" } });

export async function each<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await f(items[k]!);
    }
  }));
  return out;
}
export const within = (p: string, dir: string) => p === dir || p.startsWith(dir + sep);
/** `p`, or `or` when it takes longer. */
export async function inTime<T>(p: Promise<T>, ms: number, or: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  p.catch(() => {});
  try {
    return await Promise.race([p, new Promise<T>((r) => (timer = setTimeout(() => r(or), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
export const zs = (s: string) => s.split("\0").filter(Boolean);

let gnu: Promise<string[]> | undefined;
/** What else tar is told: a file's own attributes (a Mac's tar keeps them by itself), and to give back the very rights a file had. */
export const packs = () => (gnu ??= sh(["tar", "--version"]).then((r) => (/GNU/.test(r.out) ? ["--xattrs"] : [])));
export const unpacks = async () => [...(await packs()), "-p"];
