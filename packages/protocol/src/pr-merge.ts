// D1159: merging a pull request on the person's own tap, from the state it is in. One module for
// the home and a worker (runner/src/worker-host.ts): it reads the PR as GitHub has it now, decides
// the one next step from GitHub's own facts (never from Ducter's last look), and takes it.
//
// What it never does: bypass a review, a check or a rule (`--admin`), force anything, turn on GitHub's
// auto-merge, or merge what the person's tap didn't cover: the tap names the commit and the base they
// saw, and anything else there now is refused (`pr_moved`). Ducter does the waiting itself
// (core/src/pr-merges.ts); a merge queue is asked once, when everything is ready, at that commit.
import { ghRunEnv, loginWhy, realGhRun, type GhRun } from "./git-login.ts";
import { isHold } from "./pr-finish.ts";
import { MERGE_HOWS, refuse, type Refusal, type RefusalWay } from "./refusals.ts";

export type MergeHow = (typeof MERGE_HOWS)[number];

/** A PR as GitHub has it now, as far as a merge needs. */
export interface PrFacts {
  pr: string;
  id: string;
  url: string;
  state: "OPEN" | "MERGED" | "CLOSED";
  draft: boolean;
  head: string;
  base: string;
  mergeable: string;
  /** GitHub's mergeStateStatus: CLEAN, HAS_HOOKS, UNSTABLE, BEHIND, BLOCKED, DIRTY, DRAFT, UNKNOWN. */
  status: string;
  review?: string;
  canUpdate: boolean;
  /** The base takes merges through a queue only. */
  queue: boolean;
  /** It is in that queue now. */
  queued: boolean;
  /** Reviews asked for and not given yet: people and teams. */
  awaiting: string[];
  /** The merge commit, once merged. */
  commit?: string;
  permission?: string;
  labels: string[];
  method: "merge" | "squash" | "rebase";
  checks: { total: number; done: number; failed: string[]; pending: boolean };
}

export interface PrMerged {
  ok: boolean;
  message: string;
  /** The merge commit GitHub has. */
  ref?: string;
  refusal?: Refusal;
  /** Merged already, and not by this tap: somebody else's merge, or another commit's. */
  elsewhere?: true;
  /** Not merged yet: the commit and base the tap covers, and how far it got. */
  waiting?: { head: string; base: string } & MergeOn;
  /** Stop waiting came first: nothing was asked of GitHub. */
  stopped?: true;
}

/** How far a waiting merge got on GitHub. */
export interface MergeOn {
  /** It is in GitHub's merge queue. */
  queued?: true;
  /** Ducter put it there, so Stop waiting takes it out. */
  ours?: true;
  /** Ducter asked for the base to be merged into `head`; the commit that makes is covered too. */
  updating?: true;
}

/** One try at a merge. head, base: what the person saw; queued, ours, updating: how far the wait got before. */
export interface MergeAsk {
  pr: string;
  how?: MergeHow;
  head?: string;
  base?: string;
  queued?: boolean;
  ours?: boolean;
  updating?: boolean;
  /** GitHub took this merge before and it couldn't be read back. */
  asked?: boolean;
  /** This commit or none: never brought up to date with its base, never put in a queue (D1227). */
  exact?: boolean;
}

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed viewerDefaultMergeMethod viewerPermission pullRequest(number:$n){labels(first:100){nodes{name}} id url state isDraft headRefOid baseRefName mergeable mergeStateStatus reviewDecision viewerCanUpdateBranch isInMergeQueue isMergeQueueEnabled mergeCommit{oid} reviewRequests(first:20){nodes{requestedReviewer{... on User{login} ... on Bot{login} ... on Mannequin{login} ... on Team{slug}}}} commits(last:1){nodes{commit{statusCheckRollup{state contexts(first:100){totalCount nodes{__typename ... on CheckRun{name status conclusion startedAt checkSuite{workflowRun{workflow{name}}}} ... on StatusContext{context state createdAt}}}}}}}}}}`;
const REF = /^([\w.-]+)\/([\w.-]+)#(\d+)$/;
const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"]);
const MAY_MERGE = new Set(["WRITE", "MAINTAIN", "ADMIN"]);

interface Ctx { name?: string; status?: string; conclusion?: string | null; startedAt?: string; checkSuite?: { workflowRun?: { workflow?: { name?: string } } | null } | null; context?: string; state?: string; createdAt?: string }

/** The checks on the head, a check run again counted once, by its latest run. */
function checksOf(rollup: { state?: string; contexts?: { totalCount?: number; nodes?: Ctx[] } } | null | undefined): PrFacts["checks"] {
  const nodes = rollup?.contexts?.nodes ?? [];
  const last = new Map<string, { at: string; name: string; done: boolean; bad: boolean }>();
  for (const c of nodes) {
    const name = c.context ?? c.name ?? "";
    const at = c.startedAt ?? c.createdAt ?? "";
    const k = c.context ? `s:${name}` : `r:${c.checkSuite?.workflowRun?.workflow?.name ?? ""}/${name}`;
    const was = last.get(k);
    if (was && was.at > at) continue;
    last.set(k, c.context ? { at, name, done: c.state !== "PENDING" && c.state !== "EXPECTED", bad: FAILED.has(c.state ?? "") } : { at, name, done: c.status === "COMPLETED", bad: FAILED.has(c.conclusion ?? "") });
  }
  const all = [...last.values()];
  const more = Math.max(0, (rollup?.contexts?.totalCount ?? 0) - nodes.length); // past the first hundred: only the rollup's own word
  const pending = all.some((c) => !c.done) || rollup?.state === "PENDING" || rollup?.state === "EXPECTED";
  const failed = all.filter((c) => c.bad).map((c) => c.name);
  if (!failed.length && more && (rollup?.state === "FAILURE" || rollup?.state === "ERROR")) failed.push("GitHub");
  return { total: all.length + more, done: all.filter((c) => c.done).length + more, failed, pending };
}

export interface GhHere {
  run?: GhRun;
  env?: Record<string, string>;
  /** Between two reads of GitHub (tests: none). */
  sleep?: (ms: number) => Promise<void>;
}

type Out = Awaited<ReturnType<GhRun>>;
const line = (r: Pick<Out, "out" | "err">) => (r.err || r.out).split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 200) ?? "";

/** What gh's own failure means before anything about the PR: no gh, no sign-in, no network. */
function ghRefusal(r: Pick<Out, "code" | "out" | "err" | "missing" | "timedOut">): ReturnType<typeof refuse> | undefined {
  const text = `${r.err}\n${r.out}`;
  if (r.missing) return refuse("gh_missing_here", undefined, [{ do: "sign_in" }]);
  if (/gh auth login|not logged in|authentication required|bad credentials|HTTP 401/i.test(text)) return refuse("gh_signed_out_here", undefined, [{ do: "sign_in" }]);
  if (r.timedOut || loginWhy(text) === "network") return refuse("github_unreachable");
  return undefined;
}

function calls(gh: GhHere) {
  const run = gh.run ?? realGhRun;
  return (args: string[]) => run(args, { env: gh.env ?? ghRunEnv(undefined, true), timeoutMs: 60_000 });
}

export async function readPr(pr: string, gh: GhHere = {}): Promise<{ ok: true; facts: PrFacts } | ReturnType<typeof refuse>> {
  const m = REF.exec(pr);
  if (!m) return refuse("pr_none");
  const again: RefusalWay[] = [{ do: "act", action: "merge_pr" }];
  const r = await calls(gh)(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${m[1]}`, "-f", `name=${m[2]}`, "-F", `n=${m[3]}`]);
  if (r.code !== 0) {
    const no = ghRefusal(r);
    return no ? { ...no, refusal: { ...no.refusal, ways: [...(no.refusal.ways ?? []), ...again] } } : refuse("pr_unread", { pr, said: line(r) }, [...again, { do: "open", url: urlOf(m) }]);
  }
  try {
    const repo = JSON.parse(r.out).data.repository;
    const p = repo.pullRequest;
    const allowed = { merge: repo.mergeCommitAllowed, squash: repo.squashMergeAllowed, rebase: repo.rebaseMergeAllowed } as Record<PrFacts["method"], boolean>;
    const usual = String(repo.viewerDefaultMergeMethod ?? "").toLowerCase() as PrFacts["method"];
    return {
      ok: true,
      facts: {
        pr, id: p.id, url: p.url, state: p.state, draft: p.isDraft === true, head: p.headRefOid, base: p.baseRefName, mergeable: p.mergeable, status: p.mergeStateStatus,
        ...(p.reviewDecision ? { review: p.reviewDecision } : {}),
        canUpdate: p.viewerCanUpdateBranch === true,
        queue: p.isMergeQueueEnabled === true, queued: p.isInMergeQueue === true,
        awaiting: ((p.reviewRequests?.nodes ?? []) as { requestedReviewer?: { login?: string; slug?: string } | null }[]).map((x) => x.requestedReviewer?.login ?? x.requestedReviewer?.slug ?? "?"),
        ...(p.mergeCommit?.oid ? { commit: p.mergeCommit.oid } : {}),
        ...(repo.viewerPermission ? { permission: repo.viewerPermission } : {}),
        labels: ((p.labels?.nodes ?? []) as { name?: string }[]).map((l) => l.name ?? ""),
        method: allowed[usual] ? usual : ((["squash", "merge", "rebase"] as const).find((x) => allowed[x]) ?? "merge"),
        checks: checksOf(p.commits?.nodes?.[0]?.commit?.statusCheckRollup),
      },
    };
  } catch {
    return refuse("pr_unread", { pr, said: "an answer Ducter can't read" }, again);
  }
}

const urlOf = (m: RegExpExecArray) => `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}`;

/** `no`: it can't merge until someone does something; `wait`: it can by itself, later. */
export type MergeStep = { do: "merged" } | { do: "merge" } | { do: "update" } | { do: "look" } | { do: "wait" | "no"; no: ReturnType<typeof refuse> };

/** The one next step for this PR, from GitHub's facts. Pure. `how` when_ready also waits for the reviews asked for. */
export function mergeStep(f: PrFacts, how?: MergeHow): MergeStep {
  const open: RefusalWay = { do: "open", url: f.url };
  // The next tap covers what this look saw.
  const later: RefusalWay = { do: "act", action: "merge_pr", how: "when_ready", head: f.head, base: f.base };
  const repo = f.pr.split("#")[0]!;
  const no = (...a: Parameters<typeof refuse>): MergeStep => ({ do: "no", no: refuse(...a) });
  const wait = (...a: Parameters<typeof refuse>): MergeStep => ({ do: "wait", no: refuse(...a) });
  if (f.state === "MERGED") return { do: "merged" };
  if (f.state === "CLOSED") return no("pr_closed", { pr: f.pr }, [open]);
  if (f.permission && !MAY_MERGE.has(f.permission)) return no("pr_denied", { repo }, [open]);
  if (f.mergeable === "CONFLICTING" || f.status === "DIRTY") return no("pr_conflict", { pr: f.pr, base: f.base }, [{ do: "ask" }, open]);
  if (f.draft) return no("pr_draft", { pr: f.pr }, [{ do: "act", action: "merge_pr", how: "ready", head: f.head, base: f.base }, open]);
  if (f.review === "CHANGES_REQUESTED") return no("pr_changes", { pr: f.pr }, [{ do: "ask" }, open]);
  if (f.checks.failed.length) return no("pr_failing", { pr: f.pr, checks: f.checks.failed }, [{ do: "ask" }, open]);
  // A merge queue brings the branch up to date itself.
  if (f.status === "BEHIND" && !f.queue) return f.canUpdate ? { do: "update" } : no("pr_blocked", { pr: f.pr, repo }, [open]);
  if (f.checks.pending) return wait("pr_checks", { pr: f.pr, done: f.checks.done, total: f.checks.total }, [later, open]);
  if (f.review === "REVIEW_REQUIRED" || (how === "when_ready" && f.awaiting.length)) return wait("pr_review", { pr: f.pr }, [later, open]);
  if (f.queue) return { do: "merge" };
  if (f.status === "BLOCKED") return wait("pr_blocked", { pr: f.pr, repo }, [later, open]);
  if (f.mergeable === "UNKNOWN" || f.status === "UNKNOWN") return { do: "look" };
  return { do: "merge" };
}

/** GitHub works mergeability out after it is asked: a few looks before saying it hasn't. */
const LOOKS = 4;
const LOOK_MS = 1500;

/** What GitHub says when it is only busy: the same merge may go in a moment. */
const PASSES = /base branch was modified|HTTP 50\d|something went wrong|please try again/i;
const busy = (r: Out) => PASSES.test(`${r.err}\n${r.out}`) || ghRefusal(r)?.refusal.code === "github_unreachable";
const HEAD_MOVED = /head branch was modified|head sha|expected head|expectedHeadOid|head ref (?:oid )?(?:does|did) not match/i;

/** `still`: false once the person tapped Stop waiting; asked right before anything changes on GitHub. */
export async function mergePr(a: MergeAsk, gh: GhHere = {}, still: () => boolean = () => true): Promise<PrMerged> {
  const m = REF.exec(a.pr);
  if (!m) return refuse("pr_none");
  const go = calls(gh);
  const sleep = gh.sleep ?? ((ms: number) => Bun.sleep(ms));
  const at = ["-R", `${m[1]}/${m[2]}`];
  const again: RefusalWay = { do: "act", action: "merge_pr" };
  const open: RefusalWay = { do: "open", url: urlOf(m) };
  const failed = (r: Out): PrMerged => ghRefusal(r) ?? refuse("pr_failed", { pr: a.pr, said: line(r) || `gh exited ${r.code}` }, [again, open]);
  const merged = (x: PrFacts, ours: boolean): PrMerged => {
    if (!x.commit) return refuse("pr_unread_after", { pr: a.pr }, [open]);
    // GitHub checks the commit as it merges, never the base: pointed elsewhere in that moment, it went there.
    if (ours && a.base && x.base !== a.base) return { ...refuse("pr_merged_elsewhere", { pr: a.pr, base: x.base, saw: a.base }, [open]), ref: x.commit, elsewhere: true };
    return { ok: true, message: `Merged ${a.pr} into ${x.base}.`, ref: x.commit, ...(ours ? {} : { elsewhere: true as const }) };
  };
  const off: PrMerged = { ok: true, stopped: true, message: `Ducter no longer waits to merge ${a.pr}.` };
  /** Ducter's own doing so far: in the merge queue, and the update of `head` asked for. */
  let ours = !!a.ours;
  let updating = !!a.updating;
  const waits = (x: PrFacts, queued = x.queued): PrMerged => ({ ok: true, message: `${a.pr} merges into ${x.base} when it can.`, waiting: { head: x.head, base: x.base, ...(queued ? { queued: true as const, ...(ours ? { ours: true as const } : {}) } : {}), ...(updating && x.head === head ? { updating: true as const } : {}) } });
  /** The commit and base there now, for a tap that covers them. */
  const other = (code: "pr_moved" | "pr_unseen", x: PrFacts) => refuse(code, { pr: a.pr, head: x.head.slice(0, 7), base: x.base }, [{ do: "act", action: "merge_pr", ...(a.how === "ready" || a.how === "when_ready" ? { how: a.how } : {}), head: x.head, base: x.base }, open]);

  const read = await readPr(a.pr, gh);
  if (!read.ok) return read;
  let f = read.facts;
  /** What the tap covers: what the person saw, or that with its base merged in by the update below. */
  let head = a.head;
  const base = a.base;
  const done = () => f.state === "MERGED";
  const changed = () => f.state === "OPEN" && (f.head !== head || f.base !== base);
  const look = async (): Promise<ReturnType<typeof refuse> | undefined> => {
    const r = await readPr(a.pr, gh);
    if (!r.ok) return r;
    f = r.facts;
    return undefined;
  };

  if (done()) return merged(f, (!!a.queued || !!a.asked) && f.head === head);
  /**
   * The new head is Ducter's own update of `head`: that commit with a commit of the base merged in, and
   * nothing else. Then the tap covers it. Undefined: it is; else what to answer.
   */
  const updated = async (): Promise<PrMerged | undefined> => {
    const was = head!;
    const parents = await go(["api", `repos/${m[1]}/${m[2]}/commits/${f.head}`, "--jq", "[.parents[].sha] | join(\" \")"]);
    const [first, second, third] = parents.out.trim().split(/\s+/);
    const on = parents.code === 0 && first === was && second && !third ? await go(["api", `repos/${m[1]}/${m[2]}/compare/${encodeURIComponent(base!)}...${second}`, "--jq", ".status"]) : undefined;
    // Not read this time: the next look reads it.
    for (const r of [parents, on]) if (r && r.code !== 0 && a.how === "when_ready" && busy(r)) return waits({ ...f, head: was });
    if (f.base !== base || on?.code !== 0 || !/^(identical|behind)$/.test(on.out.trim())) return other("pr_moved", f);
    head = f.head;
    updating = false;
    return undefined;
  };
  if (updating && head && f.state === "OPEN" && f.base === base && f.head !== head) {
    const no = await updated();
    if (no) return no;
    // Only just made: GitHub may not list its checks yet, so the next look decides.
    const s = mergeStep(f, a.how);
    return s.do === "no" ? s.no : waits(f);
  }
  if (head && base && changed()) return other("pr_moved", f);
  if (!head || !base) {
    // Nothing on their screen said which commit: asked, never guessed.
    const s = mergeStep(f, a.how);
    return s.do === "no" && !(a.how === "ready" && s.no.refusal.code === "pr_draft") ? s.no : other("pr_unseen", f);
  }

  if (a.queued) {
    // Out of the queue without merging: over, and never put back in. GitHub may still be writing the merge down.
    for (let i = 1; f.state === "OPEN" && !f.queued && i < LOOKS; i++) {
      await sleep(LOOK_MS);
      const no = await look();
      if (no) return no;
    }
    if (done()) return merged(f, f.head === head);
    if (changed()) return other("pr_moved", f);
    if (f.queued) return waits(f);
    const s = mergeStep(f, a.how);
    return s.do === "no" ? s.no : refuse("pr_unqueued", { pr: a.pr }, [{ ...again, head, base }, open]);
  }

  if (a.how === "ready" && f.state === "OPEN" && f.draft) {
    if (!still()) return off;
    const r = await go(["pr", "ready", m[3]!, ...at]);
    if (r.code !== 0) return failed(r);
    const no = await look();
    if (no) return no;
    if (changed()) return other("pr_moved", f);
  }

  /** GitHub works mergeability out after it is asked. */
  const settle = async (): Promise<MergeStep | ReturnType<typeof refuse>> => {
    let s = mergeStep(f, a.how);
    for (let i = 1; s.do === "look" && i < LOOKS; i++) {
      await sleep(LOOK_MS);
      const no = await look();
      if (no) return no;
      if (changed()) return other("pr_moved", f);
      s = mergeStep(f, a.how);
    }
    return s;
  };
  let step = await settle();

  if (a.exact && (f.queue || ("do" in step && step.do === "update"))) return refuse("pr_blocked", { pr: a.pr, repo: `${m[1]}/${m[2]}` }, [open]);

  if ("do" in step && step.do === "update") {
    // The base merged into the branch by GitHub at the commit the tap covers, never a rebase or a force.
    if (!still()) return off;
    const was = f.head;
    // Asked for from here on, whatever becomes of the answer: the commit it makes may show at a later look.
    updating = true;
    const r = await go(["api", "graphql", "-f", "query=mutation($id:ID!,$head:GitObjectID!){updatePullRequestBranch(input:{pullRequestId:$id,expectedHeadOid:$head,updateMethod:MERGE}){clientMutationId}}", "-f", `id=${f.id}`, "-f", `head=${was}`]);
    if (r.code !== 0) {
      const no = HEAD_MOVED.test(`${r.err}\n${r.out}`) ? await look() : undefined;
      return no ?? (changed() ? other("pr_moved", f) : a.how === "when_ready" && busy(r) ? waits(f) : failed(r));
    }
    let unread: PrMerged | undefined;
    for (let i = 0; i < LOOKS && f.head === was && !done(); i++) {
      if (i) await sleep(LOOK_MS);
      unread = await look();
    }
    if (unread) return a.how === "when_ready" ? waits(f) : unread;
    if (done()) return merged(f, false);
    // GitHub is slow to show it: a wait takes it from there.
    if (f.head === was) return f.base !== base ? other("pr_moved", f) : a.how === "when_ready" ? waits(f) : refuse("pr_unsure", { pr: a.pr }, [again, open]);
    const no = await updated();
    if (no) return no;
    const s = mergeStep(f, a.how);
    if (s.do === "no") return s.no;
    // Its checks start again on the new commit; GitHub may not list them yet, so it is never merged in the same breath.
    return a.how === "when_ready" ? waits(f) : refuse("pr_updated", { pr: a.pr, base: f.base }, [{ do: "act", action: "merge_pr", how: "when_ready", head: f.head, base: f.base }, open]);
  }

  for (let tries = 1; ; tries++) {
    if ("ok" in step) return step;
    if (step.do === "merged") return merged(f, tries > 1 && f.head === head);
    if (step.do === "no") return step.no;
    if (f.queued) return waits(f);
    if (step.do === "wait") return a.how === "when_ready" ? waits(f) : step.no;
    // GitHub hasn't worked it out, or it fell behind again meanwhile: the next look takes it from there.
    if (step.do !== "merge") return a.how === "when_ready" ? waits(f) : refuse("pr_unsure", { pr: a.pr }, [again, open]);
    if (!still() || (a.exact && f.labels.some(isHold))) return off; // a hold put on since it was looked at
    const r = f.queue
      ? await go(["api", "graphql", "-f", "query=mutation($id:ID!,$head:GitObjectID!){enqueuePullRequest(input:{pullRequestId:$id,expectedHeadOid:$head}){clientMutationId}}", "-f", `id=${f.id}`, "-f", `head=${head}`])
      : await go(["pr", "merge", m[3]!, ...at, `--${f.method}`, "--match-head-commit", head]);
    const words = `${r.err}\n${r.out}`;
    // Said yes, or not heard: a queue it is found in is Ducter's doing.
    if (f.queue && (r.code === 0 || busy(r))) ours = true;
    // Merged only when GitHub says so, whatever gh said: an answer lost on the way may be a merge that went.
    let unread: ReturnType<typeof refuse> | undefined;
    for (let i = 0; i < LOOKS; i++) {
      if (i) await sleep(LOOK_MS);
      unread = await look();
      if (unread) continue;
      if (done()) return merged(f, f.head === head);
      if (f.queued) return waits(f);
      if (r.code !== 0) break;
    }
    if (r.code === 0) return f.queue ? waits(f, true) : refuse("pr_unread_after", { pr: a.pr }, [open]);
    if (unread) return ghRefusal(r) ? refuse("pr_unread_after", { pr: a.pr }, [open]) : failed(r);
    if (changed() || HEAD_MOVED.test(words)) return other("pr_moved", f);
    if (f.queue && f.status === "BLOCKED") return a.how === "when_ready" ? waits(f) : refuse("pr_blocked", { pr: a.pr, repo: `${m[1]}/${m[2]}` }, [open]);
    if (!PASSES.test(words) && !ghRefusal(r)) return failed(r);
    if (tries >= 3) return a.how === "when_ready" ? waits(f) : failed(r);
    await sleep(LOOK_MS * tries);
    const no = await look();
    if (no) return no;
    if (changed()) return other("pr_moved", f);
    step = await settle();
    if (a.exact && f.queue) return refuse("pr_blocked", { pr: a.pr, repo: `${m[1]}/${m[2]}` }, [open]);
  }
}

/** Whether it is merged by now, only read: nothing is asked for. */
export async function mergedPr(pr: string, gh: GhHere = {}): Promise<PrMerged | undefined> {
  const r = await readPr(pr, gh);
  if (!r.ok) return r;
  return r.facts.state === "MERGED" && r.facts.commit ? { ok: true, message: `Merged ${pr} into ${r.facts.base}.`, ref: r.facts.commit, elsewhere: true } : undefined;
}

/** Out of GitHub's merge queue, after Stop waiting. Undefined: it isn't in it; else what is left to say. */
export async function dequeuePr(pr: string, gh: GhHere = {}): Promise<PrMerged | undefined> {
  const r = await readPr(pr, gh);
  if (r.ok && r.facts.state === "MERGED" && r.facts.commit) return { ok: true, message: `Merged ${pr} into ${r.facts.base}.`, ref: r.facts.commit };
  if (r.ok && !r.facts.queued) return undefined;
  const off = r.ok ? await calls(gh)(["api", "graphql", "-f", "query=mutation($id:ID!){dequeuePullRequest(input:{id:$id}){clientMutationId}}", "-f", `id=${r.facts.id}`]) : undefined;
  if (off?.code === 0) return undefined;
  return refuse("pr_in_queue", { pr }, [{ do: "open", url: urlOf(REF.exec(pr)!) }]);
}
