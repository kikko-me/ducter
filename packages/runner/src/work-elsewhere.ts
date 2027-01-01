// D1306: a task's work on a computer of the person's that isn't its own, reached by plain ssh. Ducter learns of it two ways: the task's
// command names one of its computers, and then the task hears where its files go there; and folders right in the home folder that carry a
// task's id are counted there. Counted only: nothing ever promised that a folder outside scratch is Ducter's, so none is cleared.
import { readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ducterFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { sizes } from "./scratch-size.ts";

export interface ReachedComputer {
  id: string;
  name: string;
  /** What else it is called: its host name. */
  host?: string;
  /** Where its tasks' scratch folders are. Undefined: an older Ducter there doesn't say. */
  scratch?: string;
}
/** A folder that carries a task's id, outside everything Ducter made. */
export interface TaskFolder {
  task: string;
  path: string;
  bytes: number;
}

const first = (host: string) => host.toLowerCase().split(".")[0]!;
/** The computers a command reaches over ssh: one of these programs, and a word that is a computer's name as an address. */
export function reaches(command: string, all: readonly ReachedComputer[]): ReachedComputer[] {
  if (!/(?:^|[\s;&|('"`/])(?:ssh|scp|sftp|rsync)\s/.test(command)) return [];
  const words = new Set(command.split(/[\s'"`;&|()<>]+/).map((w) => first(w.replace(/^(?:ssh|sftp|rsync):\/\//, "").replace(/^[^@/:]*@/, "").replace(/[:/].*$/, ""))));
  return all.filter((c) => [c.name, c.host].some((n) => !!n && words.has(first(n))));
}
/** Said once to a task that reaches one. Facts, and the one place that is its own there. */
export const ownPlaceThere = (name: string, folder: string) =>
  `From Ducter: ${name} is one of the user's computers, and this task has a folder of its own there, like the one here: ${folder} (make it if it isn't there). From here on, what you put on ${name} for this task goes in it. Ducter counts only that one as yours: builds idle there for some hours are cleared, and working copies untouched for days are saved, then cleared. Folders elsewhere on it are left for you to clear.`;

/** Folders right in the home folder whose name has one of these tasks' ids in it, whole; never by the look of a name. Reads only. */
export async function taskFolders(dataDir: string, ids: readonly string[], home = homedir()): Promise<TaskFolder[]> {
  if (process.platform === "win32") return []; // no du
  const real = (p: string) => realpath(p).catch(() => p);
  const ours = await Promise.all([dataDir, ducterFolder({ dataDir }).path].map(real));
  const known = new Set(ids.filter((id) => id.length >= 8));
  const found = new Map<string, string>();
  for (const e of await readdir(home, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory()) continue;
    const at = await real(join(home, e.name));
    if (ours.some((o) => o === at || o.startsWith(`${at}/`))) continue;
    const task = idIn(e.name, known);
    if (task) found.set(`./${e.name}`, task);
  }
  if (!found.size) return [];
  const bytes = await sizes(home, [...found.keys()], true);
  return [...found].map(([n, task]) => ({ task, path: join(home, n.slice(2)), bytes: bytes.get(n) ?? 0 })).sort((a, b) => b.bytes - a.bytes);
}
/** The one known id that stands in a name with no letter or digit right before or after it. Two of them: nobody can say whose it is. */
function idIn(name: string, known: ReadonlySet<string>): string | undefined {
  const hits = [...known].filter((id) => name.includes(id) && name.split(id).some((_, i, parts) => i > 0 && !/[A-Za-z0-9]$/.test(parts[i - 1]!) && !/^[A-Za-z0-9]/.test(parts[i]!)));
  return hits.length === 1 ? hits[0] : undefined;
}
