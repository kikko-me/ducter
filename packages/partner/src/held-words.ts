// D1262: the person's own words are never what gives way for room. While they fit they are shown exactly.
// Past that, the older long ones are made shorter once, by the model that writes the digests. It only
// shortens: it never says what kind of line one is, whether it still holds or was done. Neither a small
// model nor code can know that from the words, and a line filed as a rule was carried out again. So every
// line stays, in one list by day, and a short line is never touched. What deletes, sends, pays or publishes
// stays word for word, and where the shorter text lost a limit of theirs, their own words stand.
import { estTokens } from "./spine/digest.ts";
import { destructiveChoice } from "../../protocol/src/destructive.ts";
import { wordLine, type HeldLine, type WordLine } from "./your-words.ts";

export type { HeldLine };
/** One stretch of the person's lines, read once: the ones made shorter; the others stand as they are. */
export interface HeldBlock {
  from: number;
  to: number;
  held: HeldLine[];
}

/** Tokens of lines read at one go. */
export const HELD_BATCH = 5_000;
/** A line of at most this many tokens is left as it is. */
export const SHORT = 40;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const own = (l: WordLine) => clean(wordLine(l).slice(String(l.seq).length + 2));
/** A line that may be made shorter: a long one that deletes, sends, pays or publishes nothing. */
const mayShorten = (l: WordLine) => estTokens(wordLine(l)) > SHORT && !destructiveChoice(l.text) && !SENT.test(l.text);

export function heldPrompt(lines: readonly WordLine[]): string {
  return [
    `Below are lines one person said to their AI partner, each with its number. Write each one shorter, for the partner to read later in place of the line.`,
    `- Say what they said, in their language, as close to their own words as you can, as they would say it.
- Keep every request, rule, wish, permission, decision and fact in it, and what each is limited to: for whom, for which thing, from when, until when, how many times, except what. Keep names, numbers, paths and addresses.
- Leave out the rest: how they got there, thinking aloud, what they saw on the way, repeats, politeness, pasted logs, quotes. Write a note, not a rewording: most come out at a third of their length, a long one at one or two short sentences.
- Never make it wider, stronger or more certain than they said it. A request for one thing stays a request for that thing: never write it as a rule. Never say what kind of line it is, whether it still holds, or whether it was done.
- A line that can't be shorter without losing any of this: leave its number out.`,
    `LINES\n${lines.map((l) => wordLine(l)).join("\n")}`,
    `Answer with one JSON object and nothing else:\n{"lines":[{"n":12,"short":"…"},{"n":13,"short":"…"}]}`,
  ].join("\n\n");
}

/** The model's answer, by line, only for lines it was given. Throws when it isn't JSON. */
export function parseHeld(text: string, lines: readonly WordLine[]): Map<number, string> {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON object in the answer");
  const got = JSON.parse(text.slice(a, b + 1)) as { lines?: { n?: unknown; short?: unknown }[] };
  const known = new Set(lines.map((l) => l.seq));
  const out = new Map<number, string>();
  for (const x of Array.isArray(got.lines) ? got.lines : []) if (known.has(Number(x.n)) && typeof x.short === "string" && clean(x.short)) out.set(Number(x.n), clean(x.short));
  return out;
}

/** A stretch that couldn't be read: the model wasn't reached, or what it answered isn't one (its own words are never in this). */
export class CondenseError extends Error {
  constructor(readonly why: "call" | "answer", readonly lines: number, cause: unknown) {
    super(why === "call" ? "the older words weren't condensed: the model couldn't be asked" : "the older words weren't condensed: the answer couldn't be read", { cause });
  }
}

/** Reads one stretch. A line without a good shorter text stays word for word. */
export async function condense(lines: readonly WordLine[], ask: (prompt: string) => Promise<string>): Promise<HeldBlock> {
  const long = lines.filter(mayShorten);
  let short = new Map<number, string>();
  if (long.length) {
    const answer = await ask(heldPrompt(long)).catch((err) => Promise.reject(new CondenseError("call", lines.length, err)));
    try {
      short = parseHeld(answer, long);
    } catch (err) {
      throw new CondenseError("answer", lines.length, err);
    }
  }
  const held: HeldLine[] = [];
  for (const l of long) {
    const text = short.get(l.seq);
    if (text && estTokens(text) < estTokens(own(l)) && !lostLimit(l.text, text)) held.push({ at: l.seq, text });
  }
  return { from: lines[0]!.seq, to: lines.at(-1)!.seq, held };
}

/** Words that end or bound an order, in the languages they write in: read only to keep more of what they said, never to drop any. */
const LIMIT = /这次|这回|这一次|本次|今天|今晚|明天|本周|这周|暂时|暂且|先别|先不|直到|为止|之前|只在|只对|除了|仅限|除非|\b(?:once|this time|for now|today|tonight|tomorrow|this week|until|till|before|unless|except|only (?:for|in|on|this)|just (?:for|this)|temporar\w*)\b/gi;
/** It sends, pays or publishes something. */
const SENT = /发布|发版|发出|发给|发到|寄给|付款|支付|转账|打款|退款|下单|购买|合并|\b(?:send|post|publish|release|deploy|pay|transfer|refund|buy|purchase|merge|e-?mail)\b/i;
/** Whether their words set more limits than the shorter text still names. */
const lostLimit = (own: string, short: string) => (short.match(LIMIT)?.length ?? 0) < (own.match(LIMIT)?.length ?? 0);

/** The shorter texts, by line, and the last line that has been read. */
export function holding(blocks: readonly HeldBlock[]): { held: HeldLine[]; to: number } {
  return { held: blocks.flatMap((b) => b.held), to: blocks.at(-1)?.to ?? 0 };
}

/**
 * The next stretch to condense: none while everything not yet condensed fits `cap`; past it the oldest
 * lines, a batch at a time, until the exact ones are half of `cap`. So it happens now and then, not at
 * every message, and the newest words are always exact.
 */
export function dueToCondense(lines: readonly WordLine[], blocks: readonly HeldBlock[], cap: number, going: boolean): WordLine[] {
  const to = blocks.at(-1)?.to ?? 0;
  const rest = lines.filter((l) => l.seq > to);
  const size = (l: WordLine) => estTokens(wordLine(l)) + 1;
  let over = rest.reduce((n, l) => n + size(l), 0) - (going ? cap / 2 : cap);
  if (over <= 0) return [];
  if (!going) over += cap / 2;
  const out: WordLine[] = [];
  let used = 0;
  for (const l of rest) {
    if (out.length && (over <= 0 || used + size(l) > HELD_BATCH)) break;
    out.push(l);
    used += size(l);
    over -= size(l);
  }
  return out;
}
