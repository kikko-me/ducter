// D1125, D1227: does a hand-off give this pull request? Shared by an Auto's reviewed pull requests leaving
// draft (ready-go.ts) and by who counts as an independent reviewer (pr-reviewed.ts).
import type { HandoffBody } from "@ducter/protocol";

/** Named with its repository (`mem#12`, `o/mem#12`, its link): a bare number could be another repository's. */
export function namesPr(text: string, repo: string, n: string): boolean {
  if (!text.includes(n)) return false; // most texts, asked once for every task in every list
  const [owner, name] = repo.split("/").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) as [string, string];
  return new RegExp(`(?<![\\w./-])(?:${owner}/)?${name}#${n}(?!\\d)|github\\.com/${owner}/${name}/pull/${n}(?!\\d)`, "i").test(text);
}

/** Named, or by a bare number that no other repository's name stands before. */
export function mayNamePr(text: string, repo: string, n: string): boolean {
  return namesPr(text, repo, n) || [...text.matchAll(new RegExp(`([\\w./-]*)#${n}(?!\\d)`, "g"))].some((m) => /^(pr|pull|mr|issue)?$/i.test(m[1]!));
}

/** What one pull request may be called by. `others`: the other repositories Ducter knows ("owner/name", small letters). */
export interface PrNames { pr: string; branch?: string; title?: string; commits?: readonly string[]; others?: ReadonlySet<string> }

/** 41 as 四十一 and 四一; a small one alone is any word ("一下"), so it needs 号 or PR beside it. */
function inChinese(n: string): RegExp | undefined {
  if (n.length > 8) return undefined;
  const four = (s: string) => [...s].map((c, i) => (c === "0" ? "零" : `${"零一二三四五六七八九"[Number(c)]}${["", "十", "百", "千"][s.length - 1 - i]}`)).join("").replace(/零+/g, "零").replace(/零$/, "");
  const [high, low] = [n.slice(0, -4), n.slice(-4)];
  const whole = `${high ? `${four(high)}万` : ""}${four(low)}`.replace(/^一十/, "十");
  const digits = [...n].map((c) => "零一二三四五六七八九"[Number(c)]).join("");
  return new RegExp(Number(n) > 10 ? `${whole}|${digits}` : `(pr|第|#)\\s*${whole}|${whole}\\s*[号號]`);
}
/**
 * Whether a text may be about it: its number however it is written ("PR 41", "PR 40,41", "41 号", "＃41", "四十一号"), one of its
 * commits, its branch or its title. It chooses what is read, so in doubt it says yes: a number is left out only as part of a
 * longer one, a decimal or a percentage, or behind another repository's full name (owner/name)
 * that Ducter knows: a bare name can be this one's folder.
 */
export function mayMean(x: PrNames): (text: string) => boolean {
  const [repo, n] = x.pr.toLowerCase().split("#") as [string, string];
  const number = new RegExp(`(?<![1-9]0{0,6}|\\d\\.0{0,6})${n}(?!\\d|\\.\\d|%)`);
  const spelled = inChinese(n);
  const known = new Set([...(x.others ?? [])].filter((r) => r !== repo));
  const named = /(?<![\w.-])([\w.-]+\/)?([\w.-]+)(?:#|\/pull\/)\d+/g;
  const parts = [x.branch, x.title, ...(x.commits ?? []).map((c) => c.slice(0, 7))].flatMap((s) => (s?.trim() ? [s.trim().normalize("NFKC").toLowerCase()] : []));
  return (text) => {
    const t = (/[^\x00-\x7f]/.test(text) ? text.normalize("NFKC") : text).toLowerCase();
    if (parts.some((p) => t.includes(p))) return true;
    if (spelled && /[一二三四五六七八九十]/.test(t) && spelled.test(t.replace(/〇/g, "零").replace(/两/g, "二"))) return true;
    return t.includes(n) && number.test(known.size ? t.replace(named, (m, o: string | undefined, r: string) => (known.has(`${o ?? ""}${r}`) ? " " : m)) : t);
  };
}

/** One hand-off often gives several pull requests; its record's item is only the first. */
export function handsOver(h: HandoffBody, repo: string, n: string): boolean {
  if (h.item.kind === "pr" && h.item.ref.toLowerCase() === `${repo}#${n}`.toLowerCase()) return true;
  return [h.said, ...(h.adds ?? []).map((a) => a.text)].some((x) => namesPr(x, repo, n));
}
