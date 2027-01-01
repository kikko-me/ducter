// D599: an ask's words as every client draws them: its links are links (opened in the browser), and a
// code to type somewhere (in `backticks`, or a one-time code as sign-in commands print one, 8694-B656)
// is its own piece the person copies with one tap. The rest is plain words, selectable. Shared so the
// Mac (views/asktext.go, the same rules) and the web (controls.tsx AskText) cut a question alike.

export type AskToken = { kind: "text" | "link" | "code"; text: string; /** A Markdown link's own words, when they aren't an address themselves (D1168). */ label?: string };

// A link ends at a space, a quote, a bracket or a Chinese mark; a trailing full stop or comma is the sentence's.
const PIECE = /(?<!!)\[([^\[\]\n]{1,200})\]\((https?:\/\/[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)\)|(https?:\/\/[^\s"'<>()\[\]{}「」『』（），。、；：！？]+)|`([^`\n]{1,200})`|(?<![A-Za-z0-9-])([A-Z0-9]{4,5}-[A-Z0-9]{4,6})(?![A-Za-z0-9-])/g;

// A file's name reads like a host (README.md) but names no place.
const FILE_EXT = /\.(?:tsx?|jsx?|mjs|cjs|json[l5]?|ya?ml|toml|lock|css|scss|html?|xml|svg|png|jpe?g|gif|webp|pdf|txt|log|csv|go|swift|kt|java|rb|php|cc?|cpp|hh?|sql|docx?|xlsx?|pptx?|diff|patch)$/;
// These endings are real domains too: a file only when the link ends in that very name.
const FILE_OR_HOST = /\.(?:md|rs|py|sh|zip|ps)$/;
const HOST = /[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu;

/** A Markdown link's own words, or "" when they name an address it doesn't open (the address then
 *  shows). asktext.go's linkLabel is the same. */
export function linkLabel(words: string, url: string): string {
  const label = words.replace(/\p{Cf}/gu, "").replace(/^[`*_\s]+|[`*_\s]+$/g, "");
  if (label.includes("://")) return "";
  const [, host = "", path = ""] = /^https?:\/\/(?:[^/?#]*@)?([^/?#:]*)[^/?#]*([^?#]*)/i.exec(url.toLowerCase()) ?? [];
  const last = path.slice(path.lastIndexOf("/") + 1);
  for (const [raw] of label.toLowerCase().matchAll(HOST)) {
    if (!/\p{L}{2}/u.test(raw.slice(raw.lastIndexOf(".") + 1))) continue; // a version, a number, U.S.
    if (FILE_EXT.test(raw) || (FILE_OR_HOST.test(raw) && last === raw)) continue;
    if (host === raw || host.endsWith("." + raw)) continue; // it says where it goes
    return "";
  }
  return label;
}

/** The pieces of an ask's words, in order (adjacent words merged). */
export function askTokens(s: string): AskToken[] {
  const out: AskToken[] = [];
  const push = (kind: AskToken["kind"], text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (kind === "text" && last?.kind === "text") last.text += text;
    else out.push({ kind, text });
  };
  let at = 0;
  for (const m of s.matchAll(PIECE)) {
    const i = m.index!;
    push("text", s.slice(at, i));
    if (m[1] && m[2]) {
      const label = linkLabel(m[1], m[2]);
      out.push({ kind: "link", text: m[2], ...(label ? { label } : {}) });
    } else if (m[3]) {
      const url = m[3].replace(/[.,;:!?]+$/, "");
      push("link", url);
      push("text", m[3].slice(url.length));
    } else if (m[4] !== undefined) push(m[4].trim() ? "code" : "text", m[4].trim() || m[0]);
    else if (m[5]) push(/\d/.test(m[5]) ? "code" : "text", m[5]);
    at = i + m[0].length;
  }
  push("text", s.slice(at));
  return out;
}

/** Whether an ask's words hold anything but plain words. */
export const askHasPieces = (s: string) => askTokens(s).some((t) => t.kind !== "text");

// What isn't the writer asking: code, a link's address, words quoted from somebody, and an aside in brackets.
const NOT_ASKING = [/```[\s\S]*?(?:```|$)/g, /`[^`\n]*`/g, /\]\([^)\n]*\)/g, /https?:\/\/[^\s"'<>()\[\]{}「」『』（），。、；：！？]+/g, /(?:^|\n)[ \t]*>[^\n]*/g, /“[^”]*”|「[^」]*」|『[^』]*』|«[^»]*»|"[^"\n]*"/g, /\([^()\n]*\)|（[^（）\n]*）/g];
const SENTENCE_END = /[。！？!?…]+|\.(?:\s|$)|\n/g;
/** Words that end in a full stop and no sentence. */
const SHORTENED = /(?:^|[^A-Za-z])(?:Dr|Mr|Mrs|Ms|Prof|St|No|vs|etc|approx|Inc|Ltd|e\.g|i\.e|[A-Za-z])$/;
/** Half-width letters a question may take to stand for the whole of what is asked: about five lines on a phone. */
const QUESTION_MAX = 160;

/**
 * The last whole sentence of an ask that ends in a question mark, word for word, or "" (D1292): which of the writer's own
 * sentences a short card shows. It is display alone and never says what a Go does. asktext.go's lastQuestion is the same rule
 * (test/ask-question-cases.json holds both).
 */
export function lastQuestion(s: string): string {
  let m = s;
  for (const re of NOT_ASKING) m = m.replace(re, (x) => "\0".repeat(x.length));
  let from = 0, found = "";
  for (const e of m.matchAll(SENTENCE_END)) {
    const run = e[0].startsWith(".") ? "." : e[0];
    let to = e.index! + run.length;
    if (run === "." && SHORTENED.test(s.slice(from, e.index!))) continue;
    if (/^[!?]+$/.test(run) && /^[A-Za-z0-9=&/]/.test(s.slice(to))) continue; // inside a name or an address
    to += /^[”」』)）*_"'’]*/.exec(s.slice(to))![0].length;
    if (/[?？]/.test(run)) found = s.slice(from, to).replace(/^[\s#]*(?:[-*\u2022][ \t]+|\d+[.)][ \t]+)?/, "").trim();
    from = to;
  }
  let w = 0;
  for (const c of found) w += c.codePointAt(0)! >= 0x2e80 ? 2 : 1;
  return w <= QUESTION_MAX && /\p{L}.*\p{L}/su.test(found) ? found : "";
}

/** A Go's label that only agrees: it doesn't say what the press does, so the question has to (D1292). asktext.go's onlyAgrees. */
export const onlyAgrees = (label: string | undefined) => /^(?:go|go ahead|ok|okay|yes|yep|sure|do it|confirm|proceed|continue|approve|好|好的|好了|可以|行|是|是的|对|嗯|确认|同意|继续|没问题)?$/i.test((label ?? "").trim().replace(/[\s.。!！~]+$/, ""));

/** Whether a Go's label is short enough to be read whole on any button: at most 6 Chinese characters, or 5 English words in 28
 *  letters (D493: "30 分钟后再试" is "Try again in 30 minutes"), and no sentence in it. */
export function shortVerb(l: string): boolean {
  if (/[，,；;：:。]/.test(l)) return false;
  const words = l.split(/\s+/).filter(Boolean).length;
  const han = [...l].filter((c) => c.codePointAt(0)! >= 0x2e80).length;
  return han > 0 ? han <= 6 && words <= 2 : words <= 5 && l.length <= 28;
}
