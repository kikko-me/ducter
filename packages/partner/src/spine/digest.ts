// The digest schema and how the spine renders (design/memory.md, research/14 §6.2).
//
// A segment digest keeps what exists and what binds, in a fixed order: TOC, binding decisions,
// Superseded, the user's verbatim anchors, obligations opened/closed, the task snapshot at close,
// and one short narrative. Every entry points at a channel seq (#n). IDs (D-n, O-n) are global and
// stable across the whole spine, so a later digest can supersede a decision or close an obligation
// without touching the frozen one that opened it.

import type { Stood, StoodLedger } from "./standing.ts";

export interface TocRow {
  from: number;
  to: number;
  gist: string;
  keys: string[]; // fact-style keywords: names, ids, paths, numbers, zh + en terms
}
export interface Decision {
  id: string; // D-n
  text: string;
  why?: string;
  at: number;
  supersedes?: string; // D-n it replaces
}
export interface Change {
  old: string;
  new: string;
  at: number;
}
export interface Anchor {
  at: number; // a user_msg seq
  quote: string; // an exact substring of that message
}
export interface Obligation {
  id: string; // O-n
  who: "me" | "user"; // me = the partner owes it; user = waiting on the user
  text: string;
  at: number;
  ref?: string; // task:<id> / decision:<id> / waiter:<id>: opened and closed by code, not the writer
}
export interface Closed {
  id: string;
  at: number;
}
export interface WindowSnap {
  taskId: string;
  title: string;
  state: string; // the last state seen in the segment
  at: number;
}

export interface SegmentDigest {
  v: 1;
  id: string; // S0001
  from: number;
  to: number;
  t0: string;
  t1: string;
  srcTokens: number;
  writer: string; // model, or "mechanical"
  degraded?: boolean; // the writer's digest failed its audit twice: a mechanical index instead
  repaired?: string[]; // entries the audit dropped (never added) before freezing
  toc: TocRow[];
  decisions: Decision[];
  superseded: Change[];
  anchors: Anchor[];
  opened: Obligation[];
  closed: Closed[];
  windows: WindowSnap[];
  narrative: string;
  /** D1212: written from lines without what can be forgotten (core's forget.ts). Absent: from before; it goes when that is forgotten. */
  clean?: true;
}

/** Segments rolled up by concatenation (research/14 §5): nothing is re-summarized. */
export interface EpochDigest {
  v: 1;
  id: string; // E0001
  from: number;
  to: number;
  t0: string;
  t1: string;
  segments: string[];
  toc: TocRow[]; // one row per segment: its range, the union of its keys (capped), its gists joined
  decisions: Decision[]; // in force at the epoch's end, copied as written
  superseded: Change[]; // carried as one-liners
  retired: string[]; // decisions from before the epoch that it superseded
  anchors: Anchor[]; // the newest two per segment
  opened: Obligation[]; // opened inside the epoch and still open at its end
  closed: Closed[]; // obligations from before the epoch that it closed
  windows: WindowSnap[]; // every task seen, at its last state in the epoch
  clean?: true; // every segment in it is
}

export type AnyDigest = ({ kind: "segment" } & SegmentDigest) | ({ kind: "epoch" } & EpochDigest);

const CJK = /[぀-ヿ㐀-鿿豈-﫿가-힯]/g;
/** A rough token count: a CJK character is about one token, other text about four characters. */
export function estTokens(s: string): number {
  const cjk = s.match(CJK)?.length ?? 0;
  return Math.ceil(cjk + (s.length - cjk) / 4);
}

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
};
function day(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const range = (a: number, b: number) => (a === b ? `#${a}` : `#${a}–#${b}`);

function tocLines(toc: TocRow[]): string[] {
  return toc.map((r) => `- ${range(r.from, r.to)} ${r.gist}${r.keys.length ? ` · ${r.keys.join(", ")}` : ""}`);
}
function decisionLine(d: Decision): string {
  return `- ${d.id} ${d.text}${d.why ? ` (why: ${d.why})` : ""} #${d.at}${d.supersedes ? ` · replaces ${d.supersedes}` : ""}`;
}

/** One digest as text, in the fixed order. Empty sections say "(none)" (the digest is explicit). */
export function renderDigest(d: AnyDigest, open?: ReadonlySet<string>): string {
  const out: string[] = [];
  const head = d.kind === "epoch" ? `${d.id}: ${d.segments.length} earlier parts` : d.id;
  out.push(`## ${day(d.t0)} → ${day(d.t1)} · ${range(d.from, d.to)} · ${head}${d.kind === "segment" && d.degraded ? " · index only: search the Log for details" : ""}`);
  // Empty sections say so explicitly, on one line.
  const section = (title: string, lines: string[]) => (lines.length ? out.push(`${title}:`, ...lines) : out.push(`${title}: (none)`));
  section("Topics", tocLines(d.toc));
  section("Decisions", d.decisions.map(decisionLine));
  section("Changed (old → new)", d.superseded.map((c) => `- ${c.old} → ${c.new} #${c.at}`));
  section("The user's own words", d.anchors.map((a) => `- #${a.at} 「${a.quote}」`));
  // D1262: once a part is history, what it opened is said only while it stands.
  const opened = d.opened.filter((o) => !open || open.has(o.id)).map((o) => `- + ${o.id} ${o.who === "me" ? "you owe" : "waiting on the user"}: ${o.text} #${o.at}`);
  const closed = d.closed.map((c) => `- − ${c.id} settled #${c.at}`);
  section("Obligations", [...opened, ...closed]);
  section("Tasks at the end of this part", (d.windows ?? []).map((w) => `- ${w.taskId} "${w.title}" ${w.state} #${w.at}`));
  if (d.kind === "segment") out.push(`In short: ${d.narrative || "(none)"}`);
  else if (d.retired.length) out.push(`Replaced here: ${d.retired.join(", ")}`);
  return out.join("\n");
}

export interface Ledger {
  open: Obligation[];
  inForce: Decision[];
}

/**
 * The derived ledger: set arithmetic over every frozen digest, in order. The model never
 * touches it, and nothing open is dropped.
 */
export function computeLedger(digests: AnyDigest[]): Ledger {
  const open = new Map<string, Obligation>();
  const decisions = new Map<string, Decision>();
  for (const d of digests) {
    for (const o of d.opened) open.set(o.id, o);
    for (const c of d.closed) open.delete(c.id);
    for (const x of d.decisions) decisions.set(x.id, x);
    for (const x of d.decisions) if (x.supersedes) decisions.delete(x.supersedes);
    if (d.kind === "epoch") for (const id of d.retired) decisions.delete(id);
  }
  return { open: [...open.values()], inForce: [...decisions.values()] };
}

/**
 * D1262: what still stands, within `cap` tokens. What holds now and the person's rules are always
 * shown, whatever they take; then the newest of the rest, taps on a finished task's questions last. What is left out is said, with its count and
 * how to find it.
 */
export function renderLedger(l: StoodLedger, when: (seq: number) => string | undefined, cap = Infinity): string {
  const openLine = ({ item: o }: Stood<Obligation>) => {
    const t = when(o.at);
    return `- ${o.id} ${o.who === "me" ? "you owe" : "waiting on the user"}: ${o.text} #${o.at}${t ? ` (${t.slice(0, 10)})` : ""}`;
  };
  const madeLine = ({ item: d }: Stood<Decision>) => `- ${d.id} ${clip(d.text, 200)} #${d.at}`;
  const lines = [...l.open.map((x) => ({ x, open: true, at: x.item.at, text: openLine(x) })), ...l.inForce.map((x) => ({ x, open: false, at: x.item.at, text: madeLine(x) }))];
  const isFirst = (x: Stood<unknown>) => !!x.first; // the first to give way, so the last to be taken in
  let used = 0;
  const shown = new Set(lines.filter((n) => n.x.keep));
  for (const n of shown) used += estTokens(n.text) + 1;
  for (const n of lines.filter((n) => !n.x.keep).sort((a, b) => Number(isFirst(a.x)) - Number(isFirst(b.x)) || b.at - a.at)) {
    const size = estTokens(n.text) + 1;
    if (used + size > cap) break; // the newest go first: no older one takes the place of one that didn't fit
    used += size;
    shown.add(n);
  }
  const of = (open: boolean) => lines.filter((n) => n.open === open && shown.has(n)).map((n) => n.text);
  const left = (open: boolean) => lines.filter((n) => n.open === open && !shown.has(n)).length;
  const out: string[] = ["Still open as of the newest digest (the lines after it may have settled some):", ...(of(true).length ? of(true) : ["- (none)"])];
  if (left(true)) out.push(`- (${left(true)} older ones are not listed: nothing shows whether they are still open)`);
  out.push("Decisions in force:", ...(of(false).length ? of(false) : ["- (none)"]));
  const more = left(false);
  const taps = lines.filter((n) => !n.open && !shown.has(n) && isFirst(n.x)).length;
  if (more) out.push(`- (${more} more are not listed${taps ? `, ${taps} of them a tap on a question from a task now done` : ""}; any of them may still hold)`);
  if (left(true) || more) out.push("Asked about something that isn't here, look before you answer: log_search with its name finds what was said and decided.");
  return out.join("\n");
}

const MAX_EPOCH_KEYS = 24;

/** Rolls the given segments into one epoch: concatenation and set arithmetic, no model. */
export function rollUp(id: string, segs: SegmentDigest[]): EpochDigest {
  const ids = new Set<string>();
  const opened = new Map<string, Obligation>();
  const closedOutside: Closed[] = [];
  const decisions = new Map<string, Decision>();
  const retired: string[] = [];
  for (const s of segs) {
    for (const o of s.opened) (opened.set(o.id, o), ids.add(o.id));
    for (const c of s.closed) {
      if (opened.has(c.id)) opened.delete(c.id);
      else if (!ids.has(c.id)) closedOutside.push(c);
    }
    for (const d of s.decisions) decisions.set(d.id, d);
    for (const d of s.decisions) {
      if (!d.supersedes) continue;
      if (decisions.has(d.supersedes)) decisions.delete(d.supersedes);
      else retired.push(d.supersedes);
    }
  }
  return {
    v: 1,
    id,
    from: segs[0]!.from,
    to: segs[segs.length - 1]!.to,
    t0: segs[0]!.t0,
    t1: segs[segs.length - 1]!.t1,
    segments: segs.map((s) => s.id),
    toc: segs.map((s) => ({
      from: s.from,
      to: s.to,
      gist: clip(s.toc.map((r) => r.gist).join("; "), 400),
      keys: [...new Set(s.toc.flatMap((r) => r.keys))].slice(0, MAX_EPOCH_KEYS),
    })),
    decisions: [...decisions.values()],
    superseded: segs.flatMap((s) => s.superseded),
    retired,
    anchors: segs.flatMap((s) => s.anchors.slice(-2)),
    opened: [...opened.values()],
    closed: closedOutside,
    windows: [...new Map(segs.flatMap((s) => s.windows).map((w) => [w.taskId, w])).values()],
    ...(segs.every((s) => s.clean) ? { clean: true as const } : {}),
  };
}
