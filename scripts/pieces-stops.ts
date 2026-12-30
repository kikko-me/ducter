// Each time a big piece of work stood, who went on with it, and what the check (piece-check.ts) would have done
// about it: for scripts/pieces-replay.ts. How to read it: design/one-work.md §21.
//
// What happened is taken from the home's own record alone: when a turn began and ended, the button's stops, who sent
// what, where the pull requests stand. Never from the reading whose worth is in question: a "stop here" it missed
// would count as no mistake. What only a person can judge is put up for reading instead.
import type { LogEvent } from "@ducter/protocol";
import { readMarks } from "@ducter/protocol/src/marked-note.ts";
import { createStands } from "@ducter/protocol/src/stands.ts";
import { causeOf, isTheirs, isTurnCause } from "@ducter/protocol/src/turn-door.ts";
import { atWork } from "../packages/core/src/piece-check.ts";

export interface Row { seq: number; ts: string; stream: string; origin: string; kind: string; body: Record<string, any>; /** Its place in the home's Log, once the two files are one. */ log?: number }
export type Who = "person" | "partner" | "ducter" | "own timer" | "limit reset" | "not said";
/** One time the work stood: from the end of a turn to the next one that began. A restart in between makes it no other. */
export interface Stop {
  taskId: string;
  from: string;
  /** Not there: it still stands. */
  to?: string;
  min: number;
  /** Who started it again. The person's words passed on by the partner are the person's. */
  by?: Who;
  /** It was reported done, or put away, and nobody went on with it. */
  over?: true;
  /** What the check would have done: start it, that long after it stopped, with that thing. */
  told?: { min: number; piece?: string; /** The thing it really went on with is that one. Left out: nobody said what it was on. */ same?: boolean };
  /** Why the check would have left it, where it wouldn't have started it. */
  rest?: string;
  /** It would have asked the person: why. */
  asked?: string;
  /** It would have started it while the button's stop stood. */
  underStop?: true;
  /** It would have started it when it had been reported done, or put away. */
  afterEnd?: true;
  /** It would have started it, and the person's last words came after its last turn began: they may say not to. */
  spoke?: true;
  /** Where its pull requests stood then: every one merged or closed, or one waiting for its merge. */
  prs?: "over" | "merging";
  /** Places in the Log: the end of its turn, and the start of the next. */
  at: [number, number?];
}

const MIN = 60_000;
/** Shorter than this is a restart, or one turn handing over to the next. */
const SHORT = MIN;

/** Who opened a turn, by the record: one rule for "the person", the door's own (turn-door.ts). */
function whoOf(b: Row["body"]): Who {
  const raw = b.raw ?? {};
  const cause = causeOf({ from: b.from, ...(isTurnCause(raw.cause) ? { cause: raw.cause } : {}), ...(raw.answer ? { answer: true } : {}), ...(b.conversation ? { conversation: b.once ? "once" : true } : {}) });
  if (isTheirs(cause) || readMarks(String(b.text ?? ""))?.words.some((w) => !w.earlier)) return "person";
  return b.from === "ducter" || b.from === "runner" ? "ducter" : "partner";
}

export function stopsOf(rows: Row[], taskId: string): Stop[] {
  const began = rows.find((r) => r.kind === "piece_shadow")?.ts ?? "";
  const stands = createStands();
  const out: Stop[] = [];
  const prs = new Map<string, "open" | "over" | "merging">();
  let now: Stop | undefined;
  let working = false;
  let begun = 0;
  let spoke = 0;
  let input: Row | undefined;
  let fired: Row | undefined;
  /** Began, and the words it began with come right after. */
  let unsaid: Stop | undefined;
  const ms = (r: Row) => Date.parse(r.ts);
  const by = (r: Row): Who => (fired && ms(r) - ms(fired) < MIN ? (fired.body.limit ? "limit reset" : "own timer") : input ? whoOf(input.body) : "not said");
  for (const r of rows) {
    const b = r.body;
    if (r.kind === "piece_shadow" && b.taskId === taskId && now) {
      const after = Math.round((ms(r) - Date.parse(now.from)) / MIN);
      if (b.act === "told" && b.why === "stopped" && !now.told) {
        now.told = { min: after, ...(b.piece ? { piece: b.piece } : {}) };
        const s = stands.of(taskId);
        if (s && !s.ended) now.underStop = true;
        if (now.over) now.afterEnd = true;
        if (spoke > begun) now.spoke = true;
        const all = [...prs.values()];
        if (all.includes("merging")) now.prs = "merging";
        else if (all.length && !all.includes("open")) now.prs = "over";
      } else if (b.act === "asked") now.asked = b.why;
      else if (b.act === "rest" || b.act === "over") now.rest = b.rest ?? "over";
      continue;
    }
    if (r.log === undefined) {
      const last = out.at(-1);
      const on = r.kind === "pieces" && b.taskId === taskId && working && last?.told?.piece && last.told.same === undefined ? (b.on as { by: string; id?: string }[] | undefined)?.find((x) => x.by === taskId && x.id) : undefined;
      if (on) last!.told!.same = on.id === last!.told!.piece;
      continue;
    }
    stands.fold(r as unknown as LogEvent);
    if (b.taskId !== taskId) continue;
    if (r.kind === "owned_news") prs.set(b.pr, b.seen?.letGo || ["merged", "closed", "not_ours"].includes(b.seen?.state) ? "over" : "open");
    if (r.kind === "pr_merge") prs.set(b.pr, b.state === "merged" ? "over" : b.state === "waiting" ? "merging" : "open");
    if (r.kind === "waiter" && b.state === "fired") fired = r;
    if (r.kind === "task_event" && b.role === "user") {
      if (whoOf(b) === "person") spoke = r.seq;
      if (unsaid && ms(r) - Date.parse(unsaid.to!) < MIN) unsaid.by = whoOf(b);
      unsaid = undefined;
      input = r;
    }
    if (r.kind !== "task_state") continue;
    const on = atWork(b as never);
    if (on && !working) {
      if (now && ms(r) - Date.parse(now.from) >= SHORT) {
        Object.assign(now, { to: r.ts, min: Math.round((ms(r) - Date.parse(now.from)) / MIN), by: by(r), at: [now.at[0], r.log] });
        if (now.by === "not said") unsaid = now;
        out.push(now);
      }
      now = undefined;
      begun = r.seq;
    } else if (!on && working) {
      now = { taskId, from: r.ts, min: 0, at: [r.log] };
      input = fired = undefined;
    }
    if (!on && now) ["done", "done_claimed", "dropped"].includes(b.attention) ? (now.over = true) : delete now.over;
    working = on;
  }
  if (now) out.push({ ...now, min: Math.round((Date.parse(rows.at(-1)!.ts) - Date.parse(now.from)) / MIN) });
  for (const s of out) if (s.to) delete s.over;
  return out.filter((s) => !began || (s.to ?? "9") >= began);
}

export function sum(stops: Stop[]) {
  const left = stops.filter((x) => !x.over);
  const middle = (xs: number[]) => ((s) => ({ median: s[Math.floor(s.length / 2)] ?? 0, most: s.at(-1) ?? 0, over30: s.filter((x) => x > 30).length, total: s.reduce((a, b) => a + b, 0) }))([...xs].sort((a, b) => a - b));
  const count = (of: (string | undefined)[]) => of.reduce<Record<string, number>>((n, k) => (k ? { ...n, [k]: (n[k] ?? 0) + 1 } : n), {});
  const told = stops.filter((x) => x.told);
  return {
    days: new Set(stops.map((x) => x.from.slice(0, 10))).size,
    stops: left.length,
    stoodMin: middle(left.map((x) => x.min)),
    startedBy: count(left.map((x) => x.by)),
    stillStanding: left.filter((x) => !x.to).length,
    wouldStart: told.length,
    soonerMin: middle(told.flatMap((x) => (x.to ? [Math.max(0, x.min - x.told!.min)] : []))),
    leftLong: count(left.filter((x) => !x.told && x.min > 30).map((x) => x.rest ?? "nothing written")),
    wouldAsk: count(stops.map((x) => x.asked)),
    sameThing: `${told.filter((x) => x.told!.same).length} of ${told.filter((x) => x.told!.same !== undefined).length}`,
    underStop: told.filter((x) => x.underStop).length,
    afterItsEnd: told.filter((x) => x.afterEnd).length,
    prsOver: told.filter((x) => x.prs === "over").length,
    merging: told.filter((x) => x.prs === "merging").length,
    afterTheirWords: told.filter((x) => x.spoke).length,
  };
}

/** `n` of all stops at random, the same ones for the same seed, whatever the check made of them. */
export const sample = (stops: Stop[], n: number, seed = 1): Stop[] =>
  stops.map((s) => ({ s, at: String(Bun.hash(`${s.taskId}${s.from}`, seed)).padStart(20, "0") })).sort((a, b) => a.at.localeCompare(b.at)).slice(0, n).map((x) => x.s);

/** The two files as one: by time, and at the same moment what happened comes before what would be done about it. */
export const joined = (home: Row[], shadow: Row[]): Row[] =>
  [...home.map((r) => ({ r: { ...r, log: r.seq }, o: 0 })), ...shadow.map((r) => ({ r, o: 1 }))].sort((a, b) => a.r.ts.localeCompare(b.r.ts) || a.o - b.o || a.r.seq - b.r.seq).map(({ r }, i) => ({ ...r, seq: i + 1 }));
