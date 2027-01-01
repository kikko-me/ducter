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
    asksSoFar: "这次已经写了 {n} 个{list}。",
    asksNext: "接下来：{next}。",
    asks: "{held}还接着往{where}里写吗，最多再写 {upTo} 个，不逐个问你？",
    asksMany: "{held}把这 {m} 个写进{where}，之后也接着写吗，连这次最多 {upTo} 个，不逐个问你？",
    asksOver: "{held}把这 {m} 个一次写进{where}吗？",
    asksHeld: "上次你让我先停下，",
    asksAt: "「{name}」",
    asksSame: "同一个地方",
    asksList: "（{list}）",
    asksMore: "还有 {n} 个",
    asksGo: "接着写",
    asksHold: "先停下",
    scopeAt: "「以后这类直接做」只管往「{place}」里再写这样的，别的还会先问你。",
    scopeHere: "「以后这类直接做」只管往这次写的这一处再写这样的，别的还会先问你。",
    unsaid: "{connection} 没说谁能看到，也没说能不能撤回。",
    onlyAt: "只管往「{place}」里写同一种东西",
    onlyHere: "只管往当时那一处写同一种东西",
    errors: "「{what}」连着出错两次，我先停下，下一次先问你。",
    lost: "上次没问就做的那一下，说不准 {connection} 做成没有。先看一眼再定：",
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
    asksSoFar: "{n} written so far{list}.",
    asksNext: "Next: {next}.",
    asks: "Keep writing to {where}{held}, up to {upTo} more without asking for each?",
    asksMany: "Write these {m} to {where}{held} and keep going, up to {upTo} counting these, without asking for each?",
    asksOver: "Write these {m} to {where} at once{held}?",
    asksHeld: " after you told me to stop last time",
    asksAt: "“{name}”",
    asksSame: "the same place",
    asksList: " ({list})",
    asksMore: "and {n} more",
    asksGo: "Keep going",
    asksHold: "Stop here",
    scopeAt: "“Always do this” covers only more like this one in “{place}”. Anything else still asks.",
    scopeHere: "“Always do this” covers only more like this one in the same place. Anything else still asks.",
    unsaid: "{connection} doesn't say who can see it or whether it can be undone.",
    onlyAt: "Only more of the same in “{place}”",
    onlyHere: "Only more of the same, in the place it went to then",
    errors: "“{what}” failed twice in a row, so I've stopped doing it without asking; the next one asks you first.",
    lost: "Last time, done without asking, {connection} didn't say clearly whether it went through. Check first: ",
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

/** How long a place's name may stand in that question: a phone shows it alone only up to ask-text.ts's limit. */
const NAME_MAX = 30;
const cut = (s: string): string => {
  let w = 0;
  const kept = [...s].filter((c) => (w += c.codePointAt(0)! >= 0x2e80 ? 2 : 1) <= NAME_MAX).join("");
  return kept === s ? s : `${kept.trimEnd()}…`;
};
/** D1301 (#1054): the burst's one question, whole: what this run wrote, what comes next, and what its Go lets it do. */
export function moreAsk(lang: LangTag | undefined, v: { more: WriteMore; /** The place's name. Without one it says the same place, never the whole connection. */ where?: string; wrote: string[]; next: string }): { question: string; goLabel: string; holdLabel: string } {
  const w = words(TOLD, lang);
  const { done, items, held, upTo } = v.more;
  const last = v.wrote.filter(Boolean).slice(-SHOWN).map((x) => ([...x].length > 40 ? `${[...x].slice(0, 39).join("")}…` : x));
  const list = last.length ? fill(w.asksList, { list: (v.wrote.length > last.length ? `${last.join(w.sep)}${w.sep}${fill(w.asksMore, { n: v.wrote.length - last.length })}` : last.join(w.sep)) }) : "";
  const so = [done ? fill(w.asksSoFar, { n: done, list }) : "", fill(w.asksNext, { next: v.next.trim().replace(/\s*[?？.。!！]+$/, "") })].filter(Boolean).join(w.join);
  // What a Go lets happen is the last thing said, and one sentence: a phone folds the rest and shows that, so by itself it says where,
  // how many go at once, and that they had stopped it (and no mark inside a name may end it early).
  const name = (v.where ?? "").replace(/[?？!！。]/g, " ").replace(/\s+/g, " ").trim();
  const ask = fill(!items ? w.asks : items > upTo ? w.asksOver : w.asksMany, { held: held ? w.asksHeld : "", m: items ?? 1, upTo, where: name ? fill(w.asksAt, { name: cut(name) }) : w.asksSame });
  return { question: `${so}\n\n${ask}`, goLabel: w.asksGo, holdLabel: w.asksHold };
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
  const scope = conn.at?.name ? fill(w.scopeAt, { place: conn.at.name }) : w.scopeHere;
  return [scope, fill(w.unsaid, { connection: conn.connection })].join(w.join);
}

/** D1301: the same on the kept row: where it holds, and what the service doesn't say. */
export function unsaidKept(lang: LangTag | undefined, conn: ConnGo | undefined): { where: string; unsaid: string } | undefined {
  if (!conn?.unsaid) return undefined;
  const w = words(TOLD, lang);
  return { where: conn.at?.name ? fill(w.onlyAt, { place: conn.at.name }) : w.onlyHere, unsaid: fill(w.unsaid, { connection: conn.connection }) };
}
