// D1303: how long work saved out of a task's copies is kept (`<data>/saved-work`, copy-tidy.ts puts it there). One rule for all
// of it (the author, 2027-01-01): once its task is over it goes for good after 90 days; while this computer is under its room,
// the oldest first and only until there is room again, but nothing before it was kept 30 full days.
//
// The age counts from when it was saved, or from when a clock that is believed first saw it here, whichever is later. One whose age can't be read, or that a wrong clock wrote (in the future, or before
// there was a Ducter), stays; and nothing goes for some hours after this computer's clock jumped (tidy-book.ts). Each is
// written down by one pass (from its 30th day on, so a disk that runs low doesn't wait for it) and goes with a later one.
import { readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { join, relative } from "node:path";
import { diskKeep } from "@ducter/protocol/src/room.ts";
import { asksNow, SAVED_KEEP_MS, savedCopies, savedDir, type SavedCopy, savedHadWork, takeSaved } from "./copy-tidy.ts";
import { alone, clearNow, inPool, isAsks, poolBytes, projectsOf, type Stuck, stuckNow } from "./object-pool.ts";
import { each, isThere, sh } from "./run-git.ts";
import { forget, sharedStores } from "./save-store.ts";
import { NoLock } from "./saved-lock.ts";
import { BELIEVED_MS, book, mayGo, readClock, type Went, withBook } from "./tidy-book.ts";

const DAY = 24 * 3600_000;
/** Never sooner than this, however full the disk. */
export const SAVED_LEAST_MS = 30 * DAY;

export interface SavedLook {
  task: string;
  path: string;
  /** When it was saved. */
  at: string;
  /** When it goes with room to spare. */
  goes: string;
  /** Without its commits, which all copies here share. */
  bytes: number;
}
export interface SavedTidied {
  /** What all of it takes. */
  savedBytes?: number;
  /** Written down by this pass: each goes on its 90th day, sooner when room is short. On a plan: what would go now. */
  savedWould?: SavedLook[];
  /** All that is written down, and when the first of it goes. */
  savedGoes?: { n: number; bytes: number; from: string };
  /** A project's saved history that can't be cleared, and why; said once a day. `bytes`: what all of them take. */
  savedStuck?: { why: string; bytes: number }[];
}
export interface SavedAsk {
  /** Every task that isn't over, or that something holds: its saved work stays. Unknown (an older home): all stays. */
  open?: string[];
  /** Every task this home has: saved work of another stays too. Unknown (an older home): all stays. */
  known?: string[];
  plan?: boolean;
  now?: number;
  /** Tests: this computer's disk. */
  disk?: () => Promise<{ free: number; total: number } | undefined>;
}

/** No save is older than Ducter. */
const FIRST = Date.UTC(2026, 0, 1);
const sizeOf = async (path: string) => (Number((await sh(["du", "-sk", path], { ms: 60_000 })).out.split(/\s/)[0]) || 0) * 1024;
/** Which saves may go now, the oldest first: `due` whatever the disk says, `spare` only while room is short. */
export function savedOrder<T extends { at: number }>(all: T[], now: number): { due: T[]; spare: T[] } {
  const old = all.filter((s) => s.at >= FIRST && now - s.at >= SAVED_LEAST_MS).sort((a, b) => a.at - b.at);
  return { due: old.filter((s) => now - s.at >= SAVED_KEEP_MS), spare: old.filter((s) => now - s.at < SAVED_KEEP_MS) };
}

export async function tidySaved(dataDir: string, o: SavedAsk = {}): Promise<SavedTidied> {
  const now = o.now ?? Date.now();
  const began = asksNow();
  const dir = savedDir(dataDir);
  const names = await readdir(dir).catch(() => [] as string[]);
  if (!names.length) return {};
  // A save that didn't finish: its copy is still there. Or one that was on its way out. Not one another Ducter here is making: that has the lock.
  const lost = (n: string) => n.endsWith(".new");
  if (!o.plan && names.some(lost)) await inPool(dir, async () => {
    for (const n of await readdir(dir)) if (lost(n)) await rm(join(dir, n), { recursive: true, force: true }).catch(() => {});
  }).catch(() => {});
  // What a question to a save was answered from, when it was stopped. One that is being asked is hours old at most.
  if (!o.plan) for (const n of names.filter(isAsks)) if (Date.now() - ((await stat(join(dir, n)).catch(() => undefined))?.mtimeMs ?? Date.now()) > DAY) await rm(join(dir, n), { recursive: true, force: true }).catch(() => {});
  const disk = o.disk ?? (async () => ((s) => s && { free: s.bavail * s.bsize, total: s.blocks * s.bsize })(await statfs(dir).catch(() => undefined)));
  /** How much is missing to this computer's room; 0 when it can't be read. */
  const missing = async () => ((d) => (d ? Math.max(0, diskKeep(d.total) - d.free) : 0))(await disk());
  const res: SavedTidied = {};
  const look = ({ s, at }: { s: SavedCopy; at: number }, bytes: number): SavedLook => ({ task: s.task, path: s.path, at: s.at, goes: new Date(at + SAVED_KEEP_MS).toISOString(), bytes });

  if (!o.plan) await book(dataDir, (b) => readClock(b, now));
  if (o.open && o.known) {
    const open = new Set(o.open);
    const known = new Set(o.known);
    const every = (await savedCopies(dataDir)).map((s) => ({ s, at: Date.parse(s.at) }));
    // Its days count from the later of its own date and the first time a clock that is believed saw it: one saved while the clock was behind isn't old.
    const saw = await book(dataDir, (b) => {
      const was = (b.saw ??= {});
      const believed = !!b.clock && now - b.clock.since >= BELIEVED_MS;
      b.saw = Object.fromEntries(every.flatMap((x) => (was[x.s.id] !== undefined && was[x.s.id]! <= now ? [[x.s.id, was[x.s.id]!]] : believed ? [[x.s.id, now]] : [])));
      return b.saw;
    });
    const all = every.filter(({ s }) => !open.has(s.task) && known.has(s.task));
    for (const x of all) x.at = !(x.at >= FIRST && x.at <= now) ? x.at : Math.max(x.at, saw[x.s.id] ?? now);
    const { due, spare } = savedOrder(all, now);
    const sizes = new Map<string, number>();
    for (const x of [...due, ...spare]) sizes.set(x.s.id, await sizeOf(join(dir, x.s.id)));
    const bytesOf = (x: (typeof due)[number]) => sizes.get(x.s.id)!;
    const worked = (x: (typeof due)[number]) => savedHadWork(x.s);
    const short = await missing();
    if (o.plan) {
      const would = [...due, ...(short ? spare : [])].filter(worked);
      return would.length ? { savedWould: would.map((x) => look(x, bytesOf(x))) } : {};
    }
    const said: SavedLook[] = [];
    const ready = new Set<unknown>();
    for (const x of [...due, ...spare]) {
      const [may, first] = await book(dataDir, (b) => {
        const key = `saved:${x.s.id}`;
        const sig = `${x.s.path}|${x.s.at}`;
        const known = b.plans[key]?.sig === sig;
        return [mayGo(b, key, sig, now), !known];
      });
      if (may) ready.add(x);
      else if (first && worked(x)) said.push(look(x, bytesOf(x)));
    }
    if (said.length) res.savedWould = said;

    const gone = new Set<unknown>();
    let shed = (await book(dataDir, (b) => b.shed)) ?? false; // what nothing names any more still lies in the shared repositories and the pools; also when the last pass couldn't get to it
    /** Another Ducter here is at it, or a task is being given its copies: the rest waits for the next pass. */
    let held = false;
    const ours = <T>(f: () => Promise<T>, or: T): Promise<T> => inPool(dir, f).catch((e) => (e instanceof NoLock ? ((held = true), or) : Promise.reject(e)));
    /** Takes one out: its folder, moved aside in one step, then its names in the shared repository. Never one a task just asked for. */
    const take = (x: (typeof due)[number]): Promise<boolean> =>
      ours(async () => (await takeSaved(dataDir, x.s.task, began, async () => {
        for (const at of await sharedStores(dataDir)) if (!(await sh(["git", "--git-dir", at, "rev-parse", "--git-dir"])).ok) return false;
        // Its folder first, in one step: stopped after it, its names here are for nothing, never the other way round.
        const aside = join(dir, `${x.s.id}.new`);
        const out = await alone(dir, async () => {
          if (!(await rename(join(dir, x.s.id), aside).then(() => true, () => false))) return false;
          if (await forget(dataDir, x.s.id)) shed = true;
          return true;
        });
        if (!out) return false;
        if (await isThere(join(aside, "pool.json"))) shed = true;
        if (shed) await book(dataDir, (b) => void (b.shed = true));
        await rm(aside, { recursive: true, force: true }).catch(() => {});
        gone.add(x);
        // For the home's log and the task itself, whenever they next hear from here (left-tidy.ts).
        const all = [x.s.path, ...(x.s.with ?? []).map((w) => w.path)];
        const went = all.map((path, i): Went => ({ id: `${x.s.id}-${Date.parse(x.s.at).toString(36)}${i ? `-${i}` : ""}`, task: x.s.task, path: relative(join(dataDir, "scratch", x.s.task), path), bytes: i ? 0 : bytesOf(x), at: new Date(now).toISOString(), saved: x.s.at }));
        if (worked(x)) await withBook(dataDir, (b) => void b.gone.push(...went)).catch(() => {});
        return true;
      })) ?? false, false);
    /** What all repositories take that saves share: an earlier Ducter's `copies.git` counts like the one that took over from it. */
    const sharedBytes = async () => {
      let n = await poolBytes(dir);
      for (const at of await sharedStores(dataDir)) n += await sizeOf(at);
      return n;
    };
    /** Projects that can't be cleared: nothing is won there by taking a save before its 90 days. One it was found of only by trying stays noted until it is tried again. */
    const stuck = new Set<string>();
    const note = async (now_: Stuck[], untried: string[] | "all") => {
      const said = await book(dataDir, (b) => {
        const was = b.stuck ?? {};
        const keep = Object.entries(was).filter(([k]) => untried === "all" || untried.includes(k));
        b.stuck = { ...Object.fromEntries(keep), ...Object.fromEntries(now_.map((s) => [s.project, { tried: was[s.project]?.tried ?? now, said: was[s.project]?.said ?? 0, why: s.why }])) };
        const news = Object.values(b.stuck).filter((s) => now - s.said >= DAY);
        for (const s of news) s.said = now;
        const all = { ...b.stuck };
        if (!Object.keys(b.stuck).length) delete b.stuck;
        return { keys: Object.keys(all), news: news.map((s) => s.why) };
      });
      stuck.clear();
      for (const k of said.keys) stuck.add(k);
      if (said.news.length) res.savedStuck = [...(res.savedStuck ?? []), ...(await each(said.news, 1, async (why) => ({ why, bytes: await poolBytes(dir) })))];
    };
    /** Git drops what nothing names, which is also what a save under way found there and hasn't named yet: never beside one. */
    const shedNow = () => ours(async () => {
      shed = false;
      let ok = true;
      for (const at of await sharedStores(dataDir)) ok = (await sh(["git", "--git-dir", at, "gc", "--quiet", "--prune=now"], { ms: 10 * 60_000 })).ok && ok;
      const r = await clearNow(dir, async () => (await disk())?.free).catch((e) => (e instanceof NoLock ? Promise.reject(e) : undefined));
      if (!r) return { ok: false }; // the folder itself can't be read or written
      await note(r.stuck, r.short);
      await book(dataDir, (b) => void delete b.shed);
      return { ok };
    }, { ok: false });
    for (const x of due) if (ready.has(x) && !held) await take(x);
    if (shed && !(await shedNow()).ok) return Object.assign(res, { savedBytes: await sizeOf(dir) });
    // What is missing now, and what was won since: a disk that says nothing of it (a snapshot holds it still) is no reason to go on.
    const want = await missing();
    if (want && !held && spare.some((x) => ready.has(x))) {
      // Found by trying a day ago or more: it is tried again. Otherwise a look is enough.
      const tried = Object.values((await book(dataDir, (b) => b.stuck)) ?? {});
      if (tried.some((s) => now - s.tried >= DAY)) await book(dataDir, (b) => void Object.values(b.stuck ?? {}).forEach((s) => (s.tried = now))), await shedNow();
      else await ours(async () => note(await stuckNow(dir), "all"), undefined).catch(() => void (held = true));
    }
    for (let won = 0, i = 0; i < spare.length && !held && won < want && (await missing()); i++) {
      const x = spare[i]!;
      if (!ready.has(x) || !worked(x)) continue; // nothing in it: no room to win
      if (stuck.size && ((await projectsOf(join(dir, x.s.id))).some((k) => k === "*" || stuck.has(k)))) continue; // a save that can't say whose it is holds up all
      if (!(await take(x))) continue;
      won += bytesOf(x);
      if (!shed || won >= want || !(await missing())) continue;
      const was = await sharedBytes();
      // It needs room itself; where it fails, taking more would win nothing that can be told.
      if (!(await shedNow()).ok) break;
      won += Math.max(0, was - (await sharedBytes()));
    }
    if (shed) await shedNow();
    const left = [...due, ...spare].filter((x) => !gone.has(x) && worked(x));
    if (left.length) res.savedGoes = { n: left.length, bytes: left.reduce((n, x) => n + bytesOf(x), 0), from: new Date(Math.max(now, Math.min(...left.map((x) => x.at)) + SAVED_KEEP_MS)).toISOString() };
  }
  res.savedBytes = await sizeOf(dir);
  return res;
}
