// D1259: the few words a card has room for, guarded by code. What a thing waits for is said after 等 / Waiting for, so it
// never says that itself; a question is only ever cut down to whole sentences of its own, never put in other words.
import { nameWidth } from "./names.ts";

/** The widest a card holds after 等 / Waiting for (a Han character counts two). */
export const WAIT_MAX = 24;
/** The widest an action asked of them, and what a thing does now, may be. */
export const ACT_MAX = 60;
export const DOING_MAX = 40;
/** A question this narrow stands on a card as it is. */
export const ASK_MAX = 80;

const LEAD = /^(?:正?在?(?:等待|等候|等到|等着)|等(?=[^级于同价候待])|(?:it(?:'s| is) )?(?:still )?waiting (?:for|on|until)\s|waits? (?:for|on|until)\s)\s*/i;
/** What it waits for, without "waiting for" and without a full stop. */
export function bareWait(text: string): string {
  let s = text.replace(/\s+/g, " ").trim();
  for (let was = ""; was !== s; ) (was = s), (s = s.replace(LEAD, "").trim());
  return s.replace(/[。.；;，,]+$/, "");
}

const NUMBERED = /#\s?\d|\b\d{4,}\b|[\w.-]+\/[\w.-]+|https?:|\b[0-9a-f]{7,40}\b/i;
/** Fit to stand after 等: short, one thing, and no number, repository or link. */
export const waitFits = (text: string): boolean => !!text && nameWidth(text) <= WAIT_MAX && !NUMBERED.test(text) && !/[。；;\n]/.test(text);

/** One phrase no wider than that, with no number, repository or link; "" when it is none. */
export function phrase(text: unknown, max: number): string {
  const s = typeof text === "string" ? text.replace(/\s+/g, " ").trim().replace(/[。.；;，,]+$/, "") : "";
  return nameWidth(s) <= max && !NUMBERED.test(s) && !/[。；;]/.test(s) ? s : "";
}

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** An amount of money, wherever it stands. */
const MONEY = /(?:[$€£¥￥]|US\$|HK\$|\b(?:USD|EUR|GBP|CNY|RMB|SGD|HKD|JPY)\s?)\s?\d[\d,.]*|\d[\d,.]*\s?(?:元|块钱|美元|欧元|日元|港币|新币|(?:USD|EUR|GBP|CNY|RMB|SGD|HKD|JPY|dollars|euros|pounds)\b)/gi;
/** The last sentence that asks, and where it stands. */
function lastAsk(whole: string): { i: number; s: string } | undefined {
  const end = Math.max(whole.lastIndexOf("？"), whole.lastIndexOf("?"));
  if (end < 0) return undefined;
  const from = [...whole.slice(0, end).matchAll(/[。！？!?；;]["”」)）]*\s*|\.\s+/g)].at(-1);
  const i = from ? from.index + from[0].length : 0;
  return { i, s: whole.slice(i, end + 1) };
}

/**
 * The question in its own whole sentences, in their order; undefined when one of them isn't in it word for word, or an
 * amount of money would be left out. Nothing of it can say what the question doesn't.
 */
export function shortAsk(question: string, sentences: readonly string[]): string | undefined {
  const whole = flat(question);
  const at: { i: number; s: string }[] = [];
  for (const raw of sentences) {
    const s = flat(raw);
    const i = s ? whole.indexOf(s) : -1;
    // A sentence begins where one ended, and ends where it ends.
    if (i < 0 || !(i === 0 || /[。！？!?：:；;.\n)）」”"]\s*$/.test(whole.slice(0, i))) || !(i + s.length === whole.length || /[。！？!?.；;：:]["”」)）]*$/.test(s) || /^\s*[。！？!?\n]/.test(whole.slice(i + s.length)))) return undefined;
    if (!at.some((x) => x.i <= i && x.i + x.s.length >= i + s.length)) at.push({ i, s });
  }
  if (!at.length) return undefined;
  // No sentence of them asks: the last one that does belongs with them, or a card shows no question.
  const asks = !at.some((x) => /[？?]/.test(x.s)) ? lastAsk(whole) : undefined;
  if (asks) at.push(asks);
  const out = at.sort((a, b) => a.i - b.i).map((x) => x.s).join(/\p{Script=Han}/u.test(whole) ? "" : " ");
  if (out.length >= whole.length) return undefined;
  return (whole.match(MONEY) ?? []).every((m) => out.includes(m)) ? out : undefined;
}
