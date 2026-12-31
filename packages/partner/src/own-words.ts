// D1198 (design/one-work.md §3): the person's words that go with a task_open or a task_send, read from
// the Log by code, whole and as they said them. The partner never copies or retells them.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import type { LogStore } from "../../protocol/src/internal.ts";
import type { MarkedWords } from "../../protocol/src/marked-note.ts";
import { shareParts } from "../../protocol/src/share.ts";

const quoted = (s: string) => s.trim().split("\n").map((l) => `> ${l}`).join("\n");
const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

const quotesFor = (b: Bodies["user_msg"], task?: string) => {
  const ofTask = task !== undefined && (b.quotes ?? []).some((q) => q.taskIds?.includes(task));
  return (b.quotes ?? []).filter((q) => !ofTask || !q.taskIds?.length || q.taskIds.includes(task!));
};

/** One message's own words (with the lines they answered or quoted), and what in it is somebody else's. */
export function wordsOfMessage(b: Bodies["user_msg"], task?: string): { text: string; came: string[] } {
  if (b.forwarded || b.app?.ask) return { text: "", came: [b.text] };
  const came: string[] = [];
  let text = b.text;
  if (b.shared) {
    const p = shareParts(b.text, b.shared);
    text = p.note;
    if (p.thing) came.push(p.thing);
  }
  const outside = [b.externalQuote?.title, b.externalQuote?.text].filter((x) => x?.trim()).join("\n");
  if (outside) came.push(outside);
  // Several parts of the conversation quoted in one message, some about this task: a note on another task's stays that one's.
  const quotes = quotesFor(b, task);
  const parts = quotes.map((q) => [quoted(q.quote), q.note?.trim()].filter(Boolean).join("\n"));
  if (b.reply?.quote?.trim()) parts.unshift(quoted(b.reply.quote));
  // A quote alone, with none of their words, says nothing yet.
  if (!text.trim() && !quotes.some((q) => q.note?.trim())) return { text: "", came };
  return { text: [...parts, text.trim()].filter(Boolean).join("\n\n"), came };
}

/** Messages read in one turn, one of them a reply on this task's words: a reply on another task's is that one's. */
const repliesToOthers = (triggers: readonly LogEvent[], task?: string) => {
  const replyOf = (e: LogEvent) => (e.kind === "user_msg" ? ((e.body as Bodies["user_msg"]).reply?.taskIds ?? []) : []);
  const mine = task !== undefined && triggers.some((e) => replyOf(e).includes(task));
  return (e: LogEvent) => mine && replyOf(e).length > 0 && !replyOf(e).includes(task!);
};

/** Which of the turn's messages a task hears, and in which of them it hears words that may be another's: not in one cut to its own quotes. */
export function heardBy(triggers: readonly LogEvent[], task?: string): { said: number[]; open: number[] } {
  const anothers = repliesToOthers(triggers, task);
  const heard = triggers.filter((e) => e.kind === "user_msg" && e.origin === "user" && !anothers(e));
  const cut = (b: Bodies["user_msg"]) => {
    const mine = quotesFor(b, task);
    return mine.length < (b.quotes?.length ?? 0) && !b.text.trim() && mine.every((q) => q.taskIds?.length);
  };
  return { said: heard.map((e) => e.seq), open: heard.filter((e) => !cut(e.body as Bodies["user_msg"])).map((e) => e.seq) };
}

/** What the person said in the events a turn answers: their messages, and their press on a card of the partner's. */
export function turnWords(triggers: readonly LogEvent[], decision: (id: string) => Bodies["decision"] | undefined, message?: (seq: number) => LogEvent | undefined, task?: string): { words: MarkedWords[]; came: string[] } {
  const words: MarkedWords[] = [];
  const came: string[] = [];
  const has = new Set(triggers.map((e) => e.seq));
  const anothers = repliesToOthers(triggers, task);
  for (const e of triggers) {
    // A quick look that didn't settle it (D380): the question it was for is what the task is about.
    if (e.kind === "web_look") {
      const at = (e.body as Bodies["web_look"]).replyTo;
      const m = at !== undefined && !has.has(at) ? message?.(at) : undefined;
      const w = m?.origin === "user" ? wordsOfMessage(m.body as Bodies["user_msg"]) : undefined;
      if (w?.text) words.push({ text: w.text, at: m!.ts, earlier: true });
      continue;
    }
    if (e.origin !== "user") continue;
    if (e.kind === "user_msg") {
      if (anothers(e)) continue;
      const w = wordsOfMessage(e.body as Bodies["user_msg"], task);
      if (w.text) words.push({ text: w.text, at: e.ts });
      came.push(...w.came);
    } else if (e.kind === "decision_resolved") {
      const r = e.body as Bodies["decision_resolved"];
      const d = decision(r.decisionId);
      // A task's own question: its answer went to that task already. A reply typed as a message is above.
      if (!d || d.taskId || r.by !== "user" || (r.msgSeq !== undefined && has.has(r.msgSeq))) continue;
      const answer = r.option === "reply" ? r.text?.trim() : r.option === "go" ? (d.goLabel ?? "Go") : (d.holdLabel ?? "Hold");
      if (answer) words.push({ text: `${quoted(d.question)}\n\n${answer}`, at: e.ts, ...(r.option === "reply" ? {} : { tap: true as const }) });
    }
  }
  return { words, came };
}

/** How far back a message the partner points at is looked for. */
const LOOKBACK = 500;
export const EARLIER_MAX = 6;

export interface Earlier {
  words: MarkedWords[];
  /** Words no message of theirs has. */
  missing: string[];
  at?: number;
  /** D1266: words that several of their messages have, with those messages, newest first: the partner says which. */
  several: { named: string; fits: { seq: number; at: string; text: string }[] }[];
}

/**
 * The earlier messages this work rests on, each named by the words it begins with (or by `seq:`, when it was
 * asked which): found in the conversation and given whole, oldest first. One that several fit is given as none.
 */
export function namedEarlier(log: Pick<LogStore, "read" | "head">, stream: string, named: unknown, skip: ReadonlySet<number>): Earlier {
  const asked = (Array.isArray(named) ? named : typeof named === "string" ? [named] : []).filter((x): x is string => typeof x === "string" && !!flat(x)).slice(0, EARLIER_MAX);
  if (!asked.length) return { words: [], missing: [], several: [] };
  const msgs = log.read({ stream, beforeSeq: log.head() + 1, kinds: ["user_msg"], limit: LOOKBACK }).filter((e) => e.origin === "user").map((e) => ({ seq: e.seq, at: e.ts, text: wordsOfMessage(e.body as Bodies["user_msg"]).text }));
  const found = new Map<number, MarkedWords>();
  const missing: string[] = [];
  const several: Earlier["several"] = [];
  for (const q of asked) {
    // The model may end a start it copied with dots.
    const want = flat(q.replace(/(\.{3}|…)+\s*$/, "").replace(/^["“「]+|["”」]+$/g, ""));
    const by = /^seq:\s*(\d+)$/.exec(want)?.[1];
    const has = by ? msgs.filter((m) => m.seq === Number(by)) : want ? msgs.filter((m) => flat(m.text).includes(want)) : [];
    // The same words said twice are the same words: the newest, or the one that goes anyway.
    const apart = new Map<string, (typeof msgs)[number]>();
    for (const m of has) if (!apart.has(flat(m.text)) || !skip.has(apart.get(flat(m.text))!.seq)) apart.set(flat(m.text), m);
    const fits = [...apart.values()].filter((m) => !skip.has(m.seq)).sort((a, b) => a.seq - b.seq);
    if (!has.length) missing.push(q);
    else if (apart.size > 1 && fits.length) several.push({ named: q, fits: fits.slice(-5).reverse() });
    else for (const m of fits) found.set(m.seq, { text: m.text, at: m.at, earlier: true });
  }
  return { words: [...found].sort((a, b) => a[0] - b[0]).map((x) => x[1]), missing, several, ...(found.size ? { at: Math.max(...found.keys()) } : {}) };
}

/**
 * D1229: the person's newest word in a turn that may be about this task: where it is in the Log.
 * Their tap says which card it was: another task's card is about that one, and Hold or Leave it stopped asks for
 * nothing. What a message means is the model's to judge: any of theirs counts, except (`strict`) a reply on
 * another task's words, which has to be named.
 */
export function wordFor(triggers: readonly LogEvent[], decision: (id: string) => Bodies["decision"] | undefined, task?: string, strict = false): number | undefined {
  return triggers.findLast((e) => {
    if (e.seq <= 0 || e.origin !== "user") return false;
    if (e.kind === "user_msg") {
      const b = e.body as Bodies["user_msg"];
      if (b.forwarded || b.app?.ask) return false;
      const on = b.reply?.taskIds ?? [];
      return !strict || !task || !on.length || on.includes(task);
    }
    if (e.kind !== "decision_resolved") return false;
    const r = e.body as Bodies["decision_resolved"];
    const about = decision(r.decisionId)?.taskId;
    return r.by === "user" && r.option !== "hold" && (!task || !about || about === task);
  })?.seq;
}
