// D774 (#353): the words around a connection write done without asking. One line at the end of
// the turn says what went (each in the card words the partner wrote for it, its goLabel), once more
// the first time a go is used (D413's first-use line), and a go two errors stopped. A
// fallback card after a failure says so first. D1301 (#1054): a burst is one question, never a go taken
// back; and what Always do this covers on a write whose service says nothing of itself. A table per language (D292); code writes them, never
// the model, so it is exactly one line.
import { fill, words, type LangTag } from "./lang.ts";
import type { ConnGo, WriteMore } from "./standing.ts";

const TOLD = {
  zh: {
    one: "按你说的，没问就做了：{list}。",
    many: "按你说的，没问就做了这 {n} 个：{list}。",
    more: "等 {n} 个",
    sep: "、",
    join: "",
    first: "以后这类都直接做，做完告诉你一声；都在「替你做过的」里，想收回说一声。",
    asks: "这次已经写了 {n} 个{list}。下一个：{next}\n\n还接着往「{where}」里写吗，最多再写 {upTo} 个，不逐个问你？",
    asksList: "（{list}）",
    asksMore: "还有 {n} 个",
    asksGo: "接着写",
    asksHold: "先停下",
    scopeAt: "「以后这类直接做」只管「{place}」这一处。",
    scopeHere: "「以后这类直接做」只管这次写的这一处。",
    scopeAll: "「以后这类直接做」会管这个账号里的所有地方。",
    unsaid: "{connection} 没说谁能看到，也没说能不能撤回。",
    onlyAt: "只管「{place}」这一处",
    onlyHere: "只管当时写的那一处",
    onlyAll: "这个账号里的所有地方",
    errors: "「{what}」连着出错两次，我先停下，下一次先问你。",
    lost: "上次没问就做的那一下，{connection} 没回话，可能已经做了。先看一眼再定：",
    failed: "上次没问就做没成。",
    retry: "上一次没成，这次改过了。",
  },
  en: {
    one: "Done without asking, as you said: {list}.",
    many: "Done {n} without asking, as you said: {list}.",
    more: "and {n} more",
    sep: ", ",
    join: " ",
    first: "From now on this kind goes without asking and I'll tell you after; it's all in Done for you, and you can take it back any time.",
    asks: "{n} written so far{list}. Next: {next}\n\nKeep writing to “{where}”, up to {upTo} more without asking for each?",
    asksList: " ({list})",
    asksMore: "and {n} more",
    asksGo: "Keep going",
    asksHold: "Stop here",
    scopeAt: "“Always do this” covers only “{place}”.",
    scopeHere: "“Always do this” covers only the place this one goes to.",
    scopeAll: "“Always do this” covers everywhere in this account.",
    unsaid: "{connection} doesn't say who can see it or whether it can be undone.",
    onlyAt: "Only in “{place}”",
    onlyHere: "Only the place it went to then",
    onlyAll: "Everywhere in this account",
    errors: "“{what}” failed twice in a row, so I've stopped doing it without asking; the next one asks you first.",
    lost: "Last time, done without asking, {connection} didn't answer, so it may have gone through. Check first: ",
    failed: "Doing it without asking didn't work last time. ",
    retry: "The last try didn't go through; this one is corrected. ",
  },
};

const SHOWN = 3;

/** The one line at the end of a turn, or nothing when nothing went and nothing stopped. */
export function toldLine(lang: LangTag | undefined, v: { done: string[]; first?: boolean; stopped?: { why: "errors"; what: string } }): string | undefined {
  const w = words(TOLD, lang);
  const parts: string[] = [];
  if (v.done.length) {
    const shown = v.done.slice(0, SHOWN);
    const list = shown.join(w.sep) + (v.done.length > SHOWN ? `${w.sep}${fill(w.more, { n: v.done.length - SHOWN })}` : "");
    parts.push(fill(v.done.length === 1 ? w.one : w.many, { n: v.done.length, list }));
    if (v.first) parts.push(w.first);
  }
  if (v.stopped) parts.push(fill(w[v.stopped.why], { what: v.stopped.what }));
  return parts.length ? parts.join(w.join) : undefined;
}

/** #388: the first words of a card that asks again, corrected, after its write failed on Go. */
export function retryWords(lang: LangTag | undefined): string {
  return words(TOLD, lang).retry;
}

/** The fallback card's first words when a kept go held back after a failure (never retried by Ducter). */
export function heldWords(lang: LangTag | undefined, why: "failed" | "lost", connection: string): string {
  const w = words(TOLD, lang);
  return why === "lost" ? fill(w.lost, { connection }) : w.failed;
}

/** D1301 (#1054): the burst's one question, whole: what this run wrote, what comes next, and what its Go lets it do. */
export function moreAsk(lang: LangTag | undefined, v: { more: WriteMore; where: string; wrote: string[]; next: string }): { question: string; goLabel: string; holdLabel: string } {
  const w = words(TOLD, lang);
  const last = v.wrote.slice(-SHOWN).map((x) => ([...x].length > 40 ? `${[...x].slice(0, 39).join("")}…` : x));
  const list = last.length ? fill(w.asksList, { list: (v.more.done > last.length ? `${last.join(w.sep)}${w.sep}${fill(w.asksMore, { n: v.more.done - last.length })}` : last.join(w.sep)) }) : "";
  // What a Go lets happen is the last thing said, and one sentence: a phone folds the rest and shows that, so it names where by itself (and no mark inside a name may end it early).
  return { question: fill(w.asks, { n: v.more.done, list, upTo: v.more.upTo, where: v.where.replace(/[?？!！。]/g, " ").replace(/\s+/g, " ").trim(), next: v.next.trim().replace(/\s*[?？]$/, "") }), goLabel: w.asksGo, holdLabel: w.asksHold };
}

/** D1301: that question's Hold, for a card made elsewhere. */
export const moreHold = (lang: LangTag | undefined): string => words(TOLD, lang).asksHold;

/**
 * D1301: what a tap on Always do this keeps, and what the service left unsaid, in two sentences:
 * on every card that offers it for such a write. Nothing for a write its service vouches for.
 */
export function unsaidScope(lang: LangTag | undefined, conn: ConnGo | undefined): string | undefined {
  if (!conn?.unsaid) return undefined;
  const w = words(TOLD, lang);
  const scope = conn.at ? (conn.at.name ? fill(w.scopeAt, { place: conn.at.name }) : w.scopeHere) : w.scopeAll;
  return [scope, fill(w.unsaid, { connection: conn.connection })].join(w.join);
}

/** D1301: the same on the kept row: where it holds, and what the service doesn't say. */
export function unsaidKept(lang: LangTag | undefined, conn: ConnGo | undefined): { where: string; unsaid: string } | undefined {
  if (!conn?.unsaid) return undefined;
  const w = words(TOLD, lang);
  return { where: conn.at ? (conn.at.name ? fill(w.onlyAt, { place: conn.at.name }) : w.onlyHere) : w.onlyAll, unsaid: fill(w.unsaid, { connection: conn.connection }) };
}
