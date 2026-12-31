// D254: the conversation keeps its place like a messaging app (design/conversation.md "Keeping
// your place", research/83). Pure rules, so they are tested without a browser; views.tsx wires
// them to the scroller. The Mac app keeps the same rules in Go (apps/desktop/internal/views/follow.go).
import { cleanLineQuotes, type LineQuote, type SubjectCard } from "@ducter/protocol";

/** How close to the end still counts as at the end (a finger never lands on the exact pixel). */
export const AT_END = 80;

export interface Metrics {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

/** How far below what is shown the end is. */
export const gapOf = (m: Metrics) => Math.max(0, m.scrollHeight - m.scrollTop - m.clientHeight);

/** A viewport resize (notably the keyboard) holds the end at once; only growing content glides. */
export function keepEndOnResize(m: Metrics, following: boolean, gliding: boolean, previousHeight: number, glide: () => void): number {
  if (following) {
    if (m.clientHeight !== previousHeight || !gliding) m.scrollTop = m.scrollHeight;
    else glide();
  }
  return m.clientHeight;
}

/** The exact end, give or take a pixel's rounding. */
const EXACT = 2;

/**
 * Whether a list follows its end after a scroll. Only the reader moving up lets go of the end; a
 * glide down to it (ours or theirs) never does, so the chip never flickers on the way.
 *
 * D1132: `hand` is the person's own finger or wheel moving the list now. Then the first move up lets
 * go, however near the end it is, and only the exact end takes hold again: near the end, holding on
 * put the page back under the finger at every redraw (it shook and never moved). When the hand is
 * done, `handDone` says whether near is near enough.
 */
export function stillFollowing(was: boolean, lastTop: number, m: Metrics, hand = false): boolean {
  const gap = gapOf(m);
  if (gap <= EXACT) return true;
  if (hand) return m.scrollTop < lastTop ? false : was;
  if (gap <= AT_END && (was || m.scrollTop > lastTop)) return true;
  if (m.scrollTop < lastTop - 1) return false;
  return was;
}

/** The hand came to rest: near the end counts as the end only for one that was on its way down. */
export const handDone = (was: boolean, wentDown: boolean, m: Metrics): boolean => was || (wentDown && gapOf(m) <= AT_END);

/** How long after the last move a finger's own glide (or a wheel) counts as over. */
const REST_MS = 160;

export interface Hand {
  /** The person's finger or wheel moves the list now, its own glide after the finger included. */
  on: boolean;
  off(): void;
}

/** The scrollers a hand moves now. */
const moving = new WeakSet<HTMLElement>();
/** The person's finger or wheel is on it: nothing else writes its place until it rests. */
export const handOn = (el: HTMLElement): boolean => moving.has(el);
/** What a scroller still owes its place: the part whose top margin carries it, and how much. */
const owed = new WeakMap<HTMLElement, { box: HTMLElement; px: number }>();

/**
 * What stands above the reader changed by `px` (rows measured, an older page landed): their line
 * stays where it is on the screen. Under a hand the place can't be written: iOS puts its own back at
 * the finger's next move, so the page jumped there and back. The change is carried in `box`'s top
 * margin until the hand rests, then goes into the place in one step nobody sees (D1132). True when
 * the place itself moved.
 */
export function shiftUnder(el: HTMLElement, box: HTMLElement, px: number): boolean {
  if (!moving.has(el)) return (el.scrollTop += px), true;
  const o = owed.get(el) ?? { box, px: 0 };
  o.px += px;
  owed.set(el, o);
  o.box.style.marginTop = `${-o.px}px`;
  return false;
}

/** The part of its place `el` still owes (see shiftUnder): what stands in the margin, not yet in scrollTop. */
export const owedPx = (el: HTMLElement): number => owed.get(el)?.px ?? 0;

function settleShift(el: HTMLElement): void {
  const o = owed.get(el);
  if (!o) return;
  owed.delete(el);
  o.box.style.marginTop = "";
  el.scrollTop += o.px;
}

/**
 * D1266: the cards messages keep showing though their work went on under other words: `shown` is what
 * each showed last, `seen` whether that is on the reader's screen. A card is as it is now wherever it
 * stands; one taken back for good (`gone`) leaves at once.
 */
export function cardsStay(shown: ReadonlyMap<number, readonly SubjectCard[]>, rows: readonly { firstSeq: number; cards?: SubjectCard[] }[], seen: (seq: number) => boolean, gone: ReadonlySet<string> = new Set()): Map<number, SubjectCard[]> {
  const same = (x: SubjectCard, y: SubjectCard) => x.key === y.key || (!!x.taskId && x.taskId === y.taskId);
  const stay = new Map<number, SubjectCard[]>();
  for (const e of rows) {
    const was = shown.get(e.firstSeq);
    const now = e.cards ?? [];
    if (!was || was.every((c) => gone.has(c.key) || now.some((x) => same(x, c))) || !seen(e.firstSeq)) continue;
    const live = (c: SubjectCard) => [now, ...rows.map((r) => r.cards ?? [])].flat().find((x) => same(x, c)) ?? c;
    stay.set(e.firstSeq, [...was.filter((c) => !gone.has(c.key)).map(live), ...now.filter((c) => !was.some((x) => same(x, c)))]);
  }
  return stay;
}

/** Watches the person's hand on a scroller; `rest(wentDown)` once it is lifted and the list stands still. */
export function watchHand(el: HTMLElement, rest: (wentDown: boolean) => void): Hand {
  let touching = false, down = false, top = el.scrollTop;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    if (!hand.on || touching) return;
    timer = setTimeout(() => ((hand.on = false), moving.delete(el), settleShift(el), rest(down)), REST_MS);
  };
  const begin = () => {
    if (!hand.on) (down = false), (top = el.scrollTop);
    hand.on = true;
    moving.add(el);
  };
  const start = () => ((touching = true), clearTimeout(timer), begin());
  const end = (e: TouchEvent) => ((touching = e.touches.length > 0), settle());
  const wheel = (e: WheelEvent) => {
    if (e.deltaY) begin(), settle();
  };
  const scroll = () => {
    if (!hand.on) return;
    if (el.scrollTop !== top) down = el.scrollTop > top;
    top = el.scrollTop;
    settle();
  };
  const o = { passive: true } as const;
  el.addEventListener("touchstart", start, o);
  el.addEventListener("touchend", end, o);
  el.addEventListener("touchcancel", end, o);
  el.addEventListener("wheel", wheel, o);
  el.addEventListener("scroll", scroll, o);
  const hand: Hand = {
    on: false,
    off() {
      clearTimeout(timer);
      hand.on = false;
      moving.delete(el);
      settleShift(el);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("scroll", scroll);
    },
  };
  return hand;
}

/** A row of the conversation as these rules see it: its first seq, and whether the person wrote it. */
export interface Row {
  seq: number;
  mine: boolean;
}

/** What came from the partner after `mark` (the last row the reader had at the end): how many, and the first. */
export function newSince(rows: readonly Row[], mark: number): { count: number; first?: number } {
  let count = 0;
  let first: number | undefined;
  for (const r of rows) {
    if (r.mine || r.seq <= mark) continue;
    count++;
    first ??= r.seq;
  }
  return { count, first };
}

/**
 * Where the New messages divider goes when the conversation opens: before the first of the
 * partner's rows the person hasn't read. None when they wrote after it (they were there).
 */
export function dividerAt(rows: readonly Row[], readUpTo: number): number | undefined {
  let at: number | undefined;
  for (const r of rows) {
    if (r.mine) at = undefined;
    else if (r.seq > readUpTo && at === undefined) at = r.seq;
  }
  return at;
}

/**
 * Where to land: the first new thing's top (less a little air) when what came is taller than the
 * screen, else the end. One rule for opening at the divider and for the chip: you always start
 * reading at the start of what is new, and never past the end.
 */
export function landing(m: Metrics, firstTop: number | undefined, air = 12): number {
  const end = Math.max(0, m.scrollHeight - m.clientHeight);
  if (firstTop === undefined) return end;
  return Math.max(0, Math.min(end, firstTop - air));
}

/** The chip shows when something new came while the reader was up, or they are more than a screen away. */
export function showWayBack(gap: number, clientHeight: number, fresh: number): boolean {
  return fresh > 0 || gap > clientHeight * 0.75;
}

/** The count as the chip says it: 1 … 99, then 99+. */
export const countWords = (n: number) => (n > 99 ? "99+" : String(n));

// ---------- the draft ----------

const DRAFT = "ducter.draft";
type Kv = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const kv = (): Kv | undefined => {
  try {
    return typeof localStorage === "object" ? localStorage : undefined;
  } catch {
    return undefined;
  }
};

/** D543: each partner's draft is its own (the default partner's keeps the key it always had). */
const draftKey = (partner?: string) => (!partner || partner === "default" ? DRAFT : `${DRAFT}:${partner}`);
const split = (a?: string | Kv, b?: Kv): [string | undefined, Kv | undefined] => (typeof a === "object" ? [undefined, a] : [a, b ?? kv()]);

/** What was being typed to the partner (this one, or the default) when the page last closed. */
export function readDraft(a?: string | Kv, b?: Kv): string {
  const [partner, s] = split(a, b);
  try {
    return s?.getItem(draftKey(partner)) ?? "";
  } catch {
    return "";
  }
}

/**
 * #528: whether a keystroke in a composer redraws the whole app. Only the draft's emptiness is read
 * outside the composer (the hello's typing, Send's clear), so the app redraws when that flips; any
 * other keystroke redraws the composer alone.
 */
export function draftRedrawsApp(was: string, now: string): boolean {
  return !was.trim() !== !now.trim();
}

/** Keeps the draft (an empty one is forgotten). */
export function keepDraft(v: string, a?: string | Kv, b?: Kv) {
  const [partner, s] = split(a, b);
  try {
    if (v.trim()) s?.setItem(draftKey(partner), v.slice(0, 20_000));
    else s?.removeItem(draftKey(partner));
  } catch {}
}

const TASK_DRAFTS = "ducter.taskdrafts.v1";
/** D543: what was typed into each task's composer and not sent (at most 50 tasks, 20 000 characters each). */
export function readTaskDrafts(s: Kv | undefined = kv()): Record<string, string> {
  try {
    const m = JSON.parse(s?.getItem(TASK_DRAFTS) ?? "{}");
    return m && typeof m === "object" ? (m as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export function keepTaskDrafts(m: Record<string, string>, s: Kv | undefined = kv()) {
  try {
    const kept = Object.entries(m).filter(([, v]) => typeof v === "string" && v.trim()).slice(-50).map(([k, v]) => [k, v.slice(0, 20_000)]);
    if (kept.length) s?.setItem(TASK_DRAFTS, JSON.stringify(Object.fromEntries(kept)));
    else s?.removeItem(TASK_DRAFTS);
  } catch {}
}

/** D1160: lines quoted into a task's composer; gone: they read differently in the file now. */
export type LineDraft = LineQuote & { gone?: true };
const LINE_QUOTES = "ducter.linequotes.v1";
/** What was quoted for each task and not sent (at most 20 tasks), read with the protocol's own rules. */
export function readLineQuotes(s: Kv | undefined = kv()): [string, LineDraft[]][] {
  try {
    const m = JSON.parse(s?.getItem(LINE_QUOTES) ?? "[]");
    return (Array.isArray(m) ? m : []).flatMap((e): [string, LineDraft[]][] => {
      const list = Array.isArray(e) && typeof e[0] === "string" ? cleanLineQuotes(e[1]) : [];
      return list.length ? [[e[0], list]] : [];
    });
  } catch {
    return [];
  }
}
export function keepLineQuotes(all: [string, LineDraft[]][], s: Kv | undefined = kv()) {
  try {
    const kept = all.filter(([, l]) => l.length).slice(-20);
    if (kept.length) s?.setItem(LINE_QUOTES, JSON.stringify(kept));
    else s?.removeItem(LINE_QUOTES);
  } catch {}
}

// ---------- the composer's quotes and reply (#378) ----------

/** #378: what else the partner's composer holds besides its words: the quotes (D737) with their
 *  notes and the one message it replies to (D236). Kept beside the draft, per partner, on this
 *  device only. The shapes are app.ts's QuoteDraft and Replying, kept loose here (no import cycle). */
export interface KeptCompose {
  quotes: { id: string; seq: number; part: string; note: string; from: "you" | "partner"; findId?: string; code?: boolean }[];
  replying?: { seq: number; from: "you" | "partner"; quote: string };
}
const COMPOSE = "ducter.compose";
const composeKey = (partner?: string) => (!partner || partner === "default" ? COMPOSE : `${COMPOSE}:${partner}`);
/** The protocol's own caps: 8 quotes, 600 for a part, 280 for a note. */
const KEPT_QUOTES = 8;
const KEPT_PART = 600;
const KEPT_NOTE = 280;

const seqOk = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n > 0;
const fromOk = (f: unknown) => f === "you" || f === "partner";

/** The quotes and reply kept for this partner (or the default); none when nothing or unreadable. */
export function readCompose(partner?: string, s: Kv | undefined = kv()): KeptCompose {
  try {
    const v = JSON.parse(s?.getItem(composeKey(partner)) ?? "null") as Partial<KeptCompose> | null;
    if (!v || typeof v !== "object") return { quotes: [] };
    const quotes = (Array.isArray(v.quotes) ? v.quotes : [])
      .filter((q) => !!q && typeof q.id === "string" && seqOk(q.seq) && typeof q.part === "string" && !!q.part && fromOk(q.from))
      .slice(0, KEPT_QUOTES)
      .map((q) => ({ ...q, note: typeof q.note === "string" ? q.note : "" }));
    const r = v.replying;
    const replying = r && typeof r === "object" && seqOk(r.seq) && fromOk(r.from) && typeof r.quote === "string" ? r : undefined;
    return { quotes, ...(replying ? { replying } : {}) };
  } catch {
    return { quotes: [] };
  }
}

/** Keeps them; with nothing to keep the key goes at once, so a sent or cleared composer never comes back. */
export function keepCompose(c: KeptCompose, partner?: string, s: Kv | undefined = kv()) {
  try {
    const quotes = c.quotes.slice(0, KEPT_QUOTES).map((q) => ({ ...q, part: q.part.slice(0, KEPT_PART), note: q.note.slice(0, KEPT_NOTE) }));
    if (!quotes.length && !c.replying) return void s?.removeItem(composeKey(partner));
    s?.setItem(composeKey(partner), JSON.stringify({ quotes, ...(c.replying ? { replying: c.replying } : {}) }));
  } catch {}
}

/** #378: a message past the Log's head can't be in it (the Log started over, or another home):
 *  what names one is dropped, quietly. */
export function withoutGone<C extends KeptCompose>(c: C, head: number): C {
  return { ...c, quotes: c.quotes.filter((q) => q.seq <= head), replying: c.replying && c.replying.seq <= head ? c.replying : undefined };
}

/** #378: every partner's kept quotes and reply forgotten (a Log that started over: they named its messages). */
export function forgetCompose(s: (Kv & { readonly length: number; key(i: number): string | null }) | undefined = kv() as never) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < (s?.length ?? 0); i++) {
      const k = s!.key(i);
      if (k === COMPOSE || k?.startsWith(`${COMPOSE}:`)) keys.push(k);
    }
    for (const k of keys) s!.removeItem(k);
  } catch {}
}
