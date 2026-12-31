// D1285: the order in which a change is worth reading, and what of it says nothing new. By rule, from the patch alone:
// code before notes and settings, tests after, the most changed lines first; then the files with one and the same
// change, and those a tool wrote. Chosen on this repository's own pull requests, where a later fix shows which file
// held the mistake (design/workbench.md).
import type { WbChange } from "./workbench.ts";

export type Made = "lock" | "snapshot" | "generated" | "packed";
/** Files whose change is one and the same: `alike` in WbChange is its place in this list. */
export interface WbAlike {
  lines: { k: "add" | "del"; text: string }[];
  files: number;
  /** Files that hold this change and something besides: they are not in the group. */
  besides?: number;
}

const LOCK = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|bun\.lockb?|yarn\.lock|pnpm-lock\.yaml|go\.sum|Cargo\.lock|poetry\.lock|uv\.lock|Gemfile\.lock|composer\.lock|Podfile\.lock)$/;
const TEST = /(?:^|\/)(?:tests?|__tests__|specs?|fixtures|e2e|testdata)\/|[._](?:test|spec)\.\w+$|(?:^|\/)test_[^/]+\.py$/i;
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|go|py|rb|rs|java|kt|kts|swift|m|mm|c|cc|cpp|h|hpp|cs|php|scala|ex|exs|sql|css|scss|less|html|sh|bash|zsh|lua|dart|zig|proto|graphql|tf)$/i;
const SAYS_MADE = /generated.{0,60}do not edit|do not edit.{0,60}generated|@generated\b/i;

interface Patch {
  changed: string[];
  /** The unchanged lines right around what changed. */
  near: string[];
}

/** One `git diff` of many files, by path (a deleted file by the one it had). */
export function patchesOf(diff: string): Map<string, Patch> {
  const out = new Map<string, Patch>();
  let p: Patch | undefined, from = "", at = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("diff --git ")) (p = undefined), (at = 0);
    else if (!at && l.startsWith("--- ")) from = l.slice(6);
    else if (!at && l.startsWith("+++ ")) out.set(l === "+++ /dev/null" ? from : l.slice(6).replace(/\t$/, ""), (p = { changed: [], near: [] }));
    else if (l.startsWith("@@")) at = 1;
    else if (p && at) {
      if (l[0] === "+" || l[0] === "-") p.changed.push(l);
      else if (l[0] === " ") p.near.push(l.slice(1).trim());
    }
  }
  return out;
}

export function madeBy(path: string, p?: Patch, first: readonly string[] = []): Made | undefined {
  if (LOCK.test(path)) return "lock";
  if (/\.snap$/.test(path)) return "snapshot";
  if (/\.(?:gen|generated|pb)\.\w+$|_pb2\.py$/.test(path) || first.some((l) => SAYS_MADE.test(l))) return "generated";
  if (/\.min\.(?:js|css)$/.test(path) || (p && p.changed.length > 0 && p.changed.reduce((n, l) => n + l.length, 0) / p.changed.length > 1000)) return "packed";
  return undefined;
}

/** The lines around a change, with the file's own name taken out: the same place in NoteTime.tsx and in WeekTime.tsx. */
function around(path: string, p: Patch): string {
  const own = path.split("/").pop()!.replace(/(?:[._](?:test|spec))?\.\w+$/, "");
  return p.near.map((l) => (own.length > 2 ? l.replaceAll(own, "_") : l)).join("\n");
}

/** The files in the order to read them, each marked with what a tool wrote or what it is the same as. */
export function readOrder(files: readonly WbChange[], patches: ReadonlyMap<string, Patch>, first?: (path: string) => string[]): { files: WbChange[]; alike: WbAlike[] } {
  const size = (f: WbChange) => (f.adds ?? 0) + (f.dels ?? 0);
  const marked = files.map((f): WbChange => {
    const made = madeBy(f.path, patches.get(f.path), f.binary || f.status === "deleted" ? [] : first?.(f.path));
    return { ...f, ...(made ? { made } : {}), ...(TEST.test(f.path) ? { test: true as const } : {}) };
  });
  const same = new Map<string, WbChange[]>();
  for (const f of marked) {
    const p = patches.get(f.path);
    if (f.made || f.clash || f.status !== "modified" || !p?.changed.length || p.changed.length > 40) continue;
    const key = `${p.changed.map((l) => l.trimEnd()).join("\n")}\0${around(f.path, p)}`;
    same.set(key, [...(same.get(key) ?? []), f]);
  }
  const alike: WbAlike[] = [];
  for (const g of [...same.values()].filter((g) => g.length >= 3).sort((a, b) => b.length - a.length)) {
    const lines = patches.get(g[0]!.path)!.changed;
    for (const f of g) f.alike = alike.length;
    alike.push({ lines: lines.map((l) => ({ k: l[0] === "+" ? "add" : "del", text: l.slice(1) })), files: g.length });
  }
  for (const [i, a] of alike.entries()) {
    const want = a.lines.map((l) => (l.k === "add" ? "+" : "-") + l.text.trim());
    const n = marked.filter((f) => f.alike === undefined && !f.made && want.every((l) => patches.get(f.path)?.changed.some((c) => c[0] + c.slice(1).trim() === l))).length;
    if (n) alike[i] = { ...a, besides: n };
  }
  const rank = (f: WbChange) => (f.clash ? -1 : f.made ? 4 : f.alike !== undefined ? 3 : f.test ? 2 : CODE.test(f.path) ? 0 : 1);
  marked.sort((a, b) => rank(a) - rank(b) || (a.alike ?? 0) - (b.alike ?? 0) || size(b) - size(a) || a.path.localeCompare(b.path));
  return { files: marked, alike };
}
