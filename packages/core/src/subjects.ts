// D653 (research/244 rules 1 and 8): one living card per subject, and who speaks.
//
// A subject is the work the person is watching: a task, the hand-off it joined (D609's one key per
// repo#n) or a PR. The card is revised in place under the message that started the work (D426's
// card extended to a single task) instead of every task report becoming a new message.
//
// Who speaks: the partner hears a subject only at a needs-you, a first failure, or the final
// verified result — once. A progress report never wakes it; a done report from a task that still
// watches (an open PR, an armed wait, a loop) only revises the card; a second done on the same
// subject wakes nobody. A report that shows a new file is the exception: files reach the
// conversation only with a turn (D206, D746). The partner still judges what to say when woken (principle 21).
import type { Bodies, LogEvent, SubjectCard, TaskCard } from "@ducter/protocol";
import { channelOf, subjectKey, subjectLine, subjectStateOf, words } from "@ducter/protocol";
import type { LogStore, TaskRegistry } from "@ducter/protocol/src/internal.ts";
import type { HandoffBody } from "@ducter/protocol/src/handoff.ts";
import { leftStopped } from "@ducter/protocol/src/truth.ts";
import { langOfText } from "./lang.ts";
import { neverStarted } from "./registry.ts";

const GITHUB_REF = /(?:^|[\s(（「“"'])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)(?=$|[\s)）」”"',，。:：;；])/;
const URL_REF = /https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/(?:pull|issues)\/(\d+)/i;

/** A merged PR as the card's artifact line, in the task's language. */
const ARTIFACT = {
  zh: { merged: (n: string) => `PR #${n} 合并了` },
  en: { merged: (n: string) => `PR #${n} merged` },
};

/** A GitHub ref in a string ("owner/repo#12", a PR URL), lower case: owner/repo#n. */
export function githubRef(s: string | undefined): string | undefined {
  const t = String(s ?? "");
  const u = t.match(URL_REF);
  if (u) return `${u[1]!.toLowerCase()}/${u[2]!.toLowerCase()}#${u[3]}`;
  const m = t.match(GITHUB_REF);
  return m ? `${m[1]!.toLowerCase()}#${m[2]}` : undefined;
}

function refsInReport(r: Bodies["report"] | undefined): string[] {
  const out: string[] = [];
  for (const e of r?.evidence ?? []) {
    const ref = githubRef(String(e.ref ?? ""));
    if (ref) out.push(ref);
  }
  return out;
}

export interface Subjects {
  /** Keep the subject's card current from one Log event. */
  onEvent(e: LogEvent): void;
  /** Whether this report wakes the partner (computed with the card as it was before the event). */
  shouldWake(e: LogEvent): boolean;
  /** The latest card of a task's subject (for On hand and a client that missed an event). */
  cardOf(taskId: string): SubjectCard | undefined;
  /** Every card, latest per subject. */
  cards(): SubjectCard[];
  /**
   * D667: one information-only fact joins the subject's card, in place. Never a message and
   * never a wake; the newest fact is the one the card carries.
   */
  info(taskId: string, text: string): void;
}

export interface SubjectsDeps {
  log: LogStore;
  tasks: TaskRegistry;
  /** D609's records, read lazily (the store is made after this one at core start). */
  handoffs?: () => { all(): HandoffBody[] } | undefined;
  /** D1055: whether this task is a round of an Auto (read lazily, as handoffs). */
  autoRound?: (taskId: string) => boolean;
}

export function createSubjects(d: SubjectsDeps): Subjects {
  const { log, tasks } = d;
  const byKey = new Map<string, SubjectCard>();
  const starts = new Map<string, { key: string; msgSeq: number; title: string; taskId: string }>();
  const pendingWake = new Map<number, boolean>();
  const decisionTask = new Map<string, string>();
  // D1021 (5): a finished task taken up again for a new question from the person (a second job on
  // it). That job's done is their answer, so it wakes even though the subject was done before or the
  // task still watches its earlier PR or wait (2026-12-14: a question continued onto an Auto's
  // finished run was answered in its report and never said). A task's first job keeps D653's rule.
  const jobbed = new Set<string>();
  /** D1055: tasks a partner's job started or took up (said in a turn, never by a clock). */
  const partnerOpened = new Set<string>();
  /** D1082: the message each of the partner's jobs answers (its ack's replyTo). */
  const ackOf = new Map<string, number>();
  const awaited = new Set<string>();
  const onJob = (e: LogEvent): void => {
    const b = e.body as Bodies["job_status"];
    if (e.origin !== "partner" || !b.taskId) return;
    partnerOpened.add(b.taskId);
    if (b.state === "running") {
      if (jobbed.has(b.taskId)) awaited.add(b.taskId);
    } else {
      awaited.delete(b.taskId);
      jobbed.add(b.taskId);
    }
  };
  for (const e of log.read({ fromSeq: Math.max(0, log.head() - 20_000), limit: Number.MAX_SAFE_INTEGER, kinds: ["job_status"] })) onJob(e);

  // Rebuilt from the Log so a restart keeps every card and the one already-done subject stays quiet.
  // A card whose key changed (a task joined its hand-off's PR) replaces the old one: one per subject.
  const withdrawn: SubjectCard[] = [];
  // D1190: hel's 41,000 cards are of 1,100 tasks: each task is asked about once, and its one card found by its id.
  const early = new Map<string, boolean>();
  const isEarly = (taskId: string): boolean => {
    let is = early.get(taskId);
    if (is === undefined) {
      const task = tasks.get(taskId);
      early.set(taskId, (is = !!task && neverStarted(task)));
    }
    return is;
  };
  const keyOf = new Map<string, string>();
  const dropOthers = (c: SubjectCard) => {
    const k = c.taskId ? keyOf.get(c.taskId) : undefined;
    if (k !== undefined && k !== c.key && byKey.get(k)?.taskId === c.taskId) byKey.delete(k);
  };
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["subject_card"] })) {
    const b = e.body as Bodies["subject_card"];
    const c = b.card;
    if (!c) continue;
    if (b.removed) {
      byKey.delete(c.key);
      dropOthers(c);
      // Already withdrawn by an earlier start: never append the same withdrawal again.
      for (let i = withdrawn.length - 1; i >= 0; i--) if (withdrawn[i]!.key === c.key || (!!c.taskId && withdrawn[i]!.taskId === c.taskId)) withdrawn.splice(i, 1);
      continue;
    }
    // D120/#304: an early open replaced before its brief was never a task and never a card.
    if (c.taskId && isEarly(c.taskId)) {
      withdrawn.push(c);
      continue;
    }
    dropOthers(c);
    byKey.set(c.key, c);
    if (c.taskId) keyOf.set(c.taskId, c.key);
  }
  // Clean an older Log once: a card already drawn for an early open that never started is withdrawn.
  for (const c of withdrawn) log.append({ stream: channelOf(c.taskId ? tasks.get(c.taskId)?.persona : undefined), origin: "system", kind: "subject_card", body: { card: c, removed: true } });

  const openOf = (taskId: string): { body: Bodies["task_open"]; seq: number } | undefined => {
    const e = log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0];
    return e ? { body: e.body as Bodies["task_open"], seq: e.seq } : undefined;
  };

  /** The message that started the work: the person's latest, else the partner's own start line. */
  const startMsg = (openSeq: number, persona?: string): number => {
    // D312: in the conversation of the partner the task belongs to, never the default's.
    const before = { stream: channelOf(persona), beforeSeq: openSeq };
    const theirs = log.read({ ...before, limit: 1, kinds: ["user_msg"] })[0]?.seq;
    // Two hundred lines of the partner's later, what the person said is not what started it.
    if (theirs && log.read({ ...before, limit: 200, kinds: ["ai_msg", "ack"], fromSeq: theirs }).length < 200) return theirs;
    return log.read({ ...before, limit: 1, kinds: ["ai_msg", "ack"] })[0]?.seq ?? 0;
  };

  const handoffOf = (taskId: string): HandoffBody | undefined => {
    const all = d.handoffs?.()?.all() ?? [];
    // The helper's task (it took the work) or the giver's task: both read the one item's card.
    const mine = all.filter((h) => (h.taskId === taskId || h.from.task === taskId) && h.settledBy !== "covered");
    return mine.sort((a, b) => b.at.localeCompare(a.at))[0];
  };

  /** D1096: someone else handed it in (a Slack thread, another agent), and no job of the partner's took it up. */
  const fromOutside = (taskId: string): boolean =>
    !partnerOpened.has(taskId) && (d.handoffs?.()?.all() ?? []).some((h) => h.taskId === taskId && !h.from.task && !!(h.from.binding || h.from.chat || h.from.agent));

  const prOf = (c: TaskCard | undefined): string | undefined => {
    const prs = (c?.prs ?? []).filter((p) => p.state === "open" && !p.letGo).sort((a, b) => a.at.localeCompare(b.at));
    return prs[0]?.pr?.toLowerCase() ?? refsInReport(c?.lastReport)[0];
  };

  function startOf(taskId: string, at: string): { key: string; msgSeq: number; title: string; taskId: string } {
    const was = starts.get(taskId);
    // D1055: a round its own clock opened keeps no message until a job of the partner's takes it up.
    if (was && (was.msgSeq || (!partnerOpened.has(taskId) && d.autoRound?.(taskId)) || fromOutside(taskId) || !openOf(taskId))) return was;
    const c = tasks.get(taskId);
    const open = openOf(taskId);
    const h = handoffOf(taskId);
    const ref = h ? githubRef(h.item.ref) ?? (h.item.kind === "pr" || h.item.kind === "issue" ? h.item.ref : undefined) : prOf(c);
    const key = subjectKey({ taskId, ...(h ? { handoffKey: h.key } : {}), ...(ref ? { ref } : {}) });
    const title = h?.item.title?.trim() || c?.title || open?.body.title || taskId;
    // D1055 (hel, 2026-12-16): a round an Auto's own clock opened was started by no one's message:
    // it never hangs under the person's latest one (a later round and another Auto's round sat
    // under a message about the first). The partner's own line about it carries it. A round the
    // person asked for (the partner's job) stays under their message; msgSeq 0 is looked at again.
    const ownClock = (!!d.autoRound?.(taskId) && !partnerOpened.has(taskId)) || fromOutside(taskId);
    const start = { key, msgSeq: open && !ownClock ? startMsg(open.seq, c?.persona) : 0, title, taskId };
    starts.set(taskId, start);
    return start;
  }

  /** A task still watching the world after a done report: an open PR, an armed wait, a loop on. */
  function watching(taskId: string): boolean {
    if ((tasks.get(taskId)?.prs ?? []).some((p) => p.state === "open" && !p.letGo)) return true;
    const evs = log.read({ stream: `task:${taskId}`, kinds: ["waiter", "until"], limit: 80 });
    const waiter = new Map<string, string>();
    let until: string | undefined;
    for (const e of evs) {
      if (e.kind === "waiter") {
        const w = e.body as Bodies["waiter"];
        if (w.waiterId) waiter.set(w.waiterId, w.state);
      } else {
        until = (e.body as Bodies["until"]).state;
      }
    }
    if ([...waiter.values()].includes("armed")) return true;
    return until === "on";
  }

  // D677 (lead review): the card says a PR's fact once. `info` (Ducter's own `PR #11230 合并了`) goes
  // when the line already says it for the same PR: the same words, or the line holding them. A line
  // about the same PR that says something else (still open) keeps the newer fact.
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  const prRefs = (s: string) => new Set([...s.matchAll(/#(\d+)/g)].map((m) => m[1]));
  const samePr = (info: string, line: string) => {
    const x = prRefs(info);
    if (!x.size || ![...x].every((n) => prRefs(line).has(n))) return false;
    return norm(line) === norm(info) || norm(line).includes(norm(info));
  };
  const put = (c: SubjectCard, quiet = false): void => {
    if (c.info && c.line && samePr(c.info, c.line)) c = { ...c, info: undefined };
    const prev = byKey.get(c.key);
    for (const [k, v] of byKey) if (k !== c.key && v.taskId && v.taskId === c.taskId) byKey.delete(k);
    byKey.set(c.key, c);
    if (quiet) return;
    const same = prev && prev.msgSeq === c.msgSeq && prev.title === c.title && prev.state === c.state && prev.line === c.line && (prev.progress ?? "") === (c.progress ?? "") && (prev.info ?? "") === (c.info ?? "") && (prev.took ?? 0) === (c.took ?? 0);
    if (same) return;
    // D312: the card lives in the task's own partner's conversation (a second partner's task never lands in the default's).
    const persona = c.taskId ? tasks.get(c.taskId)?.persona : undefined;
    log.append({ stream: channelOf(persona), origin: "system", kind: "subject_card", body: { card: c }, ...(persona ? { persona } : {}) } as never);
  };

  /** The merged PR that is this subject's artifact: its own key first, else the newest merged. */
  function mergedPrOf(taskId: string, key: string): string | undefined {
    const merged = (tasks.get(taskId)?.prs ?? []).filter((p) => p.state === "merged");
    const own = key.startsWith("pr:") ? key.slice(3).toLowerCase() : "";
    const hit = merged.find((p) => p.pr.toLowerCase() === own) ?? [...merged].sort((a, b) => b.at.localeCompare(a.at))[0];
    return hit?.pr;
  }

  /**
   * The card is state, the partner's message is speech (D653 polish): after the result is said, the
   * line is the concrete artifact and facts — the merged PR, else the report's evidence — never the
   * report summary that the partner just said. Before that, the caller keeps the progress gist.
   */
  function resultLine(taskId: string, key: string, r: Bodies["report"]): string {
    const pr = mergedPrOf(taskId, key);
    if (pr) {
      const lang = langOfText(r.summary, tasks.get(taskId)?.title);
      return words(ARTIFACT, lang).merged(pr.slice(pr.lastIndexOf("#") + 1));
    }
    const ev = (r.evidence ?? []).find((e) => e.check !== "missing" && String(e.label ?? "").trim());
    return ev ? subjectLine(ev.label) : "";
  }

  /** How long the work took, from its task's open to the final result; a minute's floor. */
  function tookOf(taskId: string, at: string): number | undefined {
    const opened = tasks.get(taskId)?.openedAt;
    if (!opened) return undefined;
    const ms = Date.parse(at) - Date.parse(opened);
    return ms >= 60_000 ? ms : undefined;
  }

  const cardFor = (taskId: string, at: string, report?: Bodies["report"], byState = false): SubjectCard => {
    const s = startOf(taskId, at);
    const c = tasks.get(taskId);
    const r = report ?? c?.lastReport;
    const w = c ? watching(taskId) : false;
    const prevCard = byKey.get(s.key);
    const owner = prevCard?.taskId ?? taskId;
    let state: SubjectCard["state"] = "working";
    let line = "";
    let took: number | undefined;
    // D712: the person answered the task's question; the task is carrying that answer out. The
    // living card says 在做 and never carries the pre-Go status: the report that asked is answered,
    // not news, so its summary is not drawn (the task's own next report revises the one card).
    if (c?.acting) {
      state = "working";
      line = "";
    } else if (byState && c) {
      switch (c.attention) {
        case "done":
        case "done_claimed":
          state = "done";
          break;
        case "failed":
        case "dropped":
        case "superseded":
          state = "failed";
          break;
        case "needs_you":
        case "blocked":
          state = "waiting";
          break;
        default:
          state = "working";
      }
      // A done or a failure prefers what the task last said; a wait says its own reason; a task back at
      // work (#296) keeps its own reason, never the last round's result line.
      // #363: a task that couldn't carry on (or start) says why (its cant's line), never the question it had asked.
      const said = c.attention === "failed" && c.cant ? undefined : r && ["done", "failed", "needs_input", "blocked"].includes(r.state) ? r.summary : undefined;
      line = subjectLine(
        state === "waiting"
          ? c.reason ?? said ?? ""
          : state === "working"
            ? c.reason ?? (prevCard?.state === "working" ? prevCard.line : "")
            : said ?? c.reason ?? "",
      );
    } else if (r) {
      state = subjectStateOf(r.state);
      // The final result the partner speaks for: the card says the artifact, not its sentence.
      const final = r.state === "done" && !r.direct && !w;
      if (final) {
        line = resultLine(owner, s.key, r);
        took = tookOf(owner, at);
      } else {
        line = subjectLine(r.summary);
        // A done report from a task still watching is not the final result: the card keeps working.
        if (state === "done" && w) state = "working";
      }
    } else if (c) {
      switch (c.attention) {
        case "done":
        case "done_claimed":
          state = "done";
          break;
        case "failed":
          state = "failed";
          break;
        case "needs_you":
        case "blocked":
          state = "waiting";
          break;
        default:
          state = "working";
      }
      line = subjectLine(c.reason ?? "");
    }
    // D1164: the person left it stopped: their own choice, never something that waits for them.
    if (leftStopped(c)) (state = "left"), (line = "");
    // A subject that finished stays finished: a late progress from a helper on the same PR, or a second
    // done, never moves it back (its card is one place, and its result was said once); its fact line and
    // how long it took stay frozen at the result. Only its own task going back to work or waiting
    // reopens it (#296), so the next round's result wakes the partner again.
    const reopened = taskId === owner && (state === "waiting" || state === "left" || (byState && state === "working"));
    if (prevCard?.state === "done" && state !== "failed" && !reopened) {
      state = "done";
      line = prevCard.line || line;
      took = prevCard.took;
    }
    const progress = state === "working" && r?.state === "progress" ? line : undefined;
    return {
      key: s.key,
      // One subject, one place: a helper's card joins the giver's, never moving it to another message.
      msgSeq: prevCard?.msgSeq || s.msgSeq, // D1055: a card with no message yet takes the one found later
      title: s.title,
      state,
      line: line || "",
      ...(progress ? { progress } : {}),
      // D667: an information-only fact stays on the card across reports and a result; the
      // newest one is kept whole (a later fact replaces it, never stacks another line).
      ...(prevCard?.info ? { info: prevCard.info } : {}),
      ...(took ? { took } : {}),
      // The card opens the task that started the subject (a helper never takes the card over).
      taskId: prevCard?.taskId ?? taskId,
      at,
    };
  };

  /**
   * D667 (research/247 Brief A): an information-only fact joins the subject's card. It is a
   * revision of the same card (never a message, never a wake); if the card already says the same
   * fact — D665's artifact line is the merge — nothing is added and nothing is logged.
   */
  const info = (taskId: string, text: string, at?: string): void => {
    const t = String(text ?? "").trim();
    if (!t || !tasks.get(taskId)) return;
    const when = at ?? tasks.get(taskId)?.updatedAt ?? new Date().toISOString();
    const s = startOf(taskId, when);
    const prev = byKey.get(s.key) ?? cardFor(taskId, when);
    if (prev.info === t || prev.line === t) return;
    // The card's result line may already be the same fact in the card's own words (`PR #578 合并了`).
    if (prev.line && (prev.line.includes(t) || t.includes(prev.line))) return;
    put({ ...prev, info: t, at: when });
  };

  // D746: the files each task's reports have shown (by content hash), so the same file said again
  // does not wake the partner again.
  const shown = new Map<string, Set<string>>();
  const showsNew = (r: Bodies["report"]): boolean => !!r.media?.some((m) => !shown.get(r.taskId)?.has(m.id));
  // Only a report that wakes the partner counts its files as shown (a direct done's do not).
  const markShown = (r: Bodies["report"]): void => {
    const seen = shown.get(r.taskId) ?? new Set<string>();
    for (const m of r.media ?? []) seen.add(m.id);
    shown.set(r.taskId, seen);
  };

  const wakeFor = (e: LogEvent): boolean => {
    if (e.kind !== "report") return false;
    const r = e.body as Bodies["report"];
    // D746: files a report shows reach the conversation only under the words of the turn it wakes
    // (D206), so a report that shows a file not shown before wakes: a progress report's first
    // draft, a second result, or one from a task still watching. The same file again does not.
    if (showsNew(r) && !(r.state === "done" && r.direct)) return markShown(r), true;
    if (r.state === "progress") return false;
    if (r.state === "done" && r.direct) return false;
    const s = startOf(r.taskId, e.ts);
    const prev = byKey.get(s.key);
    const line = subjectLine(r.summary);
    switch (r.state) {
      case "needs_input":
      case "blocked":
        // A new question always reaches the person; the same one said again does not.
        return !(prev?.state === "waiting" && prev.line === line);
      case "failed":
        return prev?.state !== "failed";
      case "done":
        if (awaited.has(r.taskId)) return true;
        if (watching(r.taskId)) return false;
        return prev?.state !== "done";
      default:
        return false;
    }
  };

  /** #304: withdraw a card that an early open left before it was dropped unstarted. */
  const drop = (taskId: string): void => {
    let key = starts.get(taskId)?.key;
    if (!key) for (const [k, c] of byKey) if (c.taskId === taskId) key = k;
    if (!key) return;
    const c = byKey.get(key);
    if (!c || (c.taskId && c.taskId !== taskId)) return;
    byKey.delete(key);
    const persona = tasks.get(taskId)?.persona;
    log.append({ stream: channelOf(persona), origin: "system", kind: "subject_card", body: { card: c, removed: true }, ...(persona ? { persona } : {}) } as never);
  };

  // D1082: a round of an Auto drawn under the person's message by the race above (an older Log) leaves
  // it, once; only rounds whose open is recent enough to know no job of the partner's took them up.
  const recent = Math.max(0, log.head() - 20_000);
  for (const c of [...byKey.values()]) {
    if (!c.msgSeq || !c.taskId || partnerOpened.has(c.taskId) || !d.autoRound?.(c.taskId)) continue;
    const open = openOf(c.taskId);
    if (!open || open.seq < recent) continue;
    starts.set(c.taskId, { key: c.key, msgSeq: 0, title: c.title, taskId: c.taskId });
    put({ ...c, msgSeq: 0 });
  }
  const onEvent = (e: LogEvent): void => {
    switch (e.kind) {
      case "task_open": {
        const open = e.body as Bodies["task_open"];
        // #304: a streamed head (D120) logs an empty-brief task_open before the call arrives.
        // It is not a task yet: the real (briefed) open or its task_state decides whether one shows.
        if (!open.brief.trim()) break;
        const id = open.taskId;
        const s = startOf(id, e.ts);
        // A retitle says the work in new words; a hand-off's item title stays the subject's.
        if (!handoffOf(id)) s.title = tasks.get(id)?.title || s.title;
        put(cardFor(id, e.ts));
        break;
      }
      case "report": {
        const r = e.body as Bodies["report"];
        pendingWake.set(e.seq, wakeFor(e));
        if (pendingWake.size > 500) pendingWake.delete(pendingWake.keys().next().value!);
        put(cardFor(r.taskId, e.ts, r));
        break;
      }
      case "decision": {
        const b = e.body as Bodies["decision"];
        if (!b.taskId || !tasks.get(b.taskId)) break;
        decisionTask.set(b.decisionId, b.taskId);
        // A question is the subject waiting on the person, even before a report says so.
        put(cardFor(b.taskId, e.ts, { taskId: b.taskId, state: "needs_input", summary: b.question, questions: [], evidence: [] }));
        break;
      }
      case "decision_resolved": {
        const b = e.body as Bodies["decision_resolved"];
        // The question is answered: the card goes back to the task's last words.
        const id = decisionTask.get(b.decisionId);
        if (!id) break;
        decisionTask.delete(b.decisionId);
        put(cardFor(id, e.ts));
        break;
      }
      case "ack": {
        const b = e.body as Bodies["ack"];
        ackOf.set(b.jobId, b.replyTo);
        if (ackOf.size > 500) ackOf.delete(ackOf.keys().next().value!);
        break;
      }
      case "job_status": {
        onJob(e);
        // D1082: a job of the partner's that takes up a task already on a card (the person's reply
        // continuing yesterday's work) moves the card under the message it answers, so that message
        // opens the task (hel 2026-12-20: Mem Wrapped stayed under its first message of 12-03).
        const b = e.body as Bodies["job_status"];
        if (e.origin !== "partner" || b.state !== "running" || !b.taskId) break;
        const at = ackOf.get(b.jobId);
        const was = [...byKey.values()].find((c) => c.taskId === b.taskId);
        if (!at || !was || was.msgSeq === at) break;
        const s = starts.get(b.taskId);
        if (s) s.msgSeq = at;
        put({ ...was, msgSeq: at });
        break;
      }
      case "subject_info": {
        const b = e.body as Bodies["subject_info"];
        info(b.taskId, b.text, e.ts);
        break;
      }
      case "task_state": {
        const b = e.body as Bodies["task_state"];
        const c = tasks.get(b.taskId);
        if (!c) break;
        // #304: a dropped early open that never started leaves no card behind.
        if (neverStarted(c)) {
          drop(b.taskId);
          break;
        }
        // The card follows the task's own state (paused, waiting, done) even without a new report.
        put(cardFor(b.taskId, e.ts, undefined, true));
        break;
      }
      case "routine_run": {
        // D1082: a round's task is opened before its run is recorded, so its first card took the
        // person's latest message (hel 2026-12-20: hourly review rounds stacked under a reply about
        // another task). Once the run names the task, a round no job of the partner's took up leaves
        // the message (D1055).
        const r = e.body as { state?: string; taskId?: string };
        if (r.state !== "started" || !r.taskId || partnerOpened.has(r.taskId)) break;
        const s = starts.get(r.taskId);
        if (!s?.msgSeq || !tasks.get(r.taskId)) break;
        s.msgSeq = 0;
        put({ ...cardFor(r.taskId, e.ts), msgSeq: 0 });
        break;
      }
      case "handoff": {
        const h = e.body as HandoffBody;
        // Both ends read the one item's card: a helper's task joins the giver's subject.
        for (const id of [h.from.task, h.taskId]) {
          if (!id) continue;
          const c = tasks.get(id);
          if (!c) continue;
          const s = startOf(id, e.ts);
          const ref = githubRef(h.item.ref);
          const key = subjectKey({ taskId: id, handoffKey: h.key, ...(ref ? { ref } : {}) });
          s.title = h.item.title?.trim() || s.title;
          if (s.key !== key) {
            const old = byKey.get(s.key);
            if (old && old.taskId === id) byKey.delete(s.key);
            s.key = key;
          }
          // D1096: the task opens before its hand-off names it, so its first card took the person's
          // latest message (hel 2026-12-20: a release asked for in Slack sat under words about a letter).
          if (id === h.taskId && s.msgSeq && fromOutside(id)) {
            s.msgSeq = 0;
            put({ ...cardFor(id, e.ts), msgSeq: 0 });
          } else put(cardFor(id, e.ts));
        }
        break;
      }
      default:
        break;
    }
  };

  return {
    onEvent,
    shouldWake: (e) => pendingWake.get(e.seq) ?? false,
    cardOf(taskId) {
      const c = tasks.get(taskId);
      if (c && neverStarted(c)) return undefined;
      const s = starts.get(taskId);
      if (s) return byKey.get(s.key);
      if (!c) return undefined;
      return byKey.get(startOf(taskId, c.updatedAt).key);
    },
    cards: () => [...byKey.values()].filter((c) => !(c.taskId && tasks.get(c.taskId) && neverStarted(tasks.get(c.taskId)!))),
    info,
  };
}
