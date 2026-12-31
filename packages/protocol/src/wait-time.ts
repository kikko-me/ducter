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

const FINITE = /^(?:i|you|we|they|he|she|it|and|or|is|are|was|were|be|been|has|have|had|can|could|will|would|may|does|do|did|got|get|goes|came|come|went|says|said|ends|when|if|once|after|before)$/;
/** In English, what it waits for is a thing ("a new commit", "CI to go green"), said after "Waiting for", and not a
 *  clause ("CI is green"), said after "until". Only where the form shows it; else false. The Mac's awaitedThing. */
export function awaitedThing(reason: string): boolean {
  const ws = reason.trim().replace(/[.!]$/, "").split(/\s+/);
  const to = ws.indexOf("to");
  const head = to > 0 && /^[a-z]+$/.test(ws[to + 1] ?? "") ? ws.slice(0, to) : ws;
  // A verb may be hiding in any word that ends in s; a possessive and "ss" are none.
  if (head.some((w, i) => FINITE.test(w.toLowerCase()) || (i > 0 && /[^s'’]s$/.test(w)))) return false;
  return head !== ws || /^(?:an?|the|your|another)$/i.test(ws[0]!) && ws.length > 1 || (ws.length === 1 && /#\d+$/.test(ws[0]!));
}
