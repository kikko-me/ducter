// D1220: when each message of theirs to a task is read for what of it holds (holds-ask.ts), and where the
// answer is kept: one `said_read` line in the task's own Log, so a restart, a move and every reader of the
// record (said-so-far.ts) have it, and a run can be replayed. One at a time for all tasks together, a task's
// oldest first: what a message changes is read against the list as it stood, and a home with many tasks
// never opens an agent for each. One that can't be read stays as it was, whole and holding: a wrong answer
// is tried again with the next message, three times in all; an agent that isn't there stops every reading
// until it had time to come back.
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { UnreadableAnswer, type HoldsAsk } from "./holds-ask.ts";
import { OLDER_ROOM, tokensOf, whatHolds, wordId, type SaidWord } from "./said-so-far.ts";

const TRIES = 3;
/** Wrong answers in a row, each to another message, that are the agent's own trouble (it says it is out of allowance, say). */
const IN_A_ROW = 3;
/** Messages from before this start that are read in it: the rest stay whole. */
export const CATCH_UP = 40;
/** Longer is a file somebody pasted: it stays whole on the record, never read. */
const READ_MAX = 60_000;
const BACK_OFF_MS = 60_000;
const BACK_OFF_MAX_MS = 60 * 60_000;

export interface Holds {
  setAsk(a: HoldsAsk | undefined): void;
  /** Its list appeared: its opening and what came before are read now, however much room there is. */
  readAll(taskId: string): void;
  /** Resolves once every message there is of this task was read, or given up on. */
  settled(taskId: string): Promise<void>;
  stop(): void;
}

export function createHolds(o: {
  log: LogStore;
  title: (taskId: string) => string | undefined;
  /** Work with a list. */
  page?: (taskId: string) => boolean;
  /** Tasks under way: one from before this whose words no longer fit is read from its start. Any other is never read. */
  live: () => string[];
  /** What was said to it, newest first (said-so-far.ts). */
  said: (taskId: string) => SaidWord[];
  backOffMs?: number;
}): Holds {
  const { log } = o;
  let ask: HoldsAsk | undefined;
  let stopped = false;
  let caughtUp = 0;
  /** What the Log held at this start: older messages are the past's. */
  const began = log.head();
  const line: string[] = [];
  const waiting = new Map<string, (() => void)[]>();
  const tries = new Map<string, number>();
  /** Messages the agent failed at, with how many were read by then: failing again after others went well, it is the message. */
  const failed = new Map<string, number>();
  let good = 0;
  let run: Promise<void> | undefined;
  let bad = 0;
  let off = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Read before is read again only when it was said again since. What they said to their own agent elsewhere
   * (outside Ducter, in their terminal) is on the record whole, and is read only once that no longer fits.
   */
  function unread(said: SaidWord[]) {
    const all = said.filter((w) => !w.note && !w.keep && !w.held && w.text.length <= READ_MAX && !w.once && !w.pieces);
    return all.some((w) => w.outside) && whatHolds(said).reduce((n, w) => n + tokensOf(w.text), 0) <= OLDER_ROOM ? all.filter((w) => !w.outside) : all;
  }
  const next = (taskId: string, said: SaidWord[]) => unread(said).reverse().find((x) => (tries.get(`${taskId} ${wordId(x.text)}`) ?? 0) < TRIES && ((x.seq > began && !x.outside) || caughtUp < CATCH_UP));

  /** One message of this task. True: there may be more. */
  async function readOne(taskId: string, passed: Set<string>): Promise<boolean> {
    if (!o.live().includes(taskId)) return false;
    const stream = `task:${taskId}`;
    const said = o.said(taskId);
    const w = next(taskId, said.filter((x) => !passed.has(`${taskId} ${wordId(x.text)}`)));
    if (!w) return false;
    if (w.seq <= began || w.outside) caughtUp++;
    const word = wordId(w.text);
    const list = [...said].reverse().filter((x) => x !== w && Date.parse(x.at) <= Date.parse(w.at)).flatMap((x) => (x.pieces ?? []).map((p) => ({ word: wordId(x.text), part: p.part, text: p.text, own: x.own })));
    const last = log.read({ stream, kinds: ["report"], beforeSeq: w.seq, limit: 1 }).at(-1)?.body as Bodies["report"] | undefined;
    try {
      const r = await ask!({ ...(o.page?.(taskId) ? { page: true as const } : {}), title: o.title(taskId) ?? "", ...(last ? { last: last.summary } : {}), list, message: { text: w.text, own: w.own } });
      bad = off = 0;
      good++;
      if (!stopped) log.append({ stream, origin: "system", kind: "said_read", body: { taskId, word, at: w.at, ...r } } as never);
    } catch (err) {
      const answered = err instanceof UnreadableAnswer;
      if (!answered || ++bad >= IN_A_ROW) {
        const key = `${taskId} ${word}`;
        if ((failed.get(key) ?? good) < good) tries.set(key, (tries.get(key) ?? 0) + 1);
        failed.set(key, good);
        rest(taskId, err as Error);
        return true;
      }
      tries.set(`${taskId} ${word}`, (tries.get(`${taskId} ${word}`) ?? 0) + 1);
      passed.add(`${taskId} ${word}`);
      console.warn(`[holds] ${taskId}: a message could not be read and stays whole: ${(err as Error).message}`);
    }
    return true;
  }
  /** Its agent isn't there (or says nothing of use): nobody's message is asked about until later. */
  function rest(taskId: string, err: Error) {
    bad = 0;
    off = Math.min(off ? off * 2 : (o.backOffMs ?? BACK_OFF_MS), BACK_OFF_MAX_MS);
    console.warn(`[holds] ${taskId}: nothing can be read now, so words stay whole; again in ${Math.round(off / 1000)} s: ${err.message}`);
    timer = setTimeout(() => ((timer = undefined), go()), off);
    timer.unref?.();
  }
  /** The line, a message at a time and task by task, until it is empty or the agent is away. */
  function go() {
    if (run || timer || !ask || stopped || !line.length) return;
    run = (async () => {
      await null; // never inside the append that brought the message
      const passed = new Set<string>(); // what got a wrong answer in this pass waits for the next
      while (line.length && !timer && !stopped && ask) {
        const taskId = line.shift()!;
        const more = await readOne(taskId, passed);
        if (more && !stopped) line.includes(taskId) || line.push(taskId);
        else if (!line.includes(taskId)) done(taskId);
      }
      if (timer || stopped) for (const id of [...waiting.keys()]) done(id);
    })()
      .catch((err) => console.warn(`[holds] ${(err as Error).message}`))
      .finally(() => ((run = undefined), go()));
  }
  const done = (taskId: string) => {
    for (const f of waiting.get(taskId) ?? []) f();
    waiting.delete(taskId);
  };
  function read(taskId: string) {
    if (!line.includes(taskId)) line.push(taskId);
    if (!waiting.has(taskId)) waiting.set(taskId, []);
    go();
  }

  const unsubscribe = log.subscribe((e: LogEvent) => {
    if (!ask || e.kind !== "task_event" || e.origin === "import") return;
    const b = e.body as Bodies["task_event"];
    if (b.role !== "user" || !b.text?.trim() || b.once) return;
    if (b.from === "user" || (b.from === "partner" && (b.conversation || (b.raw as { answer?: unknown } | undefined)?.answer === true))) read(b.taskId);
  });

  return {
    setAsk(a) {
      ask = a;
      // Words that weren't read as they came: under way since before this, and more of them than fit.
      if (a) for (const id of o.live()) if (unread(o.said(id)).reduce((n, w) => n + tokensOf(w.text), 0) > OLDER_ROOM / 2) read(id);
    },
    readAll: (taskId) => void (ask && read(taskId)),
    settled: (taskId) => (waiting.has(taskId) && !timer ? new Promise((r) => waiting.get(taskId)!.push(r)) : Promise.resolve()),
    stop: () => ((stopped = true), clearTimeout(timer), unsubscribe()),
  };
}
