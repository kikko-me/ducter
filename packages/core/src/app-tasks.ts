// D1105: the person's tasks as a mini app reads them (ducter.read of kind ducter, what tasks): the
// same truth every surface shows, folded into the four places a task can stand on a board. Never a
// state of its own: `stage` is only a grouping of the card's truth and its still-going mark.
import { harnessName, type AppTaskRow, type TaskCard } from "@ducter/protocol";

/** The most rows one read answers with (On hand's first, then the newest finished). */
export const APP_TASK_ROWS = 200;
const OVER = new Set(["done", "failed", "ended"]);

export function appTaskStage(c: TaskCard): AppTaskRow["stage"] {
  const s = c.truth?.state;
  if (s === "needs_you") return "needs";
  if (s === "working" || s === "waiting" || s === "stopped") return "working"; // D1286: a stop asks nothing
  if (c.going) return "going";
  if (s && OVER.has(s)) return "done";
  return c.attention === "needs_you" ? "needs" : ["done", "done_claimed", "failed", "dropped", "superseded"].includes(c.attention) ? "done" : "working";
}

export function appTaskRows(onHand: TaskCard[], all: TaskCard[], ending: (id: string) => boolean): AppTaskRow[] {
  const seen = new Set<string>();
  const newest = (xs: TaskCard[]) => [...xs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const out: AppTaskRow[] = [];
  const add = (c: TaskCard) => {
    if (seen.has(c.taskId) || out.length >= APP_TASK_ROWS) return;
    seen.add(c.taskId);
    const line = (c.truth?.waitsFor ?? c.gist?.text ?? c.lastReport?.summary ?? "").split("\n")[0]!.trim();
    const agent = c.harnessName ?? (c.harness ? harnessName(c.harness) : "");
    out.push({
      id: c.taskId,
      title: c.title,
      stage: appTaskStage(c),
      state: c.attention,
      ...(line ? { line: line.length > 160 ? `${line.slice(0, 159)}…` : line } : {}),
      ...((c.projectName ?? c.project) ? { project: c.projectName ?? c.project } : {}),
      ...(agent ? { agent } : {}),
      updatedAt: c.updatedAt,
      ...(c.mark?.starred ? { pinned: true as const } : {}),
      ...(ending(c.taskId) ? { ending: true as const } : {}),
    });
  };
  // Another app's session, copied in to look at, isn't Ducter's to show as work or to change.
  for (const c of newest(onHand.filter((x) => !x.imported))) add(c);
  for (const c of newest(all.filter((x) => !x.imported && x.residency !== "archived"))) add(c);
  return out;
}
