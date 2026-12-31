// D827: a Chinese line breaks between words, never inside one. Real zh lines (fixtures/zh-words.json,
// most from the i18n tables) laid out greedily at the three widths Ducter is checked at, from the break
// chances keepClauses and the page's own pass (phraseBreaks) give them; the words each line names
// never break, no line starts with a clause's punctuation, the last line is never one character alone,
// and copying gives the words as written.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keepClauses } from "../src/format.ts";
import { TABLES } from "../src/i18n.ts";
import { phraseBreaks, phraseStarts, runBreaks, unbreak, wordStarts } from "../src/phrases.ts";

type Line = { key?: string; text: string; keep: string[] };
const LINES = (JSON.parse(readFileSync(join(import.meta.dir, "fixtures", "zh-words.json"), "utf8")) as { lines: Line[] }).lines;

const HAN = /\p{Script=Han}/u;
const CLOSING = "，。；：？！、）」』】》〉";
const OPENING = "（「『【《〈";
const ZWSP = "​", WJ = "⁠";

/** A greedy line breaker, as a browser under keep-all with line-break: strict: a line breaks at a
 *  zero-width space, a space, or after Chinese punctuation (never before closing punctuation or
 *  after opening), and nowhere else unless a piece is wider than its line (break-word). Han is 1em,
 *  Latin about half. Returns the lines as written (joiners out). */
function lay(shown: string, em: number): string[] {
  const cps = [...shown];
  const pieces: string[] = [];
  let cur = "";
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i]!, next = cps[i + 1];
    if (c === ZWSP) {
      if (cur) pieces.push(cur);
      cur = "";
      continue;
    }
    cur += c;
    const after = (c === " " || c === " " || "，。；：？！、）」』】》〉".includes(c)) && next !== undefined && !CLOSING.includes(next) && next !== WJ && !OPENING.includes(c);
    if (after) (pieces.push(cur), (cur = ""));
  }
  if (cur) pieces.push(cur);
  const width = (s: string) => [...s].reduce((w, c) => w + (c === WJ || c === ZWSP ? 0 : HAN.test(c) || CLOSING.includes(c) || OPENING.includes(c) ? 1 : 0.55), 0);
  const lines: string[] = [];
  let line = "";
  for (const p of pieces) {
    if (line && width(line + p) > em) (lines.push(line), (line = ""));
    // A piece wider than a line breaks where it must (break-word): flagged by the caller.
    line += p;
  }
  if (line) lines.push(line);
  return lines.map((l) => l.replaceAll(WJ, "").replaceAll(" ", " "));
}

// The three widths: a phone at 320 and 390 (15px text, 24px of padding each side), and 1180's
// Settings column (about 640px). In ems.
const WIDTHS: Record<string, number> = { "320": (320 - 48) / 15, "390": (390 - 48) / 15, "1180": 640 / 15 };

function brokenWords(lines: string[], keep: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i]!.trimEnd(), b = lines[i + 1]!.trimStart();
    for (const w of keep) {
      for (let k = 1; k < w.length; k++) if (a.endsWith(w.slice(0, k)) && b.startsWith(w.slice(k))) out.push(`${w} as ${a.slice(-k)} / ${b.slice(0, w.length - k)}`);
    }
  }
  return out;
}

describe("zh lines break between words (D827)", () => {
  test("the fixture's lines are the tables' own", () => {
    expect(LINES.length).toBeGreaterThanOrEqual(24);
    for (const l of LINES) if (l.key) expect(`${l.key}: ${TABLES.zh[l.key]}`).toBe(`${l.key}: ${l.text}`);
  });

  test("the platform's segmenter alone splits these words (why it is not trusted alone)", () => {
    const words = (s: string) => {
      const at = new Set(wordStarts(s) ?? []);
      return [...s].map((c, k) => (at.has(k) ? "|" : "") + c).join("");
    };
    // Bun's and Chrome's ICU: 时|段, 改|动 (the shots before this change).
    expect(words("免打扰的时段里不吵你")).toContain("时|段");
    expect(words("先试改动小的那个")).toContain("改|动");
    // And BudouX alone splits others: 免|打|扰.
    const bx = new Set(phraseStarts("免打扰的时段里不吵你"));
    expect(bx.has(1) || bx.has(2)).toBe(true);
  });

  test("the check catches a word broken as the old break chances broke it", () => {
    // D583's chances were the segmenter's word starts: 免|打扰|的|时|段|里. At 390's lede width
    // (about 9 characters left on the line after 「我就发通知；」) it broke 时 / 段.
    const old = "免​打扰​的​时​段​里不吵你。";
    expect(brokenWords(lay(old, 5), ["时段"])).toEqual(["时段 as 时 / 段"]);
  });

  for (const [name, em] of Object.entries(WIDTHS)) {
    test(`at ${name}: no word breaks, no line starts with punctuation, no lone last character`, () => {
      const bad: string[] = [];
      for (const l of LINES) {
        for (const [how, shown] of [["keepClauses", keepClauses(l.text)], ["page", phraseBreaks(l.text)]] as const) {
          const lines = lay(shown, em);
          for (const w of brokenWords(lines, l.keep)) bad.push(`${how} ${name}: ${w} in ${l.text}`);
          for (const x of lines.slice(1)) if (CLOSING.includes(x.trimStart()[0]!)) bad.push(`${how} ${name}: a line starts with ${x[0]} in ${l.text}`);
          const last = lines.at(-1)!.replace(/[，。；：？！、）」』】》〉]+$/, "");
          if (lines.length > 1 && [...last].length === 1 && HAN.test(last)) bad.push(`${how} ${name}: ${last} alone on the last line of ${l.text}`);
          // Under keep-all the joined pieces must each fit a phone line, or the browser cuts one anywhere.
          for (const x of lines) if ([...x].length > 0 && lay(x, em).length > 1) bad.push(`${how} ${name}: a piece wider than a line in ${x}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }

  test("every zh line in the tables: no break inside a two-character piece, at a run's edge, or before punctuation", () => {
    const bad: string[] = [];
    let n = 0;
    for (const [k, s] of Object.entries(TABLES.zh)) {
      if (!HAN.test(s)) continue;
      n++;
      const cps = [...s];
      for (const at of runBreaks(s)) {
        if (!HAN.test(cps[at - 1]!) || !HAN.test(cps[at]!)) bad.push(`${k}: a break outside a run at ${at}`);
        if (!HAN.test(cps[at - 2] ?? "") || !HAN.test(cps[at + 1] ?? "")) bad.push(`${k}: one character alone at a run's edge: ${s}`);
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  });

  test("a long name's own run opens between words, and a sentence never ends on a short name alone", () => {
    const says = (s: string) => keepClauses(s).replaceAll(WJ, "").replaceAll(ZWSP, "|").replaceAll(String.fromCharCode(0xa0), "~");
    expect(says("Ada's MacBook Air 上的任何一个。")).toBe("Ada's~MacBook~Air~上的|任何一个。");
    expect(says("这台 Mac 上的任何一个。")).toBe("这台~Mac~上的任何一个。");
    expect(says("Cloudflare R2，或别的兼容 S3 的。")).toBe("Cloudflare~R2，或别的兼容~S3~的。");
    expect(says("If both are lost, nobody can open it, me included.")).toBe("If both are lost, nobody can open~it, me~included.");
  });

  test("copying gives the words as written", () => {
    for (const l of LINES) {
      expect(unbreak(phraseBreaks(l.text))).toBe(l.text);
      expect(unbreak(keepClauses(l.text))).toBe(l.text);
    }
  });

  test("the page's pass keeps a count with its measure word (1 秒, never 1 / 秒)", () => {
    const s = "TTL 测试修好了：它用真实计时去等 1 秒过期，机器一忙就抢跑。";
    const nbsp = String.fromCharCode(0xa0);
    expect(phraseBreaks(s)).toContain(`1${nbsp}秒`);
    expect(unbreak(phraseBreaks(s))).toBe(s);
  });

  test("text without Chinese is untouched by the page's pass", () => {
    for (const s of ["Two ways to fix CI. Try the smaller change first?", "", "https://ducter.ai/install.sh"]) expect(phraseBreaks(s)).toBe(s);
  });

  test("fast: every zh line in the tables, cold, well under a frame each", () => {
    const all = Object.values(TABLES.zh).filter((s) => HAN.test(s)).map((s) => `${s} `); // a fresh string, past the cache
    // The best of three: a machine running other tests beside this one stalls some of them.
    const best = (run: (n: number) => void) => Math.min(...[1, 2, 3].map((n) => {
      const t0 = performance.now();
      run(n);
      return performance.now() - t0;
    }));
    const per = best((n) => all.forEach((s) => phraseBreaks(s + " ".repeat(n)))) / all.length;
    // About 0.03 ms a line on an M-series Mac; a long reply of 2,000 characters a few ms.
    expect(per).toBeLessThan(0.5);
    const reply = LINES.map((l) => l.text).join("").repeat(3);
    expect(best((n) => phraseBreaks(reply + " ".repeat(n)))).toBeLessThan(50);
  });
});
