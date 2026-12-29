// The list a big piece of work is held to (design/one-work.md §13): the things it consists of, each a record of
// its own in the task's Log, whoever does them. Nobody makes it: it is sorted out of what was said and reported,
// in bounded readings of the Log alone, and nothing is sent to a session for it. It appears when readings in a
// row found enough for one, and then stays until the task is over.
//
// What a line proves is code's to say, never the reading's: a thing is closed when another task's report, a
// merged pull request or the person says it is good, and never on the word of the one who made it.
import {
  emptyPieces, enough, foldPieces, isOpen, LIST_READS,
  type Bodies, type LogEvent, type Piece, type PieceChange, type PieceProof, type PiecesEvent, type PiecesRecord,
} from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { realClock, type Clock } from "./clock.ts";
import type { PieceLine, PieceRead, PiecesAsk } from "./pieces-ask.ts";
import type { CoreRegistry } from "./registry.ts";

/** Work with fewer reports than this is never read: nearly every task stays below, and costs nothing. */
export const READ_FROM = 6;
/** Opened again within this long is the same look at it. */
export const VISIT_MS = 30 * 60_000;
/** What one reading holds, in characters, */
export const ROOM = 24_000;
/** and one line of it. */
const LINE = 700;
const THEIRS = 3_000;
/** Readings to catch up with work that was under way: past it, the maker's oldest "still going" reports are left out. */
export const CATCH_UP = 10;
/** Between two readings of the same task, unless the check needs it now. */
export const READ_EVERY_MS = 10 * 60_000;
const SETTLE_MS = 20_000;
const TRIES = 3;
const BACK_OFF_MS = 10 * 60_000;
const ALL = Number.MAX_SAFE_INTEGER;
const OVER = new Set(["done", "dropped", "superseded", "failed"]);

interface Line extends PieceLine {
  seq: number;
  at?: string;
  /** The task that wrote it. */
  by?: string;
  /** Another task's done report: the only one of its lines that can close a thing. */
  good?: boolean;
  /** A maker's "still going": the first left out. */
  going?: boolean;
  pr?: string;
}

export interface Pieces {
  setAsk(a: PiecesAsk | undefined): void;
  of(taskId: string): PiecesRecord;
  /** The work a person sees a list for, and that isn't over. */
  shown(): string[];
  isShown(taskId: string): boolean;
  /** The other tasks that do or check something of it: no work of their own to a person. */
  helpers(taskId: string): string[];
  /** The work this task only helps with, and the things of it that it looked at. */
  under(taskId: string): { taskId: string; pieces: string[] } | undefined;
  /** Reads what is new now, when there is any. Resolves when the record is as true as it can be made. */
  fresh(taskId: string): Promise<void>;
  /** The person: no list for this, or one after all. */
  setList(taskId: string, on: boolean): void;
  /** The person looked at a thing and it is good, or it is to be done again. */
  say(taskId: string, id: string, good: boolean, note?: string): boolean;
  /** Ducter told the one doing the work to go on with it: under way from now, before any report says so. */
  begun(taskId: string, id: string): void;
  /** The person opens it. */
  visit(taskId: string): void;
  /** When they had it open before this time; undefined: never. */
  seen(taskId: string): string | undefined;
  /** The things of a plan the person gave: the list is there at once. */
  give(taskId: string, things: { name: string; done?: string; after?: string[] }[]): void;
  stop(): void;
}

export function createPieces(o: {
  log: LogStore;
  tasks: Pick<CoreRegistry, "get" | "list">;
  clock?: Clock;
  /** The person's words to it that still hold, whoever carried them (said-so-far.ts). */
  said: (taskId: string) => { seq: number; text: string; own: boolean }[];
  /** An Auto's round, a routine: its work has no end to count to. */
  endless?: (taskId: string) => boolean;
}): Pieces {
  const { log, tasks } = o;
  const clock = o.clock ?? realClock;
  let ask: PiecesAsk | undefined;
  let stopped = false;
  const records = new Map<string, PiecesRecord>();
  const reports = new Map<string, number>();
  /** Hand-overs between two tasks, both ways, and who looked at whose pull request: facts, never a title. */
  const with_ = new Map<string, Set<string>>();
  const makes = new Set<string>();
  /** Where each task was first opened: of two that hand things to each other, the elder is the work. */
  const opened = new Map<string, number>();
  const timers = new Map<string, unknown>();
  const readAt = new Map<string, number>();
  const failed = new Map<string, number>();
  const running = new Map<string, Promise<void>>();
  let off = 0;

  const NONE = emptyPieces(); // one and the same, so that "nothing changed meanwhile" holds for a first reading too
  const of = (taskId: string) => records.get(taskId) ?? NONE;
  const live = (taskId: string) => ((c) => !!c && !OVER.has(c.attention) && c.residency !== "archived")(tasks.get(taskId));
  const isShown = (taskId: string) => of(taskId).list === "shown" && live(taskId);
  const pair = (a?: string, b?: string) => {
    if (!a || !b || a === b) return;
    for (const [x, y] of [[a, b], [b, a]] as const) with_.set(x, (with_.get(x) ?? new Set()).add(y));
  };

  /** When the person had it open: this time, and the time before. */
  const visits = new Map<string, { at: string; before?: string }>();
  const take = (e: LogEvent) => {
    if (e.kind === "pieces") {
      const b = e.body as PiecesEvent;
      if (b.seen) return void visits.set(b.taskId, { at: e.ts, ...((v) => (v ? { before: v.at } : {}))(visits.get(b.taskId)) });
      records.set(b.taskId, foldPieces(of(b.taskId), b, e.ts));
    } else if (e.kind === "report") {
      const { taskId } = e.body as Bodies["report"];
      reports.set(taskId, (reports.get(taskId) ?? 0) + 1);
    } else if (e.kind === "bring") {
      const b = e.body as Bodies["bring"];
      if (b.by) pair(b.by.taskId, b.taskId);
    } else if (e.kind === "handoff") {
      const b = e.body as Bodies["handoff"];
      pair(b.from.task, b.taskId);
    } else if (e.kind === "task_open") opened.set((e.body as Bodies["task_open"]).taskId, opened.get((e.body as Bodies["task_open"]).taskId) ?? e.seq);
    else if (e.kind === "pr_merge") makes.add((e.body as Bodies["pr_merge"]).taskId);
  };
  for (const e of log.read({ fromSeq: 0, limit: ALL, kinds: ["pieces", "report", "bring", "handoff", "pr_merge", "task_open"] })) take(e);

  /**
   * A task helps another when they hand things to each other, and the other is the one with the list. With a
   * list, or a merged pull request, of its own it is work by itself, however much the two talk.
   */
  const helpers = (taskId: string) => [...(with_.get(taskId) ?? [])].filter((id) => !of(id).list && !makes.has(id) && tasks.get(id) && !["dropped", "superseded"].includes(tasks.get(id)!.attention));
  /** Its elder it hands things to may still turn out to be the work with the list: until that is read, this one isn't. */
  const waitsFor = (taskId: string) =>
    !of(taskId).list && [...(with_.get(taskId) ?? [])].some((id) => (opened.get(id) ?? 0) < (opened.get(taskId) ?? 0) && live(id) && !o.endless?.(id) && !of(id).list && (reports.get(id) ?? 0) >= READ_FROM && (!of(id).upTo || enough(of(id).pieces)));
  const under = (taskId: string) => {
    for (const id of with_.get(taskId) ?? []) if (isShown(id) && helpers(id).includes(taskId)) return { taskId: id, pieces: of(id).pieces.filter((p) => p.looked.includes(taskId)).map((p) => p.id) };
    return undefined;
  };

  /** What of the Log a reading may see, after `from`, oldest first. */
  function linesOf(taskId: string, from: number): Line[] {
    const own = o.said(taskId).filter((w) => w.seq > from).map((w): Line => ({ seq: w.seq, who: w.own ? "person" : "maker", text: w.own ? w.text.slice(0, THEIRS) : `(passed on) ${w.text.slice(0, THEIRS)}` }));
    const opened = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0];
    const first = opened && opened.seq > from && !own.some((l) => l.seq <= opened.seq) ? [{ seq: opened.seq, who: "maker" as const, text: `(what it was started with) ${(opened.body as Bodies["task_open"]).brief.slice(0, THEIRS)}` }] : [];
    const said = [taskId, ...helpers(taskId)].flatMap((id) =>
      log.read({ stream: `task:${id}`, fromSeq: from + 1, kinds: ["report"], limit: ALL }).map((e): Line => {
        const b = e.body as Bodies["report"];
        const mine = id === taskId;
        return { seq: e.seq, at: e.ts, by: id, who: mine ? "maker" : "other", text: `${b.state}: ${b.summary.slice(0, LINE)}`, ...(!mine && b.state === "done" ? { good: true } : {}), ...(mine && b.state === "progress" ? { going: true } : {}) };
      }),
    );
    const merged = log.read({ stream: `task:${taskId}`, fromSeq: from + 1, kinds: ["pr_merge"], limit: ALL }).flatMap((e): Line[] => {
      const b = e.body as Bodies["pr_merge"];
      return b.state === "merged" ? [{ seq: e.seq, at: e.ts, who: "merged", text: `${b.pr} was merged`, pr: b.pr }] : [];
    });
    return [...first, ...own, ...said, ...merged].sort((a, b) => a.seq - b.seq);
  }

  /** At most CATCH_UP readings' worth: every word of theirs, every result and every check stay, "still going" goes first, oldest first. */
  function fit(lines: Line[]): Line[] {
    let over = lines.reduce((n, l) => n + l.text.length + 30, 0) - ROOM * CATCH_UP;
    if (over <= 0) return lines;
    const cut = new Set<Line>();
    for (const pass of [(l: Line) => !!l.going, (l: Line) => l.who === "maker", (l: Line) => l.who === "other"])
      for (const l of lines) if (over > 0 && !cut.has(l) && pass(l)) (cut.add(l), (over -= l.text.length + 30));
    return lines.filter((l) => !cut.has(l));
  }
  const next = (lines: Line[]): Line[] => {
    let room = ROOM;
    const n = lines.findIndex((l, i) => (room -= l.text.length + 30) < 0 && i > 0);
    return n < 0 ? lines : lines.slice(0, n);
  };

  /** What a reading may change, held to what its lines are. */
  function changes(r: PiecesRecord, read: PieceRead[], lines: Line[]): PieceChange[] {
    let n = r.pieces.length;
    const flat = (t: string) => t.toLowerCase().replace(/[\s\p{P}]+/gu, "");
    const named = new Map(r.pieces.map((p) => [flat(p.name), p.id]));
    const out: { c: PieceChange; after?: string[] }[] = [];
    for (const x of read) {
      const had: Piece | undefined = x.n ? r.pieces[x.n - 1] : r.pieces.find((p) => flat(p.name) === flat(x.name!));
      if (!had && named.has(flat(x.name!))) continue; // twice in one answer
      const id = had?.id ?? `p${++n}`;
      if (x.name) named.set(flat(x.name), id);
      const see = x.see.map((i) => lines[i - 1]!);
      const c: PieceChange = { id, ...(!had || x.name ? (x.name ? { name: x.name } : {}) : {}), ...(x.done ? { done: x.done } : {}), ...(x.note ? { note: x.note } : {}) };
      const looked = [...new Set(see.flatMap((l) => (l.who === "other" && l.by ? [l.by] : [])))];
      if (looked.length) c.looked = looked;
      const heard = see.flatMap((l) => l.at ?? []).sort().at(-1);
      if (heard) c.heard = heard;
      const worked = see.flatMap((l) => (l.who === "maker" && l.at) || []).sort().at(-1);
      if (worked) c.worked = worked;
      const theirs = see.some((l) => l.who === "person");
      if (x.state === "checked" || x.state === "made") {
        const proof = proofOf(see);
        // Said to be checked by nobody a line names: it is made, and nobody has looked.
        if (x.state === "checked" && proof && had?.state !== "closed") Object.assign(c, { state: "closed", proof });
        else if (had?.state !== "closed") c.state = "made";
      } else if (x.state && !(had && !isOpen(had) && !theirs && !broken(had, x.state, see))) c.state = x.state === "gone" && !theirs ? had?.state ?? "open" : x.state;
      // Said of a thing that stays closed, a note would stand under its tick and say something else.
      if (had?.state === "closed" && !c.state) delete c.note;
      if (c.state && c.state !== "closed") {
        // Only whether it is finished can be unsure: begun and not finished is no doubt.
        const told = (!!x.unsure && (c.state === "made" || c.state === "failed")) || (c.state !== "open" && !see.length);
        if (told !== !!had?.unsure) c.unsure = told;
      }
      out.push({ c, ...(x.after ? { after: x.after } : {}) });
    }
    return out.flatMap(({ c, after }) => {
      const ids = after?.flatMap((name) => named.get(flat(name)) ?? []).filter((id) => id !== c.id);
      const all = { ...c, ...(ids?.length ? { after: ids } : {}) };
      return Object.keys(all).length > 1 ? [all] : [];
    });
  }
  /** Closed or let go stays so until the person says otherwise, or something newer than its proof finds it broken:
   *  for what the person saw themself, only somebody else's look. Its maker going on with it proves nothing. */
  const broken = (p: Piece, state: PieceRead["state"], see: Line[]) =>
    p.state === "closed" && (state === "failed" || state === "doing") && see.some((l) => (p.proof?.seq === undefined ? (l.at ?? "") > (p.closedAt ?? "") : l.seq > p.proof.seq) && (l.who === "other" || (state === "failed" && l.who === "maker" && p.proof?.kind !== "person")));
  const proofOf = (see: Line[]): PieceProof | undefined => {
    const other = see.findLast((l) => l.good);
    if (other) return { kind: "check", seq: other.seq, by: other.by! };
    const merged = see.findLast((l) => l.who === "merged");
    if (merged) return { kind: "merged", seq: merged.seq, pr: merged.pr! };
    const person = see.findLast((l) => l.who === "person");
    return person && { kind: "person", seq: person.seq };
  };

  const write = (b: PiecesEvent, origin: "system" | "user" = "system") => {
    const r = of(b.taskId);
    const all = foldPieces(r, b, new Date(clock.now()).toISOString()).pieces;
    const grew = r.list === "shown" ? all.slice(r.pieces.length).map((p) => p.name) : [];
    if (grew.length) b = { ...b, grew };
    const back = r.list === "shown" ? r.pieces.flatMap((p, i) => (p.state === "closed" && isOpen(all[i]!) ? [p.name] : [])) : [];
    if (back.length) b = { ...b, back };
    if (b.list === "shown") b = { ...b, n: all.filter((p) => p.state !== "gone").length };
    const c = tasks.get(b.taskId);
    log.append({ stream: `task:${b.taskId}`, origin, kind: "pieces", body: b, ...(c?.persona ? { persona: c.persona } : {}) } as never);
    return b;
  };

  const worth = (taskId: string) => {
    const r = of(taskId);
    return live(taskId) && r.list !== "off" && !o.endless?.(taskId) && !under(taskId) && !waitsFor(taskId) && (r.list === "shown" || (reports.get(taskId) ?? 0) >= READ_FROM);
  };

  /** One reading after another until nothing is new. A failed one leaves the record as it was. */
  async function readAll(taskId: string): Promise<void> {
    let left = fit(linesOf(taskId, of(taskId).upTo));
    /** Read once and there is enough for a list: the same lines once more, or work that has stopped would never get one. */
    let twice = false;
    while (left.length && ask && !stopped && worth(taskId)) {
      const r = of(taskId);
      const lines = next(left);
      let read: PieceRead[];
      try {
        read = await ask({ title: tasks.get(taskId)?.title ?? "", list: r.pieces.map((p) => ({ name: p.name, done: p.done, state: p.state, ...(p.unsure ? { unsure: true as const } : {}) })), lines });
      } catch (err) {
        const n = (failed.get(taskId) ?? 0) + 1;
        failed.set(taskId, n);
        off = clock.now() + BACK_OFF_MS;
        console.warn(`[pieces] ${taskId}: could not be read (${n}): ${(err as Error).message}`);
        if (n % TRIES) return void plan(taskId, BACK_OFF_MS);
        read = []; // these lines can't be read: what comes after them can
      }
      if (stopped || !live(taskId) || of(taskId) !== r) return void plan(taskId, SETTLE_MS); // the person changed the list meanwhile: read against that
      if (read.length) failed.delete(taskId);
      const upTo = lines.length === left.length ? lines.at(-1)!.seq : left[lines.length]!.seq - 1;
      const c = changes(r, read, lines);
      const e = write({ taskId, by: "read", upTo, changes: c });
      // Their words changed something on it: the talk says that it is noted, and on what.
      const told = r.list === "shown" ? read.flatMap((x) => (x.n && (x.note || x.state === "open" || x.done) && x.see.some((i) => lines[i - 1]?.who === "person") ? r.pieces[x.n - 1]! : [])) : [];
      const theirs = told.filter((p) => c.some((x) => x.id === p.id && (x.note || x.done || (x.state && x.state !== "closed" && x.state !== "gone"))) && !e.back?.includes(p.name)).map((p) => p.name);
      if (theirs.length) write({ taskId, by: "read", changes: [], theirs });
      const now = of(taskId);
      if (!now.list && now.ripe >= LIST_READS && enough(now.pieces)) write({ taskId, by: "ducter", changes: [], list: "shown" });
      left = left.slice(lines.length);
      if (!left.length && !twice && !now.list && enough(now.pieces)) (twice = true), (left = lines);
    }
  }
  /** One task at a time for the whole home. */
  let line: Promise<unknown> = Promise.resolve();
  function fresh(taskId: string): Promise<void> {
    const now = running.get(taskId);
    if (now) return now;
    if (!ask || clock.now() < off || !worth(taskId)) return Promise.resolve();
    clock.clearTimeout(timers.get(taskId));
    timers.delete(taskId);
    readAt.set(taskId, clock.now());
    const got = line.then(() => readAll(taskId)).catch((err) => console.warn(`[pieces] ${taskId}: ${(err as Error).message}`)).finally(() => running.delete(taskId));
    running.set(taskId, got);
    line = got;
    return got;
  }
  function plan(taskId: string, ms: number) {
    if (stopped || !ask || timers.has(taskId)) return;
    const t = clock.setTimeout(() => (timers.delete(taskId), clock.now() < off ? plan(taskId, off - clock.now()) : void fresh(taskId)), ms);
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, t);
  }
  const soon = (taskId: string) => worth(taskId) && plan(taskId, Math.max(SETTLE_MS, (readAt.get(taskId) ?? -READ_EVERY_MS) + READ_EVERY_MS - clock.now()));

  const unsubscribe = log.subscribe((e) => {
    take(e);
    if (e.kind === "report") {
      const { taskId } = e.body as Bodies["report"];
      soon(under(taskId)?.taskId ?? taskId);
    } else if (e.kind === "said_read" || e.kind === "pr_merge") soon((e.body as { taskId: string }).taskId);
  });

  return {
    setAsk(a) {
      const first = !ask && !!a;
      ask = a;
      // What came while this home was down, or before it could read.
      if (first) for (const c of tasks.list()) if (worth(c.taskId)) plan(c.taskId, SETTLE_MS);
    },
    of,
    shown: () => [...records.keys()].filter(isShown),
    isShown,
    helpers,
    under,
    fresh,
    setList(taskId, on) {
      if (of(taskId).list === (on ? "shown" : "off")) return;
      write({ taskId, by: "person", changes: [], list: on ? "shown" : "off" }, "user");
    },
    say(taskId, id, good, note) {
      const p = of(taskId).pieces.find((x) => x.id === id);
      if (!p || (good ? p.state === "closed" : p.state === "open")) return false;
      write({ taskId, by: "person", changes: [{ id, state: good ? "closed" : "open", ...(good ? { proof: { kind: "person" } } : {}), ...(note ? { note } : {}) }] }, "user");
      return true;
    },
    seen: (taskId) => visits.get(taskId)?.before,
    visit(taskId) {
      if (!isShown(taskId) || clock.now() - (Date.parse(visits.get(taskId)?.at ?? "") || 0) < VISIT_MS) return;
      const c = tasks.get(taskId);
      log.append({ stream: `task:${taskId}`, origin: "user", kind: "pieces", body: { taskId, by: "person", changes: [], seen: true }, ...(c?.persona ? { persona: c.persona } : {}) } as never);
    },
    begun(taskId, id) {
      const p = of(taskId).pieces.find((x) => x.id === id);
      if (p && isOpen(p)) write({ taskId, by: "ducter", changes: [{ id, heard: new Date(clock.now()).toISOString(), worked: new Date(clock.now()).toISOString(), ...(p.state === "open" || p.state === "failed" ? { state: "doing" } : {}) }] });
    },
    give(taskId, things) {
      const r = of(taskId);
      const ids = new Map(r.pieces.map((p) => [p.name, p.id]));
      let n = r.pieces.length;
      for (const t of things) if (!ids.has(t.name)) ids.set(t.name, `p${++n}`);
      write({ taskId, by: "person", list: "shown", changes: things.map((t) => ({ id: ids.get(t.name)!, name: t.name, ...(t.done ? { done: t.done } : {}), after: (t.after ?? []).flatMap((a) => ids.get(a) ?? []) })) }, "user");
    },
    stop() {
      stopped = true;
      unsubscribe();
      for (const t of timers.values()) clock.clearTimeout(t);
    },
  };
}
