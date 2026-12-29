// D1227: the one way `pr_finish` is ever kept. The person says it; the partner names the owners or
// repositories in their words, and a card goes up whose scope this file writes, never the model. Their own tap on
// that card's Go keeps exactly what it said. No words, no other card and no relayed yes keeps it.
import { words, type Bodies, type LangTag, type LogEvent, type StandingView } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { channelOf, DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import type { StandingStore } from "./standing.ts";

const CARD = {
  zh: {
    ask: "以后 {where} 里你自己的 PR 由我收尾，不再问你？\n\n我会发 /lgtm；没有自动合并的仓库，我直接合并。\n\n只限你或你的任务开的 PR，而且另一个任务独立复查过当前提交并通过，检查全绿，没人要求等。\n\n每个仓库第一次合并前，我先问你一次：除了仓库自己的工作流，还有没有别的会跟着发版或部署。那些我看不到。\n\n草稿、别人的 PR、发版和部署，照旧问你。每一个都记在「替你做过的」里，随时能在设置里收回。",
    go: "以后不用问我", hold: "先不要", join: "、",
    deploys: "合并到 {repo} 之后，除了仓库自己的工作流，还有别的会跟着发版或部署吗？\n\n比如托管平台看到新代码就自动上线。仓库里的工作流我会自己看，仓库外面的我看不到。\n\n没有的话，这里复查通过的 PR 我就照你说的直接收尾。有的话，这里每次合并前都问你。每个仓库只问这一次。",
    no: "没有", yes: "有，每次问我",
  },
  en: {
    ask: "Finish your own pull requests in {where} from now on, without asking you?\n\nI post /lgtm. Where the repository has no auto-merge, I merge directly.\n\nOnly ones you or your tasks opened, once another task has independently reviewed the present commit and passed it, every check is green and nobody asks to wait.\n\nBefore the first merge in each repository I ask you once whether anything besides its own workflows releases or deploys. I can't see that myself.\n\nDrafts, other people's pull requests, releases and deployments still ask you. Each one is in Done for you, and you can take this back in Settings any time.",
    go: "Don't ask me again", hold: "Not now", join: ", ",
    deploys: "After a merge into {repo}, does anything besides its own workflows release or deploy?\n\nA hosting service that puts new code live by itself, for example. I read the workflows in the repository myself, but I can't see what runs outside it.\n\nIf nothing does, I finish reviewed pull requests here as you said. If something does, I ask you before each merge here. I ask this once for each repository.",
    no: "Nothing does", yes: "Something does, ask me each time",
  },
};
/** A Go given right before Ducter stopped is kept at the next start; an older one was, or was taken back since. */
const REPLAY_MS = 24 * 3_600_000;

/** Whole owners or repositories, each said by its whole name; undefined when one isn't. */
export function ownersIn(orgs: readonly string[], said: string): string[] | undefined {
  const all = [...new Set(orgs.map((x) => x.trim().toLowerCase().replace(/^@|^(?:https:\/\/)?github\.com\/|\/+$/g, "")))];
  const named = (x: string) => {
    if (!/^[\w.-]+(\/[\w.-]+)?$/.test(x)) return false;
    // `acme` is not in "acme-corp", "acme.dev" or "acme/app": that names only the repository.
    return new RegExp(`(?<![\\w./-])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-]|\\.\\w)`, "iu").test(said.replace(/https:\/\/github\.com\/|github\.com\//gi, " "));
  };
  return all.length && all.every(named) ? all : undefined;
}

export interface FinishCard {
  /** Puts the card up (or finds the one that is up already). Undefined: the words don't name one of them whole. */
  ask(a: { orgs: readonly string[]; said: string; persona?: string; seq?: number }): { orgs: string[]; already?: true } | undefined;
  /** What they answered about a merge in this repository; `ask`: not yet, so the card goes up, once. */
  deploys(repo: string, ask: boolean): "yes" | "no" | undefined;
  stop(): void;
}

export function createFinishCard(o: { log: LogStore; standing: Pick<StandingStore, "keepFinish" | "list" | "deploys" | "keepDeploys">; open: () => Bodies["decision"][]; lang: () => LangTag | undefined; now?: () => number; kept?: (s: StandingView) => void }): FinishCard {
  const cardOf = (id: string) => o.log.read({ kinds: ["decision"], text: id, limit: 50 }).find((e) => (e.body as Bodies["decision"]).decisionId === id && e.origin === "partner")?.body as Bodies["decision"] | undefined;
  const heard = (e: LogEvent) => {
    const r = e.body as Bodies["decision_resolved"];
    if (r.by !== "user" || r.relayed || e.origin !== "user") return;
    const card = r.option === "go" || r.option === "hold" ? cardOf(r.decisionId) : undefined;
    // Only one given while the permission has stood: taken back, it took the answers before with it.
    const under = (repo: string) => o.standing.list().some((s) => s.action === "pr_finish" && s.createdAt < e.ts && s.orgs!.some((x) => x === repo.toLowerCase() || x === repo.toLowerCase().split("/")[0]));
    if (card?.deploys && !o.standing.deploys(card.deploys.repo) && under(card.deploys.repo)) o.standing.keepDeploys(card.deploys.repo, r.option === "go" ? "no" : "yes");
    const f = r.option === "go" ? card?.finish : undefined;
    if (!f) return;
    const s = o.standing.keepFinish({ card: r.decisionId, orgs: f.orgs, quote: f.said, at: e.ts, ...(f.seq !== undefined ? { seq: f.seq } : {}) });
    if (s) o.kept?.(s);
  };
  const since = (o.now ?? Date.now)() - REPLAY_MS;
  for (const e of o.log.read({ kinds: ["decision_resolved"], limit: 2000 })) if (Date.parse(e.ts) > since) heard(e);
  const off = o.log.subscribe((e: LogEvent) => void (e.kind === "decision_resolved" && heard(e)));
  const put = (persona: string | undefined, body: Omit<Bodies["decision"], "decisionId" | "defaultOption" | "reversible">) =>
    void o.log.append({ stream: channelOf(persona), origin: "partner", kind: "decision", ...(persona ? { persona } : {}), body: { decisionId: `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, defaultOption: "hold", reversible: false, ...body } });
  return {
    deploys(repo, ask) {
      const had = o.standing.deploys(repo);
      if (!had && ask && !o.open().some((d) => d.deploys?.repo === repo)) {
        const w = words(CARD, o.lang());
        put(undefined, { question: w.deploys.replace("{repo}", () => repo), goLabel: w.no, holdLabel: w.yes, deploys: { repo } });
      }
      return had;
    },
    ask(a) {
      const orgs = ownersIn(a.orgs, a.said);
      if (!orgs) return undefined;
      const same = (x: readonly string[] | undefined) => x?.length === orgs.length && orgs.every((y) => x.includes(y));
      if (o.open().some((d) => same(d.finish?.orgs))) return { orgs, already: true };
      const w = words(CARD, o.lang());
      const persona = a.persona && a.persona !== DEFAULT_PARTNER ? a.persona : undefined;
      put(persona, { question: w.ask.replace("{where}", () => orgs.join(w.join)), goLabel: w.go, holdLabel: w.hold, finish: { orgs, said: a.said, ...(a.seq !== undefined ? { seq: a.seq } : {}) } });
      return { orgs };
    },
    stop: off,
  };
}
