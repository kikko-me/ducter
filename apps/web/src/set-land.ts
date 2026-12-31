// D773: landing on a row in Settings, the one way any link opens a pane for one row — an
// Overview need, a way over from another pane (去设置, 在导入里看), a found setting (D663's jump). Kept
// apart from setfind.ts's index so a pane can link without importing the whole index. SetLanding
// (setfind-view.tsx) does the landing; the Mac's twin is landOn in views/setfind.go.
import type { SettingsPage } from "./app.ts";
import { A } from "./app.ts";

type Page = Exclude<SettingsPage, "">;

const ZW = /[​⁠­]/g;
/** Words as compared: NFKC, lower case, no zero-width joins, a printf verb as a gap. */
export const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(ZW, "").replace(/%(\[\d+\])?[sd]/g, " ").trim();

/** Where a jump is landing: the pane, the words its row draws, and its group's heading. */
export type Landing = { id: string; page: Page; own: string[]; near?: string; at: number; /** The part itself, by its mark, on a device's own card (opened by DevicesSection). */ sel?: string; dev?: string };

export const SFState: { land?: Landing } = {};

/**
 * Opens `page` landed on the row whose title is one of `titles` as the pane draws it: scrolled to the
 * centre, the find's tint, the focus on its control. `near` is the group heading landed on when the
 * row isn't drawn. No titles: the pane's top, as a plain open.
 */
export function landOn(page: Page, titles: string[], near?: string, id = "") {
  const own = titles.map(norm).filter(Boolean);
  SFState.land = own.length || near ? { id, page, own, ...(near ? { near: norm(near) } : {}), at: Date.now() } : undefined;
  A.openSettings(page);
}

/** D1230: that computer's card in Your devices, at the line that mends its browser. */
export function mendBrowser(computer: string) {
  SFState.land = { id: "mend", page: "devices", own: [], at: Date.now(), sel: ".dc-note.mend", dev: computer };
  A.openSettings("devices");
}

/** Where the wide Settings' list scrolls so its tab at `y`, `h` tall, is seen whole: clear of the fade at the foot, moved no
 *  further than that, and not at all when it already is. The Mac's twin is `railTo` in views/settings.go. */
export function railTo(top: number, view: number, y: number, h: number, fade = 32): number {
  if (y < top) return Math.max(0, y);
  const end = y + h + fade;
  return end > top + view ? Math.min(end - view, y) : top;
}
export function railShow(box: HTMLElement, y: number, h: number) {
  const to = railTo(box.scrollTop, box.clientHeight, y, h);
  if (to !== box.scrollTop) box.scrollTop = to;
}
