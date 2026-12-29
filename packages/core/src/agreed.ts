// 说好的 / What we agreed: the one page all work with a list is held to (design/work-engine.md §5a). It keeps
// nothing itself. A line is a piece of a message of the person's that holds (said-so-far.ts, D1220): code cut it
// out of their words, so nothing else can stand here. An edit on the page is such a message too, appended with
// its reading, for code knows what it says and which line it replaces. Two edits of one line both stand, because
// both messages do. Ducter's idea is an `agreed` event, and becomes a line by the person's yes alone, word for word.
//
// Who has read it is what the runner wrote down as heard (`readPage`, runner.ts), never what was sent.
import { createHash } from "node:crypto";
import { AGREED_LINE_MAX, AGREED_MOST, fill, words, type AgreedAsk, type AgreedEvent, type AgreedLine, type AgreedMark, type AgreedPage, type Bodies, type LangTag, type LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { wordId, type Rule, type SaidWord } from "./said-so-far.ts";

const ALL = Number.MAX_SAFE_INTEGER;
/** Suggestions that wait for an answer at once: a newer one takes the oldest's place. */
export const ASKS_MOST = 3;

const W = {
  zh: {
    head: "说好的：这件事的人说过、或点头同意过的话，一行一条，都是原话，做这件事的每个 AI 看到的都是这一页。每一条对每一样都算数，压过开头的交代；两条对不上时，后说的（位置大的）算数。只有用户能改它；哪条做不到，就在报告里说，不要自己绕开。每条后面是它在记录里的位置（log_read stream \"task:{task}\" fromSeq）。",
    both: "（两台设备同时改了这一条，两种都先算数，等用户留一种）",
    news: "说好的那一页改过了，其余的不变：",
    off: "这条去掉。",
  },
  en: {
    head: "What was agreed: what the person said about this work, or said yes to, a line each, word for word. Every AI on this work reads this same page. Each line counts for every part of the work, and over the opening brief; where two can't both hold, the one said later does (the higher place). Only the person changes it: when a line can't be kept, say so in your report and don't work around it. After each stands its place in the record (log_read stream \"task:{task}\" fromSeq).",
    both: " (changed on two devices at once: both count until the person keeps one)",
    news: "The page of what was agreed has changed; the rest of it stands:",
    off: "Take this one off.",
  },
};

/** Said on one thing's page: its name stands above their words (ws.ts), and the line means nothing without it. */
const thingOf = (text: string) => /^> ([^\n]{1,60})\n\n/.exec(text)?.[1];
/** The lines as the person's words make them, in the order things were first said: a newer line stands where the older one stood. */
export function agreedLines(said: readonly SaidWord[]): AgreedLine[] {
  const own = said.filter((w) => w.own && !w.note && w.pieces);
  const pieces = new Map<string, { text: string; w: SaidWord; part: number }>();
  for (const w of own) for (const p of [...w.pieces!, ...(w.changed ?? [])]) pieces.set(`${wordId(w.text)}:${p.part}`, { text: p.text, w, part: p.part });
  // What each message took the place of; a line of several goes on its first.
  const target = (o: { word: string; part: number }) => `${o.word}:${o.part}`;
  const takes = (w: SaidWord) => (w.over ?? []).map(target).filter((id) => pieces.has(id));
  const history = (w: SaidWord, seen: Set<string>): { text: string; at: string; seq: number }[] =>
    takes(w).flatMap((id) => {
      if (seen.has(id)) return [];
      seen.add(id);
      const p = pieces.get(id)!;
      return [{ text: p.text, at: p.w.at, seq: p.w.seq }, ...(p.part === firstOf(p.w) ? history(p.w, seen) : [])];
    });
  const firstOf = (w: SaidWord) => Math.min(...[...w.pieces!, ...(w.changed ?? [])].map((p) => p.part));
  const by = new Map<string, Set<string>>();
  for (const w of own) if (w.pieces!.length) for (const id of takes(w)) by.set(id, (by.get(id) ?? new Set()).add(wordId(w.text)));
  const edited = new Set(own.filter((w) => w.agreed?.was && !w.agreed.off).map((w) => wordId(w.text)));
  const out = own.flatMap((w) =>
    w.pieces!.map((p) => {
      const was = p.part === firstOf(w) ? history(w, new Set()) : [];
      const both = p.part === firstOf(w) && takes(w).some((id) => by.get(id)!.size > 1 && [...by.get(id)!].some((x) => edited.has(x)));
      const line: AgreedLine = { id: `${wordId(w.text)}:${p.part}`, text: p.text, seq: w.seq, at: w.at, ...(w.agreed?.yes ? { yes: true } : w.agreed ? { edited: true } : {}), ...(was.length ? { was } : {}), ...(both ? { both: true } : {}), ...((a) => (a ? { about: a } : {}))(w.agreed ? undefined : thingOf(w.text)) };
      return { line, w, part: p.part };
    }),
  );
  const root = (x: (typeof out)[number]) => Math.min(x.line.seq, ...(x.line.was ?? []).map((b) => b.seq));
  return out.sort((a, b) => root(a) - root(b) || a.w.seq - b.w.seq || a.part - b.part).map((x) => x.line);
}

/** The page's version: the same lines in the same order are the same page. */
export const pageOf = (lines: readonly AgreedLine[]): string => (lines.length ? createHash("sha256").update(lines.map((l) => `${l.id}${l.both ? "!" : ""}`).join(" ")).digest("hex").slice(0, 12) : "");

/** As an agent reads it: whole, word for word, never cut. */
export function pageText(lines: readonly AgreedLine[], taskId: string, lang: LangTag): string {
  const w = words(W, lang);
  return lines.length ? `${fill(w.head, { task: taskId })}\n${lines.map((l) => `- ${l.about ? `(${l.about}) ` : ""}${l.text}${l.both ? w.both : ""} [${l.seq}]`).join("\n")}` : "";
}
/** The same lines as what a session is held to, by name: what is new or gone since it read them is told by keeps.recordFor. */
export const pageRules = (lines: readonly AgreedLine[], lang: LangTag): Rule[] => lines.map((l) => ({ key: `page:${l.id}`, text: `${l.about ? `(${l.about}) ` : ""}${l.text}${l.both ? words(W, lang).both : ""}` }));
/** The messages whose words the page has: the newest few still go whole beside it, for what was just asked may be on its way. */
export const onPage = (said: readonly SaidWord[]): Set<number> => new Set(said.filter((w) => !w.note && !w.keep).slice(3).filter((w) => w.own && w.pieces).map((w) => w.seq));
export const pageNews = (lang: LangTag) => words(W, lang).news;

export interface Agreed {
  lines(taskId: string): AgreedLine[];
  view(taskId: string): AgreedPage;
  /** The person's change on the page. `id`: the line it replaces; without `text` that line comes off. */
  edit(taskId: string, o: { id?: string; text?: string; clientId?: string }): { ok: boolean };
  /** Ducter suggests a line. Refused: not its to add any more, or it says nothing new. */
  suggest(taskId: string, o: { text: string; over?: string[] }): boolean;
  /** The person's answer to a suggestion. */
  answer(taskId: string, id: string, yes: boolean): boolean;
  /** This task's session has read the page of that work as it stands. */
  hasRead(taskId: string, whole: string): boolean;
  /** The version its session has read last. */
  readBy(taskId: string): string | undefined;
  stop(): void;
}

export function createAgreed(o: {
  log: LogStore;
  /** What the person said about this work since and with its opening, newest first (said-so-far.ts). */
  said: (taskId: string) => SaidWord[];
  shown: (taskId: string) => boolean;
  /** The sessions at work on it now, its own among them. */
  atWork: (taskId: string) => string[];
  persona: (taskId: string) => string | undefined;
  lang: () => LangTag;
}): Agreed {
  const { log } = o;
  const read = new Map<string, string>();
  const asks = new Map<string, AgreedAsk[]>();
  const take = (e: LogEvent) => {
    if (e.kind === "agreed") {
      const b = e.body as AgreedEvent;
      const rest = (asks.get(b.taskId) ?? []).filter((a) => a.id !== b.id);
      asks.set(b.taskId, b.no || !b.text ? rest : [...rest, { id: b.id, text: b.text, at: e.ts, ...(b.over?.length ? { over: b.over } : {}) }].slice(-ASKS_MOST));
    } else if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      const raw = b.raw as { readPage?: unknown; agreed?: AgreedMark } | undefined;
      if (typeof raw?.readPage === "string") read.set(b.taskId, raw.readPage);
      const yes = raw?.agreed?.yes;
      if (yes) asks.set(b.taskId, (asks.get(b.taskId) ?? []).filter((a) => a.id !== yes));
    }
  };
  // Each task's own lines, once it is asked about: a home has hundreds of thousands of others.
  const loaded = new Set<string>();
  const load = (taskId: string) => {
    if (loaded.has(taskId)) return;
    loaded.add(taskId);
    const stream = `task:${taskId}`;
    for (const e of [...log.read({ stream, limit: ALL, kinds: ["agreed"] }), ...log.read({ stream, limit: ALL, kinds: ["task_event"], has: ["readPage", "agreed"] })].sort((a, b) => a.seq - b.seq)) take(e);
  };
  const off = log.subscribe((e) => loaded.has((e.body as { taskId?: string } | undefined)?.taskId ?? "") && take(e));
  const readBy = (taskId: string) => (load(taskId), read.get(taskId));
  const asksOf = (taskId: string) => (load(taskId), asks.get(taskId) ?? []);

  const lines = (taskId: string) => agreedLines(o.said(taskId));
  const hasRead = (taskId: string, whole: string) => readBy(taskId) === pageOf(lines(whole));
  /** Every line there is or was, so that a device behind the others still changes the one it saw. */
  const known = (taskId: string): Map<string, string> =>
    new Map(o.said(taskId).flatMap((w) => (w.own && !w.note ? [...(w.pieces ?? []), ...(w.changed ?? [])].map((p): [string, string] => [`${wordId(w.text)}:${p.part}`, p.text]) : [])));

  /** A message of theirs, with what it holds and ends written down by code: no reading has to guess it. */
  function write(taskId: string, text: string, mark: AgreedMark, over: string[], clientId?: string) {
    const persona = o.persona(taskId);
    const stream = `task:${taskId}`;
    const quote = mark.was && !mark.yes ? `${mark.was.split("\n").map((l) => `> ${l}`).join("\n")}\n\n` : "";
    const whole = quote + (mark.off ? words(W, o.lang()).off : text);
    const e = log.append({ stream, origin: "user", kind: "task_event", body: { taskId, role: "user", from: "user", text: whole, ...(clientId ? { clientId } : {}), raw: { agreed: mark } }, ...(persona ? { persona } : {}) } as never) as LogEvent;
    log.append({ stream, origin: "system", kind: "said_read", body: { taskId, word: wordId(whole), at: e.ts, holds: mark.off ? [] : [[quote.length, whole.length]], ...(over.length ? { over: over.map((id) => ((i) => ({ word: id.slice(0, i), part: Number(id.slice(i + 1)) }))(id.lastIndexOf(":"))) } : {}) }, ...(persona ? { persona } : {}) } as never);
  }
  const tidy = (t: string) => t.replace(/\s*\n\s*/g, " ").trim().slice(0, AGREED_LINE_MAX);

  return {
    lines,
    hasRead,
    readBy,
    view(taskId) {
      const said = o.said(taskId);
      const all = agreedLines(said);
      const there = new Set(all.map((l) => l.id));
      const at = all.length ? o.atWork(taskId) : [];
      const unread = said.filter((w) => w.own && !w.note && !w.once && !w.pieces).length;
      return {
        lines: all,
        ...((xs) => (xs.length ? { asks: xs.map((a) => ((over) => ({ id: a.id, text: a.text, at: a.at, ...(over?.length ? { over } : {}) }))(a.over?.filter((id) => there.has(id)))) } : {}))(asksOf(taskId)),
        ...(at.length ? { readers: { at: at.length, read: at.filter((id) => readBy(id) === pageOf(all)).length } } : {}),
        ...(unread ? { unread } : {}),
        ...(all.some((l) => l.edited || l.yes || l.was) ? { changed: true } : {}),
      };
    },
    edit(taskId, { id, text, clientId }) {
      if (!o.shown(taskId)) return { ok: false };
      if (clientId && log.read({ stream: `task:${taskId}`, kinds: ["task_event"], text: JSON.stringify(clientId), limit: 5 }).some((e) => (e.body as Bodies["task_event"]).clientId === clientId)) return { ok: true };
      const was = id === undefined ? undefined : known(taskId).get(id);
      if (id !== undefined && was === undefined) return { ok: false };
      const own = text === undefined ? undefined : tidy(text);
      if (own === "" || (own === undefined && id === undefined)) return { ok: false };
      if (own === was) return { ok: true };
      write(taskId, own ?? "", { ...(was ? { was } : {}), ...(own === undefined ? { off: true } : {}) }, id === undefined ? [] : [id], clientId);
      return { ok: true };
    },
    suggest(taskId, { text, over = [] }) {
      const own = tidy(text);
      const all = lines(taskId);
      const ends = over.filter((id) => all.some((l) => l.id === id));
      // Nothing of Ducter's makes a long page longer: past its limit only what puts lines together is a suggestion.
      if (!own || !o.shown(taskId) || all.some((l) => l.text === own) || asksOf(taskId).some((a) => a.text === own) || (all.length >= AGREED_MOST && ends.length < 2)) return false;
      const persona = o.persona(taskId);
      log.append({ stream: `task:${taskId}`, origin: "partner", kind: "agreed", body: { taskId, id: `a_${crypto.randomUUID().slice(0, 8)}`, text: own, ...(ends.length ? { over: ends } : {}) }, ...(persona ? { persona } : {}) } as never);
      return true;
    },
    answer(taskId, id, yes) {
      const a = asksOf(taskId).find((x) => x.id === id);
      if (!a || !o.shown(taskId)) return false;
      if (yes) write(taskId, a.text, { yes: id }, a.over ?? []);
      else log.append({ stream: `task:${taskId}`, origin: "user", kind: "agreed", body: { taskId, id, no: true }, ...((p) => (p ? { persona: p } : {}))(o.persona(taskId)) } as never);
      return true;
    },
    stop: off,
  };
}
