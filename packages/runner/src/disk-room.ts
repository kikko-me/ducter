// D1174: every computer that runs tasks keeps a tenth of its disk free, and Ducter answers for it. The disk's own
// reading (each computer's, every 15 s) decides when, not the hourly clock: a clear-out starts within a minute of
// it running low; when even that leaves nearly nothing, the person hears it once.
// D1303: it also starts ahead of the line, when the disk would cross it within an hour at the pace of the last quarter
// of one, and a disk that goes on filling is cleared again before the half hour is over.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { diskKeep, diskShort } from "@ducter/protocol/src/room.ts";

export interface DiskSeen {
  id: string;
  name: string;
  free?: number;
  total?: number;
}
export interface DiskRoomDeps {
  /** Every computer with tasks on it that answers now, with its latest reading. */
  seen: () => DiskSeen[];
  /** Clears what may go there; `need`: how much is wanted, so that the disk isn't low again within the hour. */
  clear: (id: string, need: number) => Promise<void>;
  /** What tasks' own files take there; undefined: it can't tell. */
  ours: (id: string) => Promise<number | undefined>;
  say: (d: { name: string; free: number; ours?: number }) => void;
  now?: () => number;
  /** Keeps who was told, so a restart says nothing twice. */
  path?: string;
}
const AGAIN_MS = 30 * 60_000;
/** A reading is taken after a clear-out before anything is said. */
const SETTLE_MS = 60_000;
/** D1303: 8 GB went in a quarter of an hour on one worker. Cleared again this soon when that much more went meanwhile. */
const SOON_MS = 5 * 60_000;
const AHEAD_MS = 60 * 60_000;
/** The pace is read over this long. */
const PACE_MS = 15 * 60_000;

/** One computer's readings of the last quarter of an hour: how much goes an hour at this pace (0: it isn't filling up). */
export class DiskPace {
  private seen: { at: number; free: number }[] = [];
  read(at: number, free: number): number {
    this.seen.push({ at, free });
    while (this.seen.length > 1 && at - this.seen[1]!.at >= PACE_MS) this.seen.shift();
    const first = this.seen[0]!;
    if (at - first.at < PACE_MS) return 0;
    // One download is no pace: both halves of the quarter must say so, and the slower one counts.
    const mid = this.seen.findLast((x) => at - x.at >= PACE_MS / 2)!;
    const pace = (a: typeof first, b: typeof first) => (b.at > a.at ? ((a.free - b.free) / (b.at - a.at)) * 3600_000 : 0);
    return Math.max(0, Math.min(pace(first, mid), pace(mid, { at, free })));
  }
  /** What a clear-out won says nothing about the pace. */
  reset() {
    this.seen = [];
  }
}
/** What is wanted on this disk now (0: nothing): half more than its room, after an hour at this pace. */
export function roomNeeded(free: number, total: number | undefined, pace: number): number {
  const keep = diskKeep(total ?? 0);
  // Far from the line nothing is cleared ahead of it: there is time to see whether it goes on.
  const then = free < keep * 2 ? free - pace * (AHEAD_MS / 3600_000) : free;
  return then < keep ? keep * 1.5 - then : 0;
}

export function createDiskRoom(d: DiskRoomDeps) {
  const now = d.now ?? Date.now;
  const cleared = new Map<string, number>();
  let told = new Set<string>();
  try {
    if (d.path && existsSync(d.path)) told = new Set((JSON.parse(readFileSync(d.path, "utf8")) as string[]).map(String));
  } catch {}
  const keep = () => {
    if (!d.path) return;
    try {
      writeFileSync(`${d.path}.tmp`, JSON.stringify([...told]), { mode: 0o600 });
      renameSync(`${d.path}.tmp`, d.path);
    } catch {}
  };
  const pace = new Map<string, DiskPace>();
  const after = new Map<string, number>(); // what was free once the last clear-out was over
  const going = new Set<string>();
  async function one(s: DiskSeen & { free: number }) {
    const r = { diskFree: s.free, diskTotal: s.total };
    const p = pace.get(s.id) ?? new DiskPace();
    pace.set(s.id, p);
    const need = roomNeeded(s.free, s.total, p.read(now(), s.free));
    // Well clear of the line again, so one task's build doesn't make it a second message.
    if (s.free > diskKeep(s.total ?? 0) * 1.2 && told.delete(s.id)) keep();
    const at = cleared.get(s.id);
    if (at !== undefined && !after.has(s.id) && now() - at >= SETTLE_MS) after.set(s.id, s.free);
    if (!need) return;
    const fell = (after.get(s.id) ?? 0) - s.free;
    if (at === undefined || now() - at >= AGAIN_MS || (now() - at >= SOON_MS && fell >= Math.max(2 * 1024 ** 3, diskKeep(s.total ?? 0) * 0.1))) {
      await d.clear(s.id, need).catch(() => {});
      cleared.set(s.id, now());
      after.delete(s.id);
      p.reset();
      return;
    }
    if (now() - at < SETTLE_MS || !diskShort(r) || told.has(s.id)) return;
    told.add(s.id);
    keep();
    const ours = await d.ours(s.id).catch(() => undefined);
    d.say({ name: s.name, free: s.free, ...(ours !== undefined ? { ours } : {}) });
  }
  return {
    /** Each computer by itself: one whose clear-out takes half an hour holds up no other. */
    async tick() {
      await Promise.all(
        d.seen().map(async (s) => {
          if (s.free === undefined || going.has(s.id)) return;
          going.add(s.id);
          try {
            await one({ ...s, free: s.free });
          } finally {
            going.delete(s.id);
          }
        }),
      );
    },
  };
}

/** D1303: folders a task's container made as another user, which Ducter can't remove: said once, with the one command that hands them back. */
export function notOursWords(lang: string | undefined, d: { name?: string; to: string; paths: string[]; bytes: number }): string {
  const command = `sudo chown -R ${[d.to, ...d.paths].map((p) => `'${p.replaceAll("'", "'\\''")}'`).join(" ")}`;
  const n = d.paths.length;
  if (/^zh/i.test(lang ?? ""))
    return `${d.name ?? "这台电脑"} 上有 ${n} 个文件夹我删不掉，占 ${size(d.bytes)}：是任务用容器建的，归另一个用户。在那台电脑上运行下面这行，之后我会自己清掉；不管它也行，我不会再提。\n\n\`\`\`sh\n${command}\n\`\`\``;
  return `${d.name ?? "This computer"} has ${n === 1 ? "a folder" : `${n} folders`} I can't remove, ${size(d.bytes)} in all: a task's container made ${n === 1 ? "it" : "them"} as another user. Run this line on that computer and I'll clear ${n === 1 ? "it" : "them"} by myself. You can also leave it; I won't bring it up again.\n\n\`\`\`sh\n${command}\n\`\`\``;
}
const size = (n: number) => `${(n / 1024 ** 3).toFixed(n < 10 * 1024 ** 3 ? 1 : 0)} GB`;
export function diskShortWords(lang: string | undefined, d: { name: string; free: number; ours?: number }): string {
  if (/^zh/i.test(lang ?? ""))
    return `${d.name} 的硬盘只剩 ${size(d.free)} 了，能清的我都清了。${d.ours !== undefined ? `任务留下的文件占 ${size(d.ours)}，都还用得上；其余是别的东西，我不动。` : ""}再少下去，那边就开不了新任务，得你来腾点地方。`;
  return `${d.name} has only ${size(d.free)} of disk left, and I've cleared everything I can. ${d.ours !== undefined ? `Files from tasks take ${size(d.ours)} and are still needed; the rest isn't mine to touch. ` : ""}If it drops further, no new task can start there, so it needs you to make some room.`;
}
