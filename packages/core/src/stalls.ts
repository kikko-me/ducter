// D1164: a task that keeps stopping without saying where it stands (design/self-repair.md).
//
// The stall rule (runner missedReport) nudges once and lets a turn that still didn't report be. What
// opened the next turn then didn't matter: on one home a task's own five-minute rounds opened 114 in a
// day, each stopping the same way, and after two of them nobody was told any more. So code counts the
// stops in a row, from the Log, and the model judges what they mean:
//   first    the partner hears it, as before (mend.ts);
//   second   the partner hears it is the second, and since when;
//   third    the task pauses: nothing Ducter says by itself reaches it, and the person gets one card.
// In a row: with no report, no word of the person's (typed there, answered on a card, or carried by
// the partner in a turn the person's message opened), none of their taps, and no turn that rested on a
// wait of its own in between. The partner's own words don't break the row. Work the partner opened
// again counts on from the task it replaces.
//
// The pause is its card: open, it stands. Leave it stopped keeps it without the card, until the
// person's next word, their tap (Run now, Resume, another agent), or a report. Whatever ends it is one
// `stalls: 0` line on the task, which is also where the next count starts.
import { isAnswer } from "./said-so-far.ts";
import { fill, harnessName, words, type Attention, type Bodies, type LangTag, type LogEvent, type Residency } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { computeBackstory } from "./backstory.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Decisions } from "./decisions.ts";
import { taskStream, type CoreRegistry } from "./registry.ts";

/** Stops in a row that pause it. */
export const STALLS_TO_ASK = 3;
/** A home that went between the third stop and its card asks at its next start, if that was just now. */
const JUST_NOW_MS = 10 * 60_000;
/** Its last words on the card: a line or two. */
const SAID = 120;

const W = {
  zh: {
    q: "「{title}」{what}",
    what: "连着停了 {n} 次，没说做完没有",
    said: "它最后说的是：「{said}」",
    askTo: "{what}。换 {agent} 接着做吗？",
    askAgain: "{what}。让它再试一次吗？",
    goTo: "换 {agent} 接着做",
    goAgain: "再试一次",
    hold: "先停着",
    next: "先停着只停这一轮，下一轮照常跑。",
    pauses: "先停着的话，这个 Auto 也会停下来：它已经连着 3 轮没做成了。",
  },
  en: {
    q: "“{title}” stopped {n} times and never said if it's done",
    what: "Stopped {n} times, never said if it's done",
    said: "The last thing it said: “{said}”",
    askTo: "{what}. Hand it to {agent}?",
    askAgain: "{what}. Let it try once more?",
    goTo: "Hand it to {agent}",
    goAgain: "Try again",
    hold: "Leave it stopped",
    next: "Leaving it stopped ends this round only; the next one runs as usual.",
    pauses: "Leaving it stopped pauses this Auto too: that makes 3 rounds in a row that didn't work.",
  },
};

type Agent = { harness: string; model?: string };
type TaskEvent = Bodies["task_event"];
const rawOf = (e: LogEvent) => ((e.body as TaskEvent).raw ?? {}) as { stall?: boolean; stalls?: number; answer?: boolean; facts?: { lastWords?: string } };

export interface StallRun {
  n: number;
  /** When the first of them ended. */
  since?: string;
}

export interface Stalls {
  /** The turns in a row, up to now, that ended with no report. */
  run(taskId: string): StallRun;
  /** Nothing Ducter says by itself goes to it now. */
  paused(taskId: string): boolean;
  /** The third: it pauses, and the person is asked once. */
  pause(taskId: string, n: number): void;
  /** The person's word about it, or their tap; or a turn that ended as it should, with its report on its way or on a wait of its own: the count starts over, and a pause is over. */
  asked(taskId: string): void;
  onEvent(e: LogEvent): void;
}

/** Finished, cancelled or put away: nothing is asked about it. */
const isOver = (c: { attention: Attention; residency: Residency }) => ["done_claimed", "done", "failed", "dropped", "superseded"].includes(c.attention) || c.residency === "archived";

export function createStalls(o: {
  log: LogStore;
  tasks: CoreRegistry;
  decisions: Pick<Decisions, "get" | "isPending" | "resolution" | "close">;
  lang: () => LangTag;
  clock?: Clock;
  /** Another agent that can take it now (limits.ts), and handing it over. */
  other: (taskId: string) => Promise<Agent | undefined>;
  hand: (taskId: string, to: Agent) => Promise<boolean>;
  /** Words Ducter carries to it for the person. */
  tell: (taskId: string, text: string) => Promise<unknown>;
  /** What waited for it goes now. */
  goOn: (taskId: string) => void;
  /** What leaving it stopped does to the Auto whose round it is: the next round runs, or it was one too many and the Auto rests. */
  leaves?: (taskId: string) => "next" | "pauses" | undefined;
  /** Its Keep rests with it. */
  rest?: (taskId: string) => void;
}): Stalls {
  const { log, tasks, decisions } = o;
  const clock = o.clock ?? realClock;
  /** The card each paused task has, open or left with Leave it stopped. */
  const cards = new Map<string, string>();
  /** Between the third stop and its card (another agent is being looked for). */
  const asking = new Set<string>();

  /** Where a row starts: the task's last report, the person's last word there, or the end of a pause. */
  const startOf = (taskId: string): number => {
    const stream = taskStream(taskId);
    const report = log.read({ stream, kinds: ["report"], limit: 1 })[0]?.seq ?? 0;
    const over = log.read({ stream, kinds: ["task_event"], has: ["stalls"], limit: 20 }).findLast((e) => rawOf(e).stalls === 0)?.seq ?? 0;
    const word = log.read({ stream, kinds: ["task_event"], text: '"role":"user"', limit: 200 }).findLast(personal)?.seq ?? 0;
    return Math.max(report, over, word);
  };
  const personal = (e: LogEvent) => {
    const b = e.body as TaskEvent;
    return b.role === "user" && ((b.from ?? "user") === "user" || isAnswer(rawOf(e)));
  };
  const stopsOf = (taskId: string, after: number) => log.read({ stream: taskStream(taskId), kinds: ["task_event"], has: ["stall"], fromSeq: after + 1, limit: Number.MAX_SAFE_INTEGER }).filter((e) => rawOf(e).stall === true);

  const run = (taskId: string): StallRun => {
    let n = 0;
    let since: string | undefined;
    const seen = new Set<string>();
    for (let id: string | undefined = taskId; id && !seen.has(id) && seen.size < 8; ) {
      seen.add(id);
      const start = startOf(id);
      const stops = stopsOf(id, start);
      n += stops.length;
      since = stops[0]?.ts ?? since;
      if (start) break;
      id = (log.read({ stream: taskStream(id), kinds: ["task_open"], limit: 1 })[0]?.body as Bodies["task_open"] | undefined)?.replaces;
    }
    return { n, ...(since ? { since } : {}) };
  };

  /** Its card's answer that leaves it stopped. */
  const left = (id: string) => ((r) => r?.option === "hold" && r.by === "user")(decisions.resolution(id));
  const paused = (taskId: string) => asking.has(taskId) || ((id) => !!id && (decisions.isPending(id) || left(id)))(cards.get(taskId));

  const over = (taskId: string, wait = false) => {
    log.append({ stream: taskStream(taskId), origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", raw: { stalls: 0 } } });
    const id = cards.get(taskId);
    cards.delete(taskId);
    asking.delete(taskId);
    if (id && decisions.isPending(id)) {
      decisions.close(id);
      const c = tasks.get(taskId);
      if (c?.attention === "needs_you" && !tasks.pendingDecisions(taskId).length) tasks.setState(taskId, c.residency === "hot" ? "working" : "blocked", c.residency);
    }
    if (!wait) o.goOn(taskId);
  };

  async function ask(taskId: string, n: number) {
    const to = await Promise.race([o.other(taskId).catch(() => undefined), new Promise<undefined>((r) => setTimeout(r, 5_000))]);
    const card = tasks.get(taskId);
    // The person spoke to it meanwhile, or it is over.
    if (!asking.has(taskId) || !card || isOver(card)) return void asking.delete(taskId);
    const w = words(W, o.lang());
    const last = stopsOf(taskId, 0).at(-1);
    const said = ((last && rawOf(last).facts?.lastWords) || "").replace(/\s+/g, " ").trim();
    const short = said.length > SAID ? `${said.slice(0, SAID - 1).trimEnd()}…` : said;
    const agent = to ? harnessName(to.harness) : "";
    const what = fill(w.what, { n: String(n) });
    const asks = (what: string) => fill(to ? w.askTo : w.askAgain, { what, agent });
    const leaves = o.leaves?.(taskId);
    const leave = leaves ? w[leaves] : "";
    const lastWords = short ? fill(w.said, { said: short }) : "";
    const backstory = computeBackstory(log, taskId);
    const decisionId = `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const body: Bodies["decision"] = {
      decisionId,
      taskId,
      question: [asks(fill(w.q, { title: card.title, n: String(n), what })), leave, lastWords].filter(Boolean).join("\n\n"),
      goLabel: to ? fill(w.goTo, { agent }) : w.goAgain,
      holdLabel: w.hold,
      defaultOption: "hold",
      reversible: true,
      direct: true, // code's words: nobody relays it
      stalled: { n, ...(to ? { to: { harness: to.harness, ...(to.model ? { model: to.model } : {}) } } : {}), what, ask: asks(what), ...(leave ? { leave } : {}), ...(lastWords ? { said: lastWords } : {}) },
      ...(backstory ? { backstory } : {}),
    };
    log.append({ stream: "channel", origin: "system", kind: "decision", body, ...(card.persona ? { persona: card.persona } : {}) } as never);
    asking.delete(taskId);
    tasks.setState(taskId, "needs_you", card.residency);
  }

  const pause = (taskId: string, n: number) => {
    if (paused(taskId)) return;
    asking.add(taskId);
    void ask(taskId, n).catch((err) => (asking.delete(taskId), console.warn(`[stalls] ${taskId}: ${(err as Error).message}`)));
  };

  /** Go: the agent the card named takes it, with what waited; with none, or when it can't any more, this one goes on. */
  async function go(d: Bodies["decision"]) {
    const taskId = d.taskId!;
    const to = d.stalled!.to;
    if (to && (await o.hand(taskId, to).catch(() => false))) return o.goOn(taskId);
    await o.tell(taskId, `The user saw that you stopped ${d.stalled!.n} times without a report and says: go on. Carry on from where you stopped, and end this turn with report_to_main: done with what shows it, blocked with why, or your question.`);
  }

  for (const e of log.read({ kinds: ["decision"], has: ["stalled"], limit: 500 })) { // every partner's
    const d = e.body as Bodies["decision"];
    if (!d.stalled || !d.taskId) continue;
    if (decisions.isPending(d.decisionId) || (left(d.decisionId) && startOf(d.taskId) < e.seq)) cards.set(d.taskId, d.decisionId);
    else cards.delete(d.taskId);
  }
  queueMicrotask(() => {
    for (const e of log.read({ kinds: ["task_event"], has: ["stall"], lines: true, limit: 20 })) {
      const { taskId } = e.body as TaskEvent;
      if (rawOf(e).stall !== true || clock.now() - Date.parse(e.ts) > JUST_NOW_MS || cards.has(taskId)) continue;
      const { n } = run(taskId);
      if (n >= STALLS_TO_ASK) pause(taskId, n);
    }
  });

  return {
    run,
    paused,
    pause,
    asked: (taskId) => void ((paused(taskId) || run(taskId).n) && over(taskId)),
    onEvent(e) {
      if (e.kind === "decision") {
        const d = e.body as Bodies["decision"];
        if (d.stalled && d.taskId) cards.set(d.taskId, d.decisionId);
        return;
      }
      if (e.kind === "decision_resolved") {
        const r = e.body as Bodies["decision_resolved"];
        const d = decisions.get(r.decisionId);
        if (!d?.stalled || !d.taskId || cards.get(d.taskId) !== r.decisionId) return;
        if (r.option === "hold" && r.by === "user") return o.rest?.(d.taskId);
        over(d.taskId, r.option === "go");
        if (r.option === "go") void go(d).catch((err) => console.warn(`[stalls] ${d.taskId}: ${(err as Error).message}`));
        return;
      }
      const taskId = (e.body as { taskId?: string }).taskId;
      if (!taskId || (!cards.has(taskId) && !asking.has(taskId))) return;
      // Cancelled, or put down as done: nothing is asked about it any more.
      if (e.kind === "task_state") return void (isOver(e.body as Bodies["task_state"]) && over(taskId, true));
      if (e.kind === "report" || e.kind === "body_selected" || (e.kind === "task_event" && personal(e))) over(taskId);
    },
  };
}
