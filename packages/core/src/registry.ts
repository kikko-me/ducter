// TaskRegistry: the TaskCard projection, rebuilt from the Log and kept live by subscription.
import { causeOf, isTurnCause } from "@ducter/protocol/src/turn-door.ts";
import { sameName } from "@ducter/protocol/src/task-name.ts";
import { createStands, readStands } from "@ducter/protocol/src/stands.ts";
import { plainCopy } from "./plain-copy.ts";
import { wakesTask } from "./waiters.ts";
import type { Attention, Bodies, LogEvent, OnHand, PastMark, Place, Residency, TaskCard } from "@ducter/protocol";
import { isDoneToday } from "@ducter/protocol/src/done-today.ts";
import { untrustedJoin, untrustedOf } from "@ducter/protocol/src/untrusted.ts";
import { mergedSays, mergeStopStands, prGoesOn, prUrl, type TaskPR } from "@ducter/protocol/src/pr-state.ts";
import { handoffLine, type HandoffBody, type HandoffLine } from "@ducter/protocol/src/handoff.ts";
import type { LogStore, TaskRegistry } from "@ducter/protocol/src/internal.ts";
import type { CheckKind, TaskChecks } from "@ducter/protocol/src/task-name.ts";
import { realClock, type Clock } from "./clock.ts";
import { source } from "./kept.ts";

/** D1296: words to a task that answer what it asked: an answer brought to it, or the person's own to it. */
const answers = (b: Bodies["task_event"]): boolean => {
  const raw = b.raw as { cause?: unknown; answer?: boolean } | undefined;
  const cause = causeOf({ from: b.from, ...(isTurnCause(raw?.cause) ? { cause: raw.cause } : {}), ...(raw?.answer ? { answer: true } : {}), ...(b.conversation ? { conversation: true } : {}) });
  return cause === "answer" || cause === "person" || !!raw?.answer;
};

/** D120: the partner's call changed before its brief arrived, so this early open was dropped unstarted (runner.ts). */
export const neverStarted = (c: Pick<TaskCard, "attention" | "reason">) => c.attention === "dropped" && c.reason === "not started";

/** D1226: a title no name came of this many times keeps it: never asked about at every start for ever. */
export const NAME_TRIES = 3;

export const PROJECTED_KINDS = ["task_open", "task_named", "pr_merge", "task_state", "body_selected", "report", "task_gist", "decision", "decision_resolved", "decision_later", "decision_back", "decision_seen", "waiter", "waiter_look", "until", "until_try", "routine", "routine_run", "job_status", "task_held", "task_bound", "source_seen", "source_write", "owned_news", "folder_moved", "handoff", "import_run", "import_removed"] as const;

const PROJECTED = new Set<string>(PROJECTED_KINDS);

/** D216: a step or the agent's words, the kind On hand's latest line is made from. */
export const isStepEvent = (b: Bodies["task_event"]) =>
  b.role === "tool" ||
  (b.role === "assistant" && b.from !== "ducter" && (!!b.text?.trim() || !!b.thinking?.length)) ||
  // D633: the line that records an outside thing ending is the task's last word (its row and head say it).
  (b.role === "system" && !!(b.raw as { settled?: { text?: string } } | undefined)?.settled?.text);

const cut = (s: string | undefined, n: number) => (s && s.length > n ? s.slice(0, n) : s);

/** A task_event small enough to ride on every On hand card: long strings cut, media and usage left out. */
export function slimStep(e: LogEvent): LogEvent<"task_event"> {
  const b = e.body as Bodies["task_event"];
  const input = b.tool?.input;
  let slimIn: unknown = input;
  if (typeof input === "string") slimIn = cut(input, 400);
  else if (input && typeof input === "object" && !Array.isArray(input)) {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (typeof v === "string") o[k] = cut(v, 400);
      else if (typeof v === "number" || typeof v === "boolean") o[k] = v;
    }
    slimIn = o;
  }
  const body: Bodies["task_event"] = { taskId: b.taskId, role: b.role };
  if (b.from) body.from = b.from;
  if (b.text) body.text = cut(b.text, 400);
  if (b.thinking?.length) body.thinking = b.thinking.slice(-2);
  if (b.tool) body.tool = { name: b.tool.name, ...(slimIn !== undefined ? { input: slimIn } : {}), ...(b.tool.output ? { output: cut(b.tool.output, 300) } : {}), ...(b.tool.ok !== undefined ? { ok: b.tool.ok } : {}) };
  const settled = (b.raw as { settled?: { ref?: string; state?: string; text?: string } } | undefined)?.settled;
  if (settled?.text) body.raw = { settled: { ...settled, text: cut(settled.text, 400) } };
  return { seq: e.seq, ts: e.ts, persona: e.persona, stream: e.stream, origin: e.origin, kind: "task_event", body };
}

const ACTIVE: Attention[] = ["queued", "working", "needs_you", "blocked", "done_claimed"];
const ORDER: Attention[] = ["needs_you", "blocked", "working", "queued", "done_claimed", "done", "failed", "dropped", "superseded"];
const DAY_MS = 24 * 3600 * 1000;

export const taskStream = (taskId: string) => `task:${taskId}`;
export const isActive = (a: Attention) => ACTIVE.includes(a);

export interface CoreRegistry extends TaskRegistry {
  /** The tasks that have this pull request ("owner/name#12"), ended ones too, without copying a card. */
  onPr(pr: string): string[];
  /** Every repository a task works in or has a pull request in ("owner/name", small letters), without copying a card. */
  repos(): ReadonlySet<string>;
  /** D1229: where in the Log they last stopped or ended it, and have not gone on since; 0: nowhere. */
  stoppedAt(taskId: string): number;
  /** Where in the Log a Stop of theirs last ended; 0: never. */
  wentOnAt(taskId: string): number;
  /** Hears each task whose Stop began, ended, or holds something more. */
  onStop(fn: (taskId: string) => void): () => void;
  /** Unresolved decisions per task, oldest first. */
  pendingDecisions(taskId: string): string[];
  /** D1117: the words of the task's questions still open. */
  openQuestions(taskId: string): string[];
  /** D1119: it has open questions, and it asked every one of them as not blocking the rest. */
  asideOnly(taskId: string): boolean;
  /** Armed waiters, oldest first. */
  waiters(): Bodies["waiter"][];
  /** Adds what only live parts of core know (waiter looks, routine views) to On hand. */
  setDecorator(fn: (o: OnHand) => OnHand): void;
  /** D285: the person's marks per task (their name for it becomes its title everywhere). */
  setMarks(fn: (persona: string, taskId: string) => PastMark | undefined): void;
  /** D1099: which tasks the person is still in (going.ts). */
  setGoing(fn: (taskId: string) => boolean): void;
  /** D1161: which tasks the person has in their own terminal (in-terminal.ts). */
  setTerminal(fn: (taskId: string) => TaskCard["terminal"]): void;
  /** D1099: a pinned task (or one in a pinned group) is always told to the clients: its row and its
   *  desk need its name and state however long ago it finished. */
  setPinned(fn: (taskId: string) => boolean): void;
  /** D1226: the tasks under way or pinned that nobody has named, and the work a review among them stands on. */
  toName(): { taskId: string; title: string; persona: string; /** answers no name came of, on this title */ tries: number; /** it has one: only whether it is a check is not known */ name?: string }[];
  /** D1226: every task of a partner's under way, as its lists have it now (`as`: a check of other work). */
  nameRows(persona: string): { taskId: string; title: string; name?: string; as?: string }[];
  titleOf(taskId: string): string | undefined;
  /** D1259: its name is no word of the person's, and it was never replaced before. */
  mayRename(taskId: string): boolean;
  /** D1259: the name it was given then, if none came after it. */
  givenName(taskId: string): string | undefined;
  /** D1259: the sentences of its last report's long questions that are the question itself. */
  asksOf(taskId: string): string[][] | undefined;
  /** D1226: what lists call the tasks under way now, each once; `not`: leave that task's out. */
  namesNow(persona: string, not?: string): string[];
  /** Work with a list and things left on it (piece-check.ts): nothing but the person, or the list's own end, ends it. */
  setUnfinished(fn: (taskId: string) => boolean): void;
}

/** `zone` is the person's time zone for what "today" means (D310); the core's own when none. */
export function createRegistry(log: LogStore, clock: Clock = realClock, zone: () => string | undefined = () => undefined): CoreRegistry {
  const cards = new Map<string, TaskCard>();
  // D661: the report a card's gist belongs to (a later report's gist replaces it).
  const reportSeqOf = new Map<string, number>();
  // D655 (private research, 2026-11-28): a removed source's tasks stay in the Log but leave every list that
  // reads this registry (Past tasks, its search, the partner's task_find) until it is brought in
  // again. `hidden` is by task id; `removedAt` is each app's latest removal, so a later run unhides.
  const hidden = new Set<string>();
  const removedAt = new Map<string, string>();
  // D609: the latest hand-off each task gave, for its one line under the last report.
  const handoffOf = new Map<string, HandoffLine>();
  const pending = new Map<string, string[]>(); // taskId -> unresolved decisionIds
  const decisionTask = new Map<string, string>(); // decisionId -> taskId
  /** D1119: per task, the questions it asked as not blocking (their words, as reported). */
  const asideAsked = new Map<string, Set<string>>();
  const decisionBody = new Map<string, NonNullable<TaskCard["pendingDecision"]>>();
  const waiters = new Map<string, Bodies["waiter"] & { persona?: string }>(); // armed only
  const routineNames = new Map<string, string>();
  const onceRoutines = new Set<string>(); // D1226: opened once at its time: a task like any other, never a round
  const routineReports = new Map<string, "every" | "on_change" | "needs_you">(); // D584: how its runs report
  const runOf = new Map<string, { routineId: string; name: string; reports?: "every" | "on_change" | "needs_you" }>(); // a routine's run task
  // D216: each task's latest step, kept live; a card not looked up since boot reads its stream once.
  const latest = new Map<string, LogEvent<"task_event">>();
  const lookedUp = new Set<string>();
  let decorate: (o: OnHand) => OnHand = (o) => o;
  let goingOf: (taskId: string) => boolean = () => false;
  let terminalOf: (taskId: string) => TaskCard["terminal"] = () => undefined;
  let unfinished: (taskId: string) => boolean = () => false;
  let pinnedOf: (taskId: string) => boolean = () => false;
  // D1226: who reviews or tests a task's work, in the order they were opened.
  const saidChecks = new Map<string, TaskChecks>(); // by whoever opened it
  const readChecks = new Map<string, { as: CheckKind; task?: string }>(); // by core's cheap reading of the titles: weaker
  const checkOf = (id: string) => saidChecks.get(id) ?? readChecks.get(id);
  const nameTries = new Map<string, { title: string; n: number }>();
  const partnerNamed = new Set<string>();
  /** D1259: given a name in the place of one that said nothing: once. */
  const renamed = new Set<string>();
  const askWords = new Map<string, string[][]>();
  const readOf = new Map<string, string>(); // the title core's call last read each task by
  /** The work each check is about in the end (a review of a review is about the same work), with its checks in the order they were opened. */
  let byWork: { of: Map<string, string>; checks: Map<string, { id: string; as: CheckKind }[]> } | undefined;
  const worksNow = () => {
    if (byWork) return byWork;
    byWork = { of: new Map(), checks: new Map() };
    for (const id of cards.keys()) {
      const ck = checkOf(id);
      let at = ck?.task;
      const seen = new Set([id]);
      // What was recorded is followed only through what was recorded: a reading never moves it to other work.
      const up = saidChecks.has(id) ? (x: string) => saidChecks.get(x)?.task : (x: string) => checkOf(x)?.task;
      for (let next = at && up(at); at && next && !seen.has(at); next = up(at)) seen.add(at), (at = next);
      if (!ck || !at || seen.has(at)) continue; // two that say they check each other check nothing
      byWork.of.set(id, at);
      byWork.checks.set(at, [...(byWork.checks.get(at) ?? []), { id, as: ck.as }]);
    }
    return byWork;
  };
  let markOf: (persona: string, taskId: string) => PastMark | undefined = () => undefined;
  // D204: the Ducter folder the person moved, per computer. A place opened before it still resolves
  // through the old path (the Log is append-only; folder_moved is the mapping, not a rewrite).
  const moves: { device: string; from: string; to: string }[] = [];
  const devOf = (p: Place) => ("device" in p && p.device ? p.device : "local");
  const movedPath = (path: string, device: string) => {
    let out = path;
    for (const m of moves) if (m.device === device && (out === m.from || out.startsWith(m.from + "/"))) out = m.to + out.slice(m.from.length);
    return out;
  };
  const movedPlace = (place: Place): Place => {
    if (place.kind === "repo") {
      const repoPath = movedPath(place.repoPath, place.device || "local");
      const worktree = place.worktree ? movedPath(place.worktree, place.device || "local") : undefined;
      return repoPath === place.repoPath && worktree === place.worktree ? place : { ...place, repoPath, ...(worktree ? { worktree } : {}) };
    }
    if (place.kind === "folder") {
      const path = movedPath(place.path, place.device || "local");
      return path === place.path ? place : { ...place, path };
    }
    return place;
  };

  const apply = (e: LogEvent) => {
    switch (e.kind) {
      case "handoff": {
        const b = e.body as HandoffBody;
        if (!b?.from?.task) break;
        const line = handoffLine(b);
        const prev = handoffOf.get(b.from.task);
        if (b.settledBy === "covered") {
          // D1252: another hand-over of the item was taken: this one is nobody's news.
          if (prev?.id !== b.handoffId) break;
          handoffOf.delete(b.from.task);
          delete cards.get(b.from.task)?.handoff;
          break;
        }
        if (prev && prev.at > line.at) break;
        handoffOf.set(b.from.task, line);
        const c = cards.get(b.from.task);
        if (c) c.handoff = line;
        break;
      }
      case "task_event": {
        // issue #343: the ACP session's opening event carries what was negotiated and observed;
        // the card keeps it for the degraded line (and a restart replays it from the Log).
        {
          const raw = (e.body as Bodies["task_event"]).raw as { acp?: import("@ducter/protocol").AcpCapabilities } | undefined;
          const c0 = cards.get((e.body as Bodies["task_event"]).taskId);
          if (raw?.acp && c0) c0.acp = raw.acp;
        }
        const b = e.body as Bodies["task_event"];
        // D1296: its question was answered without a card (a push on an earlier Go, a yes kept): the answer itself is
        // what is on the Log. The report asks nothing any more, or the task says 等你 with nowhere to answer.
        if (b.role === "user" && b.taskId) {
          const c0 = cards.get(b.taskId);
          if (c0?.lastReport?.state === "needs_input" && !c0.reportAnswered && !c0.pendingDecision && answers(b)) (c0.reportAnswered = true), delete c0.waitsFor;
        }
        if (b.taskId && isStepEvent(b)) latest.set(b.taskId, slimStep(e)), lookedUp.add(b.taskId);
        // D651 (private research, 2026-11-28): an imported task's day is the source's, not when this home
        // happened to copy it in. A later grown thread moves it to its newest message's time.
        const c = b.taskId ? cards.get(b.taskId) : undefined;
        if (c?.imported && b.at && b.at > c.updatedAt) {
          c.updatedAt = b.at;
          c.imported = { ...c.imported, at: b.at };
        }
        break;
      }
      case "job_status": {
        // D216: the user merged the branch or opened a draft PR from Ducter.
        const b = e.body as Bodies["job_status"];
        const c = b.taskId ? cards.get(b.taskId) : undefined;
        if (c && b.act && b.state === "done") c.integrated = { act: b.act, ...(b.ref ? { ref: b.ref } : {}), at: e.ts };
        break;
      }
      case "task_open": {
        const b = e.body as Bodies["task_open"];
        const prev = cards.get(b.taskId);
        cards.set(b.taskId, {
          taskId: b.taskId,
          persona: e.persona,
          title: b.title,
          ...(prev?.name ? { name: prev.name } : {}),
          project: b.project,
          // D654 (private research, 2026-11-27 §3.2): the project identity core stamped at open (absent on an
          // older task: the snapshot's decorator derives it from the place).
          ...(b.projectKey ? { projectKey: b.projectKey } : prev?.projectKey ? { projectKey: prev.projectKey } : {}),
          ...(b.projectName ? { projectName: b.projectName } : prev?.projectName ? { projectName: prev.projectName } : {}),
          ...(b.projectGroup ? { projectGroup: b.projectGroup } : prev?.projectGroup ? { projectGroup: prev.projectGroup } : {}),
          ...(b.workKind ? { workKind: b.workKind } : prev?.workKind ? { workKind: prev.workKind } : {}),
          // D780: sticky: once marked untrusted, a later task_open (a retitle, a switch) never clears it.
          ...((u) => (u ? { untrusted: u } : {}))(untrustedJoin(prev?.untrusted, untrustedOf(b.untrusted))),
          place: movedPlace(b.place),
          ...(b.placing ? { placing: true as const } : {}),
          ...(b.placeBy ? { placeBy: b.placeBy } : {}),
          ...(b.placeGone ? { placeGone: b.placeGone } : {}),
          harness: b.harness,
          model: b.model,
          ...(b.effort ? { effort: b.effort } : {}),
          bodyReason: b.bodyReason,
          ...(prev?.body ? { body: prev.body, harness: prev.body.harness, model: prev.body.model, effort: prev.body.effort } : {}),
          attention: prev?.attention ?? (b.imported ? "done" : "queued"),
          residency: prev?.residency ?? (b.imported ? "archived" : "provisioning"),
          reason: prev?.reason,
          lastReport: prev?.lastReport,
          ...(prev?.reportAnswered ? { reportAnswered: true as const } : {}),
          ...(prev?.acting ? { acting: true as const } : {}),
          pendingDecisionId: prev?.pendingDecisionId,
          pendingDecision: prev?.pendingDecision,
          // D651 (private research, 2026-11-28): an imported thread keeps the day it had in its own app.
          openedAt: b.imported?.createdAt ?? prev?.openedAt ?? e.ts,
          updatedAt: b.imported?.at ?? e.ts,
          ...(b.imported ? { imported: b.imported } : {}),
          // D1138: a goal that ended says so until the task is given its next words.
          ...(prev?.until?.state === "on" ? { until: prev.until } : {}),
          ...((prev?.fromRoutine ?? runOf.get(b.taskId)) ? { fromRoutine: prev?.fromRoutine ?? runOf.get(b.taskId) } : {}),
          // D128: the user opened it themselves (a retitle copies the body, so it stays).
          ...(b.origin === "you" || prev?.openedBy ? { openedBy: "you" as const } : {}),
          // D285: seeded from another task (New task from this).
          ...(b.from ? { from: { taskId: b.from, title: cards.get(b.from)?.title ?? "", ...(b.fromStep ? { step: b.fromStep } : {}) } } : prev?.from ? { from: prev.from } : {}),
          // D299: carried on from a session the person ran outside Ducter.
          ...((b.outside ?? prev?.outside) ? { outside: b.outside ?? prev!.outside! } : {}),
          // D341: a retitle keeps its to-do.
          ...(prev?.source ? { source: prev.source } : {}),
          // D508: and its PRs.
          ...(prev?.prs ? { prs: prev.prs } : {}),
        });
        // D1226: whose work it checks, as its opener said: only a task of the same partner.
        if (b.checks && b.checks.task !== b.taskId && !saidChecks.has(b.taskId) && cards.get(b.checks.task)?.persona === cards.get(b.taskId)!.persona) saidChecks.set(b.taskId, { task: b.checks.task, as: b.checks.as }), (byWork = undefined);
        if (nameTries.get(b.taskId)?.title !== b.title) nameTries.delete(b.taskId);
        break;
      }
      case "task_named": {
        const b = e.body as Bodies["task_named"];
        const c = cards.get(b.taskId);
        if (!c) break;
        if (b.name && b.name !== c.name) {
          const old = [b.was ?? c.name, ...(c.was ?? [])].filter((x): x is string => !!x && !sameName(x, b.name!));
          if (old.length) c.was = [...new Set(old)].slice(0, 5);
          c.name = b.name;
        }
        if (b.was) {
          renamed.add(b.taskId);
          break; // it says nothing of what the task is
        }
        // What the partner calls it stands over a name it would only borrow by a reading.
        if (b.by === "partner") partnerNamed.add(b.taskId);
        else if (b.name || b.as || b.none) {
          const w = b.of && b.of !== b.taskId && !checkOf(b.of) ? cards.get(b.of) : undefined;
          if (b.as) readChecks.set(b.taskId, { as: b.as, ...(w?.persona === c.persona ? { task: w.taskId } : {}) });
          else readChecks.delete(b.taskId);
          byWork = undefined;
          readOf.set(b.taskId, c.title);
          if (b.none && !c.name) nameTries.set(b.taskId, { title: c.title, n: (nameTries.get(b.taskId)?.n ?? 0) + 1 });
        }
        break;
      }
      // D204: a computer's Ducter folder moved: every card it holds follows, now and on every replay.
      case "folder_moved": {
        const b = e.body as Bodies["folder_moved"];
        if (!b.from || !b.to || !b.device) break;
        if (!moves.some((m) => m.device === b.device && m.from === b.from && m.to === b.to)) moves.push({ device: b.device, from: b.from, to: b.to });
        for (const [id, c] of cards) {
          if (devOf(c.place) !== b.device) continue;
          const place = movedPlace(c.place);
          if (place !== c.place) cards.set(id, { ...c, place });
        }
        break;
      }
      // D341: the outside to-do a task is bound to, what Ducter last saw of it there, what it wrote back.
      case "task_bound": {
        const b = e.body as Bodies["task_bound"];
        const c = cards.get(b.taskId);
        if (!c) return;
        // (private research, 2026-11-27) B2: what the app said at bind is the first state; absent: unknown, and the
        // first look only records it (a to-do closed before the bind never reads as "closed now").
        if (b.item) c.source = { ...b.item, state: b.item.state === "closed" ? "closed" : "open" };
        else delete c.source;
        break;
      }
      case "source_seen": {
        const b = e.body as Bodies["source_seen"];
        const c = b.taskId ? cards.get(b.taskId) : undefined;
        if (!c?.source || !b.item || b.item.ref !== c.source.ref) return;
        const cur = c.source;
        const wrote = cur.wrote;
        if (b.change === "closed" || b.change === "gone") c.source = { ...cur, state: b.change };
        else if (b.change === "reopened") c.source = { ...cur, state: "open" };
        else if (b.change === "edited") c.source = { ...cur, title: b.item.title };
        if (wrote) c.source.wrote = wrote;
        break;
      }
      case "source_write": {
        const b = e.body as Bodies["source_write"];
        const c = b.taskId ? cards.get(b.taskId) : undefined;
        if (!c?.source || b.state !== "done" || b.item.ref !== c.source.ref) return;
        const wrote = new Set(c.source.wrote ?? []);
        if (b.op === "untick") wrote.delete("tick");
        else wrote.add(b.op);
        c.source = { ...c.source, wrote: [...wrote], ...(b.op === "close" || b.op === "tick" ? { state: "closed" as const } : b.op === "untick" ? { state: "open" as const } : {}) };
        break;
      }
      case "owned_news": {
        // D508: where a PR the task owns stands at Ducter's last look; merged or closed, the task's
        // work there ended then (today's 今天做完 counts it from that moment).
        const b = e.body as Bodies["owned_news"];
        const c = cards.get(b.taskId);
        if (!c) return;
        const was = c.prs?.find((p) => p.pr === b.pr);
        const rest = (c.prs ?? []).filter((p) => p.pr !== b.pr);
        const state = b.seen.state;
        if (state === "not_ours") {
          if (rest.length) c.prs = rest;
          else delete c.prs;
          return;
        }
        // D602: a PR the task let go keeps its row (it may still be open on GitHub) and holds nothing open.
        const pr: TaskPR = { pr: b.pr, url: prUrl(b.pr), state: state ?? "open", at: e.ts, ...(b.seen.standing ? { standing: b.seen.standing } : {}), ...(b.seen.letGo ? { letGo: b.seen.letGo } : {}), ...(was?.merge && (mergedSays(was) || ((state ?? "open") === "open" && !b.seen.letGo && (was.merge.state === "waiting" || mergeStopStands(was.merge, was.standing, b.seen.standing)))) ? { merge: was.merge } : {}) };
        c.prs = [...rest, pr];
        if (pr.state !== "open" && was?.state !== pr.state) c.updatedAt = e.ts; // a let-go changes nothing about when its work ended (D602)
        break;
      }
      case "pr_merge": {
        // D1159: a merge the person asked for that waits, why it stopped waiting, or that it went somewhere else.
        const b = e.body as Bodies["pr_merge"];
        const c = cards.get(b.taskId);
        if (!c) return;
        const { merge: _, ...was } = c.prs?.find((p) => p.pr === b.pr) ?? { pr: b.pr, url: prUrl(b.pr), state: "open" as const, at: e.ts };
        const merge = b.state === "waiting" ? { state: "waiting" as const, at: b.since ?? b.at } : b.refusal ? { state: "stopped" as const, at: b.at, refusal: b.refusal, ...(b.head ? { head: b.head } : {}), ...(b.base ? { base: b.base } : {}) } : undefined;
        c.prs = [...(c.prs ?? []).filter((p) => p.pr !== b.pr), { ...was, ...(b.state === "merged" ? { state: "merged" as const, at: e.ts } : {}), ...(merge ? { merge } : {}) }];
        if (b.state === "merged" || merge) c.updatedAt = e.ts;
        break;
      }
      case "task_held": {
        // D325: what the person held for after this turn, the latest whole queue.
        const b = e.body as Bodies["task_held"];
        const c = cards.get(b.taskId);
        if (!c) return;
        if (b.held?.length) c.held = b.held;
        else delete c.held;
        break;
      }
      case "until": {
        const b = e.body as Bodies["until"];
        const c = cards.get(b.taskId);
        if (!c) return;
        c.until = { condition: b.condition, maxTries: b.maxTries, state: b.state, tries: c.until?.tries ?? [], ...(b.stop ? { stop: b.stop } : {}), ...(b.check ? { check: b.check } : {}), ...(c.until?.tokens ? { tokens: c.until.tokens } : {}), ...(c.until?.condition === b.condition && c.until.parts ? { parts: c.until.parts, ...(c.until.rests && b.state === "on" ? { rests: true as const } : {}) } : {}) };
        c.updatedAt = e.ts;
        break;
      }
      case "until_try": {
        const b = e.body as Bodies["until_try"];
        const c = cards.get(b.taskId);
        if (!c?.until) return;
        c.until.tries.push({ n: b.n, verdict: b.verdict, summary: b.summary, by: b.by, at: e.ts, ...(b.progress ? { progress: b.progress } : {}) });
        if (b.parts) c.until.parts = b.parts;
        if (b.rests) c.until.rests = true;
        else delete c.until.rests;
        if (b.tokens) c.until.tokens = (c.until.tokens ?? 0) + b.tokens;
        c.updatedAt = e.ts;
        break;
      }
      case "routine": {
        const b = e.body as Bodies["routine"];
        routineNames.set(b.routineId, b.name);
        if (b.reports) routineReports.set(b.routineId, b.reports);
        if (b.trigger?.kind === "time" && b.trigger.every === "once") onceRoutines.add(b.routineId);
        else onceRoutines.delete(b.routineId);
        break;
      }
      case "routine_run": {
        const b = e.body as Bodies["routine_run"];
        if (!b.taskId) return;
        const reports = routineReports.get(b.routineId);
        const from = { routineId: b.routineId, name: routineNames.get(b.routineId) ?? "", ...(reports ? { reports } : {}) };
        runOf.set(b.taskId, from);
        const c = cards.get(b.taskId);
        if (c) c.fromRoutine = from;
        break;
      }
      case "import_run": {
        // A run that finished after a removal brings the app's tasks back (the person asked for it).
        const b = e.body as Bodies["import_run"];
        if (!b?.app || b.phase === "started") break;
        const at = removedAt.get(b.app);
        if (!at || e.ts < at) break;
        removedAt.delete(b.app);
        for (const [id, c] of cards) if (c.imported?.app === b.app) hidden.delete(id);
        break;
      }
      case "import_removed": {
        const b = e.body as Bodies["import_removed"];
        if (!b?.app) break;
        removedAt.set(b.app, e.ts);
        for (const [id, c] of cards) if (c.imported?.app === b.app) hidden.add(id);
        break;
      }
      case "task_state": {
        const b = e.body as Bodies["task_state"];
        const c = cards.get(b.taskId);
        if (!c) return;
        const was = c.attention;
        // D1296: an older Ducter wrote 等你 again for a question that was answered: it rests, and waits for what it waits for.
        const over = b.attention === "needs_you" && !!b.waitsFor && !!c.reportAnswered && !c.pendingDecision;
        c.attention = over ? "blocked" : b.attention;
        c.residency = b.residency;
        c.reason = b.reason;
        // D645 (private research, 2026-11-27 §3.7, B4): what it waits for when the person owes it an answer.
        if (b.waitsFor && !over) c.waitsFor = b.waitsFor;
        else delete c.waitsFor;
        // D395: why it couldn't start, until it is started again.
        if (b.cant) c.cant = b.cant;
        else delete c.cant;
        // D651 (private research, 2026-11-28): an imported task's day is its source's; copying it in is not
        // work done that day, so the closing state never moves it.
        // D1064 (hel, 2026-12-17): putting a finished task away (parked, then archived three days on)
        // changes where it lives, not when its work ended; moving updatedAt made a 12/14 round "done
        // today" in Recent every hour. A changed attention, or any move of live work, still counts.
        const putAway = was === b.attention && (was === "done" || was === "dropped" || was === "failed" || was === "superseded") && (b.residency === "parked" || b.residency === "archived");
        if (!c.imported && !putAway) c.updatedAt = e.ts;
        // D712: work that is not a turn (a question, a wait, an end) is not "acting on the answer";
        // only a task the person answered and that is going (working/queued) keeps that fact. An
        // *unchanged* attention is the D633 parked guard keeping the old rest (an answer-given flip
        // into working may not write while parked): the answer is still being carried out, so the
        // task keeps acting until its report or a real stop.
        if (b.attention !== was && b.attention !== "working" && b.attention !== "queued") delete c.acting;
        break;
      }
      case "body_selected": {
        // Who does it now and why (D89): the card says the latest one.
        const b = e.body as Bodies["body_selected"];
        const c = cards.get(b.taskId);
        if (!c) return;
        c.body = { harness: b.harness, ...(b.model ? { model: b.model } : {}), ...(b.effort ? { effort: b.effort } : {}), why: b.why };
        c.harness = b.harness;
        if (b.name) c.harnessName = b.name;
        else delete c.harnessName;
        if (b.model) c.model = b.model;
        else delete c.model;
        // D202: the effort goes with who: a switch to another agent or model logs none.
        if (b.effort) c.effort = b.effort;
        else delete c.effort;
        c.updatedAt = e.ts;
        break;
      }
      case "report": {
        const b = e.body as Bodies["report"];
        const c = cards.get(b.taskId);
        if (!c) return;
        c.lastReport = b;
        for (const q of b.questions ?? []) {
          const set = asideAsked.get(b.taskId) ?? new Set<string>();
          if (q.blocking) set.delete(q.text);
          else set.add(q.text);
          asideAsked.set(b.taskId, set);
        }
        // D712: the task spoke: its report is the truth now, never a stale "acting on the old answer".
        delete c.acting;
        delete c.reportAnswered;
        c.updatedAt = e.ts;
        if (c.gist) (({ waits: _w, act: _a, doing: _d, ...rest }) => (c.gist = rest))(c.gist); // D1259: what the last one waited for is over, or said anew
        reportSeqOf.set(b.taskId, e.seq);
        break;
      }
      case "task_gist": {
        // D661 (private research, 2026-11-27 §3.3 rule 4): the newest report's one line. A line for an older
        // report never replaces a newer report's (the card's words stay newer).
        const b = e.body as Bodies["task_gist"];
        const c = cards.get(b.taskId);
        if (!c || b.reportSeq < (reportSeqOf.get(b.taskId) ?? 0)) break;
        if (c.reportAnswered && c.lastReport?.state === "needs_input" && b.reportSeq === reportSeqOf.get(b.taskId)) break;
        b.asks ? askWords.set(b.taskId, b.asks) : askWords.delete(b.taskId);
        c.gist = { text: b.text, at: e.ts, reportSeq: b.reportSeq, ...(b.waits && !b.person ? { waits: b.waits } : {}), ...(b.person && b.act ? { act: b.act } : {}), ...(b.doing ? { doing: b.doing } : {}) };
        break;
      }
      case "decision": {
        const b = e.body as Bodies["decision"];
        if (!b.taskId) break; // partner-level decision: no card
        decisionTask.set(b.decisionId, b.taskId);
        decisionBody.set(b.decisionId, { ...b, askedAt: e.ts });
        pending.set(b.taskId, [...(pending.get(b.taskId) ?? []), b.decisionId]);
        const c = cards.get(b.taskId);
        if (c) (c.pendingDecisionId = b.decisionId), (c.pendingDecision = decisionBody.get(b.decisionId)), (c.updatedAt = e.ts);
        break;
      }
      case "decision_resolved": {
        const b = e.body as Bodies["decision_resolved"];
        const taskId = decisionTask.get(b.decisionId);
        if (!taskId) return;
        // D712: kept before the resolution body is dropped, to know what the answer was about.
        const d = decisionBody.get(b.decisionId);
        const left = (pending.get(taskId) ?? []).filter((d0) => d0 !== b.decisionId);
        pending.set(taskId, left);
        decisionBody.delete(b.decisionId);
        const c = cards.get(taskId);
        if (c) {
          c.pendingDecisionId = left.at(-1);
          c.pendingDecision = c.pendingDecisionId ? decisionBody.get(c.pendingDecisionId) : undefined;
          if (!c.pendingDecision) delete c.pendingDecision;
          if (!c.pendingDecisionId) delete c.pendingDecisionId;
          // D712: an answered ask is not a question any more: the report that asked it is answered,
          // closed or put aside (by "ended"). The person answered, so the stale report must never
          // read as a fresh ask (questionFor's fallback). The next report clears the fact.
          if (c.lastReport?.state === "needs_input") c.reportAnswered = true;
          else delete c.reportAnswered;
          if (!left.length && c.lastReport?.state === "needs_input" && c.gist?.reportSeq === reportSeqOf.get(taskId)) {
            delete c.gist;
          }
          // D712: a real answer that sends the task on (a Go, a reply, a hold a key or checkout
          // carries on with) leaves it acting on that answer, whatever its residency: it reads
          // working until its report or a state that stops it. Core's own answers (a staged write,
          // a relay the partner carries out, an ended close, the person's words inside the task's
          // own turn) are not the task acting on a forwarded answer.
          const acting = b.by !== "ended" && !b.inTask && !!d && !d.relay && (!(b.write ?? d.write) || !!d.taskId) && (b.option !== "hold" || !!(d.key || d.copyKey || d.bring || d.write || d.checkout));
          if (acting) c.acting = true;
          else delete c.acting;
          c.updatedAt = e.ts;
        }
        break;
      }
      case "decision_later":
      case "decision_back":
      case "decision_seen": {
        // D382: put off (later: its time), back (backAt; no countdown until it is seen, or at once
        // when the person brought it back), or seen after its return (its countdown from then).
        const id = (e.body as { decisionId: string }).decisionId;
        const d = decisionBody.get(id);
        if (!d) break;
        if (e.kind === "decision_later") {
          d.later = (e.body as Bodies["decision_later"]).until;
          delete d.backAt;
        } else if (e.kind === "decision_seen") {
          d.defaultAt = (e.body as Bodies["decision_seen"]).defaultAt;
        } else {
          const b = e.body as Bodies["decision_back"];
          delete d.later;
          if (b.by === "time") d.backAt = e.ts; // Decide now needs no word: the person just tapped
          if (b.defaultAt) d.defaultAt = b.defaultAt;
          else delete d.defaultAt; // paused until seen: no default on a card nobody saw
        }
        const c = cards.get(decisionTask.get(id) ?? "");
        if (c && c.pendingDecisionId === id) (c.pendingDecision = d), (c.updatedAt = e.ts);
        break;
      }
      case "waiter": {
        const b = e.body as Bodies["waiter"];
        // D546: whose wait it is (On hand lists every partner's): the partner that set it.
        if (b.state === "armed") waiters.set(b.waiterId, e.persona && e.persona !== "default" ? { ...b, persona: e.persona } : b);
        else waiters.delete(b.waiterId);
        // D712: a task that just armed a wait of its own is not acting on the answer any more: it
        // waits on the named thing (the state change that armed the wait also leaves acting).
        if (b.state === "armed" && b.taskId) {
          const c = cards.get(b.taskId);
          if (c) delete c.acting;
        }
        break;
      }
    }
  };

  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: PROJECTED_KINDS.filter((k) => k !== "task_gist") })) apply(e);
  // D1296: turns aren't read above; for the few live ones whose question has no card, whether it was answered is.
  for (const c of cards.values()) {
    if (c.lastReport?.state !== "needs_input" || c.reportAnswered || c.pendingDecision || !isActive(c.attention)) continue;
    const since = log.read({ stream: taskStream(c.taskId), kinds: ["task_event"], text: '"role":"user"', fromSeq: reportSeqOf.get(c.taskId) ?? 0, limit: 200 });
    if (!since.some((e) => ((b) => b.role === "user" && answers(b))(e.body as Bodies["task_event"]))) continue;
    c.reportAnswered = true;
    if (c.attention === "needs_you" && c.waitsFor) c.attention = "blocked";
    delete c.waitsFor;
  }
  // Each card's line (task_gist), one for every report there ever was, is read when the card is first shown:
  // the newest in one go, the rest each by its task.
  const lineRead = new Set<string>();
  const readLines = (shown: readonly TaskCard[]) => {
    const left = shown.filter((c) => c.lastReport && !lineRead.has(c.taskId));
    if (!left.length) return;
    const newest = new Map<string, LogEvent>();
    if (!lineRead.size && left.length > 5) for (const e of log.read({ kinds: ["task_gist"], limit: 200 })) newest.set((e.body as Bodies["task_gist"]).taskId, e);
    for (const c of left) {
      lineRead.add(c.taskId);
      const e = newest.get(c.taskId) ?? log.read({ stream: taskStream(c.taskId), kinds: ["task_gist"], limit: 1 })[0];
      if (!e || c.gist) continue;
      apply(e);
      // Of an earlier report: what it says stands, what it waited for is over.
      const b = e.body as Bodies["task_gist"];
      if (!c.gist && !c.reportAnswered && b.reportSeq < (reportSeqOf.get(c.taskId) ?? 0)) c.gist = { text: b.text, at: e.ts, reportSeq: b.reportSeq };
    }
  };
  // D1229: before anybody else hears of an event, so whoever asks because of it is told what is so now.
  const stands = createStands();
  readStands(stands, (r) => log.read(r));
  const stopHeard = new Set<(taskId: string) => void>();
  // D1279: what `get` answered may be another card now. A step of its agent changes none of it (`latest` is On hand's own).
  const cardMoved = source("a task's card");
  const touched = (e: LogEvent) => {
    const b = e.body as { taskId?: string; decisionId?: string; from?: { task?: string }; raw?: { acp?: unknown } };
    switch (e.kind) {
      case "task_event":
        if (b.taskId && (b.raw?.acp || cards.get(b.taskId)?.imported || cards.get(b.taskId)?.reportAnswered)) cardMoved.changed(b.taskId);
        return;
      case "handoff":
        return void (b.from?.task && cardMoved.changed(b.from.task));
      case "decision_resolved":
      case "decision_later":
      case "decision_back":
      case "decision_seen":
        return void (decisionTask.has(b.decisionId!) && cardMoved.changed(decisionTask.get(b.decisionId!)!));
      // Its name, and what another's borrows or was seeded from.
      case "task_open":
      case "task_named":
      case "folder_moved":
        return cardMoved.changed();
      default:
        if (b.taskId && PROJECTED.has(e.kind)) cardMoved.changed(b.taskId);
    }
  };
  log.subscribe((e) => {
    apply(e);
    touched(e);
    const moved = stands.fold(e);
    if (moved) {
      cardMoved.changed(moved);
      for (const fn of stopHeard) fn(moved);
    }
  });
  /** They stopped it, and nothing they asked for since comes by itself. */
  const isLeft = (c: TaskCard): boolean => {
    const s = stands.of(c.taskId);
    return !!s && ![...waiters.values()].some((w) => !!w.said && w.said > s.place && wakesTask(w, c.taskId));
  };

  const roundOf = (c: TaskCard) => (c.fromRoutine && !onceRoutines.has(c.fromRoutine.routineId) ? c.fromRoutine.name : "");
  /** D1226: its own name: the person's, its Auto's, else the one written for it. */
  const ownNameOf = (c: TaskCard) => markOf(c.persona, c.taskId)?.name ?? (roundOf(c) || c.name);
  const nameIn = (c: TaskCard): Pick<TaskCard, "name" | "role"> => {
    const mine = markOf(c.persona, c.taskId)?.name;
    const ck = checkOf(c.taskId);
    if (ck) {
      const { of, checks } = worksNow();
      const work = of.get(c.taskId);
      const own = mine ?? (!saidChecks.has(c.taskId) && partnerNamed.has(c.taskId) ? c.name : undefined);
      const name = own ?? (work && ownNameOf(cards.get(work)!)) ?? c.name;
      const alike = work ? checks.get(work)!.filter((x) => x.as === ck.as && !neverStarted(cards.get(x.id)!)) : [];
      const n = alike.findIndex((x) => x.id === c.taskId) + 1;
      return { ...(name ? { name } : {}), role: { as: ck.as, ...(work ? { of: work } : {}), ...(n > 1 ? { n } : {}), ...(saidChecks.has(c.taskId) ? {} : { read: true as const }) } };
    }
    const name = ownNameOf(c);
    return { ...(name ? { name } : {}), ...(roundOf(c) && !mine ? { role: { as: "round" as const, at: c.openedAt } } : {}) };
  };
  const copy = (c: TaskCard): TaskCard => {
    const out = plainCopy(c);
    if (isLeft(c)) out.left = true;
    const m = markOf(c.persona, c.taskId);
    if (m) {
      out.mark = m;
      if (m.name && m.name !== c.title) (out.original = c.title), (out.title = m.name);
    }
    delete out.name;
    Object.assign(out, nameIn(c));
    if (out.from) {
      const f = cards.get(out.from.taskId);
      if (f) out.from.title = markOf(f.persona, f.taskId)?.name ?? f.title;
    }
    const h = handoffOf.get(out.taskId);
    if (h) out.handoff = h;
    return out;
  };
  const latestOf = (taskId: string): LogEvent<"task_event"> | undefined => {
    if (!lookedUp.has(taskId)) {
      lookedUp.add(taskId);
      // The newest first and only as far as it takes (D1261): a dozen for each open task was most of the first screen's wait on a slow disk.
      let ev: LogEvent | undefined;
      let before = Number.MAX_SAFE_INTEGER;
      for (const limit of [1, 3, 8]) {
        const page = log.read({ stream: taskStream(taskId), kinds: ["task_event"], beforeSeq: before, limit });
        ev = page.findLast((e) => isStepEvent(e.body as Bodies["task_event"]));
        if (ev || page.length < limit) break;
        before = page[0]!.seq;
      }
      if (ev && !latest.has(taskId)) latest.set(taskId, slimStep(ev as LogEvent<"task_event">));
    }
    return latest.get(taskId);
  };

  const underWay = (c: TaskCard) => !c.imported && !neverStarted(c) && (isActive(c.attention) || pinnedOf(c.taskId) || goingOf(c.taskId));

  return {
    toName() {
      const out = new Map<string, { taskId: string; title: string; persona: string; tries: number; name?: string }>();
      for (const c of cards.values()) {
        if (!underWay(c)) continue;
        const work = worksNow().of.get(c.taskId);
        const x = work ? cards.get(work)! : c;
        const tries = nameTries.get(x.taskId)?.n ?? 0;
        if (!ownNameOf(x) && !(checkOf(x.taskId) && !work) && x.title.trim() && tries < NAME_TRIES) out.set(x.taskId, { taskId: x.taskId, title: x.title, persona: x.persona, tries });
        // It has its name, and nobody said whether it is a check: that much is read, once a title.
        if (c.name && c.title.trim() && !markOf(c.persona, c.taskId)?.name && !roundOf(c) && !saidChecks.has(c.taskId) && readOf.get(c.taskId) !== c.title)
          out.set(c.taskId, { taskId: c.taskId, title: c.title, persona: c.persona, tries: 0, name: c.name });
      }
      return [...out.values()];
    },
    nameRows(persona) {
      return [...cards.values()].filter((c) => c.persona === persona && underWay(c)).map((c) => ({ taskId: c.taskId, title: c.title, ...((n) => ({ ...(n.name ? { name: n.name } : {}), ...(n.role ? { as: n.role.as } : {}) }))(nameIn(c)) }));
    },
    titleOf: (id) => cards.get(id)?.title,
    mayRename: (id) => ((c) => !!c && !renamed.has(id) && !markOf(c.persona, id)?.name)(cards.get(id)),
    givenName: (id) => ((c) => (c && renamed.has(id) && !markOf(c.persona, id)?.name ? c.name : undefined))(cards.get(id)),
    asksOf: (id) => askWords.get(id),
    namesNow(persona, not) {
      return [...new Set([...cards.values()].flatMap((c) => (c.persona === persona && c.taskId !== not && underWay(c) ? (nameIn(c).name ?? []) : [])))];
    },
    get: (id) => {
      cardMoved.read(id);
      const c = cards.get(id);
      return c && copy(c);
    },
    // A removed source's tasks are not listed anywhere that reads the registry (Past tasks, its
    // search, the partner's task_find). `get` still answers: the import service must find an
    // existing stream to append to when the source is brought in again.
    list: () => [...cards.values()].filter((c) => !hidden.has(c.taskId)).map(copy),
    // D1055 (hel, 2026-12-16: 83% of an idle core): the to-dos' look asked "which task is this one
    // on" once per to-do, each time copying every card; only the bound ones are copied here.
    sourced: (ref) => {
      const out: TaskCard[] = [];
      for (const c of cards.values()) if (c.source && (ref === undefined || c.source.ref === ref) && !hidden.has(c.taskId)) out.push(copy(c));
      return out;
    },
    // Asked once for every task in every list Ducter draws: copying each card for it was 37% of its work (hel, 2027-01-01).
    onPr: (pr) => {
      const want = pr.toLowerCase();
      const out: string[] = [];
      for (const c of cards.values()) if (c.prs?.some((x) => x.pr.toLowerCase() === want) && !hidden.has(c.taskId)) out.push(c.taskId);
      return out;
    },
    repos: () => {
      const out = new Set<string>();
      for (const c of cards.values()) {
        if (hidden.has(c.taskId)) continue;
        const own = /^github\.com\/([\w.-]+\/[\w.-]+)$/i.exec(c.projectKey ?? "")?.[1];
        if (own) out.add(own.toLowerCase());
        for (const x of c.prs ?? []) if (x.pr.split("#")[0]) out.add(x.pr.split("#")[0]!.toLowerCase());
      }
      return out;
    },
    places: () => {
      const out: { taskId: string; place?: TaskCard["place"] }[] = [];
      for (const c of cards.values()) if (!hidden.has(c.taskId)) out.push({ taskId: c.taskId, ...(c.place ? { place: plainCopy(c.place) } : {}) });
      return out;
    },
    stopOf: (id) => (cardMoved.read(id), stands.of(id)),
    stoppedAt: (id) => stands.place(id),
    wentOnAt: (id) => stands.wentOn(id),
    onStop: (fn) => (stopHeard.add(fn), () => void stopHeard.delete(fn)),
    pendingDecisions: (id) => [...(pending.get(id) ?? [])],
    openQuestions: (id) => (pending.get(id) ?? []).flatMap((d) => decisionBody.get(d)?.question ?? []),
    asideOnly: (id) => {
      const open = pending.get(id) ?? [];
      const asked = [...(asideAsked.get(id) ?? [])].filter((x) => x.trim());
      // A card may add Ducter's own line after the task's words (D1004), never before them.
      return open.length > 0 && open.every((d) => ((q) => !!q && asked.some((x) => q === x || q.startsWith(`${x}\n\n`)))(decisionBody.get(d)?.question));
    },
    waiters: () => [...waiters.values()].map((w) => ({ ...w })),
    onHand(): OnHand {
      const now = clock.now();
      const day = zone();
      const counts = { needs_you: 0, working: 0, waiting: 0, done_today: 0 };
      const tasks: TaskCard[] = [];
      const shown: { c: TaskCard; here: boolean; going: boolean; terminal: ReturnType<typeof terminalOf> }[] = [];
      for (const c of cards.values()) {
        // A speculative open the partner replaced before it was briefed never was a task (D120).
        if (neverStarted(c)) continue;
        // D651 (private research, 2026-11-28): what another app had is read in Past tasks, never On hand,
        // never a needs-you count, never done today.
        if (c.imported) continue;
        const age = now - Date.parse(c.updatedAt);
        // D508: a finished task whose PR is open is not done: it waits on that PR (ready: on the person).
        const pr = c.attention === "done" || c.attention === "done_claimed" ? prGoesOn(c.prs) : undefined;
        if (c.attention === "needs_you" || pr?.stands === "needs") counts.needs_you++;
        else if (c.attention === "blocked" || pr) counts.waiting++;
        else if (c.attention === "working" || c.attention === "queued" || c.attention === "done_claimed") counts.working++;
        if (isDoneToday(c.attention, c.updatedAt, now, day, !!pr)) counts.done_today++; // D310: one meaning, every surface
        // D1099: still going, it stays on the board however long ago its last round ended.
        const going = goingOf(c.taskId) && c.attention !== "dropped" && c.attention !== "superseded";
        const terminal = terminalOf(c.taskId); // D1161: in the person's hands, it stays in front
        const here = isActive(c.attention) || age < DAY_MS || !!pr || going || !!terminal;
        if (here || pinnedOf(c.taskId)) shown.push({ c, here, going, terminal });
      }
      readLines(shown.map((x) => x.c));
      for (const { c, here, going, terminal } of shown) {
        const card = copy(c);
        if (!here) card.aside = true;
        if (going) card.going = true;
        if (terminal) card.terminal = terminal;
        const l = latestOf(c.taskId);
        if (l) card.latest = plainCopy(l);
        tasks.push(card);
      }
      tasks.sort(
        (a, b) => ORDER.indexOf(a.attention) - ORDER.indexOf(b.attention) || b.updatedAt.localeCompare(a.updatedAt),
      );
      return decorate({ tasks, counts, waiters: [...waiters.values()].map((w) => ({ ...w })) });
    },
    setDecorator(fn) {
      decorate = fn;
    },
    setMarks(fn) {
      markOf = fn;
    },
    setGoing(fn) {
      goingOf = fn;
    },
    setTerminal(fn) {
      terminalOf = fn;
    },
    setUnfinished(fn) {
      unfinished = fn;
    },
    setPinned(fn) {
      pinnedOf = fn;
    },
    setState(taskId: string, attention: Attention, residency: Residency, reason?: string, cant?: import("@ducter/protocol").CantStart, waitsFor?: string) {
      if (!cards.has(taskId)) throw new Error(`unknown task ${taskId}`);
      const c = cards.get(taskId)!;
      // D633: "working" is a turn's state. Parked means no session is alive, so a transition into
      // working from a rest (blocked/needs_you/done) is a wait ending, not work: keep the attention it
      // had (hel 06:45: 78620's task_state working/parked right after a loop's end). A warm or hot card
      // still has its session, and progress/report/card transitions there are left as they were.
      if (attention === "working" && (residency === "parked" || residency === "archived") && c.attention !== "working" && c.attention !== "queued") attention = c.attention;
      // A report's done, a Keep's end, a merged pull request, a session that failed: each is one thing's, never the whole work's.
      if (["done", "done_claimed", "failed"].includes(attention) && unfinished(taskId)) {
        attention = c.attention === "needs_you" ? "needs_you" : residency === "hot" ? "working" : "blocked";
        if (attention === c.attention && residency === c.residency && (!reason || reason === c.reason)) return;
      }
      const body: Bodies["task_state"] = { taskId, attention, residency };
      if (reason) body.reason = reason;
      if (cant) body.cant = cant;
      if (waitsFor) body.waitsFor = waitsFor;
      log.append({ stream: taskStream(taskId), origin: "system", kind: "task_state", body });
    },
  };
}
