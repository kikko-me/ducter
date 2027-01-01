// D1303: the home's side of what a finished task leaves that no build makes again (left-tidy.ts removes it, on its computer).
//
// The author's rule, 2027-01-01: a loose file over 50 MB in the scratch of a task finished at least 7 days ago, outside any
// working copy; never a result or evidence handed over, never uncommitted work. "Handed over" is read generously: any place
// that names the file, its path or the folder it is in keeps it. What reads too much only keeps a file longer; what reads too
// little loses one. So words are matched, never judged.
import type { LogEvent, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { LEFT_OVER_MS } from "./left-tidy.ts";

export const ENDED = ["done", "done_claimed", "failed", "superseded", "dropped"];

/** Long over, and nothing holds it: its leftovers may be looked at. `hold`: pinned, kept by a Keep, waiting, a PR open; `group`: its piece of work goes on. */
export const longOver = (c: Pick<TaskCard, "attention" | "updatedAt">, o: { hold?: unknown; group?: boolean; busy: boolean }, now: number): boolean =>
  ENDED.includes(c.attention) && !o.busy && !o.hold && !o.group && now - Date.parse(c.updatedAt) >= LEFT_OVER_MS;

const plain = (s: string) => s.normalize("NFC").toLowerCase();
const escape = (s: string) => s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
/**
 * Whether these words name this file (its path in the task's scratch): by its name anywhere, by a folder it is in written as a
 * folder (`out/models`, `models/`), or by a pattern that fits it (`*.bin`).
 */
export function namesFile(words: string, path: string): boolean {
  let w = plain(words);
  try {
    if (/%[0-9a-f]{2}/.test(w)) w += `\n${plain(decodeURIComponent(w.replace(/%(?![0-9a-f]{2})/g, "%25")))}`;
  } catch {}
  const parts = plain(path).split("/");
  const name = parts.at(-1)!;
  if (w.includes(name)) return true;
  for (let i = 1; i < parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    if (dir !== "tmp" && (w.includes(`${dir}/`) || (i > 1 && w.includes(dir)))) return true;
    // The folder's own last name, said as a folder.
    if (i > 1 && w.includes(`${parts[i - 1]}/`)) return true;
  }
  for (const [g] of w.matchAll(/[^\s"'`()<>,;:]*[*?][^\s"'`()<>,;:]*/g)) {
    const last = g.split("/").at(-1)!;
    if (!/[a-z0-9\u0080-\uffff]/.test(last)) {
      if (g.length > last.length && plain(path).includes(g.slice(0, -last.length))) return true;
      continue;
    }
    if (new RegExp(`^${escape(last).replaceAll("*", ".*").replaceAll("?", ".")}$`).test(name)) return true;
  }
  return false;
}

const isStep = (e: LogEvent) => e.kind === "task_event" && (((e.body as { role?: string }).role === "tool") || !!(e.body as { tool?: unknown }).tool);
const text = (e: LogEvent) => JSON.stringify(e.body).replaceAll('\\"', '"').replaceAll("\\\\", "\\").replaceAll("\\n", "\n");
const PAGE = 400;
const STRETCH = 20_000;
/** The home goes on with its own work between two reads. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Which of a task's files were handed over, read from the whole Log: everything the task said or reported, every word, card,
 * picture, hand-off and record anywhere, what was said to any task, and every step of a task still going. `since`: how far each
 * file was read before. Answers the named ones and how far it read; undefined: this Log can't be asked.
 */
export async function handedOver(log: LogStore, task: string, files: string[], since: (path: string) => number, going: string[]): Promise<{ named: Set<string>; upto: number } | undefined> {
  if (!log.named) return undefined;
  const upto = log.head() + 1;
  const named = new Set<string>();
  const from = Math.min(...files.map(since));
  const left = () => files.filter((f) => !named.has(f));
  const take = (e: LogEvent) => {
    const w = text(e);
    for (const f of left()) if (namesFile(w, f)) named.add(f);
  };
  for (let at = from; at < upto && left().length; ) {
    const page = log.read({ stream: `task:${task}`, fromSeq: at, limit: PAGE });
    for (const e of page) if (!isStep(e)) take(e);
    if (page.length < PAGE) break;
    at = page.at(-1)!.seq + 1;
    await breathe();
  }
  const quoted = (s: string) => JSON.stringify(s).slice(1, -1);
  for (let at = from; at < upto && left().length; at += STRETCH) {
    const names = [...new Set(left().map((f) => quoted(f.split("/").at(-1)!)))];
    for (const e of log.named([...names, `scratch/${task}`], at, Math.min(upto, at + STRETCH))) {
      const w = text(e);
      if (e.stream === `task:${task}`) continue; // read above
      if (e.stream.startsWith("task:") && w.includes(`scratch/${task}`)) for (const f of left()) named.add(f); // another task was sent to this folder
      else take(e);
    }
    await breathe();
  }
  for (const s of going) {
    if (!left().length) break;
    if (log.read({ stream: `task:${s}`, text: `scratch/${task}`, limit: 1 }).length) for (const f of left()) named.add(f);
    await breathe();
  }
  return { named, upto };
}
