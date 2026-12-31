// D1160: lines quoted into a task's composer on the web and the phone. The gestures were walked in
// headless Chrome (demo-line-notes.ts); here, what carries them: kept on the device, sent and sent
// again, where their note stands, and that the pieces are wired.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { patchLines, type LineQuote } from "@ducter/protocol";
import { keepLineQuotes, readLineQuotes } from "../src/follow.ts";
import { frameOf } from "../src/outbox.ts";
import { rowsOfLines, toldAndQuiet } from "../src/line-quotes.tsx";
import { quoteWords } from "../src/i18n-quotes.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const q = (id: string, over: Partial<LineQuote> = {}): LineQuote => ({ id, lines: { path: "src/a.ts", side: "new", from: 2, to: 3 }, part: "  one\n\ttwo", note: "why", ...over });

test("kept on the device with their code's spaces, and gone when there are none", () => {
  const m = new Map<string, string>();
  const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  keepLineQuotes([["t1", [q("a"), q("b", { note: undefined })]], ["t2", []]], kv);
  expect(readLineQuotes(kv)).toEqual([["t1", [q("a"), { id: "b", lines: q("b").lines, part: "  one\n\ttwo" }]]]);
  keepLineQuotes([["t1", []]], kv);
  expect(m.size).toBe(0);
  m.set("ducter.linequotes.v1", "{nonsense");
  expect(readLineQuotes(kv)).toEqual([]);
});

test("a message kept while away goes with its lines, and a resend carries them", () => {
  expect(frameOf({ kind: "task_send", device: "d", taskId: "t1", clientId: "c", text: "", quotes: [q("a")], at: 0 })).toEqual({ t: "task_send", taskId: "t1", clientId: "c", text: "", quotes: [q("a")] });
  expect(src("store.ts")).toContain("{ quotes: sd.quotes }");
});

test("a note stands under its own side's last line, and nowhere when they aren't shown", () => {
  const rows = patchLines("@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three");
  expect(rowsOfLines(rows, { path: "a", side: "new", from: 2, to: 3 })).toEqual([3, 4]);
  expect(rowsOfLines(rows, { path: "a", side: "old", from: 2, to: 2 })).toEqual([2, 2]);
  expect(rowsOfLines(rows, { path: "a", side: "new", from: 40, to: 41 })).toBeUndefined();
});

test("just told what isn't right, its work isn't offered to merge until it has begun on it", () => {
  const ev = (seq: number, kind: string, role?: string) => ({ seq, kind, body: { role } }) as never;
  const task = (events: never[], sends: object[] = [], lastReportSeq = 5) => ({ events, sends, lastReportSeq }) as never;
  expect(toldAndQuiet(task([ev(5, "report")]), undefined)).toBe(false);
  expect(toldAndQuiet(task([ev(5, "report")], [{ quotes: [q("a")] }]), undefined)).toBe(true); // on its way, or kept over a reload
  expect(toldAndQuiet(task([ev(5, "report")], [{ quotes: [q("a")], failed: "no" }]), 5)).toBe(true);
  expect(toldAndQuiet(task([ev(5, "report"), ev(6, "task_event", "user"), ev(7, "task_event", "system")]), 5)).toBe(true);
  expect(toldAndQuiet(task([ev(5, "report"), ev(6, "task_event", "user"), ev(7, "task_event", "tool")]), 5)).toBe(false);
  expect(toldAndQuiet(task([], [], 9), 5)).toBe(false); // its page was closed meanwhile
});

test("one Quote: the shared chips and words, in the composer, the sent bubble and a held message", () => {
  const v = src("views.tsx");
  expect(v).toContain("<LineQuoteChips task={task} />");
  expect(v).toContain("splitLineQuotes(h.text)");
  expect(src("transcript.tsx")).toContain("<SentLines task={task} lines={b.quoted} />");
  expect(src("line-quotes.tsx")).toContain("<PointChips");
  expect(src("line-quotes.tsx")).toContain("ev.isComposing || ev.keyCode === 229");
  // A held message's own words are what is changed; what stands after them stays.
  expect(v).toContain("setEditing({ id: h.id, text: splitRefs(h.text).text })");
  expect(Object.keys(quoteWords.zh)).toEqual(Object.keys(quoteWords.en));
});
