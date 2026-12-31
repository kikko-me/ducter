// D1285: which words changed inside a line that was rewritten, as the Mac's diff marks them. A removed run and the
// added run after it are read line by line together; a pair with little in common has no marks (all of it is new).
import type { PatchLine } from "@ducter/protocol";

type Span = [number, number];
const words = (s: string) => s.match(/[\p{L}\p{N}_$]+|\s+|[^\p{L}\p{N}_$\s]/gu) ?? [];
/** Past this a line is no longer read word by word. */
const LONG = 400;

/** The parts of two lines that differ, as [from, to) in each; undefined when they are hardly the same line. */
export function changedWords(a: string, b: string): { a: Span[]; b: Span[] } | undefined {
  if (a === b) return { a: [], b: [] };
  if (a.length > LONG * 4 || b.length > LONG * 4) return undefined;
  const x = words(a), y = words(b);
  if (x.length > LONG || y.length > LONG) return undefined;
  const w = y.length + 1;
  const same = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) same[i * w + j] = x[i] === y[j] ? same[(i + 1) * w + j + 1]! + 1 : Math.max(same[(i + 1) * w + j]!, same[i * w + j + 1]!);
  const out = { a: [] as Span[], b: [] as Span[] };
  const put = (s: Span[], from: number, n: number) => {
    const last = s.at(-1);
    if (last && last[1] === from) last[1] = from + n;
    else s.push([from, from + n]);
  };
  let i = 0, j = 0, p = 0, q = 0, kept = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      kept += x[i]!.trim().length;
      p += x[i++]!.length;
      q += y[j++]!.length;
    } else if (i < x.length && (j >= y.length || same[(i + 1) * w + j]! >= same[i * w + j + 1]!)) put(out.a, p, x[i]!.length), (p += x[i++]!.length);
    else put(out.b, q, y[j]!.length), (q += y[j++]!.length);
  }
  const most = Math.max(a.replace(/\s/g, "").length, b.replace(/\s/g, "").length);
  return kept * 5 >= most * 2 ? out : undefined;
}

/** For each row of a change, the parts to mark. */
export function rowMarks(rows: readonly PatchLine[]): Map<number, Span[]> {
  const out = new Map<number, Span[]>();
  for (let i = 0; i < rows.length; ) {
    if (rows[i]!.k !== "del") {
      i++;
      continue;
    }
    let d = i;
    while (rows[d]?.k === "del") d++;
    let e = d;
    while (rows[e]?.k === "add") e++;
    const mark = (from: number, to: number, m = changedWords(rows[from]!.text, rows[to]!.text)) => {
      if (m?.a.length) out.set(from, m.a);
      if (m?.b.length) out.set(to, m.b);
    };
    if (d - i === e - d) for (let n = 0; n < d - i; n++) mark(i + n, d + n);
    // More came than went, or the other way: each line with the likest of those left, in order.
    else if ((d - i) * (e - d) <= 900) {
      let from = d;
      for (let n = i; n < d; n++) {
        let best: { at: number; m: ReturnType<typeof changedWords>; n: number } | undefined;
        for (let j = from; j < e; j++) {
          const m = rows[n]!.text.trim() && rows[j]!.text.trim() ? changedWords(rows[n]!.text, rows[j]!.text) : undefined;
          const far = m ? [...m.a, ...m.b].reduce((s, [x, y]) => s + y - x, 0) : 0;
          if (m && (!best || far < best.n)) best = { at: j, m, n: far };
        }
        if (best) mark(n, best.at, best.m), (from = best.at + 1);
      }
    }
    i = Math.max(e, i + 1);
  }
  return out;
}

/** Marks put into a line already coloured: tags are stepped over, an entity is one character. */
export function markHtml(html: string, spans: readonly Span[]): string {
  if (!spans.length) return html;
  let out = "", at = 0, n = 0, on = false;
  const close = () => on && ((out += "</mark>"), (on = false));
  for (const tok of html.match(/<[^>]*>|&[a-z#0-9]+;|[^<&]/giu) ?? []) {
    if (tok[0] === "<") {
      close();
      out += tok;
      continue;
    }
    while (n < spans.length && at >= spans[n]![1]) n++;
    const inside = n < spans.length && at >= spans[n]![0];
    if (inside && !on) (out += `<mark class="wd">`), (on = true);
    else if (!inside) close();
    out += tok;
    at += tok[0] === "&" ? 1 : tok.length;
  }
  close();
  return out;
}
