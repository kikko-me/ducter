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
// D-PENDING-ANSWER: a question is owed an answer now, and a task deep in a step can't give it. Past ANSWER_MS
// Ducter's partner answers it from the record, once, and the task keeps the words and does what they ask. The
// task's first words are shown at once and stay, but don't settle a question by themselves ("Looking now."): one
// reading does. Nothing a task says to them is dropped on a doubt: a piece is left out only where a reading is
// sure it tells nothing new. Everything about a task's messages goes through one line (`inTurn`), one step after
// another, and each step works out from the Log where things stand; what is kept beside it only saves a reading.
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
import { ANSWER_MS, OPENER_MS, READS, addsQuestion, asksQuestion, settlesQuestion } from "./straight-answer.ts";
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
  /** What the task should know of the conversation before it reads their words. */
  shown(taskId: string): string | undefined;
  /** The person says it was meant for other work, or for Ducter. */
  move(msgSeq: number, taskId?: string): Promise<void>;
  idle(): Promise<void>;
  /** D1200: whether what the person says next would be read here first. */
  expects(): boolean;
  /** Held here now: read whose it is, or waiting for that. The partner gets it from `pass`, never also from the Log. */
  held(msgSeq: number): boolean;
  /** D-PENDING-ANSWER: why the partner has this message, as it stands now; nothing: it is a message like any other. */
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
/** A reading that can't be had is tried once more, this much later. */
const AGAIN_MS = 15_000;
/** What it said after its first words, the newest of it, looked through for the answer. */
const LATER = 8;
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

  const write = (stream: string, body: Bodies["straight"]) => void d.log.append({ stream, origin: "system", kind: "straight", body });
  /** Ducter's partner has it after all: on the Log first, so a restart gives it to the partner again. */
  const toPartner = (e: LogEvent, by: "read" | "you" = "read", mayHave?: Hold, helps?: true) => {
    write(e.stream, { msgSeq: e.seq, by, ...(helps ? { helps } : {}), ...(mayHave ? { mayHave: { taskId: mayHave.taskId!, title: mayHave.title ?? "" } } : {}) });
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
    toPartner(e, "read", mayHave ? h : undefined, h.helps);
  };
  /** The same giving, further on. */
  const mark = (h: Hold, now: { answered?: true; said?: true; helps?: true }) => write(h.stream, { msgSeq: h.msgSeq, taskId: h.taskId!, ...(h.title ? { title: h.title } : {}), by: h.by, ...now });
  const close = (h: Hold) => mark(h, { answered: true });
  /** Not over yet: no answer, or answered by the partner while the task still has them. */
  const openOf = (taskId: string) => [...holds.values()].filter((h) => h.taskId === taskId && (!h.answered || h.helps));

  // ---------- D-PENDING-ANSWER: one line per task, and what one step in it does ----------

  let stopped = false;
  const turns = new Map<string, Promise<void>>();
  /** One thing after another for a task's messages: what it said, the time, its end, Ducter's turn over. */
  function inTurn(taskId: string, go: () => Promise<void>) {
    const next = (turns.get(taskId) ?? Promise.resolve())
      .then(() => (stopped ? undefined : go()))
      .catch((err) => console.warn("[straight]", (err as Error).message));
    turns.set(taskId, next);
    void next.then(() => turns.get(taskId) === next && (turns.delete(taskId), rearm(taskId)));
  }
  // None of these is needed to know where a message stands. A home that starts without them reads once more.
  const timers = new Map<string, unknown>();
  /** Ducter's turn on it is under way: what the task says meanwhile waits for its end. */
  const begun = new Set<number>();
  /** Answered by the task, and what it said on the way is still being looked at: Ducter needs no turn on it. */
  const ending = new Set<string>();
  /** Read, and it asks nothing. */
  const mere = new Set<string>();
  /** The reading couldn't be had: when to try again; and that it was tried again. */
  const later = new Map<string, number>();
  /** How far in the task's stream its words were read and told them nothing new. */
  const seen = new Map<string, number>();
  /** How far they were read for the answer, and it wasn't there. Once Ducter has answered they are read again, for anything new. */
  const looked = new Map<string, number>();
  const unlooked = (h: Hold) => unseen(h).filter((p) => p.seq > (looked.get(h.id) ?? 0));
  /** When what a task says after Ducter's answer is looked at next: remarks on its work are read together. */
  const nextLook = new Map<string, number>();
  /** What a task said is whole up to here. */
  const spoke = new Map<string, number>();
  const started = d.clock.now();

  const settled = (h: Hold) => !!h.answered && !h.helps;
  const atWork = (taskId: string) => d.tasks.get(taskId)?.residency === "hot";
  const newestOf = (taskId: string) => [...holds.values()].filter((h) => h.taskId === taskId).sort((a, b) => a.msgSeq - b.msgSeq).at(-1);
  const messageOf = (h: Hold) => messageAt(h.msgSeq)?.body as Bodies["user_msg"] | undefined;
  /** The message as it is now, if it is still this giving and not over. */
  const live = (h: Hold) => ((n) => (n && n.id === h.id && n.taskId === h.taskId && !settled(n) ? n : undefined))(holds.get(h.msgSeq));

  /** A reading that was had; nothing when it wasn't (time, a limit, words it wouldn't read). */
  async function sure(q: DecideQuestion): Promise<string | undefined> {
    try {
      const r = await d.decide(q);
      return r.fell ? undefined : r.pick;
    } catch (err) {
      console.warn("[straight] reading:", (err as Error).message);
      return undefined;
    }
  }

  const said = (stream: string, from: number) => d.log.read({ stream, fromSeq: from + 1, limit: 500, kinds: ["ai_msg"] }).map((e) => ({ seq: e.seq, ...(e.body as Bodies["ai_msg"]) }));
  /** What they have seen from this task since it had the message. */
  const shownBy = (h: Hold) => ((at) => (at?.read ? said(h.stream, Math.max(h.given, at.heard)).filter((m) => m.by?.taskId === h.taskId && (m.by?.at ?? m.seq) > at.heard) : []))(readOf(h));
  /** Ducter's own words to this very message. */
  const replied = (h: Hold) => said(h.stream, h.msgSeq).some((m) => !m.by && m.replyTo === h.msgSeq);

  type Piece = { text: string; seq: number };
  /** What the task said that they haven't seen and nobody has read, whole pieces only: between two steps, as the runner tells them. */
  function unseen(h: Hold): Piece[] {
    const at = readOf(h);
    if (!at?.read) return [];
    // One of them shown says nothing of those before it, so each is known by its own words.
    const shown = shownBy(h).map((m) => `\n\n${m.text}\n\n`);
    const out: Piece[] = [];
    let now: Piece | undefined;
    const whole = () => {
      const text = now?.text.trim().slice(0, ANSWER_MAX);
      if (text && !shown.some((m) => m.includes(`\n\n${text}\n\n`))) out.push({ text, seq: now!.seq });
      now = undefined;
    };
    for (const e of d.log.read({ stream: `task:${h.taskId}`, fromSeq: Math.max(at.heard, seen.get(h.id) ?? 0) + 1, limit: 5000, kinds: ["task_event"] })) {
      const b = e.body as Bodies["task_event"];
      if (b.role === "assistant" && b.text) now = { text: (now?.text ?? "") + b.text, seq: e.seq };
      else if (b.tool || b.role === "user") whole();
    }
    if (now && (now.seq <= (spoke.get(h.taskId!) ?? 0) || !atWork(h.taskId!))) whole();
    return out;
  }
  const post = (h: Hold, text: string, at: number, media?: MediaRef[]) =>
    void d.log.append({ stream: h.stream, origin: "partner", kind: "ai_msg", body: { text, replyTo: h.msgSeq, by: { taskId: h.taskId!, at }, ...(media?.length ? { media } : {}) } });

  /** When a message is looked at by itself; never: nothing is owed, or Ducter owes it. */
  function dueAt(h: Hold): number {
    if (h.helps) return unlooked(h).length ? (nextLook.get(h.taskId!) ?? 0) : Infinity;
    if (mere.has(h.id) || d.clock.now() - h.at > OWED_MS) return Infinity;
    // One it had free hands for is what it is doing now: that is no silence yet.
    return Math.max(later.get(h.id) ?? 0, h.at + (h.opens ? OPENER_MS : ANSWER_MS), h.at < started ? started + START_MS : 0);
  }
  function rearm(taskId: string) {
    d.clock.clearTimeout(timers.get(taskId));
    timers.delete(taskId);
    if (stopped || turns.has(taskId)) return; // the step under way does it when it is over
    const at = Math.min(...openOf(taskId).map(dueAt));
    if (at < Infinity) timers.set(taskId, d.clock.setTimeout(() => (timers.delete(taskId), inTurn(taskId, () => step(taskId))), Math.max(0, at - d.clock.now())));
  }

  /** A turn that ended, as it was then: by the time its step comes the next one may be on. */
  type Ended = { opened: boolean; since: number; upto: number; had: Set<string>; newest: Hold; from: Hold };
  /**
   * One step: a task said something, its turn ended (`end`), it failed or was let go of, the time is up, or Ducter's
   * turn is over. What is new is shown or read; then who still waits for an answer gets Ducter's.
   */
  async function step(taskId: string, end?: Ended) {
    const over = !atWork(taskId) || !!end;
    const open = () => openOf(taskId).filter((h) => !begun.has(h.msgSeq) && (!end || end.had.has(h.id))).sort((a, b) => a.msgSeq - b.msgSeq);
    const heard = () => open().filter((h) => readOf(h)?.read);
    const helped = (h: Hold) => !!h.helps && !!h.answered;
    const newest = end?.newest ?? newestOf(taskId)!;
    const told = end ? d.log.read({ stream: `task:${taskId}`, fromSeq: Math.max(readOf(newest)?.seq ?? 0, end.since) + 1, limit: 200, kinds: ["report"] }).map((e) => e.body as Bodies["report"]) : [];
    // What it asks, or that it failed, is said by its own card and the partner.
    const card = told.some((r) => r.state !== "done" && r.state !== "progress");
    const done = told.findLast((r) => r.state === "done" && r.direct);
    /** What is new to these: with what came of the turn, where its last words only say that it reported. */
    const news = (of: Hold[]): Piece[] => {
      const all = [...new Map(of.flatMap(unseen).filter((p) => !end || p.seq <= end.upto).map((p) => [p.seq, p])).values()].sort((a, b) => a.seq - b.seq);
      const last = all.at(-1);
      if (card) return [];
      if (!done || (last && !short(last.text)) || (!done.media?.length && shownBy(newest).some((m) => flat(m.text) === flat(done.summary)))) return all;
      return [...all.slice(0, -1), { text: done.summary, seq: last?.seq ?? d.log.head() }];
    };
    const all = (ps: Piece[]) => ps.map((p) => p.text).join("\n\n");
    const say = (to: Hold, ps: Piece[]) => post(to, all(ps), ps.at(-1)!.seq, end ? done?.media : undefined);
    const opener = end?.opened ? heard().findLast((h) => h.opens && !h.helps) : undefined;
    const result = end?.opened ? news([end.from]).filter((p) => p.seq > end.since).at(-1) : undefined;

    /** Who gets Ducter's answer. */
    const owed: Hold[] = [];
    /** Settled now, by the task's own words. */
    const answered: Hold[] = [];
    const settle = (h: Hold) => (ending.add(h.id), answered.push(h));
    /** Whether they tell anything new; nothing where nobody can say. */
    const anyNew = (to: Hold[], ps: Piece[]) => {
      const had = said(to[0]!.stream, to[0]!.msgSeq).filter((m) => (m.by ? m.by.taskId === taskId : to.some((h) => h.msgSeq === m.replyTo)));
      return all(ps).length > READS ? undefined : sure(addsQuestion({ text: to.map((h) => messageOf(h)?.text ?? "").join("\n\n"), told: had.map((m) => m.text).join("\n\n"), now: all(ps) }));
    };

    // First words are shown at once: one message, for all who wait.
    const fresh = new Set<string>();
    const waiting = heard().filter((h) => !shownBy(h).length && !(h.helps && replied(h)));
    if (waiting.length && !card) {
      // Only words said since it had theirs are to them.
      const own = heard().filter((h) => unseen(h).length);
      const to = own.some((h) => waiting.includes(h)) ? own : waiting;
      const now = news(to);
      if (now.length > 1 || (now[0] && !(short(now[0].text) && told.some((r) => r.state === "done" && !r.direct)))) {
        say(to.at(-1)!, now);
        for (const h of to) fresh.add(h.id), h.said || helped(h) || mark(h, { said: true, ...(h.helps ? { helps: true } : {}) });
      }
      if (end) owed.push(...waiting.filter((h) => !h.helps && !fresh.has(h.id))); // its turn is over and it said nothing to them: someone does
    }

    // Once Ducter has answered, only what surely tells nothing new is left out.
    const mayLook = over || d.clock.now() >= (nextLook.get(taskId) ?? 0);
    const after = heard().filter(helped);
    const more = over || (mayLook && after.some((h) => unlooked(h).length)) ? news(after) : [];
    if (more.length) {
      const pick = done?.media?.length ? "adds" : await anyNew(after, more);
      if (stopped) return;
      // Read ever less often the longer it goes on: a turn of hours isn't a reading a minute.
      nextLook.set(taskId, d.clock.now() + Math.max(ANSWER_MS, (d.clock.now() - after[0]!.at) / 4));
      const now = after.flatMap((h) => live(h) ?? []);
      if (pick !== "no" && now.length) say(now.at(-1)!, more);
      for (const h of now) seen.set(h.id, more.at(-1)!.seq);
    }
    if (over) heard().filter(helped).forEach(close);

    // Who still waits: looked at when the time is up, or now where it won't say more by itself.
    const wait = open().filter((h) => !helped(h) && !owed.includes(h));
    const due = wait.filter((h) => (h.helps ? fresh.has(h.id) || (mayLook && unlooked(h).length > 0) : (over && readOf(h)?.read) || (mere.has(h.id) ? fresh.has(h.id) : d.clock.now() >= dueAt(h))));
    // One of Ducter's turns answers all of them, so none is left for a turn of its own a moment later.
    const look = due.length ? wait.filter((h) => due.includes(h) || (!h.helps && !h.opens && !mere.has(h.id))) : [];
    for (const h of look) {
      const m = messageOf(h);
      const shown = shownBy(h).map((x) => x.text);
      const more = () => news([h]).slice(-LATER).filter((p) => !shown.some((t) => `\n\n${t}\n\n`.includes(`\n\n${p.text}\n\n`)));
      let unread = more();
      if (!m) continue;
      // What came of the turn it opened is all that is left to say: said below.
      if (h.id === opener?.id && shown.length && unread.length < 2) continue;
      const ask = () => sure(shown.length ? settlesQuestion({ text: m.text, ...(m.reply?.quote ? { reply: m.reply.quote } : {}), shown: shown.join("\n"), later: unread.map((p) => p.text) }) : asksQuestion(m.text, m.reply?.quote));
      let pick = mere.has(h.id) ? "no" : ((await ask()) ?? (over ? await ask() : undefined));
      // It spoke while this was read: that may be the answer. Once, or a task that never stops talking is never done.
      if (pick === "open" && more().length > unread.length) (unread = more()), (pick = await ask());
      // "Could you make it bigger?" has the shape of a question: asked by itself, that is read right.
      if (pick === "open" && shown.length && (await sure(asksQuestion(m.text, m.reply?.quote))) === "no") pick = "no";
      if (stopped) return;
      if (h.helps) nextLook.set(taskId, d.clock.now() + ANSWER_MS);
      const now = live(h);
      if (!now || begun.has(h.msgSeq)) continue; // elsewhere by now, or Ducter is at it
      if (!shown.length && !card && unseen(now).length) continue; // it spoke while this was read: the next step has it
      const piece = pick?.startsWith("p") ? unread[Number(pick.slice(1)) - 1] : undefined;
      if (piece) say(now, [piece]), settle(now);
      else if (pick === "shown" || (pick === "no" && (shown.length || (over && readOf(now)?.read)))) settle(now);
      else if (pick === "no") mere.add(h.id);
      else if (pick === undefined && !over && !now.helps && !later.has(h.id)) later.set(h.id, d.clock.now() + AGAIN_MS);
      else {
        if (pick && unread.length) looked.set(h.id, unread.at(-1)!.seq);
        else if (over && now.helps && unread.length) say(now, unread); // nobody could read them, and it says no more
        if (!now.helps) owed.push(now);
      }
    }

    // The end of a turn their words opened: what came of it, unless that was said.
    if (result && !holds.get(end!.from.msgSeq)?.helps && (done?.media?.length ? !fresh.size : !shownBy(end!.from).some((m) => flat(m.text).includes(flat(result.text))))) say(newest, [result]);
    const left = opener && !owed.some((h) => h.id === opener.id) ? live(opener) : undefined;
    if (left && !left.helps && !ending.has(left.id)) settle(left);

    // One turn of Ducter's for all of them.
    const pass = owed.flatMap((h) => live(h) ?? []);
    for (const h of pass) mark(h, { ...(h.said ? { said: true } : {}), helps: true });
    for (const h of pass) d.pass(messageAt(h.msgSeq)!);

    // What it said on the way to its answer and nobody has seen: late rather than never, unless it surely tells nothing new.
    const rest = answered.length ? news(answered).filter((p) => p.seq !== result?.seq) : [];
    const pick = rest.length ? await anyNew(answered, rest) : "no";
    if (stopped) return;
    const now = answered.flatMap((h) => live(h) ?? []);
    if (pick !== "no" && now.length) post(now.at(-1)!, all(rest), rest.at(-1)!.seq);
    now.forEach(close);
    for (const h of answered) ending.delete(h.id);
  }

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

  for (const h of [...holds.values()]) {
    if (!h.taskId || settled(h)) continue; // what the partner owes it looks for by itself (partner.ts)
    // A home that stopped between giving a message and the task having it: the partner's, when it starts (partner.ts).
    if (!readOf(h) && !h.helps) write(h.stream, { msgSeq: h.msgSeq, by: "read", reading: true });
    else rearm(h.taskId);
  }
  /** What stands under the message now. */
  const show = (h: Hold) => {
    const read = !!h.taskId && !!readOf(h)?.read;
    // Answered by Ducter while the task hasn't seen the words: what they ask to have done isn't seen yet, and says so.
    const phase = (h.answered && (!h.helps || (read && (h.said || replied(h))))) || (h.said && !h.helps) ? "answered" : read ? "read" : "sent";
    // The line says it is busy, which one that failed or waits on them isn't.
    const busy = h.helps && !h.answered && d.tasks.get(h.taskId ?? "")?.attention === "working";
    d.asks.straight(h.msgSeq, h.taskId ? { taskId: h.taskId, title: h.title ?? "", phase, ...(busy ? { helps: true } : {}) } : undefined);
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
          if (!at.read) places.set(h.id, { seq: at.seq, read: true, heard: has(raw.read, at.seq) ? e.seq : Math.max(at.seq, ended.get(b.taskId) ?? 0) });
          show(h);
        }
      }
    },

    said(taskId, _text, end) {
      const since = ended.get(taskId) ?? 0;
      const head = d.log.head();
      if (end) ended.set(taskId, head);
      spoke.set(taskId, head);
      const had = [...holds.values()].filter((h) => h.taskId === taskId).sort((a, b) => a.msgSeq - b.msgSeq);
      if (!had.length) return;
      const read = end ? had.filter((h) => readOf(h)?.read) : [];
      // Words of the conversation opened this turn, and they weren't followed by others in the task's own box.
      const opened = end === "theirs" && isStraight(lastTo(taskId)?.clientId);
      if (openOf(taskId).length || opened) inTurn(taskId, () => step(taskId, end ? { opened, since, upto: head, had: new Set(read.map((h) => h.id)), newest: read.at(-1) ?? had.at(-1)!, from: read.findLast((h) => h.opens) ?? read.at(-1) ?? had.at(-1)! } : undefined));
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
      toPartner(e, "you", undefined, had.helps);
    },

    held: (msgSeq) => held.has(msgSeq),

    helps(msgSeq) {
      const h = holds.get(msgSeq);
      if (h?.stopped) return { ...h.stopped, stopped: true };
      if (!h?.helps) return undefined;
      const answered = replied(h) ? { answered: true as const } : {};
      if (!h.taskId) return { unheard: true, ...answered, ...(h.by === "you" ? { moved: true as const } : {}) };
      const said = shownBy(h).map((x) => x.text).join("\n").slice(0, 600);
      return { taskId: h.taskId, title: h.title ?? "", ...answered, ...(d.stopped(h.taskId) ? { stopped: true } : {}), ...(said ? { said } : {}) };
    },

    still(msgSeq) {
      const h = holds.get(msgSeq);
      if (!h?.taskId) return true;
      if (h.answered || !h.helps || ending.has(h.id)) return false; // the task has answered, or other work has it now
      begun.add(msgSeq);
      return true;
    },

    helped(msgSeq, over) {
      const h = holds.get(msgSeq);
      begun.delete(msgSeq);
      if (!h?.taskId || !h.helps || h.answered) return;
      if (over) mark(h, { answered: true, helps: true, ...(h.said ? { said: true } : {}) });
      inTurn(h.taskId, () => step(h.taskId!));
    },

    stop() {
      stopped = true;
      for (const t of timers.values()) d.clock.clearTimeout(t);
      timers.clear();
    },

    async idle() {
      while (lines.size || turns.size) await Promise.all([...lines.values(), ...turns.values()]);
    },
  };
}
