// D538: room for heavy work on a computer, pure (both clients and the home read it; no node here).

/** What heavy work needs free on a computer to start (tsc with a 4 GB heap, Playwright, Vite: hel's peak was 6.8 GB). */
export const HEAVY_FREE = 3 * 2 ** 30;
/** One heavy task at a time per this much memory, at least one: hel's 7.6 GB one, a 64 GB computer eight. */
export const HEAVY_PER = 8 * 2 ** 30;
export const heavySlots = (total: number) => Math.max(1, Math.floor(total / HEAVY_PER));

/** Whether a computer has room for heavy work now: its memory (unknown: no opinion, yes), and D1303 its disk, once that is nearly gone. */
export function roomFor(c: { mem?: { total: number; free: number }; heavyNow?: number; diskShort?: boolean }): boolean {
  if (c.diskShort) return false;
  if (!c.mem) return true;
  return c.mem.free >= HEAVY_FREE && (c.heavyNow ?? 0) < heavySlots(c.mem.total);
}

/**
 * D1216: how busy a computer is, for heavy work. Load jumps (one compile fills a minute), so it counts
 * only while both the last minute and the last five say so: a spike never reaches the five, and the
 * end of the work shows in the one. No state is kept, so nothing goes back and forth. With either
 * number missing (Windows, a worker from before) there is no opinion.
 */
export interface CpuLook {
  cores: number;
  load?: number;
  load5?: number;
}
const loadPer = (c?: CpuLook): number | undefined => (c?.cores && c.load !== undefined && c.load5 !== undefined ? Math.min(c.load, c.load5) / c.cores : undefined);
/** Every core taken (the card's "busy now"): new heavy work goes to another computer that has room, if one can do it. Never waited for. */
export const loadFull = (c?: CpuLook): boolean => (loadPer(c) ?? 0) >= 1;
/** Twice what its cores can run: what runs there waits more than it works. A task's own tests may well fill the cores; this is beyond that. */
export const loadOver = (c?: CpuLook): boolean => (loadPer(c) ?? 0) >= 2;

const GiB = 2 ** 30;
/**
 * D1174: the room every computer that runs tasks keeps on Ducter's disk: a tenth of it, 10 GB at least, 100 GB at most. D1303: on a
 * small volume 10 GB would be most of it, or more than there is, and nothing could ever run there: a quarter at most.
 */
export const diskKeep = (total: number) => Math.max(total > 0 ? Math.min(10 * GiB, total / 4) : 10 * GiB, Math.min(100 * GiB, total * 0.1));
/** Under that room (the disk unknown: no opinion, no). */
export const diskLow = (r?: { diskFree?: number; diskTotal?: number }): boolean => r?.diskFree !== undefined && r.diskFree < diskKeep(r.diskTotal ?? 0);
/** So little left that the person hears of it, once everything Ducter may clear is gone. */
export const diskShort = (r?: { diskFree?: number; diskTotal?: number }): boolean => r?.diskFree !== undefined && r.diskFree < Math.min(10 * GiB, diskKeep(r.diskTotal ?? 0) / 2);
