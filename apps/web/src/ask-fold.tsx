// D1292 (2): a long question leaves the conversation readable. When a question with all it carries would take most of what is on the
// screen, its card says its first lines, one line for each thing there is to know, its pictures small, and its answers; 看全文 /
// Read it all opens the rest in the same place. A question that fits is drawn as it always was.
//
// Nothing needed is hidden silently: the row that opens the rest names what kind it is (what another AI found, where the task came
// from, the words that go out), and it stands over the Go. Once it opens or closes, the card is another card to the answer guard
// (ask-guard.ts), so a finger that was on the row can't land on a Go that moved under it.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { isImage } from "@ducter/protocol";
import { A } from "./app.ts";
import { unfollow } from "./conv-follow.tsx";
import { Chev } from "./controls.tsx";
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
/** Lines of words a short card says; one fewer where there is little room (a screen under 640 tall). Pure. */
export const linesFor = (most: number) => (most < 208 ? 2 : 3);

/** Whether a question is said short: it takes too much, and something would really be put away. Pure. */
export function foldsAsk(p: { height: number; most: number; lines: number; extras: boolean }): boolean {
  return p.height > p.most && (p.extras || p.lines > linesFor(p.most) + 1);
}

// Decided once for a question in a place at a width, so a keyboard, a tick or its answer never folds or opens it by itself.
const decided = new Map<string, { key: string; fold: boolean }>();
const opened = new Set<string>();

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
  const r = root.getBoundingClientRect(), b = sc.getBoundingClientRect(), top = r.top - b.top, over = r.bottom - b.bottom + AIR;
  // Closed from far down it: the card is up out of sight; else it stays where it is.
  const by = opens ? Math.min(over, top - AIR) : top < 0 ? top - seatOf(b.height, r.height) : 0;
  if (opens ? by > 1 : by < 0) sc.scrollTo({ top: sc.scrollTop + by, behavior: still() ? "auto" : "smooth" });
}

export interface AskFold {
  /** This question is one that is said short. */
  fold: boolean;
  /** It is said short right now. */
  short: boolean;
  /** For the words' own element. */
  words: { ref: (el: HTMLElement | null) => void; class: string; style?: Record<string, string> };
  toggle(): void;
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
  useLayoutEffect(() => {
    const w = el.current;
    const root = w?.closest?.<HTMLElement>(".askq, .decision");
    if (!asks || !w || !root || opened.has(id) || typeof getComputedStyle !== "function") return;
    const width = Math.round(root.clientWidth);
    if (!width) return;
    const key = `${width}:${(d.said || d.question).length}:${extras}:${A.L.lang}:${most ?? ""}`;
    if (decided.get(slot)?.key === key) return;
    // Its whole height can only be read while it is drawn whole.
    if (fold) {
      decided.delete(slot);
      return redraw((n) => n + 1);
    }
    const lh = Number.parseFloat(getComputedStyle(w).lineHeight) || 24;
    const now = foldsAsk({ height: root.getBoundingClientRect().height, most: room(), lines: Math.round(w.scrollHeight / lh), extras });
    decided.set(slot, { key, fold: now });
    if (now) redraw((n) => n + 1);
  });
  return {
    fold,
    short,
    words: {
      ref: (x) => void (el.current = x),
      class: short ? " ask-cut" : "",
      ...(short ? { style: { "--ask-lines": `${linesFor(room())}` } } : {}),
    },
    toggle() {
      const root = el.current?.closest<HTMLElement>(".askq, .decision");
      const opens = !opened.has(id);
      if (opens) opened.add(id);
      else opened.delete(id);
      // The words stay where they are and the rest comes under them: the end is not followed meanwhile.
      if (root?.matches(".askq")) unfollow();
      A.changed();
      if (root) requestAnimationFrame(() => requestAnimationFrame(() => seatAsk(root, opens)));
    },
  };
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
  if (f.short && files.length) facts.push(["files", files.length > 1 ? t("ask.rest.files", files[0]!.name ?? "", files.length) : (files[0]!.name ?? "")]);
  const label = t(f.short ? "ask.rest.open" : "details.hide");
  return (
    <div class={`ask-rest${facts.length || (f.short && pics.length) ? "" : " bare"}`}>
      {f.short && pics.length > 0 && <SmallPictures media={pics} all={d.media!} ctx={ctx} most={facts.length ? 1 : 3} />}
      {facts.length > 0 && (
        <span class="ask-rest-facts" role="note" dir="auto">
          {facts.map(([k, words]) => (
            <span key={k} data-kind={k}>
              {words}
            </span>
          ))}
        </span>
      )}
      <button type="button" class="tb act" aria-expanded={!f.short} aria-label={spoken(A.L, label, about)} onClick={f.toggle}>
        {label}
        <Chev open={!f.short} />
      </button>
    </div>
  );
}
