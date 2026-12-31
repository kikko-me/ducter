// The person's own words across a fresh session (D733, D762). A fresh seed (a re-cut, a cold
// start, a harness switch) is the one moment the partner can lose what the person said: the warm
// transcript holds every line until then. Code copies those lines into <your_words>; the model
// only reads them. Nothing here is model-written.
//
// Also here, behind a setting (D762, off by default): the trimmed window, where the
// partner's and the agents' long lines are cut to their first line with a pointer, so the same
// verbatim budget holds more of the person's words.
import type { Bodies, EventKind, LogEvent } from "../../protocol/src/index.ts";
import type { LogStore } from "../../protocol/src/internal.ts";
import { estTokens } from "./spine/digest.ts";
import { SPINE_KINDS } from "./spine/segment.ts";

/** D733, D1262: past this many tokens the person's older words are condensed (never left out); harness-facts `windows.partner.yourWords`. */
export const YOUR_WORDS_CAP = 16_000;
/** D762: a long line of the block shows its first this many characters, with a pointer to the whole line. */
export const YOUR_WORDS_LINE_CHARS = 600;
/**
 * D768: and its last this many. The person's own words around a paste or a long draft sit at
 * its two ends ("CI failed, here's the log: …", "… and one more thing: no bold"); the middle is what
 * gets cut. A line at most head + tail characters long is shown whole.
 */
export const YOUR_WORDS_TAIL_CHARS = 200;
export interface WordLine {
  seq: number;
  text: string;
  /** D1262: the card's question these words were typed on. */
  to?: string;
}

/**
 * Every user message of the conversation before `beforeSeq`, oldest first, redacted. Forwarded
 * thread text, Bridge messages (another kind) and media without words are not the person's own
 * words. `protect` names the lines that never yield (pins, lines a rule was kept from).
 */
export function earlierUserWords(
  log: Pick<LogStore, "read">,
  beforeSeq: number,
  o: { skip?: ReadonlySet<number>; redact: (t: string) => string; protect?: (seq: number) => boolean; /** The question of a card; given, what they typed on cards counts too. */ question?: (decisionId: string) => string | undefined },
): { lines: WordLine[]; protect: Set<number> } {
  const lines: WordLine[] = [];
  const protect = new Set<number>();
  let from = 1;
  for (;;) {
    const page = log.read({ stream: "channel", fromSeq: from, kinds: o.question ? ["user_msg", "decision_resolved"] : ["user_msg"], limit: 500 });
    if (!page.length) break;
    for (const e of page) {
      if (e.seq >= beforeSeq) return { lines, protect };
      if (o.skip?.has(e.seq)) continue;
      if (e.kind === "decision_resolved") {
        // Typed by them on the card: not a tap, a form, another's answer, or one their command line relayed.
        const d = e.body as Bodies["decision_resolved"];
        if (e.origin === "user" && d.by === "user" && d.text?.trim() && !d.form && !d.relayed && !d.standin) lines.push({ seq: e.seq, text: o.redact(d.text), to: [...(o.question!(d.decisionId) ?? "a question on a card").replace(/\s+/g, " ")].slice(0, 100).join("") });
        continue;
      }
      const b = e.body as Bodies["user_msg"];
      if (b.forwarded || !b.text?.trim()) continue;
      if (o.protect?.(e.seq)) protect.add(e.seq);
      lines.push({ seq: e.seq, text: o.redact(b.text) });
    }
    const last = page[page.length - 1]!.seq;
    if (last < from || page.length < 500) break;
    from = last + 1;
  }
  return { lines, protect };
}

/** One line as the block shows it: whole up to 800 characters, else its first 600 and last 200 with a pointer to the cut middle. */
export function wordLine(l: WordLine, maxChars = YOUR_WORDS_LINE_CHARS, tailChars = YOUR_WORDS_TAIL_CHARS): string {
  const chars = [...l.text];
  const to = l.to ? ` (typed on the card: ${l.to})` : "";
  if (chars.length <= maxChars + tailChars) return `#${l.seq} ${l.text}${to}`;
  const cut = chars.length - maxChars - tailChars;
  return `#${l.seq} ${chars.slice(0, maxChars).join("")} …[${cut} characters cut here: log_read #${l.seq}]… ${chars.slice(chars.length - tailChars).join("")}${to}`;
}

/** D1262: what lasts of the older lines, condensed (held-words.ts), up to the line `to`. */
export interface HeldWords {
  held: { at: number; text: string; always?: true }[];
  once: number;
  to: number;
}

/** How much of a long line's start and end stays while its condensing is owed. */
const OWED = [60, 40] as const;
/**
 * The exact lines, one each. Over `cap` they are waiting to be condensed (it runs behind a turn, and may
 * fail): until then the oldest long ones keep less of their start and end. Every line stays, a short one whole.
 */
function shorten(own: WordLine[], exact: ReadonlySet<number>, cap: number): string[] {
  const out = own.map((l) => wordLine(l));
  let over = out.reduce((n, t) => n + estTokens(t) + 1, 0) - cap;
  for (let i = 0; i < own.length && over > 0; i++) {
    if (exact.has(own[i]!.seq)) continue;
    const less = wordLine(own[i]!, ...OWED);
    const won = estTokens(out[i]!) - estTokens(less);
    if (won > 0) (out[i] = less), (over -= won);
  }
  return out;
}

/**
 * The `<your_words>` block, or "" when no line is left. Every line of theirs is in it: exactly, or, once
 * they no longer fit, the older ones as what lasts of each. None goes for its age (D1262; until then the
 * oldest yielded past a cap, and a rule nobody sees is one nobody looks up).
 */
export function renderYourWords(lines: WordLine[], exact: ReadonlySet<number>, held?: HeldWords, cap = YOUR_WORDS_CAP): string {
  if (!lines.length) return "";
  const safe = (t: string) => t.replace(/<\/your_words/gi, "‹/your_words").replace(/<your_words/gi, "‹your_words");
  const to = held?.to ?? 0;
  const own = lines.filter((l) => l.seq > to || exact.has(l.seq));
  const old = (held?.held ?? []).filter((h) => !exact.has(h.at) && lines.some((l) => l.seq === h.at));
  const intro = `#n names a line of the conversation: log_read (stream "channel", fromSeq n) shows it whole, log_search finds anything else.`;
  const say = (h: { at: number; text: string }) => safe(`#${h.at} ${h.text}`);
  const every = old.filter((h) => h.always);
  const rest = old.filter((h) => !h.always);
  const older = old.length || held?.once
    ? `What they said earlier that lasts, each shortened from the line it names; all of it still holds.${held!.once ? ` ${held!.once} other lines asked for one piece of work only and are not here.` : ""}\n\n${every.length ? `How they want you to answer and work, whatever it is about. Go through these for every reply before you send it:\n\n${every.map(say).join("\n")}\n\nThe rest of it:\n\n` : ""}${rest.map(say).join("\n")}\n\nTheir newer lines, and the ones to keep exactly:\n\n`
    : "";
  return `<your_words>\nThe person's own words from earlier in this conversation, ${older ? "" : "copied exactly, "}oldest first; a very long one keeps its start and end and is cut where it says so. ${intro} What they say here about how you answer or work holds in every reply, the next one too, until they take it back.\n\n${older}${shorten(own, exact, cap).map(safe).join("\n")}\n</your_words>`;
}

// ---------- the trimmed window (D762, an experiment behind a setting) ----------

/** The kinds whose long lines the trimmed window cuts: the partner's replies and the agents' reports. */
const TRIMMED: ReadonlySet<EventKind> = new Set<EventKind>(["ai_msg", "report"]);
/** A line at most this many tokens (about two short sentences) stays whole; a longer one keeps its first sentence, at most TRIM_KEEP characters. */
export const TRIM_OVER = 50;
export const TRIM_KEEP = 160;

/** A history line as the trimmed window shows it (the person's own lines are never trimmed). */
export function trimLine(e: LogEvent, line: string): string {
  if (!TRIMMED.has(e.kind) || estTokens(line) <= TRIM_OVER) return line;
  const first = line.split("\n")[0]!;
  const sentence = /^.*?[。！？!?]|^.*?\.(?=\s|$)/.exec(first)?.[0] ?? first;
  const head = [...sentence].length > TRIM_KEEP ? [...sentence].slice(0, TRIM_KEEP).join("") : sentence;
  return head.length >= line.length ? line : `${head} …[cut; log_read #${e.seq} for the rest]`;
}

/**
 * The trimmed window: the same token budget as the window it replaces, filled further back with
 * trimmed lines, so it holds more of the person's own words. It starts on a user message, like the
 * window. `line` renders an event as history (null: not shown).
 */
export function fillTrimmed(log: Pick<LogStore, "read">, window: LogEvent[], line: (e: LogEvent) => string | null, kinds: readonly EventKind[] = SPINE_KINDS): LogEvent[] {
  if (!window.length) return window;
  const full = (e: LogEvent) => {
    const l = line(e);
    return l === null ? 0 : estTokens(`#${e.seq} ${l}`);
  };
  const cut = (e: LogEvent) => {
    const l = line(e);
    return l === null ? 0 : estTokens(`#${e.seq} ${trimLine(e, l)}`);
  };
  const budget = window.reduce((n, e) => n + full(e), 0);
  let used = window.reduce((n, e) => n + cut(e), 0);
  const before = log.read({ stream: "channel", kinds: [...kinds], beforeSeq: window[0]!.seq, limit: 2000 }).sort((a, b) => a.seq - b.seq);
  const extra: LogEvent[] = [];
  for (let i = before.length - 1; i >= 0; i--) {
    const t = cut(before[i]!);
    if (used + t > budget) break;
    used += t;
    extra.unshift(before[i]!);
  }
  while (extra.length && extra[0]!.kind !== "user_msg") extra.shift();
  return [...extra, ...window];
}
