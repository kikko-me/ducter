// D1303: how long work saved out of a task's copies is kept (`<data>/saved-work`, copy-tidy.ts puts it there). One rule for all
// of it (the author, 2027-01-01): once its task is over it goes for good after 90 days; while this computer is under its room,
// the oldest first and only until there is room again, but nothing before it was kept 30 full days.
//
// The age counts from when it was saved. One whose age can't be read, or that a clock in the future wrote, stays. Each is
// written down by one pass (from its 30th day on, so a disk that runs low doesn't wait for it) and goes with a later one.
import { readdir, rename, rm, statfs } from "node:fs/promises";
import { join, relative } from "node:path";
import { diskKeep } from "@ducter/protocol/src/room.ts";
import { asksNow, savedCopies, savedDir, type SavedCopy, savedHadWork, sh, takeSaved, within } from "./copy-tidy.ts";
import { book, planned, type Went, withBook } from "./tidy-book.ts";

const DAY = 24 * 3600_000;
export const SAVED_KEEP_MS = 90 * DAY;
/** Never sooner than this, however full the disk. */
export const SAVED_LEAST_MS = 30 * DAY;

export interface SavedLook {
  task: string;
  path: string;
  /** When it was saved. */
  at: string;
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
}
export interface SavedAsk {
  /** Every task that isn't over, or that something holds: its saved work stays. Unknown (an older home): all stays. */
  open?: string[];
  plan?: boolean;
  now?: number;
  /** Tests: this computer's disk. */
  disk?: () => Promise<{ free: number; total: number } | undefined>;
}

const sizeOf = async (path: string) => (Number((await sh(["du", "-sk", path], { ms: 60_000 })).out.split(/\s/)[0]) || 0) * 1024;
/** Which saves may go now, the oldest first: `due` whatever the disk says, `spare` only while room is short. */
export function savedOrder<T extends { at: number }>(all: T[], now: number): { due: T[]; spare: T[] } {
  const old = all.filter((s) => Number.isFinite(s.at) && now - s.at >= SAVED_LEAST_MS).sort((a, b) => a.at - b.at);
  return { due: old.filter((s) => now - s.at >= SAVED_KEEP_MS), spare: old.filter((s) => now - s.at < SAVED_KEEP_MS) };
}

export async function tidySaved(dataDir: string, o: SavedAsk = {}): Promise<SavedTidied> {
  const now = o.now ?? Date.now();
  const began = asksNow();
  const dir = savedDir(dataDir);
  const bare = join(dir, "copies.git");
  const names = await readdir(dir).catch(() => [] as string[]);
  if (!names.length) return {};
  // A save that didn't finish: its copy is still there. Or one that was on its way out.
  if (!o.plan) for (const n of names) if (n.endsWith(".new")) await rm(join(dir, n), { recursive: true, force: true }).catch(() => {});
  const disk = o.disk ?? (async () => ((s) => s && { free: s.bavail * s.bsize, total: s.blocks * s.bsize })(await statfs(dir).catch(() => undefined)));
  /** How much is missing to this computer's room; 0 when it can't be read. */
  const missing = async () => ((d) => (d ? Math.max(0, diskKeep(d.total) - d.free) : 0))(await disk());
  const res: SavedTidied = {};
  const look = (s: SavedCopy, bytes: number): SavedLook => ({ task: s.task, path: s.path, at: s.at, bytes });

  if (o.open) {
    const open = new Set(o.open);
    const all = (await savedCopies(dataDir)).filter((s) => !open.has(s.task)).map((s) => ({ s, at: Date.parse(s.at) }));
    // A repository inside a copy was saved beside it in the same pass: they go together.
    const inside = (x: (typeof all)[number]) => all.some((y) => y !== x && y.s.task === x.s.task && y.s.at === x.s.at && y.s.path !== x.s.path && within(x.s.path, y.s.path));
    const { due, spare } = savedOrder(all.filter((x) => !inside(x)).map((x) => ({ ...x, all: [x.s, ...all.filter((y) => y !== x && y.s.task === x.s.task && y.s.at === x.s.at && within(y.s.path, x.s.path) && inside(y)).map((y) => y.s)] })), now);
    const sizes = new Map<string, number>();
    for (const x of [...due, ...spare]) for (const s of x.all) sizes.set(s.id!, await sizeOf(join(dir, s.id!)));
    const bytesOf = (x: (typeof due)[number]) => x.all.reduce((n, s) => n + sizes.get(s.id!)!, 0);
    const worked = (x: (typeof due)[number]) => x.all.some(savedHadWork);
    const short = await missing();
    if (o.plan) {
      const would = [...due, ...(short ? spare : [])].filter(worked);
      return would.length ? { savedWould: would.map((x) => look(x.s, bytesOf(x))) } : {};
    }
    const said: SavedLook[] = [];
    const ready = new Set<unknown>();
    for (const x of [...due, ...spare])
      for (const s of x.all.slice(0, 1)) {
        const [may, first] = await book(dataDir, (b) => {
          const key = `saved:${s.id}`;
          const sig = `${s.path}|${s.at}`;
          const known = b.plans[key]?.sig === sig;
          return [planned(b, key, sig, now), !known];
        });
        if (may) ready.add(x);
        else if (first && worked(x)) said.push(look(s, bytesOf(x)));
      }
    if (said.length) res.savedWould = said;

    const gone = new Set<unknown>();
    let shed = false; // commits nothing names any more are still in the shared repository
    /** Takes one out: its names in the shared repository, then its folder, moved aside in one step. Never one a task just asked for. */
    const take = async (x: (typeof due)[number]): Promise<boolean> =>
      (await takeSaved(dataDir, x.s.task, began, async () => {
        for (const s of x.all.toReversed()) {
          const refs = await sh(["git", "--git-dir", bare, "for-each-ref", "--format=delete %(refname)", `refs/keep/${s.id}/`]);
          if (refs.out.trim()) {
            if (!(await sh(["git", "--git-dir", bare, "update-ref", "--stdin"], { input: refs.out })).ok) return false;
            shed = true;
          }
          const aside = join(dir, `${s.id}.new`);
          if (!(await rename(join(dir, s.id!), aside).then(() => true, () => false))) return false;
          await rm(aside, { recursive: true, force: true }).catch(() => {});
        }
        gone.add(x);
        // For the home's log and the task itself, whenever they next hear from here (left-tidy.ts).
        const went: Went = { id: `${x.s.id}-${Date.parse(x.s.at).toString(36)}`, task: x.s.task, path: relative(join(dataDir, "scratch", x.s.task), x.s.path), bytes: bytesOf(x), at: new Date(now).toISOString(), saved: x.s.at };
        if (worked(x)) await withBook(dataDir, (b) => void b.gone.push(went)).catch(() => {});
        return true;
      })) ?? false;
    const shedNow = async () => ((shed = false), sh(["git", "--git-dir", bare, "gc", "--quiet", "--prune=now"], { ms: 10 * 60_000 }));
    for (const x of due) if (ready.has(x)) await take(x);
    if (shed && !(await shedNow()).ok) return Object.assign(res, { savedBytes: await sizeOf(dir) });
    // What is missing now, and what was won since: a disk that says nothing of it (a snapshot holds it still) is no reason to go on.
    const want = await missing();
    for (let won = 0, i = 0; i < spare.length && won < want && (await missing()); i++) {
      const x = spare[i]!;
      if (!ready.has(x) || !worked(x)) continue; // nothing in it: no room to win
      if (!(await take(x))) continue;
      won += bytesOf(x);
      if (!shed || won >= want || !(await missing())) continue;
      const was = await sizeOf(bare);
      // It needs room itself; where it fails, taking more would win nothing that can be told.
      if (!(await shedNow()).ok) break;
      won += Math.max(0, was - (await sizeOf(bare)));
    }
    if (shed) await shedNow();
    const left = [...due, ...spare].filter((x) => !gone.has(x) && worked(x));
    if (left.length) res.savedGoes = { n: left.length, bytes: left.reduce((n, x) => n + bytesOf(x), 0), from: new Date(Math.max(now, Math.min(...left.map((x) => x.at)) + SAVED_KEEP_MS)).toISOString() };
  }
  res.savedBytes = await sizeOf(dir);
  return res;
}
