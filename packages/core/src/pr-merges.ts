// D1159: 合并 / Merge on a task's open pull request, and the merges that wait until they can.
//
// The person's tap is the only thing that starts one, and it covers the commit and base they saw. The
// step itself is protocol/src/pr-merge.ts, run with the home's gh, else with the gh of the computer
// the task works on. Ducter does the waiting itself, looking again every minute while it runs (off, it
// doesn't look; the wait goes on when it is back), and never turns on GitHub's auto-merge. A new
// commit, another base, a failed check, a conflict or a request for changes ends the wait and says so.
// 不等了 / Stop waiting is this home's own word: written down before anything is asked of GitHub, and
// read again right before a merge. A wait lives in the Log (`pr_merge`), so a restart keeps it.
import type { Bodies, LogEvent } from "@ducter/protocol";
import { isOldOp, type LogStore, type WorkerLink } from "@ducter/protocol/src/internal.ts";
import { dequeuePr, mergedPr, mergePr, type GhHere, type MergeAsk, type MergeOn, type PrMerged } from "@ducter/protocol/src/pr-merge.ts";
import { readBack } from "@ducter/protocol/src/read-back.ts";
import { prOf } from "@ducter/protocol/src/pr-state.ts";
import { MERGE_HOWS, refuse, saidThere, type Refusal } from "@ducter/protocol/src/refusals.ts";
import type { Clock } from "./clock.ts";
import { BODY_NOTE_PREFIX } from "./loadout.ts";
import type { CoreRegistry } from "./registry.ts";

export const MERGE_LOOK_MS = 60_000;
/** A wait nobody ended is given up after this long, and says so. */
export const MERGE_WAIT_DAYS = 7;
/** Looks in a row that couldn't read GitHub before the wait says it can't. */
const BLIND_MAX = 30;
/** Nothing about the PR: the next look may be able to. */
const PASSING = new Set(["github_unreachable", "pr_unread", "pr_unsure", "pr_unread_after", "pr_lost", "gh_missing", "gh_missing_here", "gh_signed_out", "gh_signed_out_here", "device_away"]);
/** The merge may have gone through: found merged later, it was this one. */
const MAYBE = new Set(["pr_unread_after", "pr_lost"]);

type Body = Bodies["pr_merge"];
type Refused = ReturnType<typeof refuse>;
interface Wait extends MergeOn { taskId: string; pr: string; since: string; head: string; base: string; blind: number; asked?: boolean }
/** How far a merge got, of whatever holds it. */
const onOf = (x: MergeOn): MergeOn => ({ ...(x.queued ? { queued: true } : {}), ...(x.ours ? { ours: true } : {}), ...(x.updating ? { updating: true } : {}) });

/** A file they edited in a task's copy that isn't in the pull request; unsure: that can't be told; over: the task
 *  changed it since. A path of "": which files it was can't be told either. */
export interface LeftOut { taskId: string; path: string; at: number; unsure?: true; over?: true }

export interface PrMerges {
  /** A merge of its pull request is under way at this moment, whichever task it was asked on. */
  busy(taskId: string): boolean;
  act(taskId: string, a: { pr?: string; how?: string; head?: string; base?: string }): Promise<PrMerged>;
  /** One look at every waiting merge now (tests; the timer otherwise). */
  look(): Promise<void>;
  stop(): void;
}

export function createPrMerges(o: { log: LogStore; tasks: CoreRegistry; clock: Clock; gh?: GhHere; link?: (device: string) => WorkerLink | undefined; onMerged?: () => void; /** D1285: what they edited themselves after `since`, in the copy of any task on this pull request, that isn't in it at `head` (edits.ts). */ leftOut?: (pr: string, taskId: string, head: string | undefined, since: number) => Promise<LeftOut[]>; /** They edited a file in one of those copies, ever. */ touched?: (pr: string, taskId: string) => boolean; /** Every task on it. */ onPr?: (pr: string) => readonly string[] }): PrMerges {
  const { log, tasks, clock } = o;
  const waits = new Map<string, Wait>(); // pr -> its wait
  /** Stopped while in GitHub's merge queue and not known to be out of it: pr -> its last word. */
  const leaving = new Map<string, Body>();
  /** One thing at a time per PR: a tap during a look goes after it. */
  const turns = new Map<string, Promise<unknown>>();
  /** How many times Stop waiting was tapped on a PR: a tap from before it merges nothing. */
  const stops = new Map<string, number>();
  /** The task whose tap is under way on a PR. */
  const trying = new Map<string, string>();
  const iso = () => new Date(clock.now()).toISOString();
  /** What was said to be left out of a PR when they were last asked, what of it they said to go on without, and how the
   *  merge asked about then was to go. An edit made since is asked about anew. */
  const saidOut = new Map<string, LeftOut[]>();
  const without = new Map<string, LeftOut[]>();
  const askedHow = new Map<string, "when_ready" | "ready">();
  const waived = (pr: string, x: LeftOut) => !!without.get(pr)?.some((w) => w.taskId === x.taskId && w.path === x.path && w.at >= x.at);
  const left = async (taskId: string, pr: string, head: string | undefined, since: number) => ((await o.leftOut?.(pr, taskId, head, since)) ?? []).filter((x) => !waived(pr, x));
  /** Theirs is never left behind in silence: an edit of their own that isn't in the PR stops the merge, with both ways on. */
  async function leftOut(taskId: string, pr: string, at: { head?: string; base?: string }, since: number): Promise<Refused | undefined> {
    const all = await left(taskId, pr, at.head, since);
    if (!all.length) return undefined;
    const covers = at.head && at.base ? { head: at.head, base: at.base } : {};
    const anyway = { do: "act" as const, action: "merge_pr" as const, how: "as_is" as const, ...covers };
    // Each thing is asked about under its own words, so that going on covers just what was said.
    const kind = (x: LeftOut) => (x.unsure ? (x.path ? "untold" : "untold_any") : x.over ? "over" : "out"), is = (["out", "over", "untold", "untold_any"] as const).find((k) => all.some((x) => kind(x) === k))!;
    const say = all.filter((x) => kind(x) === is);
    const files = (l: LeftOut[]) => [...new Set(l.map((x) => x.path))];
    // One task's at a time: this one's first.
    const whose = say.some((x) => x.taskId === taskId) ? taskId : say[0]!.taskId;
    const its = say.filter((x) => x.taskId === whose);
    saidOut.set(pr, its);
    const there = whose === taskId ? {} : { task: whose }, ask = { do: "ask" as const, ...there };
    const named: Record<string, string> = whose === taskId ? {} : { task: tasks.get(whose)?.title ?? whose };
    if (is === "out") return refuse(whose === taskId ? "edit_out" : "edit_out_there", { pr, files: files(its), ...named }, [ask, anyway]);
    if (is === "over") return refuse(whose === taskId ? "edit_over" : "edit_over_there", { pr, files: files(its), ...named }, [ask, anyway]);
    if (is === "untold_any") return refuse("edit_untold_any", { pr, task: tasks.get(whose)?.title ?? whose }, [ask, anyway]);
    const link = linkOf(whose)?.link;
    if (link && !link.online()) return refuse("edit_unsure", { pr, device: link.name, files: files(its) }, [{ do: "act", action: "merge_pr" }, anyway]);
    return refuse(whose === taskId ? "edit_untold" : "edit_untold_there", { pr, files: files(its), ...named }, [ask, anyway]);
  }
  let stopped = false;
  let timer: unknown;

  const take = (b: Body) => {
    if (b.state === "waiting" && b.head && b.base) waits.set(b.pr, { taskId: b.taskId, pr: b.pr, since: b.since ?? b.at, head: b.head, base: b.base, ...onOf(b), blind: 0 });
    // A PR another task carries too: its stop, or its last line taken away, isn't the end of this one's wait.
    else if (b.state === "merged" || waits.get(b.pr)?.taskId === b.taskId) waits.delete(b.pr);
    if (b.state === "stopped" && b.queued) leaving.set(b.pr, b);
    else leaving.delete(b.pr);
  };
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["pr_merge"] }) as LogEvent<"pr_merge">[]) take(e.body);

  const note = (b: Omit<Body, "at">) => {
    const body: Body = { ...b, at: iso() };
    log.append({ stream: `task:${b.taskId}`, origin: "user", kind: "pr_merge", body });
    take(body);
    arm();
  };
  /** The partner and every client know what became of the tap, as they do of a local merge. */
  const merged = (taskId: string, pr: string, r: PrMerged, late?: Refusal) => {
    takeOver(pr, taskId);
    const says = r.refusal ?? late;
    note({ taskId, pr, state: "merged", ref: r.ref!, ...(says ? { refusal: says } : {}) });
    // It went into another branch than the one tapped: the partner hears just that (a note no client
    // draws, as loadout.ts's are), never a merge of the person's.
    if (r.refusal) log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `${BODY_NOTE_PREFIX}${taskId}_merged_elsewhere`, taskId, state: "done", text: `the user tapped Merge on this task's PR; ${r.message} (${r.ref!.slice(0, 7)}) The task's page tells them.` } });
    // Merged by somebody else, or at another commit: never told as the person's own merge.
    else if (!r.elsewhere && readBack(r.ref)) log.append({ stream: "channel", origin: "user", kind: "job_status", body: { jobId: `act_${taskId}_merge`, taskId, state: "done", text: `the user merged this task's PR ${pr} on GitHub (${r.ref!.slice(0, 7)})`, act: "merge", ref: r.ref! } });
    o.onMerged?.();
  };
  /** The task's own computer, when it is another one. */
  const linkOf = (taskId: string): { id: string; link?: WorkerLink } | undefined => {
    const id = tasks.get(taskId)?.place.device;
    return id && id !== "local" ? { id, link: o.link?.(id) } : undefined;
  };

  /** The home's gh first; where it has none or no sign-in, the gh of the computer the task works on. */
  async function run(taskId: string, a: MergeAsk, still: () => boolean): Promise<PrMerged> {
    const here = await mergePr(a, o.gh, still);
    const there = linkOf(taskId);
    if (here.ok || !/^gh_(missing|signed_out)_here$/.test(here.refusal?.code ?? "") || !there?.link?.online()) return here;
    const { id, link } = there;
    if (!still()) return { ok: true, stopped: true, message: "" };
    const r = await link.call<PrMerged>("prMerge", a, 5 * 60_000).catch((err: Error & { offline?: boolean; interrupted?: boolean }) => {
      console.warn(`[merge] ${link.name}: ${err.message}`);
      // An older worker did nothing: what the home could say stands. One lost in the middle may have merged it.
      if (isOldOp(err)) return here;
      return err.offline && !err.interrupted ? refuse("device_away", { device: link.name }) : refuse("pr_lost", { pr: a.pr, device: link.name }, [{ do: "open", url: `https://github.com/${a.pr.replace("#", "/pull/")}` }]);
    });
    return r !== here && r.refusal ? { ...r, refusal: saidThere(r.refusal, { id, name: link.name }) } : r;
  }

  /** After a stop: out of GitHub's merge queue too. The stop itself is written down already. */
  async function takeOut(pr: string) {
    const b = leaving.get(pr);
    if (!b) return;
    let r = await dequeuePr(pr, o.gh);
    const link = r?.refusal ? linkOf(b.taskId)?.link : undefined;
    if (link?.online()) r = (await link.call<PrMerged | null>("prMergeStop", { pr, queued: true }, 60_000).catch(() => r)) ?? undefined;
    if (stopped || leaving.get(pr) !== b) return;
    if (r?.ref) return merged(b.taskId, pr, r);
    const { at: _, queued: __, ...was } = b;
    note({ ...was, ...(r?.refusal ? { refusal: r.refusal } : {}) });
  }
  // In the PR's own turn: a tap on Merge again right after comes once it is out.
  const leave = (pr: string) => void alone(pr, () => takeOut(pr)).catch((err) => console.warn(`[merge] ${pr}: ${(err as Error).message}`));

  /** The end of a wait, or of a tap Stop waiting came after: written down first. */
  const end = (w: Pick<Wait, "taskId" | "pr" | "head" | "base"> & MergeOn, refusal?: Refusal) => {
    // Only what Ducter put in the queue is taken out of it; a place somebody else gave it stays.
    const out = !!w.queued && !!w.ours;
    if (w.queued && !out) refusal ??= refuse("pr_others_queue", { pr: w.pr }, [{ do: "open", url: `https://github.com/${w.pr.replace("#", "/pull/")}` }]).refusal;
    // Where it stood when it stopped: the commit its words are about, when they name one.
    const at = refusal?.ways?.find((x) => x.head);
    note({ taskId: w.taskId, pr: w.pr, state: "stopped", head: at?.head ?? w.head, base: at?.base ?? w.base, ...(refusal ? { refusal } : {}), ...(out ? { queued: true as const } : {}) });
    if (out) leave(w.pr);
  };
  /** This task's tap takes the wait over from another that carries the same PR: that one's is over. */
  const takeOver = (pr: string, taskId: string) => {
    const w = waits.get(pr);
    if (w && w.taskId !== taskId) note({ taskId: w.taskId, pr, state: "stopped" });
  };

  /** `fn` alone on this PR, after whatever is under way on it. */
  async function alone<T>(pr: string, fn: () => Promise<T>): Promise<T> {
    const before = turns.get(pr);
    const mine = (async () => {
      await before?.catch(() => {});
      return fn();
    })();
    turns.set(pr, mine);
    try {
      return await mine;
    } finally {
      if (turns.get(pr) === mine) turns.delete(pr);
    }
  }

  function stopWaiting(taskId: string, asked?: string): PrMerged {
    const card = tasks.get(taskId);
    const pr = asked ?? [...waits.values()].find((w) => w.taskId === taskId)?.pr ?? prOf(card?.prs)?.pr;
    const w = pr ? waits.get(pr) : undefined;
    // Two tasks may carry one PR: Stop on either ends the wait, whichever holds it.
    if (!pr || (w?.taskId !== taskId && !card?.prs?.some((p) => p.pr === pr))) return refuse("pr_none");
    stops.set(pr, (stops.get(pr) ?? 0) + 1);
    if (w) end(w);
    // A merge under way on the task's computer looks at its own word before it merges.
    for (const link of new Set([taskId, w?.taskId ?? taskId, trying.get(pr) ?? taskId].map((id) => linkOf(id)?.link)))
      if (link?.online()) void link.call("prMergeStop", { pr }, 60_000).catch(() => {});
    return { ok: true, message: `Ducter no longer waits to merge ${pr}.` };
  }

  async function act(taskId: string, asked: { pr?: string; how?: string; head?: string; base?: string }): Promise<PrMerged> {
    let a = asked;
    let how = MERGE_HOWS.find((h) => h === a.how);
    if (how === "stop") return stopWaiting(taskId, a.pr);
    const theirs = (tasks.get(taskId)?.prs ?? []).filter((p) => p.state === "open" && !p.letGo);
    // Only a PR of this task's own, whatever a client names.
    const pr = (a.pr ? theirs.find((p) => p.pr === a.pr) : prOf(theirs))?.pr;
    if (!pr) return refuse("pr_none");
    const n = stops.get(pr) ?? 0;
    const still = () => !stopped && (stops.get(pr) ?? 0) === n;
    return alone(pr, async () => {
      // Why the last one stopped is over: this tap says its own.
      if (tasks.get(taskId)?.prs?.find((p) => p.pr === pr)?.merge?.state === "stopped") note({ taskId, pr, state: "stopped" });
      if (!still()) return { ok: true, stopped: true, message: `Ducter no longer waits to merge ${pr}.` };
      // Tapped again in the queue: whose doing that was is known from the wait.
      const had = waits.get(pr);
      const began = clock.now();
      if (how === "as_is") {
        without.set(pr, [...(without.get(pr) ?? []), ...(saidOut.get(pr) ?? [])]);
        how = askedHow.get(pr);
      }
      saidOut.delete(pr);
      askedHow.delete(pr);
      trying.set(pr, taskId);
      // An older app names no commit: what they edited is looked for in the one Ducter last read, and only that one is merged.
      if (!a.head && o.touched?.(pr, taskId)) {
        const st = tasks.get(taskId)?.prs?.find((p) => p.pr === pr)?.standing;
        if (st?.head && st.base) a = { ...a, head: st.head, base: st.base };
      }
      const no = await leftOut(taskId, pr, a, 0).catch((err) => (trying.delete(pr), Promise.reject(err)));
      if (no) {
        trying.delete(pr);
        if (how === "when_ready" || how === "ready") askedHow.set(pr, how);
        return no;
      }
      const r = await run(taskId, { pr, ...(how ? { how } : {}), ...(a.head && a.base ? { head: a.head, base: a.base } : {}), ...(had?.ours ? { ours: true } : {}) }, still).finally(() => trying.delete(pr));
      if (r.ref) merged(taskId, pr, r);
      else if (r.ok && r.waiting && still()) {
        takeOver(pr, taskId);
        note({ taskId, pr, state: "waiting", since: new Date(began).toISOString(), ...r.waiting });
      } else if (r.ok && r.waiting) {
        // Stopped while GitHub was putting it in the queue: taken out again.
        if (r.waiting.ours) end({ taskId, pr, ...r.waiting });
        return { ok: true, stopped: true, message: `Ducter no longer waits to merge ${pr}.` };
      }
      return r;
    });
  }

  async function lookAt(w: Wait) {
    const there = () => waits.get(w.pr) === w;
    // Put down, or the PR let go: nobody waits for its merge any more.
    const over = () => {
      const card = tasks.get(w.taskId);
      return !card || card.attention === "dropped" || !!card.prs?.find((p) => p.pr === w.pr)?.letGo;
    };
    if (over()) return end(w);
    if (clock.now() - Date.parse(w.since) > MERGE_WAIT_DAYS * 86_400_000) return end(w, refuse("pr_waited", { pr: w.pr, days: MERGE_WAIT_DAYS }, [{ do: "act", action: "merge_pr", how: "when_ready", head: w.head, base: w.base }]).refusal);
    // Edited since they asked for it: it isn't in what they asked to merge. Where that can't be told, the next look may tell.
    const no = await leftOut(w.taskId, w.pr, w, Date.parse(w.since));
    if (stopped || !there()) return;
    if (no) {
      // GitHub's queue may have merged it first: read, nothing asked for.
      let had = await mergedPr(w.pr, o.gh);
      const link = had?.refusal ? linkOf(w.taskId)?.link : undefined;
      if (link?.online()) had = (await link.call<PrMerged | null>("prMerged", { pr: w.pr }, 60_000).catch(() => undefined)) ?? undefined;
      if (stopped || !there()) return;
      if (had?.ref) {
        const files = no.refusal.facts?.files ?? [String(no.refusal.facts?.task ?? "")];
        return merged(w.taskId, w.pr, w.ours ? { ...had, elsewhere: undefined } : had, refuse(no.refusal.code.startsWith("edit_out") ? "edit_late" : "edit_late_untold", { pr: w.pr, files }, [{ do: "ask", ...(no.refusal.ways?.[0]?.task ? { task: no.refusal.ways[0].task } : {}) }]).refusal);
      }
      return no.refusal.code === "edit_unsure" ? undefined : end(w, no.refusal);
    }
    const r = await run(w.taskId, { pr: w.pr, how: "when_ready", head: w.head, base: w.base, ...onOf(w), ...(w.asked ? { asked: true } : {}) }, () => !stopped && there() && !over());
    if (stopped) return;
    if (r.ref) return merged(w.taskId, w.pr, r);
    if (!there()) {
      // Stopped while GitHub was putting it in the queue: taken out again.
      if (r.waiting?.ours && !waits.has(w.pr) && !w.queued) end({ ...w, queued: true, ours: true });
      return;
    }
    if (r.ok && r.waiting) {
      w.blind = 0;
      w.asked = false;
      if (r.waiting.head !== w.head || JSON.stringify(onOf(r.waiting)) !== JSON.stringify(onOf(w))) note({ taskId: w.taskId, pr: w.pr, state: "waiting", since: w.since, ...r.waiting });
      return;
    }
    if (r.stopped) return end(w);
    if (MAYBE.has(r.refusal?.code ?? "")) w.asked = true;
    if (PASSING.has(r.refusal?.code ?? "") && ++w.blind < BLIND_MAX) return;
    return end(w, r.refusal);
  }

  async function look() {
    for (const w of [...waits.values()]) {
      if (stopped) return;
      if (turns.has(w.pr) || waits.get(w.pr) !== w) continue;
      trying.set(w.pr, w.taskId);
      await alone(w.pr, () => lookAt(w).finally(() => trying.delete(w.pr))).catch((err) => console.warn(`[merge] ${w.pr}: ${(err as Error).message}`));
    }
  }
  function arm() {
    if (stopped || timer !== undefined || !waits.size) return;
    timer = clock.setTimeout(() => {
      void look().finally(() => ((timer = undefined), arm()));
    }, MERGE_LOOK_MS);
  }
  arm();
  // Ducter stopped before GitHub's queue let go of these.
  for (const pr of leaving.keys()) leave(pr);
  return {
    busy: (taskId) => [...trying].some(([pr, id]) => id === taskId || !!o.onPr?.(pr).includes(taskId)),
    act,
    look,
    stop() {
      stopped = true;
      if (timer !== undefined) clock.clearTimeout(timer);
    },
  };
}
