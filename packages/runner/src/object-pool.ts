// D1303: the histories of saved work, kept once. Copies of one project hold nearly the same objects (measured on a worker, 2027-01-01:
// 15.7 GB in 158 repositories were 1.7 GB of different ones, and a day's 35 copies brought 0.04 GB of new ones). So a save keeps no
// repository's objects, only the plain list of which there were; the objects lie in one pool per project, `saved-work/pools`.
//
// An object's name is the hash of what is in it, and that is the only proof used: for every save all it lists are taken out of the pool again and
// hashed. Nothing asks what an object leads to, so one that a partial clone never had, or a history cut short, isn't missed; and no
// list of where histories end is shared. A pool has no branches and git never tidies it: what no save lists goes in `clearPools`.
import { cp, mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, delimiter, dirname, join } from "node:path";
import { each, git, isThere, must, names, sh, Unsure } from "./run-git.ts";
import { locked, lockedIfAny, lockWaits, NoLock } from "./saved-lock.ts";

const poolsDir = (saved: string) => join(saved, "pools");
/** What git keeps its objects in, and what it makes again from them. Anything else in there is a file like others. */
export const OBJECT_FILE = /^([0-9a-f]{2}\/[0-9a-f]{38,62}|pack\/(pack-[0-9a-f]{40,64}\.(pack|idx|rev|bitmap|mtimes|promisor)|multi-pack-index[^/]*)|info\/(packs|commit-graph|commit-graphs\/[^/]+))$/;

/** One repository's objects in a save: whose folder it was in, where there, which pool has them. Its lists are `ids-<n>-own` and `ids-<n>-far`, each name's bytes after the other. */
export interface Pooled {
  in: number;
  objects: string;
  pool: string;
  sha256?: true;
}
/** A repository's objects, and whose they are. */
export interface Source {
  in: number;
  objects: string;
  path: string;
  git: string;
  /** Its remote's address, where its settings don't say it. */
  url?: string;
}
/** `far`: in a pack git marked as its remote's, which is how it knows that what is missing behind them is no damage. */
const LISTS = ["own", "far"] as const;
const width = (p: { sha256?: true }) => (p.sha256 ? 32 : 20);
const hexes = (b: Buffer, w: number): string[] => Array.from({ length: b.length / w }, (_, i) => b.toString("hex", i * w, (i + 1) * w));
/** Read beside an empty repository's own, never as its own: `pack-objects` writes what it is at into the folder it reads from. */
const env = (...objects: string[]) => ({ GIT_ALTERNATE_OBJECT_DIRECTORIES: objects.map((x) => JSON.stringify(x)).join(delimiter), GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" });
const LONG = 60 * 60_000;
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** An empty repository to ask from: no setting of theirs counts. */
async function asker(tmp: string, sha256: boolean): Promise<string> {
  const at = join(tmp, sha256 ? "ask-b" : "ask-a");
  if (!(await isThere(at))) await must(tmp, ["init", "-q", "--bare", "--template=", `--object-format=${sha256 ? "sha256" : "sha1"}`, at]);
  return at;
}
async function synced(at: string): Promise<void> {
  const f = await open(at, "r");
  await f.sync().finally(() => f.close());
}
const lines = (s: string) => s.split("\n").filter(Boolean);
/** The names a pack's own index gives, and where in the pack each begins. */
async function inPack(tmp: string, idx: string, sha256: boolean): Promise<{ id: string; at: number }[]> {
  const r = await sh(["sh", "-c", 'exec git show-index --object-format="$1" < "$0"', idx, sha256 ? "sha256" : "sha1"], { ms: LONG, cwd: tmp });
  if (!r.ok) throw new Unsure("a pack's index can't be read");
  return lines(r.out).map((l) => l.split(" ")).map(([at, id]) => ({ id: id!, at: Number(at) }));
}
const idsIn = async (tmp: string, idx: string, sha256: boolean): Promise<string[]> => (await inPack(tmp, idx, sha256)).map((o) => o.id);
/**
 * One pack of exactly these objects, out of `from`, each hashed again from what was written: `index-pack` names an object by what is in it.
 * Throws where one is missing or isn't what its name says. `keep`: it stays in the pool, so it is worth the time to make it small.
 */
async function packOf(tmp: string, sha256: boolean, ids: string[], from: NodeJS.Dict<string>, keep = false): Promise<string> {
  const bare = await asker(tmp, sha256);
  const at = join(tmp, `p${Math.random().toString(36).slice(2)}`);
  await mkdir(at);
  const made = await git(tmp, ["--git-dir", bare, "-c", "pack.threads=2", "-c", "pack.packSizeLimit=0", "-c", "pack.writeReverseIndex=false", "pack-objects", "-q", ...(keep ? [] : ["--window=0"]), join(at, "pack")], LONG, ids.map((id) => `${id}\n`).join(""), from as Record<string, string>);
  const pack = (await names(at)).find((n) => n.endsWith(".pack"));
  if (!made.ok || !pack) throw new Unsure("not every object can be read");
  const file = join(at, pack);
  await rm(file.replace(/pack$/, "idx"), { force: true });
  await must(tmp, ["--git-dir", bare, "-c", "pack.threads=2", "-c", "pack.writeReverseIndex=false", "index-pack", "-o", file.replace(/pack$/, "idx"), file], LONG);
  const has = new Set(await idsIn(tmp, file.replace(/pack$/, "idx"), sha256));
  if (has.size !== ids.length || ids.some((id) => !has.has(id))) throw new Unsure("an object isn't what its name says");
  return file;
}
/** Puts a pack in its place: the index last, since git knows a pack by it. Stopped before that, it is a file nobody asks. */
async function place(file: string, objects: string, far = false): Promise<void> {
  const to = join(objects, "pack");
  await mkdir(to, { recursive: true });
  const name = basename(file, ".pack");
  for (const f of [file, file.replace(/pack$/, "idx")]) await synced(f);
  if (far) await writeFile(join(to, `${name}.promisor`), "");
  await rename(file, join(to, `${name}.pack`));
  await rename(file.replace(/pack$/, "idx"), join(to, `${name}.idx`));
  await synced(to);
}

/** The same project by any way of writing its address; which pool is only a matter of room, never of what is right. */
async function keyOf(source: Source, sha256: boolean): Promise<string> {
  const url = source.url ?? (await git(dirname(source.git), ["config", "-f", join(source.git, "config"), "--get", "remote.origin.url"])).out.trim();
  const plain = url.replace(/^[a-z+]+:\/\//i, "").replace(/^[^/@]*@/, "").replace(":", "/").replace(/(\.git)?\/*$/, "").toLowerCase();
  return `${createHash("sha256").update(plain).digest("hex").slice(0, 16)}${sha256 ? "b" : ""}`;
}
/** A project's pools, the newest first: a second one begins where the first was damaged. */
const poolsOf = async (saved: string, key: string) => (await names(poolsDir(saved))).filter((n) => n.startsWith(`${key}-`) && n.endsWith(".git")).sort((a, b) => Number(b.slice(key.length + 1, -4)) - Number(a.slice(key.length + 1, -4)));
/** All pools of the project this one is of, itself first. */
const poolsFor = async (saved: string, pool: string) => [pool, ...(await poolsOf(saved, pool.slice(0, pool.lastIndexOf("-")))).filter((n) => n !== pool)];
const objectsOf = (saved: string, pool: string) => join(poolsDir(saved), pool, "objects");
/** Reading from one pool, with the project's others behind it: git takes an object from there where this one's is damaged. */
async function reading(saved: string, pool: string) {
  return env(...(await poolsFor(saved, pool)).map((n) => objectsOf(saved, n)));
}
async function lacking(tmp: string, sha256: boolean, ids: string[], from: Record<string, string>): Promise<string[]> {
  const r = await must(tmp, ["--git-dir", await asker(tmp, sha256), "cat-file", "--batch-check=%(objectname)"], LONG, ids.map((id) => `${id}\n`).join(""), from);
  return lines(r).filter((l) => l.endsWith(" missing")).map((l) => l.split(" ")[0]!);
}
/** Whether every pack of a pool is what it was. */
async function whole(tmp: string, sha256: boolean, objects: string): Promise<boolean> {
  for (const n of await names(join(objects, "pack"))) if (n.endsWith(".idx") && !(await git(tmp, ["--git-dir", await asker(tmp, sha256), "index-pack", "--verify", join(objects, "pack", n.replace(/idx$/, "pack"))], LONG)).ok) return false;
  return true;
}

/**
 * Puts the objects of these repositories into their pools, and their lists into the save at `at`; `room` is asked before anything is written, with what
 * is new and what taking all of it out again needs. Then the save can be built (`outOfPool`), which is what proves it. Throws where a repository can't be read through: it is then packed as files.
 */
export async function intoPool(at: string, sources: Source[], room: (bytes: number, more: number) => Promise<void>): Promise<Pooled[]> {
  const saved = dirname(at);
  const tmp = join(at, "pooling");
  await mkdir(tmp);
  try {
    const out: Pooled[] = [];
    const todo: { ids: string[]; from: Record<string, string>; new: string[]; key: string; p: Pooled }[] = [];
    let fresh = 0, all = 0;
    for (const s of sources) {
      const format = await git(dirname(s.git), ["--git-dir", s.git, "rev-parse", "--show-object-format"]);
      if (!format.ok) continue; // it only looks like a repository: files like others
      const sha256 = format.out.trim() === "sha256";
      const n = out.length;
      const from = env(s.path);
      const bare = await asker(tmp, sha256);
      const said = lines(await must(tmp, ["--git-dir", bare, "cat-file", "--batch-all-objects", "--batch-check=%(objectname) %(objectsize:disk)"], LONG, undefined, from)).map((l) => l.split(" ") as [string, string]);
      const size = new Map(said.map(([id, b]) => [id, Number(b)]));
      const packsIn = await names(join(s.path, "pack"));
      // Git sees no object in half a pack; what may be in it isn't nothing.
      if (packsIn.some((x) => /\.(pack|idx)$/.test(x) && !packsIn.includes(x.endsWith("idx") ? x.replace(/idx$/, "pack") : x.replace(/pack$/, "idx")))) throw new Unsure("a pack in it has no index");
      const far = new Set((await each(packsIn.filter((x) => x.endsWith(".promisor") && packsIn.includes(x.replace(/promisor$/, "idx"))), 1, (x) => idsIn(tmp, join(s.path, "pack", x.replace(/promisor$/, "idx")), sha256))).flat());
      const key = await keyOf(s, sha256);
      const p: Pooled = { in: s.in, objects: s.objects, pool: (await poolsOf(saved, key))[0] ?? `${key}-1.git`, ...(sha256 ? { sha256: true as const } : {}) };
      const ids = [...size.keys()];
      // Whose project it is stays known when the rest can't be read: then only that one's pools have to stay.
      await writeFile(join(at, `of-${key}`), "", { mode: 0o600 });
      // The lists first: whoever clears the pool from here on sees what this save needs.
      for (const l of LISTS) await writeFile(join(at, `ids-${n}-${l}`), Buffer.from(ids.filter((id) => far.has(id) === (l === "far")).join(""), "hex"), { mode: 0o600 });
      out.push(p);
      const has = await isThere(objectsOf(saved, p.pool));
      const lack = has ? await lacking(tmp, sha256, ids, env(objectsOf(saved, p.pool))) : ids;
      fresh += lack.reduce((a, id) => a + size.get(id)!, 0), (all += [...size.values()].reduce((a, b) => a + b, 0));
      todo.push({ ids, from, new: lack, key, p });
    }
    await writeFile(join(at, "pool.json"), JSON.stringify(out), { mode: 0o600 });
    await room(fresh, all);
    const begin = async (pool: string, sha256: boolean) => {
      await must(saved, ["init", "-q", "--bare", "--template=", `--object-format=${sha256 ? "sha256" : "sha1"}`, join(poolsDir(saved), pool)]);
    };
    for (const t of todo) {
      const sha256 = !!t.p.sha256;
      await mkdir(poolsDir(saved), { recursive: true, mode: 0o700 });
      if (!(await isThere(objectsOf(saved, t.p.pool)))) await begin(t.p.pool, sha256);
      if (t.new.length) await place(await packOf(tmp, sha256, t.new, t.from, true), objectsOf(saved, t.p.pool));
      // Every one is read back and hashed, also what other saves put there. Where that fails and the pool is the reason, this copy begins a new one with all
      // it has: no save rests on a damaged pool from then on, and the older ones find there what they have in common with it.
      const back = await packOf(tmp, sha256, t.ids, env(objectsOf(saved, t.p.pool))).catch((e) => (e instanceof Unsure ? undefined : Promise.reject(e)));
      if (!back && t.ids.length) {
        if (await whole(tmp, sha256, objectsOf(saved, t.p.pool))) throw new Unsure("its history can't be read back");
        t.p.pool = `${t.key}-${Number(t.p.pool.slice(t.key.length + 1, -4)) + 1}.git`;
        await writeFile(join(at, "pool.json"), JSON.stringify(out), { mode: 0o600 });
        await room(all, all);
        await begin(t.p.pool, sha256);
        await place(await packOf(tmp, sha256, t.ids, t.from, true), objectsOf(saved, t.p.pool));
      }
      if (back) await rm(dirname(back), { recursive: true, force: true });
    }
    return out;
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
/** A save that isn't in a pool after all. */
export async function notPooled(at: string): Promise<void> {
  for (const n of await names(at)) if (n === "pool.json" || n === "pooling" || /^(ids|of)-/.test(n)) await rm(join(at, n), { recursive: true, force: true });
}

const poolList = async (at: string): Promise<Pooled[] | undefined> => ((await isThere(join(at, "pool.json"))) ? (JSON.parse(await readFile(join(at, "pool.json"), "utf8")) as Pooled[]) : undefined);
async function listed(at: string, n: number, p: Pooled): Promise<Record<(typeof LISTS)[number], Buffer>> {
  const [own, far] = await Promise.all(LISTS.map((l) => readFile(join(at, `ids-${n}-${l}`))));
  for (const b of [own!, far!]) if (b.length % width(p)) throw new Unsure("a list of its objects was cut off");
  return { own: own!, far: far! };
}
/** Where to read from; undefined: this one isn't asked for. */
type From = (p: Pooled) => Promise<Record<string, string> | undefined>;
/** Builds the repositories' objects again in the folders `to`: exactly the ones listed, each hashed on the way. Out of all pools of its project as they are now, unless told `from` where. */
export async function outOfPool(at: string, to: string[], from: From = (p) => reading(dirname(at), p.pool)): Promise<void> {
  const all = await poolList(at);
  if (!all) return; // its objects are files like others
  const tmp = `${to[0]!}.pool`;
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp);
  try {
    for (const [n, p] of all.entries()) {
      const env = await from(p);
      if (!env) continue;
      const ids = await listed(at, n, p);
      for (const l of LISTS) if (ids[l].length) await place(await packOf(tmp, !!p.sha256, hexes(ids[l], width(p)), env), join(to[p.in]!, p.objects), l === "far");
    }
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
/** A folder of its own for one question to a save. Two may be asked at once, by two processes; one that was stopped is swept up (saved-tidy.ts). */
const ASKS = /\.asks-[0-9a-z]+$/;
export const isAsks = (name: string) => ASKS.test(name);
const asksAt = (at: string) => `${at}.asks-${Math.random().toString(36).slice(2)}`;

/** A usual save's own repository (a shallow clone's) whose objects are in a pool. */
export const ownPooled = async (at: string) => (await isThere(join(at, "pool.json"))) && (await isThere(join(at, "work.git")));
/**
 * Such a repository with all its objects in it, built beside the save out of the pools by the same road as a folder's. Everything that reads one reads this: what the save's own says it borrows
 * from was true when it was written. It goes with `done`.
 */
export async function wholeOwn(at: string, from?: From): Promise<{ git: string; done: () => Promise<void> }> {
  const tmp = asksAt(at);
  const done = () => rm(tmp, { recursive: true, force: true }).catch(() => {});
  try {
    const theirs = join(at, "work.git"), to = join(tmp, "work.git");
    await mkdir(tmp, { mode: 0o700 });
    await cp(theirs, to, { recursive: true, filter: (f) => f !== join(theirs, "objects") });
    await mkdir(join(to, "objects/pack"), { recursive: true });
    await outOfPool(at, [to], from);
    return { git: to, done };
  } catch (e) {
    await done();
    throw e;
  }
}
/** Whether a save's commits are in this repository: every object is looked for. */
export async function commitsRead(store: string, id: string): Promise<boolean> {
  const run = (args: string[]) => sh(["git", "--git-dir", store, ...args], { ms: 15 * 60_000, env: { GIT_NO_LAZY_FETCH: "1" } });
  return (await run(["rev-parse", "-q", "--verify", `refs/keep/${id}/HEAD^{commit}`])).ok && (await run(["rev-list", "--objects", "--quiet", `--glob=refs/keep/${id}/*`])).ok;
}
/** For whoever asks the save's own repository by hand, and an older Ducter: where its objects are. Nothing here goes by it. */
export async function saysWhere(at: string, pool: string): Promise<void> {
  const info = join(at, "work.git/objects/info");
  await writeFile(join(info, "alternates.new"), (await poolsFor(dirname(at), pool)).map((n) => `../../../pools/${n}/objects\n`).join(""));
  await rename(join(info, "alternates.new"), join(info, "alternates"));
}
/** Whether all a save lists is still in its pool; `deep`: each is read and hashed, too. */
export async function poolHolds(at: string, deep: boolean): Promise<boolean> {
  const tmp = asksAt(at);
  try {
    const all = await poolList(at);
    if (!all) return true;
    await mkdir(tmp);
    for (const [n, p] of all.entries()) {
      const from = await reading(dirname(at), p.pool);
      const { own, far } = await listed(at, n, p);
      const ids = hexes(Buffer.concat([own, far]), width(p));
      if (!ids.length) continue;
      if ((await lacking(tmp, !!p.sha256, ids, from)).length) return false;
      if (deep) await rm(dirname(await packOf(tmp, !!p.sha256, ids, from)), { recursive: true, force: true });
    }
    return true;
  } catch {
    return false;
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

/** What the pools take. */
export async function poolBytes(saved: string): Promise<number> {
  let n = 0;
  for (const p of await names(poolsDir(saved))) for (const f of await names(join(objectsOf(saved, p), "pack"))) n += (await stat(join(objectsOf(saved, p), "pack", f)).catch(() => undefined))?.size ?? 0;
  return n;
}

/** While copies are put back out of the saves, nothing is taken out of them, by any Ducter here. Where nobody can have the lock, nobody takes anything out either. */
export const readingPools = <T>(saved: string, f: () => Promise<T>): Promise<T> => lockedIfAny(saved, "reading", f, { shared: true, ms: lockWaits.back });
/** Takes away with `f` what a way back may be reading: not while one is under way anywhere. */
export const alone = <T>(saved: string, f: () => Promise<T>): Promise<T> => locked(saved, "reading", f, { ms: lockWaits.alone });
const turns = new Map<string, Promise<unknown>>();
/** One at a time, of all Ducters here: a save, from asking what the pool has to having its name, a clearing, and an expiry. Without the lock `f` isn't done (`NoLock`). */
export async function inPool<T>(saved: string, f: () => Promise<T>): Promise<T> {
  const run = () => locked(saved, "saving", f, { ms: lockWaits.saving });
  const mine = (turns.get(saved) ?? Promise.resolve()).then(run, run);
  turns.set(saved, mine.catch(() => {}));
  return mine;
}

const keyIn = (pool: string) => pool.slice(0, pool.lastIndexOf("-"));
/** A project whose pools can't be cleared, and why; "*": of a save that can't say whose it is, so it may be any. */
export interface Stuck {
  project: string;
  why: string;
}
/** The projects a save's histories are of; none: it has none in a pool. */
export async function projectsOf(at: string): Promise<string[]> {
  try {
    const here = await names(at);
    const all = await poolList(at).catch(() => undefined);
    const of = new Set([...(all ?? []).map((p) => keyIn(p.pool)), ...here.flatMap((n) => (n.startsWith("of-") ? [n.slice(3)] : []))]);
    return of.size || !here.some((n) => /^(ids-|tree)/.test(n)) ? [...of] : ["*"];
  } catch {
    return ["*"];
  }
}
interface Look {
  project: string;
  mine: string[];
  its: { at: string; n: number; p: Pooled }[];
  need: Set<string>;
  sha256: boolean;
  /** `need`: how many of its objects are needed; `dead`: the bytes of the others. */
  packs: { at: string; bytes: number; need: number; dead: number }[];
  /** Bytes of needed objects that lie there once more. */
  twice: number;
}
/** What each project's pools have and its saves need. Each by itself: one save that can't be read, or lists what no pool has, holds up its own project only. */
async function* looks(saved: string, tmp: string): AsyncGenerator<Look | Stuck> {
  const pools = (await names(poolsDir(saved))).filter((n) => n.endsWith(".git"));
  if (!pools.length) return;
  const saves: Look["its"] = [];
  const bad = new Map<string, string>();
  for (const id of await names(saved)) {
    const at = join(saved, id);
    if (id === "pools" || id === "locks" || isAsks(id) || !(await stat(at)).isDirectory()) continue;
    const of = await projectsOf(at);
    const all = of.length ? await poolList(at).catch(() => undefined) : [];
    for (const k of of) if (!all?.some((p) => keyIn(p.pool) === k)) bad.set(k, `the save ${id} can't be read`);
    for (const [n, p] of (all ?? []).entries()) saves.push({ at, n, p });
  }
  for (const k of new Set(pools.map(keyIn))) {
    const no = bad.get(k) ?? bad.get("*");
    if (no) {
      yield { project: k, why: no };
      continue;
    }
    const l: Look = { project: k, mine: pools.filter((p) => keyIn(p) === k), its: saves.filter((s) => keyIn(s.p.pool) === k), need: new Set(), sha256: k.endsWith("b") && k.length === 17, packs: [], twice: 0 };
    let now = "";
    try {
      for (const s of l.its) {
        now = `the save ${basename(s.at)} can't be read`;
        const has = await listed(s.at, s.n, s.p).catch(async (e) => ((await isThere(s.at)) ? Promise.reject(e) : undefined)); // one taken back meanwhile needs nothing
        if (!has) continue;
        for (const b of [has.own, has.far]) for (let i = 0, w = width(s.p); i < b.length; i += w) l.need.add(b.toString("latin1", i, i + w));
        await breathe();
      }
      const has = new Set<string>();
      now = "a pack of its history can't be read";
      if (l.need.size)
        for (const p of l.mine) {
          const dir = join(objectsOf(saved, p), "pack");
          for (const n of await names(dir)) {
            if (!n.endsWith(".idx")) continue;
            const bytes = (await stat(join(dir, n.replace(/idx$/, "pack")))).size;
            // One begins where the one before it ends; after the last is the pack's own sum.
            const all = (await inPack(tmp, join(dir, n), l.sha256)).sort((a, b) => a.at - b.at);
            let need = 0, dead = 0;
            for (const [i, o] of all.entries()) {
              const size = (all[i + 1]?.at ?? bytes - (l.sha256 ? 32 : 20)) - o.at;
              const id = Buffer.from(o.id, "hex").toString("latin1");
              if (!l.need.has(id)) dead += size;
              else if (need++, has.has(id)) l.twice += size;
              else has.add(id);
            }
            l.packs.push({ at: join(dir, n.slice(0, -4)), bytes, need, dead });
            await breathe();
          }
        }
      now = "an object of its history is missing";
      for (const id of l.need) if (!has.has(id)) throw new Unsure(now);
    } catch {
      yield { project: k, why: now };
      continue;
    }
    yield l;
  }
}
async function inClearing<T>(saved: string, f: (tmp: string) => Promise<T>): Promise<T> {
  const tmp = join(poolsDir(saved), "clearing");
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp);
  try {
    return await f(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
/** The projects that couldn't be cleared as they are now, without trying: a damaged pack only shows when it is read through. For who is `inPool` already. */
export async function stuckNow(saved: string): Promise<Stuck[]> {
  if (!(await isThere(poolsDir(saved)))) return [];
  return inClearing(saved, async (tmp) => {
    const out: Stuck[] = [];
    for await (const l of looks(saved, tmp)) if ("why" in l) out.push(l);
    return out;
  });
}

/**
 * Takes out of the pools what no save lists any more. First whole packs nothing in which is needed, which takes no room; then, where over a quarter of the bytes
 * left are for nothing and there is room, the rest is written anew, and every save is built again out of that alone before the old goes. A project one of whose saves can't be read, or lists
 * an object its pools lack, keeps all it has. False: one did, or another Ducter was at it.
 */
export const clearPools = (saved: string, free: () => Promise<number | undefined>): Promise<boolean> => inPool(saved, () => clearNow(saved, free)).then((r) => !r.stuck.length, () => false);
/** The same for who is `inPool` already. `short`: projects with something to win that had no room for it. */
export async function clearNow(saved: string, free: () => Promise<number | undefined>): Promise<{ stuck: Stuck[]; short: string[] }> {
  const res: { stuck: Stuck[]; short: string[] } = { stuck: [], short: [] };
  if (!(await isThere(poolsDir(saved)))) return res;
  return inClearing(saved, async (tmp) => {
    for await (const l of looks(saved, tmp)) {
      if ("why" in l) {
        res.stuck.push(l);
        continue;
      }
      try {
        const r = await clearOne(saved, tmp, l, free);
        if (r === "short") res.short.push(l.project);
        else if (r) res.stuck.push({ project: l.project, why: r });
      } catch (e) {
        if (e instanceof NoLock) throw e; // another Ducter, or a way back: so would the next one
        res.stuck.push({ project: l.project, why: "its history can't be written anew" });
      }
    }
    return res;
  });
}
/** One project. What it came to when something stays that should go. */
async function clearOne(saved: string, tmp: string, l: Look, free: () => Promise<number | undefined>): Promise<string | undefined> {
  const { project: k, mine, its, need, packs } = l;
  if (!need.size) {
    // Its name goes first: half a pool would pass for a damaged one.
    await alone(saved, async () => {
      for (const p of mine) await rename(join(poolsDir(saved), p), join(tmp, p));
    });
    return;
  }
  const drop = async (p: string) => {
    for (const e of ["idx", "pack"]) await rm(`${p}.${e}`, { force: true });
  };
  await alone(saved, async () => {
    for (const p of packs) if (!p.need) await drop(p.at);
    // What was stopped before it had its index, and isn't being written: this is the only one at work here.
    for (const p of mine) for (const n of await names(join(objectsOf(saved, p), "pack"))) if (n.endsWith(".pack") && !(await isThere(join(objectsOf(saved, p), "pack", n.replace(/pack$/, "idx"))))) await rm(join(objectsOf(saved, p), "pack", n), { force: true });
  });
  const left = packs.filter((p) => p.need);
  const bytes = left.reduce((n, p) => n + p.bytes, 0);
  if (left.reduce((n, p) => n + p.dead, l.twice) <= bytes / 4 && left.length < 200) return;
  const room = await free();
  if (room !== undefined && room < 2 * bytes) return "short";
  const into = mine.sort((a, b) => Number(b.slice(k.length + 1, -4)) - Number(a.slice(k.length + 1, -4)))[0]!;
  const made = await packOf(tmp, l.sha256, [...need].map((x) => Buffer.from(x, "latin1").toString("hex")), await reading(saved, into), true).catch(() => undefined);
  if (!made) return "a pack of its history is damaged"; // what there is stays as it is
  // By itself first: each save is put together out of it alone, by the road of the way back. What only the old packs can give would show here.
  const only = join(tmp, `only-${k}`);
  await place(made, only);
  const from: From = async (p) => (keyIn(p.pool) === k ? env(only) : undefined);
  for (const at of new Set(its.map((s) => s.at))) if (!(await comesBack(at, join(tmp, "back"), from)) && (await isThere(at))) return `the save ${basename(at)} can't be put together again`;
  const name = join(objectsOf(saved, into), "pack", basename(made, ".pack"));
  await place(join(only, "pack", basename(made)), objectsOf(saved, into));
  for (const s of its) if (await ownPooled(s.at)) await saysWhere(s.at, into).catch(async (e) => ((await isThere(s.at)) ? Promise.reject(e) : undefined));
  // Where a task is given its copies now, both stay, and the next clearing finds the one for nothing.
  await alone(saved, async () => {
    for (const p of left) if (p.at !== name) await drop(p.at);
  });
}
/** Whether a save's histories can be built out of `from`; a shallow clone's own with its commits read through. */
async function comesBack(at: string, tmp: string, from: From): Promise<boolean> {
  try {
    if (await ownPooled(at)) {
      const own = await wholeOwn(at, from);
      return await (at.endsWith(".new") ? Promise.resolve(true) : commitsRead(own.git, basename(at))).finally(own.done); // one stopped before it had its name has no commits to read yet
    }
    const all = (await poolList(at))!;
    await mkdir(tmp);
    await outOfPool(at, Array.from({ length: Math.max(...all.map((p) => p.in)) + 1 }, (_, n) => join(tmp, `${n}`)), from);
    return true;
  } catch {
    return false;
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
