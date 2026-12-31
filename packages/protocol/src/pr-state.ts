// D508: a task whose result is an open pull request is not done: its work goes on in the PR (CI,
// reviews, the merge), and On hand stands it under where that PR stands. Read from the facts Ducter
// already reads every look (D496's OwnedStanding), never from words. Pure and language-neutral:
// clients word a phase themselves. Reusable by anything that shows a PR's state (a helper that
// babysits PRs, the opened task). The Go port (apps/desktop/internal/store/prstate.go) reads the
// same cases from fixtures/pr-state.json.
import type { OwnedStanding, PrLetGo } from "./index.ts";
import type { Refusal } from "./refusals.ts";

/** D508: one pull request a task made or took over, as its card carries it (core's owned looks). */
export interface TaskPR {
  /** Its identity: "owner/repo#123". */
  pr: string;
  url: string;
  state: "open" | "merged" | "closed";
  /** When this was last read. */
  at: string;
  standing?: OwnedStanding;
  /** D1260: its checks failed, and what is set to go on with it (core's checks-next.ts): again, one that had failed
   *  runs once more; look, its task comes back to it by itself. Absent: neither, or an older home. */
  next?: "again" | "look";
  /** D602: the task let it go (a duplicate, not needed, or the task was ended): it no longer holds
   *  the task open, and it is not watched again. */
  letGo?: PrLetGo;
  /** D1159: the person asked for its merge: Ducter waits until it can (waiting), or why it no longer does (stopped). */
  merge?: { state: "waiting"; at: string } | { state: "stopped"; at: string; refusal: Refusal; /** Where the PR stood then: the line goes once that is over (mergeStopStands). */ head?: string; base?: string };
}

/**
 * Where a PR stands, in one word for each moment of its life:
 * checks: CI is still running; failing: a check failed; review: waiting for a reviewer;
 * changes: a reviewer asked for changes; conflict: it conflicts with its base; draft: still a
 * draft; ready: approved and nothing left but the merge; merged; closed (without merging);
 * open: open, nothing read yet. D602: duplicate: the task judged it a duplicate of work that landed
 * elsewhere, so it can be closed; let_go: still open, but the task let it go (not needed, or the
 * task was ended), so it can be closed too. Neither holds the task open.
 */
export type PrPhase = "checks" | "failing" | "review" | "changes" | "conflict" | "draft" | "ready" | "merged" | "closed" | "open" | "duplicate" | "let_go";

/** A phase with the facts a row says beside it, each its own element. */
export interface PrSaid {
  phase: PrPhase;
  /** Who: the reviewers asking for changes (changes), awaited (review) or who approved (ready). */
  by?: string[];
  /** The checks that failed (failing). */
  failed?: string[];
  /** The checks on the head: how many passed of how many, how many still run. */
  checks?: { passed: number; total: number; pending: number };
  /** D602: duplicate: it is still a draft (重复草稿); also a PR still in draft whose phase is another one. */
  draft?: true;
  /** The head commit last read, short (7): the Keep row says it as its own fact. */
  sha?: string;
}

const names = (xs: readonly string[] | undefined) => (xs ?? []).filter(Boolean).slice(0, 3);

/** Where this PR stands, from its state and its last look. */
export function prSaid(p: Pick<TaskPR, "state" | "standing" | "letGo">): PrSaid {
  if (p.state === "merged") return { phase: "merged" };
  if (p.state === "closed") return { phase: "closed" };
  const st = p.standing;
  // D602: let go, it says only that: its CI and its reviews are no longer anyone's to wait on.
  const head = st?.head ? { sha: st.head.slice(0, 7) } : {};
  const draft = st?.draft ? { draft: true as const } : {};
  if (p.letGo) return p.letGo.why === "duplicate" ? { phase: "duplicate", ...draft, ...head } : { phase: "let_go" };
  if (!st) return { phase: "open" };
  const c = st.checks;
  const checks = c && c.total > 0 ? { checks: { passed: c.passed, total: c.total, pending: c.pending.length } } : {};
  if (st.changes?.length) return { phase: "changes", by: names(st.changes.map((x) => x.by)), ...checks, ...draft, ...head };
  if (c?.failed.length) return { phase: "failing", failed: names(c.failed), ...checks, ...draft, ...head };
  if (st.merge === "dirty") return { phase: "conflict", ...checks, ...draft, ...head };
  if (st.draft) return { phase: "draft", ...checks, ...draft, ...head };
  const pending = c?.pending.length ?? 0;
  if (!st.approvedBy?.length) {
    // Checks still running and nobody asked to review yet: CI is what it waits on; else a reviewer.
    if (pending && !st.awaiting?.length) return { phase: "checks", ...checks, ...draft, ...head };
    return { phase: "review", ...(st.awaiting?.length ? { by: names(st.awaiting) } : {}), ...checks, ...draft, ...head };
  }
  if (pending) return { phase: "checks", ...checks, ...draft, ...head };
  return { phase: "ready", by: names(st.approvedBy), ...checks, ...draft, ...head };
}

/** D1159: merged by the person's tap, into another branch than the one they tapped it for: said for good. */
export const mergedElsewhere = (p: Pick<TaskPR, "merge">): boolean => p.merge?.state === "stopped" && p.merge.refusal.code === "pr_merged_elsewhere";

/** It is merged, and there is something to say of it: where it went, or what of theirs isn't in it (D1285). */
export const mergedSays = (p: Pick<TaskPR, "merge">): boolean => mergedElsewhere(p) || (p.merge?.state === "stopped" && /^edit_late/.test(p.merge.refusal.code));

/** The branch it was merged into: `base`, unless it went somewhere else. */
export const mergedInto = (p: TaskPR | undefined, base: string): string => (p?.merge?.state === "stopped" && mergedElsewhere(p) ? String(p.merge.refusal.facts?.base ?? base) : base);

/** What a stop's cause looks like in a later look: still so, over, or not said. */
const CAUSE: Record<string, (st: OwnedStanding) => boolean | undefined> = {
  pr_failing: (st) => (st.checks ? st.checks.failed.length > 0 : undefined),
  pr_conflict: (st) => (!st.merge || st.merge === "unknown" ? undefined : st.merge === "dirty"),
  pr_changes: (st) => !!st.changes?.length,
  pr_draft: (st) => !!st.draft,
};

/** D1159: whether why a merge stopped still holds at this look: another commit or base, or its cause over, ends it. */
export function mergeStopStands(stop: { refusal: Refusal; head?: string; base?: string }, was: OwnedStanding | undefined, now: OwnedStanding | undefined): boolean {
  if (!now) return true;
  if ((stop.head && now.head && now.head !== stop.head) || (stop.base && now.base && now.base !== stop.base)) return false;
  const cause = CAUSE[stop.refusal.code];
  if (cause) return cause(now) !== false;
  // No cause a look can see: it goes once the PR stands somewhere else than it did at that commit.
  return !was || was.head !== now.head || JSON.stringify(prSaid({ state: "open", standing: was })) === JSON.stringify(prSaid({ state: "open", standing: now }));
}

/**
 * Where On hand stands a finished task under its PR: ready waits for the person (the merge is
 * theirs); merged and closed are done; every other phase waits on CI, a reviewer or the task's next
 * turn, which Ducter's looks bring (D483).
 */
export function prStands(phase: PrPhase): "needs" | "waiting" | "done" {
  if (phase === "ready") return "needs";
  if (phase === "merged" || phase === "closed" || phase === "duplicate" || phase === "let_go") return "done";
  return "waiting";
}

/** The PR a task speaks of, one rule for its row, its header chip and its head (D679): an open
 *  one it carries that needs the person (ready to merge), else the newest open one it carries, else
 *  an open one it let go (D602), else the newest (the latest merged or closed). */
export function prOf(prs: readonly TaskPR[] | undefined): TaskPR | undefined {
  if (!prs?.length) return undefined;
  const newest = [...prs].sort((a, b) => b.at.localeCompare(a.at));
  const carried = newest.filter((p) => p.state === "open" && !p.letGo);
  return carried.find((p) => prSaid(p).phase === "ready") ?? carried[0] ?? newest.find((p) => p.state === "open") ?? newest[0];
}

/** D602: the open PRs a task still carries (not let go): what ending it lets go. */
export function prsCarried(prs: readonly TaskPR[] | undefined): TaskPR[] {
  return (prs ?? []).filter((p) => p.state === "open" && !p.letGo);
}

/** D508: the PR a finished task's work goes on in, with where it stands, or undefined when none is
 *  open (no PR, or it was merged or closed): then the task is done as it is. */
export function prGoesOn(prs: readonly TaskPR[] | undefined): { pr: TaskPR; said: PrSaid; stands: "needs" | "waiting" } | undefined {
  const pr = prOf(prs);
  if (!pr) return undefined;
  const said = prSaid(pr);
  // D1159: a merge the person asked for waits on its own; one that stopped waiting needs them.
  const at = prStands(said.phase);
  const stands = at === "done" || !pr.merge ? at : pr.merge.state === "stopped" ? "needs" : "waiting";
  return stands === "done" ? undefined : { pr, said, stands };
}

/** A PR's address from its identity ("owner/repo#123"). */
export function prUrl(pr: string): string {
  const [repo, n] = pr.split("#");
  return `https://github.com/${repo}/pull/${n}`;
}
