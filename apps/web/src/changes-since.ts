// D1285: 你看过之后 / Since you looked: which files are worth reading again, and when one has been seen. The home keeps
// what was seen (core seen.ts); here are the rules of the page. The Mac's twin is changessince.go.
import type { WbChange, WbLook } from "@ducter/protocol/src/workbench.ts";

/** Closed by rule: what it says is over it, or it is gone. Never read by hand, and nothing to catch up on. */
export const byRule = (f: WbChange) => f.status === "deleted" || f.alike !== undefined || !!f.made;

/** The change moved on since they looked: only then is there a choice to make. */
export const movedOn = (l: WbLook | undefined): l is WbLook => !!l && l.changed.length + l.fresh.length + l.gone.length > 0;

/** What to read since they looked: what changed, what is new, and what they never got to. */
export function toRead(files: readonly WbChange[], l: WbLook): { read: WbChange[]; same: WbChange[] } {
  const on = new Set([...l.changed, ...l.fresh]), un = new Set(l.unseen);
  // One that can't be told (no version) is shown, never said to be the same.
  const read = files.filter((f) => on.has(f.path) || (!byRule(f) && (un.has(f.path) || !f.version)));
  return { read, same: files.filter((f) => !read.includes(f)) };
}

/** The files whose end was never on their screen as they are now, on this visit (now) or before it; `shut`: closed by
 *  rule and never opened, so nothing is said of them. Undefined when it can't be told: some aren't listed, or their
 *  computer's Ducter is older and says no versions. */
export function notReached(files: readonly WbChange[], more: number, l: WbLook | undefined, now: ReadonlyMap<string, string>, shut: (f: WbChange) => boolean = byRule, /** Gone past with lines left out at the end. */ past?: ReadonlyMap<string, string>): WbChange[] | undefined {
  const hand = files.filter((f) => !shut(f));
  if (more || !hand.length || hand.some((f) => !f.version)) return undefined;
  const left = new Set(l ? [...l.changed, ...l.fresh, ...l.unseen] : []);
  return hand.filter((f) => now.get(f.path) !== f.version && past?.get(f.path) !== f.version && (!l || left.has(f.path)));
}

/** How long a file's end is on the screen before it was seen, and how long without a touch before nobody is there. */
export const STILL_MS = 800;
export const THERE_MS = 120_000;
/** Away this long, coming back is a new visit. */
export const AWAY_MS = 60_000;

/** The files whose end stands in view: open, between the page's bar and its foot. Folded: lines are left out at the end,
 *  so it was gone past and not seen. */
export function endsInView(page: HTMLElement): { path: string; folded: boolean }[] {
  const p = page.getBoundingClientRect();
  if (p.width === 0 || p.left < -4 || p.left > window.innerWidth - 40) return []; // another page of the phone's sheet
  const top = p.top + (page.querySelector<HTMLElement>(".wb-sum")?.offsetHeight ?? 0), foot = page.closest(".bench")?.querySelector<HTMLElement>(".line-foot")?.getBoundingClientRect();
  const bottom = Math.min(p.bottom, window.innerHeight, foot?.height ? foot.top : Infinity) + 1;
  return [...page.querySelectorAll<HTMLElement>(".fc[data-file]:not(.shut)")].filter((el) => {
    const end = el.querySelector<HTMLElement>(".fc-body.read-in")?.getBoundingClientRect();
    return !!end && end.height > 0 && end.bottom > top + 44 && end.bottom <= bottom;
  }).map((el) => ({ path: el.dataset.file!, folded: !el.querySelector(".fc-body.whole-in") || !!el.querySelector(".wb-more:not(.in)") }));
}
