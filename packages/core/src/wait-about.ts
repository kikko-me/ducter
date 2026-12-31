// D1280: which pull request a wait is about, by its records: the command it runs, else a reference written in full
// in its words. A bare number says which only to whoever knows whose number it is.
import type { CheckSpec } from "@ducter/protocol";
import { refsInCheck } from "./holdings.ts";

type Wait = { check?: CheckSpec; watch?: unknown; reason?: string };

const LINK = /https?:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/gi;
const FULL = /(?<![\w./#-])([\w.-]+\/[\w.-]+#\d+)(?!\w)/g;
const GH = /\bgh\s+(pr|issue)\s+[a-z-]+\s+(\d+)\b/i;
const REPO = /(?:^|\s)(?:--repo|-R)[=\s]([\w.-]+\/[\w.-]+)/;

/** What its command reads: pull requests in full, and whether it names a repository or an issue at all. */
function read(w: Wait): { prs: string[]; named: boolean } {
  const prs = new Set<string>();
  let named = false;
  for (const c of [w.check, w.watch as CheckSpec | undefined]) {
    for (const r of refsInCheck(c)) (named = true), r.kind === "pr" && prs.add(r.ref);
    const s = (c?.argv ?? []).join(" ");
    const repo = REPO.exec(s)?.[1]?.toLowerCase();
    const gh = GH.exec(s);
    if (repo) named = true;
    if (repo && gh?.[1]!.toLowerCase() === "pr") prs.add(`${repo}#${gh[2]}`);
  }
  return { prs: [...prs], named };
}

/** The pull requests it names in full, and the bare numbers its words use when nothing else says what they number. */
export function waitAbout(w: Wait): { prs: string[]; bare: number[] } {
  const by = read(w);
  if (by.named) return { prs: by.prs, bare: [] };
  const prs = new Set<string>();
  // An address is taken out whole: its #12 is a place in a page.
  const said = String(w.reason ?? "").replace(LINK, (_, repo: string, n: string) => (prs.add(`${repo}#${n}`.toLowerCase()), " ")).replace(/\w+:\/\/\S+/g, " ");
  for (const m of said.matchAll(FULL)) prs.add(m[1]!.toLowerCase());
  return { prs: [...prs], bare: prs.size ? [] : [...new Set([...said.matchAll(/(?<![\w/&])#(\d+)(?!\w)/g)].map((m) => Number(m[1])))] };
}
