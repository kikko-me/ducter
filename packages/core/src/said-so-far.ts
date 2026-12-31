// D1192: the work is held to what the person has said, not to the first brief. One reading of a task's
// Log answers what they have said about it that still holds: their own words in the task, what their
// partner passed on to it, and what was added to the Auto it runs in. Newest first, with when, and told
// apart by facts, never by phrases: who wrote each and whether it was passed on for one time only.
// Every place that says to an agent (or a judge of its work) what the work is to be reads this: a
// round's wake, what follows a compaction, a new session, a move, the goal's judge, the fresh look.
// It holds nothing of its own, so a restart or an Auto made later reads the same.
//
// D1220: what still holds is kept, not what is newest. On hel the person's standing wants for an app's
// look fell off a list of the newest 6,000 characters, pushed out by later "how is it going?"s, answers
// used up and the partner's own notes. Each message is read once as it comes (holds.ts): which pieces of
// it the work is held to from here on, and which earlier ones it changes. Those pieces stay, word for
// word, however old; the newest few messages are there whatever they are; a message nobody could read
// counts as holding. The partner's notes have a small room of their own.
import { createHash } from "node:crypto";
import { fill, words, type AgreedMark, type Bodies, type KeepBody, type LangTag, type LogEvent, type MediaRef } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { readMarks } from "@ducter/protocol/src/marked-note.ts";
import { cutAt, endsOf, ownSentences, sentencesOf } from "./holds-ask.ts";

/** The person's answer on a card, which Ducter carries to its task. D1254: what a default took goes the same way (it is kept and accounted for alike), as a result: nobody said it. */
export const isAnswer = (raw: unknown): boolean => ((r) => r?.answer === true && r.cause !== "result")(raw as { answer?: unknown; cause?: unknown } | undefined);

/** Somebody's own words to a task (typed there, or passed on by the partner in the conversation): every other input is Ducter's, or another task's. */
export const saidBySomeone = (b: Bodies["task_event"]) => b.role === "user" && (b.from === "user" || (b.from === "partner" && (!!b.conversation || isAnswer(b.raw))));

export interface SaidWord {
  /** Where it is in the Log, and the task it was said to: each word points at its own place, so several tasks' can be read as one. */
  seq: number;
  taskId: string;
  at: string;
  text: string;
  /** The person's own words; else passed on for them (their partner, a rule taken on a card), which gives no permission. */
  own: boolean;
  /** For one time only, as the one who passed it on said; here only while that turn of work goes on. */
  once?: true;
  /** D1198: the partner's own note beside their words: what it knew, never something the person asked. */
  note?: true;
  /** From the Auto it runs in, which is no stream a task can read: never shortened. */
  keep?: true;
  /** The Auto it runs in holds the same words: nothing said to the task alone ends them. */
  held?: true;
  /** D1220: what of it still holds, as it was read when it came ([]: it was over once done). Absent: not read, so all of it does. */
  pieces?: Piece[];
  /** Pieces that held until something they said later changed them, with when that was said. */
  changed?: (Piece & { by: string })[];
  /** Said to their own agent outside Ducter, in their terminal or in a conversation brought in: on the record since the task took it over. */
  outside?: true;
  /** The earlier pieces it put an end to, as it was read. */
  over?: { word: string; part: number }[];
  /** The earlier pieces it may put an end to: two readings of it didn't agree (holds-ask.ts), and they hold. */
  maybe?: { word: string; part: number }[];
  /** It came from 说好的 / What we agreed, the page (agreed.ts). */
  agreed?: AgreedMark;
  /** Said about one thing of the work's list: its name, which stands above the words as a quoted line. */
  thing?: string;
  /** The words the work was opened with. */
  opening?: true;
  /** Pictures that came with it. */
  pictures?: MediaRef[];
  /** A note whose step is done, and whose words don't hold either: nothing left to help with. */
  spent?: true;
}

/** One stretch of a message that holds: its place among that message's, and the words themselves. */
export interface Piece {
  part: number;
  text: string;
}

/** A message by its own words, so the same words by two doors are one. */
export const wordId = (text: string) => createHash("sha256").update(flat(text)).digest("hex").slice(0, 12);

/** What each message was read as (the newest reading of each), and which pieces a later message changed. */
function readingsOf(log: Pick<LogStore, "read">, taskId: string) {
  const of = new Map<string, Bodies["said_read"]>();
  const over = new Map<string, { at: string; by: string }[]>();
  for (const e of log.read({ stream: `task:${taskId}`, kinds: ["said_read"], limit: ALL })) {
    const b = e.body as Bodies["said_read"];
    of.set(b.word, b);
    for (const o of b.over ?? []) over.set(`${o.word}:${o.part}`, [...(over.get(`${o.word}:${o.part}`) ?? []), { at: b.at, by: b.word }]);
  }
  return { of, over };
}

const ALL = Number.MAX_SAFE_INTEGER;
const second = (at: string) => Math.floor(Date.parse(at) / 1000) || 0;
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
export const partsOf = (said: string) => said.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);

/** The brief a task opened with, and when (D120: a later task_open may carry it). */
export function openingOf(log: Pick<LogStore, "read">, taskId: string): { text: string; at: string } | undefined {
  const opens = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 20 });
  const e = opens.find((x) => (x.body as Bodies["task_open"]).brief?.trim());
  return e ? { text: (e.body as Bodies["task_open"]).brief.trim(), at: opens[0]!.ts } : undefined;
}

/** Of what a task was opened with, the person's own words: what the partner put in as theirs, what they typed themself, never a retelling. */
export function openingWords(log: Pick<LogStore, "read">, taskId: string): SaidWord[] {
  const e = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 20 }).find((x) => (x.body as Bodies["task_open"]).brief?.trim());
  if (!e) return [];
  const b = e.body as Bodies["task_open"];
  const marked = readMarks(b.brief)?.words.filter((w) => !w.tap);
  const own = marked ?? (b.own?.trim() ? [{ text: b.own.trim(), at: undefined }] : []);
  return own.map((w) => ({ seq: e.seq, taskId, at: w.at ?? e.ts, text: w.text, own: true, opening: true as const }));
}

export interface KeepPart {
  text: string;
  at: string;
  seq: number;
  own: boolean;
  /** Only the brief its task opened with: how the work began, never something said later. */
  began?: true;
  /** A rule Ducter wrote and the person took on a card. */
  suggested?: true;
}

/** Every word an Auto holds now (its words by paragraph, when it speaks, its limits), with when it came in and by whose hand, from its own record. */
export function wordsOfKeep(log: Pick<LogStore, "read">, k: KeepBody): Map<string, KeepPart> {
  const opening = k.from.kind === "loop" ? openingOf(log, k.from.taskId) : undefined;
  const came = new Map<string, KeepPart>();
  let first = true;
  let fresh: KeepPart[] = [];
  for (const e of log.read({ stream: `keep:${k.keepId}`, kinds: ["keep", "keep_edit"], limit: ALL })) {
    if (e.kind === "keep_edit") {
      const b = e.body as Bodies["keep_edit"];
      if (b.edits.some((x) => x.field === "said")) for (const p of fresh) p.own = b.by === "you";
      fresh = [];
      continue;
    }
    const b = e.body as KeepBody;
    const now = [...partsOf(b.said ?? ""), b.speaks?.trim(), b.limits?.trim()].filter((t): t is string => !!t);
    for (const t of came.keys()) if (!now.includes(t)) came.delete(t);
    for (const text of now) {
      if (came.has(text)) continue;
      const began = first && !!opening && flat(opening.text).includes(flat(text));
      const p: KeepPart = { text, seq: e.seq, at: began ? opening!.at : first ? k.createdAt : e.ts, own: false, ...(began ? { began: true as const } : {}) };
      came.set(text, p);
      if (!first) fresh.push(p);
    }
    first = false;
  }
  // A rule Ducter wrote and the person took on a card is not their own words.
  const taken = new Set(log.read({ stream: "channel", kinds: ["decision"], has: ["keep"], limit: ALL }).flatMap((e) => (((d) => (d?.ask === "rule" && d.id === k.keepId && d.rule ? [d.rule.trim()] : []))((e.body as Bodies["decision"]).keep))));
  for (const p of came.values()) if (taken.has(p.text)) (p.own = false), (p.suggested = true);
  return came;
}
/** An Auto's own words, in their order. */
export function partsOfKeep(log: Pick<LogStore, "read">, k: KeepBody): KeepPart[] {
  const came = wordsOfKeep(log, k);
  return partsOf(k.said).map((text) => came.get(text) ?? { text, at: k.createdAt, seq: 0, own: false });
}

/**
 * What an Auto began with and no longer says, line by line: those lines stand in the opening brief for good, so
 * a session that goes by the brief has to be told each one is out, or it goes on with a permission taken back.
 */
export function goneOfOpening(log: Pick<LogStore, "read">, k: KeepBody): string[] {
  const opening = k.from.kind === "loop" && !k.spec ? openingOf(log, k.from.taskId) : undefined;
  const first = opening && log.read({ stream: `keep:${k.keepId}`, kinds: ["keep"], limit: ALL })[0];
  if (!first) return [];
  const linesOf = (t: string) => t.split("\n").map(flat).filter(Boolean);
  const began = partsOf((first.body as KeepBody).said ?? "").filter((t) => flat(opening.text).includes(flat(t)));
  const now = flat(k.said);
  return [...new Set(began.flatMap(linesOf))].filter((t) => !now.includes(t));
}

/**
 * Words read in any order, from one task or several, as one record: newest first, the same words by two
 * doors said once. By when they were said (D1198): words the partner passes on reach the task after
 * newer ones that went straight to it, and an earlier message it cites is no newer for being cited.
 */
export function newestFirst(words: SaidWord[]): SaidWord[] {
  const kept = new Map<string, SaidWord>();
  for (const w of [...words].sort((a, b) => second(b.at) - second(a.at) || b.seq - a.seq)) {
    const same = kept.get(flat(w.text));
    if (same && !same.keep && (w.keep || w.held)) same.held = true;
    if (same) (same.own ||= w.own), w.note || delete same.note, w.pictures && (same.pictures ??= w.pictures); // the newest stands, and the person's own mark is kept
    else kept.set(flat(w.text), { ...w });
  }
  return [...kept.values()];
}

/** Its turn of work ended after `seq`: it reported, or it rests or is over. */
function endedAfter(events: LogEvent[], seq: number, before: number): boolean {
  return events.some((e) => e.seq > seq && e.seq < before && (e.kind === "report" ? (e.body as Bodies["report"]).state !== "progress" : e.kind === "task_state" && !["working", "queued"].includes((e.body as Bodies["task_state"]).attention)));
}

/**
 * What the person has said about this task since it opened and that still holds, newest first.
 * `keeps`: the Autos it runs or ran in. `atReport`: for a reader of the report that just came: what
 * was asked for that one turn still counts there.
 */
export function saidSoFar(log: Pick<LogStore, "read">, taskId: string, keeps: KeepBody[] = [], o: { atReport?: boolean; /** The words it was opened with too: the page of a work with a list starts with them. */ opening?: boolean } = {}): SaidWord[] {
  const stream = `task:${taskId}`;
  const out: SaidWord[] = [];
  let turns: LogEvent[] | undefined;
  // D1194: words that came here by mistake, as the person said.
  const notHere = new Set(log.read({ stream, kinds: ["task_event"], text: '"notHere"', limit: ALL }).map((e) => ((e.body as Bodies["task_event"]).raw as { notHere?: string } | undefined)?.notHere));
  for (const e of log.read({ stream, kinds: ["task_event"], text: '"role":"user"', limit: ALL })) {
    const b = e.body as Bodies["task_event"];
    if (b.clientId && notHere.has(b.clientId)) continue;
    // The line keeps the first 16K for a page to show; the rest of a longer one is beside it.
    const text = ((b.raw as { whole?: string } | undefined)?.whole ?? b.text)?.trim();
    // A command to the agent (/compact) is no word about the work.
    if (b.role !== "user" || !text || /^\/\S+$/.test(text)) continue;
    const own = b.from === "user";
    // Passed on by the partner in the conversation, or their words in the Auto's chat thread. Every
    // other partner input is a wake, a try or news: Ducter's.
    if (!own && !(b.from === "partner" && (b.conversation || isAnswer(b.raw)))) continue;
    if (b.once) {
      turns ??= log.read({ stream, kinds: ["report", "task_state"], limit: ALL });
      const last = o.atReport ? turns.findLast((x) => x.kind === "report")?.seq : undefined;
      if (endedAfter(turns, e.seq, last ?? ALL)) continue;
    }
    const at = b.at ?? e.ts;
    const pictures = b.media?.filter((m) => m.type.startsWith("image/"));
    const once = { ...(b.once ? { once: true as const } : {}), ...(pictures?.length ? { pictures } : {}), ...((b.raw as { outside?: unknown } | undefined)?.outside || e.origin === "import" ? { outside: true as const } : {}), ...((a) => (a ? { agreed: a } : {}))((b.raw as { agreed?: AgreedMark } | undefined)?.agreed), ...((x) => (typeof x === "string" ? { thing: x } : {}))((b.raw as { thing?: unknown } | undefined)?.thing) };
    // D1198: a text of the partner's that keeps the two voices apart is read as the two.
    const m = own || !b.conversation ? undefined : readMarks(text);
    if (m) {
      const note = [m.note, m.rest].filter(Boolean).join("\n\n");
      for (const w of [...m.words].reverse()) out.push({ seq: e.seq, taskId, at: w.at ?? at, text: w.text, own: true, ...once });
      if (note) out.push({ seq: e.seq, taskId, at, text: note, own: false, note: true, ...once });
      continue;
    }
    out.push({ seq: e.seq, taskId, at, text, own, ...once });
  }
  // A file's words are the Auto's rules, said as they are; they were not said to this task.
  for (const k of keeps) if (!k.spec) for (const p of partsOfKeep(log, k)) if (!p.began) out.push({ seq: p.seq, taskId, at: p.at, text: p.text, own: p.own, keep: true });
  if (o.opening) out.push(...openingWords(log, taskId));
  const all = newestFirst(out);
  const { of, over } = readingsOf(log, taskId);
  // D1194: words taken back (they were meant for another task) end nothing any more.
  const there = new Set(of.size ? all.flatMap((w) => (w.note ? [] : [wordId(w.text)])) : []);
  if (of.size)
    for (const w of all) {
      const r = w.note || w.keep || w.held ? undefined : of.get(wordId(w.text));
      // Said again since it was read: what it is now is not known yet.
      if (!r || second(w.at) > second(r.at)) continue;
      const changed: NonNullable<SaidWord["changed"]> = [];
      w.pieces = r.holds
        .map(([a, b], part) => ({ part, text: w.text.slice(a, b) }))
        .filter((x) => {
          const by = over.get(`${r.word}:${x.part}`)?.findLast((o) => there.has(o.by))?.at;
          // Said again after that, it holds again.
          if (!by || second(by) < second(w.at)) return true;
          changed.push({ ...x, by });
          return false;
        });
      if (changed.length) w.changed = changed;
      if (r.over?.length) w.over = r.over;
      if (r.maybe?.length) w.maybe = r.maybe;
    }
  const shown = new Set([...whole(all)].map((w) => w.seq));
  for (const w of all) {
    if (!w.note || all.some((x) => !x.note && x.seq === w.seq && (shown.has(x.seq) || !x.pieces || x.pieces.length))) continue;
    turns ??= log.read({ stream, kinds: ["report", "task_state"], limit: ALL });
    if (endedAfter(turns, w.seq, ALL)) w.spent = true;
  }
  return all;
}

/** The newest few messages are there whatever they are: what was just asked is on its way. */
const NEWEST = 3;
const whole = (said: SaidWord[]) => new Set(said.filter((x) => !x.note && !x.keep).slice(0, NEWEST));

/**
 * What of the record the work is held to now, newest first: the newest few whole, and of the others what
 * still holds, in their own words with a mark where something between is left out. `notes`: and the
 * partner's own that still help.
 */
export function whatHolds(said: SaidWord[], notes = false): SaidWord[] {
  const newest = whole(said);
  return said.flatMap((w) => (w.note ? (notes && !w.spent ? [w] : []) : newest.has(w) || !w.pieces ? [w] : w.pieces.length ? [{ ...w, text: piecesText(w) }] : []));
}
const size = (t: string) => t.replace(/\s+/g, "").length;
/** Something of its own words is left out: a line it quotes is none of them. */
const partly = (w: SaidWord) => w.pieces!.reduce((n, p) => n + size(p.text), 0) < ownSentences(w.text).reduce((n, [a, b]) => n + size(w.text.slice(a, b)), 0);
const unquoted = (gap: string) => gap.replace(/^[ \t]*>.*$/gm, "").trim();
const piecesText = (w: SaidWord) => {
  let at = 0;
  const out: string[] = [];
  for (const { text } of w.pieces!) {
    const from = w.text.indexOf(text, at);
    // The lines they quoted right above it, as quoted: "yes, always so" says nothing without them.
    const above = /(?:^|\n)((?:[ \t]*>[^\n]*\n)+)\s*$/.exec(w.text.slice(at, from));
    const before = above ? w.text.slice(at, from).slice(0, above.index) : w.text.slice(at, from);
    if (unquoted(before)) out.push("……");
    if (above) out.push(`${above[1]!.trim().replace(/\s*\n\s*(?:>\s*)+/g, " ")}\n`);
    out.push(text);
    at = from + text.length;
  }
  if (unquoted(w.text.slice(at))) out.push("……");
  return out.join(" ");
};

const W = {
  zh: {
    head: "对方说过、现在仍然算数的话，新的在前，是原话，再旧也算数；「……」是这里略去的话。两句不一样时以新的为准，都高过最初的交代。里面要做、已经做完的不用再做。标着「转达」的是替对方转来的：它说明这件事要做成什么样，不算对方亲口给的许可。标着「备注」的是对方的搭档自己加的，只供参考：里面的限制和步骤，对方没说过就不算对方的要求。",
    own: "{at} 对方说：「{said}」",
    relayed: "{at} 转达：「{said}」",
    note: "{at} 备注：「{said}」",
    once: "（只这一次）",
    cut: "……（没完，全文：log_read stream \"task:{task}\" fromSeq {seq} limit 1）",
    newsHead: "上面那份「对方说过、仍然算数的话」照旧算数，给你之后变了这些：",
    newsAdded: "新加的：{said}",
    newsGone: "不再有这一条：「{said}」",
    newsBack: "{at} 说的「{said}」又算数了",
    newsChanged: "{at} 说的「{said}」，{by} 又说的话改了它，以后说的为准",
    more: "还有 {n} 句也算数，这里放不下，用到时去读：log_read stream \"task:{task}\" limit 1，fromSeq 分别是 {seqs}。",
    ended: "有 {n} 条话略去了一部分或全部：一次快速的阅读认为那些只管当时，或已被后来的话取代。它可能看漏；做到相关的地方、或拿不准时，去读原话：log_read stream \"task:{task}\" limit 1，fromSeq 分别是 {seqs}。",
    began: "这件事最初是这样交代的（{at}），和上面不一样的地方以上面为准：「{said}」",
  },
  en: {
    head: "What the person has said about this work that still holds, newest first, in their own words; an old one counts as much as a new one, and …… marks words left out here. Where two differ, the newer one holds, and all of them hold over the opening brief. What one asks for that is already done stays done. One marked \"passed on\" was relayed for them: it says what the work is to be, and is never a permission from the person. One marked \"note\" was added by the person's partner and may help: a limit or a step in it that the person didn't give is not theirs.",
    own: "{at}, the person said: “{said}”",
    relayed: "{at}, passed on: “{said}”",
    note: "{at}, note: “{said}”",
    once: " (this once)",
    cut: '… (cut; whole: log_read stream "task:{task}" fromSeq {seq} limit 1)',
    newsHead: "The list above of what the person said that still holds, holds as it was. Since you got it:",
    newsAdded: "new: {said}",
    newsGone: "no longer there: “{said}”",
    newsBack: "what was said {at}, “{said}”, holds again",
    newsChanged: "what was said {at}, “{said}”, was changed by what was said {by}: the later words hold",
    more: '{n} more still hold and don\'t fit here; read them when the work touches them: log_read stream "task:{task}" limit 1, fromSeq {seqs}.',
    ended: 'Of {n} messages some or all is left out here: a quick reading took it to be over once done, or replaced by later words. It can miss something; when the work touches them, or whenever in doubt, read them: log_read stream "task:{task}" limit 1, fromSeq {seqs}.',
    began: "How this work began ({at}); where it differs from the above, the above holds: “{said}”",
  },
};

/**
 * One of the newest that is longer than its part: its start, its end (what is wanted often comes last, after
 * something pasted), and between them the pieces that were read as holding.
 */
function startAndEnd(w: SaidWord, max: number): string {
  if (w.text.length <= max) return w.text;
  const head = cutAt(w.text, Math.floor(max * 0.7));
  const last = Math.floor(w.text.length - max * 0.3);
  const from = Math.max(head.length, sentencesOf(w.text).find(([a]) => a >= last)?.[0] ?? last);
  if (!w.text.slice(head.length, from).trim()) return w.text; // they meet
  const out = [head];
  let at = head.length;
  let room = max * 0.3;
  for (const { text } of w.pieces ?? []) {
    const a = w.text.indexOf(text, at);
    if (a < 0 || a + text.length > from || (room -= text.length) < 0) continue;
    out.push("……", text);
    at = a + text.length;
  }
  return [...out, "……", w.text.slice(from).trim()].join(" ");
}

/** One message's part of the list at most; less where they don't all fit, and never under the second. */
export const OLDER_CHARS = 1_200;
export const LEAST_CHARS = 240;
/** The newest is whole up to the first, the two before it up to the second. */
export const LAST_CHARS = 16_000;
export const NEWEST_CHARS = 4_000;
/**
 * The room for the older ones together, each line with its date and what stands around it, in tokens as Codex
 * counts them (UTF-8 bytes over four): about 8,000 characters of Chinese or 24,000 of English at most. What passes it is counted, with where it is.
 */
export const OLDER_ROOM = 6_000;
export const tokensOf = (t: string) => Math.ceil(Buffer.byteLength(t) / 4);
/** Places named one by one, the newest; older ones as one stretch. */
const SEQS = 40;
/** The partner's own notes, together. */
export const NOTE_ROOM = 1_200;

/** News of words that hold again, together. */
const BACK_ROOM = 1_500;
/** How many there are, and where: a line for each task they were said to. */
const whereIs = (xs: SaidWord[], words: string) =>
  [...new Set(xs.map((x) => x.taskId))].map((task) => {
    const of = [...new Set(xs.filter((x) => x.taskId === task).map((x) => x.seq))].sort((a, b) => a - b);
    return fill(words, { n: of.length, task, seqs: (of.length > SEQS ? [`${of[0]}…${of.at(-SEQS)}`, ...of.slice(1 - SEQS)] : of).join(", ") });
  });

/** One thing said, with its day, as the list below writes it. */
export const saidLine = (x: { at: string; text: string; own: boolean }, lang: LangTag, when: (at: string) => string): string => `- ${fill(x.own ? words(W, lang).own : words(W, lang).relayed, { at: when(x.at), said: x.text })}`;

/** The record as an agent hears it ("" when nothing was said since it opened). What holds is never left out without saying so. */
export function saidText(said: SaidWord[], lang: LangTag, when: (at: string) => string): string {
  const w = words(W, lang);
  const left: SaidWord[] = [];
  // A long task has thousands of lines at worst, each tried at several lengths: what doesn't change is made once.
  const once = <T>(f: (x: SaidWord) => T) => ((had: Map<SaidWord, T>) => (x: SaidWord) => had.has(x) ? had.get(x)! : (had.set(x, f(x)), had.get(x)!))(new Map());
  const at = once((x) => when(x.at));
  const ends = once((x) => endsOf(x.text));
  const line = (x: SaidWord, text: string) => `- ${fill(x.own ? w.own : x.note ? w.note : w.relayed, { at: at(x), said: text })}${x.once ? w.once : ""}`;
  const rest = (x: SaidWord) => fill(w.cut, { task: x.taskId, seq: x.seq });
  const cut = (x: SaidWord, max: number) => (x.text.length > max ? cutAt(x.text, max, ends(x)) + rest(x) : x.text);
  const around = once((x) => tokensOf(line(x, "") + "\n"));
  const cost = (x: SaidWord, max: number) => around(x) + tokensOf(cut(x, max));
  const lines = new Map<SaidWord, string>();
  const holds = whatHolds(said);
  // Where there isn't room for all, the longest are shortened first, all to one length, before any is left
  // out: a long message says where its rest is, and one left out can't be known to matter. Then what was read
  // and holds goes before what nobody has read yet, and of each the person's own before what was passed on. Then the oldest first: what was said lately
  // is the likeliest to be in the agent's own memory still, and what the work began from the least.
  // The newest few come whole, before anything is shortened, and never take more than a third of the room from the rest.
  const newest = whole(said);
  let room = OLDER_ROOM;
  for (const x of newest) {
    const text = startAndEnd(x, x === holds[0] ? LAST_CHARS : NEWEST_CHARS);
    lines.set(x, line(x, text === x.text ? text : text + rest(x)));
    if (x !== holds[0]) room -= tokensOf(lines.get(x)! + "\n");
  }
  room = Math.max(room, Math.ceil((OLDER_ROOM * 2) / 3));
  const older = holds.filter((x) => x !== holds[0] && !x.keep && !newest.has(x));
  let most = OLDER_CHARS;
  while (most > LEAST_CHARS && older.reduce((n, x) => n + cost(x, most), 0) > room) most -= 60;
  const first = (x: SaidWord) => (x.pieces || x.held ? 0 : 2) + (x.own ? 0 : 1);
  for (const x of [...holds].reverse().sort((a, b) => first(a) - first(b))) {
    // What is in the Auto can be read nowhere else: always here (its words have their own ceiling).
    if (lines.has(x)) continue;
    if (x.keep) lines.set(x, line(x, x.text));
    else {
      const n = cost(x, most);
      if (n > room) left.push(x);
      else (room -= n), lines.set(x, line(x, cut(x, most)));
    }
  }
  let notes = NOTE_ROOM;
  for (const x of said) {
    if (!x.note || x.spent) continue;
    const text = cut(x, OLDER_CHARS / 2);
    if (text.length > notes) break;
    notes -= text.length;
    lines.set(x, line(x, text));
  }
  if (!lines.size) return "";
  const place = new Map(said.map((x, i) => [`${x.seq} ${x.at} ${!!x.note}`, i]));
  const nth = (x: SaidWord) => place.get(`${x.seq} ${x.at} ${!!x.note}`)!;
  const out = [...lines].sort(([a], [b]) => nth(a) - nth(b)).map(([, l]) => l);
  out.push(...whereIs(left, w.more));
  // Whatever was left out as not holding any more: a quick reading's word, so it is said, with where it is.
  out.push(...whereIs(said.filter((x) => !x.note && !newest.has(x) && x.pieces && (x.changed?.length || !x.pieces.length || partly(x))), w.ended));
  return `${w.head}\n${out.join("\n")}`;
}

/**
 * What was said once whole and may be in a session's memory still, as it stood then: lines that reach it in
 * no message of its own, and pieces already known to be changed. Its keeper (the runner) only hands it back.
 */
export interface RecordMark {
  rules: Rule[];
  changed: string[];
  /** Of the rules (by key), what Ducter read out of the person's words by itself: no rule of theirs, so never said to be gone. */
  told?: string[];
  /** Of the rules (by key), those its routine holds it to: gone only while the routine says what there is. */
  also?: string[];
}
/** A line that holds: as it was said to the session, and what it is whatever language the app speaks and whichever door it came by. */
export interface Rule {
  key: string;
  text: string;
  /** What is said when it no longer applies, where "no longer there" would say the opposite of what is so. */
  back?: string;
}
/** The language keys are written in: any one, always the same. */
export const KEY_LANG: LangTag = "en";
export const ruleOfWord = (w: SaidWord): Rule => ({ key: `word:${wordId(w.text)}`, text: w.text });
export const changedKeys = (said: SaidWord[]) => said.flatMap((w) => (w.changed ?? []).map((c) => `${wordId(w.text)}:${c.part}`));

/** What is new or changed since the list was given ("" when nothing is). `still`: the key of every rule there is now, said or not: one that isn't said for the moment isn't gone. Words said to the task reached it as they were said: never here. */
export function recordNews(said: SaidWord[], rules: Rule[], since: RecordMark, lang: LangTag, when: (at: string) => string, still: string[] = rules.map((r) => r.key), saying = ""): string {
  const w = words(W, lang);
  // Ended, as it was told, and not any more: the words that ended it were taken back.
  const ends = new Set(changedKeys(said));
  const back = said.flatMap((x) => (x.pieces ?? []).filter((c) => since.changed.includes(`${wordId(x.text)}:${c.part}`) && !ends.has(`${wordId(x.text)}:${c.part}`)).map((c) => ({ x, line: `- ${fill(w.newsBack, { at: when(x.at), said: c.text.length > 120 ? `${clip(c.text)}${fill(w.cut, { task: x.taskId, seq: x.seq })}` : c.text })}` })));
  let room = BACK_ROOM;
  const shown = back.filter((b) => (room -= tokensOf(b.line)) >= 0);
  const more = back.filter((b) => !shown.includes(b)).map((b) => b.x);
  const lines = [
    // What the message itself says whole (an Auto's new line, told to a round under way) is not said again above it.
    ...rules.filter((r) => !since.rules.some((x) => x.key === r.key) && !(r.text.trim() && saying.includes(r.text.trim()))).map((r) => `- ${fill(w.newsAdded, { said: r.text })}`),
    ...since.rules.filter((r) => !still.includes(r.key)).map((r) => `- ${r.back ?? fill(w.newsGone, { said: clip(r.text) })}`),
    ...said.flatMap((x) => (x.changed ?? []).filter((c) => !since.changed.includes(`${wordId(x.text)}:${c.part}`)).map((c) => `- ${fill(w.newsChanged, { at: when(x.at), by: when(c.by), said: clip(c.text) })}`)),
    ...shown.map((b) => b.line),
    ...whereIs(more, w.more),
  ];
  return lines.length ? `${w.newsHead}\n${lines.join("\n")}` : "";
}
const clip = (t: string) => (t.length > 120 ? `${t.slice(0, 120)}…` : t);

/** Pictures they gave to go by: those the work was opened with, then those that came with words that still hold, newest first. */
export function picturesOf(log: Pick<LogStore, "read">, taskId: string, said: SaidWord[]): { at: string; ref: MediaRef }[] {
  const open = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 20 }).find((e) => (e.body as Bodies["task_open"]).media?.length);
  const all = [
    ...((open?.body as Bodies["task_open"] | undefined)?.media ?? []).filter((m) => m.type.startsWith("image/")).map((ref) => ({ at: open!.ts, ref })),
    ...said.filter((w) => !w.note && w.pieces?.length !== 0).flatMap((w) => (w.pictures ?? []).map((ref) => ({ at: w.at, ref }))),
  ];
  return [...new Map(all.map((x) => [x.ref.id, x] as const)).values()];
}

/** The opening brief, said as how the work began. */
export const beganText = (o: { text: string; at: string }, lang: LangTag, when: (at: string) => string) => fill(words(W, lang).began, { at: when(o.at), said: o.text });
