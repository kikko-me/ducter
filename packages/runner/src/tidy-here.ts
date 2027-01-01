// The regular pass over what tasks leave on this computer, as the home and every worker run it for themselves.
import { lstat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { ducterFolder, worktreesRoots } from "@ducter/protocol/src/ducter-folder.ts";
import { diskKeep } from "@ducter/protocol/src/room.ts";
import { type CopiesTidied, tidyCopies } from "./copy-tidy.ts";
import { tidySaved } from "./saved-tidy.ts";
import { bazelRoots, ownScratch, tidyTrees } from "./tree-tidy.ts";

/** Room on the disk that holds a folder: how much more is wanted before it stops being tight (0: none). */
export async function roomWanted(dir: string): Promise<number> {
  const s = await statfs(dir).catch(() => undefined);
  if (!s) return 0;
  const total = s.blocks * s.bsize;
  const low = diskKeep(total);
  const free = s.bavail * s.bsize;
  return free < low ? low * 1.5 - free : 0;
}

const running = new Set<string>();
/**
 * Build trees first (D1248): on a full disk what a build makes again goes before any copy. A copy that then goes takes
 * its own tree with it. The copies know how much room is wanted, and that Ducter's own worktrees may lean on one.
 */
export async function tidyHere(dataDir: string, o: { busy: string[]; plan: boolean; need?: number; open?: string[]; known?: string[] }, roots = bazelRoots()): Promise<CopiesTidied> {
  if (running.has(dataDir)) return { looked: 0, gone: [], kept: {}, bytes: 0 };
  running.add(dataDir);
  try {
    // Saved work is looked at last: what a build or a clone makes again has gone by then.
    const saved = () => tidySaved(dataDir, { plan: o.plan, ...(o.open ? { open: o.open } : {}), ...(o.known ? { known: o.known } : {}) }).catch(() => ({}));
    // A scratch folder that is a link to somewhere else holds copies nobody said are a task's: a person's clean clones would go.
    if (!(await ownScratch(dataDir)) && (await lstat(join(dataDir, "scratch")).catch(() => undefined))) return { looked: 0, gone: [], kept: {}, bytes: 0, link: true, ...(await saved()) };
    // D1303: asked ahead of the line, the room it says is wanted counts as if the disk were low already.
    const want = Math.max(await roomWanted(dataDir), o.need ?? 0);
    const t = { ...o, roots, tight: want > 0 };
    let trees = await tidyTrees(dataDir, t);
    const need = o.plan ? Math.max(0, want - trees.bytes) : Math.max(await roomWanted(dataDir), (o.need ?? 0) - trees.bytes);
    const r = await tidyCopies(dataDir, { ...o, need, others: [join(dataDir, "worktrees"), ...worktreesRoots(ducterFolder({ dataDir }).path)] });
    if (r.gone.length) {
      const more = await tidyTrees(dataDir, { ...t, going: r.gone.map((c) => c.path) });
      // A plan's second look counts all of them; a real one only what was left.
      trees = o.plan ? more : { ...more, looked: trees.looked, gone: [...trees.gone, ...more.gone], bytes: trees.bytes + more.bytes };
    }
    return { ...r, ...(trees.looked ? { trees } : {}), ...(await saved()) };
  } finally {
    running.delete(dataDir);
  }
}
