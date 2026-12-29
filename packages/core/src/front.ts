// Ducter in the talk of work with a list (design/work-engine.md §5a). The person's words are on the Log, whole, and
// with whoever is at work before this begins: it is started by that line of the Log and by nothing else, so its
// answer can neither hold them back nor stand in for them. It reads the record as it is at that moment, in a
// session that knows nothing else and can do nothing. Reports, checks and merges never start it.
//
// When it can't answer, the one who builds does, as in any other task: silence is never the outcome.
// A restart in the middle leaves words with no `raw.front` after them: they are answered then.
import type { Bodies, LogEvent, TaskCard, TaskListView } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { plainWords } from "@ducter/protocol/src/marked-note.ts";
import type { AgreedLine } from "@ducter/protocol";
import type { Agreed } from "./agreed.ts";
import type { FrontAnswer, FrontAsk, FrontFacts } from "./front-ask.ts";
import { realClock, type Clock } from "./clock.ts";

/** Longer than this and the one who builds answers. */
export const FRONT_MS = 60_000;
const TALK = 12;
/** Reports it is given: the newest of all who work on it, as many as fit. One left out is one it says it can't see. */
const REPORTS = 60, REPORTS_ROOM = 16_000;
/** One earlier line of the talk, or a report; what the person says now is never cut. */
const LINE = 700;

/** On the Log with Ducter's answer. upTo: the newest of their words it answers. gave: it couldn't, and the builder does. */
export interface FrontMark {
  upTo: number;
  gave?: true;
  asked?: true;
}
export const frontOf = (b: Pick<Bodies["task_event"], "raw">): FrontMark | true | undefined => (b.raw as { front?: FrontMark | true } | undefined)?.front;

export interface Front {
  setAsk(a: FrontAsk | undefined): void;
  /** Ducter answers what is said about this work as a whole. */
  has(taskId: string): boolean;
  /** The builder was asked to answer the person, and hasn't. */
  asked(taskId: string): boolean;
  heardFrom(taskId: string): void;
  /** Whatever is unanswered is answered: at a start. */
  resume(): void;
  idle(): Promise<void>;
  stop(): void;
}

/** The newest that fit, oldest first. */
function fit<T extends { text: string }>(xs: T[]): T[] {
  let room = REPORTS_ROOM, from = xs.length;
  while (from > 0 && (room -= xs[from - 1]!.text.length) >= 0) from--;
  return xs.slice(from);
}
export function createFront(d: {
  log: LogStore;
  tasks: { get(id: string): TaskCard | undefined };
  agreed: Agreed;
  shown: () => string[];
  zone?: () => string;
  list: (taskId: string) => TaskListView | undefined;
  helpers: (taskId: string) => string[];
  /** Their words that aren't on the page, newest first. */
  unread: (taskId: string) => string[];
  /** Ducter's own note to the builder; `opens`: it may start a turn, for the person asked for it. */
  note: (taskId: string, text: string) => Promise<unknown>;
  /** What they said in the main conversation is answered there. */
  conversation: (taskId: string, clientId: string | undefined, text: string, open: boolean) => void;
  clock?: Clock;
}): Front {
  const { log } = d;
  const clock = d.clock ?? realClock;
  let ask: FrontAsk | undefined;
  let stopped = false;
  const busy = new Map<string, Promise<void>>();
  /** By task; read from the Log once, for a builder that was asked before a restart. */
  const waits = new Map<string, boolean>();
  const asked = (taskId: string) => {
    if (!waits.has(taskId)) {
      const f = log.read({ stream: `task:${taskId}`, beforeSeq: log.head() + 1, limit: 50, kinds: ["task_event"], has: ["upTo"] }).map((e) => frontOf(bodyOf(e))).findLast((x) => x && x !== true);
      waits.set(taskId, !!f && f !== true && !!(f.asked || f.gave));
    }
    return waits.get(taskId)!;
  };
  const has = (taskId: string) => !!ask && d.shown().includes(taskId);
  const working = (taskId: string) => d.tasks.get(taskId)?.attention === "working";
  const bodyOf = (e: LogEvent) => e.body as Bodies["task_event"];

  /** Their words that nothing answered yet, oldest first. */
  function open(taskId: string): LogEvent[] {
    const evs = log.read({ stream: `task:${taskId}`, beforeSeq: log.head() + 1, limit: 400, kinds: ["task_event"], has: ["front"] });
    const upTo = evs.reduce((n, e) => ((f) => (f && f !== true ? Math.max(n, f.upTo) : n))(frontOf(bodyOf(e))), 0);
    return evs.filter((e) => frontOf(bodyOf(e)) === true && e.seq > upTo);
  }

  function facts(taskId: string, said: LogEvent[]): FrontFacts {
    const page = d.agreed.view(taskId);
    const list = d.list(taskId)!;
    const now = new Set(said.map((e) => e.seq));
    const first = said[0]!.seq;
    const talk = log.read({ stream: `task:${taskId}`, beforeSeq: first, limit: 400, kinds: ["task_event"] }).flatMap((e): FrontFacts["talk"] => {
      const b = bodyOf(e);
      const f = frontOf(b);
      if (!b.text?.trim()) return [];
      if (b.role === "user" && (b.from === "user" || b.conversation)) return [{ who: "person", at: e.ts, text: plainWords(b.text) }];
      return f && f !== true && b.role === "assistant" ? [{ who: "ducter", at: e.ts, text: b.text }] : [];
    });
    const reports = [taskId, ...d.helpers(taskId)].flatMap((id) => log.read({ stream: `task:${id}`, beforeSeq: log.head() + 1, limit: REPORTS, kinds: ["report"] }).map((e) => ({ at: e.ts, by: id === taskId ? "the one building it" : (d.tasks.get(id)?.title ?? "another"), text: (e.body as Bodies["report"]).summary.slice(0, LINE) })));
    return {
      title: d.tasks.get(taskId)?.title ?? "",
      now: new Date(clock.now()).toISOString(),
      ...(d.zone ? { zone: d.zone() } : {}),
      page: page.lines,
      asks: (page.asks ?? []).map((a) => a.text),
      unread: d.unread(taskId).filter((t) => !said.some((e) => bodyOf(e).text === t)).slice(0, 6).reverse(),
      list,
      ...(page.readers ? { readers: page.readers } : {}),
      reports: fit(reports.sort((a, b) => a.at.localeCompare(b.at)).slice(-REPORTS)),
      talk: talk.filter((t) => t.text).slice(-TALK).map((t) => ({ ...t, text: t.text.length > LINE ? `${t.text.slice(0, LINE)}…` : t.text })),
      said: said.filter((e) => now.has(e.seq)).map((e) => ({ at: e.ts, text: `${bodyOf(e).text ?? ""}${bodyOf(e).media?.length ? `\n(${bodyOf(e).media!.length} picture(s) or file(s) came with it, which you can't see; the one building it can.)` : ""}` })),
      working: working(taskId),
    };
  }

  const soon = (p: Promise<FrontAnswer>) =>
    new Promise<FrontAnswer>((res, rej) => {
      const t = clock.setTimeout(() => rej(new Error("no answer in time")), FRONT_MS);
      p.then(res, rej).finally(() => clock.clearTimeout(t));
    });

  async function answer(taskId: string) {
    const said = open(taskId);
    if (!said.length || !ask || !d.list(taskId)) return false;
    const f = facts(taskId, said);
    let r: FrontAnswer | undefined;
    try {
      r = await soon(ask(f));
    } catch (err) {
      console.warn(`[front] ${taskId}: the one building it answers: ${(err as Error).message}`);
    }
    if (stopped) return false; // still unanswered on the Log: the next start does it
    const mark: FrontMark = { upTo: said.at(-1)!.seq, ...(r ? {} : { gave: true as const }), ...(r?.ask ? { asked: true as const } : {}) };
    const persona = d.tasks.get(taskId)?.persona;
    log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_event", body: { taskId, role: r ? "assistant" : "system", from: "ducter", ...(r ? { text: r.answer } : {}), raw: { front: mark } }, ...(persona ? { persona } : {}) } as never);
    for (const s of r?.suggest ?? []) d.agreed.suggest(taskId, { text: s.text, over: s.over.flatMap((n) => f.page[n - 1] ? [(f.page[n - 1] as AgreedLine).id] : []) });
    if (!r || r.ask) waits.set(taskId, true);
    if (r) for (const e of said) if (bodyOf(e).conversation) d.conversation(taskId, bodyOf(e).clientId, r.answer, !!r.ask);
    // Nobody at work when it was asked, or since: their words go first in the turn this opens.
    const note = !r
      ? "(Ducter couldn't answer the user's last words here. Answer them yourself now, briefly and in their language, and do what they ask for.)"
      : r.ask
        ? `(Ducter asks for the user, who reads your answer here: ${r.ask}\nAnswer in the talk, briefly and in their language. Ducter told them: "${r.answer}")`
        : r.work && !working(taskId)
          ? `(The user's words above ask for this to go on, or for something in it. Ducter answered them: "${r.answer}"\nDo what they ask for.)`
          : undefined;
    if (note) await d.note(taskId, note).catch((err) => console.warn(`[front] ${taskId}: ${(err as Error).message}`));
    return true;
  }
  function go(taskId: string) {
    if (busy.has(taskId) || stopped || !ask) return;
    busy.set(
      taskId,
      (async () => {
        await null; // never inside the append that brought their words
        while (!stopped && (await answer(taskId)));
      })()
        .catch((err) => console.warn(`[front] ${taskId}: ${(err as Error).message}`))
        .finally(() => (busy.delete(taskId), !stopped && open(taskId).length && has(taskId) && go(taskId))),
    );
  }
  const off = log.subscribe((e) => {
    if (e.kind !== "task_event") return;
    const b = bodyOf(e);
    if (b.role === "user" && frontOf(b) === true && has(b.taskId)) go(b.taskId);
  });
  const resume = () => {
    for (const id of d.shown()) if (open(id).length) go(id);
  };
  return {
    setAsk: (a) => (ask = a),
    has,
    asked,
    heardFrom: (id) => void waits.set(id, false),
    resume,
    async idle() {
      while (busy.size) await Promise.all(busy.values());
    },
    stop: () => ((stopped = true), off()),
  };
}
