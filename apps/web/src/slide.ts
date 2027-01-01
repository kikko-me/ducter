// D1295: something that rests in a few places and is moved between them by a finger: the question on the land, a task over it.
// It follows the finger from the first px, gives way past its ends, is caught in mid-flight, and leaves with the finger's speed.
// It moves by its own `translate`, down only; nothing else may set that.

/** The one curve and length of what moves across the page (design/land.md, Timing; the same as --land-ease, --t-land). */
export const EASE = "cubic-bezier(.22,.8,.2,1)", MOVE = 420;
/** What a hand has to move before it means it. */
const MEANS = 8;
/** px a ms: a flick decides by its direction, wherever it was let go. */
const FLICK = 0.35;
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Past an end it gives less and less, never more than about a third of the way. */
export const give = (d: number, room = 320) => (d * room) / (Math.abs(d) * 1.8 + room);
/** Where it comes to rest: where a flick points, else the nearest place. */
export function lands(rest: readonly number[], y: number, v: number): number {
  if (Math.abs(v) > FLICK) {
    const n = v > 0 ? rest.findIndex((r) => r > y + 1) : rest.filter((r) => r < y - 1).length - 1;
    return n < 0 ? (v > 0 ? rest.length - 1 : 0) : n;
  }
  return rest.reduce((best, r, n) => (Math.abs(r - y) < Math.abs(rest[best]! - y) ? n : best), 0);
}
/** A weight on a spring that never swings back: from `d` px away, at `v` px a ms, `t` ms on. */
const spring = (d: number, v: number, t: number) => ((w) => (d + (v + w * d) * t) * Math.exp(-w * t))(9 / MOVE);

export interface Slide {
  /** To its nth place; `by`: it stands that much lower than it did, and goes from there. */
  glide(n: number, how?: { v?: number; by?: number; now?: boolean }): void;
  end(): void;
}
export function slide(el: HTMLElement, o: {
  /** Its places, px down from fully up, in order. Read when a hand comes. */
  rest: () => readonly number[];
  /** Let go: it is on its way to this one. */
  to: (n: number) => void;
  /** Whether what was touched may move it. */
  from?: (target: Element) => boolean;
}): Slide {
  let run: Animation | undefined, y = 0;
  const live = () => (run?.playState === "running" ? Number.parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "0") || 0 : y);
  const put = (n: number) => ((y = n), (el.style.translate = `0 ${n.toFixed(2)}px`));
  const glide: Slide["glide"] = (n, { v = 0, by = 0, now } = {}) => {
    const d = live() + by, to = o.rest()[n] ?? 0;
    run?.cancel();
    run = undefined;
    put(to);
    if (now || calm() || (Math.abs(d - to) < 0.5 && !v)) return;
    const at = (n: number) => ({ translate: `0 ${n.toFixed(2)}px` });
    run = v ? el.animate(Array.from({ length: 25 }, (_, i) => at(i === 24 ? to : to + spring(d - to, v, (i / 24) * MOVE))), { duration: MOVE }) : el.animate([at(d), at(to)], { duration: MOVE, easing: EASE });
  };

  let hand: { y: number; from: number; on: boolean; roll?: HTMLElement; seen: [t: number, y: number][] } | undefined;
  const down = (t: Element, at: number, e: Event) => {
    if (t.closest("input, textarea, select, [contenteditable]") || o.from?.(t) === false) return;
    let roll: HTMLElement | undefined;
    for (let n: Element | null = t; n && n !== el.parentElement; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) { roll = n as HTMLElement; break; }
    // A press on a button is a press, also while the card settles; anywhere else it catches the card where it is.
    const caught = run?.playState === "running" && !t.closest("button, a"), from = live();
    if (caught) run!.cancel(), put(from), e.type === "touchstart" && e.cancelable && e.preventDefault();
    hand = { y: at, from, on: caught, ...(roll ? { roll } : {}), seen: [[performance.now(), at]] };
  };
  /** Whether it is ours: then the page and what is inside it keep still. */
  const move = (at: number): boolean => {
    if (!hand) return false;
    const d = at - hand.y;
    if (!hand.on) {
      if (Math.abs(d) < MEANS) return false;
      // What scrolls inside it goes first, until it is at its own top; and up, when there is nowhere up to go.
      if (hand.roll && (hand.roll.scrollTop > 0 || (d < 0 && hand.from <= o.rest()[0]! + 1))) return ((hand = undefined), false);
      hand.on = true;
      hand.from = live();
      run?.cancel();
      hand.y += Math.sign(d) * MEANS;
    }
    const l = o.rest(), to = hand.from + at - hand.y, lo = l[0]!, hi = l.at(-1)!;
    put(to < lo ? lo + give(to - lo, 90) : to > hi ? hi + give(to - hi, 90) : to);
    hand.seen.push([performance.now(), at]);
    if (hand.seen.length > 6) hand.seen.shift();
    return true;
  };
  const up = () => {
    const h = hand;
    hand = undefined;
    if (!h?.on) return false;
    const now = performance.now(), l = h.seen.filter(([t]) => now - t < 90), a = l[0], b = l.at(-1), v = a && b && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
    const n = lands(o.rest(), y, v);
    glide(n, { v: v || 0.001 });
    o.to(n);
    return true;
  };

  const start = (e: TouchEvent) => (e.touches.length === 1 ? down(e.target as Element, e.touches[0]!.clientY, e) : void (hand && up()));
  const drag = (e: TouchEvent) => void (move(e.touches[0]!.clientY) && e.cancelable && e.preventDefault());
  const lift = () => void up();
  // A mouse does the same; its click, at the end of a move, presses nothing.
  const mouse = (e: PointerEvent) => {
    if (e.pointerType === "touch" || e.button) return;
    down(e.target as Element, e.clientY, e);
    const go = (e: PointerEvent) => void move(e.clientY);
    const off = () => {
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", off);
      removeEventListener("pointercancel", off);
      if (up()) {
        const eat = (e: Event) => (e.stopPropagation(), e.preventDefault());
        el.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => el.removeEventListener("click", eat, { capture: true }), 0);
      }
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", off);
    addEventListener("pointercancel", off);
  };
  el.addEventListener("touchstart", start, { passive: false });
  el.addEventListener("touchmove", drag, { passive: false });
  el.addEventListener("touchend", lift);
  el.addEventListener("touchcancel", lift);
  el.addEventListener("pointerdown", mouse);
  return {
    glide,
    end() {
      run?.cancel();
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("touchend", lift);
      el.removeEventListener("touchcancel", lift);
      el.removeEventListener("pointerdown", mouse);
    },
  };
}
