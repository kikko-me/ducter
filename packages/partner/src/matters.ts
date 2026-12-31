// D1266 (design/context.md): one turn often holds several separate things: two messages of the person's, a
// result of one task and a question about another. Each is a matter with a letter. The letter stands before its
// lines, the partner's messages begin with it ([[A]]), and a task opened or sent to names it: whose words go
// where is said, never guessed. When it isn't said, the call or the message comes back once; nothing is
// given to everybody "to be safe", and nothing falls to the newest.
//
// What makes two lines one matter is a record: the ask their tasks go back to (cause.ts), never their words.
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";

export interface Matter {
  id: string;
  events: LogEvent[];
  /** The tasks its news is about. */
  tasks: string[];
  /** The person's messages in it. */
  said: number[];
  /** It holds words of the person's: a message, or an answer to a card of the partner's own. */
  theirs: boolean;
}

export interface MatterFacts {
  /** What a task goes back to, by record: the messages, the round or the hand-over it came from. Two that share one are one ask. */
  asksOf(taskId: string): string[];
  /** The task a card asked for, when it was a task's. */
  taskOfCard(decisionId: string): string | undefined;
}

export const letterAt = (n: number): string => (n >= 26 ? letterAt(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));

const tasksOf = (e: LogEvent, f: MatterFacts): string[] => {
  const b = e.body as { taskId?: unknown; decisionId?: unknown };
  if (e.kind === "decision_resolved") return ((t) => (t ? [t] : []))(f.taskOfCard(String(b.decisionId)));
  return typeof b.taskId === "string" && b.taskId ? [b.taskId] : [];
};

/** The turn's matters, in the order they came, the person's own first; `from`: how many letters are taken. */
export function mattersOf(batch: readonly LogEvent[], f: MatterFacts, from = 0): Matter[] {
  const root = new Map<string, string>();
  const find = (k: string): string => ((p) => (p === undefined || p === k ? k : find(p)))(root.get(k));
  const joined = (keys: readonly string[]): string => {
    for (const k of keys.slice(1)) root.set(find(k), find(keys[0]!));
    return keys[0]!;
  };
  const keyed: { e: LogEvent; key: string; tasks: string[] }[] = [];
  for (const e of batch) {
    if (e.seq < 0) continue; // Ducter's own question about the last turn
    if (e.kind === "user_msg") {
      const b = e.body as Bodies["user_msg"];
      // A reply on one task's words is about that task's ask; one that quotes several says nothing.
      const on = [...new Set([...(b.reply?.taskIds ?? []), ...(b.quotes ?? []).flatMap((q) => q.taskIds ?? [])])];
      keyed.push({ e, key: joined([`said:${e.seq}`, ...(on.length === 1 ? f.asksOf(on[0]!) : [])]), tasks: [] });
      continue;
    }
    const tasks = tasksOf(e, f);
    const b = e.body as { replyTo?: unknown };
    const key = tasks.length ? joined(f.asksOf(tasks[0]!)) : e.kind === "web_look" && typeof b.replyTo === "number" ? `said:${b.replyTo}` : `${e.kind}:${e.seq}`;
    keyed.push({ e, key, tasks });
  }
  const by = new Map<string, Omit<Matter, "id">>();
  for (const { e, key, tasks } of keyed) {
    const k = find(key);
    const m = by.get(k) ?? { events: [], tasks: [], said: [], theirs: false };
    by.set(k, m);
    m.events.push(e);
    for (const t of tasks) if (!m.tasks.includes(t)) m.tasks.push(t);
    if (e.origin !== "user") continue;
    if (e.kind === "user_msg") m.said.push(e.seq);
    if (e.kind === "user_msg" || (e.kind === "decision_resolved" && !tasks.length)) m.theirs = true;
  }
  return [...by.values()].sort((a, b) => Number(b.theirs) - Number(a.theirs)).map((m, i) => ({ id: letterAt(from + i), ...m }));
}

/** The letters a call names, as the turn has them; `unknown`: named, and there is none. */
export function namedMatters(v: unknown, matters: readonly Matter[]): { ids: string[]; unknown: string[] } {
  const asked = (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,]+/) : []).filter((x): x is string => typeof x === "string").map((x) => x.replace(/[[\]\s]/g, "").toUpperCase()).filter(Boolean);
  const has = new Set(matters.map((m) => m.id));
  return { ids: [...new Set(asked.filter((x) => has.has(x)))], unknown: asked.filter((x) => !has.has(x)) };
}

export interface Part {
  /** Which matters it says it is about; none: it says nothing. */
  ids: string[];
  text: string;
}

const MARKS = /(?:\[\[\s*[A-Z]{1,2}(?:[\s,&+]+[A-Z]{1,2})*\s*\]\][ \t]*)+/g;

/** What the partner wrote, apart by its marks: one part a matter, the person's own first, a paragraph said twice said once. */
export function partsOf(text: string, matters: readonly Matter[]): Part[] {
  const has = new Set(matters.map((m) => m.id));
  const cuts: { at: number; end: number; ids: string[] }[] = [];
  for (const m of text.matchAll(MARKS)) {
    const ids = [...new Set([...m[0].matchAll(/[A-Z]{1,2}/g)].map((x) => x[0]))];
    // One this turn hasn't, at the head of a line, is a mark too (an older turn's), and says nothing; inside a line it is their text.
    const known = ids.every((x) => has.has(x));
    if (known || /(^|\n)[ \t]*$/.test(text.slice(0, m.index))) cuts.push({ at: m.index, end: m.index + m[0].length, ids: known ? ids : [] });
  }
  const raw: Part[] = [];
  const lead = text.slice(0, cuts[0]?.at ?? text.length).trim();
  if (lead) raw.push({ ids: [], text: lead });
  cuts.forEach((c, i) => ((t) => t && raw.push({ ids: c.ids, text: t }))(text.slice(c.end, cuts[i + 1]?.at ?? text.length).trim()));
  const out: Part[] = [];
  for (const p of raw) {
    const same = out.find((x) => x.ids.join() === p.ids.join());
    if (same) same.text = `${same.text}\n\n${p.text}`;
    else out.push({ ...p });
  }
  const theirs = (p: Part) => p.ids.some((id) => matters.find((m) => m.id === id)?.theirs);
  return out.map((p) => ({ ...p, text: saidOnce(p.text) })).sort((a, b) => Number(theirs(b)) - Number(theirs(a)));
}

/** A paragraph that an earlier one of the same text holds already, all but word for word, goes. Short lines, lists, tables and code stay. */
export function saidOnce(text: string): string {
  if (/^\s*(```|~~~)/m.test(text)) return text;
  const pairs = (s: string) => ((t) => new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2))))([...s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")].join(""));
  const kept: { text: string; pairs: Set<string> }[] = [];
  for (const p of text.split(/\n{2,}/)) {
    const mine = pairs(p);
    const again = mine.size >= 25 && !/^\s*([|>#-]|\d+[.)])/.test(p) && kept.some((k) => [...mine].filter((x) => k.pairs.has(x)).length >= mine.size * 0.95);
    if (!again) kept.push({ text: p, pairs: mine });
  }
  return kept.map((k) => k.text).join("\n\n");
}

/**
 * Whether a message, or a call, that names these is about one matter: one, or the partner's word that messages
 * of theirs are one ask, or that a message asks about this very news. News of two asks never is.
 */
export const oneMatter = (ids: readonly string[], matters: readonly Matter[]): boolean => ids.length === 1 || (ids.length > 1 && ids.filter((id) => !matters.find((m) => m.id === id)?.theirs).length < 2);

/** Model-visible: what the turn holds, after its lines. */
export function mattersLine(matters: readonly Matter[]): string {
  const a = matters[0]!.id;
  return `[matters] This turn holds ${matters.length} separate things, ${matters.map((m) => m.id).join(", ")}, each marked where it begins. Say each in a message of its own that begins with its mark, like [[${a}]], theirs first, and nothing of one in another's; nothing to say about one: leave it out. [[${a} ${matters[1]!.id}]] only when two messages of theirs are plainly one ask, or theirs asks about that very news.${matters.some((m) => m.theirs) ? " task_open, task_send and web_look name in `for` the ones they are for." : ""}`;
}

const WHOLE = Symbol("whole");
/** The turn itself, from the turn as one matter sees it. */
export const wholeOf = <T extends object | null | undefined>(t: T): T => (t ? ((t as { [WHOLE]?: T })[WHOLE] ?? t) : t);
/** The turn as one matter sees it: `own` is the matter's, everything else is the turn's, read and written there. */
export function viewOf<T extends object>(whole: T, own: Partial<T>): T {
  return new Proxy(whole, {
    get: (b, k) => (k === WHOLE ? b : Reflect.get(k in own ? own : b, k)),
    set: (b, k, v) => Reflect.set(k in own ? own : b, k, v),
  });
}
