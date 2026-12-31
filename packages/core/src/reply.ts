// D236: 回复 / Reply to one message. The client names the message it answers (a seq, and a find or
// a part of its words inside it); core turns that into a ReplyRef from the Log and logs it inside
// the user_msg, so the quote travels with the reply for good (design/context.md "Replies").
// A reply to a question that is still open is that question's answer: core resolves it here, the
// same as the card's 回复… / Reply…, so a task hears it without the partner passing it on.
import type { Bodies, LogEvent, MediaRef, ReplyRef, ReplyWant, SubjectCard } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { clipQuote, plainWords } from "@ducter/protocol/src/reply.ts";
import { QUOTE_MAX, cleanQuotes, clipPart, type QuoteRef, type QuoteWant } from "@ducter/protocol/src/quote.ts";
import { keepsPoints } from "@ducter/protocol/src/ask-words.ts";

export { clipQuote, plainWords };
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** What reply.ts needs of the decisions (decisions.ts implements it). */
export interface ReplyDecisions {
  get(decisionId: string): Bodies["decision"] | undefined;
  isPending(decisionId: string): boolean;
  /** D1292: where it stands for the person (decisions.ts); absent in older stubs. */
  stands?(decisionId: string): string;
  /** D443: a task's open questions (decisions.ts); absent in older stubs. */
  pendingOf?(taskId: string): string[];
  decide(decisionId: string, option: "go" | "hold" | "reply", text?: string, extra?: { msgSeq?: number }): unknown;
}

/** The decisions a reply may answer by itself: a task's question or the partner's own ask. The
 *  rest (paying, a call, a sign-in, a calendar change, a find's step…) have their own buttons;
 *  a reply to them is words to the partner, who decides what they mean. */
export function plainDecision(d: Bodies["decision"]): boolean {
  return !(d.pay || d.checkout || d.fill || d.phone || d.where || d.closing || d.anywhere || d.signIn || d.signInWhere || d.cal || d.call || d.memPlugin || d.routineId || d.findId || d.asker || d.trust || d.saying || d.moveIn);
}

/** The tasks a user message started: the jobs whose ack answered it. */
function tasksStartedBy(log: LogStore, userSeq: number, stream = "channel"): string[] {
  const acks = log.read({ stream, fromSeq: userSeq + 1, limit: 400, kinds: ["ack"] }).filter((e) => (e.body as Bodies["ack"]).replyTo === userSeq);
  if (!acks.length) return [];
  const jobs = new Set(acks.map((e) => (e.body as Bodies["ack"]).jobId));
  const out = new Set<string>();
  for (const e of log.read({ stream, fromSeq: acks[0]!.seq, limit: 2000, kinds: ["job_status"] })) {
    const b = e.body as Bodies["job_status"];
    if (jobs.has(b.jobId) && b.taskId) out.add(b.taskId);
  }
  return [...out];
}

function taskOfJob(log: LogStore, jobId: string, from: number, stream = "channel"): string | undefined {
  for (const e of log.read({ stream, fromSeq: from, limit: 2000, kinds: ["job_status"] })) {
    const b = e.body as Bodies["job_status"];
    if (b.jobId === jobId && b.taskId) return b.taskId;
  }
  return undefined;
}

/**
 * The ReplyRef for what the client named, read from the Log. Throws when it names nothing the
 * user could have replied to (a task's own stream, a seq that isn't there).
 */
export function resolveReply(log: LogStore, decisions: Pick<ReplyDecisions, "get" | "pendingOf">, want: ReplyWant, stream = "channel"): ReplyRef {
  const { e, from, kind, words, also, taskIds, decisionId, findId, media, line, card } = lookup(log, decisions, want, stream);
  const whole = flat(words);
  // A part the user picked: only words the message really has (or the line under it they replied to).
  const part = line ? flat(line.words) : want.part ? flat(String(want.part)) : "";
  const picked = line ? part : part && (whole.includes(part) || (also !== undefined && flat(also).includes(part))) ? part : "";
  const q = clipQuote(picked || whole);
  const ref: ReplyRef = { seq: e.seq, from, kind, quote: q.text, ts: e.ts };
  if (picked) ref.part = true;
  if (line) ref.ask = line.i;
  if (q.clipped || (picked && !line && picked.length < whole.length)) ref.clipped = true;
  if (taskIds.length) ref.taskIds = taskIds.slice(0, 3);
  if (decisionId) ref.decisionId = decisionId;
  if (findId) ref.findId = findId;
  if (media?.length) ref.media = media.slice(0, 4);
  if (card) {
    ref.subject = card.key;
    ref.state = card.state;
    if (card.line) ref.line = clipQuote(card.line).text;
  }
  return ref;
}

/** What a reply or a quote names, read from the Log: the message, whose it is, its words, its tasks. */
interface Found {
  e: LogEvent;
  from: ReplyRef["from"];
  kind: ReplyRef["kind"];
  /** Its words as a person reads them (a code block's kept). */
  words: string;
  /** #364: other words the same message was drawn with (a task's question in its own words, when
   *  the partner said it in its own): a part picked from them is the message's too. */
  also?: string;
  /** The fenced code blocks' words (a quote from one is kept verbatim). */
  code: string[];
  taskIds: string[];
  decisionId?: string;
  findId?: string;
  media?: MediaRef[];
  line?: { i: number; words: string };
  /** #329: the task card replied to (its latest revision). */
  card?: SubjectCard;
}

const codeOf = (md: string) => [...md.matchAll(/```[^\n`]*\n?([\s\S]*?)```/g)].map((m) => m[1] ?? "");

function lookup(log: LogStore, decisions: Pick<ReplyDecisions, "get" | "pendingOf">, want: ReplyWant, stream: string): Found {
  const seq = Math.floor(Number(want.seq));
  const e = Number.isFinite(seq) && seq > 0 ? log.read({ fromSeq: seq, limit: 1 })[0] : undefined;
  if (!e || e.seq !== seq || e.stream !== stream) throw new Error("that message isn't in the conversation");
  let from: ReplyRef["from"] = "partner";
  let kind: ReplyRef["kind"] = "message";
  let words = "";
  let taskIds: string[] = [];
  let decisionId: string | undefined;
  let findId: string | undefined;
  let media: MediaRef[] | undefined;
  let line: { i: number; words: string } | undefined;
  let code: string[] = [];
  let also: string | undefined;
  // #329: one task's card under this message (D653): its latest revision, never a withdrawn one.
  if (want.subject !== undefined) {
    const card = cardUnder(log, e.seq, String(want.subject), stream);
    if (!card) throw new Error("that card isn't under that message");
    const found: Found = { e, from, kind: "task", words: card.title, code, taskIds: card.taskId ? [card.taskId] : [], card };
    // D443: a card that waits for the person waits on its task's question: a reply to it is that
    // question's answer when exactly one plain question is open; otherwise words to the partner.
    if (card.state === "waiting" && card.taskId) {
      const open = (decisions.pendingOf?.(card.taskId) ?? []).filter((id) => {
        const d = decisions.get(id);
        return !!d && plainDecision(d);
      });
      if (open.length === 1) found.decisionId = open[0];
    }
    return found;
  }
  const ofDecision = (id: string) => {
    const d = decisions.get(id);
    decisionId = id;
    kind = "question";
    if (d?.taskId) taskIds = [d.taskId];
    return d;
  };
  switch (e.kind) {
    case "user_msg": {
      const b = e.body as Bodies["user_msg"];
      from = "you";
      words = b.text;
      code = codeOf(b.text);
      media = b.media;
      taskIds = tasksStartedBy(log, e.seq, stream);
      // D430: 回复这一条 / Reply to this one: one line under it, its words and its own task only.
      if (want.ask !== undefined) {
        const i = Math.floor(Number(want.ask));
        const at = log.read({ stream, fromSeq: e.seq + 1, limit: Number.MAX_SAFE_INTEGER, kinds: ["asks"] }).filter((x) => (x.body as Bodies["asks"]).msgSeq === e.seq).at(-1);
        const l = at && Number.isInteger(i) && i >= 0 ? (at.body as Bodies["asks"]).lines[i] : undefined;
        if (l) {
          line = { i, words: l.words };
          taskIds = l.taskId ? [l.taskId] : [];
          // D443: a line that waits for the person waits on its task's question: a reply to the line
          // is that question's answer (as a reply to its card is, D236), when there is exactly one
          // plain question open; otherwise it stays words to the partner.
          if (l.state === "needs_you" && l.taskId) {
            const open = (decisions.pendingOf?.(l.taskId) ?? []).filter((id) => {
              const d = decisions.get(id);
              return !!d && plainDecision(d);
            });
            if (open.length === 1) decisionId = open[0];
          }
        }
      }
      break;
    }
    case "ai_msg": {
      const b = e.body as Bodies["ai_msg"];
      words = plainWords(b.text);
      code = codeOf(b.text);
      media = b.media;
      if (b.decisionId) ofDecision(b.decisionId);
      else if (b.replyTo) taskIds = tasksStartedBy(log, b.replyTo, stream);
      break;
    }
    case "ack": {
      const b = e.body as Bodies["ack"];
      words = b.text;
      const t = taskOfJob(log, b.jobId, e.seq, stream);
      if (t) taskIds = [t];
      break;
    }
    case "decision": {
      // #364: a task's question is drawn in the partner's words when it said it (D129: the ai_msg
      // naming this decision, kept only when it keeps every point, as both clients draw it); the
      // question's own words stay a match for a part, and what the task showed with it (D640) goes
      // with the reply and the quote, as a message's pictures do.
      const b = e.body as Bodies["decision"];
      const said = saidOf(log, b.decisionId, b.question, e.seq, stream);
      words = said !== undefined ? plainWords(said) : b.question;
      code = codeOf(said ?? b.question);
      if (said !== undefined) also = b.question;
      media = b.media;
      ofDecision(b.decisionId);
      break;
    }
    case "finds": {
      const b = e.body as Bodies["finds"];
      const f = want.findId ? b.finds.find((x) => x.findId === want.findId) : b.finds.length === 1 ? b.finds[0] : undefined;
      if (f) {
        kind = "find";
        findId = f.findId;
        words = f.text;
        if (f.decisionId) decisionId = f.decisionId;
      } else words = [b.opening, ...b.finds.map((x) => x.text)].filter(Boolean).join(" ");
      break;
    }
    case "living_msg": {
      const b = e.body as Bodies["living_msg"];
      words = b.items.map((it) => it.text || it.title).join("；");
      taskIds = [...new Set(b.items.map((it) => it.taskId))];
      break;
    }
    default:
      throw new Error("that can't be replied to");
  }
  return { e, from, kind, words, code, taskIds, ...(also !== undefined ? { also } : {}), ...(decisionId ? { decisionId } : {}), ...(findId ? { findId } : {}), ...(media ? { media } : {}), ...(line ? { line } : {}) };
}

/** #364: the partner's own words for a task's question (the newest ai_msg naming it that keeps
 *  every point), as the clients draw the question; undefined when it said none. */
function saidOf(log: LogStore, decisionId: string, question: string, from: number, stream: string): string | undefined {
  let out: string | undefined;
  for (const x of log.read({ stream, fromSeq: from + 1, limit: Number.MAX_SAFE_INTEGER, kinds: ["ai_msg"] })) {
    const b = x.body as Bodies["ai_msg"];
    if (b.decisionId === decisionId && keepsPoints(question, b.text)) out = b.text;
  }
  return out;
}

/** #329: the latest revision of the card keyed `key` hanging from message `msgSeq`, unless withdrawn. */
function cardUnder(log: LogStore, msgSeq: number, key: string, stream: string): SubjectCard | undefined {
  let out: SubjectCard | undefined;
  for (const x of log.read({ stream, fromSeq: msgSeq + 1, limit: Number.MAX_SAFE_INTEGER, kinds: ["subject_card"] })) {
    const b = x.body as Bodies["subject_card"];
    if (b.card?.key !== key || b.card.msgSeq !== msgSeq) continue;
    out = b.removed ? undefined : b.card;
  }
  return out;
}

/**
 * #307 (D737): 引用 / Quote. The quotes a client sent, each read from the Log as a reply's
 * message is (the same lookup, the same conversation check), cleaned and numbered in the order
 * made. Unlike a reply: the words are checked against the message with its code kept, a part it
 * doesn't have is kept as the person saw it (found: false, never swapped for the whole message),
 * and a quote never answers a question (an open one is only marked open). A quote naming nothing
 * in this conversation is dropped.
 */
export function resolveQuotes(log: LogStore, decisions: Pick<ReplyDecisions, "get" | "pendingOf"> & Partial<Pick<ReplyDecisions, "isPending">>, wants: unknown, stream = "channel"): QuoteRef[] {
  const out: QuoteRef[] = [];
  for (const w of cleanQuotes(wants)) {
    try {
      out.push(resolveQuote(log, decisions, w, out.length + 1, stream));
    } catch (err) {
      console.warn("[quote]", (err as Error).message);
    }
  }
  return out;
}

function resolveQuote(log: LogStore, decisions: Pick<ReplyDecisions, "get" | "pendingOf"> & Partial<Pick<ReplyDecisions, "isPending">>, w: QuoteWant, n: number, stream: string): QuoteRef {
  const f = lookup(log, decisions, { seq: w.seq, ...(w.findId ? { findId: w.findId } : {}) }, stream);
  // A part the client cut at the cap ends in an ellipsis: the words before it are what is checked.
  const cut = w.part.endsWith("…");
  const part = flat(cut ? w.part.slice(0, -1) : w.part);
  const found = flat(f.words).includes(part) || (f.also !== undefined && flat(f.also).includes(part));
  // From a code block: its lines kept; anything else is one line.
  const code = found && f.code.some((c) => flat(c).includes(part));
  const q = clipPart(code ? w.part : cut ? `${part}…` : part, QUOTE_MAX, code);
  const ref: QuoteRef = { n, id: w.id, seq: f.e.seq, from: f.from, kind: f.kind, quote: q.text, ts: f.e.ts, found };
  if (w.note) ref.note = w.note;
  if (code) ref.code = true;
  if (q.clipped || cut) ref.clipped = true;
  if (f.taskIds.length) ref.taskIds = f.taskIds.slice(0, 3);
  if (f.decisionId) {
    ref.decisionId = f.decisionId;
    if (decisions.isPending?.(f.decisionId)) ref.open = true;
  }
  if (f.findId) ref.findId = f.findId;
  if (f.media?.length) ref.media = f.media.slice(0, 4);
  return ref;
}

/**
 * Logs what the user said, with what it replies to; a reply to an open question answers it.
 * A reply to a message that can't be found is logged as a plain message (nothing is lost).
 */
export function logUserMessage(
  log: LogStore,
  decisions: ReplyDecisions,
  m: { text: string; clientId?: string; media?: MediaRef[]; reply?: ReplyWant; /** A chat-app quote that could not be resolved to a trusted Log reply. */ externalQuote?: Bodies["user_msg"]["externalQuote"]; via?: Bodies["user_msg"]["via"]; forwarded?: Bodies["user_msg"]["forwarded"]; /** D580: the chat-app thread before these words. */ thread?: Bodies["user_msg"]["thread"]; /** D405: about one of the person's apps, or its ask. */ app?: Bodies["user_msg"]["app"]; /** D537: through the share sheet. */ shared?: Bodies["user_msg"]["shared"]; /** D511: typed on a Keep's page. */ keep?: Bodies["user_msg"]["keep"]; /** D534: what the words refer to with @ or /, resolved. */ refs?: Bodies["user_msg"]["refs"]; /** D704 (#294): the pins pointed at in the app, as the home cleaned them. */ points?: Bodies["user_msg"]["points"]; /** #307: 引用 / Quote, the parts quoted with their notes, as the client sent them (resolved here). */ quotes?: unknown; /** D652: the memory id a 这条不对 tap named. */ corrects?: Bodies["user_msg"]["corrects"]; /** D876: said aloud in a talk. */ spoken?: true; /** D943: through the CLI (`ducter say`): never the person's words for a standing go. */ relayed?: "cli"; /** Hold-to-talk dictation made the words. */ dictated?: true; /** D1022: read as for this partner in a chat app's DM. */ routed?: Bodies["user_msg"]["routed"]; /** D309: a second partner's conversation (channelOf); absent: the default's. */ stream?: string },
): LogEvent<"user_msg"> {
  let reply: ReplyRef | undefined;
  if (m.reply) {
    try {
      reply = resolveReply(log, decisions, m.reply, m.stream ?? "channel"); // D312: a reply within its own conversation
    } catch (err) {
      console.warn("[reply]", (err as Error).message);
    }
  }
  // #307: quotes within this conversation, read from the Log; they never answer anything.
  const quotes = m.quotes ? resolveQuotes(log, decisions, m.quotes, m.stream ?? "channel") : [];
  const id = reply?.decisionId;
  const d = id ? decisions.get(id) : undefined;
  // D276: forwarded words are someone else's: they never answer a question by themselves.
  const answers = !!(reply && id && d && m.text.trim() && !m.forwarded && decisions.isPending(id) && plainDecision(d));
  if (answers) reply!.answers = true;
  const body: Bodies["user_msg"] = {
    text: m.text,
    ...(m.clientId ? { clientId: m.clientId } : {}),
    ...(m.media?.length ? { media: m.media } : {}),
    ...(reply ? { reply } : {}),
    ...(m.externalQuote && !reply ? { externalQuote: m.externalQuote } : {}),
    ...(m.via ? { via: m.via } : {}),
    ...(m.forwarded ? { forwarded: m.forwarded } : {}),
    ...(m.thread ? { thread: m.thread } : {}),
    ...(m.app ? { app: m.app } : {}),
    ...(m.keep ? { keep: m.keep } : {}),
    ...(m.refs?.length ? { refs: m.refs } : {}),
    ...(m.points?.length ? { points: m.points } : {}),
    ...(quotes.length ? { quotes } : {}),
    ...(m.corrects ? { corrects: m.corrects } : {}),
    ...(m.shared ? { shared: m.shared } : {}),
    ...(m.spoken ? { spoken: true as const } : {}),
    ...(m.dictated && !m.spoken ? { dictated: true as const } : {}),
    ...(m.relayed ? { relayed: m.relayed } : {}),
    ...(m.routed ? { routed: m.routed } : {}),
  };
  const e = log.append({ stream: m.stream ?? "channel", origin: "user", kind: "user_msg", body });
  if (answers) {
    try {
      decisions.decide(id!, "reply", m.text.trim(), { msgSeq: e.seq, ...(m.relayed ? { relayed: m.relayed } : {}) });
    } catch (err) {
      console.warn("[reply] answering the question:", (err as Error).message); // e.g. its task was dropped
    }
  }
  return e as LogEvent<"user_msg">;
}
