// D483: what a task owns outside wakes it. On hel (2026-11-22) task b7gw6r2e opened PR
// nowledge-co/mem#10932, rested on a broken look, and slept 6 h through a review comment (19:07),
// its CI's end (18:55) and another task's line about the PR's failure (20:09): nothing about its
// own PR reached it until the person wrote. A task now declares what it owns (checkpoint `owns`, a
// structured fact it fills: "owner/repo#123"), and Ducter watches each one for it:
//
//   - new comments (the conversation, on the code, a review), with who wrote them;
//   - CI ending on the PR's head (check runs and commit statuses), with what failed;
//   - the head moving (a push that isn't one of the task's own checkpointed commits);
//   - the PR merged or closed (then the watch ends);
//   - another task's report whose evidence names the same PR (its identity, parsed; never words).
//
// Each look is a few read-only `gh api … --jq` calls through the check runner, where the task works
// (its gh). What is new is sent to the task as one message, with the facts; the task judges what it
// means. News waits while the task is in a turn or has an open question for the person, and goes
// with its next look. What was delivered is
// logged (`owned_news` on the task's stream), so a restart neither repeats nor loses it.
import { offer } from "@ducter/protocol/src/offer.ts";
import type { Bodies, CheckSpec, LogEvent, OwnedFact, OwnedSeen, OwnedStanding, PrLetGo } from "@ducter/protocol";
import { HANDOFF_TERMINAL, type HandoffBody } from "@ducter/protocol/src/handoff.ts";
export type { OwnedSeen, OwnedStanding };
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { realClock, type Clock } from "./clock.ts";
import type { CoreRegistry } from "./registry.ts";
import { langOfText } from "./lang.ts";
import type { Talk } from "./talk.ts";
import { words } from "@ducter/protocol";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { isHold } from "@ducter/protocol/src/pr-finish.ts";
import { prSaid } from "@ducter/protocol/src/pr-state.ts";
import { questionFor } from "@ducter/protocol/src/turn-end.ts";

/** How often a task's owned PRs are looked at. */
/** D1111: how long news rests after its task couldn't be brought back for it. */
const COULDNT_REST_MS = 15 * 60_000;
export const OWNED_EVERY_MS = 5 * 60_000;
/** D496: the first look at a PR just declared. */
const FIRST_LOOK_MS = 30_000;
/** D496: the next look when news waited for a turn to end. */
const HELD_LOOK_MS = 60_000;
/** D1214: another task's report about a PR reaches its owner this soon, in the middle of a turn too, and not more often than the gap. */
const OTHER_SOON_MS = 5_000;
const OTHER_GAP_MS = 4 * 60_000;

/** Something was done to a PR from here: it is looked at this soon. */
const DONE_LOOK_MS = 5_000;

/** D1270: GitHub gives no answer until then: nothing is known, nothing is told, and it is looked at again. */
class Limited extends Error {
  constructor(readonly until: string) {
    super(`GitHub gives no answer until ${until}`);
  }
}

const OUTPUT_MAX = 512 * 1024;
const SEEN_IDS = 300;
const GONE = new Set(["dropped", "superseded"]);

export { prIdentity };

export interface Owned {
  /** Each task's owned PRs, for the partner's [live] line. */
  of(taskId: string): string[];
  all(): { taskId: string; refs: string[]; said?: Record<string, string> }[];
  /** D496: where each of a task's open PRs stands at the last look, in its words ("" when nothing is known). */
  standing(taskId: string): string;
  /** D1214: each open PR a task looks after, with where it stood at the last look. */
  standings(taskId: string): { ref: string; standing?: OwnedStanding }[];
  /** D1214: the tasks that look after a PR. */
  on(ref: string): string[];
  /** One look at every owned PR now (tests; the timer otherwise). */
  sweep(): Promise<void>;
  /** D1270: these PRs were just changed from here (a push, a merge, a comment): looked at again in a moment. */
  lookSoon(prs: readonly string[]): void;
  /** D650 (B10): this task reviewed these PRs; they are never its own (nor a reason to keep waiting). */
  reviewed(taskId: string, refs: string[]): void;
  stop(): void;
}

type Check = (spec: CheckSpec, w: { taskId?: string }, outputMax?: number) => Promise<CheckResult>;

const W = {
  zh: {
    head: "你的 PR {pr} 有消息（Ducter 替你盯着的）：",
    comment: "- {by} 在 {at} 留言{where}：{text}",
    review: "- {by} 在 {at} 提交了评审（{state}）：{text}",
    ci: "- CI 在 {head} 上跑完了：{counts}{failed}",
    push: "- PR 的 head 变成了 {head}（不是你 checkpoint 过的提交）",
    merged: "- PR 已合并。之后不再替你盯它。",
    closed: "- PR 被关掉了（没合并）。之后不再替你盯它。",
    other: "- 另一个任务「{title}」({id}) 的汇报提到了它：{text}",
    tail: "这些是事实，由你判断要不要处理、怎么处理；处理完照常 report_to_main 或继续等。",
    // D496: where it stands, with every piece of news and every wake: a request from before counts.
    stands: "它现在的状态（{at} 看的）：",
    change: "- {by} 在 {at} 请求修改{on}，还没撤回：{text}",
    changeOn: "（针对 {sha}{later}）",
    changeLater: "，之后 head 又变过",
    changeNew: "- {by} 在 {at} 请求修改{on}：{text}",
    changeAbove: "- {by} 上面那条修改请求还没撤回",
    approved: "- 已批准：{names}",
    awaiting: "- 在等 {names} 评审",
    checks: "- {head} 上的检查：{counts}{failed}{pending}",
    pending: "，还在等：{names}",
    dirty: "- 和目标分支有冲突，现在合并不了",
    conflict: "- 它现在和目标分支有冲突，合并不了。是你的改动的话：解好冲突就先单独推上去，别等这一轮别的改动；本来就不让你推的，照旧问用户",
    behind: "- 落后于目标分支",
    draft: "- 还是草稿",
    changeRule: "有人请求修改、还没撤回时，GitHub 不算它通过评审，等它合并就等不来。回应这些请求是这个 PR 的一部分，在你的任务范围内由你判断怎么做；做完照常 report_to_main。",
    failNew: "- {head} 上有检查没过：{names}",
    counts: "{total} 项里 {ok} 项通过",
    failed: "，没过：{names}",
    sep: "、",
  },
  en: {
    head: "News on your PR {pr} (Ducter watches it for you):",
    comment: "- {by} commented at {at}{where}: {text}",
    review: "- {by} submitted a review ({state}) at {at}: {text}",
    ci: "- CI finished on {head}: {counts}{failed}",
    push: "- the PR's head moved to {head} (not a commit you checkpointed)",
    merged: "- the PR was merged. Ducter stops watching it.",
    closed: "- the PR was closed without merging. Ducter stops watching it.",
    other: '- another task, "{title}" ({id}), reported about it: {text}',
    tail: "These are facts; you judge whether and how to act on them, then report_to_main as usual or wait again.",
    stands: "Where it stands (looked at {at}):",
    change: "- {by} requested changes at {at}{on}, still standing: {text}",
    changeOn: " (on {sha}{later})",
    changeLater: "; the head has moved since",
    changeNew: "- {by} requested changes at {at}{on}: {text}",
    changeAbove: "- {by}'s request for changes above still stands",
    approved: "- approved by {names}",
    awaiting: "- waiting for a review from {names}",
    checks: "- checks on {head}: {counts}{failed}{pending}",
    pending: "; still pending: {names}",
    dirty: "- it conflicts with its base branch and can't merge now",
    conflict: "- it is now in conflict with its base branch and can't merge. If the change is yours: push the solved conflict on its own, before the rest of what you are doing; where you may not push, ask the user as before",
    behind: "- it is behind its base branch",
    draft: "- it is still a draft",
    changeRule: "While a request for changes stands, GitHub doesn't count the PR as approved, so a wait for its merge can't come true. Answering these requests is part of this PR, within your brief: you judge how; then report_to_main as usual.",
    failNew: "- a check failed on {head}: {names}",
    counts: "{ok} of {total} passed",
    failed: "; failed: {names}",
    sep: ", ",
  },
};
/** D496: where a PR stands, as short English facts for the partner's [live] line. */
export function saidOf(st: OwnedStanding, told: readonly string[] = []): string {
  const out: string[] = [];
  for (const x of st.changes ?? []) out.push(`changes requested by ${x.by} ${x.at.slice(0, 16).replace("T", " ")}${st.head && x.on && x.on !== st.head ? " (before its latest push)" : ""}, ${told.includes(`r:${x.id}`) ? "told to the task" : "the task hears it when its turn ends"}`);
  if (st.approvedBy?.length) out.push(`approved by ${st.approvedBy.join(", ")}`);
  else if (!st.changes?.length) out.push("no approval yet");
  if (st.checks) out.push(`checks ${st.checks.passed}/${st.checks.total} passed${st.checks.failed.length ? `, failed: ${st.checks.failed.slice(0, 4).join(", ")}` : ""}${st.checks.pending.length ? `, pending: ${st.checks.pending.slice(0, 4).join(", ")}` : ""}`);
  if (st.merge === "dirty") out.push("conflicts with its base");
  if (st.draft) out.push("draft");
  return out.join("; ");
}
const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const one = (s: unknown, n = 400) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
};

interface Item { id?: number | string; by?: string; at?: string; text?: string; path?: string; line?: number; state?: string; on?: string }

export function createOwned(o: { log: LogStore; tasks: CoreRegistry; runner: () => Runner | undefined; talk: Talk; /** D1225: a line for a task that may not go yet. */ hand?: (from: string, to: string, text: string) => void; check: Check; clock?: Clock; everyMs?: number }): Owned {
  const { log, tasks } = o;
  const clock = o.clock ?? realClock;
  const owns = new Map<string, Map<string, OwnedSeen>>(); // taskId -> pr -> what was told
  const gitRefs = new Map<string, Set<string>>(); // taskId -> its own checkpointed commits
  type Line = { from: string; text: string };
  const pending = new Map<string, Map<string, Line[]>>(); // taskId -> pr -> other tasks' lines not yet told (each one fact "other")
  // D650 (B10): PRs this task reviewed; they are never its own (a review is not an ownership).
  const reviewedBy = new Map<string, Set<string>>();
  // D924: every PR a task ever reviewed (a let-go written before `by: "review"`
  // existed is read as the review's when it is "unneeded" and the task reviewed that PR).
  const everReviewed = new Set<string>();
  const noteReviewed = (taskId: string, refs: string[]) => {
    const s = reviewedBy.get(taskId) ?? new Set<string>();
    for (const r of refs) {
      const pr = prIdentity(r);
      if (!pr) continue;
      s.add(pr);
      everReviewed.add(`${taskId}|${pr}`);
    }
    if (s.size) reviewedBy.set(taskId, s);
  };
  const isReviewed = (taskId: string, pr: string) => reviewedBy.get(taskId)?.has(pr) ?? false;
  // D924: what a task holds now: its latest checkpoint's `owns`, and every hand-off
  // item it took that is still open. A review never lets go of these (hel, 2026-12-08: a PR
  // babysitting task reviewed two of the three PRs it was handed, and Ducter stopped watching them).
  const latestOwns = new Map<string, Set<string>>();
  const handed = new Map<string, { taskId?: string; pr?: string; open: boolean }>();
  const holds = (taskId: string, pr: string) => !!latestOwns.get(taskId)?.has(pr) || [...handed.values()].some((h) => h.open && h.taskId === taskId && h.pr === pr);
  const noteOwns = (taskId: string, refs: string[] | undefined) => {
    if (Array.isArray(refs)) latestOwns.set(taskId, new Set(refs.map((r) => prIdentity(r)).filter((x): x is string => !!x)));
  };
  const noteHandoff = (b: HandoffBody) => {
    if (!b?.handoffId) return;
    const pr = b.item && (b.item.kind === "pr" || b.item.kind === "issue") ? prIdentity(b.item.ref) : undefined;
    handed.set(b.handoffId, { ...(b.taskId ? { taskId: b.taskId } : {}), ...(pr ? { pr } : {}), open: !HANDOFF_TERMINAL.has(b.state) });
  };
  /** A let-go Ducter made for a review (never the task's or the person's own). */
  const byReview = (taskId: string, pr: string, g: PrLetGo | undefined) => !!g && (g.by === "review" || (!g.by && g.why === "unneeded" && everReviewed.has(`${taskId}|${pr}`)));
  const without = (seen: OwnedSeen): OwnedSeen => {
    const { letGo: _, ...rest } = seen;
    return rest;
  };
  /** A PR the task let go only because it reviewed it, taken back (written to the Log by the caller). */
  const takenBack: { taskId: string; pr: string; seen: OwnedSeen }[] = [];
  let stopped = false;
  let running: Promise<void> | undefined;
  const wordsOf = (taskId: string) => words(W, langOfText(tasks.get(taskId)?.title));

  let fresh = false;
  /** `claim`: the task's own checkpoint `owns`, a structured claim; a report or Ducter's draft PR is not one. */
  const declare = (taskId: string, refs: string[] | undefined, at: string, from?: OwnedSeen["from"], claim = false) => {
    for (const r of refs ?? []) {
      const pr = prIdentity(r);
      if (!pr) continue;
      // D650 (B10): a PR it reviewed is never its own when only a report names it. Its own
      // checkpoint's `owns` is a claim and takes it back (D924).
      if (isReviewed(taskId, pr)) {
        if (!claim) continue;
        reviewedBy.get(taskId)!.delete(pr);
      }
      const m = owns.get(taskId) ?? new Map<string, OwnedSeen>();
      const cur = m.get(pr);
      if (!cur) {
        m.set(pr, { since: at, ...(from ? { from } : {}) });
        fresh = true;
      } else if (claim && cur.letGo && byReview(taskId, pr, cur.letGo) && (!cur.state || cur.state === "open")) {
        // D602: an explicit let-go (the task's own, or the person ending it) stays; only the review's is taken back.
        const back = without(cur);
        m.set(pr, back);
        takenBack.push({ taskId, pr, seen: back });
        fresh = true;
      }
      owns.set(taskId, m);
    }
  };
  // D508: a PR the task didn't declare is still its own when its done report names it (a task that
  // opened a PR and said so; checked against the task's branch at the first look, since a report
  // may name a PR it only read) or when Ducter opened it as the task's draft PR (D216).
  const adopt = (e: LogEvent) => {
    if (e.kind === "report") {
      const r = e.body as Bodies["report"];
      if (r.state !== "done" || tasks.get(r.taskId)?.place.kind !== "repo") return;
      declare(r.taskId, (r.evidence ?? []).map((x) => x.ref).filter((x) => !!prIdentity(x)), e.ts, "report");
    } else if (e.kind === "job_status") {
      const b = e.body as Bodies["job_status"];
      if (b.taskId && b.act === "open_pr" && b.state === "done" && b.ref) declare(b.taskId, [b.ref], e.ts, "integrate");
    }
  };
  const noteRef = (taskId: string, ref: string | undefined) => {
    const r = String(ref ?? "").trim().toLowerCase();
    if (r.length < 7 || !/^[0-9a-f]+$/.test(r)) return;
    const s = gitRefs.get(taskId) ?? new Set<string>();
    s.add(r);
    gitRefs.set(taskId, s);
  };
  const ownCommit = (taskId: string, sha: string) => [...(gitRefs.get(taskId) ?? [])].some((r) => sha.toLowerCase().startsWith(r) || r.startsWith(sha.toLowerCase()));

  // D650 (B10): what each task reviewed, from its own review_report calls (the structured input,
  // never its words), read in the Log's order beside what the task held then. `reviewed()` keeps it
  // current.
  const reviews: { seq: number; taskId: string; refs: string[] }[] = [];
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["task_event"], text: "review_report", lines: true })) {
    const b = e.body as Bodies["task_event"];
    const prs = b.tool && /(^|__)review_report$/.test(b.tool.name) ? (b.tool.input as { prs?: { ref?: unknown }[] } | undefined)?.prs : undefined;
    if (Array.isArray(prs)) reviews.push({ seq: e.seq, taskId: b.taskId, refs: prs.map((x) => String(x?.ref ?? "")) });
  }
  for (const r of reviews) for (const ref of r.refs) if (prIdentity(ref)) everReviewed.add(`${r.taskId}|${prIdentity(ref)}`);
  const notHeld = (taskId: string, refs: string[]) => refs.filter((x) => !holds(taskId, prIdentity(x) ?? ""));
  const lastSaid = new Map<string, OwnedSeen>(); // task|pr -> the seen last written to the Log
  let ri = 0;
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["checkpoint", "owned_news", "report", "job_status", "handoff"] })) {
    for (; ri < reviews.length && reviews[ri]!.seq < e.seq; ri++) noteReviewed(reviews[ri]!.taskId, notHeld(reviews[ri]!.taskId, reviews[ri]!.refs));
    if (e.kind === "report" || e.kind === "job_status") adopt(e);
    else if (e.kind === "handoff") noteHandoff(e.body as HandoffBody);
    else if (e.kind === "checkpoint") {
      const b = e.body as Bodies["checkpoint"];
      noteOwns(b.taskId, b.owns);
      declare(b.taskId, b.owns, e.ts, undefined, true);
      noteRef(b.taskId, b.gitRef);
    } else {
      const b = e.body as Bodies["owned_news"];
      lastSaid.set(`${b.taskId}|${b.pr}`, b.seen);
      const m = owns.get(b.taskId);
      if (!m?.has(b.pr)) continue;
      // D924: a review's let-go of a PR the task held then (hel's three PRs) never
      // happens under this rule: the PR stays watched.
      const { untold, ...seen } = b.seen;
      if (untold) delete seen.state; // D1270: known, and still to be told
      m.set(b.pr, b.seen.letGo && byReview(b.taskId, b.pr, b.seen.letGo) && holds(b.taskId, b.pr) ? without(b.seen) : seen);
    }
  }
  for (; ri < reviews.length; ri++) noteReviewed(reviews[ri]!.taskId, notHeld(reviews[ri]!.taskId, reviews[ri]!.refs));
  // What the read took back is written once, so the card, the hand-offs and the holdings read it too.
  takenBack.length = 0;
  for (const [taskId, m] of owns) {
    for (const [pr, seen] of m) {
      if (lastSaid.get(`${taskId}|${pr}`)?.letGo && !seen.letGo) log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: [], seen } });
    }
  }

  const call = async (taskId: string, argv: string[]): Promise<unknown> => {
    const r = await o.check({ argv, succeedWhen: { exitCode: 0 } }, { taskId }, OUTPUT_MAX);
    if (r.limited) throw new Limited(r.limited);
    if (!r.ok || r.exitCode !== 0) throw new Error(r.error ?? r.summary);
    return JSON.parse(r.output ?? "");
  };

  /** From when this PR's comments are asked for: the earliest of all who hold it, so one answer serves them all (each takes only what is news to it). */
  const sinceFor = (pr: string, own: string) => {
    let at = Date.parse(own);
    for (const [id, m] of owns) {
      const s = m.get(pr);
      if (s && !s.letGo && (!s.state || s.state === "open") && !GONE.has(tasks.get(id)?.attention ?? "dropped")) at = Math.min(at, Date.parse(s.since));
    }
    return `${new Date(at).toISOString().slice(0, 19)}Z`;
  };
  const PAGE = 100;

  /** One look at one PR: the news since what was told, where it stands now, and what is told after it. */
  async function lookAt(taskId: string, pr: string, seen: OwnedSeen): Promise<{ lines: string[]; facts: OwnedFact[]; next: OwnedSeen; /** D1214: it came into conflict on this head: said in the middle of a turn too. */ conflict?: { line: string; id: string } }> {
    const [repo, n] = pr.split("#") as [string, string];
    const w = wordsOf(taskId);
    const lines: string[] = [];
    // D677: each line told is also a fact, so the opened task says it in the person's words.
    const facts: OwnedFact[] = [];
    const next: OwnedSeen = { ...seen, ids: [...(seen.ids ?? [])] };
    const head = (await call(taskId, ["gh", "api", `repos/${repo}/pulls/${n}`, "--jq", "{head: .head.sha, ref: .head.ref, base: .base.ref, title: .title, state: .state, merged: .merged, draft: .draft, merge: .mergeable_state, awaiting: [.requested_reviewers[]?.login], labels: [.labels[]?.name]}"])) as { labels?: string[]; head?: string; ref?: string; base?: string; title?: string; state?: string; merged?: boolean; draft?: boolean; merge?: string; awaiting?: string[] };
    // D508: a PR its report named is its own only when it was made from the task's branch.
    const place = tasks.get(taskId)?.place;
    const branch = place?.kind === "repo" ? place.branch : undefined;
    if (seen.from === "report" && !seen.head && head?.ref && branch && head.ref !== branch) return { lines: [], facts: [], next: { since: seen.since, from: "report", state: "not_ours" } };
    const since = new Date(Date.parse(seen.since)).toISOString().slice(0, 19) + "Z";
    const told = new Set(next.ids);
    const mark = (id: string) => {
      if (told.has(id)) return false;
      told.add(id);
      next.ids!.push(id);
      return true;
    };
    const fresh = (x: Item, kind: string) => !!x.at && x.at >= since && mark(`${kind}:${x.id}`);
    const all = sinceFor(pr, seen.since);
    // The oldest come first: a full page may end before this one's news, which then asks for its own.
    const items = async (path: string, jq: string): Promise<Item[]> => {
      const ask = async (from: string) => ((await call(taskId, ["gh", "api", `${path}?since=${from}&per_page=${PAGE}`, "--jq", jq])) as Item[]) ?? [];
      const got = await ask(all);
      return got.length >= PAGE && all !== since ? ask(since) : got;
    };
    const comments = await items(`repos/${repo}/issues/${n}/comments`, "[.[] | {id, by: .user.login, at: .created_at, text: .body[0:600]}]");
    const notes = await items(`repos/${repo}/pulls/${n}/comments`, "[.[] | {id, by: .user.login, at: .created_at, path, line, text: .body[0:600]}]");
    const reviews = (await call(taskId, ["gh", "api", `repos/${repo}/pulls/${n}/reviews?per_page=100`, "--jq", "[.[] | {id, by: .user.login, at: .submitted_at, state, on: .commit_id, text: .body[0:600]}]"])) as Item[];
    const sha = String(head?.head ?? "");
    // D496: each reviewer's latest decisive review, whenever it was written. A request for changes
    // that still stands is told once, even when it came before the task declared the PR (hel,
    // 2026-11-23: a request from 03:17 the day before was never told, and the task waited a day for
    // a merge it alone could unblock).
    const decisive = new Map<string, Item>();
    for (const x of [...(reviews ?? [])].sort((a, b) => String(a.at ?? "").localeCompare(String(b.at ?? "")))) {
      if (x.by && ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(String(x.state))) decisive.set(x.by, x);
    }
    const changes = [...decisive.values()].filter((x) => x.state === "CHANGES_REQUESTED");
    const onOf = (x: Item) => (x.on ? fill(w.changeOn, { sha: String(x.on).slice(0, 10), later: sha && x.on !== sha ? w.changeLater : "" }) : "");
    const by = (x: Item) => ({ by: one(x.by, 40) });
    for (const x of comments ?? []) if (fresh(x, "c")) lines.push(fill(w.comment, { by: one(x.by, 40), at: one(x.at, 25), where: "", text: one(x.text) })), facts.push({ kind: "comment", ...by(x) });
    for (const x of notes ?? []) if (fresh(x, "n")) facts.push({ kind: "comment", ...by(x) }), lines.push(fill(w.comment, { by: one(x.by, 40), at: one(x.at, 25), where: x.path ? ` (${one(x.path, 120)}${x.line ? `:${x.line}` : ""})` : "", text: one(x.text) }));
    for (const x of reviews ?? []) {
      if (changes.includes(x)) {
        if (mark(`r:${x.id}`)) lines.push(fill(w.changeNew, { by: one(x.by, 40), at: one(x.at, 25), on: onOf(x), text: one(x.text) || "-" })), facts.push({ kind: "changes", ...by(x) });
      } else if (fresh(x, "r")) lines.push(fill(w.review, { by: one(x.by, 40), at: one(x.at, 25), state: one(x.state, 30), text: one(x.text) || "-" })), facts.push({ kind: "review", ...by(x) });
    }
    if (next.ids!.length > SEEN_IDS) next.ids = next.ids!.slice(-SEEN_IDS);
    if (sha && seen.head && sha !== seen.head && !ownCommit(taskId, sha)) lines.push(fill(w.push, { head: sha.slice(0, 10) })), facts.push({ kind: "push" });
    if (sha && sha !== seen.head) next.failedTold = [];
    if (sha) next.head = sha;
    let checks = seen.standing?.head === sha ? seen.standing?.checks : undefined;
    // D1260: checks that ended with a failure may be run once more on the same commit: looked at until they pass
    // (D1270: at every look, for an answer that is still the same costs nothing).
    const before = seen.standing?.checks;
    const reread = !!sha && next.ciFor === sha && !!checks?.failed.length;
    if (sha && (next.ciFor !== sha || reread)) {
      const runs = ((await call(taskId, ["gh", "api", `repos/${repo}/commits/${sha}/check-runs?per_page=100`, "--jq", "[.check_runs[] | {name, status, conclusion}]"])) as { name?: string; status?: string; conclusion?: string }[]) ?? [];
      const st = (await call(taskId, ["gh", "api", `repos/${repo}/commits/${sha}/status`, "--jq", '{state, n: (.statuses | length), failed: [.statuses[] | select(.state == "failure" or .state == "error") | .context], pending: [.statuses[] | select(.state == "pending") | .context]}'])) as { state?: string; n?: number; failed?: string[]; pending?: string[] };
      const statuses = Number(st?.n ?? 0);
      const bad = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
      const failed = [...runs.filter((r) => bad.has(String(r.conclusion))).map((r) => String(r.name)), ...(st?.failed ?? [])];
      const waiting = [...runs.filter((r) => r.status !== "completed").map((r) => String(r.name)), ...(st?.pending ?? [])];
      const total = runs.length + statuses;
      const again = waiting.filter((x) => before?.failed.includes(x) || before?.again?.includes(x));
      if (total) checks = { total, passed: Math.max(0, total - failed.length - waiting.length), failed, pending: waiting, ...(again.length ? { again } : {}) };
      const runsDone = runs.every((r) => r.status === "completed");
      const statusDone = !statuses || st?.state !== "pending";
      const done = total > 0 && runsDone && statusDone;
      // It runs again: how that ends is news, and so is a check that fails in it once more.
      if (reread && !done && waiting.length) delete next.ciFor, (next.failedTold = before!.failed.filter((x) => !again.includes(x)).slice(-40));
      // The same failures as told: nothing new.
      if (reread && done && failed.length === before!.failed.length && failed.every((x) => before!.failed.includes(x))) {
        // still so
      } else if (done) {
        const counts = fill(w.counts, { total: String(total), ok: String(total - failed.length) });
        lines.push(fill(w.ci, { head: sha.slice(0, 10), counts, failed: failed.length ? fill(w.failed, { names: failed.slice(0, 8).join(w.sep) }) : "" }));
        facts.push({ kind: failed.length ? "ci_failed" : "ci", passed: total - failed.length, total });
        next.ciFor = sha;
      } else {
        // D496: a check that failed is news before the others end (a merge bot's status can wait
        // on an approval and never end by itself).
        const newly = failed.filter((f) => !(next.failedTold ?? []).includes(f));
        if (newly.length) {
          lines.push(fill(w.failNew, { head: sha.slice(0, 10), names: newly.slice(0, 8).join(w.sep) }));
          facts.push({ kind: "ci_failed" });
          next.failedTold = [...(next.failedTold ?? []), ...newly].slice(-40);
        }
      }
    }
    const state = head?.merged ? "merged" : head?.state === "closed" ? "closed" : "open";
    if (state !== "open" && seen.state !== state) lines.push(state === "merged" ? w.merged : w.closed), facts.push({ kind: state });
    next.state = state;
    const approvedBy = [...decisive.values()].filter((x) => x.state === "APPROVED").map((x) => one(x.by, 40));
    next.standing = {
      at: new Date(clock.now()).toISOString(),
      ...(head?.title ? { title: one(head.title, 200) } : seen.standing?.title ? { title: seen.standing.title } : {}),
      ...(sha ? { head: sha } : {}),
      ...(head?.base ? { base: head.base } : {}),
      ...(head?.ref ? { branch: head.ref } : {}),
      ...(head?.draft ? { draft: true } : {}),
      ...((x) => (x.length ? { holds: x.map((l) => one(l, 40)).slice(0, 8) } : {}))((head?.labels ?? []).filter(isHold)),
      ...(changes.length ? { changes: changes.map((x) => ({ id: String(x.id), by: one(x.by, 40), at: one(x.at, 25), ...(x.on ? { on: String(x.on) } : {}), text: one(x.text) })) } : {}),
      ...(approvedBy.length ? { approvedBy } : {}),
      ...(head?.awaiting?.length ? { awaiting: head.awaiting.map((x) => one(x, 40)).slice(0, 8) } : {}),
      ...(checks ? { checks } : {}),
      ...(head?.merge ? { merge: String(head.merge) } : {}),
    };
    // Once for each head: GitHub works a conflict out again whenever the base moves.
    const id = `x:${sha}`;
    const conflict = state === "open" && sha && head?.merge === "dirty" && seen.head && !told.has(id) ? { line: w.conflict, id } : undefined;
    return { lines, facts, next, ...(conflict ? { conflict } : {}) };
  }

  /** D496: where a PR stands, in the task's words, told with every piece of news and every wake. */
  const standingText = (taskId: string, st: OwnedStanding | undefined, above = new Set<string>()): string => {
    if (!st) return "";
    const w = wordsOf(taskId);
    const out: string[] = [];
    for (const x of st.changes ?? []) out.push(above.has(`r:${x.id}`) ? fill(w.changeAbove, { by: x.by }) : fill(w.change, { by: x.by, at: x.at, on: x.on ? fill(w.changeOn, { sha: x.on.slice(0, 10), later: st.head && x.on !== st.head ? w.changeLater : "" }) : "", text: x.text || "-" }));
    if (st.approvedBy?.length) out.push(fill(w.approved, { names: st.approvedBy.join(w.sep) }));
    if (st.awaiting?.length) out.push(fill(w.awaiting, { names: st.awaiting.join(w.sep) }));
    if (st.checks) {
      const c = st.checks;
      out.push(fill(w.checks, { head: (st.head ?? "").slice(0, 10), counts: fill(w.counts, { total: String(c.total), ok: String(c.passed) }), failed: c.failed.length ? fill(w.failed, { names: c.failed.slice(0, 8).join(w.sep) }) : "", pending: c.pending.length ? fill(w.pending, { names: c.pending.slice(0, 8).join(w.sep) }) : "" }));
    }
    if (st.merge === "dirty") out.push(w.dirty);
    else if (st.merge === "behind") out.push(w.behind);
    if (st.draft) out.push(w.draft);
    if (!out.length) return "";
    return [fill(w.stands, { at: st.at.slice(0, 16).replace("T", " ") + " UTC" }), ...out, ...(st.changes?.length ? [w.changeRule] : [])].join("\n");
  };

  const tell = async (taskId: string, pr: string, lines: string[], facts: OwnedFact[], seen: OwnedSeen, before: OwnedSeen, others: Line[] = []) => {
    const w = wordsOf(taskId);
    const r = o.runner();
    if (!r) return false;
    try {
      const was = new Set(before.ids ?? []);
      const stands = seen.state === "open" ? standingText(taskId, seen.standing, new Set((seen.ids ?? []).filter((id) => !was.has(id)))) : "";
      if (facts.length) o.talk.made(taskId); // a review, a check: what is said now is about that
      lines = [...lines, ...others.map((x) => x.text)];
      facts = [...facts, ...others.map((): OwnedFact => ({ kind: "other" }))];
      const text = [fill(w.head, { pr }), ...lines, ...(stands ? ["", stands] : []), "", w.tail].join("\n");
      const asksNothing = !!facts.length && facts.every((f) => f.kind === "merged") && !stands;
      // Not taken: it stays untold, and is gathered anew at the next look (a Stop just now is that too).
      const later = (err: Error): never => { throw err; };
      await offer(r, { taskId, text, from: "partner", cause: "news", asksNothing }, { stopped: later, gone: later, away: later, failed: later });
      for (const from of new Set(others.map((x) => x.from))) o.talk.out(from, taskId);
    } catch (err) {
      console.warn(`[owned] could not tell ${taskId} about ${pr}: ${(err as Error).message}`);
      return false;
    }
    log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: lines.map((l) => one(l, 300)).slice(0, 20), seen, ...(facts.length ? { facts: facts.slice(0, 20) } : {}) } });
    return true;
  };

  const moved = (a: OwnedSeen, b: OwnedSeen) => {
    if (a.state !== b.state) return true;
    if (!a.standing || !b.standing) return !!a.standing !== !!b.standing;
    const x = prSaid({ state: "open", standing: a.standing });
    const y = prSaid({ state: "open", standing: b.standing });
    // D1159: Merge on the card covers the commit and base shown there, so either one moving is a change.
    return JSON.stringify(x) !== JSON.stringify(y) || a.standing.head !== b.standing.head || a.standing.base !== b.standing.base || a.standing.title !== b.standing.title || String(a.standing.holds) !== String(b.standing.holds);
  };

  /** D1229: news for this task would wait at the door (the person stopped it, a word of theirs is unread): it stays untold, and is gathered anew. */
  const waits = (taskId: string) => o.runner()?.atDoor?.(taskId, "news");
  const inTurn = (taskId: string) => {
    const c = tasks.get(taskId);
    return !!c && c.residency === "hot" && (c.attention === "working" || c.attention === "queued");
  };

  const awaitingDecision = (taskId: string) => {
    const c = tasks.get(taskId);
    return !!c && !!questionFor(c);
  };

  const withId = (x: OwnedSeen, id: string): OwnedSeen => ({ ...x, ids: [...(x.ids ?? []), id].slice(-SEEN_IDS) });
  /** Taken before they are sent, so a look and a word that goes by itself never say one twice. */
  const takePending = (taskId: string, pr: string): Line[] => {
    const p = pending.get(taskId);
    const lines = p?.get(pr) ?? [];
    p?.delete(pr);
    return lines;
  };
  const putBack = (taskId: string, pr: string, lines: Line[]) => {
    if (!lines.length) return;
    const p = pending.get(taskId) ?? new Map<string, Line[]>();
    p.set(pr, [...lines, ...(p.get(pr) ?? [])].slice(-5));
    pending.set(taskId, p);
  };

  /** D1214: what other tasks found about a PR (and a conflict just seen), told alone: into the turn when one runs, else as its next. */
  const toldAt = new Map<string, number>();
  async function tellNow(taskId: string, pr: string, seen: OwnedSeen, conflict?: { line: string; id: string }): Promise<boolean> {
    const others = takePending(taskId, pr);
    if (!others.length && !conflict) return false;
    const next = conflict ? withId(seen, conflict.id) : seen;
    toldAt.set(taskId, clock.now());
    const ok = await tell(taskId, pr, conflict ? [conflict.line] : [], [], next, seen, others);
    if (ok) owns.get(taskId)?.set(pr, next);
    else putBack(taskId, pr, others);
    return ok;
  }
  const soon = new Set<string>();
  function tellSoon(taskId: string, pr: string) {
    const key = `${taskId}|${pr}`;
    // Only for a turn under way, which it may change; one at rest hears it with the next look, as before.
    // Said a moment ago: the next look takes it along.
    if (!inTurn(taskId) || soon.has(key) || clock.now() - (toldAt.get(taskId) ?? 0) < OTHER_GAP_MS) return;
    soon.add(key);
    clock.setTimeout(() => {
      soon.delete(key);
      const c = tasks.get(taskId);
      const seen = owns.get(taskId)?.get(pr);
      if (stopped || !c || !inTurn(taskId) || !seen || seen.letGo || (seen.state && seen.state !== "open") || awaitingDecision(taskId) || couldnt(taskId) || waits(taskId)) return;
      void tellNow(taskId, pr, seen);
    }, OTHER_SOON_MS);
  }

  /** One sweep at a time: a sweep asked for during another runs after it (its timer, a first look, a test). */
  async function sweep(only?: ReadonlySet<string>): Promise<void> {
    while (running) await running;
    if (stopped) return;
    running = sweepOnce(only).finally(() => (running = undefined));
    return running;
  }

  const heldNow = new Set<string>();
  let heldTimer: unknown;
  /** `only` (D1270): the PRs to look at ("task|pr", or a PR for all who hold it); without it, all. */
  async function sweepOnce(only?: ReadonlySet<string>) {
    const held = new Set<string>();
    let limited: string | undefined;
    // All who hold one PR, one after the other: they share its answers.
    const round = [...owns].flatMap(([taskId, m]) => [...m.keys()].map((pr) => ({ taskId, pr }))).filter((x) => !only || only.has(x.pr) || only.has(`${x.taskId}|${x.pr}`));
    const place = new Map([...new Set(round.map((x) => x.pr))].map((pr, i) => [pr, i]));
    round.sort((a, b) => place.get(a.pr)! - place.get(b.pr)!);
    try {
      for (const { taskId, pr } of round) {
        {
          const m = owns.get(taskId);
          let seen = m?.get(pr);
          const c = tasks.get(taskId);
          if (!m || !seen || !c || GONE.has(c.attention)) continue;
          if ((seen.state && seen.state !== "open") || seen.letGo) continue; // D602: let go: never looked at again
          let got: Awaited<ReturnType<typeof lookAt>>;
          try {
            got = await lookAt(taskId, pr, seen);
          } catch (err) {
            if (err instanceof Limited) {
              limited = err.until;
              if (only?.has(`${taskId}|${pr}`)) held.add(`${taskId}|${pr}`);
              continue;
            }
            // A look that can't read (gh signed out, the network) tells nothing and is tried next time.
            console.warn(`[owned] ${taskId} ${pr}: ${(err as Error).message}`);
            continue;
          }
          if (stopped) return;
          if (m.get(pr)?.letGo) continue; // D602: let go while it was being read
          if (seen.head && got.next.head && got.next.head !== seen.head) o.talk.made(taskId);
          const now = [...(got.conflict ? [got.conflict.line] : []), ...(pending.get(taskId)?.get(pr) ?? []).map((x) => x.text)];
          const lines = [...got.lines, ...now];
          if (!seen.head && !lines.length) {
            // A first look with nothing for the task only learns where it stands (D496: a request
            // for changes or a failed check that stands is news on a first look too).
            m.set(pr, got.next);
            log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: [], seen: got.next } });
            continue;
          }
          if (!lines.length) {
            m.set(pr, got.next);
            // D508: where it stands changed with nothing to tell (checks went on, a reviewer was
            // asked): logged quietly, so On hand says where the PR is now.
            if (moved(seen, got.next)) log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: [], seen: got.next } });
            continue;
          }
          const busy = inTurn(taskId);
          // D1214: a conflict and another task's finding are about the work under way: they go into the
          // turn, alone. The rest of the news waits for its end, still untold.
          if (busy && now.length && !awaitingDecision(taskId) && !waits(taskId)) {
            const seenNow = { ...seen, ...(got.next.standing ? { standing: got.next.standing } : {}) };
            if (await tellNow(taskId, pr, seenNow, got.conflict)) seen = m.get(pr)!;
            if (!got.lines.length) continue;
          }
          // Any PR news — a check failing, a review, a merge — waits while the task has an open
          // question for the person. Delivering it would start a turn while they are deciding;
          // with the run's `conversation` rule it could never resolve their card, but it would still
          // move the task under them. Where the PR stands is known now (the task's wake and the
          // partner's [live] line). Only an active turn triggers the shorter HELD_LOOK_MS retry, so
          // an unanswered card does not poll GitHub every minute.
          // D1225: nor does it lift the person's Stop: it waits until they go on with the task.
          if (busy || awaitingDecision(taskId) || couldnt(taskId) || waits(taskId)) {
            if (busy) held.add(`${taskId}|${pr}`);
            if (got.next.standing) {
              // The news itself stays untold, over a restart too: how the checks ended is read again until it is told.
              const { ciFor, ...rest } = seen;
              const untold: OwnedSeen = { ...rest, ...(ciFor && !got.facts.some((f) => f.kind === "ci" || f.kind === "ci_failed") ? { ciFor } : {}), standing: got.next.standing };
              m.set(pr, untold);
              // That it merged or closed is a fact others go by (its hand-off settles), so the Log has it at once.
              // D671: the standing is a fact of the card too, even while the news waits for the
              // turn to end — the partner's <tasks> line and task_read read it from the card, and a
              // stale report must not read as the PR's state in the meantime.
              const over = got.next.state && got.next.state !== "open";
              const body = { ...untold, ...(got.next.state ? { state: got.next.state } : {}), ...(over ? { untold: true as const } : {}) };
              if (moved({ ...seen, ...((x) => (x?.untold ? { state: x.state } : {}))(lastSaid.get(`${taskId}|${pr}`)) }, got.next)) log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: [], seen: body } });
            }
            continue;
          }
          const others = takePending(taskId, pr);
          const next = got.conflict ? withId(got.next, got.conflict.id) : got.next;
          if (await tell(taskId, pr, [...got.lines, ...(got.conflict ? [got.conflict.line] : [])], got.facts, next, seen, others)) m.set(pr, next);
          else putBack(taskId, pr, others);
        }
      }
    } finally {
      if (limited) console.warn(`[owned] GitHub gives no answer until ${limited}`);
      // D496: news held for a turn goes soon after it, not a whole round later. D1270: only that PR is
      // read again (each busy task's news had read every PR of every task once a minute), and one such look
      // waits at a time (every round had started another).
      for (const x of held) heldNow.add(x);
      if (heldNow.size && heldTimer === undefined && !stopped)
        heldTimer = clock.setTimeout(() => {
          const now = new Set(heldNow);
          heldNow.clear();
          heldTimer = undefined;
          if (!stopped) void sweep(now);
        }, HELD_LOOK_MS);
    }
  }

  const onEvent = (e: LogEvent) => {
    if (e.kind === "owned_news") {
      // D602: a PR the task (or the person, ending it) let go is never looked at again.
      const b = e.body as Bodies["owned_news"];
      const m = owns.get(b.taskId);
      lastSaid.set(`${b.taskId}|${b.pr}`, b.seen);
      if (b.seen.letGo && m?.has(b.pr)) m.set(b.pr, b.seen);
      return;
    }
    if (e.kind === "handoff") {
      noteHandoff(e.body as HandoffBody);
      return;
    }
    if (e.kind === "checkpoint") {
      const b = e.body as Bodies["checkpoint"];
      fresh = false;
      noteOwns(b.taskId, b.owns);
      declare(b.taskId, b.owns, e.ts, undefined, true);
      // D1225: a commit nobody on it has named before is something made, pushed or not.
      const made = !!b.gitRef && ![...gitRefs.keys()].some((id) => ownCommit(id, b.gitRef!));
      noteRef(b.taskId, b.gitRef);
      if (made) o.talk.made(b.taskId);
      // D924: a PR let go only for a review, claimed again: watched again, said once.
      for (const x of takenBack.splice(0)) log.append({ stream: `task:${x.taskId}`, origin: "system", kind: "owned_news", body: { taskId: x.taskId, pr: x.pr, news: [], seen: x.seen } });
      // D496: a PR just declared is looked at soon, so where it stands (a request for changes
      // from before) reaches the task with its next wake, not five minutes on.
      if (fresh && !stopped) firstLook((e.body as { taskId: string }).taskId);
      return;
    }
    if (e.kind === "job_status") {
      fresh = false;
      adopt(e);
      if (fresh && !stopped) firstLook((e.body as { taskId: string }).taskId);
      return;
    }
    if (e.kind !== "report") return;
    fresh = false;
    adopt(e);
    if (fresh && !stopped) firstLook((e.body as { taskId: string }).taskId);
    // Another task's report whose evidence names an owned PR (its identity, parsed from the ref).
    const r = e.body as Bodies["report"];
    const named = new Set((r.evidence ?? []).map((x) => prIdentity(x.ref)).filter((x): x is string => !!x));
    if (!named.size) return;
    for (const pr of named) {
      const others = [...owns].filter(([id, m]) => id !== r.taskId && m.has(pr));
      if (!others.length) continue;
      for (const [taskId] of others) {
        const line = fill(wordsOf(taskId).other, { title: one(tasks.get(r.taskId)?.title ?? r.taskId, 60), id: r.taskId, text: one(r.summary, 400) });
        // One answer too many: gathered, and late (talk.ts). Stopped by the person: kept until they go on, over a restart too.
        if (o.hand && (o.talk.due(r.taskId, taskId, true) || waits(taskId) === "stop")) { o.hand(r.taskId, taskId, line); continue; }
        putBack(taskId, pr, [{ from: r.taskId, text: line }]);
        tellSoon(taskId, pr);
      }
    }
  };
  /** D1111: it couldn't be brought back a moment ago (a full disk, its agent's sign-in): the same news a minute later
   *  only fails again (2026-12-18: one PR's news, 48 failed starts in an hour). It is offered again after a while. */
  function couldnt(taskId: string): boolean {
    const c = tasks.get(taskId);
    return c?.attention === "failed" && !!c.cant?.resume && clock.now() - Date.parse(c.updatedAt) < COULDNT_REST_MS;
  }
  /** D496, D1270: only what this task holds: ten tasks opening theirs had each read everybody's. */
  const firstLook = (taskId: string) =>
    clock.setTimeout(() => {
      if (!stopped) void sweep(new Set([...(owns.get(taskId)?.keys() ?? [])].map((pr) => `${taskId}|${pr}`)));
    }, FIRST_LOOK_MS);
  /** D1270: a PR just changed from here: all who hold it see it as it is now. */
  const doneTo = new Set<string>();
  const lookSoon = (prs: readonly string[]) => {
    const was = doneTo.size;
    for (const pr of prs) if ([...owns.values()].some((m) => ((s) => !!s && !s.letGo && (!s.state || s.state === "open"))(m.get(pr)))) doneTo.add(pr);
    if (was || !doneTo.size) return;
    clock.setTimeout(() => {
      const now = new Set(doneTo);
      doneTo.clear();
      if (!stopped) void sweep(now);
    }, DONE_LOOK_MS);
  };
  const unsubscribe = log.subscribe(onEvent);
  let timer: unknown;
  const tick = () => {
    if (stopped) return;
    void sweep().finally(() => {
      if (!stopped) timer = clock.setTimeout(tick, o.everyMs ?? OWNED_EVERY_MS);
    });
  };
  timer = clock.setTimeout(tick, o.everyMs ?? OWNED_EVERY_MS);

  /** D650 (B10): a reviewed PR is never the reviewer's own (hel: #419 was counted as the 403 task's PR).
   *  D924: unless the task holds it (its latest `owns`, or a hand-off it took): a
   *  review of its own PR is part of looking after it, never a let-go. */
  function reviewed(taskId: string, refs: string[]) {
    for (const r of refs) {
      const pr = prIdentity(r);
      if (!pr || holds(taskId, pr)) continue;
      noteReviewed(taskId, [r]);
      const m = owns.get(taskId) ?? new Map<string, OwnedSeen>();
      if (m.get(pr)?.letGo) continue; // already let go; no second record
      const seen = { ...(m.get(pr) ?? { since: new Date(clock.now()).toISOString() }), letGo: { why: "unneeded" as const, at: new Date(clock.now()).toISOString(), by: "review" as const } };
      m.set(pr, seen);
      owns.set(taskId, m);
      pending.get(taskId)?.delete(pr);
      log.append({ stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr, news: [], seen } });
    }
  }

  return {
    standing: (taskId) =>
      [...(owns.get(taskId)?.entries() ?? [])]
        .filter(([, s]) => (!s.state || s.state === "open") && !s.letGo && s.standing)
        .map(([pr, s]) => {
          const t = standingText(taskId, s.standing);
          return t ? `PR ${pr}: ${t}` : "";
        })
        .filter(Boolean)
        .join("\n\n"),
    standings: (taskId) => [...(owns.get(taskId)?.entries() ?? [])].filter(([, s]) => (!s.state || s.state === "open") && !s.letGo).map(([ref, s]) => ({ ref, ...(s.standing ? { standing: s.standing } : {}) })),
    on: (ref) => [...owns].filter(([id, m]) => ((s) => !!s && !s.letGo && (!s.state || s.state === "open"))(m.get(ref)) && !GONE.has(tasks.get(id)?.attention ?? "dropped")).map(([id]) => id),
    of: (taskId) => [...(owns.get(taskId)?.entries() ?? [])].filter(([, s]) => (!s.state || s.state === "open") && !s.letGo).map(([pr]) => pr),
    reviewed,
    all: () =>
      [...owns]
        .map(([taskId, m]) => {
          const open = [...m.entries()].filter(([, s]) => (!s.state || s.state === "open") && !s.letGo);
          const said = Object.fromEntries(open.filter(([, s]) => s.standing).map(([pr, s]) => [pr, saidOf(s.standing!, s.ids)]).filter(([, t]) => t));
          return { taskId, refs: open.map(([pr]) => pr), ...(Object.keys(said).length ? { said } : {}) };
        })
        .filter((x) => x.refs.length),
    sweep: () => sweep(),
    lookSoon,
    stop() {
      stopped = true;
      unsubscribe();
      if (timer !== undefined) clock.clearTimeout(timer);
      if (heldTimer !== undefined) clock.clearTimeout(heldTimer);
    },
  };
}
