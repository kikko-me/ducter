// D952: what an Auto's rounds read from the Log, kept up to date incrementally.
//
// A Keep's sheet is part of every On hand (keepsDecorate), and On hand is rebuilt for each live
// client after each change. An inbox Auto's sheet walked every task it was handed, and each walk
// read the channel's last 8000 decisions and waits (and the Bridge mail's last 5000) from SQLite
// again: on a big home with a few channel-bound Autos one On hand took seconds, and the event loop
// spent all its time rebuilding it (hel, 0.1.195–0.1.204). Here the channel's decisions and waits
// are grouped by task once and the mail is kept as a window; both catch up from the Log's head
// on the next use (never a second read of what was read), and each task has a version that moves
// when anything its rounds read moved, so a finished task's rounds are worked out once.
import type { Bodies, EventKind, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

/** The channel's decisions and waits read at first use (what taskRounds read on every call before). */
export const SHARED_WINDOW = 8000;
/** The Bridge mail window a helper's arrivals are read from (as before). */
export const MAIL_WINDOW = 5000;

const CATCH_UP_KINDS: EventKind[] = ["decision", "waiter", "report", "task_event", "bridge_msg"];

export interface RoundIndex {
  /** The channel's decisions and waits naming this task, oldest first. */
  shared(taskId: string): LogEvent[];
  /** The channel's newest Bridge mail, oldest first (at most MAIL_WINDOW). */
  mail(): LogEvent[];
  /** Moves whenever anything a task's rounds read moved: its own stream, or the channel's decisions and waits naming it. */
  version(taskId: string): number;
  /** How many events the index has read from the Log so far (tests: work stays incremental). */
  readCount(): number;
}

export function createRoundIndex(log: LogStore, o: { sharedWindow?: number; mailWindow?: number } = {}): RoundIndex {
  const sharedWindow = o.sharedWindow ?? SHARED_WINDOW;
  const mailWindow = o.mailWindow ?? MAIL_WINDOW;
  let at: number | undefined;
  let read = 0;
  const byTask = new Map<string, LogEvent[]>();
  const versions = new Map<string, number>();
  let mailList: LogEvent[] = [];
  const bump = (taskId: string) => versions.set(taskId, (versions.get(taskId) ?? 0) + 1);
  const addShared = (e: LogEvent) => {
    const t = (e.body as { taskId?: string }).taskId;
    if (!t) return;
    const l = byTask.get(t);
    if (l) l.push(e);
    else byTask.set(t, [e]);
    bump(t);
  };
  const take = (e: LogEvent) => {
    if (e.stream === "channel") {
      if (e.kind === "decision" || e.kind === "waiter") addShared(e);
      else if (e.kind === "bridge_msg") mailList.push(e);
    } else if (e.stream.startsWith("task:")) bump(e.stream.slice(5));
  };
  const catchUp = () => {
    if (at === undefined) {
      // First use: the same windows the callers read before, once.
      at = log.head();
      const shared = log.read({ stream: "channel", kinds: ["decision", "waiter"], limit: sharedWindow });
      mailList = log.read({ stream: "channel", kinds: ["bridge_msg"], limit: mailWindow });
      read += shared.length + mailList.length;
      for (const e of shared) addShared(e);
      return;
    }
    const head = log.head();
    if (head <= at) return;
    const fresh = log.read({ fromSeq: at + 1, limit: Number.MAX_SAFE_INTEGER, kinds: CATCH_UP_KINDS });
    read += fresh.length;
    at = head;
    for (const e of fresh) take(e);
    if (mailList.length > mailWindow) mailList = mailList.slice(-mailWindow);
  };
  return {
    shared(taskId) {
      catchUp();
      return byTask.get(taskId) ?? [];
    },
    mail() {
      catchUp();
      return mailList;
    },
    version(taskId) {
      catchUp();
      return versions.get(taskId) ?? 0;
    },
    readCount: () => read,
  };
}

/**
 * D1273: the two marks a task's rounds are made of beside its reports and wakes: its review reports, and each outside
 * thing that ended. Asked of the tasks' own lines (`lines`), which hold both: an Auto's task has tens of thousands of
 * its agent's steps, and going through them for a few marks was most of what a start waited for (hel: 52,000 pages
 * for 2,400 rows, none of them read ahead).
 */
export function roundMarks(log: Pick<LogStore, "read">, taskId: string, limit: number): { reviews: LogEvent[]; settled: LogEvent[] } {
  const q = { stream: `task:${taskId}`, kinds: ["task_event"] as EventKind[], limit, lines: true };
  return {
    reviews: log.read({ ...q, text: "review_report" }).filter((e) => {
      const tool = (e.body as Bodies["task_event"]).tool;
      return !!tool && /(^|__)review_report$/.test(tool.name);
    }),
    settled: log.read({ ...q, has: ["settled"] }).filter((e) => {
      const raw = (e.body as Bodies["task_event"]).raw as { settled?: { text?: string } } | undefined;
      return !!raw?.settled?.text;
    }),
  };
}
