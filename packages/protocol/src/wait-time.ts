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

const CLAUSE = /^(?:i|you|we|they|he|she|it|when|if|once|after|before|today|tonight|tomorrow|next|noon|midnight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|is|are|was|were|has|have|had|can|could|will|would|may|does|do|did|got|gets|goes|came|comes|went|says|said|passes|merges|finishes|arrives|succeeds|completes|reaches|becomes|responds|confirms|agrees|decides|approves|lands|ends|begins)$/;
const OWNER = /^(?:their|its|our|my|your|his|her)$|['’]s$/i;
const STATE = /(?:ed|done|ready|green|live|open|up|out|in)$/;
/** How an English line names what is awaited, by its form alone: a thing ("Waiting for a new commit"), a clause or a
 *  time ("Waiting until CI is green"), or, when the form doesn't show which, a name that reads right for both
 *  ("Waiting: legal review"). The Mac's waitForm. */
export function waitForm(reason: string): "thing" | "line" | "named" {
  const ws = reason.trim().replace(/[.!]$/, "").split(/\s+/);
  const to = ws.indexOf("to");
  const head = to > 0 && /^[a-z]+$/.test(ws[to + 1] ?? "") ? ws.slice(0, to) : ws;
  if (head.some((w) => CLAUSE.test(w.toLowerCase()))) return "line";
  // A verb may hide in any word that ends in s (a possessive and "ss" don't), and after "and".
  // Whose it is, then its last word: a thing ("their answers"). "The PR's merged" is a clause in short.
  const owned = (i: number) => i === head.length - 1 && OWNER.test(head[i - 1]!);
  if (head.some((w, i) => i > 0 && ((/[^s'’]s$/.test(w) && !owned(i)) || /^(?:and|or)$/.test(w) || (/['’]s$/.test(head[i - 1]!) && STATE.test(w))))) return "named";
  const thing = head !== ws || (ws.length > 1 && /^(?:an?|the|your|their|its|our|my|his|her|another)$/i.test(ws[0]!)) || (ws.length === 1 && /#\d+$/.test(ws[0]!));
  return thing ? "thing" : "named";
}
