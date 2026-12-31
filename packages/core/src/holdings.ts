// D633: one settle path for anything Ducter holds about an outside thing. The holders are a
// task, a hand-off, a Keep's held item (a helper's, a loop's, a routine's watch) and a wait; the
// thing is a PR or an issue (a ref the reader below can read the true state of). When it merges,
// closes or is let go, every holder settles from that state: the task is done (its loop ended by
// the condition), the hand-off settles, the item leaves its Keep, the waits stop. Nothing here is
// named after one kind of helper: hel's helper is one holder among others.
//
// The reader is the same read-only `gh api …` the owned look uses: on start, then hourly, grouped by
// repository, plus every fact Ducter already knows (owned_news, a new hand-off). The person hears
// about closures once, as one quiet line in the partner's voice, only when a holder actually changed.
import type { Bodies, CheckSpec, KeepSheet, LogEvent, TaskCard, TruthAttr } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { detect, fill, words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { prsCarried } from "@ducter/protocol/src/pr-state.ts";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { realClock, type Clock } from "./clock.ts";
import type { CoreRegistry } from "./registry.ts";
import type { Handoffs } from "./handoffs.ts";
import type { Waiters } from "./waiters.ts";
import { kindOf, wakesTask } from "./waiters.ts";
import type { Loops } from "./loops.ts";

/** D633: how often outside things are read when no owned look covers them. */
export const HOLDINGS_EVERY_MS = 60 * 60_000;
/** A ref this reader can read: owner/repo#123 (the hand-off item's normalized shape). */
const REF = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)$/;

type Check = (spec: CheckSpec, w: { taskId?: string }) => Promise<CheckResult>;
type Kind = "pr" | "issue";
export type State = "open" | "merged" | "closed";
interface Ref {
  ref: string;
  kind: Kind;
}
interface Holders {
  r: Ref;
  tasks: Set<string>;
  handoffs: Set<string>;
  waits: Set<string>;
}

export interface Holdings {
  /** One read and one settle pass now (start, tests, the hourly timer). */
  sweep(): Promise<void>;
  /** The start's own pass (the repair waits for it). */
  started: Promise<void>;
  /** D628: the line a task hears when it wakes after a hand-off's ref ended. */
  noteFor(taskId: string, lang: LangTag): string | undefined;
  /** The PR's true state from the same read-only reader this pass uses (a review's "fixed" comment). */
  readPr(ref: string): Promise<State | undefined>;
  stop(): void;
}

const NOTE = {
  zh: {
    merged: "「{item}」已经合并了，交给「{helper}」的事也用不着了：用 report_to_main 报 done，不要再等它接手。",
    closed: "「{item}」关掉了，交给「{helper}」的事也用不着了：用 report_to_main 报 done，不要再等它接手。",
  },
  en: {
    merged: "{item} has merged, so there is nothing left for {helper} to take: report done with report_to_main, and never wait for an acknowledgement.",
    closed: "{item} is closed, so there is nothing left for {helper} to take: report done with report_to_main, and never wait for an acknowledgement.",
  },
} as const;

/** The one line a holder records, in the person's language. `merged`/`closed` end the task;
 *  D924: `mergedOnly`/`closedOnly` name only that one thing, while the task's other
 *  work goes on (hel, 2026-12-08: "#12952 已合并，这件结束。" ended a task still holding two PRs). */
const LINE = {
  zh: { merged: "#{n} 已合并，这件结束。", closed: "#{n} 已关闭，这件结束。", mergedOnly: "#{n} 已合并。", closedOnly: "#{n} 已关闭。" },
  en: { merged: "#{n} merged; this is done.", closed: "#{n} closed; this is done.", mergedOnly: "#{n} merged.", closedOnly: "#{n} closed." },
} as const;

/** The line that a merge ended a task, as its last step (D633): next-step.ts says it too (D1286). */
export const mergedEnds = (ref: string, lang: LangTag): Bodies["task_event"]["raw"] & { settled: { ref: string; state: State; text: string; ended: true } } =>
  ({ settled: { ref, state: "merged", text: fill(words(LINE, lang).merged, { n: num(ref) }), ended: true } });

/** D667 (research/247 Brief A): the fact a holder's card carries once its outside thing ends.
 *  It is the artifact, not a summary of one: equal to D665's card line for a merged PR, so a card
 *  that already says the merge adds nothing. */
const INFO = {
  zh: { pr: "PR #{n} 合并了", issue: "#{n} 关闭了" },
  en: { pr: "PR #{n} merged", issue: "#{n} closed" },
} as const;

/** D1171: what a task that stopped on a PR it doesn't hold hears when that PR ends. Whether that was all it waited for is its call. */
const CITED = {
  zh: {
    merged: "你上次汇报卡住时提到的 {ref} 现在已经合并了。等的就是它的话，用 report_to_main 报 done；还有别的要做就接着做；还卡着，就说清现在在等什么。",
    closed: "你上次汇报卡住时提到的 {ref} 现在已经关闭了。等的就是它的话，用 report_to_main 报 done；还有别的要做就接着做；还卡着，就说清现在在等什么。",
  },
  en: {
    merged: "{ref}, which you named when you last reported being blocked, has merged. If that was what you waited for, report done with report_to_main; if there is more to do, go on; if you are still blocked, say what you wait for now.",
    closed: "{ref}, which you named when you last reported being blocked, is closed. If that was what you waited for, report done with report_to_main; if there is more to do, go on; if you are still blocked, say what you wait for now.",
  },
} as const;

/** The PRs a report names in full (a link or owner/repo#n), in its words or its evidence. */
export function prsCited(r: Pick<Bodies["report"], "summary" | "evidence">): string[] {
  const s = [r.summary ?? "", ...(r.evidence ?? []).map((e) => e.ref ?? "")].join("\n");
  const out = new Set<string>();
  for (const m of s.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g)) out.add(`${m[1]}#${m[2]}`.toLowerCase());
  for (const m of s.matchAll(/(?<![\w./-])([\w.-]+\/[\w.-]+)#(\d+)/g)) out.add(`${m[1]}#${m[2]}`.toLowerCase());
  return [...out];
}

const num = (ref: string) => ref.split("#")[1] ?? ref;

/** Every ref a check reads (the structured command, never the words around it). */
export function refsInCheck(check: CheckSpec | undefined): Ref[] {
  if (!check?.argv?.length) return [];
  const s = check.argv.join(" ");
  const out: Ref[] = [];
  const add = (repo: string, n: string, kind: Kind) => out.push({ ref: `${repo}#${n}`.toLowerCase(), kind });
  for (const m of s.matchAll(/repos\/([\w.-]+)\/([\w.-]+)\/(pulls|issues)\/(\d+)/g)) add(`${m[1]}/${m[2]}`, m[4]!, m[3] === "pulls" ? "pr" : "issue");
  for (const m of s.matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)\/(pull|issues)\/(\d+)/g)) add(`${m[1]}/${m[2]}`, m[4]!, m[3] === "pull" ? "pr" : "issue");
  const view = /gh\s+(pr|issue)\s+view\s+(?:https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:pull|issues)\/)?(\d+)(?:.*?(?:--repo|-R)\s+([\w.-]+\/[\w.-]+))?/i.exec(s);
  if (view) {
    const repo = view[5] ?? (view[2] && view[3] ? `${view[2]}/${view[3]}` : "");
    if (repo) add(repo, view[4]!, view[1]!.toLowerCase() === "pr" ? "pr" : "issue");
  }
  const seen = new Set<string>();
  return out.filter((r) => (seen.has(`${r.kind}:${r.ref}`) ? false : (seen.add(`${r.kind}:${r.ref}`), true)));
}

// D934: a report's evidence is what the task cites, never what it holds. hel,
// 2026-12-08: a release task cited the version bump PR it built on (merged hours before) in its
// plan's evidence, and this path ended it while it waited for the approver's 🆗. What a task holds is
// only what it opened (its card's PRs, from Ducter's own look), declared (its checkpoint's `owns`),
// was handed (a hand-off it took) or gave away (its own hand-off), and what its own waits are about.

export function createHoldings(o: {
  log: LogStore;
  tasks: CoreRegistry;
  handoffs: Pick<Handoffs, "all" | "open" | "observeGithub">;
  waiters: Waiters;
  loops?: Loops;
  /** D650: a Keep whose end is this ref ends at once, from the fact Ducter already read. */
  keeps?: () => { endByLook(ref: string, state: "merged" | "closed"): number } | undefined;
  /** One read-only look where a task works (work.look); no task: this home. */
  look: (spec: CheckSpec, taskId: string) => Promise<CheckResult>;
  clock?: Clock;
  /** D1171: words to a resting task, as its next turn (owned.ts's own way in). */
  tell?: (taskId: string, text: string) => Promise<unknown>;
  /** 0 or undefined: no start read and no timer (tests call sweep themselves). */
  everyMs?: number;
  onChange?: () => void;
}): Holdings {
  const clock = o.clock ?? realClock;
  let stopped = false;
  let timer: unknown;
  let running: Promise<void> | undefined;
  const known = new Map<string, State>();
  const summarized = new Set<string>();
  const pending = new Set<string>();
  const busy = new Set<string>();
  let sweeping = false;
  const key = (r: Ref) => `${r.kind}:${r.ref}`;

  // What Ducter already knows from the Log: a PR's state from its own looks, so a restart or a
  // hand-off given after the merge settles without another read.
  // D924: each task's latest checkpoint `owns` (what it says it holds now), and the
  // refs each task was already told ended (the one line is said once per ref).
  const latestOwns = new Map<string, string[]>();
  const told = new Set<string>();
  const noteOwns = (b: Bodies["checkpoint"]) => {
    if (Array.isArray(b?.owns)) latestOwns.set(b.taskId, b.owns.map((r) => prIdentity(r)).filter((x): x is string => !!x));
  };
  /** Whether this task was already told this ref ended: the line that ends it (`end`), or any line. */
  const toldBefore = (taskId: string, ref: string, end: boolean): boolean => {
    const has = () => told.has(`${taskId}|${ref}|end`) || (!end && told.has(`${taskId}|${ref}|only`));
    if (has()) return true;
    for (const e of o.log.read({ stream: `task:${taskId}`, kinds: ["task_event"], has: ["settled"], lines: true, limit: 5000 })) {
      const s = ((e.body as Bodies["task_event"]).raw as { settled?: { ref?: string; ended?: boolean; text?: string } } | undefined)?.settled;
      // A line from before D924 always said the task ended.
      if (s?.ref) told.add(`${taskId}|${s.ref}|${s.ended !== false && (s.ended || /这件结束|this is done/.test(s.text ?? "")) ? "end" : "only"}`);
    }
    return has();
  };
  // D934: what each task holds was first seen as (task|ref). A ref it declared or
  // carries that had already merged or closed when it was first seen never ends anything: the task
  // built on it, it isn't waiting for it.
  const firstSeen = new Set<string>();
  const firstEnded = new Set<string>();
  const firstLook = (taskId: string, ref: string, state: State | undefined) => {
    const k = `${taskId}|${ref}`;
    if (!state || firstSeen.has(k)) return;
    firstSeen.add(k);
    if (state !== "open") firstEnded.add(k);
  };
  const noteDeclared = (b: Bodies["checkpoint"]) => {
    for (const r of Array.isArray(b?.owns) ? b.owns : []) {
      const pr = prIdentity(r);
      if (pr) firstLook(b.taskId, pr, known.get(pr));
    }
  };
  // D1171: the PRs a task's newest blocked report names that were open as it said so. D934 stands: a
  // cited PR never ends a task; its ending is only told to it, once, while it still rests on that report.
  const cited = new Map<string, Set<string>>();
  const noteReport = (b: Bodies["report"]) => {
    cited.delete(b.taskId);
    if (b.state !== "blocked" || b.questions?.length) return;
    const open = prsCited(b).filter((r) => known.get(r) === "open");
    if (open.length) cited.set(b.taskId, new Set(open));
  };
  const tellCited = (ref: string, state: State) => {
    if (stopped || state === "open" || !o.tell) return;
    for (const [taskId, refs] of cited) {
      if (!refs.has(ref)) continue;
      const c = o.tasks.get(taskId);
      if (!c || c.attention !== "blocked" || c.lastReport?.state !== "blocked") continue;
      refs.delete(ref);
      if (o.waiters.views().some((w) => wakesTask(w, taskId) && w.state === "armed")) continue; // its own wait brings it back
      const text = fill(words(CITED, langOf([c.title]))[state === "merged" ? "merged" : "closed"], { ref });
      void o.tell(taskId, text).catch((err) => console.warn(`[holdings] could not tell ${taskId} about ${ref}: ${(err as Error).message}`));
    }
  };
  for (const e of o.log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["owned_news", "checkpoint", "report"] })) {
    if (e.kind === "report") {
      noteReport(e.body as Bodies["report"]);
      continue;
    }
    if (e.kind === "checkpoint") {
      noteOwns(e.body as Bodies["checkpoint"]);
      noteDeclared(e.body as Bodies["checkpoint"]);
      continue;
    }
    const b = e.body as Bodies["owned_news"];
    if (!b?.pr || !b.seen?.state || b.seen.state === "not_ours") continue;
    known.set(b.pr.toLowerCase(), b.seen.state);
    firstLook(b.taskId, b.pr.toLowerCase(), b.seen.state);
    if (b.seen.state !== "open") for (const refs of cited.values()) refs.delete(b.pr.toLowerCase()); // it was told then
  }

  const langOf = (titles: (string | undefined)[]): LangTag => (detect(titles.filter(Boolean).join(" "))?.lang ?? "en") as LangTag;
  /** Every holder of every outside ref, from tasks, hand-offs and armed waits. */
  const collect = (): Map<string, Holders> => {
    const out = new Map<string, Holders>();
    const add = (r: Ref, holder: { task?: string; handoff?: string; wait?: string }) => {
      if (!REF.test(r.ref)) return;
      const k = key(r);
      const w = out.get(k) ?? { r: { ref: r.ref, kind: r.kind }, tasks: new Set<string>(), handoffs: new Set<string>(), waits: new Set<string>() };
      if (holder.task) w.tasks.add(holder.task);
      if (holder.handoff) w.handoffs.add(holder.handoff);
      if (holder.wait) w.waits.add(holder.wait);
      out.set(k, w);
    };
    for (const h of o.handoffs.open()) {
      if (h.item.kind !== "pr" && h.item.kind !== "issue") continue;
      add({ ref: h.item.ref.toLowerCase(), kind: h.item.kind }, { handoff: h.handoffId, ...(h.from.task ? { task: h.from.task } : {}) });
    }
    const waits = o.waiters.views().filter((w) => w.state === "armed");
    for (const w of waits) {
      for (const r of refsInCheck(w.check)) add(r, { ...(w.taskId ? { task: w.taskId } : {}), wait: w.waiterId });
      for (const r of refsInCheck(w.watch as CheckSpec | undefined)) add(r, { ...(w.taskId ? { task: w.taskId } : {}), wait: w.waiterId });
      // A full owner/repo#n in a timer's words is a ref Ducter holds, even with no check to read it.
      const full = /([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)/.exec(String(w.reason ?? ""));
      if (full && ![...out.values()].some((v) => v.r.ref === full[0].toLowerCase())) add({ ref: full[0].toLowerCase(), kind: "pr" }, { ...(w.taskId ? { task: w.taskId } : {}), wait: w.waiterId });
    }
    for (const c of o.tasks.list()) {
      // A finished task holds nothing open; done_claimed still carries its PR until it ends.
      if (["dropped", "superseded", "done", "failed"].includes(c.attention)) continue;
      for (const p of c.prs ?? []) add({ ref: p.pr.toLowerCase(), kind: "pr" }, { task: c.taskId });
      if (c.handoff?.item.kind === "pr" || c.handoff?.item.kind === "issue") add({ ref: c.handoff.item.ref.toLowerCase(), kind: c.handoff.item.kind }, { task: c.taskId });
      // D934: what it declared holds too; what its report cites does not.
      for (const pr of latestOwns.get(c.taskId) ?? []) add({ ref: pr, kind: "pr" }, { task: c.taskId });
    }
    // A wait whose words name a ref already collected (a timer on "#11389"): the ref is the door's,
    // the state still comes from the reader. Only a ref we already hold is matched by its number.
    for (const w of waits) {
      const reason = String(w.reason ?? "");
      if (!reason) continue;
      for (const h of out.values()) {
        const n = num(h.r.ref);
        if (reason.includes(h.r.ref) || new RegExp(`(^|[^0-9])#${n}([^0-9]|$)`).test(reason)) {
          if (w.taskId) h.tasks.add(w.taskId);
          h.waits.add(w.waiterId);
        }
      }
    }
    return out;
  };

  async function read(r: Ref, taskId?: string): Promise<State | undefined> {
    const [repo, n] = r.ref.split("#") as [string, string];
    const argv = r.kind === "pr" ? ["gh", "api", `repos/${repo}/pulls/${n}`, "--jq", "{state: .state, merged: .merged}"] : ["gh", "api", `repos/${repo}/issues/${n}`, "--jq", "{state: .state}"];
    const got = await o.look({ argv, succeedWhen: { exitCode: 0 } }, taskId ?? "").catch(() => undefined);
    if (!got || !got.ok || got.exitCode !== 0) return undefined;
    try {
      const j = JSON.parse(got.output ?? "") as { state?: string; merged?: boolean };
      if (r.kind === "pr") return j.merged ? "merged" : j.state === "closed" ? "closed" : j.state === "open" ? "open" : undefined;
      return j.state === "closed" ? "closed" : j.state === "open" ? "open" : undefined;
    } catch {
      return undefined;
    }
  }


  /**
   * D633: THE settle path. A ref ended: every holder of it is settled from the fact. Returns
   * whether anything changed, so the person hears only real news. Idempotent; re-entrant calls from
   * our own writes are dropped by `busy`.
   */
  /**
   * D1213: this ref's end was on the task's record already, and the person or the partner gave the task work
   * since. That work is what it does now: the old end, read again by every sweep, never ends it (hel,
   * 2026-12-28: a pull request handed on and closed days before ended a task's new work under its timer).
   */
  function goneOnSince(taskId: string, ref: string): boolean {
    let ended = false;
    const all = { stream: `task:${taskId}`, limit: Number.MAX_SAFE_INTEGER };
    const past = [...o.log.read({ ...all, kinds: ["owned_news"] }), ...o.log.read({ ...all, kinds: ["task_event"], lines: true })].sort((a, b) => a.seq - b.seq);
    for (const e of past) {
      const b = e.body as Partial<Bodies["owned_news"]> & Partial<Bodies["task_event"]>;
      const settled = (b.raw as { settled?: { ref?: string } } | undefined)?.settled?.ref;
      if (e.kind === "owned_news" ? b.pr?.toLowerCase() === ref && (b.seen?.state === "merged" || b.seen?.state === "closed") : settled?.toLowerCase() === ref) ended = true;
      else if (ended && e.kind === "task_event" && b.role === "user" && (b.from === "user" || b.from === "partner")) return true;
    }
    return false;
  }

  function settleRef(r: Ref, state: State, holders: Holders): boolean {
    if (stopped || state === "open" || busy.has(key(r))) return false;
    busy.add(key(r));
    let changed = false;
    try {
      // D650: a Keep whose testable end is this ref ends the minute the fact is read.
      if (o.keeps?.()?.endByLook(r.ref, state)) changed = true;
      // The hand-off records: D628's own settle, for every record about this ref.
      for (const h of o.handoffs.open()) {
        // D645 (private research, 2026-11-27 §3.7, B7): one record per repo#n, so the ref alone matches it.
        if (h.item.ref.toLowerCase() !== r.ref) continue;
        o.handoffs.observeGithub(r.ref, state, r.kind);
        changed = true;
      }
      // The tasks, and the Keep items and waits that hang off them.
      for (const taskId of holders.tasks) {
        const c = o.tasks.get(taskId);
        if (!c || c.attention === "dropped" || c.attention === "superseded") continue;
        const armed = o.waiters.views().filter((w) => w.taskId === taskId && w.state === "armed");
        const names = (s: string) => s.includes(r.ref) || new RegExp(`(^|[^0-9])#${num(r.ref)}([^0-9]|$)`).test(s);
        const past = c.attention !== "done" && goneOnSince(taskId, r.ref);
        const about = armed.filter((w) => refsInCheck(w.check).some((x) => x.ref === r.ref) || names(String(w.reason ?? "")));
        // A task that gave this ref away waits for that hand-off: its timers are about it.
        const gave = c.handoff?.item.ref.toLowerCase() === r.ref;
        // D934: what the task holds: a PR on its card (Ducter's own look of one it
        // opened or declared), one in its latest `owns`, or a hand-off it took about it. A ref it only
        // cites is context: nothing here touches the task, says a line or writes to its card.
        const took = o.handoffs.all().filter((h) => h.taskId === taskId);
        const taken = took.some((h) => h.item.ref.toLowerCase() === r.ref);
        const holds = (c.prs ?? []).some((p) => p.pr === r.ref) || (latestOwns.get(taskId) ?? []).includes(r.ref) || taken;
        if (!holds && !gave && !about.length) continue;
        if (past && !about.length) continue;
        // Already merged or closed when the task was first seen holding it: built on, never waited for.
        if (holds && !taken && !gave && !about.length && firstEnded.has(`${taskId}|${r.ref}`)) continue;
        if (r.kind === "pr" && holds) {
          const was = c.prs?.find((p) => p.pr === r.ref);
          if (was?.state !== state && !was?.letGo) {
            o.log.append({ persona: c.persona, stream: `task:${taskId}`, origin: "system", kind: "owned_news", body: { taskId, pr: r.ref, news: [], seen: { since: new Date(clock.now()).toISOString(), state } } });
            changed = true;
          }
        }
        const real = armed.filter((w) => !about.includes(w) && (kindOf(w) !== "timer" || !gave));
        const itsWork = holds || gave || about.length > 0;
        // An inbox Auto's item (a task that took a hand-off) ends only when the item ends: its own
        // report, or the person. A merged PR ends it only when that PR is what it was handed.
        const mayEnd = past ? false : took.length ? taken : !firstEnded.has(`${taskId}|${r.ref}`) || gave || about.length > 0;
        // D924: one ref ending settles only that ref. The task's work is over only
        // when nothing else is open: no other PR it carries, none in its latest `owns` that is not
        // known merged or closed, no hand-off it took about something else, no rounds loop or
        // timer about anything else, and no real wait that is not this ref. A task in a turn is
        // never set done from outside; it reports itself.
        const ended = (pr: string) => {
          const k = known.get(pr);
          const p = c.prs?.find((x) => x.pr === pr);
          return k === "merged" || k === "closed" || (!!p && (p.state !== "open" || !!p.letGo));
        };
        const otherOpen = [
          ...prsCarried(c.prs).map((p) => p.pr),
          ...(latestOwns.get(taskId) ?? []).filter((pr) => !ended(pr)),
          ...o.handoffs.open().filter((h) => h.taskId === taskId && (h.item.kind === "pr" || h.item.kind === "issue") && !ended(h.item.ref.toLowerCase())).map((h) => h.item.ref.toLowerCase()),
        ].filter((pr) => pr !== r.ref);
        const loop = o.loops?.get(taskId);
        const loopOn = !!loop && loop.state === "on" && !names(String(loop.reason ?? "")) && !gave;
        const inTurn = c.attention === "working" || c.attention === "queued";
        const lang = langOf([c.title]);
        if (!itsWork || !mayEnd || otherOpen.length || real.length || loopOn || inTurn) {
          for (const w of about) {
            o.waiters.cancel(w.waiterId, { by: "system" });
            changed = true;
          }
          // The one line names only this ref, once, and never says the task ended.
          if (itsWork && !toldBefore(taskId, r.ref, false)) {
            const text = fill(words(LINE, lang)[state === "merged" ? "mergedOnly" : "closedOnly"], { n: num(r.ref) });
            told.add(`${taskId}|${r.ref}|only`);
            o.log.append({ stream: `task:${taskId}`, origin: "system", kind: "subject_info", body: { taskId, text: fill(words(INFO, lang)[r.kind], { n: num(r.ref) }) } });
            o.log.append({ persona: c.persona, stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", text, raw: { settled: { ref: r.ref, state, text } } } });
            changed = true;
          }
          continue;
        }
        for (const w of armed) {
          o.waiters.cancel(w.waiterId, { by: "system" });
          changed = true;
        }
        if (loop && loop.state === "on") {
          o.loops!.end(taskId, "condition");
          changed = true;
        }
        let taskChanged: boolean = changed;
        if (c.attention !== "done") {
          o.tasks.setState(taskId, "done", c.residency);
          changed = taskChanged = true;
        }
        // D667 (research/247 Brief A): the fact rides the holder's own card, never a new
        // message. A card that already says the merge (D665's artifact line) adds nothing.
        o.log.append({ stream: `task:${taskId}`, origin: "system", kind: "subject_info", body: { taskId, text: fill(words(INFO, lang)[r.kind], { n: num(r.ref) }) } });
        if (taskChanged && !toldBefore(taskId, r.ref, true)) {
          const text = fill(words(LINE, lang)[state === "merged" ? "merged" : "closed"], { n: num(r.ref) });
          told.add(`${taskId}|${r.ref}|end`);
          o.log.append({ persona: c.persona, stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", text, raw: { settled: { ref: r.ref, state, text, ended: true } } } });
        }
      }
      // A wait with no task (the partner's own): it stops too.
      for (const waiterId of holders.waits) {
        const w = o.waiters.views().find((v) => v.waiterId === waiterId);
        if (!w || w.state !== "armed" || w.taskId) continue;
        o.waiters.cancel(waiterId, { by: "system" });
        changed = true;
      }
      if (changed) o.onChange?.();
    } finally {
      busy.delete(key(r));
    }
    return changed;
  }

  /**
   * D667 (research/247 Brief A): the closed refs are already on their holders' cards
   * (`subject_info`, above). Nothing is said as a message of its own any more; this only marks
   * them summarized so a later sweep never repeats the work.
   */
  function flushSummary() {
    if (stopped || sweeping || !pending.size) return;
    for (const k of pending) summarized.add(k);
    pending.clear();
  }

  async function sweepOnce() {
    sweeping = true;
    try {
      await sweepRefs();
    } finally {
      sweeping = false;
      flushSummary();
    }
  }

  async function sweepRefs() {
    const all = collect();
    // D633: read only what is not already known ended (a merged PR stays merged).
    for (const [k, h] of all) {
      if (stopped) return;
      const knownState = known.get(h.r.ref);
      let state: State | undefined = knownState;
      if (state === undefined || state === "open") {
        const task = [...h.tasks][0];
        state = await read(h.r, task);
        if (state) known.set(h.r.ref, state);
      }
      // What a task holds that no look of its own saw yet: this read is its first sight.
      for (const t of h.tasks) {
        const c = o.tasks.get(t);
        if (c && ((c.prs ?? []).some((p) => p.pr === h.r.ref) || (latestOwns.get(t) ?? []).includes(h.r.ref))) firstLook(t, h.r.ref, state);
      }
      if (!state || state === "open" || stopped) continue;
      const changed = settleRef(h.r, state, h);
      if (changed && !summarized.has(k)) {
        pending.add(k);
      }
    }
  }

  function sweep(): Promise<void> {
    if (running) return running.then(() => (stopped ? undefined : sweep()));
    running = sweepOnce().finally(() => (running = undefined));
    return running;
  }

  // D628's immediate path: a fact Ducter already knows (its own owned look, a new hand-off) settles
  // without waiting for the hourly read. The summary is batched to the next microtask.
  const onEvent = (e: LogEvent) => {
    if (stopped) return;
    if (e.kind === "checkpoint") {
      noteOwns(e.body as Bodies["checkpoint"]);
      noteDeclared(e.body as Bodies["checkpoint"]);
      return;
    }
    if (e.kind === "report") {
      noteReport(e.body as Bodies["report"]);
      return;
    }
    if (e.kind === "owned_news") {
      const b = e.body as Bodies["owned_news"];
      if (!b?.pr || !b.seen?.state || b.seen.state === "not_ours") return;
      known.set(b.pr.toLowerCase(), b.seen.state);
      firstLook(b.taskId, b.pr.toLowerCase(), b.seen.state);
      if (b.seen.state === "open") return;
      // After the holders: one that also holds it is settled by then, and hears nothing twice.
      queueMicrotask(() => tellCited(b.pr.toLowerCase(), b.seen.state as State));
      const h = collect().get(`pr:${b.pr.toLowerCase()}`);
      if (h && settleRef(h.r, b.seen.state, h)) {
        const k = `pr:${b.pr.toLowerCase()}`;
        pending.add(k);
      }
      queueMicrotask(flushSummary);
      return;
    }
    if (e.kind !== "handoff") return;
    const b = e.body as import("@ducter/protocol/src/handoff.ts").HandoffBody;
    if (!b?.item || (b.item.kind !== "pr" && b.item.kind !== "issue")) return;
    const state = known.get(b.item.ref.toLowerCase());
    if (state !== "closed" && state !== "merged") return;
    const h = collect().get(`${b.item.kind}:${b.item.ref.toLowerCase()}`);
    if (h && settleRef(h.r, state, h)) {
      const k = `${b.item.kind}:${b.item.ref.toLowerCase()}`;
      pending.add(k);
    }
    queueMicrotask(flushSummary);
  };
  const unsubscribe = o.log.subscribe(onEvent);

  const every = o.everyMs ?? 0;
  const started = every > 0 ? sweep().catch((err) => console.warn(`[holdings] the start read failed: ${(err as Error).message}`)) : Promise.resolve();
  if (every > 0) {
    const tick = () => {
      if (stopped) return;
      void sweep()
        .catch((err) => console.warn(`[holdings] the read failed: ${(err as Error).message}`))
        .finally(() => {
          if (!stopped) timer = clock.setTimeout(tick, every);
        });
    };
    timer = clock.setTimeout(tick, every);
  }

  return {
    sweep,
    started,
    noteFor(taskId, lang) {
      const h = [...o.handoffs.all()].reverse().find((x) => x.from.task === taskId && x.state === "settled" && x.settledBy && x.settledBy !== "covered");
      if (!h) return undefined;
      const w = words(NOTE, lang);
      return (h.settledBy === "merged" ? w.merged : w.closed).replaceAll("{item}", h.item.title?.trim() || h.item.ref).replaceAll("{helper}", h.to.name);
    },
    readPr(ref) {
      const m = REF.exec(ref.trim().toLowerCase());
      return m ? read({ ref: m[0], kind: "pr" }) : Promise.resolve(undefined);
    },
    stop() {
      stopped = true;
      unsubscribe();
      if (timer !== undefined) clock.clearTimeout(timer);
    },
  };
}

/** One PR's one row (D661, private research, 2026-11-27 §3.3 rule 5). */
export interface HolderEntry {
  ref: string;
  /** The task whose row shows it. */
  taskId: string;
  /** The other holders, each an attribute on that row (作者… / 复审… / 交给…). */
  attrs: TruthAttr[];
}

export interface HolderIndex {
  /** Every holder task, by task id: the holder row, or a row held under it. */
  byTask: Map<string, { ref: string; taskId: string; holder: boolean; attrs: TruthAttr[] }>;
  /** Every ref's one row. */
  byRef: Map<string, HolderEntry>;
}

interface Held {
  taskId: string;
  keep?: string;
  handoffTo?: string;
  harness?: string;
  device?: string;
  openedAt: string;
}

const deviceOf = (c: TaskCard): string | undefined => (c.place.kind === "none" ? c.place.device : c.place.device);

/**
 * D661 (private research, 2026-11-27 §3.3 rule 5): one holder per outside thing, keyed by `repo#n`. A PR appears
 * once: under the Keep item that holds it, else the task that opened it (the earliest), else the
 * hand-off. The others are attributes on that row, never rows of their own.
 */
export function holderIndexOf(tasks: TaskCard[], keeps: KeepSheet[] = []): HolderIndex {
  const refs = new Map<string, Held[]>();
  const add = (ref: string, h: Held) => {
    const k = ref.toLowerCase();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+$/.test(k)) return;
    const list = refs.get(k) ?? [];
    if (!list.some((x) => x.taskId === h.taskId && x.keep === h.keep && x.handoffTo === h.handoffTo)) list.push(h);
    refs.set(k, list);
  };
  for (const c of tasks) {
    for (const p of c.prs ?? []) add(p.pr, { taskId: c.taskId, harness: c.harness, ...(deviceOf(c) ? { device: deviceOf(c)! } : {}), openedAt: c.openedAt });
    const h = c.handoff;
    if (h && (h.item.kind === "pr" || h.item.kind === "issue")) add(h.item.ref, { taskId: c.taskId, handoffTo: h.to, openedAt: h.givenAt || c.openedAt });
  }
  for (const k of keeps) {
    for (const it of k.items ?? []) {
      if (!it.pr) continue;
      add(it.pr, { taskId: it.taskId, keep: k.title, openedAt: k.since });
    }
  }
  const byRef = new Map<string, HolderEntry>();
  const byTask = new Map<string, { ref: string; taskId: string; holder: boolean; attrs: TruthAttr[] }>();
  for (const [ref, list] of refs) {
    const keeper = list.find((x) => x.keep);
    const opener = [...list].filter((x) => !x.keep).sort((a, b) => a.openedAt.localeCompare(b.openedAt))[0];
    const holder = keeper ?? opener ?? list[0]!;
    const attrs: TruthAttr[] = [];
    const seen = new Set<string>();
    for (const x of list) {
      // The holder's own PR entry is itself, never an attribute; a Keep or a hand-off on the same
      // task is a real second fact (its review, who it was handed to).
      // The holder's own PR/Keep entries are itself; only a hand-off on the same task is a
      // real second fact (who it was handed to).
      if (x.taskId === holder.taskId && !x.handoffTo) continue;
      const role: TruthAttr["role"] = x.keep ? "review" : x.handoffTo ? "handoff" : "author";
      const key = `${role}:${x.taskId}:${x.keep ?? ""}:${x.handoffTo ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      attrs.push({ role, taskId: x.taskId, ...(x.keep ? { keep: x.keep } : {}), ...(x.handoffTo ? { to: x.handoffTo } : {}), ...(x.harness ? { harness: x.harness } : {}), ...(x.device ? { device: x.device } : {}) });
    }
    byRef.set(ref, { ref, taskId: holder.taskId, attrs });
    for (const x of list) {
      if (byTask.has(x.taskId)) continue;
      byTask.set(x.taskId, { ref, taskId: holder.taskId, holder: x.taskId === holder.taskId, attrs: x.taskId === holder.taskId ? attrs : [] });
    }
  }
  return { byTask, byRef };
}

/**
 * D1137: which tasks fold under another row (D661's "a PR appears once"). Only one at rest, whose
 * every PR and issue another row holds: finished, or waiting while its holder is on the board
 * itself. A task at work, one that needs the person or failed, one the person is still in (D1099)
 * and one they pinned always stand on their own: a reviewer's row once hid the task the person was
 * talking to, and the board said nothing was at work.
 */
export function foldedUnder(tasks: TaskCard[], idx: HolderIndex, mine: (taskId: string) => boolean): Map<string, { ref: string; taskId: string }> {
  const out = new Map<string, { ref: string; taskId: string }>();
  const byId = new Map(tasks.map((c) => [c.taskId, c]));
  const holds = new Set([...idx.byRef.values()].map((r) => r.taskId));
  const finished = (c: TaskCard) => c.attention === "done" || c.attention === "done_claimed";
  for (const c of tasks) {
    const h = idx.byTask.get(c.taskId);
    if (!h || h.holder || holds.has(c.taskId) || c.going || mine(c.taskId)) continue;
    const holder = byId.get(h.taskId);
    const stands = !!holder && !finished(holder) && holder.attention !== "dropped" && holder.attention !== "superseded";
    if (finished(c) || (c.attention === "blocked" && stands)) out.set(c.taskId, { ref: h.ref, taskId: h.taskId });
  }
  return out;
}
