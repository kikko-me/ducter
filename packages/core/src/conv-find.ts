// D838 (#437): find in the conversation. The Log's own search (CJK bigrams and an exact
// substring) over one conversation stream (or every one of the person's own partners), with
// task streams never searched: the words either side said, plus the task cards and the reports
// shown in the conversation (their title and line). A hit points at the message that draws it.
//
// Newest first, 30 a page. Marks are Unicode code point offsets into the snippet, so a client
// in any language can mark exactly what the home found.
import type { LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { channelOf } from "@ducter/protocol/src/partners.ts";
import type { ConvFindHit } from "@ducter/protocol";

/** How many hits one page holds. */
export const CONV_FIND_PAGE = 30;
/** How many candidates one stream's search hands back before paging. */
const FETCH = 200;

const KINDS = new Set(["user_msg", "ai_msg", "ack", "decision", "subject_card", "living_msg"]);

const chars = (s: string): string[] => [...s];
const lower = (s: string): string[] => chars(s.toLowerCase());

/** [start, end) of every occurrence of one codepoint needle, case already lowered. */
function occurrences(hay: string[], needle: string[]): [number, number][] {
  if (!needle.length) return [];
  const out: [number, number][] = [];
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      out.push([i, i + needle.length]);
      i += needle.length - 1;
    }
  }
  return out;
}

/** Merge ranges that touch or overlap, in order. */
function merged(rs: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const r of rs.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** Every term's ranges in one text, merged. */
function marksIn(text: string[], terms: string[][]): [number, number][] {
  const hay = text.map((c) => c.toLowerCase());
  const out: [number, number][] = [];
  for (const t of terms) out.push(...occurrences(hay, t));
  return merged(out);
}

/** The words of a query, each as lowered code points; whitespace separates terms. */
export function convFindTerms(q: string): string[][] {
  return q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => lower(t))
    .filter((t) => t.length > 0);
}

/** One line's room around the first match: enough before it to read the sentence, enough after. */
const BEFORE = 64;
const AFTER = 136;

/** The snippet a hit shows, its first match in view, and the marks inside it. */
export function convSnippet(text: string, terms: string[][]): { snippet: string; marks: [number, number][] } {
  const clean = chars(text.replace(/\s+/g, " ").trim());
  if (!clean.length) return { snippet: "", marks: [] };
  const hay = clean.map((c) => c.toLowerCase());
  let first = -1;
  for (const t of terms) {
    const at = occurrences(hay, t)[0];
    if (at && (first < 0 || at[0] < first)) first = at[0];
  }
  if (first < 0) first = 0;
  let start = Math.max(0, first - BEFORE);
  let end = Math.min(clean.length, first + AFTER);
  // A word cut in half reads badly: step back to the last space when one is close.
  if (start > 0) {
    for (let i = start; i < Math.min(first, start + 24); i++) {
      if (clean[i] === " ") {
        start = i + 1;
        break;
      }
    }
  }
  if (end < clean.length) {
    for (let i = end; i > Math.max(first, end - 24); i--) {
      if (clean[i - 1] === " ") {
        end = i - 1;
        break;
      }
    }
  }
  const body = clean.slice(start, end);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const snippet = prefix + body.join("") + suffix;
  const shift = prefix.length;
  const inner = marksIn(body, terms).map(([a, b]) => [a + shift, b + shift] as [number, number]);
  return { snippet, marks: inner };
}

/** A hit's one line from its event, or undefined when the event has no words to find. */
type Found = { text: string; who: "you" | "partner"; seq: number; rank: number };

/** The latest living message that supersedes this one (reports revise in place; a hit lands on the
 *  revision that is drawn, and only its line is searched). */
function currentLiving(log: Pick<LogStore, "read">, e: LogEvent): LogEvent {
  let cur = e;
  for (let i = 0; i < 20; i++) {
    const [next] = log.read({ stream: e.stream, fromSeq: cur.seq + 1, limit: 1, kinds: ["living_msg"] });
    if (next?.supersedes !== cur.seq) break;
    cur = next;
  }
  return cur;
}

/** What one entry of a conversation says there, and who said it. */
export function foundOf(log: Pick<LogStore, "read">, e: LogEvent): Found | undefined {
  const body = e.body as Record<string, unknown>;
  switch (e.kind) {
    case "user_msg":
      return { text: String(body.text ?? ""), who: "you", seq: e.seq, rank: 0 };
    case "ai_msg":
    case "ack":
      return { text: String(body.text ?? ""), who: "partner", seq: e.seq, rank: 0 };
    case "decision":
      return { text: String(body.question ?? ""), who: "partner", seq: e.seq, rank: 0 };
    case "subject_card": {
      const card = body.card as { title?: string; line?: string; msgSeq?: number; removed?: boolean } | undefined;
      if (!card || body.removed) return undefined;
      const text = [card.title ?? "", card.line ?? ""].filter(Boolean).join(" — ");
      return text ? { text, who: "partner", seq: card.msgSeq || e.seq, rank: 2 } : undefined;
    }
    case "living_msg": {
      const latest = currentLiving(log, e);
      const items = ((latest.body as { items?: { title?: string; text?: string }[] }).items ?? []);
      const text = items.map((it) => [it.title ?? "", it.text ?? ""].filter(Boolean).join(" — ")).filter(Boolean).join(" ");
      return text ? { text, who: "partner", seq: latest.seq, rank: 2 } : undefined;
    }
    default:
      return undefined;
  }
}

/** What one stream's search found, newest first, before paging. */
function streamHits(
  log: Pick<LogStore, "search" | "read">,
  stream: string,
  partner: string,
  terms: string[][],
  q: string,
  beforeSeq: number | undefined,
  out: ConvFindHit[],
  ranks: Map<string, number>,
  sentinel: { full: boolean },
): void {
  const events = log.search(q, { stream, ...(beforeSeq != null ? { beforeSeq } : {}), limit: FETCH });
  if (events.length >= FETCH) sentinel.full = true;
  for (const e of events) {
    if (!KINDS.has(e.kind)) continue;
    if (beforeSeq != null && e.seq >= beforeSeq) continue;
    const found = foundOf(log, e);
    if (!found || !found.text.trim()) continue;
    if (beforeSeq != null && found.seq >= beforeSeq) continue;
    const { snippet, marks } = convSnippet(found.text, terms);
    if (!snippet || !marks.length) continue; // the index matched something a person never reads
    const h = { seq: found.seq, ts: e.ts, partner, who: found.who, snippet, marks };
    out.push(h);
    ranks.set(`${partner}:${found.seq}`, Math.max(ranks.get(`${partner}:${found.seq}`) ?? 0, found.rank));
  }
}

/**
 * D838: the hits of one query, newest first, 30 a page. `partners` is the scope the caller allows
 * (the shown partner, or every one of the person's own); task streams are never searched.
 */
export function findConversation(
  log: Pick<LogStore, "search" | "read">,
  opts: { q: string; partners: string[]; beforeSeq?: number },
): { hits: ConvFindHit[]; more: boolean } {
  const terms = convFindTerms(opts.q);
  if (!terms.length || !opts.partners.length) return { hits: [], more: false };
  const all: ConvFindHit[] = [];
  const ranks = new Map<string, number>();
  const sentinel = { full: false };
  for (const p of opts.partners) streamHits(log, channelOf(p), p, terms, opts.q, opts.beforeSeq, all, ranks, sentinel);
  // One row draws one hit: a card's message and the card on it are the same place.
  const seen = new Set<string>();
  all.sort((a, b) =>
    b.seq - a.seq ||
    a.partner.localeCompare(b.partner) ||
    (ranks.get(`${b.partner}:${b.seq}`) ?? 0) - (ranks.get(`${a.partner}:${a.seq}`) ?? 0) ||
    b.marks.length - a.marks.length ||
    a.snippet.localeCompare(b.snippet),
  );
  const unique: ConvFindHit[] = [];
  for (const h of all) {
    const key = `${h.partner}:${h.seq}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(h);
  }
  return { hits: unique.slice(0, CONV_FIND_PAGE), more: unique.length > CONV_FIND_PAGE || sentinel.full };
}
