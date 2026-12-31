// D1262: the person's own words are never what gives way for room. While they fit they are shown
// exactly. Past that, the older ones are condensed once by the model that writes the digests: what each
// line said that lasts, or that it asked for one piece of work only. A rule left out is broken from
// then on and nobody notices, so code holds the model to it: every line needs an answer, a line without
// one stays word for word, and what was called one piece of work is read a second time on its own.
// No line goes for its age or for a word in it.
import { estTokens } from "./spine/digest.ts";
import { wordLine, type WordLine } from "./your-words.ts";

/** What lasts of one line. */
export interface HeldLine {
  at: number;
  text: string;
  /** It says how the partner is to answer or work, whatever the work is: shown first. */
  always?: true;
}
/** One stretch of the person's lines, read once. */
export interface HeldBlock {
  from: number;
  to: number;
  held: HeldLine[];
  /** Lines that asked for one piece of work and nothing that lasts. */
  once: number[];
  /** Earlier lines that one of these takes back or replaces. */
  replaced: number[];
}
/** A line with what it answers, so "yes, always" can be read. */
export interface SaidLine extends WordLine {
  after?: string;
}

/** Tokens of lines read at one go. */
export const HELD_BATCH = 5_000;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export function heldPrompt(lines: readonly SaidLine[], held: readonly HeldLine[], again = false): string {
  return [
    `Below are lines one person said to their AI partner over the past weeks, each with its number. From now on the partner sees only what you write here. A rule you leave out is broken from then on, and nobody will notice why.`,
    again ? `These lines were first read as asking for one piece of work only. Look at each once more: is there anything in it that lasts?` : "",
    `For every line, one of two answers:
- keep: it says anything that lasts beyond the one piece of work it is about. A rule or a habit ("from now on", "not like that", "always ask me"), a preference about how things are said or done, a correction the partner should not need twice, a permission given or taken back, a goal or plan, a decision, a fact about them, their people, computers, accounts or projects. Write what lasts, short, in the language they used and as close to their own words as you can. Keep every condition, exception, name and number. Never make it stronger, wider or more certain than they said it; when a permission was for one time or until something, say so. Several things in one line: write them all.
  Add "always": true when it says how the partner is to answer or work every time, whatever the work is about (how replies look and sound, when to ask, when to stop). Not for one project, product or task.
- once: it only asks for one piece of work, answers a question about it, or says thanks, go on, hello.
Not sure: keep.
"(after: …)" is what the partner had just said: only there to understand the line, never something the person said.
When a line plainly takes back or changes something in WHAT THEY SAID BEFORE or in an earlier line here, write how it is now and give the old line's number in "replaces". A new rule beside an old one replaces nothing.`,
    held.length ? `WHAT THEY SAID BEFORE\n${held.map((h) => `#${h.at} ${h.text}`).join("\n")}` : "",
    `LINES\n${lines.map((l) => `${wordLine(l)}${l.after ? ` (after: ${l.after})` : ""}`).join("\n")}`,
    `Answer with one JSON object and nothing else, every line's number exactly once:
{"lines":[{"n":12,"keep":"…"},{"n":13,"keep":"…","always":true},{"n":15,"keep":"…","replaces":[12]},{"n":18,"once":true}]}`,
  ].filter(Boolean).join("\n\n");
}

interface Read {
  keep: Map<number, string>;
  always: Set<number>;
  once: Set<number>;
  replaced: Set<number>;
}
/** The model's answer, only what can be true of these lines. Throws when it isn't JSON. */
export function parseHeld(text: string, lines: readonly SaidLine[], before: ReadonlySet<number>): Read {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON object in the answer");
  const got = JSON.parse(text.slice(a, b + 1)) as { lines?: { n?: unknown; keep?: unknown; always?: unknown; once?: unknown; replaces?: unknown }[] };
  const known = new Map(lines.map((l) => [l.seq, l]));
  const r: Read = { keep: new Map(), always: new Set(), once: new Set(), replaced: new Set() };
  for (const x of Array.isArray(got.lines) ? got.lines : []) {
    const l = known.get(Number(x.n));
    if (!l) continue;
    const keep = typeof x.keep === "string" ? clean(x.keep) : "";
    if (keep) {
      r.keep.set(l.seq, keep);
      r.once.delete(l.seq);
      if (x.always === true) r.always.add(l.seq);
      // Only an earlier line can be replaced, and only by one that says how it is now.
      for (const n of Array.isArray(x.replaces) ? x.replaces.map(Number) : []) if (n < l.seq && (before.has(n) || known.has(n))) r.replaced.add(n);
    } else if (x.once === true && !r.keep.has(l.seq)) r.once.add(l.seq);
  }
  return r;
}

/** Reads one stretch: twice for what looked like one piece of work, and word for word where no answer came. */
export async function condense(lines: readonly SaidLine[], held: readonly HeldLine[], ask: (prompt: string) => Promise<string>): Promise<HeldBlock> {
  const before = new Set(held.map((h) => h.at));
  const first = parseHeld(await ask(heldPrompt(lines, held)), lines, before);
  const doubt = lines.filter((l) => first.once.has(l.seq));
  if (doubt.length) {
    const second = parseHeld(await ask(heldPrompt(doubt, [], true)), doubt, new Set());
    for (const l of doubt) {
      if (second.once.has(l.seq)) continue;
      first.once.delete(l.seq); // kept by the second read, or not answered by it
      const kept = second.keep.get(l.seq);
      if (kept) first.keep.set(l.seq, kept);
      if (second.always.has(l.seq)) first.always.add(l.seq);
    }
  }
  const shorter = (l: SaidLine): string => {
    const own = wordLine(l).slice(String(l.seq).length + 2);
    const kept = first.keep.get(l.seq);
    return kept && estTokens(kept) < estTokens(own) ? kept : clean(own); // never longer than what they said
  };
  return {
    from: lines[0]!.seq,
    to: lines.at(-1)!.seq,
    held: lines.filter((l) => !first.once.has(l.seq)).map((l) => ({ at: l.seq, text: shorter(l), ...(first.always.has(l.seq) ? { always: true as const } : {}) })),
    once: [...first.once],
    replaced: [...first.replaced],
  };
}

/** What still holds of the blocks: nothing replaced, and nothing whose line has left the Log. */
export function holding(blocks: readonly HeldBlock[], there: ReadonlySet<number>): { held: HeldLine[]; once: number; to: number } {
  const gone = new Set(blocks.flatMap((b) => b.replaced));
  return {
    held: blocks.flatMap((b) => b.held).filter((h) => there.has(h.at) && !gone.has(h.at)),
    once: blocks.reduce((n, b) => n + b.once.filter((s) => there.has(s)).length, 0),
    to: blocks.at(-1)?.to ?? 0,
  };
}

/**
 * The next stretch to condense: none while everything not yet condensed fits `cap`; past it the oldest
 * lines, a batch at a time, until the exact ones are half of `cap`. So it happens now and then, not at
 * every message, and the newest words are always exact.
 */
export function dueToCondense(lines: readonly SaidLine[], blocks: readonly HeldBlock[], cap: number, going: boolean): SaidLine[] {
  const to = blocks.at(-1)?.to ?? 0;
  const rest = lines.filter((l) => l.seq > to);
  const size = (l: SaidLine) => estTokens(wordLine(l)) + 1;
  let over = rest.reduce((n, l) => n + size(l), 0) - (going ? cap / 2 : cap);
  if (over <= 0) return [];
  if (!going) over += cap / 2;
  const out: SaidLine[] = [];
  let used = 0;
  for (const l of rest) {
    if (out.length && (over <= 0 || used + size(l) > HELD_BATCH)) break;
    out.push(l);
    used += size(l);
    over -= size(l);
  }
  return out;
}
