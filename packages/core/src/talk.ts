// D1225: the one guard on what two tasks say to each other: a hand-over (pass_on), a report about their pull
// request, a step that is the other's. Two that only answer each other would go on for ever (625 wakes in a day,
// replayed), and a finding must arrive all the same. So nothing is refused: past the third report in a row that only
// answers, or a dozen hand-overs, with nothing made in between, there is a gap before the next one: ten minutes, then half an
// hour each time. What comes meanwhile is gathered (bring-files.ts keeps it, over a restart too). Something made (a commit
// Ducter sees, named or not, a file not handed over before, a part of a goal), or someone's words, and they talk freely
// again; the partner's own word lets them, once.
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { readMarks } from "@ducter/protocol/src/marked-note.ts";
import type { Clock } from "./clock.ts";
import { isAnswer, saidBySomeone } from "./said-so-far.ts";

/** What they report about one pull request: a finding, the answer to it, the answer to that. */
export const ANSWERS_MAX = 3;
/** Hand-overs, whoever sends them: a maker and a tester at real work were 7 or 8 in a busy hour (hel). */
export const MESSAGES_MAX = 12;
/** After a day with not a word between them, what they said before counts no more. */
const FORGET_MS = 24 * 60 * 60_000;
export const GAPS_MS = [10, 30].map((m) => m * 60_000);

interface Pair { answers: number; n: number; late: number; last?: { from: string; at: number }; /** The partner has heard of it. */ heard?: true; /** The partner's own word let them go on, once. */ freed?: true }

export interface Talk {
  /** When the next message from one to the other may go: 0 is now. report: what one reported, no hand-over. */
  due(from: string, to: string, report?: boolean): number;
  /** One went. */
  out(from: string, to: string, held?: boolean): void;
  /** One was kept back: the partner looks at the two, once. */
  kept(from: string, to: string, text: string): void;
  /** It made something others can see: a commit, a part of its goal, a review of it. */
  made(taskId: string): void;
  /** Its newest commit as Ducter just saw it; another than the last time is something made. first: only what was known before a restart. */
  saw(taskId: string, commit: string | undefined, first?: boolean): void;
  /** Two may talk freely again: what was kept for them goes. */
  onFree(f: (a: string, b: string) => void): void;
  stop(): void;
}

export function createTalk(o: { log: LogStore; clock: Clock; persona?: (taskId: string) => string | undefined }): Talk {
  const { log, clock } = o;
  const pairs = new Map<string, Pair>();
  const free: ((a: string, b: string) => void)[] = [];
  const keyOf = (a: string, b: string) => [a, b].sort().join("|");
  const now = (a: string, b: string) => ((p) => (p?.last && clock.now() - p.last.at >= FORGET_MS ? undefined : p))(pairs.get(keyOf(a, b)));
  const answersNow = (p: Pair, from: string) => p.answers + (p.last && p.last.from !== from ? 1 : 0);
  const tight = (p: Pair, from: string, report?: boolean) => (!!report && answersNow(p, from) > ANSWERS_MAX) || p.n >= MESSAGES_MAX;
  /** Kept in the Log only while they are held back, which is seldom: a restart is no way round it. */
  const note = (from: string, to: string, pair: Pair | undefined, stuck?: { from: string; text: string }) =>
    log.append({ ...(o.persona?.(to) ? { persona: o.persona(to) } : {}), stream: `task:${to}`, origin: "system", kind: "task_talk", body: { taskId: to, with: from, ...(pair ? { pair: { ...pair } } : {}), ...(stuck ? { stuck } : {}) } } as never);
  for (const e of log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["task_talk"] })) {
    const b = e.body as Bodies["task_talk"];
    b.pair ? pairs.set(keyOf(b.taskId, b.with), { ...b.pair }) : pairs.delete(keyOf(b.taskId, b.with));
  }

  const made = (taskId: string) => {
    for (const [key, p] of [...pairs]) {
      const [a, b] = key.split("|") as [string, string];
      if (a !== taskId && b !== taskId) continue;
      pairs.delete(key);
      if (p.late || p.heard || p.freed) note(a, b, undefined);
      for (const f of free) f(a, b);
    }
  };
  /** The partner looked at the two and said something to one: they go on, once, until something is made. */
  const partnerSaid = (taskId: string) => {
    for (const [key, p] of [...pairs]) {
      const [a, b] = key.split("|") as [string, string];
      if ((a !== taskId && b !== taskId) || p.freed || !(p.late || p.heard || p.n >= MESSAGES_MAX)) continue;
      const fresh: Pair = { answers: 1, n: 0, late: 0, freed: true, ...(p.last ? { last: p.last } : {}), ...(p.heard ? { heard: true } : {}) };
      pairs.set(key, fresh);
      note(a, b, fresh);
      for (const f of free) f(a, b);
    }
  };
  const commits = new Map<string, string>();
  const saw = (taskId: string, commit: string | undefined, first?: boolean) => {
    if (!commit) return;
    const had = commits.get(taskId);
    commits.set(taskId, commit);
    if (!first && had !== undefined && had !== commit) made(taskId);
  };
  /** How many parts of its goal were done at its last try. */
  const parts = new Map<string, number>();
  const stop = log.subscribe((e: LogEvent) => {
    if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      if (!saidBySomeone(b)) return;
      const raw = b.raw as { answer?: unknown; whole?: string } | undefined;
      const own = b.from === "user" || isAnswer(raw) || !!readMarks(raw?.whole ?? b.text ?? "")?.words.length;
      return own ? made(b.taskId) : partnerSaid(b.taskId);
    }
    if (e.kind !== "until_try") return;
    const t = e.body as Bodies["until_try"];
    const done = partsDone(t);
    const had = parts.get(t.taskId);
    if (done !== undefined) parts.set(t.taskId, done);
    if (done !== undefined && had !== undefined && done > had) made(t.taskId);
  });

  return {
    due(from, to, report) {
      const p = now(from, to);
      if (!p?.last || !tight(p, from, report)) return 0;
      const at = p.last.at + GAPS_MS[Math.min(p.late, GAPS_MS.length - 1)]!;
      return at <= clock.now() ? 0 : at;
    },
    out(from, to, held) {
      const p = now(from, to) ?? { answers: 1, n: 0, late: 0 };
      Object.assign(p, { answers: answersNow(p, from), n: p.n + 1, last: { from, at: clock.now() }, late: p.late + (held ? 1 : 0) });
      pairs.set(keyOf(from, to), p);
      if (held) note(from, to, p);
    },
    kept(from, to, text) {
      const p = now(from, to);
      if (!p || p.heard || answersNow(p, from) <= ANSWERS_MAX) return;
      p.heard = true;
      note(from, to, p, { from, text: text.replace(/\s+/g, " ").slice(0, 400) });
    },
    made,
    saw,
    onFree: (f) => void free.push(f),
    stop,
  };
}

/** Parts of a goal done at a try, as counted there. */
export const partsDone = (t: Bodies["until_try"] | undefined): number | undefined => t?.progress?.done ?? t?.parts?.filter((p) => p.state === "done").length;
