// D1285: 直接改 / a small edit in place, the part with no view: what is being typed in a task's change, kept on this
// device until it is saved or let go, and where its lines are when the file moved on. The Mac's twin is changesedit.go.
import type { PatchLine } from "@ducter/protocol";
import { looksSecret } from "./store.ts";

export interface LineEdit {
  /** The save's own word: written once under it, however often it is sent. */
  id: string;
  /** The box it is typed in, when a save of it went and they typed on: that one stays. */
  box?: string;
  path: string;
  /** Its lines in `was`, the whole file as it was when they opened it (undefined: from before a restart, to be found). */
  from: number;
  to: number;
  was?: string;
  before: string | null;
  text: string;
  /** Where those lines are in what is shown now. */
  at?: { from: number; to: number };
  /** Closed with something typed. */
  shut?: true;
  saving?: true;
  err?: string;
  /** The task wrote in this file since: elsewhere, or on these very lines. */
  moved?: "elsewhere" | "here";
  /** The lines aren't in the file any more, so there is nowhere to write it. */
  lost?: true;
  /** Both changed them: the file as it is, the task's lines (from..to), and theirs for the same place. */
  clash?: { text: string; from: number; to: number; now: string | null; yours: string | null };
}
/** One they saved on this stay at the page: what undoes it. */
export interface SavedEdit {
  id: string;
  path: string;
  from: number;
  to: number;
  /** The file as the save left it. */
  file: string;
  before: string | null;
  undoing?: true;
  err?: string;
}

export const typed = (e: LineEdit) => e.text !== (e.before ?? "") || (e.before === null && e.text !== "");
/** What goes to the file: nothing left in the box takes the lines out. */
export const newText = (e: LineEdit): string | null => (e.text === "" ? null : e.text);
const bare = (t: string) => t.replace(/\r$/gm, "");
/** Saved as `sent`, and typed on since: what is in the box now stands on what was saved. True: there is something. */
export function typedOn(e: LineEdit, sent: string | null, a: { text: string; from: number; to: number }, id: string): boolean {
  if (newText(e) === sent) return false;
  e.box ??= e.id;
  Object.assign(e, { id, was: a.text, from: a.from, to: a.to, before: sent, at: { from: a.from, to: a.to } });
  delete e.moved;
  return true;
}
/** Both wrote on it. Choosing theirs over what stands there now is a new edit, not the same save again: it goes under a
 *  word of its own, and that choice sent again stays the same one. */
export function clashed(e: LineEdit, a: { text: string; from: number; to: number; now?: string | null; yours?: string | null }, id: string) {
  e.box ??= e.id;
  e.id = id;
  e.clash = { text: a.text, from: a.from, to: a.to, now: a.now ?? null, yours: a.yours ?? null };
}
export const linesIn = (file: string, from: number, to: number): string | null => (to < from ? null : bare(file.split("\n").slice(from - 1, to).join("\n")));

/** The picked rows as lines of the file as it is: what was removed isn't in it. None: nothing there to edit. */
export function editable(rows: readonly PatchLine[], a: number, b: number): { from: number; to: number; text: string } | undefined {
  const got = rows.slice(Math.min(a, b), Math.max(a, b) + 1).filter((r) => r.k !== "del" && r.k !== "hunk" && r.b !== undefined);
  if (!got.length || got.some((r, i) => i && r.b !== got[i - 1]!.b! + 1)) return undefined;
  const text = bare(got.map((r) => r.text).join("\n"));
  return /^(?:<{7}|={7}|>{7})(?: |$)/m.test(text) ? undefined : { from: got[0]!.b!, to: got.at(-1)!.b!, text };
}

/** The rows that stand on these lines of the file, and the row after which something about them goes (-1: none here). */
export function rowsAt(rows: readonly PatchLine[], from: number, to: number): { rows?: [number, number]; after: number } {
  let a = -1, b = -1, before = -1;
  rows.forEach((r, i) => {
    if (r.k === "del" || r.k === "hunk" || r.b === undefined) return;
    if (r.b === from - 1) before = i;
    if (r.b < from || r.b > to) return;
    if (a < 0) a = i;
    b = i;
  });
  return a < 0 ? { after: to < from ? before : -1 } : { rows: [a, b], after: b };
}

/** Whether a file differs from what it was by these lines only: nothing in it they haven't seen. */
export function onlyThis(was: string, from: number, to: number, text: string | null, now: string): boolean {
  const l = bare(was).split("\n");
  return [...l.slice(0, from - 1), ...(text === null ? [] : text.split("\n")), ...l.slice(to)].join("\n") === bare(now);
}

/** Lines kept from before a restart, found again in the file as it is: at their place, or where they are the only ones. */
export function findAgain(file: string, e: Pick<LineEdit, "from" | "to" | "before">): { from: number; to: number } | undefined {
  if (e.before === null) return undefined;
  if (linesIn(file, e.from, e.to) === e.before) return { from: e.from, to: e.to };
  const all = bare(file).split("\n"), want = e.before.split("\n"), at: number[] = [];
  for (let i = 0; i + want.length <= all.length && at.length < 2; i++) if (want.every((l, j) => all[i + j] === l)) at.push(i + 1);
  return at.length === 1 && e.before.trim() ? { from: at[0]!, to: at[0]! + want.length - 1 } : undefined;
}

// ---------- kept on this device ----------

type Kv = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const KEY = "ducter.lineedits.v1";
const kv = (): Kv | undefined => {
  try {
    return typeof localStorage === "object" ? localStorage : undefined;
  } catch {
    return undefined;
  }
};
const num = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

export function readEdits(s: Kv | undefined = kv()): Map<string, LineEdit[]> {
  const out = new Map<string, LineEdit[]>();
  try {
    for (const [task, list] of JSON.parse(s?.getItem(KEY) ?? "[]") as [string, LineEdit[]][]) {
      const ok = (Array.isArray(list) ? list : []).filter((e) => typeof e?.path === "string" && num(e.from) && num(e.to) && typeof e.text === "string" && typeof e.before === "string");
      if (typeof task === "string" && ok.length) out.set(task, ok.map((e) => ({ id: typeof e.id === "string" ? e.id : `r${crypto.randomUUID()}`, path: e.path, from: e.from, to: e.to, before: e.before, text: e.text, shut: true })));
    }
  } catch {}
  return out;
}
/** Only what was typed and the lines it is for, never the file; what looks like a key is never written down. */
export function keepEdits(all: ReadonlyMap<string, LineEdit[]>, s: Kv | undefined = kv()) {
  try {
    const kept = [...all].map(([t, l]) => [t, l.filter((e) => typed(e) && e.before !== null && !looksSecret(e.text) && !looksSecret(e.before)).map(({ id, path, from, to, before, text }) => ({ id, path, from, to, before, text })).slice(-10)] as const).filter(([, l]) => l.length).slice(-20);
    if (kept.length) s?.setItem(KEY, JSON.stringify(kept));
    else s?.removeItem(KEY);
  } catch {}
}

/** What is typed and not saved, by task. */
export const drafts = readEdits();
/** The files of a task where something is typed and not saved. */
export const unsavedEdits = (id: string): string[] => [...new Set((drafts.get(id) ?? []).filter(typed).map((e) => e.path))];
