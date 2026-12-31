// D1293: a whole file being typed in (Files), the part with no view. Rule B of D1285: a save goes under one word of its own
// however often it is sent, against the file as it was opened, and what the task wrote since stays. The Mac's: fileedit.go.
import { composed, type WbAnswer, type WbClash, type WbRequest } from "@ducter/protocol/src/workbench.ts";

type WriteReq = Extract<WbRequest, { op: "write" }>;
type Wrote = Extract<WbAnswer, { op: "write" }>;
export interface FileEdit {
  /** The save's own word. */
  id: string;
  /** What was typed on: the file as they opened it, or as they last sent it. */
  was: string;
  /** The version of that file; "": it was never one on disk. */
  base: string;
  draft: string;
  saving?: true;
  err?: string;
  /** An answer never came: whether that save is in the file isn't known, whatever stands in the editor by now. */
  lost?: true;
  /** The task deleted the file, or gave it another name. */
  gone?: true;
  /** Both wrote on the same lines; `text` is the file they are shown it from. */
  clash?: { text: string; version: string; merged: string; list: WbClash[]; picks: ("mine" | "its" | undefined)[] };
}
const bare = (t: string) => t.replace(/\r$/gm, "");
let n = 0;
const word = () => `w${Date.now().toString(36)}${++n}`;

export const startEdit = (a: { text: string; version: string }): FileEdit => ({ id: word(), was: a.text, base: a.version, draft: bare(a.text) });
export const unsaved = (e: FileEdit) => !!e.lost || e.draft !== bare(e.was);
/** Kept for when they come back to it. */
export const keeps = (e: FileEdit) => !!e.saving || !!e.err || unsaved(e);

/** Sends it. saved: the file as it is now, and whether the task's own changes are in it beside theirs; more: they typed on
 *  meanwhile, and that isn't saved. choose: nothing was written. An error is thrown; what is typed stays. */
export async function saveFile(e: FileEdit, path: string, write: (r: WriteReq) => Promise<Wrote>): Promise<{ to: "saved"; text: string; version: string; both: boolean; more: boolean } | { to: "choose" } | { to: "here" }> {
  const sent = e.draft;
  const a = await write({ op: "write", path, text: sent, base: e.base, was: e.was, id: e.id, ...(e.gone ? { back: true as const } : {}) }).catch((x: { error?: string }) => {
    if (x?.error === "failed" || x?.error === "offline") e.lost = true;
    if (x?.error === "missing") e.gone = true;
    throw x;
  });
  delete e.lost, delete e.gone;
  if (a.clashes) {
    // Typed on meanwhile: that is what they would choose for, so they are asked with the next save.
    if (e.draft !== sent) return { to: "here" };
    e.id = word();
    e.clash = { text: a.text ?? "", version: a.version, merged: a.merged ?? "", list: a.clashes, picks: a.clashes.map(() => undefined) };
    return { to: "choose" };
  }
  const text = a.text ?? sent, both = bare(text) !== sent, more = e.draft !== sent;
  Object.assign(e, { id: word(), was: more ? sent : text, base: both && more ? "" : a.version });
  if (!more) e.draft = bare(text);
  return { to: "saved", text, version: a.version, both, more };
}

/** Where a clash stands, in the file as what they have chosen so far makes it: its first line's number, and the nearest
 *  line above and below with something on it. */
export interface Spot {
  from: number;
  above?: { n: number; text: string };
  below?: { n: number; text: string };
}
export function spotOf(c: NonNullable<FileEdit["clash"]>, i: number): Spot {
  const l = composed(c.merged, c.list, c.picks).split("\n"), many = (t: string | null) => (t === null ? 0 : t.split("\n").length);
  const x = c.list[i]!, from = x.from + c.list.slice(0, i).reduce((n, y, j) => n + (c.picks[j] === "mine" ? many(y.yours) - (y.to - y.from + 1) : 0), 0);
  const near = (at: number, by: 1 | -1) => {
    for (let n = at; n >= 1 && n <= l.length; n += by) if (l[n - 1]!.trim()) return { n, text: l[n - 1]! };
  };
  const above = near(from - 1, -1), below = near(from + x.to - x.from + 1, 1);
  return { from, ...(above ? { above } : {}), ...(below ? { below } : {}) };
}

/** One clash decided. True: that was the last one, and what they chose is in the editor, to be saved. */
export function choose(e: FileEdit, i: number, who: "mine" | "its"): boolean {
  const c = e.clash!;
  c.picks[i] = who;
  if (c.picks.includes(undefined)) return false;
  Object.assign(e, { was: c.text, base: c.version, draft: composed(c.merged, c.list, c.picks) });
  delete e.clash;
  return true;
}
