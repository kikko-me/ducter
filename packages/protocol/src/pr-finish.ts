// D1227: finishing the person's own reviewed pull requests on a permission they kept (`pr_finish`,
// design/goal-go.md): what GitHub says about one, read whole and fresh, and whether that allows it. Pure
// rules over present facts. Every fact has to be there and be right: one that is missing, cut off or can't be
// read is a no, like a wrong one. The step is a merge at a pinned commit (pr-merge.ts, `exact`), or the
// repository's own approving command, which can't name a commit and so can be taken back.
//
// What it never does: pass by a review, a check or a rule, touch a draft, a fork's or another person's
// pull request, a branch other than the default one, or guess how a repository merges.
import type { GhRun } from "./git-login.ts";
import { ghRunEnv, realGhRun } from "./git-login.ts";

export type { FinishStage, PrFinishBody } from "./ask-read.ts";

/** One thing somebody wrote on the pull request, with when it last changed. */
export interface FinishSaid {
  id: string;
  what: "review" | "comment" | "line";
  by: string;
  at: string;
  edited: string;
  text: string;
}
export interface FinishCheck {
  name: string;
  state: "ok" | "bad" | "pending" | "skipped";
  /** Who set a commit status, and what it says. */
  by?: string;
  says?: string;
  /** When it began; "" when it hasn't. */
  at: string;
}
export interface FinishFacts {
  /** As GitHub names it now: a repository that moved is another one. */
  pr: string;
  title: string;
  body: string;
  url: string;
  state: string;
  draft: boolean;
  head: string;
  branch: string;
  base: string;
  defaultBase: string;
  /** Who opened it, and who Ducter acts as. */
  author: string;
  me: string;
  /** From another repository than the one it goes into. */
  fork: boolean;
  permission: string;
  labels: string[];
  /** GitHub's reviewDecision; "" when the repository asks for none. */
  review: string;
  /** Anyone whose latest review asks for changes. */
  wantsChanges: number;
  /** People or teams still asked to review. */
  awaiting: number;
  openThreads: number;
  /** GitHub is set to merge it by itself. */
  autoMerge: boolean;
  mergeable: string;
  /** GitHub's mergeStateStatus. */
  status: string;
  /** GitHub's own word on all of the head's checks together; "" when it has none. */
  overall: string;
  /** Each check by its newest run. */
  checks: FinishCheck[];
  /** The checks its branch must have, as the base's rule names them. */
  required: string[];
  /** Everything written on it: reviews, comments, lines on the code. */
  said: FinishSaid[];
  /** The approving bot's labels put on it, newest last. */
  labelled: { name: string; by: string; at: string }[];
  /** Its commits, oldest first, what each says, and by whom GitHub says it was written and committed. */
  commits: string[];
  messages: string[];
  writers: string[];
  /** The heads that were pushed over, as GitHub names them; "" for one it doesn't. */
  forced: string[];
  /** Accounts among those that aren't the person's. */
  strangers: string[];
  /** Every path it changes; `release`: those that are a workflow, a version or part of a release, or can't be told from one. */
  paths: string[];
  release: string[];
  /** A check of its own still runs, so its files weren't asked for yet. */
  unlisted?: true;
  /** The changed lines of every path that isn't plainly source code, prose or a picture, or that lies where things are deployed from. */
  lines: { path: string; text: string }[];
  /** When it was opened, and when its head was written. */
  created: string;
  written: string;
  /** Since when it is as it is now: the latest of its opening, its last push, leaving draft, a new title or a new base. */
  since: string;
  /** When it last left draft; "" when GitHub knows of no such moment. */
  ready: string;
  /** There was more of something than was read. */
  more: boolean;
  /** The repository's own rules for changes at its default branch, and the workflows this merge can start: whole. */
  rules: { path: string; text: string }[];
  workflows: { path: string; text: string }[];
  /** Its other workflows, each with what starts it. */
  otherFlows: string[];
  /** The places it was lately deployed to, and whether from its default branch. */
  deployments: string[];
  /** When anything on it last changed, as GitHub counts it (a check doesn't). */
  updated: string;
  /** Merged: by whom, and the commit. */
  mergedBy: string;
  commit: string;
}

/** How this repository's pull requests get merged, from what it did with the last ones. */
export type MergeWay = ({ how: "hand" } | { how: "bot"; bot: string }) & { /** The checks that really ran on the last merges into its default branch. */ ran?: string[] };

const RULE_FILES = ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/CONTRIBUTING.md", ".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"];
const FILE = "{... on Blob{text isTruncated isBinary}}";
const QUERY = `query($o:String!,$n:String!,$p:Int!){viewer{login} repository(owner:$o,name:$n){nameWithOwner viewerPermission defaultBranchRef{name} ${RULE_FILES.map((f, i) => `f${i}:object(expression:"HEAD:${f}")${FILE}`).join(" ")} workflows:object(expression:"HEAD:.github/workflows"){... on Tree{entries{name object${FILE}}}} deployments(last:20){nodes{environment ref{name}}} pullRequest(number:$p){updatedAt title body url state isDraft headRefOid headRefName baseRefName isCrossRepository mergeable mergeStateStatus reviewDecision author{login} autoMergeRequest{enabledAt} mergedBy{login} mergeCommit{oid} baseRef{refUpdateRule{requiredStatusCheckContexts}} labels(first:100){totalCount nodes{name}} latestOpinionatedReviews(first:100){totalCount nodes{state}} reviewRequests(first:1){totalCount} reviews(last:100){totalCount nodes{id author{login} createdAt updatedAt body}} reviewThreads(first:50){totalCount nodes{isResolved comments(first:50){totalCount nodes{id author{login} createdAt updatedAt body}}}} comments(last:100){totalCount nodes{id author{login} createdAt updatedAt body}} timelineItems(last:50,itemTypes:[LABELED_EVENT]){nodes{... on LabeledEvent{createdAt label{name} actor{login}}}} every:commits(first:100){totalCount nodes{commit{oid message author{name user{login}} committer{name user{login}}}}} changedFiles createdAt turns:timelineItems(last:50,itemTypes:[READY_FOR_REVIEW_EVENT,RENAMED_TITLE_EVENT,BASE_REF_CHANGED_EVENT,AUTOMATIC_BASE_CHANGE_SUCCEEDED_EVENT,HEAD_REF_FORCE_PUSHED_EVENT,REOPENED_EVENT]){nodes{__typename ... on ReadyForReviewEvent{createdAt} ... on RenamedTitleEvent{createdAt} ... on BaseRefChangedEvent{createdAt} ... on AutomaticBaseChangeSucceededEvent{createdAt} ... on HeadRefForcePushedEvent{createdAt beforeCommit{oid}} ... on ReopenedEvent{createdAt}}} commits(last:1){nodes{commit{oid committedDate statusCheckRollup{state contexts(first:100){totalCount nodes{__typename ... on CheckRun{name status conclusion startedAt checkSuite{app{slug} workflowRun{event workflow{name}}}} ... on StatusContext{context state description createdAt creator{login}}}}}}}}}}}`;
const WAY = `query($o:String!,$n:String!){viewer{login} repository(owner:$o,name:$n){defaultBranchRef{name} autoMergeAllowed mergeQueue{id} pullRequests(last:20,states:MERGED,orderBy:{field:UPDATED_AT,direction:ASC}){nodes{baseRefName commits(last:1){nodes{commit{statusCheckRollup{contexts(first:60){nodes{... on CheckRun{name status conclusion} ... on StatusContext{context state}}}}}}} author{login} mergedBy{login __typename} comments(last:50){nodes{author{login} createdAt body}} timelineItems(last:50,itemTypes:[LABELED_EVENT]){nodes{... on LabeledEvent{createdAt label{name} actor{login}}}}}}}}`;
const TURNS = 50;
const REF = /^([\w.-]+)\/([\w.-]+)#(\d+)$/;

/** The command that approves where a bot merges (Prow's own word, the same in every repository that has one), and the one that takes it back. */
export const APPROVE = "/lgtm";
export const UNAPPROVE = "/lgtm cancel";
const says = (text: string, command: string) => text.split("\n").some((l) => l.trim().toLowerCase() === command);
/** How many pages of a hundred changed files are read. */
const FILE_PAGES = 10;
const APPROVED = /^(lgtm|approved)$/i;

const gh = (run: GhRun | undefined) => (args: string[]) => (run ?? realGhRun)(args, { env: ghRunEnv(undefined, true), timeoutMs: 60_000 });

type Json = Record<string, any>;
/** A value GitHub must have given, of its kind; anything else makes the whole reading worthless. */
const str = (x: unknown): string => {
  if (typeof x !== "string" || !x) throw new Error("missing");
  return x;
};
const bool = (x: unknown): boolean => {
  if (typeof x !== "boolean") throw new Error("missing");
  return x;
};
const list = (x: unknown): Json[] => {
  if (!Array.isArray(x)) throw new Error("missing");
  return x;
};
const total = (x: Json): number => {
  if (typeof x?.totalCount !== "number") throw new Error("missing");
  return x.totalCount;
};
const file = (path: string, b: Json): { path: string; text: string } => {
  if (b.isTruncated !== false || b.isBinary !== false) throw new Error("cut");
  return { path, text: typeof b.text === "string" ? b.text : str(b.text) };
};

/** The newest run of each check. One that hasn't started is newer than any that has; the same name in another app, or for another event, is another check. */
function checksOf(nodes: Json[]): FinishCheck[] {
  const last = new Map<string, FinishCheck>();
  for (const c of nodes) {
    const run = c.__typename === "CheckRun";
    const name = str(run ? c.name : c.context);
    const flow = c.checkSuite?.workflowRun;
    const key = run ? `r:${c.checkSuite?.app?.slug ?? "?"}/${flow?.workflow?.name ?? ""}/${flow?.event ?? ""}/${name}` : `s:${name}`;
    const at: string = (run ? c.startedAt : c.createdAt) || "~"; // "~" sorts after every time
    const had = last.get(key);
    if (had && had.at > at) continue;
    const state: FinishCheck["state"] = run
      ? c.status !== "COMPLETED" ? "pending" : c.conclusion === "SUCCESS" ? "ok" : c.conclusion === "NEUTRAL" || c.conclusion === "SKIPPED" ? "skipped" : "bad"
      : c.state === "SUCCESS" ? "ok" : c.state === "PENDING" || c.state === "EXPECTED" ? "pending" : "bad";
    if (had && had.at === at && had.state !== "ok" && had.state !== "skipped") continue; // which came last isn't known: the worse one
    last.set(key, { name, state, at, ...(c.creator?.login ? { by: c.creator.login } : {}), ...(c.description ? { says: c.description } : {}) });
  }
  return [...last.values()].map((c) => ({ ...c, at: c.at === "~" ? "" : c.at }));
}

/** A workflow or another CI's own file; what a release is made of. */
const FLOW = /(^|\/)\.(github\/(workflows|actions)|circleci|buildkite|tekton|prow|gitea|forgejo|woodpecker)\/|(^|\/)(\.gitlab-ci|\.travis|\.drone|\.woodpecker|azure-pipelines|bitbucket-pipelines|cloudbuild|appveyor)[^/]*\.ya?ml$|(^|\/)jenkinsfile[^/]*$/i;
const IN_RELEASE = /(^|\/)\.changeset\/|(^|\/)(\.?releases?|changelogs?)\/.*\.(md|mdx|rst|txt|json|ya?ml|toml|xml|sh)$/i;
const RELEASE = /(^|\/)(\.?version([._-][^/]*)?|changelog[^/]*|release[-_ ]?notes?[^/]*|what-?s-?new[^/]*|\.?goreleaser[^/]*|appcast[^/]*|\.releaserc[^/]*|release-please[^/]*|\.release-please[^/]*)$|(^|\/)release[-_.][^/]*\.(sh|ts|js|mjs|py|rb|ya?ml|toml|json|go)$|(^|\/)release\.(sh|ts|js|mjs|py|rb|ya?ml|toml|json|go|config\.[^/]+)$/i;
/** These hold a version among other things: which line changed says whether this is one. */
const MANIFEST = /(^|\/)(package\.json|deno\.jsonc?|jsr\.json|Cargo\.toml|pyproject\.toml|setup\.(py|cfg)|__init__\.py|__version__\.py|[^/]+\.gemspec|pom\.xml|build\.gradle(\.kts)?|gradle\.properties|pubspec\.yaml|composer\.json|mix\.exs|Chart\.yaml|[^/]+\.(csproj|nuspec|podspec|cabal)|Directory\.Build\.props|Info\.plist|[^/]*\.pbxproj|manifest\.json|tauri\.conf\.json|app\.json)$/i;
/** A version kept in code (`version.go`): any of its changed lines that names one. */
const CODE_VERSION = /(^|\/)(__)?version(__)?\.(ts|tsx|js|mjs|cjs|go|rs|py|rb|java|kt|swift|c|h|cc|hpp|cs|php|ex|dart)$/i;
const VERSION_IN_CODE = /^[+-](?![+-]{2} ).*(["'`]v?\d+\.\d+|version\w*["']?\s*[:=])/im;
const VERSION_LINE = /^[+-](?![+-]{2} )\s*["'<]?(\w+\.)?(version|version_?(code|name|string|prefix|suffix)|__version__|marketing_version|current_project_version)\b|CFBundle(Short)?Version/im;
/** A changelog in prose. In many repositories every fix adds a line to it; a release is a version's heading. */
const CHANGES = /(^|\/)(changelog|changes|history|news|release[-_ ]?notes?|what-?s-?new)(([-_.][\w.-]+)?\.(md|mdx|markdown|rst|txt|adoc))?$/i;
/** Headings that group what changed, or stand for what isn't released yet; any other one may be a version, by number, date or name. */
const PLAIN_HEADING = /^(unreleased|next|upcoming|changelog|change log|changes|history|added|new|changed|improved|improvements?|fixed|fix(es)?|bug ?fix(es)?|removed|deprecated|deprecations|security|features?|enhancements?|performance|docs|documentation|internal|other|misc(ellaneous)?|chores?|refactor(ing)?|tests?|breaking( changes)?)$/i;
const NUMBERED = /\d+\.\d+|\d{4}-\d\d|^\W*(version|release|v)?\s*\d+\b/i;
/** Does one of the changed lines set a version's heading? Seen from the lines themselves; a heading it can't place counts. */
const setsVersion = (patch: string, note?: boolean): boolean =>
  patch.split("\n").filter((l) => /^[+-]/.test(l)).map((l) => l.slice(1).trim()).some((l) => {
    const heading = /^(?:#{1,6}|={1,6})\s+(.+)$/.exec(l)?.[1] ?? /^<h[1-6][^>]*>(.+)$/i.exec(l)?.[1];
    if (heading) return note ? OF_VERSION.test(heading) : NUMBERED.test(heading) || !PLAIN_HEADING.test(heading.replace(/[^\p{L}\s]+/gu, " ").trim());
    // Underlined, bold, a bare number at the start of a line, a list item that is one, or a version's own link.
    return (!note && /^(={3,}|-{3,}|~{3,}|\^{3,})$/.test(l)) || /^([-*+]\s+)?[*_[(<]*(version\s+|release\s+|v)?\d+\.\d+/i.test(l) || /^[*_]{2}[^*_]*\d+\.\d+[^*_]*[*_]{2}:?$/.test(l) || /^\[(unreleased|v?\d+\.\d+[^\]]*)\]:/i.test(l) || /^[\w.@/-]+ \(v?\d+\.\d[^)]*\)/.test(l) || VERSION_LINE.test(`+${l}`);
  });
/** A new file with one change's note, in a changelog's own folder: like a line added to a changelog, unless its name or a heading holds a version. */
const OF_VERSION = /\d+\.\d+|\d{4}-\d\d|(^|[^a-z])(v|version|release)[\s_-]*\d/i;
const isNote = (path: string, patch?: string): boolean =>
  !!patch && /^@@ -0,0 \+1(,\d+)? @@/.test(patch) && ((name) => !!name && !OF_VERSION.test(name) && !setsVersion(patch, true))(/(?:^|\/)changelogs?\/(.+\.(?:md|mdx|rst|txt|json|ya?ml|toml|xml))$/i.exec(path)?.[1]);
/** patch: the lines this change makes in that file, when they were read. */
export const isRelease = (path: string, patch?: string): boolean =>
  (IN_RELEASE.test(path) && !isNote(path, patch)) ||
  (CHANGES.test(path) ? !patch || setsVersion(patch) : CODE_VERSION.test(path) ? !patch || VERSION_IN_CODE.test(patch) : RELEASE.test(path) || (MANIFEST.test(path) && (patch === undefined || VERSION_LINE.test(patch))));

/** What says what it does by itself: source code, prose, pictures. The lines of anything else, or of anything where things are deployed from, are given to the reading. */
const PLAIN = /\.(tsx?|[mc]?jsx?|go|rs|py|rbi?|java|kts?|swift|[ch]|cc|[ch]pp|cs|php|exs?|dart|scala|sql|s?css|less|html?|vue|svelte|mdx?|rst|txt|adoc|png|jpe?g|gif|svg|webp|ico|woff2?|snap|lock)$/i;
const DEPLOYS = /(^|\/)(deploy\w*|infra\w*|k8s|kube\w*|helm|charts?|terraform|pulumi|env(ironment)?s?|prod(uction)?|staging|argo\w*|flux\w*|gitops|ops)\//i;

/** GitHub's answer as facts; it throws when any of it isn't there. `patches`: read on its own, for the files that need it. */
function factsFrom(pr: string, d: Json, listed?: Lines): FinishFacts {
  const patches: Lines = listed ?? new Map();
  const r = d.repository;
  const p = r.pullRequest;
  const commit = list(p.commits.nodes)[0]!.commit;
  if (str(commit.oid) !== str(p.headRefOid)) throw new Error("moved");
  const roll = commit.statusCheckRollup;
  const contexts = roll ? list(roll.contexts.nodes) : [];
  const said = (what: FinishSaid["what"]) => (c: Json): FinishSaid => ({ id: str(c.id), what, by: c.author?.login ?? "?", at: str(c.createdAt), edited: str(c.updatedAt), text: String(c.body ?? "") });
  const threads = list(p.reviewThreads.nodes);
  const [labels, opinions, reviews, comments] = [p.labels, p.latestOpinionatedReviews, p.reviews, p.comments].map((x) => list(x.nodes)) as [Json[], Json[], Json[], Json[]];
  const cut = (x: Json) => total(x) > list(x.nodes).length;
  const [every, turns] = [p.every, p.turns].map((x) => list(x.nodes)) as [Json[], Json[]];
  const checks = checksOf(contexts);
  const paths = [...patches.keys()];
  const who = (x: Json | null | undefined) => (x?.user?.login ? `${x.name ?? "?"} (${x.user.login})` : String(x?.name ?? "not known"));
  const me = str(d.viewer?.login);
  const turn = (type?: string) => turns.filter((t) => !type || t.__typename === type).map((t) => str(t.createdAt)).sort().at(-1) ?? "";
  const ready = turn("ReadyForReviewEvent");
  const written = str(commit.committedDate);
  // GitHub keeps no time of a plain push. What was pushed was written before it, and its first check began after it.
  const began = checks.map((c) => c.at).filter(Boolean).sort()[0] ?? "";
  if (typeof p.changedFiles !== "number") throw new Error("missing");
  return {
    pr: `${str(r.nameWithOwner)}#${pr.split("#")[1]}`,
    title: str(p.title), body: String(p.body ?? ""), url: str(p.url), state: str(p.state), draft: bool(p.isDraft), head: str(p.headRefOid), branch: str(p.headRefName), base: str(p.baseRefName),
    defaultBase: str(r.defaultBranchRef?.name), author: p.author?.login ?? "", me, fork: bool(p.isCrossRepository), permission: r.viewerPermission ?? "",
    labels: labels.map((l) => str(l.name)),
    review: p.reviewDecision ?? "",
    wantsChanges: opinions.filter((x) => x.state === "CHANGES_REQUESTED").length,
    awaiting: total(p.reviewRequests),
    openThreads: threads.filter((t) => t.isResolved !== true).length,
    autoMerge: !!p.autoMergeRequest,
    mergeable: str(p.mergeable), status: str(p.mergeStateStatus),
    overall: roll ? str(roll.state) : "",
    checks,
    required: (p.baseRef?.refUpdateRule?.requiredStatusCheckContexts ?? []).filter((x: unknown) => typeof x === "string"),
    said: [...reviews.map(said("review")), ...threads.flatMap((t) => list(t.comments.nodes).map(said("line"))), ...comments.map(said("comment"))].filter((x) => x.text.trim()).sort((a, b) => a.at.localeCompare(b.at)),
    labelled: list(p.timelineItems.nodes).filter((l) => APPROVED.test(l.label?.name ?? "")).map((l) => ({ name: str(l.label.name), by: l.actor?.login ?? "", at: str(l.createdAt) })),
    commits: every.map((c) => str(c.commit?.oid)),
    messages: every.map((c) => String(c.commit?.message ?? "")),
    writers: every.map((c) => `written by ${who(c.commit?.author)}, committed by ${who(c.commit?.committer)}`),
    // As many turns as were asked for: there may be older ones.
    forced: [...new Set([...turns.filter((t) => t.__typename === "HeadRefForcePushedEvent").map((t) => String(t.beforeCommit?.oid ?? "")), ...(turns.length >= TURNS ? [""] : [])])],
    strangers: [...new Set(every.flatMap((c) => [c.commit?.author, c.commit?.committer]).flatMap((x) => (x?.user?.login && x.user.login !== me ? [String(x.user.login)] : [])))],
    ...(listed ? {} : { unlisted: true as const }),
    lines: !listed ? [{ path: "(its files)", text: "Not asked for yet: a check still runs." }] : [...patches].filter(([f]) => !PLAIN.test(f) || DEPLOYS.test(f)).map(([f, x]) => ({ path: f, text: x.patch ?? "GitHub doesn't give its lines: not read." })),
    paths,
    release: paths.filter((f) => ((x) => [f, ...(x.was ? [x.was] : [])].some((n) => FLOW.test(n) || isRelease(n, x.patch)))(patches.get(f)!)),
    created: str(p.createdAt), written, ready, since: [str(p.createdAt), written, began, turn()].sort().at(-1)!,
    more: (!!listed && p.changedFiles !== paths.length) || [p.every, p.labels, p.latestOpinionatedReviews, p.reviews, p.reviewThreads, p.comments, ...threads.map((t) => t.comments), ...(roll ? [roll.contexts] : [])].some(cut),
    rules: RULE_FILES.flatMap((f, i) => (r[`f${i}`] ? [file(f, r[`f${i}`])] : [])),
    ...startedBy(r.workflows ? list(r.workflows.entries).filter((e) => /\.ya?ml$/.test(e.name)).map((e) => file(`.github/workflows/${e.name}`, e.object)) : [], str(p.baseRefName), paths),
    deployments: [...new Set(list(r.deployments.nodes).map((x) => `${x.environment ?? "?"}${x.ref?.name === r.defaultBranchRef?.name ? ` from ${x.ref.name}` : ""}`))],
    updated: str(p.updatedAt), mergedBy: p.mergedBy?.login ?? "", commit: p.mergeCommit?.oid ?? "",
  };
}

/** The commits an earlier head of it held that its base doesn't: they stay what they were. Undefined when they can't be read in full. */
export async function earlierCommits(pr: string, base: string, head: string, run?: GhRun): Promise<string[] | undefined> {
  const m = REF.exec(pr);
  if (!m) return undefined;
  try {
    const x = JSON.parse((await gh(run)(["api", `repos/${m[1]}/${m[2]}/compare/${encodeURIComponent(base)}...${head}?per_page=100`])).out);
    const all = list(x.commits).map((c) => str(c.sha));
    return x.total_commits === all.length ? all : undefined;
  } catch {
    return undefined;
  }
}

/** The little that says whether anything on it changed: one cheap call, and one that still answers when the big one's allowance is spent. */
export interface Glance { state: "OPEN" | "MERGED" | "CLOSED"; head: string; base: string; draft: boolean; labels: string[]; updated: string }
export async function glance(pr: string, run?: GhRun): Promise<Glance | undefined> {
  const m = REF.exec(pr);
  if (!m) return undefined;
  try {
    const x = JSON.parse((await gh(run)(["api", `repos/${m[1]}/${m[2]}/pulls/${m[3]}`])).out);
    return { state: bool(x.merged) ? "MERGED" : str(x.state) === "open" ? "OPEN" : "CLOSED", head: str(x.head.sha), base: str(x.base.ref), draft: bool(x.draft), labels: list(x.labels).map((l) => str(l.name)), updated: str(x.updated_at) };
  } catch {
    return undefined;
  }
}

/** The same of a full reading: whether a later glance shows anything new. */
export const mark = (x: Glance): string => JSON.stringify([x.state, x.head, x.base, x.draft, [...x.labels].sort(), x.updated]);

/** Does GitHub's filter let this through? The last pattern that matches decides; one written with more than stars counts as a match. */
function passesFilter(patterns: unknown, x: string): boolean {
  let yes = false;
  for (const p of [patterns].flat().map(String)) {
    const no = p.startsWith("!");
    const re = (no ? p.slice(1) : p).replace(/[.^${}()|\\]/g, "\\$&").replace(/\*\*\/|\*\*|\*/g, (s) => (s === "**/" ? "(.*/)?" : s === "**" ? ".*" : "[^/]*"));
    if (/[?+[\]]/.test(p) ? !no : new RegExp(`^${re}$`).test(x)) yes = !no;
  }
  return yes;
}
/**
 * Which workflows a merge into `base` with these paths can start: by the push, by the pull request's closing, or after one
 * that starts. A file that can't be read as one counts. The others are only named, with what starts them.
 */
export function startedBy(all: { path: string; text: string }[], base: string, paths: readonly string[]): { workflows: { path: string; text: string }[]; otherFlows: string[] } {
  const flows = all.map((w) => {
    try {
      const y = Bun.YAML.parse(w.text) as Json;
      const on = y.on ?? y.true ?? []; // one that names no event is started by none
      const when: Json = typeof on === "string" ? { [on]: null } : Array.isArray(on) ? Object.fromEntries(on.map((k) => [k, null])) : { ...on };
      const lets = (e: Json | null) =>
        (e?.branches ? passesFilter(e.branches, base) : e?.["branches-ignore"] ? !passesFilter(e["branches-ignore"], base) : !e?.tags && !e?.["tags-ignore"]) &&
        (e?.paths ? paths.some((p) => passesFilter(e.paths, p)) : e?.["paths-ignore"] ? !paths.every((p) => passesFilter(e["paths-ignore"], p)) : true);
      const closes = (e: Json | null | undefined) => !!e && [e.types].flat().includes("closed") && lets(e);
      return { w, name: String(y.name ?? w.path), when, starts: ("push" in when && lets(when.push)) || closes(when.pull_request) || closes(when.pull_request_target) };
    } catch {
      return { w, name: w.path, when: { "?": null } as Json, starts: true };
    }
  });
  for (let grew = true; grew; ) {
    grew = false;
    const on = flows.filter((x) => x.starts);
    for (const x of flows)
      if (!x.starts && on.some((o) => o.w.text.includes(x.w.path.split("/").at(-1)!) || [x.when.workflow_run?.workflows].flat().includes(o.name))) grew = x.starts = true;
  }
  return { workflows: flows.filter((x) => x.starts).map((x) => x.w), otherFlows: flows.filter((x) => !x.starts).map((x) => `${x.w.path} (${Object.entries(x.when).map(([k, v]) => (k === "push" ? `push${(v as Json)?.tags ? " of a tag" : " elsewhere"}` : k)).join(", ")})`) };
}

/** The files a commit changes against its base, and their lines: they stay as they are, so they are read once (`kept`). */
type Lines = ReadonlyMap<string, { patch?: string; was?: string }>;
/** The pull request as GitHub has it now; undefined when any of it can't be read. */
export async function finishFacts(pr: string, run?: GhRun, kept: Map<string, Lines> = new Map()): Promise<FinishFacts | undefined> {
  const m = REF.exec(pr);
  if (!m) return undefined;
  try {
    const r = await gh(run)(["api", "graphql", "-f", `query=${QUERY}`, "-f", `o=${m[1]}`, "-f", `n=${m[2]}`, "-F", `p=${m[3]}`]);
    if (r.code !== 0) return undefined;
    const d = JSON.parse(r.out).data;
    const p = d.repository.pullRequest;
    const key = `${pr} ${p.headRefOid} ${p.baseRefName} ${p.changedFiles}`;
    const had = kept.get(key);
    const patches: Map<string, { patch?: string; was?: string }> = new Map(had);
    if (!had && checksOf(list(list(p.commits.nodes)[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? [])).some((c) => c.state === "pending" && !c.by)) return factsFrom(pr, d);
    if (!had)
      for (let page = 1; page <= Math.min(FILE_PAGES, Math.ceil(p.changedFiles / 100)); page++) {
        const x = await gh(run)(["api", `repos/${m[1]}/${m[2]}/pulls/${m[3]}/files?per_page=100&page=${page}`]);
        if (x.code !== 0) return undefined;
        for (const f of list(JSON.parse(x.out))) patches.set(str(f.filename), { ...(typeof f.patch === "string" ? { patch: f.patch } : {}), ...(f.previous_filename ? { was: f.previous_filename } : {}) });
      }
    if (patches.size === p.changedFiles) kept.set(key, patches);
    if (kept.size > 200) kept.delete(kept.keys().next().value!);
    return factsFrom(pr, d, patches);
  } catch {
    return undefined;
  }
}

interface MergedPr {
  author?: { login: string } | null;
  mergedBy?: { login: string; __typename: string } | null;
  comments: { nodes: { author?: { login: string } | null; createdAt: string; body: string }[] };
  timelineItems: { nodes: { createdAt?: string; label?: { name: string }; actor?: { login: string } | null }[] };
}
const ROBOT = /(^|[-_.])(bot|robot|ci|automation|merge|mergify)([-_.]|\[|$)/i;

/** Read from the repository's last merges; "?" when they don't tell one way plainly, undefined when they couldn't be read. */
export async function mergeWay(repo: string, run?: GhRun): Promise<MergeWay | "?" | undefined> {
  const [o, n] = repo.split("/");
  try {
    const r = await gh(run)(["api", "graphql", "-f", `query=${WAY}`, "-f", `o=${o}`, "-f", `n=${n}`]);
    if (r.code !== 0) return undefined;
    const d = JSON.parse(r.out).data;
    const last = list(d.repository.pullRequests.nodes);
    const way = wayOf(last as MergedPr[], str(d.viewer.login), { queue: !!d.repository.mergeQueue, auto: bool(d.repository.autoMergeAllowed) });
    const main = d.repository.defaultBranchRef?.name;
    const checks: Json[] = last.filter((x) => x.baseRefName === main).flatMap((x) => x.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? []);
    const ran = [...new Set(checks.filter((c) => (c.context ? c.state !== "PENDING" && c.state !== "EXPECTED" : c.status === "COMPLETED" && !["SKIPPED", "NEUTRAL"].includes(c.conclusion))).map((c) => String(c.context ?? c.name)))].sort();
    return way ? { ...way, ran } : "?";
  } catch {
    return undefined;
  }
}

/**
 * A bot merges: one account, not the person's, merged at least four in five of the last ones, and answered the
 * person's own /lgtm on their own pull request with its label on two or more. By hand: the person merged two or
 * more of them, nobody who merged is a robot, and GitHub merges nothing by itself there. Anything else tells nothing.
 */
export function wayOf(prs: readonly MergedPr[], me: string, o: { queue: boolean; auto: boolean }): MergeWay | undefined {
  if (prs.length < 3 || o.queue || !me) return undefined;
  const who = prs.map((p) => p.mergedBy?.login ?? "");
  const labelled = (p: MergedPr, by: string, since: string) => p.timelineItems.nodes.some((l) => l.actor?.login === by && APPROVED.test(l.label?.name ?? "") && (l.createdAt ?? "") >= since);
  const most = [...new Set(who)].sort((a, b) => who.filter((x) => x === b).length - who.filter((x) => x === a).length)[0]!;
  if (most && most !== me && who.filter((x) => x === most).length >= prs.length * 0.8) {
    const took = prs.filter((p) => p.author?.login === me && p.comments.nodes.some((c) => c.author?.login === me && says(c.body, APPROVE) && labelled(p, most, c.createdAt)));
    if (took.length >= 2) return { how: "bot", bot: most };
  }
  const robot = (p: MergedPr) => p.mergedBy?.__typename !== "User" || ROBOT.test(p.mergedBy.login) || prs.some((x) => x.timelineItems.nodes.some((l) => l.actor?.login === p.mergedBy!.login && p.mergedBy!.login !== me && APPROVED.test(l.label?.name ?? "")));
  return !o.auto && !prs.some(robot) && who.filter((x) => x === me).length >= 2 ? { how: "hand" } : undefined;
}

/** The one status a merging bot of this kind (Prow's Tide) says its own state in. */
const BOT_STATUS = "tide";
const botLine = (c: FinishCheck, way: MergeWay) => way.how === "bot" && c.name === BOT_STATUS && c.by === way.bot;
/** That line, when it waits for nothing but the approval ("Not mergeable. Needs approved label."):
 *  it stays pending until the command is given, and GitHub's word on them all with it. */
const onlyApproval = (c: FinishCheck, way: MergeWay) =>
  botLine(c, way) && c.state === "pending" && /^Not mergeable\. Needs (?:(?:approved|lgtm)(?:, | and )?)+ labels?\.?$/.test(c.says ?? "");

/** A label whose whole name (after a `do-not-merge/` or any other prefix) says "not yet". Others are words for the reading. */
export const isHold = (label: string): boolean =>
  /^(.*\/)?[\W_]*(on[ _-]?hold|hold|holding|dnm|wip|work[ _-]in[ _-]progress|blocked|freeze|merge[ _-]?freeze|paused?|do[ _-]?not[ _-]?(merge|land|submit)|don.?t[ _-]?(merge|land)|no[ _-]?merge|needs[ _-]rebase)[\W_]*$|^do-not-merge\//i.test(label.trim());

/** A title that opens by saying it isn't to be merged. What anything longer says is for the reading. */
export const saysNotYet = (title: string): boolean =>
  /^\W*(wip|hold|draft|dnm|do not merge|don.?t merge|no merge|请?先?(勿|别|不要)合并?)\s*([:：\])】]|$)|[[(【](wip|hold|draft|dnm|do not merge|no merge)[\])】]/i.test(title.trim());

/** Why Ducter doesn't finish it. */
export type FinishWhy =
  | "renamed" | "paths" | "objects"
  | "over" | "draft" | "author" | "fork" | "access" | "base" | "hold" | "changes" | "awaiting" | "threads" | "review" | "cut" | "auto" | "way"
  | "conflict" | "failing" | "unchecked" | "blocked"
  | "not_reviewed" | "held" | "asks" | "named" | "ships" | "refused" | "failed" | "taken_back" | "unsaid" | "not_now" | "asks_first" | "unproven" | "edited"
  // These pass by themselves: Ducter looks again.
  | "checks" | "pushed" | "moved" | "bot" | "question" | "unread" | "unanswered" | "reviewing";
const PASSES: readonly FinishWhy[] = ["checks", "pushed", "moved", "bot", "question", "unread", "unanswered", "reviewing"];
export const passes = (why: FinishWhy): boolean => PASSES.includes(why);

/**
 * GitHub's side of the question, one rule a fact. Undefined: every fact is there and allows it. pr, head: the
 * pull request asked about, and the commit that was reviewed. left: when Ducter itself saw it leave draft.
 */
export function finishNo(f: FinishFacts | undefined, way: MergeWay | undefined, a: { pr: string; head: string; left?: string }): FinishWhy | undefined {
  if (!f) return "unread";
  if (f.pr.toLowerCase() !== a.pr.toLowerCase()) return "renamed";
  if (f.state !== "OPEN") return "over";
  if (f.draft !== false) return "draft";
  if (!f.author || f.author !== f.me) return "author";
  if (f.fork !== false) return "fork";
  if (!["WRITE", "MAINTAIN", "ADMIN"].includes(f.permission)) return "access";
  if (!f.defaultBase || f.base !== f.defaultBase) return "base";
  if (f.head !== a.head) return "not_reviewed";
  if (f.more !== false) return "cut";
  if (f.release.length) return "paths";
  if (f.strangers.length) return "unproven";
  if (f.labels.some(isHold)) return "hold";
  if (saysNotYet(f.title)) return "asks";
  if (f.wantsChanges !== 0 || f.review === "CHANGES_REQUESTED") return "changes";
  if (f.awaiting !== 0) return "awaiting";
  if (f.openThreads !== 0) return "threads";
  if (f.review !== "" && f.review !== "APPROVED") return "review";
  if (!way) return "way";
  if (f.autoMerge !== false) return "auto";
  if (f.mergeable === "CONFLICTING" || f.status === "DIRTY") return "conflict";
  // Each check, GitHub's own word on them all, and those the branch must have.
  if (f.checks.some((c) => c.state === "bad")) return "failing";
  // One left out while it was a draft, and not run since it left it, is still to come.
  const left = [f.ready, a.left ?? ""].sort().at(-1)!;
  if (f.checks.some((c) => (c.state === "pending" && !onlyApproval(c, way)) || (c.state === "skipped" && left && c.at <= left))) return "checks";
  const forApproval = f.checks.some((c) => c.state === "pending");
  if (f.overall !== "SUCCESS" && !(f.overall === "PENDING" && forApproval)) return f.overall === "PENDING" || f.overall === "EXPECTED" ? "checks" : f.overall ? "failing" : "unchecked";
  if (!f.checks.some((c) => c.state === "ok")) return "unchecked";
  // Left out here, though it ran on what was merged lately: nobody knows why, and nothing tested this.
  if (f.checks.some((c) => c.state === "skipped" && way.ran?.includes(c.name))) return "unchecked";
  if (f.required.some((r) => !f.checks.some((c) => c.name === r && (c.state === "ok" || c.state === "skipped" || onlyApproval(c, way))))) return "unchecked";
  if (f.mergeable === "UNKNOWN" || f.unlisted) return "checks";
  if (f.mergeable !== "MERGEABLE") return "unread";
  // Merged by hand, GitHub's own word on it stands: behind its base it would need a commit nobody reviewed.
  // Where a bot merges, it is blocked exactly until the command is given.
  if (way.how === "hand" ? !["CLEAN", "HAS_HOOKS"].includes(f.status) : !["CLEAN", "HAS_HOOKS", "BLOCKED", "UNSTABLE", "BEHIND"].includes(f.status)) return f.status === "UNKNOWN" ? "checks" : "blocked";
  return undefined;
}

/**
 * After the approval, until it is merged: what of GitHub's side now says no. The bot's own line and labels are what the
 * approval changed, so they say nothing here; what passes by itself (a check run again) keeps the bot waiting too.
 */
export function finishNoSince(f: FinishFacts, bot: string, a: { pr: string; head: string }): FinishWhy | undefined {
  const way: MergeWay = { how: "bot", bot };
  const checks = f.checks.filter((c) => !botLine(c, way));
  const bad = checks.some((c) => c.state === "bad");
  const no = finishNo({ ...f, checks, overall: bad ? "FAILURE" : "SUCCESS", required: [], mergeable: f.mergeable === "CONFLICTING" ? f.mergeable : "MERGEABLE", status: f.status === "DIRTY" ? f.status : "BLOCKED" }, way, a);
  return no && !passes(no) ? no : undefined;
}

/** Approved at this commit already, not by Ducter: the bot's line waits for no approval, and its label or the person's own command is there. */
export const approvedAlready = (f: FinishFacts, way: MergeWay): boolean =>
  way.how === "bot" && !f.checks.some((c) => onlyApproval(c, way)) && (f.labels.some((l) => APPROVED.test(l)) || approvals(f).some((c) => c.at >= f.written));

/** The words the reading is given after an approval: without the command itself and what the bot answered to it. */
export const withoutOurs = (f: FinishFacts, bot: string | undefined, since: string | undefined): FinishFacts =>
  ({ ...f, labels: f.labels.filter((l) => !APPROVED.test(l)), said: f.said.filter((c) => !since || c.at < since || !(c.by === bot || (c.by === f.me && c.what === "comment" && (c.text.trim() === APPROVE || c.text.trim() === UNAPPROVE)))) });

/** A command as a comment, read back from GitHub: its link. */
async function comment(pr: string, body: string, run?: GhRun): Promise<string | undefined> {
  const m = REF.exec(pr);
  if (!m) return undefined;
  const r = await gh(run)(["api", `repos/${m[1]}/${m[2]}/issues/${m[3]}/comments`, "-f", `body=${body}`, "--jq", ".html_url"]);
  const url = r.out.trim();
  return r.code === 0 && /^https:\/\/\S+#issuecomment-\d+$/.test(url) ? url : undefined;
}
export const approvePr = (pr: string, run?: GhRun) => comment(pr, APPROVE, run);
/** again: it was tried since then, and its answer may have got lost: one that stands there already is found, never doubled. */
export async function unapprovePr(pr: string, run?: GhRun, again?: string): Promise<string | undefined> {
  if (again) {
    const m = REF.exec(pr)!;
    const r = await gh(run)(["api", `repos/${m[1]}/${m[2]}/issues/${m[3]}/comments?since=${again}&per_page=100`]);
    if (r.code !== 0) return undefined;
    const had = (JSON.parse(r.out) as Json[]).findLast((c) => String(c.body).trim() === UNAPPROVE);
    if (had) return str(had.html_url);
  }
  return comment(pr, UNAPPROVE, run);
}

/** The person's account's own approving comments on it now. */
export const approvals = (f: FinishFacts): FinishSaid[] => f.said.filter((c) => c.what === "comment" && c.by === f.me && says(c.text, APPROVE));
/** The bot put its label on after that comment: it took the approval. */
export const accepted = (f: FinishFacts, bot: string, since: string): boolean => f.labelled.some((l) => l.by === bot && l.at >= since);
