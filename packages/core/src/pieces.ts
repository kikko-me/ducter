// The list a big piece of work is held to (design/one-work.md §13): the things it consists of, each a record of
// its own in the task's Log, whoever does them. Nobody makes it: it is sorted out of what was said and reported,
// in bounded readings of the Log alone, and nothing is sent to a session for it. It appears when readings in a
// row found enough for one, and then stays until the task is over.
//
// What a line proves is code's to say, never the reading's: a thing is closed when another task's report, the merge
// of its pull request or the person says it is good, and never on the word of one who made it.
//
// A reading says how far it got (fresh). What the person or a checking task said and nobody has read yet is never
// passed over, however long no reading works: until it is read nothing is finished and no thing is named.
import {
  emptyPieces, enough, fill, foldPieces, isMade, isOpen, LIST_MOST, LIST_READS, TICKS_MOST, words,
  type Bodies, type LangTag, type LogEvent, type Piece, type PieceChange, type PieceProof, type PiecesEvent, type PiecesRecord, type PiecesWill,
} from "@ducter/protocol";
import { prIdentity } from "@ducter/protocol/src/owned.ts";
import { causeOf, isTheirs, isTurnCause } from "@ducter/protocol/src/turn-door.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { isLarge, lastThings } from "@ducter/protocol/src/large-work.ts";
import { realClock, type Clock } from "./clock.ts";
import type { PieceLine, PiecesAsk, PiecesRead } from "./pieces-ask.ts";
import type { CoreRegistry } from "./registry.ts";

/**
 * What makes work large is that it lasts, with things of it still open. This long at work in all, whatever number of
 * turns it took, is more than one sitting: from then on it is read, or what its maker named becomes the list. Nearly
 * every task stays below, is never read and costs nothing (one-work.md §13 has the measured alternatives).
 */
export const LASTS_MS = 30 * 60_000;
/** Before there is a list, a reading also sees this many of the newest things its maker wrote: early work has few reports. */
const WROTE = 12;
/** Opened again within this long is the same look at it. */
export const VISIT_MS = 30 * 60_000;
/** What one reading holds, in characters, */
export const ROOM = 24_000;
/** and one line of it. */
const LINE = 700;
const THEIRS = 3_000;
/** Readings to catch up with work that was under way: past it, the maker's oldest "still going" reports are left out. */
export const CATCH_UP = 4;
/** Between two readings of work with a list, while it goes on. When it stops, what is new is read before anything is done about it. */
export const READ_EVERY_MS = 20 * 60_000;
/** Somebody's words are read this long after the last reading, not each by itself: whoever is at work has them already. */
export const WORDS_EVERY_MS = 10 * 60_000;
/** Readings by the clock in a day, all work together: past it only what the check needs before it acts is read. */
export const READS_DAY = 200;
/** Work without a list is read again when as much came as was read before, and after this many lines at the latest: a task that never gets one costs a few readings. */
export const READ_AGAIN = 30;
const SETTLE_MS = 20_000;
const TRIES = 3;
const BACK_OFF_MS = 10 * 60_000;
const DAY_MS = 24 * 3_600_000;
const ALL = Number.MAX_SAFE_INTEGER;
const OVER = new Set(["done", "dropped", "superseded", "failed"]);

const W = {
  zh: {
    thing: "清单里的「{name}」，做完的标准：{done}",
    asked: "对方要它时说的原话，旧的在前，一字没改（log_read stream \"task:{task}\" fromSeq）。照这些做，也照上面说好的每一条；报告做完之前，把两样都对一遍：",
    gone: "（其中「{said}」已被后来的话代替）",
  },
  en: {
    thing: "On the list, “{name}”. Done when: {done}",
    asked: "What the person said when they asked for it, oldest first, word for word (log_read stream \"task:{task}\" fromSeq). Do it by these and by every line agreed above, and go through both before you report it done:",
    gone: " (of this, “{said}” was replaced by later words)",
  },
};

interface Line extends PieceLine {
  seq: number;
  /** Which stretch of a long message. */
  part?: number;
  at?: string;
  /** When the person said it. */
  spoke?: string;
  /** The task that wrote it. */
  by?: string;
  /** Another task's done report: the only one of its lines that can close a thing. */
  good?: boolean;
  /** A maker's "still going": the first left out. */
  going?: boolean;
  pr?: string;
}
/** The person's will: their own words, or what their partner passed on. */
const theirs = (l: Line) => l.who === "person" || l.who === "partner";
const working = (c?: { attention: string; residency: string }) => c?.attention === "working" && c.residency !== "warm" && c.residency !== "parked";

export interface Pieces {
  setAsk(a: PiecesAsk | undefined): void;
  of(taskId: string): PiecesRecord;
  /** The work a person sees a list for, and that isn't over. */
  shown(): string[];
  isShown(taskId: string): boolean;
  /** It has a list to look at: also when the work is over, until it is put away or taken up again. */
  kept(taskId: string): boolean;
  /** The other tasks that do or check something of it: no work of their own to a person. */
  helpers(taskId: string): string[];
  /** The work this task only helps with, and the things of it that it looked at. */
  under(taskId: string): { taskId: string; pieces: string[] } | undefined;
  /** Reads what is new now, when there is any, and answers with what the person and others said that is still unread. */
  fresh(taskId: string): Promise<{ seq: number; at: string; text: string; theirs: boolean }[]>;
  /** Whether the person or a checking task said something nobody has read yet. */
  unread(taskId: string, /** the person only */ own?: true): boolean;
  /** Whether the person wants it to go on now: the newest of their words, their answer to a card and the Stop button. */
  wants(taskId: string): PiecesWill;
  /** Their answer to its card, at that line of the Log. */
  answer(taskId: string, will: PiecesWill): void;
  /** What is worked on or looked at this moment, as far as somebody said so. */
  now(taskId: string): { id: string; checking?: boolean }[];
  /** Up to this line of the Log somebody ticked something. */
  tickedAt(taskId: string): number;
  /** The person: no list for this, or one after all. */
  setList(taskId: string, on: boolean): void;
  /** The person looked at a thing and it is good, or it is to be done again. */
  say(taskId: string, id: string, good: boolean, note?: string): boolean;
  /** The person takes all that was handed over, in one word. Only when all of it was made: it never lets go of a thing nobody made. */
  allGood(taskId: string): boolean;
  /** The person wants what was not done to be done after all: how many that are. */
  wantRest(taskId: string): number;
  /** A turn Ducter opened for this thing has begun: under way from now, before any report says so. */
  begun(taskId: string, id: string): void;
  /** Given to that task to look at: what it is on from now, before any report says so. */
  /** A thing went to a task of its own: it is the one making it now. */
  hands(taskId: string, id: string, by: string): void;
  looksAt(taskId: string, id: string, by: string): void;
  /** It said itself which thing it is on, by its name on the list. False: no such thing is open there. */
  says(by: string, name: string): boolean;
  /** The person opens it. */
  visit(taskId: string): void;
  /** When they had it open before this time; undefined: never. */
  seen(taskId: string): string | undefined;
  /** What a task is on, or has to read before its word on it counts, each with its own text: its name, when it is done, and the person's words that ask for it, word for word. */
  texts(taskId: string, by: string, lang: LangTag): { id: string; name: string; text: string }[];
  /** The things of a plan the person gave: the list is there at once. */
  give(taskId: string, things: { name: string; done?: string; after?: string[] }[]): void;
  stop(): void;
}

/** What it goes by of all tasks at once: counted from the Log, one line after another. */
interface Known {
  /** Hand-overs between two tasks, both ways, and who looked at whose pull request: facts, never a title. */
  with: Map<string, Set<string>>;
  makes: Set<string>;
  /** Where each task was first opened: of two that hand things to each other, the elder is the work. */
  opened: Map<string, number>;
}
const KNOWN_KINDS = ["bring", "handoff", "pr_merge", "task_open"] as const;
const pair = (k: Known, a?: string, b?: string) => {
  if (!a || !b || a === b) return;
  for (const [x, y] of [[a, b], [b, a]] as const) k.with.set(x, (k.with.get(x) ?? new Set()).add(y));
};
function learn(k: Known, e: LogEvent): void {
  if (e.kind === "bring") {
    const b = e.body as Bodies["bring"];
    if (b.by) pair(k, b.by.taskId, b.taskId);
  } else if (e.kind === "handoff") {
    const b = e.body as Bodies["handoff"];
    pair(k, b.from.task, b.taskId);
  } else if (e.kind === "task_open") {
    const { taskId } = e.body as Bodies["task_open"];
    k.opened.set(taskId, Math.min(k.opened.get(taskId) ?? Infinity, e.seq));
  } else if (e.kind === "pr_merge") k.makes.add((e.body as Bodies["pr_merge"]).taskId);
}
/** Asked after each piece of a long work: something to wait for when everything else goes first . */
export type GiveWay = () => Promise<void> | undefined;
/** At a stretch, on the computer's own clock, and then everything else in the home goes first for a moment: this is about how long the home is held. */
export function giveWay(stretch = 10, pause = 2): GiveWay {
  let from = performance.now();
  return () => (performance.now() - from < stretch ? undefined : new Promise((go) => (setTimeout(() => ((from = performance.now()), go()), pause) as { unref?: () => void }).unref?.()));
}
/** One thing done for each of them, and then the rest: at once, or giving way in between. */
export function eachOf(ids: string[], each: (id: string) => void, giveWay?: GiveWay, then?: () => void): void {
  if (!giveWay) return ids.forEach(each), then?.();
  void (async () => {
    for (const id of ids) {
      each(id);
      await giveWay();
    }
    then?.();
  })().catch((err) => console.warn(`[pieces] ${(err as Error).message}`));
}

export function createPieces(o: {
  log: LogStore;
  tasks: Pick<CoreRegistry, "get" | "list">;
  clock?: Clock;
  /** The person's words to it that still hold, whoever carried them (said-so-far.ts). */
  said: (taskId: string) => { seq: number; at: string; text: string; own: boolean; /** Stretches of it that later words replaced. */ changed?: string[] }[];
  /** What a task's session held at that place in the Log: what it lost in a compaction it holds again once it was given it (agreed.ts). */
  held?: { thing: (by: string, id: string, said: readonly { seq: number }[], seq: number) => boolean; page: (by: string, taskId: string, seq: number) => boolean };
  /** Their own clock, so that "tomorrow" can be told. */
  zone?: () => string | undefined;
  /** Where in the Log they last pressed Stop or paused it, and didn't take that back. */
  stopped?: (taskId: string) => number;
  /** An Auto's round, a routine: its work has no end to count to. */
  endless?: (taskId: string) => boolean;
  giveWay?: GiveWay;
}): Pieces {
  const { log, tasks } = o;
  const clock = o.clock ?? realClock;
  let ask: PiecesAsk | undefined;
  let stopped = false;
  const records = new Map<string, PiecesRecord>();
  const known: Known = { with: new Map(), makes: new Set(), opened: new Map() };
  const { with: with_, makes, opened } = known;
  const timers = new Map<string, { t: unknown; due: number }>();
  const readAt = new Map<string, number>();
  /** Readings that didn't work, in a row, and when to try again. */
  const failed = new Map<string, { n: number; off: number }>();
  const running = new Map<string, Promise<unknown>>();
  const ticked = new Map<string, number>();
  const rested = new Map<string, number>();

  const NONE = emptyPieces(); // one and the same, so that "nothing changed meanwhile" holds for a first reading too
  const of = (taskId: string) => records.get(taskId) ?? NONE;
  /** Done and something on its list open again: it was over, and isn't. */
  const live = (taskId: string) => ((c) => !!c && c.residency !== "archived" && (!OVER.has(c.attention) || (c.attention === "done" && of(taskId).list === "shown" && of(taskId).pieces.some(isOpen))))(tasks.get(taskId));
  const finished = (taskId: string) => of(taskId).list === "shown" && ((c) => c?.attention === "done" && c.residency !== "archived")(tasks.get(taskId));
  const isShown = (taskId: string) => of(taskId).list === "shown" && live(taskId);

  /** How long it was at work, and since when it is now. Of a task, from its own events, the first time somebody asks. */
  const work = new Map<string, { ms: number; since?: number }>();
  const step = (w: { ms: number; since?: number }, e: LogEvent) => {
    const at = Date.parse(e.ts);
    const is = working(e.body as Bodies["task_state"]);
    if (is) w.since ??= at;
    else if (w.since !== undefined) (w.ms += Math.max(0, at - w.since)), delete w.since;
    return w;
  };
  const workOfTask = (taskId: string) => {
    let w = work.get(taskId);
    if (!w) work.set(taskId, (w = log.read({ stream: `task:${taskId}`, kinds: ["task_state"], limit: ALL }).reduce(step, { ms: 0 } as { ms: number; since?: number })));
    return w;
  };
  const workedMs = (taskId: string) => ((w) => w.ms + (w.since === undefined ? 0 : clock.now() - w.since))(workOfTask(taskId));
  const lasts = (taskId: string) => workedMs(taskId) >= LASTS_MS;
  /** Its own names for its things, as it last gave them. */
  const namesOf = (taskId: string) => lastThings(log.read({ stream: `task:${taskId}`, kinds: ["checkpoint"], limit: ALL }));
  /** At work without a list: when it will have lasted. */
  const half = new Map<string, unknown>();

  /** When the person had it open: this time, and the time before. */
  const visits = new Map<string, { at: string; before?: string }>();
  const take = (e: LogEvent) => {
    if (e.kind === "pieces") {
      const b = e.body as PiecesEvent;
      if (b.seen) return void visits.set(b.taskId, { at: e.ts, ...((v) => (v ? { before: v.at } : {}))(visits.get(b.taskId)) });
      records.set(b.taskId, foldPieces(of(b.taskId), b, e.ts));
      for (const x of b.on ?? []) pair(known, b.taskId, x.by); // one it was handed to helps with it, whoever opened it
      for (const c of b.changes) if (c.state === "closed") ticked.set(b.taskId, Math.max(ticked.get(b.taskId) ?? 0, c.proof?.seq ?? e.seq));
    } else learn(known, e);
  };
  for (const e of log.read({ fromSeq: 0, limit: ALL, kinds: ["pieces", ...KNOWN_KINDS] })) take(e);

  /**
   * A task helps another when they hand things to each other, and the other is the one with the list. With a
   * list, or a merged pull request, of its own it is work by itself, however much the two talk.
   */
  const helpers = (taskId: string) => [...(with_.get(taskId) ?? [])].filter((id) => !of(id).list && !makes.has(id) && tasks.get(id) && !["dropped", "superseded"].includes(tasks.get(id)!.attention));
  /** Its elder it hands things to may still turn out to be the work with the list: until that is read, this one isn't. */
  const waitsFor = (taskId: string) =>
    !of(taskId).list && [...(with_.get(taskId) ?? [])].some((id) => (opened.get(id) ?? 0) < (opened.get(taskId) ?? 0) && live(id) && !o.endless?.(id) && !of(id).list && lasts(id) && (!of(id).upTo || enough(of(id).pieces)));
  const workOf = (taskId: string, over = false) => [...(with_.get(taskId) ?? [])].find((id) => (isShown(id) || (over && finished(id))) && helpers(id).includes(taskId));
  const under = (taskId: string) => ((id) => id && { taskId: id, pieces: of(id).pieces.filter((p) => p.looked.includes(taskId)).map((p) => p.id) })(workOf(taskId)) || undefined;

  /** A time as they would say it: their clock, with its offset. */
  const clockOf = (at: string) => {
    const zone = o.zone?.();
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZoneName: "longOffset", ...(zone ? { timeZone: zone } : {}) }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return `${p.weekday} ${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}${p.timeZoneName!.replace("GMT", "") || "Z"}`;
  };
  /** Long words in parts, so that their end is read too. */
  const parts = (text: string) => text.match(new RegExp(`[\\s\\S]{1,${THEIRS}}`, "g")) ?? [];
  /** What of the Log a reading may see, after `from`, oldest first. */
  function linesOf(taskId: string, from: number): Line[] {
    const own = o.said(taskId).filter((w) => w.seq > from).flatMap((w) => parts(w.text).map((text, part): Line => ({ seq: w.seq, part, who: w.own ? "person" : "partner", spoke: w.at, said: clockOf(w.at), text })));
    const opened = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1 })[0];
    const first = opened && opened.seq > from && !own.some((l) => l.seq <= opened.seq) ? [{ seq: opened.seq, who: "maker" as const, text: `(what it was started with) ${(opened.body as Bodies["task_open"]).brief.slice(0, THEIRS)}` }] : [];
    const said = [taskId, ...helpers(taskId)].flatMap((id) =>
      log.read({ stream: `task:${id}`, fromSeq: from + 1, kinds: ["report"], limit: ALL }).flatMap((e): Line[] => {
        const b = e.body as Bodies["report"];
        const mine = id === taskId;
        return (mine ? [b.summary.slice(0, LINE)] : parts(b.summary)).map((text) => ({ seq: e.seq, at: e.ts, by: id, who: mine ? "maker" : "other", text: `${b.state}: ${text}`, ...(!mine && b.state === "done" ? { good: true } : {}), ...(mine && b.state === "progress" ? { going: true } : {}) }));
      }),
    );
    const merged = log.read({ stream: `task:${taskId}`, fromSeq: from + 1, kinds: ["pr_merge"], limit: ALL }).flatMap((e): Line[] => {
      const b = e.body as Bodies["pr_merge"];
      return b.state === "merged" ? [{ seq: e.seq, at: e.ts, who: "merged", text: `${b.pr} was merged`, pr: b.pr }] : [];
    });
    return [...first, ...own, ...said, ...merged].sort((a, b) => a.seq - b.seq);
  }
  /** What it wrote itself, newest last, for a first look at work that has hardly reported. */
  const wrote = (taskId: string, from: number) =>
    log.read({ stream: `task:${taskId}`, kinds: ["task_event"], limit: 400 }).filter((e) => e.seq > from && (e.body as Bodies["task_event"]).role === "assistant" && (e.body as Bodies["task_event"]).text?.trim()).slice(-WROTE)
      .map((e): Line => ({ seq: e.seq, at: e.ts, by: taskId, who: "maker", going: true, text: `progress: ${(e.body as Bodies["task_event"]).text!.slice(0, LINE)}` }));
  /** Never passed over: only the maker's own lines may be. */
  const unread = (taskId: string) => linesOf(taskId, of(taskId).upTo).filter((l) => l.who !== "maker");

  /** At most CATCH_UP readings' worth: only the maker's own lines are left out, "still going" first, oldest first. */
  function fit(lines: Line[]): Line[] {
    let over = lines.reduce((n, l) => n + l.text.length + 30, 0) - ROOM * CATCH_UP;
    if (over <= 0) return lines;
    const cut = new Set<Line>();
    for (const pass of [(l: Line) => !!l.going, (l: Line) => l.who === "maker"])
      for (const l of lines) if (over > 0 && !cut.has(l) && pass(l)) (cut.add(l), (over -= l.text.length + 30));
    return lines.filter((l) => !cut.has(l));
  }
  const some = (lines: Line[]): Line[] => {
    let room = ROOM;
    const n = lines.findIndex((l, i) => (room -= l.text.length + 30) < 0 && i > 0);
    return n < 0 ? lines : lines.slice(0, n);
  };

  const flat = (t: string) => t.toLowerCase().replace(/[\s\p{P}]+/gu, "");
  /** What a reading may change, held to what its lines are. */
  function changes(taskId: string, r: PiecesRecord, { things, go }: PiecesRead, lines: Line[]): Pick<PiecesEvent, "changes" | "on" | "will"> & { asked: Set<string> } {
    let n = r.pieces.length;
    let room = LIST_MOST - r.pieces.filter((p) => p.state !== "gone").length;
    const named = new Map(r.pieces.map((p) => [flat(p.name), p.id]));
    const makers = new Map(r.pieces.map((p) => [p.id, new Set(p.makers)]));
    const out: { c: PieceChange; after?: string[] }[] = [];
    const asked = new Set<string>();
    /** By task: the last line of it that speaks of a thing, and the things it says it is on there. */
    const spoke = new Map<string, { l: Line; ids: Set<string> }>();
    const saidGo = go && lines[go.see - 1];
    const will = saidGo && theirs(saidGo) ? { go: go.on, ...(go.until && !go.on ? { until: go.until } : {}), seq: saidGo.seq, at: saidGo.spoke! } : undefined;
    // Said good along with what was made ("all fine"), a thing nobody made is not in it.
    const yes = new Set(things.filter((x) => x.state === "checked" && x.n && r.pieces[x.n - 1]?.state === "made").flatMap((x) => x.see.map((i) => lines[i - 1]!).filter((l) => l.who === "person")));
    for (const x of things) {
      const had: Piece | undefined = x.n ? r.pieces[x.n - 1] : r.pieces.find((p) => flat(p.name) === flat(x.name!));
      if (!had && named.has(flat(x.name!))) continue; // twice in one answer
      const see = x.see.map((i) => lines[i - 1]!);
      const wished = see.some(theirs);
      if (x.state === "checked" && had && isOpen(had) && had.state !== "made" && see.length > 0 && see.every((l) => yes.has(l))) continue;
      if (had?.state === "gone" && !wished) continue; // they let it go: only they bring it back
      if (!had && !wished && room-- <= 0) continue;
      // Words to stop say how the whole work stands, never how a thing does: what they became would be told to it later.
      const pause = !!will && !will.go && see.length > 0 && see.every((l) => l === saidGo);
      if (pause && had && x.state !== "gone" && x.state !== "open") continue;
      const id = had?.id ?? `p${++n}`;
      // What the person asked for is put another way, or counts as done by less, on their word alone.
      const mine = !had?.theirs || wished;
      if (x.name && mine) named.set(flat(x.name), id);
      const asks = pause ? [] : see.filter((l) => theirs(l) && (!had || x.done || x.note || x.state === "open"));
      const c: PieceChange = { id, ...(x.name && mine ? { name: x.name } : {}), ...(x.done && mine ? { done: x.done } : {}), ...(asks.length ? { said: asks.map((l) => ({ seq: l.seq, part: l.part ?? 0 })) } : {}), ...(asks.length && !had?.theirs ? { theirs: true as const } : {}), ...(x.note && !pause ? { note: x.note } : {}) };
      const looked = [...new Set(see.flatMap((l) => (l.who === "other" && l.by ? [l.by] : [])))];
      if (looked.length) c.looked = looked;
      const heard = see.flatMap((l) => l.at ?? []).sort().at(-1);
      if (heard) c.heard = heard;
      const made = makers.get(id) ?? new Set<string>();
      makers.set(id, made);
      for (const l of see) if (l.by && !made.has(l.by) && (l.who === "maker" ? !!x.now || (x.state && x.state !== "open" && x.state !== "gone") : x.state === "made")) (made.add(l.by), (c.makers = [...(c.makers ?? []), l.by]));
      if (x.pr && see.some((l) => !theirs(l) && l.text.toLowerCase().includes(x.pr!.toLowerCase()))) c.pr = x.pr;
      for (const l of see) if (l.by) {
        const s = spoke.get(l.by);
        if (!s || l.seq > s.l.seq) spoke.set(l.by, { l, ids: new Set(x.now && !l.good ? [id] : []) });
        else if (l.seq === s.l.seq && x.now && !l.good) s.ids.add(id);
      }
      // Its maker went on with what somebody had looked at, or was given to look at.
      const edit = (x.changed || (x.state === "doing" && had && ["made", "closed"].includes(had.state))) && see.findLast((l) => l.who === "maker" && l.by && (had?.state !== "closed" || since(had, l)));
      if (edit) c.changed = edit.at!;
      if (edit && had?.state === "closed") {
        if (had.ticks < TICKS_MOST) c.state = x.state === "doing" ? "doing" : "made";
      } else if (x.state === "checked" || x.state === "made") {
        const proof = proofOf(taskId, see, made, c.pr ?? had?.pr, edit ? edit.seq : 0, c.changed ?? had?.changed);
        // Said to be checked by nobody a line names: it is made, and nobody has looked.
        if (x.state === "checked" && proof && had?.state !== "closed") (Object.assign(c, { state: "closed", proof }), delete c.changed);
        else if (had?.state !== "closed") c.state = "made";
      } else if (x.state && !(had && !isOpen(had) && !wished && !broken(had, x.state, see))) c.state = x.state === "gone" && !wished ? had?.state ?? "open" : x.state;
      if (c.state === "open" && wished) asked.add(id);
      // Said to be finished by a session that no longer had what was asked for: it built from the name (work-engine.md §5). Not before it has read it.
      const maker = c.state === "made" && had && had.state !== "made" ? see.findLast((l) => l.who === "maker" && l.by) : undefined;
      if (maker && o.held && !o.held.thing(maker.by!, id, had!.said ?? [], maker.seq)) Object.assign(c, { state: "doing", owed: maker.by });
      // Looked at by somebody who didn't have the page: a look at the thing alone passes what breaks a rule of all of it.
      const blind = c.state === "made" && x.state === "checked" ? see.findLast((l) => l.good && l.by && !made.has(l.by) && !sawPage(taskId, l)) : undefined;
      if (blind) c.owed = blind.by!;
      // Said of a thing that stays closed, a note would stand under its tick and say something else.
      if (had?.state === "closed" && !c.state) delete c.note;
      if (c.state && c.state !== "closed") {
        // Only whether it is finished can be unsure: begun and not finished is no doubt.
        const told = (!!x.unsure && (c.state === "made" || c.state === "failed")) || (c.state !== "open" && !see.length);
        if (told !== !!had?.unsure) c.unsure = told;
      }
      // Only its maker can say that it can't go on, and only while it isn't done; what the person says of the thing may be what it waited for.
      const waits = x.waits === true && see.some((l) => l.who === "maker") && ["open", "doing", "failed"].includes(c.state ?? had?.state ?? "open") ? true : x.waits === false || asks.length ? false : undefined;
      if (waits !== undefined && waits !== (!!had?.waits && !c.state)) c.waits = waits;
      out.push({ c, ...(x.after ? { after: x.after } : {}) });
    }
    const on = [...spoke].flatMap(([by, { l, ids }]) => (ids.size === 1 ? [{ by, id: [...ids][0]!, at: l.at! }] : r.on[by] ? [{ by, at: l.at! }] : []));
    return {
      asked, ...(will ? { will } : {}), ...(on.length ? { on } : {}),
      changes: out.flatMap(({ c, after }) => {
        const ids = after?.flatMap((name) => named.get(flat(name)) ?? []).filter((id) => id !== c.id);
        const all = { ...c, ...(ids?.length ? { after: ids } : {}) };
        return Object.keys(all).length > 1 ? [all] : [];
      }),
    };
  }
  /** Newer than what ticked it. */
  const since = (p: Piece, l: Line) => (p.proof?.seq === undefined ? (l.at ?? "") >= (p.closedAt ?? "") : l.seq > p.proof.seq);
  /** Closed or let go stays so until the person says otherwise, or something newer than its proof finds it broken:
   *  for what the person saw themself, only somebody else's look. */
  const broken = (p: Piece, state: string, see: Line[]) =>
    p.state === "closed" && (state === "failed" || state === "doing") && see.some((l) => since(p, l) && (l.who === "other" || (state === "failed" && l.who === "maker" && p.proof?.kind !== "person")));
  /**
   * A look counts from a task that made none of it, when somebody else is known to have made it, and when it began
   * after the last change. A merge counts only for the pull request the thing is in.
   */
  const sawPage = (taskId: string, l: Line) => !o.held || o.held.page(l.by!, taskId, l.seq);
  const proofOf = (taskId: string, see: Line[], made: Set<string>, pr: string | undefined, after: number, changed: string | undefined): PieceProof | undefined => {
    const same = (a: string, b: string) => (prIdentity(a) ?? a).toLowerCase() === (prIdentity(b) ?? b).toLowerCase() || (/^#\d+$/.test(a) && (prIdentity(b) ?? b).endsWith(a));
    const other = see.findLast((l) => l.good && l.seq > after && made.size > 0 && !made.has(l.by!) && sawPage(taskId, l) && (!changed || lookBegan(l) >= Date.parse(changed)));
    if (other) return { kind: "check", seq: other.seq, by: other.by! };
    const merged = see.findLast((l) => l.who === "merged" && l.seq > after && pr && same(pr, l.pr!));
    if (merged) return { kind: "merged", seq: merged.seq, pr: merged.pr! };
    const person = see.findLast((l) => l.who === "person" && l.seq > after);
    return person && { kind: "person", seq: person.seq };
  };
  /** When the look that ended with this report began: its turn, or the last it was given meanwhile. */
  const lookBegan = (l: Line): number => {
    let at = 0;
    let on = false;
    for (const e of log.read({ stream: `task:${l.by}`, kinds: ["task_state", "bring", "handoff"], limit: ALL })) {
      if (e.seq > l.seq) break;
      const now: boolean = e.kind === "task_state" ? working(e.body as Bodies["task_state"]) : on;
      if (e.kind !== "task_state" || (now && !on)) at = Date.parse(e.ts);
      on = now;
    }
    return at;
  };

  const write = (b: PiecesEvent, origin: "system" | "user" = "system", asked?: Set<string>) => {
    const r = of(b.taskId);
    const all = foldPieces(r, b, new Date(clock.now()).toISOString()).pieces;
    const grew = r.list === "shown" ? all.slice(r.pieces.length).map((p) => p.name) : [];
    if (grew.length) b = { ...b, grew };
    const shown = r.list === "shown" ? r.pieces : [];
    let changed = shown.filter((p, i) => p.state === "closed" && all[i]!.changed && all[i]!.changed !== p.changed);
    // One line of the talk says one thing: with something else to say, what was changed is simply back.
    if (grew.length || shown.some((p, i) => p.state === "closed" && isOpen(all[i]!) && !changed.includes(p))) changed = [];
    if (changed.length) b = { ...b, changed: changed.map((p) => p.name) };
    const back = shown.filter((p, i) => p.state === "closed" && isOpen(all[i]!) && !changed.includes(p));
    if (back.length) b = { ...b, back: back.map((p) => p.name), ...(origin === "user" || back.every((p) => asked?.has(p.id)) ? { yours: true } : {}) };
    if (b.list === "shown") b = { ...b, n: all.filter((p) => p.state !== "gone").length };
    const c = tasks.get(b.taskId);
    log.append({ stream: `task:${b.taskId}`, origin, kind: "pieces", body: b, ...(c?.persona ? { persona: c.persona } : {}) } as never);
    return b;
  };

  /**
   * The one who does the work says what it consists of, once it has looked: the list is there at once. Its word
   * opens things and calls them otherwise; it ticks none. What it leaves out later falls away while nothing of it is
   * made and the person never asked for it. Nothing here reads what a name means: as many as before, and one in the same
   * place under another name, is that thing renamed; a merge is one that came and those that went.
   */
  function named(taskId: string, names: string[]): void {
    const r = of(taskId);
    if (r.list === "off" || !live(taskId) || o.endless?.(taskId) || under(taskId) || (r.list !== "shown" && !isLarge(names))) return;
    const all = [...new Map(names.map((x) => x.replace(/\s+/g, " ").trim().slice(0, 60).trim()).filter((x) => flat(x)).map((x) => [flat(x), x])).values()];
    const had = r.named ?? [];
    const has = new Set(all.map(flat));
    const there = (id: string) => r.pieces.find((p) => p.id === id)!;
    let n = r.pieces.length;
    let room = LIST_MOST - r.pieces.filter((p) => p.state !== "gone").length;
    const changes: PieceChange[] = [];
    const taken = new Set<string>();
    const now = all.flatMap((name, i): { id: string; name: string }[] => {
      const same = had.find((x) => flat(x.name) === flat(name))?.id ?? r.pieces.find((p) => flat(p.name) === flat(name))?.id;
      const other = !same && had.length === all.length && !has.has(flat(had[i]!.name)) ? had[i]!.id : undefined;
      const id = same ?? other;
      if (id && !taken.has(id)) {
        taken.add(id);
        const p = there(id);
        const back = p.state === "gone" && !p.letGo;
        if (back || (other && !p.theirs)) changes.push({ id, name: p.theirs ? p.name : name, ...(back ? { state: "open" as const } : {}) });
        return [{ id, name }];
      }
      if (id || room-- <= 0) return [];
      changes.push({ id: `p${++n}`, name });
      return [{ id: `p${n}`, name }];
    });
    const old = r.list === "shown" ? new Set(had.map((x) => x.id)) : new Set(r.pieces.map((p) => p.id)); // before there is a list, its word goes before a reading's
    const gone = r.pieces.filter((p) => old.has(p.id) && !taken.has(p.id) && !p.theirs && (p.state === "open" || p.state === "doing"));
    for (const p of gone) changes.push({ id: p.id, state: "gone" });
    if (!changes.length && r.list === "shown" && JSON.stringify(now) === JSON.stringify(had)) return;
    write({ taskId, by: "maker", changes, named: now, ...(r.list ? {} : { list: "shown" as const }) });
    if (r.list && gone.length) write({ taskId, by: "maker", changes: [], dropped: gone.map((p) => p.name) });
    plan(taskId, SETTLE_MS); // what the person said of each, and when each counts as done
  }

  const worth = (taskId: string) => {
    const r = of(taskId);
    return (live(taskId) || (finished(taskId) && unread(taskId).length > 0)) && r.list !== "off" && !o.endless?.(taskId) && !under(taskId) && !waitsFor(taskId) && (r.list === "shown" || lasts(taskId));
  };

  /** One reading after another until nothing is new. A failed one leaves the record, and how far it was read, as it was. */
  async function readAll(taskId: string): Promise<void> {
    let left = fit([...linesOf(taskId, of(taskId).upTo), ...(of(taskId).list ? [] : wrote(taskId, of(taskId).upTo))].sort((a, b) => a.seq - b.seq));
    /** Read once and there is enough for a list: the same lines once more, or work that has stopped would never get one. */
    let twice = false;
    while (left.length && ask && !stopped && worth(taskId)) {
      const r = of(taskId);
      let lines = some(left);
      const read = (ls: Line[]) => ask!({ title: tasks.get(taskId)?.title ?? "", list: r.pieces.map((p) => ({ name: p.name, done: p.done, state: p.state, ...(p.unsure ? { unsure: true as const } : {}), ...(p.waits ? { waits: true as const } : {}) })), lines: ls });
      const n = (failed.get(taskId)?.n ?? 0) + 1;
      let got: PiecesRead;
      try {
        got = await read(lines).catch((err) => {
          // It may be a line of the maker's own that no reading gets through: without those, and they are passed over only when that works.
          const last = lines.at(-1)!.seq;
          const without = n >= TRIES && lines.some((l) => l.who === "maker") ? some(left.filter((l) => l.who !== "maker" || l.seq > last)) : [];
          if (!without.length) throw err;
          lines = without;
          return read(without);
        });
      } catch (err) {
        failed.set(taskId, { n, off: clock.now() + BACK_OFF_MS });
        console.warn(`[pieces] ${taskId}: could not be read (${n}): ${(err as Error).message}`);
        return void plan(taskId, BACK_OFF_MS);
      }
      failed.delete(taskId);
      if (stopped || of(taskId) !== r) return void plan(taskId, SETTLE_MS); // the person changed the list meanwhile: read against that
      left = left.slice(left.indexOf(lines.at(-1)!) + 1);
      const { asked, ...c } = changes(taskId, r, got, lines);
      const e = write({ taskId, by: "read", upTo: left.length ? left[0]!.seq - 1 : lines.at(-1)!.seq, ...c }, "system", asked);
      // Their words changed something on it: the talk says that it is noted, and on what.
      const told = r.list === "shown" ? got.things.flatMap((x) => (x.n && (x.note || x.state === "open" || x.done) && x.see.some((i) => theirs(lines[i - 1]!)) ? r.pieces[x.n - 1]! : [])) : [];
      const noted = told.filter((p) => c.changes.some((x) => x.id === p.id && (x.note || x.done || (x.state && x.state !== "closed" && x.state !== "gone"))) && !e.back?.includes(p.name)).map((p) => p.name);
      const dropped = r.list === "shown" ? r.pieces.filter((p) => isOpen(p) && c.changes.some((x) => x.id === p.id && x.state === "gone")).map((p) => p.name) : [];
      if (dropped.length) write({ taskId, by: "read", changes: [], dropped });
      if (noted.length) write({ taskId, by: "read", changes: [], theirs: noted });
      const now = of(taskId);
      if (!now.list && now.ripe >= LIST_READS && enough(now.pieces)) write({ taskId, by: "ducter", changes: [], list: "shown" });
      if (!left.length && unread(taskId).length) left = fit(linesOf(taskId, now.upTo)); // said while it was reading
      else if (!left.length && !twice && !now.list && enough(now.pieces)) (twice = true), (left = lines);
    }
  }
  /** One task at a time for the whole home. */
  let line: Promise<unknown> = Promise.resolve();
  const leftOf = (taskId: string) => unread(taskId).map((l) => ({ seq: l.seq, at: (l.spoke ?? l.at)!, text: l.text, theirs: theirs(l) }));
  async function fresh(taskId: string) {
    if (!running.has(taskId) && ask && clock.now() >= (failed.get(taskId)?.off ?? 0) && worth(taskId)) {
      clock.clearTimeout(timers.get(taskId)?.t);
      timers.delete(taskId);
      readAt.set(taskId, clock.now());
      behind.delete(taskId);
      line = line.then(o.giveWay).then(() => readAll(taskId)).catch((err) => console.warn(`[pieces] ${taskId}: ${(err as Error).message}`)).finally(() => running.delete(taskId));
      running.set(taskId, line);
    }
    await running.get(taskId);
    return stopped ? [] : leftOf(taskId);
  }
  /** With giveWay: one after another, for all of them come due in the same moment. */
  let turn: Promise<unknown> = Promise.resolve();
  /** When readings were begun by the clock, this last day. */
  const byClock: number[] = [];
  function plan(taskId: string, ms: number) {
    const at = Math.max(clock.now() + ms, failed.get(taskId)?.off ?? 0);
    const had = timers.get(taskId);
    if (stopped || !ask || (had && had.due <= at)) return;
    clock.clearTimeout(had?.t);
    const t = clock.setTimeout(() => {
      timers.delete(taskId);
      while (byClock[0]! < clock.now() - DAY_MS) byClock.shift();
      if (byClock.length >= READS_DAY) return plan(taskId, READ_EVERY_MS);
      byClock.push(clock.now());
      if (o.giveWay) turn = turn.then(o.giveWay).then(() => void fresh(taskId));
      else void fresh(taskId);
    }, at - clock.now());
    (t as { unref?: () => void } | undefined)?.unref?.();
    timers.set(taskId, { t, due: at });
  }
  /** Without a list: how many lines the last reading had behind it. */
  const behind = new Map<string, number>();
  const due = (taskId: string): boolean => {
    if (!worth(taskId)) return false;
    const { list, upTo } = of(taskId);
    if (list || !upTo) return true;
    if (!behind.has(taskId)) behind.set(taskId, linesOf(taskId, 0).filter((l) => l.seq <= upTo).length);
    return linesOf(taskId, upTo).length >= Math.min(behind.get(taskId)!, READ_AGAIN);
  };
  const soon = (taskId: string, every = READ_EVERY_MS) => due(taskId) && plan(taskId, Math.max(SETTLE_MS, (readAt.get(taskId) ?? -every) + every - clock.now()));

  const unsubscribe = log.subscribe((e) => {
    take(e);
    if (e.kind === "report") {
      const { taskId } = e.body as Bodies["report"];
      soon(workOf(taskId, true) ?? taskId);
    } else if (e.kind === "checkpoint") {
      const b = e.body as Bodies["checkpoint"];
      if (b.things?.length && (of(b.taskId).list || lasts(b.taskId))) named(b.taskId, b.things);
    } else if (e.kind === "pr_merge") ((id) => of(id).list && soon(id))((e.body as { taskId: string }).taskId);
    else if (e.kind === "task_state") {
      const b = e.body as Bodies["task_state"];
      if (!working(b)) rested.set(b.taskId, Date.parse(e.ts));
      const w = work.get(b.taskId);
      if (w) step(w, e);
      clock.clearTimeout(half.get(b.taskId));
      half.delete(b.taskId);
      if (of(b.taskId).list || o.endless?.(b.taskId)) return;
      const left = LASTS_MS - workedMs(b.taskId);
      if (working(b)) {
        if (left <= 0) return;
        const t = clock.setTimeout(() => {
          half.delete(b.taskId);
          if (stopped || of(b.taskId).list) return;
          // What its maker named is the list; otherwise it is read what it consists of.
          named(b.taskId, namesOf(b.taskId));
          if (!of(b.taskId).list) soon(b.taskId);
        }, left);
        (t as { unref?: () => void } | undefined)?.unref?.();
        half.set(b.taskId, t);
      } else if (!OVER.has(b.attention) && b.attention !== "done_claimed") named(b.taskId, namesOf(b.taskId)); // it stopped with things of its own naming left: one sitting wasn't enough
    } else if (e.kind === "task_event") {
      // Their words, by whatever door. Whether they want it to stop is read again before the check does anything.
      const b = e.body as Bodies["task_event"];
      const raw = b.raw as { cause?: unknown; answer?: unknown } | undefined;
      if (b.role === "user" && isTheirs(causeOf({ from: b.from, ...(isTurnCause(raw?.cause) ? { cause: raw.cause } : {}), ...(raw?.answer ? { answer: true } : {}), ...(b.conversation ? { conversation: b.once ? "once" : true } : {}) }))) soon(b.taskId, WORDS_EVERY_MS);
    }
  });

  return {
    setAsk(a) {
      const first = !ask && !!a;
      ask = a;
      // What came to work with a list while this home was down. Any other work is read when something happens to it: a
      // start, and the first one of a home that never had a list, reads and wakes nothing that rests.
      if (first) eachOf([...records.keys()].filter((id) => of(id).list), (id) => void (due(id) && plan(id, SETTLE_MS)), o.giveWay);
    },
    of,
    shown: () => [...records.keys()].filter(isShown),
    isShown,
    kept: (taskId) => isShown(taskId) || finished(taskId),
    helpers,
    under,
    fresh,
    unread: (taskId, own) => unread(taskId).some((l) => !own || theirs(l)),
    wants(taskId) {
      const said = of(taskId).will;
      const stop = o.stopped?.(taskId) ?? 0;
      if (stop > (said?.seq ?? 0)) return { go: false, seq: stop, at: "" };
      return said && !said.go && said.until && Date.parse(said.until) <= clock.now() ? { go: true, seq: said.seq, at: said.until } : said ?? { go: true, seq: 0, at: "" };
    },
    answer: (taskId, will) => void write({ taskId, by: "person", changes: [], will }, "user"),
    now(taskId) {
      const r = of(taskId);
      const restedAt = (id: string) => {
        if (!rested.has(id)) rested.set(id, Date.parse(log.read({ stream: `task:${id}`, kinds: ["task_state"], limit: ALL }).findLast((e) => !working(e.body as Bodies["task_state"]))?.ts ?? "") || 0);
        return rested.get(id)!;
      };
      // Said since it last rested: what an earlier turn was on says nothing about this one.
      return [taskId, ...helpers(taskId)].flatMap((id) => {
        const on = r.on[id];
        const p = on && working(tasks.get(id)) && Date.parse(on.at) >= restedAt(id) ? r.pieces.find((x) => x.id === on.id && isOpen(x)) : undefined;
        return p ? [{ id: p.id, ...(id !== taskId && !p.makers.includes(id) ? { checking: true } : {}) }] : [];
      });
    },
    tickedAt: (taskId) => ticked.get(taskId) ?? 0,
    setList(taskId, on) {
      if (of(taskId).list === (on ? "shown" : "off")) return;
      write({ taskId, by: "person", changes: [], list: on ? "shown" : "off" }, "user");
    },
    texts(taskId, by, lang) {
      const r = of(taskId);
      const said = o.said(taskId);
      const w = words(W, lang);
      return r.pieces.flatMap((p) => {
        if (!isOpen(p) || (r.on[by]?.id !== p.id && p.owed !== by)) return [];
        const own = (p.said ?? []).flatMap(({ seq, part }) => {
          const x = said.find((y) => y.seq === seq);
          const text = x && parts(x.text)[part];
          if (!text) return [];
          const gone = x.changed?.filter((t) => text.includes(t)) ?? [];
          return [`- ${clockOf(x.at)} [${seq}]: 「${text}」${gone.length ? fill(w.gone, { said: gone.join(" … ") }) : ""}`];
        });
        return [{ id: p.id, name: p.name, text: [fill(w.thing, { name: p.name, done: p.done || p.name }), ...(own.length ? [fill(w.asked, { task: taskId }), ...own] : [])].join("\n") }];
      });
    },
    say(taskId, id, good, note) {
      const p = of(taskId).pieces.find((x) => x.id === id);
      if (!p || (good ? p.state === "closed" : p.state === "open")) return false;
      write({ taskId, by: "person", changes: [{ id, state: good ? "closed" : "open", ...(good ? { proof: { kind: "person" } } : {}), ...(note ? { note } : {}) }] }, "user");
      return true;
    },
    allGood(taskId) {
      const open = of(taskId).pieces.filter(isOpen);
      if (!open.length || !open.every(isMade)) return false;
      write({ taskId, by: "person", changes: open.map((p) => ({ id: p.id, state: "closed", proof: { kind: "person" } })) }, "user");
      return true;
    },
    wantRest(taskId) {
      const rest = of(taskId).pieces.filter((p) => isOpen(p) && !isMade(p));
      const will = { go: true, seq: log.head(), at: new Date(clock.now()).toISOString() };
      // One it isn't sure about was said to be made: it is open again by their word.
      if (rest.length) write({ taskId, by: "person", changes: rest.map((p) => ({ id: p.id, ...(p.state === "made" ? { state: "open" as const, unsure: false } : {}) })), will }, "user");
      return rest.length;
    },
    seen: (taskId) => visits.get(taskId)?.before,
    visit(taskId) {
      if (!isShown(taskId) || clock.now() - (Date.parse(visits.get(taskId)?.at ?? "") || 0) < VISIT_MS) return;
      const c = tasks.get(taskId);
      log.append({ stream: `task:${taskId}`, origin: "user", kind: "pieces", body: { taskId, by: "person", changes: [], seen: true }, ...(c?.persona ? { persona: c.persona } : {}) } as never);
    },
    begun(taskId, id) {
      const p = of(taskId).pieces.find((x) => x.id === id);
      const at = new Date(clock.now()).toISOString();
      if (p && isOpen(p)) write({ taskId, by: "ducter", on: [{ by: taskId, id, at }], changes: [{ id, heard: at, makers: [taskId], ...(p.state === "open" || p.state === "failed" ? { state: "doing" } : {}) }] });
    },
    hands(taskId, id, by) {
      const at = new Date(clock.now()).toISOString();
      write({ taskId, by: "ducter", on: [{ by, id, at }], changes: [{ id, heard: at, makers: [by], state: "doing" }] });
    },
    looksAt: (taskId, id, by) => void write({ taskId, by: "ducter", on: [{ by, id, at: new Date(clock.now()).toISOString() }], changes: [] }),
    says(by, name) {
      const taskId = isShown(by) ? by : workOf(by);
      const p = taskId && of(taskId).pieces.find((x) => isOpen(x) && flat(x.name) === flat(name));
      if (!p) return false;
      if (of(taskId).on[by]?.id === p.id) return true;
      if (by === taskId && p.state !== "made") this.begun(taskId, p.id);
      else this.looksAt(taskId, p.id, by);
      return true;
    },
    give(taskId, things) {
      const r = of(taskId);
      const ids = new Map(r.pieces.map((p) => [p.name, p.id]));
      let n = r.pieces.length;
      for (const t of things) if (!ids.has(t.name)) ids.set(t.name, `p${++n}`);
      write({ taskId, by: "person", list: "shown", changes: things.map((t) => ({ id: ids.get(t.name)!, name: t.name, theirs: true as const, ...(t.done ? { done: t.done } : {}), after: (t.after ?? []).flatMap((a) => ids.get(a) ?? []) })) }, "user");
    },
    stop() {
      stopped = true;
      unsubscribe();
      for (const t of [...[...timers.values()].map((x) => x.t), ...half.values()]) clock.clearTimeout(t);
    },
  };
}
