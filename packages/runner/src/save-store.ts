// D1304: where saved work lies, and that what is said of it is so: whole histories stay whole, a save is on the disk before its
// copy goes, and one that can't be read any more is never called one.
import { lstat, open, readdir, readFile, statfs } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { commitsRead, ownPooled, poolHolds, wholeOwn } from "./object-pool.ts";
import { each, isThere, must, names, sh, Unsure } from "./run-git.ts";

/** D1303: saved work is kept this long after its copy went, and never less than 30 days (saved-tidy.ts). */
export const SAVED_KEEP_MS = 90 * 24 * 3600_000;
export const savedDir = (dataDir: string) => join(dataDir, "saved-work");
/** The repositories saved work shares. The second takes over where the first was made shallow, by a shallow clone saved into it before D1304's last round. */
const SHARED = ["copies.git", "copies-full.git"] as const;
export const sharedStores = async (dataDir: string) => {
  const has = new Set(await names(savedDir(dataDir)));
  return SHARED.filter((s) => has.has(s)).map((s) => join(savedDir(dataDir), s));
};
/** What a save put into the repositories saves share goes; whether there was any. Undefined: git didn't say. */
export async function forget(dataDir: string, id: string): Promise<boolean | undefined> {
  let any = false;
  for (const at of await sharedStores(dataDir)) {
    const refs = await sh(["git", "--git-dir", at, "for-each-ref", "--format=delete %(refname)", `refs/keep/${id}/`]);
    if (!refs.ok) return undefined;
    if (!refs.out.trim()) continue;
    if (!(await sh(["git", "--git-dir", at, "update-ref", "--stdin"], { input: refs.out })).ok) return undefined;
    any = true;
  }
  return any;
}
/** Every save's commits, by its name; an older save says no repository: it was the first. */
export const storeOf = (dataDir: string, s: { id: string; repo?: string }) => join(savedDir(dataDir), s.repo === "own" ? join(s.id, "work.git") : s.repo === SHARED[1] ? SHARED[1] : SHARED[0]);
export const isShallow = async (dir: string, env?: Record<string, string>) => (await must(dir, ["rev-parse", "--is-shallow-repository"], undefined, undefined, env)).trim() === "true";

/**
 * Where a copy's commits go. A shallow clone has where its history ends written in a list its whole repository shares, and a full
 * copy is then only fetched down to there: so a shallow one has a repository of its own, and nothing is added to one that is shallow.
 */
export async function pickStore(dataDir: string, tmp: string, shallow: boolean): Promise<{ at: string; repo?: string }> {
  const [first, second] = SHARED.map((n) => join(savedDir(dataDir), n)) as [string, string];
  const fits = async (at: string) => !(await isThere(at)) || !(await isShallow(tmp, { GIT_DIR: at }));
  const to = shallow ? undefined : (await isThere(second)) || !(await fits(first)) ? { at: second, repo: SHARED[1] } : { at: first };
  const it = to && (await fits(to.at)) ? to : { at: join(tmp, "work.git"), repo: "own" };
  if (!(await isThere(it.at))) await must(tmp, ["init", "-q", "--bare", it.at]);
  return it;
}

/** Whether `store` has under `theirs` all that `x` has under `mine`: the same names, each commit with the same ones before it, and every object they reach. */
export async function holdsAll(tmp: string, x: string, mine: string, store: string, theirs: string): Promise<boolean> {
  const env = { GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" };
  const ask = (at: string, args: string[]) => must(tmp, ["-c", "core.commitGraph=false", "--git-dir", at, ...args], 15 * 60_000, undefined, env);
  const list = async (at: string, under: string) => (await ask(at, ["for-each-ref", "--format=%(objectname) %(refname)", under])).replaceAll(` ${under}`, " ");
  const lines = async (at: string, under: string) => (await ask(at, ["rev-list", "--parents", `--glob=${under}*`])).split("\n").sort().join("\n");
  const names = await list(x, mine);
  if (!names || names !== (await list(store, theirs)) || (await lines(x, mine)) !== (await lines(store, theirs))) return false;
  await ask(store, ["rev-list", "--objects", "--quiet", `--glob=${theirs}*`]); // ends with an error at the first one missing
  return true;
}

/** What git's objects take in a repository. */
export async function objectBytes(at: string): Promise<number> {
  const said = await must(dirname(at), ["--git-dir", at, "count-objects", "-v"]);
  return [...said.matchAll(/^size(?:-pack)?: (\d+)$/gm)].reduce((n, m) => n + Number(m[1]) * 1024, 0);
}
/** What these names of `x` would add to `store`, about. */
export async function wouldAdd(tmp: string, x: string, all: string[], store: string): Promise<number> {
  const had = (await must(tmp, ["--git-dir", store, "cat-file", "--batch-check=%(objectname) %(objecttype)"], 60_000, all.map((id) => `${id}\n`).join(""))).split("\n").filter((l) => / (commit|tag)$/.test(l)).map((l) => `^${l.split(" ")[0]}`);
  return Number(await must(tmp, ["--git-dir", x, "rev-list", "--objects", "--disk-usage", "--glob=refs/x/*", "--stdin"], 5 * 60_000, had.map((l) => `${l}\n`).join("")));
}
export const diskFree = async (dir: string) => statfs(dir).then((s) => s.bavail * s.bsize, () => undefined);

/** Everything in a save, and the folder itself, on the disk: only then may its name be given. */
export async function synced(at: string, deep = true): Promise<void> {
  const s = await lstat(at);
  if (s.isSymbolicLink()) return;
  if (s.isDirectory() && deep) for (const n of await readdir(at)) await synced(join(at, n));
  const f = await open(at, "r");
  await f.sync().finally(() => f.close());
}
/** Its files, each by what is in it. */
export async function sumsOf(at: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const e of await readdir(at, { withFileTypes: true })) if (e.isFile()) out[e.name] = await sumOf(join(at, e.name));
  return out;
}
async function sumOf(file: string): Promise<string> {
  const h = createHash("sha256");
  for await (const b of Bun.file(file).stream()) h.update(b);
  return h.digest("hex");
}

interface Saved {
  id: string;
  repo?: string;
  tip?: string;
  partial?: boolean;
  sums?: Record<string, string>;
}
/** What of a save can't be read any more: its files by name, its commits (every object is looked for) as "its commits", what it has in a pool as "its history". */
export async function unreadable(dataDir: string, s: Saved, commits = true): Promise<string[]> {
  const dir = join(savedDir(dataDir), s.id);
  const bad: string[] = [];
  for (const [f, sum] of Object.entries(s.sums ?? {})) if ((await sumOf(join(dir, f)).catch(() => "")) !== sum) bad.push(f);
  if (!s.sums && (await isThere(join(dir, "files.tgz"))) && (!(await lstat(join(dir, "files.tgz"))).size || !(await sh(["tar", "-tzf", join(dir, "files.tgz")], { ms: 5 * 60_000 })).ok)) bad.push("files.tgz");
  const look = commits && !!s.tip && !s.partial;
  // A shallow clone's own repository is read as it comes back: put together out of the pools there are now.
  const own = look && s.repo === "own" && (await ownPooled(dir)) ? await wholeOwn(dir).catch(() => null) : undefined;
  if (look && own !== null && !(await commitsRead(own?.git ?? storeOf(dataDir, s), s.id))) bad.push("its commits");
  await own?.done();
  if (own === null || (!own && !(await poolHolds(dir, commits)))) bad.push("its history");
  return bad;
}

/** A copy's name while it lies aside, which says its save: a task's own part is up to the last "-". */
export const asideName = (task: string, id: string) => `${task}-${id.slice(task.length + 1).replaceAll("-", "_")}`;
/** While a clone and its worktrees are moved aside one by one, their folder there is called this. */
export const PART = ".part";
/** Whether what lies aside may be removed: a copy only while its save is there and can be read. One that no longer has its git folder was being removed. */
export async function asideMayGo(dataDir: string, task: string, at: string, name: string): Promise<boolean> {
  try {
    if (name.endsWith(PART)) return false; // copies on their way out together, none of them removed yet: they go back (copy-tidy.ts)
    if (!(await isThere(join(at, ".git"))) && !(await each(await names(at), 8, (n) => isThere(join(at, n, ".git")))).some(Boolean)) return true;
    const saves: Saved[] = [];
    for (const id of await names(savedDir(dataDir)))
      if (id.startsWith(`${task}-`) && !id.endsWith(".new"))
        for (const j of ["copy.json", "folder.json"]) if (await isThere(join(savedDir(dataDir), id, j))) saves.push({ ...(JSON.parse(await readFile(join(savedDir(dataDir), id, j), "utf8")) as Saved), id });
    // One moved aside by an older Ducter doesn't say which: then all of its task's have to be good.
    const its = saves.filter((s) => asideName(task, s.id) === name);
    // A newer one says it, and that save isn't there: another save of its task is no proof of this copy.
    const ask = its.length || /^[0-9a-f]{10}(_[0-9a-z]+)?$/.test(name.slice(task.length + 1)) ? its : saves;
    for (const s of ask) if ((await unreadable(dataDir, s)).length) return false;
    // No save any more: its time was up, and so is this one's.
    const { mtimeMs, ctimeMs } = await lstat(at); // moved here, a folder keeps the day it was last written in
    return ask.length > 0 || Date.now() - Math.max(mtimeMs, ctimeMs) > SAVED_KEEP_MS + 24 * 3600_000;
  } catch {
    return false;
  }
}
export class NoRoom extends Unsure {}
