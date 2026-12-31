// What a day in 替你做过的 / Done for you counts, kind by kind, and what was only decided (D1222).
import type { DidItem, DidKind } from "@ducter/protocol";
import { DID_KINDS, DID_OUTWARD } from "@ducter/protocol";

/** Each kind that happened, with how often. Not counted: a send taken back in its window (it never went, D832), one written and not delivered yet or never confirmed (D1265), and what was settled without anything changing. */
export const didCounts = (items: readonly DidItem[]): [DidKind, number][] =>
  DID_KINDS.map((k): [DidKind, number] => [k, items.filter((i) => i.kind === k && !i.decided && !i.waiting && i.unsure !== "unconfirmed" && !(i.undone && i.text !== undefined)).length]).filter(([, n]) => n > 0);

/** Today's card may say nothing was sent, paid or called: nothing was, and no step was let go that nobody saw the end of. */
export const didNothingOut = (items: readonly DidItem[]): boolean => !items.some((i) => i.letGo || DID_OUTWARD.includes(i.kind));

/** The filters worth showing: with one kind only there is nothing to choose between; a chosen one stays, so it can be left. */
export const didFilters = (counts: Partial<Record<DidKind, number>>, chosen: "all" | DidKind): ("all" | DidKind)[] => {
  const kinds = DID_KINDS.filter((k) => counts[k] || chosen === k);
  return kinds.length > 1 || chosen !== "all" ? ["all", ...kinds] : [];
};

/** D1265: went out, or may have, and nobody confirmed it: said beside the counts, never in them. */
export const didUnsure = (items: readonly DidItem[]): number => items.filter((i) => i.unsure === "unconfirmed" && !i.waiting && !i.decided).length;

export const didDecided = (items: readonly DidItem[]): number => items.filter((i) => i.decided).length;
