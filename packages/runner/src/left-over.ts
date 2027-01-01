// D1303: the home's side of what a finished task leaves that no build makes again (left-tidy.ts removes it, on its computer).
//
// The author's rule, 2027-01-01: a loose file over 50 MB in the scratch of a task finished at least 7 days ago, outside any
// working copy; never a result or evidence handed over, never uncommitted work. "Handed over" is read generously: any place
// that names the file, a folder on its way or its task's scratch keeps it, in any way of writing it. What reads too much only
// keeps a file longer; what reads too little loses one. So words are matched, never judged. A container is asked about the same.
import type { TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { LEFT_OVER_MS } from "./left-tidy.ts";

export const ENDED = ["done", "done_claimed", "failed", "superseded", "dropped"];

/** Long over, and nothing holds it: its leftovers may be looked at. `hold`: pinned, kept by a Keep, waiting, a PR open; `group`: its piece of work goes on. */
export const longOver = (c: Pick<TaskCard, "attention" | "updatedAt">, o: { hold?: unknown; group?: boolean; busy: boolean }, now: number): boolean =>
  ENDED.includes(c.attention) && !o.busy && !o.hold && !o.group && now - Date.parse(c.updatedAt) >= LEFT_OVER_MS;

/** A big file (its path in its task's scratch), or a container (its name, and `id`). */
export interface Thing {
  task: string;
  name: string;
  id?: string;
}
/** How far the Log was read for it. One that was named once is named for good, whatever became of the file since. */
export interface Asked extends Thing {
  upto: number;
  named?: true;
}
/** Words as they are compared: what JSON and a link's %20 hide, one way of writing é, no case. */
export function plain(words: string): string {
  let w = words.replaceAll('\\"', '"').replaceAll("\\n", "\n").replaceAll("\\\\", "\\").normalize("NFC").toLowerCase();
  try {
    if (/%[0-9a-f]{2}/.test(w)) w += `\n${decodeURIComponent(w.replace(/%(?![0-9a-f]{2})/g, "%25")).normalize("NFC").toLowerCase()}`;
  } catch {}
  return w;
}
const LETTER = /[a-z0-9_\u00c0-\u024f-]/;
/** As a word of its own: `release`, never the one in `released`. */
function word(w: string, x: string): boolean {
  for (let i = w.indexOf(x); i >= 0; i = w.indexOf(x, i + 1)) if (!(LETTER.test(x[0]!) && LETTER.test(w[i - 1] ?? " ")) && !(LETTER.test(x.at(-1)!) && LETTER.test(w[i + x.length] ?? " "))) return true;
  return false;
}
const escape = (s: string) => s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
const FOLDER = /folder|director(y|ies)|\bscratch\b|文件夹|目录/;
/**
 * Whether words (as `plain` gives them) speak of it: its name, with or without its ending; any folder on its way, as a word;
 * a pattern that fits it (`*.dmg`); or its task's whole scratch. `near`: words of its own task, or ones that name that task.
 */
export function speaksOf(t: Thing): (w: string, near: boolean) => boolean {
  const parts = plain(t.name).split("/");
  const name = parts.at(-1)!;
  const stem = t.id ? "" : name.replace(/(\.tar)?\.[^.]+$/, "");
  const folders = parts.slice(0, -1).filter((x, i) => x && !(i === 0 && x === "tmp")); // its TMPDIR, which Ducter names
  const id = t.task.toLowerCase();
  const at = new RegExp(`(?<!from )scratch(?![\\w-])(/${escape(id)}(?![\\w-]))?(/+[^\\s"'\`)\\]>*,;:.]|/+\\.[\\w])?`, "g");
  return (w, near) => {
    if (w.includes(name) || (stem && word(w, stem)) || folders.some((f) => word(w, f)) || (t.id && word(w, t.id.slice(0, 12)))) return true;
    if (t.id) return false;
    if (w.includes("scratch")) for (const m of w.matchAll(at)) if (!m[2] && (m[1] || near)) return true;
    if (/[*?]/.test(w))
      for (const [g] of w.matchAll(/[^\s"'`()<>,;:/]{0,200}[*?][^\s"'`()<>,;:/]{0,200}/g))
        if (/[a-z0-9\u0080-\uffff]/.test(g) && new RegExp(`^${escape(g).replace(/\*+/g, ".*").replaceAll("?", ".")}$`).test(name)) return true;
    return false;
  };
}

const STRETCH = 1000;
/** The home goes on with its own work between two reads. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));
/** Which tasks' agents worked in another task's scratch, by that other task, and how far the Log was read for it. */
export interface Visits {
  upto: number;
  by: Record<string, string[]>;
}
/**
 * Reads the Log once for all of them, in short stretches: every word anywhere but an agent's own steps, and of those only who
 * was in whose scratch. Marks what is named and how far it read; false: this Log can't be asked.
 */
export async function readNames(log: LogStore, things: Asked[], visits: Visits, known: (task: string) => boolean): Promise<boolean> {
  if (!log.words) return false;
  const end = log.head() + 1;
  const open = things.filter((t) => !t.named).map((t) => ({ t, says: speaksOf(t), id: t.task.toLowerCase() }));
  for (let at = Math.min(visits.upto, ...open.map((o) => o.t.upto)); at < end; at += STRETCH) {
    const upto = Math.min(end, at + STRETCH);
    for (const e of log.words(at, upto, upto > visits.upto)) {
      const of = e.stream.startsWith("task:") ? e.stream.slice(5) : undefined;
      if (e.step) {
        if (e.seq >= visits.upto) for (const [, id] of e.text.matchAll(/scratch\/([A-Za-z0-9_-]+)/g)) if (id !== of && of && known(id!) && !visits.by[id!]?.includes(of)) (visits.by[id!] ??= []).push(of);
        continue;
      }
      let w: string | undefined;
      for (const { t, says, id } of open) {
        if (t.named || e.seq < t.upto) continue;
        w ??= plain(e.text);
        // Another task was sent to this folder.
        if ((of !== undefined && of !== t.task && w.includes(`scratch/${id}`)) || says(w, of === t.task || w.includes(id))) t.named = true;
      }
    }
    await breathe();
  }
  visits.upto = Math.max(visits.upto, end);
  for (const { t } of open) t.upto = Math.max(t.upto, end);
  return true;
}
/** Whether a task's last words (its last report, its agent's last word) send somebody to a folder: then everything of it stays. */
export function endsAtFolder(log: LogStore, task: string): boolean {
  const stream = `task:${task}`;
  const said = log.read({ stream, kinds: ["task_event"], limit: 200 }).filter((e) => (e.body as { role?: string }).role === "assistant").at(-1);
  return [...log.read({ stream, kinds: ["report"], limit: 1 }), ...(said ? [said] : [])].some((e) => FOLDER.test(plain(JSON.stringify(e.body))));
}
