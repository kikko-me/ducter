// D677 (research/249, the author's user-3): a task's result said once. Each report is a result with
// its objects (the PRs with where each stood when it reported, what the branch changed); a report
// whose facts are the ones the result before it gave says nothing new, and a turn Ducter opened (a
// wake, its PR watch, a note) that only said the result again, changing nothing, is a restatement:
// the opened task folds those under one quiet line that opens (「又确认了一次，没有变化」). "The same"
// is decided from structure only (the report's state, each PR's phase and checks, the branch's
// counts), never from the words (principle 21). Pure and language-neutral; the Go port
// (apps/desktop/internal/views/taskresults.go) passes the same cases (fixtures/results.json).
import type { Bodies, LogEvent, OwnedSeen } from "./index.ts";
import { prIdentity } from "./owned.ts";
import { prSaid, type PrPhase } from "./pr-state.ts";
import { promptOf } from "./transcript.ts";
import { stepOf } from "./steps.ts";
import { listSaid } from "./pieces.ts";

/** One PR a result names, where it stood when the task reported. */
export interface ResultPR {
  pr: string;
  /** Unknown when Ducter never looked at it (a PR only the report names). */
  phase?: PrPhase;
  passed?: number;
  total?: number;
}

/** What a report says as objects: its state, its PRs, what its branch changed. */
export interface ResultFacts {
  state: Bodies["report"]["state"];
  prs: ResultPR[];
  files?: number;
  adds?: number;
  dels?: number;
}

/** A run of turns in a row that only restated the result: each turn's opening seq, and its time. */
export interface AgainRun {
  keys: number[];
  times: string[];
}

export interface TaskResults {
  /** Each report's facts, by its seq. */
  facts: Map<number, ResultFacts>;
  /** The reports whose facts are the result's before them. */
  again: Set<number>;
  /** The restating turns, in runs. */
  runs: AgainRun[];
}

const key = (f: ResultFacts) => JSON.stringify([f.state, f.prs.map((p) => [p.pr, p.phase ?? "", p.passed ?? -1, p.total ?? -1]), f.files ?? -1, f.adds ?? -1, f.dels ?? -1]);
const prsKey = (prs: ResultPR[]) => JSON.stringify(prs.map((p) => [p.pr, p.phase ?? "", p.passed ?? -1, p.total ?? -1]));
const ASKS = new Set(["needs_input", "blocked", "failed"]);

export function resultsOf(events: readonly LogEvent[]): TaskResults {
  const facts = new Map<number, ResultFacts>();
  const again = new Set<number>();
  const runs: AgainRun[] = [];
  const seen = new Map<string, OwnedSeen>();
  let harness = "";
  let briefed = false;
  let lastKey: string | undefined;
  let lastPrs: string | undefined;
  let lastNamed: string[] = [];
  // The PRs as Ducter last saw them (open ones it watches, merged or closed): where each stands now.
  const now = (named: string[]): ResultPR[] => {
    const ids = new Set(named);
    for (const [pr, s] of seen) if (s.state !== "not_ours" && !s.letGo) ids.add(pr);
    return [...ids].sort().map((pr) => {
      const s = seen.get(pr);
      if (!s || s.state === "not_ours") return { pr };
      const said = prSaid({ state: s.state === "merged" || s.state === "closed" ? s.state : "open", standing: s.standing });
      return { pr, phase: said.phase, ...(said.checks ? { passed: said.checks.passed, total: said.checks.total } : {}) };
    });
  };
  // The turn under way: whether Ducter opened it, and what makes it more than a restatement.
  /** The task has a list, or gets one: what Ducter opens a turn for is the next thing on it, never the same result once more. */
  let listed = events.some((e) => listSaid(e)?.say === "list"); // also before it came: the reports it was sorted from name different things
  let turn: { seq: number; ts: string; ducter: boolean; loud: boolean; reported: boolean } | undefined;
  let run: AgainRun | undefined;
  // The latest turn, and the turn and state of the latest report: the latest turn folds only when
  // its report is the outcome said above the transcript (D544: else it is what the person reads now).
  let lastTurn = -1;
  let outcomeTurn: number | undefined;
  const close = () => {
    if (run?.keys.length) runs.push(run);
    run = undefined;
  };
  const end = () => {
    if (!turn) return;
    const t = turn;
    turn = undefined;
    lastTurn = t.seq;
    // A turn with no report restates when the PRs stand where the last result left them.
    const quiet = t.ducter && !t.loud && lastKey !== undefined && (t.reported || prsKey(now(lastNamed)) === lastPrs);
    if (!quiet) return close();
    run ??= { keys: [], times: [] };
    run.keys.push(t.seq);
    run.times.push(t.ts);
  };
  for (const ev of events) {
    if (ev.kind === "task_open") {
      const b = ev.body as Bodies["task_open"];
      harness ||= b.harness ?? "";
      if (b.brief?.trim()) {
        if (!briefed) end(), close();
        briefed = true;
      }
      continue;
    }
    if (ev.kind === "pieces") {
      const s = listSaid(ev);
      if (s?.say === "list" || s?.say === "off") listed = s.say === "list";
      if (listed && turn) turn.loud = true;
      continue;
    }
    if (ev.kind === "owned_news") {
      const b = ev.body as Bodies["owned_news"];
      seen.set(prIdentity(b.pr) ?? b.pr, b.seen);
      continue;
    }
    if (ev.kind === "report") {
      const r = ev.body as Bodies["report"];
      const named = (r.evidence ?? []).map((x) => prIdentity(x.ref)).filter((x): x is string => !!x);
      const f: ResultFacts = { state: r.state, prs: now(named), ...(r.branch?.files !== undefined ? { files: r.branch.files } : {}), ...(r.branch?.adds !== undefined ? { adds: r.branch.adds } : {}), ...(r.branch?.dels !== undefined ? { dels: r.branch.dels } : {}) };
      facts.set(ev.seq, f);
      const k = key(f);
      const same = k === lastKey;
      // The same facts after work in its turn (an edit, a review that found a change) are not a restatement.
      if (same && !listed && !turn?.loud) again.add(ev.seq);
      if (turn) {
        turn.reported = true;
        if (!same || ASKS.has(r.state) || r.questions?.length) turn.loud = true;
      }
      outcomeTurn = r.state === "progress" ? undefined : turn?.seq;
      lastKey = k;
      lastPrs = prsKey(f.prs);
      lastNamed = named;
      continue;
    }
    if (ev.kind !== "task_event") continue;
    const p = promptOf(ev, briefed);
    if (p) {
      end();
      turn = { seq: ev.seq, ts: ev.ts, ducter: p.k === "wake" || p.k === "told" || p.k === "partner", loud: listed, reported: false };
      continue;
    }
    const tool = (ev.body as Bodies["task_event"]).tool;
    // A change made in the turn is work, never a restatement; nor is a review that found a PR changed (D544).
    if (turn && tool && stepOf(harness, tool).kind === "edited") turn.loud = true;
    if (turn && tool && /(^|__)review_report$/.test(tool.name)) {
      const prs = (tool.input as { prs?: { changed?: unknown }[] } | undefined)?.prs;
      if (Array.isArray(prs) && prs.some((x) => x?.changed === true)) turn.loud = true;
    }
  }
  // The turn under way (or the last, which may yet go on) is judged as it stands.
  end();
  if (run?.keys.at(-1) === lastTurn && outcomeTurn !== lastTurn) run.keys.pop(), run.times.pop();
  close();
  return { facts, again, runs };
}
