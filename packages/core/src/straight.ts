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
// Ducter's partner answers the question from the record, once, and the task keeps the words and does what they
// ask. What the task says after that is shown only when it adds something (straight-answer.ts). `straight.helps`
// on the Log is the whole of it, so there is no watcher beside the one record of who has a message.
//
// The Log holds all of it: `straight` says who has the message, the task's own stream says whether it has
// read it, and `ai_msg.by` is its answer. A restart in the middle reads them again; a message with no
// `straight` yet is simply the partner's.
import { plainWords } from "@ducter/protocol/src/marked-note.ts";
import type { Attention, Bodies, LogEvent, MediaRef, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { Asks } from "./asks.ts";
import type { Clock } from "./clock.ts";
import type { Decide } from "./decide.ts";
import { ANSWER_MS, addsQuestion, asksQuestion } from "./straight-answer.ts";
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
  /** D-PENDING-ANSWER: this message's question is the partner's to answer now, and the task that has the words (`unheard`: it ended before it heard them). */
  helps(msgSeq: number): StraightHelp | undefined;
  /** The partner is about to take it up: false when it needs no answer of its any more. */
  still(msgSeq: number): boolean;
  /** The partner's turn on it is over. */
  helped(msgSeq: number, said: boolean): void;
  stop(): void;
}
export type StraightHelp = { taskId: string; title: string; stopped?: boolean; unheard?: undefined } | { unheard: true; taskId?: undefined };

const RECENT_MS = 3 * 86_400_000;
const WORKS = 12;
const LOOKBACK = 300;
const ANSWER_MAX = 6_000;
/** A home that starts leaves a task this long to answer by itself, and lets go of what is older than half a day. */
const START_MS = 15_000;
const OWED_MS = 12 * 3_600_000;
/** What a task says while the partner is answering waits for that answer, this long at most. */
const KEEP_MS = 90_000;
/** Pieces of one task read for one question after it was answered. */
const PIECES = 4;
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
  type Hold = Bodies["straight"] & { stream: string; id: string; at: number };
  const holds = new Map<number, Hold>();
  const learn = (e: LogEvent) => {
    const b = e.body as Bodies["straight"];
    const had = holds.get(b.msgSeq);
    // A newer word on the same giving (answered, Ducter helps) is about the same words in the task's line.
    const same = had?.taskId && had.taskId === b.taskId ? had : undefined;
    holds.set(b.msgSeq, { ...b, stream: e.stream, id: same?.id ?? straightId(b.msgSeq, b.by === "you" ? e.seq : undefined), at: same?.at ?? Date.parse(e.ts) });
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
  const close = (h: Hold) => write(h.stream, { msgSeq: h.msgSeq, taskId: h.taskId!, ...(h.title ? { title: h.title } : {}), by: h.by, answered: true });
  /** Not over yet: no answer, or answered by the partner while the task still has them. */
  const openOf = (taskId: string) => [...holds.values()].filter((h) => h.taskId === taskId && (!h.answered || h.helps));

  // ---------- D-PENDING-ANSWER: a question the task can't get to ----------

  const timers = new Map<number, unknown>();
  let stopped = false;
  const wait = (msgSeq: number, ms: number, then: () => void) => {
    d.clock.clearTimeout(timers.get(msgSeq));
    timers.set(msgSeq, d.clock.setTimeout(() => (timers.delete(msgSeq), stopped || then()), ms));
  };
  const read = async (q: Parameters<Decide>[0]) => {
    try {
      return (await d.decide(q)).pick;
    } catch (err) {
      console.warn("[straight] reading:", (err as Error).message);
      return q.fallback;
    }
  };
  const messageOf = (h: Hold) => messageAt(h.msgSeq)?.body as Bodies["user_msg"] | undefined;
  /** No answer from the task: Ducter answers what they asked. `over`: the task won't say more by itself; nothing asked is nothing owed. */
  async function overdue(msgSeq: number, over = false) {
    const h = holds.get(msgSeq);
    const m = h && messageOf(h);
    if (!m || !h.taskId || h.answered || h.helps) return;
    const asks = (await read(asksQuestion(m.text, m.reply?.quote))) !== "no";
    if (stopped || holds.get(msgSeq) !== h) return; // answered, or given to somebody else meanwhile
    if (!asks) return over ? close(h) : undefined;
    write(h.stream, { msgSeq, taskId: h.taskId, ...(h.title ? { title: h.title } : {}), by: h.by, helps: true });
    d.pass(messageAt(msgSeq)!);
  }
  /** What the task said while the partner was at it: shown as the answer if the partner says nothing. */
  const kept = new Map<number, { text: string; media?: MediaRef[]; end?: "theirs" | "own" }>();
  const tries = new Map<number, number>();
  const post = (h: Hold, text: string, media?: MediaRef[]) => {
    d.log.append({ stream: h.stream, origin: "partner", kind: "ai_msg", body: { text, replyTo: h.msgSeq, by: { taskId: h.taskId! }, ...(media?.length ? { media } : {}) } });
    close(h);
  };
  /** The task's own words are the answer after all. */
  function postKept(msgSeq: number): boolean {
    const h = holds.get(msgSeq);
    const k = kept.get(msgSeq);
    kept.delete(msgSeq);
    if (!k || !h?.taskId || h.answered) return false;
    post(h, k.text, k.media);
    return true;
  }
  /** Ducter has answered: what the task says now is for them only if it adds something. Once. */
  async function more(h: Hold, text: string, media?: MediaRef[], end?: "theirs" | "own") {
    const n = (tries.get(h.msgSeq) ?? 0) + 1;
    if (!end && n > PIECES) return;
    tries.set(h.msgSeq, n);
    const told = d.log
      .read({ stream: h.stream, fromSeq: h.msgSeq + 1, limit: 500, kinds: ["ai_msg"] })
      .map((e) => e.body as Bodies["ai_msg"])
      .filter((m) => !m.by && m.replyTo !== undefined && m.replyTo >= h.msgSeq);
    const adds = !!media?.length || (!short(text) && (await read(addsQuestion({ text: messageOf(h)?.text ?? "", told: told.map((m) => m.text).join("\n"), now: text, ...(end === "theirs" ? { last: true } : {}) }))) === "adds");
    if (stopped || holds.get(h.msgSeq) !== h) return;
    if (adds) post(h, text, media);
    else if (end) close(h);
  }

  /** Where the words are in the task's stream, and whether its agent has read them. */
  function readOf(h: Hold): { seq: number; read: boolean } | undefined {
    const known = places.get(h.id);
    if (known) return known; // kept true by onEvent
    const stream = `task:${h.taskId}`;
    const seq = d.log.read({ stream, kinds: ["task_event"], fromSeq: h.msgSeq, text: JSON.stringify(h.id), limit: 5 }).find((e) => (e.body as Bodies["task_event"]).clientId === h.id)?.seq;
    if (seq === undefined) return undefined;
    const has = (key: "settled" | "read") =>
      d.log.read({ stream, kinds: ["task_event"], fromSeq: seq, text: `"${key}"`, limit: 500 }).some((e) => ((e.body as Bodies["task_event"]).raw as Record<string, unknown[]> | undefined)?.[key]?.includes?.(seq));
    const at = { seq, read: has("settled") || has("read") };
    places.set(h.id, at);
    return at;
  }
  const places = new Map<string, { seq: number; read: boolean }>();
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
    write(e.stream, { msgSeq: e.seq, taskId: task.taskId, title: task.title, by });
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
      const asks = await read(asksQuestion(b.text, b.reply?.quote));
      if (asks === "asks") {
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
    if (!h.taskId || h.answered || h.helps) continue; // the partner looks for what it still owes by itself (partner.ts)
    // A home that stopped between giving a message and the task having it: the partner's, when it starts (partner.ts).
    if (!readOf(h)) write(h.stream, { msgSeq: h.msgSeq, by: "read", reading: true });
    else if (d.clock.now() - h.at < OWED_MS) wait(h.msgSeq, Math.max(START_MS, h.at + ANSWER_MS - d.clock.now()), () => void overdue(h.msgSeq));
  }
  /** What stands under the message now. */
  const show = (h: Hold) => {
    const read = !!h.taskId && !!readOf(h)?.read;
    // Answered by Ducter while the task hasn't seen the words: what they ask to have done isn't seen yet, and says so.
    const phase = h.answered && (read || !h.helps) ? "answered" : read ? "read" : "sent";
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
        const given = learn(e);
        const h = holds.get((e.body as Bodies["straight"]).msgSeq)!;
        if (!h.taskId || h.answered || h.helps) d.clock.clearTimeout(timers.get(h.msgSeq)), timers.delete(h.msgSeq);
        else if (given) wait(h.msgSeq, ANSWER_MS, () => void overdue(h.msgSeq));
        return show(h);
      }
      if (e.kind === "task_state") {
        const b = e.body as Bodies["task_state"];
        // It failed or was let go of after it read them: the card, or its end, is what they hear of it. What they asked is still owed.
        if (b.attention === "failed" || b.attention === "dropped") for (const h of openOf(b.taskId)) if (readOf(h)?.read) h.helps ? h.answered && close(h) : void overdue(h.msgSeq, true);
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
          places.set(h.id, { seq: at.seq, read: true });
          show(h);
        }
      }
    },

    said(taskId, text, end) {
      const words = text.trim().slice(0, ANSWER_MAX);
      const since = ended.get(taskId) ?? 0;
      if (end) ended.set(taskId, d.log.head());
      const mine = [...holds.values()].filter((h) => h.taskId === taskId).sort((a, b) => a.msgSeq - b.msgSeq);
      const newest = mine.at(-1);
      if (!newest) return;
      const open = mine.filter((h) => !h.answered && !h.helps && readOf(h)?.read);
      const helped = mine.filter((h) => h.helps && readOf(h)?.read);
      // Words of the conversation opened this turn, and they weren't followed by others in the task's own box.
      const opened = end === "theirs" && !newest.helps && isStraight(lastTo(taskId)?.clientId);
      if (!open.length && !opened && !helped.length) return;
      const at = readOf(newest);
      if (!at) return;
      const stream = `task:${taskId}`;
      const told = d.log.read({ stream, fromSeq: Math.max(at.seq, since) + 1, limit: 200, kinds: ["report"] }).map((e) => e.body as Bodies["report"]);
      for (const h of helped) {
        const done = told.findLast((r) => r.state === "done" && r.direct);
        // The end of its own work is the partner's to tell, and a card says the rest.
        const tells = !!end && told.some((r) => (r.state === "done" && !r.direct) || (r.state !== "done" && r.state !== "progress"));
        const piece = done && short(words) ? done.summary : words;
        if (h.answered) tells ? close(h) : (piece || end) && void more(h, piece, done?.media, end);
        else if (!tells && !short(piece) && (end || !kept.has(h.msgSeq))) {
          const first = kept.get(h.msgSeq);
          kept.set(h.msgSeq, { text: first && flat(first.text) !== flat(piece) ? `${first.text}\n\n${piece}` : piece, ...(done?.media?.length ? { media: done.media } : {}), ...(end ? { end } : {}) });
          if (!first) wait(h.msgSeq, KEEP_MS, () => void postKept(h.msgSeq));
        }
      }
      if (!open.length && !opened) return;
      const answered = () => open.forEach(close);
      // What it asks, or that it failed, is said by its own card and the partner.
      if (end && told.some((r) => r.state !== "done" && r.state !== "progress")) return open.forEach((h) => void overdue(h.msgSeq, true));
      // Its own work came to its end in the same breath: the partner tells that, once.
      const done = told.findLast((r) => r.state === "done" && r.direct);
      const say = (answer: string, media?: MediaRef[]) => {
        d.log.append({ stream: newest.stream, origin: "partner", kind: "ai_msg", body: { text: answer, replyTo: (open.at(-1) ?? newest).msgSeq, by: { taskId }, ...(media?.length ? { media } : {}) } });
        answered();
      };
      const first = () => {
        if (words && open.length) return say(words);
        // Its turn is over and it said nothing to them: someone does.
        if (end) open.forEach((h) => back(h));
      };
      // Its own work came to its end in the same breath: the partner tells that, once. What they said meanwhile
      // still gets its own answer: the task's last words, or the partner's.
      if (end && told.some((r) => r.state === "done" && !r.direct)) return short(words) ? open.forEach((h) => back(h)) : first();
      if (!opened) return first();
      // The end of a turn their words opened: what came of it, unless that was already said.
      const result = done && short(words) ? done.summary : words || done?.summary || "";
      if (!result && !done?.media?.length) return first();
      const had = d.log.read({ stream: newest.stream, fromSeq: newest.msgSeq + 1, limit: 500, kinds: ["ai_msg"] }).map((e) => e.body as Bodies["ai_msg"]).filter((m) => m.by?.taskId === taskId);
      if (had.some((m) => flat(m.text) === flat(result)) && !done?.media?.length) return answered();
      say(result, done?.media);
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
      kept.delete(msgSeq);
      if (to) return give(e, to, "you");
      // The partner is at it already: from here on all of it is its own.
      if (had.helps && !had.answered) return write(e.stream, { msgSeq, by: "you" });
      toPartner(e, "you");
    },

    held: (msgSeq) => held.has(msgSeq),

    helps(msgSeq) {
      const h = holds.get(msgSeq);
      if (h?.stopped) return { ...h.stopped, stopped: true };
      if (!h?.helps) return undefined;
      return h.taskId ? { taskId: h.taskId, title: h.title ?? "", ...(d.stopped(h.taskId) ? { stopped: true } : {}) } : { unheard: true };
    },

    still(msgSeq) {
      const h = holds.get(msgSeq);
      if (!h?.taskId) return true;
      if (h.answered || !h.helps) return false; // the task has answered, or other work has it now
      return !postKept(msgSeq); // it said it itself while the partner was busy with something else
    },

    helped(msgSeq, said) {
      const h = holds.get(msgSeq);
      if (!h?.helps || !h.taskId || h.answered) return;
      const k = kept.get(msgSeq);
      if (!said) {
        // It found nothing to answer: the message is the task's alone again.
        if (!postKept(msgSeq)) write(h.stream, { msgSeq, taskId: h.taskId, ...(h.title ? { title: h.title } : {}), by: h.by });
        return;
      }
      kept.delete(msgSeq);
      write(h.stream, { msgSeq, taskId: h.taskId, ...(h.title ? { title: h.title } : {}), by: h.by, answered: true, helps: true });
      if (k) void more(holds.get(msgSeq)!, k.text, k.media, k.end);
    },

    stop() {
      stopped = true;
      for (const t of timers.values()) d.clock.clearTimeout(t);
      timers.clear();
    },

    async idle() {
      while (lines.size) await Promise.all(lines.values());
    },
  };
}
