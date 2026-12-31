// Where a Chinese line may break (D827, "Chinese lines break between phrases"): between
// words that a phrase model and the platform's own word segmenter both see, never inside a word.
//
// The platform's segmenter alone (Intl.Segmenter, ICU's dictionary) splits common words into single
// characters (时/段, 密/钥, 改/动); BudouX's Simplified Chinese model alone (google/budoux,
// Apache-2.0; `phrase-zh.json` is its `zh-hans.json` byte for byte, and the Mac embeds the same file)
// splits others (免/打/扰, 合/并). Each scores a gap from different evidence (a dictionary; weights
// for the characters, pairs and triples around the gap), and where both see a word start their
// mistakes mostly cancel. A piece of one character left between two such starts then leans on its
// neighbour: a particle (的, 了, 吗…) on the word before it, anything else on the word after it.
//
// keepClauses (format.ts) puts its break chances at these, and the page's own pass (startPhrases)
// puts a zero-width space at them in every Chinese text node on screen, where the CSS keeps the
// rest of a run whole (word-break: keep-all). Copying takes them out again (listenCopy).

import MODEL from "./phrase-zh.json";

type Table = Record<string, number>;
const M = MODEL as Record<string, Table>;
const UW1 = M.UW1 ?? {}, UW2 = M.UW2 ?? {}, UW3 = M.UW3 ?? {}, UW4 = M.UW4 ?? {}, UW5 = M.UW5 ?? {}, UW6 = M.UW6 ?? {};
const BW1 = M.BW1 ?? {}, BW2 = M.BW2 ?? {}, BW3 = M.BW3 ?? {};
const TW1 = M.TW1 ?? {}, TW2 = M.TW2 ?? {}, TW3 = M.TW3 ?? {}, TW4 = M.TW4 ?? {};
let TOTAL = 0;
for (const t of Object.values(M)) for (const v of Object.values(t)) TOTAL += v;

const ZWSP = "\u200b";
const WJ = "\u2060";
/** Characters the scoring looks through: the joiners and breaks line breaking puts in. */
const INVISIBLE = /[\u200b\u200c\u200d\u2060\ufeff\u00ad]/;
/** autospace's display gap and a no-break space read as the space they are. */
const asSeen = (c: string) => (c === "\u2005" || c === "\u00a0" ? " " : c);

/** BudouX's phrase starts in s, as code-point indexes into s (never 0); invisible joiners are looked through. */
export function phraseStarts(s: string): number[] {
  const cps = [...s];
  const chars: string[] = [];
  const at: number[] = [];
  cps.forEach((c, k) => {
    if (!INVISIBLE.test(c)) (chars.push(asSeen(c)), at.push(k));
  });
  const out: number[] = [];
  const n = chars.length;
  const g = (t: Table, k: string) => t[k] ?? 0;
  for (let i = 1; i < n; i++) {
    const a = chars[i - 3], b = chars[i - 2], c = chars[i - 1]!, d = chars[i]!, e = chars[i + 1], f = chars[i + 2];
    let score = -TOTAL;
    if (a !== undefined) score += 2 * (g(UW1, a) + g(TW1, a + b + c));
    if (b !== undefined) score += 2 * (g(UW2, b) + g(BW1, b + c) + g(TW2, b + c + d));
    score += 2 * (g(UW3, c) + g(UW4, d) + g(BW2, c + d));
    if (e !== undefined) score += 2 * (g(UW5, e) + g(BW3, d + e) + g(TW3, c + d + e));
    if (f !== undefined) score += 2 * (g(UW6, f) + g(TW4, d + e + f));
    if (score > 0) out.push(at[i]!);
  }
  return out;
}

type Seg = new (l: string, o: { granularity: "word" }) => { segment(s: string): Iterable<{ index: number }> };
let segmenter: { segment(s: string): Iterable<{ index: number }> } | null | undefined;

/** The platform's word starts in s (code-point indexes, never 0), or undefined where it has no segmenter. */
export function wordStarts(s: string): number[] | undefined {
  if (segmenter === undefined) {
    const S = (Intl as unknown as { Segmenter?: Seg }).Segmenter;
    segmenter = S ? new S("zh", { granularity: "word" }) : null;
  }
  if (!segmenter) return undefined;
  const byUnit = new Map<number, number>();
  let u = 0;
  [...s].forEach((c, k) => (byUnit.set(u, k), (u += c.length)));
  const out: number[] = [];
  for (const seg of segmenter.segment(s)) {
    const k = byUnit.get(seg.index);
    if (k) out.push(k);
  }
  return out;
}

const HAN = /\p{Script=Han}/u;
const han = (c: string | undefined) => !!c && HAN.test(c);
/** Punctuation that ends a clause: a run before it keeps its last four characters together. */
export const CLAUSE_END = "，。；：？！、";
const CLOSES = CLAUSE_END + "）」』】》〉";
/** A run of Chinese up to this long is kept whole: the clause first, its words only when longer. */
export const WHOLE_RUN = 6;
/** A run after a Latin name this long (「Ada's MacBook Air 上的任何一个」) opens its phrases once it is longer
 *  than TAIL: the name keeps the run beside it, and the two whole are wider than a phone's line. */
export const LONG_NAME = 12;
/** A run before a clause's end (or the text's) keeps at least its last this many together. */
export const TAIL = 4;
/** One character that leans on the word before it (的 of 我的, 了 of 好了); any other leans on the next. */
export const LEANS_BACK = "的地得了着过吗呢吧啊呀么们里上下性者化度时前后";
/** A suffix no word starts with, where both models still split (文件/夹, 浏览/器): never a break before it. */
export const NEVER_STARTS = "夹器员们性者化率钟";
/** A name the glossary gives as one word, which both models read as two (聊天/软件): never a break
 *  inside it (D875). The Mac's zhbreak.KeepWhole is the same list. */
export const KEEP_WHOLE = ["聊天软件"];

/** In a message (D1167) lines are filled as a messaging app fills them: a break between any two
 *  words of a run this long, with only its last two characters kept together. The longer runs above
 *  are for labels and one-line sentences, where a clause split in two reads worse than a short line. */
const PROSE_RUN = 3;
const PROSE_TAIL = 2;

const cache = new Map<string, Set<number>>();

/**
 * The break chances inside each run of Chinese characters in s, as code-point indexes: where BudouX
 * and the platform's segmenter both start a word (BudouX alone without a segmenter), only in a run
 * longer than WHOLE_RUN; a piece of one character leans on its neighbour (LEANS_BACK), so neither
 * end of a run is ever one character alone; and before a clause's end or the text's, never within
 * its last TAIL characters (no 「你。」 or 「上。」 alone on the last line).
 */
export function runBreaks(s: string, prose = false): Set<number> {
  const key = (prose ? "p" : "l") + s;
  const hit = cache.get(key);
  if (hit) return hit;
  const cps = [...s];
  const out = new Set<number>();
  if (HAN.test(s)) {
    const bx = phraseStarts(s);
    const words = wordStarts(s);
    const both = words ? new Set(words) : undefined;
    const starts = new Set((both ? bx.filter((k) => both.has(k)) : bx).filter((k) => !NEVER_STARTS.includes(cps[k]!)));
    for (const k of insideWhole(cps)) starts.delete(k);
    for (let i = 0; i < cps.length; ) {
      if (!han(cps[i])) {
        i++;
        continue;
      }
      let j = i;
      while (j < cps.length && han(cps[j])) j++;
      if (j - i > (prose ? PROSE_RUN : nameBefore(cps, i) >= LONG_NAME ? TAIL : WHOLE_RUN)) for (const k of inRun(cps, i, j, starts, prose ? PROSE_TAIL : TAIL)) out.add(k);
      i = j;
    }
  }
  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}

/** How long the Latin right before the run at i is, back to the last Chinese character or punctuation. */
function nameBefore(cps: string[], i: number): number {
  let k = i;
  while (k > 0 && !han(cps[k - 1]) && !CLOSES.includes(cps[k - 1]!)) k--;
  return cps.slice(k, i).filter((c) => !INVISIBLE.test(c)).join("").trim().length;
}

/** The indexes strictly inside each KEEP_WHOLE name in cps. */
function insideWhole(cps: string[]): number[] {
  const out: number[] = [];
  const text = cps.join("");
  for (const w of KEEP_WHOLE) {
    const n = [...w].length;
    for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) {
      const at = [...text.slice(0, i)].length;
      for (let k = at + 1; k < at + n; k++) out.push(k);
    }
  }
  return out;
}

/** The breaks of one run cps[i:j] from its word starts: single pieces leaning, the tail kept. */
function inRun(cps: string[], i: number, j: number, starts: Set<number>, tail: number): number[] {
  let at = [i];
  for (let k = i + 1; k < j; k++) if (starts.has(k)) at.push(k);
  at.push(j);
  // A piece of one character: drop the break on the side it leans to.
  for (let changed = true; changed; ) {
    changed = false;
    for (let p = 0; p + 1 < at.length; p++) {
      if (at[p + 1]! - at[p]! !== 1) continue;
      const first = p === 0, last = p + 2 === at.length;
      if (first && last) break;
      const back = !first && (last || LEANS_BACK.includes(cps[at[p]!]!));
      at.splice(back ? p : p + 1, 1);
      changed = true;
      break;
    }
  }
  const end = j === cps.length || CLAUSE_END.includes(cps[j]!);
  return at.slice(1, -1).filter((k) => !end || k <= j - tail);
}

/** s with a zero-width space at each break chance runBreaks finds; text without Chinese as it is. */
export function phraseBreaks(s: string, prose = false): string {
  if (!HAN.test(s)) return s;
  // A count keeps its measure word (D675, as keepClauses' keepCounts): 「等 1 秒」 never 「等 1 / 秒」.
  s = s.replace(/(\d)[ \t](?=\p{Script=Han})/gu, "$1\u00a0");
  const at = runBreaks(s, prose);
  if (!at.size) return s;
  let out = "";
  [...s].forEach((c, k) => (out += (at.has(k) ? ZWSP : "") + c));
  return out;
}

/** What the person gets when copying: the text without the breaks and joiners line breaking put in,
 *  nor autospace display gap (U+2005), and the no-break spaces keepNames and keepCounts put in as spaces. */
export const unbreak = (s: string) => s.replace(/[\u200b\u2060\u2005]/g, "").replaceAll("\u00a0", " ");

let copying = false;
/** Copying from the page gives the words as written (startAutospace and startPhrases both call it;
 *  it listens once). A selection without anything put in is left to the browser. */
export function listenCopy() {
  if (copying || typeof document === "undefined") return;
  copying = true;
  document.addEventListener("copy", (e) => {
    const sel = document.getSelection()?.toString() ?? "";
    if (!/[\u200b\u2060\u2005\u00a0]/.test(sel) || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", unbreak(sel));
    e.preventDefault();
  });
}

const SKIP = new Set(["CODE", "PRE", "TEXTAREA", "INPUT", "SCRIPT", "STYLE", "KBD", "SAMP"]);

function skipped(n: Node): boolean {
  for (let p = n.parentElement; p; p = p.parentElement) {
    if (SKIP.has(p.tagName) || p.isContentEditable) return true;
  }
  return false;
}

/** A message shorter than this is one or two lines: it breaks as a label does. */
const PROSE_FROM = 24;

/** A text node's own breaks, put in once. A text its caller already kept (keepClauses' joiners or
 *  breaks) is left as it is. */
function fixText(t: Text) {
  const d = t.data;
  if (d.length <= WHOLE_RUN || !HAN.test(d) || d.includes(ZWSP) || d.includes(WJ)) return;
  const next = phraseBreaks(d, d.length > PROSE_FROM && !!t.parentElement?.closest(".user, .partner > .bubble"));
  if (next !== d && !skipped(t)) t.data = next;
}

function fix(n: Node) {
  if (n.nodeType === 3) return fixText(n as Text);
  if (n.nodeType !== 1 || SKIP.has((n as Element).tagName)) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  for (let x = w.nextNode(); x; x = w.nextNode()) fixText(x as Text);
}

/**
 * Keeps every Chinese text under root breaking between words as it changes (the CSS keeps the rest
 * of a run whole: app.css, `:lang(zh)` keep-all), and copying without the breaks. A mutation
 * observer's callback runs before the next paint, so a line is never drawn unbroken.
 */
export function startPhrases(root: Node) {
  listenCopy();
  fix(root);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") fixText(r.target as Text);
      else r.addedNodes.forEach(fix);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true });
}
