// D1292 (2): a long question leaves the conversation readable. When a question with all it carries would take most of what is on the
// screen, its card says the question itself (its asking sentences, when the home read them; else its last sentence that asks; else
// its first lines and its last), one line for each thing there is to know, its pictures small, and its answers; 看全文 /
// Read it all opens the rest in the same place. A question that fits is drawn as it always was.
//
// Nothing needed is hidden silently: the row that opens the rest names what kind it is (what another AI found, where the task came
// from, the words that go out), and it stands over the Go. Once it opens or closes, the card is another card to the answer guard
// (ask-guard.ts), so a finger that was on the row can't land on a Go that moved under it.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { isImage } from "@ducter/protocol";
import { lastQuestion } from "@ducter/protocol/src/ask-text.ts";
import { A } from "./app.ts";
import { unfollow } from "./conv-follow.tsx";
import { AskText, Chev } from "./controls.tsx";
import { SmallPictures } from "./media.tsx";
import { spoken } from "./format.ts";
import type { ViewCtx } from "./media-up.ts";
import type { DecisionState } from "./store.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** How much of the conversation a question may take before it is said short. */
export const ASK_SHARE = 0.45;
/** What stands around the conversation on a phone: the bar over it and the composer under it. */
const AROUND = 176;
/** The height a question may take on a screen, when what holds it doesn't say (`most`). Pure. */
export const mostFor = (screen: number) => Math.max(120, screen - AROUND) * ASK_SHARE;
/** Lines a short card says of the question's beginning; one fewer where there is little room (a screen under 640 tall). Pure. */
export const headFor = (most: number) => (most < 208 ? 1 : 2);
/** And of its end. */
export const TAIL = 2;

/** Whether a question is said short: it takes too much, and something would really be put away. Pure. */
export function foldsAsk(p: { height: number; most: number; lines: number; extras: boolean }): boolean {
  return p.height > p.most && (p.extras || p.lines > headFor(p.most) + TAIL);
}

/**
 * What any card offers for its Go, folded, opened or never folded. What a press does is never cut and never left out: the whole
 * action stands on the button, or on a line of its own over a plain 好 / Go when it doesn't fit there (`long`). No Go until the
 * card is opened (`short`: it isn't) when that line would fill the view (`shut`), or when nothing but the question says what it
 * does and not all of that is there. Pure; every card's Go goes through it (DecideRow).
 */
export function goOffered(p: { action: string; label: string; plain: string; long: boolean; shut: boolean; short: boolean; /** The question's words that are put away: all but the asking sentences the home read, or any other way (which earns no Go by itself). */ cut?: "short" | "ends"; reversible: boolean }): { label: string; does?: string; go: boolean } {
  const action = p.label === p.plain ? p.action.trim() : p.label;
  if (!action || action === p.plain) return { label: p.plain, go: !(p.short && (p.cut === "ends" || (p.cut === "short" && !p.reversible))) };
  if (p.short && p.shut) return { label: p.plain, go: false };
  return p.long ? { label: p.plain, does: action, go: true } : { label: action, go: true };
}


// Decided once for a question in a place at a width, so a keyboard, a tick or its answer never folds or opens it by itself.
interface Decided {
  key: string;
  fold: boolean;
  long?: boolean;
  /** How often it was measured again in a row, when last, and in what window (mayTurn). */
  again?: Again;
}
const decided = new Map<string, Decided>();

export interface Again {
  n: number;
  at: number;
  outside: string;
}
/** How often in a row a card may be drawn whole to be measured again. */
export const TURNS = 4;
/**
 * The hard stop: a card said short is drawn whole to be measured again only TURNS times in a row while nothing outside it changed
 * (the window, the question, the language). Past that it stays as it is until a second has gone by. Each turn is two draws in one
 * frame, so without an end to them the page never answers again. Undefined: not now. Pure.
 */
export function mayTurn(was: Again | undefined, outside: string, now: number): Again | undefined {
  if (!was || was.outside !== outside || now - was.at > 1000) return { n: 1, at: now, outside };
  return was.n < TURNS ? { n: was.n + 1, at: now, outside } : undefined;
}

/** The window's width; 0 where there is no window to measure (a page drawn without a browser). */
export const windowWidth = (): number => (typeof innerWidth === "number" ? innerWidth : 0);

/** The window's width; 0 where there is no window (a test's own page). */
export const windowWide = () => (typeof innerWidth === "number" ? innerWidth : 0);
/**
 * The width a card stands in: what scrolls around it, edge to edge, its scrollbar included. Never the card's own, which its fold
 * changes: whole it makes its holder scroll and loses the scrollbar's width, short it gets it back.
 */
export function widthAround(root: HTMLElement): number {
  let el = root.parentElement;
  while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
  return Math.round(el && el !== document.documentElement && el !== document.body ? el.offsetWidth : windowWidth());
}
const opened = new Set<string>();

/** Opened from the button that stands for a Go, on a card that isn't folded. */
export const openAskWhole = (id: string) => void (opened.add(id), A.changed());
/** Opened by the person: part of what the answer guard goes by. */
export const askOpened = (id: string) => opened.has(id);

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  let sc = el.parentElement;
  while (sc && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  return sc;
}

/** Air under a question that was gone to, and over one too tall to have the talk before it whole. */
const AIR = 16;
/** Where a question's top goes in what is on the screen: low, with what was said before it above; a tall one leaves a fifth. Pure. */
export const seatOf = (room: number, height: number) => Math.max(room - height - AIR, Math.min(room * 0.2, 120));

/** After the rest came or went: as much of it as fits is on the screen, its first words always. */
export function seatAsk(root: HTMLElement, opens: boolean) {
  const sc = scrollerOf(root);
  if (!sc) return;
  // Where the scroller's own first line stays over what scrolls (the map's tray), the question's stays under that.
  const air = Math.max(AIR, Number.parseFloat(getComputedStyle(sc).scrollPaddingTop) || 0);
  const r = root.getBoundingClientRect(), b = sc.getBoundingClientRect(), top = r.top - b.top, over = r.bottom - b.bottom + AIR;
  // Closed from far down it: the card is up out of sight; else it stays where it is.
  const by = opens ? Math.min(over, top - air) : top < 0 ? top - seatOf(b.height, r.height) : 0;
  if (opens ? by > 1 : by < 0) sc.scrollTo({ top: sc.scrollTop + by, behavior: still() ? "auto" : "smooth" });
}

export interface AskFold {
  /** This question is one that is said short. */
  fold: boolean;
  /** It is said short right now. */
  short: boolean;
  /** How the question is said short: in the asking sentences the home read, or by what code finds (its last sentence that asks,
   *  else its two ends). None: whole. */
  cut?: "short" | "ends";
  /** Its own asking sentences. */
  said?: string;
  /** Lines of its beginning. */
  head: number;
  /** For the words' own element. */
  words: { ref: (el: HTMLElement | null) => void };
  toggle(): void;
}

/** The question in its own asking sentences, as the home read them out of it (D1259), while the card says it in the task's words. */
function asking(d: DecisionState): string | undefined {
  if (d.said) return undefined;
  for (const x of A.S.onHand?.things?.list ?? []) for (const a of x.asks ?? []) if (a.decisionId === d.decisionId) return a.short;
}

/**
 * `place` is what holds the card (the same question can stand in two at once); `most` is the height it may take there, for a
 * holder that isn't the conversation or a task's composer (a tray on the map).
 */
export function useAskFold(d: DecisionState, asks: boolean, place: string, most?: number): AskFold {
  const id = d.decisionId;
  const slot = `${id} ${place}`;
  const room = () => most ?? mostFor(document.documentElement.clientHeight);
  const el = useRef<HTMLElement | null>(null);
  const [, redraw] = useState(0);
  const extras = hasMore(d);
  const got = decided.get(slot);
  const fold = !!got?.fold;
  const short = fold && !opened.has(id);
  const said = short ? asking(d) : undefined;
  const cut = !short || !got?.long ? undefined : said ? "short" : "ends";
  useLayoutEffect(() => {
    const w = el.current;
    const root = w?.closest?.<HTMLElement>(".askq, .decision");
    if (!asks || !w || !root || opened.has(id) || typeof getComputedStyle !== "function") return;
    if (!root.clientWidth) return; // not drawn
    const outside = `${windowWidth()}:${(d.said || d.question).length}:${extras}:${A.L.lang}`;
    const key = `${widthAround(root)}:${outside}:${most ?? ""}`;
    const at = decided.get(slot);
    if (at?.key === key) return;
    // Its whole height can only be read while it is drawn whole.
    if (fold) {
      const again = mayTurn(at?.again, outside, performance.now());
      if (!again) return;
      decided.set(slot, { key: "", fold: false, again });
      return redraw((n) => n + 1);
    }
    const lh = Number.parseFloat(getComputedStyle(w).lineHeight) || 24;
    const lines = Math.round(w.scrollHeight / lh);
    const now = foldsAsk({ height: root.getBoundingClientRect().height, most: room(), lines, extras });
    decided.set(slot, { key, fold: now, long: lines > headFor(room()) + TAIL, ...(at?.again ? { again: at.again } : {}) });
    if (now) redraw((n) => n + 1);
  });
  return {
    fold,
    short,
    ...(cut ? { cut, ...(said ? { said } : {}) } : {}),
    head: headFor(room()),
    words: { ref: (x) => void (el.current = x) },
    toggle() {
      const root = el.current?.closest<HTMLElement>(".askq, .decision");
      const opens = !opened.has(id);
      // The way in stands in the Go's place, or in the row, and the way back in the row: the keys go on from the one there is.
      const from = document.activeElement?.closest(".dk-acts, .ask-rest");
      if (opens) opened.add(id);
      else opened.delete(id);
      // The words stay where they are and the rest comes under them: the end is not followed meanwhile.
      if (root?.matches(".askq")) unfollow();
      A.changed();
      if (root) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (from) (root.querySelector<HTMLElement>(opens ? ".ask-rest > .tb" : ".dk-first ~ .dk-acts > .btn") ?? root.querySelector<HTMLElement>(".ask-rest > .tb"))?.focus({ preventScroll: true });
        seatAsk(root, opens);
      }));
    },
  };
}

/** A question's words: whole, or said short. `children`: how it is drawn whole; `mark`: what stands before its first word. */
export function AskSaid({ f, text, mark, children }: { f: AskFold; text: string; mark?: ComponentChildren; children: ComponentChildren }) {
  if (!f.cut || f.said)
    return (
      <>
        {mark}
        {f.said && f.cut ? <AskText text={f.said} /> : children}
      </>
    );
  const asked = lastQuestion(text);
  if (asked)
    return (
      <>
        {mark}
        <AskText text={asked} />
      </>
    );
  return (
    <>
      <span class="ask-head" style={{ "--ask-lines": `${f.head}` }}>
        {mark}
        <AskText text={text} />
      </span>
      {/* Where it is cut, seen: the end is not the next line of the beginning. */}
      <span class="ask-cut" aria-hidden="true" />
      {/* The same words, seen from their end: a reader hears them once, above. */}
      <span class="ask-tail" aria-hidden="true" ref={(el) => el?.setAttribute("inert", "")}>
        <span>
          <AskText text={text} />
        </span>
      </span>
    </>
  );
}

/** More than its words: what is put away when it is said short. */
const hasMore = (d: DecisionState) => !!(d.media?.length || d.look?.left?.length || d.untrusted || d.write?.goes?.text || d.src?.text);

/** The row over the answers: what else there is, by kind, and the way to it. */
export function AskRest({ d, f, about, asks, ctx }: { d: DecisionState; f: AskFold; about: string; asks: boolean; ctx: ViewCtx }) {
  if (!f.fold) return null;
  const pics = (d.media ?? []).filter(isImage);
  const files = (d.media ?? []).filter((m) => !isImage(m));
  const found = d.look?.left?.length ?? 0;
  const facts: [string, ComponentChildren][] = [];
  if (f.short && asks) {
    if (found) facts.push(["found", t(found === 1 ? "ask.rest.found.one" : "ask.rest.found", found)]);
    if (d.write?.goes?.text || d.src?.text) facts.push(["goes", t("ask.rest.goes")]);
    for (const from of d.untrusted?.from ?? []) facts.push([from, t(`ask.rest.from.${from}`)]);
  }
  // What goes out with the person's name on it: every file by its name.
  if (f.short && asks && d.write?.goes) {
    if (d.media?.length) facts.push(["files", d.media.map((m) => m.name).filter(Boolean).join(t("list.sep"))]);
  } else if (f.short && files.length) facts.push(["files", files.length > 1 ? t("ask.rest.files", files[0]!.name ?? "", files.length) : (files[0]!.name ?? "")]);
  // On a small phone the pictures wait with the rest, and its row is the words and the way to it.
  const thumbs = f.short && pics.length > 0 && !(f.head === 1 && facts.length > 0);
  const label = t(f.short ? "ask.rest.open" : "details.hide");
  return (
    <div class={`ask-rest${facts.length || thumbs ? "" : " bare"}${thumbs && facts.length ? " two" : ""}`}>
      {facts.length > 0 && (
        <span class="ask-rest-facts" role="note" dir="auto">
          {facts.map(([k, words]) => (
            <span key={k} data-kind={k}>
              {words}
            </span>
          ))}
        </span>
      )}
      {thumbs && <SmallPictures media={pics} all={d.media!} ctx={ctx} />}
      <button type="button" class="tb act" aria-expanded={!f.short} aria-label={spoken(A.L, label, about)} onClick={f.toggle}>
        {label}
        <Chev open={!f.short} />
      </button>
    </div>
  );
}
