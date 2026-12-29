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
// The Log holds all of it: `straight` says who has the message, the task's own stream says whether it has
// read it, and `ai_msg.by` is its answer. A restart in the middle reads them again; a message with no
// `straight` yet is simply the partner's.
import { plainWords } from "@ducter/protocol/src/marked-note.ts";
import type { Attention, Bodies, LogEvent, MediaRef, TaskCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { Asks } from "./asks.ts";
import type { Decide } from "./decide.ts";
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
  /** The partner takes the message, as it always did. */
  pass: (e: LogEvent) => void;
  /** It is being read whose the message is (a person sees Ducter think); the answer ends it. `passed`: the partner's turn comes next. */
  reading?: (stream: string) => (passed: boolean) => void;
  now: () => number;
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
}

const RECENT_MS = 3 * 86_400_000;
const WORKS = 12;
const LOOKBACK = 300;
const ANSWER_MAX = 6_000;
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
  type Hold = Bodies["straight"] & { stream: string; id: string };
  const holds = new Map<number, Hold>();
  const learn = (e: LogEvent) => {
    const b = e.body as Bodies["straight"];
    const had = holds.get(b.msgSeq);
    holds.set(b.msgSeq, { ...b, stream: e.stream, id: b.answered && had ? had.id : straightId(b.msgSeq, b.by === "you" ? e.seq : undefined) });
  };
  for (const e of d.log.read({ kinds: ["straight"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER })) learn(e);

  const write = (stream: string, body: Bodies["straight"]) => void d.log.append({ stream, origin: "system", kind: "straight", body });
  /** Ducter's partner has it after all: on the Log first, so a restart gives it to the partner again. */
  const toPartner = (e: LogEvent, by: "read" | "you" = "read", mayHave?: Hold) => {
    write(e.stream, { msgSeq: e.seq, by, ...(mayHave ? { mayHave: { taskId: mayHave.taskId!, title: mayHave.title ?? "" } } : {}) });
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
    toPartner(e, "read", mayHave ? h : undefined);
  };
  const close = (h: Hold) => write(h.stream, { msgSeq: h.msgSeq, taskId: h.taskId!, ...(h.title ? { title: h.title } : {}), by: h.by, answered: true });
  const openOf = (taskId: string) => [...holds.values()].filter((h) => h.taskId === taskId && !h.answered);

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
    const at = d.now();
    return d.tasks
      .list()
      .filter((t) => LIVE.has(t.attention) && at - Date.parse(t.updatedAt) <= RECENT_MS && d.conversationOf(t.taskId) === stream)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, WORKS);
  }
  const free = (t: TaskCard | undefined): t is TaskCard => !!t && LIVE.has(t.attention) && !t.pendingDecisionId && !t.imported && !t.untrusted && d.reachable(t);

  const expects = () => {
    const at = d.now();
    return d.tasks.list().some((t) => at - Date.parse(t.updatedAt) <= RECENT_MS && free(t));
  };

  /** The talk around a message, as the reader needs it. */
  function talkOf(e: LogEvent, list: TaskCard[]): WorkTalk {
    const b = e.body as Bodies["user_msg"];
    const key = new Map(list.map((t, i) => [t.taskId, String.fromCharCode(65 + i)]));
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
        .map((x) => ({ text: x.kind === "decision" ? (x.body as Bodies["decision"]).question : (x.body as Bodies["ai_msg"]).text, ...(about(x) ? { about: about(x)! } : {}) })),
      ...(b.reply ? { reply: b.reply.quote } : {}),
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
    over?.(!straight);
    if (!straight) return toPartner(e);
    void give(e, now, "read"); // the next message waits for the read, never for the task to be reached
  }

  // A home that stopped between giving a message and the task having it: the partner's, when it starts (partner.ts).
  for (const h of [...holds.values()]) if (h.taskId && !h.answered && !readOf(h)) write(h.stream, { msgSeq: h.msgSeq, by: "read", reading: true });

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
        const b = e.body as Bodies["straight"];
        const h = holds.get(b.msgSeq)!;
        const phase = b.answered ? "answered" : h.taskId && readOf(h)?.read ? "read" : "sent";
        d.asks.straight(b.msgSeq, b.taskId ? { taskId: b.taskId, title: b.title ?? "", phase } : undefined);
        return;
      }
      if (e.kind === "task_state") {
        const b = e.body as Bodies["task_state"];
        // It failed or was let go of after it read them: the card, or its end, is what they hear of it.
        if (b.attention === "failed" || b.attention === "dropped") for (const h of openOf(b.taskId)) if (readOf(h)?.read) close(h);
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
          d.asks.straight(h.msgSeq, { taskId: b.taskId, title: h.title ?? "", phase: "read" });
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
      const open = mine.filter((h) => !h.answered && readOf(h)?.read);
      // Words of the conversation opened this turn, and they weren't followed by others in the task's own box.
      const opened = end === "theirs" && isStraight(lastTo(taskId)?.clientId);
      if (!open.length && !opened) return;
      const at = readOf(newest);
      if (!at) return;
      const stream = `task:${taskId}`;
      const told = d.log.read({ stream, fromSeq: Math.max(at.seq, since) + 1, limit: 200, kinds: ["report"] }).map((e) => e.body as Bodies["report"]);
      const answered = () => open.forEach(close);
      // What it asks, or that it failed, is said by its own card and the partner.
      if (end && told.some((r) => r.state !== "done" && r.state !== "progress")) return answered();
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
      toPartner(e, "you");
    },

    held: (msgSeq) => held.has(msgSeq),

    async idle() {
      while (lines.size) await Promise.all(lines.values());
    },
  };
}
