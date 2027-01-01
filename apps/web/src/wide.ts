// Wide layouts (D176, D184). The client is one page at every size: a phone, an iPad in any
// multitasking size, a foldable opening and closing, a browser window being dragged. The layout
// follows the width the page has now (never the device or the orientation), and changes in
// place: what is typed, the route and the open sheet stay.
//
// Wide, the two panes are the default: the conversation, and On hand (or the task opened from it)
// beside it. On hand, and an opened task, can each take the whole screen as the Mac app shows
// them, and come back beside the conversation in one move (D184).
import { useEffect, useState } from "preact/hooks";
import { A, type Route } from "./app.ts";
import { canFill, currentSplit, markSplit, onFoldChange, WIDE, wideNow, type Split } from "./fold.ts";
import { tellBack } from "./native.ts";
import { overLand } from "./nav.ts";

/** Two panes from WIDE (fold.ts): an iPad held across (1133–1366), a 13" iPad upright (1024–1032),
 *  a wide window. Under it, one column: a phone, Split View's thirds and halves, an 11" iPad
 *  upright, a foldable's inner display without a fold in view. A fold in view splits the panes at
 *  the fold instead, at any width (D182, fold.ts). Keep in step with `.panes` in static/app.css. */
export { WIDE };

const query = () => (typeof matchMedia === "function" ? matchMedia(WIDE) : undefined);

/** Two panes: wide enough, or a foldable's fold in view (D182, fold.ts). */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => !!query()?.matches);
  const split = useSplit();
  useEffect(() => {
    const q = query();
    if (!q) return;
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide || !!split;
}

/** A phone's width (under 700, where sheets rise from the bottom and the header holds only the
 *  screen's own actions; D484). Follows the width as it changes. */
export const PHONE = "(max-width: 699px)";
/** D548: a narrow phone (the bar keeps one line: the others, the name over one count, one button
 *  for the places). */
export const NARROW = "(max-width: 560px)";
export const phoneNow = () => typeof matchMedia === "function" && matchMedia(PHONE).matches;
export function usePhone(): boolean {
  const [phone, setPhone] = useState(phoneNow);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const q = matchMedia(PHONE);
    const on = () => setPhone(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return phone;
}

/** How the panes split at a fold right now, kept on the page for CSS (data-split, --fold-*). */
export function useSplit(): Split | undefined {
  const [split, setSplit] = useState(currentSplit);
  useEffect(() => {
    const on = () => {
      const s = currentSplit();
      markSplit(s);
      setSplit((p) => (p?.kind === s?.kind && p?.a === s?.a && p?.gap === s?.gap && p?.flat === s?.flat ? p : s));
    };
    on();
    return onFoldChange(on);
  }, []);
  return split;
}

/** D184: the level shown takes the whole screen (On hand, or an opened task, as the Mac shows
 *  them) instead of standing beside the conversation. Only wide, and only where canFill allows;
 *  elsewhere a whole-screen route is drawn as it would be without it. */
export function useFill(): boolean {
  const wide = useWide();
  const split = useSplit();
  const r = A.route;
  return r.name !== "conv" && !!r.full && canFill(overLand(r) ? "onhand" : r.name, wide, split);
}

/** Whether a level could take the whole screen here (the side pane's expand button). */
export function useCanFill(level: "onhand" | "task"): boolean {
  return canFill(level, useWide(), useSplit());
}

/** Where Esc goes from a route: up one level (an opened task → On hand → the conversation), as on
 *  the Mac. A whole-screen task goes up to the whole-screen On hand; from there, the two panes. */
export function upFrom(r: Route): Route | undefined {
  if (r.name === "task") {
    // D1122: on one pane a task opened from the conversation goes back to it, one from Tasks to Tasks.
    if (!r.full && !wideNow() && A.taskFrom === "conv") return { name: "conv" };
    return r.full ? { name: "onhand", full: true } : { name: "onhand" };
  }
  if (r.name === "onhand") return { name: "conv" };
  return;
}

/** Esc goes up one level, and does nothing else (D1276: ⌘. pauses, keymap.tsx). Sheets and the live view take their own Esc; a field being typed in
 *  keeps it. */
export function escUp(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  if (layerUp()) {
    // The keyboard fell out of the sheet (its button is gone): the key is still the sheet's.
    const top = lastMatch(MODAL_SEL);
    if (e.isTrusted && top && !top.contains(document.activeElement)) top.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return;
  }
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return;
  if (closeInTask()) return void e.preventDefault();
  // D535: a drill-in inside On hand (a Keep's page) goes up to the overview first.
  if (A.route.name === "onhand" && (A.upInPlace?.() || A.wholeTasks?.())) return void e.preventDefault();
  if (A.partnersUp()) return void (e.preventDefault(), A.hidePartners()); // D1183
  // D722: the subject lens leaves first; Esc never takes the conversation away under it.
  if (A.route.name === "conv" && A.lens) return void (e.preventDefault(), A.lensSet(undefined));
  if (A.route.name === "task" && A.route.land) return A.landBack();
  const up = upFrom(A.route);
  if (up) A.go(up);
}

/** Floating menus/popovers that sit above the active screen or sheet. */
const LAYER_POP_SEL = "[role=menu], .dselect-list, .mention-pop, .ctune-pop, .ctx-pop, .app-home";
/** Imperative/standalone modal overlays mounted outside A.sheet. */
const LAYER_MODAL_SEL = ".md-mermaid-lb, .phone-install, .handset-guide, .phone-live[aria-modal=true]";
/** Any sheet that covers the page and is no A.sheet (the steps to start from). The workbench over a narrow task is
 *  part of the task: its keys go on, and Back closes it by its own way. */
const MODAL_SEL = "[role=dialog][aria-modal=true]:not(.bench)";

function lastMatch(sel: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  if (typeof document.querySelectorAll === "function") {
    const all = document.querySelectorAll<HTMLElement>(sel);
    return all.length ? all[all.length - 1]! : null;
  }
  return (document.querySelector?.(sel) as HTMLElement | null) ?? null;
}

/** Topmost open DOM overlay element (menu/popover > mermaid lightbox > standalone sheet > modal dialog). */
function topLayerEl(): HTMLElement | null {
  return lastMatch(LAYER_POP_SEL) ?? lastMatch(".md-mermaid-lb") ?? lastMatch(LAYER_MODAL_SEL) ?? lastMatch("[role=dialog][aria-modal=true]");
}

/** D513: on a phone (or a foldable split with no side rail), the list of partners is the level above
 *  the conversation once there is more than one partner. */
export function canGoUpToPartners(): boolean {
  return A.route.name === "conv" && A.manyPartners() && !A.partnersOpen && (phoneNow() || !!currentSplit());
}

/** D573: something over the place that takes its own Esc: a sheet, the live view, the picture
 *  viewer, the file viewer, a mermaid lightbox, a composer popover, or an open menu. One Esc
 *  closes it alone; the place under it never moves on the same key. */
export function layerUp(): boolean {
  const liveOverlay = !!A.live && !(A.live.watch && A.live.taskId && A.live.taskId === A.liveInBenchId);
  if (A.sheet || liveOverlay || A.viewer || A.fileView || A.fileLink || A.agentView) return true;
  return !!lastMatch(`${LAYER_POP_SEL}, ${LAYER_MODAL_SEL}, ${MODAL_SEL}`);
}

/** Something covers the page: a key for what is under it does nothing (a menu is no such thing). */
export const coveredUp = (): boolean => !!(A.sheet || A.viewer || A.fileView || lastMatch(`${LAYER_MODAL_SEL}, ${MODAL_SEL}`));

/** D1276: what is open in the task itself closes before Esc leaves it: when the question asks again, an answer being
 *  written (its words are kept), its name, whether to end it. Their own fields take Esc while the keyboard is in them. */
function closeInTask(): boolean {
  if (A.route.name !== "task") return false;
  const id = A.route.id;
  const d = A.S.pendingDecision(id);
  if (d && A.laterOpen.delete(d.decisionId)) return A.changed(), true;
  if (d && A.replyOpen.delete(d.decisionId)) return A.changed(), true;
  if (A.naming?.id === id) return (A.naming = undefined), A.changed(), true;
  if (A.ending === id) return (A.ending = undefined), A.changed(), true;
  return false;
}

/** Whether Back currently has an overlay, sub-state, or parent level to step back to (false at root). */
export function canBack(): boolean {
  if (layerUp() || (A.partnersUp() && !A.partnersByBack)) return true;
  if (A.route.name === "conv" && (A.quoteNote || A.lens)) return true;
  if (A.route.name === "task" && !!A.closeBenchSheet) return true;
  if (upFrom(A.route)) return true;
  return canGoUpToPartners();
}

let lastBackSent: boolean | undefined;

/** Pushes canBack() to the Android shell only when it changes (supports Predictive Back at root). */
export function syncBack() {
  const next = canBack();
  if (next === lastBackSent) return;
  lastBackSent = next;
  tellBack(next);
}

let afterRender: ReturnType<typeof setTimeout> | undefined;

/** syncBack now and once more after the page has drawn the change: a layer found in the DOM (a menu,
 *  a popover, a lightbox) is only there after the render, and a stale `false` would let Android's
 *  Back leave the app over it. The second pass is coalesced, so a burst of changes costs one. */
export function syncBackSoon() {
  syncBack();
  if (afterRender !== undefined) return;
  afterRender = setTimeout(() => ((afterRender = undefined), syncBack()), 0);
}

/** Resets deduplicated Android back-state tracking (for tests and fresh page sessions). */
export function resetBackSync() {
  lastBackSent = undefined;
  if (afterRender !== undefined) clearTimeout(afterRender), (afterRender = undefined);
}

/** D573: Back, the one step a phone's Back gesture (and a browser's Back inside the page) takes:
 *  the layer on top closes (by its own Esc), else in-place conversation/task/onhand sub-states
 *  close, else the place goes up one level (including Conversation → Partners on multi-partner
 *  phones per D513). False at the top, where Back leaves Ducter as every app does. */
export function backOne(): boolean {
  if (layerUp()) {
    const at = (typeof document !== "undefined" && (document.activeElement as HTMLElement | null)) || undefined;
    const top = topLayerEl();
    const target = top && typeof top.dispatchEvent === "function" && !(typeof top.contains === "function" && at && top.contains(at)) ? top : (at ?? globalThis);
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    queueMicrotask(syncBack);
    return true;
  }
  // D1183: the list the person opened closes; the one Back itself went up to is the top, so Back
  // never goes round between the two.
  if (A.partnersUp()) return A.partnersByBack ? false : (A.hidePartners(), syncBack(), true);
  if (A.route.name === "conv" && A.quoteNote) return A.openQuoteNote(undefined), syncBack(), true;
  if (A.route.name === "conv" && A.lens) return A.lensSet(undefined), syncBack(), true;
  if (A.route.name === "task" && A.closeBenchSheet?.()) return syncBack(), true;
  if (A.route.name === "onhand" && (A.upInPlace?.() || A.wholeTasks?.())) return syncBack(), true;
  if (A.route.name === "task" && A.route.land) return A.landBack(), syncBack(), true;
  const up = upFrom(A.route);
  if (up) {
    A.go(up);
    syncBack();
    return true;
  }
  if (canGoUpToPartners()) {
    A.showPartners(true);
    syncBack();
    return true;
  }
  return false;
}

/** D573: the tab says what waits for the person, as a mail tab says unread: 「(3) Ducter」. */
export function tabTitle(needs: number, name = "Ducter"): string {
  return needs > 0 ? `(${needs}) ${name}` : name;
}

/** D754 (Batch A): from 1000 the web Settings is a place with the Mac's rail (settings-page,
 *  app.css), not a phone sheet over a dimmed app; below it keeps the sheet. */
export const SETTINGS_PAGE = "(min-width: 1000px)";
/** All three (the sidebar, a task, its workbench) from here, as on the Mac; under it an open workbench
 *  takes the sidebar's place (Lody's two-slot rule), never a sheet. */
export const ROOMY_BENCH = "(min-width: 1560px)";
/** A task's list is narrow: the sidebar, the talk and the list stand together from here. */
export const ROOMY_LIST = "(min-width: 1280px)";
export function useRoomy(query: string): boolean {
  const q = () => (typeof matchMedia === "function" ? matchMedia(query) : undefined);
  const [on, setOn] = useState(() => !!q()?.matches);
  useEffect(() => {
    const m = q();
    if (!m) return;
    const f = () => setOn(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [query]);
  return on;
}

/** D216: ⌘O (Ctrl+O elsewhere) opens the switcher; D391: ⌘K too, the switcher grown into
 *  找什么都行 / Find anything (it supersedes ⌘K for the composer on the web). */
export function openKey(e: KeyboardEvent) {
  const k = e.key.toLowerCase();
  if ((k !== "o" && k !== "k") || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
  e.preventDefault();
  A.command("switch");
}
