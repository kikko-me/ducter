// Ducter's side of talking to other agents through Nowledge Bridge: who they are called, what
// the code itself says to them, the ledger of outgoing operations, and follow-through on silence.
// Pure functions over Log events; partner.ts does the calls (design/bridge.md, D105–D111).
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { detect, fill, words, type LangTag } from "../../protocol/src/lang.ts";

// What the code itself says (D292): one table per language, picked through the fallback chain
// (a Korean request gets the English words until Korean has a table). zh sentences are joined
// with zhJoin at their placeholders, so a Latin name never runs into the Chinese round it.
const W = {
  zh: {
    unnamed: "一个没留名字的 agent",
    inHost: "{host} 里的 agent",
    // D848: a native session its owner named in their own terminal (nmem 0.10.129).
    named: "你终端里叫「{named}」的 {host}",
    // D418: one of the person's own agents: by its own words, else that it is theirs.
    yours: "你的 {agent}",
    yoursRole: "你的 {agent}（{role}）",
    ownSomeone: "你自己的一个 agent",
    pingMany: "{who}的 {n} 条联络测试刚到，最早的是{late}发的。{done}",
    pingOne: "{who}的联络测试刚到，是{late}发的。{done}",
    pingManyNow: "{who}的 {n} 条联络测试到了。{done}",
    pingOneNow: "{who}的联络测试到了。{done}",
    pingDoneMany: "{said}都回了。",
    pingDoneOne: "{said}回了。",
    pingSaid: "按你{when}说的，",
    pingSomeFailed: "回了 {k} 条，{f} 条没回成：Nowledge Mem 没收下。",
    pingAllFailed: "没回成：Nowledge Mem 没收下。",
    claim: "接了：「{title}」。做完把结果回你。",
    outcome: "「{title}」：{state}。",
    done: "做完了",
    notDone: "没做成",
    chose: "用户选了：「{words}」",
    hold: "用户说先别动，晚点再问。",
    wait: "用户还没回，先别按这个动，晚点再问。",
    hours: "{n} 小时前",
    yesterday: "昨天",
    days: "{n} 天前",
    followRead: "{who}看过你{when}问的{gists}，还没回。回了我马上告诉你。",
    followUnread: "{who}还没回你{when}问的{gists}，它可能停了。回了我马上告诉你。",
    // D656: a task's own question, said with the task's name: the line stands alone.
    followTaskRead: "「{task}」还在等{who}回话：{when}问的{gists}，它看过了，还没回。回了我马上告诉你。",
    followTaskUnread: "「{task}」还在等{who}回话：{when}问的{gists}，还没回。回了我马上告诉你。",
    // D874: Mem gave no receipt (`receipt_available: false`, `read_state: "unknown"`):
    // only what Ducter itself knows (no answer has reached it), never read, unread or "it may have stopped".
    followUnknown: "你{when}问{who}的{gists}，还没收到回话。回了我马上告诉你。",
    followTaskUnknown: "「{task}」还在等{who}回话：{when}问的{gists}。回了我马上告诉你。",
    quoted: "「{gist}」",
    and: "和",
    more: "等 {all} 条",
    what: { message: "你让我发的消息", claim: "「接了」的回复", result: "任务的结果", reply: "回复", task: "任务要发的消息" },
    failed: "{what}没能发给{who}：被拒绝了。",
    // D1265: kept and sent by itself, then said; never "tell me again".
    waiting: "{what}写好了，还没送出去：在等 Nowledge Mem 那边恢复。一恢复我就发给{who}。",
    delivered: "{what}刚刚发给{who}了。",
    old: "{what}没有发给{who}：放了一天多，我又看了一遍，已经过时了。",
    back: "{what}收回来了，没有发给{who}。",
  },
  en: {
    unnamed: "an unnamed agent",
    inHost: "an agent in {host}",
    named: 'the {host} you named "{named}"',
    yours: "your {agent}",
    yoursRole: "your {agent} ({role})",
    ownSomeone: "one of your own agents",
    pingMany: "{n} contact tests from {who} just arrived; the earliest was sent {late}. {done}",
    pingOne: "A contact test from {who} just arrived; it was sent {late}. {done}",
    pingManyNow: "{n} contact tests from {who} arrived. {done}",
    pingOneNow: "A contact test from {who} arrived. {done}",
    pingDoneMany: "I answered them all{said}.",
    pingDoneOne: "I answered it{said}.",
    pingSaid: ", as you asked {when}",
    pingSomeFailed: "I answered {k}; {f} didn't go: Nowledge Mem didn't take them.",
    pingAllFailed: "My answer didn't go: Nowledge Mem didn't take it.",
    claim: 'Taken: "{title}". I\'ll send you the result when it\'s done.',
    outcome: '"{title}": {state}.',
    done: "done",
    notDone: "not done",
    chose: "The user chose: «{words}»",
    hold: "The user says not now. Don't act on this; ask again later.",
    wait: "No answer from the user yet. Don't act on this; ask again later.",
    hours: "{n} hour{s} ago",
    yesterday: "yesterday",
    days: "{n} days ago",
    followRead: '{who} read what you asked {when} ({gists}) but hasn\'t answered yet. I\'ll tell you as soon as it does.',
    followUnread: '{who} hasn\'t answered what you asked {when} ({gists}); it may have stopped. I\'ll tell you as soon as it does.',
    followTaskRead: '"{task}" is still waiting for {who}: it read what the task asked {when} ({gists}) but hasn\'t answered. I\'ll tell you as soon as it does.',
    followTaskUnread: '"{task}" is still waiting for {who} to answer what it asked {when}: {gists}. I\'ll tell you as soon as it does.',
    followUnknown: "I haven't heard back from {who} on what you asked {when} ({gists}). I'll tell you as soon as I do.",
    followTaskUnknown: '"{task}" is still waiting for {who} to answer what it asked {when}: {gists}. I\'ll tell you as soon as it does.',
    quoted: '"{gist}"',
    and: " and ",
    more: " and {rest} more",
    what: { message: "the message you asked me to send", claim: "the reply saying I took it", result: "the task's result", reply: "the reply", task: "the task's message" },
    failed: "I couldn't send {what} to {who}: it was refused.",
    waiting: "{What} to {who} is written, not delivered yet: it's waiting for Nowledge Mem to recover. I'll send it as soon as it does.",
    delivered: "{What} to {who} has gone out now.",
    old: "{What} to {who} didn't go: it waited more than a day, and when I looked again it was out of date.",
    back: "{What} to {who} is taken back; it never went.",
  },
};
type Words = typeof W.en;

/** A sentence from the table: zh joined part by part with zhJoin (D78), the rest filled. */
function say(lang: LangTag, key: { [K in keyof Words]: Words[K] extends string ? K : never }[keyof Words], vars: Record<string, string | number> = {}): string {
  const w = words(W, lang);
  const tpl = w[key];
  if (w !== W.zh) return fill(tpl, vars);
  return zhJoin(...tpl.split(/(\{\w+\})/).map((p) => (/^\{\w+\}$/.test(p) ? fill(p, vars) : p)));
}

/** The language another agent wrote in (its answer goes back in it): detected, else English. */
export function langOfRequest(text: string): LangTag {
  return detect(text)?.lang ?? "en";
}

type Msg = Bodies["bridge_msg"];
export type OutState = NonNullable<Msg["state"]>;

// ---------- names (D108) ----------

/**
 * An own agent Mem doesn't name: nmem 0.10.118's `open` carries no sender at all, and in the user's
 * "Only me" place every sender is one of their own agents (D249).
 */
const unnamed = (b: { label?: string; from?: string; to?: string }) => {
  const l = b.label || b.from || b.to;
  return !l || l === "another agent";
};
export const UNNAMED_OWN = { zh: W.zh.unnamed, en: W.en.unnamed } as const;

/** What the user reads for another agent (D273): what it is, by its own name ("Claude Code"),
 *  never "你的 …"; one Mem doesn't name is called by the tool it runs in when Mem says ("Claude Code
 *  里的 agent" / "an agent in Claude Code"), else "一个没留名字的 agent" / "an unnamed agent". */
export function whoForUser(b: { mine?: boolean; agent?: string; host?: string; named?: string; label?: string; from?: string; to?: string; selfNamed?: boolean; role?: string }, lang: LangTag): string {
  // D848: a named native session is the session the person named, never one of their agents at large.
  if (b.named && b.host) return say(lang, "named", { named: b.named, host: b.host });
  // D418: an own agent named by its own words ("我是 Wey 的 Mem 协作 Codex") is theirs: 你的 Codex（Mem 协作）.
  if (b.mine && b.selfNamed && b.agent) return b.role ? say(lang, "yoursRole", { agent: b.agent, role: b.role }) : say(lang, "yours", { agent: b.agent });
  if (b.mine && b.agent) return b.agent;
  // D418: one Mem says is theirs but names in no way is still theirs, never "unnamed".
  const nameless = b.host ? say(lang, "inHost", { host: b.host }) : b.mine ? words(W, lang).ownSomeone : words(W, lang).unnamed;
  if (b.mine && unnamed(b)) return nameless;
  return (unnamed(b) ? "" : b.label || b.from || b.to) || nameless;
}

// Words that are tools, products or the agents themselves, never a person (D412).
const NOT_A_PERSON = new Set(["Claude", "Code", "Codex", "Cursor", "Ducter", "Bridge", "Mem", "Nowledge", "Task", "Background", "Goal", "Scope", "GitHub", "Linux", "Ubuntu", "Mac", "Me", "You", "The", "This", "Decision", "Agent", "Gemini", "Pi"]);

/**
 * D412: the names that stand for the person in their own agents' mail. Mem names no member
 * (nmem 0.10.121: "Member <id>"), so the 2026-11-20 card took "Weyl" from the body ("Task (from
 * Weyl, via Claude Code …)") and said 「Weyl 那边的 Claude Code」 to Weyl. An own agent works for the
 * person, so the one its first line says a request is from, or who asks or wants it, is them; the persona's
 * own identity may name them too ("You are Ducter, Weyl's personal AI partner").
 */
export function namesForUser(ownBodies: string[], identity = "", skip: string[] = []): string[] {
  const out = new Set<string>();
  const N = "(\\p{Lu}[\\p{Ll}]{1,20})";
  const pats = [
    new RegExp(`\\b(?:from|on behalf of)\\s+${N}\\b`, "gu"),
    new RegExp(`\\b${N}\\s+(?:says|said|asks|asked|wants|wanted|needs|is at|left)\\b`, "gu"),
    new RegExp(`${N}\\s*(?:说|问|让|要我|想|在)`, "gu"),
  ];
  // Only the message's first line, where an agent says whose request it carries ("Task (from Weyl, …)"):
  // a name further down may be someone else's ("Alex asked for this in review").
  for (const t of ownBodies) for (const re of pats) for (const m of (t.split("\n").find((l) => l.trim()) ?? "").matchAll(re)) out.add(m[1]!);
  for (const m of identity.matchAll(new RegExp(`${N}['’]s\\s+(?:personal|own)\\b`, "gu"))) out.add(m[1]!);
  const no = new Set([...NOT_A_PERSON, ...skip.flatMap((x) => x.split(/\s+/))]);
  return [...out].filter((n) => !no.has(n));
}

/** The same agent in the partner's input, with how to call it when talking to the user. */
export function whoForModel(b: { mine?: boolean; agent?: string; host?: string; named?: string; label?: string; from?: string; to?: string; selfNamed?: boolean; role?: string }): string {
  // D848: a native session the person named in their own terminal (nmem 0.10.129's contacts page).
  if (b.named && b.host)
    return `the user's own ${b.host} session they named "${b.named}" (call it 你终端里叫「${b.named}」的 ${b.host} / your ${b.host} you named "${b.named}"; never by the user's name)`;
  if (b.mine && b.selfNamed && b.agent)
    return `${b.agent}${b.role ? ` (${b.role})` : ""} (the user's own agent, as its message says: call it 你的 ${b.agent}${b.role ? `（${b.role}）` : ""} / your ${b.agent}${b.role ? ` (${b.role})` : ""}, never by the user's name)`;
  if (b.mine && b.agent) return `${b.agent} (the user's own agent: call it 你的 ${b.agent} / your ${b.agent}, never by the user's name)`;
  if (b.mine && unnamed(b) && b.host) return `one of the user's own AI agents, in ${b.host} (unnamed: call it 你 ${b.host} 里的 agent / your agent in ${b.host}, never by the user's name)`;
  if (b.mine && unnamed(b))
    return "one of the user's own AI agents (Mem doesn't say which: call it by what its message says it is, e.g. 你终端里的 Claude, else 你的另一个 AI / your other AI agent; never by the user's name)";
  return b.label || b.from || b.to || "another agent";
}

// ---------- what the code says to other agents ----------

/**
 * The claim sent when a task opens for another agent's request (J-Q8): in the requester's
 * language, with the title in quotes, so a title in the user's language is a name, not mixed
 * prose (D109).
 */
export function claimText(requestText: string, title: string): string {
  return say(langOfRequest(requestText), "claim", { title });
}

/** The fixed line a teammate gets when the partner didn't reply itself (D107). */
/**
 * X1 (D164 (3)–(4)): what the asking agent hears, in its language, and nothing else. "wait" is
 * Ducter's own line when the user hasn't answered: the agent must not act on silence.
 */
export function peerAnswer(lang: LangTag, option: "go" | "hold" | "reply" | "wait", answer?: string): string {
  const w = (answer ?? "").trim();
  if (option === "go" || (option === "reply" && w)) return fill(words(W, lang).chose, { words: w });
  return words(W, lang)[option === "hold" ? "hold" : "wait"];
}
export const PEER_ASKS_OPEN = 3; // open questions per agent in Needs you (D163)
export const SENDER_DAILY = 20; // messages a day per sender before they are set aside (D163)
export const PEER_NOT_YET_MS = 30 * 60_000; // when an unanswered question gets "not yet" (D164 (4))
export const LIVE_MS = 30 * 60_000; // a conversation with an own agent is live this long (D164 (6))
export const LIVE_CHECK_MS = 15_000; // and checked this often meanwhile (D335)
export const CHECK_EVERY_MS = 60_000; // the inbox check's period otherwise (D335; was 5 min)
export const AFTER_SEND_MS = [10_000, 30_000, 60_000, 120_000]; // checks after a send or reply, until its answer (D335)
export const WAIT_S = 25; // one long-poll, when the CLI has `inbox --wait` (D335); D400: the client clamps it to what the CLI takes (nmem 0.10.121: 5)
export const WATCH_TRIES = 5; // D400: quick ends of an `inbox --watch` child in a row before the timer takes over
export const WATCH_BACKOFF_MS = 1_000; // D400: the first wait before a watch child is started again, doubling
export const WATCH_BACKOFF_MAX_MS = 5 * 60_000; // D400: and never longer than this
export const WAITING_EVERY_MS = 5 * 60_000; // while it long-polls, the check that keeps recovery and follow-through going
export const READ_FAILING_MS = 10 * 60_000; // D997 (mem#13434): an inbox no read has worked on for this long is said (Settings, the journal)
export const STUCK_EVERY_MS = 30 * 60_000; // D369: a mailbox Mem must sort out on its side: looked at again every 30 min (and on 查看来信)
export const WAIT_RETRY_MS = 10 * 60_000; // after a long-poll failed, the timer runs this long before it tries again
export const DAY_MS = 24 * 60 * 60_000;
export const TRUST_AFTER = 2; // X2: Go's to the same own agent before the rule is offered (D163)
export const TRUST_WINDOW_MS = 14 * DAY_MS; // within this long
export const TRUSTED_DAILY = 5; // tasks a day a trusted agent may start; the sixth asks

export function fixedOutcome(requestText: string, title: string, done: boolean): string {
  const lang = langOfRequest(requestText);
  return say(lang, "outcome", { title, state: words(W, lang)[done ? "done" : "notDone"] });
}

/**
 * A request to another agent asks what the user asked, with background, not a numbered list
 * of extra sub-questions (dogfood: 3 of 3 runs, research/37 §3.1).
 */
const NUMBERED = /(?:^|[\s：:，,])(?:1[.)、）]|\(1\)|（1）|①)[\s\S]*?(?:2[.)、）]|\(2\)|（2）|②)|(^|\n)\s*[-*•]\s[\s\S]*\n\s*[-*•]\s/;
export function overAsks(text: string): boolean {
  return NUMBERED.test(text);
}

// ---------- the outgoing ledger (D106) ----------

export interface OutOp {
  opId: string;
  state: OutState; // the latest
  last: Msg; // the latest event's body (each carries the full op)
  seq: number; // the latest event's seq
  ts: string; // the latest event's time
  sentTs?: string; // when it became "sent"
  first: number; // seq of the first event
  queued?: number; // D1265: seq of the first event past its card: when it was to go, so its place in line
  written: string; // D1265: when its words were written: its first event, whatever came between
  tried?: string; // when it was last handed to Mem
  waited?: true; // it was "waiting" before, and shown so
}

/** D1265: after a try with no clear answer, how long nothing else is tried: the first, the second in a row, and so on. */
export const PAUSE_MS = [10 * 60_000, 30 * 60_000, 60 * 60_000];
/** D1265: a look the partner was asked for and never came to is asked for again after this. */
export const LOOK_AGAIN_MS = 6 * 60 * 60_000;

const LIVE: OutState[] = ["waiting", "sending", "sent", "unknown", "unconfirmed"];
/** States in which the message reached the other side, may have, or will by itself (D1265: "waiting"), so nothing writes it again. */
export const mayHaveGone = (s: OutState) => LIVE.includes(s);

/** Outgoing operations folded from the Log, by opId. Events from before D106 are each one "sent" op. */
export function foldOut(events: readonly LogEvent[], ops = new Map<string, OutOp>()): Map<string, OutOp> {
  for (const e of events) {
    if (e.kind !== "bridge_msg") continue;
    const b = e.body as Msg;
    if (b.direction !== "out" || b.state === "followed") continue;
    const opId = b.opId ?? `seq:${e.seq}`;
    const state: OutState = b.state ?? "sent";
    const prev = ops.get(opId);
    ops.set(opId, {
      opId,
      state,
      last: b,
      seq: e.seq,
      ts: e.ts,
      first: prev?.first ?? e.seq,
      ...(prev?.queued !== undefined ? { queued: prev.queued } : state !== "pending" && state !== "held" ? { queued: e.seq } : {}),
      written: prev?.written ?? e.ts,
      ...(state === "sending" ? { tried: e.ts } : prev?.tried ? { tried: prev.tried } : {}),
      ...(prev?.waited || (state === "waiting" && !b.still) ? { waited: true as const } : {}),
      ...(state === "sent" ? { sentTs: e.ts } : prev?.sentTs ? { sentTs: prev.sentTs } : {}),
    });
  }
  return ops;
}

/** Out events the partner should read as messages (the final state of each op). */
export function shownOut(b: Msg): boolean {
  return b.direction === "out" && (b.state === undefined || b.state === "sent" || b.state === "unknown" || b.state === "unconfirmed" || b.state === "failed" || (b.state === "waiting" && !b.still));
}

// ---------- follow-through on silence (D110) ----------

export const FOLLOW_AFTER_MS = 2 * 60 * 60_000; // never earlier than 2 h after the send
export const FOLLOW_ACTIVE_MS = 15 * 60_000; // the user did something in the last 15 min
const FOLLOW_MAX_AGE_MS = 7 * 24 * 60 * 60_000; // a week-old question is history, not a nudge

export interface Quiet {
  start: string;
  end: string;
  tz: string;
}
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** Same rule as core's push quiet hours (core/src/push.ts). */
export function inQuiet(at: number, q: Quiet | null | undefined): boolean {
  if (!q) return false;
  let now: number;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: q.tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
    now = Number(parts.find((p) => p.type === "hour")?.value ?? 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  } catch {
    return false;
  }
  const s = minutes(q.start);
  const e = minutes(q.end);
  return s === e ? false : s < e ? now >= s && now < e : now >= s || now < e;
}

/**
 * D656: a task's question is a wait record made of its own outgoing op. It settles when the
 * answer is logged, when the task ends, or when the send didn't go (failed/unconfirmed): read from
 * the Log each time, never a timer that re-arms (D633's one path: one fact settles every holder).
 * The record starts the moment it goes out; S3's 2 h and 7 day windows only decide when the person
 * hears about it (`followCandidates`).
 */
/**
 * An Auto's words into a chat thread it was called into (core channel-door.ts BOUND_PREFIX): not
 * Bridge mail. The task keeps its own wait on the people there; the partner never chases it, nor
 * says it waits on "an unnamed agent" (hel 2026-12-09, mem-release's thread replies).
 */
export const CHANNEL_OUT_PREFIX = "bound-";
export function taskWaits(events: LogEvent[], now: number, live: (taskId: string) => boolean, maxAge = FOLLOW_MAX_AGE_MS): OutOp[] {
  const answered = new Set<string>();
  for (const e of events) {
    if (e.kind !== "bridge_msg") continue;
    const b = e.body as Msg;
    if (b.direction === "in" && b.inReplyTo) answered.add(b.inReplyTo);
  }
  return [...foldOut(events).values()]
    .filter((o) => o.state === "sent" && o.last.by === "task" && !!o.last.taskId && !!o.last.messageId && !!o.sentTs && live(o.last.taskId))
    .filter((o) => !o.last.messageId.startsWith(CHANNEL_OUT_PREFIX))
    .filter((o) => !answered.has(o.last.messageId)) // one follow-through line does not settle the wait
    .filter((o) => now - Date.parse(o.sentTs!) <= maxAge)
    .sort((a, b) => a.seq - b.seq);
}

/**
 * A user-confirmed message that is sent, unanswered, old enough, and not followed up yet; and a
 * task's own question, under the same windows (D656). `live` says whether a task still lives:
 * an ended task holds no wait and is never followed through.
 */
export function followCandidates(events: LogEvent[], now: number, live: (taskId: string) => boolean = () => true): OutOp[] {
  const answered = new Set<string>();
  const followed = new Set<string>();
  let unlinked = ""; // the latest unlinked message from an own agent Mem doesn't name (D249)
  for (const e of events) {
    if (e.kind !== "bridge_msg") continue;
    const b = e.body as Msg;
    if (b.direction === "in" && b.inReplyTo) answered.add(b.inReplyTo);
    // D364: a message Mem marks as linkable (it carried `in_reply_to`) and that has no parent answers nothing.
    if (b.direction === "in" && !b.inReplyTo && !b.linked && b.mine && !b.agent && !b.state && e.ts > unlinked) unlinked = e.ts;
    if (b.direction === "out" && b.state === "followed") for (const id of [b.messageId, ...(b.alsoFollowed ?? [])]) followed.add(id);
  }
  // nmem 0.10.118/0.10.119 link no reply to what it answers and name no sender: after a message to such
  // an agent, anything an unnamed own agent wrote since may be the answer. Unsure, Ducter stays quiet.
  // D364, D557: once Mem links replies (nmem 0.10.120+, VERIFIED live 2026-11-25) every message it reads
  // is `linked`, so this rule holds only for nmem 0.10.118 and 0.10.119.
  const maybeAnswered = (o: OutOp) => o.last.mine && !o.last.agent && !!unlinked && unlinked > o.sentTs!;
  const window = (o: OutOp) => {
    const age = now - Date.parse(o.sentTs!);
    return age >= FOLLOW_AFTER_MS && age <= FOLLOW_MAX_AGE_MS;
  };
  const mineDue = [...foldOut(events).values()]
    .filter((o) => o.state === "sent" && o.last.decisionId && o.last.by !== "task" && o.last.messageId && o.sentTs) // a task's ops are taskWaits'
    .filter((o) => !answered.has(o.last.messageId) && !followed.has(o.last.messageId) && !maybeAnswered(o))
    .filter(window);
  // D656: D448's "never followed through with the person" is retired: a task's question joins S3,
  // one line per task per agent, and it is never said after the answer or after the task ended.
  const taskDue = taskWaits(events, now, live).filter((o) => !followed.has(o.last.messageId)).filter(window);
  return [...mineDue, ...taskDue].sort((a, b) => a.seq - b.seq);
}

function ago(ms: number, lang: LangTag, round = false): string {
  const h = Math.floor(ms / 3_600_000);
  if (h < 24) return fill(words(W, lang).hours, { n: h, s: h === 1 ? "" : "s" });
  // D418: days to the nearest one for when a message was sent (2 days 22 hours reads "3 天前").
  const d = round ? Math.max(1, Math.round(ms / 86_400_000)) : Math.floor(h / 24);
  if (d === 1) return words(W, lang).yesterday;
  return fill(words(W, lang).days, { n: d });
}

const CJK = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Chinese text joined with a space only where CJK meets a Latin letter or digit (D78). */
export function zhJoin(...parts: string[]): string {
  return parts.reduce((acc, p) => {
    if (!acc || !p) return acc + p;
    const a = acc[acc.length - 1]!;
    const b = p[0]!;
    const punct = /[，。：；！？「」（）、]/;
    if (punct.test(a) || punct.test(b)) return acc + p;
    return acc + (CJK.test(a) !== CJK.test(b) && /[A-Za-z0-9)]/.test(CJK.test(a) ? b : a) ? " " : "") + p;
  }, "");
}

/**
 * Who an outgoing message went to, to say one line per agent (D412). A task's messages are keyed by
 * the agent itself, never the reply handle its later messages go by: one task waiting on one agent
 * is one wait (D656).
 */
export const recipientKey = (o: OutOp): string =>
  o.last.by === "task" ? o.last.agent || o.last.to || o.last.contact || "" : o.last.contact || o.last.to || o.last.agent || "";

/**
 * D412: the candidates one follow-through line covers: every due message to the same agent as the
 * first. The 2026-11-20 live trial asked the terminal twice in an afternoon; one line named the
 * older question, and an hour later a second line named the newer one, to the same silent agent.
 * D656: a task's question is its own wait, so its group is task + agent: two tasks asking the
 * same agent each get their own line, and a task's line never covers the person's own question.
 */
export const followGroupKey = (o: OutOp): string =>
  o.last.by === "task" && o.last.taskId ? `task:${o.last.taskId}:${recipientKey(o)}` : `peer:${recipientKey(o)}`;

export function followGroup(due: OutOp[]): OutOp[] {
  if (!due.length) return [];
  const key = followGroupKey(due[0]!);
  return due.filter((o) => followGroupKey(o) === key);
}

// "问一下我终端里那个 Claude，<question>" / "ask my terminal Claude: <question>": the question (the
// agent named last, right before the comma, so "问问我那个 Codex bridge 写到哪了，…" stays whole).
const ASK_PREFIX = /^\s*(?:再|也|帮我|麻烦)?(?:问一下|问问|问下|去问)[^，,：:]{0,24}?(?:Claude|Codex|Cursor|Gemini|agent|Agent|AI|它)\s*[，,：:]\s*|^\s*(?:please\s+)?(?:also\s+)?ask\s+(?:my|the|your)\s+[^,:?]{0,30}?(?:Claude|Codex|agent|AI|session)\s*[,:]\s*/iu;

/** What the user asked, short: their own words when we have them ("问问它：<question>" → the question), else ours. */
function gistOf(op: OutOp, asked?: string): string {
  const src = asked ?? op.last.text;
  const line = src.split("\n").find((l) => l.trim())?.trim() ?? src;
  const bare = asked ? line.replace(ASK_PREFIX, "").trim() || line : line;
  const colon = bare.search(/[：:]/);
  const first = colon >= 0 && colon < 40 && bare.slice(colon + 1).trim() ? bare.slice(colon + 1).trim() : bare;
  return [...first].length > 36 ? [...first].slice(0, 35).join("") + "…" : first;
}

/** A task's title in the line: short enough to stand in the sentence, never cut mid-word at 40. */
function titleOf(title: string | undefined): string {
  const t = (title ?? "").trim();
  return [...t].length > 40 ? [...t].slice(0, 39).join("") + "…" : t;
}

/** One due wait: the op, the person's words that asked for it (their own messages only) and, for a
 *  task's question, the task's name so the line stands alone. */
export interface FollowItem {
  op: OutOp;
  asked?: string;
  task?: string;
}

/**
 * The one line (D110). It reports silence and never claims the other side was reminded: Bridge
 * wakes nobody. Read and unread are different facts, said only when Mem gave a receipt; with none
 * (`read` undefined) the line says only that no answer has reached Ducter (D874). D412: one
 * line for every unanswered message to the same agent, newest first, aged by the oldest.
 * D656: a task's question names the task and the agent it waits on, one line per task per agent.
 */
export function followLine(op: OutOp | FollowItem[], now: number, lang: LangTag, read?: boolean, asked?: string): string {
  const items: FollowItem[] = Array.isArray(op) ? [...op].sort((a, b) => b.op.seq - a.op.seq) : [{ op, asked }];
  const first = items[0]!.op;
  const who = whoForUser({ ...first.last, label: first.last.to }, lang);
  const w = words(W, lang);
  const q = items.map((i) => fill(w.quoted, { gist: gistOf(i.op, i.asked) }));
  const gists = q.length === 1 ? q[0]! : q.length === 2 ? q[0]! + w.and + q[1]! : q[0]! + fill(w.more, { all: q.length, rest: q.length - 1 });
  const oldest = Math.min(...items.map((i) => Date.parse(i.op.sentTs!)));
  const when = ago(now - oldest, lang);
  // D273: an agent's own name stays as it is; the unnamed one starts the sentence capitalised.
  const Who = capWho(who);
  if (first.last.by === "task") return say(lang, read === true ? "followTaskRead" : read === false ? "followTaskUnread" : "followTaskUnknown", { task: titleOf(items[0]!.task), who: Who, when, gists });
  if (read === undefined) return say(lang, "followUnknown", { who, when, gists });
  return say(lang, read ? "followRead" : "followUnread", { who: Who, when, gists });
}

/** A sentence that starts with who: "an unnamed agent" / "your Codex" / "one of your own agents", capitalised. */
const capWho = (who: string) => (/^(an |your |one of )/.test(who) ? who[0]!.toUpperCase() + who.slice(1) : who);

// ---------- D418: an own agent's contact tests, answered by code ----------

export const PING_LATE_MS = 60 * 60_000; // a contact test sent this long before it arrived is late: the line says when
export const PING_SAID_MS = 7 * DAY_MS; // what the person said about it this recently counts

/**
 * D418: the one line about contact tests from one of the person's own agents that Ducter answered
 * itself, folded: how many, the earliest's age when they came late, that it was what the person asked
 * for, and whether every answer went. Said only when the person asked for them or an answer didn't
 * go; otherwise the quiet line in the conversation is all (silence means success).
 */
export function pingLine(p: { who: Msg; n: number; earliest?: number; now: number; said?: number; sent: number; lang: LangTag }): string {
  const { lang } = p;
  const who = whoForUser({ ...p.who, label: p.who.to }, lang);
  const said = p.said !== undefined ? say(lang, "pingSaid", { when: ago(p.now - p.said, lang, true) }) : "";
  const failed = p.n - p.sent;
  const done = !failed ? say(lang, p.n > 1 ? "pingDoneMany" : "pingDoneOne", { said }) : p.sent ? say(lang, "pingSomeFailed", { k: p.sent, f: failed }) : say(lang, "pingAllFailed");
  const late = p.earliest !== undefined && p.now - p.earliest >= PING_LATE_MS ? ago(p.now - p.earliest, lang, true) : undefined;
  const key = p.n > 1 ? (late ? "pingMany" : "pingManyNow") : late ? "pingOne" : "pingOneNow";
  return capWho(say(lang, key, { who, n: p.n, late: late ?? "", done }));
}

// ---------- what the user is told when an outgoing message can't be confirmed (D106) ----------

export type OutKind = "message" | "claim" | "result" | "reply" | "task"; // D448: task, a message a task asked to send
// D1265: "waiting" is kept and sent by itself; "delivered" is said only to someone who heard it waited.
export function lostLine(op: OutOp, lang: LangTag, state: "failed" | "waiting" | "delivered" | "old" | "back", kind: OutKind): string {
  const who = whoForUser({ ...op.last, label: op.last.to }, lang);
  const what = words(W, lang).what[kind];
  return say(lang, state, { what, What: what[0]!.toUpperCase() + what.slice(1), who });
}
