// D1198 (design/one-work.md §3): the person's words that go with a task_open or a task_send, read from
// the Log by code, whole and as they said them. The partner never copies or retells them.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import type { LogStore } from "../../protocol/src/internal.ts";
import type { MarkedWords } from "../../protocol/src/marked-note.ts";
import { shareParts } from "../../protocol/src/share.ts";

const quoted = (s: string) => s.trim().split("\n").map((l) => `> ${l}`).join("\n");
const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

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
  const ofTask = task !== undefined && (b.quotes ?? []).some((q) => q.taskIds?.includes(task));
  const quotes = (b.quotes ?? []).filter((q) => !ofTask || !q.taskIds?.length || q.taskIds.includes(task!));
  const parts = quotes.map((q) => [quoted(q.quote), q.note?.trim()].filter(Boolean).join("\n"));
  if (b.reply?.quote?.trim()) parts.unshift(quoted(b.reply.quote));
  // A quote alone, with none of their words, says nothing yet.
  if (!text.trim() && !quotes.some((q) => q.note?.trim())) return { text: "", came };
  return { text: [...parts, text.trim()].filter(Boolean).join("\n\n"), came };
}

/** What the person said in the events a turn answers: their messages, and their press on a card of the partner's. */
export function turnWords(triggers: readonly LogEvent[], decision: (id: string) => Bodies["decision"] | undefined, message?: (seq: number) => LogEvent | undefined, task?: string): { words: MarkedWords[]; came: string[] } {
  const words: MarkedWords[] = [];
  const came: string[] = [];
  const has = new Set(triggers.map((e) => e.seq));
  // Messages read in one turn, one of them a reply on this task's words: a reply on another task's is that one's.
  const replyOf = (e: LogEvent) => (e.kind === "user_msg" ? ((e.body as Bodies["user_msg"]).reply?.taskIds ?? []) : []);
  const mine = task !== undefined && triggers.some((e) => replyOf(e).includes(task));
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
      if (mine && replyOf(e).length && !replyOf(e).includes(task!)) continue;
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

/**
 * D1266: messages read in one turn may be about different work. The ones the lines handed to this task
 * were copied from are its own; when a line is in none of them, all go with it, as nothing says which.
 */
export function messagesOf(triggers: readonly LogEvent[], lines: readonly string[], has: (line: string, text: string) => boolean): readonly LogEvent[] {
  const msgs = triggers.filter((e) => e.kind === "user_msg" && e.origin === "user");
  if (msgs.length < 2 || !lines.length) return triggers;
  const from = new Set<LogEvent>();
  for (const l of lines) {
    const m = msgs.filter((e) => has(l, wordsOfMessage(e.body as Bodies["user_msg"]).text));
    if (!m.length) return triggers;
    for (const e of m) from.add(e);
  }
  return triggers.filter((e) => !msgs.includes(e) || from.has(e));
}

/** How far back a message the partner points at is looked for. */
const LOOKBACK = 500;
export const EARLIER_MAX = 6;

/**
 * The earlier messages this work rests on, each named by some words copied from it: found in the
 * conversation and given whole, oldest first. `missing`: words no message of theirs has.
 */
export function namedEarlier(log: Pick<LogStore, "read" | "head">, stream: string, named: unknown, skip: ReadonlySet<number>): { words: MarkedWords[]; missing: string[]; at?: number } {
  const asked = (Array.isArray(named) ? named : typeof named === "string" ? [named] : []).filter((x): x is string => typeof x === "string" && !!flat(x)).slice(0, EARLIER_MAX);
  if (!asked.length) return { words: [], missing: [] };
  const msgs = log.read({ stream, beforeSeq: log.head() + 1, kinds: ["user_msg"], limit: LOOKBACK }).filter((e) => e.origin === "user");
  const found = new Map<number, MarkedWords>();
  const missing: string[] = [];
  for (const q of asked) {
    // The model may end a start it copied with dots.
    const want = flat(q.replace(/(\.{3}|…)+\s*$/, "").replace(/^["“「]+|["”」]+$/g, ""));
    const e = want ? msgs.findLast((x) => flat(wordsOfMessage(x.body as Bodies["user_msg"]).text).includes(want)) : undefined;
    if (!e) missing.push(q);
    else if (!skip.has(e.seq)) found.set(e.seq, { text: wordsOfMessage(e.body as Bodies["user_msg"]).text, at: e.ts, earlier: true });
  }
  return { words: [...found].sort((a, b) => a[0] - b[0]).map((x) => x[1]), missing, ...(found.size ? { at: Math.max(...found.keys()) } : {}) };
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
