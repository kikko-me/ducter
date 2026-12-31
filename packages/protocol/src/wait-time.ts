// D1280: the one time a wait may promise: a limit's own reset, or a time somebody set. A look Ducter will take
// is no time at which anything comes, so it is never said as one; how long it has waited is said instead.
// The Mac's views/waittime.go says the same.
import type { WaiterView } from "./index.ts";

type Wait = Pick<WaiterView, "at" | "limit" | "check" | "event" | "watch" | "wakes" | "round" | "armedAt" | "waitedFrom">;

/** key: what its task waits for (truth.wait.key). A task that wakes itself to look at a pull request again set no
 *  time for anything to come. */
export function comesAt(w: Wait | undefined, key = ""): string | undefined {
  if (!w?.at || !Number.isFinite(Date.parse(w.at))) return undefined;
  if (w.limit) return w.limit.resetKnown ? w.at : undefined;
  if (w.check || w.event || w.watch) return undefined;
  return w.wakes === "task" && !w.round && key.startsWith("pr:") ? undefined : w.at;
}

/** Since when it waits, by the records; undefined: they don't say. */
export const waitsSince = (w: Wait | undefined): string | undefined => w?.waitedFrom ?? w?.armedAt;
