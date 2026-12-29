// D1194 (design/one-work.md §3): the person's words in the conversation go straight to the task that does
// that work, whole and as they said them, and that task answers them there. Ducter's partner hears of it
// and says nothing. Before this every sentence was read twice: the partner's turn took 29 s to reach the
// task and wrapped it in a median of 6 limits nobody had given (research/333).
//
// Which work it is about is read once (straight-read.ts). What never goes straight, by facts and not by
// meaning: words that aren't the person's own (forwarded, shared, from a thread, passed on, the CLI's), a
// command, an answer to a question, what was typed about an Auto or an app, and any task with a question
// open, in an Auto's round, on a computer that is away or never started. Those are the partner's turn, as before.
//
// D1236: a question is owed an answer now, and a task deep in a step can't give it. Past ANSWER_MS
// Ducter's partner answers it from the record, once, and the task keeps the words and does what they ask. This holds
// from the question until it is settled, which only the task's own answer or its turn's end does: Ducter's word fills
// the silence and stops the clock, and the answer is shown whenever it comes. The task's first words are shown at once,
// but don't settle it by themselves ("Looking now."): a reading does, and tells an answer from a remark about the work.
// Everything about a task's messages goes through one line (`inTurn`).
//
// The Log holds all of it: `straight` says who has the message, the task's own stream says whether it has
// read it, and `ai_msg.by` is its answer. A restart in the middle reads them again; a message with no
// `straight` yet is simply the partner's.
import { plainWords } from "@ducter/protocol/src/marked-note.ts";
import type { Attention, Bodies, LogEvent, MediaRef, TaskCard } from "@ducter/protocol";
import type { CoreApi, LogStore } from "@ducter/protocol/src/internal.ts";
import type { Asks } from "./asks.ts";
import type { Clock } from "./clock.ts";
import type { Decide, DecideQuestion } from "./decide.ts";
import { ANSWER_MS, LATER_CHARS, OPENER_MS, REMARK_CHARS, asksQuestion, settlesQuestion } from "./straight-answer.ts";
import { DUCTER, workQuestion, type WorkTalk } from "./straight-read.ts";

export interface StraightDeps {
  log: LogStore;
  tasks: { get(id: string): TaskCard | undefined; list(): TaskCard[] };
  asks: Pick<Asks, "straight">;
  decide: Decide;
  /** The words to the task as the person's own (runner.send, from "user"). */
  send: (taskId: string, text: string, clientId: string, media?: MediaRef[]) => Promise<unknown>;
  /** Ducter's own note to a task. */
  note: (taskId: string, text: string) => Promise<unknown>;
  /** The conversation a task belongs to. */
  conversationOf: (taskId: string) => string;
  /** False: this task's words are never the person's to give this way now (an Auto's round, a computer that is away). */
  reachable: (task: TaskCard) => boolean;
  /** The person stopped it, and has said nothing to it since. */
  stopped: (taskId: string) => boolean;
  /** The partner takes the message, as it always did. */
  pass: (e: LogEvent) => void;
  /** It is being read whose the message is (a person sees Ducter think); the answer ends it. `passed`: the partner's turn comes next. */
  reading?: (stream: string) => (passed: boolean) => void;
  clock: Clock;
}

export interface Straight {
  /** Whether this event is the partner's now. A message that may go straight is held here until it is read. */
  wakes(e: LogEvent): boolean;
  onEvent(e: LogEvent): void;
  /** The task said something: a whole piece of its own words. `end`: its turn is over, one the person's
   *  words opened ("theirs") or one it was in already ("own"). */
  said(taskId: string, text: string, end?: "theirs" | "own"): void;
  /** Work with a list: Ducter answered these words of the conversation (front.ts). `open`: the task still will. */
  answered(clientId: string, text: string, open: boolean): void;
  /** What the task should know of the conversation before it reads their words. */
  shown(taskId: string): string | undefined;
  /** The person says it was meant for other work, or for Ducter. */
  move(msgSeq: number, taskId?: string): Promise<void>;
  idle(): Promise<void>;
  /** D1200: whether what the person says next would be read here first. */
  expects(): boolean;
  /** Held here now: read whose it is, or waiting for that. The partner gets it from `pass`, never also from the Log. */
  held(msgSeq: number): boolean;
  /** D1236: why the partner has this message, as it stands now; nothing: it is a message like any other. */
  helps(msgSeq: number): StraightHelp | undefined;
  /** The partner begins its turn on it: false when it needs no answer of its any more. */
  still(msgSeq: number): boolean;
  /** That turn ended: it had its say (`over`), or broke off and comes again. */
  helped(msgSeq: number, over: boolean): void;
  stop(): void;
}
export type StraightHelp = NonNullable<ReturnType<NonNullable<CoreApi["straightHelps"]>>>;

const RECENT_MS = 3 * 86_400_000;
const WORKS = 12;
const LOOKBACK = 300;
const ANSWER_MAX = 6_000;
/** A home that starts leaves a task this long to answer by itself, and lets go of what is older than half a day. */
const START_MS = 15_000;
const OWED_MS = 12 * 3_600_000;
/** What a task said is read again this much later, then twice as long each time: what is read late came late anyway.
 *  Ten times is two hours of one question, and a twentieth of the home's readings for the day. */
const LOOK_MS = 15_000;
const LOOKS = 10;
const LIVE = new Set<Attention>(["working", "needs_you", "blocked", "done_claimed", "done"]);
/** `given`: the `straight` event of a move, so words that come back to a task they were taken from are said, and read, anew. */
export const straightId = (msgSeq: number, given?: number) => `straight:${msgSeq}${given ? `:${given}` : ""}`;
const isStraight = (clientId: string | undefined) => !!clientId?.startsWith("straight:");
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** What a task adds after its report ("Reported.") is no answer to anyone. */
const THIN = 24;
/** Too little to be an answer (a Chinese character says about what two letters do). */
const short = (s: string) => s.length + (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0) < THIN;

/** Facts only: the person's own plain words, typed or said in their conversation. */
export function mayGoStraight(b: Bodies["user_msg"]): boolean {
  if (b.forwarded || b.shared || b.thread || b.passed || b.relayed || b.app || b.keep || b.corrects || b.spoken || b.externalQuote || b.routed) return false;
  if (b.points?.length || b.quotes?.length || b.refs?.some((r) => r.kind !== "task")) return false;
  if (b.reply?.answers || b.reply?.findId) return false;
  return !!b.text.trim() && !b.text.trimStart().startsWith("/");
}

export function createStraight(d: StraightDeps): Straight {
  // Who has each message now; the newest word on it wins.
  type Hold = Bodies["straight"] & { stream: string; id: string; at: number; given: number };
  const holds = new Map<number, Hold>();
  const learn = (e: LogEvent) => {
    const b = e.body as Bodies["straight"];
    const had = holds.get(b.msgSeq);
    // A newer word on the same giving (answered, Ducter helps) is about the same words in the task's line.
    const same = had?.taskId && had.taskId === b.taskId ? had : undefined;
    holds.set(b.msgSeq, { ...b, stream: e.stream, id: same?.id ?? straightId(b.msgSeq, b.by === "you" ? e.seq : undefined), at: same?.at ?? Date.parse(e.ts), given: same?.given ?? e.seq, ...(same?.opens ? { opens: true as const } : {}) });
    return !same;
  };
  for (const e of d.log.read({ kinds: ["straight"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) learn(e);

  const write = (stream: string, body: Bodies["straight"]) => void learn(d.log.append({ stream, origin: "system", kind: "straight", body }));
  /** Ducter's partner has it after all: on the Log first, so a restart gives it to the partner again. */
  const toPartner = (e: LogEvent, by: "read" | "you" = "read", mayHave?: Hold, had?: Hold) => {
    write(e.stream, { msgSeq: e.seq, by, ...(had?.helps ? { helps: true, ...(had.answered ? { answered: true } : {}) } : {}), ...(mayHave ? { mayHave: { taskId: mayHave.taskId!, title: mayHave.title ?? "" } } : {}) });
    d.pass(e);
  };
  const notHere = (taskId: string, id: string) => void d.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", raw: { notHere: id } } });
  const messageAt = (seq: number) => d.log.read({ fromSeq: seq, limit: 1 }).find((e) => e.seq === seq && e.kind === "user_msg");
  /** Still the task's by our record, and it won't be said there: the partner's, once. */
  const back = (h: Hold, mayHave = false) => {
    const e = messageAt(h.msgSeq);
    if (!e || holds.get(h.msgSeq) !== h) return;
    // Its agent never had them, so they are no word to this task any more: one of two would do them twice.
    // Where it may have them, they stay its own, and the partner hears that.
    if (h.taskId && !mayHave && readOf(h)?.read === false) notHere(h.taskId, h.id);
    toPartner(e, "read", mayHave ? h : undefined, h);
  };
  /** The same giving, further on. */
  const mark = (h: Hold, now: { answered?: true; said?: true; helps?: true }) => write(h.stream, { msgSeq: h.msgSeq, taskId: h.taskId!, ...(h.title ? { title: h.title } : {}), by: h.by, ...now });
  const close = (h: Hold) => mark(h, { answered: true });
  const helping = (h: Hold) => ({ helps: true as const, ...(h.said ? { said: true as const } : {}), ...(h.answered ? { answered: true as const } : {}) });
  /** Not settled: the task hasn't answered, though the partner may have. */
  const openOf = (taskId: string) => [...holds.values()].filter((h) => h.taskId === taskId && (!h.answered || h.helps));

  // ---------- D1236: from a question until it is settled ----------
  // Settled: the task answered, or its turn ended. After that its words go the way they always did: what it does next
  // is on its card, and what came of its turn is said when that ends.

  let stopped = false;
  const steps = new Map<string, Promise<void>>();
  /** One thing after another for a task's messages: what it said, the time, its turn's end, Ducter's word. */
  function inTurn(taskId: string, go: () => Promise<void> | void) {
    const next = (steps.get(taskId) ?? Promise.resolve())
      .then(() => (stopped ? undefined : go()))
      .catch((err) => console.warn("[straight]", (err as Error).message));
    steps.set(taskId, next);
    void next.then(() => steps.get(taskId) === next && (steps.delete(taskId), rearm(taskId)));
  }
  type Piece = { text: string; seq: number };
  /** A turn that ended, as it was then: by the time its step comes the next one may be on. */
  type Ended = { opened: boolean; since: number; turn: Piece[]; had: Set<string>; newest: Hold; from: Hold };
  /** All a task said in the turn it is in; a home that starts has it from the task's record. */
  const saying = new Map<string, Piece[]>();
  const timers = new Map<string, unknown>();
  /** The messages Ducter's turn is on: what it says is for all of them. */
  const writing = new Set<number>();
  /** Up to where what the task said was read for a question, and when it may be again. */
  const looked = new Map<string, { seq: number; at: number; next: number; times: number }>();
  /** Ends whose step is still to come. */
  const ending = new Map<Ended, string>();
  const ends = (taskId: string) => [...ending.values()].includes(taskId);
  /** Read, and it asks nothing. */
  const mere = new Set<string>();
  const unread = (h: Hold, turn = saying.get(h.taskId!) ?? []) => ((at) => (at?.read ? turn.filter((p) => p.seq > Math.max(at.heard, looked.get(h.id)?.seq ?? 0)) : []))(readOf(h));
  const [started, born] = [d.clock.now(), d.log.head()];

  const settled = (h: Hold) => !!h.answered && !h.helps;
  const helped = (h: Hold) => !!h.answered && !!h.helps;
  const atWork = (taskId: string) => d.tasks.get(taskId)?.residency === "hot";
  /** It says no more by itself: gone, or between turns with no end on its way here. */
  const idle = (taskId: string) => ((t) => !t || t.attention === "failed" || t.attention === "dropped" || (t.residency !== "hot" && !saying.get(taskId)?.length))(d.tasks.get(taskId));
  const messageOf = (h: Hold) => messageAt(h.msgSeq)?.body as Bodies["user_msg"] | undefined;
  /** The message as it is now, if it is still this giving and not settled. */
  const live = (h: Hold) => ((n) => (n && n.id === h.id && n.taskId === h.taskId && !settled(n) ? n : undefined))(holds.get(h.msgSeq));

  /** A reading that was had; nothing when it wasn't (time, words it wouldn't read); "out": the day's are used up. */
  async function sure(q: DecideQuestion): Promise<string | undefined> {
    try {
      const r = await d.decide(q);
      return r.fell === "budget" ? "out" : r.fell ? undefined : r.pick;
    } catch (err) {
      console.warn("[straight] reading:", (err as Error).message);
      return undefined;
    }
  }

  /** What was said lately in their conversation, by Ducter or a task. */
  const lately = (stream: string) => d.log.read({ stream, beforeSeq: d.log.head() + 1, limit: LOOKBACK, kinds: ["ai_msg"] }).map((e) => ({ seq: e.seq, ...(e.body as Bodies["ai_msg"]) }));
  /** What they have seen of the words a task said after `from`. */
  const shownOf = (h: Hold, from: number) => lately(h.stream).filter((m) => m.by?.taskId === h.taskId && (m.by?.at ?? m.seq) > from).map((m) => m.text);

  /** When a message is looked at; never: Ducter was asked and the task has said nothing since, it asks nothing, or it is long ago. */
  function dueAt(h: Hold): number {
    if (mere.has(h.id) || d.clock.now() - h.at > OWED_MS) return Infinity;
    if (h.helps) {
      const [seen, left] = [looked.get(h.id), unread(h)];
      if (!left.length || (seen?.times ?? 0) > LOOKS) return Infinity;
      // More than one reading takes: sooner, so none of it is left out.
      return left.reduce((n, p) => n + p.text.length, 0) > LATER_CHARS ? Math.min(seen?.next ?? 0, (seen?.at ?? -LOOK_MS) + LOOK_MS) : (seen?.next ?? 0);
    }
    // One it had free hands for is what it is doing now: that is no silence yet.
    return Math.max(looked.get(h.id)?.next ?? 0, h.at + (h.opens ? OPENER_MS : ANSWER_MS), h.at < started ? started + START_MS : 0);
  }
  const putOff = (h: Hold) => {
    const [{ seq, times }, at] = [looked.get(h.id) ?? { seq: 0, times: 0 }, d.clock.now()];
    looked.set(h.id, { seq, at, next: at + LOOK_MS * 2 ** times, times: times + 1 });
  };
  function rearm(taskId: string) {
    d.clock.clearTimeout(timers.get(taskId));
    timers.delete(taskId);
    if (stopped || steps.has(taskId)) return; // the step under way does it when it is over
    const at = Math.min(...openOf(taskId).map(dueAt));
    if (at < Infinity) timers.set(taskId, d.clock.setTimeout(() => (timers.delete(taskId), inTurn(taskId, () => step(taskId))), Math.max(0, at - d.clock.now())));
  }

  /** One step: the task said something, its turn ended (`end`), it failed or was let go of, the time is up, or Ducter had its say. */
  async function step(taskId: string, end?: Ended) {
    if (!end && ends(taskId)) return; // that turn first, whole
    const open = () => openOf(taskId).filter((h) => !end || end.had.has(h.id)).sort((a, b) => a.msgSeq - b.msgSeq);
    const over = !!end || idle(taskId);
    end && ending.delete(end);

    // What came of the turn: its last words, or its report where those only say that it reported.
    const told = end ? d.log.read({ stream: `task:${taskId}`, fromSeq: Math.max(readOf(end.newest)?.seq ?? 0, end.since) + 1, limit: 200, kinds: ["report"] }).map((e) => e.body as Bodies["report"]) : [];
    // What it asks, or that it failed, is said by its own card and the partner.
    const card = told.some((r) => r.state !== "done" && r.state !== "progress");
    const done = told.findLast((r) => r.state === "done" && r.direct);
    let turn = card ? [] : (end?.turn ?? saying.get(taskId) ?? []);
    if (!turn.length || short(turn.at(-1)!.text)) {
      if (done) turn = [...turn.slice(0, -1), { text: done.summary, seq: turn.at(-1)?.seq ?? d.log.head() }];
      else if (told.some((r) => r.state === "done")) turn = turn.slice(0, -1); // the partner tells that
    }
    const unseen = (h: Hold, of = turn) => {
      const at = readOf(h);
      const seen = at?.read ? shownOf(h, at.heard).map(flat) : [];
      return at?.read ? of.filter((p) => p.seq > at.heard && !seen.some((t) => t.includes(flat(p.text)))) : [];
    };
    const say = (to: Hold, ps: Piece[], media?: MediaRef[]) =>
      void d.log.append({ stream: to.stream, origin: "partner", kind: "ai_msg", body: { text: ps.map((p) => p.text).join("\n\n"), replyTo: to.msgSeq, by: { taskId, at: ps.at(-1)!.seq }, ...(media?.length ? { media } : {}) } });

    // Whose time is up, or all of them read, where it says no more by itself. The next time is set before anything is tried.
    const due = new Set(open().filter((h) => d.clock.now() >= dueAt(h) || (over && readOf(h)?.read && (!h.helps || unread(h, turn).length > 0))).map((h) => (putOff(h), h.id)));

    // Its first words are shown at once: one message, for all who wait. At its turn's end they are the answer.
    const first = open().filter((h) => !h.said && !helped(h) && unseen(h).length);
    if (first.length && !(end?.opened && done?.media?.length)) say(first.at(-1)!, unseen(first[0]!));
    for (const h of first) (end && !h.helps) || mere.has(h.id) ? close(h) : mark(h, { ...(h.helps ? helping(h) : {}), said: true });

    // Too long for a remark: shown at once too, and whether it answers is still read.
    const long = open().filter((h) => !mere.has(h.id)).flatMap((h) => unseen(h, unread(h, turn)).filter((p) => p.text.length > REMARK_CHARS).map((p) => ({ h, p })));
    for (const p of new Set(long.map((x) => x.p))) say(long.findLast((x) => x.p === p)!.h, [p]);

    // One turn of Ducter's answers all who still wait, so none is left for a turn of its own a moment later.
    const opener = end?.opened ? end.from.id : undefined;
    const wait = open().filter((h) => h.id !== opener || h.helps || (h.said && unseen(h).some((p) => p !== turn.at(-1))));
    const some = wait.some((h) => due.has(h.id));
    const owed: Hold[] = [];
    for (const h of wait.filter((h) => due.has(h.id) || (some && !h.helps && !h.opens && !mere.has(h.id)))) {
      due.has(h.id) || putOff(h);
      const text = messageOf(h)?.text ?? "";
      const quote = messageOf(h)?.reply?.quote;
      const had = h.said || helped(h);
      const rest = had ? unseen(h, unread(h, turn)) : []; // all of it, oldest first
      const asks = () => sure(asksQuestion(text, quote));
      const ask = () => (had ? sure(settlesQuestion({ text, ...(quote ? { reply: quote } : {}), shown: shownOf(h, readOf(h)!.heard).join("\n"), later: rest.map((p) => p.text) })) : asks());
      const { times } = looked.get(h.id)!;
      let pick = mere.has(h.id) ? "no" : end && !had ? "open" : h.helps && !over && times > LOOKS ? "out" : ((await ask()) ?? (over || h.helps ? await ask() : undefined));
      // "Could you make it bigger?" has the shape of a question: asked by itself, that is read right.
      if (pick === "open" && h.said && !h.helps && (await asks()) === "no") pick = "no";
      const now = live(h);
      if (stopped || !now) continue;
      const from = picked(pick, rest);
      if (!had && !end && (saying.get(taskId) ?? []).some((p) => p.seq > (readOf(now)?.heard ?? Infinity))) continue; // it spoke meanwhile: the next step has it
      else if (from.length) say(now, from), close(now);
      else if (pick === "shown" || (pick === "no" && (had || (over && readOf(now)?.read)))) close(now);
      else if (pick === "no") mere.add(h.id);
      // Nobody can read it: the newest is shown, as first words are; at its turn's end also the one before its last words.
      else if ((!pick || pick === "out") && now.helps && (over || !now.said) && rest.length) say(now, rest.slice(over ? -2 : -1)), mark(now, { ...helping(now), said: true });
      // No readings left: as it was before there were any. Its first words were the answer, and its turn's end tells the rest.
      else if (pick === "out" && !now.helps && (!over || had)) over ? close(now) : looked.set(h.id, { ...looked.get(h.id)!, next: Infinity });
      else if (!now.helps && (pick || over || times > 1)) owed.push(now);
      if (pick && pick !== "out") looked.set(h.id, { ...looked.get(h.id)!, seq: turn.at(-1)?.seq ?? 0 }); // read, and what came of it is on the Log
    }

    if (end) {
      // What came of the turn, unless they have it.
      const after = open().filter((h) => h.helps);
      const heard = Math.min(...[end.from, ...after].map((h) => readOf(h)?.heard ?? 0));
      const result = turn.findLast((p) => p.seq > heard);
      const mine = end.opened && !after.some((h) => h.id === opener);
      const has = !!result && shownOf(end.newest, heard).some((t) => flat(t).includes(flat(result.text)));
      if (result && (mine || after.length || owed.some((h) => h.said)) && (!has || (done?.media?.length && (mine || after.length)))) say(mine ? end.newest : (after.at(-1) ?? end.newest), [result], done?.media);
      for (const h of open()) if (helped(h) || (h.id === opener && !h.helps && !owed.some((o) => o.id === h.id))) card || helped(h) || h.said || turn.some((p) => p.seq > (readOf(h)?.heard ?? 0)) ? close(h) : owed.push(h);
    } else for (const h of open()) if (!ends(taskId) && helped(h) && readOf(h)?.read && (over || (ended.get(taskId) ?? 0) > (readOf(h)?.heard ?? Infinity))) close(h);
    if (stopped) return;

    // One turn of Ducter's for all of them.
    const pass = owed.flatMap((h) => live(h) ?? []);
    for (const h of pass) mark(h, helping(h)), looked.set(h.id, { seq: looked.get(h.id)?.seq ?? 0, at: 0, next: 0, times: 0 }); // what it says next is read at once
    for (const h of pass) d.pass(messageAt(h.msgSeq)!);
  }
  /** The pieces a reading says the answer is in (settlesQuestion). */
  const picked = (pick: string | undefined, rest: Piece[]) => ((m) => (m ? rest.slice(+m[1]! - 1, +(m[2] ?? m[1]!)) : []))(/^p(\d+)(?:-(\d+))?$/.exec(pick ?? ""));

  /** Where the words are in the task's stream, whether its agent has read them, and what it says from where on answers them. */
  function readOf(h: Hold): { seq: number; read: boolean; heard: number } | undefined {
    const known = places.get(h.id);
    if (known) return known; // kept true by onEvent
    const stream = `task:${h.taskId}`;
    const seq = d.log.read({ stream, kinds: ["task_event"], fromSeq: h.msgSeq, text: JSON.stringify(h.id), limit: 5 }).find((e) => (e.body as Bodies["task_event"]).clientId === h.id)?.seq;
    if (seq === undefined) return undefined;
    const when = (key: "settled" | "read") =>
      d.log.read({ stream, kinds: ["task_event"], fromSeq: seq, text: `"${key}"`, limit: 500 }).find((e) => ((e.body as Bodies["task_event"]).raw as Record<string, unknown[]> | undefined)?.[key]?.includes?.(seq))?.seq;
    const heard = when("read") ?? when("settled");
    const at = { seq, read: heard !== undefined, heard: heard ?? seq };
    places.set(h.id, at);
    return at;
  }
  const places = new Map<string, { seq: number; read: boolean; heard: number }>();
  /** The last words the person or the partner said to a task: read once, then kept as they are logged. */
  const last = new Map<string, Bodies["task_event"] | undefined>();
  const saidTo = (b: Bodies["task_event"]) => b.role === "user" && (b.from === "user" || (b.from === "partner" && !!b.conversation));
  function lastTo(taskId: string): Bodies["task_event"] | undefined {
    if (!last.has(taskId)) last.set(taskId, d.log.read({ stream: `task:${taskId}`, beforeSeq: d.log.head() + 1, kinds: ["task_event"], text: '"role":"user"', limit: 40 }).map((e) => e.body as Bodies["task_event"]).findLast(saidTo));
    return last.get(taskId);
  }
  /** Where a task's last ended turn stood: what it reported before that was told then. */
  const ended = new Map<string, number>();

  function works(stream: string): TaskCard[] {
    const at = d.clock.now();
    return d.tasks
      .list()
      .filter((t) => LIVE.has(t.attention) && at - Date.parse(t.updatedAt) <= RECENT_MS && d.conversationOf(t.taskId) === stream)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, WORKS);
  }
  const free = (t: TaskCard | undefined): t is TaskCard => !!t && LIVE.has(t.attention) && !t.pendingDecisionId && !t.imported && !t.untrusted && d.reachable(t);

  const expects = () => {
    const at = d.clock.now();
    return d.tasks.list().some((t) => at - Date.parse(t.updatedAt) <= RECENT_MS && free(t));
  };

  /** The talk around a message, as the reader needs it. */
  function talkOf(e: LogEvent, list: TaskCard[]): WorkTalk {
    const b = e.body as Bodies["user_msg"];
    const key = new Map(list.map((t, i) => [t.taskId, String.fromCharCode(65 + i)]));
    // Whose words they answer is a fact of the Log: their own, Ducter's, or a task's.
    const replyOf = (r: NonNullable<typeof b.reply>): NonNullable<WorkTalk["reply"]> => {
      const by = r.from === "you" ? undefined : (d.log.read({ fromSeq: r.seq, limit: 1 }).find((x) => x.seq === r.seq && x.kind === "ai_msg")?.body as Bodies["ai_msg"] | undefined)?.by?.taskId;
      return { quote: r.quote, from: r.from === "you" ? "you" : by ? (key.get(by) ?? d.tasks.get(by)?.title ?? DUCTER) : r.kind === "message" ? DUCTER : "" };
    };
    const before = d.log.read({ stream: e.stream, beforeSeq: e.seq, limit: LOOKBACK, kinds: ["user_msg", "ai_msg", "decision", "job_status"] });
    const msgs = before.filter((x) => x.kind === "user_msg").slice(-4);
    // Who had each: what reached a task between it and the next message (the partner's own sends too).
    const from = msgs[0]?.seq ?? e.seq;
    const reached = d.log
      .read({ fromSeq: from, beforeSeq: e.seq, limit: 500, kinds: ["task_event", "task_open"], text: '"conversation"' })
      .filter((x) => x.kind === "task_open" || ((x.body as Bodies["task_event"]).role === "user" && !!(x.body as Bodies["task_event"]).conversation));
    const whoHad = (i: number): string => {
      const m = msgs[i]!;
      const own = holds.get(m.seq);
      const ids = own ? [own.taskId] : reached.filter((x) => x.seq > m.seq && x.seq < (msgs[i + 1]?.seq ?? e.seq)).map((x) => (x.body as { taskId?: string }).taskId);
      const keys = [...new Set(ids.map((id) => (id ? key.get(id) : undefined)).filter(Boolean))];
      return keys.length ? keys.join(" and ") : "Ducter";
    };
    const about = (x: LogEvent) => {
      const a = x.body as { aboutTask?: string; by?: { taskId: string }; taskId?: string };
      const id = a.by?.taskId ?? a.aboutTask ?? a.taskId;
      return id ? (key.get(id) ?? d.tasks.get(id)?.title) : undefined;
    };
    return {
      works: list.map((t) => {
        const told = plainWords(lastTo(t.taskId)?.text ?? "");
        const now = t.lastReport?.summary ?? (t.attention === "working" ? "at work" : undefined);
        return { key: key.get(t.taskId)!, title: t.title, ...(now ? { now } : {}), ...(told ? { told } : {}) };
      }),
      said: msgs.map((m, i) => ({ text: (m.body as Bodies["user_msg"]).text, to: whoHad(i) })),
      shown: before
        .filter((x) => x.kind === "ai_msg" || x.kind === "decision")
        .slice(-5)
        .map((x) => ({ text: x.kind === "decision" ? (x.body as Bodies["decision"]).question : (x.body as Bodies["ai_msg"]).text, ...(about(x) ? { about: about(x)! } : {}), ...((x.body as Bodies["ai_msg"]).by ? { own: true as const } : {}) })),
      ...(b.reply ? { reply: replyOf(b.reply) } : {}),
      text: b.text,
      ...(b.media?.length ? { files: b.media.map((m) => m.name ?? m.type) } : {}),
    };
  }

  /** Their words, with the part of an earlier message they answered to when they pressed Reply. */
  const wordsOf = (b: Bodies["user_msg"]) => (b.reply?.quote ? `${b.reply.quote.split("\n").map((l) => `> ${l}`).join("\n")}\n\n${b.text}` : b.text);

  async function give(e: LogEvent, task: TaskCard, by: "read" | "you") {
    const b = e.body as Bodies["user_msg"];
    write(e.stream, { msgSeq: e.seq, taskId: task.taskId, title: task.title, by, ...(atWork(task.taskId) ? {} : { opens: true as const }) });
    try {
      await d.send(task.taskId, wordsOf(b), holds.get(e.seq)!.id, b.media);
    } catch (err) {
      console.warn(`[straight] ${task.taskId} didn't take message ${e.seq}:`, (err as Error).message);
      const h = holds.get(e.seq);
      if (h?.taskId === task.taskId) back(h);
    }
  }

  /** One line per conversation: what they said next never overtakes what is still being read. */
  const lines = new Map<string, Promise<void>>();
  const held = new Set<number>();
  const inLine = (stream: string, msgSeq: number, go: () => Promise<void> | void) => {
    held.add(msgSeq);
    const next = (lines.get(stream) ?? Promise.resolve())
      .then(go)
      .catch((err) => console.warn("[straight]", (err as Error).message))
      .finally(() => held.delete(msgSeq));
    lines.set(stream, next);
    void next.then(() => lines.get(stream) === next && lines.delete(stream));
  };

  async function take(e: LogEvent) {
    const list = works(e.stream);
    if (!list.some(free)) return d.pass(e);
    write(e.stream, { msgSeq: e.seq, by: "read", reading: true });
    const over = d.reading?.(e.stream);
    let pick = DUCTER;
    try {
      pick = (await d.decide(workQuestion(talkOf(e, list)))).pick;
    } catch (err) {
      console.warn("[straight] reading:", (err as Error).message);
    }
    const task = pick === DUCTER ? undefined : list[pick.charCodeAt(0) - 65];
    // As it is now, not as it was before the read: a question may have opened meanwhile.
    const now = task && d.tasks.get(task.taskId);
    const straight = free(now);
    // Their Stop ends with their next words to it. A question alone isn't that: Ducter answers, and it stays stopped.
    if (straight && d.stopped(now.taskId)) {
      const b = e.body as Bodies["user_msg"];
      // In doubt it is a word to go on, as it always was: an instruction is never kept from it.
      if ((await sure(asksQuestion(b.text, b.reply?.quote))) === "asks") {
        over?.(true);
        write(e.stream, { msgSeq: e.seq, by: "read", stopped: { taskId: now.taskId, title: now.title } });
        return d.pass(e);
      }
    }
    over?.(!straight);
    if (!straight) return toPartner(e);
    void give(e, now, "read"); // the next message waits for the read, never for the task to be reached
  }

  for (const h of [...holds.values()].sort((a, b) => a.msgSeq - b.msgSeq)) {
    if (!h.taskId || settled(h)) continue; // what the partner owes it looks for by itself (partner.ts)
    // A home that stopped between giving a message and the task having it: the partner's, when it starts (partner.ts).
    const at = readOf(h);
    if (!at) write(h.stream, { msgSeq: h.msgSeq, by: "read", reading: true, ...(h.helps ? { helps: true } : {}), ...(h.answered ? { answered: true } : {}) });
    else {
      if (at.read && !saying.has(h.taskId)) saying.set(h.taskId, d.log.read({ stream: `task:${h.taskId}`, fromSeq: at.heard, kinds: ["task_event"], text: '"role":"assistant"', limit: 9_999 }).flatMap((e) => ((t) => (t && e.seq > at.heard ? [{ text: t.trim().slice(0, ANSWER_MAX), seq: e.seq }] : []))((e.body as Bodies["task_event"]).text)));
      rearm(h.taskId);
    }
  }
  /** What stands under the message now. */
  const show = (h: Hold) => {
    const read = !!h.taskId && !!readOf(h)?.read;
    // Answered by Ducter while the task hasn't seen the words: what they ask to have done isn't seen yet, and says so.
    const phase = (h.answered && (!h.helps || read)) || (h.said && !h.helps) ? "answered" : read ? "read" : "sent";
    // The line says it is busy, which one that failed or waits on them isn't.
    const busy = h.helps && !h.answered && d.tasks.get(h.taskId ?? "")?.attention === "working";
    d.asks.straight(h.msgSeq, h.taskId ? { taskId: h.taskId, title: h.title ?? "", phase, ...(busy ? { helps: true } : {}) } : undefined);
  };

  /** Ducter has answered it: it isn't asked again, and the task's own answer still counts. */
  const spoke = (msgSeq: number) => {
    const h = holds.get(msgSeq);
    if (!h?.taskId || !h.helps || h.answered) return;
    mark(h, { ...helping(h), answered: true });
    inTurn(h.taskId, () => step(h.taskId!));
  };

  return {
    expects,

    wakes(e) {
      if (e.kind !== "user_msg" || e.origin !== "user") return true;
      const straight = mayGoStraight(e.body as Bodies["user_msg"]) && works(e.stream).some(free);
      if (!straight && !lines.has(e.stream)) return true;
      inLine(e.stream, e.seq, () => (straight ? take(e) : d.pass(e)));
      return false;
    },

    onEvent(e) {
      if (e.kind === "ai_msg") {
        const b = e.body as Bodies["ai_msg"];
        if (b.by || !writing.has(b.replyTo ?? 0)) return;
        for (const seq of writing) if (holds.get(seq)?.stream === e.stream) spoke(seq);
        return;
      }
      if (e.kind === "straight") {
        learn(e);
        const h = holds.get((e.body as Bodies["straight"]).msgSeq)!;
        if (h.taskId) rearm(h.taskId);
        return show(h);
      }
      if (e.kind === "task_state") {
        const b = e.body as Bodies["task_state"];
        // It failed or was let go of after it read them: the card, or its end, is what they hear of it. What they asked is still owed.
        if (b.attention === "failed" || b.attention === "dropped") if (openOf(b.taskId).length) inTurn(b.taskId, () => step(b.taskId));
        return;
      }
      if (e.kind !== "task_event") return;
      const b = e.body as Bodies["task_event"];
      if (saidTo(b)) last.set(b.taskId, b);
      // A turn stopped before it answered, and they go on in the task's own box: what it says next is about that.
      if (b.role === "user" && b.from === "user" && !isStraight(b.clientId) && d.tasks.get(b.taskId)?.attention === "blocked") for (const h of openOf(b.taskId)) if (readOf(h)?.read) close(h);
      const raw = b.raw as { settled?: unknown; read?: unknown; letGo?: unknown; mayHave?: unknown } | undefined;
      if (!raw || (!raw.settled && !raw.read && !raw.letGo)) return;
      const has = (x: unknown, seq: number) => Array.isArray(x) && x.includes(seq);
      for (const h of openOf(b.taskId)) {
        const at = readOf(h);
        if (!at) continue;
        if (has(raw.letGo, at.seq)) back(h, has(raw.mayHave, at.seq)); // it will never be said there
        else if (at.read || has(raw.settled, at.seq) || has(raw.read, at.seq)) {
          if (!at.read) places.set(h.id, { seq: at.seq, read: true, heard: has(raw.read, at.seq) ? e.seq : Math.max(at.seq, ended.get(b.taskId) ?? born) });
          show(h);
        }
      }
    },

    said(taskId, text, end) {
      const since = ended.get(taskId) ?? 0;
      const head = d.log.head();
      if (end) ended.set(taskId, head);
      const mine = [...holds.values()].filter((h) => h.taskId === taskId).sort((a, b) => a.msgSeq - b.msgSeq);
      if (!mine.length) return;
      const words = text.trim().slice(0, ANSWER_MAX);
      const turn = [...(saying.get(taskId) ?? []), ...(words ? [{ text: words, seq: head }] : [])];
      end ? saying.delete(taskId) : saying.set(taskId, turn);
      // Words of the conversation opened this turn, and they weren't followed by others in the task's own box.
      const opened = end === "theirs" && isStraight(lastTo(taskId)?.clientId);
      if (!openOf(taskId).length && !opened) return;
      const read = mine.filter((h) => readOf(h)?.read);
      const newest = read.at(-1) ?? mine.at(-1)!;
      const e: Ended | undefined = end && { opened, since, turn, had: new Set(read.map((h) => h.id)), newest, from: read.findLast((h) => h.opens) ?? newest };
      if (e) ending.set(e, taskId);
      inTurn(taskId, () => step(taskId, e));
    },

    answered(clientId, text, open) {
      const h = [...holds.values()].find((x) => x.id === clientId);
      if (!h) return;
      d.log.append({ stream: h.stream, origin: "partner", kind: "ai_msg", body: { text, replyTo: h.msgSeq, ...(h.taskId ? { aboutTask: h.taskId } : {}) } });
      if (!open && !h.answered) close(h);
    },

    shown(taskId) {
      const stream = d.conversationOf(taskId);
      const m = d.log
        .read({ stream, beforeSeq: d.log.head() + 1, limit: 60, kinds: ["ai_msg", "job_status"] })
        .findLast((e) => e.kind === "ai_msg" && (e.body as Bodies["ai_msg"]).aboutTask === taskId);
      const text = (m?.body as Bodies["ai_msg"] | undefined)?.text;
      return text ? flat(text).slice(0, 500) : undefined;
    },

    async move(msgSeq, taskId) {
      const e = messageAt(msgSeq);
      const had = holds.get(msgSeq);
      if (!e || !had || had.reading) throw new Error("That message can't be moved.");
      if (had.taskId === taskId) return;
      const to = taskId ? d.tasks.get(taskId) : undefined;
      if (taskId && (!free(to) || d.conversationOf(taskId) !== e.stream)) throw new Error("That task can't take it now.");
      if (had.taskId) {
        const words = flat((e.body as Bodies["user_msg"]).text).slice(0, 200);
        notHere(had.taskId, had.id);
        void d.note(had.taskId, `The user says this message was meant for other work, not for you: "${words}". Leave it out. If you already changed something because of it, put that back; then go on as you were. Nothing to report.`).catch((err) => console.warn("[straight] taking back:", (err as Error).message));
      }
      if (to) return give(e, to, "you");
      // Whatever the partner is doing: it was told the task has the words, and now hears that they are its own.
      toPartner(e, "you", undefined, had);
    },

    held: (msgSeq) => held.has(msgSeq),

    helps(msgSeq) {
      const h = holds.get(msgSeq);
      if (h?.stopped) return { ...h.stopped, stopped: true };
      if (!h?.helps) return undefined;
      const answered = h.answered ? { answered: true as const } : {};
      if (!h.taskId) return { unheard: true, ...answered, ...(h.by === "you" ? { moved: true as const } : {}) };
      const at = readOf(h);
      const said = at?.read ? shownOf(h, at.heard).join("\n").slice(0, 600) : "";
      return { taskId: h.taskId, title: h.title ?? "", ...answered, ...(d.stopped(h.taskId) ? { stopped: true } : {}), ...(said ? { said } : {}) };
    },

    still(msgSeq) {
      const h = holds.get(msgSeq);
      if (!h?.taskId) return true;
      if (!h.helps) return false; // the task has answered, or other work has it now
      writing.add(msgSeq);
      return true;
    },

    helped(msgSeq, over) {
      writing.delete(msgSeq);
      if (over) spoke(msgSeq);
    },

    stop() {
      stopped = true;
      for (const t of timers.values()) d.clock.clearTimeout(t);
      timers.clear();
    },

    async idle() {
      while (lines.size || steps.size) await Promise.all([...lines.values(), ...steps.values()]);
    },
  };
}
