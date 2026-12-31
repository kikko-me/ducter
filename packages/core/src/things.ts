// D1259 (design/tasks-page.md §4): which thing the person asked for each task belongs to, by record alone.
//
// Most tasks were opened by Ducter: a review, a test, what an Auto took. Each such opening left a record, and
// only those are links, in this order:
//   what it opens again         task_open's `replaces`: always the same thing
//   the work it checks          task_open's `checks`, as its opener said it
//   who handed it over          the hand-off it was opened for, when a task gave that
//   the Auto                    whose round it is, whose standing task it is, or which took it
// and they are followed to the top. No link: it is a thing of its own.
//
// A thing hidden in another's card is the worst mistake here, a card too many a small one. So it is one of theirs,
// whatever its records link it to, when
//   - it was opened from their own message: the message's lines name it, their words handed it over, or its goal
//     starts there and isn't the goal of the task it came from;
//   - they gave it words of their own (D1028) and it got another title: an Auto's round or a review they turned into
//     something else.
// A join that may hide one all the same stands alone until it was read (thing-ask.ts), and joins only when two answers
// both call it a part: a check with another title, or with words of theirs; what a thing of theirs handed over, unless
// it is that thing's own pull request. And no link either:
//   - what they put on its own (单独放): never joined again;
//   - a role read from the titles (`read`): it takes real works for reviews;
//   - a hand-off that came after the task was opened: the task wasn't opened for it;
//   - hand-offs from different things merged into one task: it is neither's, so the Auto's that took them;
//   - a task that isn't in the Log, or another partner's;
//   - a group, a hand-over's too (D360, D385): each part is something they asked for, and its heading stays;
//   - New task from this (`from`): that is a new ask.
// Age is no matter: a review still open of work finished weeks ago is that work's.
//
// The links are folded as events come; a task's thing is worked out when it is asked for and kept until a
// link changes. Nothing here decides anything but how the page is drawn.
import type { Bodies, HandoffBody, LogEvent, OnHandTruth, TaskCard, ThingAsk, ThingCounts, ThingFailing, Things, ThingState, ThingView, ThingWait } from "@ducter/protocol";
import { checksNext, failedChecks, workerOn } from "@ducter/protocol/src/failing-checks.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { KeepBody } from "@ducter/protocol/src/keeps.ts";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { dutyOf } from "./keeps.ts";
import { doneToday } from "./truth.ts";

const AUTO = "auto:";
export const autoThing = (keepId: string): string => `${AUTO}${keepId}`;
const autoIn = (id: string): string | undefined => (id.startsWith(AUTO) ? id.slice(AUTO.length) : undefined);

export interface ThingLinks {
  /** The thing a task belongs to: a task's id (its own, when nothing links it) or `auto:<keepId>`. */
  of(taskId: string): string;
  /** The joins nobody has read yet, each standing alone until then; `open` says which tasks matter now. */
  doubts(open: Iterable<string>): ThingDoubt[];
  /** The person put it on its own. */
  apart(taskId: string): boolean;
  /** The task that does the thing now: the first one, or what was opened in its place last. */
  mainOf(thing: string): string | undefined;
  openedAt(taskId: string): string | undefined;
  /** An Auto, by its Keep's id. */
  auto(keepId: string): { title: string; persona?: string } | undefined;
  /** The task a Keep follows one thing with (D1153): it is no Auto. */
  followed(keepId: string): string | undefined;
  stop(): void;
}

/** A join that may hide something they asked for: what the reading goes by. */
export interface ThingDoubt {
  taskId: string;
  persona: string;
  /** The task it came from. */
  under: string;
  /** Its titles, the first one first. */
  titles: string[];
  /** The titles of what it came from. */
  of: string[];
  how: "check" | "handed";
}

const KINDS = ["task_open", "handoff", "routine_run", "task_owner", "keep", "asks", "goal", "thing_link", "owned_news", "checkpoint", "bridge_msg"] as const;
/** The partner names a message's lines as it opens their task. */
const OPENED_FOR_MS = 2 * 60_000;

interface Took {
  giver?: string;
  helper: string;
  at: string;
  goal?: string;
  /** The posts it came in on. */
  posts?: string[];
  /** The pull request it was about. */
  pr?: string;
  /** The person's own words gave it (D1252). */
  asked?: true;
}

interface Opened {
  persona: string;
  at: string;
  seq: number;
  titles: string[];
  goal?: string;
  checks?: string;
  replaces?: string;
  forAuto?: string;
}

export function createThingLinks({ log }: { log: Pick<LogStore, "read" | "subscribe"> }): ThingLinks {
  const opened = new Map<string, Opened>();
  /** The hand-offs each task took, as each stood when it did: a record that goes on with another task leaves this one's link. */
  const took = new Map<string, Map<string, Took>>();
  const runOf = new Map<string, string>();
  const owned = new Set<string>();
  /** When a line of a message of theirs first named the task. */
  const asked = new Map<string, number>();
  /** Whose account posted a message where an Auto listens, and the accounts known to be the person's (D946): theirs in every channel. */
  const postedBy = new Map<string, string>();
  const theirs = new Set<string>();
  /** The pull requests each task looked after (D483). */
  const held = new Map<string, Set<string>>();
  const holds = (taskId: string, refs: readonly string[] | undefined) => {
    for (const r of refs ?? []) ((pr) => pr && held.set(taskId, (held.get(taskId) ?? new Set()).add(pr)))(prIdentity(r));
  };
  /** Goals that start at the person's own words. */
  const said = new Set<string>();
  /** What was read of a join, and what the person said of it: the last word stands. */
  const read = new Map<string, { part: boolean; by: "read" | "user" }>();
  /** What was opened in each task's place. */
  const again = new Map<string, string[]>();
  const keeps = new Map<string, KeepBody>();
  /** The Auto each routine, helper and standing task is of; read anew once a Keep changed. */
  let autos: Map<string, string> | undefined;
  const things = new Map<string, string>();

  /** Whether the event changed a link. */
  const fold = (e: LogEvent): boolean => {
    if (e.kind === "task_open") {
      const b = e.body as Bodies["task_open"];
      if (b.imported) return false;
      const was = opened.get(b.taskId);
      // Opened once: a retitle, a switch or a move to another computer logs it again, and changes no link that is known.
      const now: Opened = was ?? { persona: e.persona, at: e.ts, seq: e.seq, titles: [] };
      const before = JSON.stringify([now.checks, now.replaces, now.forAuto, now.titles.length]);
      if (now.titles.at(-1) !== b.title) now.titles.push(b.title);
      if (b.goal) now.goal ??= b.goal;
      if (b.checks && b.checks.task !== b.taskId) now.checks ??= b.checks.task;
      if (b.forAuto) now.forAuto ??= b.forAuto;
      if (b.replaces && b.replaces !== b.taskId && !now.replaces) {
        now.replaces = b.replaces;
        again.set(b.replaces, [...(again.get(b.replaces) ?? []), b.taskId]);
      }
      opened.set(b.taskId, now);
      return !was || before !== JSON.stringify([now.checks, now.replaces, now.forAuto, now.titles.length]);
    }
    if (e.kind === "asks") {
      let news = false;
      // A whole message that went straight to a task (D1194) opened nothing.
      for (const l of (e.body as Bodies["asks"]).lines) if (l.taskId && !l.straight && !asked.has(l.taskId)) asked.set(l.taskId, Date.parse(e.ts)), (news = true);
      return news;
    }
    if (e.kind === "goal") {
      const b = e.body as Bodies["goal"];
      return "said" in b.root || "opened" in b.root ? (said.add(b.goalId), true) : false;
    }
    if (e.kind === "owned_news" || e.kind === "checkpoint") {
      const b = e.body as { taskId: string; pr?: string; owns?: string[] };
      const n = held.get(b.taskId)?.size ?? 0;
      holds(b.taskId, b.pr ? [b.pr] : b.owns);
      return (held.get(b.taskId)?.size ?? 0) !== n;
    }
    if (e.kind === "bridge_msg") {
      const b = e.body as Bodies["bridge_msg"];
      const who = b.direction === "in" && b.binding?.whoId ? `${b.binding.via.kind}:${b.binding.whoId}` : undefined;
      if (!who) return false;
      if (b.messageId) postedBy.set(b.messageId, who);
      return !!b.binding!.owner && !theirs.has(who) && (theirs.add(who), true);
    }
    if (e.kind === "thing_link") {
      const b = e.body as Bodies["thing_link"];
      // Theirs stands over any reading, whichever came last.
      if (b.by === "read" && read.get(b.taskId)?.by === "user") return false;
      read.set(b.taskId, { part: b.part, by: b.by });
      return true;
    }
    if (e.kind === "handoff") {
      const b = e.body as HandoffBody;
      if (!b.taskId || !b.to?.helper) return false;
      const mine = took.get(b.taskId);
      if (b.settledBy === "covered") return !!mine?.delete(b.handoffId); // D1252: the person's own hand-over of it was taken instead
      if (mine?.has(b.handoffId)) return false;
      const one = { ...(b.from?.task ? { giver: b.from.task } : {}), helper: b.to.helper, at: b.givenAt ?? b.at, ...(b.goal ? { goal: b.goal } : {}), ...(b.asked ? { asked: true as const } : {}), ...((xs) => (xs.length ? { posts: xs } : {}))([...(b.messages ?? []), ...(b.from?.messageId ? [b.from.messageId] : [])]), ...((pr) => (pr ? { pr } : {}))(b.item.kind === "pr" ? prIdentity(b.item.ref) : undefined) };
      mine ? mine.set(b.handoffId, one) : took.set(b.taskId, new Map([[b.handoffId, one]]));
      return true;
    }
    if (e.kind === "routine_run") {
      const b = e.body as Bodies["routine_run"];
      if (!b.taskId || runOf.get(b.taskId) === b.routineId) return false;
      runOf.set(b.taskId, b.routineId);
      return true;
    }
    if (e.kind === "keep") {
      const b = e.body as KeepBody;
      if (!b?.keepId || !b.from) return false;
      b.unmade ? keeps.delete(b.keepId) : keeps.set(b.keepId, b); // D970: one unmade never was one
      autos = undefined;
      return true;
    }
    if (e.kind === "task_owner") {
      const id = (e.body as Bodies["task_owner"]).taskId;
      return owned.has(id) ? false : (owned.add(id), true);
    }
    return false;
  };
  for (const e of log.read({ kinds: [...KINDS], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) fold(e);

  const stands = (k: KeepBody) => k.life === "on" || k.life === "paused";
  const follows = (k: KeepBody) => k.from.kind === "loop" && dutyOf(k) === "following";
  const autoOf = (key: string): string | undefined => {
    if (!autos) {
      autos = new Map();
      // One made again after it ended: the live one's.
      for (const k of [...keeps.values()].sort((a, b) => Number(stands(a)) - Number(stands(b)))) {
        const f = k.from;
        if (f.kind === "helper") autos.set(`helper:${f.helperId}`, k.keepId);
        else if (f.kind === "routine") autos.set(`routine:${f.routineId}`, k.keepId);
        // A standing task that was stopped is a task again.
        else if (stands(k) && !follows(k)) autos.set(`task:${f.taskId}`, k.keepId);
        if (k.clock) autos.set(`routine:${k.clock.routineId}`, k.keepId);
      }
    }
    return autos.get(key);
  };

  /** The partner opened it from the person's own message. from: the task it came from, whose goal it may only carry on. */
  const theirAsk = (taskId: string, t: Opened, gave: Took[], from?: string): boolean => {
    // Their own post where an Auto listens is their message too.
    if (gave.some((h) => h.asked || h.posts?.some((m) => theirs.has(postedBy.get(m) ?? "")))) return true;
    const at = asked.get(taskId);
    if (at !== undefined && at - Date.parse(t.at) <= OPENED_FOR_MS) return true;
    return [t.goal, ...gave.map((h) => h.goal)].some((g) => !!g && said.has(g) && opened.get(from ?? "")?.goal !== g);
  };

  /** A task's own next step up by its records: another task, or an Auto (`auto:…`). how: the join has to be read first. */
  const step = (taskId: string): { to: string; how?: ThingDoubt["how"] } | undefined => {
    const t = opened.get(taskId);
    if (!t) return undefined;
    const known = (id: string | undefined): id is string => !!id && id !== taskId && opened.get(id)?.persona === t.persona;
    const itself = autoOf(`task:${taskId}`);
    if (itself) return { to: autoThing(itself) };
    if (known(t.replaces)) return { to: t.replaces };
    const retitled = t.titles.length > 1;
    // The person gave it words of their own and it got another title for them: it is what they made of it. An Auto's round too.
    // (Whichever came first: both are often of one turn.)
    if (retitled && owned.has(taskId)) return undefined;
    if (known(t.checks)) return { to: t.checks, ...(retitled || owned.has(taskId) ? { how: "check" as const } : {}) };
    // Opened for it: given before the task was there.
    const gave = [...(took.get(taskId)?.values() ?? [])].filter((h) => h.at <= t.at);
    const givers = [...new Set(gave.map((h) => h.giver ?? ""))];
    const run = runOf.get(taskId);
    if (!run && givers.length && givers.every(known) && oneThing(taskId, givers)) {
      const to = givers[0]!;
      if (theirAsk(taskId, t, gave, to)) return undefined;
      // Its giver's own pull request, handed on to be followed: the same change.
      const same = gave.every((h) => !!h.pr && !!held.get(h.giver!)?.has(h.pr));
      return { to, ...(!same && !autoIn(from(taskId, to)) ? { how: "handed" as const } : {}) };
    }
    const helper = gave[0]?.helper ?? t.forAuto;
    const round = run && autoOf(`routine:${run}`);
    if (round) return { to: autoThing(round) };
    const keep = helper && autoOf(`helper:${helper}`);
    if (!keep || theirAsk(taskId, t, gave)) return undefined;
    return { to: autoThing(keep) };
  };
  const up = (taskId: string): string | undefined => {
    const was = read.get(taskId);
    if (was?.by === "user" && !was.part) return undefined;
    const s = step(taskId);
    return s && (!s.how || was?.part) ? s.to : undefined;
  };
  /** The top of what a task came from, asked while its own step is being worked out. */
  const from = (taskId: string, to: string): string => {
    const had = comparing.has(taskId);
    comparing.add(taskId);
    const t = top(to);
    if (!had) comparing.delete(taskId);
    return t;
  };
  /** Tasks whose givers are being compared: a way that leads back to one ends there. */
  const comparing = new Set<string>();
  const oneThing = (taskId: string, givers: string[]): boolean => {
    if (givers.length === 1) return true;
    comparing.add(taskId);
    const all = new Set(givers.map(top));
    comparing.delete(taskId);
    return all.size === 1;
  };
  /** Followed to the top. Tasks that lead to each other are one thing, the first opened's. */
  function top(taskId: string): string {
    const path: string[] = [];
    let at = taskId;
    for (;;) {
      if (autoIn(at)) return at;
      const i = path.indexOf(at);
      if (i >= 0) return path.slice(i).reduce((a, b) => ((x, y) => (x < y || (x === y && a < b) ? a : b))(opened.get(a)!.at, opened.get(b)!.at));
      if (comparing.has(at)) return at;
      path.push(at);
      const next = up(at);
      if (!next) return at;
      at = next;
    }
  }

  const of = (taskId: string): string => {
    let t = things.get(taskId);
    if (t === undefined) things.set(taskId, (t = top(taskId)));
    return t;
  };

  const off = log.subscribe((e) => {
    if (fold(e)) things.clear();
  });

  return {
    of,
    doubts(open) {
      const out = new Map<string, ThingDoubt>();
      for (const id of open)
        // A join further up counts too: what stands on it goes where it goes.
        for (let at: string | undefined = id, seen = new Set<string>(); at && !autoIn(at) && !seen.has(at) && !out.has(at); ) {
          seen.add(at);
          const s = step(at);
          if (s?.how && !read.has(at)) {
            out.set(at, { taskId: at, persona: opened.get(at)!.persona, under: s.to, titles: opened.get(at)!.titles, of: opened.get(s.to)!.titles, how: s.how });
          }
          at = s?.to;
        }
      return [...out.values()];
    },
    apart: (id) => ((r) => r?.by === "user" && !r.part)(read.get(id)),
    mainOf(thing) {
      if (autoIn(thing)) return undefined;
      const seen = new Set([thing]);
      let at = thing;
      for (;;) {
        const next = (again.get(at) ?? []).filter((id) => !seen.has(id) && of(id) === thing).at(-1);
        if (!next) return at;
        seen.add((at = next));
      }
    },
    openedAt: (id) => opened.get(id)?.at,
    auto: (id) => ((k) => (k && !follows(k) ? { title: k.title, ...(k.persona ? { persona: k.persona } : {}) } : undefined))(keeps.get(id)),
    followed: (id) => ((k) => (k && follows(k) && k.from.kind === "loop" ? k.from.taskId : undefined))(keeps.get(id)),
    stop: () => void off(),
  };
}

export interface ThingsInput {
  links: Pick<ThingLinks, "of" | "mainOf" | "openedAt" | "auto" | "followed" | "apart">;
  /** The cards as they are sent, each with its truth. */
  tasks: readonly TaskCard[];
  truth: Pick<OnHandTruth, "needsYou" | "working" | "waiting">;
  /** The person's local day, as the truth was read with it. */
  day: string;
  /** What lists call a task that isn't on hand, and whose it is. */
  /** They said to leave what that task waits for from them (next-step.ts). */
  aside?: (taskId: string) => boolean;
  card: (taskId: string) => Pick<TaskCard, "persona" | "title" | "name" | "role" | "attention" | "was"> | undefined;
}

const OPEN: ReadonlySet<string> = new Set(["needs_you", "working", "waiting", "stopped"]);
const isCheck = (c: TaskCard): boolean => (c.role?.as === "review" || c.role?.as === "test") && !c.role.read;
const stateOf = (c: TaskCard) => c.truth?.state ?? "ended";
/** Still to come to something. One the person left stopped is a rest they chose. */
const isOpen = (c: TaskCard): boolean => OPEN.has(stateOf(c)) && !c.truth?.left;

/** Its own name. A task with a role wears its work's name or its Auto's (D1226): as a thing of its own, that is another's. */
const nameOf = (c: Pick<TaskCard, "title" | "name" | "role">): string => (c.role ? c.title : c.name || c.title);

/** What a waiting task waits for: the wait's own words, else what its report says (ThingWait has the order). */
function waitOf(c: TaskCard, aside: boolean): ThingWait {
  const w = c.truth?.wait;
  const what = w?.what ?? (w?.whole ? undefined : c.gist?.waits);
  const later = !!c.pendingDecision?.later;
  return { ...(aside || later ? { aside: true as const } : {}), ...(w?.whole ? { line: `${w.name}${w.fix ? ` ${w.fix}` : ""}` } : {}), ...(what ? { what } : {}), ...(w?.back ? { at: w.back } : {}) };
}
/** Of several waits the one that says most is shown. */
const saysLittle = (w: ThingWait) => (w.aside || w.line || w.what ? 0 : w.at ? 1 : 2);

/** Each thing on hand, from the cards and the one truth. */
export function thingsOf(i: ThingsInput): Things {
  const by = new Map<string, TaskCard[]>();
  for (const c of i.tasks) {
    // Finished long ago and sent for its pin only, or ended: no part of what is on hand.
    if (c.aside || c.imported || stateOf(c) === "ended") continue;
    const id = i.links.of(c.taskId);
    by.get(id)?.push(c) ?? by.set(id, [c]);
  }
  const counts: ThingCounts = { needs_you: 0, working: 0, waiting: 0, failed: 0, done_today: 0 };
  // What asks, works or waits and is no task: an Auto's own is its card's, any other a row of its own.
  const ownAsks = new Map<string, ThingAsk[]>();
  for (const x of i.truth.needsYou) {
    if (x.taskId) continue;
    const follows = x.keepId ? i.links.followed(x.keepId) : undefined;
    const id = x.keepId && i.links.auto(x.keepId) ? autoThing(x.keepId) : follows ? i.links.of(follows) : undefined;
    if (id && (autoIn(id) || by.has(id))) {
      ownAsks.set(id, [...(ownAsks.get(id) ?? []), x.decisionId ? { decisionId: x.decisionId } : {}]);
      if (!by.has(id)) by.set(id, []);
    } else counts.needs_you++;
  }
  counts.working += i.truth.working.filter((x) => !x.taskId).length;
  counts.waiting += i.truth.waiting.filter((x) => !x.taskId).length;

  const list: ThingView[] = [];
  for (const [id, cards] of by) {
    const tasks = [...cards].sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.taskId.localeCompare(b.taskId));
    const keepId = autoIn(id);
    const mainId = i.links.mainOf(id);
    const main = tasks.find((c) => c.taskId === mainId);
    const open = tasks.filter(isOpen);
    const asking = open.filter((c) => stateOf(c) === "needs_you").sort((a, b) => (a.truth?.since ?? "").localeCompare(b.truth?.since ?? ""));
    const asks: ThingAsk[] = [...asking.map((c) => ({ taskId: c.taskId, ...(c.pendingDecisionId ? { decisionId: c.pendingDecisionId } : {}) })), ...(ownAsks.get(id) ?? [])];
    const now = open.filter((c) => stateOf(c) === "working").map((c) => c.taskId);
    // A part that didn't work out counts until another of its kind came after it.
    const kind = (c: TaskCard) => (isCheck(c) ? c.role!.as : "");
    const failed = tasks.some((c, n) => stateOf(c) === "failed" && !tasks.slice(n + 1).some((d) => kind(d) === kind(c)));
    const workFailed = main ? stateOf(main) === "failed" : false;
    const left = !!main?.truth?.left || (!main && tasks.some((c) => c.truth?.left));
    const state: ThingState = asks.length ? "needs_you" : now.length ? "working" : workFailed ? "failed" : open.some((c) => stateOf(c) === "waiting") ? "waiting" : open.length ? "stopped" : failed ? "failed" : left ? "stopped" : "done";
    // An Auto with nothing open is at rest: its rounds that ended are on its own page.
    if (keepId && state === "done") continue;
    const workDone = !keepId && open.length > 0 && !(mainId && open.some((c) => c.taskId === mainId)) && (main ? stateOf(main) === "done" : ["done", "done_claimed"].includes(i.card(mainId ?? "")?.attention ?? ""));
    const failing: ThingFailing[] = [];
    for (const c of tasks)
      for (const p of c.prs ?? []) {
        const names = failedChecks(p);
        if (!names.length || failing.some((x) => x.pr === p.pr)) continue;
        const on = workerOn(p.pr, tasks);
        const next = checksNext(p.pr, tasks);
        failing.push({ pr: p.pr, failed: names, ...(on ? { on } : next === "again" || next === "look" ? { next } : {}) });
      }
    const wait =
      state === "waiting" || state === "stopped"
        ? open
            .filter((c) => stateOf(c) === state)
            .map((c) => ({ own: c === main, w: waitOf(c, !!i.aside?.(c.taskId)) }))
            .sort((a, b) => saysLittle(a.w) - saysLittle(b.w) || Number(b.own) - Number(a.own) || (a.w.at ?? "9").localeCompare(b.w.at ?? "9"))
            // Stopped with nothing known is just stopped.
            .find((x) => state === "waiting" || !saysLittle(x.w))?.w
        : undefined;
    const auto = keepId ? i.links.auto(keepId) : undefined;
    const known = main ?? (mainId ? i.card(mainId) : undefined);
    const first = known ?? tasks[0];
    const today = state === "done" && tasks.some((c) => stateOf(c) === "done" && doneToday(c.updatedAt, i.day));
    list.push({
      id,
      ...(keepId ? { auto: keepId } : {}),
      persona: first?.persona ?? auto?.persona ?? "default",
      ...(mainId ? { main: mainId } : {}),
      name: (keepId ? auto?.title : undefined) ?? (first ? nameOf(first) : ""),
      ...(!keepId && known?.was?.length && !known.role ? { was: known.was } : {}),
      tasks: tasks.map((c) => c.taskId),
      state,
      ...(workDone ? { workDone: true as const, ...(open.some(isCheck) ? { checking: true as const } : {}) } : {}),
      ...(state === "stopped" && !open.length ? { left: true as const } : {}),
      ...(asks.length ? { asks } : {}),
      ...(now.length ? { now } : {}),
      ...(wait ? { wait } : {}),
      ...(i.links.apart(id) ? { apart: true as const } : {}),
      ...(failing.length ? { failing } : {}),
      askedAt: (keepId ? undefined : i.links.openedAt(id)) ?? tasks[0]?.openedAt ?? "",
      ...(today ? { doneToday: true as const } : {}),
    });
    if (state === "needs_you") counts.needs_you++;
    else if (state === "working") counts.working++;
    else if (state === "waiting" || (state === "stopped" && open.length)) counts.waiting++;
    else if (state === "failed") counts.failed++;
    else if (today) counts.done_today++;
  }
  list.sort((a, b) => b.askedAt.localeCompare(a.askedAt) || a.id.localeCompare(b.id));
  return { list, counts };
}
