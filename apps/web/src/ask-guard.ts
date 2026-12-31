// D1291 (7): an answer goes to the question that was under the finger, and to no other. Cards and rows that ask come, go and
// change places by themselves, on every page; this is the one place that sees to it, before any button hears of the press:
// - where another question stood a moment ago, nothing is answered yet: by time, whatever moves or doesn't;
// - when the question changed between down and up, nothing is sent.
// What asks says so in the page (askMark). A press this swallows does nothing at all: the person sees the new question and presses again.
import type { DecisionState } from "./store.ts";

/** ms a question has to have stood where it is before it can be answered there. */
export const STANDS = 600;
/** A scroll this soon after a wheel, a finger or a key is the person's own. */
const OWN = 1500;

/** On what holds a question's answers. Its Go is part of it: new words on the button are another question. */
export const askMark = (d: Pick<DecisionState, "decisionId" | "goLabel"> | undefined) => (d ? { "data-answers": `${d.decisionId} ${d.goLabel ?? ""}` } : {});

export interface Spot { id: string; x: number; y: number; r: number; b: number }
const same = (a: readonly Spot[], b: readonly Spot[]) => a.length === b.length && a.every((s, n) => ((o) => s.id === o.id && Math.abs(s.x - o.x) + Math.abs(s.y - o.y) + Math.abs(s.r - o.r) + Math.abs(s.b - o.b) < 2)(b[n]!));

/** Where questions stood lately. Pure: the page's part is below. */
export class AskPlaces {
  private now: readonly Spot[] = [];
  private were: { to: number; l: readonly Spot[] }[] = [];
  /** Whether anything had changed. */
  saw(l: readonly Spot[], at: number): boolean {
    if (same(l, this.now)) return false;
    if (this.now.length) this.were.push({ to: at, l: this.now });
    this.were = this.were.filter((x) => at - x.to < STANDS);
    this.now = l;
    return true;
  }
  /** The person moved the page: nothing came under their finger by itself. */
  moved() {
    this.were = [];
    this.now = [];
  }
  /** Another question than `id` stood at this point until a moment ago. */
  taken(id: string, x: number, y: number, at: number): boolean {
    return this.were.some((w) => at - w.to < STANDS && w.l.some((s) => s.id !== id && x >= s.x && x <= s.r && y >= s.y && y <= s.b));
  }
}

const places = new AskPlaces();
/** Since when a mark reads as it does: one element is drawn for whatever its task asks. */
const reads = new WeakMap<Element, { id: string; since: number }>();
let owed = false, later: ReturnType<typeof setTimeout> | undefined;
function look() {
  owed = false;
  const at = performance.now(), l: Spot[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-answers]")) {
    const id = el.dataset.answers!, was = reads.get(el);
    if (was?.id !== id) reads.set(el, { id, since: was ? at : -Infinity });
    const r = el.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < innerHeight) l.push({ id, x: r.left, y: r.top, r: r.right, b: r.bottom });
  }
  // What moves is followed to where it comes to rest, and a page that shifts by itself (a picture that came) is seen soon after:
  // seen only at the press, it would look as if it had moved just then.
  clearTimeout(later);
  if (places.saw(l, at)) askPlacesSoon();
  else if (l.length && !document.hidden) later = setTimeout(askPlacesSoon, 200);
}
/** After every drawing: once a frame at most. */
export function askPlacesSoon() {
  if (owed || typeof document === "undefined") return;
  owed = true;
  requestAnimationFrame(() => owed && look());
}

const idAt = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>("[data-answers]") ?? undefined;
/** Heard before anything else on the page. */
export function watchAnswers(win: Window) {
  let down: { id?: string; x: number; y: number; at: number } | undefined, own = -Infinity;
  const hand = () => (own = performance.now());
  win.document.addEventListener("visibilitychange", askPlacesSoon);
  for (const k of ["wheel", "touchmove", "keydown"] as const) win.addEventListener(k, hand, { capture: true, passive: true });
  win.addEventListener("scroll", () => performance.now() - own < OWN && (places.moved(), askPlacesSoon()), { capture: true, passive: true });
  win.addEventListener("pointerdown", (e) => {
    look(); // as it is this very moment: a page drawn just now may not have been looked at yet
    down = { id: idAt(e)?.dataset.answers, x: e.clientX, y: e.clientY, at: performance.now() };
  }, true);
  win.addEventListener("click", (e) => {
    look();
    const el = idAt(e), press = e.detail ? down : undefined;
    down = undefined;
    if (!el) return;
    const id = el.dataset.answers!, at = performance.now();
    if (press ? press.id === id && !places.taken(id, press.x, press.y, press.at) : at - (reads.get(el)?.since ?? -Infinity) >= STANDS) return askPlacesSoon();
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
