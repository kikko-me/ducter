// D1227: one made-up pull request on a fake GitHub that answers the real queries of pr-finish.ts and pr-merge.ts.
import type { GhRun } from "@ducter/protocol/src/git-login.ts";

export const HEAD = "6e40aaca4c0000000000000000000000000000aa";
export const NEXT = "7f51bbdb5d0000000000000000000000000000bb";
export const PR = "acme/board#41";
export const URL_ = "https://github.com/acme/board/pull/41";
export type J = Record<string, any>;

export const run1 = (name: string, x: J = {}) => ({ __typename: "CheckRun", name, status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-05-04T10:00:00Z", checkSuite: { app: { slug: "actions" }, workflowRun: { event: "pull_request", workflow: { name: "ci" } } }, ...x });
export const tide = (description = "Not mergeable. Needs approved, lgtm labels.") => ({ __typename: "StatusContext", context: "tide", state: "PENDING", description, createdAt: "2026-05-04T10:00:00Z", creator: { login: "tidy-bot" } });
export const roll = (state: string | null, ...nodes: J[]) => ({ statusCheckRollup: state === null ? null : { state, contexts: { totalCount: nodes.length, nodes } } });
export const some = (...nodes: J[]) => ({ totalCount: nodes.length, nodes });
export const note = (id: string, body: string, x: J = {}) => ({ id, author: { login: "rin" }, createdAt: "2026-05-04T09:00:00Z", updatedAt: "2026-05-04T09:00:00Z", body, ...x });
export const file = (text: string, x: J = {}) => ({ text, isTruncated: false, isBinary: false, ...x });

export interface World { /** Its commits by id, when there are more than the head. */ every?: string[]; /** The commits of its earlier heads, by head: what a compare with its base says. */ earlier?: Record<string, string[]>; patches: J[]; repo: J; pull: J; commit: J; way: J; reads: number; comments: number; merges: string[]; posts: string[]; onRead?: (n: number) => void; onPost?: (body: string) => void; dead?: boolean }
export const world = (): World => ({
  repo: { nameWithOwner: "acme/board", viewerPermission: "WRITE", defaultBranchRef: { name: "main" }, workflows: { entries: [{ name: "ci.yml", object: file("on: pull_request") }] }, deployments: { nodes: [] }, f0: file("Changes need a review.") },
  pull: {
    title: "Fix the export", body: "Guards against null.", url: URL_, state: "OPEN", isDraft: false, headRefOid: HEAD, headRefName: "fix/a", baseRefName: "main", isCrossRepository: false, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: null,
    author: { login: "me" }, autoMergeRequest: null, mergedBy: null, mergeCommit: null, baseRef: { refUpdateRule: null }, labels: some(), latestOpinionatedReviews: some(), reviewRequests: { totalCount: 0 }, reviews: some(), reviewThreads: some(), comments: some(), timelineItems: { nodes: [] },
    createdAt: "2026-05-04T08:00:00Z", files: some({ path: "src/export.ts", changeType: "MODIFIED" }), changedFiles: 1, turns: { nodes: [] },
  },
  commit: { oid: HEAD, ...roll("SUCCESS", run1("test")) },
  patches: [],
  way: hand(), reads: 0, comments: 0, merges: [], posts: [],
});
/** A reading that finds nothing open in any other task's words, clears none that said nothing, and puts aside a question that only asks for the merge. */
export const clearAll = (prompt: string) => ({ clear: [...prompt.matchAll(/<task id="(T\d+)" part="[^"]*">/g)].map((m) => m[1]!), waits: [], before: [], aside: [...prompt.matchAll(/^- (Q\d+) \(names this pull request\) by [^\n]*?: Merge /gm)].map((m) => m[1]!) });
const ME = { name: "Me", user: { login: "me" } };
/** The stand-in's own word on the checks: one that passed and isn't paperwork, and nothing that would test it was left out. */
export const testedIn = (prompt: string) => ((c) => /(?:^|; )(?!license|cla|lint|label)[^;]*: passed/.test(c) && (!/\btest: left out/.test(c) || !/<changed_paths note="names only">(?!([\w/.-]+\.md(, )?)+<)/.test(prompt)))(/<checks>(.*)<\/checks>/.exec(prompt)?.[1] ?? "");
export const merged = (x: J = {}) => ({ author: { login: "me" }, mergedBy: { login: "me", __typename: "User" }, comments: { nodes: [] }, timelineItems: { nodes: [] }, ...x });
export const hand = (): J => ({ defaultBranchRef: { name: "main" }, autoMergeAllowed: false, mergeQueue: null, pullRequests: { nodes: Array.from({ length: 5 }, () => merged()) } });
export const byBot = (x: J = {}, type = "Bot", bot = "tidy-bot") => merged({ mergedBy: { login: bot, __typename: type }, comments: { nodes: [{ author: { login: "me" }, createdAt: "2026-05-01T10:00:00Z", body: "/lgtm" }] }, timelineItems: { nodes: [{ createdAt: "2026-05-01T10:00:09Z", label: { name: "lgtm" }, actor: { login: bot } }] }, ...x });
export const bot = (x: J = {}, type = "Bot"): J => ({ defaultBranchRef: { name: "main" }, autoMergeAllowed: false, mergeQueue: null, pullRequests: { nodes: Array.from({ length: 5 }, () => byBot(x, type)) } });
/** The same world where a bot merges and waits for the approval. */
export const botWorld = () => {
  const w = world();
  w.way = bot();
  w.pull.mergeStateStatus = "BLOCKED";
  w.commit = { oid: HEAD, ...roll("PENDING", run1("test"), tide()) };
  return w;
};

/** Its branch was pushed over: the head it had, and that one's commits. */
export const pushedOver = (w: World, head: string, commits = [head]) => {
  w.pull.turns.nodes.push({ __typename: "HeadRefForcePushedEvent", createdAt: "2026-05-04T09:31:00Z", beforeCommit: { oid: head } });
  w.earlier = { ...w.earlier, [head]: commits };
};

/** GitHub's own mark of a change: anything on the pull request, but never a check. */
const stamp = (w: World) => `t${Bun.hash(JSON.stringify(w.pull))}`;
export function gh(w: World, now: () => number): GhRun {
  return async (args) => {
    const line = args.join(" ");
    const out = (x: unknown) => ({ code: 0, out: typeof x === "string" ? x : JSON.stringify(x), err: "" });
    const bad = { code: 1, out: "", err: "HTTP 502" };
    await Promise.resolve();
    if (w.dead) return bad;
    if (line.includes("states:MERGED")) return out({ data: { viewer: { login: "me" }, repository: w.way } });
    if (line.includes("defaultBranchRef")) {
      w.onRead?.(++w.reads);
      if (w.dead) return bad;
      return out({ data: { viewer: { login: "me" }, repository: { ...w.repo, pullRequest: { updatedAt: stamp(w), ...w.pull, every: some(...(w.every ?? [w.pull.headRefOid]).map((oid) => ({ commit: { oid, author: w.commit.author ?? ME, committer: ME, message: w.commit.message ?? "Guard the export against null" } }))), commits: { nodes: [{ commit: { committedDate: "2026-05-04T09:30:00Z", ...w.commit } }] } } } } });
    }
    if (line.includes("/pulls/41/files")) {
      const page = Number(/&page=(\d+)/.exec(line)?.[1] ?? 1);
      return out([...w.patches, ...w.pull.files.nodes.filter((f: J) => !w.patches.some((p) => p.filename === f.path)).map((f: J) => ({ filename: f.path }))].slice((page - 1) * 100, page * 100));
    }
    const old = /\/compare\/\S+\.\.\.(\w+)/.exec(line)?.[1];
    if (old) return w.earlier?.[old] ? out({ total_commits: w.earlier[old]!.length, commits: w.earlier[old]!.map((sha) => ({ sha })) }) : bad;
    if (/\/pulls\/41$/.test(line)) return out({ state: w.pull.state === "OPEN" ? "open" : "closed", merged: w.pull.state === "MERGED", draft: w.pull.isDraft, head: { sha: w.pull.headRefOid }, base: { ref: w.pull.baseRefName }, labels: w.pull.labels.nodes, updated_at: stamp(w) });
    if (line.startsWith("pr merge")) {
      const at = args[args.indexOf("--match-head-commit") + 1]!;
      if (at !== w.pull.headRefOid) return bad;
      w.merges.push(at);
      Object.assign(w.pull, { state: "MERGED", mergedBy: { login: "me" }, mergeCommit: { oid: "abc1234" } });
      return out("");
    }
    if (line.includes("mergeCommitAllowed"))
      return out({ data: { repository: { mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: true, viewerDefaultMergeMethod: "SQUASH", viewerPermission: "WRITE", pullRequest: { id: "x", ...w.pull, viewerCanUpdateBranch: true, isInMergeQueue: false, isMergeQueueEnabled: false, reviewRequests: { nodes: [] }, commits: { nodes: [{ commit: w.commit }] } } } } });
    if (line.includes("/issues/41/comments?since=")) return out(w.pull.comments.nodes.filter((c: J) => c.createdAt >= line.split("since=")[1]!.slice(0, 24)).map((c: J) => ({ body: c.body, html_url: `${URL_}#issuecomment-${c.id.slice(1)}` })));
    if (line.includes("/issues/41/comments")) {
      const body = args.find((a) => a.startsWith("body="))!.slice(5);
      w.posts.push(body);
      const at = new Date(now()).toISOString();
      w.pull.comments = some(...w.pull.comments.nodes, note(`p${w.posts.length}`, body, { author: { login: "me" }, createdAt: at, updatedAt: at }));
      w.onPost?.(body);
      return out(`${URL_}#issuecomment-${w.posts.length}`);
    }
    return bad;
  };
}
